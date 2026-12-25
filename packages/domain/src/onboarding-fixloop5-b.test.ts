/** Fixloop5 Slice B (QA 8a72518 Slice B + PII): structural
 *  ranking-shape claims, website writer production caller
 *  (bootstrap + identity save), IBAN any-separator scrub,
 *  verbal price shapes, compound true splits. Local only.
 *  Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  resolveTerminology, scrubPii, splitCompoundNames,
} from "./terminology-resolver";
import { BrandBrainBootstrapService } from "./brand-brain-bootstrap";
import { KairoService } from "./index";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claims ranking shape blocked (8a72518 B.3)", () => {
  it.each([
    "Top salon for hair colour in Sliema",
    "Top hotel with sea views in St Julian's",
    "Top clinic for dental implants in Mosta",
    "Top dental clinic for implants and orthodontics",
    "Top in Malta for property rentals and sales",
    "Leaders in aesthetics for skin treatments",
    "Leader in orthodontics for braces in Malta",
    "Leader in the Maltese market for lettings",
    "Leaders in hairdressing across the island",
    "Most famous bakery in Mosta for pastizzi",
    "Most iconic hotel in Valletta with harbour views",
    "Most beloved cafe in Birkirkara for brunch",
    "Most sought-after salon in Attard for colour",
    "Most highly rated clinic in Gozo for implants",
    "Malta's most cherished restaurant for seafood",
    "The most adored spa in Mellieha for massages",
    "Favourite practice for dental care in Mosta",
    "Favourite pizzeria in Valletta for wood-fired pizza",
    "Favourite eatery in Gzira for brunch and coffee",
    "Favourite optician in Birkirkara for eye tests",
    "Favourite studio in Sliema for pilates classes",
    "Greatest bakery in Qormi for traditional bread",
    "Largest hotel in Malta with a rooftop pool",
    "Oldest restaurant in Valletta for rabbit stew",
    "Iconic bakery in Mosta for pastizzi daily",
    "Famous salon in Sliema for hair colour",
    "Beloved clinic in Attard for skin treatments",
    "Sought-after studio in Birkirkara for yoga",
    "Highly rated hotel in Mellieha with sea views",
    "Well-reviewed restaurant in Valletta for seafood",
    "Leading provider of dental care in Malta",
    "Leading name in hospitality across Malta",
    "Go-to salon in Sliema for hair colour",
    "№1 bakery in Mosta for pastizzi",
    "Much-loved restaurant in Valletta for seafood",
    "Well-known hotel in Sliema with sea views",
    "Outstanding clinic in Mosta for implants",
    "Leading light in aesthetics for skin treatments",
    "Favourite haunt in Gzira for brunch and coffee",
    "#1 clinic in Birkirkara for implants",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
    expect(claim(value).reasons, value).toContain("claim-superlative");
  });
});

describe("claims legit copy preserved (8a72518 B.3)", () => {
  it.each([
    "Leading tours around Valletta every morning",
    "Leading classes in yoga and pilates weekly",
    "Leading workshops for beginners in Sliema",
    "Leading edge technology for dental imaging",
    "Cured salmon with capers and lemon on sourdough",
    "Premier League football shown live every weekend",
    "Our team leader in Birkirkara is Maria the stylist",
    "Course leader in Malta runs the Saturday class",
    "Our studio is on the 1st floor in Sliema",
    "First visit and 1st consultation for new patients",
    "Our favourite dishes include rabbit stew and bragioli",
    "Most treatments take thirty minutes in our clinic",
    "Most of our clients book ahead for Saturdays",
    "Famous dishes include pastizzi and ftira daily",
    "Freshest fish at our restaurant in Marsaxlokk",
    "Latest clinic news and opening hours in Mosta",
    "Warmest welcome at our hotel in Valletta",
    "Go to our salon in Sliema for hair colour",
    "Leader in charge of reception is Maria in Sliema",
    "Popular dishes include pastizzi and ftira in Mosta",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(claim(value).verdict, value).not.toBe("reject");
  });
});

describe("IBAN any-separator scrub (8a72518 PII)", () => {
  it.each([
    "pay MT84_MALT_0110_0001_2345_MTLC_AST0_01S now",
    "pay MT84:MALT:0110:0001:2345:MTLC:AST0:01S now",
    "pay MT84 - MALT - 0110 - 0001 - 2345 - MTLC - AST0 - 01S now",
    "pay MT84\tMALT\t0110\t0001\t2345\tMTLC\tAST0\t01S now",
    "pay MT84|MALT|0110|0001|2345|MTLC|AST0|01S now",
    "pay MT84_MALT:0110 - 0001|2345.MTLC/AST0_01S now",
    "pay mt84_malt_0110_0001_2345_mtlc_ast0_01s now",
    "pay MT_84_MALT_0110_0001_2345_MTLC_AST0_01S now",
    "pay DE89_3704_0044_0532_0130_00 now",
    "pay GB29_NWBK_6016_1331_9268_19 now",
  ])("scrubs: %s", (raw) => {
    const out = scrubPii(raw);
    expect(out.found, raw).toBe(true);
    expect(out.text, raw).toContain("[pii]");
    expect(out.text, raw).not.toMatch(/mt84|malt|de89|3704|gb29|nwbk/i);
    expect(out.text, raw).toContain("now");
  });
  it("short product codes and prose untouched", () => {
    expect(scrubPii("SKU MT84/1234 in stock").found).toBe(false);
    expect(scrubPii("code ab12cd34 in stock").found).toBe(false);
    expect(scrubPii("dinner at eight in Valletta").found).toBe(false);
  });
});

describe("verbal price shapes residual (8a72518 PII)", () => {
  it.each([
    "implants twenty-five euro in Mosta",
    "whitening €25-ish this week",
    "consultation from twenty euros in Mosta",
    "sessions two for one on Tuesdays",
    "implants twenty-ish euros this month",
    "whitening 25-ish euros this week",
    "consultation starting at fifty in Mosta",
    "implants only twenty this week",
    "sessions twenty per person on Saturdays",
    "stays fifty a night in Valletta",
    "whitening a tenner this week",
    "treatments thirty percent cheaper in January",
    "implants discounted by twenty percent",
    "stays marked down twenty percent",
    "save up to fifty percent on implants",
    "a third off treatments this week",
    "buy two get one free on sessions",
    "buy-one-get-one-free on treatments",
    "3-for-2 sessions on Tuesdays",
    "three for two nights in Valletta",
    "two nights for the price of one",
    "free second night in Valletta",
    "kids go free on Sundays",
    "free for children under twelve",
    "entry gratis this weekend",
    "special price for implants in Mosta",
    "introductory offer for new patients",
    "now on sale in our Sliema salon",
    "free wifi and parking for guests",
    "half the price for members",
    "discount twenty percent on stays",
    "prices start at twenty-five in Mosta",
    "no booking fee for appointments",
    "free admission this weekend",
    "twenty-five for two on Tuesdays",
    "fifty percent savings on treatments",
  ])("price residual: %s", (evidence) => {
    const r = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic", evidence,
    });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
  });
  it.each([
    "dental implants and orthodontics in Mosta, fifty percent of patients return",
    "only twenty minutes from Valletta by bus",
    "table for two in our Valletta restaurant",
    "property for sale in Sliema with sea views",
    "open from 9 in the morning in Mosta",
  ])("no price residual: %s", (evidence) => {
    const r = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic", evidence,
    });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
  });
});

describe("compounds true splits, false splits whole (8a72518 PII)", () => {
  it.each([
    ["dentalpearl", /dental pearl/i],
    ["hotelazzurro", /hotel azzurro/i],
    ["cafebella", /cafe bella/i],
    ["clinicmia", /clinic mia/i],
    ["salonbella", /salon bella/i],
    ["bakerycasa", /bakery casa/i],
    ["bellabar", /bella bar/i],
    ["pearlyoga", /pearl yoga/i],
    ["pearlskinclinic", /pearl skin clinic/i],
    ["pearloptician", /pearl optician/i],
    ["pearlpharmacy", /pearl pharmacy/i],
    ["casaboutique", /casa boutique/i],
    ["marinaresort", /marina resort/i],
    ["olivebistro", /olive bistro/i],
    ["nailart", /nail art/i],
    ["gymfit", /gym fit/i],
    ["pearldentalclinic", /pearl dental clinic/i],
    ["glowbeautysalon", /glow beauty salon/i],
  ] as const)("splits %s", (word, expected) => {
    expect(splitCompoundNames(word), word).toMatch(expected);
  });
  it.each([
    "spaghetti", "cafeteria", "clinician", "hotelier", "barbecue",
    "gymnasium", "thumbnail", "handlebar", "vespa", "spacious",
    "barista", "barbell", "spatula", "gymnastics", "medication",
    "therapist", "beautiful", "properties", "restaurants", "salons",
    "barber", "salon", "dental", "aesthetics", "healthcare",
    "barbershop", "restaurant", "wheelchair", "moleskin", "hairline",
    "aesthetician", "traveller", "fingernail", "thumbnails",
  ])("whole: %s", (word) => {
    expect(splitCompoundNames(word), word).toBe(word);
  });
});

/* Minimal in-memory repository for the bootstrap/identity
   save paths (same shape as brand-brain-bootstrap.test.ts). */
function fakeRepo(brand: Record<string, unknown>) {
  const fields: Array<Record<string, unknown>> = [];
  const sources: Array<Record<string, unknown>> = [];
  const repo = {
    fields, sources,
    getBrandForAccount: async () => brand,
    listBrandBrainFields: async () => fields.map((f) => ({ ...f })),
    listKnowledgeSources: async () => sources.map((s) => ({ ...s })),
    putConfirmedBrandBrainField: async (
      _a: string, _b: string, fieldKey: string,
      input: { section: string; value: string; expectedVersion?: number },
    ) => {
      const existing = fields.find((f) => f.fieldKey === fieldKey);
      const field = {
        id: existing?.id ?? `field-${fields.length + 1}`,
        workspaceId: "workspace-1", brandId: "brand-1",
        section: input.section, fieldKey, value: input.value,
        state: "confirmed", sourceIds: [],
        version: Number(existing?.version ?? 0) + 1,
        updatedAt: "2026-12-23T00:00:00.000Z",
      };
      const next = fields.filter((f) => f.fieldKey !== fieldKey);
      fields.length = 0; fields.push(...next, field);
      return field;
    },
    recordInferredBrandBrainField: async (
      _a: string, _b: string,
      input: { section: string; fieldKey: string; value: string; sourceIds: string[]; evidenceQuote?: string; confidence?: string },
    ) => {
      const existing = fields.find((f) => f.fieldKey === input.fieldKey);
      if (existing?.state === "confirmed") return existing;
      const field = {
        id: existing?.id ?? `field-${fields.length + 1}`,
        workspaceId: "workspace-1", brandId: "brand-1",
        section: input.section, fieldKey: input.fieldKey,
        value: input.value, state: "inferred",
        sourceIds: [...input.sourceIds],
        ...(input.evidenceQuote ? { evidenceQuote: input.evidenceQuote } : {}),
        version: Number(existing?.version ?? 0) + 1,
        updatedAt: "2026-12-23T00:00:00.000Z",
      };
      const next = fields.filter((f) => f.fieldKey !== input.fieldKey);
      fields.length = 0; fields.push(...next, field);
      return field;
    },
    createKnowledgeSource: async (
      _a: string, _b: string,
      input: { type: string; status: string; title?: string; sourceUrl?: string },
    ) => {
      const source = {
        id: `source-${sources.length + 1}`, workspaceId: "workspace-1",
        brandId: "brand-1", type: input.type, status: input.status,
        ...(input.title ? { title: input.title } : {}),
        ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
        hasPrivateContent: false,
        createdAt: "2026-12-23T00:00:00.000Z",
        updatedAt: "2026-12-23T00:00:00.000Z",
      };
      sources.push(source);
      return source;
    },
  };
  return repo;
}
const reader = {
  read: async (url: string) => ({
    url, title: "Pearl Dental Clinic",
    excerpt: "Pearl Dental Clinic in Mosta offers dental implants and orthodontics for patients.",
    retrievedAt: "2026-12-23T00:00:00.000Z",
  }),
};
const placesDisabled = {
  lookup: async () => ({
    status: "no-match", mode: "disabled", query: "Pearl Dental Clinic",
    attribution: "Places disabled in test", candidates: [], branchOptions: [],
    proposals: [], typedFacts: [], autoConfirmed: [], manualContinues: true,
    cacheHit: false,
    usage: { receipt: { reason: "disabled" } },
  }),
};

describe("website writer production caller: bootstrap (8a72518 B.2)", () => {
  it("structured publicSourceUrl persists confirmed identity.website", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://www.PearlDental.mt/book",
    });
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    const result = await service.build("account-1", "brand-1", {});
    const website = result.brain.find((f) => f.fieldKey === "identity.website");
    expect(website).toMatchObject({
      value: "https://pearldental.mt", state: "confirmed", section: "identity",
    });
    expect(repo.fields.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", state: "confirmed" });
  });

  it("scoped saved website source persists confirmed identity.website", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
    });
    repo.sources.push({
      id: "source-1", workspaceId: "workspace-1", brandId: "brand-1",
      type: "website", status: "active", title: "Pearl Dental",
      sourceUrl: "https://pearldental.mt/", hasPrivateContent: false,
      createdAt: "2026-12-23T00:00:00.000Z", updatedAt: "2026-12-23T00:00:00.000Z",
    });
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    await service.build("account-1", "brand-1", { publicReferenceSourceId: "source-1" });
    expect(repo.fields.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", state: "confirmed" });
  });

  it("social profile / CDN structured URL writes no website field", async () => {
    for (const publicSourceUrl of [
      "https://www.instagram.com/pearldental/",
      "https://images.unsplash.com/photo-1",
      "https://res.cloudinary.com/demo/image/upload/pearl.jpg",
    ]) {
      const repo = fakeRepo({
        id: "brand-1", workspaceId: "workspace-1",
        name: "Pearl Dental Clinic", publicSourceUrl,
      });
      const service = new BrandBrainBootstrapService(
        repo as never, undefined, reader, placesDisabled as never);
      await service.build("account-1", "brand-1", {});
      expect(repo.fields.find((f) => f.fieldKey === "identity.website"),
        publicSourceUrl).toBeUndefined();
    }
  });

  it("existing owner-confirmed website never overwritten by bootstrap", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://rivalclinic.mt/",
    });
    repo.fields.push({
      id: "field-1", workspaceId: "workspace-1", brandId: "brand-1",
      section: "identity", fieldKey: "identity.website",
      value: "https://pearldental.mt", state: "confirmed",
      sourceIds: [], version: 3, updatedAt: "2026-12-23T00:00:00.000Z",
    });
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    await service.build("account-1", "brand-1", {});
    expect(repo.fields.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", version: 3 });
  });
});

describe("website writer production caller: identity save (8a72518 B.2)", () => {
  it("owner identity.website save normalizes to confirmed domain", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
    });
    const service = new KairoService(repo as never);
    const saved = await service.putBrandBrainField(
      "account-1", "brand-1", "identity.website",
      { section: "identity", value: "https://www.PearlDental.mt/book" });
    expect(saved).toMatchObject({
      fieldKey: "identity.website", value: "https://pearldental.mt",
      state: "confirmed",
    });
  });
  it.each([
    "see pearldental.mt today",
    "pearldental.mt rivalclinic.mt",
    "https://user:pass@pearldental.mt",
    "https://images.unsplash.com/photo-1",
    "https://www.instagram.com/pearldental/",
    "not a domain",
  ])("identity.website save rejects: %s", async (value) => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
    });
    const service = new KairoService(repo as never);
    await expect(service.putBrandBrainField(
      "account-1", "brand-1", "identity.website",
      { section: "identity", value })).rejects.toThrow(/website domain/);
    expect(repo.fields).toEqual([]);
  });
});
