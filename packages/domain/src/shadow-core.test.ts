import { describe, expect, it } from "vitest";
import { applyExtractionGuardrails } from "./extraction-guardrails";
import {
  blockedSiteFallback, cleanOfferSuggestion, confirmedScore,
  isConcatenatedJunk, parseLocation, projectBrainFields, sectorMediaAllowed,
} from "./shadow-core";

/** Golden corpus: every used-brand junk case must fail the gate.
 *  Wrong-confirmed / junk-offer passing = test failure = deploy blocked. */
const JUNK_OFFERS: Array<[string, string]> = [
  ["David Muscat Dental", "David Muscat Dental, David Muscat, 13 Milner Street, Sliema, Malta, Services offered, Where to find us, treatments, patient care"],
  ["Adelphi Boutique Hotel", "Stay at, Choose a room, Contact Info, Rooms. Headings: Location"],
  ["Tartarun", "Dine here, Get directions, Closed on Monday & Thursday, Sunday: Lunch only, +356 99177258, The sea"],
  ["Hotel Juliani", "Zest & Café Juliani"],
  ["Bernards", "Register your property, sell or rent your property, best price for your property"],
  ["Monada", "Shampoo, conditioner, hair mask &amp;unknown; shop products"],
  ["QuickLets", "Property Owner Login, 2 bedrooms 2 bathrooms penthouse"],
  ["Dean Gera", "Gift vouchers, Buy a voucher, Good to know"],
  ["Saint James", "Book an appointment"],
  ["D Hair Salon", "Home, About us, Gallery, Reviews, Contact us"],
];

describe("shadow-core golden corpus", () => {
  it.each(JUNK_OFFERS)("%s junk offer never survives", (_brand, junk) => {
    expect(cleanOfferSuggestion(junk)).toBeUndefined();
    const { kept } = applyExtractionGuardrails(
      [{ fieldKey: "identity.offers", value: junk, status: "inferred" }]);
    // Either rejected, or trimmed to a clean service phrase only —
    // the junk concatenation itself never survives.
    for (const k of kept) expect(isConcatenatedJunk(k.value)).toBe(false);
  });

  it("clean evidenced offers survive", () => {
    expect(cleanOfferSuggestion("Dental treatments")).toBeTruthy();
    expect(cleanOfferSuggestion("hair styling, nail treatments, hair color")).toBeTruthy();
    expect(isConcatenatedJunk("Hotel stays and rooms")).toBe(false);
  });

  it("location is a clean field, multi-location country-only", () => {
    expect(parseLocation("13 Milner Street, Sliema, Malta")).toBe("Sliema, Malta");
    expect(parseLocation("Valletta, Sliema, St Julians, Malta")).toBe("Malta");
    expect(parseLocation("Gozo Prime gozoprime.com")).toContain("Gozo");
  });

  it("read projection drops stored junk offer, recovers location", () => {
    const out = projectBrainFields([
      { fieldKey: "identity.products-services", value: JUNK_OFFERS[0]![1], state: "inferred" },
      { fieldKey: "audience.primary", value: "Local patients", state: "inferred" },
    ]);
    expect(out.some((f) => /Milner|Services offered/.test(f.value) && /products/.test(f.fieldKey))).toBe(false);
    expect(out.find((f) => f.fieldKey === "identity.geography")?.value).toBe("Sliema, Malta");
  });

  it("Gozo Prime blocked fallback: owner-tap setup, no dead end, nothing auto-confirmed", () => {
    const fb = blockedSiteFallback("Gozo Prime", "https://gozoprime.com");
    expect(fb.sectorSuggestion).toBe("generic"); // no name/domain sector signal: owner taps sector
    expect(fb.offerSuggestion).toBe(""); // owner types offer, no invention
    expect(fb.usableAfterOwnerTaps).toBe(3);
    expect(fb.autoConfirmed).toHaveLength(0);
  });

  it("sector-locked media: dental never restaurant/salon", () => {
    expect(sectorMediaAllowed("hospitality", "Woman smiling at dental clinic")).toBe(false);
    expect(sectorMediaAllowed("salons-spas", "Dental chair in clinic")).toBe(false);
    expect(sectorMediaAllowed("clinics", "Woman smiling at dental clinic")).toBe(true);
    expect(sectorMediaAllowed("hospitality", "Chef plating seafood dish")).toBe(true);
  });

  it("score counts owner-confirmed only, never rounds to 100", () => {
    const fields = [
      { fieldKey: "a", value: "x", state: "confirmed" },
      { fieldKey: "b", value: "y", state: "inferred" },
      { fieldKey: "c", value: "z", state: "confirmed" },
    ];
    expect(confirmedScore(fields, ["a", "b", "c"])).toEqual({ confirmed: 2, required: 3, score: 66 });
  });
});

describe("gaps2: typed town persistence (shadow 10/10)", () => {
  it("confirmed St Julian's (curly) persists verbatim and beats Suggested Malta duplicate", () => {
    const out = projectBrainFields([
      { fieldKey: "identity.geography", value: "Malta", state: "inferred", section: "identity" },
      { fieldKey: "identity.geography", value: "St Julian’s, Malta", state: "confirmed", section: "identity" },
    ]);
    const geo = out.filter((f) => f.fieldKey === "identity.geography");
    expect(geo).toHaveLength(1);
    expect(geo[0]).toMatchObject({ value: "St Julian's, Malta", state: "confirmed" });
  });
  it("multi-location Across Malta preserved, not collapsed", () => {
    const out = projectBrainFields([
      { fieldKey: "identity.geography", value: "Across Malta", state: "confirmed", section: "identity" },
    ]);
    expect(out[0]?.value).toBe("Across Malta");
  });
  it("inferred St Julian's parses to the town, not Malta", () => {
    expect(parseLocation("St Julian's, Malta")).toBe("St Julian's, Malta");
    expect(parseLocation("St Julian’s, Malta")).toBe("St Julian's, Malta");
  });
});
