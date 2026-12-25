/** Fixloop25 Slice B (external provenance, builder):
 *  unknown/external/contributor/press/courtesy/
 *  partner/asset/not-disclosed shapes labelled
 *  stock, never owner "Your photo", all sectors and
 *  surfaces (caption/attribution/structured source+
 *  provider/refs/JSON/scrub); neural-network
 *  disclosure ai; owner ONLY explicit upload/replace
 *  proven ref, legit person/camera/storage relief
 *  preserved; successor migration 0088 single-source
 *  generated (0066-0087 byte-identical). Local only,
 *  hybrid flag OFF, builder not QA. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EXTERNAL_PROVENANCE_HEAD, NEURAL_NETWORK_DISCLOSURE,
  NOT_DISCLOSED_TAIL, acquisitionLabelClass,
  attributionIndicatesAi, captionWithoutStockAttribution,
  contentWithoutStockAttribution, isExplicitAiValue,
  mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  mediaSourceLabel, normalizeMediaSource,
  resolveMediaSource, stockAttributionFromCaption,
} from "./media-source";

const SECTORS = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta",
  "Penthouse for sale in Attard",
  "Balayage in Birkirkara",
];
const ownerRefs = [{ id: "o", kind: "image", source: "uploaded" }];
const stockRefs = [{ id: "s", kind: "image", source: "stock" }];
const unknownRefs = [{ id: "x", kind: "image" }];

/* QA d72b24e Slice B: 9 stock shapes resolved owner
   "Your photo" in all sectors. */
const QA_STOCK_SHAPES = [
  "Imagery courtesy Northbeam", "Press kit image",
  "Creator not disclosed", "Origin not stated",
  "Anonymous contributor", "Marketing asset Qorvia",
  "External contributor", "Guest contributor",
  "Brand partner",
];
const STOCK_VARIANTS = [
  "Imagery courtesy of Northbeam",
  "Photography courtesy Northbeam",
  "Courtesy: Northbeam", "Press-kit image",
  "press_kit_image", "Press pack photo", "Media kit",
  "Creator: not disclosed", "creator-not-disclosed",
  "Origin_not_stated", "Source undisclosed",
  "Photographer withheld", "Anonymous-contributor",
  "external_contributor", "Guest contributor: Jane Doe",
  "Contributor: Jane Doe", "Marketing-asset Qorvia",
  "marketing_asset", "Brand-partner",
  "Brand asset Qorvia", "Press: Northbeam",
  "External: Jane Doe", "External", "Unknown",
  "Provenance: external", "Asset: Qorvia",
];
const AI_SHAPES = [
  "Neural network image", "Neural network",
  "Made with a neural network",
  "Made with neural network",
  "Image made with a neural network",
  "Created using a neural net", "neural-network",
  "neural_network", "Neural network — Velmora",
];

describe("external provenance stock (loop25 B)", () => {
  it.each([...QA_STOCK_SHAPES, ...STOCK_VARIANTS])(
    "%s stock, never owner/ai, every surface", (shape) => {
      expect(acquisitionLabelClass(shape)?.kind, shape)
        .toBe("stock");
      expect(attributionIndicatesAi(shape), shape).toBe(false);
      expect(isExplicitAiValue(shape), shape).toBe(false);
      expect(normalizeMediaSource(shape), shape).toBe("stock");
      expect(mediaSourceFromAttribution(shape).mediaSource,
        shape).toBe("stock");
      expect(mediaSourceFromPersistedRecord(
        { provider: shape, source: "uploaded", kind: "image" }),
        shape).toBe("stock");
      expect(mediaSourceFromPersistedRecord(
        { source: shape, kind: "image" }), shape).toBe("stock");
      for (const base of SECTORS) {
        for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
          const info = resolveMediaSource({
            caption: `${base}\n${shape}`, hasMedia: true,
            mediaSource: "owner", refs,
          });
          expect(info.mediaSource, `${base} ${shape}`)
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
      expect(stockAttributionFromCaption(
        `Brunch\n${shape}`), shape).toBeDefined();
      expect(mediaSourceFromRefs(
        ownerRefs, "owner", shape, "Brunch").mediaSource,
        shape).toBe("stock");
    }, 30000);
});

describe("neural network ai (loop25 B)", () => {
  it.each(AI_SHAPES)("%s ai, never owner/stock", (shape) => {
    expect(acquisitionLabelClass(shape)?.kind, shape).toBe("ai");
    expect(attributionIndicatesAi(shape), shape).toBe(true);
    expect(isExplicitAiValue(shape), shape).toBe(true);
    expect(normalizeMediaSource(shape), shape).toBe("ai");
    expect(mediaSourceFromAttribution(shape).mediaSource,
      shape).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { provider: shape, source: "uploaded", kind: "image" }),
      shape).toBe("ai");
    expect(mediaSourceFromPersistedRecord(
      { source: shape, kind: "image" }), shape).toBe("ai");
    for (const base of SECTORS) {
      for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
        const info = resolveMediaSource({
          caption: `${base}\n${shape}`, hasMedia: true,
          mediaSource: "owner", refs,
        });
        expect(info.mediaSource, `${base} ${shape}`).toBe("ai");
        expect(mediaSourceLabel(info), shape).toBe("AI image");
      }
      expect(resolveMediaSource({
        caption: `${base}\n${shape}`, hasMedia: true, refs: [],
      }).mediaSource, shape).toBe("none");
      expect(captionWithoutStockAttribution(
        `${base}\n${shape}`), shape).toBe(base);
    }
  }, 30000);
});

describe("JSON external provenance (loop25 B)", () => {
  it("provenance external + external keys stock, scrubbed", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ provenance: "external" }, "stock"],
      [{ media: { provenance: "external" } }, "stock"],
      [{ provenance: { source: "external" } }, "stock"],
      [{ contributor: "Anonymous contributor" }, "stock"],
      [{ credit: "Imagery courtesy Northbeam" }, "stock"],
      [{ partner: "Brand partner" }, "stock"],
      [{ creator: "Creator not disclosed" }, "stock"],
      [{ origin: "not stated" }, "stock"],
      [{ external: "external" }, "stock"],
      [{ externalContributor: "Jane Doe" }, "stock"],
      [{ guestContributor: "Jane Doe" }, "stock"],
      [{ pressKit: "Northbeam" }, "stock"],
      [{ marketingAsset: "Qorvia" }, "stock"],
      [{ brandPartner: "Qorvia" }, "stock"],
      [{ provider: "neural network" }, "ai"],
      [{ note: "Made with a neural network" }, "ai"],
    ];
    for (const base of SECTORS) {
      for (const [extra, expected] of cases) {
        const doc = JSON.stringify({ caption: base, ...extra });
        for (const refs of [ownerRefs, stockRefs, unknownRefs]) {
          expect(resolveMediaSource({
            caption: doc, hasMedia: true, refs,
            mediaSource: "owner",
          }).mediaSource, doc).toBe(expected);
        }
        expect(resolveMediaSource({
          caption: doc, hasMedia: true, refs: [],
        }).mediaSource, doc).toBe("none");
        expect(contentWithoutStockAttribution(doc), doc)
          .not.toMatch(/Northbeam|Qorvia|Anonymous|Brand partner|not disclosed|not stated|neural|:"external"/i);
      }
    }
  }, 30000);
});

describe("owner only explicit upload proof (loop25 B)", () => {
  it("proven upload/brand refs + legit relief preserved", () => {
    for (const base of SECTORS) {
      expect(resolveMediaSource({ caption: base,
        hasMedia: true, mediaSource: "owner",
        refs: ownerRefs }).mediaSource).toBe("owner");
      expect(resolveMediaSource({ caption: base,
        hasMedia: true, mediaSource: "owner",
        refs: unknownRefs }).mediaSource).toBe("stock");
      expect(resolveMediaSource({ caption: base,
        hasMedia: true, mediaSource: "owner" }).mediaSource)
        .toBe("stock");
      for (const line of ["Photo by Jane Doe",
        "Creator: Jane Doe", "Software: Photoshop",
        "Camera: Sony A7 IV", "Made with love",
        "Brand image", "Our team photo", "In-house image",
        "Internal image", "Customer photo",
        "Gallery image of the hotel",
        "Studio image of the salon"]) {
        const info = resolveMediaSource({
          caption: `${base}\n${line}`, hasMedia: true,
          mediaSource: "owner", refs: ownerRefs,
        });
        expect(info.mediaSource, line).toBe("owner");
        expect(mediaSourceLabel(info), line).toBe("Your photo");
        expect(captionWithoutStockAttribution(
          `${base}\n${line}`), line).toContain(line);
      }
    }
    expect(mediaSourceFromPersistedRecord(
      { source: "brand-asset", provider: "manual",
        kind: "image" })).toBe("brand");
    expect(mediaSourceFromPersistedRecord(
      { source: "uploaded", kind: "image" })).toBe("owner");
    expect(mediaSourceFromAttribution("Your photo")
      .mediaSource).toBe("stock");
  }, 30000);
});

describe("SQL 0088 external parity (loop25 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0088_content_version_media_source_genai_external_provenance_parity.sql",
    import.meta.url), "utf8");
  it("single-source external patterns + successor header", () => {
    expect(EXTERNAL_PROVENANCE_HEAD).toContain("contributor");
    expect(EXTERNAL_PROVENANCE_HEAD).toContain("press");
    expect(NOT_DISCLOSED_TAIL).toContain("disclosed");
    expect(NEURAL_NETWORK_DISCLOSURE).toContain("neural");
    for (const shape of ["contributor", "press", "courtesy",
      "partner", "asset", "disclosed", "neural",
      "network", "external", "unknown"]) {
      expect(sql, shape).toContain(shape);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("loop25 Slice B");
    expect(sql).toContain("0066-0087 are left byte-identical");
    expect(sql).toContain(
      "0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084 + 0085 + 0086 + 0087 + 0088");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("b.origin = 'guard'");
    expect(sql).toContain("Hybrid flag OFF is a");
  });
});
