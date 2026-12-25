/** Fixloop41 Slice B (ui, builder): explicit
 *  owner/brand scene labels Your photo,
 *  ai/provider guard tail labels AI image,
 *  hyphenated multi-word role actor labels Sample
 *  imagery · Licensed stock with the publish
 *  prompt exactly Add your photo / Generate AI /
 *  Publish stock, caption never decides, all 5
 *  demo sectors. Local only, hybrid flag OFF,
 *  builder not QA. */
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

describe("hyphen role actor in UI (loop41 B)", () => {
  it.each(SECTORS)("%s: labels by structured ref only",
    (title) => {
      for (const claim of ["owner-uploaded-photo",
        "uploaded-observatory-photo",
        "owner-uploaded-head-chef",
        "uploaded-head-chef-photo",
        "owner-uploaded-house-keeping-supervisor",
        "front-desk-uploaded-by-owner",
        "uploaded-by-front-desk"]) {
        for (const field of ["source", "provider"]) {
          const owner = item(title, { [field]: claim });
          expect(owner.mediaSource, `${field}=${claim}`)
            .toBe("owner");
          expect(owner.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["brand-asset-photo",
        "brand-asset-head-chef",
        "brand-asset-house-keeping-supervisor"]) {
        for (const field of ["source", "provider"]) {
          const brand = item(title, { [field]: claim });
          expect(brand.mediaSource, `${field}=${claim}`)
            .toBe("brand");
          expect(brand.mediaLabel, `${field}=${claim}`)
            .toBe("Your photo");
        }
      }
      for (const claim of ["ai-generated-observatory",
        "ai-generated-by-front-desk-manager",
        "generated-by-ai-front-desk-manager",
        "midjourney-generated-by-front-desk-manager",
        "customer-service-ai-generated-photo"]) {
        for (const field of ["source", "provider"]) {
          const ai = item(title, { [field]: claim });
          expect(ai.mediaSource, `${field}=${claim}`)
            .toBe("ai");
          expect(ai.mediaLabel, `${field}=${claim}`)
            .toBe("AI image");
        }
      }
      for (const claim of [
        "front-desk-manager-uploaded-photo",
        "duty-manager-replaced-image",
        "head-chef-generated-photo",
        "guest-relations-manager-uploaded",
        "sales-manager-uploaded-by-owner",
        "uploaded-by-front-desk-manager",
        "house-keeping-supervisor-replaced",
        "social-media-manager-uploaded",
        "property-manager-uploaded",
        "clinic-manager-generated",
        "owner-uploaded-by-front-desk-manager",
        "front-desk-manager-generated-by-ai",
        "owner-uploaded-front-desk-manager",
        "customer-uploaded-photo",
        "frontdeskmanageruploadedphoto",
        "frontDeskManagerUploadedPhoto",
        "front desk manager uploaded photo",
        "Source: front-desk-manager-uploaded-photo",
        "unsplash"]) {
        const stock = item(title, { source: claim });
        expect(stock.mediaSource, claim).toBe("stock");
        expect(stock.mediaAttribution, claim)
          .toBe("Licensed stock");
        expect(stock.mediaLabel, claim)
          .toBe("Sample imagery · Licensed stock");
      }
      const none = toContentItems(detail({
        content: title,
        mediaSource: "front-desk-manager-uploaded-photo",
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
      "owner-uploaded-photo · Jane Doe"))
      .toBe("Licensed stock");
    expect(sanitizeStockAttribution(
      "front-desk-manager-uploaded-photo"))
      .toBe("Licensed stock");
  });
});
