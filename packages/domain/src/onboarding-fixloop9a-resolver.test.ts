/** Fix-loop9 QA 9f40ddd Slice A: bracket/parenthetical
 *  residue any shape, bot wall-shape grammar + page
 *  corroboration, structural locality street/reversed/casing,
 *  malformed Places structured value/receipt validation,
 *  salon lash/brow/nail-art/waxing dynamic pack. Builder
 *  recurrence — not QA sign-off. Local only, flag OFF. */
import { describe, expect, it } from "vitest";
import {
  detectSectorHint, resetTerminologyPackLoadCounts,
  resolveTerminology, terminologyPackLoadCounts,
} from "./terminology-resolver";
import {
  categoryExpertiseLabel, hasBracketResidue,
  identityFirstOfferOptions, isFragmentServicePhrase,
  primaryOfferCluster, straightLocationSuggestion,
  straightOfferSuggestion, straightSectorPack,
  structuredAddressLocalities,
} from "./straight-path";
import {
  confirmedOfferCopy, conflictingTown, identityNameAllowlist,
  isJunkSuggestion, parsePlacesFallbackField, placesTownOptions,
  residualQueueFromFields, specificServiceNames,
  type WiringField,
} from "./brand-brain-wiring";
import { factsFromBrandFields, queryCitedFacts } from "./cited-facts";
import { evaluateSectorBrandBrain } from "./sector-brand-brain";
import { localitiesIn, normalizeTownName } from "./extraction-quality-gate";
import { MALTA_TOWNS } from "./terminology-packs";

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

describe("bracket/parenthetical residue any shape (A.1)", () => {
  it.each(SECTORS)("$pack bracket nonsense residuals every surface",
    (c) => {
      const variants = [
        `${c.service} [Wibble]`,
        `${c.service} (Wibble)`,
        `${c.service} {Wibble}`,
        `${c.service} <Wibble>`,
        `${c.service} [[Wibble]]`,
        `${c.service} [see Wibble]`,
        `${c.service}(Wibble)`,
        `[Wibble] ${c.service}`,
        `${c.service} [Wibble`,
        `${c.service} Wibble]`,
        `${c.service} ()`,
        `[Wibble]. ${c.declarative}`,
        `${c.declarative}. (see Wibble)`,
        `${c.service}, [Wibble]`,
      ];
      for (const variant of variants) {
        expect(hasBracketResidue(c.pack, variant, c.brand), variant)
          .toBe(true);
        expect(isFragmentServicePhrase(variant, c.pack, c.brand),
          variant).toBe(true);
        expect(primaryOfferCluster(c.pack, variant, c.brand), variant)
          .toBeUndefined();
        expect(identityFirstOfferOptions(
          c.pack, variant, OPTIONS, c.brand), variant).toEqual([]);
        expect(categoryExpertiseLabel(variant, c.brand, c.brand),
          variant).toBeUndefined();
        expect(specificServiceNames(variant, c.pack, c.brand), variant)
          .toEqual([]);
        expect(straightOfferSuggestion(variant, c.pack, c.brand),
          variant).toBeUndefined();
        expect(isJunkSuggestion(variant, {
          pack: c.pack, brandName: c.brand, service: true,
          evidence: c.declarative,
        }), variant).toBe(true);
        expect(confirmedOfferCopy(variant, {
          pack: c.pack, brandName: c.brand,
        }).phrase, variant).toBe("");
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
        const queue = residualQueueFromFields([
          { fieldKey: "identity.sector-pack-id", value: c.pack,
            state: "confirmed" },
          { fieldKey: "identity.name", value: c.brand,
            state: "inferred" },
          { fieldKey: "identity.category", value: variant,
            state: "inferred" },
          { fieldKey: "identity.products-services", value: variant,
            state: "inferred" },
        ], c.pack, "2026-12-23", { brandName: c.brand });
        const service = queue.all.filter(
          (q) => q.fieldKey === "identity.products-services");
        expect(service.length, variant).toBe(1);
        expect(service[0]?.options, variant).toEqual([]);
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
      // Structured bracket inner stays covered.
      expect(hasBracketResidue(
        c.pack, `${c.service} (€77)`, c.brand)).toBe(false);
      expect(isFragmentServicePhrase(
        `${c.service} (€77)`, c.pack, c.brand)).toBe(false);
      const priced = resolveTerminology({
        sector: c.sector, identity: c.brand, brandName: c.brand,
        evidence: `${c.declarative} (€77)`,
      });
      expect(priced.botCheck).toBe(false);
      expect(priced.primaryCluster).toBe(c.primary);
      expect(priced.residuals.some((x) => x.field === "price"))
        .toBe(true);
    });

  it("generic pack bracket nonsense residuals", () => {
    const variant = "tax advisory [Wibble]";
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
  });
});

const WALL_SHAPES = [
  "Protected by Netacea", "Secured by BotGuard",
  "Guarded by Shieldly", "Shielded by Verisoul",
  "Bot protection by HUMANX", "Traffic management by Cheqly",
  "Please wait a moment", "Hold on while we make sure this is really you",
  "We are checking things over", "Your browser needs a quick check",
  "Complete the check to continue", "Access to this page is limited",
  "This page is protected", "You are being redirected",
  "One more step before you continue",
  "Verify your connection to continue",
  "Session flagged as unusual", "Request paused for review",
  "Identity verification pending", "Queue position 4",
  "Browser challenge in progress", "Automated visit detected",
];

describe("bot wall shapes + page corroboration (A.2)", () => {
  it.each(SECTORS)("$sector wall shape excludes page any position",
    (c) => {
      for (const wall of WALL_SHAPES) {
        for (const evidence of [
          `${wall}. ${c.declarative} €77`,
          `${c.declarative}. ${wall} €77`,
          // Wall after a legit idiom still excludes the page.
          `Fresh cookies on the menu. ${wall}. ${c.declarative} €77`,
          `${c.declarative}. Security cameras on site. ${wall} €77`,
        ]) {
          const r = resolveTerminology({
            sector: c.sector, identity: c.brand, brandName: c.brand,
            evidence,
          });
          expect(r.botCheck, evidence).toBe(true);
          expect(r.town, evidence).toBeNull();
          expect(r.residuals.some((x) => x.field === "price"),
            evidence).toBe(false);
          expect(r.concepts.every(
            (x) => x.provenance.source !== "evidence"
              && x.provenance.source !== "identity+evidence"),
          evidence).toBe(true);
        }
      }
    });

  it.each(SECTORS)("$sector suspicious-soft needs full corroboration",
    (c) => {
      for (const soft of [
        "Captcha settings", "Traffic monitoring",
        "Browser update recommended", "JavaScript recommended",
      ]) {
        const bare = resolveTerminology({
          sector: c.sector, identity: c.brand, brandName: c.brand,
          evidence: `${soft}. ${c.declarative} €77`,
        });
        expect(bare.botCheck, soft).toBe(true);
        expect(bare.concepts.every(
          (x) => !x.provenance.source.includes("evidence")),
        soft).toBe(true);
        expect(bare.residuals.some((x) => x.field === "price"), soft)
          .toBe(false);
        // Distinctive brand + >=2 canonical + declarative
        // corroboration relieves suspicious-soft.
        const corroborated = resolveTerminology({
          sector: c.sector, identity: c.brand, brandName: c.brand,
          evidence: `${soft}. ${c.brand} offers ${c.service} in ${c.town} €77`,
          placesTown: c.town,
        });
        expect(corroborated.botCheck, soft).toBe(false);
        expect(corroborated.primaryCluster, soft).toBe(c.primary);
      }
      // Legit-soft relief beside declarative service preserved.
      const legitSoft = resolveTerminology({
        sector: c.sector, identity: c.brand, brandName: c.brand,
        evidence: `Restricted area entry €50. ${c.declarative}.`,
        placesTown: c.town,
      });
      expect(legitSoft.botCheck).toBe(false);
      expect(legitSoft.primaryCluster).toBe(c.primary);
      // Legit idioms pass.
      for (const legit of [
        "Fresh cookies on the menu", "Security cameras on site",
        "Restricted parking for patients", "Protected harbour views",
        "Puzzle menu for kids", "Water slide and pool",
        "Queue for appointments", "Waiting list open",
        "Verify your booking", "Wheelchair access",
        "Family run since 1998",
      ]) {
        const r = resolveTerminology({
          sector: c.sector, identity: c.brand, brandName: c.brand,
          evidence: `${legit}. ${c.declarative}`,
          placesTown: c.town,
        });
        expect(r.botCheck, legit).toBe(false);
        expect(r.primaryCluster, legit).toBe(c.primary);
      }
    });
});

describe("structural locality (A.3)", () => {
  it("street-only/reversed every town", () => {
    for (const town of Object.keys(MALTA_TOWNS)) {
      for (const streetOnly of [
        `Triq ${town}`, `${town} Terrace`, `Terrace ${town}`,
        `${town} Street`, `12 ${town} Terrace`,
      ]) {
        expect(structuredAddressLocalities(streetOnly), streetOnly)
          .toEqual([]);
        expect(straightLocationSuggestion(streetOnly), streetOnly)
          .toBeUndefined();
        expect(localitiesIn(streetOnly), streetOnly).toEqual([]);
      }
      for (const [address, expected] of [
        [`Qormi, Triq ${town}`, "Qormi"],
        [`Triq ${town}, Qormi`, "Qormi"],
        [`Triq ${town} Qormi`, "Qormi"],
        [`Qormi Triq ${town}`, "Qormi"],
        [`${town} Terrace Qormi`, "Qormi"],
        [`Qormi ${town} Terrace`, "Qormi"],
        [`Flat 2, 12 ${town} Terrace, Qormi`, "Qormi"],
        [`12 ${town} Terrace Qormi`, "Qormi"],
      ] as const) {
        expect(structuredAddressLocalities(address), address)
          .toEqual([expected]);
        expect(straightLocationSuggestion(address), address)
          .toBe(`${expected}, Malta`);
        expect(localitiesIn(address), address).toEqual(["qormi"]);
      }
    }
  });

  it("Maltese article street forms", () => {
    for (const street of [
      "Triq is-Swieqi", "Triq iz-Zejtun", "Triq ir-Rabat",
      "Triq il-Paola", "Triq tas-Sliema", "Triq tal-Pieta",
      "Triq Haz-Zabbar", "Triq Hal Luqa", "Triq l-Iklin",
    ]) {
      expect(structuredAddressLocalities(street), street).toEqual([]);
      expect(localitiesIn(street), street).toEqual([]);
      expect(structuredAddressLocalities(`${street}, Qormi`), street)
        .toEqual(["Qormi"]);
      expect(structuredAddressLocalities(`Qormi, ${street}`), street)
        .toEqual(["Qormi"]);
      expect(structuredAddressLocalities(`${street} Qormi`), street)
        .toEqual(["Qormi"]);
    }
    expect(localitiesIn("Qormi Hamrun Terrace")).toEqual(["qormi"]);
    expect(localitiesIn("Mosta Sliema")).toEqual(["mosta", "sliema"]);
  });

  it("Paola casing parity every surface", () => {
    for (const geo of ["paola, malta", "PAOLA, MALTA", "Paola, Malta",
      "rahal gdid", "Rahal Gdid", "RAHAL GDID"]) {
      expect(normalizeTownName(geo), geo)
        .toBe(geo.toLowerCase().includes("malta")
          ? "Paola, Malta" : "Paola");
      expect(straightLocationSuggestion(geo), geo)
        .toBe("Paola, Malta");
      expect(localitiesIn(geo), geo).toEqual(["paola"]);
    }
    expect(normalizeTownName("mosta")).toBe("Mosta");
    expect(normalizeTownName("MOSTA, MALTA")).toBe("Mosta, Malta");
    for (const placesTown of ["paola", "PAOLA", "Paola"]) {
      const r = resolveTerminology({
        sector: "clinics", identity: "Pearl Dental Clinic",
        brandName: "Pearl Dental Clinic", placesTown,
        evidence: "dental implants and orthodontics",
      });
      expect(r.town?.canonical, placesTown).toBe("Paola");
    }
    const queue = residualQueueFromFields([
      { fieldKey: "identity.sector-pack-id", value: "clinics",
        state: "confirmed" },
      { fieldKey: "identity.name", value: "Pearl Dental Clinic",
        state: "inferred" },
      { fieldKey: "identity.geography", value: "paola, malta",
        state: "inferred" },
      { fieldKey: "identity.address",
        value: "12 Triq il-Kbira, PAOLA", state: "inferred" },
    ], "clinics", "2026-12-23", { brandName: "Pearl Dental Clinic" });
    expect(queue.all.find((q) => q.slot === "location")?.options)
      .toEqual(["Paola, Malta"]);
  });
});

describe("malformed Places structured values (A.4)", () => {
  const field = (value: string, evidenceQuote?: string): WiringField => ({
    fieldKey: "identity.places-fallback", value, state: "inferred",
    ...(evidenceQuote ? { evidenceQuote } : {}),
  });
  it("valid grammar grants, casing canonicalises", () => {
    for (const [value, quote] of [
      ["suggested|live|attempted|Mosta|95", undefined],
      ["suggested|live|attempted|mosta|95", undefined],
      ["suggested|live|attempted|MOSTA|80", undefined],
      ["suggested|mock-shadow|attempted|Mosta|95",
        "Powered by Google (mock/shadow fixture, not live data) · match 95/100 · town Mosta · slot placesReceipt · Suggested — owner must confirm."],
      ["suggested|live|attempted|St Julian's|88|37/900|5/no-daily-cap|contact-missing|name:Pearl Dental Clinic",
        "Powered by Google · match 88/100 · town St Julian's · slot placesReceipt · Suggested — owner must confirm."],
    ] as const) {
      expect(placesTownOptions([field(value, quote)]).options, value)
        .toEqual([value.includes("Julian")
          ? "St Julian's, Malta" : "Mosta, Malta"]);
    }
    expect(placesTownOptions([field(
      "suggested|live|attempted|Mosta|95")]).receipt)
      .toContain("match 95/100");
  });

  it("malformed value segments grant nothing", () => {
    for (const value of [
      "suggested|live|attempted|Mosta|999",
      "suggested|live|attempted|Mosta|101",
      "suggested|live|attempted|Mosta|-5",
      "suggested|live|attempted|Mosta|95.5",
      "suggested|live|attempted|Mosta|abc",
      "suggested|live|attempted|Mosta|95abc",
      "suggested|live|attempted|Mosta|",
      "suggested|live|attempted|Wibble|95",
      "suggested|live|attempted|Mosta123|95",
      "suggested|live|attempted|Triq il-Mosta|95",
      "suggested|live|attempted|Mosta Wibble|95",
      "suggested|live|attempted|Mosta, Malta|95",
      "suggested|live|attempted| Mosta|95",
      "no-match|live|attempted|Mosta|95",
      "branch-pick|live|attempted|Mosta|95",
      "cap-exceeded|live|attempted|Mosta|95",
      "disabled|disabled|attempted|Mosta|95",
      "api-error|disabled|attempted|Mosta|95",
      "suggested|disabled|attempted|Mosta|95",
      "matched|places|attempted|Mosta|95",
      "suggested|places|attempted|Mosta|95",
      "suggested|live|true|Mosta|95",
      "suggested|live|attempted|Mosta|95|extra",
      "suggested|live|attempted|Mosta|95|9999/900",
      "suggested|live|attempted|Mosta|95|37/900|5/32|bogus-reason",
      "suggested|live|attempted|Mosta|95||||name:",
      "suggested|live|attempted|Mosta|95|name:Pearl",
      "suggested|live|attempted|Mosta|95|||||extra",
      "suggested|live",
      "",
    ]) {
      expect(parsePlacesFallbackField(field(value)), value)
        .toBeUndefined();
      expect(placesTownOptions([field(value)]).options, value)
        .toEqual([]);
    }
  });

  it("malformed/disagreeing receipt grants nothing", () => {
    const value = "suggested|live|attempted|Mosta|95";
    for (const quote of [
      "Powered by Google · town Sliema · match 95/100 · slot placesReceipt",
      "Powered by Google · town Mosta · match 99/100 · slot placesReceipt",
      "Powered by Google · town Mosta · match 999/100 · slot placesReceipt",
      "Powered by Google · town Mosta · match abc/100 · slot placesReceipt",
      "town Mosta · match 95/100 · slot placesReceipt",
      "Powered by Google (mock/shadow fixture, not live data) · town Mosta · match 95/100 · slot placesReceipt",
      "Powered by Google · town Mosta · match 95/100 · slot location",
      "Powered by Google · slot placesReceipt",
      "Google Places receipt town: Mosta match 95",
    ]) {
      expect(placesTownOptions([field(value, quote)]).options, quote)
        .toEqual([]);
    }
    // Mock mode without the mock label is receipt forgery.
    expect(placesTownOptions([field(
      "suggested|mock-shadow|attempted|Mosta|95",
      "Powered by Google · town Mosta · match 95/100 · slot placesReceipt",
    )]).options).toEqual([]);
  });

  it("branch options validated; queue residual on malformed", () => {
    const branch = (value: string, evidenceQuote?: string): WiringField => ({
      fieldKey: "identity.branch-options", value, state: "inferred",
      ...(evidenceQuote ? { evidenceQuote } : {}),
    });
    expect(placesTownOptions([branch("Mosta, Malta | Sliema, Malta")])
      .options).toEqual(["Mosta, Malta", "Sliema, Malta"]);
    expect(placesTownOptions([branch("12 Triq il-Kbira, Paola")])
      .options).toEqual(["Paola, Malta"]);
    for (const value of [
      "Wibble", "Wibble | Mosta, Malta", "Mosta123", "Triq il-Mosta",
      "Mosta, Wibble", "95", "Mosta|999",
    ]) {
      const options = placesTownOptions([branch(value)]).options;
      expect(options, value).not.toContain("Wibble, Malta");
      if (value === "Wibble" || value === "Mosta123"
        || value === "Triq il-Mosta" || value === "95")
        expect(options, value).toEqual([]);
    }
    expect(placesTownOptions([branch("Mosta, Malta",
      "Powered by Google · branch options: X (match 999/100) · slot branch")])
      .options).toEqual([]);
    // Malformed Places value: named town residual, no option.
    const queue = residualQueueFromFields([
      { fieldKey: "identity.sector-pack-id", value: "clinics",
        state: "confirmed" },
      { fieldKey: "identity.name", value: "Pearl Dental Clinic",
        state: "inferred" },
      field("suggested|live|attempted|Mosta|999"),
    ], "clinics", "2026-12-23", { brandName: "Pearl Dental Clinic" });
    const location = queue.all.find((q) => q.slot === "location");
    expect(location?.options).toEqual([]);
    expect(location?.state).toBe("open");
    // Malformed value neither conflicts nor allowlists.
    expect(conflictingTown([
      { fieldKey: "identity.geography", value: "Birkirkara, Malta",
        state: "inferred" },
      field("suggested|live|attempted|Balzan|999"),
    ], "Birkirkara, Malta")).toBe(false);
    expect(identityNameAllowlist([
      field("suggested|live|attempted|Mosta|999||||name:Pearl Dental Clinic"),
    ], "Pearl")).not.toContain("Mosta");
  });
});

describe("salon dynamic hint pack data (A.5)", () => {
  it("lash/brow/nail-art/waxing load only the salons pack", () => {
    for (const term of [
      "lash extensions", "eyelash extensions", "lash lift",
      "lash tint", "lashes", "brow lamination", "brow shaping",
      "brow tint", "brow waxing", "microblading", "threading",
      "nail art", "gel nail art", "acrylic nails",
      "nail extensions", "waxing", "lash and brow",
    ]) {
      expect(detectSectorHint(term), term)
        .toBe("salons-spas-fitness");
      resetTerminologyPackLoadCounts();
      const r = resolveTerminology({ identity: "Zorblax", evidence: term });
      expect(r.loadedPack, term).toBe("salons-spas-fitness");
      expect(Object.keys(terminologyPackLoadCounts()), term)
        .toEqual(["salons-spas-fitness"]);
      expect(r.primaryCluster, term).toBe("hair-beauty");
      expect(r.concepts.length, term).toBeGreaterThan(0);
      expect(straightSectorPack("Zorblax", term), term)
        .toBe("salons-spas");
      expect(specificServiceNames(term, "salons-spas", "Zorblax"),
        term).toEqual([term]);
      expect(primaryOfferCluster("salons-spas", term, "Zorblax"),
        term).toBeDefined();
    }
  });
});
