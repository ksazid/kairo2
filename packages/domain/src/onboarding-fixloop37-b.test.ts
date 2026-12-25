/** Fixloop37 Slice B (builder): descriptive UNKNOWN
 *  scene compounds resolve symmetrically in source,
 *  provider, claimed field and JSON ref keys/objects
 *  -- uploaded-<unknownscene>-photo/image,
 *  owner-uploaded-<scene> and uploaded-by-owner-
 *  <scene> are owner exactly as generated-
 *  <unknownscene>-image, ai-generated-<scene>,
 *  generated-by-ai-<scene> and provider-<scene>
 *  are ai, glued/camel/spaced; an unknown-actor
 *  upload (uploaded-by-visitor/guest/customer/
 *  client/staff/photographer/influencer/partner,
 *  visitor-uploaded-photo) stays stock, never
 *  owner, an explicit ai/provider generate with a
 *  guard-actor tail stays ai while bare
 *  generated-by-visitor stays stock, stock
 *  attribution exactly Licensed stock, caption
 *  never decides. SQL 0098 generated successor,
 *  0066-0097 byte-identical. Local only, hybrid
 *  flag OFF, builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS,
  DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS,
  DESCRIPTIVE_CREATION_VERB_TOKENS,
  DESCRIPTIVE_GLUED_EXCLUDE_TOKENS,
  DESCRIPTIVE_GUARD_TOKENS, DESCRIPTIVE_MEDIA_TOKENS,
  UNKNOWN_SCENE_AI_ACTOR_TOKENS,
  UNKNOWN_SCENE_GUARD_ACTOR_TOKENS,
  UNKNOWN_SCENE_HUMAN_PREFIX_TOKENS,
  UNKNOWN_SCENE_NON_SCENE_TOKENS,
  UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS,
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
/* Task failing class, exact: unknown scene words
   (observatory/planetarium/hammam/cenote/fjord/
   guesthouse are in no descriptive list) plus the
   named known-scene examples. */
const OWNER_REQUIRED = [
  "uploaded-rooftop-pool-photo", "uploaded-lobby-photo",
  "uploaded-breakfast-photo", "uploaded-terrace-view",
  "uploaded-observatory-photo",
  "uploaded-observatory-image",
  "owner-uploaded-observatory",
  "uploaded-by-owner-observatory",
];
const AI_REQUIRED = [
  "generated-observatory-image",
  "ai-generated-observatory",
  "generated-by-ai-observatory",
  "midjourney-observatory",
];
const OWNER_NEIGHBOURS = [
  "uploaded-planetarium-photo", "uploaded-hammam-photo",
  "uploaded-guesthouse-photo", "uploaded-cenote-photo",
  "uploaded-fjord-photo", "uploaded-onsen-photo",
  "uploaded-ryokan-photo", "uploaded-solarium-photo",
  "owner-uploaded-planetarium", "owner-uploaded-hammam",
  "owner-uploaded-guesthouse", "owner-upload-observatory",
  "uploaded-by-owner-planetarium",
  "uploaded-by-owner-guesthouse",
  "user-uploaded-observatory",
  "admin-uploaded-cenote", "clinic-uploaded-observatory",
  "photo-uploaded-observatory",
  "uploaded-observatory-by-owner",
  "observatory-photo-uploaded-by-owner",
  "uploaded-from-observatory-photo",
  "phone-uploaded-observatory",
  "uploaded-by-phone-observatory",
  "reuploaded-observatory-photo",
  "owner-reuploaded-observatory",
  "uploadedObservatoryPhoto", "ownerUploadedObservatory",
  "uploadedByOwnerObservatory",
  "uploadedobservatoryphoto", "owneruploadedobservatory",
  "uploadedbyownerobservatory",
  "photouploadedbyownerobservatory",
  "uploadedguesthousephoto",
  "uploaded observatory photo",
  "owner uploaded observatory",
  "uploaded-by-the-owner-observatory",
];
const BRAND_UNKNOWN = [
  "brand-uploaded-observatory",
  "uploaded-by-brand-observatory",
  "brand-asset-observatory",
  "business-uploaded-observatory",
  "uploaded-by-business-observatory",
  "brandassetobservatory", "brandlibraryobservatory",
  "owneruploadedbybrandobservatory",
  "brandUploadedObservatory",
];
const AI_NEIGHBOURS = [
  "generated-planetarium-photo",
  "generated-hammam-image", "ai-generated-hammam",
  "ai-generated-cenote", "generated-by-ai-cenote",
  "flux-observatory", "midjourney-generated-observatory",
  "midjourney-created-observatory",
  "created-by-midjourney-observatory",
  "owner-generated-observatory",
  "brand-generated-observatory",
  "admin-generated-observatory",
  "generated-by-owner-observatory",
  "generated-by-user-observatory",
  "generated-by-provider-observatory",
  "provider-generated-observatory",
  "synthetic-observatory", "diffusion-observatory",
  "ai-created-observatory", "created-by-ai-observatory",
  "generatedObservatoryImage",
  "generatedobservatoryimage",
  "generatedByAiObservatory",
  "generatedbyaiobservatory", "midjourneyObservatory",
  "midjourneyobservatory", "ownerGeneratedObservatory",
  "ownergeneratedobservatory", "syntheticobservatory",
  "generatedbyproviderobservatory",
  "providergeneratedobservatory",
  "generated-from-observatory-image",
  "generatedobservatorybyai",
  "generatedobservatorybymidjourney",
  "velmoraAiPhoto", "velmoraMidjourneyPhoto",
  "observatory-midjourney-observatory",
  /* Explicit ai/provider generate, guard-actor tail:
     still ai. */
  "ai-generated-by-visitor",
  "midjourney-generated-by-visitor",
  "generated-by-midjourney-visitor",
  "generated-by-ai-visitor",
  "midjourneygeneratedbyvelmora",
  "fluxgeneratedbyguest",
];
/* Unknown-actor upload, bare unknown generate
   actor, ambiguous single unknown, guard/person/
   stock shapes: stock, never owner/ai-false. */
const STOCK_UNKNOWN = [
  "uploaded-by-visitor", "uploaded-by-guest",
  "uploaded-by-customer", "uploaded-by-client",
  "uploaded-by-staff", "uploaded-by-photographer",
  "uploaded-by-influencer", "uploaded-by-partner",
  "visitor-uploaded-photo",
  "uploaded-by-visitor-photo",
  "uploaded-by-visitor-observatory",
  "visitor-uploaded-observatory",
  "customer-uploaded-observatory",
  "uploaded-by-velmora", "velmora-uploaded-photo",
  "observatory-uploaded-photo",
  "guesthouse-uploaded-photo",
  "uploaded-observatory", "generated-observatory",
  "uploaded-velmora", "generated-velmora",
  "brand-observatory", "brand-velmora",
  "generated-by-visitor", "generated-by-guest",
  "generated-by-customer", "generated-by-staff",
  "generated-by-photographer", "generated-by-velmora",
  "visitor-generated-photo",
  "customer-generated-observatory",
  "user-generated-observatory",
  "hand-generated-observatory",
  "velmora-generated-observatory",
  "stock-generated-observatory-image",
  "stock-uploaded-observatory-photo",
  "uploaded-stock-observatory-photo",
  "not-uploaded-observatory-photo",
  "not-generated-observatory-image",
  "uploaded-jane-doe-photo", "ai-generated-jane-doe",
  "generated-jane-doe-image", "uploadedjanedoephoto",
  "generatedjanedoeimage", "owneruploadedjanedoe",
  "uploadedcustomerphoto", "uploadedstockphoto",
  "generatedcustomerimage", "uploadedbyvisitorphoto",
  "generatedbyvisitorimage", "owneruploadedbyvisitor",
  "midjourneyvisitor", "provider-observatory",
  "provider-photo", "observatory", "observatory-photo",
  "logo-uploaded-observatory",
  "uploaded-logo-observatory",
  "unknown-uploaded-observatory-photo",
  "ai-generated-by-jane-doe",
  "customer-uploaded-by-owner",
  "jane-doe-uploaded-by-owner",
  /* Loop39 B supersedes: unknown subject prefix
     before uploaded-by-owner is an unknown actor,
     stock; unknown+media subject above stays
     owner. */
  "observatory-uploaded-by-owner",
  "velmora-uploaded-by-owner",
  "uploaded-from-observatory",
  "generated-from-observatory", "reuploaded-observatory",
  "aurora borealis", "imagine dragons",
  "flux capacitor", "auroraborealis", "fluxcapacitor",
  "synthetic leather", "syntheticleather",
];
const JSON_KEYS = [
  "mediaSource", "sourceType", "providerName",
  "generatedBy", "origin",
] as const;

describe("unknown-scene compounds (loop37 B)", () => {
  it("owner unknown-scene compound in every field", () => {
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
      expect(mediaSourceFromAttribution(claim), claim)
        .toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
    }
    expect(mediaSourceLabel({ mediaSource: "owner" }))
      .toBe("Your photo");
  });

  it("brand unknown-scene compound in every field", () => {
    for (const claim of BRAND_UNKNOWN) {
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

  it("ai unknown-scene compound in every field", () => {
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
    expect(mediaSourceFromPersistedRecord({
      kind: "image", source: "owner-uploaded-observatory",
      provider: "midjourney-observatory" }))
      .toBe("ai");
  });

  it("unknown-actor/ambiguous unknown stays stock", () => {
    for (const claim of STOCK_UNKNOWN) {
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
      { kind: "image",
        source: "owner-uploaded-observatory" },
      { kind: "image", source: "unsplash" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image",
        source: "uploaded-observatory-photo" },
      { kind: "image", source: "midjourney-observatory" }]))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "unsplash" }],
      "owner-uploaded-observatory")).toEqual(stock);
    expect(mediaSourceFromRefs(
      [], "owner-uploaded-observatory"))
      .toEqual({ mediaSource: "none" });
    expect(mediaSourceFromRefs(
      [{ kind: "image",
        source: "owner-uploaded-observatory" }],
      "generated-by-ai-observatory"))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromPersistedRecord({
      id: "template-abc", kind: "image",
      source: "owner-uploaded-observatory" }))
      .toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "document",
      source: "owner-uploaded-observatory" }))
      .toBe("none");
    expect(mediaSourceFromRefs([]))
      .toEqual({ mediaSource: "none" });
  });

  it.each(SECTORS)("%s: caption never decides", (title) => {
    for (const caption of [
      `${title}\nowner-uploaded-observatory Your photo`,
      `${title}\nmidjourney-observatory AI image`,
      `${title}\nPhoto by Jane Doe`,
      JSON.stringify({ caption: title,
        developerRender: "owner-uploaded-observatory" }),
    ]) {
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "owner-uploaded-observatory" }] })
        .mediaSource, caption).toBe("owner");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          provider: "brand-asset-observatory" }] })
        .mediaSource, caption).toBe("brand");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "uploaded-by-visitor" }] }),
        caption).toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "generated-observatory-image" }] })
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

describe("SQL 0098 unknown-scene parity (loop37 B)", () => {
  const read = (rel: string) => readFileSync(
    new URL(`../../../${rel}`, import.meta.url), "utf8");
  const sql = read(
    "apps/api/migrations/0098_content_version_media_source_unknown_scene_compound_parity.sql");
  it("generated successor, exact attribution, prior byte-identical", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("loop37 Slice B");
    expect(sql).toContain("0066-0097 are left byte-identical");
    expect(sql).toContain(
      "0094 + 0095 + 0096 + 0097 + 0098");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("pg_temp.kairo_explicit_ai");
    expect(sql).toContain("pg_temp.kairo_explicit_upload");
    expect(sql).toContain("pg_temp.kairo_descriptive_ai");
    expect(sql).toContain(
      "pg_temp.kairo_descriptive_upload");
    expect(sql).toContain(
      "pg_temp.kairo_unknown_scene_word");
    expect(sql).toContain(
      "pg_temp.kairo_unknown_scene_glued_upload");
    expect(sql).toContain(
      "pg_temp.kairo_unknown_scene_glued_ai");
    expect(sql).toContain(
      "drop function pg_temp.kairo_unknown_scene_glued_ai");
    expect(sql).toContain(
      "drop function pg_temp.kairo_unknown_scene_glued_upload");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(250_000);
    const hash = (rel: string) => createHash("sha256")
      .update(read(rel)).digest("hex");
    expect(hash(
      "apps/api/migrations/0097_content_version_media_source_descriptive_compound_parity.sql"))
      .toBe(
        "4bfc13138dd878a929eb7780111b7210fbadbbeea4cf25e9c35098ac4f945bb8");
    expect(hash(
      "apps/api/migrations/0096_content_version_media_source_upload_compound_parity.sql"))
      .toBe(
        "25b7d9a17173ad23e686568592d54d0090b71ad7962d031bbae800f3a4cc2df4");
  });
  it("every unknown-scene token rides in generated SQL", () => {
    const tokens = new Set([
      ...DESCRIPTIVE_MEDIA_TOKENS,
      ...DESCRIPTIVE_GUARD_TOKENS,
      ...DESCRIPTIVE_AI_GUARD_EXEMPT_TOKENS,
      ...DESCRIPTIVE_AI_EXTRA_GUARD_TOKENS,
      ...DESCRIPTIVE_CREATION_VERB_TOKENS,
      ...DESCRIPTIVE_GLUED_EXCLUDE_TOKENS,
      ...UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS,
      ...UNKNOWN_SCENE_AI_ACTOR_TOKENS,
      ...UNKNOWN_SCENE_GUARD_ACTOR_TOKENS,
      ...UNKNOWN_SCENE_HUMAN_PREFIX_TOKENS,
      ...UNKNOWN_SCENE_NON_SCENE_TOKENS,
    ]);
    const latestSql = read(
      "apps/api/migrations/0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    for (const token of tokens)
      expect(latestSql, token).toContain(token);
    const gen = read("scripts/genai-media-source-sql.mjs");
    expect(gen).toContain(
      "0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    expect(gen).toContain("UNKNOWN_SCENE_UPLOAD_ACTOR_TOKENS");
    expect(gen).toContain("UNKNOWN_SCENE_GUARD_ACTOR_TOKENS");
    expect(gen).toContain("kairo_unknown_scene_glued_upload");
    expect(gen).toContain("kairo_unknown_scene_glued_ai");
    const start = read("scripts/start-api.mjs");
    expect(start).toContain(
      '"0098_content_version_media_source_unknown_scene_compound_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0102_content_version_media_source_unlisted_hyphen_actor_parity.sql"');
    expect(read("scripts/media-source-migration-guard.mjs"))
      .toContain("0067-0102");
  });
});
