/**
 * Fresh f069237 regression (invalid proof: ForteDent reused;
 * George/Fernando/Excel/Warehouse defects). Each defect class:
 * 1 glued brand name, 2 TEST label leak, 3 offer=nav/tagline,
 * 4 cross-brand claims, 5 broken Your-photo media, 6 town
 * encoding, 7 residual re-asked after skip.
 */
import { describe, expect, it } from "vitest";
import {
  cleanServiceList, deglueBrandName, isTaglineOrNavJunk, isUsableMediaUrl,
  normalizeFieldText, normalizeTownName, repairTextEncoding, selectDistinctPhotos,
} from "./extraction-quality-gate";
import {
  confirmedOfferCopy, displayBrandName, hasTestShaLabel, isJunkSuggestion,
  residualQuestionsFromFields, residualSkippedValue, skippedResidualSlots,
  stripTestShaLabel, RESIDUAL_SKIPPED_FIELD,
} from "./brand-brain-wiring";
import { claimReceipt, factsFromBrandFields, queryCitedFacts } from "./cited-facts";
import { decodePreviewMedia, encodePreviewMedia, extractTown, factsForBrand, rankMediaUrls, typedFactFromField } from "./typed-fact";
import { normalizePublishableCopy, publicCopyFindings } from "./publishable-copy";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { projectBrainFields } from "./shadow-core";
import { claimsForBrand, createResearchDossier } from "./research";

describe("1 glued brand name", () => {
  it("de-glues descriptor boundaries, keeps stylised names", () => {
    expect(deglueBrandName("GeorgeHotel")).toBe("George Hotel");
    expect(deglueBrandName("TheGeorgeHotel")).toBe("The George Hotel");
    expect(deglueBrandName("ExcelHomes")).toBe("Excel Homes");
    expect(deglueBrandName("HotelGeorge")).toBe("Hotel George");
    expect(deglueBrandName("georgehotel")).toBe("george Hotel");
    expect(deglueBrandName("ForteDent")).toBe("ForteDent");
    expect(deglueBrandName("GiltHealth")).toBe("GiltHealth");
    expect(deglueBrandName("Warehouse")).toBe("Warehouse");
    expect(displayBrandName("GeorgeHotel")).toBe("George Hotel");
  });
  it("caption layer de-glues", () => {
    expect(normalizePublishableCopy("Welcome to GeorgeHotel in Malta.")).toContain("George Hotel");
    expect(normalizePublishableCopy("Welcome to GeorgeHotel.")).not.toContain("GeorgeHotel");
  });
});

describe("2 TEST label leak", () => {
  it("strips TEST <sha> Sector - Name everywhere", () => {
    expect(stripTestShaLabel("TEST f069237 Hotel - The George")).toBe("The George");
    expect(stripTestShaLabel("TEST f069237 Real Estate - Excel Homes")).toBe("Excel Homes");
    expect(stripTestShaLabel("Welcome to TEST f069237 Hotel - The George, book now"))
      .toBe("Welcome to The George, book now");
    expect(stripTestShaLabel("f069237 Clinic - ForteDent")).toBe("ForteDent");
    expect(stripTestShaLabel("TEST Clinic — 69f6ff9 The Dental Practice")).toBe("The Dental Practice");
    expect(displayBrandName("TEST f069237 Restaurant - Fernando")).toBe("Fernando");
    expect(hasTestShaLabel("TEST f069237 Hotel - George")).toBe(true);
  });
  it("keeps lowercase real copy", () => {
    expect(stripTestShaLabel("Your blood test results, explained")).toBe("Your blood test results, explained");
  });
  it("caption + findings layers strip/flag", () => {
    const caption = normalizePublishableCopy("TEST f069237 Hotel - George welcomes you.");
    expect(caption).not.toMatch(/TEST|f069237/);
    expect(publicCopyFindings("instagram", "TEST f069237 Hotel - George welcomes you.")
      .some((f) => f.code === "test-label-caption")).toBe(true);
  });
});

describe("3 offer = nav/tagline junk", () => {
  it("rejects nav dumps and taglines as offers", () => {
    for (const junk of [
      "Home, About, Rooms, Dining, Gallery, Contact",
      "Welcome to a home away from home",
      "Discover an unforgettable stay",
      "More than a stay",
      "Where every moment feels like home!",
      "Book your escape today",
    ]) {
      expect(isTaglineOrNavJunk(junk), junk).toBe(true);
      expect(cleanServiceList(junk).unknown, junk).toBe(true);
      expect(isJunkSuggestion(junk), junk).toBe(true);
      expect(confirmedOfferCopy(junk).phrase, junk).toBe("");
    }
  });
  it("keeps concrete services", () => {
    expect(cleanServiceList("Dental implants, Orthodontics").services).toEqual(["Dental implants", "Orthodontics"]);
    expect(isTaglineOrNavJunk("Spa and massage treatments")).toBe(false);
    expect(confirmedOfferCopy("Set menu — EUR 32 (website · 2026-12-22)").phrase).toContain("Set menu");
  });
});

describe("4 cross-brand claims", () => {
  const fieldsA = [{ fieldKey: "identity.offers", value: "Implants EUR 900", state: "confirmed", brandId: "brand-a" }];
  const fieldsB = [{ fieldKey: "identity.offers", value: "Rooms EUR 120", state: "confirmed", brandId: "brand-b" }];
  it("cited facts bind to brandId and reject foreign support", () => {
    const facts = [...factsFromBrandFields("A", fieldsA, "brand-a"), ...factsFromBrandFields("B", fieldsB, "brand-b")];
    expect(queryCitedFacts(facts, "", "brand-a").map((f) => f.value)).toEqual(["Implants EUR 900"]);
    expect(claimReceipt("Rooms EUR 120", facts, "brand-a").allowed).toBe(false);
    expect(claimReceipt("Implants EUR 900", facts, "brand-a").allowed).toBe(true);
    // Foreign fields dropped at binding time.
    expect(factsFromBrandFields("A", fieldsB, "brand-a")).toEqual([]);
  });
  it("typed facts carry brandId; foreign filtered", () => {
    const fact = typedFactFromField({ fieldKey: "identity.offers", value: "Rooms", state: "confirmed", brandId: "brand-b" }, "brand-a");
    expect(fact.brandId).toBe("brand-b");
    expect(factsForBrand([fact], "brand-a", { strict: true })).toEqual([]);
  });
  it("research claims stamp brandId and reject foreign", () => {
    const base = {
      id: "d1", workspaceId: "w1", brandId: "brand-a", ideaId: "i1", summary: "s",
      evidence: [{ id: "e1", sourceUrl: "https://example.com", sourceTitle: "t", retrievedAt: "2026-12-22T00:00:00.000Z" }],
      unresolvedUncertainties: [], createdAt: "2026-12-22T00:00:00.000Z",
    };
    const claim = {
      id: "c1", text: "Implants EUR 900", classification: "fact" as const, confidence: 0.9,
      evidenceStrength: "strong" as const, verificationState: "supported" as const,
      freshness: "fresh" as const, evidenceIds: ["e1"], firstPersonAuthorization: "not-applicable" as const,
    };
    const dossier = createResearchDossier({ ...base, claims: [claim] });
    expect(dossier.claims[0]!.brandId).toBe("brand-a");
    expect(claimsForBrand(dossier, "brand-b")).toEqual([]);
    expect(() => createResearchDossier({ ...base, claims: [{ ...claim, brandId: "brand-b" }] }))
      .toThrow(/Cross-brand/);
  });
});

describe("5 broken Your-photo media", () => {
  it("unusable URLs never rank/persist/decode as photos", () => {
    for (const bad of [
      "https://example.com/logo.png", "https://example.com/placeholder.jpg",
      "data:image/png;base64,abc", "https://example.com/photo.svg",
      "not a url", "https://example.com/pixel.gif?w=1&h=1",
    ]) expect(isUsableMediaUrl(bad), bad).toBe(false);
    expect(isUsableMediaUrl("https://cdn.example.com/rooms/sea-view.jpg")).toBe(true);
    expect(rankMediaUrls(["https://example.com/logo.png", "https://cdn.example.com/hotel-room.jpg"], { pack: "hotels-experiences" }))
      .toEqual(["https://cdn.example.com/hotel-room.jpg"]);
    expect(selectDistinctPhotos(["https://example.com/placeholder.jpg"]).photos).toEqual([]);
    const encoded = encodePreviewMedia([
      { id: "1", url: "https://example.com/placeholder.jpg", attribution: "Your photo" },
      { id: "2", url: "https://cdn.example.com/hotel-room.jpg", attribution: "Licensed stock" },
    ]);
    expect(decodePreviewMedia(encoded).map((a) => a.id)).toEqual(["2"]);
  });
});

describe("6 town encoding", () => {
  it("repairs percent/entity/mojibake towns", () => {
    expect(normalizeTownName("San %C4%A0wann, Malta")).toBe("San Gwann, Malta");
    expect(normalizeTownName("San &Gdot;wann")).toBe("San Gwann");
    expect(normalizeTownName("San &amp;#288;wann")).toBe("San Gwann");
    expect(normalizeTownName("Ta&#39; Xbiex")).toBe("Ta' Xbiex");
    expect(normalizeTownName("St Julian&#x27;s, Malta")).toBe("St Julian's, Malta");
    expect(repairTextEncoding("GÅ¼ira")).toBe("Gżira");
    expect(normalizeTownName("GÅ¼ira")).toBe("Gzira");
    expect(normalizeFieldText("MellieÄ§a")).toBe("Mellieħa");
    expect(extractTown("Triq il-Kbira, San %C4%A0wann SGN 1234, Malta")).toBe("San Gwann");
    expect(extractTown("", "Gżira")).toBe("Gzira");
  });
  it("keeps literal percent copy", () => {
    expect(repairTextEncoding("50% off today")).toBe("50% off today");
  });
});

describe("7 residual skip persists", () => {
  const fields = [
    { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed" },
    { fieldKey: "identity.geography", value: "Malta", state: "confirmed" },
  ];
  it("skipped slots are not re-asked on read", () => {
    const before = residualQuestionsFromFields(fields, "hotels-experiences", "2026-12-22");
    expect(before.some((q) => q.slot === "location")).toBe(true);
    const skippedFields = [...fields, {
      fieldKey: RESIDUAL_SKIPPED_FIELD, value: residualSkippedValue(fields, "location"), state: "confirmed",
    }];
    expect(skippedResidualSlots(skippedFields).has("location")).toBe(true);
    const after = residualQuestionsFromFields(skippedFields, "hotels-experiences", "2026-12-22");
    expect(after.some((q) => q.slot === "location")).toBe(false);
  });
});

describe("write gate + read projection layers", () => {
  it("write gate strips TEST, de-glues name, canonicalises town, drops broken photos/tagline offer", () => {
    const proposals = validateAndDeduplicateBrandBrainProposals([
      { fieldKey: "identity.name", section: "identity", value: "TEST f069237 Hotel - GeorgeHotel", evidence: "inferred", sourceIds: [] },
      { fieldKey: "identity.geography", section: "identity", value: "San %C4%A0wann, Malta", evidence: "inferred", sourceIds: [] },
      { fieldKey: "identity.products-services", section: "identity", value: "Welcome to a home away from home", evidence: "inferred", sourceIds: [] },
      { fieldKey: "content.brand-photos", section: "content-strategy", value: "https://example.com/placeholder.jpg https://cdn.example.com/hotel-room.jpg", evidence: "inferred", sourceIds: [] },
    ] as never, {
      inspectedSourceIds: new Set(), syntheticFallback: true,
      sourceRequiredFields: new Set(), valueLimit: () => 4000,
    });
    const byKey = new Map(proposals.map((p) => [p.fieldKey, p.value]));
    expect(byKey.get("identity.name")).toBe("George Hotel");
    expect(byKey.get("identity.geography")).toBe("San Gwann, Malta");
    expect(byKey.has("identity.products-services")).toBe(false);
    expect(byKey.get("content.brand-photos")).toBe("https://cdn.example.com/hotel-room.jpg");
  });
  it("read projection cleans stored rows", () => {
    const projected = projectBrainFields([
      { fieldKey: "identity.name", value: "TEST f069237 Hotel - GeorgeHotel", state: "confirmed" },
      { fieldKey: "content.brand-photos", value: "https://example.com/logo.png", state: "inferred" },
      { fieldKey: "identity.geography", value: "San %C4%A0wann, Malta", state: "confirmed" },
    ]);
    expect(projected.find((f) => f.fieldKey === "identity.name")?.value).toBe("George Hotel");
    expect(projected.some((f) => f.fieldKey === "content.brand-photos")).toBe(false);
    expect(projected.find((f) => f.fieldKey === "identity.geography")?.value).toBe("San Gwann, Malta");
  });
});
