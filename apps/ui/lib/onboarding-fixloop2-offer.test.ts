/** Fix-loop2 QA dbeeafe Slice A.3 UI surfaces: zero service
 *  evidence (sector label only) => no template options in
 *  offer/askLater/residual, any pack. Generic variants never
 *  close; enrichment/offer single residual. Local only. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, offerQuestionOptions, residualQueue, yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

const PACKS: Array<[string, string]> = [
  ["clinics", "Clinics, dental & aesthetics"],
  ["hotels-experiences", "Hotels & experiences"],
  ["hospitality", "Restaurants & cafés"],
  ["real-estate", "Real estate"],
  ["salons-spas", "Salons, spas & barbers"],
  ["fitness-coaching", "Fitness & coaching"],
];

describe("zero-evidence templates: no surface offers them (A.3)", () => {
  it.each(PACKS)("%s sector label only", (pack, label) => {
    const fields = [
      f("identity.sector-pack-id", pack, "confirmed"),
      f("identity.sector", label),
      f("identity.name", "Acme"),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Acme" })).toEqual([]);
    expect(askLaterQuestions(fields, { brandName: "Acme" })
      .find((q) => q.fieldKey === "identity.products-services")).toBeUndefined();
    const queue = residualQueue(fields, { brandName: "Acme" });
    const service = queue.all.filter((q) => q.fieldKey === "identity.products-services");
    expect(service.length).toBe(1);
    expect(service[0]?.options).toEqual([]);
    expect(yesRightSteps(fields, { brandName: "Acme" })
      .find((s) => s.label === "Offer")).toBeUndefined();
  });

  it("evidenced identity still offers its tap", () => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.sector", "Clinics, dental & aesthetics"),
      f("identity.category", "Dental clinic"),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Pearl Dental" })[0])
      .toBe("Dental treatments");
  });

  it("pizzeria identity never cafe offer", () => {
    const fields = [
      f("identity.sector-pack-id", "hospitality", "confirmed"),
      f("identity.sector", "Restaurants & cafés"),
      f("identity.category", "Pizzeria"),
      f("identity.products-services", "Café, brunch and bakery"),
    ];
    const options = offerQuestionOptions(fields, { brandName: "Luigi Pizzeria" });
    expect(options[0]).toBe("Restaurant dining and menus");
    expect(options).not.toContain("Café, brunch and bakery");
  });

  it("generic confirmed never closes; single service residual", () => {
    for (const generic of ["Treatment options", "Our services", "Beauty packages"]) {
      const fields = [
        f("identity.sector-pack-id", "salons-spas", "confirmed"),
        f("identity.products-services", generic, "confirmed"),
      ];
      const queue = residualQueue(fields, { brandName: "Acme" });
      const service = queue.all.filter((q) => q.fieldKey === "identity.products-services");
      expect(service.length, generic).toBe(1);
      expect(service[0]?.options, generic).toEqual([]);
      expect(askLaterQuestions(fields, { brandName: "Acme" })
        .find((q) => q.fieldKey === "identity.products-services"), generic)
        .toBeUndefined();
    }
  });

  it("generic unconfirmed suggestion is not a Yes/offer tap", () => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.products-services", "Treatment options"),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Acme" })).toEqual([]);
    expect(yesRightSteps(fields, { brandName: "Acme" })
      .find((s) => s.label === "Offer")).toBeUndefined();
  });
});
