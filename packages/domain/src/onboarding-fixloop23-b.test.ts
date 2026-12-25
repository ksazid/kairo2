/** Fixloop23 Slice B (fresh paraphrases, builder):
 *  acquisition procured/licensed/commissioned/library/
 *  archive/agency/freelance/rights/courtesy/supplied
 *  variants (separators/versions/glued) stock never
 *  owner/ai; disclosure generated/rendered/synthetic/
 *  neural/prompt/model/provider-unknown ai; legit
 *  person/camera/storage relief preserved; verbal
 *  price fresh residual 5 sectors; claims fresh
 *  blocked + legit relief; tenant platform denied,
 *  own .mt preserved; migration 0087 single-source
 *  generated (0066-0086 byte-identical). Local only,
 *  hybrid flag OFF, builder not QA. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACQUISITION_EXPLICIT_HEAD, ACQUISITION_EXPLICIT_VERB,
  ACQUISITION_GLUED, ACQUISITION_HEAD, ACQUISITION_VERB,
  AI_DISCLOSURE_HEAD, AI_SOURCE_CANONICAL_TOKENS,
  ATTRIBUTION_JSON_KEY_TOKENS, CAPTION_JSON_KEY_TOKENS,
  GENAI_PROVIDER_CANONICAL_TOKENS,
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
  "Procured imagery", "Procured visual", "Procurement image",
  "Procurement: Velmora", "Image procurement",
  "Procured under licence", "Procured for editorial use",
  "procured_image_v2", "procured/image", "ProcuredImage",
  "Licensed for commercial use", "Licensed for editorial use",
  "Licensing: Velmora", "Licensor: Velmora", "Licensor image",
  "Licence-held image", "Licence holder: Velmora",
  "Licensee image", "Sub-licensed image", "Sublicensed image",
  "Licensed under Creative Commons", "Creative Commons image",
  "CC BY image", "CC-BY-SA photo", "Public domain image",
  "Royalty bearing image", "Rights holder: Velmora",
  "Rights owner: Velmora", "All rights reserved: Velmora",
  "Usage rights: Velmora", "Usage licence: Velmora",
  "Image rights: Velmora", "Cleared for use",
  "Cleared rights image", "Rights-cleared for commercial use",
  "Commissioned imagery", "Commissioned work",
  "Commission: Velmora", "Commissioned through an agency",
  "Commissioned shoot", "Commissioned photography",
  "commissioned_image/2025", "Commissioned photographer Jane Doe",
  "Library imagery", "Archive imagery", "Archived image",
  "Archival imagery", "Picture library", "Photo library",
  "Media archive image", "Archive photo: Velmora",
  "Library photo / 2024", "archivedimage", "LibraryImage",
  "Agency imagery", "Agency-supplied image",
  "Supplied by an agency", "Via agency", "Through an agency",
  "Freelance imagery", "Freelancer image",
  "Freelancer: Jane Doe", "Freelance-supplied image",
  "Independent photographer", "External photographer",
  "Contracted photographer", "Contracted image",
  "Subcontracted image", "Outsourced image",
  "Outsourced photography", "With courtesy of Velmora",
  "By courtesy of Velmora", "Supplied imagery",
  "Supplier image", "Supplier: Velmora", "Provision: Velmora",
  "Delivery: Velmora", "Handed to us by Velmora",
  "Passed on by Velmora", "Contributed by Velmora",
  "Contributor image", "Contributor: Velmora",
  "Submitted by Velmora", "Submission: Velmora",
  "Donated image", "Donated by Velmora", "Gifted image",
  "Gifted by Velmora", "Stock—photo", "Freelance—photographer",
  "Agency·Velmora", "Agency::Velmora", "Supplied—Velmora",
  "Agency image (2024)", "Agency image ©2024",
  "Agency image © Velmora", "© Velmora", "©2024 Velmora",
  "Copyright © Velmora", "stockfromvelmora", "agencyimage",
  "Obtained imagery", "Acquired imagery", "Sourced imagery",
  "Sourcing: Velmora", "Imported imagery", "Downloaded imagery",
  "Reprinted with permission", "Republished with permission",
  "Syndication: Velmora", "Syndicated imagery",
  "Distribution: Velmora", "Borrowed imagery", "Loaned imagery",
  "Rented imagery", "Leased imagery", "Hired imagery",
  "Engaged imagery", "Booked imagery", "Purchased imagery",
  "Bought imagery", "Thank you to Velmora",
  "Thanks go to Velmora", "Grateful to Velmora",
  "Acknowledgement: Velmora", "Credit goes to Velmora",
  "Credits go to Velmora", "Third-party photographer",
  "Courtesy footage: Velmora",
];
const AI_SHAPES = [
  "Rendered visual", "Prompt visual", "Model-generated image",
  "Generated by a model", "Generated with a model",
  "Created by a model", "Rendered by a model",
  "Artificial-intelligence visual", "A I visual",
  "Rendered from a prompt", "Unknown provider image",
  "Model: Velmora", "Tool: Velmora", "modelgenerated",
  "Generated—image", "Rendered—visual", "Model: Zynthora X1",
  "AI-generated visual", "Synthetic visual", "Neural visual",
  "Prompt-generated visual", "Generated from a prompt",
  "Velmora-generated", "Generated with Velmora",
  "Procured from GenAI", "Agency image: GenAI",
  "Licensor: GenAI", "Freelancer: GenAI",
];

describe("fresh acquisition stock class (loop23 B)", () => {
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
    "Photo by Jane Doe", "Credit: Maria Garcia",
    "Shot by Jane Doe", "Taken by our team",
    "Copyright Jane Doe", "Licence Jane Doe",
    "Thanks to Jane Doe", "Given by our team",
    "Agency handles lettings",
    "Stock images show the harbour at dawn",
    "Library picture of the hotel",
    "Our freelance photographer shot this",
    "Made with love", "Created by Maria Garcia",
    "Credit — Capture One 16.5", "Photo by Elena Petrova",
    "Imported from Google Drive", "Sourced from our archive",
    "Courtesy of our team", "Shot on iPhone",
    "Tool: Photoshop", "Model: iPhone 15 Pro",
  ])("relief %s preserves owner", (shape) => {
    const info = resolveMediaSource({
      caption: `Brunch\n${shape}`, hasMedia: true,
      mediaSource: "owner", refs: ownerRefs,
    });
    expect(info.mediaSource, shape).toBe("owner");
    expect(mediaSourceLabel(info), shape).toBe("Your photo");
    expect(attributionIndicatesAi(shape), shape).toBe(false);
  });
  it.each(["Canon EOS R5", "Sony A7 IV", "Google Photos",
    "Lexar JumpDrive", "Sony Tough", "Samsung T7 Shield",
    "WD My Passport", "Kingston Canvas Select"])(
    "legit camera/storage %s owner", (p) => {
      expect(isLegitProviderValue(p), p).toBe(true);
      expect(mediaSourceFromPersistedRecord(
        { provider: p, source: "uploaded", kind: "image" }), p)
        .toBe("owner");
      expect(attributionIndicatesAi(p), p).toBe(false);
    });
  it("JSON fresh acquisition stock/ai + scrub", () => {
    const docs = [
      JSON.stringify({ caption: "Brunch",
        procurement: "Procurement: Velmora" }),
      JSON.stringify({ caption: "Brunch",
        media: { licensor: "Licensor: Velmora" } }),
      JSON.stringify({ caption: "Brunch",
        contributor: "Contributor: Velmora" }),
      JSON.stringify({ caption: "Brunch",
        attribution: "model-generated" }),
      JSON.stringify({ caption: "Brunch",
        freelancer: "Freelancer: Jane Doe" }),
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
        .not.toMatch(/Velmora|Procurement|Licensor|model-generated|Freelancer/);
      expect(resolveMediaSource({
        caption: doc, hasMedia: true, refs: [],
      }).mediaSource, doc).toBe("none");
    });
  });
});

describe("fresh disclosure ai class (loop23 B)", () => {
  it.each(AI_SHAPES)("%s explicit ai / unknown stock",
    (shape) => {
      const expected = ["Unknown provider image",
        "Model: Velmora", "Tool: Velmora",
        "Model: Zynthora X1"].includes(shape)
        ? "stock" : "ai";
      expect(attributionIndicatesAi(shape), shape).toBe(true);
      expect(normalizeMediaSource(shape), shape).toBe(expected);
      expect(mediaSourceFromAttribution(shape).mediaSource,
        shape).toBe(expected);
      for (const [, base] of SECTORS) {
        for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
          const info = resolveMediaSource({
            caption: `${base}\n${shape}`, hasMedia: true,
            mediaSource: "owner", refs,
          });
          expect(info.mediaSource, `${base} / ${shape}`)
            .toBe(expected);
          expect(mediaSourceLabel(info), shape)
            .toContain(expected === "ai"
              ? "AI image" : "Sample imagery");
        }
        expect(resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true, refs: [],
        }).mediaSource, shape).toBe("none");
        expect(captionWithoutStockAttribution(
          `${base}\n${shape}`), shape).toBe(base);
      }
      expect(mediaSourceFromPersistedRecord(
        { provider: shape, source: "uploaded", kind: "image" }),
        shape).toBe(expected);
      expect(mediaSourceFromPersistedRecord(
        { source: shape, kind: "image" }), shape).toBe(expected);
    });
  it("disclosure tail shapes", () => {
    for (const tail of ["model-generated", "rendered visual",
      "prompt visual", "unknown provider"])
      expect(isGenAiDisclosureTail(tail), tail).toBe(true);
  });
});

describe("SQL 0087 fresh parity (loop23 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("single-source tokens + fresh shapes", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS,
      ...NON_AI_PROVIDER_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    for (const key of [...CAPTION_JSON_KEY_TOKENS,
      ...ATTRIBUTION_JSON_KEY_TOKENS]) {
      expect(sql, key).toContain(`'${key}'`);
    }
    expect(ACQUISITION_EXPLICIT_VERB).toContain("contracted");
    expect(ACQUISITION_VERB).toContain("contributed");
    expect(ACQUISITION_EXPLICIT_HEAD).toContain("creative");
    expect(ACQUISITION_HEAD).toContain("procurement");
    expect(ACQUISITION_GLUED).toContain("freelancer");
    expect(AI_DISCLOSURE_HEAD).toContain("unknown");
    for (const shape of ["procurement", "licensor",
      "supplier", "contributor", "freelancer", "commission",
      "creativecommons", "publicdomain", "rightsholder",
      "modelgenerated", "unknownprovider", "imagery"]) {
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
  });
});

describe("verbal price fresh + residuals (loop23 B)", () => {
  const OFFERS = [
    "welcome discount", "first-time discount",
    "prepaid package discount", "save 20%", "EUR 49",
    "monthly plan", "cheapest in Malta",
    "first session on us", "trial session free",
    "free trial class", "no charge for the first session",
    "welcome offer", "introductory rate",
  ];
  it.each(OFFERS)("detector: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(true);
  });
  it.each([
    "introductory course", "reserve in advance",
    "early reservation", "free parking", "welcome drink",
    "monthly newsletter", "save the date",
  ])("legit no signal: %s", (p) => {
    expect(hasCommercialPriceSignal(p), p).toBe(false);
  });
  it.each([
    "welcome discount", "save 20%", "monthly plan",
    "first session on us",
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

describe("claims fresh wiring parity (loop23 B)", () => {
  it.each([
    "results in minutes", "visible in one session",
    "one session is all it takes", "lose 5kg in a week",
    "no pain at all", "completely safe", "no side effects",
    "side-effect free", "eliminates wrinkles",
    "erases wrinkles overnight", "reverse ageing",
    "results last forever", "never grows back",
    "hair never returns", "fat melts away",
    "melt fat instantly", "detoxifies your body",
    "boosts immunity instantly", "heals trauma",
    "pain disappears instantly", "relief in minutes",
    "works instantly", "effective immediately",
    "overnight results", "results overnight",
    "glass skin in a day",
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
    "Instant coffee served all day",
    "Test results are available online",
    "Pain au chocolat on the menu",
    "Guaranteed parking space with booking",
    "Number one bus stops outside",
    "Clinically clean kitchen",
    "Cure for hunger: our tasting menu",
    "Miracle mile fun run route",
    "Zero waste kitchen",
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
      "Pain au chocolat, results in minutes")).toBe(true);
    expect(claimReceipt(
      "Zero waste kitchen and no side effects", []).allowed)
      .toBe(false);
  });
});

describe("tenant own .mt domains (loop23 B)", () => {
  it.each(["vercel.mt", "netlify.mt", "bubble.mt",
    "render.mt", "pearldental.mt", "www.vercel.mt",
    "shop.vercel.mt", "vercel.com.mt"])(
    "own .mt domain preserved: %s", (host) => {
      expect(confirmedWebsiteDomain(host), host)
        .toBeDefined();
      expect(isSharedPlatformHost(host), host).toBe(false);
    });
  it.each(["vercel.app", "netlify.app", "pearl.vercel.app",
    "pearl.netlify.app", "herokuapp.com", "wordpress.com",
    "myshopify.com", "pearl.myshopify.com", "webflow.io",
    "pearl.webflow.io", "notion.site", "pearl.notion.site",
    "substack.com", "pearl.substack.com", "booking.mt",
    "replit.mt", "streamlit.mt", "heroku.mt"])(
    "platform apex/tenant denied: %s", (host) => {
      expect(confirmedWebsiteDomain(host), host)
        .toBeUndefined();
      expect(isSharedPlatformHost(host), host).toBe(true);
    });
});
