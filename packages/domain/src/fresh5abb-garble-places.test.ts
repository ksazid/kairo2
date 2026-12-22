/**
 * Extra batch (Floriana/Vivaldi/Avenue/Regent/Challenger, 15/15
 * first-save, clinic 20.3s): price/offer garble in captions +
 * Places daily cap removal (Sazid: no daily cap, monthly 900
 * hard guard stays).
 */
import { describe, expect, it } from "vitest";
import {
  hasGarbleClause, isPriceGarble, suppressGarbleClauses,
} from "./extraction-quality-gate";
import { confirmedOfferCopy } from "./brand-brain-wiring";
import { evaluateDraftAdmission } from "./admission-eval";
import { resolvePlacesConfig } from "./places-fallback";

describe("extra-batch caption garble clause suppression", () => {
  it("same-currency price-list splice is garble; range/single bound price is not", () => {
    expect(isPriceGarble("Implants EUR 800, crowns EUR 400, whitening EUR 200")).toBe(true);
    expect(isPriceGarble("Set menu — EUR 25/45 (website · 2026-12-22)")).toBe(false);
    expect(isPriceGarble("Set menu — EUR 25 - EUR 45 (website · 2026-12-22)")).toBe(false);
    expect(isPriceGarble("Dental consultation — EUR 65 (website · 2026-12-22)")).toBe(false);
  });
  it("discount caps splice and ellipsis truncation are garble without a price token", () => {
    expect(isPriceGarble("50% OFF TODAY ONLY BOOK NOW")).toBe(true);
    expect(isPriceGarble("Dental implants and orthodontics in Sliema...")).toBe(true);
    expect(isPriceGarble("Dental implants in Sliema")).toBe(false);
  });
  it("garble clause diluted by clean caption words is detected and suppressed", () => {
    const caption = "Dental implants at Acme Dental in Sliema. "
      + "Implants EUR 800, crowns EUR 400, whitening EUR 200. "
      + "Book an appointment today.";
    expect(hasGarbleClause(caption)).toBe(true);
    const clean = suppressGarbleClauses(caption, "EUR");
    expect(clean).toContain("Dental implants at Acme Dental in Sliema.");
    expect(clean).toContain("Book an appointment today.");
    expect(clean).not.toMatch(/EUR (?:800|400|200)/);
    expect(hasGarbleClause(clean)).toBe(false);
  });
  it("caps splice clause drops whole; clean clauses survive verbatim", () => {
    const caption = "Fresh hair at Salon in Mosta. FREE CONSULTATION BOOK YOUR SMILE CHECK TODAY — EUR 65.";
    const clean = suppressGarbleClauses(caption, "EUR");
    expect(clean).toBe("Fresh hair at Salon in Mosta.");
  });
  it("clean caption returns unchanged", () => {
    const caption = "Set menu at Ta' Frenc in Xaghra. Set menu — EUR 25.";
    expect(suppressGarbleClauses(caption, "EUR")).toBe(caption);
  });
  it("confirmed offer: garble clause beside clean clause suppressed, single garble blocked", () => {
    const mixed = confirmedOfferCopy(
      "Dental consultation — EUR 65 (website · 2026-12-22). Implants EUR 800, crowns EUR 400.",
      { expectedCurrency: "EUR" });
    expect(mixed.phrase).toContain("EUR 65");
    expect(mixed.phrase).not.toMatch(/EUR (?:800|400)/);
    expect(confirmedOfferCopy(
      "FREE CONSULTATION BOOK YOUR SMILE CHECK TODAY — EUR 65 (website · 2026-12-22)",
    ).phrase).toBe("");
  });
  it("draft admission repairs garble-clause caption instead of saving it verbatim", () => {
    const admission = evaluateDraftAdmission({
      title: "Dental implants in Sliema",
      caption: "Dental implants at Acme Dental in Sliema. "
        + "Implants EUR 800, crowns EUR 400, whitening EUR 200.",
    }, { geography: "Sliema, Malta" });
    expect(admission.verdict).toBe("repair");
    const caption = admission.slots.find((s) => s.fieldKey === "content.caption");
    expect(caption?.repairedValue).toContain("Dental implants at Acme Dental");
    expect(caption?.repairedValue).not.toMatch(/EUR (?:800|400|200)/);
  });
});

describe("recurrence 2026-12-23 held-out garble shapes", () => {
  it("semicolon price-list splice suppressed in caption/offer, legit survives", () => {
    const caption = "Dental implants at Acme Dental in Sliema. "
      + "Implants EUR 800; crowns EUR 400; whitening EUR 200. Book today.";
    expect(hasGarbleClause(caption)).toBe(true);
    const clean = suppressGarbleClauses(caption, "EUR");
    expect(clean).toContain("Dental implants at Acme Dental");
    expect(clean).toContain("Book today.");
    expect(clean).not.toMatch(/EUR (?:800|400|200)/);
    const mixed = confirmedOfferCopy(
      "Dental consultation — EUR 65 (website · 2026-12-22). "
      + "Implants EUR 800; crowns EUR 400.",
      { expectedCurrency: "EUR" });
    expect(mixed.phrase).toContain("EUR 65");
    expect(mixed.phrase).not.toMatch(/EUR (?:800|400)/);
    // Clean semicolon sentence and single range stay verbatim.
    expect(suppressGarbleClauses(
      "Set menu — EUR 25; drinks included. Book today.", "EUR"))
      .toBe("Set menu — EUR 25; drinks included. Book today.");
    expect(suppressGarbleClauses(
      "Set menu — EUR 25 - EUR 45. Book today.", "EUR"))
      .toBe("Set menu — EUR 25 - EUR 45. Book today.");
    // Two ranges in one sentence are a list, not one bound price.
    expect(hasGarbleClause("Set menu EUR 25-45, drinks EUR 5-9.")).toBe(true);
  });
  it("lowercase discount urgency and ellipsis truncation are garble", () => {
    expect(isPriceGarble("50% off today only book now")).toBe(true);
    expect(isPriceGarble("20% off for a limited time")).toBe(true);
    expect(isPriceGarble(
      "Whitening — 20% off this month, book now (website · 2026-12-22)"))
      .toBe(false);
    const caption = "Acme Dental in Sliema. "
      + "Dental implants and orthodontics in Sliema.... Book today.";
    expect(hasGarbleClause(caption)).toBe(true);
    expect(suppressGarbleClauses(caption, "EUR"))
      .toBe("Acme Dental in Sliema. Book today.");
    // Garble semicolon segment diluted by a clean segment.
    expect(suppressGarbleClauses(
      "Book today; FREE CONSULTATION BOOK YOUR SMILE CHECK — EUR 65.", "EUR"))
      .toBe("Book today.");
  });
  it("clean priced sentences beside suppressed foreign clause keep legit price", () => {
    const mixed = confirmedOfferCopy(
      "Dental consultation — EUR 65 (website · 2026-12-22). "
      + "Suite stay — EUR 1,200 / GBP 1,000 per night.",
      { expectedCurrency: "EUR" });
    expect(mixed.phrase).toContain("EUR 65");
    expect(mixed.phrase).not.toContain("GBP");
  });
});

describe("Places no daily cap, monthly 900 hard guard", () => {
  it("daily env values are ignored; monthly env may only lower", () => {
    const c = resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true",
      PLACES_ENTERPRISE_DAILY_CAP: "32", PLACES_FALLBACK_DAILY_CAP: "50",
      PLACES_ENTERPRISE_MONTHLY_CAP: "5000" });
    expect(c.enterpriseDailyCap).toBeNull();
    expect(c.dailyCap).toBe(Number.POSITIVE_INFINITY);
    expect(c.enterpriseMonthlyCap).toBe(900);
    expect(resolvePlacesConfig({ PLACES_ENTERPRISE_MONTHLY_CAP: "100" })
      .enterpriseMonthlyCap).toBe(100);
    // Empty/whitespace monthly env = unset (900), explicit 0 binds.
    expect(resolvePlacesConfig({ PLACES_ENTERPRISE_MONTHLY_CAP: "" })
      .enterpriseMonthlyCap).toBe(900);
    expect(resolvePlacesConfig({ PLACES_ENTERPRISE_MONTHLY_CAP: "  " })
      .enterpriseMonthlyCap).toBe(900);
    expect(resolvePlacesConfig({ PLACES_ENTERPRISE_MONTHLY_CAP: "0" })
      .enterpriseMonthlyCap).toBe(0);
  });
});
