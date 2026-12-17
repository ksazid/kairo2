import { describe, expect, it } from "vitest";
import type { BrandBrainFieldDto } from "@kairo/contracts";
import { DomainValidationError } from "./index";
import {
  RELEVANCE_MARGIN_THRESHOLD,
  cosineSimilarity,
  evaluateRelevanceMargin,
  partitionByRelevanceMargin,
  tokenizeRelevanceText,
} from "./relevance-margin";
import { SECTOR_INTELLIGENCE_PACKS, selectSectorIntelligencePack } from "./sector-packs";
import { BRAND_SECTOR_FIELD_KEY, resolveBrandSectorClassification } from "./brand-sector";
import { resolveBrandSourcePolicy, validateSectorIntelligencePack } from "./source-policy";
import { DEFAULT_SOURCE_REGISTRY } from "./source-registry";

const glassBrand = [
  "Hand-blown coloured glass vases, bowls and ornaments made in Malta",
  "Glassblowing demonstrations and handmade glass gifts for visitors",
  "Care guidance for handmade glassware and wedding gift lists",
];
const fashionBrand = [
  "Fashion designer clothing with bold prints made in Malta",
  "Seasonal womenswear collections, dresses and occasion outfits",
  "Styling guidance for weddings and summer events",
];

describe("relevance margin gate", () => {
  it("accepts a candidate grounded in Brand evidence", () => {
    const result = evaluateRelevanceMargin({
      candidateText: "How hand-blown glass vases get their colour during glassblowing",
      brandTexts: glassBrand,
    });
    expect(result.accepted).toBe(true);
    expect(result.verdict).toBe("accepted");
    expect(result.margin).toBeGreaterThanOrEqual(RELEVANCE_MARGIN_THRESHOLD);
    expect(result.brandSimilarity).toBeGreaterThan(result.genericSimilarity);
    expect(result.lexical.matchedBrandTerms).toContain("glass");
    expect(result.embedding).toBeUndefined();
  });

  it("rejects a tangential generic idea for a specialist Brand", () => {
    const result = evaluateRelevanceMargin({
      candidateText: "Prezi storytelling and presentation tips for business owners",
      brandTexts: glassBrand,
    });
    expect(result.accepted).toBe(false);
    expect(result.verdict).toBe("tangential");
    expect(result.margin).toBeLessThan(RELEVANCE_MARGIN_THRESHOLD);
    expect(result.reason).toContain("tangential");
  });

  it("rejects an unrelated sector idea even when it sounds like a post", () => {
    const result = evaluateRelevanceMargin({
      candidateText: "Car rental tips for driving around the island this summer",
      brandTexts: fashionBrand,
    });
    expect(result.accepted).toBe(false);
    expect(result.margin).toBeLessThan(RELEVANCE_MARGIN_THRESHOLD);
  });

  it("rejects generic marketing advice that mentions the audience", () => {
    const result = evaluateRelevanceMargin({
      candidateText: "Social media marketing tips to grow your audience and engagement",
      brandTexts: ["Seasonal restaurant menus, local dining and chef specials"],
    });
    expect(result.accepted).toBe(false);
    expect(result.genericSimilarity).toBeGreaterThan(result.brandSimilarity);
  });

  it("uses a caller-supplied generic baseline instead of the default", () => {
    const result = evaluateRelevanceMargin({
      candidateText: "Glassblowing colour techniques for handmade vases",
      brandTexts: glassBrand,
      genericTexts: ["Glassblowing colour techniques for handmade vases explained"],
    });
    // Identical to the generic baseline, so there is no Brand margin.
    expect(result.accepted).toBe(false);
    expect(result.margin).toBeLessThan(RELEVANCE_MARGIN_THRESHOLD);
  });

  it("accepts at exactly the 0.05 margin and rejects just below it", () => {
    const base = {
      candidateText: "candidate",
      brandTexts: ["brand evidence"],
      genericTexts: ["generic baseline"],
      lexicalTerms: [],
      embeddingWeight: 1,
      candidateEmbedding: [1, 0],
      brandEmbeddings: [[0.6, 0.8]],
    };
    const atGate = evaluateRelevanceMargin({
      ...base,
      genericEmbeddings: [[0.55, Math.sqrt(1 - 0.55 ** 2)]],
    });
    expect(atGate.margin).toBeCloseTo(0.05, 10);
    expect(atGate.accepted).toBe(true);

    const belowGate = evaluateRelevanceMargin({
      ...base,
      genericEmbeddings: [[0.56, Math.sqrt(1 - 0.56 ** 2)]],
    });
    expect(belowGate.margin).toBeCloseTo(0.04, 10);
    expect(belowGate.accepted).toBe(false);
  });

  it("blends caller-supplied embedding vectors (e.g. BGE) with TF-IDF", () => {
    // No lexical overlap at all: only the embedding can carry this candidate.
    const result = evaluateRelevanceMargin({
      candidateText: "Quench your thirst on a hot afternoon",
      brandTexts: ["Sparkling bitter orange soda"],
      genericTexts: ["Business growth tips"],
      lexicalTerms: [],
      candidateEmbedding: { provider: "bge", model: "bge-small", dimensions: 2, values: [1, 0] },
      brandEmbeddings: [[0.8, 0.6]],
      genericEmbeddings: [[0.2, Math.sqrt(1 - 0.2 ** 2)]],
    });
    expect(result.lexical.brandSimilarity).toBe(0);
    expect(result.embedding).toMatchObject({ weight: 0.5 });
    expect(result.embedding!.brandSimilarity).toBeCloseTo(0.8, 10);
    expect(result.accepted).toBe(true);
  });

  it("adds a capped lexical boost for exact distinctive Brand terms", () => {
    const input = {
      candidateText: "Duke 390 chain care, Duke 390 tyres and Duke 390 brakes",
      brandTexts: ["KTM Duke 390 motorcycle maintenance and responsible riding"],
      lexicalTerms: ["Duke 390", "chain", "tyres", "brakes", "motorcycle"],
    };
    const boosted = evaluateRelevanceMargin(input);
    expect(boosted.lexical.matchedBrandTerms).toEqual(["Duke 390", "chain", "tyres", "brakes"]);
    expect(boosted.lexical.boost).toBeCloseTo(0.06, 10); // capped, not 4 x 0.02

    const unboosted = evaluateRelevanceMargin({ ...input, lexicalBoostPerTerm: 0 });
    expect(unboosted.lexical.boost).toBe(0);
    expect(boosted.brandSimilarity).toBeGreaterThan(unboosted.brandSimilarity);
  });

  it("can require an absolute Brand similarity floor as well as the margin", () => {
    const result = evaluateRelevanceMargin({
      candidateText: "Glass gifts",
      brandTexts: glassBrand,
      minBrandSimilarity: 0.99,
    });
    expect(result.accepted).toBe(false);
    expect(result.reason).toContain("below the required");
  });

  it("partitions candidates preserving order", () => {
    const candidates = [
      "Hand-blown glass vase colours from the glassblowing studio",
      "Leadership lessons and management advice for growing teams",
      "Handmade glass wedding gifts and glassware care",
    ];
    const { accepted, tangential } = partitionByRelevanceMargin(candidates, (candidateText) => ({
      candidateText,
      brandTexts: glassBrand,
    }));
    expect(accepted.map(({ item }) => item)).toEqual([candidates[0], candidates[2]]);
    expect(tangential.map(({ item }) => item)).toEqual([candidates[1]]);
  });

  it("rejects invalid inputs instead of guessing", () => {
    expect(() => evaluateRelevanceMargin({ candidateText: " ", brandTexts: glassBrand }))
      .toThrow(DomainValidationError);
    expect(() => evaluateRelevanceMargin({ candidateText: "Glass", brandTexts: [] }))
      .toThrow(DomainValidationError);
    expect(() => evaluateRelevanceMargin({ candidateText: "Glass", brandTexts: glassBrand, genericTexts: [] }))
      .toThrow(DomainValidationError);
    expect(() => evaluateRelevanceMargin({ candidateText: "Glass", brandTexts: glassBrand, marginThreshold: 2 }))
      .toThrow(DomainValidationError);
    // Embeddings are all-or-none and must line up with the texts.
    expect(() => evaluateRelevanceMargin({
      candidateText: "Glass", brandTexts: glassBrand, candidateEmbedding: [1, 0],
    })).toThrow(DomainValidationError);
    expect(() => evaluateRelevanceMargin({
      candidateText: "Glass",
      brandTexts: glassBrand,
      genericTexts: ["generic"],
      candidateEmbedding: [1, 0],
      brandEmbeddings: [[1, 0]],
      genericEmbeddings: [[0, 1]],
    })).toThrow(DomainValidationError);
    expect(() => evaluateRelevanceMargin({
      candidateText: "Glass",
      brandTexts: ["glass"],
      genericTexts: ["generic"],
      candidateEmbedding: [1, 0, 0],
      brandEmbeddings: [[1, 0]],
      genericEmbeddings: [[0, 1]],
    })).toThrow(DomainValidationError);
  });

  it("tokenizes with diacritics, stopwords and plural stemming", () => {
    expect(tokenizeRelevanceText("The cafés and the dresses")).toEqual(["cafe", "dress"]);
    expect(tokenizeRelevanceText("Hand-blown glass")).toEqual(["hand", "blown", "glass"]);
  });

  it("computes dense cosine similarity and rejects zero vectors", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 10);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 10);
    expect(cosineSimilarity({ values: [3, 4] }, [3, 4])).toBeCloseTo(1, 10);
    expect(() => cosineSimilarity([0, 0], [1, 0])).toThrow(DomainValidationError);
    expect(() => cosineSimilarity([1], [1, 0])).toThrow(DomainValidationError);
  });
});

function field(
  fieldKey: string,
  value: string,
  state: BrandBrainFieldDto["state"] = "inferred",
  sourceIds = ["source-1"],
): BrandBrainFieldDto {
  return {
    id: fieldKey, workspaceId: "w", brandId: "b", fieldKey,
    section: fieldKey.startsWith("content.") ? "content-strategy" : "identity",
    value, state, sourceIds, version: 1, updatedAt: "2026-11-24T00:00:00Z",
  };
}

const NEW_PACKS = [
  "fashion-retail", "clinics", "real-estate", "salons-spas",
  "hotels-experiences", "fitness-coaching", "home-services", "education",
] as const;

describe("SMB sector packs", () => {
  it.each(NEW_PACKS)("ships a valid %s pack with local-first sources", (id) => {
    const pack = SECTOR_INTELLIGENCE_PACKS[id];
    expect(pack.id).toBe(id);
    expect(validateSectorIntelligencePack(pack)).toBe(pack);
    expect(pack.topics.length).toBeGreaterThanOrEqual(3);
    expect(pack.queryTemplates.length).toBeGreaterThanOrEqual(3);
    expect(pack.sourceWeights.github).toBe(0);
    expect(pack.sourceWeights["hacker-news"]).toBe(0);
    expect(pack.sourceWeights["agent-reach"]).toBeGreaterThanOrEqual(0.8);
    // Every weighted source must exist in the registry or policy resolution throws.
    const policy = resolveBrandSourcePolicy(
      { sectorPackId: id, geographies: [], languages: [], audiences: [], topics: [], excludedTopics: [], goals: [] },
      pack,
      DEFAULT_SOURCE_REGISTRY,
    );
    expect(policy.packId).toBe(id);
    expect(policy.entries.some((entry) => entry.enabled)).toBe(true);
  });

  it.each([
    ["Fashion", "fashion-retail"], ["Retail", "fashion-retail"], ["Clinic", "clinics"],
    ["Real Estate", "real-estate"], ["Hair Salon", "salons-spas"], ["Hotel", "hotels-experiences"],
    ["Gym", "fitness-coaching"], ["Home Services", "home-services"], ["Education", "education"],
    // Existing packs keep winning their own labels.
    ["IAS", "ias-upsc-education"], ["Restaurant", "hospitality"], ["Motorcycles", "motorcycles"],
  ])("selects %s as %s from sector metadata", (sector, id) => {
    const profile = { sector, geographies: [], languages: [], audiences: [], topics: [], excludedTopics: [], goals: [] };
    expect(selectSectorIntelligencePack(profile).id).toBe(id);
  });

  it.each([
    ["Fashion clothing boutique in Valletta", "fashion-retail"],
    ["Dental clinic and physiotherapy", "clinics"],
    ["Estate agency for property sales and lettings", "real-estate"],
    ["Hair salon and day spa", "salons-spas"],
    ["Beach resort hotel and guided tours", "hotels-experiences"],
    ["Gym with personal training and pilates", "fitness-coaching"],
    ["Plumbing, electrical services and home renovation", "home-services"],
    ["Language school with online learning and tutoring", "education"],
  ])("suggests %s -> %s and readies it once confirmed", (text, id) => {
    expect(resolveBrandSectorClassification([field("identity.category", text)]))
      .toMatchObject({ status: "needs-confirmation", candidatePackIds: [id] });
    expect(resolveBrandSectorClassification([
      field("identity.category", text),
      field(BRAND_SECTOR_FIELD_KEY, id, "confirmed", []),
    ])).toMatchObject({ status: "ready", sectorPackId: id });
  });

  it.each([
    "Retail shop", "Boutique stays", "Coaching and training", "Beauty products",
    "Property",
  ])("does not guess a sector from ambiguous %s", (text) => {
    expect(resolveBrandSectorClassification([field("identity.category", text)]).candidatePackIds).toEqual([]);
  });

  it("embedding fallback suggests (never decides) for a richer glassblowing description", () => {
    const result = resolveBrandSectorClassification([
      field("identity.category", "Glassblowing studio and retail shop for handmade glass"),
    ]);
    expect(result.status).toBe("missing");
    expect(result.sectorPackId).toBeUndefined();
    expect(result.candidatePackIds).toEqual(["fashion-retail"]);
    expect(result.reason).toContain("Embedding suggestion: fashion-retail");
    expect(result.sourceIds).toEqual([]);
  });

  it("lets specialist packs absorb their parent instead of conflicting", () => {
    expect(resolveBrandSectorClassification([field("identity.category", "IAS UPSC education")]).candidatePackIds)
      .toEqual(["ias-upsc-education"]);
    expect(resolveBrandSectorClassification([
      field("identity.category", "Hotel hospitality with restaurant dining"),
    ]).candidatePackIds).toEqual(["hotels-experiences"]);
  });

  it("asks the owner to decide a genuine cross-sector overlap (needs-confirmation, not a deadlock)", () => {
    const result = resolveBrandSectorClassification([field("identity.category", "Aesthetic clinic and day spa")]);
    expect(result.status).toBe("needs-confirmation");
    expect(result.candidatePackIds).toEqual(["clinics", "salons-spas"]);
  });
});
