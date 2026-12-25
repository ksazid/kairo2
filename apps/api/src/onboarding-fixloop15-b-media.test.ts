/** Fixloop15 Slice B (QA 03b9af0 B): migration 0078
 *  labelled-provider parity, legit relief registry +
 *  class, spaced-AI stock tails, JSON recursive parity,
 *  preservation + guard attribution snapshot, approved
 *  list/range. Builder static parity; PGlite full-range
 *  rerun is a builder probe, fresh independent re-QA
 *  still required. Local only, flag OFF, no deploy. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");
const sql = read(
  "../migrations/0078_content_version_media_source_genai_labelled_parity.sql");

describe("migration 0078 labelled parity shapes (03b9af0 B)", () => {
  it("0066-0077 byte-identical (0077 hash pinned)", () => {
    const prev = read(
      "../migrations/0077_content_version_media_source_genai_recursive_parity.sql");
    expect(createHash("sha256").update(prev).digest("hex"))
      .toBe("37998a7832b196f114fe355f48a00f57cd416e249b93e957f07726a081bbc055");
    expect(sql).toContain("0066-0077 are left byte-identical");
  });

  it("labelled unknown + spaced-AI + model tokens present", () => {
    for (const token of ["stablevideodiffusion", "gen3alpha",
      "grokimagine", "domoai", "aipainted", "captureone",
      "dxophotolab", "darktable", "krita", "audacity",
      "obsstudio", "sharex", "pcloud", "protondrive",
      "synology"]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("stable video diffusion");
    expect(sql).toContain("capture one");
    expect(sql).toContain("image credit");
    expect(sql).toContain("a i (generated");
  });

  it("recursive JSON + preservation + snapshot + approved", () => {
    expect(sql).toContain("with recursive json_walk");
    expect(sql).toContain("pg_input_is_valid");
    expect(sql).toContain("media_source_ai_preservation");
    expect(sql).toContain("media_source_attribution_snapshot");
    expect(sql).toContain("evidence_kind = 'resolved-ai'");
    expect(sql).toContain("no ai->owner ever on");
    expect(sql).toContain("0076 + 0077 + 0078");
    expect(sql).toContain("Hybrid flag OFF is a");
    const guard = read(
      "../../../scripts/media-source-migration-guard.mjs");
    expect(guard).toContain("media_source_attribution_snapshot");
    const start = read("../../../scripts/start-api.mjs");
    expect(start).toContain(
      '"0078_content_version_media_source_genai_labelled_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0078_content_version_media_source_genai_labelled_parity.sql"');
    const generator = read(
      "../../../scripts/genai-media-source-sql.mjs");
    expect(generator).toContain(
      "0087_content_version_media_source_genai_default_deny_parity.sql");
    expect(generator).toContain("LEGIT_CLASS_LABEL_VARIANTS");
    expect(generator).toContain("PERSON_NAME_TOKENS");
  });

  it("order: preservation before stock, zero refs none", () => {
    expect(sql.indexOf("when p.content_version_id is not null"))
      .toBeLessThan(sql.indexOf("when rc.has_stock then 'stock'"));
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
  });
});
