import { describe, expect, it } from "vitest";
import {
  EXTRACTION_GUARDRAILS,
  applyExtractionGuardrails,
  isBlockedExtraction,
} from "./extraction-guardrails";

const kept = (r: ReturnType<typeof applyExtractionGuardrails>) =>
  Object.fromEntries(r.kept.map((f) => [f.fieldKey, f.value]));

describe("extraction guardrails G1–G12 (shadow port)", () => {
  it("has 12 rules; Hotel Juliani sub-brand name from /dining/ rejected (G2/G7)", () => {
    expect(EXTRACTION_GUARDRAILS).toHaveLength(12);
    const r = applyExtractionGuardrails(
      [{ fieldKey: "identity.name", value: "Zest & Café Juliani", sourceUrl: "https://www.hoteljuliani.com/dining/" }],
      { sectorEvidence: "hotel rooms suites" },
    );
    expect(r.kept).toHaveLength(0);
    expect(r.rejected[0]?.rule).toMatch(/G2/);
    const clean = applyExtractionGuardrails(
      [{ fieldKey: "identity.name", value: "Hotel Juliani", sourceUrl: "https://www.hoteljuliani.com/" }],
      { sectorEvidence: "hotel rooms suites" },
    );
    expect(kept(clean)["identity.name"]).toBe("Hotel Juliani");
  });

  it("Bernards: locality-list location and seller offer rejected (G3/G5)", () => {
    const r = applyExtractionGuardrails([
      { fieldKey: "identity.geography", value: "Xbiex Tarxien Tas Sellum Tigne Point Valletta" },
      { fieldKey: "identity.offers", value: "Register Your Property" },
      { fieldKey: "audience.primary", value: "Buyers in Valletta" },
      { fieldKey: "identity.products-services", value: "Property for sale, Property to let" },
    ], { sectorEvidence: "real estate property sales lettings" });
    const k = kept(r);
    expect(k["identity.geography"]).toBeUndefined();
    expect(k["identity.offers"]).toBeUndefined();
    expect(k["audience.primary"]).not.toContain("Valletta");
    expect(k["identity.products-services"]).toContain("Property for sale");
  });

  it("Monada: shop-product services with entity garble rejected (G4/G11/G12)", () => {
    const r = applyExtractionGuardrails([
      { fieldKey: "identity.products-services", value: "Beauty Works shampoo &euro; 23.52, conditioner 250ml" },
      { fieldKey: "identity.offers", value: "Beauty Works" },
    ], { sectorEvidence: "salon hair beauty" });
    expect(kept(r)["identity.products-services"]).toBeUndefined();
    const clean = applyExtractionGuardrails([
      { fieldKey: "identity.products-services", value: "Hair extensions, Manicure, Facial" },
    ], { sectorEvidence: "salon hair beauty" });
    expect(kept(clean)["identity.products-services"]).toContain("Hair extensions");
  });

  it("QuickLets: listing junk trimmed, buyers audience becomes renters (G4/G6)", () => {
    const r = applyExtractionGuardrails([
      { fieldKey: "identity.products-services", value: "Commercial, Property Management, Property Owner Login, 2 Bedrooms 2 Bathrooms Penthouses" },
      { fieldKey: "audience.primary", value: "Buyers in Malta" },
      { fieldKey: "identity.geography", value: "Malta" },
    ], { sectorEvidence: "real estate lettings long let rent property rentals" });
    const k = kept(r);
    expect(k["identity.products-services"]).toBe("Property Management");
    expect(k["audience.primary"]).toContain("Renters");
  });

  it("Dean Gera: gift vouchers / buy-a-voucher / good-to-know trimmed (G4)", () => {
    const r = applyExtractionGuardrails([
      { fieldKey: "identity.products-services", value: "Bridal hair, Gift vouchers, Hair Colour, Buy Buy a voucher, Good to know" },
      { fieldKey: "identity.offers", value: "Gift vouchers" },
    ], { sectorEvidence: "salon hair colour extensions" });
    const k = kept(r);
    expect(k["identity.products-services"]).toContain("Bridal hair");
    expect(k["identity.products-services"]).not.toMatch(/voucher|Good to know/i);
    expect(k["identity.offers"]).toBeUndefined();
  });

  it("Saint James: book-appointment offer rejected, descriptor name rejected (G2/G5)", () => {
    const r = applyExtractionGuardrails([
      { fieldKey: "identity.name", value: "Malta's Largest Private Hospital" },
      { fieldKey: "identity.offers", value: "Book an appointment" },
      { fieldKey: "identity.products-services", value: "Healthcare services, Medical, Surgical" },
    ], { sectorEvidence: "clinic healthcare hospital" });
    const k = kept(r);
    expect(k["identity.name"]).toBeUndefined();
    expect(k["identity.offers"]).toBeUndefined();
    expect(k["identity.products-services"]).toContain("Healthcare");
  });

  it("G1 auto-confirm, G8 contact/CTA, G9 literal evidence, G10 blocked", () => {
    const r = applyExtractionGuardrails([
      { fieldKey: "identity.name", value: "Monada", status: "Confirmed" },
      { fieldKey: "contact", value: "find us online" },
      { fieldKey: "cta_link", value: "https://instagram.com/monada" },
      { fieldKey: "identity.products-services", value: "Implant surgery", evidence: "quote-derived", evidenceQuote: "We offer teeth whitening" },
      { fieldKey: "contact", value: "info@monada58.com" },
    ], { sectorEvidence: "salon" });
    expect(r.kept.map((f) => f.value)).toEqual(["info@monada58.com"]);
    expect(isBlockedExtraction({ httpStatus: 403 })).toBe(true);
    expect(isBlockedExtraction({ title: "Robot Challenge Screen", text: "Checking the site connection security" })).toBe(true);
    expect(isBlockedExtraction({ text: "Loading page" })).toBe(true);
    expect(isBlockedExtraction({ text: "Hotel Juliani boutique hotel in St Julians Malta rooms suites" })).toBe(false);
  });

  it("priced offer with channel+date survives; price-only offer stripped (G12)", () => {
    const priced = applyExtractionGuardrails([
      { fieldKey: "identity.offers", value: "Bubble Vase — EUR 45.00 (website · 2026-08-15)" },
    ]);
    expect(kept(priced)["identity.offers"]).toContain("EUR 45.00");
    const bare = applyExtractionGuardrails([
      { fieldKey: "identity.offers", value: "Junior Suite €125" },
    ], { sectorEvidence: "hotel suites" });
    expect(kept(bare)["identity.offers"] ?? "").not.toContain("125");
  });
});
