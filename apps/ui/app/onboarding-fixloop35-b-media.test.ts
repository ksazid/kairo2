/** Fixloop35 Slice B (ui, builder): explicit upload/
 *  brand media-tail compounds label Your photo in
 *  source or provider, customer/client/staff upload
 *  labels Sample imagery · Licensed stock with the
 *  publish prompt exactly Add your photo / Generate
 *  AI / Publish stock, generate labels AI image,
 *  caption never decides, all 5 demo sectors.
 *  Local only, hybrid flag OFF, builder not QA. */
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

describe("upload compounds in UI (loop35 B)", () => {
  it.each(SECTORS)("%s: labels by structured ref only",
    (title) => {
      for (const claim of ["photo_uploaded",
        "uploaded-image", "owner-upload-photo",
        "upload_by_owner", "uploaded-by-the-owner"]) {
        for (const field of ["source", "provider"]) {
          const owner = item(title, { [field]: claim });
          expect(owner.mediaSource, `${field}=${claim}`)
            .toBe("owner");
          expect(owner.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["brand-uploaded-photo",
        "brand-asset-photo"]) {
        for (const field of ["source", "provider"]) {
          const brand = item(title, { [field]: claim });
          expect(brand.mediaSource, `${field}=${claim}`)
            .toBe("brand");
          expect(brand.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["customer-uploaded-photo",
        "client-upload", "staff-uploaded-photo",
        "unsplash"]) {
        const stock = item(title, { source: claim });
        expect(stock.mediaSource, claim).toBe("stock");
        expect(stock.mediaAttribution, claim)
          .toBe("Licensed stock");
        expect(stock.mediaLabel, claim)
          .toBe("Sample imagery · Licensed stock");
      }
      const gen = item(title,
        { provider: "generated-photo" });
      expect(gen.mediaSource).toBe("ai");
      expect(gen.mediaLabel).toBe("AI image");
      const none = toContentItems(detail({
        content: title, mediaSource: "photo_uploaded",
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
      "photo_uploaded · Jane Doe")).toBe("Licensed stock");
    expect(sanitizeStockAttribution(
      "brand-asset-photo")).toBe("Licensed stock");
  });
});
