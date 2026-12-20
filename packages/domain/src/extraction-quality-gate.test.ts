import { describe, expect, it } from "vitest";
import {
  canonicalSocialUrls,
  checkSectorCategoryConsistency,
  cleanServiceList, crossSectorTemplateLeak, isReviewSnippet,
  decodeHtmlEntities,
  isQualityField,
  nameEvidenceConfirmed,
  reconcileAudience,
  selectDistinctPhotos,
  validateGeography,
} from "./extraction-quality-gate";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";
import { evaluateTruthGate } from "./review";

const gateOptions = {
  inspectedSourceIds: new Set(["source-1"]),
  syntheticFallback: false,
  sourceRequiredFields: new Set(["identity.products-services", "identity.offers"]),
  valueLimit: () => 2_000,
};
const proposal = (section: string, fieldKey: string, value: string) =>
  ({ section, fieldKey, value, sourceIds: ["source-1"] }) as never;

describe("extraction quality gate — run4 failures", () => {
  it("decodes entities including euro", () => {
    expect(decodeHtmlEntities("&euro; 23.52 &amp; caf&eacute;")).toBe("€ 23.52 & café");
  });

  it("ForteDent: jewellery/apartments/team junk removed, dental services kept", () => {
    const cleaned = cleanServiceList("Fortedent, Team, Composite Fillings, dental care, treatments, jewellery, apartments");
    expect(cleaned.services).toContain("Composite Fillings");
    expect(cleaned.rejected.join(" ")).toMatch(/jewellery|apartments|Team/);
  });

  it("Hotel Juliani: nav services rejected, rooms kept", () => {
    const cleaned = cleanServiceList("Rooms, Dining, Facilities, Spa Royale, Book Now, Junior Suite, Room Details");
    expect(cleaned.services).toEqual(["Spa Royale", "Junior Suite"]);
  });

  it("Monada: shop products rejected, unknown when nothing clean", () => {
    const cleaned = cleanServiceList("Keratherapy moisture shampoo 300ml, Our Diary, Wella, Beauty Works, &euro; 23.52");
    expect(cleaned.services).not.toContain("Keratherapy moisture shampoo 300ml");
    expect(cleanServiceList("Keratherapy moisture shampoo 300ml, &euro; 23.52").unknown).toBe(true);
  });

  it("Bernards locality list and Hotel multi-city geography rejected", () => {
    expect(validateGeography("Xbiex Tarxien Tas Sellum Tigne Point Valletta").ok).toBe(false);
    expect(validateGeography("Valletta and St Julians, Malta").ok).toBe(false);
    expect(validateGeography("25 St George's Road, St Julians, Malta").ok).toBe(true);
    expect(validateGeography("114 High Street, Sliema SLM 1546").ok).toBe(true);
  });

  it("wrong-city audience genericised; student audience rejected for real estate", () => {
    expect(reconcileAudience("Guests and visitors in Valletta", "25 St George's Road, St Julians", "hotel").audience)
      .not.toMatch(/Valletta/);
    expect(reconcileAudience("Students and learners in Malta", "St Julians, Malta", "real estate residential sales").audience)
      .toBeUndefined();
    expect(reconcileAudience("Patients in Sliema", "114 High Street, Sliema", "dental clinic").audience)
      .toBe("Patients in Sliema");
  });

  it("Bernards sector/category consistency flags university contamination", () => {
    const result = checkSectorCategoryConsistency({
      "identity.category": "University",
      "identity.products-services": "Residential sales, Lettings",
      "audience.primary": "Students and learners in Malta",
    });
    expect(result.consistent).toBe(false);
    expect(result.educationContamination).toBe(true);
  });

  it("name evidence homepage only; social canonical profile only", () => {
    expect(nameEvidenceConfirmed("https://www.hoteljuliani.com/")).toBe(true);
    expect(nameEvidenceConfirmed("https://www.hoteljuliani.com/dining/")).toBe(false);
    expect(canonicalSocialUrls([
      "https://m.facebook.com/FortedentDentalClinic/reviews/?_rdr",
      "https://www.facebook.com/FortedentDentalClinic/",
      "https://instagram.com/explore/locations/123",
      "https://instagram.com/HotelJuliani",
    ])).toEqual(["https://facebook.com/FortedentDentalClinic", "https://instagram.com/HotelJuliani"]);
  });

  it("photo variety labels reuse", () => {
    expect(selectDistinctPhotos(["a.jpg"], 3).reuseLabel).toMatch(/1 real photo reused/);
    expect(selectDistinctPhotos(["a.jpg", "b.jpg", "c.jpg"], 3).reuseLabel).toBeUndefined();
  });

  it("write gate drops junk services/geography/category/audience before storage", () => {
    const result = validateAndDeduplicateBrandBrainProposals([
      proposal("identity", "identity.category", "University"),
      proposal("identity", "identity.products-services", "Residential sales, Lettings, Saved Properties, Next »"),
      proposal("identity", "identity.geography", "Xbiex Tarxien Tas Sellum Tigne Point Valletta"),
      proposal("audience", "audience.primary", "Students and learners in Malta"),
    ], gateOptions);
    const byKey = Object.fromEntries(result.map((p) => [p.fieldKey, p.value]));
    expect(byKey["identity.products-services"]).toBe("Residential sales, Lettings");
    expect(byKey["identity.category"]).toBeUndefined();
    expect(byKey["identity.geography"]).toBeUndefined();
    expect(byKey["audience.primary"]).toBeUndefined();
  });

  it("readiness does not count garbled fields as usable evidence", () => {
    const field = (fieldKey: string, value: string, section = "identity") => ({
      fieldKey, section, value, state: "inferred", sourceIds: ["source-1"],
      version: 1, updatedAt: "2026-12-20T00:00:00.000Z",
    }) as never;
    const readiness = evaluateBrandDnaReadiness([
      field("identity.description", "Monada salon in Valletta"),
      field("identity.category", "Salon"),
      field("identity.products-services", "Keratherapy moisture shampoo 300ml, &euro; 23.52"),
      field("audience.primary", "Clients in Valletta", "audience"),
      field("positioning.value-proposition", "Hair styling in Valletta", "positioning"),
      field("content.pillars", "Hair care", "content-strategy"),
      field("boundaries.excluded-topics", "None", "boundaries"),
    ]);
    expect(readiness.gaps).toContain("offerings");
    expect(readiness.brandIntelligenceScore).toBeLessThan(readiness.score);
    expect(isQualityField("identity.products-services", "Hair styling, Facials")).toBe(true);
  });

  it("truth gate blocks non-confirmed name/location/price in drafts", () => {
    const scope = { workspaceId: "w", brandId: "b", campaignId: "c", assetId: "a", versionId: "v", version: 1 };
    const base = { factual: true, supported: true, fresh: true, firstPerson: false, brandAuthorized: true, attributionRequired: false, attributionPresent: false };
    const blocked = evaluateTruthGate({ ...scope, prohibitedBrandLanguage: [], claimUses: [
      { ...base, claimId: "name", kind: "name", confirmed: false },
      { ...base, claimId: "price", kind: "price", confirmed: false },
    ] });
    expect(blocked.passed).toBe(false);
    expect(blocked.findings).toHaveLength(2);
    const allowed = evaluateTruthGate({ ...scope, prohibitedBrandLanguage: [], claimUses: [
      { ...base, claimId: "name", kind: "name", confirmed: true },
    ] });
    expect(allowed.passed).toBe(true);
  });

  it("completeness: review snippet never an offer (George)", () => {
    expect(isReviewSnippet("…8.3 … Blood on sheets, tiny crowded roof top pool")).toBe(true);
    expect(cleanServiceList("…8.3 … Blood on sheets, tiny crowded roof top pool").unknown).toBe(true);
    expect(cleanServiceList("Hotel stays, Rooms, Spa").services).toContain("Hotel stays");
  });

  it("completeness: cross-sector template isolation", () => {
    expect(crossSectorTemplateLeak("is an university in Malta offering courses", "dental clinic implants")).toBe("education");
    expect(crossSectorTemplateLeak("students and teachers", "dental clinic")).toBe("education");
    expect(crossSectorTemplateLeak("fragile pieces, caring for the material", "hotel guest rooms")).toBe("fashion");
    expect(crossSectorTemplateLeak("Caring for the material and avoiding marks", "salon hair styling")).toBe("fashion");
    expect(crossSectorTemplateLeak("university courses for students", "education university", "university courses for students")).toBeUndefined();
  });

  it("completeness: service-area geography is honest, not missing", () => {
    expect(validateGeography("Malta and Gozo").ok).toBe(true);
    expect(validateGeography("Malta (multiple locations: Sliema, Valletta, Gzira, Naxxar)").ok).toBe(true);
    expect(validateGeography("Valletta and St Julians").ok).toBe(false);
  });

  it("completeness: generation-ready requires core fields (Ta Kris)", () => {
    const field = (fieldKey: string, value: string, section = "identity") => ({
      fieldKey, section, value, state: "confirmed", sourceIds: ["source-1"],
      version: 1, updatedAt: "2026-12-20T00:00:00.000Z",
    }) as never;
    const readiness = evaluateBrandDnaReadiness([
      field("voice.tone", "Warm and welcoming", "voice"),
      field("content.pillars", "Food, Community", "content-strategy"),
      field("content.preferred-topics", "Maltese food", "content-strategy"),
      field("audience.primary", "Diners, food lovers and local regulars", "audience"),
    ]);
    expect(readiness.generationReady).toBe(false);
    expect(readiness.generationGaps.join(" ")).toMatch(/Core/);
  });
});

describe("residuals round2 — same 5 brands", () => {
  it("Camilleri: bare Education category + learning-led voice leak dropped", () => {
    const gated = validateAndDeduplicateBrandBrainProposals([
      proposal("identity", "identity.sector", "Clinics / Healthcare"),
      proposal("identity", "identity.category", "Education"),
      proposal("identity", "identity.products-services", "Orthodontics, Dental Implants"),
      proposal("voice", "voice.tone", "Warm, encouraging and learning-led, centred on students, teachers and course outcomes"),
      proposal("identity", "identity.geography", "Bisazza Street, Sliema, Malta"),
    ], gateOptions);
    const values = gated.map((p: { value: string }) => p.value).join(" | ");
    expect(values).not.toMatch(/Education|learning-led|students/);
    expect(values).toMatch(/Orthodontics/);
  });

  it("George: slogan offers rejected, Valletta visual genericised", () => {
    const cleaned = cleanServiceList("The George. Reimagined, An Icon, Space to Unwind, More Than a Stay, Enquire about your stay, Spa & Rooftop Pool");
    expect(cleaned.services).toEqual(["Spa & Rooftop Pool"]);
    const gated = validateAndDeduplicateBrandBrainProposals([
      proposal("identity", "identity.sector", "Hotels / Experiences"),
      proposal("identity", "identity.geography", "Paceville Avenue, St Julian's, Malta"),
      proposal("content-strategy", "content.visual-direction", "Suites in natural light and local Valletta scenes"),
    ], gateOptions);
    const visual = gated.find((p: { fieldKey: string }) => p.fieldKey === "content.visual-direction") as { value: string };
    expect(visual.value).not.toMatch(/Valletta/);
    expect(visual.value).toMatch(/local scenes/);
  });

  it("Perry: service-area geography validates", () => {
    expect(validateGeography("Malta and Gozo").ok).toBe(true);
    expect(validateGeography("Malta (multiple locations: offices across Malta)").ok).toBe(true);
  });
});
