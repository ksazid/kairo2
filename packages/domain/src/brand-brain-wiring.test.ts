import { describe, expect, it } from "vitest";
import {
  applyResidualAnswer, brandBrainFromFields, displayBrandName,
  residualQuestionsFromFields, SLOT_FIELD_MAP, type WiringField,
} from "./brand-brain-wiring";

const F = (fieldKey: string, value: string, state = "confirmed", section = "identity"): WiringField =>
  ({ fieldKey, value, state, section });
const DATE = "2026-12-21";
// Fresh-proof fixtures (69f6ff9 brands, now used, regression only).
const talFamilja = [
  F("identity.sector-pack-id", "hospitality"),
  F("audience.primary", "Families and groups", "confirmed", "audience"),
  F("identity.products-services", "The Seafood Specialists, rabbit"),
  F("identity.geography", "Marsaskala, Malta", "inferred"),
  F("identity.offers", "Seafood Platter — EUR 34.90 (website · 2026-12-21)", "inferred"),
];
const blockedClinic = [
  F("identity.sector-pack-id", "clinics"),
  F("audience.primary", "Families", "confirmed", "audience"),
  F("identity.products-services", "Dental treatments"),
];

describe("specificity wiring (shadow 25/25 first)", () => {
  it("slot -> field mapping covers location/service/price", () => {
    expect(SLOT_FIELD_MAP.location!.fieldKey).toBe("identity.geography");
    expect(SLOT_FIELD_MAP.cuisine!.fieldKey).toBe("identity.products-services");
    expect(SLOT_FIELD_MAP.setMenuPrice!.fieldKey).toBe("identity.offers");
  });
  it("brandBrainFromFields: taps Confirmed, suggested stays Suggested with receipt", () => {
    const brain = brandBrainFromFields(talFamilja, "hospitality", DATE);
    expect(brain.slots.find((s) => s.key === "location")?.status).toBe("Suggested");
    expect(brain.slots.find((s) => s.key === "location")?.receipt?.source)
      .toBe("suggested-field:identity.geography");
    expect(brain.autoConfirmed).toEqual([]);
    expect(brain.hunterFacts.location).toBeUndefined();
  });
  it("residual questions are named, max 3, suggested value is the tap option", () => {
    const qs = residualQuestionsFromFields(talFamilja, "hospitality", DATE);
    expect(qs.length).toBeLessThanOrEqual(3);
    expect(qs[0]).toMatchObject({ slot: "location", question: "Which town are you in?",
      options: ["Marsaskala, Malta"], fieldKey: "identity.geography" });
    expect(qs[0]!.receipt).toContain("identity.geography [suggested-field:identity.geography");
    expect(qs[1]).toMatchObject({ slot: "setMenuPrice", fieldKey: "identity.offers" });
    expect(qs[1]!.options[0]).toContain("EUR 34.90 (website · 2026-12-21)");
  });
  it("blocked brand: named typed questions, no invented options", () => {
    const qs = residualQuestionsFromFields(blockedClinic, "clinics", DATE);
    expect(qs.map((q) => q.question)).toEqual([
      "Which town are you in?",
      "Is the first consultation free or paid — how much?",
    ]);
    expect(qs.every((q) => q.options.length === 0)).toBe(true);
  });
  it("answering confirms geography/offers for draft regeneration", () => {
    let fields: WiringField[] = talFamilja;
    for (const q of residualQuestionsFromFields(fields, "hospitality", DATE))
      fields = applyResidualAnswer(fields, q, q.options[0]!);
    expect(fields.find((f) => f.fieldKey === "identity.geography")?.state).toBe("confirmed");
    expect(fields.find((f) => f.fieldKey === "identity.offers")?.state).toBe("confirmed");
    expect(residualQuestionsFromFields(fields, "hospitality", DATE)).toEqual([]);
  });
  it("TEST display-name guard", () => {
    expect(displayBrandName("TEST Clinic — 69f6ff9 The Dental Practice")).toBe("The Dental Practice");
    expect(displayBrandName("TEST Real Estate — 69f6ff9 ERA Malta")).toBe("ERA Malta");
    expect(displayBrandName("Tal-Familja")).toBe("Tal-Familja");
  });
});
