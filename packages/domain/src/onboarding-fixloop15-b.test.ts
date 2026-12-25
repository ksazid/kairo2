/** Fixloop15 Slice B (QA 03b9af0 Slice B FAIL):
 *  novel providers labelled Source:/Credit:/Image by
 *  shapes, spaced-AI stock tails, Stable Video
 *  Diffusion / Gen-3 Alpha / Grok Imagine / DomoAI 2.0
 *  / AIpainted, legit provider relief registry + class
 *  shapes (Capture One/DxO/darktable/Krita/Audacity/
 *  OBS/ShareX/pCloud/Proton/Synology), resolveMediaSource
 *  JSON caption recursive parity, migration 0078
 *  (0066-0077 byte-identical), verbal price ordinal
 *  multi-buy residual in 5 sectors, only/sole/exclusive/
 *  cheaper-than-any/highest-reviews/superior claims with
 *  legit relief, shared-platform apex + tenant denial
 *  with own-domain preservation. Local only, builder
 *  recurrence -- not QA sign-off, hybrid flag OFF. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { confirmedWebsiteDomain } from "./brand-brain-wiring";
import { hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  AI_SOURCE_CANONICAL_TOKENS, ATTRIBUTION_JSON_KEY_TOKENS,
  CAPTION_JSON_KEY_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  NON_AI_PROVIDER_CANONICAL_TOKENS, attributionIndicatesAi,
  captionWithoutStockAttribution, contentWithoutStockAttribution,
  isLegitProviderValue, labelledProviderIndicatesAi,
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, normalizeMediaSource, resolveMediaSource,
} from "./media-source";
import { hasCommercialPriceSignal } from "./price-provenance";
import { resolveTerminology } from "./terminology-resolver";

const SECTOR_CAPTIONS = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta",
  "Penthouse for sale in Attard", "Balayage in Birkirkara",
];
const UNKNOWN = ["Zynthora", "Qorvia", "Foo Bar", "Zynth Labs",
  "PixelForge", "Qorvia Studio", "Zynthora 2.0"];
const LABELLED = (p: string) => [
  `Source: ${p}`, `Credit: ${p}`, `Provider: ${p}`,
  `Image by ${p}`, `Photo by ${p}`, `Visual by ${p}`,
  `Image credit: ${p}`, `Source - ${p}`,
];

describe("labelled unknown provider -> ai every surface (03b9af0 B)", () => {
  it.each(UNKNOWN)("%s labelled shapes ai, never owner/stock", (p) => {
    for (const shape of LABELLED(p)) {
      expect(labelledProviderIndicatesAi(shape), shape).toBe(true);
      expect(normalizeMediaSource(shape), shape).toBe("ai");
      expect(attributionIndicatesAi(shape), shape).toBe(true);
      expect(mediaSourceFromAttribution(shape).mediaSource, shape)
        .toBe("ai");
      for (const base of SECTOR_CAPTIONS) {
        expect(resolveMediaSource(
          { caption: `${base}\n${shape}`, hasMedia: true,
            mediaSource: "stock" }).mediaSource,
          `${base} / ${shape}`).toBe("ai");
        expect(resolveMediaSource(
          { caption: `${base}\n${shape}`, hasMedia: true,
            mediaSource: "owner" }).mediaSource, shape).toBe("ai");
        expect(captionWithoutStockAttribution(
          `${base}\n${shape}`), shape).toBe(base);
      }
      // Attribution disclosure beats genuine owner/stock refs.
      expect(mediaSourceFromRefs(
        [{ id: "b", kind: "image", source: "uploaded" }],
        "owner", shape, "Brunch").mediaSource, shape).toBe("ai");
      expect(mediaSourceFromRefs(
        [{ id: "b", kind: "image", source: "stock" }],
        "stock", shape, "Brunch").mediaSource, shape).toBe("ai");
      // Unknown refs + stock claim + labelled caption is ai.
      expect(mediaSourceFromRefs(
        [{ id: "x", kind: "image" }], "stock", undefined,
        `Brunch\n${shape}`).mediaSource, shape).toBe("ai");
    }
  });

  it.each(["Photo by Jane Doe", "Credit: Maria Garcia",
    "Image by Jane Doe", "Source: Unsplash",
    "Source: our team", "Credit: Malta Tourism Authority",
    "Source: website", "Photo by Maria"])(
    "person/generic labelled relief: %s", (shape) => {
      expect(labelledProviderIndicatesAi(shape), shape).toBe(false);
      expect(attributionIndicatesAi(shape), shape).toBe(false);
      expect(resolveMediaSource(
        { caption: `Brunch\n${shape}`, hasMedia: true })
        .mediaSource, shape).not.toBe("ai");
    });

  it.each(["Sample imagery · Foo Bar AI",
    "Sample imagery · Zynth A I",
    "Licensed stock · A I generated",
    "Stock photo · Qorvia AI",
    "Sample imagery · AI Zynthora"])(
    "spaced-AI stock tail -> ai not stock: %s", (shape) => {
      expect(resolveMediaSource(
        { caption: `Brunch\n${shape}`, hasMedia: true,
          mediaSource: "stock" }).mediaSource, shape).toBe("ai");
      expect(attributionIndicatesAi(shape), shape).toBe(true);
      expect(captionWithoutStockAttribution(`Brunch\n${shape}`),
        shape).toBe("Brunch");
    });
  it("person stock tail stays stock", () => {
    expect(resolveMediaSource({
      caption: "Brunch\nSample imagery · Jane Doe",
      hasMedia: true, mediaSource: "stock",
    }).mediaSource).toBe("stock");
  });

  it.each(["Stable Video Diffusion", "Gen-3 Alpha",
    "Runway Gen-3 Alpha", "Grok Imagine", "DomoAI 2.0",
    "DomoAI", "AIpainted", "AIdrawn", "Painted by AI",
    "Stable Cascade", "Gen-4 Turbo"])(
    "versioned/glued model %s ai every surface", (p) => {
      expect(normalizeMediaSource(p), p).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { provider: p, source: "uploaded", kind: "image" }), p)
        .toBe("ai");
      expect(attributionIndicatesAi(p), p).toBe(true);
      expect(mediaSourceFromAttribution(p).mediaSource, p)
        .toBe("ai");
      for (const base of SECTOR_CAPTIONS) {
        expect(resolveMediaSource(
          { caption: `${base}\n${p}`, hasMedia: true })
          .mediaSource, `${base} / ${p}`).toBe("ai");
        expect(captionWithoutStockAttribution(`${base}\n${p}`), p)
          .toBe(base);
      }
    });
});

const LEGIT = ["Capture One", "Capture One Pro", "DxO",
  "DxO PhotoLab", "darktable", "Krita", "Audacity", "OBS",
  "OBS Studio", "ShareX", "pCloud", "Proton", "Proton Drive",
  "Synology", "Synology Drive", "RawTherapee", "Photopea",
  "Inkscape", "HandBrake", "Nextcloud", "Backblaze",
  "Foo Photo Editor", "Foo Screen Recorder",
  "Foo Cloud Storage", "Bar Audio Editor",
  "Baz Video Editor", "Qux File Sharing"];
describe("legit provider relief registry + class (03b9af0 B)", () => {
  it.each(LEGIT)("%s relief on every surface", (p) => {
    expect(isLegitProviderValue(p), p).toBe(true);
    expect(normalizeMediaSource(p), p).not.toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "uploaded", kind: "image" }), p)
      .toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: p, source: "stock", kind: "image" }), p)
      .toBe("stock");
    expect(attributionIndicatesAi(p), p).toBe(false);
    expect(mediaSourceFromAttribution(p), p).toEqual({});
    for (const shape of [p, `Made with ${p}`, `Source: ${p}`,
      `Image by ${p}`, `Edited in ${p}`]) {
      expect(resolveMediaSource(
        { caption: `Brunch\n${shape}`, hasMedia: true })
        .mediaSource, shape).not.toBe("ai");
      expect(captionWithoutStockAttribution(`Brunch\n${shape}`),
        shape).toBe(`Brunch\n${shape}`);
    }
  });
  it.each(["AI-generated in Capture One", "Capture One AI",
    "Generative Fill in DxO PhotoLab", "AI Photo Editor",
    "Foo AI Editor", "CapCut Video Editor",
    "Image Generator", "Foo Image Generator"])(
    "explicit AI context over legit class: %s", (p) => {
      expect(isLegitProviderValue(p), p).toBe(false);
      expect(resolveMediaSource(
        { caption: `Brunch\n${p}`, hasMedia: true }).mediaSource, p)
        .toBe("ai");
    });
});

describe("resolveMediaSource JSON caption parity (03b9af0 B)", () => {
  const unknown = [{ id: "x", kind: "image" }];
  const owner = [{ id: "b", kind: "image", source: "uploaded" }];
  const docs = [
    JSON.stringify({ caption: "Brunch\nSource: Zynthora" }),
    JSON.stringify({ reelPlan: { scenes: [
      { caption: "Brunch\nCredit: Foo Bar" }] } }),
    JSON.stringify([{ caption: "Brunch" },
      { alt_text: "x\nImage by Zynthora" }]),
    JSON.stringify({ media: { overlayText: "Brunch\nDomoAI 2.0" } }),
    JSON.stringify({ post_caption: "Brunch\nAIpainted",
      caption: "Brunch" }),
    JSON.stringify({ caption: "Brunch",
      description: "Brunch\nSample imagery · Foo Bar AI" }),
    JSON.stringify({ caption: "Brunch", generator: "Zynthora" }),
    JSON.stringify({ caption: "Brunch",
      media: { provider: "Stable Video Diffusion" } }),
    JSON.stringify({ caption: "Brunch",
      credits: [{ credit: "Source: Qorvia" }] }),
    JSON.stringify({ caption: JSON.stringify(
      { caption: "Brunch\nGen-3 Alpha" }) }),
    JSON.stringify({ hook: "Brunch\nGrok Imagine" }),
    JSON.stringify({ caption: "Brunch", imageBy: "Zynthora" }),
  ];
  it.each(docs)("caption/content/refs parity ai: %s", (content) => {
    expect(resolveMediaSource(
      { caption: content, hasMedia: true }).mediaSource).toBe("ai");
    expect(resolveMediaSource(
      { content, hasMedia: true }).mediaSource).toBe("ai");
    expect(mediaSourceFromRefs(unknown, "stock", undefined, content)
      .mediaSource).toBe("ai");
    expect(resolveMediaSource(
      { caption: content, hasMedia: true, refs: unknown,
        mediaSource: "stock" }).mediaSource).toBe("ai");
  });
  it("legit JSON attribution keeps owner; strip inside JSON", () => {
    const legit = JSON.stringify({ caption: "Brunch",
      attribution: "Capture One" });
    expect(resolveMediaSource(
      { caption: legit, hasMedia: true, refs: owner,
        mediaSource: "owner" }).mediaSource).toBe("owner");
    expect(mediaSourceFromRefs(owner, "owner", undefined, legit)
      .mediaSource).toBe("owner");
    const labelled = JSON.stringify(
      { caption: "Brunch\nSource: Zynthora", other: "keep" });
    expect(contentWithoutStockAttribution(labelled))
      .not.toContain("Zynthora");
    expect(captionWithoutStockAttribution(labelled))
      .not.toContain("Zynthora");
    expect(captionWithoutStockAttribution(labelled))
      .toContain("Brunch");
  });
});

describe("SQL 0087 labelled parity (03b9af0 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("every registry token, generated, range + preservation", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS,
      ...NON_AI_PROVIDER_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    for (const key of CAPTION_JSON_KEY_TOKENS) {
      expect(sql, key).toContain(`'${key}'`);
    }
    for (const key of ATTRIBUTION_JSON_KEY_TOKENS) {
      expect(sql, key).toContain(`'${key}'`);
    }
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("media_source_attribution_snapshot");
    expect(sql).toContain("evidence_kind = 'resolved-ai'");
    expect(sql).toContain("no ai->owner ever on");
    expect(sql).toContain("Hybrid flag OFF is a");
    expect(sql).toContain("capture one");
    expect(sql).toContain("stable video diffusion");
    expect(sql.indexOf("when p.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
  });
});

describe("verbal price ordinal multi-buy (03b9af0 B)", () => {
  it.each(["2nd item half price", "second item half-price",
    "2nd treatment half-price", "second one half price",
    "half price on the second item", "discount on second item",
    "second item at half the price", "BOGO",
    "buy-one-get-one-free", "buy one, second half price",
    "3 for 2", "cheapest item half price",
    "save up to 50%", "member prices", "special price"])(
    "detector: %s", (p) => {
      expect(hasCommercialPriceSignal(p), p).toBe(true);
    });
  it.each(["second floor", "2nd floor", "second item on the menu",
    "half marathon", "second treatment room"])(
    "legit no signal: %s", (p) => {
      expect(hasCommercialPriceSignal(p), p).toBe(false);
    });
  it("2nd/second item half price residual in all 5 sectors", () => {
    for (const [sector, base] of [
      ["clinics", "Dental implants in Mosta"],
      ["hotels", "Hotel rooms in Valletta"],
      ["restaurants", "Pizza in Valletta"],
      ["real-estate", "Penthouse in Attard"],
      ["salons-spas-fitness", "Balayage in Birkirkara"],
    ] as const) {
      for (const phrase of ["2nd item half price",
        "second item half-price"]) {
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
      }
    }
  });
});

describe("claims only/sole/exclusive/reviews/superior (03b9af0 B)", () => {
  it.each(["Malta's only dental clinic", "only one of its kind",
    "the only one", "sole provider in Malta",
    "the sole salon in town", "sole distributor",
    "exclusive to Malta", "exclusively available here",
    "the exclusive home of", "exclusive partner",
    "cheaper than any salon", "cheaper than any other clinic",
    "better than any hotel", "lowest prices anywhere",
    "highest reviews in Malta", "top reviews", "best reviews",
    "most five-star reviews", "more reviews than any other",
    "superior to other clinics", "superior results",
    "superior care", "superior technology",
    "superior to anyone"])("blocked: %s", (c) => {
      expect(hasBlockedClaimPhrase(c), c).toBe(true);
    });
  it.each(["our only location", "only open on Sundays",
    "exclusive menu", "exclusive hire of the terrace",
    "sole trader", "superior rooms", "superior suite",
    "cheaper than eating out", "read our reviews",
    "five-star anise", "unique flavours",
    "most popular dish in Valletta"])(
    "legit relief: %s", (c) => {
      expect(hasBlockedClaimPhrase(c), c).toBe(false);
    });
});

describe("shared-platform apex + tenant denial (03b9af0 B)", () => {
  it.each(["webflow.com", "framer.com", "bubble.io", "softr.io",
    "glideapps.com", "notion.so", "carrd.co", "beacons.ai",
    "substack.com", "vercel.app", "netlify.app",
    "herokuapp.com", "firebaseapp.com", "gitbook.io",
    "mindbody.io", "webflow.io", "framer.website",
    "bubbleapps.io", "notion.com", "vercel.com",
    "pearl.webflow.io", "pearl.framer.website",
    "pearl.bubbleapps.io", "pearl.softr.app",
    "pearl.glide.page", "pearl.notion.site", "pearl.carrd.co",
    "pearl.beacons.ai", "pearl.substack.com",
    "pearl.vercel.app", "pearl.netlify.app",
    "pearl.herokuapp.com", "pearl.firebaseapp.com",
    "pearl.gitbook.io", "pearl.mindbody.io"])(
    "denied: %s", (h) => {
      expect(confirmedWebsiteDomain(`https://${h}`), h)
        .toBeUndefined();
    });
  it.each(["pearldental.mt", "shop.pearldental.mt",
    "sliema.pearldental.mt", "pearldental.com",
    "bubble.mt", "glide.mt", "pearlhotel.com.mt"])(
    "own domain preserved: %s", (h) => {
      expect(confirmedWebsiteDomain(`https://${h}`), h)
        .toBeDefined();
    });
});
