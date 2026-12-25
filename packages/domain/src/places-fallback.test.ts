import { describe, expect, it } from "vitest";
import {
  buildPlacesQuery, countryFromDomain, InMemoryPlacesEnterpriseCounter,
  MockPlacesProvider, placesFallbackFromEnv, PlacesFallbackService,
  resolvePlacesConfig, scorePlace, type PlacesEnterpriseCounter,
  type PlacesProvider, type PlacesQuery,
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
  it("TTL capped at 30 days; NO daily cap (daily env ignored)", () => {
    const c = resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", PLACES_FALLBACK_CACHE_TTL_HOURS: "99999", PLACES_FALLBACK_DAILY_CAP: "3", PLACES_ENTERPRISE_DAILY_CAP: "32" });
    expect(c.cacheTtlMs).toBe(30 * 24 * 3_600_000);
    expect(c.dailyCap).toBe(Number.POSITIVE_INFINITY);
    expect(c.enterpriseDailyCap).toBeNull();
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
  it("cache hit within TTL; no daily cap blocks later lookups", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(
      resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", PLACES_FALLBACK_DAILY_CAP: "1" }), provider);
    const a = await svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" });
    const b = await svc.lookup({ brandName: "Hair Haven", websiteUrl: "https://hairhaven.mt" });
    expect(a.cacheHit).toBe(false); expect(b.cacheHit).toBe(true);
    const c = await svc.lookup({ brandName: "Ta' Frenc", websiteUrl: "https://www.tafrenc.mt" });
    expect(c.status).not.toBe("cap-exceeded");
    expect(c.manualContinues).toBe(true);
    expect(provider.calls).toBeGreaterThan(1);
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
    // Bootstrap path: needContact fetches Enterprise website and
    // rescores domain-exact, clearing the Slice 3 town gate (>=80).
    const r = await mockService().lookup({ brandName: name, websiteUrl: url, needContact: true });
    expect(r.status).toBe("suggested");
    expect(r.confidenceGate?.townContactAllowed).toBe(true);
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
    // Places confirms nothing; the only confirmed row is the
    // structured owner-entered identity.website (fixloop5 B.2).
    expect(repository.fields.filter((f) => f.state === "confirmed")
      .map((f) => f.fieldKey)).toEqual(["identity.website"]);
    // Enterprise usage receipt persists for the UI after reload.
    expect(result.placesFallback?.usage?.receipt).toMatchObject({
      enterpriseMonthCalls: 1, enterpriseMonthlyCap: 900,
      enterpriseDayCalls: 1, enterpriseDailyCap: null,
      enterpriseMonthRemaining: 899, enterpriseDayRemaining: null,
      reason: "contact-missing", counter: "in-memory" });
    // Receipt value ends with the Places display-name segment
    // (proof 8311d8a identity allowlist persistence).
    expect(repository.fields.find((f) => f.fieldKey === "identity.places-fallback")?.value)
      .toMatch(/\|1\/900\|1\/no-daily-cap\|contact-missing\|name:Ta' Frenc$/);
    expect(repository.fields.find((f) => f.fieldKey === "identity.places-fallback")?.evidenceQuote)
      .toContain("Enterprise 1/900 mo · 1 day, no daily cap (contact-missing)");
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
    // Places confirms nothing; the only confirmed row is the
    // structured owner-entered identity.website (fixloop5 B.2).
    expect(repository.fields.filter((f) => f.state === "confirmed")
      .map((f) => f.fieldKey)).toEqual(["identity.website"]);
  });
  it("counter down in bootstrap: Pro/manual continues, blocked reason persists for reload", async () => {
    const repository = repo("Ta' Frenc", "https://www.tafrenc.mt");
    let contactCalls = 0;
    const provider: PlacesProvider = {
      mode: "live",
      search: async () => [{ placeId: "gp1", name: "Ta' Frenc", category: "Restaurant",
        address: "Xaghra, Gozo, Malta", locality: "Xaghra", country: "MT" }],
      contact: async () => { contactCalls += 1; return { phone: "+356 2155 0000" }; },
    };
    const down: PlacesEnterpriseCounter = {
      kind: "persistent",
      reserve: async () => { throw new Error("db down"); },
      snapshot: async () => { throw new Error("db down"); },
    };
    const places = new PlacesFallbackService(
      resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", GOOGLE_PLACES_API_KEY: "test" }),
      provider, Date.now, down);
    const service = new BrandBrainBootstrapService(repository, undefined,
      { read: async () => { throw new Error("blocked 403"); } }, places);
    const result = await service.build("a1", "b1", {});
    expect(result.placesFallback).toMatchObject({ status: "suggested", manualContinues: true });
    expect(result.placesFallback?.usage).toMatchObject({ enterpriseCalls: 0,
      enterpriseReason: "counter-unavailable" });
    expect(contactCalls).toBe(0);
    expect(repository.fields.find((f) => f.fieldKey === "identity.places-fallback")?.value)
      .toMatch(/\|\|\|counter-unavailable\|name:Ta' Frenc$/);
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
    // Phone + website both surface as the Suggested contact (fresh 9133129).
    expect(r.proposals.find((p) => p.fieldKey === "identity.contact")?.value).toBe("+356 2100 0000 · https://acme.example.mt");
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
  it("no enterprise daily cap: stale daily env 0 does not block pass 2", async () => {
    const provider = new MockPlacesProvider();
    const svc = new PlacesFallbackService(resolvePlacesConfig(
      { PLACES_FALLBACK_ENABLED: "true", PLACES_ENTERPRISE_DAILY_CAP: "0" }), provider);
    const r = await svc.lookup({ brandName: "Ta' Frenc", websiteUrl: "https://www.tafrenc.mt", needContact: true });
    expect(r.status).toBe("suggested");
    expect(r.usage.enterpriseCalls).toBe(1);
    expect(r.usage.receipt).toMatchObject({ enterpriseDailyCap: null, enterpriseMonthlyCap: 900,
      enterpriseMonthCalls: 1, enterpriseDayCalls: 1 });
    expect(provider.contactCalls).toBe(1);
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
    // Live requires an injected persistent counter (apps/api DB);
    // in-memory here only to exercise the masks without network.
    const svc = placesFallbackFromEnv(
      { PLACES_FALLBACK_ENABLED: "true", GOOGLE_PLACES_API_KEY: "test" }, fetchFn as never,
      new InMemoryPlacesEnterpriseCounter());
    const r = await svc.lookup({ brandName: "Acme Dental", websiteUrl: "https://acme.example.mt", needContact: true });
    expect(masks[0]).not.toMatch(/websiteUri|nationalPhoneNumber|rating|OpeningHours|photos/);
    expect(masks[1]).toMatch(/websiteUri.*nationalPhoneNumber.*rating/);
    expect(r.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 1, totalCalls: 2 });
  });
});

describe("places Enterprise cost guard (900/month hard cap, NO daily cap, persistent counter)", () => {
  // Live-mode config + stub provider: no network, contact counted.
  class StubProvider implements PlacesProvider {
    readonly mode = "live" as const;
    contactCalls = 0;
    async search(query: PlacesQuery) {
      return [{ placeId: `place-${query.brandName}`, name: query.brandName,
        category: "Dental clinic", address: "Birkirkara, Malta",
        locality: "Birkirkara", country: "MT" }];
    }
    async contact() { this.contactCalls += 1; return { phone: "+356 2100 0000" }; }
  }
  const DEC_22 = Date.UTC(2026, 11, 22, 12);
  const liveService = (counter?: PlacesEnterpriseCounter, now = DEC_22,
    env: Record<string, string> = {}) => {
    const provider = new StubProvider();
    const svc = new PlacesFallbackService(
      resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", GOOGLE_PLACES_API_KEY: "test", ...env }),
      provider, () => now, counter);
    return { svc, provider };
  };
  const lookup = (svc: PlacesFallbackService, name = "Acme Dental") =>
    svc.lookup({ brandName: name, websiteUrl: "https://acme.example.mt", needContact: true });

  it("hard cap: monthly 900 (env lower-only), daily cap removed + env ignored", () => {
    const c = resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true",
      PLACES_ENTERPRISE_DAILY_CAP: "32", PLACES_ENTERPRISE_MONTHLY_CAP: "5000" });
    expect(c.enterpriseDailyCap).toBeNull();
    expect(c.enterpriseMonthlyCap).toBe(900);
    const lowered = resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true",
      PLACES_ENTERPRISE_DAILY_CAP: "5", PLACES_ENTERPRISE_MONTHLY_CAP: "100" });
    expect(lowered.enterpriseDailyCap).toBeNull();
    expect(lowered.enterpriseMonthlyCap).toBe(100);
    const dflt = resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" });
    expect(dflt.enterpriseDailyCap).toBeNull();
    expect(dflt.enterpriseMonthlyCap).toBe(900);
  });

  it("monthly boundary: 899 -> 900th allowed, next denied, Pro result/manual continues", async () => {
    const backing = new Map([["2026-12-01", 899]]);
    const { svc, provider } = liveService(new InMemoryPlacesEnterpriseCounter(backing));
    const first = await lookup(svc);
    expect(first.usage.enterpriseCalls).toBe(1);
    expect(first.usage.receipt).toMatchObject({ month: "2026-12", date: "2026-12-22",
      enterpriseMonthCalls: 900, enterpriseMonthlyCap: 900, enterpriseMonthRemaining: 0,
      enterpriseDayCalls: 1, enterpriseDailyCap: null, enterpriseDayRemaining: null,
      reason: "contact-missing" });
    const second = await lookup(svc, "Beta Dental");
    expect(second.status).toBe("suggested"); // Pro result still returns
    expect(second.manualContinues).toBe(true);
    expect(second.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 0,
      enterpriseReason: "monthly-cap-exceeded" });
    expect(second.usage.receipt).toMatchObject({ enterpriseMonthCalls: 900,
      enterpriseMonthRemaining: 0, reason: "monthly-cap-exceeded" });
    expect(second.proposals.find((p) => p.fieldKey === "identity.contact")).toBeUndefined();
    expect(provider.contactCalls).toBe(1); // no Enterprise call when cap hit
  });

  it("no daily boundary: 32nd, 33rd and beyond same day allowed (monthly only)", async () => {
    const backing = new Map([["2026-12-22", 31]]);
    const { svc, provider } = liveService(new InMemoryPlacesEnterpriseCounter(backing));
    const first = await lookup(svc);
    expect(first.usage.receipt).toMatchObject({ enterpriseDayCalls: 32, enterpriseDayRemaining: null, enterpriseDailyCap: null });
    const second = await lookup(svc, "Beta Dental");
    expect(second.status).toBe("suggested");
    expect(second.usage.enterpriseCalls).toBe(1);
    expect(second.usage.receipt.enterpriseDayCalls).toBe(33);
    const third = await lookup(svc, "Gamma Dental");
    expect(third.usage.enterpriseCalls).toBe(1);
    expect(third.usage.receipt.enterpriseDayCalls).toBe(34);
    expect(provider.contactCalls).toBe(3);
  });

  it("month rollover (UTC): December at cap does not block January", async () => {
    const backing = new Map([["2026-12-01", 900], ["2026-12-31", 32]]);
    const { svc, provider } = liveService(
      new InMemoryPlacesEnterpriseCounter(backing), Date.UTC(2027, 0, 1, 0, 0, 1));
    const r = await lookup(svc);
    expect(r.usage.enterpriseCalls).toBe(1);
    expect(r.usage.receipt).toMatchObject({ month: "2027-01", date: "2027-01-01",
      enterpriseMonthCalls: 1, enterpriseDayCalls: 1, enterpriseMonthRemaining: 899 });
    expect(provider.contactCalls).toBe(1);
  });

  it("restart persistence: new service over same store sees prior count", async () => {
    const backing = new Map<string, number>();
    const first = liveService(new InMemoryPlacesEnterpriseCounter(backing),
      DEC_22, { PLACES_ENTERPRISE_MONTHLY_CAP: "1" });
    expect((await lookup(first.svc)).usage.enterpriseCalls).toBe(1);
    // "Restart": brand-new service + counter instance, same backing store.
    const second = liveService(new InMemoryPlacesEnterpriseCounter(backing),
      DEC_22, { PLACES_ENTERPRISE_MONTHLY_CAP: "1" });
    const r = await lookup(second.svc, "Beta Dental");
    expect(r.usage.enterpriseReason).toBe("monthly-cap-exceeded");
    expect(r.usage.receipt.enterpriseMonthCalls).toBe(1);
    expect(second.provider.contactCalls).toBe(0);
  });

  it("concurrent lookups race for the last monthly slot: exactly one Enterprise call", async () => {
    const backing = new Map([["2026-12-01", 899]]);
    const { svc, provider } = liveService(new InMemoryPlacesEnterpriseCounter(backing));
    const results = await Promise.all(
      ["A Dental", "B Dental", "C Dental", "D Dental", "E Dental"].map((n) => lookup(svc, n)));
    expect(results.every((r) => r.status === "suggested" && r.manualContinues)).toBe(true);
    expect(results.reduce((sum, r) => sum + r.usage.enterpriseCalls, 0)).toBe(1);
    expect(results.filter((r) => r.usage.enterpriseReason === "monthly-cap-exceeded")).toHaveLength(4);
    expect(provider.contactCalls).toBe(1);
    expect(backing.get("2026-12-22")).toBe(1);
  });

  it("counter unavailable: Enterprise fails closed, Pro result/manual continues", async () => {
    const down: PlacesEnterpriseCounter = {
      kind: "persistent",
      reserve: async () => { throw new Error("db down"); },
      snapshot: async () => { throw new Error("db down"); },
    };
    const { svc, provider } = liveService(down);
    const r = await lookup(svc);
    expect(r.status).toBe("suggested");
    expect(r.manualContinues).toBe(true);
    expect(r.usage).toMatchObject({ proCalls: 1, enterpriseCalls: 0,
      enterpriseReason: "counter-unavailable" });
    expect(r.usage.receipt).toMatchObject({ enterpriseMonthCalls: null,
      enterpriseDayCalls: null, enterpriseMonthRemaining: null,
      reason: "counter-unavailable", counter: "unavailable" });
    expect(provider.contactCalls).toBe(0);
  });

  it("live without injected persistent counter fails closed (no in-memory reset gap)", async () => {
    const { svc, provider } = liveService(undefined);
    const r = await lookup(svc);
    expect(r.status).toBe("suggested");
    expect(r.usage.enterpriseReason).toBe("counter-unavailable");
    expect(provider.contactCalls).toBe(0);
  });

  it("receipt reports shared counts even when Enterprise not needed", async () => {
    const backing = new Map([["2026-12-22", 7], ["2026-12-01", 100]]);
    const { svc } = liveService(new InMemoryPlacesEnterpriseCounter(backing));
    const r = await svc.lookup({ brandName: "Acme Dental", websiteUrl: "https://acme.example.mt" });
    expect(r.usage.enterpriseReason).toBe("not-needed");
    expect(r.usage.receipt).toMatchObject({ enterpriseMonthCalls: 107, enterpriseDayCalls: 7,
      enterpriseMonthRemaining: 793, enterpriseDayRemaining: null, reason: "not-needed" });
  });
});
