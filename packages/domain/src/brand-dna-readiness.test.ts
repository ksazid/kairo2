import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";

function field(fieldKey: string, value: string, state: BrandBrainFieldDto["state"] = "inferred"): BrandBrainFieldDto {
  return { id: fieldKey, workspaceId: "w", brandId: "b", section: fieldKey.split(".")[0] as BrandBrainFieldDto["section"], fieldKey, value, state, sourceIds: ["s"], version: 1, updatedAt: "2026-08-29T00:00:00.000Z" };
}

describe("Brand DNA readiness", () => {
  it("does not unlock Hunter on generic fallback placeholders", () => {
    const result = evaluateBrandDnaReadiness([
      field("identity.category", "Public social profile — category not yet confirmed"),
      field("audience.primary", "The Brand's audience, to be confirmed from connected or readable source evidence"),
      field("content.pillars", "Topics and themes from the Brand's published content, to be confirmed"),
    ], { now: () => new Date("2026-08-29T00:00:00.000Z") });
    expect(result.status).toBe("needs-enrichment");
    expect(result.gaps).toEqual(expect.arrayContaining(["business", "offerings", "audience", "topics", "positioning", "boundaries"]));
    expect(result.nextAction?.type).toBe("add-source");
  });

  it("does not treat generic website fallback prose as Brand intelligence", () => {
    const result = evaluateBrandDnaReadiness([
      field("identity.category", "Business or organization website"),
      field("identity.products-services", "Stripe products or services described in the public reference"),
      field("audience.primary", "Customers seeking stripe products or services"),
      field("positioning.value-proposition", "Stripe provides the products or services described in its public reference."),
      field("content.pillars", "Brand story, products or services, practical guidance and customer value"),
      field("boundaries.excluded-topics", "No excluded topics identified in the public reference; confirm before Hunter activation"),
    ]);
    expect(result.status).toBe("needs-enrichment");
    expect(result.gaps).toEqual(expect.arrayContaining(["business", "offerings", "audience", "positioning", "topics", "boundaries"]));
  });

  it("accepts source-backed inferred context while keeping it non-authoritative", () => {
    const result = evaluateBrandDnaReadiness([
      field("identity.sector-pack-id", "generic", "confirmed"),
      field("identity.description", "A Malta grocery delivery service"),
      field("identity.products-services", "Same-day grocery delivery"),
      field("audience.primary", "Busy households in Malta"),
      field("positioning.value-proposition", "Convenient local delivery"),
      field("content.core-topics", "Grocery planning, local food and delivery"),
      field("boundaries.excluded-topics", "Medical advice"),
    ]);
    expect(result).toMatchObject({ status: "ready", score: 100, gaps: [] });
  });

  it("confirming manual fields never collapses evidence coverage", () => {
    const manual = (key: string, value: string) => ({ ...field(key, value, "confirmed"), sourceIds: [] });
    const result = evaluateBrandDnaReadiness([
      field("identity.description", "Handmade glassware from Malta"),
      manual("identity.products-services", "Blown glass vases and sets"),
      manual("audience.primary", "Gift buyers in Malta"),
      manual("positioning.value-proposition", "Handmade pieces people keep"),
      manual("content.core-topics", "Glassblowing, gifting, care"),
      manual("boundaries.excluded-topics", "Unverified prices"),
      manual("voice.vocabulary", "Handmade glassware from Malta"),
      manual("audience.pains", "Choosing a distinctive gift"),
    ]);
    expect(result.evidenceCoverage).toBe(100);
  });

  it("asks for geography only for location-dependent brands", () => {
    const base = [field("identity.sector-pack-id", "ai-technology"), field("identity.description", "A software company"), field("identity.products-services", "Developer tools"), field("audience.primary", "Developers"), field("positioning.value-proposition", "Faster builds"), field("content.core-topics", "Software engineering"), field("boundaries.excluded-topics", "None")];
    expect(evaluateBrandDnaReadiness(base).status).toBe("ready");
    expect(evaluateBrandDnaReadiness(base, { geographyRequired: true }).gaps).toEqual(["geography"]);
  });
});

describe("readiness moves with deep fields", () => {
  it("filling visual/objective raises brandIntelligenceScore", () => {
    const base = [
      field("identity.sector-pack-id", "fashion-retail", "confirmed"),
      field("identity.category", "Fashion / retail — satchels"),
      field("identity.products-services", "Satchels, handbags"),
      field("audience.primary", "Shoppers looking for leather bags"),
      field("positioning.value-proposition", "Handcrafted in the UK"),
      field("content.core-topics", "Collections, styling, care"),
      field("boundaries.claims-to-avoid", "Verify before repeating: handcrafted in the UK"),
    ];
    const before = evaluateBrandDnaReadiness(base);
    const after = evaluateBrandDnaReadiness([...base,
      field("content.visual-direction", "Close-ups of materials and maker process"),
      field("goals.objectives", "Sell products online"),
      field("voice.vocabulary", "Handcrafted in the UK"),
      field("audience.pains", "Choosing the right size and fit"),
    ]);
    expect(after.brandIntelligenceScore).toBeGreaterThan(before.brandIntelligenceScore);
    expect(after.gaps).not.toContain("boundaries");
  });
});
