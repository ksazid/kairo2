/** Fixloop21 Slice B (QA 61f4f08 Slice B FAIL domain
 *  1366/1487, migration 35/55, visual 336/345):
 *  stock-library/licensed-stock/commercial-use/
 *  editorial-use-only/hired/versioned+dot agency/
 *  third-party/rights-cleared stock never owner,
 *  sourced/supplied/provided/courtesy stock not ai,
 *  text.to.image/gen.ai.image/em-dash/prompt-based
 *  ai, Kingston Canvas Select legit owner, verbal
 *  price free-introductory/discount-advance/save-
 *  reserve-early/no-charge-first residual 5 sectors,
 *  instant-results/risk-free claims block with legit
 *  relief, migration 0087 (0066-0083 byte-identical).
 *  Builder recurrence, local only, flag OFF, not QA. */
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
import {
  evaluateClaimText, hasBlockedClaimPhrase,
} from "./extraction-quality-gate";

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

const STOCK_SHAPES = [
  "Stock library image", "Stock library", "Stock-library image",
  "stock_library_image", "Stock library: Velmora",
  "Licensed stock photo", "Licensed stock image",
  "Licensed stock", "licensed_stock_photo",
  "Commercial-use image", "Commercial use image",
  "Commercial-use", "Commercial use only",
  "For commercial use", "commercial_use_image",
  "commercial.use.image", "editorial use only",
  "Editorial use only image", "Editorial-use only",
  "for editorial use only", "Editorial use only — Velmora",
  "Hired from Velmora", "Hired image", "Hired photographer",
  "Hired photographer: Jane Doe", "Hired from Jane Doe",
  "Commissioned from Velmora", "hired_from_velmora",
  "agency_image_v2", "agency.image", "agency image v2",
  "agency.image.v2", "agency_image_v2 attribution",
  "Agency Velmora", "third-party_image_v2",
  "third.party.image", "third_party_image",
  "rights-cleared_image_v2", "rights.cleared.image",
  "rights_cleared_image", "agency.v2", "third-party.v2",
  "rights-cleared.v2", "Credit — Stock library image",
  "Credit — agency_image_v2",
];
const PROVISION_SHAPES = [
  "Sourced from Velmora", "Supplied by Velmora",
  "Provided by Velmora", "Courtesy of Velmora",
  "Courtesy Velmora", "Courtesy: Velmora",
  "Image courtesy of Velmora", "Photo courtesy: Velmora",
  "Sourced image", "Supplied image", "Provided image",
  "Image sourced from Velmora", "sourced_from_velmora",
  "courtesy_of_velmora", "Furnished by Velmora",
];
const AI_SHAPES = [
  "text.to.image", "gen.ai.image", "text.to.image model",
  "prompt-based image", "Prompt-based", "prompt based image",
  "prompt.based.image", "prompt-based—image",
  "prompt-based — Velmora", "text-to-image — Velmora",
  "text-to-image—model", "gen-ai—image", "GenAI—image",
  "GenAI — image", "AI — image", "AI image — Velmora",
  "Diffusion — model", "Credit — text.to.image",
  "Sample imagery · text.to.image",
  "Sample imagery · prompt-based image",
  "Hired from GenAI", "Sourced from diffusion",
  "Courtesy of text.to.image", "Stock library: GenAI",
  "Agency image: text.to.image",
];

describe("acquisition stock class (61f4f08 B)", () => {
  it.each([...STOCK_SHAPES, ...PROVISION_SHAPES])(
    "%s stock, never owner/ai, all sectors", (shape) => {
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
        // stock/none parity: zero refs is none, never ai/owner.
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
      expect(mediaSourceFromRefs(
        [], "owner", shape, `Brunch\n${shape}`).mediaSource,
        shape).toBe("none");
    });
  it.each([
    "Provided by Jane Doe", "Courtesy of Jane Doe",
    "Sourced from Jane Doe", "Supplied by our team",
    "Courtesy of Capture One", "Agency handles lettings",
    "Our agency handles lettings in Sliema",
    "Stock images show the harbour at dawn",
    "Library picture of the hotel",
  ])("relief/sentence %s preserves owner", (shape) => {
    const info = resolveMediaSource({
      caption: `Brunch\n${shape}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    });
    expect(info.mediaSource, shape).toBe("owner");
    expect(mediaSourceLabel(info), shape).toBe("Your photo");
    expect(attributionIndicatesAi(shape), shape).toBe(false);
  });
  it("JSON acquisition/provision stock + scrub", () => {
    const docs = [
      JSON.stringify({ caption: "Brunch",
        attribution_line: "Stock library image" }),
      JSON.stringify({ caption: "Brunch",
        agency_image_v2: "agency_image_v2" }),
      JSON.stringify({ caption: "Brunch",
        media: { courtesy: "Courtesy of Velmora" } }),
      JSON.stringify({ caption: "Brunch",
        attribution: "text.to.image" }),
      JSON.stringify({ caption: "Brunch",
        hired_from: "Hired from Velmora" }),
    ];
    const expected = ["stock", "stock", "stock", "ai", "stock"];
    docs.forEach((doc, i) => {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: doc, hasMedia: true, refs,
          mediaSource: "owner",
        });
        expect(info.mediaSource, doc).toBe(expected[i]);
      }
      expect(contentWithoutStockAttribution(doc), doc)
        .not.toMatch(/Velmora|Stock library|:"agency_image|text\.to/);
      expect(resolveMediaSource({
        caption: doc, hasMedia: true, refs: [],
      }).mediaSource, doc).toBe("none");
    });
  });
});

describe("GenAI dot/em-dash/prompt-based (61f4f08 B)", () => {
  it.each(AI_SHAPES)("%s ai every surface, all sectors",
    (shape) => {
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
      expect(mediaSourceFromPersistedRecord(
        { source: shape, kind: "image" }), shape).toBe("ai");
    });
  it("disclosure tail helper + sentence relief", () => {
    for (const tail of ["text.to.image", "gen.ai.image",
      "prompt-based", "prompt-based image"])
      expect(isGenAiDisclosureTail(tail), tail).toBe(true);
    for (const line of [
      "Text-to-image tools are changing marketing",
      "Never use text-to-image here",
      "Prompt-based learning for our team",
    ]) {
      expect(resolveMediaSource({
        caption: `Brunch\n${line}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, line).toBe("owner");
    }
  });
});

describe("legit Kingston Canvas Select (61f4f08 B)", () => {
  it.each(["Kingston Canvas Select",
    "Kingston Canvas Select Plus", "Canvas Select"])(
    "%s owner/legit, never ai/stock", (p) => {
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
        `Imported from ${p}`, `Purchased from ${p}`,
        `Sourced from ${p}`, `Courtesy of ${p}`]) {
        const info = resolveMediaSource({
          caption: `Brunch\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs: ownerRefs,
        });
        expect(info.mediaSource, shape).toBe("owner");
        expect(mediaSourceLabel(info), shape).toBe("Your photo");
      }
    });
  it.each(["Velmora 2.0", "Kingston Velmora", "Foo Bar"])(
    "unknown default stock: %s", (p) => {
      expect(isLegitProviderValue(p), p).toBe(false);
      expect(resolveMediaSource({
        caption: `Brunch\nCredit — ${p}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, p).toBe("stock");
    });
});

describe("SQL 0087 stock-library/provision parity (61f4f08 B)",
  () => {
    const sql = readFileSync(new URL(
      "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
      import.meta.url), "utf8");
    it("single-source tokens + acquisition/disclosure shapes",
      () => {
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
        expect(ACQUISITION_EXPLICIT_VERB).toContain("hired");
        expect(ACQUISITION_EXPLICIT_HEAD)
          .toContain("commercial[-_. ]use");
        expect(ACQUISITION_GLUED).toContain("hired");
        expect(AI_DISCLOSURE_HEAD).toContain("[-_. —–]");
        for (const shape of ["hired", "sourced", "supplied",
          "provided", "courtesy", "commercial[-_. ]use",
          "library|stock", "rights[-_. ]cleared",
          "third[-_. ]party", "promptbased", "canvas",
          "kingston canvas select", "agencyimage"]) {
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

describe("verbal price class + residuals (61f4f08 B)", () => {
  const OFFERS = [
    "free introductory consultation",
    "free introductory session", "complimentary introductory class",
    "introductory consultation free", "introductory discount",
    "discount for advance booking", "discount in advance",
    "advance discount", "discount when you book in advance",
    "early reservation discount", "save when you reserve early",
    "reserve early and save", "save by reserving early",
    "save with early reservation", "book early and save",
    "no charge for first consultation",
    "no charge first consultation",
    "first consultation no charge", "no-charge consultation",
    "first consultation at no charge",
  ];
  it.each(OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each([
    "introductory course", "introductory talk",
    "advance notice", "reserve early for Saturdays",
    "save early for retirement", "no charge for parking",
    "free parking", "first consultation", "weekly classes",
    "early-bird class",
  ])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it.each([
    "free introductory consultation",
    "discount for advance booking",
    "save when you reserve early",
    "no charge for first consultation",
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
});

describe("claims instant-results/risk-free (61f4f08 B)", () => {
  it.each([
    "Instant results", "instant results guaranteed",
    "Immediate results", "Instant transformation",
    "Risk-free treatment", "risk free trial",
    "Zero-risk booking", "No-risk guarantee",
    "instant-results", "risk_free",
  ])("blocks: %s", (claim) => {
    expect(hasBlockedClaimPhrase(claim), claim).toBe(true);
    expect(evaluateClaimText(claim).verdict, claim)
      .toBe("reject");
  });
  it.each([
    "Instant coffee served all day",
    "Instant booking confirmation by email",
    "Test results are available online",
    "Risk-free rate explained in our guide",
    "Risk assessment completed weekly",
    "Fresh results from the kitchen",
  ])("legit relief: %s", (claim) => {
    expect(hasBlockedClaimPhrase(claim), claim).toBe(false);
  });
  it("legit relief does not launder a claim beside it", () => {
    expect(hasBlockedClaimPhrase(
      "Instant coffee and instant results")).toBe(true);
    expect(hasBlockedClaimPhrase(
      "Risk-free rate, risk-free treatment")).toBe(true);
  });
});
