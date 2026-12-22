import { describe, expect, it } from "vitest";
import { contactReceiptFromFields, freePosts, residualQuestions } from "./value-first";

/** Fresh 1df7f11: USD/EUR fragments GENERATED into draft copy;
 *  admission blocked drafts 2-3 but not draft 1. Suppression at
 *  generation must make all 3 drafts clean and saveable. */
describe("fresh 1df7f11 UI regression", () => {
  const brands = [
    ["DentalUnit", "clinics", "Dental implants — USD 900, teeth whitening — EUR 200, check-ups",
      "Dental implants — USD 900 (website · 2026-12-22)"],
    ["ZeroSei", "hospitality", "Set menu — EUR 25 / USD 27, traditional Maltese dishes",
      "Set menu — USD 27 per person (website · 2026-12-22)"],
    ["Sensara", "salons-spas", "Facials — GBP 60, manicures — EUR 30, hair styling",
      "Facials — GBP 60 (website · 2026-12-22)"],
    ["F45", "fitness-coaching", "Membership — USD 60, group classes — EUR 50, personal training",
      "Membership — USD 60 per month (website · 2026-12-22)"],
  ] as const;
  for (const [brand, pack, products, offer] of brands) {
    it(`${brand}: all 3 drafts clean, no foreign currency anywhere`, () => {
      const posts = freePosts(brand, [
        { fieldKey: "identity.sector-pack-id", value: pack, state: "confirmed" },
        { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
        { fieldKey: "identity.products-services", value: products, state: "confirmed" },
        { fieldKey: "identity.offers", value: offer, state: "confirmed" },
        { fieldKey: "audience.primary", value: "Local clients", state: "confirmed" },
      ]);
      expect(posts).toHaveLength(3);
      for (const p of posts)
        expect(`${p.headline} ${p.caption} ${p.why} ${p.cta}`).not.toMatch(/USD|GBP|\$|£/);
    });
  }
  it("legit EUR bound price still reaches every caption (EUR 25 and EUR 25/45)", () => {
    for (const offer of [
      "Set menu — EUR 25 per person (website · 2026-12-22)",
      "Set menu — EUR 25/45 (website · 2026-12-22)",
    ]) {
      const posts = freePosts("ZeroSei", [
        { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
        { fieldKey: "identity.geography", value: "Valletta, Malta", state: "confirmed" },
        { fieldKey: "identity.products-services", value: "Traditional Maltese dishes", state: "confirmed" },
        { fieldKey: "identity.offers", value: offer, state: "confirmed" },
      ]);
      expect(posts).toHaveLength(3);
      for (const p of posts) expect(p.caption).toMatch(/EUR 25/);
    }
  });
  it("EUR kept when a foreign fragment rides beside it", () => {
    const posts = freePosts("ZeroSei", [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Valletta, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Traditional Maltese dishes", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Set menu — EUR 25 / USD 27 per person (website · 2026-12-22)", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.caption).toContain("EUR 25");
      expect(p.caption).not.toMatch(/USD|27/);
    }
  });
  it("contact receipt present and persisted-derived", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Consultation — EUR 50 (website · 2026-12-22)", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dental implants, whitening", state: "confirmed" },
    ];
    const qs = residualQuestions(fields);
    expect(qs.find((q) => q.slot === "ctaContact")?.receipt ?? "")
      .toMatch(/No contact found/);
    expect(contactReceiptFromFields(fields).status).toBe("unknown");
    expect(contactReceiptFromFields([
      ...fields,
      { fieldKey: "content.residual-skipped", value: "ctaContact", state: "confirmed" },
    ]).status).toBe("skipped");
  });
});
