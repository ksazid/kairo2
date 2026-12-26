/** Loop24 Slice D builder test (not independent QA): explicit
 *  Generate AI replaces labelled stock only, generating first
 *  so provider failure leaves stock intact; owner/AI/unknown
 *  production media is never overwritten and the provider is
 *  never called for it. Selection/provenance run through the
 *  real ContentAssetSelectionService; only the image provider
 *  and home-media save are stubbed (the save registers the
 *  generated asset in the library exactly as home media does). */
import { describe, expect, it, vi } from "vitest";
import type { ExternalIdentity } from "@kairo/contracts";
import type { ContentAsset, ContentLibraryAssetReference, ContentVersion } from "@kairo/domain/campaign";
import type { CampaignDetail, CampaignRepository } from "@kairo/domain/campaign-service";
import type { ContentAssetLibrary, ContentAssetLibraryRepository, ContentAssetProviderStateInput, ContentLibraryAsset } from "@kairo/domain/content-asset-library";
import { mediaSourceLabel } from "@kairo/domain/media-source";
import { buildApp } from "./app";
import type { IdentityVerifier } from "./auth";
import { registerContentImageGenerationRoutes } from "./content-image-generation-routes";
import { ImageProviderFailure } from "./image-generator";
import { MemoryKairoRepository } from "./store";

class Verifier implements IdentityVerifier {
  async verify(value: string | undefined): Promise<ExternalIdentity | null> {
    return value === "Bearer test:alice" ? { provider: "test", subject: "alice" } : null;
  }
}

class Campaigns implements CampaignRepository {
  detail: CampaignDetail | null = null;
  async saveCampaign(_accountId: string, campaign: never) { return campaign; }
  async listCampaigns() { return this.detail ? [this.detail.campaign] : []; }
  async getCampaign(_accountId: string, brandId: string, campaignId: string) {
    return this.detail?.campaign.brandId === brandId && this.detail.campaign.id === campaignId ? this.detail : null;
  }
  async saveAssetWithVersion() { if (!this.detail) throw new Error("missing detail"); return this.detail; }
  async appendVersion(_accountId: string, brandId: string, campaignId: string, assetId: string,
    expectedVersion: number, build: (asset: ContentAsset, parent: ContentVersion) => ContentVersion) {
    const detail = await this.getCampaign("", brandId, campaignId);
    const entry = detail?.assets.find((item) => item.asset.id === assetId);
    if (!detail || !entry) throw Object.assign(new Error("Content Asset not found"), { code: "resource_not_found" });
    if (entry.asset.currentVersion !== expectedVersion) throw Object.assign(new Error("Content Version is stale"), { code: "concurrency_conflict" });
    const next = build(entry.asset, entry.versions.at(-1)!);
    entry.versions.push(next);
    entry.asset = { ...entry.asset, currentVersion: next.version };
    return detail;
  }
}

class Libraries implements ContentAssetLibraryRepository {
  libraries: ContentAssetLibrary[] = [];
  assets: ContentLibraryAsset[] = [];
  async saveLibrary(_accountId: string, library: ContentAssetLibrary) { return library; }
  async listLibraries(_accountId: string, brandId: string) { return this.libraries.filter((item) => item.brandId === brandId); }
  async getLibrary(_accountId: string, brandId: string, libraryId: string) {
    return this.libraries.find((item) => item.brandId === brandId && item.id === libraryId) ?? null;
  }
  async listAssets(_accountId: string, brandId: string) { return this.assets.filter((item) => item.brandId === brandId); }
  async getAssetsByIds(_accountId: string, brandId: string, ids: string[]) {
    return this.assets.filter((item) => item.brandId === brandId && ids.includes(item.id));
  }
  async replaceIndexedAssets() {}
  async updateProviderState(_accountId: string, _brandId: string, _libraryId: string,
    _input: ContentAssetProviderStateInput): Promise<ContentAssetLibrary> { throw new Error("not used"); }
  async clearIndexedAssets() {}
}

const ref = (over: Partial<ContentLibraryAssetReference>): ContentLibraryAssetReference => ({
  libraryId: "library-1", libraryAssetId: "stock-1", libraryName: "Kairo Media",
  provider: "manual", externalId: "stock-1", name: "Photo hero artwork.jpg",
  kind: "image", mimeType: "image/jpeg", source: "brand-asset",
  indexedAt: "2026-12-24T10:00:00.000Z", ...over,
});
// A stock replacement fixture must carry structured stock provenance;
 // an owner/brand asset cannot be relabelled merely by caption or version.
const stockRef = ref({ source: "stock", name: "Licensed stock image.jpg" });
const docRef = ref({ libraryAssetId: "brief-1", externalId: "brief-1",
  name: "Brief.pdf", kind: "document", mimeType: "application/pdf", source: undefined });

async function fixture(version: Partial<ContentVersion>, generate = vi.fn(async () => ({
  bytes: new Uint8Array([1, 2, 3]), mimeType: "image/png" as const, model: "test-model",
}))) {
  const core = new MemoryKairoRepository();
  const campaigns = new Campaigns();
  const libraries = new Libraries();
  const verifier = new Verifier();
  const app = buildApp({ store: core, identityVerifier: verifier });
  const homeMedia = {
    saveGeneratedImage: vi.fn(async (_accountId: string, workspaceId: string, brandId: string,
      input: { name: string; mimeType: string }) => {
      libraries.assets.push({ id: "ai-1", workspaceId, brandId, libraryId: "library-1",
        externalId: "ai-1", name: input.name, kind: "image", mimeType: input.mimeType,
        source: "generated", indexedAt: "2026-12-24T10:05:00.000Z" });
      return { id: "ai-1", source: "generated" as const, mimeType: input.mimeType };
    }),
  };
  registerContentImageGenerationRoutes(app, { coreStore: core, campaignStore: campaigns,
    libraryStore: libraries, identityVerifier: verifier,
    homeMedia: homeMedia as never, imageGenerator: { generate } });
  const setup = await app.inject({ method: "POST", url: "/api/v1/workspaces",
    headers: { authorization: "Bearer test:alice" },
    payload: { workspaceName: "Studio", brandName: "Kairo" } });
  const { brand, workspace } = setup.json();
  libraries.libraries.push({ id: "library-1", workspaceId: workspace.id, brandId: brand.id,
    name: "Kairo Media", provider: "manual", status: "connected",
    createdAt: "2026-12-24T09:00:00.000Z", updatedAt: "2026-12-24T09:00:00.000Z" });
  campaigns.detail = {
    campaign: { id: "campaign-1", workspaceId: workspace.id, brandId: brand.id, ideaId: "idea-1",
      researchId: "research-1", angleId: "angle-1", name: "Launch", objective: "Launch",
      supportingClaimIds: [], status: "draft", createdAt: "2026-12-24T10:00:00.000Z" },
    assets: [{
      asset: { id: "asset-1", workspaceId: workspace.id, brandId: brand.id, campaignId: "campaign-1",
        channel: "instagram", format: "image", audience: "Clients", topic: "Treatments",
        hookType: "problem", cta: "Book", supportingClaimIds: [], currentVersion: 1,
        status: "draft", createdAt: "2026-12-24T10:01:00.000Z" },
      versions: [{ id: "version-1", workspaceId: workspace.id, brandId: brand.id,
        campaignId: "campaign-1", assetId: "asset-1", version: 1, parentVersionId: null,
        content: "Fresh treatments.", supportingClaimIds: [], actor: "user",
        action: "manual-edit", createdAt: "2026-12-24T10:02:00.000Z", ...version }],
    }],
  };
  const send = () => app.inject({ method: "POST",
    url: `/api/v1/brands/${brand.id}/campaigns/campaign-1/assets/asset-1/generate-image`,
    headers: { authorization: "Bearer test:alice" }, payload: { expectedVersion: 1 } });
  return { app, campaigns, generate, homeMedia, send };
}

describe("Loop24 Slice D Generate AI stock replacement", () => {
  it("replaces proven stock with a generated AI image, keeps documents and preserves owner copy", async () => {
    const f = await fixture({
      content: "Fresh treatments.\n\nSample imagery · Licensed stock · Jane Doe",
      mediaSource: "stock", mediaAttribution: "Licensed stock · Jane Doe",
      libraryAssetRefs: [stockRef, docRef],
    });
    const response = await f.send();
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ mediaAssetId: "ai-1", source: "generated",
      contentVersion: 2, replacedStock: true });
    const versions = f.campaigns.detail!.assets[0]!.versions;
    expect(versions).toHaveLength(2);
    const next = versions[1]!;
    expect(next.libraryAssetRefs?.map((item) => item.libraryAssetId)).toEqual(["brief-1", "ai-1"]);
    expect(next.mediaSource).toBe("ai");
    expect(mediaSourceLabel({ mediaSource: next.mediaSource })).toBe("AI image");
    expect(next.mediaAttribution).toBeUndefined();
    // Structured media provenance changes. Caption text is owner copy,
    // preserved verbatim even if it includes a legacy attribution line.
    expect(next.content).toBe(versions[0]!.content);
    expect(next.content).toBe("Fresh treatments.\n\nSample imagery · Licensed stock · Jane Doe");
    await f.app.close();
  });

  it("provider failure leaves the stock photo and version untouched", async () => {
    const generate = vi.fn(async () => { throw new ImageProviderFailure("upstream", 502); });
    const f = await fixture({
      content: "Fresh treatments.\n\nSample imagery · Licensed stock · Jane Doe",
      mediaSource: "stock", mediaAttribution: "Licensed stock · Jane Doe",
      libraryAssetRefs: [stockRef],
    }, generate);
    const response = await f.send();
    expect(response.statusCode).toBe(502);
    const entry = f.campaigns.detail!.assets[0]!;
    expect(entry.asset.currentVersion).toBe(1);
    expect(entry.versions).toHaveLength(1);
    expect(entry.versions[0]!.libraryAssetRefs?.[0]?.libraryAssetId).toBe("stock-1");
    expect(f.homeMedia.saveGeneratedImage).not.toHaveBeenCalled();
    await f.app.close();
  });

  it.each([
    ["owner upload", { mediaSource: "owner" as const,
      libraryAssetRefs: [ref({ libraryAssetId: "mine-1", externalId: "mine-1",
        name: "Mine.jpg", source: "uploaded" })] }],
    ["brand asset relabelled as stock", { mediaSource: "stock" as const,
      mediaAttribution: "Licensed stock",
      content: "Fresh treatments.\n\nSample imagery · Licensed stock",
      libraryAssetRefs: [ref({ source: "brand-asset" })] }],
    ["owner upload relabelled as stock", { mediaSource: "stock" as const,
      mediaAttribution: "Licensed stock",
      content: "Fresh treatments.\n\nSample imagery · Licensed stock",
      libraryAssetRefs: [ref({ source: "uploaded" })] }],
    ["existing AI image", { mediaSource: "ai" as const,
      libraryAssetRefs: [ref({ libraryAssetId: "ai-old", externalId: "ai-old",
        name: "AI generated — old.png", mimeType: "image/png", source: "generated" })] }],
    ["unknown media", { libraryAssetRefs: [ref({ libraryAssetId: "mystery-1",
      externalId: "mystery-1", name: "Hero.jpg", provider: "google-drive",
      source: undefined })] }],
    // Slice B stock default is a display label, not
    // overwrite proof: a bare structured stock claim over
    // an unknown ref (no attribution, no stock label
    // line) still refuses.
    ["unknown media with bare stock claim", { mediaSource: "stock" as const,
      libraryAssetRefs: [ref({ libraryAssetId: "mystery-2",
        externalId: "mystery-2", name: "Hero.jpg", provider: "google-drive",
        source: undefined })] }],
  ])("never overwrites %s and never calls the provider", async (_label, version) => {
    const f = await fixture(version);
    const response = await f.send();
    expect(response.statusCode).toBe(400);
    expect(f.generate).not.toHaveBeenCalled();
    expect(f.campaigns.detail!.assets[0]!.versions).toHaveLength(1);
    await f.app.close();
  });

  it("missing-media generation still works (existing path)", async () => {
    const f = await fixture({ libraryAssetRefs: [] });
    const response = await f.send();
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ contentVersion: 2, replacedStock: false });
    const next = f.campaigns.detail!.assets[0]!.versions[1]!;
    expect(next.mediaSource).toBe("ai");
    await f.app.close();
  });
});
