/** Fixloop31 Slice B (builder): stock attribution is
 *  ALWAYS exactly "Licensed stock", no claim/credit
 *  tail, any caption/credit/head, all 5 demo sectors.
 *  Explicit upload owner, explicit generate ai, zero
 *  refs none; caption never decides. SQL 0094
 *  successor, 0066-0093 byte-identical. Local only,
 *  hybrid flag OFF, builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  captionWithoutStockAttribution,
  mediaSourceFromAttribution, mediaSourceFromRefs,
  mediaSourceLabel, resolveMediaSource,
  sanitizeStockAttribution, STOCK_ATTRIBUTION,
} from "./media-source";
import { pickOnboardingMedia } from "./onboarding-rebuild";

const SECTORS = [
  ["clinics", "Dental implants in Mosta"],
  ["hotels", "Sea-view rooms in St Julian's"],
  ["restaurants", "Fresh pasta in Valletta"],
  ["real-estate", "Penthouse in Sliema"],
  ["salons", "Balayage in Birkirkara"],
] as const;
/* QA 4a522fa Slice B leaked heads + legit credits:
   every one must collapse to exactly Licensed stock
   on a structured-stock surface. */
const CLAIMS = [
  "Our photo", "Team photo", "Clinic photo",
  "Hotel's own image", "Restaurant photo by Mario",
  "Agency listing photo", "Proprietor photo",
  "In-house photo", "Original photo", "Real photo",
  "Actual photo", "Photo taken by our team",
  "Shot on site", "Image: ours",
  "Picture courtesy of owner", "Digitally created",
  "Virtual", "Render", "Your photo", "Brand photo",
  "Owner photo", "AI image", "Photo by Jane Doe on Unsplash",
  "Licensed stock · Jane Doe", "Jane Doe", "Unsplash",
  "Sample imagery · Our photo",
  "Licensed stock · Hotel's own image · Mario", "",
];
const ownerRefs = [{ id: "o", kind: "image", source: "uploaded" }];
const genRefs = [{ id: "a", kind: "image", source: "generated" }];
const stockRefs = [{ id: "s", kind: "image", source: "stock" }];
const unknownRefs = [{ id: "x", kind: "image" }];

describe("stock attribution exactly Licensed stock (loop31 B)", () => {
  it.each(SECTORS)("%s: every claim/credit collapses", (_sector, title) => {
    for (const claim of CLAIMS) {
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
      expect(STOCK_ATTRIBUTION).toBe("Licensed stock");
      const caption = `${title}\nSample imagery · ${claim}`;
      const stock = resolveMediaSource({
        caption, refs: stockRefs, mediaAttribution: claim });
      expect(stock, claim).toEqual({ mediaSource: "stock",
        mediaAttribution: "Licensed stock" });
      expect(mediaSourceLabel(stock), claim)
        .toBe("Sample imagery · Licensed stock");
      expect(resolveMediaSource({ mediaSource: "stock",
        mediaAttribution: claim }), claim).toEqual({
        mediaSource: "stock",
        mediaAttribution: "Licensed stock" });
      expect(mediaSourceFromRefs(unknownRefs, undefined, claim),
        claim).toEqual({ mediaSource: "stock",
        mediaAttribution: "Licensed stock" });
      /* Structured refs still decide source; the claim
         in caption/attribution never promotes. */
      expect(resolveMediaSource({ caption, refs: ownerRefs,
        mediaAttribution: claim }).mediaSource, claim)
        .toBe("owner");
      expect(resolveMediaSource({ caption, refs: genRefs,
        mediaAttribution: claim }).mediaSource, claim)
        .toBe("ai");
      expect(resolveMediaSource({ caption, refs: [],
        mediaAttribution: claim }).mediaSource, claim)
        .toBe("none");
      expect(captionWithoutStockAttribution(caption))
        .toBe(caption.trimEnd());
    }
    expect(mediaSourceLabel({ mediaSource: "stock" }))
      .toBe("Sample imagery · Licensed stock");
    expect(mediaSourceLabel({ mediaSource: "owner" }))
      .toBe("Your photo");
    expect(mediaSourceLabel({ mediaSource: "ai" }))
      .toBe("AI image");
  });

  it("attribution alone: claim stock exact, explicit generate ai", () => {
    for (const claim of CLAIMS.filter((c) => c
      && !["Digitally created", "Virtual", "Render",
        "AI image"]
        .includes(c))) {
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
    }
    for (const token of ["ai", "generated", "genai",
      "Midjourney", "digitally created"]) {
      expect(mediaSourceFromAttribution(token), token)
        .toEqual({ mediaSource: "ai" });
    }
  });

  it("onboarding stock label carries no supplied tail", () => {
    for (const claim of CLAIMS) {
      const picked = pickOnboardingMedia("clinics", [],
        [{ url: "https://images.unsplash.com/photo-1",
          alt: "dental clinic treatment room",
          attribution: claim }]);
      if (picked.kind === "stock")
        expect(picked.label, claim)
          .toBe("Sample imagery · Licensed stock");
    }
  });
});

describe("SQL 0094 stock attribution exact parity (loop31 B)", () => {
  const read = (rel: string) => readFileSync(
    new URL(`../../../${rel}`, import.meta.url), "utf8");
  const sql = read(
    "apps/api/migrations/0094_content_version_media_source_stock_attribution_exact_parity.sql");
  it("generated successor, exact attribution, prior byte-identical", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("loop31 Slice B");
    expect(sql).toContain("0066-0093 are left byte-identical");
    expect(sql).toContain(
      "0090 + 0091 + 0092 + 0093 + 0094");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(100_000);
    const hash = createHash("sha256").update(read(
      "apps/api/migrations/0093_content_version_media_source_stock_attribution_head_parity.sql"))
      .digest("hex");
    expect(hash).toBe(
      "c0d3f3d84d41e0ebe7d6bf199962d55c1c83291c65cb7a10a0a56bb21e0c7ef3");
  });
});
