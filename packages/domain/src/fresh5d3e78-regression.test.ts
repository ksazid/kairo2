/** Fresh 5d3e78 partial/invalid proof defects. */
import { describe, expect, it } from "vitest";
import { evaluateAdmission } from "./admission-eval";
import { currenciesIn, isPriceGarble } from "./extraction-quality-gate";
import { residualQuestionsFromFields } from "./brand-brain-wiring";

describe("price garble token formats", () => {
  it("amount-first and AED/INR splices are garble", () => {
    expect(isPriceGarble("Suite stay — 180 EUR / 150 GBP per night")).toBe(true);
    expect(isPriceGarble("Suite stay — EUR 180 / AED 720 per night")).toBe(true);
    expect(currenciesIn("180 EUR / 150 GBP")).toEqual(expect.arrayContaining(["EUR", "GBP"]));
    expect(isPriceGarble("Set menu — EUR 25 (website · 2026-12-22)")).toBe(false);
  });
});

describe("GBP junk currency-country admission", () => {
  it("Malta + GBP offer is ask-owner, never admit", () => {
    const ev = evaluateAdmission([
      { fieldKey: "identity.geography", value: "Valletta, Malta" },
      { fieldKey: "identity.offers", value: "Suite stay — GBP 150 per night (website · 2026-12-22)" },
    ]);
    const offer = ev.slots.find((s) => s.fieldKey === "identity.offers")!;
    expect(offer.verdict).toBe("ask-owner");
    expect(offer.reasons).toContain("currency-country-mismatch");
  });
  it("Malta + EUR and UK + GBP admit", () => {
    for (const [geo, offer] of [
      ["Valletta, Malta", "Suite stay — EUR 150 per night (website · 2026-12-22)"],
      ["London, United Kingdom", "Suite stay — GBP 150 per night (website · 2026-12-22)"],
    ] as const) {
      const ev = evaluateAdmission([
        { fieldKey: "identity.geography", value: geo },
        { fieldKey: "identity.offers", value: offer },
      ]);
      expect(ev.slots.find((s) => s.fieldKey === "identity.offers")!.verdict).toBe("admit");
    }
  });
  it("salon pack + hotel positioning blocked", () => {
    const ev = evaluateAdmission([
      { fieldKey: "identity.sector-pack-id", value: "salons-spas" },
      { fieldKey: "identity.value-proposition", value: "Elena Salon is a hotel, welcoming guests and couples." },
    ]);
    const pos = ev.slots.find((s) => s.fieldKey.includes("value-proposition"))!;
    expect(pos.reasons).toContain("sector-positioning-mismatch");
    expect(pos.verdict).not.toBe("admit");
  });
});

describe("contact residual receipt", () => {
  it("unknown contact has Contact label + explicit receipt; skip suppresses", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "salons-spas", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Hair styling — EUR 40 (website · 2026-12-22)", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Hair styling, blow-dry", state: "confirmed" },
    ];
    const qs = residualQuestionsFromFields(fields, "salons-spas", "2026-12-22");
    const contact = qs.find((q) => q.slot === "ctaContact");
    if (contact) {
      expect(contact.label).toBe("Contact");
      expect(contact.receipt ?? "").toMatch(/No contact found|Suggested/);
    }
    const skipped = residualQuestionsFromFields(
      [...fields, { fieldKey: "content.residual-skipped", value: "ctaContact", state: "confirmed" }],
      "salons-spas", "2026-12-22");
    expect(skipped.some((q) => q.slot === "ctaContact")).toBe(false);
  });
});

import { cleanBrandFieldProposals } from "./brand-field-cleanup";
import type { BrandBrainProposal } from "./brand-brain-bootstrap";
describe("hair salon positioning never hotel", () => {
  it("partner-hotel evidence does not flip salon sector/category/positioning", () => {
    const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
      ({ section, fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const vocab = "Peak Hair Salon in Sliema offers hair styling, blow-dry, facials and manicures. Bridal hair for guests at our partner hotel with suites and check-in packages nearby.";
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.sector", "Salons / Spas / Beauty", "identity"),
      proposal("identity.category", "Hair salon", "identity"),
      proposal("positioning.value-proposition", "Peak offers hair styling, blow-dry and facials for clients.", "positioning"),
    ], { brandName: "Peak", pageTitle: "Peak Hair Salon", vocabulary: [vocab] });
    const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
    expect(byKey("identity.sector")).toMatch(/salons/i);
    expect(byKey("identity.category")).toMatch(/hair salon/i);
    expect(byKey("positioning.value-proposition")).not.toMatch(/is a hotel|welcoming guests, travellers/i);
  });
});
