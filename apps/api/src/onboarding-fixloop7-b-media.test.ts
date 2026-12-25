/** Fixloop7 Slice B (QA de6323e Slice B FAIL): shared-platform
 *  confirmed website (mastodon/bsky/threads/g.page/business.site/
 *  stan/gumroad/zomato/glovo/dropbox/imgur/r2/b-cdn + unknown
 *  tenant shapes) never certifies a rival photo as "Your photo"
 *  through template-media; migration 0070 successor parity for
 *  GenAI variants/providers/captions, additive + approved,
 *  0066-0069 byte-identical. Builder ran 0066-0070 + rerun in
 *  /tmp PGlite — fresh independent PGlite re-QA still required.
 *  Local only, builder tests — not QA sign-off. */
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

describe("shared-platform website never Your photo (de6323e B)", () => {
  it.each([
    ["https://mastodon.social/@pearldental", "https://mastodon.social/@rival/photo.jpg"],
    ["https://pearldental.bsky.social/", "https://rival.bsky.social/photo.jpg"],
    ["https://bsky.app/profile/pearldental.bsky.social", "https://bsky.app/profile/rival/photo.jpg"],
    ["https://www.threads.com/@pearldental", "https://www.threads.com/@rival/photo.jpg"],
    ["https://g.page/pearldental", "https://g.page/rival/photo.jpg"],
    ["https://pearldental.business.site/", "https://rival.business.site/photo.jpg"],
    ["https://stan.store/pearldental", "https://stan.store/rival/photo.jpg"],
    ["https://pearldental.gumroad.com/", "https://rival.gumroad.com/photo.jpg"],
    ["https://www.zomato.com/malta/pearl", "https://www.zomato.com/malta/rival/photo.jpg"],
    ["https://glovoapp.com/mt/en/pearl", "https://glovoapp.com/mt/en/rival/photo.jpg"],
    ["https://www.dropbox.com/s/abc/clinic.jpg", "https://www.dropbox.com/s/xyz/rival.jpg"],
    ["https://imgur.com/a/abc", "https://imgur.com/a/xyz/photo.jpg"],
    ["https://pearldental.r2.dev/clinic.jpg", "https://rival.r2.dev/photo.jpg"],
    ["https://pearldental.b-cdn.net/clinic.jpg", "https://rival.b-cdn.net/photo.jpg"],
    ["https://pearldental.unknownplatform.example/", "https://rival.unknownplatform.example/photo.jpg"],
  ])("rival platform photo rejected: %s", (website, rivalPhoto) => {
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

  it("own registrable domain photo still Your photo host", () => {
    const fields = websiteField("https://pearldental.mt.");
    expect(brandHostsFromFields(fields as never)).toEqual(["pearldental.mt"]);
    expect(isBrandDomainPhotoUrl(
      "https://cdn.pearldental.mt/gallery/clinic.jpg", fields as never))
      .toBe(true);
    expect(isBrandDomainPhotoUrl(
      "https://rivalclinic.mt/gallery/clinic.jpg", fields as never))
      .toBe(false);
  });
});

describe("migration 0070 GenAI variants successor (de6323e B)", () => {
  const read = (name: string) => readFileSync(
    new URL(`../migrations/${name}`, import.meta.url), "utf8");
  const sha = (name: string) => createHash("sha256")
    .update(readFileSync(new URL(`../migrations/${name}`, import.meta.url)))
    .digest("hex");

  it("0066-0069 byte-identical", () => {
    expect(sha("0066_content_version_media_source.sql"))
      .toBe("f5b9c76c5b8ec04795afa5421ac12c7024f76b992264eabbdffe7094a10ee13e");
    expect(sha("0067_content_version_media_source_ai_none.sql"))
      .toBe("c170598b540470f62268eb2b7fadb30c7d9047c51a409ff41cf3018e5a32b033");
    expect(sha("0068_content_version_media_source_refs_authority.sql"))
      .toBe("50b8237e6050f0074ce4856edb43c46976e4d70d318d6fb02d20f50b1ae3728a");
    expect(sha("0069_content_version_media_source_genai.sql"))
      .toBe("bb1035cabe747d3f25b94055785c947255269e7f706ecc1e892a2d5823238107");
  });

  it("0070 approved, additive, provider/caption parity, ai wins", () => {
    const start = readFileSync(
      new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain(
      '"0070_content_version_media_source_genai_variants.sql"');
    const sql = read("0070_content_version_media_source_genai_variants.sql");
    expect(sql).toContain("0066 + 0067 + 0068 + 0069 + 0070");
    expect(sql).toContain("add column if not exists media_source");
    expect(sql).toContain("add column if not exists media_attribution");
    expect(sql).toContain(
      "check (media_source is null\n    or media_source in ('owner', 'brand', 'stock', 'ai', 'none'))");
    // GenAI compound source + provider canonicalisation.
    for (const token of ["'genaigenerated'", "'madewithgenai'",
      "'openai'", "'midjourney'", "'dalle'", "'firefly'",
      "'adobefirefly'", "'stablediffusion'"]) {
      expect(sql, token).toContain(token);
    }
    // Provider authority precedes owner/stock source branches.
    expect(sql.indexOf("r.ref->>'provider'")).toBeGreaterThan(-1);
    expect(sql.indexOf("r.ref->>'provider'"))
      .toBeLessThan(sql.indexOf("then 'owner'"));
    // AI caption shapes + precedence over stock caption / none.
    expect(sql).toContain("(made|created|generated|produced|designed|rendered) (with|by|using)");
    expect(sql.indexOf("AI caption label")).toBeGreaterThan(-1);
    expect(sql.indexOf("AI caption label"))
      .toBeLessThan(sql.indexOf("when v.media_source = 'none'"));
    // Zero refs => none; idempotent update guard.
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
    expect(sql).toContain("is distinct from r.new_source");
  });
});
