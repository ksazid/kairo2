import { describe, expect, it } from "vitest";
import {
  buildPlacesQuery, countryFromDomain, MockPlacesProvider, placesFallbackFromEnv,
  PlacesFallbackService, resolvePlacesConfig, scorePlace,
} from "./places-fallback";
import { BrandBrainBootstrapService } from "./brand-brain-bootstrap";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import type { KairoRepository } from "./index";

const mockService = (env: Record<string, string> = {}) =>
  placesFallbackFromEnv({ PLACES_FALLBACK_ENABLED: "true", ...env });

describe("places fallback config (kill switch / mock-shadow / cap / TTL)", () => {
  it("disabled by default and with key alone; enabled without key is mock-shadow", () => {
    expect(resolvePlacesConfig({}).mode).toBe("disabled");
    expect(resolvePlacesConfig({ GOOGLE_PLACES_API_KEY: "x" }).mode).toBe("disabled");
    expect(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }).mode).toBe("mock-shadow");
    expect(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", GOOGLE_PLACES_API_KEY: "x" }).mode).toBe("live");
  });
  it("TTL capped at 30 days, daily cap parsed", () => {
    const c = resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", PLACES_FALLBACK_CACHE_TTL_HOURS: "99999", PLACES_FALLBACK_DAILY_CAP: "3" });
    expect(c.cacheTtlMs).toBe(30 * 24 * 3_600_000);
    expect(c.dailyCap).toBe(3);
  });
  it("disabled lookup does zero provider calls, manual continues", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(resolvePlacesConfig({}), provider);
    const r = await svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" });
    expect(r.status).toBe("disabled");
    expect(provider.calls).toBe(0);
    expect(r.autoConfirmed).toEqual([]);
    expect(r.manualContinues).toBe(true);
  });
  it("query is name+domain+country; country from ccTLD only, never Malta default", () => {
    expect(buildPlacesQuery("Hair Haven", "https://hairhaven.mt").text).toBe("Hair Haven hairhaven.mt Malta");
    expect(buildPlacesQuery("Ursulino Valletta", "https://www.ursulinovalletta.com").country).toBeUndefined();
    expect(countryFromDomain("prodentcare.com.mt")).toBe("MT");
    expect(countryFromDomain("example.co.uk")).toBe("GB");
  });
  it("cache hit within TTL, cap-exceeded after daily cap, no extra calls", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(
      resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", PLACES_FALLBACK_DAILY_CAP: "1" }), provider);
    const a = await svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" });
    const b = await svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" });
    expect(a.cacheHit).toBe(false); expect(b.cacheHit).toBe(true);
    const c = await svc.lookup({ brandName: "Ta' Frenc", websiteUrl: "https://www.tafrenc.mt" });
    expect(c.status).toBe("cap-exceeded");
    expect(c.manualContinues).toBe(true);
    expect(provider.calls).toBe(1);
  });
});

describe("places fallback golden brands (mock/shadow fixtures)", () => {
  it("ProDent: two branches => branch-pick, no proposals until owner picks", async () => {
    const svc = mockService();
    const r = await svc.lookup({ brandName: "ProDent Care", websiteUrl: "https://www.prodentcare.com.mt" });
    expect(r.status).toBe("branch-pick");
    expect(r.mode).toBe("mock-shadow");
    expect(r.branchOptions.map((b) => b.locality).sort()).toEqual(["San Gwann", "Siggiewi"]);
    expect(r.proposals).toEqual([]);
    expect(r.autoConfirmed).toEqual([]);
    expect(r.attribution).toMatch(/mock\/shadow/);
    const picked = svc.proposalsForPick(r, "mock-prodent-siggiewi");
    expect(picked.find((p) => p.fieldKey === "identity.geography")?.value).toBe("Siggiewi, Malta");
    expect(picked.find((p) => p.fieldKey === "identity.sector")?.value).toContain("Clinics");
    expect(picked.every((p) => p.sourceIds.length === 0 && /Powered by Google \(mock\/shadow/.test(p.evidenceQuote)
      && /owner must confirm/.test(p.evidenceQuote))).toBe(true);
  });
  it.each([
    ["Ta' Frenc", "https://www.tafrenc.mt", "Restaurants", "Xaghra, Malta"],
    ["D-Square Real Estate Malta", "https://www.dsquare.com.mt", "Real estate", "Malta"],
    ["Hair Haven", "https://hairhaven.mt", "Salons", "Malta"],
    ["Ursulino Valletta", "https://www.ursulinovalletta.com", "Restaurants", "Valletta, Malta"],
  ])("%s suggested cited, autoConfirmed empty", async (name, url, sector, geography) => {
    const r = await mockService().lookup({ brandName: name, websiteUrl: url });
    expect(r.status).toBe("suggested");
    expect(r.proposals.find((p) => p.fieldKey === "identity.sector")?.value).toContain(sector);
    expect(r.proposals.find((p) => p.fieldKey === "identity.geography")?.value).toBe(geography);
    expect(r.proposals.find((p) => p.fieldKey === "identity.category")?.value).toBeTruthy();
    expect(r.autoConfirmed).toEqual([]);
    // Write gate keeps cited places sector on synthetic fallback.
    const gated = validateAndDeduplicateBrandBrainProposals(r.proposals as never, {
      inspectedSourceIds: new Set(), syntheticFallback: true,
      sourceRequiredFields: new Set(["identity.sector", "identity.products-services", "identity.offers"]),
      valueLimit: () => 10_000,
    });
    expect(gated.some((p) => p.fieldKey === "identity.sector")).toBe(true);
    expect(gated.every((p) => p.sourceIds.length === 0)).toBe(true);
  });
  it("UK same-name rejected on country, Malta Hair Haven wins", async () => {
    const q = buildPlacesQuery("Hair Haven", "https://hairhaven.mt");
    const uk = scorePlace(q, { placeId: "uk", name: "Hair Haven", category: "Hair salon",
      address: "London, United Kingdom", locality: "London", country: "GB" });
    expect(uk.rejected).toMatch(/country GB != MT/);
    const r = await mockService().lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" });
    expect(r.candidates.find((c) => c.place.placeId === "mock-hair-haven-uk")?.rejected).toBeTruthy();
    expect(r.proposals.find((p) => p.fieldKey === "identity.geography")?.value).toBe("Malta");
  });
  it("no-match: manual continues, nothing suggested or confirmed", async () => {
    const r = await mockService().lookup({ brandName: "Zzz Unknown Widgets", websiteUrl: "https://zzzunknown.example" });
    expect(r.status).toBe("no-match");
    expect(r.proposals).toEqual([]);
    expect(r.autoConfirmed).toEqual([]);
    expect(r.manualContinues).toBe(true);
  });
  it("phone exact contributes to match score", () => {
    const q = buildPlacesQuery("Acme Dental", "", "MT", "+356 2100 0000");
    const s = scorePlace(q, { placeId: "p", name: "Acme Dental", category: "Dental clinic",
      address: "Birkirkara, Malta", locality: "Birkirkara", country: "MT", phone: "0035621000000" });
    expect(s.reasons).toContain("phone exact +25");
    expect(s.score).toBeGreaterThanOrEqual(50);
  });
});

describe("bootstrap wiring: blocked-only places fallback", () => {
  const repo = (name: string, url: string) => {
    const fields: Array<Record<string, unknown>> = [];
    return {
      fields,
      getBrandForAccount: async () => ({ id: "b1", workspaceId: "w1", name, publicSourceUrl: url }),
      listBrandBrainFields: async () => fields.map((f) => ({ ...f })),
      listKnowledgeSources: async () => [],
      listActiveKnowledgeExtractsForBrandBrain: async () => [],
      putConfirmedBrandBrainField: async (_a: string, _b: string, fieldKey: string, input: never) => {
        const f = { id: fieldKey, workspaceId: "w1", brandId: "b1", fieldKey, state: "confirmed", sourceIds: [], version: 1, updatedAt: "2026-12-21", ...(input as object) };
        fields.push(f); return f;
      },
      recordInferredBrandBrainField: async (_a: string, _b: string, input: Record<string, unknown>) => {
        const f = { id: String(input.fieldKey), workspaceId: "w1", brandId: "b1", state: "inferred", version: 1, updatedAt: "2026-12-21", ...input };
        fields.push(f); return f;
      },
    } as unknown as KairoRepository & { fields: Array<Record<string, unknown>> };
  };
  it("blocked Ta' Frenc gets Suggested places sector/geography, summary exposed, nothing confirmed from places", async () => {
    const repository = repo("Ta' Frenc", "https://www.tafrenc.mt");
    const service = new BrandBrainBootstrapService(repository, undefined,
      { read: async () => { throw new Error("blocked 403"); } }, mockService());
    const result = await service.build("a1", "b1", {});
    expect(result.placesFallback).toMatchObject({ status: "suggested", mode: "mock-shadow", autoConfirmed: [], manualContinues: true });
    expect(result.placesFallback?.attribution).toMatch(/mock\/shadow/);
    const sector = repository.fields.find((f) => f.fieldKey === "identity.sector");
    expect(sector?.value).toContain("Restaurants");
    expect(sector?.state).toBe("inferred");
    expect(repository.fields.find((f) => f.fieldKey === "identity.geography")?.value).toBe("Xaghra, Malta");
    expect(repository.fields.filter((f) => f.state === "confirmed")).toEqual([]);
  });
  it("blocked ProDent exposes branch-pick options, geography not guessed", async () => {
    const repository = repo("ProDent Care", "https://www.prodentcare.com.mt");
    const service = new BrandBrainBootstrapService(repository, undefined,
      { read: async () => { throw new Error("blocked 403"); } }, mockService());
    const result = await service.build("a1", "b1", {});
    expect(result.placesFallback?.status).toBe("branch-pick");
    expect(result.placesFallback?.branchOptions).toHaveLength(2);
    expect(repository.fields.find((f) => f.fieldKey === "identity.geography")).toBeUndefined();
    // gaps3: branch options persist Suggested for the panel pick;
    // nothing confirmed, geography still unguessed until owner picks.
    const branch = repository.fields.find((f) => f.fieldKey === "identity.branch-options");
    expect(branch?.value).toBe("San Gwann, Malta | Siggiewi, Malta");
    expect(branch?.state).toBe("inferred");
    expect(repository.fields.filter((f) => f.state === "confirmed")).toEqual([]);
  });
  it("disabled (default env): attempted status surfaced honestly, blocked identity path unchanged", async () => {
    const repository = repo("Hair Haven", "https://hairhaven.mt");
    const service = new BrandBrainBootstrapService(repository, undefined,
      { read: async () => { throw new Error("blocked 403"); } },
      placesFallbackFromEnv({}));
    const result = await service.build("a1", "b1", {});
    expect(result.placesFallback).toMatchObject({ status: "disabled", mode: "disabled", attempted: true, attemptCount: 1, retryOf: "blocked-crawl" });
    expect(repository.fields.find((f) => f.fieldKey === "identity.places-fallback")?.value).toBe("disabled|disabled|attempted");
    expect(repository.fields.find((f) => f.fieldKey === "identity.sector")?.value).toContain("Salons");
  });
});

describe("places two-pass billing (Pro identify, Enterprise contact only when needed)", () => {
  it("identified + contact not needed = 1 Pro call, 0 Enterprise", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }), provider);
    const r = await svc.lookup({ brandName: "Ta' Frenc", websiteUrl: "https://www.tafrenc.mt" });
    expect(r.status).toBe("suggested");
    expect(r.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 0, totalCalls: 1, enterpriseReason: "not-needed" });
    expect(provider.contactCalls).toBe(0);
    expect(svc.usage()).toMatchObject({ proCalls: 1, enterpriseCalls: 0 });
  });
  it("identified + contact needed/missing = 1 Pro + 1 Enterprise, placeId cached", async () => {
    const provider = new MockPlacesProvider([
      { placeId: "p1", name: "Acme Dental", category: "Dental clinic", address: "Birkirkara, Malta",
        locality: "Birkirkara", country: "MT", website: "https://acme.example.mt", phone: "+356 2100 0000" }]);
    const svc = new PlacesFallbackService(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }), provider);
    const r = await svc.lookup({ brandName: "Acme Dental", websiteUrl: "https://acme.example.mt", needContact: true });
    expect(r.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 1, enterpriseReason: "contact-missing" });
    expect(r.placeId).toBe("p1");
    expect(r.proposals.find((p) => p.fieldKey === "identity.contact")?.value).toBe("+356 2100 0000");
    const again = await svc.lookup({ brandName: "Acme Dental", websiteUrl: "https://acme.example.mt", needContact: true });
    expect(again.cacheHit).toBe(true);
    expect(again.usage.totalCalls).toBe(0);
    expect(provider.calls).toBe(1); expect(provider.contactCalls).toBe(1);
  });
  it("branch-pick = Pro only, Enterprise waits for owner pick", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }), provider);
    const r = await svc.lookup({ brandName: "ProDent Care", websiteUrl: "https://www.prodentcare.com.mt", needContact: true });
    expect(r.status).toBe("branch-pick");
    expect(r.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 0, enterpriseReason: "branch-pick-awaiting-owner" });
  });
  it("identify fail with candidate = Enterprise verify rescores via website", async () => {
    const provider = new MockPlacesProvider([
      { placeId: "p2", name: "Zebra Widgets", category: "Local business", address: "Malta",
        country: "MT", website: "https://zebra.example.mt" }]);
    const svc = new PlacesFallbackService(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }), provider);
    const r = await svc.lookup({ brandName: "Zebra", websiteUrl: "https://zebra.example.mt" });
    expect(r.usage.enterpriseReason).toBe("identify-verify");
    expect(r.usage.enterpriseCalls).toBe(1);
  });
  it("enterprise daily cap blocks pass 2, Pro result still returns", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(resolvePlacesConfig(
      { PLACES_FALLBACK_ENABLED: "true", PLACES_ENTERPRISE_DAILY_CAP: "0" }), provider);
    const r = await svc.lookup({ brandName: "Ta' Frenc", websiteUrl: "https://www.tafrenc.mt", needContact: true });
    expect(r.status).toBe("suggested");
    expect(r.usage).toMatchObject({ enterpriseCalls: 0, enterpriseReason: "cap-exceeded" });
    expect(provider.contactCalls).toBe(0);
  });
  it("concurrent duplicate lookups share one provider call", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }), provider);
    const [a, b] = await Promise.all([
      svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" }),
      svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" })]);
    expect(a.status).toBe(b.status);
    expect(provider.calls).toBe(1);
  });
  it("live masks: pass1 Pro only, pass2 Enterprise contact only", async () => {
    const masks: string[] = [];
    const fetchFn = async (url: string, init?: RequestInit) => {
      masks.push(String((init?.headers as Record<string, string>)["x-goog-fieldmask"]));
      return { ok: true, json: async () => url.includes("searchText")
        ? { places: [{ id: "gp1", displayName: { text: "Acme Dental" },
            primaryTypeDisplayName: { text: "Dental clinic" }, formattedAddress: "Birkirkara, Malta",
            addressComponents: [{ types: ["locality"], longText: "Birkirkara" }, { types: ["country"], shortText: "MT" }] }] }
        : { websiteUri: "https://acme.example.mt", nationalPhoneNumber: "+356 2100 0000", rating: 4.8, userRatingCount: 10 } };
    };
    const svc = placesFallbackFromEnv(
      { PLACES_FALLBACK_ENABLED: "true", GOOGLE_PLACES_API_KEY: "test" }, fetchFn as never);
    const r = await svc.lookup({ brandName: "Acme Dental", websiteUrl: "https://acme.example.mt", needContact: true });
    expect(masks[0]).not.toMatch(/websiteUri|nationalPhoneNumber|rating|OpeningHours|photos/);
    expect(masks[1]).toMatch(/websiteUri.*nationalPhoneNumber.*rating/);
    expect(r.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 1, totalCalls: 2 });
  });
});
