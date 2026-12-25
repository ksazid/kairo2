/** Fix-loop7 QA de6323e Slice A: structural residue admission
 *  (canonical + closed function/scaffold + brand/town only, any
 *  novel token residuals the clause, all packs incl.
 *  hospitality), bot wall semantics (vendor + paraphrase
 *  shapes, wall anywhere excludes page, corroboration counts
 *  the declarative service clause only, legit corroborated
 *  passes), structured street-town locality segment.
 *  Builder recurrence — not QA sign-off. Local only. */
import { describe, expect, it } from "vitest";
import { resolveTerminology } from "./terminology-resolver";
import {
  categoryExpertiseLabel, identityFirstOfferOptions,
  isFragmentServicePhrase, primaryOfferCluster,
  straightLocationSuggestion, straightOfferSuggestion,
  structuredAddressLocalities,
} from "./straight-path";
import {
  isJunkSuggestion, residualQueueFromFields,
  specificServiceNames, townOptionProvenance,
  type WiringField,
} from "./brand-brain-wiring";

const SECTORS = [
  { pack: "clinics", sector: "clinics", brand: "Pearl Dental Clinic",
    service: "dental implants and orthodontics", town: "Mosta",
    fragment: "Zorblax dental treatments",
    identityFragment: "Zorblax wibble dental clinic",
    declarative: "We offer dental implants and orthodontics in Mosta",
    primary: "dental" },
  { pack: "hotels-experiences", sector: "hotels", brand: "Palazzo Hotel",
    service: "rooms and suites and breakfast", town: "Valletta",
    fragment: "Zorblax hotel stays",
    identityFragment: "Zorblax wibble hotel",
    declarative: "We offer rooms and suites and breakfast in Valletta",
    primary: "hotel-stays" },
  { pack: "hospitality", sector: "restaurants", brand: "Brillace Café",
    service: "specialty coffee and brunch", town: "Gzira",
    fragment: "Zorblax restaurant dining",
    identityFragment: "Zorblax wibble cafe",
    declarative: "We serve specialty coffee and brunch in Gzira",
    primary: "cafe" },
  { pack: "real-estate", sector: "real-estate", brand: "ProLets",
    service: "lettings and rentals", town: "Sliema",
    fragment: "Zorblax lettings",
    identityFragment: "Zorblax wibble lettings",
    declarative: "We offer lettings and rentals in Sliema",
    primary: "lettings" },
  { pack: "salons-spas", sector: "salons-spas-fitness",
    brand: "Hair Haven Salon",
    service: "hair styling and hair colour", town: "Birkirkara",
    fragment: "Zorblax spa treatments",
    identityFragment: "Zorblax wibble salon",
    declarative: "We offer hair styling and hair colour in Birkirkara",
    primary: "hair-beauty" },
  { pack: "fitness-coaching", sector: "salons-spas-fitness",
    brand: "Peak Gym",
    service: "personal training and pilates", town: "Mosta",
    fragment: "Zorblax gym memberships",
    identityFragment: "Zorblax wibble gym",
    declarative: "We offer personal training and pilates in Mosta",
    primary: "fitness" },
] as const;

const OPTIONS = ["Dental treatments", "Aesthetic treatments",
  "Hotel stays and rooms", "Restaurant dining and menus",
  "Property sales", "Rentals and lettings",
  "Hair and beauty treatments", "Spa and massage treatments",
  "Gym memberships and classes", "Personal training"];

const NOVEL = ["wibble", "flibberty", "zorptastic", "galore",
  "aplenty", "quuxery"];

describe("structural residue admission (A.1)", () => {
  it.each(SECTORS)("$pack novel filler residuals every surface", (c) => {
    const variants = [
      ...NOVEL.map((filler) => `${c.fragment} ${filler}`),
      `${c.fragment} galore in ${c.town}`,
      `${c.fragment} galore now`,
      `${c.fragment} in ${c.town} wibble`,
      `${c.fragment} wibble in ${c.town}`,
      c.identityFragment,
      `We offer ${c.service} wibble in ${c.town}`,
      `We offer ${c.service} galore in ${c.town}`,
      `We offer ${c.service} in ${c.town} now wibble`,
      `${c.declarative} zorptastic`,
    ];
    for (const variant of variants) {
      expect(primaryOfferCluster(c.pack, variant), variant)
        .toBeUndefined();
      expect(identityFirstOfferOptions(c.pack, variant, OPTIONS),
        variant).toEqual([]);
      expect(categoryExpertiseLabel(variant, "Zorblax"), variant)
        .toBeUndefined();
      expect(isFragmentServicePhrase(variant, c.pack, "Zorblax"),
        variant).toBe(true);
      expect(specificServiceNames(variant, c.pack, "Zorblax"),
        variant).toEqual([]);
      expect(straightOfferSuggestion(variant, c.pack, "Zorblax"),
        variant).toBeUndefined();
      expect(isJunkSuggestion(variant, {
        pack: c.pack, brandName: "Zorblax", service: true,
        evidence: "",
      }), variant).toBe(true);
      // Resolver: identity fragment / declarative+nonsense with
      // a neutral brand admits no evidence concept, no price.
      const r = resolveTerminology({
        sector: c.sector, identity: "Zorblax",
        evidence: `${variant} €77`,
      });
      expect(r.concepts.every(
        (x) => x.provenance.source !== "evidence"
          && x.provenance.source !== "identity+evidence"),
      variant).toBe(true);
      expect(r.residuals.some((x) => x.field === "price"),
        variant).toBe(false);
      // Residual queue: raw fragment is never the option
      // (real-estate raw-fragment option fixed, all packs).
      const fields: WiringField[] = [
        { fieldKey: "identity.sector-pack-id", value: c.pack,
          state: "confirmed" },
        { fieldKey: "identity.name", value: "Zorblax",
          state: "inferred" },
        { fieldKey: "identity.category", value: variant,
          state: "inferred" },
        { fieldKey: "identity.products-services", value: variant,
          state: "inferred" },
      ];
      const queue = residualQueueFromFields(fields, c.pack,
        "2026-12-23", { brandName: "Zorblax" });
      const service = queue.all.filter(
        (q) => q.fieldKey === "identity.products-services");
      expect(service.length, variant).toBe(1);
      expect(service[0]?.options, variant).toEqual([]);
      expect(service[0]?.state, variant).toBe("open");
    }
  });

  it.each(SECTORS)("$pack declarative canonical + identity admit",
    (c) => {
      expect(primaryOfferCluster(c.pack, c.declarative),
        c.declarative).toBeDefined();
      expect(primaryOfferCluster(c.pack, c.brand), c.brand)
        .toBeDefined();
      expect(identityFirstOfferOptions(c.pack, c.declarative, OPTIONS)
        .length).toBeGreaterThan(0);
      expect(isFragmentServicePhrase(c.service, c.pack, c.brand),
        c.service).toBe(false);
      expect(specificServiceNames(c.service, c.pack, c.brand)
        .length, c.service).toBeGreaterThan(0);
      const r = resolveTerminology({
        sector: c.sector, identity: c.brand, evidence: c.declarative,
      });
      expect(r.botCheck, c.declarative).toBe(false);
      expect(r.primaryCluster, c.declarative).toBe(c.primary);
      expect(r.concepts.some(
        (x) => x.provenance.source === "identity+evidence"
          || x.provenance.source === "evidence"),
      c.declarative).toBe(true);
    });
});

const WALLS = [
  "Kasada", "Arkose Labs", "GeeTest", "Protected by Kasada",
  "Kasada verification", "Arkose challenge", "GeeTest captcha",
  "Please complete the security challenge to continue",
  "Your request has been blocked",
  "Access to this page is restricted",
  "We need to verify your identity before continuing",
  "Confirm you are not automated",
  "This site is protected against bots",
  "Unusual traffic from your network",
  "Your connection has been flagged",
  "Please solve the puzzle to continue",
  "Drag the slider to verify",
  "Press and hold to confirm you are human",
  "Checking your browser before accessing",
  "One more step to access this site",
  "Security check in progress", "Verify to proceed",
  "Human verification required",
  "Automated access is prohibited",
  "This page is protected by anti-bot technology",
  "Please enable JavaScript and cookies to continue",
  "Your IP has been blocked",
  "Request blocked by security policy",
  "Bot detection triggered",
  "Challenge failed please try again",
  "We detected unusual activity from your device",
  "Please wait, we are verifying your request",
  "Hold on while we verify you",
];

describe("bot walls (A.2)", () => {
  it.each(SECTORS)("$sector wall shapes leak no concepts/price",
    (c) => {
      for (const wall of WALLS) {
        for (const evidence of [
          // Wall clause separate from the service clause.
          `${wall}. ${c.service} in ${c.town} €77`,
          // Wall in the same clause as the service wording.
          `${wall} ${c.service} in ${c.town} €77`,
          // Legit idiom in a separate clause never masks a wall.
          `Fresh cookies and coffee. ${wall}. `
            + `${c.service} in ${c.town} €77`,
          `Captcha-free booking. ${wall}. `
            + `${c.declarative} €77`,
        ]) {
          const r = resolveTerminology({
            sector: c.sector, identity: c.brand, evidence,
          });
          expect(r.botCheck, evidence).toBe(true);
          expect(r.town, evidence).toBeNull();
          expect(r.residuals.some((x) => x.field === "enrichment"),
            evidence).toBe(true);
          expect(r.residuals.some((x) => x.field === "price"),
            evidence).toBe(false);
          expect(r.concepts.every(
            (x) => x.provenance.source !== "evidence"
              && x.provenance.source !== "identity+evidence"),
          evidence).toBe(true);
        }
      }
    });

  it.each(SECTORS)("$sector legit corroborated service passes", (c) => {
    for (const evidence of [
      `Fresh cookies and ${c.service} in ${c.town}`,
      `${c.declarative}. Fresh cookies and coffee`,
      // Soft junk beside a separate declarative service clause:
      // corroboration is the service clause only.
      `Accept cookies to continue. ${c.declarative}`,
      `Security cameras and parking. ${c.declarative}`,
    ]) {
      const r = resolveTerminology({
        sector: c.sector, identity: c.brand, evidence,
        placesTown: c.town,
      });
      expect(r.botCheck, evidence).toBe(false);
      expect(r.town?.canonical, evidence)
        .toBe(c.town === "Gzira" ? "Gżira" : c.town);
      expect(r.primaryCluster, evidence).toBe(c.primary);
    }
  });

  it("corroboration counts the service clause only", () => {
    // Brand + legit idiom in a non-service clause does not
    // corroborate a fragment price.
    const uncorroborated = resolveTerminology({
      sector: "restaurants", identity: "Brillace Café",
      evidence: "Brillace fresh cookies and coffee. "
        + "Brillace Café Sliema cafe coffee €20",
    });
    expect(uncorroborated.botCheck).toBe(true);
    expect(uncorroborated.residuals.some((x) => x.field === "price"))
      .toBe(false);
    // Declarative service clause corroborates the fragment
    // price; the fragment town still never admits.
    const corroborated = resolveTerminology({
      sector: "restaurants", identity: "Brillace Café",
      evidence: "Brillace Café serves specialty coffee and brunch "
        + "in Gzira. Brillace Café Sliema cafe coffee €20",
    });
    expect(corroborated.botCheck).toBe(false);
    expect(corroborated.town).toBeNull();
    expect(corroborated.residuals.some((x) => x.field === "price"))
      .toBe(true);
  });
});

describe("structured street-town locality segment (A.3)", () => {
  it("street-name town token is never a locality/conflict", () => {
    for (const [address, town] of [
      ["Triq il-Hamrun, Qormi", "Qormi"],
      ["12 Triq il-Hamrun, Qormi", "Qormi"],
      ["Triq San Gwann, Mosta", "Mosta"],
      ["Triq il-Mosta, Sliema", "Sliema"],
      ["9 Triq il-Wied, Fgura", "Fgura"],
      ["12 Triq il-Kbira, Mosta MST 1234, Malta", "Mosta"],
      ["Triq il-Hamrun Qormi", "Qormi"],
    ] as const) {
      expect(structuredAddressLocalities(address), address)
        .toEqual([town]);
      expect(straightLocationSuggestion(address), address)
        .toBe(`${town}, Malta`);
      const r = resolveTerminology({
        sector: "clinics", identity: "Pearl Dental Clinic",
        structuredAddress: address,
        evidence: "dental implants and orthodontics",
      });
      expect(r.town?.canonical, address).toBe(town);
      expect(r.residuals.some((x) => x.field === "town"),
        address).toBe(false);
      // Places town agreeing with the locality segment: no
      // false conflict from the street-name town.
      const withPlaces = resolveTerminology({
        sector: "clinics", identity: "Pearl Dental Clinic",
        placesTown: town, structuredAddress: address,
        evidence: "dental implants and orthodontics",
      });
      expect(withPlaces.town?.canonical, address).toBe(town);
      expect(withPlaces.residuals.some((x) => x.field === "town"),
        address).toBe(false);
    }
    // Wiring provenance: geography Qormi + explicit address
    // with street-name Hamrun grants the Qormi tap, and the
    // residual queue offers Qormi only.
    const geo: WiringField = {
      fieldKey: "identity.geography", value: "Qormi, Malta",
      state: "inferred",
    };
    expect(townOptionProvenance(geo, "Triq il-Hamrun, Qormi"))
      .toBe("structured-address");
    const queue = residualQueueFromFields([
      { fieldKey: "identity.sector-pack-id", value: "clinics",
        state: "confirmed" },
      { fieldKey: "identity.name", value: "Pearl Dental Clinic",
        state: "inferred" },
      geo,
      { fieldKey: "identity.address",
        value: "Triq il-Hamrun, Qormi", state: "inferred" },
    ], "clinics", "2026-12-23",
    { brandName: "Pearl Dental Clinic" });
    expect(queue.all.find((q) => q.slot === "location")?.options)
      .toEqual(["Qormi, Malta"]);
    // A real Places-vs-locality disagreement still conflicts.
    const conflict = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic",
      placesTown: "Mosta",
      structuredAddress: "Triq il-Hamrun, Qormi",
      evidence: "dental implants and orthodontics",
    });
    expect(conflict.town).toBeNull();
    expect(conflict.residuals.find((x) => x.field === "town")
      ?.candidates).toEqual(["Mosta", "Qormi"]);
  });
});
