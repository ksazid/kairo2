import { describe, expect, it } from "vitest";
import { decodePreviewMedia, freePosts, residualQuestions } from "./value-first";

/** Fresh 35013b5: garble captions, town missing, media placeholder. */
describe("fresh 35013b5 UI regression", () => {
  it("hotel multi-currency garble never reaches captions even if confirmed", () => {
    const posts = freePosts("Palazzo Castagna", [
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Suite stays, breakfast", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Palazzo suite stay — EUR 1,200 / GBP 1,000 per night (website · 2026-12-22)", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Couples and leisure travellers", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(p.caption).not.toMatch(/GBP|1,200/);
      expect(p.headline).not.toMatch(/GBP|1,200/);
    }
  });
  it("clinic caps-splice garble product never reaches captions; legit EUR 65 does", () => {
    const garble = freePosts("MySmile", [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dental treatments", state: "confirmed" },
      { fieldKey: "identity.offers", value: "FREE CONSULTATION BOOK YOUR SMILE CHECK TODAY — EUR 65 (website · 2026-12-22)", state: "confirmed" },
    ]);
    for (const p of garble) expect(p.caption).not.toMatch(/FREE CONSULTATION|EUR 65/);
    const legit = freePosts("MySmile", [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Dental treatments", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Dental consultation — EUR 65 (website · 2026-12-22)", state: "confirmed" },
    ]);
    expect(legit.some((p) => p.caption.includes("EUR 65"))).toBe(true);
  });
  it("town residual named + typed when geography is country-only", () => {
    const qs = residualQuestions([
      { fieldKey: "identity.sector-pack-id", value: "fitness-coaching", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Malta", state: "confirmed" },
    ]);
    const loc = qs.find((q) => q.slot === "location");
    expect(loc?.question).toMatch(/town/i);
    expect(loc?.options).toEqual([]);
  });
  it("persisted preview-media decodes after reload incl. legacy truncation", () => {
    const assets = Array.from({ length: 6 }, (_, i) => ({
      id: `id-${i}`, url: `https://images.unsplash.com/photo-${i}?ixid=${"z".repeat(720)}`,
      attribution: `Photo by Someone ${i} on Unsplash`,
    }));
    const legacy = JSON.stringify(assets).slice(0, 4000);
    const decoded = decodePreviewMedia(legacy);
    expect(decoded.length).toBeGreaterThanOrEqual(3);
    expect(decoded[0]!.url).toContain("images.unsplash.com");
  });
});
