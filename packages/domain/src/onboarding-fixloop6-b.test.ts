/** Fixloop6 Slice B (QA 4e9ec08 Slice B): structural ranking
 *  shape (sector-noun union, modifier distance, town
 *  possessive, leader across/among/leading-the-way, Top-for-X
 *  scope; guided tours / walking-group leader legit),
 *  shared-host default-deny by registrable domain + invalid
 *  confirmed website repair + trailing dot, GenAI -> ai,
 *  IBAN any group size / per-character, verbal price shapes.
 *  Local only. Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import { evaluateClaimText, hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  confirmedWebsiteDomain, identityWebsiteField, isSharedPlatformHost,
  registrableDomain, withIdentityWebsiteField,
} from "./brand-brain-wiring";
import { resolveTerminology, scrubPii } from "./terminology-resolver";
import {
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, normalizeMediaSource, resolveMediaSource,
} from "./media-source";
import { BrandBrainBootstrapService } from "./brand-brain-bootstrap";
import { KairoService } from "./index";

const claim = (value: string) =>
  evaluateClaimText(value, { fieldKey: "identity.description" });

describe("claims ranking shape per sector blocked (4e9ec08 B)", () => {
  it.each([
    // Clinics / dental / aesthetics.
    "Top dental surgery for implants in Mosta",
    "Top small family-run dental practice in Mosta",
    "Sliema's top clinic for skin treatments",
    "Leader across Malta for dental implants",
    "Leader among clinics in Malta for orthodontics",
    "Leading the way in orthodontics in Malta",
    "Top for implants in Malta",
    "Most famous polyclinic in Birkirkara for check-ups",
    // Hotels / experiences.
    "Top guesthouse with harbour views in Valletta",
    "Top small family-run hotel in Mellieha",
    "Valletta's top lodge for weekend stays",
    "Leader across the island for boutique stays",
    "Leader among hotels in Malta for sea views",
    "Leading the way in hospitality across Malta",
    "Top for sea-view stays in Malta",
    // Restaurants / cafés (QA nouns verbatim).
    "Top gelateria in Sliema for pistachio gelato",
    "Top osteria in Valletta for handmade pasta",
    "Top coffee house in Gzira for brunch",
    "Top small family-run bakery in Qormi",
    "Sliema's top gelateria for summer evenings",
    "Leader among restaurants in Malta for seafood",
    "Leader across Malta for wood-fired pizza",
    "Top for pastizzi in Malta",
    "Favourite brasserie in Valletta for Sunday lunch",
    // Real estate.
    "Top estate agency in Sliema for lettings",
    "Top small family-run lettings agency in Birkirkara",
    "Birkirkara's top brokerage for property sales",
    "Leader across Malta for lettings and sales",
    "Leader among agencies in Malta for rentals",
    "Top for rentals in Malta",
    "Leading the way in property across Malta",
    // Salons / spas / fitness (QA nouns verbatim).
    "Top barbershop in Hamrun for skin fades",
    "Top health club in St Julian's for strength training",
    "Top small family-run salon in Attard",
    "Attard's top barbershop for beard trims",
    "Leader among salons in Malta for hair colour",
    "Leader across Malta for fitness coaching",
    "Top for hair colour in Malta",
    "Leading the way in fitness across Malta",
    // Unknown head noun: shape, not lexicon.
    "Top zorblax in Malta for weekend visits",
    "Favourite quuxery in Sliema for brunch",
    "Largest zorblax in Gozo with a rooftop terrace",
    "Sliema's first gelateria for pistachio gelato",
    "Go-to gelateria in Sliema for pistachio gelato",
  ])("rejects: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(claim(value).verdict, value).toBe("reject");
    expect(claim(value).reasons, value).toContain("claim-superlative");
  });
});

describe("claims legit copy preserved (4e9ec08 B)", () => {
  it.each([
    "Leading guided tours around Valletta every morning",
    "Guided tours around Valletta every morning",
    "Leader of our walking group meets walkers on Saturdays",
    "Leader of the Saturday walking group is Maria from Sliema",
    "Our guide is a leader among walkers in Malta",
    "Leading yoga classes in our Sliema studio weekly",
    "Leading classes in pilates and yoga weekly",
    "Chef's favourite specials change every weekend in Valletta",
    "Our favourite dishes include rabbit stew and bragioli",
    "Famous dishes include pastizzi and ftira daily",
    "Famous for pastizzi in Mosta since nineteen ninety",
    "Iconic harbour views from our hotel terrace in Valletta",
    "Top floor suite with sea views in our Valletta hotel",
    "Most treatments take thirty minutes in our clinic",
    "Most of our clients book ahead for Saturdays",
    "Sliema's favourite dishes include bragioli and rabbit stew",
    "Leading the way to the harbour on our morning walk",
    "Leading the way in the morning tour around Valletta",
    "Our team leader in Birkirkara is Maria the stylist",
    "Leader in charge of reception is Maria in Sliema",
    "Freshest fish at our restaurant in Marsaxlokk",
    "Warmest welcome at our hotel in Valletta",
  ])("admits: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(claim(value).verdict, `${value} ${JSON.stringify(claim(value).reasons)}`).not.toBe("reject");
  });
});

describe("website shared-host default-deny (4e9ec08 B)", () => {
  it.each([
    "https://www.tiktok.com/@pearldental",
    "https://x.com/pearldental",
    "https://www.linkedin.com/company/pearl-dental",
    "https://www.tripadvisor.com/Restaurant_Review-pearl",
    "https://www.tripadvisor.co.uk/Restaurant_Review-pearl",
    "https://www.booking.com/hotel/mt/pearl.html",
    "https://linktr.ee/pearldental",
    "https://storage.googleapis.com/pearl-bucket/clinic.jpg",
    "https://pearl-bucket.storage.googleapis.com/clinic.jpg",
    "https://s3.amazonaws.com/pearl-bucket/clinic.jpg",
    "https://pearl-bucket.s3.eu-west-1.amazonaws.com/clinic.jpg",
    "https://firebasestorage.googleapis.com/v0/b/pearl/o/clinic.jpg",
    "https://pearl.firebasestorage.app/clinic.jpg",
    "https://www.instagram.com/pearldental/",
    "https://pearldental.wixsite.com/home",
    "https://pearldental.squarespace.com/",
    "https://pearldental.wordpress.com/",
    "https://sites.google.com/view/pearldental",
    "https://pearl.storage.example.com/clinic.jpg",
    "https://pearl.sites.example.com/home",
    "https://booking.mt/pearl",
    "https://sites.com/pearl",
    "https://storage.example.com/pearl",
    "https://links.page/pearl",
    "https://pearl.vercel.app/",
    "https://pearl.github.io/",
    "https://images.unsplash.com/photo-1",
    "https://res.cloudinary.com/pearl/image/upload/clinic.jpg",
    "https://cdn.pearldental.mt/clinic.jpg",
    "https://storage.pearldental.mt/clinic.jpg",
  ])("never confirmed identity.website: %s", (value) => {
    expect(confirmedWebsiteDomain(value), value).toBeUndefined();
    expect(identityWebsiteField([], {
      websiteUrl: value, websiteConfirmed: true,
    }), value).toBeUndefined();
  });

  it.each([
    ["https://www.PearlDental.mt/book", "pearldental.mt"],
    ["https://pearldental.mt./book", "pearldental.mt"],
    ["pearldental.mt.", "pearldental.mt"],
    ["https://pearldental.com.mt/", "pearldental.com.mt"],
    ["https://shop.pearldental.mt/", "shop.pearldental.mt"],
    ["https://pearl-dental.co.uk/", "pearl-dental.co.uk"],
  ])("ownable domain confirms: %s", (value, expected) => {
    expect(confirmedWebsiteDomain(value), value).toBe(expected);
  });

  it("registrable domain is the ownership unit", () => {
    expect(registrableDomain("shop.pearldental.mt")).toBe("pearldental.mt");
    expect(registrableDomain("www.pearldental.com.mt")).toBe("pearldental.com.mt");
    expect(registrableDomain("pearl.storage.googleapis.com")).toBe("googleapis.com");
    expect(registrableDomain("www.tripadvisor.co.uk")).toBe("tripadvisor.co.uk");
    expect(isSharedPlatformHost("pearldental.mt")).toBe(false);
    expect(isSharedPlatformHost("tiktok.com")).toBe(true);
  });

  it("invalid confirmed website is replaceable / stripped", () => {
    const invalid = [{
      fieldKey: "identity.website", section: "identity",
      value: "https://www.tiktok.com/@pearldental", state: "confirmed",
      version: 4,
    }];
    // No valid context: invalid confirmed row stripped, never shown.
    expect(withIdentityWebsiteField(invalid)).toEqual([]);
    // Valid structured context replaces it.
    const repaired = withIdentityWebsiteField(invalid, {
      websiteUrl: "https://pearldental.mt.", websiteConfirmed: true,
    });
    expect(repaired).toHaveLength(1);
    expect(repaired[0]).toMatchObject({
      fieldKey: "identity.website", value: "https://pearldental.mt",
      state: "confirmed",
    });
    // Valid confirmed row always wins over a different candidate.
    const valid = [{
      fieldKey: "identity.website", section: "identity",
      value: "https://pearldental.mt", state: "confirmed", version: 2,
    }];
    expect(withIdentityWebsiteField(valid, {
      websiteUrl: "https://rivalclinic.mt", websiteConfirmed: true,
    })[0]?.value).toBe("https://pearldental.mt");
  });
});

/* Minimal in-memory repository (same shape as fixloop5-b). */
function fakeRepo(brand: Record<string, unknown>) {
  const fields: Array<Record<string, unknown>> = [];
  const sources: Array<Record<string, unknown>> = [];
  const puts: Array<Record<string, unknown>> = [];
  const repo = {
    fields, sources, puts,
    getBrandForAccount: async () => brand,
    listBrandBrainFields: async () => fields.map((f) => ({ ...f })),
    listKnowledgeSources: async () => sources.map((s) => ({ ...s })),
    putConfirmedBrandBrainField: async (
      _a: string, _b: string, fieldKey: string,
      input: { section: string; value: string; expectedVersion?: number },
    ) => {
      puts.push({ fieldKey, ...input });
      const existing = fields.find((f) => f.fieldKey === fieldKey);
      if (input.expectedVersion !== undefined
        && Number(existing?.version ?? 0) !== input.expectedVersion) {
        throw new Error("ConcurrencyConflict");
      }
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
      input: { section: string; fieldKey: string; value: string; sourceIds: string[]; evidenceQuote?: string },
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
    cacheHit: false, usage: { receipt: { reason: "disabled" } },
  }),
};
function seedWebsite(repo: ReturnType<typeof fakeRepo>, value: string, version = 4) {
  repo.fields.push({
    id: "field-website", workspaceId: "workspace-1", brandId: "brand-1",
    section: "identity", fieldKey: "identity.website", value,
    state: "confirmed", sourceIds: [], version,
    updatedAt: "2026-12-23T00:00:00.000Z",
  });
}

describe("website repair path: bootstrap + owner save (4e9ec08 B)", () => {
  it("bootstrap replaces invalid confirmed platform website", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://pearldental.mt./book",
    });
    seedWebsite(repo, "https://www.tiktok.com/@pearldental");
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    await service.build("account-1", "brand-1", {});
    expect(repo.fields.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", state: "confirmed" });
  });

  it("bootstrap never overwrites a valid confirmed website", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://rivalclinic.mt/",
    });
    seedWebsite(repo, "https://pearldental.mt", 3);
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    await service.build("account-1", "brand-1", {});
    expect(repo.fields.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", version: 3 });
  });

  it("bootstrap normalises trailing-dot confirmed website", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
      publicSourceUrl: "https://pearldental.mt/",
    });
    seedWebsite(repo, "https://pearldental.mt.", 2);
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader, placesDisabled as never);
    await service.build("account-1", "brand-1", {});
    expect(repo.fields.find((f) => f.fieldKey === "identity.website"))
      .toMatchObject({ value: "https://pearldental.mt", state: "confirmed" });
  });

  it("shared-platform structured URL writes no website field", async () => {
    for (const publicSourceUrl of [
      "https://www.tiktok.com/@pearldental",
      "https://www.booking.com/hotel/mt/pearl.html",
      "https://linktr.ee/pearldental",
      "https://storage.googleapis.com/pearl/clinic.jpg",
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

  it("owner save repairs invalid confirmed website despite stale version", async () => {
    const repo = fakeRepo({
      id: "brand-1", workspaceId: "workspace-1", name: "Pearl Dental Clinic",
    });
    seedWebsite(repo, "https://www.tiktok.com/@pearldental", 4);
    const service = new KairoService(repo as never);
    const saved = await service.putBrandBrainField(
      "account-1", "brand-1", "identity.website",
      { section: "identity", value: "pearldental.mt.", expectedVersion: 1 });
    expect(saved).toMatchObject({
      fieldKey: "identity.website", value: "https://pearldental.mt",
      state: "confirmed",
    });
  });

  it.each([
    "https://www.tiktok.com/@pearldental",
    "https://x.com/pearldental",
    "https://www.booking.com/hotel/mt/pearl.html",
    "https://linktr.ee/pearldental",
    "https://s3.amazonaws.com/pearl/clinic.jpg",
  ])("owner website save rejects shared host: %s", async (value) => {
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

describe("GenAI source -> ai everywhere (4e9ec08 B)", () => {
  it.each(["GenAI", "genai", "gen-ai", "gen_ai", "Gen AI", "generative-ai",
    "GenerativeAI", "ai-generated"])("source %s is ai", (source) => {
    expect(mediaSourceFromPersistedRecord({ source, kind: "image" })).toBe("ai");
    expect(normalizeMediaSource(source)).toBe("ai");
  });
  it("GenAI + owner mixed media resolves ai, never owner", () => {
    expect(mediaSourceFromRefs([
      { id: "a", kind: "image", source: "GenAI" },
      { id: "b", kind: "image", source: "uploaded" },
    ])).toEqual({ mediaSource: "ai" });
    expect(resolveMediaSource({
      mediaSource: "GenAI", hasMedia: true,
    })).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "template-1", kind: "image", source: "template" }],
      "GenAI",
    )).toEqual({ mediaSource: "ai" });
  });
  it("GenAI provider / name / id / caption / attribution is ai", () => {
    expect(mediaSourceFromPersistedRecord(
      { kind: "image", provider: "GenAI" })).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { kind: "image", name: "GenAI clinic.jpg" })).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { kind: "image", id: "genai-123" })).toBe("ai");
    expect(mediaSourceFromAttribution("GenAI image"))
      .toEqual({ mediaSource: "ai" });
    expect(resolveMediaSource({
      caption: "Dental implants in Mosta\nGenAI image", hasMedia: true,
    })).toEqual({ mediaSource: "ai" });
  });
  it("owner upload named GenAI stays owner (source authority)", () => {
    expect(mediaSourceFromPersistedRecord(
      { kind: "image", source: "uploaded", name: "GenAI talk.jpg" }))
      .toBe("owner");
  });
});

describe("IBAN any group size / per-character (4e9ec08 B)", () => {
  it.each([
    "pay MT84M ALT01 10000 12345 MTLCA ST001 S now",
    "pay MT84MA LT0110 000123 45MTLC AST001 S now",
    "pay MT 84 MA LT 01 10 00 01 23 45 MT LC AS T0 01 S now",
    "pay MT8 4MA LT0 110 000 123 45M TLC AST 001 S now",
    "pay M T 8 4 M A L T 0 1 1 0 0 0 0 1 2 3 4 5 M T L C A S T 0 0 1 S now",
    "pay M-T-8-4-M-A-L-T-0-1-1-0-0-0-0-1-2-3-4-5-M-T-L-C-A-S-T-0-0-1-S now",
    "pay m.t.8.4.m.a.l.t.0.1.1.0.0.0.0.1.2.3.4.5.m.t.l.c.a.s.t.0.0.1.s now",
    "pay MT84_MALT_0110_0001_2345_MTLC_AST0_01S now",
    "pay DE89 37040 04405 32013 000 now",
    "pay D E 8 9 3 7 0 4 0 0 4 4 0 5 3 2 0 1 3 0 0 0 now",
    "pay GB29N WBK60 16133 19268 19 now",
    "pay MT84MALT011000012345MTLCAST001S now",
  ])("scrubs: %s", (raw) => {
    const out = scrubPii(raw);
    expect(out.found, raw).toBe(true);
    expect(out.text, raw).toContain("[pii]");
    expect(out.text, raw).not.toMatch(/mt84|malt|de89|3704|gb29|nwbk/i);
    expect(out.text, raw).toContain("now");
  });
  it("product codes, truncated IBAN and prose untouched", () => {
    expect(scrubPii("SKU MT84/1234 in stock").found).toBe(false);
    expect(scrubPii("code ab12cd34 in stock").found).toBe(false);
    expect(scrubPii("pay MT84 MALT 0110 now please").found).toBe(false);
    expect(scrubPii("dinner at eight in Valletta").found).toBe(false);
    expect(scrubPii("open 2026.12.23 in Sliema").found).toBe(false);
  });
});

describe("verbal price shapes per sector residual (4e9ec08 B)", () => {
  it.each([
    ["clinics", "Pearl Dental Clinic", "implants 25ish in Mosta"],
    ["clinics", "Pearl Dental Clinic", "whitening twentyish euros this week"],
    ["clinics", "Pearl Dental Clinic", "consultation 20 quid in Mosta"],
    ["clinics", "Pearl Dental Clinic", "sessions two tenners on Tuesdays"],
    ["clinics", "Pearl Dental Clinic", "implants price on request in Mosta"],
    ["hotels", "Palazzo Hotel", "stays with breakfast included in Valletta"],
    ["hotels", "Palazzo Hotel", "all-inclusive stays in Mellieha"],
    ["hotels", "Palazzo Hotel", "rooms with no hidden fees in Valletta"],
    ["hotels", "Palazzo Hotel", "suites 25ish a night in Valletta"],
    ["restaurants", "Luigi Osteria", "dinner for twenty in Valletta"],
    ["restaurants", "Luigi Osteria", "lunch twentyish euros in Gzira"],
    ["restaurants", "Luigi Osteria", "brunch 20 quid in Sliema"],
    ["real-estate", "ProLets", "rentals price on request in Sliema"],
    ["real-estate", "ProLets", "viewings with no hidden fees in Birkirkara"],
    ["salons-spas-fitness", "Hair Haven Salon", "colour twentyish in Attard"],
    ["salons-spas-fitness", "Hair Haven Salon", "cuts two fivers on Tuesdays"],
    ["salons-spas-fitness", "Hair Haven Salon", "massage included in Hamrun"],
  ] as const)("price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
  });
  it.each([
    ["restaurants", "Luigi Osteria", "dinner for twenty guests in Valletta"],
    ["restaurants", "Luigi Osteria", "table for two in our Valletta restaurant"],
    ["clinics", "Pearl Dental Clinic", "only twenty minutes from Valletta by bus"],
    ["clinics", "Pearl Dental Clinic", "dental implants and orthodontics in Mosta, fifty percent of patients return"],
    ["hotels", "Palazzo Hotel", "breakfast served on the terrace in Valletta"],
  ] as const)("no price residual %s: %s", (sector, identity, evidence) => {
    const r = resolveTerminology({ sector, identity, evidence });
    expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
  });
});
