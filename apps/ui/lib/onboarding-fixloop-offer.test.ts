/** Fix loop QA c8bf970 class 2 held-out: zero-evidence pack
 *  templates never tap-confirmable in any pack; evidenced offers
 *  are Suggested owner-confirm options; else residual typed. */
import { describe, expect, it } from "vitest";
import { askLaterQuestions, offerQuestionOptions, residualQueue } from "./value-first";

const F = (fieldKey: string, value: string, state = "inferred") =>
  ({ fieldKey, section: "identity", value, state }) as never;

describe("template-offer confirmable surface removed", () => {
  it.each(["clinics", "hotels-experiences", "hospitality", "real-estate",
    "salons-spas", "fitness-coaching", "generic"])(
    "zero evidence in %s yields no tap options", (pack) => {
      const fields = [F("identity.sector-pack-id", pack, "confirmed")];
      expect(offerQuestionOptions(fields, { brandName: "Acme" })).toEqual([]);
      expect(askLaterQuestions(fields, { brandName: "Acme" })
        .find((q) => q.fieldKey === "identity.products-services")).toBeUndefined();
      // Residual typed question is the surface instead.
      const queue = residualQueue(fields, { brandName: "Acme" });
      expect(queue.open.some((q) => q.fieldKey === "identity.products-services")).toBe(true);
    });
  it("evidenced offer is a Suggested owner-confirm option only", () => {
    const fields = [
      F("identity.sector-pack-id", "clinics", "confirmed"),
      F("identity.category", "Dental clinic"),
      F("identity.products-services", "Dental implants", "inferred"),
    ];
    const options = offerQuestionOptions(fields, { brandName: "Pearl Dental" });
    expect(options.length).toBeGreaterThan(0);
    expect(options.join(" ")).toMatch(/dental/i);
    expect(options).not.toContain("Clinic appointments and health checks");
    expect(options).not.toContain("Aesthetic treatments");
  });
  it("contradictory templates absent even with body terms", () => {
    const fields = [
      F("identity.sector-pack-id", "hospitality", "confirmed"),
      F("identity.category", "Cafe coffee shop"),
      F("identity.description", "restaurant dining menu chef kitchen"),
    ];
    const options = offerQuestionOptions(fields, { brandName: "Brillace Café" });
    expect(options[0]).toMatch(/caf/i);
    expect(options).not.toContain("Restaurant dining and menus");
  });
});
