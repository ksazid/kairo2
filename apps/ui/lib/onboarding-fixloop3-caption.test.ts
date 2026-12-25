/** Fixloop3 Slice C caption repetition (QA e78a852 Slice C):
 *  proof8311 LivingWell caption repeated "Gym memberships" 2x —
 *  the expertise product became "Gym memberships and classes", so
 *  the offer became a SUBSET of the product and the old dedupe
 *  (offer starts with / equals product only) missed it. */
import { describe, expect, it } from "vitest";
import { freePosts, type BrainFieldLike } from "./value-first";

const count = (text: string, phrase: string) =>
  text.toLowerCase().split(phrase.toLowerCase()).length - 1;

describe("offer subset of product never repeats in captions", () => {
  it("LivingWell: offer inside expertise product deduped", () => {
    const posts = freePosts("LivingWell", [
      { fieldKey: "identity.products-services", value: "Gym memberships, Personal training, Group classes", state: "confirmed" },
      { fieldKey: "identity.geography", value: "St Julian's, Malta", state: "confirmed" },
      { fieldKey: "identity.sector-pack-id", value: "fitness-coaching", state: "confirmed" },
      { fieldKey: "identity.category", value: "Gym", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Gym memberships (website · 2026-12-23)", state: "confirmed" },
    ] as BrainFieldLike[]);
    expect(posts).toHaveLength(3);
    for (const p of posts)
      expect(count(p.caption, "gym memberships"), p.caption).toBeLessThanOrEqual(1);
  });

  it("offer equal to a later specific item deduped in carousel", () => {
    const posts = freePosts("LivingWell", [
      { fieldKey: "identity.products-services", value: "Personal training, Gym memberships, Group classes", state: "confirmed" },
      { fieldKey: "identity.geography", value: "St Julian's, Malta", state: "confirmed" },
      { fieldKey: "identity.sector-pack-id", value: "fitness-coaching", state: "confirmed" },
      { fieldKey: "identity.category", value: "Gym", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Group classes (website · 2026-12-23)", state: "confirmed" },
    ] as BrainFieldLike[]);
    expect(posts).toHaveLength(3);
    for (const p of posts)
      expect(count(p.caption, "group classes"), p.caption).toBeLessThanOrEqual(1);
  });

  it("priced subset offer keeps its price, name not repeated", () => {
    const posts = freePosts("LivingWell", [
      { fieldKey: "identity.products-services", value: "Gym memberships, Personal training, Group classes", state: "confirmed" },
      { fieldKey: "identity.geography", value: "St Julian's, Malta", state: "confirmed" },
      { fieldKey: "identity.sector-pack-id", value: "fitness-coaching", state: "confirmed" },
      { fieldKey: "identity.category", value: "Gym", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Gym memberships — EUR 30 (website · 2026-12-23)", state: "confirmed" },
    ] as BrainFieldLike[]);
    expect(posts).toHaveLength(3);
    expect(posts[0]?.caption).toMatch(/EUR 30/);
    for (const p of posts)
      expect(count(p.caption, "gym memberships"), p.caption).toBeLessThanOrEqual(1);
  });
});
