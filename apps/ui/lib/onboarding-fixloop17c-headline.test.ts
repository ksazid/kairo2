import { describe, expect, it } from "vitest";
import { freePosts } from "./value-first";

// Fix-loop17 Slice C (QA bb66961 UI 757/758): a long single
// offer phrase headlined with its extracted specific
// ("Seasonal tasting menus at Harbour Club") instead of
// clamping to the sector phrase. Headline <=60, caption
// keeps the confirmed fact, short specific list untouched.
describe("fixloop17c long-offer headline clamp", () => {
  it("long single offer phrase headlines sector phrase", () => {
    const posts = freePosts("Harbour Club", [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Seasonal tasting menus and chef-led private dining experiences in Valletta Malta", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Local diners", state: "confirmed" },
    ] as never);
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.headline.length).toBeLessThanOrEqual(60);
    }
    expect(posts[0]?.headline)
      .toBe("Good food, made to be shared");
    expect(posts[0]?.caption)
      .toContain("Seasonal tasting menus");
  });

  it("short specific offer headline is untouched", () => {
    const posts = freePosts("Harbour Club", [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Seasonal tasting menus", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Local diners", state: "confirmed" },
    ] as never);
    expect(posts[0]?.headline)
      .toContain("Seasonal tasting menus");
  });
});
