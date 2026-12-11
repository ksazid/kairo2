import { describe, expect, it, vi } from "vitest";
import type { CampaignRepository } from "./campaign-service";
import type { ResearchRepository } from "./research-service";
import { ReviewService, type ReviewRepository } from "./review-service";

const scope = { workspaceId: "workspace", brandId: "brand", campaignId: "campaign", assetId: "asset", versionId: "version", version: 1 };

function harness(channel: string, format: string, mimeType?: string) {
  const detail = {
    campaign: { id: "campaign", workspaceId: "workspace", brandId: "brand", ideaId: null },
    assets: [{
      asset: { id: "asset", channel, format, currentVersion: 1, audience: "Riders", topic: "Alone ride", cta: "Save this" },
      versions: [{
        id: "version", version: 1, content: "Check before you roll.", supportingClaimIds: [],
        libraryAssetRefs: mimeType ? [{ kind: "image", mimeType, libraryAssetId: "media-1" }] : [],
      }],
    }],
  };
  const review = {
    id: "review", ...scope, status: "passed", revisionCycle: 0,
    requestedAt: "2026-12-11T10:00:00.000Z", completedAt: "2026-12-11T10:01:00.000Z",
    truth: { ...scope, passed: true, findings: [] },
    critic: { passed: true, score: 90, findings: [] },
  };
  const saveApproval = vi.fn(async (_account: string, approval: unknown) => approval);
  const campaigns = { getCampaign: async () => detail } as unknown as CampaignRepository;
  const reviews = {
    getApprovalForDestination: async () => null,
    getLatestReview: async () => review,
    saveApproval,
    saveReview: async (_account: string, saved: unknown) => saved,
  } as unknown as ReviewRepository;
  const service = new ReviewService(campaigns, {} as ResearchRepository, reviews,
    { evaluate: async () => ({ passed: true, score: 90, findings: [] }) },
    () => new Date("2026-12-11T10:02:00.000Z"));
  return { service, saveApproval };
}

describe("approve cannot lock an unpublishable version", () => {
  it("rejects an Instagram text-format Post with a brand image attached", async () => {
    const { service, saveApproval } = harness("instagram", "text", "image/jpeg");
    await expect(service.approve("member", "brand", "campaign", "asset", {
      expectedVersion: 1, destination: { channel: "instagram", accountRef: "123" },
    })).rejects.toThrow(/not this format.*corrected copy/);
    expect(saveApproval).not.toHaveBeenCalled();
  });

  it("rejects an Instagram single-image Post whose image is a PNG", async () => {
    const { service, saveApproval } = harness("instagram", "image", "image/png");
    await expect(service.approve("member", "brand", "campaign", "asset", {
      expectedVersion: 1, destination: { channel: "instagram", accountRef: "123" },
    })).rejects.toThrow(/needs a JPEG/);
    expect(saveApproval).not.toHaveBeenCalled();
  });

  it("rejects a destination channel that does not match the saved channel", async () => {
    const { service } = harness("instagram", "image", "image/jpeg");
    await expect(service.approve("member", "brand", "campaign", "asset", {
      expectedVersion: 1, destination: { channel: "facebook", accountRef: "123" },
    })).rejects.toThrow(/must match the saved content channel/);
  });

  it("still approves a publishable Instagram JPEG Post", async () => {
    const { service, saveApproval } = harness("instagram", "image", "image/jpeg");
    await expect(service.approve("member", "brand", "campaign", "asset", {
      expectedVersion: 1, destination: { channel: "instagram", accountRef: "123" },
    })).resolves.toMatchObject({ destination: { channel: "instagram", accountRef: "123" } });
    expect(saveApproval).toHaveBeenCalledOnce();
  });

  it("still approves LinkedIn text for manual use", async () => {
    const { service } = harness("linkedin", "text");
    await expect(service.approve("member", "brand", "campaign", "asset", {
      expectedVersion: 1, destination: { channel: "linkedin", accountRef: "urn:li:organization:1" },
    })).resolves.toMatchObject({ destination: { channel: "linkedin" } });
  });

  it("fails readiness for an unsupported Instagram format instead of passing it", async () => {
    const { service } = harness("instagram", "text", "image/jpeg");
    const result = await service.review("member", "brand", "campaign", "asset", {
      expectedVersion: 1, brandContextVersion: "brand@current", revisionCycle: 0,
    });
    expect(result.status).toBe("revision-required");
    expect(result.critic?.findings).toContainEqual(expect.objectContaining({ code: "unsupported-publishing-format" }));
  });
});
