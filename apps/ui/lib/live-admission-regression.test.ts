/**
 * Live partial regression (UI): claims garble rendered, blocked
 * claim product blocked restaurant saves, Places town typed-only.
 */
import { describe, expect, it } from "vitest";
import { doDont, freePosts, residualQuestions, type BrainFieldLike } from "./value-first";

const f = (fieldKey: string, value: string, state = "confirmed", evidenceQuote?: string): BrainFieldLike =>
  ({ fieldKey, value, state, ...(evidenceQuote ? { evidenceQuote } : {}) });

describe("live admission UI", () => {
  it("garbled claims list never renders; clean warning list does", () => {
    expect(doDont([f("boundaries.claims-to-avoid", "Home, About, Menu, Gallery, Reviews, Contact")]).claims).toBe("");
    expect(doDont([f("boundaries.claims-to-avoid", "Verify before repeating: best in Malta")]).claims)
      .toContain("best in Malta");
  });

  it("blocked-claim product never reaches headline/caption", () => {
    const posts = freePosts("Commando", [
      f("identity.sector-pack-id", "hospitality"),
      f("identity.products-services", "Best in Malta dining, fresh fish"),
      f("audience.primary", "Local diners"),
      f("identity.geography", "Valletta, Malta"),
    ]);
    expect(posts.length).toBe(3);
    for (const post of posts) {
      expect(`${post.headline} ${post.caption}`.toLowerCase()).not.toContain("best in malta");
    }
    expect(posts[0]?.caption).toContain("Valletta");
  });

  it("Places town is a tap option with Powered by Google receipt", () => {
    const qs = residualQuestions([
      f("identity.geography", "Malta", "inferred"),
      f("identity.sector-pack-id", "hotels-experiences", "inferred"),
      f("identity.places-fallback", "suggested|live|attempted|St Julian's|88", "inferred",
        "Powered by Google · match 88/100 · town St Julian's · Suggested — owner must confirm."),
    ]);
    const town = qs.find((q) => q.slot === "location");
    expect(town?.options).toEqual(["St Julian's, Malta"]);
    expect(town?.receipt).toContain("Powered by Google");
  });
});
