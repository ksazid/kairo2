/**
 * Oracle Reel worker queue polling contract.
 *
 * The worker is a pull consumer: it holds no inbound port and needs no
 * public IP, which suits an Oracle Cloud Always Free ARM VM behind NAT.
 * It polls the Kairo API over HTTPS with a bearer worker token:
 *
 *   POST {KAIRO_QUEUE_URL}/reel-jobs/claim      { workerId, leaseMs }
 *     -> 200 { job, leaseId } | 204 (nothing queued)
 *   POST {KAIRO_QUEUE_URL}/reel-jobs/{id}/heartbeat { leaseId }
 *   POST {KAIRO_QUEUE_URL}/reel-jobs/{id}/complete  { leaseId, outputHash, outputUrl, durationSeconds? }
 *   POST {KAIRO_QUEUE_URL}/reel-jobs/{id}/fail      { leaseId, error, retryable }
 *
 * The API applies the domain state machine (reel-render-job.ts) with
 * `SELECT ... FOR UPDATE SKIP LOCKED`; a 409 means the lease was lost
 * (expired/reclaimed) and the worker must discard its output.
 *
 * Fallback: if the queue is unreachable the worker backs off and keeps
 * polling — jobs stay queued in Postgres, nothing is lost, and the
 * existing in-process FFmpeg encoder path remains the fallback renderer
 * for brands while the Oracle worker is offline. The worker never
 * publishes; completion only moves a job to awaiting-approval.
 */
import type { ReelRenderOutcome, ReelRenderRequest } from "./reel-render-pipeline";

export interface OracleWorkerConfig {
  queueUrl: string;
  workerToken: string;
  workerId: string;
  pollIntervalMs: number;
  leaseMs: number;
  heartbeatMs: number;
  maxPollBackoffMs: number;
}

export interface ClaimedReelJob {
  jobId: string;
  leaseId: string;
  brandId: string;
  contentId: string;
  inputFingerprint: string;
  request: Omit<ReelRenderRequest, "jobId" | "workDir">;
  /** Signed upload target for the finished MP4 (API-issued, short-lived). */
  uploadUrl: string;
}

export interface ReelJobQueuePort {
  claim(): Promise<ClaimedReelJob | null>;
  heartbeat(jobId: string, leaseId: string): Promise<void>;
  complete(jobId: string, leaseId: string, outcome: ReelRenderOutcome & { outputUrl: string }): Promise<void>;
  fail(jobId: string, leaseId: string, error: string, retryable: boolean): Promise<void>;
}

export class LeaseLostError extends Error {
  readonly code = "lease_lost";
}

export function parseOracleWorkerConfig(env: Record<string, string | undefined>): OracleWorkerConfig {
  const queueUrl = requiredEnv(env, "KAIRO_QUEUE_URL").replace(/\/$/, "");
  const url = new URL(queueUrl);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("KAIRO_QUEUE_URL must be https (localhost excepted for development)");
  }
  const leaseMs = boundedIntEnv(env, "KAIRO_LEASE_MS", 5 * 60_000, 30_000, 60 * 60_000);
  return {
    queueUrl,
    workerToken: requiredEnv(env, "KAIRO_WORKER_TOKEN"),
    workerId: env.KAIRO_WORKER_ID?.trim() || "oracle-reel-1",
    pollIntervalMs: boundedIntEnv(env, "KAIRO_POLL_INTERVAL_MS", 15_000, 1_000, 10 * 60_000),
    leaseMs,
    heartbeatMs: boundedIntEnv(env, "KAIRO_HEARTBEAT_MS", Math.floor(leaseMs / 3), 5_000, leaseMs - 1_000),
    maxPollBackoffMs: boundedIntEnv(env, "KAIRO_MAX_POLL_BACKOFF_MS", 5 * 60_000, 15_000, 30 * 60_000),
  };
}

export class HttpReelJobQueue implements ReelJobQueuePort {
  constructor(
    private readonly config: OracleWorkerConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async claim(): Promise<ClaimedReelJob | null> {
    const response = await this.post("/reel-jobs/claim", {
      workerId: this.config.workerId,
      leaseMs: this.config.leaseMs,
    });
    if (response.status === 204) return null;
    await assertOk(response, "claim");
    return (await response.json()) as ClaimedReelJob;
  }

  async heartbeat(jobId: string, leaseId: string): Promise<void> {
    const response = await this.post(`/reel-jobs/${encodeURIComponent(jobId)}/heartbeat`, { leaseId });
    if (response.status === 409) throw new LeaseLostError(`Lease lost for job ${jobId}`);
    await assertOk(response, "heartbeat");
  }

  async complete(jobId: string, leaseId: string, outcome: ReelRenderOutcome & { outputUrl: string }): Promise<void> {
    const response = await this.post(`/reel-jobs/${encodeURIComponent(jobId)}/complete`, {
      leaseId,
      outputHash: outcome.outputHash,
      outputUrl: outcome.outputUrl,
      renderer: outcome.renderer,
      voiceover: outcome.voiceover,
      captions: outcome.captions,
      toolVersions: outcome.toolVersions,
    });
    if (response.status === 409) throw new LeaseLostError(`Lease lost for job ${jobId}`);
    await assertOk(response, "complete");
  }

  async fail(jobId: string, leaseId: string, error: string, retryable: boolean): Promise<void> {
    const response = await this.post(`/reel-jobs/${encodeURIComponent(jobId)}/fail`, {
      leaseId,
      error: error.slice(0, 500),
      retryable,
    });
    if (response.status === 409) return; // already reclaimed; nothing to record
    await assertOk(response, "fail");
  }

  private post(path: string, body: unknown): Promise<Response> {
    return this.fetchFn(`${this.config.queueUrl}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.config.workerToken}`,
        "x-kairo-worker": this.config.workerId,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  }
}

export interface ReelWorkerDeps {
  queue: ReelJobQueuePort;
  render(job: ClaimedReelJob): Promise<ReelRenderOutcome & { outputUrl: string }>;
  sleep(ms: number): Promise<void>;
  log(message: string): void;
  /** Heartbeat scheduler; returns a stop function. Injected for tests. */
  startHeartbeat(job: ClaimedReelJob): () => void;
}

export type PollOutcome = "rendered" | "idle" | "failed" | "lease-lost" | "queue-unreachable";

/** One poll cycle. Never throws: every failure mode is an outcome. */
export async function pollOnce(deps: ReelWorkerDeps): Promise<PollOutcome> {
  let job: ClaimedReelJob | null;
  try {
    job = await deps.queue.claim();
  } catch (error) {
    deps.log(`queue unreachable: ${message(error)}`);
    return "queue-unreachable";
  }
  if (!job) return "idle";

  const stopHeartbeat = deps.startHeartbeat(job);
  try {
    const outcome = await deps.render(job);
    await deps.queue.complete(job.jobId, job.leaseId, outcome);
    deps.log(`job ${job.jobId} rendered (${outcome.renderer}, hash ${outcome.outputHash.slice(0, 12)}…) awaiting approval`);
    return "rendered";
  } catch (error) {
    if (error instanceof LeaseLostError) {
      deps.log(`job ${job.jobId}: lease lost, discarding output`);
      return "lease-lost";
    }
    const retryable = !/must be|is invalid|missing MP4/.test(message(error));
    try {
      await deps.queue.fail(job.jobId, job.leaseId, message(error), retryable);
    } catch (failError) {
      deps.log(`job ${job.jobId}: could not record failure (${message(failError)}); lease expiry will requeue it`);
    }
    return "failed";
  } finally {
    stopHeartbeat();
  }
}

/**
 * Poll loop with idle interval and exponential backoff while the queue is
 * unreachable. `shouldStop` is checked between cycles so SIGTERM drains
 * the current render instead of killing it mid-encode.
 */
export async function runReelWorkerLoop(
  config: Pick<OracleWorkerConfig, "pollIntervalMs" | "maxPollBackoffMs">,
  deps: ReelWorkerDeps,
  shouldStop: () => boolean,
): Promise<void> {
  let backoffMs = config.pollIntervalMs;
  while (!shouldStop()) {
    const outcome = await pollOnce(deps);
    if (outcome === "queue-unreachable") {
      await deps.sleep(backoffMs);
      backoffMs = Math.min(config.maxPollBackoffMs, backoffMs * 2);
    } else {
      backoffMs = config.pollIntervalMs;
      if (outcome === "idle") await deps.sleep(config.pollIntervalMs);
    }
  }
}

function requiredEnv(env: Record<string, string | undefined>, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function boundedIntEnv(
  env: Record<string, string | undefined>, name: string,
  fallback: number, min: number, max: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

async function assertOk(response: Response, action: string): Promise<void> {
  if (!response.ok) throw new Error(`Queue ${action} failed with HTTP ${response.status}`);
}

function message(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}
