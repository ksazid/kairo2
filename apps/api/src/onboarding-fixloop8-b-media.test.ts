/** Fixloop8 Slice B (QA ee2c703 Slice B FAIL): tenant-path
 *  confirmed website never certifies a rival photo as "Your
 *  photo" through template-media; migration 0071 successor
 *  parity for GenAI models/providers/captions + widen-first
 *  guard so pre-existing ai/none rows cannot fail 0066,
 *  additive + approved, 0066-0070 byte-identical. Builder
 *  PGlite probe in /tmp — fresh independent PGlite re-QA
 *  still required. Local only, builder tests — not QA
 *  sign-off. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  brandHostsFromFields, brandPhotoUrlsFromFields,
  isBrandDomainPhotoUrl,
} from "./template-media";

const websiteField = (value: string) => [{
  fieldKey: "identity.website", section: "identity",
  state: "confirmed", value,
}];

describe("tenant-path website never Your photo (ee2c703 B)", () => {
  it.each([
    ["https://unknownplatform.com/u/pearldental", "https://unknownplatform.com/u/rival/photo.jpg"],
    ["https://unknownplatform.com/biz/pearldental", "https://unknownplatform.com/biz/rival/photo.jpg"],
    ["https://somehost.example/business/pearldental", "https://somehost.example/business/rival/photo.jpg"],
    ["https://directory.example/listing/pearldental", "https://directory.example/listing/rival/photo.jpg"],
    ["https://marketplace.example/merchant/pearldental", "https://marketplace.example/merchant/rival/photo.jpg"],
    ["https://shopplatform.example/seller/pearldental", "https://shopplatform.example/seller/rival/photo.jpg"],
    ["https://unknownhost.example/~pearldental", "https://unknownhost.example/~rival/photo.jpg"],
    ["https://creators.example/creator/pearldental", "https://creators.example/creator/rival/photo.jpg"],
  ])("rival tenant photo rejected: %s", (website, rivalPhoto) => {
    const fields = websiteField(website);
    expect(brandHostsFromFields(fields as never), website).toEqual([]);
    expect(isBrandDomainPhotoUrl(rivalPhoto, fields as never), rivalPhoto)
      .toBe(false);
    expect(brandPhotoUrlsFromFields([
      ...fields,
      { fieldKey: "content.brand-photos", section: "content-strategy",
        state: "inferred", value: rivalPhoto },
    ] as never), rivalPhoto).toEqual([]);
  });
});

describe("migration 0071 + widen-first guard (ee2c703 B)", () => {
  const read = (name: string) => readFileSync(
    new URL(`../migrations/${name}`, import.meta.url), "utf8");
  const sha = (name: string) => createHash("sha256")
    .update(readFileSync(new URL(`../migrations/${name}`, import.meta.url)))
    .digest("hex");

  it("0066-0070 byte-identical", () => {
    expect(sha("0066_content_version_media_source.sql"))
      .toBe("f5b9c76c5b8ec04795afa5421ac12c7024f76b992264eabbdffe7094a10ee13e");
    expect(sha("0067_content_version_media_source_ai_none.sql"))
      .toBe("c170598b540470f62268eb2b7fadb30c7d9047c51a409ff41cf3018e5a32b033");
    expect(sha("0068_content_version_media_source_refs_authority.sql"))
      .toBe("50b8237e6050f0074ce4856edb43c46976e4d70d318d6fb02d20f50b1ae3728a");
    expect(sha("0069_content_version_media_source_genai.sql"))
      .toBe("bb1035cabe747d3f25b94055785c947255269e7f706ecc1e892a2d5823238107");
    expect(sha("0070_content_version_media_source_genai_variants.sql"))
      .toBe("b2e0d74be86e75e1a48ec78c803507c304db4527978ba62d38ea8139b0d0d84a");
  });

  it("0071 approved, additive, model/provider/caption parity, ai wins", () => {
    const start = readFileSync(
      new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain(
      '"0071_content_version_media_source_genai_models.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0071_content_version_media_source_genai_models.sql"');
    const sql = read("0071_content_version_media_source_genai_models.sql");
    expect(sql).toContain("0066 + 0067 + 0068 + 0069 +");
    expect(sql).toContain("add column if not exists media_source");
    expect(sql).toContain(
      "check (media_source is null\n    or media_source in ('owner', 'brand', 'stock', 'ai', 'none'))");
    for (const token of ["'gpt4o'", "'gptimage1'", "'gemini'",
      "'sdxl'", "'copilot'", "'grok'", "'synthetic'",
      "'machinegenerated'"]) {
      expect(sql, token).toContain(token);
    }
    // Provider authority precedes owner/stock source branches.
    expect(sql.indexOf("r.ref->>'provider'")).toBeGreaterThan(-1);
    expect(sql.indexOf("r.ref->>'provider'"))
      .toBeLessThan(sql.indexOf("then 'owner'"));
    // Caption via/using/by + model shapes, before none claim.
    expect(sql).toContain("(with|by|using|via|through)");
    expect(sql).toContain("gpt[- ]?4o");
    expect(sql).toContain("machine[- ]generated");
    expect(sql.indexOf("AI caption label")).toBeGreaterThan(-1);
    expect(sql.indexOf("AI caption label"))
      .toBeLessThan(sql.indexOf("when v.media_source = 'none'"));
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
    expect(sql).toContain("is distinct from r.new_source");
  });

  it("widen-first guard wired in every runner before 0066 body", () => {
    const guard = readFileSync(
      new URL("../../../scripts/media-source-migration-guard.mjs",
        import.meta.url), "utf8");
    expect(guard).toContain(
      '"0066_content_version_media_source.sql"');
    expect(guard).toContain("add column if not exists media_source");
    expect(guard).toContain(
      "drop constraint if exists content_versions_media_source_check");
    expect(guard).toContain(
      "media_source in ('owner', 'brand', 'stock', 'ai', 'none')");
    for (const runner of ["migrate-exact.mjs", "migrate-range.mjs",
      "migrate.mjs"]) {
      const body = readFileSync(
        new URL(`../../../scripts/${runner}`, import.meta.url), "utf8");
      expect(body, runner).toContain("widenMediaSourceBefore0066");
      // Guard runs after begin, before the migration body.
      expect(body.indexOf("widenMediaSourceBefore0066(client, filename)"),
        runner).toBeGreaterThan(body.indexOf('client.query("begin")'));
      expect(body.indexOf("widenMediaSourceBefore0066(client, filename)"),
        runner).toBeLessThan(body.indexOf("client.query(body)"));
    }
  });
});
