/** Fixloop29 Slice B (ui, MAKE EASY): caption never
 *  decides; structured upload Your photo, explicit
 *  generate AI image, everything else Sample
 *  imagery; stock publish prompt
 *  exactly Add your photo / Generate AI /
 *  Publish stock. Builder tests only, local,
 *  flag OFF. */
import { describe, expect, it } from "vitest";
import {
  stockPublishPromptOptions, toContentItems,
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
const SECTOR_COPY = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta", "Penthouse for sale in Attard",
  "Balayage in Birkirkara",
];
const CAPTIONS = [
  "Photo taken by our supplier", "Virtual concierge",
  "This is a CGI image", "Supplier photo",
  "Made with Midjourney", "AI image", "Your photo",
  "A client sent us this selfie",
];

describe("content read structured only (loop29 B)", () => {
  it.each(SECTOR_COPY)("caption ignored: %s", (copy) => {
    for (const line of CAPTIONS) {
      const [owner] = toContentItems(detail({
        content: `${copy}\n${line}`, mediaSource: "owner",
        libraryAssetRefs: ref({ source: "uploaded" }),
      }), {}, [], {}, []);
      expect(owner!.mediaSource, line).toBe("owner");
      expect(owner!.mediaLabel, line).toBe("Your photo");
      const [gen] = toContentItems(detail({
        content: `${copy}\n${line}`, mediaSource: "owner",
        libraryAssetRefs: ref({ source: "generated" }),
      }), {}, [], {}, []);
      expect(gen!.mediaSource, line).toBe("ai");
      expect(gen!.mediaLabel, line).toBe("AI image");
      for (const refs of [ref({ source: "stock" }), ref({})]) {
        const [stock] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: refs,
        }), {}, [], {}, []);
        expect(stock!.mediaSource, line).toBe("stock");
        expect(stock!.mediaLabel, line)
          .toContain("Sample imagery");
      }
    }
    const [json] = toContentItems(detail({
      content: JSON.stringify({
        caption: copy, developerRender: true,
        virtualConcierge: true }),
      mediaSource: "owner",
      libraryAssetRefs: ref({}),
    }), {}, [], {}, []);
    expect(json!.mediaSource).toBe("stock");
    expect(json!.mediaLabel).toContain("Sample imagery");
  });

  it("stock publish prompt exactly three options", () => {
    for (const rawChannel of ["instagram", "facebook"] as const) {
      expect(stockPublishPromptOptions({ rawChannel })
        .map((o) => o.label)).toEqual([
        "Add your photo", "Generate AI", "Publish stock",
      ]);
    }
  });
});
