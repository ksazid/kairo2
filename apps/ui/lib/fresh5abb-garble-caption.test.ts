/**
 * Extra batch: price/offer garble reached captions (Floriana/
 * Vivaldi/Avenue/Regent/Challenger). Generation gate must strip
 * garble clauses from every draft surface; legit bound price
 * still reaches captions once.
 */
import { describe, expect, it } from "vitest";
import { freePosts, hasGarbleClause } from "./value-first";

const fields = (offers: string, products: string) => [
  { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed", section: "identity" },
  { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed", section: "identity" },
  { fieldKey: "identity.contact", value: "Message us on WhatsApp", state: "confirmed", section: "identity" },
  { fieldKey: "identity.products-services", value: products, state: "confirmed", section: "identity" },
  { fieldKey: "identity.offers", value: offers, state: "confirmed", section: "identity" },
];

describe("extra-batch garble captions (UI generation)", () => {
  it("price-list splice offer never reaches any caption/headline/why", () => {
    const posts = freePosts("Acme Dental", fields(
      "Implants EUR 800, crowns EUR 400, whitening EUR 200 (website · 2026-12-22)",
      "Dental implants, orthodontics"));
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(hasGarbleClause(p.caption), p.caption).toBe(false);
      expect(p.caption).not.toMatch(/EUR (?:800|400|200)/);
      expect(hasGarbleClause(p.headline)).toBe(false);
      expect(hasGarbleClause(p.why)).toBe(false);
    }
  });
  it("priced product parts do not repeat prices in specific-list captions", () => {
    const posts = freePosts("Acme Dental", fields(
      "Dental consultation — EUR 65 (website · 2026-12-22)",
      "Implants EUR 800, Crowns EUR 400, Whitening EUR 200"));
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.caption).not.toMatch(/EUR (?:800|400|200)/);
      expect(hasGarbleClause(p.caption), p.caption).toBe(false);
    }
    // Legit provenanced price still reaches captions.
    expect(posts.some((p) => p.caption.includes("EUR 65"))).toBe(true);
  });
  it("semicolon splice + lowercase urgency never reach captions", () => {
    for (const offers of [
      "Implants EUR 800; crowns EUR 400; whitening EUR 200 (website · 2026-12-22)",
      "50% off today only book now (website · 2026-12-22)",
    ]) {
      const posts = freePosts("Acme Dental", fields(
        offers, "Dental implants, orthodontics"));
      expect(posts).toHaveLength(3);
      for (const p of posts) {
        expect(p.caption).not.toMatch(/EUR (?:800|400|200)|50% off|today only/i);
        expect(hasGarbleClause(p.caption), p.caption).toBe(false);
      }
    }
  });
  it("garble product part drops whole, never price-stripped into a fragment", () => {
    const posts = freePosts("Acme Dental", fields(
      "Dental consultation — EUR 65 (website · 2026-12-22)",
      "Whitening — EUR 997 whiteni, Website price — EUR 998, Dental implants"));
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.caption).not.toMatch(/whiteni(?!ng)|Website price|EUR 99[78]/);
      expect(p.headline).not.toMatch(/whiteni(?!ng)|Website price/);
      expect(hasGarbleClause(p.caption), p.caption).toBe(false);
    }
    expect(posts.some((p) => p.caption.includes("EUR 65"))).toBe(true);
  });
  it("caps/ellipsis garble offer suppressed, drafts still generated clean", () => {
    const posts = freePosts("Acme Dental", fields(
      "50% OFF TODAY ONLY BOOK NOW (website · 2026-12-22)",
      "Dental implants, orthodontics"));
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.caption).not.toMatch(/50% OFF|TODAY ONLY/);
      expect(hasGarbleClause(p.caption), p.caption).toBe(false);
    }
  });
});
