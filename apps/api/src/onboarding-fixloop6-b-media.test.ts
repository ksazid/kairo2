/** Fixloop6 Slice B (QA 4e9ec08 Slice B): shared-platform
 *  confirmed website never certifies a rival photo as
 *  "Your photo" through template-media; GenAI media source;
 *  migration 0069 additive + approved, 0066-0068
 *  byte-identical. NOTE: no PGlite dependency in tree, so
 *  0069 is pinned by SQL shape here; builder ran it one-off
 *  in /tmp PGlite (0066-0069 + rerun, GenAI+owner -> ai,
 *  GenAI caption -> ai, ai/none inserts admitted) — fresh
 *  independent PGlite re-QA still required.
 *  Local only, builder tests — not QA sign-off. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  brandHostsFromFields, brandPhotoUrlsFromFields,
  isBrandDomainPhotoUrl, renderTemplateMedia,
} from "./template-media";

const websiteField = (value: string) => [{
  fieldKey: "identity.website", section: "identity",
  state: "confirmed", value,
}];

describe("shared-platform website never Your photo (4e9ec08 B)", () => {
  it.each([
    ["https://www.tiktok.com/@pearldental", "https://www.tiktok.com/@rival/photo.jpg"],
    ["https://x.com/pearldental", "https://x.com/rival/photo.jpg"],
    ["https://www.linkedin.com/company/pearl", "https://www.linkedin.com/company/rival/photo.jpg"],
    ["https://www.tripadvisor.com/pearl", "https://www.tripadvisor.com/rival/photo.jpg"],
    ["https://www.booking.com/hotel/mt/pearl.html", "https://www.booking.com/hotel/mt/rival/photo.jpg"],
    ["https://linktr.ee/pearldental", "https://linktr.ee/rival/photo.jpg"],
    ["https://storage.googleapis.com/pearl/clinic.jpg", "https://storage.googleapis.com/rival/clinic.jpg"],
    ["https://s3.amazonaws.com/pearl/clinic.jpg", "https://s3.amazonaws.com/rival/clinic.jpg"],
    ["https://firebasestorage.googleapis.com/pearl/clinic.jpg", "https://firebasestorage.googleapis.com/rival/clinic.jpg"],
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

  it("own domain (trailing dot) photo still Your photo host", () => {
    const fields = websiteField("https://pearldental.mt.");
    expect(brandHostsFromFields(fields as never)).toEqual(["pearldental.mt"]);
    expect(isBrandDomainPhotoUrl(
      "https://pearldental.mt./gallery/clinic.jpg", fields as never)).toBe(true);
    expect(isBrandDomainPhotoUrl(
      "https://cdn.pearldental.mt/gallery/clinic.jpg", fields as never)).toBe(true);
    expect(isBrandDomainPhotoUrl(
      "https://rivalclinic.mt/gallery/clinic.jpg", fields as never)).toBe(false);
  });

  it("render with platform website + rival photo is never Your photo", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const render = vi.fn(async () => jpeg) as never;
    const saver = { saveGeneratedImage: vi.fn(
      async (_a: string, _w: string, _b: string, input: { id: string }) =>
        ({ id: input.id })) } as never;
    const fetchAsset = vi.fn(async () => ({ ok: true,
      headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as never;
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      ...websiteField("https://www.tiktok.com/@pearldental"),
      { fieldKey: "content.brand-photos", section: "content-strategy",
        state: "inferred", value: "https://www.tiktok.com/@rival/clinic.jpg" },
    ];
    const out = await renderTemplateMedia(saver, "a", "w", "brand-1",
      { id: "hero-dish", brandName: "Pearl Dental", headline: "Dental implants", imageSource: "owner" },
      "req-fixloop6-platform", render, fields as never,
      { canvixConfig: null, stockConfig: null, fetchAsset });
    const label = (render as never as { mock: { calls: Array<Array<{ media?: { label?: string } }>> } })
      .mock.calls[0]?.[0]?.media?.label;
    expect(out.brandPhotoUsed).toBe(false);
    expect(out.mediaSource).not.toBe("brand");
    expect(label).not.toBe("Your photo");
  });
});

describe("migration 0069 GenAI (4e9ec08 B)", () => {
  const read = (name: string) => readFileSync(
    new URL(`../migrations/${name}`, import.meta.url), "utf8");
  const sha = (name: string) => createHash("sha256")
    .update(readFileSync(new URL(`../migrations/${name}`, import.meta.url)))
    .digest("hex");

  it("0066-0068 byte-identical to 4e9ec08", () => {
    expect(sha("0066_content_version_media_source.sql"))
      .toBe("f5b9c76c5b8ec04795afa5421ac12c7024f76b992264eabbdffe7094a10ee13e");
    expect(sha("0067_content_version_media_source_ai_none.sql"))
      .toBe("c170598b540470f62268eb2b7fadb30c7d9047c51a409ff41cf3018e5a32b033");
    expect(sha("0068_content_version_media_source_refs_authority.sql"))
      .toBe("50b8237e6050f0074ce4856edb43c46976e4d70d318d6fb02d20f50b1ae3728a");
  });

  it("0069 approved, additive, GenAI canonical, ai wins mixed", () => {
    const start = readFileSync(
      new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain('"0069_content_version_media_source_genai.sql"');
    const sql = read("0069_content_version_media_source_genai.sql");
    expect(sql).toContain("0066 + 0067 + 0068 + 0069");
    expect(sql).toContain("add column if not exists media_source");
    expect(sql).toContain("add column if not exists media_attribution");
    expect(sql).toContain(
      "check (media_source is null\n    or media_source in ('owner', 'brand', 'stock', 'ai', 'none'))");
    // Separator/case-insensitive GenAI source canonicalisation.
    expect(sql).toContain("'genai'");
    expect(sql).toContain("[^a-zA-Z0-9]+");
    // AI (incl. GenAI) wins over owner/stock/brand in recompute.
    expect(sql.indexOf("when rc.has_ai")).toBeGreaterThan(-1);
    expect(sql.indexOf("when rc.has_ai"))
      .toBeLessThan(sql.indexOf("when rc.has_owner"));
    // Zero refs => none; caption never forges owner/brand.
    expect(sql).toContain("when rc.ref_count = 0 then 'none'");
    expect(sql).toContain("when rc.has_owner or (rc.has_template and v.media_source = 'owner') then 'owner'");
    // Idempotent update guard.
    expect(sql).toContain("is distinct from r.new_source");
  });
});
