/**
 * Proof 8311d8a UI generation: Places-matched brands saved 9/15 —
 * own/Places display-name variant as the confirmed product was
 * dropped by the UI foreign gate (0 drafts for the brand), and
 * LivingWell's own concatenated name read as glued garble in
 * claims. freePosts/doDont now use identityNameAllowlist from
 * identity fields/receipts, same helper as the server gate.
 */
import { describe, expect, it } from "vitest";
import { doDont, foreignProperName, freePosts, type BrainFieldLike } from "./value-first";

const BRANDS = [
  { brand: "ProClinic", places: "ProClinic Dental Clinic", town: "Birkirkara, Malta", pack: "clinics", cat: "Dental clinic" },
  { brand: "Castille", places: "The Castille Hotel", town: "Valletta, Malta", pack: "hotels-experiences", cat: "Hotel" },
  { brand: "TemptAsian", places: "TemptAsian Restaurant", town: "Sliema, Malta", pack: "hospitality", cat: "Restaurant" },
  { brand: "MaltaHomes", places: "Malta Homes Real Estate", town: "Sliema, Malta", pack: "real-estate", cat: "Real estate agency" },
  { brand: "LivingWell", places: "LivingWell Health & Fitness Club", town: "St Julian's, Malta", pack: "fitness-coaching", cat: "Gym" },
];

const fieldsFor = (b: typeof BRANDS[number]): BrainFieldLike[] => [
  { fieldKey: "identity.products-services", value: b.places, state: "confirmed" },
  { fieldKey: "identity.geography", value: b.town, state: "confirmed" },
  { fieldKey: "identity.sector-pack-id", value: b.pack, state: "confirmed" },
  { fieldKey: "identity.category", value: b.cat, state: "confirmed" },
  { fieldKey: "identity.contact", value: "+356 2100 0000", state: "inferred",
    evidenceQuote: `Powered by Google · match 88/100 · town ${b.town.replace(/, Malta$/, "")} · slot ctaContact · item ${b.places} · Suggested — owner must confirm.` },
  { fieldKey: "identity.places-fallback", state: "inferred",
    value: `suggested|live|attempted|${b.town.replace(/, Malta$/, "")}|88|37/900|5/no-daily-cap|contact-missing|name:${b.places}` },
];

describe("proof8311 UI own/Places variants", () => {
  it("every Places-matched brand generates 3 drafts from own-variant product", () => {
    for (const b of BRANDS) {
      const posts = freePosts(b.brand, fieldsFor(b));
      expect(posts, b.brand).toHaveLength(3);
      expect(foreignProperName(b.places, b.brand, [b.places]), b.brand).toBeUndefined();
    }
  });

  it("foreign product still drops (Kempinski + Ta' Cenc)", () => {
    const posts = freePosts("Kempinski", [
      { fieldKey: "identity.products-services", value: "Ta' Cenc tours", state: "confirmed" },
      { fieldKey: "identity.geography", value: "San Lawrenz, Gozo", state: "confirmed" },
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed" },
      { fieldKey: "identity.contact", value: "+356 2100 0000", state: "inferred",
        evidenceQuote: "Powered by Google · match 88/100 · town San Lawrenz · slot ctaContact · item Kempinski Hotel San Lawrenz · Suggested — owner must confirm." },
    ]);
    expect(posts).toEqual([]);
    expect(foreignProperName("Ta' Cenc tours", "Kempinski",
      ["Kempinski Hotel San Lawrenz"])).toBe("Ta' Cenc");
  });

  it("LivingWell truncated/repeated offer garble never reaches captions", () => {
    const base: BrainFieldLike[] = [
      { fieldKey: "identity.products-services", value: "Gym memberships, Personal training, Group classes", state: "confirmed" },
      { fieldKey: "identity.geography", value: "St Julian's, Malta", state: "confirmed" },
      { fieldKey: "identity.sector-pack-id", value: "fitness-coaching", state: "confirmed" },
      { fieldKey: "identity.category", value: "Gym", state: "confirmed" },
    ];
    const truncated = freePosts("LivingWell", [
      ...base,
      { fieldKey: "identity.offers", value: "Gym memberships and personal trainin (website · 2026-12-23)", state: "confirmed" },
    ]);
    expect(truncated).toHaveLength(3);
    for (const p of truncated) {
      expect(p.caption).not.toMatch(/\btrainin\b/);
      expect(p.headline).not.toMatch(/\btrainin\b/);
    }
    const repeated = freePosts("LivingWell", [
      ...base,
      { fieldKey: "identity.offers", value: "Gym memberships (website · 2026-12-23)", state: "confirmed" },
    ]);
    expect(repeated).toHaveLength(3);
    for (const p of repeated) {
      const occurrences = p.caption.toLowerCase().split("gym memberships").length - 1;
      expect(occurrences, p.caption).toBeLessThanOrEqual(1);
    }
    const glued = freePosts("LivingWell", [
      { fieldKey: "identity.products-services", value: "HealthClub memberships, PersonalTraining", state: "confirmed" },
      ...base.slice(1),
    ]);
    expect(glued).toHaveLength(3);
    for (const p of glued) {
      expect(p.caption).not.toContain("HealthClub");
      expect(p.caption).not.toContain("PersonalTraining");
    }
  });

  it("doDont: LivingWell own name is not claims garble, HealthClub is", () => {
    const own = doDont([
      { fieldKey: "boundaries.claims-to-avoid", value: "Verify before repeating: LivingWell guaranteed results", state: "inferred" },
      { fieldKey: "identity.contact", value: "+356 2100 0000", state: "inferred",
        evidenceQuote: "Powered by Google · match 90/100 · town St Julian's · slot ctaContact · item LivingWell Health & Fitness Club · Suggested — owner must confirm." },
    ], "LivingWell");
    expect(own.claims).toContain("LivingWell");
    const garble = doDont([
      { fieldKey: "boundaries.claims-to-avoid", value: "Verify before repeating: HealthClub guaranteed results", state: "inferred" },
    ], "LivingWell");
    expect(garble.claims).toBe("");
  });
});
