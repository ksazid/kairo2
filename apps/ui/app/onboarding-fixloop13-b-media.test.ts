/** Fixloop13 Slice B (QA 9270369 B, ui): novel/unknown
 *  GenAI provider refs and glued caption labels read as
 *  AI image on the content surface, never Your photo.
 *  Builder tests only, local, flag OFF. */
import { describe, expect, it } from "vitest";
import { toContentItems } from "../lib/content";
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

describe("content read novel/unknown provider parity (9270369 B)", () => {
  it.each(["NovelAI", "Civitai", "ComfyUI", "Luma Ray 3",
    "Zynth", "image generator"])(
    "provider %s over uploaded claim is AI image", (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("ai");
      expect(item!.mediaLabel, provider).toBe("AI image");
    });

  it.each(["AIcrafted", "HeyGenavatar", "VisualbyFotor",
    "MadeinSynthesia", "Visual created using Luma Ray 3"])(
    "glued/versioned caption %s is AI image", (line) => {
      const [item] = toContentItems(detail({
        content: `Copy.\n${line}`, mediaSource: "stock",
        libraryAssetRefs: ref({ provider: "manual" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("ai");
      expect(item!.mediaLabel, line).toBe("AI image");
    });

  it("genuine owner ref still Your photo", () => {
    const [item] = toContentItems(detail({
      content: "Copy.", mediaSource: "stock",
      libraryAssetRefs: ref({ provider: "manual", source: "uploaded" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).toBe("owner");
    expect(item!.mediaLabel).toBe("Your photo");
  });
});
