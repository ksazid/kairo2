import { describe, expect, it } from "vitest";
import {
  brandGroundingReport, DEEP_BRAND_FIELDS, generationGroundingPack, RESEARCH_SOURCE_KINDS,
} from "./brand-grounding";

const basic = [
  { fieldKey: "audience.primary", value: "Local families", state: "confirmed" },
  { fieldKey: "voice.tone", value: "Warm, direct", state: "confirmed" },
  { fieldKey: "content.pillars", value: "Food, people", state: "confirmed" },
  { fieldKey: "content.preferred-topics", value: "Menu, offers", state: "confirmed" },
];

describe("deep brand grounding (P0-3)", () => {
  it("research routes are official or owner-supplied only — no scraping or passwords", () => {
    expect(RESEARCH_SOURCE_KINDS.map((kind) => kind.id)).toEqual([
      "instagram-official", "website", "menu-price-list", "reviews-owner-supplied", "owner-examples",
    ]);
    const text = JSON.stringify(RESEARCH_SOURCE_KINDS).toLowerCase();
    expect(text).toContain("oauth");
    expect(text).toContain("never scraped");
    expect(text).not.toMatch(/scrape (instagram|google|reviews)|password login/);
    for (const kind of RESEARCH_SOURCE_KINDS) expect(kind.yields.length).toBeGreaterThan(0);
  });

  it("deep fields cover language, voice, offers, place, pains and terminology", () => {
    expect(DEEP_BRAND_FIELDS.map((field) => field.fieldKey)).toEqual([
      "identity.language", "voice.vocabulary", "voice.prohibited-wording", "voice.examples",
      "identity.offers", "identity.geography", "audience.pains", "audience.motivations",
      "content.terminology", "content.competitors-watchlist",
    ]);
    for (const field of DEEP_BRAND_FIELDS) {
      expect(field.question.length).toBeGreaterThan(10);
      expect(field.generationUse.length).toBeGreaterThan(10);
      expect(field.sources.length).toBeGreaterThan(0);
    }
  });

  it("tiers: blocked without basics, basic, deepening, deep", () => {
    expect(brandGroundingReport([]).tier).toBe("blocked");
    expect(brandGroundingReport(basic).tier).toBe("basic");
    const three = DEEP_BRAND_FIELDS.slice(0, 3).map((field) => ({
      fieldKey: field.fieldKey, value: "Confirmed detail", state: "confirmed",
    }));
    expect(brandGroundingReport([...basic, ...three]).tier).toBe("deepening");
    const eight = DEEP_BRAND_FIELDS.slice(0, 8).map((field) => ({
      fieldKey: field.fieldKey, value: "Confirmed detail", state: "confirmed",
    }));
    const deep = brandGroundingReport([...basic, ...eight]);
    expect(deep.tier).toBe("deep");
    expect(deep.depthScore).toBeGreaterThan(80);
    expect(deep.missingQuestions.length).toBeLessThanOrEqual(5);
  });

  it("suggested fields count half and never read as confirmed facts in the pack", () => {
    const fields = [
      ...basic,
      { fieldKey: "identity.language", value: "Hinglish, keep dish names in Hindi", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Maybe 20% off Tuesdays", state: "inferred" },
      { fieldKey: "voice.prohibited-wording", value: "cheap, guaranteed", state: "stale" },
    ];
    const report = brandGroundingReport(fields);
    expect(report.deep.find((item) => item.field.fieldKey === "identity.offers")?.state).toBe("suggested");
    expect(report.deep.find((item) => item.field.fieldKey === "voice.prohibited-wording")?.state).toBe("missing");
    const pack = generationGroundingPack(fields);
    expect(pack.confirmedKeys).toEqual(["identity.language"]);
    expect(pack.suggestedKeys).toEqual(["identity.offers"]);
    expect(pack.lines[0]).toContain("Language & dialect");
    expect(pack.lines[1]).toContain("unconfirmed suggestion — context only, not a fact");
    expect(pack.lines.join(" ")).not.toContain("cheap");
  });

  it("pack is bounded and prioritises language/voice over competitors", () => {
    const fields = DEEP_BRAND_FIELDS.map((field) => ({
      fieldKey: field.fieldKey, value: "x".repeat(2_000), state: "confirmed",
    }));
    const pack = generationGroundingPack(fields, 1_500);
    expect(pack.lines.join("").length).toBeLessThan(2_500);
    expect(pack.confirmedKeys[0]).toBe("identity.language");
    expect(pack.confirmedKeys).not.toContain("content.competitors-watchlist");
  });
});
