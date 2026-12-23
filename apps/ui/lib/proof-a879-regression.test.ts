import { describe, expect, it } from "vitest";
import { freePosts, type BrainFieldLike } from "./value-first";

/* Proof a879 UI: wrong CTA (suggested pack ignored), sample
   credit contamination in generated copy. */
const fields = (pack: string, product: string): BrainFieldLike[] => [
  { fieldKey: "identity.products-services", value: product, state: "confirmed" },
  { fieldKey: "identity.geography", value: "Valletta, Malta", state: "confirmed" },
  // Suggested pack only — CTA must still be sector-correct.
  { fieldKey: "identity.sector-pack-id", value: pack, state: "inferred" },
];

describe("proof a879 sector CTA + sample credits", () => {
  it.each([
    ["hotels-experiences", "Rooms and suites", "Check availability"],
    ["real-estate", "Property sales and rentals", "Book a viewing"],
    ["fitness-coaching", "Gym memberships", "Start training"],
    ["clinics", "Dental checkups", "Book an appointment"],
    ["hospitality", "Seasonal tasting menus", "Book a table"],
  ])("%s CTA is %s, never Book a table by default", (pack, product, cta) => {
    const posts = freePosts("Salini", fields(pack, product));
    expect(posts).toHaveLength(3);
    expect(posts[0]?.cta).toBe(cta);
    if (pack !== "hospitality") {
      for (const p of posts) expect(p.cta).not.toBe("Book a table");
    }
  });
  it("sample credit never reaches generated copy", () => {
    const posts = freePosts("Cockneys", [
      ...fields("hospitality", "Seasonal tasting menus"),
      { fieldKey: "identity.offers", state: "confirmed",
        value: "Seasonal tasting menus. Photo by Jane Doe on Unsplash." },
    ]);
    expect(posts).toHaveLength(3);
    for (const p of posts) {
      expect(`${p.headline} ${p.caption} ${p.why} ${p.cta}`)
        .not.toMatch(/Unsplash|Jane Doe|Photo by/);
    }
  });
});
