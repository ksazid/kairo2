import { describe, expect, it } from "vitest";
import { cleanConfirmableFields, isCleanSuggestion, missingDeepFields, DEEP_FIELDS } from "./brand-to-100";

describe("brand to 100", () => {
  it("confirm-all only clean suggestions, deduped by field", () => {
    const fields = [
      { fieldKey: "audience.primary", section: "audience", value: "Gift buyers in Malta", state: "inferred", version: 1 },
      { fieldKey: "audience.primary", section: "audience", value: "Gift buyers and visitors", state: "inferred", version: 2 },
      { fieldKey: "identity.products-services", section: "identity", value: "email, dental care", state: "inferred" },
      { fieldKey: "voice.examples", section: "voice", value: "Not known yet", state: "inferred" },
      { fieldKey: "identity.category", section: "identity", value: "Clinic", state: "confirmed" },
    ];
    expect(isCleanSuggestion(fields[2]!)).toBe(false);
    expect(cleanConfirmableFields(fields)).toEqual([]); // audience = owner tap, never bulk-confirm
  });

  it("confirm-all excludes scraper junk, sector choice and unprovenanced offers", () => {
    const junk = [
      { fieldKey: "content.pillars", section: "content-strategy", value: "Menu (0), Seasonal menus", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "NIET geschikt — EUR 12.00 (website · 2026-12-12)", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "Chicken Biryani — EUR 14.95", state: "inferred" },
      { fieldKey: "identity.sector-pack-id", section: "identity", value: "hospitality", state: "inferred" },
      { fieldKey: "identity.products-services", section: "identity", value: "Home, Chicken Biryani", state: "inferred" },
      { fieldKey: "audience.primary", section: "audience", value: "Diners looking for", state: "inferred" },
    ];
    expect(junk.map((f) => isCleanSuggestion(f))).toEqual([false, false, false, false, false, false]);
    expect(isCleanSuggestion({ fieldKey: "identity.offers", section: "identity", value: "Chicken Biryani — EUR 14.95 (website · 2026-12-12)", state: "inferred" })).toBe(true);
    expect(cleanConfirmableFields(junk)).toEqual([]);
  });

  it("Manouche: confirm-clean excludes wrong-sector/nav/about/cross-brand junk", () => {
    const fields = [
      { fieldKey: "identity.products-services", section: "identity", value: "Afternoon Tea, Sunday Roast, Bistro Menus", state: "inferred" },
      { fieldKey: "identity.category", section: "identity", value: "Handmade craft producer and retailer", state: "inferred" },
      { fieldKey: "audience.primary", section: "audience", value: "Gift buyers and homeware shoppers looking for handmade pieces with a story", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "Order Online; Reservations; Allergen Information; culture; Finger Food Brochure N/A", state: "inferred" },
      { fieldKey: "voice.vocabulary", section: "voice", value: "A LA CARTE", state: "inferred" },
      { fieldKey: "content.visual-direction", section: "content-strategy", value: "Julian's sophisticated interior photography with warm light and close-ups", state: "inferred" },
      { fieldKey: "identity.geography", section: "identity", value: "Find Us, Locations, St Julian's, Malta, St Julian's", state: "inferred" },
      { fieldKey: "boundaries.claims-to-avoid", section: "boundaries", value: "Verify before repeating: only the finest ingredients; only the finest ingredients and the best quality ingredients are the basis of", state: "inferred" },
      { fieldKey: "content.pillars", section: "content-strategy", value: "Maker process, choosing handmade pieces, care guidance and gifting", state: "inferred" },
    ];
    const clean = cleanConfirmableFields(fields);
    expect(clean.map((f) => f.fieldKey)).toEqual(["identity.products-services"]);
    // About-blurb audience is never clean, with or without context.
    expect(isCleanSuggestion({
      fieldKey: "audience.primary", section: "audience", state: "inferred",
      value: "At Manouche, we spend every day working to bring back the art of French techniques and passion for our craft.",
    })).toBe(false);
    // Clean bakery fields are confirmable.
    const good = [
      { fieldKey: "identity.category", section: "identity", value: "Craft bakery & bistro", state: "inferred" },
      { fieldKey: "audience.primary", section: "audience", value: "Diners, guests, families and locals looking for bakery and bistro experiences", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "Afternoon Tea — EUR 25.00 (website · 2026-12-14)", state: "inferred" },
      { fieldKey: "identity.geography", section: "identity", value: "St Julian's, Malta", state: "inferred" },
      { fieldKey: "voice.vocabulary", section: "voice", value: "Made with Affection", state: "inferred" },
    ];
    // Standard-extract only: offers bulk-confirm, geography owner-tap;
    // category/audience/voice are owner taps.
    expect(cleanConfirmableFields(good).map((f) => f.fieldKey)).toEqual(["identity.offers"]); // geography never bulk-confirms
    // Junk deep fields count as missing, not present.
    const missing = missingDeepFields(fields).map((f) => f.fieldKey);
    expect(missing).toContain("audience.primary");
    expect(missing).toContain("identity.offers");
    expect(missing).toContain("voice.vocabulary");
    expect(missing).not.toContain("identity.products-services");
  });

  it("guided missing lists every absent deep field, none when complete", () => {
    expect(missingDeepFields([])).toHaveLength(DEEP_FIELDS.length);
    const complete = DEEP_FIELDS.map((d) => ({ fieldKey: d.fieldKey, section: d.section, value: "Real owner value", state: "confirmed" }));
    expect(missingDeepFields(complete)).toEqual([]);
    expect(missingDeepFields(complete.slice(1)).map((d) => d.fieldKey)).toEqual([DEEP_FIELDS[0]!.fieldKey]);
  });
});

describe("Ta' Nenu confirm-clean exclusion", () => {
  it("junk audience/offer/category, invented afternoon tea and truncated fields are not clean", () => {
    const fields = [
      { fieldKey: "identity.description", section: "identity", value: "A traditional Maltese restaurant in Valletta serving ftira and rabbit", state: "inferred" },
      { fieldKey: "identity.category", section: "identity", value: "Baker", state: "inferred" },
      { fieldKey: "audience.primary", section: "audience", value: "Nevertheless, whether you visit Valletta for lunch or dinner, locals and tourists looking for a reason to linger will find the old bakery oven still warm.", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "baker, entertainment, pastries", state: "inferred" },
      { fieldKey: "identity.products-services", section: "identity", value: "Afternoon tea, pastries, ftira", state: "inferred" },
      { fieldKey: "content.pillars", section: "content-strategy", value: "Afternoon tea, traditional dishes", state: "inferred" },
      { fieldKey: "voice.tone", section: "voice", value: "Warm voice centred on baker", state: "inferred" },
      { fieldKey: "positioning.value-proposition", section: "positioning", value: "Traditional Maltese cooking in the heart of Valletta for locals and tourists who come back for ftira and rabbit every single wee".slice(0, 120), state: "inferred" },
    ];
    const cleanKeys = cleanConfirmableFields(fields).map((f) => f.fieldKey);
    for (const key of ["identity.category", "audience.primary", "identity.offers",
      "identity.products-services", "content.pillars", "voice.tone", "positioning.value-proposition"]) {
      expect(cleanKeys).not.toContain(key);
    }
    // Real values still bulk-confirm.
    const good = [
      { fieldKey: "identity.category", section: "identity", value: "Traditional Maltese restaurant", state: "inferred" },
      { fieldKey: "audience.primary", section: "audience", value: "Locals and tourists looking for traditional Maltese food in Valletta", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "Ftira — EUR 8.00 (website · 2026-12-15)", state: "inferred" },
      { fieldKey: "identity.products-services", section: "identity", value: "Ftira, rabbit, traditional Maltese dishes", state: "inferred" },
    ];
    expect(cleanConfirmableFields(good).map((f) => f.fieldKey)).toEqual(["identity.offers", "identity.products-services"]);
  });
});

describe("Vallettina confirm-clean exclusion", () => {
  it("sector leakage/cart/fragment junk is not clean", () => {
    const context = [
      { fieldKey: "identity.category", section: "identity", value: "Fashion / retail — resort wear", state: "inferred" },
      { fieldKey: "identity.products-services", section: "identity", value: "Dresses, scarves, jewellery", state: "inferred" },
    ];
    const junk = [
      { fieldKey: "voice.tone", section: "voice", value: "Warm, welcoming and food-led, centred on dresses", state: "inferred" },
      { fieldKey: "goals.objectives", section: "goals", value: "Fill tables", state: "inferred" },
      { fieldKey: "identity.products-services", section: "identity", value: "Scarves, Cart drawer, Cart item count, 0", state: "inferred" },
      { fieldKey: "identity.geography", section: "identity", value: "Valletta, Malta — online stone", state: "inferred" },
      { fieldKey: "audience.pains", section: "audience", value: "Choosing the light size and fit", state: "inferred" },
      { fieldKey: "identity.offers", section: "identity", value: "The Resort Wear, Scarves, Jewelry, The Art of Gi", state: "inferred" },
      { fieldKey: "boundaries.claims-to-avoid", section: "boundaries", value: "Verify before repeating: only to the boutique's location in v", state: "inferred" },
    ];
    for (const f of junk) expect(isCleanSuggestion(f, [...context, ...junk]), f.fieldKey).toBe(false);
  });
});
