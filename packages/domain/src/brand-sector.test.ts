import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import { BRAND_SECTOR_FIELD_KEY, resolveBrandSectorClassification } from "./brand-sector";
import { projectBrandIntelligenceProfile } from "./source-policy";
import { selectSectorIntelligencePack } from "./sector-packs";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";

function field(fieldKey: string, value: string, state: BrandBrainFieldDto["state"] = "inferred", sourceIds = ["source-1"]): BrandBrainFieldDto {
  return { id: fieldKey, workspaceId: "w", brandId: "b", fieldKey, section: fieldKey.startsWith("content.") ? "content-strategy" : "identity", value, state, sourceIds, version: 1, updatedAt: "2026-11-24T00:00:00Z" };
}
const duke = () => [
  field("identity.category", "Business or organization website"),
  field("identity.products-services", "Bike and bike products"),
  field("content.pillars", "KTM Duke 390 motorcycle maintenance and responsible riding"),
];

describe("canonical Brand sector", () => {
  it("suggests motorcycles from Duke content despite a generic website category, without inventing confirmation", () => {
    expect(resolveBrandSectorClassification(duke())).toMatchObject({ status: "needs-confirmation", candidatePackIds: ["motorcycles"], evidenceFieldKeys: ["content.pillars"], sourceIds: ["source-1"] });
    expect(projectBrandIntelligenceProfile(duke()).sectorPackId).toBeUndefined();
    expect(evaluateBrandDnaReadiness(duke()).gaps).toContain("sector");
  });

  it("routes both planning and quality from the sourced stored ID despite the generic category", () => {
    const fields = [...duke(), field(BRAND_SECTOR_FIELD_KEY, "motorcycles")];
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "motorcycles" });
    const profile = projectBrandIntelligenceProfile(fields);
    expect(profile).toMatchObject({ sector: "Business or organization website", sectorPackId: "motorcycles" });
    expect(selectSectorIntelligencePack(profile).id).toBe("motorcycles");
  });

  it.each([
    ["AI developer tools", "ai-technology"], ["Umrah guidance", "umrah-religious-travel"],
    ["Duke 390 maintenance", "motorcycles"], ["UPSC preparation", "ias-upsc-education"],
    ["Restaurant seasonal menus", "hospitality"],
  ])("preserves the supported %s sector", (text, id) => {
    expect(resolveBrandSectorClassification([field("identity.category", text), field(BRAND_SECTOR_FIELD_KEY, id)])).toMatchObject({ status: "ready", sectorPackId: id });
  });

  it("owner-confirmed sector resolves competing confirmed fields instead of deadlocking", () => {
    // Diar il-Bniet regression: bulk-confirmed scraped fields pointed at
    // another sector while the owner had confirmed hospitality, leaving
    // Find ideas disabled with no clearing action.
    const fields = [...duke(), field("identity.sector", "AI developer technology", "confirmed", []), field(BRAND_SECTOR_FIELD_KEY, "motorcycles", "confirmed", [])];
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "motorcycles" });
    expect(evaluateBrandDnaReadiness(fields).gaps).not.toContain("sector");
    expect(projectBrandIntelligenceProfile(fields).sectorPackId).toBe("motorcycles");
  });

  it("owner-confirmed General is not deadlocked by inferred specialist evidence", () => {
    expect(resolveBrandSectorClassification([...duke(), field(BRAND_SECTOR_FIELD_KEY, "generic", "confirmed", [])]))
      .toMatchObject({ status: "ready", sectorPackId: "generic" });
  });

  it("owner-confirmed hospitality is not deadlocked by an inferred handmade/fashion signal", () => {
    const fields = [
      field("identity.category", "Restaurant and dining"),
      field("identity.products-services", "Handmade glassware and pottery sold in the dining room"),
      field("content.pillars", "Seasonal menus and handmade craft stories"),
      field(BRAND_SECTOR_FIELD_KEY, "hospitality", "confirmed", []),
    ];
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "hospitality" });
  });

  it("multiple inferred candidates with no selection need confirmation, not a conflict", () => {
    const result = resolveBrandSectorClassification([
      field("identity.category", "Restaurant dining"),
      field("identity.products-services", "Handmade glassware and pottery"),
    ]);
    expect(result.status).toBe("needs-confirmation");
    expect(result.candidatePackIds).toEqual(["fashion-retail", "hospitality"]);
  });

  it("confirmed competing fields never override an owner-confirmed sector", () => {
    const fields = [
      field("identity.category", "Restaurant dining", "confirmed", []),
      field("identity.products-services", "Handmade glassware and pottery", "confirmed", []),
      field("content.pillars", "Handmade craft and seasonal menus", "confirmed", []),
      field(BRAND_SECTOR_FIELD_KEY, "hospitality", "confirmed", []),
    ];
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "ready", sectorPackId: "hospitality" });
    // Confirmed fields competing with each other, no sector selected yet:
    // a confirmation prompt the owner can resolve, not a conflict deadlock.
    expect(resolveBrandSectorClassification([
      field("identity.category", "Restaurant dining", "confirmed", []),
      field("identity.products-services", "Handmade glassware", "confirmed", []),
    ]).status).toBe("needs-confirmation");
    // Inferred competing signal against a confirmed sector stays ready.
    expect(resolveBrandSectorClassification([
      field("identity.category", "Restaurant dining"),
      field(BRAND_SECTOR_FIELD_KEY, "fashion-retail", "confirmed", []),
    ])).toMatchObject({ status: "ready", sectorPackId: "fashion-retail" });
  });

  it("requires explicit General selection for an unsupported sector", () => {
    const fields = [field("identity.category", "Grocery delivery")];
    expect(resolveBrandSectorClassification(fields).status).toBe("missing");
    expect(resolveBrandSectorClassification([...fields, field(BRAND_SECTOR_FIELD_KEY, "generic", "confirmed", [])])).toMatchObject({ status: "ready", sectorPackId: "generic" });
  });

  it("does not infer motorcycles from the ambiguous word bike", () => {
    const fields = [field("identity.products-services", "Bike products")];
    expect(resolveBrandSectorClassification(fields).candidatePackIds).toEqual([]);
    // Owner-confirmed Generic is a decision, not re-asked over ambiguous "bike".
    expect(resolveBrandSectorClassification([...fields, field(BRAND_SECTOR_FIELD_KEY, "generic", "confirmed", [])]).status).toBe("ready");
    expect(resolveBrandSectorClassification([...fields, field(BRAND_SECTOR_FIELD_KEY, "motorcycles", "confirmed", [])]).status).toBe("ready");
    expect(resolveBrandSectorClassification([...fields, field("identity.category", "Bicycle and cycling accessories"), field(BRAND_SECTOR_FIELD_KEY, "generic", "confirmed", [])]).status).toBe("ready");
  });

  it.each(["unsupported", "__proto__", "constructor", "Motorcycles"])("rejects invalid stored ID %s", (id) => {
    expect(resolveBrandSectorClassification([...duke(), field(BRAND_SECTOR_FIELD_KEY, id, "confirmed", [])]).status).not.toBe("ready");
  });

  it("ignores stale and AI-only classification signals", () => {
    expect(resolveBrandSectorClassification([field("content.pillars", "Duke 390", "stale"), field("identity.category", "AI", "inferred", [])]).candidatePackIds).toEqual([]);
    expect(resolveBrandSectorClassification([...duke(), field(BRAND_SECTOR_FIELD_KEY, "motorcycles", "stale")]).status).toBe("needs-confirmation");
  });

  it("does not trust inferred IDs with unrelated or disabled provenance", () => {
    expect(resolveBrandSectorClassification([...duke(), field(BRAND_SECTOR_FIELD_KEY, "motorcycles", "inferred", ["other-source"])]).status).not.toBe("ready");
    expect(resolveBrandSectorClassification([...duke(), field(BRAND_SECTOR_FIELD_KEY, "motorcycles")], []).status).not.toBe("ready");
  });

  it("rechecks inferred classification when its supporting fields change", () => {
    const fields = [...duke(), field(BRAND_SECTOR_FIELD_KEY, "motorcycles"), { ...field("content.pillars", "Restaurant menus"), version: 2 }];
    // Inferred evidence moved on: ask the owner, do not deadlock as conflicting.
    expect(resolveBrandSectorClassification(fields)).toMatchObject({ status: "needs-confirmation", candidatePackIds: ["hospitality"] });
  });

  it.each([
    ["Satchels, handbags and leather bags", "fashion-retail"],
    ["Womenswear, dresses and resort wear with Maltese tile prints", "fashion-retail"],
    ["Handmade blown glassware, vases and candleholders", "fashion-retail"],
  ])("classifies concrete product signals: %s", (text, id) => {
    const result = resolveBrandSectorClassification([
      field("identity.products-services", text),
      field("content.terminology", text.toLowerCase()),
    ]);
    if (id) expect(result.candidatePackIds).toEqual([id]);
    else expect(result.candidatePackIds).toEqual([]);
  });
});

describe("banking construction logistics sectors", () => {
  it.each([
    ["Banking and financial services", "banking-finance"],
    ["Construction and property development group", "construction-property"],
    ["Logistics freight and trailer transport", "logistics-freight"],
  ])("suggests %s", (text, id) => {
    expect(resolveBrandSectorClassification([field("identity.category", text)]).candidatePackIds).toContain(id);
    expect(selectSectorIntelligencePack({ sectorPackId: id as never, geographies: [], languages: [], audiences: [], topics: [], excludedTopics: [], goals: [] }).id).toBe(id);
  });
});
