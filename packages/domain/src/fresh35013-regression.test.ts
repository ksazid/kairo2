import { describe, expect, it } from "vitest";
import { cleanServiceList, isPriceGarble } from "./extraction-quality-gate";
import { confirmedOfferCopy, isJunkSuggestion, residualQuestionsFromFields } from "./brand-brain-wiring";
import { applyExtractionGuardrails } from "./extraction-guardrails";
import { truthGate } from "./restaurant-templates";
import { buildPlacesQuery, placesQueryVariants, scorePlace, isAcceptedPlace, PlacesFallbackService, resolvePlacesConfig, type PlaceCandidate, type PlacesProvider } from "./places-fallback";
import { decodePreviewMedia, encodePreviewMedia } from "./typed-fact";

/** Fresh proof 35013b5 defects: hotel EUR1200/GBP1000 truncated
 *  splice + clinic offer garble in captions, town missing 3/5
 *  (blocked + Places no match), media placeholder after reload /
 *  real media 0/5. */
const HOTEL_GARBLE = "Palazzo suite stay — EUR 1,200 / GBP 1,000 per night (website · 2026-12-22)";
const HOTEL_GARBLE_TRUNC = "EXCLUSIVE SUITE WITH SEA VIEW AND BREAKFAST INCL — EUR 1200 GBP 1000 (website · 2026-12-22)";
const CLINIC_GARBLE = "FREE CONSULTATION BOOK YOUR SMILE CHECK TODAY — EUR 65 (website · 2026-12-22)";
const CLINIC_GARBLE_TRUNC = "Dental check-up and clean with polish — EUR 65 consultati (website · 2026-12-22)";

describe("fresh 35013b5 price/offer garble at all gates", () => {
  it("multi-currency hotel splice rejected everywhere", () => {
    for (const garble of [HOTEL_GARBLE, HOTEL_GARBLE_TRUNC]) {
      expect(isPriceGarble(garble)).toBe(true);
      expect(cleanServiceList(garble).unknown).toBe(true);
      expect(isJunkSuggestion(garble)).toBe(true);
      expect(confirmedOfferCopy(garble).phrase).toBe("");
      expect(confirmedOfferCopy(garble).blocked).toBe("price-garble-suppressed");
    }
  });
  it("clinic offer garble (caps splice + truncated tail) rejected everywhere", () => {
    for (const garble of [CLINIC_GARBLE, CLINIC_GARBLE_TRUNC]) {
      expect(isPriceGarble(garble)).toBe(true);
      expect(isJunkSuggestion(garble)).toBe(true);
      expect(confirmedOfferCopy(garble).phrase).toBe("");
    }
  });
  it("guardrails drop garble offers and garble services", () => {
    const out = applyExtractionGuardrails([
      { fieldKey: "identity.offers", value: HOTEL_GARBLE, evidence: "inferred" },
      { fieldKey: "identity.products-services", value: CLINIC_GARBLE, evidence: "inferred" },
    ] as never, { sectorEvidence: "hotel clinic" });
    expect(out.kept).toHaveLength(0);
  });
  it("save truth gate rejects multi-currency caption even if price provenanced", () => {
    const truth = truthGate(`Suite stay — EUR 1,200 / GBP 1,000 per night.`, {
      brandName: "Palazzo Castagna", products: ["Suite stay"],
      offers: [{ name: "Suite stay", price: "EUR 1,200", channel: "website", observedDate: "2026-12-22" }],
    });
    expect(truth.pass).toBe(false);
    expect(truth.reasons.join(" ")).toMatch(/garble|multi-currency/i);
  });
  it("price without item binding suppressed; legit single bound price works", () => {
    expect(isPriceGarble("EUR 65 (website · 2026-12-22)")).toBe(true);
    expect(confirmedOfferCopy("Website price — EUR 65.00 (website · 2026-12-22)").phrase).toBe("");
    expect(isPriceGarble("Set menu — EUR 25 (website · 2026-12-22)")).toBe(false);
    expect(isPriceGarble("Dental consultation — EUR 65 (website · 2026-12-22)")).toBe(false);
    expect(isPriceGarble("Set menu — EUR 25/45 (website · 2026-12-22)")).toBe(false);
    expect(confirmedOfferCopy("Set menu — EUR 25 (website · 2026-12-22)").price).toContain("25");
    expect(confirmedOfferCopy("Dental consultation — EUR 65 (website · 2026-12-22)").phrase).toContain("EUR 65");
  });
});

describe("fresh 35013b5 town residual + Places variants", () => {
  it("country-only geography becomes named town question, typed, never Malta option", () => {
    for (const state of ["inferred", "confirmed"]) {
      const qs = residualQuestionsFromFields([
        { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
        { fieldKey: "identity.geography", value: "Malta", state },
      ], "clinics", "2026-12-22");
      const loc = qs.find((q) => q.slot === "location");
      expect(loc, state).toBeTruthy();
      expect(loc!.question).toMatch(/town/i);
      expect(loc!.options).toEqual([]);
      expect(qs.length).toBeGreaterThan(3); // Slice 3: queue uncapped, all named
      expect(qs[0]!.slot).toBe("location");
    }
  });
  it("missing geography + generic pack still asks town (never silently missing)", () => {
    const qs = residualQuestionsFromFields([
      { fieldKey: "identity.name", value: "MySmile", state: "inferred" },
    ], "generic", "2026-12-22");
    expect(qs.find((q) => q.slot === "location")?.options).toEqual([]);
  });
  it("owner multi-location geography is not re-asked as missing town", () => {
    const qs = residualQuestionsFromFields([
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Across Malta", state: "confirmed" },
    ], "clinics", "2026-12-22");
    expect(qs.find((q) => q.slot === "location")).toBeUndefined();
  });
  it("Places query strips TEST/sha label; variants include domain-derived name", () => {
    const q = buildPlacesQuery("TEST Clinic — 35013b5 MySmile", "https://mysmilemalta.com");
    expect(q.text).not.toMatch(/TEST|35013b5/);
    expect(q.brandName).toBe("MySmile");
    const variants = placesQueryVariants("TEST Real Estate — 35013b5 OwnersBest", "https://ownersbest.com.mt");
    expect(variants.length).toBeGreaterThan(1);
    expect(variants.map((v) => v.text).join(" ")).toMatch(/owners/i);
    expect(variants.every((v) => !/TEST|35013b5/.test(v.text))).toBe(true);
    expect(variants[0]!.country).toBe("MT");
  });
  it("squashed name rescore accepts OwnersBest / CrossFit356 style listings", () => {
    const q = buildPlacesQuery("OwnersBest", "https://ownersbest.com.mt");
    const place: PlaceCandidate = { placeId: "p1", name: "Owners Best Malta", category: "Real estate agency", address: "Triq il-Kbira, Birkirkara, Malta", locality: "Birkirkara", country: "MT" };
    const scored = scorePlace(q, place);
    expect(isAcceptedPlace(q, scored)).toBe(true);
  });
  it("variant retry is Pro-only until match; Enterprise once, attribution kept", async () => {
    const calls: string[] = []; let contactCalls = 0;
    const provider: PlacesProvider = {
      mode: "live",
      async search(query) {
        calls.push(query.text);
        if (calls.length < 2) return [];
        return [{ placeId: "p9", name: "My Smile Dental", category: "Dental clinic", address: "Sliema, Malta", locality: "Sliema", country: "MT" }];
      },
      async contact() { contactCalls += 1; return { phone: "+356 2100 0000" }; },
    };
    const svc = new PlacesFallbackService(
      { ...resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true", GOOGLE_PLACES_API_KEY: "x" }) }, provider);
    const res = await svc.lookup({ brandName: "TEST Clinic — 35013b5 MySmile", websiteUrl: "https://mysmilemalta.com", needContact: true });
    expect(res.status).toBe("suggested");
    // Slice 3 gate: 49-class match (name+category+town, no domain
    // binding) proposes no town; Sliema is a residual candidate.
    expect(res.town).toBeUndefined();
    expect(res.townResidual).toMatchObject({ reason: "low-score", candidates: ["Sliema"] });
    expect(res.attribution).toBe("Powered by Google");
    expect(res.usage.proCalls).toBe(calls.length);
    expect(res.usage.enterpriseCalls).toBeLessThanOrEqual(1);
    expect(contactCalls).toBeLessThanOrEqual(1);
    expect(res.autoConfirmed).toEqual([]);
  });
});

describe("fresh 35013b5 preview-media persistence", () => {
  it("encode never truncates JSON; decode round-trips selection", () => {
    const assets = Array.from({ length: 6 }, (_, i) => ({
      id: `id-${i}`, url: `https://images.unsplash.com/photo-${i}?ixid=${"x".repeat(180)}&w=1080`,
      attribution: `Photo by Photographer Number ${i} on Unsplash`, photographer: `Photographer ${i}`,
    }));
    const encoded = encodePreviewMedia(assets);
    expect(encoded.length).toBeLessThanOrEqual(4000);
    const decoded = decodePreviewMedia(encoded);
    expect(decoded.length).toBeGreaterThanOrEqual(3);
    expect(decoded[0]!.url).toBe(assets[0]!.url);
  });
  it("decode salvages legacy slice-truncated persisted JSON", () => {
    const assets = Array.from({ length: 6 }, (_, i) => ({
      id: `id-${i}`, url: `https://images.unsplash.com/photo-${i}?ixid=${"y".repeat(720)}`,
      attribution: `Photo by Someone ${i} on Unsplash`,
    }));
    const legacy = JSON.stringify(assets).slice(0, 4000);
    expect(() => JSON.parse(legacy)).toThrow();
    const decoded = decodePreviewMedia(legacy);
    expect(decoded.length).toBeGreaterThanOrEqual(3);
    expect(decoded[0]!.attribution).toMatch(/Unsplash/);
  });
});
