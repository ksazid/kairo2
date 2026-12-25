/** Fixloop16 Slice B (QA 6dfffc7 B): migration 0079
 *  separator/synonym parity, legit version/vendor
 *  relief, refs-caption parity, preservation + guard
 *  attribution snapshot, approved list/range.
 *  0066-0078 byte-identical (0078 hash pinned).
 *  Builder static parity; PGlite full-range rerun is
 *  a builder probe, fresh independent re-QA still
 *  required. Local only, flag OFF, no deploy. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");
const sql = read(
  "../migrations/0079_content_version_media_source_genai_separator_parity.sql");

describe("migration 0079 separator parity shapes (6dfffc7 B)", () => {
  it("0066-0078 byte-identical (0078 hash pinned)", () => {
    const prev = read(
      "../migrations/0078_content_version_media_source_genai_labelled_parity.sql");
    expect(createHash("sha256").update(prev).digest("hex"))
      .toBe("89a53176b397fa54c28fe97173936439093f9090b55c13bf8a1020283fad9ed3");
    expect(sql).toContain("0066-0078 are left byte-identical");
  });

  it("label separators/synonyms + legit vendor tokens present", () => {
    for (const token of ["canon", "canoneos", "nikon", "sony",
      "fujifilm", "hasselblad", "leica", "gopro", "phaseone",
      "appleiphone", "captureone", "producedby", "renderedby",
      "photographyby", "imagecourtesy"]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("courtesy");
    expect(sql).toContain("photography|imagery");
    // Per-line bare/stock-tail evaluation: a common
    // caption line must not block a provider line, and
    // the stock label is case-insensitive while the
    // provider token stays case-sensitive.
    expect(sql).toContain("regexp_split_to_table(n.body, chr(10))");
    expect(sql).toContain("[Ss]ample [Ii]magery");
    expect(sql).toContain("capture one");
    expect(sql).toContain("canon eos");
    // Separator class carries — – - : | / ·
    expect(sql).toContain("[—–\\-:|/·•=~]");
    // Verb synonyms governing unknown provider.
    expect(sql).toContain(
      "(generated|created|made|rendered|produced|crafted|designed");
  });

  it("recursive JSON + preservation + snapshot + approved", () => {
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("media_source_attribution_snapshot");
    expect(sql).toContain("evidence_kind = 'resolved-ai'");
    expect(sql).toContain("no ai->owner ever on");
    expect(sql).toContain("0077 + 0078 + 0079");
    expect(sql).toContain("Hybrid flag OFF is a");
    const guard = read(
      "../../../scripts/media-source-migration-guard.mjs");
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
    expect(generator).toContain("PERSON_LABEL_LINE");
    expect(generator).toContain("LEGIT_VERSION_SUFFIX");
  });

  it("order: refs-caption parity, preservation before stock", () => {
    // Caption branch has no unknown/template class gate:
    // genuine stock/owner refs + AI caption resolves ai,
    // same verdict as caption alone; zero refs none first.
    expect(sql).toContain("when ((true");
    expect(sql).not.toContain(
      "when ((rc.has_unknown_image or rc.has_template or rc.has_none)");
    expect(sql.indexOf("when rc.ref_count = 0 then 'none'"))
      .toBeLessThan(sql.indexOf("when ((true"));
    expect(sql.indexOf("when p.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
  });
});
