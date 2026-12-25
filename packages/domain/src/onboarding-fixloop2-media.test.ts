/** QA dbeeafe Slice B held-out: caption forge, AI selection,
 *  detach-all, legacy derivation variants. Local only. */
import { describe, expect, it } from "vitest";
import { CampaignService, ContentAssetSelectionService } from "./campaign-service";
import {
  captionWithoutStockAttribution, isOwnerMediaSource, mediaSourceFromAttribution,
  mediaSourceFromPersistedRecord, mediaSourceLabel, resolveMediaSource,
  stockAttributionFromCaption,
} from "./media-source";

const campaign = { id: "c1", workspaceId: "w1", brandId: "b1", ideaId: null, researchId: null,
  angleId: null, name: "Launch", objective: "Go", supportingClaimIds: [], status: "draft",
  createdAt: "2026-12-23T00:00:00.000Z" } as never;
const asset = { id: "a1", workspaceId: "w1", brandId: "b1", campaignId: "c1",
  channel: "instagram", format: "image", audience: "Clients", topic: "Launch",
  hookType: "manual", cta: "Book", supportingClaimIds: [], currentVersion: 1,
  status: "draft", createdAt: "2026-12-23T00:00:00.000Z" };
function repo(version: Record<string, unknown>) {
  const detail = { campaign, assets: [{ asset, versions: [{
    id: "v1", workspaceId: "w1", brandId: "b1", campaignId: "c1", assetId: "a1",
    version: 1, parentVersionId: null, content: "Copy.\n\nSample imagery · Jane Doe",
    supportingClaimIds: [], actor: "user", action: "manual-edit",
    createdAt: "2026-12-23T00:00:00.000Z", mediaSource: "stock",
    mediaAttribution: "Jane Doe", libraryAssetRefs: [], ...version }] }] };
  const saved: Array<Record<string, unknown>> = [];
  return { saved, campaigns: {
    getCampaign: async () => detail,
    saveAssetWithVersion: async (_a: string, _asset: unknown, v: never) => {
      saved.push(v); return detail; },
    appendVersion: async (_a: string, _b: string, _c: string, _id: string,
      _e: number, build: (a: never, p: never) => never) => {
      const next = build({ ...asset } as never, detail.assets[0]!.versions[0] as never);
      saved.push(next); return detail; },
  } };
}
const ref = (id: string, name = "photo.jpg", kind = "image") => ({
  libraryId: "lib1", libraryAssetId: id, libraryName: "Kairo Media",
  provider: "manual", externalId: id, name, kind, mimeType: "image/jpeg",
  indexedAt: "2026-12-23T00:00:00.000Z" });

describe("caption forge (zero media)", () => {
  it.each(["Copy.\n\nYour photo", "Copy.\nOwner photo", "Copy.\nBrand photo",
    "Copy.\nSample imagery · Jane Doe", "Copy.\nAI image"])(
    "createAsset text-only is none: %s", async (content) => {
      const { campaigns, saved } = repo({});
      const service = new CampaignService(campaigns as never, {} as never);
      await service.createAsset("acct", "b1", "c1", { channel: "instagram",
        format: "image", audience: "Clients", topic: "Launch", hookType: "manual",
        cta: "Book", content, mediaSource: "owner" } as never);
      expect(saved[0]!.mediaSource).toBe("none");
      expect(mediaSourceLabel(saved[0] as never)).toBeUndefined();
    });
  it("caption never derives owner/brand even with media", () => {
    expect(resolveMediaSource({ caption: "Copy.\nYour photo", hasMedia: true })).toEqual({});
    expect(resolveMediaSource({ caption: "Copy.\nOwner photo", hasMedia: false }))
      .toEqual({ mediaSource: "none" });
  });
});

describe("AI media selection + detach-all", () => {
  function selection(version: Record<string, unknown>, items: unknown[]) {
    const { campaigns, saved } = repo(version);
    const libraries = { listAssets: async () => items,
      listLibraries: async () => [{ id: "lib1", workspaceId: "w1", brandId: "b1", name: "Kairo Media", provider: "manual" }] };
    return { saved, service: new ContentAssetSelectionService(
      campaigns as never, libraries as never) };
  }
  const item = (id: string, name: string, extra = {}) => ({ id, workspaceId: "w1",
    brandId: "b1", libraryId: "lib1", externalId: id, name, kind: "image",
    mimeType: "image/jpeg", indexedAt: "2026-12-23T00:00:00.000Z", ...extra });
  it.each([
    item("m-ai", "AI generated — salon.jpg"),
    item("carousel-generated-1", "slide.jpg"),
    item("m-gen", "slide.jpg", { source: "generated" }),
  ])("AI library image selects ai, never owner: $id", async (aiItem) => {
    const { service, saved } = selection(
      { libraryAssetRefs: [ref("stock-1")] }, [aiItem]);
    await service.select("acct", "b1", "c1", "a1",
      { expectedVersion: 1, libraryAssetIds: [aiItem.id] });
    expect(saved[0]!.mediaSource).toBe("ai");
    expect(mediaSourceLabel(saved[0] as never)).toBe("AI image");
    expect(isOwnerMediaSource(saved[0]!.mediaSource as never)).toBe(false);
    expect(saved[0]!.content).not.toContain("Sample imagery");
  });
  it("detach-all persists none and strips the stock line", async () => {
    const { service, saved } = selection({ libraryAssetRefs: [ref("stock-1")] }, []);
    await service.select("acct", "b1", "c1", "a1",
      { expectedVersion: 1, libraryAssetIds: [] });
    expect(saved[0]!.mediaSource).toBe("none");
    expect(saved[0]!.content).not.toContain("Sample imagery");
    // Read path: persisted none + stale caption cannot resurrect.
    expect(resolveMediaSource({ mediaSource: "none",
      caption: "Copy.\nSample imagery · Jane Doe", hasMedia: false }))
      .toEqual({ mediaSource: "none" });
  });
  it("persisted record classification", () => {
    expect(mediaSourceFromPersistedRecord({ id: "x", name: "AI generated — a.jpg" })).toBe("ai");
    expect(mediaSourceFromPersistedRecord({ id: "template-1", source: "generated" })).toBe("none");
    expect(mediaSourceFromPersistedRecord({ id: "x", source: "uploaded" })).toBe("owner");
    expect(mediaSourceLabel({ mediaSource: "ai" })).toBe("AI image");
    expect(mediaSourceFromAttribution("Brand photo")).toEqual({ mediaSource: "brand" });
    expect(mediaSourceFromAttribution("AI image")).toEqual({ mediaSource: "ai" });
  });
});

describe("legacy derivation variants", () => {
  it.each([
    ["Copy.\n📷 Sample imagery · Jane Doe", "Jane Doe"],
    ["Copy.\n\"Sample imagery · Jane Doe\"", "Jane Doe"],
    ["Copy.\n(Sample imagery · Jane Doe)", "Jane Doe"],
    ["Copy.\r\nSample imagery — Jane Doe\r\nBook", "Jane Doe"],
    ["Copy.\nSample imagery", "Licensed stock"],
    ["Copy.\nSample imagery · Sample imagery · Jane Doe", "Jane Doe"],
  ])("derives stock: %s", (caption, attribution) => {
    expect(stockAttributionFromCaption(caption)).toBe(attribution);
    expect(captionWithoutStockAttribution(caption)).not.toMatch(/sample imagery/i);
  });
  it.each([
    "Sample imagery is never used in our posts.",
    "Stock photo credits go to the photographer.",
    "We never use sample imagery here.",
    "Your photo is lovely.",
  ])("sentence is not a label: %s", (caption) => {
    expect(stockAttributionFromCaption(caption)).toBeUndefined();
    expect(resolveMediaSource({ caption, hasMedia: true }).mediaSource).toBeUndefined();
  });
  it("CRLF label stripped, copy kept", () => {
    expect(captionWithoutStockAttribution("Copy.\r\nSample imagery · Jane Doe\r\nBook"))
      .toBe("Copy.\nBook");
  });
});
