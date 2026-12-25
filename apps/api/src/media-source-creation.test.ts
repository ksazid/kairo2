/** Slice 2: structured mediaSource set correctly at creation.
 *  Server-set __mediaSource (from the template render outcome)
 *  wins; owner uploads are owner; placeholder artwork is none;
 *  a client-sent mediaSource is never trusted. */
import { describe, expect, it } from "vitest";
import { ManualDraftService } from "./manual-draft";
import type { ContentVersion } from "@kairo/domain/campaign";

function makeService(uploads: unknown[] = []) {
  const versions: ContentVersion[] = [];
  const repo = {
    saveManualDraft: async (_a: string, c: { id: string }, a: { id: string }, v: ContentVersion) => {
      versions.push(v);
      return { campaignId: c.id, assetId: a.id };
    },
  };
  const media = { requireAssets: async () => uploads };
  return { service: new ManualDraftService(repo as never, media as never), versions };
}

const base = {
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  title: "Treatments in Birkirkara",
  caption: "Your guide to treatments in Birkirkara, Malta. Book today.",
  cta: "Book today", intent: "Free post preview", audience: "Local residents",
  format: "image", mediaAssetIds: [] as string[],
  __brandName: "ProClinic", __geography: "Birkirkara, Malta", __sectorPack: "clinics",
};
const upload = {
  id: "template-m1", libraryId: "lib1", name: "artwork.jpg", kind: "image",
  mimeType: "image/jpeg", source: "generated",
  indexedAt: "2026-12-23T00:00:00.000Z",
};

describe("mediaSource at draft creation", () => {
  it("stock attribution from render persists stock + attribution", async () => {
    const { service, versions } = makeService([upload]);
    await service.save("acct", "ws", "brand-1", {
      ...base, mediaAssetIds: ["template-m1"],
      caption: `${base.caption}\n\nSample imagery · Licensed stock · Jane Doe`,
      __mediaSource: "stock", __mediaAttribution: "Licensed stock · Jane Doe",
    });
    expect(versions[0]!.mediaSource).toBe("stock");
    expect(versions[0]!.mediaAttribution).toBe("Licensed stock");
  });

  it("claimed brand over a template ref is never owner: else-stock exact", async () => {
    const { service, versions } = makeService([upload]);
    await service.save("acct", "ws", "brand-1", { ...base, mediaAssetIds: ["template-m1"], __mediaSource: "brand" });
    // Simplified rule: only an explicit upload ref is owner;
    // a brand claim over template media is else-stock.
    expect(versions[0]!.mediaSource).toBe("stock");
    expect(versions[0]!.mediaAttribution).toBe("Licensed stock");
  });

  it("owner upload without server source persists owner", async () => {
    const { service, versions } = makeService(
      [{ ...upload, id: "m1", source: "uploaded" }]);
    await service.save("acct", "ws", "brand-1", { ...base, mediaAssetIds: ["m1"] });
    expect(versions[0]!.mediaSource).toBe("owner");
  });

  it("placeholder artwork (server null) with media persists else-stock exact, caption ignored", async () => {
    const { service, versions } = makeService([upload]);
    await service.save("acct", "ws", "brand-1", {
      ...base, mediaAssetIds: ["template-m1"],
      caption: `${base.caption}\n\nSample imagery · Licensed stock · Jane Doe`,
      __mediaSource: null,
    });
    expect(versions[0]!.mediaSource).toBe("stock");
    expect(versions[0]!.mediaAttribution).toBe("Licensed stock");
  });

  it("client-spoofed mediaSource is ignored (admission strips the caption line; no media, no source)", async () => {
    const { service, versions } = makeService([]);
    await service.save("acct", "ws", "brand-1", {
      ...base, mediaSource: "owner",
      caption: `${base.caption}\n\nSample imagery · Licensed stock · Jane Doe`,
    });
    // Not "owner" (spoof) and not derived stock: admission
    // repair strips the Sample line before save — exactly why
    // provenance must be structured/server-set, not caption text.
    expect(versions[0]!.mediaSource).toBe("none");
    expect(versions[0]!.content).not.toContain("Sample imagery");
  });
});
