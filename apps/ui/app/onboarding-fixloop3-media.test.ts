/** QA e78a852 Slice B held-out (ui): content read recompute,
 *  Studio unknown photo never Your photo. Builder tests only. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toContentItems } from "../lib/content";
import type { CampaignDetailView } from "../lib/api";
import { TemplateStudio } from "./template-studio";

function detail(version: Record<string, unknown>): CampaignDetailView[] {
  return [{
    campaign: { id: "c1", ideaId: null, name: "Drafts", objective: "Owner-written draft",
      status: "draft", createdAt: "2026-12-23T00:00:00Z" },
    assets: [{
      asset: { id: "a1", campaignId: "c1", channel: "instagram", format: "image",
        audience: "Clients", topic: "Treatments", hookType: "Owner-written",
        cta: "Book", currentVersion: 1, status: "draft",
        createdAt: "2026-12-23T00:00:00Z" },
      versions: [{ id: "v1", assetId: "a1", version: 1, actor: "user",
        createdAt: "2026-12-23T00:00:00Z", ...version }],
    }],
  }] as unknown as CampaignDetailView[];
}

describe("content read recompute from refs", () => {
  it("zero-ref structured owner/stock labels do not resurrect", () => {
    const [owner] = toContentItems(detail({
      content: "Copy.\nYour photo", mediaSource: "owner", libraryAssetRefs: [],
    }), {}, [], {}, []);
    expect(owner!.mediaSource).toBe("none");
    expect(owner!.mediaLabel).toBeUndefined();
    const [stock] = toContentItems(detail({
      content: "Copy.\nSample imagery · Jane Doe", mediaSource: "stock",
      mediaAttribution: "Jane Doe", libraryAssetRefs: [],
    }), {}, [], {}, []);
    expect(stock!.mediaSource).toBe("none");
    expect(stock!.mediaLabel).toBeUndefined();
  });
  it("AI/owner refs labelled from refs, structured absent", () => {
    const [ai] = toContentItems(detail({
      content: "Copy.",
      libraryAssetRefs: [{ libraryAssetId: "m-ai", name: "salon.jpg",
        kind: "image", source: "generated", provider: "manual" }],
    }), {}, [], {}, []);
    expect(ai!.mediaSource).toBe("ai");
    expect(ai!.mediaLabel).toBe("AI image");
    const [own] = toContentItems(detail({
      content: "Copy.", mediaSource: "stock", mediaAttribution: "Jane Doe",
      libraryAssetRefs: [{ libraryAssetId: "m-own", name: "mine.jpg",
        kind: "image", source: "uploaded", provider: "manual" }],
    }), {}, [], {}, []);
    expect(own!.mediaSource).toBe("owner");
    expect(own!.mediaLabel).toBe("Your photo");
  });
});

describe("studio unknown photo", () => {
  const render = (photos: Array<Record<string, unknown>>) =>
    renderToStaticMarkup(createElement(TemplateStudio, {
      brandId: "brand-1", brand: "Test Brand",
      photos: photos as never, onSave: async () => {},
    }));
  it("absent mediaSource never says Your photo", () => {
    const html = render([{ id: "p1", name: "Mystery", previewRef: "https://x.test/a.jpg" }]);
    expect(html).not.toContain("Your photo");
  });
  it("none mediaSource never says Your photo", () => {
    const html = render([{ id: "p1", name: "Mystery",
      previewRef: "https://x.test/a.jpg", mediaSource: "none" }]);
    expect(html).not.toContain("Your photo");
  });
});
