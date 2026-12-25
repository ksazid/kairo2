/** Fixloop30 Slice B (ui, builder): stock attribution
 *  Your/Brand/Owner/AI heads display as Licensed
 *  stock; explicit upload Your photo, explicit
 *  generate AI image, stock publish prompt preserved.
 *  Local only, flag OFF, builder not QA. */
import { describe, expect, it } from "vitest";
import {
  sanitizeStockAttribution, stockPublishPromptOptions,
  toContentItems,
} from "../lib/content";
import type { CampaignDetailView } from "../lib/api";

function detail(version: Record<string, unknown>): CampaignDetailView[] {
  return [{
    campaign: { id: "c1", ideaId: null, name: "Drafts",
      objective: "Owner-written draft", status: "draft",
      createdAt: "2026-12-23T00:00:00Z" },
    assets: [{
      asset: { id: "a1", campaignId: "c1", channel: "instagram",
        format: "image", audience: "Clients", topic: "Treatments",
        hookType: "Owner-written", cta: "Book", currentVersion: 1,
        status: "draft", createdAt: "2026-12-23T00:00:00Z" },
      versions: [{ id: "v1", assetId: "a1", version: 1,
        actor: "user", createdAt: "2026-12-23T00:00:00Z",
        ...version }],
    }],
  }] as unknown as CampaignDetailView[];
}
const ref = (extra: Record<string, unknown>) => [{
  libraryAssetId: "m1", name: "salon.jpg", kind: "image", ...extra,
}];
const HEADS = ["Your photo", "Brand photo", "Owner photo",
  "AI image", "AI-generated photo", "YourPhoto",
  "Licensed stock · Your photo"];

describe("stock attribution heads in UI (loop30 B)", () => {
  it.each(HEADS)("%s displays Licensed stock", (head) => {
    expect(sanitizeStockAttribution(head))
      .toBe("Licensed stock");
    const [stock] = toContentItems(detail({
      content: `Balayage in Birkirkara\n${head}`,
      mediaSource: "stock", mediaAttribution: head,
      libraryAssetRefs: ref({ source: "stock" }),
    }), {}, [], {}, []);
    expect(stock!.mediaSource).toBe("stock");
    expect(stock!.mediaAttribution).toBe("Licensed stock");
    expect(stock!.mediaLabel)
      .toBe("Sample imagery · Licensed stock");
  });

  it("owner/ai explicit labels and prompt unchanged", () => {
    const [owner] = toContentItems(detail({
      content: "Balayage", mediaSource: "stock",
      mediaAttribution: "AI image",
      libraryAssetRefs: ref({ source: "uploaded" }),
    }), {}, [], {}, []);
    expect(owner!.mediaLabel).toBe("Your photo");
    const [gen] = toContentItems(detail({
      content: "Balayage", mediaSource: "stock",
      mediaAttribution: "Your photo",
      libraryAssetRefs: ref({ source: "generated" }),
    }), {}, [], {}, []);
    expect(gen!.mediaLabel).toBe("AI image");
    expect(stockPublishPromptOptions(
      { rawChannel: "instagram" }).map((o) => o.label))
      .toEqual(["Add your photo", "Generate AI",
        "Publish stock"]);
  });
});
