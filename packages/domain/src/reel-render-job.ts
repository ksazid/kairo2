/**
 * Reel render-job queue domain: lease / retry / hash-approval state machine.
 *
 * Pure and deterministic — every transition takes an explicit `at` timestamp
 * so the API, the Oracle worker and tests all agree on the rules without a
 * clock. Persistence (Postgres row, `SELECT ... FOR UPDATE SKIP LOCKED`)
 * lives in the API; this module owns what a legal transition is.
 *
 * Safety rules encoded here:
 * - A job is leased to exactly one worker at a time; only the lease holder
 *   (matching leaseId) may heartbeat, complete or fail it.
 * - An expired lease may be reclaimed, but the stale holder's late
 *   complete/fail is rejected — it can never overwrite a newer attempt.
 * - Approval is bound to the exact rendered bytes: approving requires the
 *   SHA-256 of the output the owner previewed. A re-render produces a new
 *   hash and invalidates any earlier approval, so what was approved is
 *   always what would publish. Nothing here publishes.
 * - Retries are bounded with exponential backoff; exhausting attempts
 *   dead-letters the job instead of looping forever on a free worker.
 */

export type ReelRenderJobStatus =
  | "queued"
  | "leased"
  | "rendering"
  | "awaiting-approval"
  | "approved"
  | "rejected"
  | "failed"
  | "dead"
  | "cancelled";

export interface ReelRenderJobEvent {
  at: string;
  type: string;
  detail?: string;
}

export interface ReelRenderApproval {
  outputHash: string;
  inputFingerprint: string;
  approvedBy: string;
  at: string;
}

export interface ReelRenderJob {
  id: string;
  brandId: string;
  /** Draft/content item this render belongs to. */
  contentId: string;
  /** Caller-supplied dedupe key: same key + same input = same job. */
  idempotencyKey: string;
  /** Stable fingerprint of the render input (script, template, assets). */
  inputFingerprint: string;
  status: ReelRenderJobStatus;
  attempt: number;
  maxAttempts: number;
  workerId?: string;
  leaseId?: string;
  leaseExpiresAt?: string;
  /** Earliest time a failed job may be leased again (backoff). */
  nextAttemptAt?: string;
  /** SHA-256 (hex) of the rendered MP4 the owner previews. */
  outputHash?: string;
  outputUrl?: string;
  durationSeconds?: number;
  approval?: ReelRenderApproval;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
  history: ReelRenderJobEvent[];
}

export class ReelRenderJobError extends Error {
  readonly code = "reel_render_job_error";
}

const SHA256_HEX = /^[a-f0-9]{64}$/;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_LEASE_MS = 5 * 60_000;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 15 * 60_000;

/**
 * Stable, order-independent fingerprint of a render input. This is a
 * change-detection fingerprint, not a security hash — the output approval
 * hash is a real SHA-256 supplied by the worker.
 */
export function fingerprintRenderInput(input: unknown): string {
  const canonical = canonicalJson(input);
  // cyrb53 pair => 106-bit-ish hex fingerprint, deterministic across runtimes.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fp-${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export interface CreateReelRenderJobInput {
  id: string;
  brandId: string;
  contentId: string;
  idempotencyKey: string;
  input: unknown;
  maxAttempts?: number;
  at: string;
}

export function createReelRenderJob(input: CreateReelRenderJobInput): ReelRenderJob {
  const id = required(input.id, "id");
  const maxAttempts = input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new ReelRenderJobError("maxAttempts must be an integer between 1 and 10");
  }
  parseTime(input.at, "at");
  return {
    id,
    brandId: required(input.brandId, "brandId"),
    contentId: required(input.contentId, "contentId"),
    idempotencyKey: required(input.idempotencyKey, "idempotencyKey"),
    inputFingerprint: fingerprintRenderInput(input.input),
    status: "queued",
    attempt: 0,
    maxAttempts,
    createdAt: input.at,
    updatedAt: input.at,
    history: [{ at: input.at, type: "queued" }],
  };
}

/** True when a worker may lease this job right now. */
export function isLeasable(job: ReelRenderJob, at: string): boolean {
  const now = parseTime(at, "at");
  switch (job.status) {
    case "queued":
      return true;
    case "failed":
      return !job.nextAttemptAt || parseTime(job.nextAttemptAt, "nextAttemptAt") <= now;
    case "leased":
    case "rendering":
      // Reclaim only after the lease expires (worker died / VM reclaimed).
      return !!job.leaseExpiresAt && parseTime(job.leaseExpiresAt, "leaseExpiresAt") <= now;
    default:
      return false;
  }
}

export interface LeaseReelRenderJobInput {
  workerId: string;
  leaseId: string;
  at: string;
  leaseMs?: number;
}

export function leaseReelRenderJob(job: ReelRenderJob, input: LeaseReelRenderJobInput): ReelRenderJob {
  if (!isLeasable(job, input.at)) {
    throw new ReelRenderJobError(`Job ${job.id} is not leasable in status ${job.status}`);
  }
  const leaseMs = input.leaseMs ?? DEFAULT_LEASE_MS;
  if (!Number.isInteger(leaseMs) || leaseMs < 1_000 || leaseMs > 60 * 60_000) {
    throw new ReelRenderJobError("leaseMs must be between 1000 and 3600000");
  }
  const reclaimed = job.status === "leased" || job.status === "rendering";
  return transition(job, input.at, reclaimed ? "lease-reclaimed" : "leased", {
    status: "leased",
    workerId: required(input.workerId, "workerId"),
    leaseId: required(input.leaseId, "leaseId"),
    leaseExpiresAt: new Date(parseTime(input.at, "at") + leaseMs).toISOString(),
    attempt: job.attempt + 1,
    nextAttemptAt: undefined,
    // A new attempt renders fresh bytes: any previous output/approval is void.
    outputHash: undefined,
    outputUrl: undefined,
    approval: undefined,
  });
}

export function heartbeatReelRenderJob(
  job: ReelRenderJob,
  input: { leaseId: string; at: string; leaseMs?: number; rendering?: boolean },
): ReelRenderJob {
  assertLeaseHolder(job, input.leaseId);
  const leaseMs = input.leaseMs ?? DEFAULT_LEASE_MS;
  return transition(job, input.at, "heartbeat", {
    status: input.rendering ? "rendering" : job.status,
    leaseExpiresAt: new Date(parseTime(input.at, "at") + leaseMs).toISOString(),
  });
}

export interface CompleteReelRenderJobInput {
  leaseId: string;
  at: string;
  /** SHA-256 hex of the exact MP4 bytes produced. */
  outputHash: string;
  outputUrl: string;
  durationSeconds?: number;
}

export function completeReelRenderJob(job: ReelRenderJob, input: CompleteReelRenderJobInput): ReelRenderJob {
  assertLeaseHolder(job, input.leaseId);
  if (!SHA256_HEX.test(input.outputHash)) {
    throw new ReelRenderJobError("outputHash must be a lowercase SHA-256 hex digest");
  }
  if (input.durationSeconds !== undefined &&
      (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0 || input.durationSeconds > 600)) {
    throw new ReelRenderJobError("durationSeconds must be between 0 and 600");
  }
  return transition(job, input.at, "rendered", {
    status: "awaiting-approval",
    outputHash: input.outputHash,
    outputUrl: required(input.outputUrl, "outputUrl"),
    ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
    workerId: undefined,
    leaseId: undefined,
    leaseExpiresAt: undefined,
    approval: undefined,
    lastError: undefined,
  });
}

/** Exponential backoff with deterministic per-job jitter (no Math.random). */
export function retryBackoffMs(job: Pick<ReelRenderJob, "id" | "attempt">): number {
  const exponential = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, job.attempt - 1));
  let seed = 0;
  for (const ch of job.id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const jitter = seed % 10_000; // 0–10s, stable for a given job
  return exponential + jitter;
}

export function failReelRenderJob(
  job: ReelRenderJob,
  input: { leaseId: string; at: string; error: string; retryable?: boolean },
): ReelRenderJob {
  assertLeaseHolder(job, input.leaseId);
  const error = boundedError(input.error);
  const exhausted = input.retryable === false || job.attempt >= job.maxAttempts;
  if (exhausted) {
    return transition(job, input.at, "dead", {
      status: "dead",
      lastError: error,
      workerId: undefined,
      leaseId: undefined,
      leaseExpiresAt: undefined,
      nextAttemptAt: undefined,
    }, error);
  }
  const nextAttemptAt = new Date(parseTime(input.at, "at") + retryBackoffMs(job)).toISOString();
  return transition(job, input.at, "failed", {
    status: "failed",
    lastError: error,
    nextAttemptAt,
    workerId: undefined,
    leaseId: undefined,
    leaseExpiresAt: undefined,
  }, error);
}

/**
 * Owner approves the exact previewed bytes. The hash the owner saw must
 * match the stored output hash — approving a stale preview after a
 * re-render is rejected instead of silently approving different bytes.
 */
export function approveReelRenderJob(
  job: ReelRenderJob,
  input: { outputHash: string; approvedBy: string; at: string },
): ReelRenderJob {
  if (job.status !== "awaiting-approval" || !job.outputHash) {
    throw new ReelRenderJobError(`Job ${job.id} has no rendered output awaiting approval (status ${job.status})`);
  }
  if (input.outputHash !== job.outputHash) {
    throw new ReelRenderJobError("Approval hash does not match the rendered output — preview the current render and approve again");
  }
  parseTime(input.at, "at");
  return transition(job, input.at, "approved", {
    status: "approved",
    approval: {
      outputHash: job.outputHash,
      inputFingerprint: job.inputFingerprint,
      approvedBy: required(input.approvedBy, "approvedBy"),
      at: input.at,
    },
  });
}

export function rejectReelRenderJob(
  job: ReelRenderJob,
  input: { at: string; reason?: string },
): ReelRenderJob {
  if (job.status !== "awaiting-approval" && job.status !== "approved") {
    throw new ReelRenderJobError(`Job ${job.id} cannot be rejected in status ${job.status}`);
  }
  return transition(job, input.at, "rejected", {
    status: "rejected",
    approval: undefined,
  }, input.reason ? boundedError(input.reason) : undefined);
}

/** Re-queue a rejected/dead/failed job for a fresh render (approval void). */
export function requeueReelRenderJob(job: ReelRenderJob, input: { at: string }): ReelRenderJob {
  if (job.status !== "rejected" && job.status !== "dead" && job.status !== "failed" && job.status !== "approved") {
    throw new ReelRenderJobError(`Job ${job.id} cannot be re-queued in status ${job.status}`);
  }
  parseTime(input.at, "at");
  return transition(job, input.at, "requeued", {
    status: "queued",
    attempt: 0,
    nextAttemptAt: undefined,
    outputHash: undefined,
    outputUrl: undefined,
    approval: undefined,
    lastError: undefined,
  });
}

export function cancelReelRenderJob(job: ReelRenderJob, input: { at: string }): ReelRenderJob {
  if (job.status === "approved" || job.status === "cancelled" || job.status === "dead") {
    throw new ReelRenderJobError(`Job ${job.id} cannot be cancelled in status ${job.status}`);
  }
  parseTime(input.at, "at");
  return transition(job, input.at, "cancelled", {
    status: "cancelled",
    workerId: undefined,
    leaseId: undefined,
    leaseExpiresAt: undefined,
    approval: undefined,
  });
}

/** Publish gate: only an approval whose hash still matches may publish. */
export function isApprovedForPublish(job: ReelRenderJob): boolean {
  return job.status === "approved" &&
    !!job.approval &&
    !!job.outputHash &&
    job.approval.outputHash === job.outputHash &&
    job.approval.inputFingerprint === job.inputFingerprint;
}

function assertLeaseHolder(job: ReelRenderJob, leaseId: string): void {
  if (job.status !== "leased" && job.status !== "rendering") {
    throw new ReelRenderJobError(`Job ${job.id} is not leased (status ${job.status})`);
  }
  if (!leaseId || leaseId !== job.leaseId) {
    throw new ReelRenderJobError(`Stale lease for job ${job.id}: another worker holds the current lease`);
  }
}

function transition(
  job: ReelRenderJob,
  at: string,
  type: string,
  patch: Partial<ReelRenderJob>,
  detail?: string,
): ReelRenderJob {
  return {
    ...job,
    ...patch,
    updatedAt: at,
    history: [...job.history, { at, type, ...(detail ? { detail } : {}) }].slice(-50),
  };
}

function required(value: string, name: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 500) {
    throw new ReelRenderJobError(`${name} is required`);
  }
  return value.trim();
}

function boundedError(value: string): string {
  return (typeof value === "string" ? value : "render failed")
    .replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 500) || "render failed";
}

function parseTime(value: string, name: string): number {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) throw new ReelRenderJobError(`${name} must be an ISO timestamp`);
  return ms;
}
