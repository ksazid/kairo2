/** Fixloop39 Slice B (builder): unknown named/role
 *  actor replace/upload is stock, never owner/
 *  brand/ai, even beside an explicit owner/brand/
 *  ai word (replaced/uploaded-by-<unknown>,
 *  <unknown>-replaced/uploaded/replacement, swap
 *  by/with <unknown>, owner/brand/ai-replaced-by-
 *  <unknown>, <unknown>-brand-asset, role actors
 *  in actor position, glued/camel/spaced/label,
 *  in source, provider, claimed field and JSON
 *  ref keys/objects), while a pure explicit
 *  owner/brand/ai replace/upload, a descriptive
 *  scene prefix/tail and an explicit ai/provider
 *  generate guard tail keep their class, stock
 *  attribution exactly Licensed stock, caption
 *  never decides. SQL 0102 generated successor,
 *  0066-0101 byte-identical. Local only, hybrid
 *  flag OFF, builder not QA. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  UNKNOWN_ACTOR_ROLE_TOKENS,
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
  "owner-replaced-photo", "replaced-by-owner",
  "owner-replacement-image", "replace-with-owner-photo",
  "owner-swapped-photo", "swapped-by-owner",
  "user-replaced-photo", "admin-uploaded-photo",
  "operator-replaced-photo", "replaced-by-operator",
  "owner-uploaded-photo", "uploaded-by-owner",
  "owner-replaced-observatory",
  "replaced-by-owner-observatory",
  "replaced-observatory-by-owner",
  "owner-observatory-replaced-photo",
  "uploaded-observatory-photo",
  "owner-uploaded-observatory",
  "uploaded-by-owner-observatory",
  "observatory-photo-uploaded-by-owner",
  "clinic-uploaded-photo", "clinic-replaced-by-owner",
  "uploaded-by-clinic", "owner-replaced-by-clinic",
  "treatment-room-uploaded-by-owner",
  "uploaded-concierge-photo", "owner-uploaded-concierge",
  "uploaded-by-owner-concierge",
  "uploaded-family-photo", "owner-uploaded-family",
  "family-room-uploaded-photo",
  "master-suite-uploaded-photo",
  "uploaded-by-family-room",
  "ownerReplacedPhoto", "ownerreplacedphoto",
  "replacedbyowner", "sourceownerreplacedphoto",
  "owner replacement image", "replaced by owner",
  "Source: owner-replaced-photo",
  "provider: owner-replaced-photo",
  "uploaded-by-phone", "phone-uploaded-observatory",
];
const BRAND = [
  "brand-replaced-photo", "replaced-by-brand",
  "brand-replacement-image", "business-replaced-photo",
  "brand-uploaded-photo", "brand-asset-photo",
  "brand-asset-observatory", "brand-asset-concierge",
  "brand-asset-family", "clinic-brand-asset",
  "brand-replaced-by-owner", "owner-replaced-by-brand",
  "brandReplacedPhoto", "brandreplacedphoto",
  "brandassetobservatory",
];
const AI = [
  "ai-replaced-photo", "replaced-by-ai",
  "ai-replacement-image", "provider-replaced-photo",
  "replaced-by-provider", "provider-created-photo",
  "created-by-provider", "midjourney-replaced-photo",
  "owner-replaced-by-ai", "brand-replaced-by-provider",
  "ai-generated-photo", "generated-by-provider",
  /* Explicit ai/provider generate guard tail. */
  "ai-generated-by-zorvane",
  "midjourney-generated-by-zorvane",
  "ai-generated-by-concierge",
  "generated-by-ai-observatory",
  "ai-generated-observatory",
  "model-generated-photo", "generated-by-model",
  "aiReplacedPhoto", "aireplacedphoto",
  "xai-replaced-photo", "xaireplacedphoto",
  "replacedbyai", "aigeneratedbyzorvane",
];
const STOCK = [
  /* Pure unknown named actor, every position. */
  "replaced-by-zorvane", "zorvane-replaced-photo",
  "uploaded-by-zorvane", "zorvane-uploaded-photo",
  "zorvane-replacement-photo", "replacement-by-zorvane",
  "swapped-by-zorvane", "zorvane-swapped-photo",
  "swap-by-zorvane", "swap-with-zorvane-photo",
  "replace-with-zorvane-photo", "zorvane-upload-photo",
  "upload-by-zorvane", "zorvane-replacement",
  "replaced-by-qintara", "qintara-uploaded-photo",
  "uploaded-by-brunella", "brunella-replaced-photo",
  "replaced-by-jane-doe", "jane-doe-uploaded-by-owner",
  /* Unknown actor beside explicit owner/brand/ai. */
  "owner-replaced-by-zorvane",
  "zorvane-replaced-by-owner",
  "brand-replaced-by-zorvane",
  "zorvane-replaced-by-brand",
  "ai-replaced-by-zorvane", "zorvane-replaced-by-ai",
  "provider-replaced-by-zorvane",
  "zorvane-replaced-by-provider",
  "midjourney-replaced-by-zorvane",
  "owner-uploaded-by-zorvane",
  "zorvane-uploaded-by-owner",
  "brand-uploaded-by-zorvane",
  "ai-uploaded-by-zorvane",
  "owner-swapped-by-zorvane", "owner-swap-by-zorvane",
  "owner-replacement-by-zorvane",
  "replacement-by-zorvane-owner",
  "replaced-by-zorvane-owner",
  "zorvane-owner-replaced-photo",
  "zorvane-brand-asset", "zorvane-brand-photo",
  "brand-asset-by-zorvane",
  "provider-created-by-zorvane",
  "zorvane-created-by-provider",
  "generated-by-zorvane", "zorvane-generated-photo",
  "generated-by-zorvane-ai",
  "observatory-uploaded-by-owner",
  "velmora-uploaded-by-owner",
  "observatory-replaced-by-owner",
  /* Role actor in actor position. */
  "uploaded-by-concierge", "concierge-uploaded-photo",
  "replaced-by-concierge", "concierge-replaced-photo",
  "owner-replaced-by-concierge",
  "concierge-uploaded-by-owner",
  "concierge-brand-asset", "generated-by-concierge",
  "concierge-generated-photo",
  "uploaded-by-stylist", "stylist-generated-photo",
  "generated-by-editor", "editor-uploaded-photo",
  "uploaded-by-family", "family-uploaded-photo",
  "family-replaced-by-owner", "uploaded-by-master",
  "master-uploaded-photo", "king-uploaded-photo",
  "queen-replaced-photo", "executive-uploaded-photo",
  "uploaded-by-receptionist",
  "receptionist-replaced-photo",
  "barista-uploaded-photo", "landlord-replaced-photo",
  "broker-uploaded-by-owner", "neighbour-uploaded-photo",
  "uploaded-by-neighbour", "friend-replaced-photo",
  "model-replaced-photo", "replaced-by-model",
  "model-brand-asset", "owner-replaced-by-model",
  "director-replaced-photo", "replaced-by-director",
  "accountant-uploaded-photo",
  /* Glued / camel / spaced / label. */
  "replacedbyzorvane", "zorvanereplacedphoto",
  "uploadedbyzorvane", "zorvaneuploadedphoto",
  "zorvanereplacementphoto", "swappedbyzorvane",
  "ownerreplacedbyzorvane", "zorvanereplacedbyowner",
  "aireplacedbyzorvane", "aiuploadedbyzorvane",
  "owneruploadedbyconcierge",
  "conciergeuploadedphoto", "uploadedbyconcierge",
  "conciergebrandasset", "generatedbyconcierge",
  "familyuploadedphoto", "neighbourreplacedphoto",
  "harbourreplacedphoto", "labourreplacedphoto",
  "colourreplacedphoto", "aishareplacedphoto",
  "replacedbyaisha",
  "ownerxreplacedphoto", "replacedbyownerx",
  "endeavourreplacedphoto",
  "replacedByZorvane", "zorvaneReplacedPhoto",
  "uploadedByZorvane", "ownerReplacedByZorvane",
  "conciergeUploadedPhoto",
  "replaced by zorvane", "zorvane replaced photo",
  "uploaded by zorvane", "swap by zorvane",
  "owner replaced by zorvane",
  "Source: replaced-by-zorvane",
  "Source: owner-replaced-by-zorvane",
  "provider: zorvane-uploaded-photo",
  "mediaSource: ai-replaced-by-zorvane",
  "unsplash", "replaced-photo",
];
const JSON_KEYS = [
  "mediaSource", "sourceType", "providerName",
  "generatedBy", "origin",
] as const;

describe("unknown actor replace/upload (loop39 B)", () => {
  it("explicit owner replace/upload preserved", () => {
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

  it("explicit brand replace/asset preserved", () => {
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

  it("explicit ai/provider replace/generate preserved", () => {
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

  it("unknown named/role actor stays stock everywhere", () => {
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
      { kind: "image", source: "owner-replaced-photo" },
      { kind: "image",
        source: "owner-replaced-by-zorvane" }]))
      .toEqual(stock);
    expect(mediaSourceFromRefs([
      { kind: "image", source: "owner-replaced-photo" },
      { kind: "image", source: "ai-replaced-photo" }]))
      .toEqual({ mediaSource: "ai" });
    expect(mediaSourceFromRefs(
      [{ kind: "image", source: "unsplash" }],
      "owner-replaced-photo")).toEqual(stock);
    expect(mediaSourceFromRefs(
      [], "owner-replaced-by-zorvane"))
      .toEqual({ mediaSource: "none" });
    expect(mediaSourceFromPersistedRecord({
      id: "template-abc", kind: "image",
      source: "owner-replaced-photo" }))
      .toBe("stock");
    expect(mediaSourceFromPersistedRecord({
      kind: "document",
      source: "owner-replaced-by-zorvane" }))
      .toBe("none");
  });

  it.each(SECTORS)("%s: caption never decides", (title) => {
    for (const caption of [
      `${title}\nowner-replaced-by-zorvane Your photo`,
      `${title}\nconcierge-uploaded-photo AI image`,
      JSON.stringify({ caption: title,
        developerRender: "zorvane-replaced-photo" }),
    ]) {
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "owner-replaced-photo" }] })
        .mediaSource, caption).toBe("owner");
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image",
          source: "owner-replaced-by-zorvane" }] }),
        caption).toEqual({ mediaSource: "stock",
          mediaAttribution: "Licensed stock" });
      expect(resolveMediaSource({ caption, refs: [
        { kind: "image", source: "ai-replaced-photo" }] })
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

describe("SQL 0102 unknown-actor parity (loop39 B)", () => {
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
      "pg_temp.kairo_unknown_actor_stock");
    expect(sql).toContain(
      "pg_temp.kairo_unknown_actor_glued");
    expect(sql).toContain(
      "drop function pg_temp.kairo_unknown_actor_stock");
    expect(sql).toContain("then 'Licensed stock'");
    expect(sql).not.toContain("Licensed stock ·");
    expect(sql).not.toContain("content ~");
    expect(sql.length).toBeLessThan(550_000);
    const hash = (rel: string) => createHash("sha256")
      .update(read(rel)).digest("hex");
    expect(hash(
      "apps/api/migrations/0099_content_version_media_source_third_party_replace_parity.sql"))
      .toBe(
        "f7180efb2e0dec5a8c86dda997eb59531742cb7046cc9392e3b941352a48e410");
    expect(hash(
      "apps/api/migrations/0098_content_version_media_source_unknown_scene_compound_parity.sql"))
      .toBe(
        "0877a06470057dec7e3a866fb1be141a1d4be869ebb5f706793e5460028b8e13");
  });
  it("every role token rides in generated SQL", () => {
    for (const token of UNKNOWN_ACTOR_ROLE_TOKENS)
      expect(sql, token).toContain(token);
    const gen = read("scripts/genai-media-source-sql.mjs");
    expect(gen).toContain(
      "0102_content_version_media_source_unlisted_hyphen_actor_parity.sql");
    expect(gen).toContain("UNKNOWN_ACTOR_ROLE_TOKENS");
    expect(gen).toContain("kairo_unknown_actor_stock");
    const start = read("scripts/start-api.mjs");
    expect(start).toContain(
      '"0102_content_version_media_source_unlisted_hyphen_actor_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0102_content_version_media_source_unlisted_hyphen_actor_parity.sql"');
    expect(read("scripts/media-source-migration-guard.mjs"))
      .toContain("0067-0102");
  });
});
