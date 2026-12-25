import { describe, expect, it } from "vitest";
import {
  resolveTerminology,
  splitCompoundNames,
} from "./terminology-resolver";
import { MALTA_TOWNS, TERMINOLOGY_PACKS } from "./terminology-packs";
import {
  identityFirstOfferOptions,
  isUnevidencedClusterOffer,
  primaryOfferCluster,
} from "./straight-path";

/** Slice 1 terminology resolver: shadow policy in product code.
 *  Cases are the Q&A audit live failures (SkinLab, DoctorAM,
 *  Brillace, Perry) plus policy edges. Everything Suggested,
 *  offer/price residual, never template-confirmable. */
describe("terminology resolver packs", () => {
  it("ports the 5 demo sectors as data, no veterinary, expanded towns", () => {
    expect(Object.keys(TERMINOLOGY_PACKS).sort()).toEqual([
      "clinics", "hotels", "real-estate", "restaurants", "salons-spas-fitness",
    ]);
    for (const pack of Object.values(TERMINOLOGY_PACKS)) {
      expect(pack.concepts.length).toBeGreaterThan(0);
      expect(pack.identityTerms.length).toBeGreaterThan(0);
    }
    expect(Object.keys(MALTA_TOWNS).length).toBeGreaterThan(60);
    expect(MALTA_TOWNS["Luqa"]).toContain("luqa");
  });
});

describe("clinics aesthetics never health-checks (SkinLab / DoctorAM)", () => {
  const skinLab = resolveTerminology({
    sector: "clinics",
    identity: "SkinLab Malta skinlab.example.mt",
    evidence:
      "Leading medical aesthetics clinic in Malta. Botox, dermal fillers, " +
      "laser hair removal and skin treatments in Is-Swieqi. Consultation €50.",
    placesTown: "Swieqi",
  });
  it("SkinLab resolves aesthetics Suggested with receipt, no health-checks", () => {
    expect(skinLab.primaryCluster).toBe("aesthetics");
    expect(skinLab.sectorIdentity).toMatchObject({ state: "Suggested", confirmable: true });
    expect(skinLab.concepts.map((c) => c.conceptId)).not.toContain("health-checks");
    expect(skinLab.concepts.length).toBeGreaterThan(2);
    for (const c of skinLab.concepts) {
      expect(c.state).toBe("Suggested");
      expect(c.sectorConfirmable).toBe(true);
      expect(c.offerConfirmable).toBe(false);
      expect(c.confirmable).toBe(false);
      expect(c.receipt.matchedTerm).toBeTruthy();
      expect(c.provenance.evidenceQuote).toBeTruthy();
    }
    expect(skinLab.town?.canonical).toBe("Swieqi");
    // Price + offer are residuals, superlative rejected.
    expect(skinLab.residuals).toContainEqual(
      expect.objectContaining({ field: "price", reason: "volatile-price-owner-confirm" }));
    expect(skinLab.residuals).toContainEqual(
      expect.objectContaining({ field: "offer" }));
    expect(skinLab.rejected).toContainEqual(
      expect.objectContaining({ term: "leading", reason: "superlative-claim-not-evidence" }));
  });

  it("DoctorAM resolves aesthetics; contradictory dental rejected", () => {
    const r = resolveTerminology({
      sector: "clinics",
      identity: "DoctorAM Clinics doctoram.example.mt",
      evidence:
        "Medical aesthetics in Mosta. Botox and fillers, laser treatments, " +
        "skin treatments. Dental referrals welcome.",
      placesTown: "Mosta",
    });
    expect(r.primaryCluster).toBe("aesthetics");
    expect(r.concepts.map((c) => c.conceptId)).not.toContain("health-checks");
    expect(r.concepts.every((c) => c.cluster === "aesthetics")).toBe(true);
    expect(r.rejected.some((x) => x.reason.startsWith("contradictory-cluster:dental"))).toBe(true);
    expect(r.town?.canonical).toBe("Mosta");
  });

  it("straight-path: clinic exemption removed, specific beats generic", () => {
    const evidence = "clinic doctor medical SkinLab botox fillers laser";
    expect(primaryOfferCluster("clinics", evidence)?.key).toBe("aesthetic");
    const options = identityFirstOfferOptions("clinics", evidence, [
      "Clinic appointments and health checks", "Physiotherapy and rehabilitation",
      "Dental treatments", "Aesthetic treatments",
    ]);
    expect(options).toEqual(["Aesthetic treatments"]);
    expect(isUnevidencedClusterOffer(
      "Clinic appointments and health checks", "clinics", evidence)).toBe(true);
    // Bare/generic clinic evidence still offers health-checks to owner.
    expect(primaryOfferCluster("clinics", "Harbour Clinic Malta")?.key).toBe("clinic");
    expect(isUnevidencedClusterOffer(
      "Clinic appointments and health checks", "clinics", "Harbour Clinic Malta")).toBe(false);
    // GP/health-check evidence without specifics stays general-health.
    expect(primaryOfferCluster("clinics",
      "Spinola Clinic GP appointments blood tests and health checks")?.key).toBe("clinic");
  });

  it("sector detection finds clinics from SkinLab evidence", () => {
    const r = resolveTerminology({
      identity: "SkinLab Malta",
      evidence: "Botox, dermal fillers and laser hair removal",
    });
    expect(r.sector).toBe("clinics");
    expect(r.primaryCluster).toBe("aesthetics");
  });
});

describe("Brillace Café identity beats restaurant body copy", () => {
  it("resolver: café primary, restaurant-dining rejected contradictory", () => {
    const r = resolveTerminology({
      sector: "hospitality", // product pack alias
      identity: "Brillace Café brillacecafe.example.mt",
      evidence:
        "Dining and kitchen menus, a la carte dinner menu and fresh pasta " +
        "in Gzira. Specialty coffee, pistachio croissant and brunch.",
      placesTown: "Gżira",
    });
    expect(r.sector).toBe("restaurants");
    expect(r.primaryCluster).toBe("cafe");
    expect(r.concepts.every((c) => c.cluster === "cafe")).toBe(true);
    expect(r.rejected.some((x) => x.reason.startsWith("contradictory-cluster:restaurant"))).toBe(true);
    expect(r.town?.canonical).toBe("Gżira");
  });

  it("straight-path: café wins even when dining copy comes first", () => {
    const evidence = "dining menus kitchen Brillace Café coffee brunch";
    expect(primaryOfferCluster("hospitality", evidence)?.key).toBe("cafe");
    const options = identityFirstOfferOptions("hospitality", evidence, [
      "Restaurant dining and menus", "Café, brunch and bakery",
    ]);
    expect(options).toEqual(["Café, brunch and bakery"]);
    expect(isUnevidencedClusterOffer(
      "Restaurant dining and menus", "hospitality", evidence)).toBe(true);
  });
});

describe("bare sector word = Suggested sector, owner confirms", () => {
  it("bare hotel: Suggested cluster, offer residual never template", () => {
    const r = resolveTerminology({ sector: "hotels", identity: "Harbour Hotel", evidence: "" });
    expect(r.primaryCluster).toBe("hotel-stays");
    expect(r.sectorIdentity).toMatchObject({
      state: "Suggested", confirmable: true, basis: "bare-sector-word",
    });
    expect(r.concepts).toHaveLength(1);
    expect(r.concepts[0]).toMatchObject({
      state: "Suggested", sectorConfirmable: true, offerConfirmable: false,
    });
    expect(r.residuals).toContainEqual(expect.objectContaining({
      field: "offer", reason: "offer-owner-confirm-never-template",
    }));
  });

  it("bare clinic: sector Suggested, no cluster/offer invented", () => {
    const r = resolveTerminology({ sector: "clinics", identity: "Harbour Clinic", evidence: "" });
    expect(r.primaryCluster).toBeNull();
    expect(r.concepts).toEqual([]);
    expect(r.sectorIdentity).toMatchObject({
      state: "Suggested", confirmable: true, basis: "bare-sector-word", cluster: null,
    });
    expect(r.residuals).toContainEqual(expect.objectContaining({ field: "offer-cluster" }));
  });

  it("unknown sector/terms -> residual, never guess", () => {
    const r = resolveTerminology({ identity: "Acme Widgets", evidence: "widgets and gadgets" });
    expect(r.sector).toBeNull();
    expect(r.concepts).toEqual([]);
    expect(r.residuals).toContainEqual(expect.objectContaining({
      field: "sector", reason: "unknown-sector",
    }));
  });
});

describe("town conflict, branches, Luqa", () => {
  it("free-text towns -> residual, no candidates; proven conflict keeps candidates", () => {
    // Fix-loop5 A.2: extracted free text never admits a town or
    // supplies tap candidates.
    const r = resolveTerminology({
      sector: "real-estate",
      identity: "Perry Estate Agents Sliema",
      evidence: "Property sales in Valletta and Sliema, Malta",
    });
    expect(r.town).toBeNull();
    const townResidual = r.residuals.find((x) => x.field === "town");
    expect(townResidual?.reason).toBe("town-free-text-unverified");
    expect(townResidual?.candidates).toBeUndefined();
    const conflict = resolveTerminology({
      sector: "real-estate",
      identity: "Perry Estate Agents",
      placesTown: "Sliema",
      structuredAddress: "4 Triq il-Kbira, Valletta",
      evidence: "Property sales and valuations",
    });
    expect(conflict.town).toBeNull();
    expect(conflict.residuals).toContainEqual(expect.objectContaining({
      field: "town", reason: "town-conflict", candidates: ["Sliema", "Valletta"],
    }));
  });

  it("branch list in free text admits no town (fix-loop5 A.2)", () => {
    const r = resolveTerminology({
      sector: "real-estate",
      identity: "Perry Estate Agents Sliema",
      evidence: "Property sales. Branches in Valletta and Mosta.",
    });
    expect(r.town).toBeNull();
    expect(r.residuals.some((x) => x.field === "town")).toBe(true);
    const proven = resolveTerminology({
      sector: "real-estate",
      identity: "Perry Estate Agents",
      placesTown: "Sliema",
      evidence: "Property sales. Branches in Valletta and Mosta.",
    });
    expect(proven.town?.canonical).toBe("Sliema");
    expect(proven.residuals.some((x) => x.field === "town")).toBe(false);
  });

  it("Luqa resolves as a Malta locality", () => {
    const r = resolveTerminology({
      sector: "clinics",
      identity: "Luqa Dental Clinic",
      evidence: "Dental implants and orthodontics in Luqa, Malta", placesTown: "Luqa",
    });
    expect(r.primaryCluster).toBe("dental");
    expect(r.town).toMatchObject({ canonical: "Luqa", state: "Suggested" });
  });
});

describe("bot-check Perry: identity Suggested + enrichment residual", () => {
  it("no facts from bot-check text (concepts, town, price)", () => {
    const r = resolveTerminology({
      sector: "real-estate",
      identity: "Perry Estate Agents perry.example.mt",
      placesIdentity: "Perry Estate Agents Real estate agency Sliema",
      evidence:
        "Verify you are human. Cloudflare captcha. Lettings, rentals and " +
        "property management in Valletta. Best agency, fees €999.",
    });
    expect(r.botCheck).toBe(true);
    expect(r.sectorIdentity).toMatchObject({
      state: "Suggested", confirmable: true, basis: "name-places-botcheck-fallback",
    });
    expect(r.primaryCluster).toBe("sales");
    expect(r.concepts.every((c) => c.cluster === "sales")).toBe(true);
    expect(r.concepts.map((c) => c.conceptId)).not.toContain("lettings");
    expect(r.concepts.map((c) => c.conceptId)).not.toContain("property-management");
    expect(r.town?.canonical).toBe("Sliema"); // Places town, not bot-text Valletta
    expect(r.residuals).toContainEqual(expect.objectContaining({
      field: "enrichment", reason: "bot-check",
    }));
    expect(r.residuals.some((x) => x.field === "price")).toBe(false);
    expect(r.rejected).toContainEqual(expect.objectContaining({ reason: "bot-check" }));
  });
});

describe("PII scrub and compound names", () => {
  it("email/phone scrubbed from every emitted field", () => {
    const r = resolveTerminology({
      sector: "clinics",
      identity: "SkinLab owner@skinlab.example.mt +356 2123 4567",
      evidence: "Botox treatments in Luqa, call 9988 7766 or hello@example.mt", placesTown: "Luqa",
    });
    expect(r.piiDetectedAndScrubbed).toBe(true);
    const emitted = JSON.stringify(r);
    expect(emitted).not.toContain("owner@skinlab.example.mt");
    expect(emitted).not.toContain("hello@example.mt");
    expect(emitted).not.toContain("2123");
    expect(emitted).not.toContain("9988");
    // Fix-loop3 A.1: quote is the descriptive clause only, so
    // scrubbed PII never rides the receipt at all.
    expect(emitted).not.toContain("@");
    expect(r.town?.canonical).toBe("Luqa");
  });

  it("compound splitting: SkinLab, HolidayInn, glued domain", () => {
    expect(splitCompoundNames("SkinLab")).toBe("Skin Lab");
    expect(splitCompoundNames("HolidayInn")).toBe("Holiday Inn");
    expect(splitCompoundNames("holidayinn.example.mt")).toContain("holiday inn");
    const r = resolveTerminology({
      sector: "hotels",
      identity: "HolidayInn Malta holidayinn.example.mt",
      evidence: "Rooms and suites, breakfast included in St Julian's", placesTown: "St Julian's",
    });
    expect(r.primaryCluster).toBe("hotel-stays");
    expect(r.concepts[0]?.receipt.matchedTerm).toBe("holiday inn");
    expect(r.town?.canonical).toBe("St Julian's");
  });
});
