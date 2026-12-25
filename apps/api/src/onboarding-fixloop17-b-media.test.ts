/** Fixloop17 Slice B (QA bb66961 B): migration 0087
 *  label-class parity, legit camera/storage/person
 *  relief, JSON visual_caption/attribution_line/nested,
 *  bare pre-existing ai preservation, approved
 *  list/range. 0066-0079 byte-identical (0079 hash
 *  pinned). Builder static parity; PGlite full-range
 *  rerun is a builder probe, fresh independent re-QA
 *  still required. Local only, flag OFF, no deploy. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");
const sql = read(
  "../migrations/0087_content_version_media_source_genai_default_deny_parity.sql");

describe("migration 0087 label-class parity shapes (bb66961 B)", () => {
  it("0066-0079 byte-identical (0079 hash pinned)", () => {
    const prev = read(
      "../migrations/0079_content_version_media_source_genai_separator_parity.sql");
    expect(createHash("sha256").update(prev).digest("hex"))
      .toBe("1ed968a7b0c1c1d782ede0cfda9a05ff3b56b2ce09e185877fa335d66ad12543");
    expect(sql).toContain("0066-0086 are left byte-identical");
  });

  it("separator/synonym/disclosure/legit/person/JSON shapes", () => {
    // General punctuation separator class, not a fixed list.
    expect(sql).toContain("[^a-zA-Z0-9 \\t\\n]+");
    expect(sql).toContain("attributed");
    expect(sql).toContain("provided|supplied|sourced");
    expect(sql).toContain("shot|photographed|captured");
    expect(sql).toContain("ai|genai|generated|synthetic|machine");
    expect(sql).toContain("visualcaption");
    expect(sql).toContain("attributionline");
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    for (const token of ["leica", "fujifilm", "gopro", "nikon",
      "sony", "dji", "panasonic", "ricoh", "sigma", "olympus",
      "pcloud", "synology"]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    // Person surname morphology + legit model tail words.
    expect(sql).toContain("ova|eva|ina");
    expect(sql).toContain("hero");
    expect(sql).toContain("alpha");
  });

  it("bare-ai preservation + guard + approved range", () => {
    expect(sql).toContain("media_source_bare_ai_snapshot");
    expect(sql).toContain("bare-ai preservation");
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("media_source_attribution_snapshot");
    expect(sql).toContain("0077 + 0078 + 0079 + 0080 + 0081 + 0082 + 0083 + 0084");
    expect(sql).toContain("Hybrid flag OFF is a");
    const guard = read(
      "../../../scripts/media-source-migration-guard.mjs");
    expect(guard).toContain("media_source_bare_ai_snapshot");
    expect(guard).toContain("media_source_attribution_snapshot");
    const start = read("../../../scripts/start-api.mjs");
    expect(start).toContain(
      '"0087_content_version_media_source_genai_default_deny_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0087_content_version_media_source_genai_default_deny_parity.sql"');
    const generator = read(
      "../../../scripts/genai-media-source-sql.mjs");
    expect(generator).toContain(
      "0087_content_version_media_source_genai_default_deny_parity.sql");
    expect(generator).toContain("LABEL_CREDIT_HEAD_SQL");
    expect(generator).toContain("AI_DISCLOSURE_SQL");
    expect(generator).toContain("PERSON_NAME_SQL");
    expect(generator).toContain("LEGIT_VERSION_SUFFIX");
  });

  it("order: zero refs none, preservation before stock", () => {
    expect(sql).toContain("when ((true");
    expect(sql.indexOf("when rc.ref_count = 0 then 'none'"))
      .toBeLessThan(sql.indexOf("when ((true"));
    expect(sql.indexOf(
      "when p.content_version_id is not null or s.content_version_id is not null or b.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
  });
});
