import { describe, expect, it, vi } from "vitest";
import {
  DRAFT_SAVE_BACKOFF_MS,
  DRAFT_SAVE_DEADLINE_MS,
  DRAFT_SAVE_MAX_ATTEMPTS,
  isRetryableDraftSaveFailure,
  saveDraftWithRetry,
  type DraftSaveRetryInfo,
} from "./draft-save";

const payload = JSON.stringify({
  brandId: "brand-1",
  title: "Post",
  caption: "Caption",
  requestId: "123e4567-e89b-42d3-a456-426614174000",
});

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function harness(script: Array<Response | Error>) {
  const bodies: string[] = [];
  const sleeps: number[] = [];
  const retries: DraftSaveRetryInfo[] = [];
  let call = 0;
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
    bodies.push(String(init?.body));
    const next = script[Math.min(call++, script.length - 1)]!;
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return {
    bodies,
    sleeps,
    retries,
    fetcher,
    sleep: async (ms: number) => { sleeps.push(ms); },
    onRetry: (info: DraftSaveRetryInfo) => { retries.push(info); },
    calls: () => call,
  };
}

describe("draft save resilience (fresh 9133129 workspace-unavailable)", () => {
  it("retries an upstream 500 workspace failure with backoff, same payload/requestId", async () => {
    const h = harness([
      response(500, { error: "Kairo could not save this draft." }),
      response(201, { destination: "/content/c1/a1?brand=brand-1" }),
    ]);
    await expect(saveDraftWithRetry(payload, h)).resolves.toEqual({
      destination: "/content/c1/a1?brand=brand-1",
      engine: undefined,
      fallbackReason: undefined,
    });
    expect(h.calls()).toBe(2);
    // Byte-identical payload: same stable requestId, no duplicate draft.
    expect(h.bodies).toEqual([payload, payload]);
    expect(h.sleeps).toEqual([DRAFT_SAVE_BACKOFF_MS[0]]);
    expect(h.retries).toEqual([
      { attempt: 1, maxAttempts: DRAFT_SAVE_MAX_ATTEMPTS, delayMs: 600, reason: "Kairo could not confirm the save" },
    ]);
  });

  it("rides out a workspace-unavailable window across 503s instead of retrying instantly inside it", async () => {
    const h = harness([
      response(503, { error: "Workspace temporarily unavailable", retryable: true }),
      response(502, { error: "Kairo could not confirm the save. Retry to check the same draft.", retryable: true }),
      response(201, { destination: "/content/c1/a1?brand=brand-1", templateMedia: { engine: "canvix" } }),
    ]);
    await expect(saveDraftWithRetry(payload, h)).resolves.toMatchObject({
      destination: "/content/c1/a1?brand=brand-1",
      engine: "canvix",
    });
    expect(h.sleeps).toEqual([600, 1_500]);
    expect(h.retries.map((r) => r.reason)).toEqual([
      "Workspace temporarily unavailable",
      "Workspace temporarily unavailable",
    ]);
    expect(new Set(h.bodies).size).toBe(1);
  });

  it("retries timeout and network failures (unconfirmed save, same requestId checks the same draft)", async () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    const h = harness([
      timeout,
      new TypeError("fetch failed"),
      response(201, { destination: "/content/c1/a1?brand=brand-1" }),
    ]);
    await expect(saveDraftWithRetry(payload, h)).resolves.toMatchObject({
      destination: "/content/c1/a1?brand=brand-1",
    });
    expect(h.retries.map((r) => r.reason)).toEqual(["Save timed out", "Connection interrupted"]);
    expect(h.sleeps).toEqual([600, 1_500]);
  });

  it("retries an ok response with no destination instead of failing the owner", async () => {
    const h = harness([
      response(201, {}),
      response(201, { destination: "/content/c1/a1?brand=brand-1" }),
    ]);
    await expect(saveDraftWithRetry(payload, h)).resolves.toMatchObject({
      destination: "/content/c1/a1?brand=brand-1",
    });
    expect(h.calls()).toBe(2);
  });

  it("never retries deterministic failures and surfaces their message verbatim", async () => {
    for (const [status, error] of [
      [400, "Draft did not pass the admission eval (price-garble). Remove the claim/garble and save again."],
      [401, "Sign in to save this draft."],
      [404, "Brand not found"],
      [409, "This draft was already saved with different details."],
    ] as const) {
      const h = harness([response(status, { error })]);
      await expect(saveDraftWithRetry(payload, h)).rejects.toThrow(error);
      expect(h.calls()).toBe(1);
      expect(h.sleeps).toEqual([]);
      expect(h.retries).toEqual([]);
    }
  });

  it("exhausts bounded attempts, then fails honestly with a no-duplicate retry instruction", async () => {
    const h = harness([response(503, { error: "Workspace temporarily unavailable", retryable: true })]);
    await expect(saveDraftWithRetry(payload, h)).rejects.toThrow(
      /could not be confirmed after retrying.*no duplicate is created/,
    );
    expect(h.calls()).toBe(DRAFT_SAVE_MAX_ATTEMPTS);
    expect(h.sleeps).toEqual([...DRAFT_SAVE_BACKOFF_MS]);
    expect(new Set(h.bodies).size).toBe(1);
  });

  it("respects the overall save deadline: hanging attempts cannot extend it", async () => {
    let clock = 0;
    const h = harness([response(502, { error: "unavailable", retryable: true })]);
    const slowFetcher = (async (_url: string, init?: RequestInit) => {
      // Each attempt hangs for its full 30s per-attempt timeout.
      clock += 30_000;
      return h.fetcher(_url, init);
    }) as unknown as typeof fetch;
    await expect(saveDraftWithRetry(payload, {
      ...h,
      fetcher: slowFetcher,
      now: () => clock,
      sleep: async (ms: number) => { h.sleeps.push(ms); clock += ms; },
    })).rejects.toThrow(/could not be confirmed after retrying/);
    // Attempt 1 (30s) + backoff + attempt 2 (30s) reaches the 60s
    // deadline; no third attempt starts past it.
    expect(h.calls()).toBe(2);
    expect(clock).toBeLessThanOrEqual(DRAFT_SAVE_DEADLINE_MS + DRAFT_SAVE_BACKOFF_MS[0]);
  });

  it("classifies retryable vs deterministic statuses", () => {
    for (const status of [408, 429, 500, 502, 503, 504]) {
      expect(isRetryableDraftSaveFailure(status, null)).toBe(true);
    }
    for (const status of [400, 401, 403, 404, 409, 422]) {
      expect(isRetryableDraftSaveFailure(status, { error: "Workspace temporarily unavailable", retryable: true })).toBe(false);
    }
    expect(isRetryableDraftSaveFailure(418, { retryable: true })).toBe(true);
    expect(isRetryableDraftSaveFailure(418, { error: "Workspace temporarily unavailable" })).toBe(true);
    expect(isRetryableDraftSaveFailure(418, { error: "nope" })).toBe(false);
  });
});
