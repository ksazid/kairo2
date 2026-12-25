import { describe, expect, it } from "vitest";
import {
  applyResidualAnswer, brandBrainFromFields, confirmedOfferCopy, displayBrandName, isJunkSuggestion, isNotStatedPhrase, specificServiceNames, stampOwnerProvenance,
  residualQuestionsFromFields, SLOT_FIELD_MAP, type WiringField,
} from "./brand-brain-wiring";

const F = (fieldKey: string, value: string, state = "confirmed", section = "identity"): WiringField =>
  ({ fieldKey, value, state, section });
const DATE = "2026-12-21";
// Fresh-proof fixtures (69f6ff9 brands, now used, regression only).
const talFamilja = [
  F("identity.sector-pack-id", "hospitality"),
  F("audience.primary", "Families and groups", "confirmed", "audience"),
  F("identity.products-services", "The Seafood Specialists, rabbit"),
  F("identity.geography", "Marsaskala, Malta", "inferred"),
  F("identity.offers", "Seafood Platter — EUR 34.90 (website · 2026-12-21)", "inferred"),
];
const blockedClinic = [
  F("identity.sector-pack-id", "clinics"),
  F("audience.primary", "Families", "confirmed", "audience"),
  F("identity.products-services", "Dental treatments"),
];

describe("specificity wiring (shadow 25/25 first)", () => {
  it("slot -> field mapping covers location/service/price", () => {
    expect(SLOT_FIELD_MAP.location!.fieldKey).toBe("identity.geography");
    expect(SLOT_FIELD_MAP.cuisine!.fieldKey).toBe("identity.products-services");
    expect(SLOT_FIELD_MAP.setMenuPrice!.fieldKey).toBe("identity.offers");
  });
  it("brandBrainFromFields: taps Confirmed, suggested stays Suggested with receipt", () => {
    const brain = brandBrainFromFields(talFamilja, "hospitality", DATE);
    expect(brain.slots.find((s) => s.key === "location")?.status).toBe("Suggested");
    expect(brain.slots.find((s) => s.key === "location")?.receipt?.source)
      .toBe("suggested-field:identity.geography");
    expect(brain.autoConfirmed).toEqual([]);
    expect(brain.hunterFacts.location).toBeUndefined();
  });
  it("residual queue is named and uncapped, suggested value is the tap option", () => {
    const qs = residualQuestionsFromFields(talFamilja, "hospitality", DATE);
    // Slice 3: no silent cap at 3 — objective/tone/contact queue
    // behind town/price instead of silently Missing.
    expect(qs.map((q) => q.slot)).toEqual(
      ["location", "setMenuPrice", "objective", "tone", "ctaContact"]);
    expect(qs.every((q) => q.state === "open")).toBe(true);
    // Fix-loop5 A.2: suggested geography without Places/structured
    // provenance is a typed question, never a tap candidate.
    expect(qs[0]).toMatchObject({ slot: "location", question: "Which town are you in?",
      options: [], fieldKey: "identity.geography" });
    expect(qs[0]!.label).toBe("Location");
    expect(qs[1]).toMatchObject({ slot: "setMenuPrice", fieldKey: "identity.offers" });
    expect(qs[1]!.options[0]).toContain("EUR 34.90 (website · 2026-12-21)");
  });
  it("blocked brand: every unanswered slot named, no invented fact options", () => {
    const qs = residualQuestionsFromFields(blockedClinic, "clinics", DATE);
    expect(qs.map((q) => q.question)).toEqual([
      "Which town are you in?",
      "What is the current price/offer?",
      // Generic confirmed hero never fills named-service slot.
      "Which treatments do you want more bookings for?",
      "What should posts mainly drive?",
      "How should posts sound?",
      "How should people book or contact you?",
    ]);
    // Town/price/feature/contact are typed (no invented facts);
    // objective/tone options are owner-choice defaults only.
    expect(qs.slice(0, 3).every((q) => q.options.length === 0)).toBe(true);
    expect(qs.at(-1)!.options).toEqual([]);
  });
  it("answering confirms geography/offers for draft regeneration", () => {
    let fields: WiringField[] = talFamilja;
    for (const q of residualQuestionsFromFields(fields, "hospitality", DATE))
      fields = applyResidualAnswer(fields, q, q.options[0] ?? "Message us on WhatsApp");
    expect(fields.find((f) => f.fieldKey === "identity.geography")?.state).toBe("confirmed");
    expect(fields.find((f) => f.fieldKey === "identity.offers")?.state).toBe("confirmed");
    expect(residualQuestionsFromFields(fields, "hospitality", DATE)).toEqual([]);
  });
  it("TEST display-name guard", () => {
    expect(displayBrandName("TEST Clinic — 69f6ff9 The Dental Practice")).toBe("The Dental Practice");
    expect(displayBrandName("TEST Real Estate — 69f6ff9 ERA Malta")).toBe("ERA Malta");
    expect(displayBrandName("Tal-Familja")).toBe("Tal-Familja");
    expect(displayBrandName("TEST — Fresco's Malta")).toBe("Fresco's Malta");
  });

  it("draft writer: owner-stamped typed price enters copy with receipt", () => {
    const v = stampOwnerProvenance("Paid — initial consultation €50", DATE);
    expect(v).toBe("Paid — initial consultation €50 (owner · 2026-12-21)");
    const copy = confirmedOfferCopy(v);
    expect(copy.phrase).toContain("initial consultation €50");
    expect(copy.receipt).toBe("owner · 2026-12-21");
  });
  it("draft writer: unprovenanced price stripped, phrase kept; listing isolated", () => {
    expect(confirmedOfferCopy("Set menu €65pp")).toMatchObject({ price: "", blocked: "price-no-provenance" });
    expect(confirmedOfferCopy("Featured Marsascala penthouse — €450,000 (owner · 2026-12-21)"))
      .toMatchObject({ phrase: "", blocked: "listing-price-isolated" });
    expect(confirmedOfferCopy("Direct booking: spa access included").phrase).toContain("spa access");
    // Owner-confirmed featured listing enters real-estate copy only.
    expect(confirmedOfferCopy("Penthouse in Paceville — EUR 549,000 (website · 2026-12-21)", { allowListing: true }).phrase).toContain("549,000");
  });
  it("town confirmed duplicate clears residual despite inferred duplicate", () => {
    const fields = [
      F("identity.sector-pack-id", "real-estate"),
      F("identity.geography", "Malta", "inferred"),
      F("identity.geography", "Marsascala"),
      F("identity.offers", "Property sales"),
      F("identity.products-services", "Property sales"),
    ];
    const qs = residualQuestionsFromFields(fields, "real-estate", DATE);
    expect(qs.map((q) => q.slot)).not.toContain("location");
    expect(specificServiceNames("Dental treatments")).toEqual([]);
    expect(specificServiceNames("Implants, orthodontics")).toEqual(["Implants", "orthodontics"]);
  });
  it("residual service answer merges behind confirmed offer header", () => {
    const fields = [F("identity.products-services", "Restaurant dining and menus")];
    const q = { slot: "cuisine", label: "Services", fieldKey: "identity.products-services", section: "identity", question: "Known for?", options: [], state: "open" as const };
    const out = applyResidualAnswer(fields, q, "seafront dining, fresh fish");
    expect(out[0]?.value).toBe("Restaurant dining and menus, seafront dining, fresh fish");
  });
});

describe("gaps2: suggestion gate, not-stated copy, typed town", () => {
  it("junk suggestions never Yes-confirmable; evidenced café passes", () => {
    expect(isJunkSuggestion("Café, brunch and bakery", { pack: "hospitality", evidence: "Gululu Maltese restaurant rabbit" })).toBe(true);
    expect(isJunkSuggestion("Café, brunch and bakery", { pack: "hospitality", evidence: "café brunch coffee" })).toBe(false);
    expect(isJunkSuggestion("restaurant menu", { pack: "hospitality" })).toBe(true);
    expect(isJunkSuggestion("menu", { pack: "hospitality" })).toBe(true);
    expect(isJunkSuggestion("People cooking for property", { pack: "real-estate" })).toBe(true);
    expect(isJunkSuggestion("Restaurant dining and menus", { pack: "hospitality" })).toBe(false);
  });
  it("residual suggested junk falls back to typed question", () => {
    const fields = [
      F("identity.sector-pack-id", "hospitality"),
      F("identity.description", "Gululu traditional Maltese restaurant", "inferred"),
      F("identity.products-services", "Café, brunch and bakery", "inferred"),
      F("identity.geography", "St Julian's, Malta"),
      F("identity.offers", "Maltese set menu"),
    ];
    const qs = residualQuestionsFromFields(fields, "hospitality", DATE);
    expect(qs.flatMap((q) => q.options)).not.toContain("Café, brunch and bakery");
    expect(qs.map((q) => q.slot)).not.toContain("location");
  });
  it("not-stated phrases suppressed from draft copy, priced clause survives", () => {
    expect(isNotStatedPhrase("No current dated offer stated")).toBe(true);
    expect(confirmedOfferCopy("No set menu price stated on website").phrase).toBe("");
    expect(confirmedOfferCopy("Paid consultation — price not stated on website").phrase).toBe("");
    expect(confirmedOfferCopy("Set menu — EUR 32.00 (website · 2026-12-21) — no current dated offer stated").phrase)
      .toContain("EUR 32.00");
  });
  it("typed town answer wins over Suggested Malta, Across Malta preserved", () => {
    const q = { slot: "location", label: "Location", fieldKey: "identity.geography", section: "identity", question: "Which town?", options: ["Malta"], state: "open" as const };
    const fields = [F("identity.geography", "Malta", "inferred")];
    expect(applyResidualAnswer(fields, q, "St Julian’s, Malta")[0]?.value).toBe("St Julian's, Malta");
    expect(applyResidualAnswer(fields, q, "Across Malta")[0]?.value).toBe("Across Malta");
  });
});
