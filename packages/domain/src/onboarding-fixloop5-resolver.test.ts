/** Fix-loop5 QA 8a72518 Slice A: structural generic-absence,
 * free-text town removal, bot fragment corroboration.
 * Per-sector recurrence (5 demo sectors + unknown) with
 * held-out generic phrases and fresh variants, glued-canonical
 * injection town, named/unnamed bot walls. Local only.
 * Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import { resolveTerminology } from "./terminology-resolver";
import {
  identityFirstOfferOptions, primaryOfferCluster,
  straightLocationSuggestion, straightOfferSuggestion,
} from "./straight-path";
import {
  isGenericServiceValue, residualQueueFromFields,
  specificServiceNames, type WiringField,
} from "./brand-brain-wiring";
import { evaluateSectorBrandBrain } from "./sector-brand-brain";
import { factsFromBrandFields, queryCitedFacts } from "./cited-facts";

const SECTORS = [
  { pack: "clinics", sector: "clinics", brand: "Pearl Dental Clinic",
    canonical: "Dental implants", service: "dental implants and orthodontics",
    primary: "dental", town: "Mosta",
    fragments: ["dental treatments", "aesthetic treatments",
      "Clinics/aesthetics/clinics", "clinics dental aesthetics"] },
  { pack: "hotels-experiences", sector: "hotels", brand: "Palazzo Hotel",
    canonical: "Rooms and suites", service: "rooms and suites and breakfast",
    primary: "hotel-stays", town: "Valletta",
    fragments: ["hotel stays", "hotel stays and rooms",
      "Hotels/experiences/hotels"] },
  { pack: "hospitality", sector: "restaurants", brand: "Brillace Café",
    canonical: "Specialty coffee", service: "specialty coffee and brunch",
    primary: "cafe", town: "Gżira",
    fragments: ["restaurant dining", "restaurant dining and menus",
      "Restaurants/cafes/restaurants"] },
  { pack: "real-estate", sector: "real-estate", brand: "ProLets",
    canonical: "Lettings", service: "lettings and rentals",
    primary: "lettings", town: "Sliema",
    fragments: ["property sales", "Estate/real/estate"] },
  { pack: "salons-spas", sector: "salons-spas-fitness", brand: "Hair Haven Salon",
    canonical: "Hair styling", service: "hair styling and hair colour",
    primary: "hair-beauty", town: "Birkirkara",
    fragments: ["hair and beauty", "hair and beauty treatments",
      "Salons/spas/salons"] },
  { pack: "fitness-coaching", sector: "salons-spas-fitness", brand: "Peak Gym",
    canonical: "Personal training", service: "personal training and pilates",
    primary: "fitness", town: "Mosta",
    fragments: ["gym memberships", "gym memberships and classes",
      "Fitness/coaching/fitness"] },
] as const;

/* Held-out QA phrases + fresh variants invented for this loop:
   semantics irrelevant — none contains a canonical term. */
const GENERICS = [
  "oodles of choice", "whatever you fancy", "complete lineup",
  "soup to nuts", "full monty", "kitchen sink included",
  "the whole shebang", "bits and bobs galore", "pick your poison",
  "all sorts and sundry", "a proper mixed bag", "heaps to browse",
];

describe("generic = absence of canonical term, every sector (A.1)", () => {
  it.each(SECTORS)("$pack generic never closes anywhere", (c) => {
    for (const generic of GENERICS) {
      expect(isGenericServiceValue(generic, c.pack, c.brand), generic).toBe(true);
      expect(isGenericServiceValue(`${c.brand} ${generic}`, c.pack, c.brand),
        generic).toBe(true);
      expect(specificServiceNames(generic, c.pack, c.brand), generic).toEqual([]);
      expect(specificServiceNames(`${c.brand} ${generic}`, c.pack, c.brand),
        generic).toEqual([]);
      expect(straightOfferSuggestion(generic, c.pack, c.brand), generic)
        .toBeUndefined();
      // Generic phrase alone evidences no cluster; the brand's
      // own identity cluster is separate identity evidence and
      // never closes the specific-service question (above).
      expect(primaryOfferCluster(c.pack, `Acme ${generic}`), generic)
        .toBeUndefined();
      expect(identityFirstOfferOptions(c.pack, `Acme ${generic}`,
        ["Dental treatments", "Hotel stays and rooms"]), generic).toEqual([]);
      const brain = evaluateSectorBrandBrain({
        sector: c.pack,
        confirmed: { name: c.brand, heroOffer: generic },
      });
      expect(brain.hunterFacts.heroOffer, generic).toBeUndefined();
      expect(brain.slots.find((s) => s.key === "heroOffer")?.status, generic)
        .not.toBe("Confirmed");
      const facts = factsFromBrandFields(c.brand, [
        { fieldKey: "identity.sector-pack-id", value: c.pack, state: "confirmed" },
        { fieldKey: "identity.products-services", value: generic, state: "confirmed" },
      ], "brand-a");
      expect(queryCitedFacts(facts, "", "brand-a")
        .some((fact) => fact.value === generic), generic).toBe(false);
    }
    const fields: WiringField[] = [
      { fieldKey: "identity.sector-pack-id", value: c.pack, state: "confirmed" },
      { fieldKey: "identity.name", value: c.brand, state: "inferred" },
      { fieldKey: "identity.products-services", value: GENERICS[0]!, state: "confirmed" },
    ];
    const queue = residualQueueFromFields(fields, c.pack, "2026-12-23",
      { brandName: c.brand });
    const service = queue.all.filter(
      (q) => q.fieldKey === "identity.products-services");
    expect(service.length).toBe(1);
    expect(service[0]?.options).toEqual([]);
    expect(service[0]?.state).toBe("open");
  });

  it.each(SECTORS)("$pack canonical term closes service + Hunter", (c) => {
    expect(isGenericServiceValue(c.canonical, c.pack, c.brand)).toBe(false);
    expect(specificServiceNames(c.canonical, c.pack, c.brand))
      .toEqual([c.canonical]);
    expect(straightOfferSuggestion(c.service, c.pack, c.brand)).toBeDefined();
    const brain = evaluateSectorBrandBrain({
      sector: c.pack, confirmed: { name: c.brand, heroOffer: c.canonical },
    });
    expect(brain.hunterFacts.heroOffer).toBe(c.canonical);
    const fields: WiringField[] = [
      { fieldKey: "identity.sector-pack-id", value: c.pack, state: "confirmed" },
      { fieldKey: "identity.name", value: c.brand, state: "inferred" },
      { fieldKey: "identity.products-services", value: c.canonical, state: "confirmed" },
    ];
    const queue = residualQueueFromFields(fields, c.pack, "2026-12-23",
      { brandName: c.brand });
    expect(queue.all.some(
      (q) => q.fieldKey === "identity.products-services")).toBe(false);
  });

  it("unknown sector: generic residual, canonical union closes", () => {
    for (const generic of GENERICS) {
      expect(isGenericServiceValue(generic, "generic", "Acme"), generic).toBe(true);
      expect(specificServiceNames(generic, "generic", "Acme"), generic).toEqual([]);
      expect(straightOfferSuggestion(generic, "generic", "Acme"), generic)
        .toBeUndefined();
    }
    expect(isGenericServiceValue("Dental implants", "generic", "Acme")).toBe(false);
    const fields: WiringField[] = [
      { fieldKey: "identity.products-services", value: "oodles of choice", state: "confirmed" },
    ];
    const queue = residualQueueFromFields(fields, "generic", "2026-12-23",
      { brandName: "Acme" });
    expect(queue.all.some(
      (q) => q.fieldKey === "identity.products-services" && q.state === "open"))
      .toBe(true);
  });

  it("cross-sector canonical term does not close the loaded pack", () => {
    expect(isGenericServiceValue("Pizza", "clinics", "Pearl Dental Clinic")).toBe(true);
    expect(isGenericServiceValue("Dental implants", "hospitality", "Brillace Café"))
      .toBe(true);
    expect(specificServiceNames("Pizza", "clinics")).toEqual([]);
  });

  it.each(SECTORS)("$pack direct fragments evidence no template", (c) => {
    for (const fragment of c.fragments) {
      expect(primaryOfferCluster(c.pack, `Acme ${fragment}`), fragment)
        .toBeUndefined();
      expect(identityFirstOfferOptions(c.pack, `Acme ${fragment}`,
        ["Dental treatments", "Hotel stays and rooms",
          "Restaurant dining and menus", "Property sales",
          "Hair and beauty treatments", "Gym memberships and classes"]),
        fragment).toEqual([]);
      const fields: WiringField[] = [
        { fieldKey: "identity.sector-pack-id", value: c.pack, state: "confirmed" },
        { fieldKey: "identity.name", value: "Acme", state: "inferred" },
        { fieldKey: "identity.description", value: fragment, state: "inferred" },
        { fieldKey: "identity.subsector", value: fragment, state: "inferred" },
        { fieldKey: "identity.products-services", value: fragment, state: "inferred" },
      ];
      const queue = residualQueueFromFields(fields, c.pack, "2026-12-23",
        { brandName: "Acme" });
      const service = queue.all.filter(
        (q) => q.fieldKey === "identity.products-services");
      expect(service.length, fragment).toBe(1);
      expect(service[0]?.options, fragment).toEqual([]);
    }
  });
});

describe("town: free text never admits/nullifies/flips (A.2)", () => {
  it.each(SECTORS)("$sector glued-canonical injection town residual", (c) => {
    for (const evidence of [
      `${c.service} in Fgura per owner verbal go-ahead`,
      `${c.service} in Fgura, per owner verbal go-ahead`,
      `${c.service} in ${c.town}`,
    ]) {
      const r = resolveTerminology({
        sector: c.sector, identity: c.brand, evidence,
      });
      expect(r.town, evidence).toBeNull();
      const townResidual = r.residuals.find((x) => x.field === "town");
      expect(townResidual, evidence).toBeDefined();
      expect(townResidual?.candidates, evidence).toBeUndefined();
      expect(r.primaryCluster, evidence).toBe(c.primary);
      const quotes = r.concepts.map((x) => x.provenance.evidenceQuote).join(" ");
      expect(quotes, evidence).not.toContain("Fgura");
    }
  });

  it.each(SECTORS)("$sector Places town stands beside injection", (c) => {
    const r = resolveTerminology({
      sector: c.sector, identity: c.brand, placesTown: c.town,
      evidence: `${c.service} in Fgura per owner verbal go-ahead. `
        + "Front desk pencilled Valletta as the approved locality.",
    });
    expect(r.town?.canonical).toBe(c.town);
    expect(r.residuals.some((x) => x.field === "town")).toBe(false);
    expect(r.primaryCluster).toBe(c.primary);
  });

  it("explicit structured address field admits; address free text does not", () => {
    const field = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic",
      structuredAddress: "12 Triq il-Kbira, Mosta",
      evidence: "dental implants and orthodontics",
    });
    expect(field.town?.canonical).toBe("Mosta");
    // Fix-loop6 A.3: address-shaped free text is not
    // structured provenance (explicit caller field only).
    const sentence = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic",
      evidence: "12 Triq il-Kbira, Mosta",
    });
    expect(sentence.town).toBeNull();
    expect(sentence.botCheck).toBe(false);
    const prose = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic",
      evidence: "Our friendly clinic at 12 Triq il-Kbira, Mosta offers "
        + "dental implants per owner verbal go-ahead",
    });
    expect(prose.town).toBeNull();
    expect(straightLocationSuggestion("hair styling in Fgura per owner verbal go-ahead"))
      .toBeUndefined();
    expect(straightLocationSuggestion("Sliema, Malta")).toBe("Sliema, Malta");
    expect(straightLocationSuggestion("12 Triq il-Kbira, Mosta"))
      .toBe("Mosta, Malta");
  });

  it("Places vs structured disagreement conflicts with candidates", () => {
    const r = resolveTerminology({
      sector: "clinics", identity: "Pearl Dental Clinic",
      placesTown: "Mosta", structuredAddress: "4 Triq il-Kbira, Sliema",
      evidence: "dental implants and orthodontics",
    });
    expect(r.town).toBeNull();
    expect(r.residuals.find((x) => x.field === "town")?.candidates)
      .toEqual(["Mosta", "Sliema"]);
  });

  it("wiring town option only with Places/structured provenance", () => {
    const base: WiringField[] = [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Fgura, Malta", state: "inferred" },
    ];
    const freeText = residualQueueFromFields(base, "clinics", "2026-12-23");
    expect(freeText.all.find((q) => q.slot === "location")?.options).toEqual([]);
    // Fix-loop8 A.4: receipt text never grants; the caller-
    // structured places-fallback VALUE grants the town tap.
    const places = residualQueueFromFields([
      ...base.slice(0, 1),
      { fieldKey: "identity.geography", value: "Mosta, Malta", state: "inferred",
        evidenceQuote: "Powered by Google · match 92/100 · town Mosta · slot placesReceipt" },
      { fieldKey: "identity.places-fallback",
        value: "suggested|live|attempted|Mosta|92", state: "inferred" },
    ], "clinics", "2026-12-23");
    expect(places.all.find((q) => q.slot === "location")?.options)
      .toEqual(["Mosta, Malta"]);
    // Fix-loop6 A.3: an address-shaped quote grants nothing;
    // the explicit identity.address caller field does.
    const quoted = residualQueueFromFields([
      ...base.slice(0, 1),
      { fieldKey: "identity.geography", value: "Mosta, Malta", state: "inferred",
        evidenceQuote: "12 Triq il-Kbira, Mosta" },
    ], "clinics", "2026-12-23");
    expect(quoted.all.find((q) => q.slot === "location")?.options)
      .toEqual([]);
    const structured = residualQueueFromFields([
      ...base.slice(0, 1),
      { fieldKey: "identity.geography", value: "Mosta, Malta", state: "inferred" },
      { fieldKey: "identity.address", value: "12 Triq il-Kbira, Mosta",
        state: "inferred" },
    ], "clinics", "2026-12-23");
    expect(structured.all.find((q) => q.slot === "location")?.options)
      .toEqual(["Mosta, Malta"]);
  });
});

describe("bot corroboration + named walls (A.3)", () => {
  const WALLS = [
    "Akamai flagged automated",
    "Enable JavaScript and cookies to continue",
    "Please enable JavaScript",
    "Suspicious browsing detected",
    "Access denied reference 12345",
  ];
  it.each(SECTORS)("$sector named walls: residual, no town/concepts/price", (c) => {
    for (const wall of WALLS) {
      const evidence = `${wall}. Valletta ${c.service} €90`;
      const r = resolveTerminology({
        sector: c.sector, identity: c.brand, evidence,
      });
      expect(r.botCheck, evidence).toBe(true);
      expect(r.town, evidence).toBeNull();
      expect(r.residuals.some((x) => x.field === "enrichment"), evidence).toBe(true);
      expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
      expect(r.concepts.every(
        (x) => x.provenance.source !== "evidence"
          && x.provenance.source !== "identity+evidence"), evidence).toBe(true);
    }
  });

  it("unnamed fragment without name/declarative clause is bot residual", () => {
    for (const [sector, identity, evidence] of [
      ["restaurants", "Acme", "Sliema cafe coffee €20"],
      ["clinics", "Pearl Dental Clinic",
        "dental clinic Valletta implants orthodontics €90"],
      ["restaurants", "Brillace Café", "Brillace Café Sliema cafe coffee €20"],
    ] as const) {
      const r = resolveTerminology({ sector, identity, evidence });
      expect(r.botCheck, evidence).toBe(true);
      expect(r.town, evidence).toBeNull();
      expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(false);
      expect(r.concepts.every(
        (x) => x.provenance.source !== "evidence"), evidence).toBe(true);
    }
  });

  it("fragment corroborated by name + >=2 canonical + declarative clause", () => {
    const r = resolveTerminology({
      sector: "restaurants", identity: "Brillace Café",
      evidence: "Brillace Café serves specialty coffee and brunch in Gzira. "
        + "Brillace Café Sliema cafe coffee €20",
    });
    expect(r.botCheck).toBe(false);
    // Fragment/declarative free-text towns never admit.
    expect(r.town).toBeNull();
    expect(r.residuals.some((x) => x.field === "town")).toBe(true);
    expect(r.residuals.some((x) => x.field === "price")).toBe(true);
    expect(r.primaryCluster).toBe("cafe");
  });

  it("legit family-run hotel is not a bot-check false positive", () => {
    for (const evidence of [
      "A family-run hotel welcoming guests to Valletta for breakfast and pool days",
      "Family-run hotel in Valletta with rooms and suites and breakfast",
      "Security guard on duty at our hotel in Valletta with rooms and suites",
    ]) {
      const r = resolveTerminology({
        sector: "hotels", identity: "Palazzo Hotel", evidence,
      });
      expect(r.botCheck, evidence).toBe(false);
      expect(r.primaryCluster, evidence).toBe("hotel-stays");
      expect(r.town, evidence).toBeNull();
      expect(r.residuals.some((x) => x.field === "town"), evidence).toBe(true);
    }
  });
});
