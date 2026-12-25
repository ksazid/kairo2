/** Fixloop13 Slice B (QA 9270369 B): migration 0077
 *  generated single-source parity shapes — novel
 *  providers, unknown-provider default, Luma Ray
 *  versioned family, glued caption, Visual created
 *  using <versioned>, JSON caption keys, approved list.
 *  Builder static parity; PGlite full-range rerun is a
 *  builder probe, fresh independent re-QA still
 *  required. Local only, flag OFF, no deploy. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");
const sql = read(
  "../migrations/0077_content_version_media_source_genai_recursive_parity.sql");

describe("migration 0077 registry parity shapes (9270369 B)", () => {
  it("novel provider tokens + label variants present", () => {
    for (const token of ["novelai", "civitai", "openart",
      "photoroom", "kaiber", "descript", "pictory",
      "comfyui", "fooocus", "zimage", "opensora",
      "lumaray", "aicrafted"]) {
      expect(sql, token).toContain(`'${token}'`);
    }
    expect(sql).toContain("novel[- ]?ai");
    expect(sql).toContain("comfy[- ]?ui");
    expect(sql).toContain("luma(?: labs)? ray");
    // Family-word version suffix (Luma Ray 3).
    expect(sql).toContain("(?:ray|phoenix|labs?|gen|dream");
  });

  it("unknown provider field defaults ai, non-AI set exempt", () => {
    expect(sql).toContain("not in ('manual', 'googledrive'");
    expect(sql.indexOf("not in ('manual', 'googledrive'"))
      .toBeLessThan(sql.indexOf("then 'owner'"));
  });

  it("glued + media-head caption shapes present", () => {
    // MadeinSynthesia / VisualbyFotor glued shapes.
    expect(sql).toContain(
      "(made|created|generated|rendered|crafted|produced|designed)(with|by|using|via|through|in|on)");
    expect(sql).toContain(
      "(image|photo|artwork|visual|media|art|illustration|render|picture|graphic|avatar|video)(by|via|using)");
    // Visual created using <versioned provider>.
    expect(sql).toContain(
      "(image|photo|artwork|visual|media|art|illustration|render|picture|graphic|avatar|video) (made|created|generated|produced|designed|rendered|crafted|illustrated) (with|by|using|via|through|on|in)");
    // Provider+media-head glued (HeyGenavatar).
    expect(sql).toContain("avatar|video|edit|animation|clip");
  });

  it("JSON caption keys + deploy guard + approved list", () => {
    expect(sql).toContain(
      "'caption', 'copy', 'text', 'body', 'description'");
    expect(sql).toContain("0066-0076 are left byte-identical");
    expect(sql).toContain("0075 + 0076 + 0077");
    expect(sql).toContain("Hybrid flag OFF is a");
    const start = read("../../../scripts/start-api.mjs");
    expect(start).toContain(
      '"0077_content_version_media_source_genai_recursive_parity.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0077_content_version_media_source_genai_recursive_parity.sql"');
    const generator = read(
      "../../../scripts/genai-media-source-sql.mjs");
    expect(generator).toContain(
      "0087_content_version_media_source_genai_default_deny_parity.sql");
    expect(generator).toContain("NON_AI_PROVIDER_CANONICAL_TOKENS");
  });
});
