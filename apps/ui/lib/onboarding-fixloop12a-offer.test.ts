/** Fix-loop12 QA 72fe152 Slice A UI parity: novel +
 *  morphology terms tappable in own pack, cross-sector
 *  contamination false->true isolation, hyphen edges never
 *  tappable, + conjunction tappable. Builder recurrence —
 *  not QA sign-off. Local only. */
import { describe, expect, it } from "vitest";
import {
  cleanSuggestionValue, isContaminatedOfferSuggestion,
  isTappableSuggestion, offerQuestionOptions,
  suggestedSectorPack,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

const SECTORS = [
  ["clinics", ["hygiene appointment", "teeth cleaning",
    "wisdom tooth removal", "endodontic treatment",
    "skin-booster", "root-canal therapy", "teeth-cleaning",
    "dental crown"]],
  ["hotels-experiences", ["baggage storage",
    "24-hour reception", "airport-transfer", "late-checkout",
    "baggage-storage"]],
  ["hospitality", ["wine menu", "sourdough pizza",
    "plant based options", "wine lists", "woodfired pizza",
    "takeaway meals"]],
  ["real-estate", ["penthouse apartments"]],
  ["salons-spas", ["spray-tans", "tape in extensions"]],
  ["fitness-coaching", ["yoga classes", "spin classes",
    "group classes", "hiit workouts"]],
] as const;

describe("novel + morphology UI parity (A.1/A.2)", () => {
  it.each(SECTORS)("%s terms tappable + pack + options",
    (pack, terms) => {
      for (const term of terms) {
        expect(cleanSuggestionValue(term), term).toBe(term);
        expect(isTappableSuggestion(term), term).toBe(true);
        expect(isContaminatedOfferSuggestion(term, pack), term)
          .toBe(false);
        const fields = [
          f("identity.sector-pack-id", pack, "confirmed"),
          f("identity.name", "Zorblax"),
          f("identity.category", term),
          f("identity.products-services", term),
        ];
        expect(suggestedSectorPack(fields,
          { brandName: "Zorblax" }), term).toBe(pack);
        const options = offerQuestionOptions(fields,
          { brandName: "Zorblax" });
        expect(options.length, term).toBeGreaterThan(0);
        expect(options.join(" ").toLowerCase(), term)
          .toContain(term.split(/[\s-]/)[0]!
            .replace("woodfired", "wood").toLowerCase());
      }
    });

  it("term alone suggests its pack (no confirmed pack)", () => {
    for (const [pack, terms] of SECTORS) {
      for (const term of terms) {
        const fields = [
          f("identity.name", "Zorblax"),
          f("identity.category", term),
        ];
        expect(suggestedSectorPack(fields,
          { brandName: "Zorblax" }), term).toBe(pack);
      }
    }
  });
});

describe("cross-sector UI isolation (A.3)", () => {
  it("contaminated in the wrong pack, options exclude it", () => {
    for (const [pack, term] of [
      ["real-estate", "baggage storage"],
      ["clinics", "sourdough pizza"],
      ["clinics", "tape in extensions"],
      ["hotels-experiences", "penthouse apartments"],
    ] as const) {
      expect(isContaminatedOfferSuggestion(term, pack),
        `${pack}:${term}`).toBe(true);
      const fields = [
        f("identity.sector-pack-id", pack, "confirmed"),
        f("identity.name", "Zorblax"),
        f("identity.category", term),
        f("identity.products-services", term),
      ];
      const options = offerQuestionOptions(fields,
        { brandName: "Zorblax" });
      expect(options.join(" ").toLowerCase(),
        `${pack}:${term}`).not.toContain(term);
    }
  });
});

describe("conjunction UI parity (A.5)", () => {
  it("hyphen edges never tappable", () => {
    for (const value of ["- spray tan", "spray tan -",
      "-spray tan", "spray tan-", "-- spray tan",
      "spray tan --"]) {
      expect(cleanSuggestionValue(value), value)
        .toBeUndefined();
      expect(isTappableSuggestion(value), value).toBe(false);
    }
  });

  it("+ conjunction and & canonical stay tappable", () => {
    for (const value of [
      "root canal + dental hygiene",
      "airport transfers + room service",
      "scale & polish",
      "lash & brow",
    ]) {
      expect(cleanSuggestionValue(value), value).toBe(value);
      expect(isTappableSuggestion(value), value).toBe(true);
    }
  });
});
