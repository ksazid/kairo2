/** Fixloop36 Slice B (builder): descriptive
 *  upload/generate compounds resolve symmetrically
 *  in source, provider, claimed field and JSON ref
 *  keys/objects -- clinic-uploaded-photo, uploaded-
 *  treatment-room, owner-uploaded-interior and
 *  uploaded-by-owner-<descriptive> are owner exactly
 *  as ai-generated-interior, generated-treatment-
 *  image, ai-created-photo and generated-by-ai-
 *  <descriptive> are ai; customer/client/staff/
 *  third-party upload and stock + bare-generated
 *  stay stock Licensed stock exact; caption never
 *  decides. SQL 0097 generated successor, 0066-0096
 *  byte-identical. Local only, hybrid flag OFF,
 *  builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS,
  DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS,
  DESCRIPTIVE_CREATION_VERB_TOKENS,
  DESCRIPTIVE_GLUED_EXCLUDE_TOKENS,
  DESCRIPTIVE_GUARD_TOKENS, DESCRIPTIVE_MEDIA_TOKENS,
  explicitUploadClass, isExplicitAiValue,
  isExplicitBrandValue, isExplicitUploadValue,
  mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceFromRefs,
  mediaSourceLabel, normalizeMediaSource,
  resolveMediaSource, sanitizeStockAttribution,
} from "./media-source";

const SECTORS = [
  "Dental implants in Mosta",
  "Sea-view rooms in St Julian's",
  "Fresh pasta in Valletta",
  "Penthouse in Sliema",
  "Balayage in Birkirkara",
];
/* Task failing class, exact. */
const OWNER_REQUIRED = [
  "clinic-uploaded-photo", "uploaded-treatment-room",
  "owner-uploaded-interior", "uploaded-by-owner",
  "uploaded-by-owner-interior",
  "uploaded-by-owner-treatment-room",
];
const AI_REQUIRED = [
  "ai-generated-interior", "generated-treatment-image",
  "ai-created-photo", "generated-by-ai",
  "generated-by-ai-interior",
  "generated-by-ai-treatment-room",
];
/* Realistic neighbours: same grammar, other scene/
   sector phrases, actors, separators, glued/camel. */
const OWNER_NEIGHBOURS = [
  "dental-clinic-uploaded-photo",
  "uploaded-dental-clinic-interior",
  "sea-view-uploaded-photo",
  "luxury-suite-uploaded-photo",
  "uploaded-sea-view-suite", "owner-upload-interior",
  "upload-interior", "interior-upload",
  "interior-uploaded", "treatment-room-uploaded",
  "treatment-room-uploaded-photo",
  "salon-uploaded-interior", "uploaded-reception-area",
  "restaurant-uploaded-dish",
  "uploaded-dining-room-photo", "hotel-uploaded-suite",
  "uploaded-property-exterior",
  "uploaded-sourdough-loaf", "uploaded-brunch-spread",
  "clinicUploadedPhoto", "uploadedTreatmentRoom",
  "ownerUploadedInterior", "uploadedByOwnerInterior",
  "clinicuploadedphoto", "uploadedtreatmentroom",
  "owneruploadedinterior", "uploadedbyownerinterior",
  "uploaded treatment room", "owner uploaded interior",
  "uploaded-from-clinic", "uploaded-from-treatment-room",
  "photo-uploaded-by-owner-interior",
  "uploaded-interior-by-owner", "reuploaded-interior",
  "uploading-interior", "uploaded-interior-v2",
  "uploaded-interior.jpg", "user-uploaded-interior",
  "admin-uploaded-interior",
];
const BRAND_DESCRIPTIVE = [
  "brand-uploaded-interior", "brand-asset-interior",
  "brand-asset-treatment-room", "brand-interior",
  "brand-sourdough-loaf", "business-uploaded-interior",
  "company-uploaded-reception",
  "merchant-uploaded-storefront",
  "uploaded-by-brand-interior",
  "uploaded-by-business-interior",
  "branduploadedinterior", "brandassetinterior",
];
const AI_NEIGHBOURS = [
  "ai-generated-treatment-room",
  "ai-created-treatment-room",
  "generated-dental-clinic-image",
  "ai-generated-dental-clinic-interior",
  "generated-by-ai-reception-area",
  "generated-by-ai-reception-area-view",
  "midjourney-interior", "midjourney-generated-interior",
  "midjourney-treatment-room", "flux-treatment-image",
  "imagen-interior", "openai-interior",
  "chatgpt-interior", "gemini-interior",
  "google-imagen-interior", "adobe-firefly-interior",
  "microsoft-designer-interior", "meta-imagine-interior",
  "stable-diffusion-interior", "dall-e-interior",
  "generated-sourdough-loaf", "generated-brunch-spread",
  "aiGeneratedInterior", "generatedTreatmentImage",
  "aiCreatedPhoto", "generatedByAiInterior",
  "generatedtreatmentimage", "clinicgeneratedphoto",
  "ai generated interior", "generated treatment image",
  "synthetic-interior", "synthetic-treatment-room",
  "generative-interior", "diffusion-interior-image",
  "created-by-ai-interior", "made-by-ai-interior",
  "ai-made-interior", "rendered-by-midjourney-interior",
  "midjourney-created-interior", "owner-generated-interior",
  "brand-generated-interior", "business-generated-interior",
  "generated-by-owner-interior",
  "generated-by-brand-interior",
  "ai-generated-stock-photo", "stock-ai-generated-photo",
  "uploaded-generated-interior",
  "generated-uploaded-interior", "generated-interior",
  "clinic-generated-photo", "treatment-room-generated",
  "generated-photo-clinic",
];
/* Third-party / ambiguous / no explicit claim: stock. */
const STOCK_DESCRIPTIVE = [
  "customer-uploaded-interior",
  "customer-uploaded-treatment-room",
  "client-uploaded-treatment-room",
  "staff-uploaded-photo", "staff-uploaded-interior",
  "third-party-uploaded-photo",
  "thirdparty-uploaded-interior",
  "guest-uploaded-interior", "vendor-uploaded-interior",
  "photographer-uploaded-interior",
  "unknown-uploaded-interior",
  "customer-generated-interior",
  "client-generated-interior", "staff-generated-photo",
  "third-party-generated-photo",
  "stock-generated-image", "generated-stock-photo",
  "stock-generated-interior", "generated-stock-interior",
  "licensed-stock-generated-interior",
  "stock-uploaded-photo", "uploaded-stock-photo",
  "velmora-uploaded-photo", "velmora-generated-photo",
  "uploaded-by-velmora-interior",
  "generated-by-velmora-interior",
  "jane-doe-uploaded-photo", "jane-doe-generated-photo",
  "uploaded-jane-doe-interior",
  "ai-generated-jane-doe-interior",
  "generated-by-jane-doe", "not-uploaded-interior",
  "not-generated-interior", "non-ai-generated-interior",
  "ai-free-interior", "never-uploaded-interior",
  "uploaded-free-interior", "unsplash-uploaded-interior",
  "unsplash-generated-interior",
  "instagram-uploaded-interior",
  "library-uploaded-interior",
  "gallery-generated-interior",
  "marketing-uploaded-interior",
  "uploaded-marketing-interior",
  "generated-marketing-interior",
  "logo-uploaded-interior", "brand-logo-interior",
  "brand-supplied-photo", "owner-supplied-interior",
  "owner-interior-photo", "business-interior",
  "user-generated-interior", "human-generated-image",
  "hand-generated-interior", "home-generated-interior",
  "custom-generated-interior", "self-generated-interior",
  "created-interior", "created-by-owner",
  "created-by-owner-interior", "made-by-owner-interior",
  "uploaded-velmora", "generated-velmora",
  "brand-velmora", "uploaded-yesterday",
  "detail-interior", "chair-interior",
  "painted-by-owner-interior", "made with midjourney",
  "our ai photo", "unknown-generated-interior",
];
const JSON_KEYS = [
  "mediaSource", "sourceType", "providerName",
  "generatedBy", "origin",
] as const;

describe("descriptive compounds (loop36 B)", () => {
  it("owner descriptive compound in every structured field", () => {
    for (const claim of [...OWNER_REQUIRED,
      ...OWNER_NEIGHBOURS]) {
      expect(explicitUploadClass(claim), claim)
        .toBe("owner");
      expect(isExplicitUploadValue(claim), claim)
        .toBe(true);
      expect(isExplicitBrandValue(claim), claim)
        .toBe(false);
      expect(isExplicitAiValue(claim), claim)
        .toBe(false);
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("owner");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("owner");
      expect(normalizeMediaSource(claim), claim)
        .toBe("owner");
      expect(resolveMediaSource({
        mediaSource: claim, hasMedia: true }), claim)
        .toEqual({ mediaSource: "owner" });
      expect(mediaSourceFromRefs(
        [{ kind: "image", source: claim }]), claim)
        .toEqual({ mediaSource: "owner" });
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: claim }),
          `${key}=${claim}`).toBe("owner");
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { name: claim } }),
          `${key}={name:${claim}}`).toBe("owner");
      }
      /* Attribution text alone never yields owner. */
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
    }
    expect(mediaSourceLabel({ mediaSource: "owner" }))
      .toBe("Your photo");
  });

  it("brand descriptive compound in every structured field", () => {
    for (const claim of BRAND_DESCRIPTIVE) {
      expect(explicitUploadClass(claim), claim)
        .toBe("brand");
      expect(isExplicitBrandValue(claim), claim)
        .toBe(true);
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("brand");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("brand");
      expect(normalizeMediaSource(claim), claim)
        .toBe("brand");
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { type: claim } }),
          `${key}={type:${claim}}`).toBe("brand");
      }
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
    }
    expect(mediaSourceLabel({ mediaSource: "brand" }))
      .toBe("Your photo");
  });

  it("ai descriptive compound in every structured field", () => {
    for (const claim of [...AI_REQUIRED,
      ...AI_NEIGHBOURS]) {
      expect(isExplicitAiValue(claim), claim)
        .toBe(true);
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("ai");
      expect(normalizeMediaSource(claim), claim)
        .toBe("ai");
      expect(resolveMediaSource({
        mediaSource: claim, hasMedia: true }), claim)
        .toEqual({ mediaSource: "ai" });
      expect(mediaSourceFromRefs(
        [{ kind: "image", provider: claim }]), claim)
        .toEqual({ mediaSource: "ai" });
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: claim }),
          `${key}=${claim}`).toBe("ai");
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { name: claim } }),
          `${key}={name:${claim}}`).toBe("ai");
      }
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "ai" });
    }
    expect(mediaSourceLabel({ mediaSource: "ai" }))
      .toBe("AI image");
    /* AI beats a contradictory upload claim. */
    expect(mediaSourceFromPersistedRecord({
      kind: "image", source: "clinic-uploaded-photo",
      provider: "generated-treatment-image" }))
      .toBe("ai");
  });

  it("third-party/ambiguous descriptive stays stock exact", () => {
    for (const claim of STOCK_DESCRIPTIVE) {
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("stock");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("stock");
      expect(mediaSourceFromRefs(
        [{ kind: "image", source: claim }]), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({
        mediaSource: claim, hasMedia: true }), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
    }
    expect(mediaSourceLabel({ mediaSource: "stock" }))
      .toBe("Sample imagery · Licensed stock");
  });

  it("mixed, claimed, template/document precedence", () => {
    const stock = { mediaSource: "stock",
      mediaAttribution: "Licensed stock" };
    expect(mediaSourceFromRefs([
      { kind: "image", source: "clinic-uploaded-photo" },
      { kind: "image", source: "unsplash" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image", source: "uploaded-treatment-room" },
      { kind: "image", source: "ai-generated-interior" }]))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "unsplash" }],
      "clinic-uploaded-photo")).toEqual(stock);
    expect(mediaSourceFromRefs([], "clinic-uploaded-photo"))
      .toEqual({ mediaSource: "none" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "owner-uploaded-interior" }],
      "generated-treatment-image"))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromPersistedRecord({
      id: "template-abc", kind: "image",
      source: "clinic-uploaded-photo" })).toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "document", source: "clinic-uploaded-photo" }))
      .toBe("none");
    expect(mediaSourceFromRefs([]))
      .toEqual({ mediaSource: "none" });
  });

  it.each(SECTORS)("%s: caption never decides", (title) => {
    for (const caption of [
      `${title}\nclinic-uploaded-photo Your photo`,
      `${title}\nai-generated-interior AI image`,
      `${title}\nPhoto by Jane Doe`,
      JSON.stringify({ caption: title,
        developerRender: "clinic-uploaded-photo" }),
    ]) {
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "clinic-uploaded-photo" }] })
        .mediaSource, caption).toBe("owner");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", provider: "brand-asset-interior" }] })
        .mediaSource, caption).toBe("brand");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "customer-uploaded-interior" }] }),
        caption).toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "generated-treatment-image" }] })
        .mediaSource, caption).toBe("ai");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image" }] }), caption).toEqual({
        mediaSource: "stock",
        mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [] })
        .mediaSource, caption).toBe("none");
    }
  });
});

describe("SQL 0097 descriptive parity (loop36 B)", () => {
  const read = (rel: string) => readFileSync(
    new URL(`../../../${rel}`, import.meta.url), "utf8");
  const sql = read(
    "apps/api/migrations/0097_content_version_media_source_descriptive_compound_parity.sql");
  it("generated successor, exact attribution, prior byte-identical", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("loop36 Slice B");
    expect(sql).toContain("0066-0096 are left byte-identical");
    expect(sql).toContain(
      "0093 + 0094 + 0095 + 0096 + 0097");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("pg_temp.kairo_explicit_ai");
    expect(sql).toContain("pg_temp.kairo_explicit_upload");
    expect(sql).toContain("pg_temp.kairo_descriptive_ai");
    expect(sql).toContain(
      "pg_temp.kairo_descriptive_upload");
    expect(sql).toContain(
      "pg_temp.kairo_stock_ambiguous_generated");
    expect(sql).toContain(
      "drop function pg_temp.kairo_descriptive_ai");
    expect(sql).toContain(
      "drop function pg_temp.kairo_descriptive_upload");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(250_000);
    const hash = (rel: string) => createHash("sha256")
      .update(read(rel)).digest("hex");
    expect(hash(
      "apps/api/migrations/0096_content_version_media_source_upload_compound_parity.sql"))
      .toBe(
        "25b7d9a17173ad23e686568592d54d0090b71ad7962d031bbae800f3a4cc2df4");
    expect(hash(
      "apps/api/migrations/0095_content_version_media_source_provider_symmetry_parity.sql"))
      .toBe(
        "f4d013371c89d0ba2601c499f73e0236953e068b29128e1cd903bb5464c790dc");
  });
  it("every descriptive token rides in generated SQL", () => {
    const tokens = new Set([
      ...DESCRIPTIVE_MEDIA_TOKENS,
      ...DESCRIPTIVE_GUARD_TOKENS,
      ...DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS,
      ...DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS,
      ...DESCRIPTIVE_CREATION_VERB_TOKENS,
      ...DESCRIPTIVE_GLUED_EXCLUDE_TOKENS,
    ]);
    const latestSql = read(
      "apps/api/migrations/0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    for (const token of tokens)
      expect(latestSql, token).toContain(token);
    const gen = read("scripts/genai-media-source-sql.mjs");
    expect(gen).toContain(
      "0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    expect(gen).toContain("DESCRIPTIVE_MEDIA_TOKENS");
    expect(gen).toContain("kairo_descriptive_upload");
    expect(gen).toContain("kairo_descriptive_ai");
    const start = read("scripts/start-api.mjs");
    expect(start).toContain(
      '"0097_content_version_media_source_descriptive_compound_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0097_content_version_media_source_descriptive_compound_parity.sql"');
    expect(read("scripts/media-source-migration-guard.mjs"))
      .toContain("0067-0102");
  });
});
