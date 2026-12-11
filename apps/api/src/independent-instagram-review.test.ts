import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ReviewService, type CriticEvaluationPort, type ReviewRepository } from "@kairo/domain/review-service";
import type { CampaignRepository } from "@kairo/domain/campaign-service";
import type { ResearchRepository } from "@kairo/domain/research-service";
import { independentInstagramContextDigest, independentInstagramReview } from "./independent-instagram-review";
import { independentInstagramReviewFingerprint, type InstagramReviewSubject } from "./independent-instagram-review-binding";

const scope = { accountId: "owner", workspaceId: "workspace", brandId: "brand", campaignId: "campaign", assetId: "asset" };
const reviewTime = () => new Date("2026-12-10T12:00:00Z");
const baseMedia = { immutableVersionId: "rendition-1", kind: "image", sha256: "a".repeat(64) } as const;
const draft = { workspaceId: scope.workspaceId, brandId: scope.brandId, content: "Leave room for a detour.",
  versionId: "version-1", brandContextVersion: "context-1", supportingClaims: [],
  presentation: { channel: "instagram", format: "image" } } as const;
const criticDraft: Parameters<CriticEvaluationPort["evaluate"]>[0] = { ...draft, supportingClaims: [] };
const fingerprint = independentInstagramReviewFingerprint({
  ...scope, versionId: draft.versionId, brandContextVersion: draft.brandContextVersion,
  caption: draft.content, format: "image", media: baseMedia,
  reviewContextSha256: independentInstagramContextDigest(criticDraft),
});
function fixture(patch: { caption?: string; versionId?: string; assetId?: string; accountId?: string; noReceipt?: boolean;
  pin?: string; media?: InstagramReviewSubject["media"]; reel?: boolean; expired?: boolean; revision?: boolean; storageFailed?: boolean } = {}) {
  const rendition = patch.reel ? { ...baseMedia, kind: "video" as const } : baseMedia;
  const format = patch.reel ? "reel" : "image";
  const expectedFingerprint = patch.reel ? independentInstagramReviewFingerprint({
    ...scope, versionId: draft.versionId, brandContextVersion: draft.brandContextVersion,
    caption: draft.content, format, media: rendition,
    reviewContextSha256: independentInstagramContextDigest({ ...criticDraft, presentation: { channel: "instagram", format } }),
  }) : fingerprint;
  const receipt = JSON.stringify({ method: "independent-editorial-review", fingerprint: expectedFingerprint,
    reviewedAt: "2026-12-10T11:00:00Z", expiresAt: patch.expired ? "2026-12-10T12:00:00Z" : "2026-12-10T13:00:00Z",
    criteria: ["evidence", "brand-fit", "clarity", "visual-media", "format-fit"].map(key =>
      ({ key, verdict: patch.revision && key === "visual-media" ? "revision" : "pass", note: "Fixture observation" })) });
  const verifyMedia = vi.fn(async () => {
    if (patch.storageFailed) throw new Error("storage unavailable");
    return patch.media ?? rendition;
  });
  const independent = independentInstagramReview({ scope,
    ...(!patch.noReceipt ? { receipt, receiptPin: patch.pin ?? createHash("sha256").update(receipt).digest("hex") } : {}),
    verifyMedia, now: reviewTime });
  const critic = { evaluate: vi.fn(async () => ({ passed: true, score: 90, findings: [] })) };
  const id = patch.assetId ?? scope.assetId;
  const campaigns = { getCampaign: async () => ({ campaign: { workspaceId: scope.workspaceId }, assets: [{
    asset: { id, channel: "instagram", format, currentVersion: 1 },
    versions: [{ id: patch.versionId ?? draft.versionId, version: 1, content: patch.caption ?? draft.content, supportingClaimIds: [],
      libraryAssetRefs: [{ kind: rendition.kind, libraryAssetId: "library-media" }] }],
  }] }) } as unknown as CampaignRepository;
  const reviews = { saveReview: async (_account: string, value: unknown) => value, saveApproval: vi.fn() } as unknown as ReviewRepository;
  const svc = new ReviewService(campaigns, {} as ResearchRepository, reviews, critic, reviewTime, independent);
  return { critic, verifyMedia, reviews, run: () => svc.review(patch.accountId ?? scope.accountId, scope.brandId, scope.campaignId, id,
    { expectedVersion: 1, brandContextVersion: draft.brandContextVersion, revisionCycle: 0 }) };
}
describe("independent Instagram scoped readiness integration", () => {
  it.each([false, true])("uses a matching review without a model call or approval (Reel: %s)", async reel => {
    const f = fixture({ reel });
    expect((await f.run()).status).toBe("passed");
    expect(f.verifyMedia).toHaveBeenCalledOnce();
    expect(f.critic.evaluate).not.toHaveBeenCalled();
    expect(f.reviews.saveApproval).not.toHaveBeenCalled();
  });
  it.each([
    { caption: "Changed caption" }, { versionId: "version-2" }, { expired: true }, { noReceipt: true }, { pin: "0".repeat(64) },
    { media: { ...baseMedia, sha256: "b".repeat(64) } }, { storageFailed: true }, { accountId: "another-member" }, { revision: true },
  ])("blocks a selected draft without invoking the normal model: %j", async patch => {
    const f = fixture(patch);
    expect((await f.run()).status).toBe("revision-required");
    expect(f.critic.evaluate).not.toHaveBeenCalled();
    expect(f.reviews.saveApproval).not.toHaveBeenCalled();
  });
  it("preserves ordinary review outside the server-selected asset", async () => {
    const f = fixture({ assetId: "unrelated" });
    expect((await f.run()).status).toBe("passed");
    expect(f.verifyMedia).not.toHaveBeenCalled();
    expect(f.critic.evaluate).toHaveBeenCalledOnce();
  });
});
