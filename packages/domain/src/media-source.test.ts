import { describe, expect, it } from "vitest";
import {
  appendContentVersion, createContentAsset, createInitialContentVersion, createManualCampaign,
} from "./campaign";
import {
  contentWithoutStockAttribution, mediaSourceFromAttribution, mediaSourceLabel, resolveMediaSource,
} from "./media-source";

const stockCaption = "Your guide to treatments.\n\nSample imagery · Licensed stock · Jane Doe";

function asset() {
  const campaign = createManualCampaign({
    id: "c1", workspaceId: "w1", brandId: "b1", name: "Drafts", objective: "Owner-written draft",
    createdAt: "2026-12-23T00:00:00.000Z",
  });
  return createContentAsset({
    id: "a1", campaign, channel: "instagram", format: "image", audience: "Clients",
    topic: "Treatments", hookType: "Owner-written", cta: "Book", createdAt: "2026-12-23T00:00:00.000Z",
  });
}
function initial(content: string, extra: Record<string, unknown> = {}) {
  return createInitialContentVersion({
    id: "v1", asset: asset(), content, supportingClaimIds: [], actor: "user",
    action: "manual-edit", createdAt: "2026-12-23T00:00:00.000Z", ...extra,
  } as never);
}

describe("structured mediaSource (Slice 2)", () => {
  it("structured source wins over a stale caption line", () => {
    expect(resolveMediaSource({ mediaSource: "owner", caption: stockCaption }))
      .toEqual({ mediaSource: "owner" });
    expect(resolveMediaSource({ mediaSource: "brand", caption: stockCaption }))
      .toEqual({ mediaSource: "brand" });
    expect(mediaSourceLabel({ mediaSource: "owner" })).toBe("Your photo");
    expect(mediaSourceLabel({ mediaSource: "brand" })).toBe("Your photo");
  });

  it("caption never decides; media else-stock exact, zero refs none", () => {
    // Simplified rule: structured source only. A stock/owner
    // claim in plain or JSON caption text creates nothing.
    expect(resolveMediaSource({ content: stockCaption })).toEqual({});
    expect(resolveMediaSource({ content: JSON.stringify({ caption: stockCaption, altText: "Salon" }) }))
      .toEqual({});
    expect(resolveMediaSource({ content: "Our salon today." })).toEqual({});
    expect(resolveMediaSource({ content: stockCaption, refs: [] }))
      .toEqual({ mediaSource: "none" });
    // Media present without explicit upload/generate = stock,
    // attribution ALWAYS exactly "Licensed stock", no tail.
    expect(resolveMediaSource({ content: stockCaption, hasMedia: true }))
      .toEqual({ mediaSource: "stock", mediaAttribution: "Licensed stock" });
    expect(mediaSourceLabel(resolveMediaSource({ content: stockCaption, hasMedia: true })))
      .toBe("Sample imagery · Licensed stock");
  });

  it("setup attribution maps to the same label wording", () => {
    // Attribution text alone is never owner/brand: else-stock exact.
    expect(mediaSourceFromAttribution("Your photo"))
      .toEqual({ mediaSource: "stock", mediaAttribution: "Licensed stock" });
    expect(mediaSourceLabel(mediaSourceFromAttribution("Licensed stock · Jane Doe")))
      .toBe("Sample imagery · Licensed stock");
    expect(mediaSourceLabel(mediaSourceFromAttribution("Licensed stock · Jane Doe")))
      .toBe(mediaSourceLabel(resolveMediaSource({ content: stockCaption, hasMedia: true })));
  });

  it("migrates legacy stock onto the next written version and inherits it", () => {
    const v1 = initial(stockCaption, { libraryAssetRefs: [{ libraryId: "lib", libraryAssetId: "stock-1", libraryName: "Stock", provider: "manual", externalId: "stock-1", name: "stock.jpg", kind: "image", mimeType: "image/jpeg", indexedAt: "2026-12-23T00:00:00.000Z" }] });
    expect(v1.mediaSource).toBe("stock");
    expect(v1.mediaAttribution).toBe("Licensed stock");
    const a = { ...asset(), currentVersion: 1 };
    const v2 = appendContentVersion({
      id: "v2", asset: a, parent: v1, expectedVersion: 1,
      // Caption line edited away: structured source must survive.
      content: "Your guide to treatments, updated.", supportingClaimIds: [],
      actor: "user", action: "manual-edit", createdAt: "2026-12-23T01:00:00.000Z",
    });
    expect(v2.mediaSource).toBe("stock");
    expect(v2.mediaAttribution).toBe("Licensed stock");
  });

  it("genuine owner ref replaces stock; explicit null clears without re-deriving", () => {
    const v1 = initial(stockCaption);
    const a = { ...asset(), currentVersion: 1 };
    // QA e78a852 B.2: a claimed owner source over zero refs is
    // "none" — owner requires a genuine owner ref.
    const claimedOnly = appendContentVersion({
      id: "v2", asset: a, parent: v1, expectedVersion: 1,
      content: contentWithoutStockAttribution(v1.content), supportingClaimIds: [],
      actor: "user", action: "asset-selection", mediaSource: "owner",
      createdAt: "2026-12-23T01:00:00.000Z",
    });
    expect(claimedOnly.mediaSource).toBe("none");
    const owner = appendContentVersion({
      id: "v2", asset: a, parent: v1, expectedVersion: 1,
      content: contentWithoutStockAttribution(v1.content), supportingClaimIds: [],
      actor: "user", action: "asset-selection", mediaSource: "owner",
      libraryAssetRefs: [{ libraryId: "lib", libraryAssetId: "m1", libraryName: "Kairo Media",
        provider: "manual", externalId: "m1", name: "mine.jpg", kind: "image",
        mimeType: "image/jpeg", source: "uploaded", indexedAt: "2026-12-23T00:00:00.000Z" }],
      createdAt: "2026-12-23T01:00:00.000Z",
    });
    expect(owner.mediaSource).toBe("owner");
    expect(owner.mediaAttribution).toBeUndefined();
    // Caption copy is preserved unstripped; structured
    // owner source (not caption text) decides provenance.
    expect(owner.content).toBe(stockCaption);
    const cleared = appendContentVersion({
      id: "v2", asset: a, parent: v1, expectedVersion: 1,
      content: v1.content, supportingClaimIds: [],
      actor: "user", action: "asset-selection", mediaSource: null,
      createdAt: "2026-12-23T01:00:00.000Z",
    });
    expect(cleared.mediaSource).toBe("none");
  });

  it("preserves caption copy inside JSON content, keeping metadata", () => {
    const stripped = contentWithoutStockAttribution(
      JSON.stringify({ caption: stockCaption, altText: "Salon interior" }));
    expect(JSON.parse(stripped)).toEqual({ caption: stockCaption, altText: "Salon interior" });
  });
});
