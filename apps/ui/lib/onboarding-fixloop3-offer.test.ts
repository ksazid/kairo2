/** Fix-loop3 QA e78a852 Slice A UI surfaces: sector label
 *  duplicated into description/subsector evidences no template
 *  on offer/askLater/residual/yesRight, any pack; generic
 *  range/offerings never closes the service question.
 *  Local only. Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, offerQuestionOptions, residualQueue, yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

const PACKS: Array<[string, string, string]> = [
  ["clinics", "Clinics, dental & aesthetics", "Dental treatments"],
  ["hotels-experiences", "Hotels & experiences", "Hotel stays and rooms"],
  ["hospitality", "Restaurants & cafés", "Restaurant dining and menus"],
  ["real-estate", "Real estate", "Property sales"],
  ["salons-spas", "Salons, spas & barbers", "Hair and beauty treatments"],
  ["fitness-coaching", "Fitness & coaching", "Gym memberships and classes"],
];

describe("label duplicated description/subsector: no template surface (A.3)", () => {
  it.each(PACKS)("%s label-only fields", (pack, label, template) => {
    const fields = [
      f("identity.sector-pack-id", pack, "confirmed"),
      f("identity.name", "Acme"),
      f("identity.description", label),
      f("identity.subsector", label),
      f("identity.products-services", template),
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

  it("descriptive service evidence still offers its tap", () => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.description", "Dental clinic in Mosta offering implants"),
      f("identity.subsector", "Clinics, dental & aesthetics"),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Pearl Dental" })[0])
      .toBe("Dental treatments");
  });
});

describe("generic range/offerings never close (A.4)", () => {
  it.each([
    "Wide range of services", "Our offerings", "Full range of treatments",
    "Services and offerings", "Complete selection of treatments",
  ])("%s confirmed still asks, no Yes/offer tap", (generic) => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.name", "Acme"),
      f("identity.products-services", generic, "confirmed"),
    ];
    const queue = residualQueue(fields, { brandName: "Acme" });
    const service = queue.all.filter((q) => q.fieldKey === "identity.products-services");
    expect(service.length, generic).toBe(1);
    expect(service[0]?.options, generic).toEqual([]);
    expect(askLaterQuestions(fields, { brandName: "Acme" })
      .find((q) => q.fieldKey === "identity.products-services"), generic)
      .toBeUndefined();
    expect(yesRightSteps(fields, { brandName: "Acme" })
      .find((s) => s.label === "Offer"), generic).toBeUndefined();
    expect(offerQuestionOptions(fields, { brandName: "Acme" }), generic).toEqual([]);
  });
});
