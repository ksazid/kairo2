/**
 * Fresh 5abb322 night proof (Reeds/Kennedy/TaCassia/Northern/Fort,
 * 15/15 first-save): residual price question reappeared after
 * skip/reload on the clinic. Root cause: skips stored the
 * pack-specific slot name (consultation/setMenuPrice/stayOffer/
 * treatmentOffer/offerPrice all map identity.offers; specialties/
 * cuisine/amenity/focus/treatments all map
 * identity.products-services), so a pack change after the skip
 * re-asked the same question under its new alias. Reads also took
 * only the first non-stale residual-skipped row.
 * (CI note: mobile-webkit hung >40min on PR #407 first run vs
 * ~8min baseline on #406; this comment retriggers CI.)
 */
import { describe, expect, it } from "vitest";
import { KairoService, type KairoRepository } from "./index";
import {
  brandBrainFromFields, expandResidualSkipSlot, residualQuestionsFromFields,
  residualSkippedValue, skippedResidualSlots, RESIDUAL_PRICE_SLOTS,
  RESIDUAL_SERVICE_SLOTS, RESIDUAL_SKIPPED_FIELD, type WiringField,
} from "./brand-brain-wiring";

const DATE = "2026-12-22";
const f = (fieldKey: string, value: string, state = "confirmed"): WiringField =>
  ({ fieldKey, value, state });
const skipRow = (value: string, state = "confirmed") =>
  f(RESIDUAL_SKIPPED_FIELD, value, state);
/** Town + contact confirmed, generic hero only: price + service
 *  residuals are the open questions for every demo pack. */
const base = (pack: string, hero: string): WiringField[] => [
  f("identity.sector-pack-id", pack),
  f("identity.geography", "Sliema, Malta"),
  f("identity.contact", "Message us on WhatsApp"),
  f("identity.products-services", hero),
];
const PRICE_BY_PACK: Record<string, string> = {
  clinics: "consultation", hospitality: "setMenuPrice",
  "hotels-experiences": "stayOffer", "real-estate": "offerPrice",
  "salons-spas": "treatmentOffer", "fitness-coaching": "treatmentOffer",
};
const SERVICE_BY_PACK: Record<string, string> = {
  clinics: "specialties", hospitality: "cuisine",
  "hotels-experiences": "amenity", "real-estate": "focus",
  "salons-spas": "treatments", "fitness-coaching": "treatments",
};
const HERO_BY_PACK: Record<string, string> = {
  clinics: "Dental treatments", hospitality: "Restaurant dining and menus",
  "hotels-experiences": "Hotel stays and rooms", "real-estate": "Property sales",
  "salons-spas": "Hair and beauty treatments", "fitness-coaching": "Gym memberships",
};

describe("fresh5abb residual skip alias expansion", () => {
  it("alias groups are exactly the pack price/service slot names", () => {
    expect([...RESIDUAL_PRICE_SLOTS].sort()).toEqual(
      ["consultation", "offerPrice", "setMenuPrice", "stayOffer", "treatmentOffer"]);
    expect([...RESIDUAL_SERVICE_SLOTS].sort()).toEqual(
      ["amenity", "cuisine", "focus", "specialties", "treatments"]);
    expect(expandResidualSkipSlot("location")).toEqual(["location", "ask:identity.geography"]);
    expect(expandResidualSkipSlot("ctaContact")).toEqual(["ctaContact"]);
  });

  it("clinic price skip persists after reload even if the pack changes", () => {
    const clinic = base("clinics", HERO_BY_PACK.clinics!);
    // Sanity: price question is open before the skip.
    expect(residualQuestionsFromFields(clinic, "clinics", DATE)
      .some((q) => q.slot === "consultation")).toBe(true);
    const stored = residualSkippedValue(clinic, "consultation");
    for (const pack of Object.keys(PRICE_BY_PACK)) {
      const reloaded = [...base(pack, HERO_BY_PACK[pack]!), skipRow(stored)];
      const qs = residualQuestionsFromFields(reloaded, pack, DATE);
      expect(qs.some((q) => q.slot === PRICE_BY_PACK[pack]), pack).toBe(false);
      expect(qs.some((q) => q.fieldKey === "identity.offers"), pack).toBe(false);
    }
  });

  it("legacy single-alias stored row heals on read (no migration)", () => {
    // Pre-fix row: literal clinic alias only, pack now hospitality.
    const reloaded = [...base("hospitality", HERO_BY_PACK.hospitality!),
      skipRow("consultation")];
    expect(skippedResidualSlots(reloaded).has("setMenuPrice")).toBe(true);
    expect(residualQuestionsFromFields(reloaded, "hospitality", DATE)
      .some((q) => q.slot === "setMenuPrice")).toBe(false);
  });

  it("service skip covers every pack service alias after reload", () => {
    const stored = residualSkippedValue(base("clinics", HERO_BY_PACK.clinics!), "specialties");
    for (const pack of Object.keys(SERVICE_BY_PACK)) {
      const reloaded = [...base(pack, HERO_BY_PACK[pack]!), skipRow(stored)];
      const qs = residualQuestionsFromFields(reloaded, pack, DATE);
      expect(qs.some((q) => q.slot === SERVICE_BY_PACK[pack]), pack).toBe(false);
    }
    // Legacy literal row heals the same way.
    const legacy = [...base("salons-spas", HERO_BY_PACK["salons-spas"]!),
      skipRow("cuisine")];
    expect(residualQuestionsFromFields(legacy, "salons-spas", DATE)
      .some((q) => q.slot === "treatments")).toBe(false);
  });

  it("duplicate residual-skipped rows union; stale rows do not count", () => {
    const fields = [
      skipRow("location"), skipRow("ctaContact,consultation"),
      skipRow("specialties", "stale"),
    ];
    const skipped = skippedResidualSlots(fields);
    expect(skipped.has("location")).toBe(true);
    expect(skipped.has("ctaContact")).toBe(true);
    expect(skipped.has("offerPrice")).toBe(true); // alias-expanded
    expect(skipped.has("specialties")).toBe(false); // stale row ignored
    // And the union is honoured by the question builder.
    const reloaded = [...base("clinics", HERO_BY_PACK.clinics!),
      skipRow("location"), skipRow("consultation")];
    expect(residualQuestionsFromFields(reloaded, "clinics", DATE)
      .some((q) => q.slot === "consultation")).toBe(false);
  });

  it("ask: skips alias-sync with residual slots (Slice 3 queue)", () => {
    // Audience/objective/tone live in both residual + ask-later
    // queues: skipping either surface persists on the other.
    expect(residualSkippedValue([], "ask:audience.primary"))
      .toBe("audience,ask:audience.primary");
    expect(expandResidualSkipSlot("ask:identity.offers"))
      .toEqual(["ask:identity.offers"]); // ungrouped ask: untouched
    const skipped = skippedResidualSlots([skipRow("ask:audience.primary")]);
    expect([...skipped].sort()).toEqual(["ask:audience.primary", "audience"]);
    // An ask: skip does not suppress the residual price question.
    const fields = [...base("clinics", HERO_BY_PACK.clinics!),
      skipRow("ask:audience.primary")];
    expect(residualQuestionsFromFields(fields, "clinics", DATE)
      .some((q) => q.slot === "consultation")).toBe(true);
  });

  it("skipping never confirms a Suggested price", () => {
    const fields = [...base("clinics", HERO_BY_PACK.clinics!),
      f("identity.offers", "Consultation — EUR 50 (website · 2026-12-22)", "inferred"),
      skipRow(residualSkippedValue([], "consultation"))];
    const brain = brandBrainFromFields(fields, "clinics", DATE);
    expect(brain.slots.find((s) => s.key === "consultation")?.status)
      .toBe("Suggested");
    expect(brain.autoConfirmed).toEqual([]);
    expect(fields.find((x) => x.fieldKey === "identity.offers")?.state)
      .toBe("inferred");
  });

  it("server union stores the expanded set and returns it for the ack", async () => {
    const stored = new Map<string, string>();
    // Legacy duplicate rows already on the brand.
    const legacyRows = [skipRow("consultation"), skipRow("ask:audience.primary")];
    const repo = {
      getBrandForAccount: async () => ({ id: "brand-a", workspaceId: "w1", name: "Clinic" }),
      listBrandBrainFields: async () => stored.size
        ? [...stored.entries()].map(([fieldKey, value]) =>
          ({ fieldKey, value, state: "confirmed" }))
        : legacyRows,
      putConfirmedBrandBrainField: async (_a: string, _b: string, fieldKey: string,
        input: { value: string }) => {
        stored.set(fieldKey, input.value);
        return { fieldKey, value: input.value, state: "confirmed" };
      },
    } as unknown as KairoRepository;
    const service = new KairoService(repo);
    const saved = await service.putBrandBrainField("acct", "brand-a",
      RESIDUAL_SKIPPED_FIELD,
      { section: "content-strategy", value: "location" } as never);
    const slots = new Set(saved.value.split(","));
    for (const alias of RESIDUAL_PRICE_SLOTS) expect(slots.has(alias)).toBe(true);
    expect(slots.has("location")).toBe(true);
    expect(slots.has("ask:audience.primary")).toBe(true);
    expect(stored.get(RESIDUAL_SKIPPED_FIELD)).toBe(saved.value);
    // A later stale single-alias write cannot un-skip anything.
    const again = await service.putBrandBrainField("acct", "brand-a",
      RESIDUAL_SKIPPED_FIELD,
      { section: "content-strategy", value: "specialties" } as never);
    const againSlots = new Set(again.value.split(","));
    for (const alias of [...RESIDUAL_PRICE_SLOTS, ...RESIDUAL_SERVICE_SLOTS])
      expect(againSlots.has(alias)).toBe(true);
    expect(againSlots.has("location")).toBe(true);
  });
});
