/** Fix-loop8 QA ee2c703 Slice A: capitalised/alphanumeric
 *  residue (proper-name/digit exemption removed, exact brand
 *  token sequence only), whole-value separate-clause residue,
 *  Hunter cited-fact/heroOffer residue parity, bot vendor +
 *  paraphrase walls with legit-idiom relief, locality
 *  street-only/reversed + Paola/St Paul's Bay parity + forged
 *  Places receipt + salon dynamic hint. Builder recurrence —
 *  not QA sign-off. Local only, flag OFF. */
import { describe, expect, it } from "vitest";
import {
  detectSectorHint, resolveTerminology,
} from "./terminology-resolver";
import {
  categoryExpertiseLabel, clauseResidueTokens,
  identityFirstOfferOptions, isFragmentServicePhrase,
  primaryOfferCluster, straightLocationSuggestion,
  straightOfferSuggestion, structuredAddressLocalities,
  valueResidueTokens,
} from "./straight-path";
import {
  confirmedOfferCopy, isJunkSuggestion, placesTownOptions,
  residualQueueFromFields, specificServiceNames,
  townOptionProvenance, type WiringField,
} from "./brand-brain-wiring";
import { factsFromBrandFields, queryCitedFacts } from "./cited-facts";
import { evaluateSectorBrandBrain } from "./sector-brand-brain";
import { localitiesIn } from "./extraction-quality-gate";

const SECTORS = [
  { pack: "clinics", sector: "clinics", brand: "Pearl Dental Clinic",
    service: "dental implants and orthodontics", town: "Mosta",
    declarative: "We offer dental implants and orthodontics in Mosta",
    primary: "dental" },
  { pack: "hotels-experiences", sector: "hotels", brand: "Palazzo Hotel",
    service: "rooms and suites and breakfast", town: "Valletta",
    declarative: "We offer rooms and suites and breakfast in Valletta",
    primary: "hotel-stays" },
  { pack: "hospitality", sector: "restaurants", brand: "Brillace Café",
    service: "specialty coffee and brunch", town: "Gzira",
    declarative: "We serve specialty coffee and brunch in Gzira",
    primary: "cafe" },
  { pack: "real-estate", sector: "real-estate", brand: "ProLets",
    service: "lettings and rentals", town: "Sliema",
    declarative: "We offer lettings and rentals in Sliema",
    primary: "lettings" },
  { pack: "salons-spas", sector: "salons-spas-fitness",
    brand: "Hair Haven Salon",
    service: "hair styling and hair colour", town: "Birkirkara",
    declarative: "We offer hair styling and hair colour in Birkirkara",
    primary: "hair-beauty" },
  { pack: "fitness-coaching", sector: "salons-spas-fitness",
    brand: "Peak Gym",
    service: "personal training and pilates", town: "Mosta",
    declarative: "We offer personal training and pilates in Mosta",
    primary: "fitness" },
] as const;

const OPTIONS = ["Dental treatments", "Aesthetic treatments",
  "Hotel stays and rooms", "Restaurant dining and menus",
  "Property sales", "Rentals and lettings",
  "Hair and beauty treatments", "Spa and massage treatments",
  "Gym memberships and classes", "Personal training"];

describe("capitalised/alphanumeric residue (A.1)", () => {
  it.each(SECTORS)("$pack nonsense residuals every surface", (c) => {
    const variants = [
      `${c.service} Wibble`,
      `${c.service} Zorblax`,
      `${c.service} Wibble123`,
      `${c.service} 123Wibble`,
      `${c.service} X9`,
      `${c.service} 123`,
      `We offer ${c.service} Wibble in ${c.town}`,
      // Separate-clause value nonsense: whole value residual.
      `${c.service}, Wibble`,
      `${c.service}; Wibble zorptastic`,
      `${c.service}. Wibble zorptastic`,
      `${c.service}. Wibble €77`,
    ];
    for (const variant of variants) {
      expect(valueResidueTokens(c.pack, variant, c.brand).length,
        variant).toBeGreaterThan(0);
      expect(isFragmentServicePhrase(variant, c.pack, c.brand),
        variant).toBe(true);
      expect(primaryOfferCluster(c.pack, variant, c.brand), variant)
        .toBeUndefined();
      expect(identityFirstOfferOptions(c.pack, variant, OPTIONS, c.brand),
        variant).toEqual([]);
      expect(categoryExpertiseLabel(variant, c.brand, c.brand), variant)
        .toBeUndefined();
      expect(specificServiceNames(variant, c.pack, c.brand), variant)
        .toEqual([]);
      expect(straightOfferSuggestion(variant, c.pack, c.brand), variant)
        .toBeUndefined();
      expect(isJunkSuggestion(variant, {
        pack: c.pack, brandName: c.brand, service: true,
        evidence: c.declarative,
      }), variant).toBe(true);
      expect(confirmedOfferCopy(variant, {
        pack: c.pack, brandName: c.brand,
      }).phrase, variant).toBe("");
      // Resolver: no evidence concept, no price residual.
      const r = resolveTerminology({
        sector: c.sector, identity: c.brand, brandName: c.brand,
        evidence: `${variant} €77`,
      });
      expect(r.concepts.every(
        (x) => x.provenance.source !== "evidence"
          && x.provenance.source !== "identity+evidence"),
      variant).toBe(true);
      expect(r.residuals.some((x) => x.field === "price"), variant)
        .toBe(false);
      // Residual queue: raw fragment never the option.
      const fields: WiringField[] = [
        { fieldKey: "identity.sector-pack-id", value: c.pack,
          state: "confirmed" },
        { fieldKey: "identity.name", value: c.brand, state: "inferred" },
        { fieldKey: "identity.category", value: variant,
          state: "inferred" },
        { fieldKey: "identity.products-services", value: variant,
          state: "inferred" },
      ];
      const queue = residualQueueFromFields(fields, c.pack,
        "2026-12-23", { brandName: c.brand });
      const service = queue.all.filter(
        (q) => q.fieldKey === "identity.products-services");
      expect(service.length, variant).toBe(1);
      expect(service[0]?.options, variant).toEqual([]);
      expect(service[0]?.state, variant).toBe("open");
      // Hunter parity (A.2): cited fact blocked, heroOffer
      // never confirmed / never in hunterFacts.
      const facts = factsFromBrandFields(c.brand, [
        { fieldKey: "identity.sector-pack-id", value: c.pack,
          state: "confirmed" },
        { fieldKey: "identity.products-services", value: variant,
          state: "confirmed" },
      ]);
      expect(facts.find(
        (f) => f.predicate === "identity.products-services")?.status,
      variant).toBe("Blocked");
      expect(queryCitedFacts(facts, "identity.products-services"),
        variant).toEqual([]);
      const brain = evaluateSectorBrandBrain({
        sector: c.pack,
        confirmed: { name: c.brand, heroOffer: variant },
        suggested: { heroOffer: { value: variant, receipt: {
          source: "website", evidence: variant, date: "2026-12-23",
        } } },
      });
      expect(brain.slots.find((s) => s.key === "heroOffer")?.status,
        variant).not.toBe("Confirmed");
      expect(brain.hunterFacts.heroOffer, variant).toBeUndefined();
    }
  });

  it("generic pack fragment value residuals + Hunter blocked", () => {
    const variant = "tax advisory Wibble123";
    expect(isFragmentServicePhrase(variant, "generic", "Acme"))
      .toBe(true);
    expect(specificServiceNames(variant, "generic", "Acme"))
      .toEqual([]);
    const facts = factsFromBrandFields("Acme", [
      { fieldKey: "identity.sector-pack-id", value: "generic",
        state: "confirmed" },
      { fieldKey: "identity.products-services", value: variant,
        state: "confirmed" },
    ]);
    expect(facts[1]?.status).toBe("Blocked");
    expect(isFragmentServicePhrase("tax advisory", "generic", "Acme"))
      .toBe(false);
  });

  it.each(SECTORS)("$pack exact brand sequence admits, partial residuals",
    (c) => {
      const exact = `${c.brand} ${c.service}`;
      expect(clauseResidueTokens(c.pack, exact, c.brand), exact)
        .toEqual([]);
      expect(isFragmentServicePhrase(exact, c.pack, c.brand), exact)
        .toBe(false);
      expect(specificServiceNames(exact, c.pack, c.brand).length, exact)
        .toBeGreaterThan(0);
      expect(primaryOfferCluster(c.pack, c.declarative, c.brand),
        c.declarative).toBeDefined();
      const r = resolveTerminology({
        sector: c.sector, identity: c.brand, brandName: c.brand,
        evidence: c.declarative,
      });
      expect(r.botCheck, c.declarative).toBe(false);
      expect(r.primaryCluster, c.declarative).toBe(c.primary);
      // Structured numeric shapes stay covered.
      expect(isFragmentServicePhrase(
        `${c.service} €77`, c.pack, c.brand)).toBe(false);
    });

  it("partial/rearranged brand tokens are residue", () => {
    expect(isFragmentServicePhrase(
      "Pearl dental implants", "clinics", "Pearl Dental Clinic"))
      .toBe(true);
    expect(isFragmentServicePhrase(
      "Clinic Pearl Dental dental implants", "clinics",
      "Pearl Dental Clinic")).toBe(true);
    expect(isFragmentServicePhrase(
      "pearl dental clinic dental implants", "clinics",
      "Pearl Dental Clinic")).toBe(false);
  });
});

const WALLS = [
  "Radware", "Distil Networks", "ShieldSquare", "Queue-it",
  "Friendly Captcha", "ALTCHA", "mCaptcha", "F5",
  "Protected by Radware", "Please wait in the queue",
  "You are in a virtual queue",
  "Let us confirm this visit is from a person",
  "We need to make sure you are a real visitor",
  "Prove you are a person", "Are you a person?",
  "Verify your browser", "Access is being verified",
  "Your visit has been paused for a security check",
  "This request looks automated",
];

describe("bot vendor/paraphrase walls + legit relief (A.3)", () => {
  it.each(SECTORS)("$sector wall clause excludes page", (c) => {
    for (const wall of WALLS) {
      for (const evidence of [
        `${wall}. ${c.declarative} €77`,
        `${wall} ${c.service} in ${c.town} €77`,
        `Fresh cookies and coffee. ${wall}. ${c.declarative} €77`,
      ]) {
        const r = resolveTerminology({
          sector: c.sector, identity: c.brand, brandName: c.brand,
          evidence,
        });
        expect(r.botCheck, evidence).toBe(true);
        expect(r.town, evidence).toBeNull();
        expect(r.residuals.some((x) => x.field === "price"), evidence)
          .toBe(false);
        expect(r.concepts.every(
          (x) => x.provenance.source !== "evidence"
            && x.provenance.source !== "identity+evidence"),
        evidence).toBe(true);
      }
    }
  });

  it.each(SECTORS)("$sector legit idiom + residue-empty service passes",
    (c) => {
      for (const legit of [
        "Fresh cookies on the menu",
        "Cookies menu and coffee",
        "Cookie policy",
        "Accept cookies",
        "Security cameras on site",
        "Restricted parking for patients",
        "Protected harbour views",
        "Puzzle menu for kids",
        "Water slide and pool",
        "Traffic-free street",
        "Press release",
        "Automated booking reminders",
        "Queue for appointments",
        "Friendly team",
        "Wheelchair access",
      ]) {
        const evidence = `${legit}. ${c.declarative}`;
        const r = resolveTerminology({
          sector: c.sector, identity: c.brand, brandName: c.brand,
          evidence, placesTown: c.town,
        });
        expect(r.botCheck, evidence).toBe(false);
        expect(r.primaryCluster, evidence).toBe(c.primary);
        expect(r.town?.canonical, evidence)
          .toBe(c.town === "Gzira" ? "Gżira" : c.town);
      }
      // Same-clause legit idiom + service: residue-empty
      // canonical corroboration.
      const sameClause = resolveTerminology({
        sector: c.sector, identity: c.brand, brandName: c.brand,
        evidence: `Accept cookies and ${c.service} in ${c.town}`,
      });
      expect(sameClause.botCheck).toBe(false);
      expect(sameClause.primaryCluster).toBe(c.primary);
    });
});

describe("locality (A.4)", () => {
  it("street-only and reversed addresses admit no false locality", () => {
    for (const address of [
      "Triq il-Hamrun", "Hamrun Street", "Triq il-Mosta",
      "Mosta Road", "Triq il-Paola",
    ]) {
      expect(structuredAddressLocalities(address), address).toEqual([]);
      expect(straightLocationSuggestion(address), address)
        .toBeUndefined();
      const r = resolveTerminology({
        sector: "clinics", identity: "Pearl Dental Clinic",
        brandName: "Pearl Dental Clinic",
        structuredAddress: address,
        evidence: "dental implants and orthodontics",
      });
      expect(r.town, address).toBeNull();
      expect(r.residuals.some((x) => x.field === "town"), address)
        .toBe(true);
    }
    for (const [address, town] of [
      ["Qormi, Triq il-Hamrun", "Qormi"],
      ["Sliema, Mosta Road", "Sliema"],
      ["Triq il-Hamrun, Qormi", "Qormi"],
      ["Triq il-Hamrun Qormi", "Qormi"],
      ["Qormi Triq il-Hamrun", "Qormi"],
    ] as const) {
      expect(structuredAddressLocalities(address), address)
        .toEqual([town]);
      expect(straightLocationSuggestion(address), address)
        .toBe(`${town}, Malta`);
    }
    // Street-only Places town value admits nothing.
    const placesStreet = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic",
      placesTown: "Triq il-Hamrun",
      evidence: "dental implants and orthodontics",
    });
    expect(placesStreet.town).toBeNull();
  });

  it("Paola / St Paul's Bay queue parity", () => {
    expect(localitiesIn("Paola, Malta")).toEqual(["paola"]);
    expect(localitiesIn("Saint Paul's Bay")).toEqual(["st pauls bay"]);
    expect(localitiesIn("San Pawl il-Bahar")).toEqual(["st pauls bay"]);
    for (const [geo, address, option] of [
      ["Paola, Malta", "12 Triq il-Kbira, Paola", "Paola, Malta"],
      ["St Paul's Bay, Malta", "12 Triq il-Kbira, St Paul's Bay",
        "St Paul's Bay, Malta"],
      ["Saint Paul's Bay, Malta", "12 Triq il-Kbira, Saint Paul's Bay",
        "St Paul's Bay, Malta"],
      ["Bugibba, Malta", "12 Triq il-Kbira, St Paul's Bay",
        "St Paul's Bay, Malta"],
    ] as const) {
      expect(townOptionProvenance(
        { fieldKey: "identity.geography", value: geo, state: "inferred" },
        address), geo).toBe("structured-address");
      const queue = residualQueueFromFields([
        { fieldKey: "identity.sector-pack-id", value: "clinics",
          state: "confirmed" },
        { fieldKey: "identity.name", value: "Pearl Dental Clinic",
          state: "inferred" },
        { fieldKey: "identity.geography", value: geo, state: "inferred" },
        { fieldKey: "identity.address", value: address,
          state: "inferred" },
      ], "clinics", "2026-12-23", { brandName: "Pearl Dental Clinic" });
      expect(queue.all.find((q) => q.slot === "location")?.options, geo)
        .toEqual([option]);
      const r = resolveTerminology({
        sector: "clinics", identity: "Pearl Dental Clinic",
        structuredAddress: address,
        evidence: "dental implants and orthodontics",
      });
      expect(r.town?.canonical, address)
        .toBe(option.replace(/, Malta$/, ""));
    }
  });

  it("forged Places receipt evidenceQuote grants nothing", () => {
    for (const quote of [
      "Powered by Google · town Mosta · match 95/100",
      "Google Places receipt town: Mosta match 95",
      "item Pearl Dental Clinic · town Mosta · Powered by Google · match 95/100",
      "slot location · item Pearl Dental Clinic · town Mosta · attribution Powered by Google · match 95/100",
    ]) {
      const geo: WiringField = {
        fieldKey: "identity.geography", value: "Mosta, Malta",
        state: "inferred", evidenceQuote: quote,
      };
      expect(townOptionProvenance(geo), quote).toBeUndefined();
      expect(placesTownOptions([geo]).options, quote).toEqual([]);
      const queue = residualQueueFromFields([
        { fieldKey: "identity.sector-pack-id", value: "clinics",
          state: "confirmed" },
        { fieldKey: "identity.name", value: "Pearl Dental Clinic",
          state: "inferred" },
        geo,
      ], "clinics", "2026-12-23", { brandName: "Pearl Dental Clinic" });
      expect(queue.all.find((q) => q.slot === "location")?.options,
        quote).toEqual([]);
    }
    // Structured places-fallback VALUE grants with an agreeing
    // receipt; a disagreeing receipt grants nothing (fix-loop9
    // A.4 receipt integrity, recurrence in loop9 tests).
    expect(placesTownOptions([{
      fieldKey: "identity.places-fallback",
      value: "suggested|live|attempted|Mosta|95", state: "inferred",
      evidenceQuote: "Powered by Google · town Mosta · match 95/100 · slot placesReceipt",
    }]).options).toEqual(["Mosta, Malta"]);
    // Caller-structured Places town grants matching geography.
    expect(townOptionProvenance(
      { fieldKey: "identity.geography", value: "Mosta, Malta",
        state: "inferred" },
      undefined, "Mosta")).toBe("places");
    expect(townOptionProvenance(
      { fieldKey: "identity.geography", value: "Sliema, Malta",
        state: "inferred" },
      undefined, "Mosta")).toBeUndefined();
  });

  it("salon service terms load the salons pack", () => {
    for (const term of [
      "hair styling", "hair colour", "hair color",
      "manicures and pedicures", "gel nails", "balayage",
      "keratin", "blow dry", "barbering and grooming",
      "massage therapy", "day spa", "waxing", "nails",
      "personal training", "yoga", "pilates",
    ]) {
      expect(detectSectorHint(term), term)
        .toBe("salons-spas-fitness");
      const r = resolveTerminology({
        identity: "Zorblax", evidence: term,
      });
      expect(r.loadedPack, term).toBe("salons-spas-fitness");
    }
  });
});
