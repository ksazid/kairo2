/** Fixloop42 Slice B (builder): any UNLISTED
 *  hyphenated role/actor compound in actor
 *  position beside upload/replace/swap/brand-
 *  asset/generated-by is stock Sample imagery
 *  · Licensed stock exact, never owner/brand/
 *  ai (wellness-barber, property-negotiator,
 *  department-head, senior-optometrist,
 *  duty-midwife, ward-matron, valet-parker,
 *  key-holder, zorvane-velmora; subject,
 *  by/with/from/via/through/using tail, brand
 *  infix, glued/camel/spaced/label, source,
 *  provider, claimed field and JSON ref keys/
 *  objects), while explicit owner/brand/ai
 *  upload/replace/generate, all-known
 *  descriptive scene compounds (family-room,
 *  treatment-room, front-desk, sea-view-room,
 *  food-beverage, house-keeping, customer-
 *  service/social-media-ai-generated) and
 *  scene/guard position (owner-uploaded-
 *  <compound> owner, uploaded-<compound>-photo
 *  owner, brand-asset-<compound> brand, ai/
 *  provider-generated-by-<compound> ai,
 *  generated-by-ai-<compound> ai) keep class,
 *  caption never decides. SQL 0102 generated
 *  successor, 0066-0101 byte-identical.
 *  Local only, hybrid flag OFF, builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  UNLISTED_HYPHEN_ACTOR_EXPLICIT_TOKENS,
  UNLISTED_HYPHEN_ACTOR_PREP_TOKENS,
  UNLISTED_HYPHEN_ACTOR_SIGNAL_TOKENS,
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
const OWNER = [
  "owner-uploaded-photo", "uploaded-observatory-photo",
  "owner-uploaded-wellness-barber",
  "uploaded-wellness-barber-photo",
  "owner-uploaded-zorvane-velmora",
  "family-room-uploaded-by-owner",
  "uploaded-by-family-room",
  "treatment-room-uploaded-photo",
  "front-desk-uploaded-by-owner",
  "uploaded-by-front-desk",
  "house-keeping-uploaded-by-owner",
  "sea-view-room-uploaded-by-owner",
  "uploaded-by-owner-wellness-barber",
  "clinic-uploaded-photo", "uploaded-by-clinic",
  "owner-replaced-photo", "replaced-by-owner",
  "Source: owner-uploaded-photo",
  "provider: owner-replaced-photo",
];
const BRAND = [
  "brand-asset-photo", "brand-asset-wellness-barber",
  "brand-asset-zorvane-velmora",
  "family-room-brand-asset",
  "brand-asset-by-family-room",
  "brand-family-room-asset",
  "food-beverage-brand-asset",
  "brand-uploaded-photo",
];
const AI = [
  "ai-generated-observatory",
  "ai-generated-by-wellness-barber",
  "midjourney-generated-by-wellness-barber",
  "generated-by-ai-wellness-barber",
  "ai-wellness-barber-generated-photo",
  "ai-generated-wellness-barber",
  "generated-wellness-barber-image",
  "family-room-generated-by-ai",
  "customer-service-ai-generated-photo",
  "social-media-ai-generated-photo",
  "ai-generated-by-front-desk-manager",
  "generated-by-ai",
];
const STOCK = [
  /* Unlisted compounds, subject position. */
  "wellness-barber-uploaded-photo",
  "duty-midwife-replaced-image",
  "senior-optometrist-generated-photo",
  "property-negotiator-uploaded",
  "ward-matron-uploaded-by-owner",
  "valet-parker-swapped-with-owner",
  "department-head-generated-by-ai",
  "key-holder-uploaded-by-brand",
  "zorvane-velmora-uploaded-by-owner",
  "senior-wellness-barber-uploaded-by-owner",
  /* Prep actor tail beside explicit words. */
  "uploaded-by-wellness-barber",
  "owner-uploaded-by-wellness-barber",
  "owner-replaced-by-ward-matron",
  "ai-replaced-by-duty-midwife",
  "owner-swapped-with-valet-parker",
  "uploaded-from-wellness-barber",
  "uploaded-via-senior-optometrist",
  "brand-asset-from-wellness-barber",
  "generated-by-wellness-barber",
  "generated-from-wellness-barber",
  "ai-uploaded-by-wellness-barber",
  "ai-created-by-wellness-barber",
  /* Brand-asset actor positions. */
  "wellness-barber-brand-asset",
  "brand-asset-by-wellness-barber",
  "brand-wellness-barber-asset",
  "brand-key-holder-asset",
  "wellness-barber-brand-photo",
  "brand-photo-by-wellness-barber",
  /* Generated-by / ai-adjacent subject. */
  "wellness-barber-generated-by-ai",
  "zorvane-velmora-generated-by-ai",
  "wellness-barber-ai-generated-photo",
  "senior-optometrist-ai-generated-photo",
  "wellness-barber-created-by-ai",
  "wellness-barber-generated-by-midjourney",
  "wellness-barber-midjourney-generated-photo",
  "wellness-barber-owner-uploaded-photo",
  "wellness-barber-replacement-by-owner",
  "wellness-barber-swap-by-owner",
  /* Glued / camel / spaced / label parity. */
  "wellnessbarbergeneratedbyai",
  "wellnessbarbercreatedbyai",
  "zorvanevelmorageneratedbyai",
  "wellnessbarberuploadedbyowner",
  "owneruploadedbywellnessbarber",
  "wellnessbarberbrandasset",
  "brandassetbywellnessbarber",
  "wellnessBarberGeneratedByAi",
  "wellness barber generated by ai",
  "Source: wellness-barber-generated-by-ai",
  "provider: wellness-barber-uploaded-by-owner",
  "mediaSource: duty-midwife-replaced-by-owner",
];
const JSON_KEYS = [
  "mediaSource", "sourceType", "providerName",
  "generatedBy", "origin",
] as const;

describe("unlisted hyphen actor (loop42 B)", () => {
  it("explicit owner scene preserved", () => {
    for (const claim of OWNER) {
      expect(explicitUploadClass(claim), claim)
        .toBe("owner");
      expect(isExplicitUploadValue(claim), claim)
        .toBe(true);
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
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { name: claim } }),
          `${key}={name:${claim}}`).toBe("owner");
      }
    }
    expect(mediaSourceLabel({ mediaSource: "owner" }))
      .toBe("Your photo");
  });

  it("explicit brand scene preserved", () => {
    for (const claim of BRAND) {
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
    }
    expect(mediaSourceLabel({ mediaSource: "brand" }))
      .toBe("Your photo");
  });

  it("explicit ai/provider guard tail preserved", () => {
    for (const claim of AI) {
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
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: claim }),
          `${key}=${claim}`).toBe("ai");
      }
    }
    expect(mediaSourceLabel({ mediaSource: "ai" }))
      .toBe("AI image");
  });

  it("unlisted hyphen actor stays stock everywhere", () => {
    for (const claim of STOCK) {
      expect(explicitUploadClass(claim), claim)
        .toBeUndefined();
      expect(isExplicitAiValue(claim), claim)
        .toBe(false);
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
      for (const key of JSON_KEYS) {
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: claim }),
          `${key}=${claim}`).toBe("stock");
        expect(mediaSourceFromPersistedRecord(
          { kind: "image", [key]: { type: claim } }),
          `${key}={type:${claim}}`).toBe("stock");
      }
      expect(mediaSourceFromAttribution(claim), claim)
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
      { kind: "image", source: "owner-uploaded-photo" },
      { kind: "image",
        source: "wellness-barber-uploaded-by-owner" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image", source: "owner-uploaded-photo" },
      { kind: "image",
        source: "ai-generated-by-wellness-barber" }]))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "unsplash" }],
      "owner-uploaded-photo")).toEqual(stock);
    expect(mediaSourceFromRefs(
      [], "wellness-barber-generated-by-ai"))
      .toEqual({ mediaSource: "none" });
    expect(mediaSourceFromPersistedRecord({
      id: "template-abc", kind: "image",
      source: "owner-uploaded-photo" }))
      .toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "document",
      source: "wellness-barber-uploaded-by-owner" }))
      .toBe("none");
  });

  it.each(SECTORS)("%s: caption never decides", (title) => {
    for (const caption of [
      `${title}\nwellness-barber-uploaded-by-owner Your photo`,
      `${title}\ndepartment-head-generated-by-ai AI image`,
      JSON.stringify({ caption: title,
        developerRender: "duty-midwife-replaced-image" }),
    ]) {
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "owner-uploaded-photo" }] })
        .mediaSource, caption).toBe("owner");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "wellness-barber-uploaded-by-owner" }] }),
        caption).toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "ai-generated-by-wellness-barber" }] })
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

describe("SQL 0102 unlisted hyphen actor parity (loop42 B)", () => {
  const read = (rel: string) => readFileSync(
    new URL(`../../../${rel}`, import.meta.url), "utf8");
  const sql = read(
    "apps/api/migrations/0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
  it("generated successor, exact attribution, prior byte-identical", () => {
    expect(sql).toContain("GENERATED by");
    expect(sql).toContain("loop42 Slice B");
    expect(sql).toContain("0066-0101 are left byte-identical");
    expect(sql).toContain(
      "0096 + 0097 + 0098 + 0099 + 0100 + 0101 + 0102");
    expect(sql).toContain("Hybrid flag OFF is a separate");
    expect(sql).toContain("pg_temp.kairo_explicit_ai");
    expect(sql).toContain("pg_temp.kairo_explicit_upload");
    expect(sql).toContain(
      "pg_temp.kairo_unlisted_hyphen_actor_stock");
    expect(sql).toContain(
      "pg_temp.kairo_unlisted_actor_compound");
    expect(sql).toContain(
      "drop function pg_temp.kairo_unlisted_hyphen_actor_stock");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(550_000);
    const hash = (rel: string) => createHash("sha256")
      .update(read(rel)).digest("hex");
    expect(hash(
      "apps/api/migrations/0101_content_version_media_source_hyphen_role_actor_parity.sql"))
      .toBe(
        "dc673056a78efb05b127b0e461405f71fddec37eb410a2295ac960dd2dd8862b");
    expect(hash(
      "apps/api/migrations/0100_content_version_media_source_unknown_actor_replace_parity.sql"))
      .toBe(
        "377ddbfd762e158752cb06770c08039b647cd96692e3f5ed7a85f369be8be035");
  });
  it("every unlisted-actor token rides in generated SQL", () => {
    for (const token of [
      ...UNLISTED_HYPHEN_ACTOR_SIGNAL_TOKENS,
      ...UNLISTED_HYPHEN_ACTOR_PREP_TOKENS,
      ...UNLISTED_HYPHEN_ACTOR_EXPLICIT_TOKENS,
    ]) expect(sql, token).toContain(token);
    const gen = read("scripts/genai-media-source-sql.mjs");
    expect(gen).toContain(
      "0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    expect(gen).toContain("UNLISTED_HYPHEN_ACTOR_SIGNAL_TOKENS");
    expect(gen).toContain("kairo_unlisted_hyphen_actor_stock");
    const start = read("scripts/start-api.mjs");
    expect(start).toContain(
      '"0102_content_version_media_source_unlisted_hyphen_actor_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0102_content_version_media_source_unlisted_hyphen_actor_parity.sql"');
    expect(read("scripts/media-source-migration-guard.mjs"))
      .toContain("0067-0102");
  });
});
