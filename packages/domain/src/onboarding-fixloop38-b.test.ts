/** Fixloop38 Slice B (builder): third-party/other
 *  actor upload/replace/provided/supplied/photo
 *  compounds are stock, never owner/brand, even
 *  beside upload/replace/owner words, and a bare
 *  third-party generate is never ai, while an
 *  explicit ai/provider generate keeps ai; an
 *  explicit owner replace compound is owner
 *  (Your photo), a structured brand replace is
 *  brand, an ai/provider replace and provider
 *  creation is ai, an unknown replace is stock,
 *  glued/camel/spaced/label, in source, provider,
 *  claimed field and JSON ref keys/objects,
 *  stock attribution exactly Licensed stock,
 *  caption never decides. SQL 0099 generated
 *  successor, 0066-0098 byte-identical. Local
 *  only, hybrid flag OFF, builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  REPLACE_AI_ACTOR_TOKENS,
  REPLACE_BRAND_ACTOR_TOKENS,
  REPLACE_OWNER_ACTOR_TOKENS,
  REPLACE_SIGNAL_TOKENS,
  THIRD_PARTY_ACTOR_TOKENS,
  THIRD_PARTY_GLUED_ACTOR_TOKENS,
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
const OWNER_REPLACE = [
  "owner-replaced-photo", "replaced-by-owner",
  "replaced-by-owner-photo", "owner-replacement-image",
  "replace-with-owner-photo", "replaced-with-owner-photo",
  "owner-replace-photo", "replacement-by-owner",
  "owner-replacement", "replaced-by-the-owner",
  "user-replaced-photo", "admin-replaced-photo",
  "owner-replaced-observatory",
  "replaced-by-owner-observatory",
  "replaced-observatory-by-owner",
  "owner-replaced-interior",
  "owner-replaced-treatment-room",
  "replaced-interior-by-owner",
  "ownerReplacedPhoto", "ownerreplacedphoto",
  "replacedbyowner", "replaceWithOwnerPhoto",
  "replacewithownerphoto", "owner replacement image",
  "replaced by owner", "photo-replaced-by-owner",
  "owner-photo-replacement", "replacement-owner-photo",
  "replaced-owner-photo", "owner-swapped-photo",
  "swapped-by-owner", "swap-with-owner-photo",
  "ownerswappedphoto", "first-party-replaced-photo",
  "firstpartyreplacedphoto", "replaced-by-first-party",
  "our-replaced-photo", "your-replaced-photo",
  "self-replaced-photo", "manually-replaced-photo",
  "account-owner-replaced-photo",
  "end-user-replaced-photo",
  "Source: owner-replaced-photo",
  "provider: owner-replaced-photo",
  "mediaSource: owner-replaced-photo",
  "sourceownerreplacedphoto",
  "providerownerreplacedphoto",
  "owner-uploaded-replacement-photo",
  "replacement-uploaded-by-owner",
  /* Upload symmetry + scene neighbours preserved. */
  "uploaded-observatory-photo",
  "owner-uploaded-observatory",
  "uploaded-by-owner-observatory",
  "owner-uploaded-guesthouse-photo",
  "owneruploadedmotherphoto", "owneruploadedsteamroom",
];
const BRAND_REPLACE = [
  "brand-replaced-photo", "replaced-by-brand",
  "brand-replacement-image", "replace-with-brand-photo",
  "brand-replace-photo", "business-replaced-photo",
  "replaced-by-business", "company-replaced-photo",
  "merchant-replacement-image", "brandReplacedPhoto",
  "brandreplacedphoto", "businessreplacedphoto",
  "replacedbybrand", "replacewithbrandphoto",
  "brand-asset-replacement", "brand-replacement",
  "brand-replaced-observatory",
  "replaced-by-brand-observatory",
  "brand-swapped-photo", "swapped-by-brand",
  "brand-uploaded-observatory", "brand-asset-observatory",
  "owner-replaced-by-brand", "brand-replaced-by-owner",
];
const AI_REPLACE = [
  "ai-replaced-photo", "replaced-by-ai",
  "ai-replacement-image", "replace-with-ai-photo",
  "ai-replace-photo", "generated-replacement-image",
  "midjourney-replaced-photo", "replaced-by-midjourney",
  "provider-replaced-photo", "replaced-by-provider",
  "provider-replacement-image", "replacement-by-provider",
  "replace-with-provider-photo", "aiReplacedPhoto",
  "aireplacedphoto", "replacedbyai",
  "providerreplacedphoto", "replacedbyprovider",
  "ai-generated-replacement",
  /* Provider creation symmetry. */
  "provider-created-photo", "created-by-provider",
  "provider-created-observatory",
  "created-by-provider-observatory",
  "providercreatedphoto", "createdbyprovider",
  /* Explicit ai/provider generate, guard tail: ai. */
  "ai-generated-by-partner",
  "midjourney-generated-by-partner",
  "ai-generated-by-contributor",
  "generated-by-ai-contributor",
  "generated-observatory-image",
  "ai-generated-observatory", "midjourney-observatory",
  "provider-generated-photo", "generated-by-provider",
  "owner-replaced-by-ai", "brand-replaced-by-provider",
];
const THIRD_PARTY_STOCK = [
  "third-party-uploaded-photo", "uploaded-by-third-party",
  "third-party-replaced-photo", "replaced-by-third-party",
  "third-party-replacement-photo",
  "third-party-provided-photo",
  "photo-provided-by-third-party",
  "third-party-supplied-photo", "third-party-photo",
  "external-party-uploaded-photo",
  "uploaded-by-external-party",
  "external-party-replaced-photo",
  "other-party-replaced-photo",
  "partner-uploaded-photo", "uploaded-by-partner",
  "partner-replaced-photo", "replaced-by-partner",
  "partner-provided-photo", "provided-by-partner",
  "partner-supplied-photo", "partner-photo",
  "vendor-replaced-photo", "supplier-uploaded-photo",
  "agency-replaced-photo", "photographer-uploaded-photo",
  "guest-replaced-photo", "customer-uploaded-photo",
  "client-replaced-photo", "staff-uploaded-photo",
  "influencer-replaced-photo", "creator-uploaded-photo",
  "contributor-replaced-photo", "freelancer-uploaded-photo",
  "contractor-replaced-photo", "platform-uploaded-photo",
  "portal-replaced-photo", "visitor-uploaded-photo",
  "employee-replaced-photo", "member-uploaded-photo",
  "ambassador-replaced-photo", "sponsor-uploaded-photo",
  "blogger-replaced-photo", "manufacturer-uploaded-photo",
  /* Beside owner/brand words: still stock. */
  "contributor-uploaded-by-owner",
  "platform-uploaded-by-owner",
  "thirdparty-uploaded-by-owner",
  "externalparty-brand-photo", "contributor-brand-photo",
  "platform-brand-asset", "owner-uploaded-by-partner",
  "owner-replaced-by-partner", "partner-replaced-by-owner",
  "brand-uploaded-by-contributor",
  "owner-uploaded-contributor-photo",
  "uploaded-contributor-photo", "uploaded-platform-photo",
  "brand-asset-contributor", "brandassetcontributor",
  "brandassetplatform", "uploadedbyownercontributor",
  "owneruploadedcontributorphoto",
  "contributoruploadedbyowner", "platformuploadedbyowner",
  "thirdpartyuploadedbyowner", "contributorUploadedByOwner",
  "platformReplacedPhoto", "Source: partner-replaced-photo",
  "mediaSource: contributor-uploaded-photo",
  /* Third-party replace never ai; bare generate
     by a third party never ai. */
  "partner-replaced-by-ai", "ai-replaced-by-partner",
  "midjourney-replaced-by-partner",
  "partner-generated-photo", "creator-generated-photo",
  "platform-generated-photo", "contributor-generated-photo",
  "generated-by-creator", "generated-by-platform",
  "generated-by-contributor", "generated-by-partner",
  "creatorgeneratedphoto", "platformgeneratedphoto",
  "generatedbycreator", "generatedbyplatform",
  /* Unknown replace / acquisition / ambiguous. */
  "replaced-photo", "replacement-photo", "replace-photo",
  "replaced-by-velmora", "velmora-replaced-photo",
  "replaced-observatory-photo", "replacement-observatory",
  "unknown-replaced-photo", "replaced-by-unknown",
  "clinic-replaced-photo", "owner-provided-photo",
  "provided-by-owner", "owner-supplied-photo",
  "brand-supplied-photo", "owner-photo",
  "uploaded-by-visitor", "generated-by-visitor",
  "unsplash", "owner-replaced-stock-photo",
  "owner-replaced-logo-photo", "owner-replaced-jane-doe",
  "ai-replaced-jane-doe", "non-owner-uploaded-photo",
  "uploaded-by-non-owner", "someone-else-uploaded-photo",
];
const JSON_KEYS = [
  "mediaSource", "sourceType", "providerName",
  "generatedBy", "origin",
] as const;

describe("third-party actor + replace (loop38 B)", () => {
  it("owner replace compound in every field", () => {
    for (const claim of OWNER_REPLACE) {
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
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
    }
    expect(mediaSourceLabel({ mediaSource: "owner" }))
      .toBe("Your photo");
  });

  it("brand replace compound in every field", () => {
    for (const claim of BRAND_REPLACE) {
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
    }
    expect(mediaSourceLabel({ mediaSource: "brand" }))
      .toBe("Your photo");
  });

  it("ai/provider replace compound in every field", () => {
    for (const claim of AI_REPLACE) {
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
  });

  it("third-party/unknown replace stays stock", () => {
    for (const claim of THIRD_PARTY_STOCK) {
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
      { kind: "image", source: "owner-replaced-photo" },
      { kind: "image", source: "partner-replaced-photo" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image", source: "owner-replaced-photo" },
      { kind: "image", source: "provider-replaced-photo" }]))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "unsplash" }],
      "owner-replaced-photo")).toEqual(stock);
    expect(mediaSourceFromRefs(
      [], "owner-replaced-photo"))
      .toEqual({ mediaSource: "none" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "owner-replaced-photo" }],
      "replaced-by-provider"))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromPersistedRecord({
      id: "template-abc", kind: "image",
      source: "owner-replaced-photo" }))
      .toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "document", source: "owner-replaced-photo" }))
      .toBe("none");
    expect(mediaSourceFromRefs([]))
      .toEqual({ mediaSource: "none" });
  });

  it.each(SECTORS)("%s: caption never decides", (title) => {
    for (const caption of [
      `${title}\nowner-replaced-photo Your photo`,
      `${title}\nprovider-replaced-photo AI image`,
      `${title}\nPhoto by partner`,
      JSON.stringify({ caption: title,
        developerRender: "owner-replaced-photo" }),
    ]) {
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "owner-replaced-photo" }] })
        .mediaSource, caption).toBe("owner");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", provider: "business-replaced-photo" }] })
        .mediaSource, caption).toBe("brand");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "partner-replaced-photo" }] }),
        caption).toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "provider-replaced-photo" }] })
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

describe("SQL 0099 third-party/replace parity (loop38 B)", () => {
  const read = (rel: string) => readFileSync(
    new URL(`../../../${rel}`, import.meta.url), "utf8");
  const sql = read(
    "apps/api/migrations/0099_content_version_media_source_third_party_replace_parity.sql");
  it("generated successor, exact attribution, prior byte-identical", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("loop38 Slice B");
    expect(sql).toContain("0066-0098 are left byte-identical");
    expect(sql).toContain(
      "0095 + 0096 + 0097 + 0098 + 0099");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("pg_temp.kairo_explicit_ai");
    expect(sql).toContain("pg_temp.kairo_explicit_upload");
    expect(sql).toContain("pg_temp.kairo_third_party_actor");
    expect(sql).toContain(
      "pg_temp.kairo_third_party_glued_word");
    expect(sql).toContain("pg_temp.kairo_replace_class");
    expect(sql).toContain(
      "pg_temp.kairo_glued_replace_class");
    expect(sql).toContain(
      "pg_temp.kairo_third_party_stock_ai");
    expect(sql).toContain(
      "drop function pg_temp.kairo_replace_class");
    expect(sql).toContain(
      "drop function pg_temp.kairo_third_party_actor");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(350_000);
    const hash = (rel: string) => createHash("sha256")
      .update(read(rel)).digest("hex");
    expect(hash(
      "apps/api/migrations/0098_content_version_media_source_unknown_scene_compound_parity.sql"))
      .toBe(
        "0877a06470057dec7e3a866fb1be141a1d4be869ebb5f706793e5460028b8e13");
    expect(hash(
      "apps/api/migrations/0097_content_version_media_source_descriptive_compound_parity.sql"))
      .toBe(
        "4bfc13138dd878a929eb7780111b7210fbadbbeea4cf25e9c35098ac4f945bb8");
  });
  it("every third-party/replace token rides in generated SQL", () => {
    const tokens = new Set([
      ...THIRD_PARTY_ACTOR_TOKENS,
      ...THIRD_PARTY_GLUED_ACTOR_TOKENS,
      ...REPLACE_SIGNAL_TOKENS,
      ...REPLACE_OWNER_ACTOR_TOKENS,
      ...REPLACE_BRAND_ACTOR_TOKENS,
      ...REPLACE_AI_ACTOR_TOKENS,
    ]);
    for (const token of tokens)
      expect(sql, token).toContain(token);
    const gen = read("scripts/genai-media-source-sql.mjs");
    expect(gen).toContain(
      "0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    expect(gen).toContain("THIRD_PARTY_ACTOR_TOKENS");
    expect(gen).toContain("REPLACE_SIGNAL_TOKENS");
    expect(gen).toContain("kairo_replace_class");
    expect(gen).toContain("kairo_third_party_actor");
    const start = read("scripts/start-api.mjs");
    expect(start).toContain(
      '"0099_content_version_media_source_third_party_replace_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0102_content_version_media_source_unlisted_hyphen_actor_parity.sql"');
    expect(read("scripts/media-source-migration-guard.mjs"))
      .toContain("0067-0102");
  });
});
