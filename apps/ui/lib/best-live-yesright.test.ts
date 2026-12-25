/** Best-live fix round 2 UI half (builder self-test, NOT QA):
 *  Ask-only/low-confidence ask-owner fields get no Yes step;
 *  transformed stored values ack a confirm. */
import { describe, expect, it } from "vitest";
import { askOnlyOfferField, confirmedStepMatches, yesRightSteps } from "./value-first";

const offer = (partial: Record<string, unknown>) => ({
  fieldKey: "identity.products-services", section: "identity",
  value: "Chicken biryani, kebab", state: "suggested", ...partial,
}) as never;

describe("yesRight Ask-only guard", () => {
  it("ask-owner receipt field is not Yes-confirmable", () => {
    const f = offer({
      confidence: "low",
      evidenceQuote: "Evidence-first: ask-owner: chicken biryani · owner must confirm",
    });
    expect(askOnlyOfferField(f)).toBe(true);
    expect(yesRightSteps([f]).some((s) => s.label === "Offer")).toBe(false);
  });
  it("future/mention offer wording gets no Yes", () => {
    expect(askOnlyOfferField(offer({ value: "Teeth whitening coming soon" }))).toBe(true);
    expect(askOnlyOfferField(offer({ value: "Neighbouring clinic dental implants" }))).toBe(true);
  });
  it("qualifier/sentence-like offer wording gets no Yes (shape gate)", () => {
    expect(askOnlyOfferField(offer({ value: "Teeth whitening once approved" }))).toBe(true);
    expect(askOnlyOfferField(offer({ value: "We offer teeth whitening for patients" }))).toBe(true);
    expect(askOnlyOfferField(offer({ value: "Teeth whitening, dental implants" }))).toBe(false);
  });
  it("clean Suggested offer keeps its Yes step with generic channel", () => {
    const f = offer({
      confidence: "medium",
      evidenceQuote: "Evidence-first: chicken biryani E3 Suggested · Suggested — owner must confirm",
    });
    expect(askOnlyOfferField(f)).toBe(false);
    const step = yesRightSteps([f]).find((s) => s.label === "Offer");
    expect(step?.confirmationChannel).toBe("generic");
  });
});

describe("confirmedStepMatches transformed values", () => {
  it("exact, provenance-stamped, split and union values match", () => {
    expect(confirmedStepMatches("Dental implants", "Dental implants")).toBe(true);
    expect(confirmedStepMatches("Dental implants — €900 (website · 2026-12-25)", "Dental implants — €900")).toBe(true);
    expect(confirmedStepMatches("Dental implants", "Dental implants, teeth whitening")).toBe(true);
    expect(confirmedStepMatches("Owner-approved claim (substantiated: award): best in Malta", "best in Malta")).toBe(true);
  });
  it("different value does not match", () => {
    expect(confirmedStepMatches("Teeth whitening", "Dental implants")).toBe(false);
    expect(confirmedStepMatches("", "Dental implants")).toBe(false);
  });
});
