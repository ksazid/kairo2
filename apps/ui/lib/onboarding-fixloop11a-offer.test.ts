/** Fix-loop11 QA 4b9b08a Slice A UI parity: fresh concepts
 *  per sector tappable + sector pack, conjunction fragment
 *  edges never tappable (split/junk parity with domain).
 *  Builder recurrence — not QA sign-off. Local only. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, cleanSuggestionValue,
  isContaminatedOfferSuggestion, isTappableSuggestion,
  offerQuestionOptions, residualQueue,
  suggestedSectorPack, yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

const SECTORS = [
  ["clinics", ["root canal", "dental hygiene", "skin boosters",
    "microneedling", "scale and polish", "micro-needling"]],
  ["hotels-experiences", ["airport transfers", "late checkout",
    "room service", "concierge", "late check-out",
    "airport shuttle"]],
  ["hospitality", ["wood-fired pizza", "vegan", "takeaway",
    "wine list", "vegan options", "take-away"]],
  ["real-estate", ["buy-to-let", "off-plan", "penthouse",
    "commercial leasing", "buy to let", "off plan"]],
  ["salons-spas", ["spray tan", "hot stone", "hair extensions",
    "spray tanning", "hot stone massage"]],
  ["fitness-coaching", ["reformer pilates", "boxing", "hiit",
    "personal trainer", "boxing classes", "hiit classes"]],
] as const;

describe("fresh concepts UI parity (A.1)", () => {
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
          .toContain(term.split(/[\s-]/)[0]!.toLowerCase());
      }
    });

  it("airport transfers is hotels, never taxi-cab", () => {
    const fields = [
      f("identity.name", "Zorblax"),
      f("identity.category", "airport transfers"),
    ];
    expect(suggestedSectorPack(fields, { brandName: "Zorblax" }))
      .toBe("hotels-experiences");
  });

  it("cross-sector fresh term is contaminated", () => {
    expect(isContaminatedOfferSuggestion(
      "root canal", "hospitality")).toBe(true);
    expect(isContaminatedOfferSuggestion(
      "airport transfers", "real-estate")).toBe(true);
    expect(isContaminatedOfferSuggestion(
      "spray tan", "clinics")).toBe(true);
    expect(isContaminatedOfferSuggestion(
      "boxing", "hospitality")).toBe(true);
  });
});

describe("conjunction fragment edges UI parity (A.4)", () => {
  it.each(SECTORS)("%s edges never tappable/options",
    (pack, terms) => {
      const term = terms[0];
      for (const value of [
        `and ${term}`, `${term} and`, `& ${term}`, `${term} &`,
        `+ ${term}`, `${term} +`, `, ${term}`, `${term},`,
        `${term} and and ${term}`, `${term} & & ${term}`,
        `${term} and, ${term}`,
      ]) {
        expect(cleanSuggestionValue(value), value)
          .toBeUndefined();
        expect(isTappableSuggestion(value), value).toBe(false);
        const fields = [
          f("identity.sector-pack-id", pack, "confirmed"),
          f("identity.name", "Zorblax"),
          f("identity.category", value),
          f("identity.products-services", value),
        ];
        expect(offerQuestionOptions(fields,
          { brandName: "Zorblax" }), value).toEqual([]);
        const queue = residualQueue(fields,
          { brandName: "Zorblax" });
        expect(queue.all.find(
          (q) => q.fieldKey === "identity.products-services")
          ?.options, value).toEqual([]);
        expect(askLaterQuestions(fields,
          { brandName: "Zorblax" }).find(
          (q) => q.fieldKey === "identity.products-services")
          ?.options ?? [], value).toEqual([]);
        expect(yesRightSteps(fields, { brandName: "Zorblax" })
          .find((step) => step.label === "Offer"), value)
          .toBeUndefined();
      }
    });

  it("legit conjunction + canonical and stay tappable", () => {
    for (const value of [
      "root canal and dental hygiene",
      "airport transfers and room service",
      "scale and polish",
      "rooms and suites",
      "lash and brow",
    ]) {
      expect(cleanSuggestionValue(value), value).toBe(value);
      expect(isTappableSuggestion(value), value).toBe(true);
    }
  });
});
