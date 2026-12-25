/** Fixloop35 Slice B (builder): explicit upload/brand
 *  compounds with media tails resolve owner/brand in
 *  source, provider, claimed field and JSON ref
 *  keys/objects, symmetric with generate compounds
 *  resolving ai; customer/client/staff (third-party)
 *  upload stays stock; caption/attribution never
 *  decides; else stock attribution exactly Licensed
 *  stock. SQL 0096 generated successor, 0066-0095
 *  byte-identical. Local only, hybrid flag OFF,
 *  builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EXPLICIT_BRAND_CONTEXT_TOKENS,
  EXPLICIT_UPLOAD_BRAND_TOKENS,
  EXPLICIT_UPLOAD_CONTEXT_TOKENS,
  EXPLICIT_UPLOAD_MEDIA_TOKENS,
  EXPLICIT_UPLOAD_OWNER_TOKENS,
  EXPLICIT_UPLOAD_SIGNAL_TOKENS,
  explicitUploadClass, isExplicitBrandValue,
  isExplicitUploadValue, mediaSourceFromAttribution,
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
/* QA c09778c failing class, exact. */
const OWNER_REQUIRED = [
  "photo_uploaded", "file_uploaded", "image_uploaded",
  "uploaded_photo", "uploaded-image", "upload-image",
  "owner-upload-photo", "owner-uploaded-photo",
  "user-uploaded-image", "manually-uploaded-photo",
  "direct-uploaded", "uploaded-media", "media-uploaded",
  "uploaded-video", "video-uploaded", "uploaded-file",
  "file-upload-photo", "upload_by_owner",
  "uploaded-by-the-owner",
];
const BRAND_REQUIRED = [
  "brand-uploaded-photo", "brand-asset-photo",
];
/* Realistic neighbours: same grammar, other media
   nouns, actors, separators, glued/camel, tails. */
const OWNER_NEIGHBOURS = [
  "uploaded-picture", "picture-upload", "upload-video",
  "video-upload", "upload-media", "media-upload",
  "upload-file", "file-upload", "owner-upload-image",
  "upload-by-user", "uploaded-by-the-user",
  "manually-uploaded-image", "manual-upload-photo",
  "direct-upload-photo", "directly-uploaded-photo",
  "user-upload-photo", "self-uploaded-photo",
  "own-uploaded-photo", "my-uploaded-photo",
  "account-uploaded-photo", "account-owner-upload",
  "admin-uploaded-photo", "operator-uploaded-image",
  "proprietor-uploaded-photo", "personal-upload-photo",
  "private-upload", "internal-uploaded-image",
  "in-house-uploaded-photo", "custom-upload-photo",
  "end-user-uploaded-image", "first-party-uploaded",
  "reuploaded-photo", "photo-reuploaded",
  "uploading-photo", "photo-uploading", "uploads-photo",
  "uploaded-photos", "uploaded-image-file",
  "image-file-uploaded", "uploaded-hero-image",
  "uploaded-original-photo", "uploaded-before-after-photo",
  "uploaded-from-phone", "phone-uploaded-photo",
  "camera-upload-photo", "uploaded-photo.jpg",
  "uploaded-photo-v2", "photo-upload-2024",
  "PhotoUploaded", "uploadedPhoto", "ownerUploadedPhoto",
  "UploadByOwner", "uploadedByTheOwner", "photouploaded",
  "uploadedphoto", "owneruploadedphoto",
  "manuallyuploadedphoto", "directuploaded",
  "uploaded photo", "owner uploaded photo",
  "photo uploaded by owner", "uploaded by the owner",
  "uploaded.photo", "uploaded/photo", "uploaded-asset",
  "asset-uploaded", "uploaded-content", "content-upload",
  "uploaded-reel", "reel-uploaded", "uploaded-clip",
  "uploaded-artwork", "uploaded-visual",
  "uploaded-graphic", "uploaded-illustration",
  "uploaded-footage", "uploaded-menu-photo",
  "uploaded-listing-photo", "uploaded-profile-photo",
  "uploaded-cover-photo", "uploaded-product-photo",
  "uploaded-campaign-photo", "uploaded-portrait",
  "uploaded-avatar", "new-uploaded-photo",
  "latest-upload", "selected-uploaded-image",
  "real-uploaded-photo", "onsite-uploaded-photo",
  "home-uploaded-photo", "replacement-upload-photo",
  "uploaded-replacement-photo", "owners-uploaded-photo",
  "uploaded-by-users", "photo-uploaded-by-owner",
  "uploaded-snapshot", "uploaded-pic",
  "uploaded-at-home", "uploaded-on-phone",
];
const BRAND_NEIGHBOURS = [
  "brand-upload-image", "brand-uploaded-media",
  "brand-uploaded-video", "uploaded-brand-photo",
  "brand-asset-image", "brand-asset-video",
  "brand-asset-file", "brand-library-photo",
  "brand-gallery-image", "brand-image", "brand-media",
  "brand-video", "brand-visual", "brand-artwork",
  "brand-content", "brand-post-photo",
  "brand-campaign-photo", "brand-hero-image",
  "brand-cover-photo", "brand-owned-photo",
  "brand-upload", "brand-uploaded",
  "business-uploaded-photo", "company-uploaded-image",
  "merchant-uploaded-photo", "uploaded-by-brand",
  "image-upload-by-brand", "BrandUploadedPhoto",
  "brandAssetPhoto", "branduploadedphoto",
  "brandassetphoto", "brand uploaded photo",
  "brand asset photo", "brand-snapshot",
];
/* Third-party upload: stock, never owner. */
const STOCK_THIRD_PARTY = [
  "customer-upload", "customer-uploaded",
  "customer-uploaded-photo", "client-upload",
  "client-uploaded-image", "staff-upload",
  "staff-uploaded-photo", "guest-uploaded-photo",
  "visitor-upload", "employee-uploaded-image",
  "team-uploaded-photo", "member-upload",
  "vendor-uploaded-photo", "supplier-upload",
  "agency-uploaded-image", "partner-upload",
  "photographer-uploaded-photo", "creator-upload",
  "influencer-uploaded", "patient-uploaded-photo",
  "tenant-upload", "public-upload",
  "community-uploaded", "external-upload",
  "third-party-upload", "ugc-upload",
  "seller-uploaded-photo", "agent-uploaded-photo",
  "manager-uploaded-photo", "worker-uploaded",
  "uploaded-by-customer", "uploaded-by-client",
  "uploaded-by-staff", "uploaded-by-jane-doe",
  "photo-uploaded-by-customer", "customer-photo-upload",
  "client-photo-upload",
];
/* No explicit upload claim: stock Licensed stock. */
const STOCK_OTHER = [
  "owner-photo", "user-photo", "manual", "manual-photo",
  "direct-photo", "business-photo", "company-photo",
  "merchant-photo", "library-upload", "gallery-upload",
  "uploaded-library", "uploaded-gallery", "stock-upload",
  "licensed-stock-upload", "unsplash-upload",
  "google-drive-upload", "instagram-upload",
  "website-upload", "canva-upload",
  "uploaded-from-unsplash", "uploaded-via-instagram",
  "not-uploaded", "non-uploaded-photo", "never-uploaded",
  "uploaded-free-photo", "download-upload",
  "uploader-photo", "uploadable-photo", "unknown-upload",
  "velmora-upload", "uploaded-by-velmora",
  "brand-logo-photo", "logo-upload", "sample-upload",
  "imported-photo", "owner-supplied-photo",
  "brand-supplied-photo", "owner-provided-photo",
  "added-by-owner", "owner-added-photo", "unsplash",
  "pexels", "envato-elements", "adobe-stock", "manual",
  "unknown", "your photo",
];
const AI_CLAIMS = [
  "generated-photo", "photo-generated",
  "generated-media-file", "uploaded-generated-photo",
  "generated-uploaded-photo", "ai-uploaded-photo",
  "uploaded-ai-photo", "brand-generated-photo",
  "Midjourney V7", "Flux 2 Pro", "Imagen 4 Ultra",
  "Adobe Firefly Image 5", "Seedream 4.0", "Qwen Image",
  "Nano Banana Pro", "GPT Image 1.5", "generated",
  "ai-generation", "generated-snapshot",
  "generated-thumbnail", "generated-pic",
];
const JSON_KEYS = [
  "mediaSource", "sourceType", "providerName",
  "generatedBy", "origin",
] as const;

describe("upload/brand compounds (loop35 B)", () => {
  it("owner compound is owner in every structured field", () => {
    for (const claim of [...OWNER_REQUIRED,
      ...OWNER_NEIGHBOURS]) {
      expect(explicitUploadClass(claim), claim)
        .toBe("owner");
      expect(isExplicitUploadValue(claim), claim)
        .toBe(true);
      expect(isExplicitBrandValue(claim), claim)
        .toBe(false);
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("owner");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("owner");
      expect(mediaSourceFromPersistedRecord(
        { kind: "video", source: claim }), claim)
        .toBe("owner");
      expect(normalizeMediaSource(claim), claim)
        .toBe("owner");
      expect(resolveMediaSource({
        mediaSource: claim, hasMedia: true }), claim)
        .toEqual({ mediaSource: "owner" });
      expect(mediaSourceFromRefs(
        [{ kind: "image", source: claim }]), claim)
        .toEqual({ mediaSource: "owner" });
      expect(mediaSourceFromRefs(
        [{ kind: "image", provider: claim }]), claim)
        .toEqual({ mediaSource: "owner" });
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: claim }),
          `${key}=${claim}`).toBe("owner");
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { name: claim } }),
          `${key}={name:${claim}}`).toBe("owner");
      }
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: { type: claim } }), claim)
        .toBe("owner");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: { provider: claim } }),
        claim).toBe("owner");
      expect(mediaSourceLabel({ mediaSource: "owner" }))
        .toBe("Your photo");
      /* Attribution text alone never yields owner. */
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
    }
  });

  it("brand compound is brand in every structured field", () => {
    for (const claim of [...BRAND_REQUIRED,
      ...BRAND_NEIGHBOURS]) {
      expect(explicitUploadClass(claim), claim)
        .toBe("brand");
      expect(isExplicitBrandValue(claim), claim)
        .toBe(true);
      expect(isExplicitUploadValue(claim), claim)
        .toBe(false);
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("brand");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("brand");
      expect(normalizeMediaSource(claim), claim)
        .toBe("brand");
      expect(resolveMediaSource({
        mediaSource: claim, hasMedia: true }), claim)
        .toEqual({ mediaSource: "brand" });
      expect(mediaSourceFromRefs(
        [{ kind: "image", source: claim }]), claim)
        .toEqual({ mediaSource: "brand" });
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: claim }),
          `${key}=${claim}`).toBe("brand");
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { type: claim } }),
          `${key}={type:${claim}}`).toBe("brand");
      }
      expect(mediaSourceLabel({ mediaSource: "brand" }))
        .toBe("Your photo");
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
    }
  });

  it("customer/client/staff and other non-claims stay stock", () => {
    for (const claim of [...STOCK_THIRD_PARTY,
      ...STOCK_OTHER]) {
      expect(explicitUploadClass(claim), claim)
        .toBeUndefined();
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
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
    }
    expect(mediaSourceLabel({ mediaSource: "stock" }))
      .toBe("Sample imagery · Licensed stock");
  });

  it("generate compound is ai, beats upload/brand", () => {
    for (const claim of AI_CLAIMS) {
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", source: claim }), claim)
        .toBe("ai");
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", provider: claim }), claim)
        .toBe("ai");
      expect(normalizeMediaSource(claim), claim)
        .toBe("ai");
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "ai" });
    }
    for (const record of [
      { source: "photo_uploaded", provider: "generated" },
      { source: "generated-photo",
        provider: "uploaded-image" },
      { source: "brand-asset-photo",
        provider: "Midjourney V7" },
      { source: "customer-uploaded-photo",
        provider: "generated" },
    ]) {
      expect(mediaSourceFromPersistedRecord(
        { kind: "image", ...record }),
        JSON.stringify(record)).toBe("ai");
    }
    expect(mediaSourceLabel({ mediaSource: "ai" }))
      .toBe("AI image");
  });

  it("mixed, claimed, template/document precedence", () => {
    const stock = { mediaSource: "stock",
      mediaAttribution: "Licensed stock" };
    expect(mediaSourceFromRefs([
      { kind: "image", source: "photo_uploaded" },
      { kind: "image", source: "unsplash" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image", source: "brand-asset-photo" },
      { kind: "image", source: "customer-upload" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image", source: "photo_uploaded" },
      { kind: "image", source: "generated-photo" }]))
      .toEqual({ mediaSource: "ai" });
    /* One ref, owner value + brand value: owner.
       Separate owner + brand refs: brand (agg order,
       SQL parity). Both label Your photo. */
    expect(mediaSourceFromPersistedRecord({
      kind: "image", source: "owner-upload-photo",
      provider: "brand-asset-photo" })).toBe("owner");
    expect(mediaSourceFromRefs([
      { kind: "image", source: "photo_uploaded" },
      { kind: "image", source: "brand-asset-photo" }]))
      .toEqual({ mediaSource: "brand" });
    /* Claimed owner/brand never beats a stock ref or
       zero refs; claimed generate beats an owner ref. */
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "unsplash" }],
      "photo_uploaded")).toEqual(stock);
    expect(mediaSourceFromRefs(
      [{ kind: "image" }], "brand-asset-photo"))
      .toEqual(stock);
    expect(mediaSourceFromRefs([], "photo_uploaded"))
      .toEqual({ mediaSource: "none" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", provider: "placeholder" }],
      "photo_uploaded")).toEqual({ mediaSource: "none" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "photo_uploaded" }],
      "generated-photo")).toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromPersistedRecord({
      id: "template-abc", kind: "image",
      source: "photo_uploaded" })).toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "image", source: "template",
      provider: "photo_uploaded" })).toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "document", source: "photo_uploaded" }))
      .toBe("none");
    expect(mediaSourceFromPersistedRecord({
      kind: "image", provider: "placeholder" }))
      .toBe("none");
    expect(mediaSourceFromRefs([]))
      .toEqual({ mediaSource: "none" });
  });

  it.each(SECTORS)("%s: caption never decides", (title) => {
    for (const caption of [
      `${title}\nPhotographed by Dr Borg. Your photo`,
      `${title}\nAI image · Made with Midjourney`,
      `${title}\nPhoto by Jane Doe`,
      `${title}\nVendor-supplied before-and-after`,
      JSON.stringify({ caption: title,
        developerRender: "photo_uploaded" }),
    ]) {
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "photo_uploaded" }] })
        .mediaSource, caption).toBe("owner");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", provider: "brand-asset-photo" }] })
        .mediaSource, caption).toBe("brand");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "customer-upload" }] }),
        caption).toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "generated-photo" }] })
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

describe("SQL 0096 upload compound parity (loop35 B)", () => {
  const read = (rel: string) => readFileSync(
    new URL(`../../../${rel}`, import.meta.url), "utf8");
  const sql = read(
    "apps/api/migrations/0096_content_version_media_source_upload_compound_parity.sql");
  it("generated successor, exact attribution, prior byte-identical", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("loop35 Slice B");
    expect(sql).toContain("0066-0095 are left byte-identical");
    expect(sql).toContain(
      "0092 + 0093 + 0094 + 0095 + 0096");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("pg_temp.kairo_explicit_ai");
    expect(sql).toContain("pg_temp.kairo_explicit_upload");
    expect(sql).toContain(
      "drop function pg_temp.kairo_explicit_upload");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(100_000);
    const hash = (rel: string) => createHash("sha256")
      .update(read(rel)).digest("hex");
    expect(hash(
      "apps/api/migrations/0095_content_version_media_source_provider_symmetry_parity.sql"))
      .toBe(
        "f4d013371c89d0ba2601c499f73e0236953e068b29128e1cd903bb5464c790dc");
    expect(hash(
      "apps/api/migrations/0094_content_version_media_source_stock_attribution_exact_parity.sql"))
      .toBe(
        "8e454030397099b27f1ed64b648dbc85d78b788fcd1084fd08475681920f09bf");
  });
  it("every upload/brand vocab token rides in generated SQL", () => {
    const tokens = new Set([
      ...EXPLICIT_UPLOAD_SIGNAL_TOKENS,
      ...EXPLICIT_UPLOAD_OWNER_TOKENS,
      ...EXPLICIT_UPLOAD_BRAND_TOKENS,
      ...EXPLICIT_UPLOAD_MEDIA_TOKENS,
      ...EXPLICIT_BRAND_CONTEXT_TOKENS,
      ...EXPLICIT_UPLOAD_CONTEXT_TOKENS,
    ]);
    const latestSql = read(
      "apps/api/migrations/0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    for (const token of tokens)
      expect(latestSql, token).toContain(token);
    const gen = read("scripts/genai-media-source-sql.mjs");
    expect(gen).toContain(
      "0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    expect(gen).toContain("explicitUploadClass");
    const start = read("scripts/start-api.mjs");
    expect(start).toContain(
      '"0096_content_version_media_source_upload_compound_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0096_content_version_media_source_upload_compound_parity.sql"');
    expect(read("scripts/media-source-migration-guard.mjs"))
      .toContain("0067-0102");
  });
});
