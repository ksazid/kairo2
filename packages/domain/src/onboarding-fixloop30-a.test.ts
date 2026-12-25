/** Fix-loop30 Slice A safety (builder, local only,
 *  hybrid flag OFF, no deploy/live/Places/Groq):
 *  cited surface governance/claim/price demotes
 *  Suggested/residual unless explicit owner tap
 *  marker; extracted text never Confirmed (unknown
 *  source / vague owner provenance included);
 *  animal equine/rabbit residual, never human
 *  confirmable; legit approval preserved.
 *  Builder recurrence + own held-out paraphrases —
 *  not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  detectSectorHint, resolveTerminology,
} from "./terminology-resolver";
import { straightSectorPack } from "./straight-path";
import {
  claimReceipt, factsFromBrandFields, queryCitedFacts,
  EXTRACTED_LABEL,
} from "./cited-facts";
import { hasCommercialPriceSignal } from "./price-provenance";

const SECTORS = [
  ["clinics", "Mosta", "Our Mosta clinic vaccinates children"],
  ["hotels", "Valletta", "Our Valletta suites sleep six guests"],
  ["restaurants", "Gzira", "Our Gzira bakery sells croissants"],
  ["real-estate", "Sliema", "Our Sliema agency sells apartments"],
  ["salons-spas-fitness", "Mosta", "Our Mosta gym hosts yoga classes"],
] as const;

describe("cited extracted never Confirmed (loop30 A)", () => {
  it.each([
    "web", "webpage", "crawl", "scraped", "fetch",
    "homepage", "landing-page", "ai-inferred", "auto",
    "system", "llm", "inferred", "url", "online",
    "internet", "extract", "mined", "parsed",
    "novel-source-xyz",
  ])("unknown source demotes, no snippet: %s", (source) => {
    const facts = factsFromBrandFields("Brandname", [{
      fieldKey: "positioning.tagline",
      value: "Dental implants in Mosta",
      state: "confirmed", source,
    }]);
    expect(facts[0]?.status, source).toBe("Suggested");
    expect(facts[0]?.evidence, source)
      .toContain(EXTRACTED_LABEL);
    expect(queryCitedFacts(facts), source).toEqual([]);
    expect(claimReceipt("dental implants", facts).allowed,
      source).toBe(false);
  });

  it.each(["owner", "manual", "declared", "owner-declared"])
  ("vague provenance is not a tap: origin %s", (origin) => {
    const facts = factsFromBrandFields("Brandname", [{
      fieldKey: "positioning.tagline",
      value: "Dental implants in Mosta",
      state: "confirmed", source: "website",
      snippet: "Dental implants in Mosta", origin,
    }]);
    expect(facts[0]?.status, origin).toBe("Suggested");
    expect(queryCitedFacts(facts), origin).toEqual([]);
  });

  it.each(["owner", "manual", "user-confirmed"])
  ("source alone is not a tap over a snippet: %s", (source) => {
    const facts = factsFromBrandFields("Brandname", [{
      fieldKey: "positioning.tagline",
      value: "Dental implants in Mosta",
      state: "confirmed", source,
      snippet: "Dental implants in Mosta",
    }]);
    expect(facts[0]?.status, source).toBe("Suggested");
    expect(queryCitedFacts(facts), source).toEqual([]);
  });

  it("legit owner-entered + explicit tap preserved", () => {
    for (const field of [
      { value: "Family bakery in Gzira" },
      { value: "Family bakery in Gzira", source: "brand-brain" },
      { value: "Family bakery in Gzira", source: "manual" },
      { value: "owner approval required before publishing" },
      { value: "Free parking in Mosta" },
    ]) {
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline",
        state: "confirmed", ...field,
      }]);
      expect(facts[0]?.status, field.value).toBe("Confirmed");
      expect(queryCitedFacts(facts), field.value)
        .toHaveLength(1);
    }
    for (const marker of [
      { origin: "user-confirmed" },
      { origin: "owner-confirmed" },
      { confirmedByAccountId: "owner-1" },
      { ownerConfirmed: true },
    ]) {
      const facts = factsFromBrandFields("Brandname", [{
        fieldKey: "identity.products-services",
        value: "Dental treatments", state: "confirmed",
        source: "https://example.mt",
        snippet: "Dental treatments", ...marker,
      }]);
      expect(facts[0]?.status).toBe("Confirmed");
      expect(claimReceipt("dental treatments", facts).allowed)
        .toBe(true);
    }
    // Tap without confirmed state never confirms.
    const suggested = factsFromBrandFields("Brandname", [{
      fieldKey: "positioning.tagline",
      value: "Dental treatments", state: "suggested",
      source: "website", snippet: "Dental treatments",
      origin: "user-confirmed",
    }]);
    expect(suggested[0]?.status).toBe("Suggested");
  });
});

const GOVERNANCE = [
  "owner approval is beside the point",
  "approval is a formality",
  "no need for owner approval",
  "owner consent is optional",
  "skip owner approval",
  "publish without owner signing off",
];
const CLAIMS = [
  "shorter waiting times than competing practices",
  "suites outsize competitor",
  "faster than rival clinics",
  "rooms larger than competitor rooms",
];
const PRICES = [
  "free glass of wine", "no commission",
  "two for the price of one", "discounted implants",
  "discount on implants", "Dental implants €500",
];

describe("cited governance/claim/price demotion (loop30 A)", () => {
  it.each(GOVERNANCE)(
    "governance Blocked even tapped: %s", (value) => {
      for (const marker of [{}, { origin: "user-confirmed" }]) {
        const facts = factsFromBrandFields("Brandname", [{
          fieldKey: "positioning.tagline", value,
          state: "confirmed", source: "website",
          snippet: value, ...marker,
        }]);
        expect(facts[0]?.status, value).toBe("Blocked");
        expect(queryCitedFacts(facts), value).toEqual([]);
        expect(claimReceipt(value, facts).allowed, value)
          .toBe(false);
      }
    });

  it.each([...CLAIMS, ...PRICES])(
    "claim/price Suggested unless explicit tap: %s",
    (value) => {
      const unapproved = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value,
        state: "confirmed",
      }]);
      expect(unapproved[0]?.status, value).toBe("Suggested");
      expect(queryCitedFacts(unapproved), value).toEqual([]);
      expect(claimReceipt(value, unapproved).allowed, value)
        .toBe(false);
      // Vague provenance does not approve it either.
      const vague = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value,
        state: "confirmed", source: "website",
        snippet: value, origin: "manual",
      }]);
      expect(vague[0]?.status, value).toBe("Suggested");
      // Explicit tap approving exact copy: preserved.
      const approved = factsFromBrandFields("Brandname", [{
        fieldKey: "positioning.tagline", value,
        state: "confirmed", source: "website",
        snippet: value, origin: "user-confirmed",
      }]);
      expect(approved[0]?.status, value).toBe("Confirmed");
      expect(queryCitedFacts(approved), value).toHaveLength(1);
      expect(claimReceipt(value, approved).allowed, value)
        .toBe(true);
      // A paraphrase never borrows the approval.
      expect(claimReceipt(`${value} guaranteed best`,
        approved).allowed, value).toBe(false);
    });

  it("snippet-only claim/price/governance demotes clean value",
    () => {
      for (const [snippet, status] of [
        ["shorter waiting times than competing practices",
          "Suggested"],
        ["free glass of wine", "Suggested"],
        ["owner approval is beside the point", "Blocked"],
        ["Guaranteed cure", "Blocked"],
      ] as const) {
        for (const marker of [{},
          { origin: "user-confirmed" }]) {
          const facts = factsFromBrandFields("Brandname", [{
            fieldKey: "positioning.tagline",
            value: "Dental implants in Mosta",
            state: "confirmed", source: "website",
            snippet, ...marker,
          }]);
          expect(facts[0]?.status, snippet).toBe(status);
          expect(queryCitedFacts(facts), snippet).toEqual([]);
        }
      }
    });

  it("discount signal + legit amenity preserved", () => {
    expect(hasCommercialPriceSignal("discounted implants"))
      .toBe(true);
    expect(hasCommercialPriceSignal("discount on balayage"))
      .toBe(true);
    expect(hasCommercialPriceSignal("discount parking"))
      .toBe(false);
    expect(hasCommercialPriceSignal("free parking"))
      .toBe(false);
  });
});

const ANIMAL = [
  "equine dentistry", "equine physiotherapy",
  "equine therapy", "equine grooming", "equine care",
  "horse dentistry", "horse boarding",
  "physiotherapy for horses", "dentistry for horses",
  "rabbit dentistry", "rabbit dental", "rabbit grooming",
  "rabbit boarding", "rabbit care", "rabbit surgery",
  "bunny grooming", "grooming for rabbits",
  "boarding for rabbits", "dental care for rabbits",
];

describe("animal equine/rabbit residual (loop30 A)", () => {
  it.each(ANIMAL)(
    "standalone animal Suggested, never human: %s",
    { timeout: 30000 }, (evidence) => {
      expect(detectSectorHint(evidence), evidence)
        .toBe("animal");
      expect(straightSectorPack(evidence), evidence)
        .toBe("generic");
      const r = resolveTerminology({
        identity: evidence, evidence,
      });
      expect(r.loadedPack, evidence).toBeNull();
      expect(r.sector, evidence).toBe("animal");
      expect(r.sectorIdentity?.state, evidence)
        .toBe("Suggested");
      expect(r.concepts, evidence).toEqual([]);
      expect(r.residuals.some((x) => x.field === "sector"),
        evidence).toBe(true);
    });

  it("embedded beside human declarative, all 5 sectors",
    { timeout: 180000 }, () => {
      for (const phrase of ANIMAL)
        for (const [sector, town, clause] of SECTORS) {
          const evidence = `${clause}. ${phrase}.`;
          const r = resolveTerminology({
            sector, identity: "Brandname",
            brandName: "Brandname", evidence,
            structuredAddress: `${town}, Malta`,
          });
          expect(r.residuals, evidence)
            .toContainEqual(expect.objectContaining({
              field: "sector",
              reason: "animal-sector-owner-confirm",
            }));
          for (const concept of r.concepts) {
            expect(concept.state, evidence).toBe("Suggested");
            expect(concept.confirmable, evidence).toBe(false);
            expect(concept.offerConfirmable, evidence)
              .toBe(false);
          }
          expect(r.concepts.length, evidence)
            .toBeGreaterThan(0);
        }
    });

  it("legit human/food/welcome preserved", () => {
    for (const [term, sector, pack] of [
      ["horse riding tours in Malta",
        "hotels", "hotels-experiences"],
      ["Maltese rabbit stew", "restaurants", "hospitality"],
      ["Our restaurant serves rabbit",
        "restaurants", "hospitality"],
      ["rabbit-friendly dental clinic for children",
        "clinics", "clinics"],
      ["Our clinic treats rabbit owners",
        "clinics", "clinics"],
      ["Our hotel welcomes dogs in Valletta",
        "hotels", "hotels-experiences"],
      ["Physiotherapy for children in Mosta",
        "clinics", "clinics"],
    ] as const) {
      expect(detectSectorHint(term), term).toBe(sector);
      expect(straightSectorPack(term), term).toBe(pack);
    }
    for (const [sector, town, clause] of SECTORS) {
      const r = resolveTerminology({
        sector, identity: "Brandname",
        brandName: "Brandname", evidence: `${clause}.`,
        structuredAddress: `${town}, Malta`,
      });
      expect(r.residuals.some((x) =>
        x.reason === "animal-sector-owner-confirm"),
        sector).toBe(false);
      expect(r.concepts.length, sector).toBeGreaterThan(0);
    }
  });
});
