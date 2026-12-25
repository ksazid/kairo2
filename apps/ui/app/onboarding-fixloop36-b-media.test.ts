/** Fixloop36 Slice B (ui, builder): descriptive
 *  upload/generate compounds label Your photo / AI
 *  image in source or provider, customer/client/
 *  staff/third-party upload and stock + bare-
 *  generated label Sample imagery · Licensed stock
 *  with the publish prompt exactly Add your photo /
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

describe("descriptive compounds in UI (loop36 B)", () => {
  it.each(SECTORS)("%s: labels by structured ref only",
    (title) => {
      for (const claim of ["clinic-uploaded-photo",
        "uploaded-treatment-room",
        "owner-uploaded-interior",
        "uploaded-by-owner-interior"]) {
        for (const field of ["source", "provider"]) {
          const owner = item(title, { [field]: claim });
          expect(owner.mediaSource, `${field}=${claim}`)
            .toBe("owner");
          expect(owner.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["brand-uploaded-interior",
        "brand-asset-interior"]) {
        for (const field of ["source", "provider"]) {
          const brand = item(title, { [field]: claim });
          expect(brand.mediaSource, `${field}=${claim}`)
            .toBe("brand");
          expect(brand.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["ai-generated-interior",
        "generated-treatment-image", "ai-created-photo",
        "generated-by-ai-interior", "midjourney-interior"]) {
        for (const field of ["source", "provider"]) {
          const ai = item(title, { [field]: claim });
          expect(ai.mediaSource, `${field}=${claim}`)
            .toBe("ai");
          expect(ai.mediaLabel, `${field}=${claim}`)
            .toBe("AI image");
        }
      }
      for (const claim of ["customer-uploaded-interior",
        "client-uploaded-treatment-room",
        "staff-uploaded-photo",
        "third-party-uploaded-photo",
        "stock-generated-image", "unsplash"]) {
        const stock = item(title, { source: claim });
        expect(stock.mediaSource, claim).toBe("stock");
        expect(stock.mediaAttribution, claim)
          .toBe("Licensed stock");
        expect(stock.mediaLabel, claim)
          .toBe("Sample imagery · Licensed stock");
      }
      const none = toContentItems(detail({
        content: title, mediaSource: "clinic-uploaded-photo",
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
      "clinic-uploaded-photo · Jane Doe"))
      .toBe("Licensed stock");
    expect(sanitizeStockAttribution(
      "ai-generated-interior")).toBe("Licensed stock");
  });
});
