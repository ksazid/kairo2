/** Fixloop17 Slice B (QA bb66961 Slice B FAIL):
 *  GenAI/media unknown-provider separators ; , » @ # ::
 *  || => and synonyms Content credit/Attributed/Image
 *  source/Provided/Supplied/Sourced/Shot by leaked,
 *  "AI image — X"/"Generative image" resolved owner,
 *  legit camera/storage/person over-blocked, JSON
 *  visual_caption/attribution_line/nested leaked,
 *  migration bare pre-existing ai flipped owner,
 *  verbal price early-bird/zero-deposit no residual,
 *  five-star beach club missed, best wishes/number-one
 *  priority over-blocked, tenant hosts render/codepen/
 *  codesandbox/stackblitz/super.site/typepad/livejournal
 *  leaked, AI label content visual stock. Structural
 *  separator/synonym/disclosure classes, legit model/
 *  person relief, recursive JSON scrub/classify,
 *  migration 0087 (0066-0080 byte-identical).
 *  Local only, builder recurrence -- not QA sign-off,
 *  hybrid flag OFF, no deploy/live/Places/Groq. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { confirmedWebsiteDomain } from "./brand-brain-wiring";
import { hasBlockedClaimPhrase } from "./extraction-quality-gate";
import {
  AI_SOURCE_CANONICAL_TOKENS, ATTRIBUTION_JSON_KEY_TOKENS,
  ATTRIBUTION_JSON_KEY_WORDS, CAPTION_JSON_KEY_TOKENS,
  CAPTION_JSON_KEY_WORDS, GENAI_PROVIDER_CANONICAL_TOKENS,
  LEGIT_MODEL_TAIL_WORDS, NON_AI_PROVIDER_CANONICAL_TOKENS,
  attributionIndicatesAi, captionWithoutStockAttribution,
  contentWithoutStockAttribution, isLegitProviderValue,
  jsonKeyClass, labelledProviderIndicatesAi,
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

describe("general separator class unknown provider -> ai (bb66961 B)", () => {
  const SEPS = [";", ",", "»", "@", "#", "::", "||", "=>", "->",
    ">>", "//", "+", "&", "*", "^", "%", "—", "–", "-", ":", "|",
    "/", "·", "•", "=", "~", "(", "<", ">", "?", "!", "$", "\\",
    "_", "."];
  it.each(SEPS)("Credit %s Velmora ai every surface", (sep) => {
    const shape = `Credit ${sep} Velmora`;
    expect(labelledProviderIndicatesAi(shape), shape).toBe(true);
    expect(normalizeMediaSource(shape), shape).toBe("ai");
    expect(attributionIndicatesAi(shape), shape).toBe(true);
    expect(mediaSourceFromAttribution(shape).mediaSource, shape)
      .toBe("ai");
    for (const [, base] of SECTORS) {
      for (const refs of [stockRefs, ownerRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "stock", refs,
        });
        expect(info.mediaSource, `${base} / ${shape}`).toBe("ai");
        expect(mediaSourceLabel(info), shape).toBe("AI image");
      }
      expect(captionWithoutStockAttribution(`${base}\n${shape}`),
        shape).toBe(base);
    }
  });
});

describe("label synonyms + AI disclosure head -> ai (bb66961 B)", () => {
  const SHAPES = [
    "Content credit: Velmora", "Content credit — Velmora",
    "Attributed to Velmora", "Attributed: Velmora",
    "Attribution to Velmora", "Image source: Velmora",
    "Photo source: Velmora", "Visual source — Velmora",
    "Media source: Velmora", "Content source: Velmora",
    "Picture source: Velmora", "Shot by Velmora",
    "Photographed by Velmora", "Captured by Velmora",
    "Taken by Velmora", "Filmed by Velmora",
    "Recorded by Velmora", "Credit line: Velmora",
    "Attribution line: Velmora", "Image credit line: Velmora",
    "Source credit: Velmora",
    "Via Velmora", "From Velmora",
    "AI image — Velmora", "AI image: Velmora",
    "AI photo — Jane Doe", "Generative image",
    "Generative image — Velmora", "Generative photo",
    "GenAI image — Velmora", "Synthetic image — Velmora",
    "AI-generated image — Velmora", "AI visual — Velmora",
    "Generative visual", "AI artwork — Velmora",
    "Sample imagery; Velmora", "Sample imagery, Velmora",
    "Sample imagery » Velmora", "Sample imagery @ Velmora",
    "Licensed stock :: Velmora", "Stock photo => Velmora",
  ];
  it.each(SHAPES)("%s ai, never owner/stock, label AI image",
    (shape) => {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: `Brunch\n${shape}`, hasMedia: true,
          mediaSource: "stock", refs,
        });
        expect(info.mediaSource, shape).toBe("ai");
        expect(mediaSourceLabel(info), shape).toBe("AI image");
        expect(mediaSourceLabel(info), shape)
          .not.toContain("Sample imagery");
      }
      expect(attributionIndicatesAi(shape), shape).toBe(true);
      expect(normalizeMediaSource(shape), shape).toBe("ai");
      expect(mediaSourceFromAttribution(shape).mediaSource, shape)
        .toBe("ai");
    });
  it.each(["AI image is never used here",
    "generative image of a beach at dawn",
    "Visual storytelling for small brands"])(
    "sentence mention derives nothing: %s", (line) => {
      expect(resolveMediaSource({
        caption: `Brunch\n${line}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, line).toBe("owner");
    });
});

describe("legit camera/storage/person relief (bb66961 B)", () => {
  const LEGIT = [
    "Leica SL3", "Leica M11", "Fujifilm GFX", "Fujifilm GFX100 II",
    "GoPro Hero", "GoPro HERO11 Black", "Nikon Zf", "Nikon Z6III",
    "Sony Alpha", "Sony Alpha 7 IV", "Sony α7 IV", "DJI",
    "DJI Mavic 3", "DJI Mini 4 Pro", "Panasonic", "Panasonic S5II",
    "Ricoh", "Ricoh GR III", "Ricoh GR IIIx", "Sigma", "Sigma fp",
    "Sigma 35mm", "Olympus", "Olympus OM-1", "OM System OM-1",
    "pCloud", "pCloud Drive", "Synology", "Synology Photos",
    "Synology NAS", "Elena Petrova", "Ivan Petrov",
    "Olga Smirnova", "Yuki Tanaka", "Priya Nair", "Omar Haddad",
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
    expect(mediaSourceFromAttribution(p), p).toEqual({});
    expect(labelledProviderIndicatesAi(p), p).toBe(false);
    expect(normalizeMediaSource(p), p).not.toBe("ai");
    for (const shape of [p, `Credit — ${p}`, `Credit; ${p}`,
      `Photo by ${p}`, `Shot by ${p}`, `Provided by ${p}`]) {
      const info = resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      });
      expect(info.mediaSource, shape).toBe("owner");
      expect(mediaSourceLabel(info), shape).toBe("Your photo");
    }
  });
  it.each(["Shot by Elena Petrova", "Credit; Elena Petrova",
    "Credit; Capture One 16.5", "Provided by our team",
    "Supplied by Malta Tourism Authority",
    "Image source: website", "Shot on Leica SL3",
    "Taken with Nikon Zf", "Credit — Leica SL3"])(
    "relief caption keeps owner: %s", (shape) => {
      expect(resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, shape).toBe("owner");
      expect(captionWithoutStockAttribution(`Brunch\n${shape}`),
        shape).toBe(`Brunch\n${shape}`);
    });
  it("stock person/legit tail stays stock", () => {
    for (const shape of ["Shot by Elena Petrova",
      "Sourced from Unsplash", "Credit — Leica SL3"]) {
      expect(resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "stock", refs: stockRefs,
      }).mediaSource, shape).toBe("stock");
    }
  });
  it.each(["Velmora 2.0", "Canon Velmora", "Foo Bar",
    "Adobe Express", "Photo Room"])(
    "unknown/registry stays ai: %s", (p) => {
      expect(isLegitProviderValue(p), p).toBe(false);
      expect(resolveMediaSource({
        caption: `Brunch\nCredit — ${p}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      }).mediaSource, p).toBe("ai");
    });
});

describe("JSON key class recursive scrub/classify (bb66961 B)", () => {
  const DOCS = [
    JSON.stringify({ visual_caption: "Brunch\nCredit — Velmora" }),
    JSON.stringify({ visualCaption: "Brunch\nCredit — Velmora" }),
    JSON.stringify({ caption: "Brunch", attribution_line: "Velmora" }),
    JSON.stringify({ caption: "Brunch",
      attributionLine: "Credit — Velmora" }),
    JSON.stringify({ caption: "Brunch",
      media: { attribution: { line: "Velmora" } } }),
    JSON.stringify({ caption: "Brunch",
      media: { visual: { caption: "Brunch\nCredit — Velmora" } } }),
    JSON.stringify({ visual: { caption_text: "Brunch\nCredit — Velmora" } }),
    JSON.stringify({ caption: { text: "Brunch\nCredit — Velmora" } }),
    JSON.stringify({ caption: "Brunch", credit_line: "Velmora" }),
    JSON.stringify({ caption: "Brunch", image_source: "Velmora" }),
    JSON.stringify({ caption: "Brunch", provider_name: "Velmora" }),
    JSON.stringify({ scenes: [{ visual_caption: "Brunch\nSource; Qorvia" }] }),
    JSON.stringify({ caption: "Brunch",
      nested: [{ attribution_line: "Qorvia" }] }),
    JSON.stringify({ caption: JSON.stringify(
      { visual_caption: "Brunch\nCredit; Velmora" }) }),
  ];
  it.each(DOCS)("ai + scrubbed refs/no-refs/content: %s", (doc) => {
    const bare = resolveMediaSource(
      { caption: doc, hasMedia: true }).mediaSource;
    expect(bare).toBe("ai");
    expect(resolveMediaSource({ content: doc, hasMedia: true })
      .mediaSource).toBe(bare);
    for (const refs of [stockRefs, ownerRefs, unknownRefs]) {
      const info = resolveMediaSource({
        caption: doc, hasMedia: true, refs, mediaSource: "stock",
      });
      expect(info.mediaSource, doc).toBe(bare);
      expect(mediaSourceLabel(info), doc).toBe("AI image");
      expect(mediaSourceFromRefs(refs, "stock", undefined, doc)
        .mediaSource, doc).toBe(bare);
    }
    expect(contentWithoutStockAttribution(doc), doc)
      .not.toMatch(/Velmora|Qorvia/);
    expect(captionWithoutStockAttribution(doc), doc)
      .not.toMatch(/Velmora|Qorvia/);
  });
  it("key class structural, legit JSON owner, zero refs none", () => {
    expect(jsonKeyClass("visual_caption").caption).toBe(true);
    expect(jsonKeyClass("attribution_line").attribution).toBe(true);
    expect(jsonKeyClass("media").caption).toBe(false);
    const legit = JSON.stringify({ caption: "Brunch",
      attribution_line: "Elena Petrova" });
    expect(resolveMediaSource({
      caption: legit, hasMedia: true, refs: ownerRefs,
      mediaSource: "owner",
    }).mediaSource).toBe("owner");
    expect(contentWithoutStockAttribution(legit))
      .toContain("Elena Petrova");
    const doc = DOCS[0]!;
    expect(resolveMediaSource(
      { caption: doc, hasMedia: true, refs: [] }).mediaSource)
      .toBe("none");
    expect(resolveMediaSource(
      { caption: doc, hasMedia: false }).mediaSource).toBe("none");
  });
});

describe("SQL 0087 label-class parity (bb66961 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("registry/JSON/model single-source + bare-ai + order", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS,
      ...NON_AI_PROVIDER_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    for (const key of [...CAPTION_JSON_KEY_TOKENS,
      ...ATTRIBUTION_JSON_KEY_TOKENS]) {
      expect(sql, key).toContain(`'${key}'`);
    }
    for (const word of [...CAPTION_JSON_KEY_WORDS,
      ...ATTRIBUTION_JSON_KEY_WORDS]) {
      expect(sql, word).toContain(word);
    }
    // Model-tail words trie-factored (ARE limit).
    expect(LEGIT_MODEL_TAIL_WORDS.length).toBeGreaterThan(10);
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("media_source_attribution_snapshot");
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("bare-ai preservation");
    expect(sql).toContain("Hybrid flag OFF is a");
    // General separator class, synonyms, disclosure head,
    // legit/person relief shapes.
    expect(sql).toContain("[^a-zA-Z0-9 \\t\\n]+");
    expect(sql).toContain("attributed");
    expect(sql).toContain("provided|supplied|sourced");
    expect(sql).toContain("ai|genai|generated|synthetic|machine");
    expect(sql).toContain("petrova".slice(0, 0) + "ova|eva|ina");
    expect(sql.indexOf("when rc.ref_count = 0 then 'none'"))
      .toBeLessThan(sql.indexOf("when ((true"));
    expect(sql.indexOf(
      "when p.content_version_id is not null or s.content_version_id is not null or b.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
  });
});

const PRICE_OFFERS = [
  "early-bird", "early bird", "early-bird rate",
  "early bird tickets", "early-bird booking", "early-bird special",
  "zero-deposit", "zero deposit", "zero-deposit booking",
  "no-deposit booking", "£0 deposit", "€0 deposit",
  "prices start at", "starting at just", "as little as",
  "for as little as", "no extra charge", "at no additional cost",
  "fully refundable", "free to cancel", "cancel free of charge",
  "no card required", "no credit card required", "first month free",
  "bonus night", "complimentary night", "welcome drink on arrival",
  "airport transfer included", "parking included",
  "excluding city tax", "late checkout fee", "early check-in charge",
  "two-night minimum stay", "online-only deal", "festive package",
  "christmas package", "honeymoon package", "wedding package",
  "lunch deal", "dinner deal", "save twenty percent",
  "savings of up to half", "group bookings save", "weekly discounts",
  "monthly discounts", "seasonal savings", "spa day package",
  "unlimited classes monthly fee", "extra person charge",
  "additional guest charge", "pay on departure",
  "book direct for perks", "direct booking perks", "member pricing",
  "loyalty member pricing", "student pricing", "concession pricing",
  "child rates", "children's rates", "family pricing",
  "couples pricing", "off-peak pricing", "peak pricing",
  "weekend pricing", "midweek pricing", "advance purchase discount",
  "prepay discount", "pay now discount", "bundle and save",
  "package and save", "stay and save", "dine and save",
  "treatment bundle", "class pack", "10-class pack", "session bundle",
  "intro offer", "introductory rates", "new client rates",
  "refer a friend and both save", "bring a friend half price",
  "kids stay free", "children dine free", "pet stays free",
  "free night when you book three", "third night on us",
  "stay two nights third free",
  "complimentary upgrade subject to availability",
  "upgrade subject to availability", "best rate when you book direct",
  "lowest price when you book direct", "price includes breakfast",
  "rate includes parking", "all-inclusive rate", "half board included",
  "breakfast on us", "dinner on us", "drinks on us",
  "no upfront payment", "nothing upfront", "pay nothing upfront",
  "deposit-free", "interest-free instalments", "0% apr finance",
  "spread payments over 12 months", "monthly payment plan",
  "annual membership savings", "gift cards available", "earn points",
  "cashback on bookings", "find a lower price", "we will match it",
  "exclusive online rates", "web exclusive offer", "flash sale ends",
  "summer savings", "winter deals", "valentine package",
  "easter break deal", "birthday offer", "anniversary package",
  "romantic getaway package", "value package", "saver package",
  "deal of the week", "offer of the week", "limited offer",
  "special offer", "promotional offer", "discount offer",
  "reduced price", "lower price", "cheaper rates", "best value",
  "great value package", "value for money", "budget rates",
  "affordable rates",
];
describe("verbal price fresh class + residuals (bb66961 B)", () => {
  it.each(PRICE_OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each(["early bird catches the worm", "early morning yoga",
    "zero waste kitchen", "deposit your luggage", "free parking",
    "free wifi", "rate our service", "special menu",
    "welcome drink menu", "parking available",
    "airport transfer available", "christmas menu", "wedding venue",
    "birthday party", "anniversary dinner", "value our guests",
    "budget travel tips"])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it("early-bird/zero-deposit residual in all 5 sectors", () => {
    for (const [sector, base] of SECTORS) {
      for (const phrase of ["early-bird rate", "early-bird",
        "zero-deposit booking", "zero deposit"]) {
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

describe("claims five-star club vs legit relief (bb66961 B)", () => {
  it.each(["five-star beach club", "five-star rooftop bar",
    "five-star country house", "five-star city break",
    "five-star wedding venue", "five-star private clinic",
    "5-star beach club in Malta", "five star beach club",
    "fivestar beach club", "five-star beachclub",
    "five-star pool club", "five-star members club",
    "five-star health club", "five-star country club",
    "five-star golf club", "five-star yacht club"])(
    "blocked: %s", (c) => {
      expect(hasBlockedClaimPhrase(c), c).toBe(true);
    });
  it.each(["best wishes", "best wishes for Christmas",
    "with best wishes", "best regards", "all the best",
    "best of luck", "number-one priority",
    "our number one priority is safety", "number 1 priority",
    "no.1 priority", "five-star anise", "five-star hotel rooms"])(
    "legit: %s", (c) => {
      expect(hasBlockedClaimPhrase(c), c).toBe(false);
    });
});

describe("tenant/shared hosts denied (bb66961 B)", () => {
  it.each(["render.com", "pearl.render.com", "www.render.com",
    "codepen.io", "pearl.codepen.io", "codepen.com",
    "codesandbox.io", "pearl.codesandbox.io", "stackblitz.com",
    "pearl.stackblitz.com", "super.site", "pearl.super.site",
    "typepad.com", "pearl.typepad.com", "livejournal.com",
    "pearl.livejournal.com", "jsfiddle.net", "pearl.jsfiddle.net"])(
    "denied apex+tenant: %s", (h) => {
      expect(confirmedWebsiteDomain(`https://${h}`), h)
        .toBeUndefined();
    });
  it.each(["pearldental.mt", "render.mt", "super.mt",
    "pearlhotel.com.mt", "shop.pearldental.mt"])(
    "own domain preserved: %s", (h) => {
      expect(confirmedWebsiteDomain(`https://${h}`), h)
        .toBeDefined();
    });
});
