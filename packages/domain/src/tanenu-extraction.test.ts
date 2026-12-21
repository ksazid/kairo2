import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import type { KairoRepository } from "./index";
import {
  BrandBrainBootstrapService,
  type BrandBrainProposal,
  type PublicBrandReferenceReader,
} from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, isValidAudienceValue } from "./brand-field-cleanup";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";
import { resolveBrandSectorClassification } from "./brand-sector";

const NOW = "2026-12-15T00:00:00.000Z";

/**
 * Ta' Nenu (tanenu.com) re-proof regression fixture, 2026-12-15:
 * ground truth is a traditional Maltese restaurant in Valletta serving
 * ftira and rabbit to locals and tourists, with reservations. The proof
 * instead produced a scraped "Nevertheless…" audience, "baker,
 * entertainment, pastries" offers, category "Baker", a "locals cooking
 * for baker…" primary audience, invented afternoon tea (Manouche sector
 * template leakage), voice centred on baker, mid-word truncation, and
 * 65% readiness / 13 clean despite the junk. Evidence below is synthetic
 * text reflecting that ground truth plus the junk sentences; any price
 * is a fixture value, not an observed Ta' Nenu price.
 */
const TANENU_EXCERPT = [
  "Categories: Reservations, Menu, Entertainment, Baker, Pastries.",
  "Products: Baker; Entertainment; Pastries.",
  "Location: Valletta, Malta.",
  "Ta' Nenu is a traditional Maltese restaurant in Valletta serving traditional Maltese dishes.",
  "Nevertheless, whether you visit Valletta for lunch or dinner, locals and tourists looking for a reason to linger will find the old bakery oven still warm.",
  "The menu features ftira and rabbit alongside other traditional Maltese dishes, and reservations are recommended for dinner.",
  "A favourite for locals and tourists looking for traditional Maltese food in Valletta.",
  "Our baker starts before dawn, the entertainment listings mention the street outside, and pastries appear in a neighbouring shop window.",
  "Locals cooking for baker demonstrations is not what the dining room offers guests.",
  "Book a table for lunch or dinner in the Valletta dining room.",
].join(" ");

function tanenuService() {
  const fields: BrandBrainFieldDto[] = [];
  const repository = {
    getBrandForAccount: async () => ({
      id: "brand-1", workspaceId: "workspace-1", name: "Ta' Nenu Test",
      publicSourceUrl: "https://tanenu.com/",
    }),
    listBrandBrainFields: async () => fields.map((field) => ({ ...field, sourceIds: [...field.sourceIds] })),
    listKnowledgeSources: async () => [{
      id: "source-1", workspaceId: "workspace-1", brandId: "brand-1",
      type: "url", status: "active", sourceUrl: "https://tanenu.com/",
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
      title: "Ta' Nenu",
      excerpt: TANENU_EXCERPT,
      retrievedAt: NOW,
      extraction: {
        language: "en-MT",
        location: "Valletta, Malta",
        categories: ["Reservations", "Menu", "Entertainment", "Baker", "Pastries"],
        products: [{ name: "Baker" }, { name: "Entertainment" }, { name: "Pastries" }],
        offers: [
          { name: "Baker", amount: 5, currency: "EUR", channel: "website", observedAt: NOW, url },
          { name: "Ftira", amount: 8, currency: "EUR", channel: "website", observedAt: NOW, url },
        ],
      },
    }),
  };
  return { fields, service: new BrandBrainBootstrapService(repository, undefined, reader) };
}

describe("Ta' Nenu traditional Maltese restaurant extraction", () => {
  it("classifies as a traditional Maltese restaurant, never Baker", async () => {
    const { fields, service } = tanenuService();
    await service.build("account-1", "brand-1", {});
    const byKey = (key: string) => fields.find((field) => field.fieldKey === key)?.value ?? "";
    const all = fields.map((field) => field.value).join(" | ");

    expect(byKey("identity.category")).toBe("Traditional Maltese restaurant");
    expect(byKey("identity.sector")).toMatch(/restaurant|hospitality/i);
    expect(byKey("identity.sector-pack-id")).toBe("hospitality");
    expect(resolveBrandSectorClassification(fields)).toMatchObject({
      status: "ready", sectorPackId: "hospitality",
    });
    expect(byKey("identity.geography")).toContain("Valletta");

    // Audience is a people segment, not the scraped Nevertheless sentence
    // and not the verb-phrase junk.
    // Identity-tokenless straight path: sector-locked "Local diners".
    expect(byKey("audience.primary")).toMatch(/local/i);
    expect(byKey("audience.primary")).toMatch(/tourists|diners|guests/i);
    expect(byKey("audience.primary")).not.toMatch(/nevertheless|whether|visit|reason|cooking for/i);

    // Offers come from menu evidence (ftira / rabbit / traditional
    // Maltese dishes), not keyword nouns.
    expect(byKey("identity.products-services")).toMatch(/ftira/i);
    expect(byKey("identity.products-services")).toMatch(/rabbit|traditional Maltese/i);
    expect(byKey("identity.offers")).toMatch(/ftira/i);
    for (const junk of ["baker", "entertainment", "pastries"]) {
      expect(byKey("identity.products-services").toLowerCase()).not.toContain(junk);
      expect(byKey("identity.offers").toLowerCase()).not.toContain(junk);
    }

    // No sector-template leakage: afternoon tea / bistro / Sunday roast
    // are not in the evidence, so they appear nowhere.
    expect(all).not.toMatch(/afternoon tea|sunday roast/i);
    expect(`${byKey("content.pillars")} ${byKey("content.preferred-topics")}`)
      .toMatch(/menu|ftira|rabbit|maltese|dining|restaurant/i);
    expect(byKey("positioning.value-proposition")).toMatch(/traditional Maltese|restaurant/i);
    expect(byKey("positioning.value-proposition")).not.toMatch(/baker|bakery|bistro/i);

    // Voice is never centred on a junk noun.
    expect(byKey("voice.tone")).not.toMatch(/centred on (?:baker|entertainment|pastries)/i);

    // Nothing is truncated mid-word / mid-phrase.
    for (const field of fields) {
      expect(field.value, field.fieldKey).not.toMatch(/(?:…|\.\.\.)\s*$/);
      expect(field.value, field.fieldKey).not.toMatch(/\b(?:and|or|the|of|to|with|for|a|an|in|are|is)\s*$/i);
    }
  });

  it("audience validator rejects discourse-led and verb-phrase junk", () => {
    for (const junk of [
      "Nevertheless, whether you visit Valletta for lunch, locals and tourists will find a reason to linger.",
      "However, locals and tourists looking for dinner may queue at weekends.",
      "Although tourists visit Valletta, locals know the dining room best.",
      "Whether you are a local or a tourist, the reason to visit is the rabbit.",
      "Visit Valletta for traditional dishes loved by locals and tourists.",
      "The reason locals and tourists return is the ftira.",
      "Locals cooking for baker demonstrations in Valletta",
      "Guests baking for entertainment at the restaurant",
      "Locals and tourists looking for traditional Maltese dish…",
    ]) {
      expect(isValidAudienceValue(junk), junk).toBe(false);
    }
    for (const good of [
      "Locals and tourists looking for traditional Maltese dishes in Valletta",
      "Diners, guests, families and locals",
      "Families and locals in Malta",
      "Shoppers looking for leather bags",
    ]) {
      expect(isValidAudienceValue(good), good).toBe(true);
    }
  });

  it("cleanup drops junk offers/category/voice and unevidenced sector defaults", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["source-1"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.category", "Baker", "identity"),
      proposal("identity.products-services", "baker, entertainment, pastries", "identity"),
      proposal("identity.offers", "Baker — EUR 5.00 (website · 2026-12-15); Entertainment; Pastries", "identity"),
      proposal("audience.primary",
        "Nevertheless, whether you visit Valletta for lunch, locals and tourists looking for a reason to linger will find the oven warm.",
        "audience"),
      proposal("voice.tone", "Warm, welcoming and food-led, centred on baker", "voice"),
      proposal("content.pillars", "Bakery and bistro menus, seasonal dishes, afternoon tea and dining experiences", "content-strategy"),
      proposal("content.preferred-topics", "Seasonal menus, fresh bakes, afternoon tea, Sunday roast and dining guidance", "content-strategy"),
      proposal("positioning.value-proposition", "Ta' Nenu is a bakery serving afternoon tea for diners and guests.", "positioning"),
    ], {
      brandName: "Ta' Nenu Test",
      pageTitle: "Ta' Nenu",
      vocabulary: [TANENU_EXCERPT],
    });
    const byKey = (key: string) => cleaned.find((item) => item.fieldKey === key)?.value;
    expect(byKey("identity.category")).toBe("Traditional Maltese restaurant");
    // Keyword-noun offers with no menu/product evidence stay unknown.
    expect(byKey("identity.products-services")).toBeUndefined();
    expect(byKey("identity.offers")).toBeUndefined();
    // The people segment is salvaged, the scraped sentence is not kept.
    // Identity-tokenless straight path: sector-locked "Local diners".
    expect(byKey("audience.primary")).toMatch(/local/i);
    expect(byKey("audience.primary")).not.toMatch(/nevertheless|whether|reason/i);
    expect(byKey("voice.tone") ?? "").not.toMatch(/centred on baker/i);
    for (const key of ["content.pillars", "content.preferred-topics", "positioning.value-proposition"]) {
      expect(byKey(key) ?? "", key).not.toMatch(/afternoon tea|sunday roast|bistro/i);
    }
  });

  it("cleanup keeps evidenced afternoon tea for a craft bakery & bistro", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["source-1"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.category", "Craft bakery & bistro", "identity"),
      proposal("identity.products-services", "Afternoon Tea, Sunday Roast, Pastries", "identity"),
      proposal("content.pillars", "Bakery and bistro menus, afternoon tea and dining experiences", "content-strategy"),
    ], {
      brandName: "Manouche Test",
      pageTitle: "Manouche",
      vocabulary: ["Manouche Craft Bakery & Bistro. Afternoon Tea is served daily, Sunday Roast at weekends, and pastries are on the bistro menu for guests."],
    });
    const byKey = (key: string) => cleaned.find((item) => item.fieldKey === key)?.value;
    expect(byKey("identity.category")).toMatch(/bakery/i);
    expect(byKey("identity.category")).toMatch(/bistro/i);
    expect(byKey("identity.products-services")).toContain("Afternoon Tea");
    expect(byKey("identity.products-services")).toContain("Pastries");
    expect(byKey("content.pillars")).toContain("afternoon tea");
  });

  it("readiness does not count the Ta' Nenu junk as clean", () => {
    const field = (fieldKey: string, value: string): BrandBrainFieldDto => ({
      id: fieldKey, workspaceId: "w", brandId: "b",
      section: fieldKey.split(".")[0] as BrandBrainFieldDto["section"],
      fieldKey, value, state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: NOW,
    });
    const junk = [
      field("identity.description", "Ta' Nenu is a traditional Maltese restaurant in Valletta serving ftira and rabbit."),
      field("identity.category", "Baker"),
      field("identity.products-services", "baker, entertainment, pastries"),
      field("identity.offers", "baker, entertainment, pastries"),
      field("identity.geography", "Valletta, Malta"),
      field("identity.language", "English (Malta)"),
      field("audience.primary", "Nevertheless, whether you visit Valletta, locals and tourists looking for a reason to linger."),
      field("positioning.value-proposition", "A bakery serving afternoon tea."),
      field("voice.tone", "Warm, welcoming and food-led, centred on baker"),
      field("content.pillars", "Bakery and bistro menus, afternoon tea and dining experiences"),
      field("content.preferred-topics", "Afternoon tea, Sunday roast and dining guidance"),
      field("boundaries.claims-to-avoid", "Verify before repeating: the best traditional dishes in Vallett…"),
    ];
    const result = evaluateBrandDnaReadiness(junk);
    expect(result.gaps).toContain("audience");
    expect(result.gaps).toContain("offerings");
    expect(result.generationReady).toBe(false);
    // Not the production 65%: junk fields must not inflate the score.
    expect(result.brandIntelligenceScore).toBeLessThan(65);
  });
});
