/** Fixloop12 Slice B (QA 72fe152 Slice B FAIL):
 *  GenAI providers Dreamina/Jimeng/Adobe Express/Picsart/
 *  Fotor/Pixlr/Canva Dream Lab/Microsoft Image Creator/
 *  Synthesia/HeyGen/D-ID single-source domain/SQL parity,
 *  versioned provider caption parity (generic version
 *  suffix), glued AI-source bare caption, JSON caption,
 *  migration 0077 successor (0066-0076 byte-identical),
 *  verbal price residual expansion, comparative claims.
 *  Local only, builder recurrence — not QA sign-off,
 *  hybrid flag OFF, no deploy. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  evaluateClaimText, hasBlockedClaimPhrase,
} from "./extraction-quality-gate";
import {
  AI_SOURCE_CANONICAL_TOKENS, GENAI_PROVIDER_CANONICAL_TOKENS,
  attributionIndicatesAi, captionWithoutStockAttribution,
  mediaSourceFromAttribution, mediaSourceFromPersistedRecord,
  mediaSourceFromRefs, normalizeMediaSource, resolveMediaSource,
} from "./media-source";
import { hasCommercialPriceSignal } from "./price-provenance";
import { resolveTerminology } from "./terminology-resolver";

const NEW_PROVIDERS = [
  "Dreamina", "Jimeng", "Adobe Express", "Picsart", "Fotor",
  "Pixlr", "Canva Dream Lab", "Microsoft Image Creator",
  "Synthesia", "HeyGen", "D-ID",
];
const VERSIONED = [
  "Imagen 4 Ultra", "Veo 3.1 Fast", "Sora 2 Pro",
  "Kling 2.1 Master", "Pika 2.2", "Hailuo 02",
  "Seedream 4.0", "DALL·E 3", "DALL-E 3", "Midjourney 6.1",
  "Flux 1.1 Pro", "Ideogram 3.0", "Dreamina 2.0",
  "HeyGen 3.0", "Synthesia 2.1", "Imagen4Ultra",
  "Veo31Fast", "Sora2Pro", "Kling21Master", "Pika22",
  "Hailuo02", "Seedream40",
];
const CAPTION_SHAPES = (label: string) => [
  label, `${label} image`, `Made with ${label}`,
  `Generated via ${label}`, `${label}-generated image`,
  `Source: ${label}`, `Credit: ${label}`,
  `Image by ${label}`, `AI image by ${label}`,
  `Sample imagery · ${label}`, `Licensed stock · ${label}`,
];

describe("GenAI new providers -> ai on every surface (72fe152 B)", () => {
  it.each([...NEW_PROVIDERS, ...VERSIONED])(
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

  it.each([...NEW_PROVIDERS, ...VERSIONED])(
    "caption label %s is ai and stripped", (label) => {
      for (const line of CAPTION_SHAPES(label)) {
        expect(resolveMediaSource({
          caption: `Dental implants in Mosta\n${line}`,
          hasMedia: true,
        }), line).toEqual({ mediaSource: "ai" });
        expect(mediaSourceFromAttribution(line), line)
          .toEqual({ mediaSource: "ai" });
        expect(mediaSourceFromRefs(
          [{ id: "x", kind: "image" }], "stock", undefined,
          `Brunch in Gzira\n${line}`), line)
          .toEqual({ mediaSource: "ai" });
        expect(captionWithoutStockAttribution(
          `Brunch in Gzira\n${line}`), line).toBe("Brunch in Gzira");
      }
      expect(attributionIndicatesAi(label), label).toBe(true);
      expect(attributionIndicatesAi(`Sample imagery · ${label}`),
        label).toBe(true);
    });

  it("legacy file names of new providers are ai, person names not", () => {
    for (const name of ["dreamina-image.jpg", "jimeng_render.png",
      "adobe-express-design.jpg", "picsart-edit.jpg",
      "fotor-photo.jpg", "pixlr-export.jpg",
      "canva-dream-lab.jpg", "microsoft-image-creator.jpg",
      "synthesia-avatar.mp4", "heygen-video.mp4",
      "d-id-avatar.mp4", "imagen-4-ultra.jpg"]) {
      expect(mediaSourceFromPersistedRecord(
        { name, kind: "image" }), name).toBe("ai");
    }
    expect(mediaSourceFromPersistedRecord(
      { name: "did-you-know.jpg", kind: "image" })).toBe("none");
    expect(mediaSourceFromPersistedRecord(
      { name: "express-delivery.jpg", kind: "image" })).toBe("none");
    expect(mediaSourceFromPersistedRecord(
      { provider: "google-drive", kind: "image" })).toBe("owner");
    expect(normalizeMediaSource("adobe")).toBeUndefined();
    expect(normalizeMediaSource("microsoft")).toBeUndefined();
    expect(normalizeMediaSource("canva")).toBeUndefined();
    expect(attributionIndicatesAi("Jane Doe")).toBe(false);
  });
});

describe("glued AI-source bare caption + JSON caption (72fe152 B)", () => {
  it.each([
    "AIgenerated", "GenAIgenerated", "generatedbyAI",
    "AIimage", "GenAIimage", "syntheticimage",
    "machinegenerated", "digitallygenerated",
    "computergenerated", "algorithmicallygenerated",
    "syntheticmedia", "aigeneratedimage", "genaiphoto",
    "NightCafegenerated", "Midjourneygenerated",
    "Dreaminagenerated", "NightCafeimage",
    "MadewithNightCafe", "CreatedwithDreamina",
    "ImagebyHeyGen", "GeneratedwithSynthesia",
  ])("glued caption %s is ai and stripped", (line) => {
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

  it("JSON caption NightCafe / new provider is ai (domain)", () => {
    for (const label of ["NightCafe", "Dreamina", "Imagen 4 Ultra"]) {
      const content = JSON.stringify({
        caption: `Brunch in Gzira\n${label}`, altText: "brunch",
      });
      expect(resolveMediaSource({ content, hasMedia: true }), label)
        .toEqual({ mediaSource: "ai" });
      expect(mediaSourceFromRefs(
        [{ id: "x", kind: "image" }], "stock", undefined,
        `Brunch in Gzira\n${label}`), label)
        .toEqual({ mediaSource: "ai" });
    }
  });

  it("negated / person / sentence mentions still derive nothing", () => {
    for (const caption of [
      "We never use Dreamina images here",
      "Brunch in Gzira\nPhoto by Jane Doe",
      "Brunch in Gzira\nMade by Maria",
      "Our express delivery is fast in Gzira",
      "Sample imagery is never used here",
    ]) {
      expect(resolveMediaSource({ caption, hasMedia: true }), caption)
        .toEqual({});
    }
  });
});

describe("SQL 0078 single-source parity (72fe152 B, 5c718e5 successor)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0087_content_version_media_source_genai_default_deny_parity.sql",
    import.meta.url), "utf8");
  it("carries every single-source token, generated, 0066-0076 intact", () => {
    for (const token of [...GENAI_PROVIDER_CANONICAL_TOKENS,
      ...AI_SOURCE_CANONICAL_TOKENS]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("0066");
    expect(sql).toContain("0077");
  });
});

const PRICE_RESIDUAL = [
  "corkage fee", "corkage charge applies", "rates from",
  "prices from", "day pass", "guest pass available",
  "gift vouchers", "gift cards available", "cashback",
  "cash back offer", "bring a friend free",
  "bring a friend for free", "best price guarantee",
  "price match guarantee", "week pass", "monthly pass",
  "spa day pass", "vouchers available", "redeem your voucher",
  "loyalty points", "earn points on every visit",
  "free upgrade", "complimentary upgrade",
  "resort credit", "dining credit", "trial class",
  "taster session", "subscription plans",
  "membership options", "flash sale", "clearance sale",
  "second guest free", "friend goes free",
  "children eat free", "kids stay free",
  "stay longer and save", "fourth night free",
  "early bird menu", "discounted treatments",
  "promotional prices", "special rates", "introductory rates",
  "nightly rates from", "room rates from",
  "byob fee", "bottle fee", "minimum spend applies",
  "surcharge applies", "additional charge applies",
];
describe("verbal price residual expansion (72fe152 B)", () => {
  it.each(PRICE_RESIDUAL)("commercial signal: %s", (evidence) => {
    expect(hasCommercialPriceSignal(`${evidence} in Valletta`),
      evidence).toBe(true);
  });
  it.each(PRICE_RESIDUAL)("resolver residual: %s", (evidence) => {
    const r = resolveTerminology({
      sector: "hotels",
      identity: "Pearl Hotel Valletta pearl.example.mt",
      evidence: `Hotel rooms and suites in Valletta. ${evidence} in Valletta.`,
      placesTown: "Valletta",
    });
    expect(r.residuals, evidence).toContainEqual(
      expect.objectContaining({
        field: "price", reason: "volatile-price-owner-confirm",
      }));
  });
  it.each([
    "rate our service in Valletta",
    "five-star rated hotel in Valletta",
    "charge your phone at reception in Valletta",
    "deposit your luggage in Valletta",
    "plan your stay in Valletta",
    "we offer a warm welcome in Valletta",
    "special menu in Valletta",
    "package delivered to reception in Valletta",
    "ask for directions in Mosta",
    "call us to book a table in Valletta",
    "advance booking recommended in Valletta",
    "membership card shown at reception in Attard",
    "bring your friends to brunch in Valletta",
    "gift shop in Valletta",
    "day trips to Gozo from Valletta",
    "pass the salt at dinner in Valletta",
    "hotel rooms and suites in Valletta",
  ])("no commercial residual: %s", (evidence) => {
    expect(hasCommercialPriceSignal(evidence), evidence).toBe(false);
  });
});

describe("comparative claims blocked, legit relief (72fe152 B)", () => {
  it.each([
    "Better than any other clinic in Malta",
    "No other hotel comes close in Valletta",
    "Better than every other salon in Attard",
    "Superior to all other hotels in Valletta",
    "Nothing else comes close in Mosta",
    "No other clinic compares in Birkirkara",
    "Better than the rest in Sliema",
    "Ahead of every other clinic in Malta",
    "Other hotels cannot compete in Valletta",
    "No rival comes close in Gozo",
    "Finer than any other restaurant in Valletta",
    "Leaves other salons behind in Attard",
  ])("blocked: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(true);
    expect(evaluateClaimText(value,
      { fieldKey: "identity.description" }).verdict, value)
      .toBe("reject");
  });
  it.each([
    "Five star hotel rooms in Valletta",
    "Five-star hotel rooms with sea views in Sliema",
    "Ultimate frisbee sessions in Attard",
    "Iconic landmarks in Valletta",
    "Iconic landmarks and harbour views in Valletta",
    "Five-star anise and spices in our kitchen",
    "Better sleep in quiet rooms in Valletta",
    "Closer to the beach than the harbour in Mellieha",
    "Dental implants and orthodontics in Birkirkara",
  ])("legit: %s", (value) => {
    expect(hasBlockedClaimPhrase(value), value).toBe(false);
    expect(evaluateClaimText(value,
      { fieldKey: "identity.description" }).verdict, value)
      .not.toBe("reject");
  });
  it("five-star hotel claim still blocked (rooms relief is narrow)", () => {
    expect(hasBlockedClaimPhrase(
      "Five-star hotel with rooftop pool in Sliema")).toBe(true);
  });
});
