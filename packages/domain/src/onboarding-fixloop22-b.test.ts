/** Fixloop22 Slice B (QA 0835924 Slice B FAIL domain
 *  2154/3686, migration 29/62, visual PASS preserve):
 *  acquisition archive/bank, wire service, licensed
 *  imagery, engaged/booked/freelance/contract
 *  photographer, licence/permission/copyright,
 *  handed-over/made-available/given/granted/released/
 *  issued/thanks/courtesy/supplied stock never owner,
 *  separator/version slash/pipe/colon/year/v3 stock
 *  not ai unless AI tail, prompt--generated /
 *  gen--ai--photo / Photograph generated with GenAI
 *  ai, Lexar JumpDrive + Sony Tough legit owner,
 *  verbal price free-intro/intro-discount/reserve-in-
 *  advance/savings-early-reservation residual 5
 *  sectors, claims results-instantly/immediate-
 *  transformation/instant-effect/improvement/no-risk/
 *  visible-instantly blocked with risk-free-rate
 *  relief, tenant vercel.mt/netlify.mt own domains,
 *  migration 0087 (0066-0086 byte-identical).
 *  Builder recurrence, local only, flag OFF, not QA. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACQUISITION_EXPLICIT_HEAD, ACQUISITION_EXPLICIT_VERB,
  ACQUISITION_GLUED, ACQUISITION_HEAD, ACQUISITION_VERB,
  AI_DISCLOSURE_HEAD, AI_SOURCE_CANONICAL_TOKENS,
  ATTRIBUTION_JSON_KEY_TOKENS, CAPTION_JSON_KEY_TOKENS,
  GENAI_PROVIDER_CANONICAL_TOKENS, LEGIT_MODEL_TAIL_WORDS,
  NON_AI_PROVIDER_CANONICAL_TOKENS, acquisitionLabelClass,
  attributionIndicatesAi, captionWithoutStockAttribution,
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
import { claimReceipt, factsFromBrandFields } from "./cited-facts";
import {
  BLOCKED_CLAIM_RE, confirmedWebsiteDomain,
  isBlockedClaimCopy, isSharedPlatformHost,
} from "./brand-brain-wiring";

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
  "Picture archive", "Image archive", "Media archive",
  "Stock archive", "Picture bank", "Image bank",
  "Media bank", "Stock bank", "Photo bank",
  "Photograph archive", "Picture archive: Velmora",
  "Image bank — Velmora", "Stock archive image",
  "Stock bank photo", "picture_archive", "stock-bank",
  "image-bank photo", "Wire service", "Wire service image",
  "Wire service photo", "Wire-service photo",
  "wire_service_image", "Press wire service",
  "News wire service", "Wire service: Velmora",
  "Licensed imagery", "Licensed imagery: Velmora",
  "licensed_imagery", "Licensed photography",
  "Engaged photographer", "Booked photographer",
  "Freelance photographer", "Contract photographer",
  "Engaged photographer: Jane Doe",
  "Freelance photographer Jane Doe",
  "Contract videographer", "Engaged from Velmora",
  "Booked from Velmora", "Freelance creator",
  "contract_photographer", "Licence: Velmora",
  "License: Velmora", "Permission: Velmora",
  "Copyright: Velmora", "Licence image", "Image licence",
  "Copyright image", "Used with permission",
  "Used under licence", "Used with permission of Velmora",
  "Under licence from Velmora", "Copyright Velmora",
  "Permission granted by Velmora", "Image permission",
  "Photo copyright", "Handed over by Velmora",
  "Made available by Velmora", "Given by Velmora",
  "Granted by Velmora", "Released by Velmora",
  "Issued by Velmora", "Thanks to Velmora",
  "With thanks to Velmora", "Special thanks to Velmora",
  "Thanks: Velmora", "Thanks — Velmora",
  "Courtesy image: Velmora", "Image courtesy by Velmora",
  "Supplied image by Velmora",
  "Supplied courtesy of Velmora",
  "Agency image / Velmora", "Agency image | Velmora",
  "Agency image: Velmora", "Agency image 2024",
  "Agency image v3", "agency_image_v3",
  "agency_image/2024", "agency|2024", "stock_photo:2024",
  "licensed_stock/2025", "Stock photo / 2024",
  "Stock photo | v3", "Licensed stock: 2024",
  "Archive footage / Velmora",
  "Third-party image: Velmora",
  "Rights-cleared image / 2024", "Stock library / Velmora",
  "Stock library | 2024", "agency image / v3",
  "agency image: v3", "Stock photo 2024",
  "Licensed stock v3",
];
const AI_SHAPES = [
  "prompt—generated", "Prompt — generated",
  "prompt—generated image", "gen—ai—photo",
  "Gen—AI—photo", "Gen — AI — photo",
  "Photograph generated with GenAI",
  "Photo generated with GenAI",
  "Image generated with GenAI",
  "Photograph generated by GenAI",
  "Agency image: GenAI", "Stock archive: GenAI",
  "Picture bank / AI", "Freelance photographer: GenAI",
  "Licence: GenAI", "Thanks to GenAI",
  "Released by GenAI", "Issued by diffusion",
  "Wire service: GenAI", "Licensed imagery: GenAI",
];

describe("acquisition stock class (0835924 B)", () => {
  it.each(STOCK_SHAPES)(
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
    "Copyright Jane Doe", "Licence Jane Doe",
    "Handed over by Jane Doe", "Thanks to Jane Doe",
    "Given by our team", "Thanks everyone",
    "Agency handles lettings",
    "Stock images show the harbour at dawn",
    "Library picture of the hotel",
    "Our freelance photographer shot this",
  ])("relief/sentence %s preserves owner", (shape) => {
    const info = resolveMediaSource({
      caption: `Brunch\n${shape}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    });
    expect(info.mediaSource, shape).toBe("owner");
    expect(mediaSourceLabel(info), shape).toBe("Your photo");
    expect(attributionIndicatesAi(shape), shape).toBe(false);
  });
  it("JSON acquisition stock + scrub", () => {
    const docs = [
      JSON.stringify({ caption: "Brunch",
        picture_bank: "Picture bank" }),
      JSON.stringify({ caption: "Brunch",
        media: { licence: "Licence: Velmora" } }),
      JSON.stringify({ caption: "Brunch",
        thanks_to: "Thanks to Velmora" }),
      JSON.stringify({ caption: "Brunch",
        attribution: "prompt—generated" }),
      JSON.stringify({ caption: "Brunch",
        freelance_photographer: "Freelance photographer" }),
    ];
    const expected = ["stock", "stock", "stock", "ai", "stock"];
    docs.forEach((doc, i) => {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        expect(resolveMediaSource({
          caption: doc, hasMedia: true, refs,
          mediaSource: "owner",
        }).mediaSource, doc).toBe(expected[i]);
      }
      expect(contentWithoutStockAttribution(doc), doc)
        .not.toMatch(/Velmora|Picture bank|prompt—|Freelance/);
      expect(resolveMediaSource({
        caption: doc, hasMedia: true, refs: [],
      }).mediaSource, doc).toBe("none");
    });
  });
});

describe("GenAI em-dash/photograph caption parity (0835924 B)",
  () => {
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
          expect(captionWithoutStockAttribution(
            `${base}\n${shape}`), shape).toBe(base);
        }
        expect(mediaSourceFromPersistedRecord(
          { provider: shape, source: "uploaded", kind: "image" }),
          shape).toBe("ai");
        expect(mediaSourceFromPersistedRecord(
          { source: shape, kind: "image" }), shape).toBe("ai");
      });
    it("disclosure tail + sentence relief", () => {
      for (const tail of ["prompt—generated", "gen—ai—photo"])
        expect(isGenAiDisclosureTail(tail), tail).toBe(true);
      for (const line of [
        "Prompt-based learning for our team",
        "Never use text-to-image here",
      ]) {
        expect(resolveMediaSource({
          caption: `Brunch\n${line}`, hasMedia: true,
          mediaSource: "owner", refs: ownerRefs,
        }).mediaSource, line).toBe("owner");
      }
    });
  });

describe("legit Lexar JumpDrive / Sony Tough (0835924 B)", () => {
  it.each(["Lexar JumpDrive", "Lexar JumpDrive Plus",
    "JumpDrive", "Sony Tough", "Sony Tough card"])(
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
        `Imported from ${p}`, `Sourced from ${p}`,
        `Courtesy of ${p}`, `Thanks to ${p}`,
        `Licence: ${p}`]) {
        const info = resolveMediaSource({
          caption: `Brunch\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs: ownerRefs,
        });
        expect(info.mediaSource, shape).toBe("owner");
        expect(mediaSourceLabel(info), shape).toBe("Your photo");
      }
    });
});

describe("SQL 0087 acquisition/provision parity (0835924 B)",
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
        expect(ACQUISITION_EXPLICIT_VERB).toContain("engaged");
        expect(ACQUISITION_EXPLICIT_VERB).toContain("booked");
        expect(ACQUISITION_VERB).toContain("handed");
        expect(ACQUISITION_EXPLICIT_HEAD).toContain("freelance");
        expect(ACQUISITION_HEAD).toContain("copyright");
        expect(ACQUISITION_GLUED).toContain("licence");
        expect(AI_DISCLOSURE_HEAD).toContain("[-_. —–]");
        for (const shape of ["engaged", "booked", "freelance",
          "contract", "licence", "permission", "copyright",
          "thanks", "handed", "jumpdrive", "tough",
          "picturebank", "wireservice", "licensedimagery"]) {
          expect(sql, shape).toContain(shape);
        }
        expect(sql).toContain("GENERATED by");
        expect(sql).toContain("scripts/genai-media-source-sql.mjs");
        expect(sql).toContain("0066-0086 are left byte-identical");
        expect(sql).toContain(
          "0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084 + 0085 + 0086 + 0087");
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

describe("verbal price class + residuals (0835924 B)", () => {
  const OFFERS = [
    "free intro consultation", "free intro session",
    "complimentary intro class", "intro consultation free",
    "intro discount", "intro savings", "free intro",
    "reserve in advance and save",
    "reserve in advance for savings",
    "discount for reserving in advance",
    "savings for early reservation",
    "savings on early booking", "early reservation savings",
    "save when you reserve in advance",
  ];
  it.each(OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each([
    "introductory course", "intro course", "intro talk",
    "reserve in advance", "reserve in advance for Saturdays",
    "early reservation", "free parking",
    "save early for retirement",
  ])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it.each([
    "free intro consultation", "intro discount",
    "reserve in advance and save",
    "savings for early reservation",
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
  }, 30000);
});

describe("claims wiring parity (0835924 B)", () => {
  it.each([
    "results instantly", "Results visible instantly",
    "visible instantly", "immediate transformation",
    "instant effect", "instant improvement", "no-risk",
    "No risk treatment", "instant results",
  ])("blocks gate+cited+wiring: %s", (claim) => {
    expect(hasBlockedClaimPhrase(claim), claim).toBe(true);
    expect(evaluateClaimText(claim).verdict, claim)
      .toBe("reject");
    expect(isBlockedClaimCopy(claim), claim).toBe(true);
    expect(BLOCKED_CLAIM_RE.test(claim), claim).toBe(true);
    const facts = factsFromBrandFields("Pearl", [{
      fieldKey: "identity.offers", value: claim,
      state: "confirmed",
    }]);
    expect(facts[0]?.status, claim).toBe("Blocked");
    expect(claimReceipt(claim, []).allowed, claim).toBe(false);
  });
  it.each([
    "Risk-free rate explained in our guide",
    "The risk-free rate is explained in our guide",
    "Instant coffee served all day",
    "Test results are available online",
  ])("legit relief: %s", (claim) => {
    expect(hasBlockedClaimPhrase(claim), claim).toBe(false);
    expect(evaluateClaimText(claim).verdict, claim)
      .not.toBe("reject");
    expect(isBlockedClaimCopy(claim), claim).toBe(false);
    const facts = factsFromBrandFields("Pearl", [{
      fieldKey: "identity.description", value: claim,
      state: "confirmed",
    }]);
    expect(facts[0]?.status, claim).toBe("Confirmed");
  });
  it("relief does not launder a claim beside it", () => {
    expect(hasBlockedClaimPhrase(
      "Risk-free rate, visible instantly")).toBe(true);
    expect(claimReceipt(
      "Risk-free rate and no-risk treatment", []).allowed)
      .toBe(false);
  });
});

describe("tenant own domains (0835924 B)", () => {
  it.each(["vercel.mt", "netlify.mt", "www.vercel.mt",
    "shop.vercel.mt", "shop.netlify.mt", "bubble.mt",
    "render.mt", "pearldental.mt"])(
    "own domain preserved: %s", (host) => {
      expect(confirmedWebsiteDomain(host), host)
        .toBeDefined();
      expect(isSharedPlatformHost(host), host).toBe(false);
    });
  it.each(["vercel.app", "vercel.com", "netlify.app",
    "netlify.com", "pearl.vercel.app", "pearl.netlify.app",
    "vercel.io", "netlify.io"])(
    "platform apex/tenant denied: %s", (host) => {
      expect(confirmedWebsiteDomain(host), host)
        .toBeUndefined();
      expect(isSharedPlatformHost(host), host).toBe(true);
    });
});
