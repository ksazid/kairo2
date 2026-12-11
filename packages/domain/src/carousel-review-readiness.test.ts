import { formatEditorialBrief } from "@kairo/contracts";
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
function fixture(carousel: ApprovedCarouselReviewCopy | null, format = "carousel", seatFit?: { caption: string; claim?: string }) {
  const idea = { premise: "Create useful Brand content\n\nInput: 390 Duke seat height\n\n" + formatEditorialBrief({ theme: "Owner Lab", audience: "New riders", useCase: "Check seat fit", callToAction: "Ask the dealer" }) };
  const research = seatFit ? { getIdeaBundle: async () => ({ idea, research: { evidence: [], claims: [{ id: "claim-a", text: seatFit.claim ?? "KTM lists seat heights of 820 mm and 800 mm.", evidenceIds: [], classification: "fact", freshness: "fresh", verificationState: "supported", firstPersonAuthorization: "not-applicable" }] } }) } : {};

  const versions = [{ id: "version-3", version: 3, content: seatFit?.caption ?? caption, supportingClaimIds: seatFit ? ["claim-a"] : [],
    libraryAssetRefs: format === "image" ? [{ kind: "image" }] : [] }];
  const campaigns = { getCampaign: async () => ({ campaign: { workspaceId: "workspace", brandId: "brand", ...(seatFit ? { ideaId: "idea-a" } : {}) },
    assets: [{ asset: { id: "asset", currentVersion: 3, channel: "instagram", format }, versions }] }) } as unknown as CampaignRepository;
  const getApprovedCarouselReviewCopy = vi.fn(async () => carousel);
  const review = { getApprovedCarouselReviewCopy, saveReview: async (_account: string, value: ContentReview) => value } as unknown as ReviewRepository;
  const evaluate = vi.fn(async (_input: Parameters<CriticEvaluationPort["evaluate"]>[0]) => ({ passed: true, score: 90, findings: [] }));
  const service = new ReviewService(campaigns, research as unknown as ResearchRepository, review, { evaluate });
  const call = () => service.review("account", "brand", "campaign", "asset", { expectedVersion: 3, brandContextVersion: "brand@current", revisionCycle: 0 });
  return { getApprovedCarouselReviewCopy, evaluate, call };
}

describe("Instagram carousel readiness", () => {
  it("reviews the locked cards alongside the distinct caption of the exact version", async () => {
    const f = fixture(locked);
    expect((await f.call()).status).toBe("passed");
    expect(f.getApprovedCarouselReviewCopy).toHaveBeenCalledExactlyOnceWith("account", "brand", "campaign", "asset", "version-3");
    expect(f.evaluate).toHaveBeenCalledWith(expect.objectContaining({ content: caption, versionId: "version-3", carousel: locked }));
    expect(f.evaluate.mock.calls[0]?.[0].presentation).toEqual({ channel: "instagram", format: "carousel" });
  });

  it("does not mistake a caption-only or unlocked carousel for a passed review", async () => {
    const f = fixture(null);
    const review = await f.call();
    expect(review.status).toBe("revision-required");
    expect(review.critic?.findings).toEqual([expect.objectContaining({ code: "missing-approved-carousel-slides" })]);
    expect(f.evaluate).not.toHaveBeenCalled();
  });

  it("passes format metadata when reviewing a legacy image draft with no audience", async () => {
    const f = fixture(null, "image");
    expect((await f.call()).status).toBe("passed");
    expect(f.getApprovedCarouselReviewCopy).not.toHaveBeenCalled();
    expect(f.evaluate.mock.calls[0]?.[0]).not.toHaveProperty("carousel");
    expect(f.evaluate.mock.calls[0]?.[0].presentation).toEqual({ channel: "instagram", format: "image" });
  });
});

describe("Seat-fit carousel approval", () => {
  const safe = "KTM lists the seat height as 820/800 mm. Ask the dealer which seat is fitted.";
  const unsafe = "The standard seat is 820 mm. The low seat is 800 mm.";
  it("flags invented configurations in the caption before consulting the critic", async () => {
    const f = fixture(locked, "carousel", { caption: unsafe, claim: unsafe });
    const result = await f.call();
    expect(result.status).toBe("revision-required");
    expect(result.critic?.findings).toContainEqual(expect.objectContaining({ code: "editorial-seat-fit-evidence" }));
    expect(f.evaluate).not.toHaveBeenCalled();
  });
  it("blocks an unsupported claim added to a locked carousel slide", async () => {
    const f = fixture({ ...locked, slides: [{ headline: "Seat height", body: unsafe }] }, "carousel", { caption: safe });
    expect((await f.call()).status).toBe("revision-required");
    expect(f.evaluate).not.toHaveBeenCalled();
  });
  it("lets a neutral sourced caption and locked cards reach the normal critic", async () => {
    const f = fixture({ ...locked, slides: [{ headline: "Seat height", body: safe }] }, "carousel", { caption: safe });
    expect((await f.call()).status).toBe("passed");
    expect(f.evaluate).toHaveBeenCalledOnce();
  });
});
