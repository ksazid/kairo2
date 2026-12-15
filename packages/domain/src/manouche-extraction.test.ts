import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import {
  BrandBrainBootstrapService,
  isSignaturePhrase,
  type BrandBrainProposal,
  type PublicBrandReferenceReader,
} from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals } from "./brand-field-cleanup";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-14T00:00:00.000Z";

/**
 * Manouche (manouche.com.mt) production regression fixture, 2026-12-15:
 * a craft bakery & bistro was misread as a handmade craft/homeware
 * retailer, nav labels became offers, the about blurb became the
 * audience, "A LA CARTE" became a signature phrase, another name leaked
 * into visual identity, and readiness still claimed 67% / confirm-clean.
 * Prices below are fixture values, not observed Manouche prices.
 */
const MANOUCHE_EXCERPT = [
  "Categories: Order Online, Reservations, Allergen Information, Culture, Finger Food Brochure, Afternoon Tea, Sunday Roast, Bistro Menus.",
  "Products: Afternoon Tea; Sunday Roast; Bistro Menus; Finger Food Brochure N/A.",
  "Location: Find Us, Locations, St Julian's, Malta, St Julian's.",
  "Craft Bakery & Bistro. The power of craftsmanship and quality.",
  "At Manouche, we spend every day working to bring back the simple, uncompromised art of French techniques, cleverly sourced ingredients and passion for our craft.",
  "When you step into Manouche, you are entering a modern recreation of the traditional French bakeries and bistros.",
  "Manouche Craft Bakery & Bistro delights our guests with its sophisticated interior and excellent menu, created based on traditional recipes and quality products.",
  "Our delights are baked every day, always fresh, crispy and ready to serve.",
  "Afternoon Tea is served daily and Sunday Roast is a weekend favourite for families and locals in Malta.",
  "Our bakes are perfect for gift giving at home with family.",
  '"A LA CARTE" "Made with Affection"',
  "We source only the finest ingredients, taste the difference! Only the finest ingredients and the best quality ingredients are the basis of any great dish.",
  "Julian's sophisticated interior photography with warm light and close-ups of pastries.",
  "Afternoon Tea EUR 25.00 and Sunday Roast EUR 28.00 on the bistro menu.",
].join(" ");

function manoucheService() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({
      id: "brand-1", workspaceId: "workspace-1", name: "Manouche Test",
      publicSourceUrl: "https://manouche.com.mt/",
    }),
    listBrandBrainFields: async () => fields.map((field) => ({ ...field, sourceIds: [...field.sourceIds] })),
    listKnowledgeSources: async () => [{
      id: "source-1", workspaceId: "workspace-1", brandId: "brand-1",
      type: "url", status: "active", sourceUrl: "https://manouche.com.mt/",
      createdAt: NOW, updatedAt: NOW,
    }],
    createKnowledgeSource: async () => { throw new Error("source already exists"); },
    recordInferredBrandBrainField: async (_account: string, _brand: string, input: {
      section: BrandBrainFieldDto["section"]; fieldKey: string; value: string; sourceIds: string[];
    }) => {
      const field: BrandBrainFieldDto = {
        id: `field-${input.fieldKey}`, workspaceId: "workspace-1", brandId: "brand-1",
        section: input.section, fieldKey: input.fieldKey, value: input.value,
        state: "inferred", sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW,
      };
      fields.splice(0, fields.length, ...fields.filter((item) => item.fieldKey !== input.fieldKey), field);
      return field;
    },
  } as unknown as KairoRepository;
  const reader: PublicBrandReferenceReader = {
    read: async (url) => ({
      url,
      title: "Manouche",
      excerpt: MANOUCHE_EXCERPT,
      retrievedAt: NOW,
      extraction: {
        language: "en-MT",
        location: "Find Us, Locations, St Julian's, Malta, St Julian's",
        categories: [
          "Order Online", "Reservations", "Allergen Information", "Culture",
          "Finger Food Brochure", "Afternoon Tea", "Sunday Roast", "Bistro Menus",
        ],
        products: [
          { name: "Afternoon Tea" }, { name: "Sunday Roast" },
          { name: "Bistro Menus" }, { name: "Finger Food Brochure N/A" },
        ],
        offers: [
          { name: "Order Online", amount: 1, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Finger Food Brochure N/A", amount: 2, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Afternoon Tea", amount: 25, currency: "EUR", channel: "website", observedAt: NOW, url },
        ],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Manouche craft bakery & bistro extraction", () => {
  it("classifies as hospitality bakery/bistro, never craft/homeware retail", async () => {
    const { fields, service } = manoucheService();
    await service.build("account-1", "brand-1", {});
    const byKey = (key: string) => fields.find((field) => field.fieldKey === key)?.value ?? "";
    const all = fields.map((field) => field.value).join(" | ");

    expect(byKey("identity.category")).toMatch(/bakery/i);
    expect(byKey("identity.category")).toMatch(/bistro/i);
    expect(byKey("identity.category")).not.toMatch(/handmade craft producer/i);
    expect(byKey("identity.sector")).toMatch(/restaurant|hospitality|bakery|bistro/i);
    expect(byKey("identity.sector-pack-id")).toBe("hospitality");
    expect(resolveBrandSectorClassification(fields)).toMatchObject({
      status: "ready", sectorPackId: "hospitality",
    });

    // Audience is a people segment, not the about blurb or gift/homeware.
    expect(byKey("audience.primary")).toMatch(/diners|guests|families|locals/i);
    expect(byKey("audience.primary")).not.toMatch(/gift|homeware|we spend|step into/i);

    // Real menu offers survive; nav/action/info labels do not.
    expect(byKey("identity.products-services")).toContain("Afternoon Tea");
    expect(byKey("identity.products-services")).toContain("Sunday Roast");
    expect(byKey("identity.offers")).toContain("Afternoon Tea");
    for (const junk of ["Order Online", "Reservations", "Allergen Information", "Culture", "Brochure", "N/A"]) {
      expect(byKey("identity.products-services")).not.toContain(junk);
      expect(byKey("identity.offers")).not.toContain(junk);
    }

    // Positioning / content focus derive from the food sector.
    expect(byKey("positioning.value-proposition")).toMatch(/bakery|bistro|french/i);
    expect(byKey("positioning.value-proposition")).not.toMatch(/keep and gift|homeware/i);
    expect(`${byKey("content.pillars")} ${byKey("content.preferred-topics")}`)
      .toMatch(/menu|bakery|bistro|afternoon tea|seasonal/i);
    expect(`${byKey("content.pillars")} ${byKey("content.preferred-topics")}`)
      .not.toMatch(/maker process|gifting|homeware/i);

    // Signature is not a menu heading; visual identity has no other brand.
    expect(byKey("voice.vocabulary")).not.toMatch(/a la carte/i);
    expect(all).not.toContain("Julian's sophisticated");
    expect(byKey("content.visual-direction")).not.toMatch(/Julian/i);

    // Location is cleaned and deduped.
    expect(byKey("identity.geography")).toBe("St Julian's, Malta");

    // Claims are deduped and never truncated mid-phrase.
    const claims = byKey("boundaries.claims-to-avoid")
      .replace(/^Verify before repeating:\s*/i, "")
      .split(";").map((claim) => claim.trim().toLowerCase()).filter(Boolean);
    expect(new Set(claims).size).toBe(claims.length);
    for (const claim of claims) {
      expect(claim).not.toMatch(/(?:…|\.\.\.)$/);
      expect(claim).not.toMatch(/\b(?:and|or|the|of|to|with|for|a|an|in|are|is)$/);
    }
    const finest = claims.filter((claim) => claim.includes("finest ingredients"));
    expect(finest.length).toBeLessThanOrEqual(1);
  });

  it("rejects menu/nav headings as signature phrases", () => {
    for (const heading of ["A LA CARTE", "À la carte", "SIGNATURE ITEMS", "Order Online", "Reservations", "Allergen Information", "Our Process", "Find Us"]) {
      expect(isSignaturePhrase(heading), heading).toBe(false);
    }
    expect(isSignaturePhrase("Made with Affection")).toBe(true);
  });

  it("cleanup drops about-blurb audience, cross-brand visual and nav offers", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["source-1"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary",
        "At Manouche, we spend every day working to bring back the simple, uncompromised art of French techniques and passion for our craft.",
        "audience"),
      proposal("content.visual-direction",
        "Julian's sophisticated interior photography with warm light and close-ups of pastries.",
        "content-strategy"),
      proposal("voice.vocabulary", "A LA CARTE", "voice"),
      proposal("identity.offers",
        "Order Online; Reservations; Allergen Information; culture; Finger Food Brochure N/A; Afternoon Tea — EUR 25.00 (website · 2026-12-14)",
        "identity"),
      proposal("identity.geography", "Find Us, Locations, St Julian's, Malta, St Julian's", "identity"),
    ], {
      brandName: "Manouche Test",
      pageTitle: "Manouche",
      vocabulary: ["Manouche Craft Bakery & Bistro, St Julian's, Malta. Afternoon Tea and Sunday Roast."],
    });
    const byKey = (key: string) => cleaned.find((item) => item.fieldKey === key)?.value;
    // Unknown stays unknown: no people segment in the about blurb.
    expect(byKey("audience.primary")).toBeUndefined();
    expect(byKey("content.visual-direction")).toBeUndefined();
    expect(byKey("voice.vocabulary")).toBeUndefined();
    expect(byKey("identity.offers")).toContain("Afternoon Tea");
    expect(byKey("identity.offers")).not.toMatch(/Order Online|Reservations|Allergen|Brochure|N\/A|culture/i);
    expect(byKey("identity.geography")).toBe("St Julian's, Malta");
  });

  it("readiness is honest when sector is unknown and fields are junk", () => {
    const field = (fieldKey: string, value: string): BrandBrainFieldDto => ({
      id: fieldKey, workspaceId: "w", brandId: "b",
      section: fieldKey.split(".")[0] as BrandBrainFieldDto["section"],
      fieldKey, value, state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: NOW,
    });
    const junk = [
      field("identity.category", "Handmade craft producer and retailer"),
      field("identity.products-services", "Order Online, Reservations, Allergen Information, culture, Finger Food Brochure N/A"),
      field("identity.offers", "Order Online; Reservations; Finger Food Brochure N/A"),
      field("identity.geography", "Find Us, Locations, St Julian's, Malta, St Julian's"),
      field("identity.language", "English (Malta)"),
      field("audience.primary", "At Manouche, we spend every day working to bring back the art of French techniques and passion for our craft."),
      field("audience.pains", "Choosing a distinctive gift"),
      field("audience.motivations", "Handmade pieces with a story"),
      field("positioning.value-proposition", "Manouche makes handmade pieces people keep and gift — each one slightly different."),
      field("voice.tone", "Warm, clear and craft-led"),
      field("voice.vocabulary", "A LA CARTE"),
      field("voice.prohibited-wording", "cheap, mass-produced"),
      field("voice.examples", "Fresh from the oven this morning."),
      field("content.pillars", "Maker process, choosing handmade pieces, care guidance and gifting"),
      field("content.visual-direction", "Julian's sophisticated interior photography with warm light and close-ups."),
      field("content.terminology", "Order Online, Reservations, Allergen Information"),
      field("content.competitors-watchlist", "Other bakeries"),
      field("goals.objectives", "Sell products online"),
      field("boundaries.excluded-topics", "No excluded topics"),
      field("boundaries.claims-to-avoid", "Verify before repeating: only the finest ingredients; only the finest ingredients and the best quality ingredients are the basis of"),
    ];
    const result = evaluateBrandDnaReadiness(junk);
    expect(result.status).toBe("needs-enrichment");
    expect(result.gaps).toContain("sector");
    expect(result.gaps).toContain("audience");
    expect(result.generationReady).toBe(false);
    // Not the production 67%: junk deep fields must not inflate the score.
    expect(result.brandIntelligenceScore).toBeLessThan(50);
  });
});
