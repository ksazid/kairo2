import { describe, expect, it } from "vitest";
import {
  approveReelRenderJob,
  cancelReelRenderJob,
  completeReelRenderJob,
  createReelRenderJob,
  failReelRenderJob,
  fingerprintRenderInput,
  heartbeatReelRenderJob,
  isApprovedForPublish,
  isLeasable,
  leaseReelRenderJob,
  rejectReelRenderJob,
  requeueReelRenderJob,
  retryBackoffMs,
} from "./reel-render-job";

const T0 = "2026-12-13T02:00:00.000Z";
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

function queued() {
  return createReelRenderJob({
    id: "job-1", brandId: "brand-1", contentId: "content-1",
    idempotencyKey: "content-1:v3", input: { script: "Hello", template: "offer" }, at: T0,
  });
}
function leased() {
  return leaseReelRenderJob(queued(), { workerId: "oracle-1", leaseId: "lease-1", at: T0, leaseMs: 60_000 });
}
function rendered() {
  return completeReelRenderJob(leased(), {
    leaseId: "lease-1", at: "2026-12-13T02:01:00.000Z",
    outputHash: HASH_A, outputUrl: "https://cdn.example/job-1.mp4", durationSeconds: 18,
  });
}

describe("reel render job state machine", () => {
  it("fingerprints input independent of key order, sensitive to content", () => {
    expect(fingerprintRenderInput({ a: 1, b: { c: [1, 2] } }))
      .toBe(fingerprintRenderInput({ b: { c: [1, 2] }, a: 1 }));
    expect(fingerprintRenderInput({ a: 1 })).not.toBe(fingerprintRenderInput({ a: 2 }));
  });

  it("leases once, heartbeats, completes and hash-approves", () => {
    const job = leased();
    expect(job.status).toBe("leased");
    expect(job.attempt).toBe(1);
    expect(isLeasable(job, T0)).toBe(false);
    expect(() => leaseReelRenderJob(job, { workerId: "w2", leaseId: "l2", at: T0 })).toThrow(/not leasable/);

    const beating = heartbeatReelRenderJob(job, { leaseId: "lease-1", at: "2026-12-13T02:00:30.000Z", rendering: true });
    expect(beating.status).toBe("rendering");
    expect(beating.leaseExpiresAt).toBe("2026-12-13T02:05:30.000Z");
    expect(() => heartbeatReelRenderJob(job, { leaseId: "stale", at: T0 })).toThrow(/Stale lease/);

    const done = rendered();
    expect(done.status).toBe("awaiting-approval");
    expect(isApprovedForPublish(done)).toBe(false);

    const approved = approveReelRenderJob(done, { outputHash: HASH_A, approvedBy: "owner-1", at: "2026-12-13T02:02:00.000Z" });
    expect(approved.status).toBe("approved");
    expect(approved.approval?.outputHash).toBe(HASH_A);
    expect(isApprovedForPublish(approved)).toBe(true);
  });

  it("rejects approval of a stale hash after re-render", () => {
    const done = rendered();
    expect(() => approveReelRenderJob(done, { outputHash: HASH_B, approvedBy: "o", at: T0 }))
      .toThrow(/does not match/);
    // Reject -> requeue -> re-render with new bytes voids the old preview.
    const rejected = rejectReelRenderJob(done, { at: T0, reason: "hook is weak" });
    const again = leaseReelRenderJob(requeueReelRenderJob(rejected, { at: T0 }),
      { workerId: "oracle-1", leaseId: "lease-2", at: T0 });
    expect(again.outputHash).toBeUndefined();
    const rerendered = completeReelRenderJob(again, {
      leaseId: "lease-2", at: T0, outputHash: HASH_B, outputUrl: "https://cdn.example/job-1-v2.mp4",
    });
    expect(() => approveReelRenderJob(rerendered, { outputHash: HASH_A, approvedBy: "o", at: T0 }))
      .toThrow(/does not match/);
    expect(isApprovedForPublish(
      approveReelRenderJob(rerendered, { outputHash: HASH_B, approvedBy: "o", at: T0 }))).toBe(true);
  });

  it("reclaims an expired lease and rejects the stale holder", () => {
    const job = leased(); // expires 02:01
    expect(isLeasable(job, "2026-12-13T02:00:59.000Z")).toBe(false);
    expect(isLeasable(job, "2026-12-13T02:01:00.000Z")).toBe(true);
    const reclaimed = leaseReelRenderJob(job, { workerId: "oracle-2", leaseId: "lease-9", at: "2026-12-13T02:02:00.000Z" });
    expect(reclaimed.attempt).toBe(2);
    expect(reclaimed.history.at(-1)?.type).toBe("lease-reclaimed");
    expect(() => completeReelRenderJob(reclaimed, {
      leaseId: "lease-1", at: T0, outputHash: HASH_A, outputUrl: "x",
    })).toThrow(/Stale lease/);
  });

  it("backs off retries deterministically and dead-letters when exhausted", () => {
    let job = leased();
    expect(retryBackoffMs(job)).toBe(retryBackoffMs(job));
    job = failReelRenderJob(job, { leaseId: "lease-1", at: T0, error: "ffmpeg exited 1" });
    expect(job.status).toBe("failed");
    expect(job.nextAttemptAt! > T0).toBe(true);
    expect(isLeasable(job, T0)).toBe(false);
    expect(isLeasable(job, job.nextAttemptAt!)).toBe(true);

    job = leaseReelRenderJob(job, { workerId: "oracle-1", leaseId: "lease-2", at: job.nextAttemptAt! });
    job = failReelRenderJob(job, { leaseId: "lease-2", at: T0, error: "boom" });
    job = leaseReelRenderJob(job, { workerId: "oracle-1", leaseId: "lease-3", at: job.nextAttemptAt! });
    job = failReelRenderJob(job, { leaseId: "lease-3", at: T0, error: "boom again" });
    expect(job.status).toBe("dead");
    expect(isLeasable(job, "2027-01-01T00:00:00.000Z")).toBe(false);
    expect(requeueReelRenderJob(job, { at: T0 }).attempt).toBe(0);
  });

  it("non-retryable failure dead-letters immediately; cancel guards terminal states", () => {
    const dead = failReelRenderJob(leased(), { leaseId: "lease-1", at: T0, error: "bad input", retryable: false });
    expect(dead.status).toBe("dead");
    expect(cancelReelRenderJob(queued(), { at: T0 }).status).toBe("cancelled");
    const approved = approveReelRenderJob(rendered(), { outputHash: HASH_A, approvedBy: "o", at: T0 });
    expect(() => cancelReelRenderJob(approved, { at: T0 })).toThrow(/cannot be cancelled/);
  });

  it("validates hashes, attempts and timestamps", () => {
    expect(() => completeReelRenderJob(leased(), { leaseId: "lease-1", at: T0, outputHash: "xyz", outputUrl: "x" }))
      .toThrow(/SHA-256/);
    expect(() => createReelRenderJob({
      id: "j", brandId: "b", contentId: "c", idempotencyKey: "k", input: {}, maxAttempts: 0, at: T0,
    })).toThrow(/maxAttempts/);
    expect(() => createReelRenderJob({
      id: "j", brandId: "b", contentId: "c", idempotencyKey: "k", input: {}, at: "not-a-date",
    })).toThrow(/ISO/);
  });
});
