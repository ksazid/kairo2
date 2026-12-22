import { describe, expect, it } from "vitest";
import { freePosts } from "./value-first";

/** Fresh 5d3e78: EUR product + GBP offer composed garble blocked save. */
describe("fresh 5d3e78 UI regression", () => {
  it("restaurant EUR product + GBP offer: 3 posts, no GBP, saveable copy", () => {
    const posts = freePosts("21Avenue", [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Valletta, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Set menu — EUR 25, traditional Maltese dishes", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Set menu — GBP 22 per person (website · 2026-12-22)", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Local diners", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    for (const p of posts) expect(`${p.headline} ${p.caption}`).not.toMatch(/GBP/);
  });
  it("hotel amount-first splice never reaches captions", () => {
    const posts = freePosts("Nordic", [
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Suite stays, breakfast", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Suite stay — 180 EUR / 150 GBP per night (website · 2026-12-22)", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    for (const p of posts) expect(p.caption).not.toMatch(/GBP|150/);
  });
  it("legit EUR price still reaches caption", () => {
    const posts = freePosts("Wigi", [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Valletta, Malta", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Traditional Maltese dishes", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Set menu — EUR 25 per person (website · 2026-12-22)", state: "confirmed" },
    ]);
    expect(posts.some((p) => p.caption.includes("EUR 25"))).toBe(true);
  });
});
