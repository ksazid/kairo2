/** Fixloop19 Slice B (QA 7178401 Slice B FAIL, probe
 *  2418/2699): acquisition procured/rights-managed/
 *  royalty-free/archive+library footage/picture/image/
 *  stock/media library/editorial/syndicated/
 *  distributed/reproduced/borrowed labelled Your photo,
 *  Procured from GenAI never ai, text-to-image
 *  disclosure owner, legit storage Samsung T7 Shield/
 *  ProGrade Digital/Toshiba Canvio ai, verbal price
 *  book-ahead/pay-ahead/starts thirty/hire per hour/
 *  free first consultation missed, advance-booking no
 *  residual 5 sectors, early-bird class over-block,
 *  migration 0087 (0066-0081 byte-identical), mobile
 *  Sample imagery ellipsised. Structural classes.
 *  Local only, builder recurrence -- not QA sign-off,
 *  hybrid flag OFF, no deploy/live/Places/Groq. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACQUISITION_EXPLICIT_HEAD, ACQUISITION_EXPLICIT_VERB,
  ACQUISITION_HEAD, ACQUISITION_VERB,
  AI_SOURCE_CANONICAL_TOKENS, ATTRIBUTION_JSON_KEY_TOKENS,
  CAPTION_JSON_KEY_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  LEGIT_MODEL_TAIL_WORDS, NON_AI_PROVIDER_CANONICAL_TOKENS,
  acquisitionLabelClass, attributionIndicatesAi,
  captionWithoutStockAttribution,
  contentWithoutStockAttribution, isLegitProviderValue,
  labelledProviderIndicatesAi, mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  mediaSourceLabel, normalizeMediaSource,
  resolveMediaSource,
} from "./media-source";
import { hasCommercialPriceSignal } from "./price-provenance";
import { resolveTerminology } from "./terminology-resolver";

const SECTORS = [
  ["clinics", "Dental implants in Mosta"],
  ["hotels", "Sea-view rooms in Sliema"],
  ["restaurants", "Wood-fired pizza in Valletta"],
  ["real-estate", "Penthouse for sale in Attard"],
  ["salons-spas-fitness", "Balayage in Birkirkara"],
] as const;
const ownerRefs = [{ id: "o", kind: "image", source: "uploaded" }];
const stockRefs = [{ id: "s", kind: "image", source: "stock" }];
const unknownRefs = [{ id: "x", kind: "image" }];

describe("explicit acquisition class -> stock (7178401 B)", () => {
  const SHAPES = [
    "Procured from Velmora", "Procured by Velmora",
    "Image procured from Velmora", "Procured image",
    "Procured footage: Velmora", "Procured from Jane Doe",
    "Rights-managed image", "Rights managed photo",
    "Rights-managed: Velmora",
    "Rights-managed image from Velmora",
    "Rights-managed image by Jane Doe",
    "Royalty-free image", "Royalty free photo",
    "Royalty-free: Velmora", "Royalty-free stock",
    "Archive footage", "Archive picture", "Archive image",
    "Archive stock", "Archive media library",
    "Archive footage: Velmora", "Archive footage: Jane Doe",
    "Library footage", "Library picture", "Library image",
    "Library stock", "Library footage from Velmora",
    "Media library", "Media library image",
    "Media library: Velmora",
    "Editorial image", "Editorial photo",
    "Editorial use only", "Editorial footage: Velmora",
    "Editorial: Velmora", "Editorial image by Jane Doe",
    "Syndicated image", "Syndicated content",
    "Syndicated from Velmora", "Syndicated by Velmora",
    "Distributed by Velmora", "Distributed via Velmora",
    "Distributed image", "Reproduced from Velmora",
    "Reproduced with permission from Velmora",
    "Reproduced by permission of Velmora",
    "Borrowed from Velmora", "Borrowed image",
    "Borrowed from Instagram", "Borrowed from Jane Doe",
  ];
  it.each(SHAPES)("%s stock, never Your photo, all sectors",
    (shape) => {
      expect(acquisitionLabelClass(shape)?.kind, shape)
        .toBe("stock");
      expect(labelledProviderIndicatesAi(shape), shape)
        .toBe(false);
      expect(attributionIndicatesAi(shape), shape).toBe(false);
      expect(normalizeMediaSource(shape), shape).toBe("stock");
      expect(mediaSourceFromAttribution(shape).mediaSource,
        shape).toBe("stock");
      expect(isLegitProviderValue(shape), shape).toBe(false);
      for (const [, base] of SECTORS) {
        for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
          const info = resolveMediaSource({
            caption: `${base}\n${shape}`, hasMedia: true,
            mediaSource: "owner", refs,
          });
          expect(info.mediaSource, `${base} / ${shape}`)
            .toBe("stock");
          expect(mediaSourceLabel(info), shape)
            .toContain("Sample imagery");
          expect(mediaSourceLabel(info), shape)
            .not.toBe("Your photo");
        }
        expect(resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs: [],
        }).mediaSource, shape).toBe("none");
        expect(captionWithoutStockAttribution(
          `${base}\n${shape}`), shape).toBe(base);
      }
      expect(mediaSourceFromRefs(
        ownerRefs, "owner", shape, "Brunch").mediaSource,
        shape).toBe("stock");
    });
  it.each([
    "Procured from GenAI", "Procured from Midjourney",
    "Borrowed from GenAI", "Syndicated from Velmora AI",
    "Archive footage: GenAI", "Editorial image: Midjourney",
    "Rights-managed image from GenAI",
    "Reproduced from text-to-image",
  ])("AI tail %s is ai, never stock/owner", (shape) => {
    expect(acquisitionLabelClass(shape)?.kind, shape).toBe("ai");
    for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
      const info = resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs,
      });
      expect(info.mediaSource, shape).toBe("ai");
      expect(mediaSourceLabel(info), shape).toBe("AI image");
    }
    expect(normalizeMediaSource(shape), shape).toBe("ai");
    expect(mediaSourceFromAttribution(shape).mediaSource,
      shape).toBe("ai");
  });
  it.each([
    "Borrowed from our archive", "Procured from Google Drive",
    "Distributed by our team",
    "Reproduced with permission from Google Drive",
    "Imported from our archive", "Delivered by Jane Doe",
    "Archive footage shows the harbour",
    "Library picture of the hotel",
  ])("relief/sentence %s preserves owner", (shape) => {
    const info = resolveMediaSource({
      caption: `Brunch\n${shape}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    });
    expect(info.mediaSource, shape).toBe("owner");
    expect(mediaSourceLabel(info), shape).toBe("Your photo");
  });
  it("JSON explicit acquisition stock + scrub", () => {
    const docs = [
      JSON.stringify({ caption: "Brunch",
        attribution_line: "Procured from Velmora" }),
      JSON.stringify({ visual_caption:
        "Brunch\nArchive footage: Velmora" }),
      JSON.stringify({ caption: "Brunch",
        media: { procured_by: "Procured from Velmora" } }),
      JSON.stringify({ caption: "Brunch",
        attribution: "Editorial image" }),
    ];
    for (const doc of docs) {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: doc, hasMedia: true, refs,
          mediaSource: "owner",
        });
        expect(info.mediaSource, doc).toBe("stock");
        expect(mediaSourceLabel(info), doc)
          .toContain("Sample imagery");
      }
      expect(contentWithoutStockAttribution(doc), doc)
        .not.toMatch(/Velmora|Editorial image/);
      expect(resolveMediaSource({
        caption: doc, hasMedia: true, refs: [],
      }).mediaSource, doc).toBe("none");
    }
  });
});

describe("text-to-image disclosure -> AI image (7178401 B)", () => {
  const SHAPES = [
    "Text-to-image", "Text to image", "Text-to-image generated",
    "Text-to-image image", "Created with text-to-image",
    "Made with text to image", "Text-to-image: Velmora",
    "Text to image model", "text2image", "Prompt-to-image",
    "Image-to-image", "Text-to-video",
  ];
  it.each(SHAPES)("%s ai every surface, all sectors", (shape) => {
    expect(attributionIndicatesAi(shape), shape).toBe(true);
    expect(normalizeMediaSource(shape), shape).toBe("ai");
    expect(mediaSourceFromAttribution(shape).mediaSource,
      shape).toBe("ai");
    for (const [, base] of SECTORS) {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs,
        });
        expect(info.mediaSource, `${base} / ${shape}`)
          .toBe("ai");
        expect(mediaSourceLabel(info), shape).toBe("AI image");
      }
      expect(resolveMediaSource({
        caption: `${base}\n${shape}`, hasMedia: true, refs: [],
      }).mediaSource, shape).toBe("none");
      expect(captionWithoutStockAttribution(`${base}\n${shape}`),
        shape).toBe(base);
    }
    expect(mediaSourceFromPersistedRecord(
      { provider: shape, source: "uploaded", kind: "image" }),
      shape).toBe("ai");
  });
  it.each([
    "Text to image tools are changing marketing",
    "Never use text-to-image here",
    "Our archive footage shows the harbour",
  ])("sentence mention derives nothing: %s", (line) => {
    expect(resolveMediaSource({
      caption: `Brunch\n${line}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    }).mediaSource, line).toBe("owner");
  });
});

describe("legit storage product names (7178401 B)", () => {
  const LEGIT = [
    "Samsung T7 Shield", "Samsung T7", "T7 Shield",
    "ProGrade Digital", "ProGrade", "Toshiba Canvio",
    "Toshiba Canvio Basics", "Canvio", "Canon EOS R6 Mark II",
    "Seagate Expansion", "WD My Passport",
  ];
  it.each(LEGIT)("%s owner/legit, never ai/stock", (p) => {
    expect(isLegitProviderValue(p), p).toBe(true);
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "uploaded", kind: "image" }), p)
      .toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "stock", kind: "image" }), p)
      .toBe("stock");
    expect(attributionIndicatesAi(p), p).toBe(false);
    expect(mediaSourceFromAttribution(p), p).toEqual({ mediaSource: "stock", mediaAttribution: p });
    expect(normalizeMediaSource(p), p).not.toBe("ai");
    for (const shape of [p, `Credit — ${p}`, `Photo by ${p}`,
      `Imported from ${p}`]) {
      const info = resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      });
      expect(info.mediaSource, shape).toBe("owner");
      expect(mediaSourceLabel(info), shape).toBe("Your photo");
    }
  });
  it.each(["Velmora 2.0", "Canon Velmora", "Foo Bar",
    "Samsung Velmora", "Toshiba Velmora"])(
    "unknown default stock: %s", (p) => {
      expect(isLegitProviderValue(p), p).toBe(false);
      expect(resolveMediaSource({
        caption: `Brunch\nCredit — ${p}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, p).toBe("stock");
    });
});

describe("SQL 0087 explicit acquisition parity (7178401 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("single-source tokens + explicit/text-to-image shapes", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS,
      ...NON_AI_PROVIDER_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    for (const key of [...CAPTION_JSON_KEY_TOKENS,
      ...ATTRIBUTION_JSON_KEY_TOKENS]) {
      expect(sql, key).toContain(`'${key}'`);
    }
    // Model-tail words trie-factored (ARE limit).
    expect(LEGIT_MODEL_TAIL_WORDS.length).toBeGreaterThan(10);
    expect(ACQUISITION_VERB).toContain("procured");
    expect(ACQUISITION_EXPLICIT_VERB).toContain("borrowed");
    expect(ACQUISITION_EXPLICIT_HEAD).toContain("rights[-_. ]managed");
    expect(ACQUISITION_HEAD).toContain("editorial");
    for (const shape of ["procured|syndicated|distributed",
      "rights[-_. ]managed", "royalty[-_. ]free", "archive|library",
      "stocklibrary", "editorial", "permission",
      "text|prompt|image", "samsung t[579]", "prograde",
      "toshiba canvio", "shield", "canvio"]) {
      expect(sql, shape).toContain(shape);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("b.origin = 'guard'");
    expect(sql).toContain("Hybrid flag OFF is a");
    expect(sql.indexOf("when rc.ref_count = 0 then 'none'"))
      .toBeLessThan(sql.indexOf("when ((true"));
    expect(sql.indexOf(
      "when p.content_version_id is not null or s.content_version_id is not null or b.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
  });
});

describe("verbal price class + residuals (7178401 B)", () => {
  const OFFERS = [
    "book-ahead", "book-ahead discount", "book-ahead rate",
    "book ahead and save", "book ahead for less",
    "pay-ahead", "pay ahead", "pay-ahead discount",
    "starts thirty", "starts at thirty", "starts thirty euros",
    "starting thirty", "hire per hour", "for hire per hour",
    "available for hire per hour", "hire by the hour",
    "hourly hire", "free first consultation",
    "first consultation free", "complimentary first consultation",
    "advance booking", "advance-booking",
    "advance-booking rate", "advance booking discount",
  ];
  it.each(OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each([
    "book ahead", "clients book ahead for Saturdays",
    "skip the queue and book ahead",
    "advance booking recommended",
    "advance booking is essential",
    "early-bird class", "early bird class",
    "early-bird yoga class", "early-bird session",
    "early bird catches the worm", "starts thirty minutes",
    "starting soon", "weekly classes", "free parking",
  ])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it.each([
    "book-ahead discount", "book-ahead", "pay-ahead",
    "starts thirty", "hire per hour",
    "free first consultation", "advance booking",
    "advance-booking",
  ])("price residual in all 5 sectors: %s", (phrase) => {
    for (const [sector, base] of SECTORS) {
      const r = resolveTerminology({
        sector,
        identity: `Pearl ${base} pearl.example.mt`,
        evidence: `${base}. ${phrase} in Valletta.`,
        placesTown: "Valletta",
      });
      expect(r.residuals, `${sector} ${phrase}`)
        .toContainEqual(expect.objectContaining(
          { field: "price",
            reason: "volatile-price-owner-confirm" }));
      for (const concept of r.concepts) {
        expect(concept.state, `${sector} ${phrase}`)
          .toBe("Suggested");
        expect(concept.confirmable, `${sector} ${phrase}`)
          .toBe(false);
      }
    }
  });
  it("early-bird class relief: no price residual, 5 sectors",
    () => {
      for (const [sector, base] of SECTORS) {
        const r = resolveTerminology({
          sector,
          identity: `Pearl ${base} pearl.example.mt`,
          evidence: `${base}. early-bird class in Valletta.`,
          placesTown: "Valletta",
        });
        expect(r.residuals.map((x) => x.field),
          sector).not.toContain("price");
      }
    });
});
