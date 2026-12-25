/** Fixloop26 Slice B (external/AI cues, builder):
 *  partner/courtesy/PR-kit/publicity/unnamed/
 *  anonymous/community/collateral/no-credit/
 *  external/not-our/illustrative/placeholder/
 *  reference/thanks shapes labelled stock, never
 *  owner "Your photo", person tail included, all
 *  sectors and surfaces (caption/attribution/
 *  structured source+provider/refs/JSON/scrub);
 *  neural-model/software-avatar/CGI/generative/
 *  virtual/digital-human ai; owner ONLY explicit
 *  upload/replace proven ref, legit person/camera/
 *  storage/in-house relief preserved only with no
 *  external cue; successor migration 0089
 *  single-source generated (0066-0088
 *  byte-identical). Local only, hybrid flag OFF,
 *  builder not QA. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AI_CUE_DISCLOSURE, CUE_LEGIT_GUARD, CUE_MEDIA_NOUN,
  EXTERNAL_CUE_STOCK, acquisitionLabelClass,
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

/* QA 01e220e Slice B stock/external heads. */
const STOCK_SHAPES = [
  "Partner image", "Photo from our partner",
  "Image via partner", "Partner-supplied image",
  "Courtesy image", "Image courtesy of Jane Doe",
  "Courtesy of Jane Doe", "PR kit", "PR-kit image",
  "Publicity photo", "Publicity shot",
  "Publicity material", "Unnamed photographer",
  "Unnamed source", "Photo by unnamed photographer",
  "Anonymous image", "Anonymous photographer",
  "Community image", "Community-sourced image",
  "Photo from the community",
  "Community contributor photo", "Collateral image",
  "Marketing collateral", "Brand collateral",
  "No credit", "No credit given", "Credit: none",
  "Uncredited image", "External image",
  "External photo by Jane Doe", "Not our photo",
  "This is not our photo", "Photo not ours",
  "Illustrative image", "For illustration only",
  "Illustrative photo by Jane Doe",
  "Placeholder image", "Placeholder visual",
  "Reference image", "For reference only",
  "Thanks to Jane Doe", "Thank you Jane Doe",
  "Special thanks to Jane Doe",
  "Photo by Jane Doe courtesy of partner",
  "Jane Doe (partner)", "Unknown image",
  "Unattributed image", "Credit: partner",
  "Source: external", "Photo: placeholder",
  "partner_image", "pr_kit", "PartnerImage",
  "PRKit", "PublicityPhoto", "PlaceholderImage",
];
const AI_SHAPES = [
  "Neural model", "Neural model image",
  "Made with a neural model",
  "Created by a neural model", "Software avatar",
  "Software-generated image", "Created with software",
  "CGI", "CGI image", "Image: CGI", "Generative",
  "Generative image", "Generative avatar",
  "Virtual avatar", "Virtual human", "Virtual image",
  "Digital human", "Digital avatar",
  "Avatar: digital human", "Source: software avatar",
  "Jane Doe · CGI", "NeuralModel", "SoftwareAvatar",
  "CGIImage", "VirtualHuman", "DigitalHuman",
  "neural_model", "software_avatar", "digital_human",
];

describe("external cue stock (loop26 B)", () => {
  it.each(STOCK_SHAPES)(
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

describe("AI cue disclosure (loop26 B)", () => {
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
    expect(mediaSourceFromRefs(
      ownerRefs, "owner", shape, "Brunch").mediaSource,
      shape).toBe("ai");
  }, 30000);
});

describe("JSON external/AI cue keys (loop26 B)", () => {
  it("cue keys stock/ai over owner refs, scrubbed", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ partner: "Jane Doe" }, "stock"],
      [{ publicity: "Jane Doe" }, "stock"],
      [{ community: "Jane Doe" }, "stock"],
      [{ thanks: "Jane Doe" }, "stock"],
      [{ courtesy: "Jane Doe" }, "stock"],
      [{ collateral: "Jane Doe" }, "stock"],
      [{ illustrative: "Jane Doe" }, "stock"],
      [{ placeholder: "Jane Doe" }, "stock"],
      [{ reference: "Jane Doe" }, "stock"],
      [{ anonymous: "Jane Doe" }, "stock"],
      [{ unnamed: "Jane Doe" }, "stock"],
      [{ guest: "Jane Doe" }, "stock"],
      [{ prKit: "Northbeam" }, "stock"],
      [{ noCredit: "Jane Doe" }, "stock"],
      [{ notOurPhoto: "Jane Doe" }, "stock"],
      [{ credit: "Partner image" }, "stock"],
      [{ caption: "Thanks to Jane Doe" }, "stock"],
      [{ media: { partner: "Jane Doe" } }, "stock"],
      [{ provenance: "external" }, "stock"],
      [{ neuralModel: "Velmora" }, "ai"],
      [{ softwareAvatar: "Velmora" }, "ai"],
      [{ digitalHuman: "Velmora" }, "ai"],
      [{ cgi: "Velmora" }, "ai"],
      [{ generative: "Velmora" }, "ai"],
      [{ virtualAvatar: "Velmora" }, "ai"],
      [{ credit: "CGI image" }, "ai"],
      [{ avatar: "digital human" }, "ai"],
      [{ note: "Made with a neural model" }, "ai"],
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
          .not.toMatch(/Jane Doe|Northbeam|Velmora|Partner image|Thanks to|CGI image|digital human|neural model/i);
      }
    }
  }, 30000);
});

describe("owner only explicit upload proof (loop26 B)", () => {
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
        "Studio image of the salon",
        "Courtesy of our team", "Thanks to our team",
        "Courtesy of Google Drive",
        "Thanks to Lexar JumpDrive",
        "Thanks for visiting us",
        "Thank you for your support",
        "Virtual tour of the hotel",
        "Digital camera image",
        "generative image of a beach at dawn",
        "AI image is never used here"]) {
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

describe("SQL 0089 external/AI cue parity (loop26 B)", () => {
  const sql = readFileSync(new URL(
    "../../../apps/api/migrations/0089_content_version_media_source_genai_external_cue_parity.sql",
    import.meta.url), "utf8");
  it("single-source cue patterns + successor header", () => {
    expect(EXTERNAL_CUE_STOCK).toContain("partner");
    expect(EXTERNAL_CUE_STOCK).toContain("placeholder");
    expect(AI_CUE_DISCLOSURE).toContain("neural");
    expect(AI_CUE_DISCLOSURE).toContain("cgi");
    expect(CUE_MEDIA_NOUN).toContain("images?");
    expect(CUE_LEGIT_GUARD).toContain("google");
    for (const shape of ["partner", "courtesy", "publicity",
      "placeholder", "illustrative", "reference",
      "anonymous", "unnamed", "community", "collateral",
      "neural", "cgi", "generative", "virtual",
      "digital", "software", "avatar"]) {
      expect(sql, shape).toContain(shape);
    }
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("scripts/genai-media-source-sql.mjs");
    expect(sql).toContain("loop26 Slice B");
    expect(sql).toContain("0066-0088 are left byte-identical");
    expect(sql).toContain(
      "0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084 + 0085 + 0086 + 0087 + 0088 + 0089");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("b.origin = 'guard'");
    expect(sql).toContain("Hybrid flag OFF is a");
  });
});
