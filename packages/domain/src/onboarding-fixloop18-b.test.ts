/** Fixloop18 Slice B (QA 5a107cc Slice B FAIL):
 *  acquisition synonyms Footage credit/Delivered/
 *  Licensed/Obtained/Acquired/Downloaded/Imported/
 *  Pulled/Stock source labelled Your photo, disclosure
 *  Neural/Gen-AI/A.I./Artificial intelligence/AI
 *  social/Machine made leaked, legit person 10/30 and
 *  camera/storage Canon EOS R6 Mark II/PowerShot/
 *  Sigma fp L/Seagate/WD/SanDisk/Lexar/Kingston
 *  over-blocked ai with SQL parity mismatch, verbal
 *  price pre-booking/deposit waived/starting
 *  ninety-nine/weekly rental no residual, bare ai
 *  after full rerun flipped owner. Structural token
 *  classes, migration 0087 (0066-0080 byte-identical).
 *  Local only, builder recurrence -- not QA sign-off,
 *  hybrid flag OFF, no deploy/live/Places/Groq. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACQUISITION_HEAD, ACQUISITION_VERB,
  AI_SOURCE_CANONICAL_TOKENS, ATTRIBUTION_JSON_KEY_TOKENS,
  CAPTION_JSON_KEY_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  LEGIT_MODEL_TAIL_WORDS, NON_AI_PROVIDER_CANONICAL_TOKENS,
  PERSON_NAME_TOKENS, acquisitionLabelClass,
  attributionIndicatesAi, captionWithoutStockAttribution,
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

describe("acquisition synonym class -> stock (5a107cc B)", () => {
  const SHAPES = [
    "Footage credit: Velmora", "Footage credit — Velmora",
    "Footage credit; Velmora", "Delivered by Velmora",
    "Licensed by Velmora", "Licensed from Velmora",
    "Obtained from Velmora", "Acquired from Velmora",
    "Downloaded from Velmora", "Imported from Velmora",
    "Pulled from Velmora", "Retrieved from Velmora",
    "Fetched from Velmora", "Stock source: Velmora",
    "Stock source — Velmora", "Stock credit: Velmora",
    "Licensed footage", "Stock footage", "Licensed image",
    "Licensed stock", "Image downloaded from Velmora",
    "Footage delivered by Velmora",
    "Licensed from Unsplash", "Pulled from Instagram",
    "Stock source: Unsplash",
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
        // Zero refs is none, never stock/owner.
        expect(resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs: [],
        }).mediaSource, shape).toBe("none");
        expect(captionWithoutStockAttribution(
          `${base}\n${shape}`), shape).toBe(base);
      }
      // Attribution surface over owner refs is stock too.
      expect(mediaSourceFromRefs(
        ownerRefs, "owner", shape, "Brunch").mediaSource,
        shape).toBe("stock");
    });
  it.each([
    "Downloaded from Midjourney", "Licensed from Velmora AI",
    "Footage credit: Midjourney", "Acquired from GenAI",
    "Licensed stock :: Velmora", "Stock photo => Velmora",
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
  });
  it.each([
    "Delivered by Jane Doe", "Footage credit: Jane Doe",
    "Obtained from our team", "Imported from Google Drive",
    "Downloaded from our archive",
  ])("relief tail %s preserves owner", (shape) => {
    expect(acquisitionLabelClass(shape)?.kind, shape)
      .toBe("relief");
    const info = resolveMediaSource({
      caption: `Brunch\n${shape}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    });
    expect(info.mediaSource, shape).toBe("owner");
    expect(mediaSourceLabel(info), shape).toBe("Your photo");
    expect(captionWithoutStockAttribution(`Brunch\n${shape}`),
      shape).toBe(`Brunch\n${shape}`);
  });
  it("JSON acquisition attribution/caption stock + scrub", () => {
    const docs = [
      JSON.stringify({ caption: "Brunch",
        attribution_line: "Downloaded from Velmora" }),
      JSON.stringify({ visual_caption:
        "Brunch\nFootage credit: Velmora" }),
      JSON.stringify({ caption: "Brunch",
        media: { attribution: { line: "Stock source: Velmora" } } }),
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
        .not.toMatch(/Velmora/);
      expect(resolveMediaSource({
        caption: doc, hasMedia: true, refs: [],
      }).mediaSource, doc).toBe("none");
    }
  });
});

describe("disclosure class -> AI image (5a107cc B)", () => {
  const SHAPES = [
    "Neural image", "Neural image — Velmora", "Neural",
    "Neural photo", "Gen-AI image", "Gen-AI", "Gen-AI photo",
    "Gen AI image", "A.I. image", "A.I.", "A.I. generated",
    "Artificial intelligence image", "Artificial intelligence",
    "Artificial intelligence — Velmora", "AI social",
    "AI social image", "AI social media", "Machine made",
    "Machine-made image", "Machine made — Velmora",
    "Neural generated image", "Machine created visual",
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
          mediaSource: "stock", refs,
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
    expect(mediaSourceFromRefs(
      ownerRefs, "owner", shape, "Brunch").mediaSource,
      shape).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: shape, source: "uploaded", kind: "image" }),
      shape).toBe("ai");
  });
  it.each([
    "Artificial intelligence for small brands",
    "Neural networks for clinics", "Machine made pasta",
    "AI image is never used here",
    "generative image of a beach",
  ])("sentence mention derives nothing: %s", (line) => {
    expect(resolveMediaSource({
      caption: `Brunch\n${line}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    }).mediaSource, line).toBe("owner");
  });
});

describe("legit camera/storage/person relief (5a107cc B)", () => {
  const LEGIT = [
    "Canon EOS R6 Mark II", "Canon EOS R5", "Canon PowerShot",
    "Canon PowerShot G7 X Mark III", "PowerShot",
    "Sigma fp L", "Sigma fp", "Seagate", "Seagate Drive",
    "Seagate Expansion", "WD", "WD My Passport",
    "Western Digital", "SanDisk", "SanDisk Extreme",
    "Lexar", "Kingston", "Kingston DataTraveler",
    "Sofia Coppola", "Ingrid Bergman", "Kwame Mensah",
    "Amara Okafor", "Zainab Alami", "Mihai Ionescu",
    "Giorgi Beridze", "Chidi Eze", "Ngozi Adeyemi",
    "Sipho Dlamini", "Aroha Ngata", "Lucas Silva",
    "Beatriz Santos", "Marie Dubois", "Pieter van Dam",
    "Sanne de Vries", "Jan van der Berg", "Sean O'Brien",
    "Callum MacDonald", "Hamish MacLeod", "Elena Petrova",
    "Leica SL3", "Capture One 16.5",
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
    expect(normalizeMediaSource(p), p).not.toBe("ai");
    for (const shape of [p, `Credit — ${p}`, `Photo by ${p}`,
      `Shot by ${p}`]) {
      const info = resolveMediaSource({
        caption: `Brunch\n${shape}`, hasMedia: true,
        mediaSource: "owner", refs: ownerRefs,
      });
      expect(info.mediaSource, shape).toBe("owner");
      expect(mediaSourceLabel(info), shape).toBe("Your photo");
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

describe("SQL 0087 acquisition/disclosure parity (5a107cc B)", () => {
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
    // Person lexicon is single-source in SQL person shape
    // (trie-factored in 0085 for the ARE memory limit).
    for (const name of ["sofia", "ingrid", "kwame", "amara",
      "pieter", "sanne", "sean", "callum"]) {
      expect(PERSON_NAME_TOKENS as readonly string[], name)
        .toContain(name);
    }
    expect(readFileSync(new URL(
      "../../../scripts/genai-media-source-sql.mjs",
      import.meta.url), "utf8"))
      .toContain("trieAlt(personNameTokens)");
    expect(ACQUISITION_VERB).toContain("delivered");
    expect(ACQUISITION_HEAD).toContain("footage");
    for (const shape of ["delivered|licensed|licenced|obtained",
      "acquired|downloaded|imported|pulled",
      "artificial intelligence", "machine[- ]made",
      "neural", "gen[- —–]+ai", "powershot", "seagate",
      "sandisk", "lexar", "kingston", "mark", "passport"]) {
      expect(sql, shape).toContain(shape);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("origin");
    expect(sql).toContain("b.origin = 'guard'");
    expect(sql).toContain("Hybrid flag OFF is a");
    expect(sql.indexOf("when rc.ref_count = 0 then 'none'"))
      .toBeLessThan(sql.indexOf("when ((true"));
    expect(sql.indexOf(
      "when p.content_version_id is not null or s.content_version_id is not null or b.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
  });
});

describe("verbal price class + residuals (5a107cc B)", () => {
  const OFFERS = [
    "pre-booking", "pre-booking rate", "prebooking",
    "pre-booking discount", "pre-book pricing",
    "deposit waived", "deposit is waived",
    "we waive the deposit", "waived deposit",
    "deposit waiver", "booking deposit waived",
    "starting ninety-nine", "starting at ninety-nine",
    "starting from ninety nine", "starting ninety-nine euros",
    "from ninety-nine", "prices from ninety-nine",
    "ninety-nine euros", "starting twenty-five",
    "starting at 99", "weekly rental", "weekly rental rate",
    "monthly rental", "daily hire", "rental per week",
    "rent per month", "weekly rent",
  ];
  it.each(OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each([
    "pre-book your table", "deposit your luggage",
    "starting soon", "starting lineup", "weekly menu",
    "weekly classes", "early bird catches the worm",
    "zero waste kitchen", "free parking", "free wifi",
  ])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it("price residual in all 5 sectors, never confirmed", () => {
    for (const [sector, base] of SECTORS) {
      for (const phrase of ["pre-booking rate", "pre-booking",
        "deposit waived", "starting ninety-nine",
        "weekly rental"]) {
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
        // Price is residual-only: no concept confirms it.
        for (const concept of r.concepts) {
          expect(concept.state, `${sector} ${phrase}`)
            .toBe("Suggested");
          expect(concept.confirmable, `${sector} ${phrase}`)
            .toBe(false);
        }
      }
    }
  });
});
