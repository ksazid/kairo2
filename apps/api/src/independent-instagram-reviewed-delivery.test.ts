import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { ApprovedMediaPublishingWorker, DeterministicPublishingWorker, PublishingJobRunner, type PublishingJob } from "@kairo/worker/publishing";
import { InstagramProfessionalAdapter } from "@kairo/worker/publishing-adapters";
import { PgApprovedMediaDelivery } from "./approved-media-delivery-postgres";
import { independentInstagramReviewedDelivery } from "./independent-instagram-reviewed-delivery";
import { privatePublishingFingerprint } from "./private-publishing-fingerprint";

const now = () => new Date("2026-12-10T12:00:00Z");
const url = "https://objects.example.test/bucket/instagram-review-renditions/scope/digest";
const scope = { workspaceId: "ws", brandId: "duke", campaignId: "campaign", assetId: "asset" };
const binding = { versionId: "v1", approvalId: "approval", accountRef: "123456", channelAccountId: "connected",
  caption: "Leave room for a detour.", libraryAssetId: "media", sha256: "a".repeat(64), sizeBytes: 1200 };

function fixture(format: "image" | "reel", changes: { noApproval?: boolean; oldVersion?: boolean; staleReview?: boolean;
  lateExpiry?: boolean; otherDestination?: boolean; badBytes?: boolean; differentAsset?: boolean } = {}) {
  const block = format === "image" ? { kind: "image" as const, mime_type: "image/jpeg" } : { kind: "video" as const, mime_type: "video/mp4" };
  const row = { ...block, id: "media-version", library_asset_id: binding.libraryAssetId,
    object_key: "mutable-original", size_bytes: binding.sizeBytes, checksum: null,
    workspace_id: scope.workspaceId, brand_id: scope.brandId, campaign_id: scope.campaignId,
    asset_id: changes.differentAsset ? "other" : scope.assetId,
    version_id: changes.oldVersion ? "v2" : binding.versionId, approval_id: binding.approvalId,
    account_ref: changes.otherDestination ? "654321" : binding.accountRef,
    channel_account_id: binding.channelAccountId, content: binding.caption };
  const fingerprint = privatePublishingFingerprint(row);
  const oldSigner = { sign: vi.fn(async () => "https://objects.example.test/mutable-original") };
  const verifiedRenditionUrl = vi.fn(async () => {
    if (changes.badBytes) throw new Error("hash mismatch");
    return url;
  });
  const reviewStillValid = vi.fn().mockResolvedValue(!changes.staleReview);
  if (changes.lateExpiry) reviewStillValid.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const guard = independentInstagramReviewedDelivery({ scope, binding: { ...binding, format }, reviewStillValid, verifiedRenditionUrl });
  const query = vi.fn(async () => ({ rows: changes.noApproval ? [] : [row] }));
  const db = { query } as unknown as Pool;
  const delivery = new PgApprovedMediaDelivery(db, oldSigner, 900, now, "private-fixture", guard);
  const meta = vi.fn<typeof fetch>(async (input, _init) => {
    const path = String(input);
    if (path.endsWith("/media")) return Response.json({ id: "container" });
    if (path.includes("?fields=status_code")) return Response.json({ status_code: "FINISHED" });
    if (path.endsWith("/media_publish")) return Response.json({ id: "post-id" });
    if (path.endsWith("/post-id?fields=permalink")) return Response.json({ permalink: "https://www.instagram.com/p/fixture/" });
    throw new Error("unexpected Meta request");
  });
  const worker = new ApprovedMediaPublishingWorker(
    new DeterministicPublishingWorker([new InstagramProfessionalAdapter({ resolve: async () => "fixture-token" }, "v24.0", meta)]),
    delivery, now,
  );
  const job: PublishingJob = { commandId: "command", versionId: row.version_id, approvedAssetVersionId: row.id,
    approvedMediaFingerprint: fingerprint, attemptId: "1", attemptNumber: 1, leaseOwner: "fixture",
    idempotencyKey: "fixture-key", channel: "instagram", accountRef: row.account_ref, credentialRef: "fixture",
    contentType: format, content: row.content, mediaUrls: [] };
  return { job, worker, query, meta, oldSigner, verifiedRenditionUrl };
}

describe("approved private Instagram dispatch with exact independently reviewed media", () => {
  it.each(["image", "reel"] as const)("sends only the exact rendition for an approved %s and records the simulated receipt", async format => {
    const f = fixture(format);
    const store = { claimNext: vi.fn().mockResolvedValueOnce(f.job).mockResolvedValueOnce(null), settle: vi.fn() };
    const runner = new PublishingJobRunner(store, f.worker, "fixture", 60, now);
    expect(await runner.runOnce()).toBe(true);
    expect(await runner.runOnce()).toBe(false);
    expect(f.oldSigner.sign).not.toHaveBeenCalled();
    expect(f.verifiedRenditionUrl).toHaveBeenCalledExactlyOnceWith({
      workspaceId: "ws", brandId: "duke", sha256: binding.sha256, sizeBytes: binding.sizeBytes,
      contentType: format === "image" ? "image/jpeg" : "video/mp4",
    }, 900);
    const create = f.meta.mock.calls.find(([input]) => String(input).endsWith("/media"));
    expect(JSON.parse(String(create?.[1]?.body))).toMatchObject({
      [format === "image" ? "image_url" : "video_url"]: url, caption: binding.caption,
    });
    expect(f.meta.mock.calls.filter(([input]) => String(input).endsWith("/media_publish"))).toHaveLength(1);
    expect(store.settle).toHaveBeenCalledExactlyOnceWith(f.job, expect.objectContaining({
      status: "published", externalPostId: "post-id", publishedUrl: "https://www.instagram.com/p/fixture/",
    }), now().toISOString());
  });
  it.each([{ noApproval: true }, { oldVersion: true }, { staleReview: true }, { lateExpiry: true },
    { otherDestination: true }, { badBytes: true }])("does not call Meta or fall back: %j", async changes => {
    const f = fixture("image", changes);
    expect(await f.worker.execute(f.job)).toMatchObject({ status: "failed", failureCode: "approved-media-unavailable" });
    expect(f.meta).not.toHaveBeenCalled();
    expect(f.oldSigner.sign).not.toHaveBeenCalled();
  });
  it("does not change ordinary delivery for unselected drafts", async () => {
    const f = fixture("image", { differentAsset: true });
    expect(await f.worker.execute(f.job)).toMatchObject({ status: "published", externalPostId: "post-id" });
    expect(f.oldSigner.sign).toHaveBeenCalledOnce();
    expect(f.verifiedRenditionUrl).not.toHaveBeenCalled();
  });
});
