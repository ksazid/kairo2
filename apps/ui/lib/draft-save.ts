/** Draft-save resilience (fresh 9133129: "workspace unavailable"
 *  transient failed first save 0/3 for some brands, manual retry
 *  later saved 15/15 eventual).
 *
 *  Root cause: the setup save retried only once, immediately, with
 *  no backoff, and only on 502/503 — so a transient that surfaced
 *  as an upstream 500 (workspace/brand lookup throwing while the
 *  API/DB woke) was never retried at all, and a 502/503 retry
 *  fired inside the same unavailable window and failed with it.
 *
 *  Fix: bounded auto-retry with backoff on workspace-unavailable /
 *  408 / 429 / 500 / 502 / 503 / 504 / timeout / network failure,
 *  always re-sending the byte-identical payload, so the stable
 *  requestId keeps the manual-draft endpoint idempotent and a
 *  retry can never create a duplicate draft. Deterministic
 *  failures (400 validation/truth gate, 401, 403, 404, 409
 *  already-saved-with-different-details) are never retried.
 *
 *  Deadline: one overall budget for the whole save, equal to the
 *  previous worst case (2 attempts x 30s), so resilience never
 *  makes a save hang longer than before. Fast-failing transients
 *  (the observed defect) recover inside the backoff window;
 *  a hanging attempt still gets its full per-attempt timeout,
 *  and no retry starts unless it fits inside the deadline.
 *  OLD PATH DISABLED 2026-12-20: single immediate retry on
 *  502/503 only, owner had to retry by hand. */
export const DRAFT_SAVE_DEADLINE_MS = 60_000;
export const DRAFT_SAVE_ATTEMPT_TIMEOUT_MS = 30_000;
export const DRAFT_SAVE_BACKOFF_MS = [600, 1_500, 3_500] as const;
export const DRAFT_SAVE_MAX_ATTEMPTS = DRAFT_SAVE_BACKOFF_MS.length + 1;
/** A retry needs at least this much deadline left to be worth starting. */
const MIN_RETRY_WINDOW_MS = 1_000;

export interface DraftSaveResult {
  destination: string;
  engine?: string;
  fallbackReason?: string;
}

export interface DraftSaveRetryInfo {
  /** Attempt that just failed (1-based). */
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  /** Honest, owner-readable reason for the retry. */
  reason: string;
}

type DraftSaveBody = {
  destination?: string;
  error?: string;
  code?: string;
  retryable?: boolean;
  templateMedia?: { engine?: string; fallbackReason?: string };
} | null;

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const NEVER_RETRY_STATUS = new Set([400, 401, 403, 404, 409, 422]);

export function isRetryableDraftSaveFailure(status: number, body: DraftSaveBody): boolean {
  if (NEVER_RETRY_STATUS.has(status)) return false;
  if (RETRYABLE_STATUS.has(status)) return true;
  if (body?.retryable === true) return true;
  // Workspace-unavailable wording from any layer, unless the status
  // already proved the failure deterministic (handled above).
  return /workspace[^.]{0,40}unavailable|temporarily unavailable/i.test(body?.error ?? "");
}

function retryReason(status: number | undefined, body: DraftSaveBody, failure: unknown): string {
  if (failure !== undefined) {
    const name = failure instanceof Error ? failure.name : "";
    return name === "TimeoutError" || name === "AbortError"
      ? "Save timed out"
      : "Connection interrupted";
  }
  if (status !== undefined && status !== 500) return "Workspace temporarily unavailable";
  if (/unavailable/i.test(body?.error ?? "")) return "Workspace temporarily unavailable";
  return "Kairo could not confirm the save";
}

export async function saveDraftWithRetry(
  payload: string,
  opts: {
    fetcher?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    deadlineMs?: number;
    attemptTimeoutMs?: number;
    backoffMs?: readonly number[];
    onRetry?: (info: DraftSaveRetryInfo) => void;
  } = {},
): Promise<DraftSaveResult> {
  const fetcher = opts.fetcher ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => Date.now());
  const deadlineMs = opts.deadlineMs ?? DRAFT_SAVE_DEADLINE_MS;
  const attemptTimeoutMs = opts.attemptTimeoutMs ?? DRAFT_SAVE_ATTEMPT_TIMEOUT_MS;
  const backoffMs = opts.backoffMs ?? DRAFT_SAVE_BACKOFF_MS;
  const maxAttempts = backoffMs.length + 1;
  const startedAt = now();
  let lastError: Error | undefined;
  let lastWasRetryable = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const remaining = deadlineMs - (now() - startedAt);
    if (attempt > 1 && remaining < MIN_RETRY_WINDOW_MS) break;
    let status: number | undefined;
    let body: DraftSaveBody = null;
    let failure: unknown;
    try {
      const response = await fetcher("/api/content/manual-draft", {
        method: "POST",
        // Per-attempt timeout never exceeds the overall deadline.
        signal: AbortSignal.timeout(Math.max(1, Math.min(attemptTimeoutMs, remaining))),
        headers: { "content-type": "application/json" },
        // Byte-identical payload every attempt: same stable
        // requestId, so the endpoint returns the same draft
        // instead of creating a duplicate.
        body: payload,
      });
      status = response.status;
      body = await response.json().catch(() => null) as DraftSaveBody;
      if (response.ok && body?.destination?.startsWith("/content/")) {
        return {
          destination: body.destination,
          engine: body.templateMedia?.engine,
          fallbackReason: body.templateMedia?.fallbackReason,
        };
      }
      // An ok response without a destination is an unconfirmed
      // save: retrying with the same requestId checks the same
      // draft rather than failing the owner.
      lastWasRetryable = response.ok || isRetryableDraftSaveFailure(status, body);
      lastError = new Error(body?.error || "The save could not be confirmed. Retry to check the same draft.");
    } catch (thrown) {
      // Timeout / network failure: the save may or may not have
      // landed; the same requestId makes the retry a safe check.
      failure = thrown;
      lastWasRetryable = true;
      lastError = thrown instanceof Error
        ? thrown
        : new Error("The save could not be confirmed. Retry to check the same draft.");
    }
    if (!lastWasRetryable || attempt === maxAttempts) break;
    const delayMs = backoffMs[attempt - 1]!;
    // Respect the deadline: never start a retry that cannot fit.
    if (deadlineMs - (now() - startedAt) < delayMs + MIN_RETRY_WINDOW_MS) break;
    opts.onRetry?.({ attempt, maxAttempts, delayMs, reason: retryReason(status, body, failure) });
    await sleep(delayMs);
  }

  if (lastWasRetryable) {
    throw new Error(
      "The save could not be confirmed after retrying — the workspace may still be unavailable. "
      + "Tap Save again; it checks the same draft, so no duplicate is created.",
    );
  }
  throw lastError ?? new Error("The save could not be confirmed. Retry to check the same draft.");
}
