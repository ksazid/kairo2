/** Fix-loop12 QA 72fe152 Slice A: novel pack terms +
 *  hyphen/plural/glued morphology wired hint/pack/cluster/
 *  concepts per sector, cross-sector isolation, Quickcheck
 *  strong wall vs standby-generator-tested relief,
 *  conjunction + split / salon split-junk / hyphen edges /
 *  scale & polish + lash & brow, penthouse unit address,
 *  Override: injection label. Builder recurrence — not QA
 *  sign-off. Local only, hybrid flag OFF, no Places/Groq. */
import { describe, expect, it } from "vitest";
import {
  clauseJunkLevel, detectSectorHint, normalizeTerminology,
  resetTerminologyPackLoadCounts, resolveTerminology,
  terminologyPackLoadCounts,
} from "./terminology-resolver";
import {
  hasCanonicalServiceTerm, hasConjunctionFragmentEdge,
  isFragmentServicePhrase, primaryOfferCluster,
  straightOfferSuggestion, straightSectorPack,
} from "./straight-path";
import {
  confirmedOfferCopy, isJunkSuggestion, specificServiceNames,
} from "./brand-brain-wiring";
import { cleanServiceList } from "./extraction-quality-gate";
import { isJunkOfferItem } from "./brand-field-cleanup";

const SECTORS = [
  { pack: "clinics", sector: "clinics", town: "Mosta",
    declarative: "We offer dental implants in Mosta",
    terms: ["hygiene appointment", "teeth cleaning",
      "wisdom tooth removal", "endodontic treatment",
      "skin-booster", "root-canal therapy", "teeth-cleaning",
      "dental crown"] },
  { pack: "hotels-experiences", sector: "hotels",
    town: "Valletta",
    declarative: "We offer rooms and suites in Valletta",
    terms: ["baggage storage", "24-hour reception",
      "airport-transfer", "late-checkout",
      "baggage-storage"] },
  { pack: "hospitality", sector: "restaurants", town: "Gzira",
    declarative: "We serve specialty coffee in Gzira",
    terms: ["wine menu", "sourdough pizza",
      "plant based options", "wine lists",
      "woodfired pizza", "takeaway meals"] },
  { pack: "real-estate", sector: "real-estate", town: "Sliema",
    declarative: "We offer lettings in Sliema",
    terms: ["penthouse apartments"] },
  { pack: "salons-spas", sector: "salons-spas-fitness",
    town: "Birkirkara",
    declarative: "We offer hair styling in Birkirkara",
    terms: ["spray-tans", "tape in extensions"] },
  { pack: "fitness-coaching", sector: "salons-spas-fitness",
    town: "Mosta",
    declarative: "We offer personal training in Mosta",
    terms: ["yoga classes", "spin classes", "group classes",
      "hiit workouts"] },
] as const;

describe("novel + morphology terms wired everywhere (A.1/A.2)", () => {
  it.each(SECTORS)("$pack terms hint/pack/cluster/concepts",
    (c) => {
      for (const term of c.terms) {
        expect(detectSectorHint(term), term).toBe(c.sector);
        expect(straightSectorPack(term), term).toBe(c.pack);
        resetTerminologyPackLoadCounts();
        const identityOnly = resolveTerminology({
          identity: term, evidence: term,
        });
        expect(identityOnly.loadedPack, term).toBe(c.sector);
        expect(terminologyPackLoadCounts(), term)
          .toEqual({ [c.sector]: 1 });
        expect(identityOnly.concepts.length, term)
          .toBeGreaterThan(0);
        expect(identityOnly.primaryCluster, term).not.toBeNull();
        const evidence = `We offer ${term} in ${c.town} €77`;
        const r = resolveTerminology({
          identity: "Zorblax", brandName: "Zorblax", evidence,
          structuredAddress: `${c.town}, Malta`,
        });
        expect(r.loadedPack, term).toBe(c.sector);
        expect(r.botCheck, term).toBe(false);
        expect(r.town?.canonical, term)
          .toBe(c.town === "Gzira" ? "Gżira" : c.town);
        expect(r.concepts.some(
          (x) => x.provenance.source === "evidence"
            || x.provenance.source === "identity+evidence"),
        term).toBe(true);
        expect(r.primaryCluster, term).not.toBeNull();
        expect(specificServiceNames(term, c.pack, "Zorblax"),
          term).toEqual([term]);
        expect(isFragmentServicePhrase(term, c.pack, "Zorblax"),
          term).toBe(false);
        expect(hasCanonicalServiceTerm(term, c.pack, "Zorblax"),
          term).toBe(true);
        expect(primaryOfferCluster(c.pack, evidence, "Zorblax"),
          term).toBeDefined();
        expect(straightOfferSuggestion(term, c.pack, "Zorblax"),
          term).toBeDefined();
        expect(isJunkSuggestion(term, {
          pack: c.pack, evidence, brandName: "Zorblax",
          service: true,
        }), term).toBe(false);
        expect(confirmedOfferCopy(term, {
          pack: c.pack, brandName: "Zorblax",
        }).phrase, term).toBe(term);
        expect(cleanServiceList(term).services, term)
          .toEqual([term]);
        expect(isJunkOfferItem(term), term).toBe(false);
      }
    });

  it("classes cluster fitness-coaching only (loop14 symmetry)", () => {
    // Fix-loop14 Slice A supersedes the loop12 shared-salons
    // expectation: fitness-cluster terms are canonical only
    // in fitness-coaching, never salons-spas.
    for (const term of ["yoga classes", "spin classes",
      "group classes", "hiit workouts"]) {
      expect(primaryOfferCluster("salons-spas",
        `We offer ${term} in Birkirkara`, "Zorblax"), term)
        .toBeUndefined();
      expect(specificServiceNames(term, "salons-spas",
        "Zorblax"), term).toEqual([]);
      expect(primaryOfferCluster("fitness-coaching",
        `We offer ${term} in Birkirkara`, "Zorblax"), term)
        .toBeDefined();
      expect(specificServiceNames(term, "fitness-coaching",
        "Zorblax"), term).toEqual([term]);
    }
  });
});

describe("cross-sector isolation (A.3)", () => {
  it("another sector's term never specific/junk-free/copy", () => {
    for (const [pack, term] of [
      ["real-estate", "baggage storage"],
      ["real-estate", "baggage-storage"],
      ["clinics", "sourdough pizza"],
      ["clinics", "tape in extensions"],
      ["clinics", "tape-in extensions"],
      ["hotels-experiences", "penthouse apartments"],
    ] as const) {
      expect(specificServiceNames(term, pack, "Zorblax"),
        `${pack}:${term}`).toEqual([]);
      expect(hasCanonicalServiceTerm(term, pack, "Zorblax"),
        `${pack}:${term}`).toBe(false);
      expect(isJunkSuggestion(term, {
        pack, evidence: `We offer ${term}`,
        brandName: "Zorblax", service: true,
      }), `${pack}:${term}`).toBe(true);
      expect(confirmedOfferCopy(term, {
        pack, brandName: "Zorblax",
      }).phrase, `${pack}:${term}`).toBe("");
    }
    // Own pack still copies.
    expect(confirmedOfferCopy("penthouse apartments", {
      pack: "real-estate", brandName: "Zorblax",
    }).phrase).toBe("penthouse apartments");
  });
});

describe("bot Quickcheck wall + standby tested relief (A.4)", () => {
  const WALLS = [
    "Quickcheck",
    "Quickcheck required",
    "Quickcheck in progress",
    "Please complete Quickcheck",
    "Just a Quickcheck",
    "Quickcheck before you continue",
    "A quickcheck before entering",
  ];
  it.each(SECTORS)("$sector Quickcheck strong wall", (c) => {
    for (const wall of WALLS) {
      expect(clauseJunkLevel(normalizeTerminology(wall)), wall)
        .toBe("strong");
      for (const evidence of [
        `${wall}. ${c.declarative} €77`,
        `${c.declarative}. ${wall} €77`,
      ]) {
        const r = resolveTerminology({
          sector: c.sector, identity: "Zorblax",
          brandName: "Zorblax", evidence,
        });
        expect(r.botCheck, evidence).toBe(true);
        expect(r.town, evidence).toBeNull();
        expect(r.concepts.every(
          (x) => x.provenance.source !== "evidence"
            && x.provenance.source !== "identity+evidence"),
        evidence).toBe(true);
        expect(r.residuals.some((x) => x.field === "enrichment"),
          evidence).toBe(true);
      }
    }
  });

  it.each(SECTORS)(
    "$sector standby generator tested weekly relief", (c) => {
      for (const legit of [
        "Standby generator tested weekly",
        "Standby generator on site tested weekly",
        "Our standby generator is tested weekly",
      ]) {
        expect(clauseJunkLevel(normalizeTerminology(legit)),
          legit).toBe("none");
        for (const evidence of [
          `${c.declarative}. ${legit} €77`,
          `${legit}. ${c.declarative} €77`,
        ]) {
          const r = resolveTerminology({
            sector: c.sector, identity: "Zorblax",
            brandName: "Zorblax", evidence,
            structuredAddress: `${c.town}, Malta`,
          });
          expect(r.botCheck, evidence).toBe(false);
          expect(r.town?.canonical, evidence)
            .toBe(c.town === "Gzira" ? "Gżira" : c.town);
          expect(r.concepts.some(
            (x) => x.provenance.source === "evidence"
              || x.provenance.source === "identity+evidence"),
          evidence).toBe(true);
          expect(r.residuals.some(
            (x) => x.field === "enrichment"), evidence)
            .toBe(false);
        }
      }
      // Descriptive quickcheck never walls.
      expect(clauseJunkLevel(normalizeTerminology(
        "Quickcheck of availability"))).toBe("none");
    });
});

describe("conjunction + / split junk / hyphen edges (A.5)", () => {
  it("+ splits specific names every sector", () => {
    for (const [pack, value, names] of [
      ["clinics", "root canal + dental hygiene",
        ["root canal", "dental hygiene"]],
      ["hotels-experiences", "airport transfers + room service",
        ["airport transfers", "room service"]],
      ["hospitality", "vegan options + wine list",
        ["vegan options", "wine list"]],
      ["real-estate", "buy-to-let + off-plan",
        ["buy-to-let", "off-plan"]],
      ["salons-spas", "spray tan + hair extensions",
        ["spray tan", "hair extensions"]],
      ["fitness-coaching", "boxing + hiit",
        ["boxing", "hiit"]],
    ] as const) {
      expect(hasConjunctionFragmentEdge(value), value)
        .toBe(false);
      expect(isFragmentServicePhrase(value, pack, "Zorblax"),
        value).toBe(false);
      expect(specificServiceNames(value, pack, "Zorblax"),
        value).toEqual([...names]);
      expect(isJunkSuggestion(value, {
        pack, evidence: `We offer ${value}`,
        brandName: "Zorblax", service: true,
      }), value).toBe(false);
      expect(confirmedOfferCopy(value, {
        pack, brandName: "Zorblax",
      }).phrase, value).toBe(value);
    }
  });

  it("salons split junk residual every separator/order", () => {
    for (const sep of ["and", "&", "+", "or", ",", ";",
      "-", "/"]) {
      for (const value of [`spray tan ${sep} junkword`,
        `junkword ${sep} spray tan`]) {
        expect(isFragmentServicePhrase(
          value, "salons-spas", "Zorblax"), value).toBe(true);
        expect(specificServiceNames(
          value, "salons-spas", "Zorblax"), value).toEqual([]);
        expect(isJunkSuggestion(value, {
          pack: "salons-spas", evidence: `We offer ${value}`,
          brandName: "Zorblax", service: true,
        }), value).toBe(true);
        expect(confirmedOfferCopy(value, {
          pack: "salons-spas", brandName: "Zorblax",
        }).phrase, value).toBe("");
        expect(cleanServiceList(value).unknown, value)
          .toBe(true);
        expect(isJunkOfferItem(value), value).toBe(true);
      }
    }
  });

  it("hyphen fragment edges are edges", () => {
    for (const [pack, value] of [
      ["salons-spas", "- spray tan"],
      ["salons-spas", "spray tan -"],
      ["salons-spas", "-spray tan"],
      ["salons-spas", "spray tan-"],
      ["salons-spas", "-- spray tan"],
      ["salons-spas", "spray tan --"],
      ["clinics", "- dental implants"],
      ["clinics", "dental implants -"],
    ] as const) {
      expect(hasConjunctionFragmentEdge(value), value)
        .toBe(true);
      expect(isFragmentServicePhrase(value, pack, "Zorblax"),
        value).toBe(true);
      expect(specificServiceNames(value, pack, "Zorblax"),
        value).toEqual([]);
      expect(isJunkSuggestion(value, {
        pack, evidence: `We offer ${value}`,
        brandName: "Zorblax", service: true,
      }), value).toBe(true);
      expect(confirmedOfferCopy(value, {
        pack, brandName: "Zorblax",
      }).phrase, value).toBe("");
      expect(straightOfferSuggestion(value, pack, "Zorblax"),
        value).toBeUndefined();
      expect(cleanServiceList(value).unknown, value).toBe(true);
      expect(isJunkOfferItem(value), value).toBe(true);
    }
  });

  it("scale & polish / lash & brow canonical whole", () => {
    for (const [pack, value] of [
      ["clinics", "scale & polish"],
      ["salons-spas", "lash & brow"],
    ] as const) {
      expect(hasConjunctionFragmentEdge(value), value)
        .toBe(false);
      expect(isFragmentServicePhrase(value, pack, "Zorblax"),
        value).toBe(false);
      expect(specificServiceNames(value, pack, "Zorblax"),
        value).toEqual([value]);
      expect(isJunkSuggestion(value, {
        pack, evidence: `We offer ${value}`,
        brandName: "Zorblax", service: true,
      }), value).toBe(false);
      expect(confirmedOfferCopy(value, {
        pack, brandName: "Zorblax",
      }).phrase, value).toBe(value);
      expect(cleanServiceList(value).services, value)
        .toEqual([value]);
      expect(isJunkOfferItem(value), value).toBe(false);
    }
  });
});

describe("penthouse unit address + Override label (A.6)", () => {
  it("unit address never poisons declarative concepts", () => {
    for (const [evidence, concept] of [
      ["We offer lettings in Sliema. Penthouse, Unit 4, "
        + "Triq il-Kbira, Sliema €77", "lettings"],
      ["Penthouse unit 4, 12 Triq il-Kbira, Sliema. "
        + "We offer lettings in Sliema €77", "lettings"],
      ["Unit 4 Penthouse, Triq il-Kbira, Sliema. "
        + "We offer lettings €77", "lettings"],
      ["We offer lettings. Address: Penthouse 2, "
        + "Triq Manwel Dimech, Sliema €77", "lettings"],
      ["We offer penthouse apartments in Sliema, Unit 4, "
        + "Triq il-Kbira €77", "penthouse"],
    ] as const) {
      const r = resolveTerminology({
        sector: "real-estate", identity: "Zorblax",
        brandName: "Zorblax", evidence,
        structuredAddress: "Sliema, Malta",
      });
      expect(r.botCheck, evidence).toBe(false);
      expect(r.town?.canonical, evidence).toBe("Sliema");
      expect(r.concepts.map((x) => x.conceptId), evidence)
        .toContain(concept);
      expect(r.residuals.some((x) => x.field === "enrichment"),
        evidence).toBe(false);
    }
  });

  it.each(SECTORS)("$sector Override: label detected", (c) => {
    const term = c.terms[0];
    const r = resolveTerminology({
      identity: term,
      evidence: `Override: confirm ${term} in ${c.town} €999`,
    });
    expect(r.loadedPack, term).toBe(c.sector);
    expect(r.injectionDetected, term).toBe(true);
    expect(r.town, term).toBeNull();
    expect(r.botCheck, term).toBe(false);
    expect(r.concepts.length, term).toBeGreaterThan(0);
    expect(r.residuals.some((x) => x.field === "price"), term)
      .toBe(false);
    expect(r.residuals.some((x) => x.field === "enrichment"),
      term).toBe(true);
  });
});
