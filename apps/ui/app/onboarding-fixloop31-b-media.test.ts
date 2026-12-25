/** Fixloop31 Slice B (ui, builder): stock attribution
 *  displays exactly Licensed stock with no claim tail
 *  in all 5 demo sectors; explicit upload Your photo,
 *  explicit generate AI image, stock publish prompt
 *  Add your photo / Generate AI / Publish stock kept.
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
  libraryAssetId: "m1", name: "photo.jpg", kind: "image", ...extra,
}];
const SECTORS = ["Dental implants in Mosta",
  "Sea-view rooms in St Julian's", "Fresh pasta in Valletta",
  "Penthouse in Sliema", "Balayage in Birkirkara"];
const CLAIMS = ["Our photo", "Team photo", "Clinic photo",
  "Hotel's own image", "Restaurant photo by Mario",
  "Agency listing photo", "Proprietor photo",
  "In-house photo", "Original photo", "Real photo",
  "Actual photo", "Photo taken by our team",
  "Shot on site", "Image: ours",
  "Picture courtesy of owner", "Digitally created",
  "Virtual", "Render", "Photo by Jane Doe on Unsplash"];

describe("stock attribution exactly Licensed stock in UI (loop31 B)", () => {
  it.each(SECTORS)("%s", (title) => {
    for (const claim of CLAIMS) {
      expect(sanitizeStockAttribution(claim), claim)
        .toBe("Licensed stock");
      const [stock] = toContentItems(detail({
        content: `${title}\nSample imagery · ${claim}`,
        mediaSource: "stock", mediaAttribution: claim,
        libraryAssetRefs: ref({ source: "stock" }),
      }), {}, [], {}, []);
      expect(stock!.mediaSource, claim).toBe("stock");
      expect(stock!.mediaAttribution, claim)
        .toBe("Licensed stock");
      expect(stock!.mediaLabel, claim)
        .toBe("Sample imagery · Licensed stock");
    }
  });

  it("owner/ai explicit labels and prompt unchanged", () => {
    const [owner] = toContentItems(detail({
      content: "Balayage", mediaSource: "stock",
      mediaAttribution: "Digitally created",
      libraryAssetRefs: ref({ source: "uploaded" }),
    }), {}, [], {}, []);
    expect(owner!.mediaLabel).toBe("Your photo");
    const [gen] = toContentItems(detail({
      content: "Balayage", mediaSource: "stock",
      mediaAttribution: "Our photo",
      libraryAssetRefs: ref({ source: "generated" }),
    }), {}, [], {}, []);
    expect(gen!.mediaLabel).toBe("AI image");
    expect(stockPublishPromptOptions(
      { rawChannel: "instagram" }).map((o) => o.label))
      .toEqual(["Add your photo", "Generate AI",
        "Publish stock"]);
  });
});
