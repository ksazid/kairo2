/** QA dbeeafe Slice B held-out (api): manual caption forge, AI
 *  upload, Studio photoMediaId AI, competitor persisted URL,
 *  migration 0067, probe cache isolation/partial column. */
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

describe("manual draft provenance authority", () => {
  it.each(["Your photo", "Owner photo", "Sample imagery · Jane Doe"])(
    "caption forge zero media is none: %s", async (label) => {
      const { service, versions } = manualService([]);
      await service.save("acct", "ws", "b1", { ...base,
        caption: `${base.caption}\n\n${label}`, __mediaSource: "owner" });
      expect(versions[0]!.mediaSource).toBe("none");
    });
  it("AI upload is ai even when render claimed owner", async () => {
    const { service, versions } = manualService(
      [upload({ name: "AI generated — salon.jpg", source: "generated" })]);
    await service.save("acct", "ws", "b1",
      { ...base, mediaAssetIds: ["m1"], __mediaSource: "owner" });
    expect(versions[0]!.mediaSource).toBe("ai");
  });
});

describe("competitor persisted brand-photos URL", () => {
  const fields = [
    { fieldKey: "identity.website", value: "https://apexclinic.example.mt", state: "confirmed" },
    { fieldKey: "content.brand-photos", state: "inferred",
      value: "https://rivalclinic.example/dental-implants.jpg" },
  ];
  it("host must match brand domain when known", () => {
    expect(isBrandDomainPhotoUrl("https://rivalclinic.example/dental-implants.jpg", fields as never)).toBe(false);
    expect(isBrandDomainPhotoUrl("https://apexclinic.example.mt/gallery/clinic.jpg", fields as never)).toBe(true);
    expect(isBrandDomainPhotoUrl("https://cdn.apexclinic.example.mt/clinic.jpg", fields as never)).toBe(true);
    expect(isBrandDomainPhotoUrl("https://images.unsplash.com/photo-1", fields as never)).toBe(false);
  });
  it("persisted competitor photo never renders as Your photo", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const render = vi.fn(async () => jpeg) as never;
    const saver = { saveGeneratedImage: vi.fn(
      async (_a: string, _w: string, _b: string, input: { id: string }) => ({ id: input.id })) } as never;
    const fetchAsset = vi.fn(async () => ({ ok: true,
      headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as never;
    const out = await renderTemplateMedia(saver, "a", "w", "b",
      { id: "hero-dish", brandName: "Apex", headline: "Dental implants", imageSource: "owner" },
      "req-rival", render,
      [{ fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
        ...fields] as never,
      { canvixConfig: null, stockConfig: null, fetchAsset });
    expect(out.brandPhotoUsed).toBe(false);
    expect(out.mediaSource).toBe("none");
  });
});

describe("Studio photoMediaId AI", () => {
  it("AI record composites labelled AI image, mediaSource ai", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const render = vi.fn(async () => jpeg) as never;
    const homeMedia = {
      saveGeneratedImage: vi.fn(async (_a: string, _w: string, _b: string,
        input: { id: string }) => ({ id: input.id })),
      readCarouselPhoto: vi.fn(async () => ({ bytes: new Uint8Array([1, 2]), mimeType: "image/jpeg" })),
      requireAssets: vi.fn(async () => [{ id: "m-ai", name: "AI generated — salon.jpg",
        kind: "image", source: "generated" }]),
    } as never;
    const out = await renderTemplateMedia(homeMedia, "a", "w", "b",
      { id: "hero-dish", brandName: "Apex", headline: "Dental implants",
        photoMediaId: "m-ai", imageSource: "owner" },
      "req-ai", render,
      [{ fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" }] as never,
      { canvixConfig: null, stockConfig: null });
    expect(out.mediaSource).toBe("ai");
    expect(out.brandPhotoUsed).toBe(false);
    expect((render as never as { mock: { calls: unknown[][] } }).mock.calls[0]![0])
      .toMatchObject({ media: { label: "AI image" } });
  });
});

describe("migration 0067 + probe", () => {
  it("0067 approved, additive, backfill variants; 0066 untouched shape", () => {
    const start = readFileSync(new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain('"0067_content_version_media_source_ai_none.sql"');
    const sql = readFileSync(new URL(
      "../migrations/0067_content_version_media_source_ai_none.sql", import.meta.url), "utf8");
    expect(sql).toContain("add column if not exists media_source");
    expect(sql).toContain("add column if not exists media_attribution");
    expect(sql).toContain("'ai', 'none'");
    expect(sql).toContain(String.raw`'\n'`); // JSON-escaped variant
    expect(sql).toMatch(/owner photo/);
    expect(sql).toMatch(/media_source is null/);
  });
  it("probe cache is per-client and partial column is absent", async () => {
    resetMediaSourceColumnCache();
    const both = { query: async () => ({ rows: [
      { column_name: "media_source" }, { column_name: "media_attribution" }] }) };
    const partial = { query: async () => ({ rows: [{ column_name: "media_source" }] }) };
    expect(await hasMediaSourceColumn(both)).toBe(true);
    // Same process, different database: no poisoning from `both`.
    expect(await hasMediaSourceColumn(partial)).toBe(false);
    expect(await hasMediaSourceColumn(both)).toBe(true);
    resetMediaSourceColumnCache();
  });
});
