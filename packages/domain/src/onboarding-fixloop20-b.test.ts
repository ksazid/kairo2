/** Fixloop20 Slice B (QA 76d812c Slice B FAIL domain
 *  686/1293, migration 17/63, visual 146/180):
 *  acquisition purchased/bought/rented/loan/archival/
 *  library-reversed/rights-cleared/editorial-use/
 *  agency/third-party/wire/syndicated+borrowed clip/
 *  reel/glued/em-dash stock parity all surfaces,
 *  GenAI tail text-to-image model/prompt/diffusion/
 *  synthetic photograph/txt2img/img2img/underscore ai,
 *  legit storage ProGrade Iridium/Toshiba Canvio
 *  Advance/Samsung never ai/stock, verbal price
 *  reserve-ahead/advance-reservation/free initial
 *  consultation/reserve ahead and save residual all
 *  5 sectors, migration 0087 (0066-0082 byte-
 *  identical). Builder recurrence, local only,
 *  flag OFF, not QA sign-off. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACQUISITION_EXPLICIT_HEAD, ACQUISITION_EXPLICIT_VERB,
  ACQUISITION_GLUED, AI_DISCLOSURE_HEAD,
  AI_SOURCE_CANONICAL_TOKENS, ATTRIBUTION_JSON_KEY_TOKENS,
  CAPTION_JSON_KEY_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  LEGIT_MODEL_TAIL_WORDS, NON_AI_PROVIDER_CANONICAL_TOKENS,
  acquisitionLabelClass, attributionIndicatesAi,
  captionWithoutStockAttribution,
  contentWithoutStockAttribution, isGenAiDisclosureTail,
  isLegitProviderValue, labelledProviderIndicatesAi,
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, mediaSourceLabel, normalizeMediaSource,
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

describe("explicit acquisition class -> stock (76d812c B)", () => {
  const SHAPES = [
    "Purchased from Velmora", "Bought from Velmora",
    "Rented from Velmora", "Leased from Velmora",
    "Loaned from Velmora", "On loan from Velmora",
    "Loan image", "Image on loan from Velmora",
    "Archival footage", "Archival image", "Archival clip",
    "Footage library", "Image library", "Photo library",
    "Picture archive", "Footage archive",
    "Rights-cleared image", "Rights cleared photo",
    "Editorial-use image", "Editorial use image",
    "Editorial use only", "Agency image", "Agency footage",
    "Agency clip", "Photo agency: Velmora", "Agency: Velmora",
    "Third-party image", "Third party content",
    "Third-party reel", "Wire photo", "Wire service: Velmora",
    "Syndicated clip", "Syndicated reel", "Borrowed clip",
    "Borrowed reel", "Purchased clip", "PurchasedImage",
    "PurchasedFromVelmora", "BorrowedFromVelmora",
    "EditorialImage", "RightsClearedImage", "AgencyImage",
    "Purchased — Velmora", "Bought — Velmora",
    "Borrowed — Velmora", "Syndicated — Jane Doe",
    "Purchased image: Velmora", "Image purchased from Velmora",
    "Clip purchased from Velmora", "Reel borrowed from Velmora",
    "Purchased from Jane Doe", "Bought from Jane Doe",
    "Agency image by Jane Doe",
    "Third-party image by Jane Doe",
    "Credit — Purchased from Velmora",
    "purchased_from_velmora", "purchased_image",
    "editorial_image", "rights_cleared_image",
    "third_party_image",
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
      expect(mediaSourceFromPersistedRecord(
        { provider: shape, source: "uploaded", kind: "image" }),
        shape).toBe("stock");
      expect(mediaSourceFromPersistedRecord(
        { source: shape, kind: "image" }), shape).toBe("stock");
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
    "Purchased from GenAI", "Borrowed from diffusion",
    "Purchased from text-to-image model",
    "Agency image: GenAI", "Third-party clip: diffusion",
    "PurchasedFromGenAI", "Borrowed from txt2img",
    "Archival footage: synthetic photograph",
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
    "Borrowed from our archive", "Purchased from Google Drive",
    "Purchased — Google Drive", "Licensed from Jane Doe",
    "Archive footage shows the harbour",
    "Library picture of the hotel",
    "Our agency handles lettings",
    "Agency handles lettings in Sliema",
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
        attribution_line: "Purchased from Velmora" }),
      JSON.stringify({ caption: "Brunch",
        agency_credit: "Agency image" }),
      JSON.stringify({ caption: "Brunch",
        media: { purchased_by: "Purchased from Velmora" } }),
      JSON.stringify({ caption: "Brunch",
        attribution: "Editorial-use image" }),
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
        .not.toMatch(/Velmora|Agency image|Editorial-use/);
      expect(resolveMediaSource({
        caption: doc, hasMedia: true, refs: [],
      }).mediaSource, doc).toBe("none");
    }
  });
});

describe("GenAI disclosure tail -> AI image (76d812c B)", () => {
  const SHAPES = [
    "Text-to-image model", "Text-to-image prompt",
    "Diffusion model", "Diffusion image",
    "Synthetic photograph", "txt2img", "img2img",
    "text_to_image", "text_to_image_model", "gen_ai_image",
    "ai_generated_image", "Credit — text-to-image model",
    "Credit — diffusion model", "Credit — txt2img",
    "Sample imagery · txt2img",
    "Sample imagery · diffusion model",
    "Sample imagery · synthetic photograph",
    "Prompt-generated image", "Generated from a prompt",
    "Synthetic photograph: Velmora",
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
  it("disclosure tail helper + sentence relief", () => {
    for (const tail of ["diffusion", "diffusion model",
      "txt2img", "img2img", "synthetic photograph",
      "text_to_image_model", "prompt-generated"])
      expect(isGenAiDisclosureTail(tail), tail).toBe(true);
    for (const line of [
      "Text-to-image tools are changing marketing",
      "Never use text-to-image here",
      "Diffusion of light in the harbour",
    ]) {
      expect(resolveMediaSource({
        caption: `Brunch\n${line}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, line).toBe("owner");
    }
  });
});

describe("legit storage product names (76d812c B)", () => {
  const LEGIT = [
    "ProGrade Iridium", "ProGrade Cobalt", "ProGrade Digital",
    "Toshiba Canvio Advance", "Toshiba Canvio Flex",
    "Toshiba Canvio Basics", "Canvio Advance",
    "Samsung T9 Shield", "Samsung T7 Shield",
    "Samsung Portable SSD", "Samsung 990 Pro",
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
      `Imported from ${p}`, `Purchased from ${p}`]) {
      const info = resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      });
      expect(info.mediaSource, shape).toBe("owner");
      expect(mediaSourceLabel(info), shape).toBe("Your photo");
    }
  });
  it.each(["Velmora 2.0", "Canon Velmora", "Foo Bar",
    "Samsung Velmora", "Toshiba Velmora", "ProGrade Velmora"])(
    "unknown default stock: %s", (p) => {
      expect(isLegitProviderValue(p), p).toBe(false);
      expect(resolveMediaSource({
        caption: `Brunch\nCredit — ${p}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, p).toBe("stock");
    });
});

describe("SQL 0087 purchased/agency parity (76d812c B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("single-source tokens + acquisition/disclosure shapes", () => {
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
    expect(ACQUISITION_EXPLICIT_VERB).toContain("purchased");
    expect(ACQUISITION_EXPLICIT_HEAD).toContain("rights[-_. ]cleared");
    expect(ACQUISITION_GLUED).toContain("purchased");
    expect(AI_DISCLOSURE_HEAD).toContain("txt2img");
    for (const shape of ["purchased|bought|rented|leased|loaned",
      "rights[-_. ]cleared", "editorial(?:[-_. ]use",
      "agency", "third[-_. ]party", "wire", "archival",
      "txt2img", "img2img", "diffusion",
      "syntheticphotograph", "prograde",
      "iridium", "canvio", "advance", "samsung t[579]"]) {
      expect(sql, shape).toContain(shape);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain(
      "0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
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

describe("verbal price class + residuals (76d812c B)", () => {
  const OFFERS = [
    "reserve-ahead discount", "reserve-ahead",
    "reserve-ahead rate", "reserve ahead and save",
    "reserve ahead for less", "advance-reservation rate",
    "advance reservation discount", "advance-reservation",
    "free initial consultation",
    "complimentary initial consultation",
    "initial consultation free", "free first consultation",
    "book-ahead discount", "advance booking",
  ];
  it.each(OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each([
    "reserve ahead", "clients reserve ahead for Saturdays",
    "advance reservation recommended",
    "advance booking recommended",
    "early-bird class", "early bird class",
    "early-bird yoga class", "early-bird session",
    "early bird catches the worm", "free parking",
    "initial consultation", "weekly classes",
  ])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it.each([
    "reserve-ahead discount", "advance-reservation rate",
    "free initial consultation", "reserve ahead and save",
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
