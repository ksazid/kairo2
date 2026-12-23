import { describe, expect, it } from "vitest";
import { crossBrandName } from "./brand-field-cleanup";
import { evaluateDraftAdmission, evaluateFieldAdmission } from "./admission-eval";
import { identityNameAllowlist } from "./brand-brain-wiring";
import {
  hasGarbleToken, isGarbleToken, repairGarbleText,
} from "./extraction-quality-gate";

/** Proof 8311d8a (PR409 foreign-name gate): ProClinic / Castille /
 *  TemptAsian / MaltaHomes / LivingWell saved 9/15. The gate
 *  false-positived where Places matched: the brand's own / Places
 *  display-name variant ("Malta Homes Real Estate",
 *  "LivingWell Health & Fitness Club") was blocked as foreign
 *  because admission/UI only knew the persisted brand name, never
 *  the Places identity, and generic descriptor tokens (Real,
 *  Club) were not vocabulary. LivingWell also carried glued
 *  descriptor garble ("HealthClub") the token gate missed while
 *  its own concatenated name read as glued. True foreign names
 *  (Kempinski + Ta' Cenc) must still block. */

const BRANDS: Array<{
  brand: string; places: string; town: string; copies: string[];
}> = [
  {
    brand: "ProClinic", places: "ProClinic Dental Clinic", town: "Birkirkara, Malta",
    copies: ["ProClinic Dental Clinic", "Pro Clinic Malta", "Dental care at ProClinic in Birkirkara"],
  },
  {
    brand: "Castille", places: "The Castille Hotel", town: "Valletta, Malta",
    copies: ["The Castille Hotel", "Castille Hotel Valletta", "Stay at The Castille in Valletta"],
  },
  {
    brand: "TemptAsian", places: "TemptAsian Restaurant", town: "Sliema, Malta",
    copies: ["TemptAsian Restaurant", "Tempt Asian Restaurant Sliema", "Asian Fusion at TemptAsian"],
  },
  {
    brand: "MaltaHomes", places: "Malta Homes Real Estate", town: "Sliema, Malta",
    copies: ["Malta Homes Real Estate", "MaltaHomes Real Estate", "Real Estate with Malta Homes in Sliema"],
  },
  {
    brand: "LivingWell", places: "LivingWell Health & Fitness Club", town: "St Julian's, Malta",
    copies: ["LivingWell Health & Fitness Club", "Living Well Health Club", "Train at LivingWell in St Julian's"],
  },
];

const placesField = (places: string, town: string, state = "inferred") => ({
  fieldKey: "identity.contact", value: "+356 2100 0000", state,
  evidenceQuote: `Powered by Google · match 88/100 · town ${town.replace(/, Malta$/, "")} · slot ctaContact · item ${places} · Suggested — owner must confirm. Google Places listing x1: "${places}", Gym, ${town}.`,
});

describe("proof8311 own/Places name variants are not foreign", () => {
  it("crossBrandName allows own + Places display name + town variants", () => {
    for (const { brand, places, town, copies } of BRANDS) {
      for (const copy of copies) {
        expect(
          crossBrandName(copy, brand, undefined, { allowlist: [places], geography: town }),
          `${brand}: ${copy}`,
        ).toBeUndefined();
      }
    }
  });

  it("generic sector descriptors are vocabulary, not foreign names", () => {
    for (const phrase of [
      "Real Estate", "Health Club", "Fitness Club", "Asian Fusion",
      "Pan Asian Cuisine", "Cosmetic Dentistry", "Swimming Pool",
      "Wellness Centre", "Medical Centre", "Yoga Studio", "Boat Tours",
      // Castille room types / TemptAsian menu descriptors (8311d8a).
      "Deluxe Rooms", "Superior Rooms", "Executive Suites", "Standard Rooms",
      "Dim Sum", "Sushi Rolls", "Thai Green Curry", "Noodle Bowls",
      "Dumpling Platter", "Il-Belt Valletta", "Travel Agency", "Art Gallery",
    ]) {
      expect(crossBrandName(phrase, "Kempinski"), phrase).toBeUndefined();
    }
  });

  it("draft admission with Places allowlist admits; without identity it stays off", () => {
    for (const { brand, places, town, copies } of BRANDS) {
      const ev = evaluateDraftAdmission(
        { title: copies[0], caption: `${copies[0]} in ${town}. Book today.` },
        { brandName: brand, geography: town, allowlist: [places] },
      );
      expect(ev.verdict, brand).not.toBe("block");
      expect(ev.slots.flatMap((s) => s.reasons)).not.toContain("foreign-brand-name");
    }
  });

  it("true foreign name repairs away with own allowlist present (a879)", () => {
    const ev = evaluateDraftAdmission(
      { title: "Dinner at Ta' Cenc", caption: "Sunset at Ta' Cenc Hotel & Spa tonight." },
      { brandName: "Kempinski", geography: "San Lawrenz, Gozo", allowlist: ["Kempinski Hotel San Lawrenz"] },
    );
    expect(ev.verdict).toBe("repair");
    expect(ev.slots.flatMap((s) => s.reasons)).toContain("foreign-brand-repaired");
    expect(ev.slots.map((s) => s.repairedValue ?? "").join(" ")).not.toMatch(/Ta' Cenc/);
    expect(crossBrandName("Ta' Cenc tours", "Kempinski", undefined,
      { allowlist: ["Kempinski Hotel San Lawrenz"] })).toBe("Ta' Cenc");
    // Field admission path too.
    expect(evaluateFieldAdmission("identity.products-services", "Ta' Cenc tours, Spa treatments",
      { brandName: "Kempinski", allowlist: ["Kempinski Hotel"] }).verdict).toBe("repair");
  });
});

describe("proof8311 identityNameAllowlist from persisted fields", () => {
  it("extracts Places display name from typed-fact receipt item (Suggested, overlapping)", () => {
    for (const { brand, places, town } of BRANDS) {
      const allow = identityNameAllowlist([placesField(places, town)], brand);
      expect(allow.join(" | "), brand).toContain(places);
      // And the extracted allowlist actually admits the copy.
      expect(crossBrandName(places, brand, undefined, { allowlist: allow })).toBeUndefined();
    }
  });

  it("extracts Places name from description head and receipt name segment", () => {
    const allow = identityNameAllowlist([
      { fieldKey: "identity.description", value: "LivingWell Health & Fitness Club — Gym in St Julian's", state: "inferred",
        evidenceQuote: "Powered by Google · match 90/100 · town St Julian's · slot description · item LivingWell Health & Fitness Club · Suggested — owner must confirm." },
      { fieldKey: "identity.places-fallback", value: "suggested|live|attempted|St Julian's|90|37/900|5/no-daily-cap|contact-missing|name:LivingWell Health & Fitness Club", state: "inferred" },
      { fieldKey: "identity.geography", value: "St Julian's, Malta", state: "confirmed" },
    ], "LivingWell");
    expect(allow.join(" | ")).toContain("LivingWell Health & Fitness Club");
    expect(allow.join(" | ")).toContain("St Julian's");
  });

  it("a Suggested Places item with no name overlap never self-allowlist foreign", () => {
    // Wrong-match trap: Kempinski brand, Places item is another venue,
    // only Suggested -> not allowlisted, Ta' Cenc still blocks.
    const allow = identityNameAllowlist([placesField("Ta' Cenc Hotel & Spa", "Sannat, Malta")], "Kempinski");
    expect(allow.join(" | ")).not.toContain("Cenc");
    expect(crossBrandName("Dinner at Ta' Cenc", "Kempinski", undefined,
      { allowlist: allow })).toBe("Ta' Cenc");
  });

  it("owner-confirmed Places identity allowlists even without name overlap", () => {
    // Owner confirmed the listing contact: that listing IS the brand,
    // whatever its display name (brand entered under a short name).
    const allow = identityNameAllowlist(
      [placesField("TemptAsian Restaurant", "Sliema, Malta", "confirmed")], "AX Palace Dining");
    expect(allow.join(" | ")).toContain("TemptAsian Restaurant");
  });

  it("confirmed geography/category values never allowlist themselves", () => {
    const allow = identityNameAllowlist([
      { fieldKey: "identity.geography", value: "Ta' Cenc, Gozo", state: "confirmed" },
      { fieldKey: "identity.category", value: "Ta' Cenc Hotel", state: "confirmed" },
    ], "Kempinski");
    expect(allow.join(" | ")).not.toContain("Cenc");
    expect(crossBrandName("Ta' Cenc, Gozo", "Kempinski", undefined,
      { allowlist: allow })).toBe("Ta' Cenc");
  });

  it("copy-source fields never allowlist (products/offers/audience/claims)", () => {
    const allow = identityNameAllowlist([
      { fieldKey: "identity.products-services", value: "Ta' Cenc tours", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Ta' Cenc dinner", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Guests visiting Ta' Cenc", state: "confirmed" },
      { fieldKey: "boundaries.claims-to-avoid", value: "Ta' Cenc guaranteed", state: "confirmed" },
    ], "Kempinski");
    expect(allow.join(" | ")).not.toContain("Cenc");
  });
});

describe("proof8311 LivingWell garble token gate", () => {
  it("glued descriptor phrase tokens are garble and repair by splitting", () => {
    for (const [token, repaired] of [
      ["HealthClub", "Health Club"], ["FitnessClub", "Fitness Club"],
      ["PersonalTraining", "Personal Training"], ["GroupClasses", "Group Classes"],
      ["SwimmingPool", "Swimming Pool"], ["AsianFusion", "Asian Fusion"],
      ["WellnessCentre", "Wellness Centre"],
    ] as const) {
      expect(isGarbleToken(token), token).toBe(true);
      expect(repairGarbleText(token), token).toBe(repaired);
    }
    expect(hasGarbleToken("Join our HealthClub today")).toBe(true);
    expect(repairGarbleText("Join our HealthClub today")).toBe("Join our Health Club today");
  });

  it("own concatenated brand name is not garble when identity is known", () => {
    expect(isGarbleToken("LivingWell", ["LivingWell Health & Fitness Club"])).toBe(false);
    expect(hasGarbleToken("Train at LivingWell today", ["LivingWell"])).toBe(false);
    expect(repairGarbleText("Train at LivingWell today", ["LivingWell"]))
      .toBe("Train at LivingWell today");
    // Legit concatenated brands still pass without identity too.
    for (const token of ["ForteDent", "Yes2Health", "TemptAsian", "ProClinic", "LivingWell", "MaltaHomes"]) {
      expect(isGarbleToken(token), token).toBe(false);
    }
  });

  it("draft admission repairs HealthClub garble, keeps LivingWell, blocks proces", () => {
    const repaired = evaluateDraftAdmission(
      { title: "HealthClub memberships at LivingWell" },
      { brandName: "LivingWell", allowlist: ["LivingWell Health & Fitness Club"] });
    expect(repaired.verdict).not.toBe("block");
    const title = repaired.slots.find((s) => s.fieldKey === "content.headline");
    expect(title?.repairedValue ?? "HealthClub memberships at LivingWell")
      .toContain("Health Club");
    expect(evaluateDraftAdmission(
      { caption: "Behind the scenes of our maker proces" },
      { brandName: "LivingWell" }).verdict).toBe("block");
    // Truncated token mid-caption (repeated/truncated offer garble)
    // blocks too, not only at the final token.
    const mid = evaluateDraftAdmission(
      { caption: "Gym memberships and personal trainin at LivingWell. Start today." },
      { brandName: "LivingWell", allowlist: ["LivingWell Health & Fitness Club"] });
    expect(mid.verdict).toBe("block");
    expect(mid.slots.flatMap((s) => s.reasons)).toContain("garble-copy");
  });
});
