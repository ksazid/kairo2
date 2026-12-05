import { describe, expect, it, vi } from "vitest";
import type { CampaignRepository } from "./campaign-service";
import type { ResearchRepository } from "./research-service";
import { ReviewService, type ApprovedCarouselReviewCopy, type CriticEvaluationPort, type ReviewRepository } from "./review-service";
import type { ContentReview } from "./review";

const locked: ApprovedCarouselReviewCopy = {
  coverHook: "Same badge. Different year.",
  cta: "Save the matching reference.",
  slides: [
    { headline: "Match the model year", body: "Start with the model year on your paperwork." },
    { headline: "Save the reference", body: "Use the page for your version." },
  ],
};
const caption = "The tank says 390 Duke. Start with your bike’s model year.";
function fixture(carousel: ApprovedCarouselReviewCopy | null, format = "carousel") {
  const versions = [{ id: "version-3", version: 3, content: caption, supportingClaimIds: [],
    libraryAssetRefs: format === "image" ? [{ kind: "image" }] : [] }];
  const campaigns = { getCampaign: async () => ({ campaign: { workspaceId: "workspace", brandId: "brand" },
    assets: [{ asset: { id: "asset", currentVersion: 3, channel: "instagram", format }, versions }] }) } as unknown as CampaignRepository;
  const getApprovedCarouselReviewCopy = vi.fn(async () => carousel);
  const review = { getApprovedCarouselReviewCopy, saveReview: async (_account: string, value: ContentReview) => value } as unknown as ReviewRepository;
  const evaluate = vi.fn(async (_input: Parameters<CriticEvaluationPort["evaluate"]>[0]) => ({ passed: true, score: 90, findings: [] }));
  const service = new ReviewService(campaigns, {} as ResearchRepository, review, { evaluate });
  const call = () => service.review("account", "brand", "campaign", "asset", { expectedVersion: 3, brandContextVersion: "brand@current", revisionCycle: 0 });
  return { getApprovedCarouselReviewCopy, evaluate, call };
}

describe("Instagram carousel readiness", () => {
  it("reviews the locked cards alongside the distinct caption of the exact version", async () => {
    const f = fixture(locked);
    expect((await f.call()).status).toBe("passed");
    expect(f.getApprovedCarouselReviewCopy).toHaveBeenCalledExactlyOnceWith("account", "brand", "campaign", "asset", "version-3");
    expect(f.evaluate).toHaveBeenCalledWith(expect.objectContaining({ content: caption, versionId: "version-3", carousel: locked }));
  });

  it("does not mistake a caption-only or unlocked carousel for a passed review", async () => {
    const f = fixture(null);
    const review = await f.call();
    expect(review.status).toBe("revision-required");
    expect(review.critic?.findings).toEqual([expect.objectContaining({ code: "missing-approved-carousel-slides" })]);
    expect(f.evaluate).not.toHaveBeenCalled();
  });

  it("leaves non-carousel review unchanged", async () => {
    const f = fixture(null, "image");
    expect((await f.call()).status).toBe("passed");
    expect(f.getApprovedCarouselReviewCopy).not.toHaveBeenCalled();
    expect(f.evaluate.mock.calls[0]?.[0]).not.toHaveProperty("carousel");
  });
});
