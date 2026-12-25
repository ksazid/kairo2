/** Fixloop10 Slice B (QA 75a6f1d Slice B FAIL): migration
 *  0073 successor parity for Higgsfield/Wan/Kandinsky/Meta
 *  Imagine/Seedance/PixVerse/Vidu/CogVideoX/Mochi/LTX/
 *  SkyReels/ERNIE/Aurora/SD3 Medium + unknown-provider
 *  generated/rendered/created-by + digitally rendered
 *  source/provider/caption, additive + approved,
 *  0066-0072 byte-identical. Builder PGlite probe in /tmp —
 *  fresh independent PGlite re-QA still required. Local
 *  only, builder tests — not QA sign-off, flag OFF. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("migration 0073 successor (75a6f1d B)", () => {
  const read = (name: string) => readFileSync(
    new URL(`../migrations/${name}`, import.meta.url), "utf8");
  const sha = (name: string) => createHash("sha256")
    .update(readFileSync(new URL(`../migrations/${name}`, import.meta.url)))
    .digest("hex");

  it("0066-0072 byte-identical", () => {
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
    expect(sha("0071_content_version_media_source_genai_models.sql"))
      .toBe("501fedfa5d4397030e0bc8874856a1545b579e49baf7358ae51da66d1002e572");
    expect(sha("0072_content_version_media_source_genai_providers.sql"))
      .toBe("2c95e61164dcbd3be1e4cf07fb11b13a7ff9e01edfbf72adad98c78dc85a91c4");
  });

  it("0073 approved, additive, provider/caption parity, ai wins", () => {
    const start = readFileSync(
      new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain(
      '"0073_content_version_media_source_genai_unknown_providers.sql"');
    expect(start).toContain(
      '"0066_content_version_media_source.sql..0073_content_version_media_source_genai_unknown_providers.sql"');
    const sql = read(
      "0073_content_version_media_source_genai_unknown_providers.sql");
    expect(sql).toContain("0066 + 0067 + 0068 + 0069 +");
    expect(sql).toContain("0070 + 0071 + 0072 + 0073 TOGETHER");
    expect(sql).toContain("add column if not exists media_source");
    expect(sql).toContain(
      "check (media_source is null\n    or media_source in ('owner', 'brand', 'stock', 'ai', 'none'))");
    for (const token of ["'higgsfield'", "'wan'", "'kandinsky'",
      "'metaimagine'", "'seedance'", "'pixverse'", "'vidu'",
      "'cogvideox'", "'mochi'", "'ltx'", "'skyreels'", "'ernie'",
      "'aurora'", "'sd3medium'", "'digitallyrendered'",
      "'rendereddigitally'"]) {
      expect(sql, token).toContain(token);
    }
    // Structural unknown provider in SQL canonical + caption.
    expect(sql).toContain("^(generated|rendered|created)(with|by|using|via|through|on|in)[a-z0-9]");
    expect(sql).toContain("(generated|rendered|created) (with|by|using|via|through|on|in)");
    expect(sql).toContain("provider[ \\t]*[:\\-][ \\t]*[a-z]");
    // Provider authority precedes owner/stock source branches.
    expect(sql.indexOf("r.ref->>'provider'")).toBeGreaterThan(-1);
    expect(sql.indexOf("r.ref->>'provider'"))
      .toBeLessThan(sql.indexOf("then 'owner'"));
    // Caption parity before the none claim; zero refs none.
    expect(sql.indexOf("AI caption label")).toBeGreaterThan(-1);
    expect(sql.indexOf("AI caption label"))
      .toBeLessThan(sql.indexOf("when v.media_source = 'none'"));
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
    expect(sql).toContain("is distinct from r.new_source");
  });
});
