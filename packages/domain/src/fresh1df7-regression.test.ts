/** Fresh 1df7f11 proof defects: generated price garble, admission
 *  inconsistency, positioning nav garble, blank media, contact
 *  receipt absent. */
import { describe, expect, it } from "vitest";
import { evaluateAdmission, evaluateDraftAdmission } from "./admission-eval";
import {
  expectedCurrencyForGeography, isNavMenuGarble, suppressPriceFragments,
} from "./extraction-quality-gate";
import { contactReceiptFromFields, residualQuestionsFromFields } from "./brand-brain-wiring";
import { cleanBrandFieldProposals } from "./brand-field-cleanup";
import type { BrandBrainProposal } from "./brand-brain-bootstrap";
import { sectorMediaQueries } from "./final-fix";
import { fillTemplate } from "./restaurant-templates";

describe("generation-time price suppression", () => {
  it("foreign fragments suppressed, bound EUR price kept", () => {
    expect(suppressPriceFragments("Set menu — EUR 25 / USD 27 per person", "EUR"))
      .toBe("Set menu — EUR 25 per person");
    expect(suppressPriceFragments("Set menu — GBP 22 per person", "EUR"))
      .toBe("Set menu");
    expect(suppressPriceFragments("Dental implants USD 900, whitening — EUR 200", "EUR"))
      .toBe("Dental implants, whitening — EUR 200");
    expect(suppressPriceFragments("Suite stay — 180 EUR / 150 GBP per night", "EUR"))
      .toBe("Suite stay — 180 EUR per night");
    expect(suppressPriceFragments("Membership from USD 60 per month", "EUR"))
      .toBe("Membership");
  });
  it("legit EUR bound prices pass untouched", () => {
    expect(suppressPriceFragments("Set menu — EUR 25 per person", "EUR"))
      .toBe("Set menu — EUR 25 per person");
    expect(suppressPriceFragments("Set menu — EUR 25/45", "EUR"))
      .toBe("Set menu — EUR 25/45");
    expect(suppressPriceFragments("Consultation €50", "EUR")).toBe("Consultation €50");
  });
  it("multi-currency splice with unknown geography loses every fragment", () => {
    expect(suppressPriceFragments("Implants — EUR 800 / USD 900")).toBe("Implants");
    expect(suppressPriceFragments("Implants — EUR 800")).toBe("Implants — EUR 800");
  });
  it("null strips every price (brand/audience/geography fragments)", () => {
    expect(suppressPriceFragments("Local diners USD 900", null)).toBe("Local diners");
  });
  it("Malta towns expect EUR even without the country word", () => {
    expect(expectedCurrencyForGeography("Sliema")).toBe("EUR");
    expect(expectedCurrencyForGeography("Valletta, Malta")).toBe("EUR");
    expect(expectedCurrencyForGeography("London, United Kingdom")).toBe("GBP");
    expect(expectedCurrencyForGeography("Somewhere")).toBeUndefined();
  });
  it("template variants compose clean, identically for every variant", () => {
    const variants = fillTemplate("hero-dish", {
      brandName: "ZeroSei", products: ["Set menu — EUR 25 / USD 27"],
      location: "Valletta, Malta",
      offers: [{ name: "Set menu", price: "EUR 25", channel: "website", observedDate: "2026-12-22" }],
    } as never);
    expect(variants.length).toBeGreaterThan(0);
    for (const v of variants) {
      expect(`${v.slots.headline} ${v.caption} ${v.slots.price}`).not.toMatch(/USD|27/);
      expect(v.truth.pass).toBe(true);
    }
  });
});

describe("admission consistency", () => {
  it("same garble, same verdict in every draft slot (fresh6322: repair, not block)", () => {
    for (const caption of [
      "Dental implants — EUR 800 / USD 900 at DentalUnit in Malta.",
      "Start with dental implants — EUR 800 / USD 900.",
      "Guide: implants — EUR 800 / USD 900, whitening, check-ups.",
    ]) {
      const ev = evaluateDraftAdmission(
        { title: "Implants", caption }, { geography: "Valletta, Malta" });
      expect(ev.verdict).toBe("repair");
      expect(ev.slots.flatMap((s) => s.reasons)).toContain("price-garble");
    }
  });
  it("Malta single foreign price repairs out, never admits as-is", () => {
    const ev = evaluateDraftAdmission(
      { title: "Implants", caption: "Dental implants — USD 900 at DentalUnit." },
      { geography: "Valletta, Malta" });
    expect(ev.verdict).toBe("repair");
    expect(ev.slots.flatMap((s) => s.reasons)).toContain("currency-country-mismatch");
  });
  it("legit EUR caption admits", () => {
    const ev = evaluateDraftAdmission(
      { title: "Set menu", caption: "Set menu — EUR 25 per person at ZeroSei." },
      { geography: "Valletta, Malta" });
    expect(ev.verdict).toBe("admit");
  });
});

describe("positioning nav garble", () => {
  const nav = "Sensara is a beauty salon in Malta. Home Treatments Prices Gallery Contact Book Now";
  it("embedded menu list is nav garble; ordinary prose is not", () => {
    expect(isNavMenuGarble(nav)).toBe(true);
    expect(isNavMenuGarble("Home About Contact")).toBe(true);
    expect(isNavMenuGarble("Home | About | Services | Contact")).toBe(true);
    expect(isNavMenuGarble(
      "Sensara is a beauty salon offering facials, treatments and classes for local clients.")).toBe(false);
    expect(isNavMenuGarble(
      "ZeroSei is a restaurant serving Maltese dishes, with rooms for groups and a gallery of local art.")).toBe(false);
  });
  it("admission gates positioning nav junk like offer nav junk", () => {
    const ev = evaluateAdmission([
      { fieldKey: "positioning.value-proposition", value: nav },
    ]);
    expect(ev.slots[0]!.reasons).toContain("positioning-nav-junk");
    expect(ev.slots[0]!.verdict).not.toBe("admit");
  });
  it("cleanup drops nav positioning to Unknown", () => {
    const proposal = (fieldKey: string, value: string): BrandBrainProposal =>
      ({ section: "positioning", fieldKey, value, sourceIds: ["s"], evidence: "quote-derived", evidenceQuote: value });
    const cleaned = cleanBrandFieldProposals(
      [proposal("positioning.value-proposition", nav)],
      { brandName: "Sensara", pageTitle: "Sensara", vocabulary: ["Sensara beauty salon Malta facials"] });
    const pos = cleaned.find((i) => i.fieldKey === "positioning.value-proposition");
    expect(pos?.value ?? "").not.toMatch(/Home Treatments Prices/);
  });
});

describe("contact receipt", () => {
  const open = [
    { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
    // town, price and service all open: contact must not slice off
    { fieldKey: "identity.products-services", value: "Dental treatments", state: "confirmed" },
  ];
  it("receipt present even when contact ranks out of max 3; question follows", () => {
    const qs = residualQuestionsFromFields(open, "clinics", "2026-12-22");
    expect(qs.length).toBeLessThanOrEqual(3);
    // Town+price+service open: contact question ranks out, but the
    // receipt the panel shows is still derivable (was absent).
    expect(contactReceiptFromFields(open).receipt).toMatch(/No contact found/);
    const answered = residualQuestionsFromFields([
      ...open,
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Consultation — EUR 50 (website · 2026-12-22)", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dental implants, whitening", state: "confirmed" },
    ], "clinics", "2026-12-22");
    const contact = answered.find((q) => q.slot === "ctaContact");
    expect(contact).toBeDefined();
    expect(contact!.label).toBe("Contact");
    expect(contact!.receipt ?? "").toMatch(/No contact found/);
  });
  it("generic pack still asks contact with receipt", () => {
    const qs = residualQuestionsFromFields(
      [{ fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" }],
      "generic", "2026-12-22");
    expect(qs.find((q) => q.slot === "ctaContact")?.receipt ?? "").toMatch(/No contact found/);
  });
  it("receipt derives from persisted fields: unknown, skipped, suggested, confirmed", () => {
    expect(contactReceiptFromFields(open).status).toBe("unknown");
    expect(contactReceiptFromFields([
      ...open, { fieldKey: "content.residual-skipped", value: "ctaContact", state: "confirmed" },
    ])).toMatchObject({ status: "skipped" });
    expect(contactReceiptFromFields([
      ...open, { fieldKey: "identity.contact", value: "+356 2100 0000", state: "inferred" },
    ]).status).toBe("suggested");
    expect(contactReceiptFromFields([
      ...open, { fieldKey: "identity.contact", value: "+356 2100 0000", state: "confirmed" },
    ]).status).toBe("confirmed");
    // Skip suppresses the question but the receipt remains derivable.
    const skipped = residualQuestionsFromFields([
      ...open, { fieldKey: "content.residual-skipped", value: "ctaContact", state: "confirmed" },
    ], "clinics", "2026-12-22");
    expect(skipped.some((q) => q.slot === "ctaContact")).toBe(false);
  });
});

describe("sector media fallback queries", () => {
  it("every demo pack incl. fitness has sector stock queries", () => {
    for (const pack of ["clinics", "hotels-experiences", "hospitality",
      "real-estate", "salons-spas", "fitness-coaching"])
      expect(sectorMediaQueries(pack).length, pack).toBeGreaterThan(0);
  });
});
