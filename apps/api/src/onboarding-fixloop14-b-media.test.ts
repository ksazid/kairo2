/** Fixloop14 Slice B (QA 5c718e5 B): migration 0077
 *  recursive JSON caption/attribution parity, novel
 *  providers (CapCut/Remini/InVideo/FaceApp/Prisma/
 *  Tavus), versioned/glued shapes, legit-provider
 *  relief, unknown-provider default, attribution
 *  preservation + rerun idempotency (no ai->owner),
 *  guard attribution snapshot, approved list/range.
 *  Builder static parity; PGlite full-range rerun is a
 *  builder probe, fresh independent re-QA still
 *  required. Local only, flag OFF, no deploy. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");
const sql = read(
  "../migrations/0077_content_version_media_source_genai_recursive_parity.sql");

describe("migration 0077 recursive parity shapes (5c718e5 B)", () => {
  it("novel provider tokens present", () => {
    for (const token of ["capcut", "remini", "invideo",
      "faceapp", "prisma", "tavus", "colossyan", "fliki",
      "veed", "facetune", "elevenlabs", "suno", "meshy",
      "cogvideox5b", "viduq2", "veo31fast", "sora2pro",
      "lumadreammachine", "klingelements"]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("dream[ \\t]+machine");
    expect(sql).toContain("elements");
  });

  it("recursive JSON walk + key lists", () => {
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    expect(sql).toContain("'caption', 'copy', 'text', 'body'");
    expect(sql).toContain("'attribution', 'mediaattribution'");
    expect(sql).toContain("json_attribution");
    expect(sql).toContain("in_caption");
    expect(sql).toContain("in_attribution");
  });

  it("preservation + guard snapshot + approved list", () => {
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("evidence_kind = 'resolved-ai'");
    expect(sql).toContain("evidence_kind = 'attribution'");
    expect(sql).toContain("no ai->owner ever on");
    expect(sql).toContain("0066-0076 are left byte-identical");
    expect(sql).toContain("0075 + 0076 + 0077");
    expect(sql).toContain("Hybrid flag OFF is a");
    const guard = read(
      "../../../scripts/media-source-migration-guard.mjs");
    expect(guard).toContain("media_source_ai_preservation");
    expect(guard).toContain("'attribution'");
    expect(guard).toContain("information_schema.columns");
    const start = read("../../../scripts/start-api.mjs");
    expect(start).toContain(
      '"0077_content_version_media_source_genai_recursive_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0077_content_version_media_source_genai_recursive_parity.sql"');
    const generator = read(
      "../../../scripts/genai-media-source-sql.mjs");
    expect(generator).toContain(
      "0087_content_version_media_source_genai_default_deny_parity.sql");
    expect(generator).toContain("CAPTION_JSON_KEY_TOKENS");
    expect(generator).toContain("ATTRIBUTION_JSON_KEY_TOKENS");
    expect(generator).toContain("LEGIT_PROVIDER_LABEL_VARIANTS");
  });

  it("legit relief + unknown default shapes present", () => {
    expect(sql).toContain("google photos");
    expect(sql).toContain("photoshop");
    expect(sql).toContain("generative (fill|expand|remove");
    expect(sql.indexOf("when p.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
  });
});
