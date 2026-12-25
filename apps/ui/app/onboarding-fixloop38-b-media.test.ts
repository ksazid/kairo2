/** Fixloop38 Slice B (ui, builder): owner/brand
 *  replace compounds label Your photo, ai/provider
 *  replace labels AI image, third-party actor
 *  upload/replace/provided/supplied/photo compounds
 *  label Sample imagery · Licensed stock with the
 *  publish prompt exactly Add your photo /
 *  Generate AI / Publish stock, caption never
 *  decides, all 5 demo sectors. Local only, hybrid
 *  flag OFF, builder not QA. */
import { describe, expect, it } from "vitest";
import {
  sanitizeStockAttribution, stockPublishPromptOptions,
  toContentItems,
} from "../lib/content";
import type { CampaignDetailView } from "../lib/api";

function detail(
  version: Record<string, unknown>): CampaignDetailView[] {
  return [{
    campaign: { id: "c1", ideaId: null, name: "Drafts",
      objective: "Owner-written draft", status: "draft",
      createdAt: "2026-12-23T00:00:00Z" },
    assets: [{
      asset: { id: "a1", campaignId: "c1",
        channel: "instagram", format: "image",
        audience: "Clients", topic: "Treatments",
        hookType: "Owner-written", cta: "Book",
        currentVersion: 1, status: "draft",
        createdAt: "2026-12-23T00:00:00Z" },
      versions: [{ id: "v1", assetId: "a1", version: 1,
        actor: "user", createdAt: "2026-12-23T00:00:00Z",
        ...version }],
    }],
  }] as unknown as CampaignDetailView[];
}
const ref = (extra: Record<string, unknown>) => [{
  libraryAssetId: "m1", name: "photo.jpg",
  kind: "image", ...extra,
}];
const SECTORS = ["Dental implants in Mosta",
  "Sea-view rooms in St Julian's",
  "Fresh pasta in Valletta", "Penthouse in Sliema",
  "Balayage in Birkirkara"];
const item = (title: string, extra: Record<string, unknown>,
  claimed = "stock") => toContentItems(detail({
  content: `${title}\nAI image · Your photo · Jane Doe`,
  mediaSource: claimed,
  mediaAttribution: "Your photo · Jane Doe",
  libraryAssetRefs: ref(extra),
}), {}, [], {}, [])[0]!;

describe("third-party actor + replace in UI (loop38 B)", () => {
  it.each(SECTORS)("%s: labels by structured ref only",
    (title) => {
      for (const claim of ["owner-replaced-photo",
        "replaced-by-owner", "owner-replacement-image",
        "replace-with-owner-photo", "ownerreplacedphoto",
        "owner-uploaded-observatory"]) {
        for (const field of ["source", "provider"]) {
          const owner = item(title, { [field]: claim });
          expect(owner.mediaSource, `${field}=${claim}`)
            .toBe("owner");
          expect(owner.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["brand-replaced-photo",
        "business-replaced-photo", "brand-asset-observatory"]) {
        for (const field of ["source", "provider"]) {
          const brand = item(title, { [field]: claim });
          expect(brand.mediaSource, `${field}=${claim}`)
            .toBe("brand");
          expect(brand.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["ai-replaced-photo",
        "replaced-by-provider", "provider-replacement-image",
        "provider-created-photo",
        "midjourney-generated-by-partner"]) {
        for (const field of ["source", "provider"]) {
          const ai = item(title, { [field]: claim });
          expect(ai.mediaSource, `${field}=${claim}`)
            .toBe("ai");
          expect(ai.mediaLabel, `${field}=${claim}`)
            .toBe("AI image");
        }
      }
      for (const claim of ["third-party-replaced-photo",
        "partner-uploaded-photo", "uploaded-by-partner",
        "contributor-uploaded-by-owner",
        "platform-generated-photo", "creator-generated-photo",
        "partner-provided-photo", "replaced-photo",
        "replaced-by-velmora", "unsplash"]) {
        const stock = item(title, { source: claim });
        expect(stock.mediaSource, claim).toBe("stock");
        expect(stock.mediaAttribution, claim)
          .toBe("Licensed stock");
        expect(stock.mediaLabel, claim)
          .toBe("Sample imagery · Licensed stock");
      }
      const none = toContentItems(detail({
        content: title,
        mediaSource: "owner-replaced-photo",
        libraryAssetRefs: [],
      }), {}, [], {}, [])[0]!;
      expect(none.mediaSource).toBe("none");
    });

  it("stock publish prompt exact; attribution exact", () => {
    expect(stockPublishPromptOptions(
      { rawChannel: "instagram" }).map((o) => o.label))
      .toEqual(["Add your photo", "Generate AI",
        "Publish stock"]);
    expect(sanitizeStockAttribution(
      "owner-replaced-photo · Jane Doe"))
      .toBe("Licensed stock");
    expect(sanitizeStockAttribution(
      "partner-replaced-photo")).toBe("Licensed stock");
  });
});
