/** QA e78a852 Slice B held-out (api): ManualDraft claim vs
 *  refs, render unknown record, competitor CDN/stem/unknown/
 *  inferred/stale, migration 0068 + probe width/cache.
 *  Local only, builder tests (no QA sign-off). */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ManualDraftService } from "./manual-draft";
import { isBrandDomainPhotoUrl, renderTemplateMedia } from "./template-media";
import { hasMediaSourceColumn, resetMediaSourceColumnCache } from "./media-source-column";
import type { ContentVersion } from "@kairo/domain/campaign";

const base = {
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  title: "Treatments in Birkirkara",
  caption: "Your guide to treatments in Birkirkara, Malta. Book today.",
  cta: "Book today", intent: "Free post preview", audience: "Local residents",
  format: "image", mediaAssetIds: [] as string[],
  __brandName: "ProClinic", __geography: "Birkirkara, Malta", __sectorPack: "clinics",
};
function manualService(uploads: unknown[]) {
  const versions: ContentVersion[] = [];
  const repo = { saveManualDraft: async (_a: string, c: { id: string },
    a: { id: string }, v: ContentVersion) => {
    versions.push(v); return { campaignId: c.id, assetId: a.id }; } };
  return { service: new ManualDraftService(repo as never,
    { requireAssets: async () => uploads } as never), versions };
}
const upload = (extra: Record<string, unknown>) => ({
  id: "m1", libraryId: "lib1", name: "photo.jpg", kind: "image",
  mimeType: "image/jpeg", indexedAt: "2026-12-23T00:00:00.000Z", ...extra });

describe("ManualDraft claimed source vs refs", () => {
  it.each(["stock", "brand", "ai"])(
    "claimed %s does not override owner upload", async (claimed) => {
      const { service, versions } = manualService([upload({ source: "uploaded" })]);
      await service.save("acct", "ws", "b1", { ...base, mediaAssetIds: ["m1"],
        __mediaSource: claimed, __mediaAttribution: "Jane Doe" });
      expect(versions[0]!.mediaSource).toBe("owner");
    });
  it.each(["stock", "brand", "owner"])(
    "claimed %s does not override AI upload", async (claimed) => {
      const { service, versions } = manualService(
        [upload({ name: "salon.jpg", source: "generated" })]);
      await service.save("acct", "ws", "b1", { ...base, mediaAssetIds: ["m1"],
        __mediaSource: claimed, __mediaAttribution: "Jane Doe" });
      expect(versions[0]!.mediaSource).toBe("ai");
    });
  it("mixed AI + owner uploads is ai", async () => {
    const { service, versions } = manualService([
      upload({ id: "m-ai", source: "generated" }),
      upload({ id: "m-own", source: "uploaded" })]);
    await service.save("acct", "ws", "b1",
      { ...base, format: "carousel", mediaAssetIds: ["m-ai", "m-own"] });
    expect(versions[0]!.mediaSource).toBe("ai");
  });
  it("unknown-source upload is never owner", async () => {
    const { service, versions } = manualService([upload({ source: "inferred" })]);
    await service.save("acct", "ws", "b1",
      { ...base, mediaAssetIds: ["m1"], __mediaSource: "owner" });
    expect(versions[0]!.mediaSource).toBe("none");
  });
  it("template composite claim still honoured", async () => {
    const { service, versions } = manualService(
      [upload({ id: "template-1", source: "generated" })]);
    await service.save("acct", "ws", "b1", { ...base, mediaAssetIds: ["template-1"],
      __mediaSource: "stock", __mediaAttribution: "Sample imagery · Jane Doe" });
    expect(versions[0]!.mediaSource).toBe("stock");
    expect(versions[0]!.mediaAttribution).toBe("Jane Doe");
  });
});

describe("render unknown record never owner", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const fields = [{ fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" }];
  const input = { id: "hero-dish", brandName: "Apex", headline: "Dental implants",
    photoMediaId: "mystery-1", imageSource: "owner" };
  it.each([
    ["empty result", async () => []],
    ["lookup throws", async () => { throw new Error("db down"); }],
    ["wrong record", async () => [{ id: "other", name: "x.jpg", kind: "image", source: "uploaded" }]],
  ])("%s rejects instead of compositing as owner", async (_label, requireAssets) => {
    const homeMedia = {
      saveGeneratedImage: vi.fn(async (_a: string, _w: string, _b: string,
        i: { id: string }) => ({ id: i.id })),
      readCarouselPhoto: vi.fn(async () => ({ bytes: new Uint8Array([1, 2]), mimeType: "image/jpeg" })),
      requireAssets: vi.fn(requireAssets),
    } as never;
    await expect(renderTemplateMedia(homeMedia, "a", "w", "b", input,
      "req-unknown", vi.fn(async () => jpeg) as never, fields as never,
      { canvixConfig: null, stockConfig: null })).rejects.toThrow(/unavailable/);
  });
  it("unknown-source record composites as none, never Your photo", async () => {
    const render = vi.fn(async () => jpeg) as never;
    const homeMedia = {
      saveGeneratedImage: vi.fn(async (_a: string, _w: string, _b: string,
        i: { id: string }) => ({ id: i.id })),
      readCarouselPhoto: vi.fn(async () => ({ bytes: new Uint8Array([1, 2]), mimeType: "image/jpeg" })),
      requireAssets: vi.fn(async () => [{ id: "mystery-1", name: "photo.jpg",
        kind: "image", source: "inferred" }]),
    } as never;
    const out = await renderTemplateMedia(homeMedia, "a", "w", "b", input,
      "req-unknown-source", render, fields as never,
      { canvixConfig: null, stockConfig: null });
    expect(out.mediaSource).toBe("none");
    expect((render as never as { mock: { calls: unknown[][] } }).mock.calls[0]![0])
      .toMatchObject({ media: { label: "Sample imagery · add your photo" } });
  });
});

describe("competitor CDN/stem/unknown/inferred/stale never brand", () => {
  const confirmed = [
    { fieldKey: "identity.website", value: "https://apexclinic.example.mt", state: "confirmed" },
  ];
  it.each([
    "https://res.cloudinary.com/rival/image/upload/clinic.jpg",
    "https://cdn.shopify.com/s/files/rival-clinic.jpg",
    "https://static.wixstatic.com/media/rival.jpg",
    "https://lh3.googleusercontent.com/rival-clinic",
    "https://scontent.fbcdn.net/rival.jpg",
    "https://d123.cloudfront.net/rival.jpg",
    "https://apexclinic.evil.example/clinic.jpg",
    "https://evil-apexclinic.example/clinic.jpg",
    "https://apexclinic.example.mt.evil.example/clinic.jpg",
    "https://rivalclinic.example/apexclinic.jpg",
  ])("competitor URL rejected: %s", (url) => {
    expect(isBrandDomainPhotoUrl(url, confirmed as never)).toBe(false);
  });
  it("own domain + subdomain accepted", () => {
    expect(isBrandDomainPhotoUrl("https://apexclinic.example.mt/gallery/a.jpg", confirmed as never)).toBe(true);
    expect(isBrandDomainPhotoUrl("https://cdn.apexclinic.example.mt/a.jpg", confirmed as never)).toBe(true);
    expect(isBrandDomainPhotoUrl("https://www.apexclinic.example.mt/a.jpg", confirmed as never)).toBe(true);
  });
  it("unknown domain (no confirmed identity) rejected", () => {
    expect(isBrandDomainPhotoUrl("https://apexclinic.example.mt/a.jpg", [] as never)).toBe(false);
  });
  it.each(["inferred", "stale", "suggested"])(
    "%s identity does not self-certify its domain", (state) => {
      const fields = [{ fieldKey: "identity.website",
        value: "https://rivalclinic.example", state }];
      expect(isBrandDomainPhotoUrl("https://rivalclinic.example/a.jpg", fields as never))
        .toBe(false);
    });
});

describe("migration 0068 + probe width/cache", () => {
  it("0068 approved, refs-authority, never caption owner/brand", () => {
    const start = readFileSync(new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain('"0068_content_version_media_source_refs_authority.sql"');
    const sql = readFileSync(new URL(
      "../migrations/0068_content_version_media_source_refs_authority.sql", import.meta.url), "utf8");
    expect(sql).toContain("0066 + 0067 + 0068 TOGETHER");
    expect(sql).toContain("library_asset_refs");
    expect(sql).toMatch(/ref_count = 0 then 'none'/);
    expect(sql).not.toMatch(/then 'owner'[^;]*your photo/i);
  });
  it("probe checks constraint width and cache expires both ways", async () => {
    vi.useFakeTimers();
    try {
      resetMediaSourceColumnCache();
      let wide = false;
      const client = { query: async () => ({ rows: [
        { column_name: "media_source" }, { column_name: "media_attribution" },
        { column_name: wide
          ? "constraint:CHECK (media_source IN ('owner','brand','stock','ai','none'))"
          : "constraint:CHECK (media_source IN ('owner','brand','stock'))" }] }) };
      expect(await hasMediaSourceColumn(client)).toBe(false);
      wide = true;
      // Cached negative holds briefly, then migration is picked up.
      expect(await hasMediaSourceColumn(client)).toBe(false);
      vi.advanceTimersByTime(31_000);
      expect(await hasMediaSourceColumn(client)).toBe(true);
      wide = false;
      vi.advanceTimersByTime(31_000);
      expect(await hasMediaSourceColumn(client)).toBe(false);
    } finally {
      vi.useRealTimers();
      resetMediaSourceColumnCache();
    }
  });
});
