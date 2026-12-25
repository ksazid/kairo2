/** Fix-loop13 QA 9270369 Slice A UI parity: novel pack terms
 *  + hyphen/plural/glued morphology tappable in own pack,
 *  cross-sector contamination isolation, canonical &
 *  phrases tappable whole, fitness split junk never
 *  tappable. Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  cleanSuggestionValue, isContaminatedOfferSuggestion,
  isTappableSuggestion, offerQuestionOptions,
  suggestedSectorPack,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

const SECTORS = [
  ["clinics", ["clear aligners", "clear-aligners",
    "chemical peels", "gum disease treatment",
    "teethwhitening", "clean & polish"]],
  ["hotels-experiences", ["rooftop pool", "rooftop-pool",
    "roomservice", "breakfast buffet", "bed & breakfast"]],
  ["hospitality", ["wood-fired pizzas", "woodfired pizzas",
    "gluten-free options", "fish & chips"]],
  ["real-estate", ["short-term lets", "short term let",
    "tenant referencing", "holiday lets"]],
  ["salons-spas", ["fake tans", "fake-tans",
    "bridal makeup", "wedding makeup"]],
  ["fitness-coaching", ["hot yoga", "hot-yoga",
    "bikram yoga", "pilates", "yoga"]],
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
            .slice(0, 4).toLowerCase());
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
      ["hotels-experiences", "clear aligners"],
      ["clinics", "rooftop pool"],
      ["clinics", "fish & chips"],
      ["hospitality", "tenant referencing"],
      ["real-estate", "bridal makeup"],
      ["clinics", "hot yoga"],
      ["fitness-coaching", "bridal makeup"],
      ["real-estate", "roomservice"],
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

describe("conjunction UI parity (A.4)", () => {
  it("canonical & phrases stay tappable whole", () => {
    for (const value of [
      "clean & polish",
      "bed & breakfast",
      "fish & chips",
      "scale & polish",
      "lash & brow",
    ]) {
      expect(cleanSuggestionValue(value), value).toBe(value);
      expect(isTappableSuggestion(value), value).toBe(true);
    }
  });

  it("fitness split junk never clean/tappable/option", () => {
    for (const value of [
      "hot yoga and junkword",
      "junkword and hot yoga",
      "pilates & junkword",
      "yoga classes + junkword",
      "hiit workouts / junkword",
    ]) {
      expect(cleanSuggestionValue(value), value)
        .toBeUndefined();
      expect(isTappableSuggestion(value), value).toBe(false);
      const fields = [
        f("identity.sector-pack-id", "fitness-coaching",
          "confirmed"),
        f("identity.name", "Zorblax"),
        f("identity.category", "hot yoga"),
        f("identity.products-services", value),
      ];
      const options = offerQuestionOptions(fields,
        { brandName: "Zorblax" });
      expect(options.join(" ").toLowerCase(), value)
        .not.toContain("junkword");
    }
  });
});
