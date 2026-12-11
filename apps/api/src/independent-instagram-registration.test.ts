import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { CampaignRepository } from "@kairo/domain/campaign-service";
import type { ReviewRepository } from "@kairo/domain/review-service";
import { PublishingService, type PublishingRepository } from "@kairo/domain/publishing-service";
import type { KairoRepository } from "@kairo/domain";
import type { PublishCommand } from "@kairo/domain/publishing";
import { independentInstagramContextDigest } from "./independent-instagram-review";
import { independentInstagramReviewFingerprint } from "./independent-instagram-review-binding";
import { bindIndependentInstagramPilot, exactInstagramEnqueueGuard, readIndependentInstagramRegistration, type IndependentInstagramRegistration } from "./independent-instagram-registration";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const receipt = '{"method":"independent-editorial-review"}';
const registration: IndependentInstagramRegistration = {
  scope: { accountId: "owner", workspaceId: "ws", brandId: "duke", campaignId: "campaign", assetId: "asset" },
  binding: { format: "image", versionId: "version", channelAccountId: "channel", accountRef: "123456",
    libraryAssetId: "media", caption: "Leave room for a detour.", sha256: "a".repeat(64), sizeBytes: 1200 },
  reviewReceipt: receipt, reviewReceiptPin: hash(receipt),
};
const timestamp = "2026-12-10T12:00:00Z";

function fixture(options: { noApproval?: boolean; otherAccount?: boolean; caption?: string; generated?: boolean; noMedia?: boolean } = {}) {
  const { scope, binding } = registration;
  const approvedAccount = options.otherAccount ? "789012" : binding.accountRef;
  let saved: PublishCommand | undefined;
  const save = vi.fn(async (_account: string, value: PublishCommand) => saved = value);
  const channel = { id: binding.channelAccountId, accountRef: approvedAccount, workspaceId: scope.workspaceId, brandId: scope.brandId,
    channel: "instagram", capabilities: ["publish-image"], status: "connected" };
  const rep = {
    getChannelAccount: async () => channel, getCommandByApproval: async () => saved, saveCommand: save,
    bindPrivateMedia: async () => ({ assetId: "private-version", fingerprint: "b".repeat(64), kind: "image" }),
  } as unknown as PublishingRepository;
  const reviews = {
    getApprovalForDestination: async () => options.noApproval ? null : ({
      id: "approval", ...scope, versionId: binding.versionId, version: 1,
      destination: { accountRef: approvedAccount, channel: "instagram" },
    }),
  } as unknown as ReviewRepository;
  const camps = {
    getCampaign: async () => ({ assets: [{
      asset: { id: scope.assetId, channel: "instagram", format: "image", currentVersion: 1 }, versions: [{
        id: binding.versionId, content: options.caption ?? binding.caption,
        libraryAssetRefs: options.noMedia ? [] : [{ libraryAssetId: binding.libraryAssetId, kind: "image",
          ...(options.generated ? { previewRef: "https://example.test/alternative.jpg" } : {}) }],
      }],
    }] }),
  } as unknown as CampaignRepository;
  const service = new PublishingService({} as KairoRepository, camps, reviews, rep, () => new Date(timestamp), true,
    exactInstagramEnqueueGuard(registration));
  type Request = Parameters<PublishingService["schedule"]>[4];
  return { save, run: (override: Partial<Request> = {}) => service.schedule(scope.accountId, scope.brandId, scope.campaignId,
    scope.assetId, { channelAccountId: binding.channelAccountId, contentType: "image", ...override }) };
}

describe("shared server registration for the scoped Instagram pilot", () => {
  it("is disabled when absent and rejects changed or partially configured pins", () => {
    const raw = JSON.stringify(registration);
    expect(readIndependentInstagramRegistration()).toBeNull();
    expect(readIndependentInstagramRegistration(raw, hash(raw))).toEqual(registration);
    expect(() => readIndependentInstagramRegistration(raw)).toThrow("registration is invalid");
    expect(() => readIndependentInstagramRegistration(raw + " ", hash(raw))).toThrow("registration is invalid");
    const wrongReceipt = JSON.stringify({ ...registration, reviewReceipt: "{}" });
    expect(() => readIndependentInstagramRegistration(wrongReceipt, hash(wrongReceipt))).toThrow("registration is invalid");
  });
  it("uses one rendition identity across review and approved dispatch without granting approval", async () => {
    const { scope, binding } = registration;
    const draft = { workspaceId: scope.workspaceId, brandId: scope.brandId, content: binding.caption, versionId: binding.versionId,
      brandContextVersion: "brand:current", supportingClaims: [], presentation: { channel: "instagram" as const, format: "image" } };
    const exact = independentInstagramReviewFingerprint({ ...scope, versionId: binding.versionId,
      brandContextVersion: draft.brandContextVersion, caption: binding.caption, format: binding.format,
      reviewContextSha256: independentInstagramContextDigest(draft),
      media: { immutableVersionId: binding.libraryAssetId + ":" + binding.sha256, sha256: binding.sha256, kind: "image" },
    });
    const good = JSON.stringify({ method: "independent-editorial-review", fingerprint: exact,
      reviewedAt: "2026-12-10T11:00:00Z", expiresAt: "2026-12-10T13:00:00Z",
      criteria: ["evidence", "brand-fit", "clarity", "visual-media", "format-fit"].map(key => ({ key, verdict: "pass", note: "Fixture observation" })) });
    const verifiedUrl = vi.fn<Parameters<typeof bindIndependentInstagramPilot>[1]["verifiedUrl"]>(async () => "https://objects.example.test/bucket/reviewed");
    const configured = bindIndependentInstagramPilot({ ...registration, reviewReceipt: good, reviewReceiptPin: hash(good) }, {
      now: () => new Date(timestamp), verifiedUrl, reviewStillValid: async () => true,
    });
    const review = await configured.review.evaluate({ ...scope, draft,
      media: [{ libraryAssetId: binding.libraryAssetId, kind: "image" }] as unknown as Parameters<typeof configured.review.evaluate>[0]["media"] });
    expect(review).toMatchObject({ passed: true });
    const dispatch = { ...scope, ...binding, approvalId: "approval", expiresInSeconds: 900 };
    await expect(configured.delivery.resolve({ ...dispatch, approvalId: "" })).resolves.toBeNull();
    await expect(configured.delivery.resolve(dispatch)).resolves.toBe("https://objects.example.test/bucket/reviewed");
    expect(verifiedUrl).toHaveBeenCalledTimes(2);
    expect(verifiedUrl.mock.calls[0]?.[0]).toEqual(verifiedUrl.mock.calls[1]?.[0]);
  });
  it("creates one exact private-media Publish now command and reuses it on duplicate click", async () => {
    const f = fixture();
    const first = await f.run();
    expect(first).toMatchObject({ contentType: "image", scheduledFor: first.createdAt, approvedAssetVersionId: "private-version", mediaItems: [] });
    expect(await f.run()).toEqual(first);
    expect(f.save).toHaveBeenCalledOnce();
  });
  it.each([{ noApproval: true }, { otherAccount: true }, { caption: "Changed caption" }, { noMedia: true }, { generated: true }])(
    "blocks before the queue if the exact approved request is not available: %j", async options => {
      const f = fixture(options);
      await expect(f.run()).rejects.toThrow();
      expect(f.save).not.toHaveBeenCalled();
    },
  );
  it("blocks an external media URL and a future schedule for the approved pilot draft", async () => {
    const f = fixture();
    await expect(f.run({ scheduledFor: "2026-12-10T13:00:00Z" })).rejects.toThrow("exact approved account");
    await expect(f.run({ mediaItems: [{ kind: "image", url: "https://example.test/alternative.jpg" }] })).rejects.toThrow("exact approved account");
    expect(f.save).not.toHaveBeenCalled();
  });
});
