/** Fix loop QA c8bf970 classes 3+6 held-out: template artwork
 *  never owner, brandPhotoUrl validation, migration 0066
 *  approved/idempotent, column resilience probe. Local only. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ManualDraftService } from "./manual-draft";
import { renderTemplateMedia } from "./template-media";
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

describe("manual draft owner relabel rules", () => {
  it("generated template artwork id never owner", async () => {
    const { service, versions } = manualService(
      [upload({ id: "template-abc", source: "generated" })]);
    await service.save("acct", "ws", "b1", { ...base, mediaAssetIds: ["template-abc"] });
    expect(versions[0]!.mediaSource).toBe("none");
  });
  it("uploaded is owner; brand-asset is brand (both Your photo)", async () => {
    for (const [source, expected] of [["uploaded", "owner"], ["brand-asset", "brand"]]) {
      const { service, versions } = manualService([upload({ source })]);
      await service.save("acct", "ws", "b1", { ...base, mediaAssetIds: ["m1"] });
      expect(versions[0]!.mediaSource).toBe(expected);
    }
  });
});

describe("brandPhotoUrl validation", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
  const saver = () => ({ saveGeneratedImage: vi.fn(
    async (_a: string, _w: string, _b: string, input: { id: string }) => ({ id: input.id })) }) as never;
  const fetchAsset = () => vi.fn(async () => ({ ok: true,
    headers: { get: () => "image/jpeg" },
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as never;
  const input = { id: "hero-dish", brandName: "Apex", headline: "Dental implants",
    imageSource: "owner" };
  const fields = [{ fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" }];

  it("competitor URL as brandPhotoUrl is ignored, never Your photo", async () => {
    const render = vi.fn(async () => jpeg) as never;
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, brandPhotoUrl: "https://competitor.example/clinic.jpg" },
      "req-comp", render, fields as never,
      { canvixConfig: null, stockConfig: null, fetchAsset: fetchAsset() });
    expect(out.brandPhotoUsed).toBe(false);
    expect((render as never as { mock: { calls: unknown[][] } }).mock.calls[0]![0])
      .toMatchObject({ media: { label: "Sample imagery · add your photo" } });
  });
  it("Unsplash URL as brandPhotoUrl becomes stock, never brand", async () => {
    const render = vi.fn(async () => jpeg) as never;
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, brandPhotoUrl: "https://images.unsplash.com/photo-123?w=800" },
      "req-stock", render, fields as never,
      { canvixConfig: null, stockConfig: null, fetchAsset: fetchAsset() });
    expect(out.brandPhotoUsed).toBe(false);
    expect(out.stockAttribution).toBeTruthy();
  });
  it("persisted brand photo URL is brand", async () => {
    const render = vi.fn(async () => jpeg) as never;
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { ...input, brandPhotoUrl: "https://apex.example.mt/gallery/clinic.jpg" },
      "req-brand", render,
      [...fields,
        { fieldKey: "identity.website", value: "https://apex.example.mt", state: "confirmed" },
        { fieldKey: "content.brand-photos",
          value: "https://apex.example.mt/gallery/clinic.jpg", state: "inferred" }] as never,
      { canvixConfig: null, stockConfig: null, fetchAsset: fetchAsset() });
    expect(out.brandPhotoUsed).toBe(true);
  });
});

describe("migration 0066 deploy order", () => {
  it("0066 is in approvedMigrations and SQL is idempotent + backfills", () => {
    const start = readFileSync(new URL("../../../scripts/start-api.mjs", import.meta.url), "utf8");
    expect(start).toContain('"0066_content_version_media_source.sql"');
    const sql = readFileSync(new URL("../migrations/0066_content_version_media_source.sql",
      import.meta.url), "utf8");
    expect(sql).toContain("add column if not exists media_source");
    expect(sql).toContain("content_versions_media_source_check");
    expect(sql).toMatch(/update content_versions[\s\S]*media_source is null/);
  });
  it("column probe caches and reports absence without throwing", async () => {
    resetMediaSourceColumnCache();
    const absent = { query: async () => ({ rows: [] }) };
    expect(await hasMediaSourceColumn(absent)).toBe(false);
    resetMediaSourceColumnCache();
    const present = { query: async () => ({ rows: [
      { column_name: "media_source" }, { column_name: "media_attribution" },
      { column_name: "constraint:CHECK (media_source IN ('owner','brand','stock','ai','none'))" }] }) };
    expect(await hasMediaSourceColumn(present)).toBe(true);
    resetMediaSourceColumnCache();
    // Narrow 0066 constraint: columns exist but ai/none inserts
    // would fail — probe must report absent (QA e78a852 B.5).
    const narrow = { query: async () => ({ rows: [
      { column_name: "media_source" }, { column_name: "media_attribution" },
      { column_name: "constraint:CHECK (media_source IN ('owner','brand','stock'))" }] }) };
    expect(await hasMediaSourceColumn(narrow)).toBe(false);
    resetMediaSourceColumnCache();
    const broken = { query: async () => { throw new Error("no db"); } };
    expect(await hasMediaSourceColumn(broken)).toBe(false);
    resetMediaSourceColumnCache();
  });
});
