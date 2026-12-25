/** Fixloop29 Slice B (MAKE EASY, builder): caption
 *  provenance classification REMOVED. Caption text
 *  never decides owner/ai/stock -- sentence captions,
 *  actor names, virtual/CGI words, JSON caption keys
 *  (developerRender/virtualConcierge/supplier) are
 *  all ignored. Media source is ONLY structured:
 *  explicit upload = owner, explicit generate = ai,
 *  everything else with media = labelled stock,
 *  zero refs = none. SQL 0092 stock-default parity,
 *  single-source generated, 0066-0091 byte-identical.
 *  Local only, hybrid flag OFF, builder not QA. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  acquisitionLabelClass, attributionIndicatesAi,
  captionWithoutStockAttribution,
  contentWithoutStockAttribution, isExplicitAiValue,
  mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  mediaSourceLabel, normalizeMediaSource,
  resolveMediaSource, stockAttributionFromCaption,
} from "./media-source";

const SECTORS = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta",
  "Penthouse for sale in Attard",
  "Balayage in Birkirkara",
];
const ownerRefs = [{ id: "o", kind: "image", source: "uploaded" }];
const genRefs = [{ id: "a", kind: "image", source: "generated" }];
const stockRefs = [{ id: "s", kind: "image", source: "stock" }];
const unknownRefs = [{ id: "x", kind: "image" }];

const CAPTIONS = [
  "Photo taken by our supplier",
  "Image provided by the manufacturer",
  "This image comes from a booking platform",
  "A guest took this photo",
  "The tourism board supplied this image",
  "A diner shared this photo",
  "Photo taken by a food blogger",
  "The developer provided this render",
  "A seller uploaded this listing photo",
  "Photo from the listing portal",
  "Photo taken by our architect",
  "A client sent us this selfie",
  "Our delivery rider took this photo",
  "Supplier photo", "Client selfie", "Guest photo",
  "Virtual concierge", "Digital concierge",
  "Meet our virtual concierge",
  "Meet our digital host", "Meet your virtual stylist",
  "Virtual host", "Digitally simulated",
  "This is a CGI image", "CGI visual of the suite",
  "CGI stock photo", "CGI render",
  "Made with Midjourney", "AI image", "Your photo",
  "Sample imagery", "Photo by Jane Doe",
  "Photo taken by our team", "Meet our concierge",
];

describe("caption never decides (loop29 B easy)", () => {
  it.each(CAPTIONS)("%s: refs decide, caption ignored", (cap) => {
    for (const base of SECTORS) {
      const caption = `${base}\n${cap}`;
      expect(resolveMediaSource({ caption, hasMedia: true,
        refs: ownerRefs }).mediaSource, cap).toBe("owner");
      expect(resolveMediaSource({ caption, hasMedia: true,
        refs: genRefs }).mediaSource, cap).toBe("ai");
      expect(resolveMediaSource({ caption, hasMedia: true,
        refs: stockRefs }).mediaSource, cap).toBe("stock");
      expect(resolveMediaSource({ caption, hasMedia: true,
        refs: unknownRefs }).mediaSource, cap).toBe("stock");
      expect(resolveMediaSource({ caption, hasMedia: true,
        refs: [] }).mediaSource, cap).toBe("none");
      // Caption preserved, never stripped/classified.
      expect(captionWithoutStockAttribution(caption))
        .toBe(caption);
    }
    expect(stockAttributionFromCaption(cap)).toBeUndefined();
    expect(acquisitionLabelClass(cap)?.kind).toBe("stock");
    // Exact structured generate tokens (AI image /
    // CGI render) only count in structured fields,
    // never as caption text (resolve above).
    if (!["Virtual host", "Digitally simulated",
      "CGI render", "AI image", "Sample imagery"]
      .includes(cap)) {
      expect(attributionIndicatesAi(cap)).toBe(false);
      expect(isExplicitAiValue(cap)).toBe(false);
      expect(normalizeMediaSource(cap)).toBeUndefined();
      expect(mediaSourceFromAttribution(cap).mediaSource)
        .toBe("stock");
    }
  });

  it("JSON caption keys are caption text: stock default", () => {
    const docs = [
      { developerRender: true },
      { developerRender: "Velmora" },
      { virtualConcierge: true },
      { virtualConcierge: "Velmora" },
      { supplier: "Jane Doe" },
      { note: "Photo taken by our supplier" },
      { caption: "Virtual concierge" },
    ];
    for (const extra of docs) {
      const doc = JSON.stringify(
        { caption: SECTORS[0], ...extra });
      expect(resolveMediaSource({ caption: doc,
        refs: unknownRefs }).mediaSource, doc).toBe("stock");
      expect(resolveMediaSource({ caption: doc,
        refs: ownerRefs }).mediaSource, doc).toBe("owner");
      expect(resolveMediaSource({ caption: doc,
        refs: genRefs }).mediaSource, doc).toBe("ai");
      expect(resolveMediaSource({ caption: doc,
        refs: [] }).mediaSource, doc).toBe("none");
      expect(contentWithoutStockAttribution(doc)).toBe(doc);
    }
  });
});

describe("structured only: upload owner, generate ai", () => {
  it("explicit upload/generate, else stock, labels", () => {
    expect(mediaSourceFromPersistedRecord(
      { source: "uploaded", kind: "image" })).toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { source: "brand-asset", kind: "image" })).toBe("brand");
    expect(mediaSourceFromPersistedRecord(
      { source: "generated", kind: "image" })).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { source: "ai", kind: "image" })).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: "midjourney", source: "uploaded",
        kind: "image" })).toBe("ai");
    for (const rec of [
      { kind: "image" },
      { source: "stock", kind: "image" },
      { source: "website", kind: "image" },
      { source: "owner", kind: "image" },
      { provider: "Virtual concierge", kind: "image" },
      { provider: "supplier", kind: "image" },
      { name: "AI generated salon.jpg", kind: "image" },
    ]) {
      expect(mediaSourceFromPersistedRecord(rec),
        JSON.stringify(rec)).toBe("stock");
    }
    expect(mediaSourceFromRefs(ownerRefs).mediaSource)
      .toBe("owner");
    expect(mediaSourceFromRefs(genRefs).mediaSource).toBe("ai");
    expect(mediaSourceFromRefs(unknownRefs).mediaSource)
      .toBe("stock");
    expect(mediaSourceFromRefs([]).mediaSource).toBe("none");
    expect(mediaSourceFromRefs(
      [...ownerRefs, ...unknownRefs]).mediaSource).toBe("stock");
    expect(mediaSourceFromRefs(
      [...ownerRefs, ...genRefs]).mediaSource).toBe("ai");
    // Claimed owner without upload ref is not proof;
    // structured ai claim is explicit generate.
    expect(resolveMediaSource({ caption: SECTORS[0],
      mediaSource: "owner", refs: unknownRefs })
      .mediaSource).toBe("stock");
    expect(resolveMediaSource({ caption: SECTORS[0],
      mediaSource: "ai", refs: ownerRefs })
      .mediaSource).toBe("ai");
    expect(mediaSourceLabel({ mediaSource: "owner" }))
      .toBe("Your photo");
    expect(mediaSourceLabel({ mediaSource: "ai" }))
      .toBe("AI image");
    expect(mediaSourceLabel(resolveMediaSource({
      caption: SECTORS[0], refs: unknownRefs })))
      .toContain("Sample imagery");
    expect(normalizeMediaSource("uploaded")).toBe("owner");
    expect(normalizeMediaSource("generated")).toBe("ai");
  });
});

describe("SQL 0092 structured stock default (loop29 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0092_content_version_media_source_structured_stock_default_parity.sql",
    import.meta.url), "utf8");
  it("generated, no caption regex, successor header", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("loop29 Slice B");
    expect(sql).toContain("Caption provenance classification is REMOVED");
    expect(sql).toContain("0066-0091 are left byte-identical");
    expect(sql).toContain(
      "0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084 + 0085 + 0086 + 0087 + 0088 + 0089 + 0090 + 0091 + 0092");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("'uploaded'");
    expect(sql).toContain("'midjourney'");
    expect(sql).toContain("'Licensed stock'");
    // No caption classification machinery.
    expect(sql).not.toContain("json_walk");
    expect(sql).not.toContain("EXTERNAL_CUE_STOCK");
    expect(sql).not.toContain("AI_CUE_DISCLOSURE");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(100_000);
  });
});
