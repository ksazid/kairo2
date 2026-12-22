import { describe, expect, it } from "vitest";
import {
  buildPlacesQuery, GooglePlacesProvider, packFromPlacesCategory,
  isAcceptedPlace, placesProposals, scorePlace, PLACES_ACCEPT_SCORE,
} from "./places-fallback";
import {
  extractTown, mediaQueriesForItem, packFromFields, pricedFactsFromValue,
  rankMediaUrls, sanitizeAudienceValue, typedFactFromField,
} from "./typed-fact";
import { truthGate } from "./restaurant-templates";
import { blockedIdentityProposals, sectorFromIdentity } from "./blocked-crawler";
import { evaluateSectorBrandBrain } from "./sector-brand-brain";
import { straightSectorPack } from "./straight-path";

/** Exact proof 2026-12-22 fixtures (labelled, not live data):
 *  Medina Healthcare, be.HOTEL Malta, OPA, DWL, Soul Solutions Spa.
 *  ChicPersona excluded (orphan) per proof instruction. */
describe("contract typed facts: exact proof brands", () => {
  it("Medina Healthcare: pool/person media excluded for treatments, item query", () => {
    const urls = [
      "https://medinahealth.example/images/pool-person.jpg",
      "https://medinahealth.example/images/team-portrait.jpg",
      "https://medinahealth.example/gallery/clinic-treatment-room.jpg",
    ];
    expect(rankMediaUrls(urls, { pack: "clinics", item: "Clinic treatments", headline: "Treatments in Sliema" }))
      .toEqual(["https://medinahealth.example/gallery/clinic-treatment-room.jpg"]);
    expect(mediaQueriesForItem("clinics", "Physiotherapy treatments")[0]).toContain("physiotherapy");
    expect(packFromFields([
      { fieldKey: "identity.sector", value: "Clinics, dental & aesthetics", state: "inferred" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "inferred" },
    ], "Medina Healthcare")).toBe("clinics");
  });

  it("be.HOTEL Malta: Places town St Julian's from address, Powered by Google, typed offer/audience", () => {
    const query = buildPlacesQuery("be.HOTEL Malta", "https://behotelmalta.com");
    expect(query.country).toBe("MT"); // literal Malta token, .com domain
    const place = {
      placeId: "fixture-behotel", name: "be.HOTEL Malta", category: "Hotel",
      address: "Bay Street, St Julian's STJ 3311, Malta", country: "MT",
      website: "https://behotelmalta.com",
    };
    expect(extractTown(place.address)).toBe("St Julian's");
    const scored = scorePlace(query, place);
    expect(scored.score).toBeGreaterThanOrEqual(PLACES_ACCEPT_SCORE);
    const proposals = placesProposals(place, scored.score, "live");
    const geo = proposals.find((p) => p.fieldKey === "identity.geography");
    expect(geo?.value).toBe("St Julian's, Malta");
    expect(geo?.typedFact).toMatchObject({
      slot: "location", confirmedBy: null, state: "Suggested",
      provenance: { attribution: "Powered by Google", town: "St Julian's", matchScore: scored.score },
    });
    expect(proposals.every((p) => p.evidenceQuote.startsWith("Powered by Google"))).toBe(true);
    expect(proposals.find((p) => p.fieldKey === "identity.products-services")?.value).toBe("Hotel stays and rooms");
    expect(proposals.find((p) => p.fieldKey === "audience.primary")?.value).toBe("Couples and leisure travellers");
    expect(proposals.find((p) => p.fieldKey === "identity.sector-pack-id")?.value).toBe("hotels-experiences");
    // Blocked identity alone also prefills the hotel offer tap.
    expect(blockedIdentityProposals("be.HOTEL Malta", "https://behotelmalta.com")
      .find((p) => p.fieldKey === "identity.products-services")?.value).toBe("Hotel stays and rooms");
  });

  it("OPA: website quote is not audience; EUR 25/45 binds both prices to the item", () => {
    expect(sanitizeAudienceValue('"OPA brings the best of Greece to Malta, welcome to our restaurant"')).toBeUndefined();
    expect(sanitizeAudienceValue("We welcome you to experience authentic Greek dining with us")).toBeUndefined();
    expect(sanitizeAudienceValue("Local diners")).toBe("Local diners");
    // People-led segment without a listed noun suffix (e2e first-week).
    expect(sanitizeAudienceValue("Cake lovers in Malta")).toBe("Cake lovers in Malta");
    expect(buildPlacesQuery("OPA", "https://opamalta.com").country).toBe("MT");
    const priced = pricedFactsFromValue("Set menu — EUR 25/45 (website · 2026-12-22)");
    expect(priced.map((p) => [p.item, p.price])).toEqual([
      ["Set menu", "EUR 25"], ["Set menu", "EUR 45"],
    ]);
    const facts = {
      brandName: "OPA", products: ["Restaurant dining and menus"],
      offers: priced.map((p) => ({ name: p.item, price: p.price, channel: "website", observedDate: "2026-12-22" })),
      confirmedText: "Restaurant dining and menus",
    };
    expect(truthGate("Set menu EUR 25/45 at OPA", facts).pass).toBe(true);
    // Second price unbound: gate fails even though first is provenanced.
    const partial = { ...facts, offers: facts.offers.slice(0, 1) };
    const gate = truthGate("Set menu EUR 25/45 at OPA", partial);
    expect(gate.pass).toBe(false);
    expect(gate.reasons.join(" ")).toContain("EUR 45");
  });

  it("DWL: Places Mosta real-estate pack/offer/audience persist Suggested; pack survives reload", () => {
    const place = {
      placeId: "fixture-dwl", name: "DWL", category: "Real estate agency",
      address: "Triq il-Kbira, Mosta MST 1234, Malta", country: "MT",
      website: "https://dwl.mt",
    };
    const scored = scorePlace(buildPlacesQuery("DWL", "https://dwl.mt"), place);
    const proposals = placesProposals(place, scored.score, "live");
    expect(proposals.find((p) => p.fieldKey === "identity.geography")?.value).toBe("Mosta, Malta");
    expect(proposals.find((p) => p.fieldKey === "identity.sector-pack-id")?.value).toBe("real-estate");
    expect(proposals.find((p) => p.fieldKey === "audience.primary")?.value).toBe("Buyers and sellers");
    // Reload: only Suggested fields persisted, media pack still known.
    expect(packFromFields(proposals.map((p) => ({
      fieldKey: p.fieldKey, value: p.value, state: "inferred",
    })), "DWL")).toBe("real-estate");
    expect(mediaQueriesForItem("real-estate", "Rentals and lettings")[0]).toContain("apartment");
  });

  it("Soul Solutions Spa: spa pack + strong name/category accepts without website on listing", () => {
    expect(sectorFromIdentity("Soul Solutions Spa", "https://soulsolutionsspa.com")).toBe("salons-spas");
    expect(packFromPlacesCategory("Spa")).toBe("salons-spas");
    const query = buildPlacesQuery("Soul Solutions Spa", "https://soulsolutionsspa.com");
    const place = {
      placeId: "fixture-soul", name: "Soul Solutions", category: "Spa",
      address: "Triq il-Kbira, Sliema, Malta", locality: "Sliema", country: "MT",
      // no website on the listing: old score capped below accept
    };
    const scored = scorePlace(query, place);
    expect(isAcceptedPlace(query, scored)).toBe(true); // strong name+category+town
    const proposals = placesProposals(place, scored.score, "live");
    expect(proposals.find((p) => p.fieldKey === "identity.products-services")?.value)
      .toBe("Spa and massage treatments");
    expect(proposals.find((p) => p.fieldKey === "audience.primary")?.value).toBe("Local clients");
    expect(mediaQueriesForItem("salons-spas", "Spa and massage treatments")[0]).toContain("spa massage");
    // Sector locks: spa weight must not flip clinic/hotel identity.
    expect(straightSectorPack("Dental clinic implants hair salon facial beauty Malta",
      "Dental clinic implants hair salon facial beauty Malta")).toBe("clinics");
    expect(straightSectorPack("Boutique hotel accommodation rooms dining restaurant menu Malta",
      "Boutique hotel accommodation rooms dining restaurant menu Malta")).toBe("hotels-experiences");
  });

  it("Google provider: postal_town address component becomes locality/town", async () => {
    const provider = new GooglePlacesProvider("fixture-key", (async () => ({
      ok: true,
      json: async () => ({ places: [{
        id: "fixture-1", displayName: { text: "be.HOTEL Malta" },
        primaryTypeDisplayName: { text: "Hotel" },
        formattedAddress: "Bay Street, St Julian's, Malta",
        addressComponents: [
          { types: ["postal_town"], longText: "St Julian's", shortText: "St Julian's" },
          { types: ["country"], longText: "Malta", shortText: "MT" },
        ],
        websiteUri: "https://behotelmalta.com",
      }] }),
    })) as never);
    const [place] = await provider.search(buildPlacesQuery("be.HOTEL Malta", "https://behotelmalta.com"));
    expect(place?.locality).toBe("St Julian's");
    expect(place?.country).toBe("MT");
  });

  it("typed fact from field: Suggested confirmedBy null, Confirmed owner; sector brain audience quote rejected", () => {
    const suggested = typedFactFromField({
      fieldKey: "identity.geography", value: "St Julian's, Malta", state: "inferred",
      evidenceQuote: "Powered by Google · match 82/100 · town St Julian's · slot location · item be.HOTEL Malta · Suggested — owner must confirm. Google Places listing fixture-1",
    });
    expect(suggested).toMatchObject({
      slot: "location", confirmedBy: null,
      provenance: { attribution: "Powered by Google", matchScore: 82, town: "St Julian's" },
    });
    const confirmed = typedFactFromField({
      fieldKey: "audience.primary", value: "Local diners", state: "confirmed",
    });
    expect(confirmed.confirmedBy).toBe("owner");
    const brain = evaluateSectorBrandBrain({
      sector: "hospitality",
      suggested: { audience: {
        value: '"Welcome to our restaurant, the best dining in Malta"',
        receipt: { source: "website", evidence: "quote", date: "2026-12-22" },
      } },
    });
    expect(brain.slots.find((s) => s.key === "audience")?.status).toBe("Unknown");
    expect(brain.hunterFacts.audience).toBeUndefined();
  });
});
