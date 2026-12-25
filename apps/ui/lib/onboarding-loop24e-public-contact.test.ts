/**
 * Loop24 Slice E: confirmed public contact reuses in
 * draft 1 CTA + caption (source labelled in why, never in
 * publishable copy) per sector; suggested/private/IBAN/
 * placeholder/malformed contact never reaches any draft
 * surface and the generic sector CTA stays. Local only.
 */
import { describe, expect, it } from "vitest";
import { freePosts, type BrainFieldLike } from "./value-first";

const PLACES_QUOTE = "Powered by Google · match 88/100 · "
  + "slot ctaContact · Suggested — owner must confirm.";
const SECTORS = [
  ["clinics", "Pearl Dental", "Dental checkups, Implants",
    "Book an appointment"],
  ["hospitality", "Pearl Kitchen", "Fresh pasta, Grilled fish",
    "Book a table"],
  ["hotels-experiences", "Harbour Hotel", "Suites, Sea-view rooms",
    "Check availability"],
  ["real-estate", "Pearl Estates", "Apartments, Penthouses",
    "Book a viewing"],
  ["salons-spas", "Pearl Studio", "Haircuts, Colour treatments",
    "Book an appointment"],
  ["fitness-coaching", "Pearl Fitness",
    "Personal training, Strength classes", "Start training"],
] as const;
const fieldsFor = (pack: string, product: string,
  contact?: BrainFieldLike): BrainFieldLike[] => [
  { fieldKey: "identity.sector-pack-id", value: pack,
    state: "confirmed" },
  { fieldKey: "identity.products-services", value: product,
    state: "confirmed" },
  { fieldKey: "audience.primary", value: "People nearby",
    state: "confirmed" },
  ...(contact ? [contact] : []),
];
const contactField = (value: string, state = "confirmed",
  evidenceQuote?: string): BrainFieldLike => ({
  fieldKey: "identity.contact", value, state,
  ...(evidenceQuote ? { evidenceQuote } : {}),
});

describe("loop24e freePosts public contact CTA/caption", () => {
  for (const [pack, brand, product, verb] of SECTORS) {
    it(`${pack}: Places confirmed phone in CTA+caption, label in why`, () => {
      const posts = freePosts(brand, fieldsFor(pack, product,
        contactField("2138 1234", "confirmed", PLACES_QUOTE)));
      expect(posts).toHaveLength(3);
      expect(posts[0]?.cta).toBe(`${verb} — call 2138 1234`);
      expect(posts[0]?.caption)
        .toContain(`${verb} — call 2138 1234.`);
      expect(posts[0]?.why).toContain("Public contact");
      expect(posts[0]?.why).toContain("Google Places");
      expect(posts[0]?.why).toContain("owner-confirmed");
      // Source label never in publishable copy; contact
      // rides draft 1 only, not every card.
      expect(posts[0]?.caption).not.toContain("Google Places");
      expect(posts[1]?.caption).not.toContain("2138 1234");
      expect(posts[2]?.cta).not.toContain("2138 1234");
    }, 60_000);
    it(`${pack}: no/suggested/bad contact keeps generic CTA, no leak`, () => {
      const generic = freePosts(brand,
        fieldsFor(pack, product));
      expect(generic[0]?.cta).toBe(verb);
      for (const bad of [
        contactField("2138 1234", "inferred", PLACES_QUOTE),
        contactField("private mobile 9912 3456"),
        contactField("MT84MALT01100001234567890123456"),
        contactField("TODO"),
        contactField("2138 12"),
      ]) {
        const posts = freePosts(brand,
          fieldsFor(pack, product, bad));
        expect(posts[0]?.cta, bad.value).toBe(verb);
        const surfaces = posts.map((p) =>
          `${p.headline} ${p.caption} ${p.cta} ${p.why}`)
          .join(" ");
        expect(surfaces, bad.value).not.toContain("9912");
        expect(surfaces, bad.value).not.toContain("MT84");
        expect(surfaces, bad.value).not.toContain("TODO");
        expect(surfaces, bad.value).not.toContain("2138");
      }
    }, 60_000);
  }
  it("owner-confirmed public email reuses with owner label", () => {
    const posts = freePosts("Harbour Hotel",
      fieldsFor("hotels-experiences", "Suites, Sea-view rooms",
        contactField("stay@harbourhotel.mt")));
    expect(posts[0]?.cta)
      .toBe("Check availability — email stay@harbourhotel.mt");
    expect(posts[0]?.caption)
      .toContain("email stay@harbourhotel.mt");
    expect(posts[0]?.why)
      .toContain("owner-confirmed public");
  }, 60_000);
});
