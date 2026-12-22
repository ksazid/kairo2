/** Fresh f069237 UI layer: glued name, TEST leak, tagline offer,
 *  cross-brand fields, town encoding, residual skip persistence. */
import { describe, expect, it } from "vitest";
import { freePosts, isJunkOfferSuggestion, residualQuestions, RESIDUAL_SKIPPED_FIELD } from "./value-first";

const field = (fieldKey: string, value: string, state = "confirmed", brandId?: string) =>
  ({ fieldKey, value, state, ...(brandId ? { brandId } : {}) });

describe("fresh f069237 free posts", () => {
  it("glued + TEST-labelled brand never reaches headline/caption/CTA", () => {
    const posts = freePosts("TEST f069237 Hotel - GeorgeHotel", [
      field("identity.sector-pack-id", "hotels-experiences"),
      field("identity.products-services", "Hotel stays and rooms"),
      field("identity.geography", "San %C4%A0wann, Malta"),
      field("audience.primary", "Couples and leisure travellers"),
    ], "brand-a");
    expect(posts.length).toBe(3);
    for (const post of posts) {
      expect(`${post.headline} ${post.caption} ${post.cta}`).not.toMatch(/TEST|f069237|GeorgeHotel|%C4/);
      expect(post.caption).toContain("George Hotel");
    }
    expect(posts[0]!.caption).toContain("San Gwann");
  });
  it("tagline offer yields no drafts; foreign-brand fields ignored", () => {
    expect(isJunkOfferSuggestion("Welcome to a home away from home")).toBe(true);
    const posts = freePosts("George Hotel", [
      field("identity.sector-pack-id", "hotels-experiences", "confirmed", "brand-a"),
      field("identity.products-services", "Dental implants", "confirmed", "brand-b"),
    ], "brand-a");
    expect(posts).toEqual([]);
  });
  it("persisted residual skip is honoured after reload", () => {
    const fields = [
      field("identity.sector-pack-id", "hotels-experiences"),
      field("identity.geography", "Malta"),
      field(RESIDUAL_SKIPPED_FIELD, "location"),
    ];
    expect(residualQuestions(fields).some((q) => q.slot === "location")).toBe(false);
  });
});
