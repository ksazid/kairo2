import { describe, expect, it } from "vitest";
import { altTextFrom, altTextNeedsSave, captionNeedsSave, captionWithoutStockAttribution, contentBucketFor, contentFallback, contentPreviewHref, contentWithCaption, contentWithCaptionAltAndReelPlan, contentWithCaptionAndAlt, filterContent, needsStockPhotoPrompt, publishingStatusLabel, reelPlanFrom, reelPlanNeedsSave, stockAttributionFromCaption, toContentItems } from "./content";
import { EMPTY_REEL_PLAN } from "@kairo/domain/reel-plan";
import type { CampaignDetailView, ContentReviewStatusView, PublishCommandView } from "./api";

describe("Kairo UI v2 Content behavior", () => {
  it("updates captions without discarding structured generation data", () => {
    expect(contentWithCaption('{"caption":"Old","scenes":[{"id":"one"}]}', "  New caption  ")).toBe('{"caption":"New caption","scenes":[{"id":"one"}]}');
    expect(contentWithCaption("Old caption", "New caption")).toBe("New caption");
    expect(() => contentWithCaption("Old caption", "   ")).toThrow(/empty/i);
  });
  it("saves alt text beside the caption without changing plain content", () => {
    expect(contentWithCaptionAndAlt("Old caption", "New caption", "")).toBe("New caption");
    const saved = contentWithCaptionAndAlt("Old caption", "New caption", "  A rider checking tyre pressure. ");
    expect(JSON.parse(saved)).toEqual({ caption: "New caption", altText: "A rider checking tyre pressure." });
    expect(altTextFrom(saved)).toBe("A rider checking tyre pressure.");
    expect(captionNeedsSave(saved, "New caption")).toBe(false);
    expect(altTextNeedsSave(saved, "A rider checking tyre pressure.")).toBe(false);
    expect(altTextNeedsSave(saved, "")).toBe(true);
    // Clearing alt text keeps structured generation data intact.
    expect(contentWithCaptionAndAlt('{"caption":"Old","altText":"x","scenes":[]}', "New", ""))
      .toBe('{"caption":"New","scenes":[]}');
    expect(() => contentWithCaptionAndAlt("Old", "New", "x".repeat(1001))).toThrow(/Alt text/);
  });
  it("stores the native Reel plan beside the caption as the licence record", () => {
    const plan = { ...EMPTY_REEL_PLAN, audioLane: "licensed-stock" as const, trackTitle: "Calm track", licenceId: "LIC-9", hookText: "Look where you go" };
    const saved = contentWithCaptionAltAndReelPlan("Old caption", "New caption", "", plan);
    expect(JSON.parse(saved).caption).toBe("New caption");
    expect(reelPlanFrom(saved)).toMatchObject({ audioLane: "licensed-stock", licenceId: "LIC-9" });
    expect(captionNeedsSave(saved, "New caption")).toBe(false);
    expect(reelPlanNeedsSave(saved, plan)).toBe(false);
    expect(reelPlanNeedsSave(saved, EMPTY_REEL_PLAN)).toBe(true);
    // Default plan collapses back to plain caption text.
    expect(contentWithCaptionAltAndReelPlan(saved, "New caption", "", EMPTY_REEL_PLAN)).toBe("New caption");
    expect(reelPlanFrom("plain caption")).toEqual(EMPTY_REEL_PLAN);
  });
  it("provides the four approved preview items without sharing mutable media arrays", () => {
    const first = contentFallback();
    const second = contentFallback();
    expect(first).toHaveLength(4);
    expect(first.map((item) => item.formatLabel)).toEqual(["Carousel", "Reel", "Post", "Carousel"]);
    first[0]!.media.pop();
    expect(second[0]!.media).toHaveLength(4);
  });

  it("combines search, status and format filters", () => {
    const items = contentFallback();
    expect(filterContent(items, { query: "scenic", status: "all", format: "all" }).map((item) => item.id)).toEqual(["content-two"]);
    expect(filterContent(items, { query: "", status: "scheduled", format: "image" }).map((item) => item.id)).toEqual(["content-three"]);
    expect(filterContent(items, { query: "instagram", status: "all", format: "carousel" }).map((item) => item.id)).toEqual(["content-one"]);
  });

  it("keeps raw generated content intact while sanitizing Content metadata", () => {
    const rawCaption = "This is the complete generated caption and it must remain available for editing and publishing even when UI metadata is shortened.";
    const details = [{
      campaign: { id: "campaign", ideaId: "idea", name: "A Very Long Campaign Name for Maltese Food Stories and AI Video Experiments Across Social Media", objective: "Increase engagement by publishing useful local stories with clear practical value for readers across several channels.", status: "draft", createdAt: "2026-09-19T00:00:00Z" },
      assets: [{
        asset: { id: "asset", currentVersion: 1, campaignId: "campaign", topic: "A Very Long Generated Topic About Creating AI Cooking Videos With Gemini and Google Flow for Local Readers", format: "reel", channel: "instagram", audience: "Readers in Malta who enjoy local food, recipes, lifestyle stories and practical digital content.", cta: "Read the full story and share it with somebody who would enjoy it today.", createdAt: "2026-09-19T00:00:00Z" },
        versions: [{ id: "version", version: 1, assetId: "asset", content: rawCaption, createdAt: "2026-09-19T01:00:00Z" }],
      }],
    }] as CampaignDetailView[];

    const item = toContentItems(details, {}, [])[0]!;
    expect(item.title.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(item.objective.split(/\s+/).length).toBeLessThanOrEqual(14);
    expect(item.audience.split(/\s+/).length).toBeLessThanOrEqual(14);
    expect(item.cta.split(/\s+/).length).toBeLessThanOrEqual(10);
    expect(item.caption).toBe(rawCaption);
    expect(item.rawContent).toBe(rawCaption);
  });

  it("creates encoded v2 preview routes with optional Brand context", () => {
    const item = { campaignId: "Malta Summer", id: "asset/one" };
    expect(contentPreviewHref(item)).toBe("/content/Malta%20Summer/asset%2Fone");
    expect(contentPreviewHref(item, "Brand One")).toBe("/content/Malta%20Summer/asset%2Fone?brand=Brand%20One");
  });

  it("uses a neutral Kairo placeholder when real Content has no media", () => {
    const details = [{
      campaign: { id: "campaign", ideaId: "idea", name: "Restaurant Guide", objective: "Help diners", status: "draft", createdAt: "2026-09-19T00:00:00Z" },
      assets: [{
        asset: { id: "asset", currentVersion: 1, campaignId: "campaign", topic: "Seasonal menu", format: "carousel", channel: "instagram", audience: "Diners", cta: "View menu", createdAt: "2026-09-19T00:00:00Z" },
        versions: [{ id: "version", version: 1, assetId: "asset", content: "Try our seasonal menu.", createdAt: "2026-09-19T00:00:00Z" }],
      }],
    }] as CampaignDetailView[];
    expect(toContentItems(details, {}, [])[0]?.image).toBe("/kairo-media-placeholder.svg");
  });

  it("uses the rendered first-slide thumbnail for carousel cards", () => {
    const details = [{
      campaign: { id: "campaign", ideaId: "idea", name: "Summer Guide", objective: "Drive bookings", status: "draft", createdAt: "2026-08-01T00:00:00Z" },
      assets: [{
        asset: { id: "asset", currentVersion: 1, campaignId: "campaign", topic: "Seasonal menu", format: "carousel", channel: "instagram", audience: "Diners", cta: "View menu", createdAt: "2026-08-01T00:00:00Z" },
        versions: [{ id: "version", version: 1, assetId: "asset", content: "Try our seasonal menu.", libraryAssetRefs: [{ kind: "image", previewRef: "https://media.example/source-photo.jpg" }], createdAt: "2026-08-02T00:00:00Z" }],
      }, {
        asset: { id: "post", currentVersion: 1, campaignId: "campaign", topic: "Seasonal post", format: "image", channel: "instagram", audience: "Diners", cta: "View menu", createdAt: "2026-08-01T00:00:00Z" },
        versions: [{ id: "post-version", version: 1, assetId: "post", content: "Try our seasonal menu.", createdAt: "2026-08-02T00:00:00Z" }],
      }],
    }] as CampaignDetailView[];
    const previews = {
      asset: { previewUrl: "https://private-media.example/signed-thumbnail.png", slideCount: 5 },
      post: { previewUrl: "https://private-media.example/not-a-carousel.png", slideCount: 1 },
    };
    const items = toContentItems(details, {}, [], {}, [], previews);
    const carousel = items.find((item) => item.id === "asset")!;
    // Rendered artwork wins over the library source photo, with real count.
    expect(carousel.image).toBe("https://private-media.example/signed-thumbnail.png");
    expect(carousel.media).toEqual(["https://private-media.example/signed-thumbnail.png"]);
    expect(carousel.cardCount).toBe(5);
    // A thumbnail entry never leaks onto a non-carousel card.
    expect(items.find((item) => item.id === "post")?.image).toBe("/kairo-media-placeholder.svg");
    // Without a rendered thumbnail the carousel keeps its library preview.
    expect(toContentItems(details, {}, [])[0]?.image).toBe("https://media.example/source-photo.jpg");
  });

  it("projects real Campaign assets and lifecycle evidence into Content items", () => {
    const details = [{
      campaign: { id: "campaign", ideaId: "idea", name: "Summer Guide", objective: "Drive bookings", status: "draft", createdAt: "2026-08-01T00:00:00Z" },
      assets: [{
        asset: { id: "asset", currentVersion: 1, campaignId: "campaign", topic: "Malta coast", format: "reel", channel: "linkedin", audience: "Visitors", cta: "Book now", createdAt: "2026-08-01T00:00:00Z" },
        versions: [{ id: "version", version: 1, assetId: "asset", content: JSON.stringify({ caption: "Take the coast road." }), libraryAssetRefs: [{ kind: "video", previewRef: "https://media.example/coast.mp4" }], createdAt: "2026-08-02T00:00:00Z" }],
      }],
    }] as CampaignDetailView[];
    const reviews: Record<string, ContentReviewStatusView> = { asset: { review: { versionId: "version", status: "review" }, approval: null } };
    const commands = [] as PublishCommandView[];
    const failed = { assetId: "asset", versionId: "version", scheduledFor: "2026-08-03T00:00:00Z", createdAt: "2026-08-02T10:00:00Z", status: "failed", failureReason: "provider-media-rejected" } as const;
    const queuedForOtherVersion = { ...failed, versionId: "older-version", status: "scheduled", createdAt: "2026-08-02T11:00:00Z" } as const;
    const [tracked] = toContentItems(details, reviews, [failed, queuedForOtherVersion]);
    expect(tracked).toMatchObject({ status: "failed", statusLabel: "Publishing failed", versionId: "version" });
    expect(tracked?.publishCommand).toEqual(failed);
    expect(publishingStatusLabel(tracked?.publishCommand)).toBe("Publishing failed");
    expect(publishingStatusLabel({ ...failed, status: "unknown" })).toBe("Awaiting confirmation");

    expect(toContentItems(details, reviews, commands)).toEqual([
      expect.objectContaining({ id: "asset", caption: "Take the coast road.", channel: "LinkedIn", format: "reel", status: "in-review", image: "https://media.example/coast.mp4", mediaKind: "video" }),
    ]);
  });

  it("resolves private Brand media references from signed home-media previews", () => {
    const details = [{
      campaign: { id: "campaign", ideaId: "idea", name: "Summer Guide", objective: "Drive bookings", status: "draft", createdAt: "2026-08-01T00:00:00Z" },
      assets: [{
        asset: { id: "asset", currentVersion: 1, campaignId: "campaign", topic: "Malta coast", format: "image", channel: "instagram", audience: "Visitors", cta: "Book now", createdAt: "2026-08-01T00:00:00Z" },
        versions: [{ id: "version", version: 1, assetId: "asset", content: "Take the coast road.", libraryAssetRefs: [{ libraryAssetId: "generated-1", kind: "image" }], createdAt: "2026-08-02T00:00:00Z" }],
      }],
    }] as CampaignDetailView[];
    expect(toContentItems(details, {}, [], { "generated-1": "https://private-media.example/signed.png" })[0]?.media).toEqual(["https://private-media.example/signed.png"]);
  });
});

it("detects sanitized copy edits without false changes from JSON formatting or crashing on empty edits", () => {
  expect(captionNeedsSave('{ "caption": "Road racing", "scenes": [] }', "Road racing")).toBe(false);
  expect(captionNeedsSave("Road racing 【source:claim-1】", "Road racing")).toBe(true);
  expect(captionNeedsSave("Road racing", "")).toBe(true);
  expect(captionNeedsSave("Line one\n\nLine two", "Line one\n\nLine two")).toBe(false);
});

describe("consumer triage", () => {
  it("maps every status to one consumer bucket", () => {
    expect(contentBucketFor("draft")).toBe("needs-you");
    expect(contentBucketFor("in-review")).toBe("needs-you");
    expect(contentBucketFor("approved")).toBe("ready");
    expect(contentBucketFor("scheduled")).toBe("scheduled");
    expect(contentBucketFor("pending")).toBe("scheduled");
    expect(contentBucketFor("published")).toBe("live");
    expect(contentBucketFor("failed")).toBe("problem");
    expect(contentBucketFor("unknown")).toBe("problem");
  });

  it("shows Approved explicitly, names the destination account and flags possible duplicates", () => {
    const asset = (id: string) => ({
      asset: { id, currentVersion: 2, campaignId: "campaign", topic: "Safety Gear Guide", format: "image", channel: "instagram", audience: "Riders", cta: "Save this", createdAt: "2026-11-22T17:10:00Z" },
      versions: [{ id: `${id}-v2`, version: 2, assetId: id, content: "Check your gear before the ride.", createdAt: "2026-11-22T17:19:00Z" }],
    });
    const details = [{ campaign: { id: "campaign", ideaId: null, name: "Guides", objective: "Help riders", status: "draft", createdAt: "2026-11-22T17:00:00Z" }, assets: [asset("one"), asset("two")] }] as unknown as CampaignDetailView[];
    const reviews: Record<string, ContentReviewStatusView> = {
      one: { review: { versionId: "one-v2", status: "passed" }, approval: { versionId: "one-v2", approvedAt: "2026-11-22T18:00:00Z", destination: { channel: "instagram", accountRef: "acct-1" } } },
    };
    const accounts = [{ id: "a1", channel: "instagram", accountRef: "acct-1", displayName: "@_dukeman390", capabilities: ["publish-image"], status: "connected" }] as never[];
    const items = toContentItems(details, reviews, [], {}, accounts);
    const approved = items.find((item) => item.id === "one")!;
    expect(approved.status).toBe("approved");
    expect(approved.statusLabel).toBe("Approved");
    expect(approved.destinationAccount).toBe("@_dukeman390");
    expect(items.every((item) => item.possibleDuplicate)).toBe(true);
    expect(filterContent(items, { query: "", status: "all", format: "all", bucket: "ready" }).map((item) => item.id)).toEqual(["one"]);
    expect(filterContent(items, { query: "check your gear", status: "all", format: "all" })).toHaveLength(2);
    // Same title, different copy: a variant, not a duplicate.
    const variant = asset("two"); variant.versions[0]!.content = "Different copy entirely.";
    const variants = toContentItems([{ ...details[0]!, assets: [asset("one"), variant] }] as unknown as CampaignDetailView[], {}, [], {}, []);
    expect(variants.every((item) => !item.possibleDuplicate)).toBe(true);
  });
});

describe("stock-now publish photo prompt", () => {
  const stockCaption = "Your guide to hair and beauty treatments.\n\nSample imagery · Licensed stock · Jane Doe";
  it("detects stock drafts and strips attribution after owner photo replaces it", () => {
    expect(stockAttributionFromCaption(stockCaption)).toBe("Licensed stock · Jane Doe");
    expect(captionWithoutStockAttribution(stockCaption)).toBe("Your guide to hair and beauty treatments.");
    expect(stockAttributionFromCaption("Owner photo caption.")).toBeUndefined();
  });
  it("prompts only for unlocked authenticated image drafts using stock", () => {
    const base = { caption: stockCaption, format: "image" as const, approved: false, publishingLocked: false, authenticated: true };
    expect(needsStockPhotoPrompt(base)).toBe(true);
    // Approved-but-not-locked still prompts (publish/schedule step);
    // Publish with stock dismisses in UI, never blocks.
    expect(needsStockPhotoPrompt({ ...base, approved: true })).toBe(true);
    // Owner/brand photo: no stock line, no prompt.
    expect(needsStockPhotoPrompt({ ...base, caption: "Our salon today." })).toBe(false);
    // Locked/published, reel/carousel format, signed-out: no prompt.
    expect(needsStockPhotoPrompt({ ...base, publishingLocked: true })).toBe(false);
    expect(needsStockPhotoPrompt({ ...base, format: "reel" })).toBe(false);
    expect(needsStockPhotoPrompt({ ...base, format: "carousel" })).toBe(false);
    expect(needsStockPhotoPrompt({ ...base, authenticated: false })).toBe(false);
  });
});
