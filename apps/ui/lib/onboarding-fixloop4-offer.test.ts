/** Fix-loop4 QA f9db1f9 Slice A UI surfaces: reordered/
 * duplicated sector labels, direct-cluster fragments and fresh
 * generic idioms evidence/close nothing on offer/askLater/
 * residual/yesRight; descriptive canonical evidence still taps;
 * straight junk never becomes a tap; website writer re-export.
 * Local only. Builder recurrence — not QA sign-off. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, identityWebsiteField, offerQuestionOptions,
  residualQueue, withIdentityWebsiteField, yesRightSteps,
} from "./value-first";

const f = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

const PACKS: Array<[string, string, string]> = [
  ["clinics", "Aesthetics clinics dental dental", "Dental treatments"],
  ["hotels-experiences", "Experiences hotels hotels", "Hotel stays and rooms"],
  ["hospitality", "Cafés restaurants cafés", "Restaurant dining and menus"],
  ["real-estate", "Estate real estate", "Property sales"],
  ["salons-spas", "Barbers salons spas barbers", "Hair and beauty treatments"],
  ["fitness-coaching", "Coaching fitness coaching", "Gym memberships and classes"],
];

describe("reordered/duplicated label: no template surface (A.3)", () => {
  it.each(PACKS)("%s label-only fields", (pack, label, template) => {
    const fields = [
      f("identity.sector-pack-id", pack, "confirmed"),
      f("identity.name", "Acme"),
      f("identity.description", label),
      f("identity.subsector", label),
      f("identity.products-services", template),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Acme" }), label).toEqual([]);
    expect(askLaterQuestions(fields, { brandName: "Acme" })
      .find((q) => q.fieldKey === "identity.products-services"), label).toBeUndefined();
    const queue = residualQueue(fields, { brandName: "Acme" });
    const service = queue.all.filter((q) => q.fieldKey === "identity.products-services");
    expect(service.length, label).toBe(1);
    expect(service[0]?.options, label).toEqual([]);
    expect(yesRightSteps(fields, { brandName: "Acme" })
      .find((s) => s.label === "Offer"), label).toBeUndefined();
  });

  it.each([
    ["clinics", "Dental treatments"],
    ["hotels-experiences", "Hotel stays"],
    ["hospitality", "Cafe brunch"],
    ["real-estate", "Lettings"],
    ["salons-spas", "Hair and beauty"],
    ["fitness-coaching", "Gym memberships"],
  ] as const)("%s direct-cluster fragment %s evidences nothing", (pack, fragment) => {
    const fields = [
      f("identity.sector-pack-id", pack, "confirmed"),
      f("identity.name", "Acme"),
      f("identity.description", fragment),
      f("identity.subsector", fragment),
      f("identity.products-services", fragment),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Acme" }), fragment).toEqual([]);
    const queue = residualQueue(fields, { brandName: "Acme" });
    const service = queue.all.filter((q) => q.fieldKey === "identity.products-services");
    expect(service.length, fragment).toBe(1);
    expect(service[0]?.options, fragment).toEqual([]);
    expect(yesRightSteps(fields, { brandName: "Acme" })
      .find((s) => s.label === "Offer"), fragment).toBeUndefined();
  });

  it("descriptive canonical evidence still offers its tap", () => {
    const fields = [
      f("identity.sector-pack-id", "clinics", "confirmed"),
      f("identity.description", "Dental clinic in Mosta offering implants"),
      f("identity.subsector", "Aesthetics clinics dental"),
    ];
    expect(offerQuestionOptions(fields, { brandName: "Pearl Dental" })[0])
      .toBe("Dental treatments");
  });
});

describe("fresh generic idioms never close (A.3)", () => {
  it.each([
    "Array of options", "Full works", "Lots on offer", "One-stop shop",
    "Everything under one roof", "Plenty to choose from",
    "Something for everyone", "Your complete destination",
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

  it.each(["Category", "in Malta", "Home", "Welcome", "Overview"])(
    "straight junk suggestion %s never becomes a tap", (junk) => {
      const fields = [
        f("identity.sector-pack-id", "clinics", "confirmed"),
        f("identity.name", "Acme"),
        f("identity.products-services", junk),
      ];
      expect(offerQuestionOptions(fields, { brandName: "Acme" }), junk).toEqual([]);
      expect(yesRightSteps(fields, { brandName: "Acme" })
        .find((s) => s.label === "Offer"), junk).toBeUndefined();
    });
});

describe("website writer re-export (integration)", () => {
  it("confirmed structured domain only", () => {
    const fields = [f("identity.description", "Partnered with https://rivalclinic.mt")];
    expect(identityWebsiteField(fields as never)).toBeUndefined();
    expect(withIdentityWebsiteField(fields as never)).toEqual(fields);
    const written = withIdentityWebsiteField(fields as never, {
      websiteUrl: "https://www.PearlDental.mt/book", websiteConfirmed: true,
    });
    expect(written).toContainEqual(expect.objectContaining({
      fieldKey: "identity.website", value: "https://pearldental.mt", state: "confirmed",
    }));
  });
});
