/** Fixloop13 Slice B (QA 9270369 Slice B FAIL):
 *  structural single-source GenAI provider registry
 *  (NovelAI/Civitai/OpenArt/Photoroom/Kaiber/Descript/
 *  Pictory/ComfyUI/Fooocus/Z-Image/OpenSora + unknown
 *  provider shapes default ai, never owner), Luma Ray
 *  versioned family, glued caption shapes, JSON caption
 *  parity, migration 0077 successor (0066-0076
 *  byte-identical), verbal price families, comparative
 *  claim families with legit relief, tenant-host class
 *  (dorik.io/transistor.fm/captivate.fm/siter.io).
 *  Local only, builder recurrence — not QA sign-off,
 *  hybrid flag OFF, no deploy. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  confirmedWebsiteDomain, isSharedPlatformHost,
} from "./brand-brain-wiring";
import {
  evaluateClaimText, hasBlockedClaimPhrase,
} from "./extraction-quality-gate";
import {
  AI_SOURCE_CANONICAL_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  NON_AI_PROVIDER_CANONICAL_TOKENS, attributionIndicatesAi,
  captionTextFromContent, captionWithoutStockAttribution,
  contentWithoutStockAttribution, mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  normalizeMediaSource, resolveMediaSource,
} from "./media-source";
import { hasCommercialPriceSignal } from "./price-provenance";
import { resolveTerminology } from "./terminology-resolver";

const NOVEL_PROVIDERS = [
  "NovelAI", "Civitai", "OpenArt", "Photoroom", "Kaiber",
  "Descript", "Pictory", "ComfyUI", "Fooocus", "Z-Image",
  "OpenSora", "Novel AI", "Civit AI", "Open Art",
  "Photo Room", "Comfy UI", "Z Image", "Open Sora",
];
const VERSIONED = [
  "Luma Ray 3", "Luma Ray 2", "Luma Ray3", "LumaRay3",
  "Ray 3", "Ray3", "Luma Labs Ray 3", "NovelAI 2.0",
  "ComfyUI 1.5", "OpenSora 2.0", "Kaiber 3 Pro",
  "Visual created using Luma Ray 3",
];
const CAPTION_SHAPES = (label: string) => [
  label, `${label} image`, `Made with ${label}`,
  `Generated via ${label}`, `${label}-generated image`,
  `Source: ${label}`, `Credit: ${label}`,
  `Image by ${label}`, `AI image by ${label}`,
  `Visual created using ${label}`,
  `Sample imagery · ${label}`, `Licensed stock · ${label}`,
];
const SECTOR_CAPTIONS = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta",
  "Penthouse for sale in Attard", "Balayage in Birkirkara",
  "Pilates classes in Gzira",
];

describe("GenAI novel providers -> ai on every surface (9270369 B)", () => {
  it.each([...NOVEL_PROVIDERS, ...VERSIONED])(
    "structured %s is ai everywhere", (source) => {
      expect(normalizeMediaSource(source), source).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { source, kind: "image" }), source).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { provider: source, kind: "image" }), source).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { provider: source, source: "uploaded", kind: "image" }),
        source).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { provider: source, source: "stock", kind: "image" }),
        source).toBe("ai");
      expect(resolveMediaSource(
        { mediaSource: source, hasMedia: true }), source)
        .toEqual({ mediaSource: "ai" });
      expect(mediaSourceFromRefs([
        { id: "a", kind: "image", provider: source },
        { id: "b", kind: "image", source: "uploaded" },
      ]), source).toEqual({ mediaSource: "ai" });
    });

  it.each(NOVEL_PROVIDERS)(
    "caption label %s is ai and stripped per sector", (label) => {
      for (const caption of SECTOR_CAPTIONS) {
        for (const line of CAPTION_SHAPES(label)) {
          expect(resolveMediaSource({
            caption: `${caption}\n${line}`, hasMedia: true,
          }), line).toEqual({ mediaSource: "ai" });
          expect(mediaSourceFromRefs(
            [{ id: "x", kind: "image" }], "stock", undefined,
            `${caption}\n${line}`), line)
            .toEqual({ mediaSource: "ai" });
          expect(captionWithoutStockAttribution(
            `${caption}\n${line}`), line).toBe(caption);
        }
      }
      expect(attributionIndicatesAi(label), label).toBe(true);
      expect(mediaSourceFromAttribution(label), label)
        .toEqual({ mediaSource: "ai" });
    });

  it("unknown provider shapes default ai, never owner", () => {
    for (const provider of [
      "Zynth", "Zynth Labs", "ZynthAI", "zynth.ai",
      "image generator", "text-to-image", "diffusion model",
      "avatar generator", "AI tool", "Qorvia Studio",
      "generated with Zynth", "provider: Zynth",
    ]) {
      expect(mediaSourceFromPersistedRecord(
        { provider, source: "uploaded", kind: "image" }),
        provider).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { provider, source: "stock", kind: "image" }),
        provider).toBe("ai");
    }
    for (const source of [
      "ZynthAI", "Zynth Labs", "image-generator",
      "text-to-image", "diffusion", "avatar-generator",
      "AI-generated by Zynth", "zynth-generated",
      "generated-with-zynth",
    ]) {
      expect(normalizeMediaSource(source), source).toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { source, kind: "image" }), source).toBe("ai");
    }
    // Known non-generation providers keep their meaning.
    expect(mediaSourceFromPersistedRecord(
      { provider: "manual", source: "uploaded", kind: "image" }))
      .toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: "google-drive", kind: "image" })).toBe("owner");
    expect(mediaSourceFromPersistedRecord(
      { provider: "unsplash", source: "stock", kind: "image" }))
      .toBe("stock");
    expect(normalizeMediaSource("adobe")).toBeUndefined();
    expect(normalizeMediaSource("microsoft")).toBeUndefined();
    expect(normalizeMediaSource("canva")).toBeUndefined();
    expect(normalizeMediaSource("hand-made")).toBeUndefined();
    expect(attributionIndicatesAi("Jane Doe")).toBe(false);
    expect(attributionIndicatesAi("Aurora Smith")).toBe(false);
  });

  it("legacy file names of novel providers are ai", () => {
    for (const name of ["novelai-image.jpg", "civitai-render.png",
      "openart-design.jpg", "photoroom-edit.jpg",
      "kaiber-video.mp4", "descript-clip.mp4",
      "pictory-video.mp4", "comfyui-output.png",
      "fooocus-image.jpg", "z-image-render.jpg",
      "opensora-clip.mp4", "luma-ray-3.mp4",
      "zynth-ai-image.jpg", "image-generator-output.jpg"]) {
      expect(mediaSourceFromPersistedRecord(
        { name, kind: "image" }), name).toBe("ai");
    }
    expect(mediaSourceFromPersistedRecord(
      { name: "did-you-know.jpg", kind: "image" })).toBe("none");
    expect(mediaSourceFromPersistedRecord(
      { name: "salon-interior.jpg", kind: "image" })).toBe("none");
  });
});

describe("glued caption + JSON caption parity (9270369 B)", () => {
  it.each([
    "AIcrafted", "AIcreated", "AImade", "GenAIcrafted",
    "HeyGenavatar", "Synthesiavideo", "Picsartedit",
    "VisualbyFotor", "MadeinSynthesia", "CreatedinNovelAI",
    "ImagebyComfyUI", "NovelAIimage", "Kaibervideo",
    "Visual created using Luma Ray 3",
    "Visual created using NovelAI 2.0",
    "Image rendered with Zynth 4",
    "This visual was created using Kaiber",
  ])("glued/versioned caption %s is ai and stripped", (line) => {
    expect(resolveMediaSource({
      caption: `Brunch in Gzira\n${line}`, hasMedia: true,
    }), line).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ id: "x", kind: "image" }], "stock", undefined,
      `Brunch in Gzira\n${line}`), line).toEqual({ mediaSource: "ai" });
    expect(captionWithoutStockAttribution(`Brunch in Gzira\n${line}`),
      line).toBe("Brunch in Gzira");
    expect(mediaSourceFromAttribution(line), line)
      .toEqual({ mediaSource: "ai" });
  });

  it("JSON caption nested/multiple keys derive ai (domain)", () => {
    for (const content of [
      JSON.stringify({ caption: "Brunch\nNovelAI" }),
      JSON.stringify({ reelPlan: { caption: "Brunch\nCivitai" } }),
      JSON.stringify({ text: "Brunch", caption: "Brunch\nKaiber" }),
      JSON.stringify({ caption: "Brunch", altText: "x\nComfyUI" }),
      JSON.stringify({ postCaption: "Brunch\nLuma Ray 3" }),
      JSON.stringify([{ caption: "Brunch\nOpenSora" }]),
      JSON.stringify({
        caption: "Brunch\nVisual created using Luma Ray 3",
      }),
    ]) {
      expect(resolveMediaSource({ content, hasMedia: true }), content)
        .toEqual({ mediaSource: "ai" });
    }
    expect(captionTextFromContent(JSON.stringify({
      reelPlan: { caption: "A" }, caption: "B",
    }))).toContain("A");
    const stripped = JSON.parse(contentWithoutStockAttribution(
      JSON.stringify({
        reelPlan: { caption: "Brunch\nNovelAI" },
      }))) as { reelPlan: { caption: string } };
    expect(stripped.reelPlan.caption).toBe("Brunch");
  });

  it("negated / person / sentence mentions still derive nothing", () => {
    for (const caption of [
      "We never use NovelAI images here",
      "Brunch in Gzira\nPhoto by Jane Doe",
      "Brunch in Gzira\nMade by Maria",
      "Brunch in Gzira\nMade in Malta",
      "Sample imagery is never used here",
    ]) {
      expect(resolveMediaSource({ caption, hasMedia: true }), caption)
        .toEqual({});
    }
  });
});

describe("SQL 0087 single-source parity (9270369 B, 5c718e5 successor)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("carries every registry token, generated, range stated", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS,
      ...NON_AI_PROVIDER_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066-0086 are left byte-identical");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("novel ?ai");
    expect(sql).toContain("luma(?: labs)? ray");
  });
});

const PRICE_FAMILIES = [
  "two for one", "buy one get one free", "half price",
  "twenty percent off", "deposit required",
  "booking deposit required", "security deposit payable",
  "non-refundable rate", "cancellation policy",
  "including VAT", "plus VAT", "VAT included",
  "single supplement applies", "extra charge for parking",
  "price list available", "prices on request",
  "contact us for pricing", "free quote",
  "concession rates", "child rates", "trade prices",
  "competitive prices", "fixed price", "flat rate",
  "pay as you go", "drop-in rate", "minimum stay",
  "minimum spend", "prices vary", "limited availability",
  "last-minute deals", "complimentary breakfast",
  "breakfast included", "all-inclusive", "free entry",
  "no joining fee", "referral discount",
  "first visit discount", "meal deal", "fifty euros",
  "twenty euro", "book now and save", "early booking discount",
  "best rate guaranteed", "hourly rate",
  "double occupancy rate", "pay monthly",
  "instalment plans available",
];
describe("verbal price families residual (9270369 B)", () => {
  it.each(PRICE_FAMILIES)("commercial signal: %s", (evidence) => {
    expect(hasCommercialPriceSignal(`${evidence} in Valletta`),
      evidence).toBe(true);
  });
  it.each([
    ["clinics", "Dental implants in Mosta"],
    ["hotels", "Hotel rooms and suites in Valletta"],
    ["restaurants", "Wood-fired pizza in Valletta"],
    ["real-estate", "Penthouse for sale in Attard"],
    ["salons-spas-fitness", "Balayage and pilates in Birkirkara"],
  ] as const)("resolver residual per sector: %s", (sector, base) => {
    for (const evidence of PRICE_FAMILIES.slice(0, 12)) {
      const r = resolveTerminology({
        sector,
        identity: `Pearl ${base} pearl.example.mt`,
        evidence: `${base}. ${evidence} in Valletta.`,
        placesTown: "Valletta",
      });
      expect(r.residuals, `${sector}: ${evidence}`).toContainEqual(
        expect.objectContaining({
          field: "price", reason: "volatile-price-owner-confirm",
        }));
    }
  });
  it.each([
    "rate our service in Valletta",
    "five-star rated hotel in Valletta",
    "charge your phone at reception in Valletta",
    "deposit your luggage in Valletta",
    "plan your stay in Valletta",
    "we offer a warm welcome in Valletta",
    "special menu in Valletta",
    "half marathon route in Valletta",
    "free wifi in all rooms in Valletta",
    "minimum age for treatments in Mosta",
    "quote of the day in Valletta",
    "hotel rooms and suites in Valletta",
  ])("no commercial residual: %s", (evidence) => {
    expect(hasCommercialPriceSignal(evidence), evidence).toBe(false);
  });
});

describe("comparative claim families blocked, legit relief (9270369 B)", () => {
  it.each([
    "Better than anyone else in Malta",
    "Friendlier than the competition in Valletta",
    "More trusted than the rest in Mosta",
    "Cheaper than the competition in Attard",
    "Unlike any other clinic in Malta",
    "Unlike other hotels in Sliema",
    "No one else offers this in Birkirkara",
    "No other salon offers balayage like ours in Attard",
    "The only hotel in Malta with a rooftop pool",
    "The one and only clinic in Mosta",
    "Outshines every other restaurant in Valletta",
    "Beats every other gym in Gzira",
    "Above every other agency in Attard",
    "Ahead of the competition in Malta",
    "Stands above the rest in Sliema",
    "A league above other salons in Attard",
    "Miles ahead of the competition in Malta",
    "Leading the pack in Valletta",
    "There is no comparison in Mosta",
    "Like nowhere else in Gozo",
    "The rest can't match our clinic in Birkirkara",
    "Preferred over other hotels in Sliema",
    "Why settle for less in Valletta",
    "Rated above all others in Malta",
    "What sets us apart from other clinics in Mosta",
  ])("blocked: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(evaluateClaimText(value,
      { fieldKey: "identity.description" }).verdict, value)
      .toBe("reject");
  });
  it.each([
    "Iconic landmarks nearby in Valletta",
    "Iconic landmarks nearby our hotel in Valletta",
    "Most iconic landmarks nearby in Valletta",
    "Ultimate frisbee league in Attard",
    "Ultimate frisbee sessions in Attard",
    "Iconic landmarks and harbour views in Valletta",
    "Better sleep in quiet rooms in Valletta",
    "Closer to the beach than the harbour in Mellieha",
    "Larger rooms than our standard room in Sliema",
    "Better wifi than before in Valletta",
    "More space than our studio rooms in Attard",
    "Dental implants and orthodontics in Birkirkara",
  ])("legit: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(evaluateClaimText(value,
      { fieldKey: "identity.description" }).verdict, value)
      .not.toBe("reject");
  });
});

describe("tenant hosts denied, own domain preserved (9270369 B)", () => {
  it.each([
    "pearl.dorik.io", "pearl.dorik.com", "pearl.transistor.fm",
    "pearl.captivate.fm", "pearl.siter.io", "pearl.siter.com",
    "dorik.io", "transistor.fm", "captivate.fm", "siter.io",
    "pearl.unknownbuilder.io", "pearl.unknownpodcast.fm",
    "pearl.unknownplatform.co", "pearl.tilda.ws",
  ])("shared tenant host: %s", (host) => {
    expect(confirmedWebsiteDomain(`https://${host}`), host)
      .toBeUndefined();
  });
  it.each([
    "pearldental.mt", "pearldental.com", "pearldental.io",
    "shop.pearldental.mt", "sliema.pearldental.mt",
    "pearlhotel.com.mt", "www.pearldental.mt",
  ])("own domain preserved: %s", (host) => {
    expect(confirmedWebsiteDomain(`https://${host}`), host)
      .toBe(host.replace(/^www\./, ""));
  });
  it("platform registrable domains are shared hosts", () => {
    expect(isSharedPlatformHost("pearl.dorik.io")).toBe(true);
    expect(isSharedPlatformHost("pearl.transistor.fm")).toBe(true);
    expect(isSharedPlatformHost("pearldental.mt")).toBe(false);
  });
});
