/** Fixloop15 Slice B (QA 03b9af0 B, ui): labelled
 *  unknown-provider and versioned/glued model refs and
 *  caption labels read as AI image on the content
 *  surface, never Your photo; legit editing/storage
 *  providers keep owner/stock. Builder tests only,
 *  local, flag OFF. */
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

describe("content read labelled/legit parity (03b9af0 B)", () => {
  it.each(["Stable Video Diffusion", "Gen-3 Alpha",
    "Grok Imagine", "DomoAI 2.0", "Zynthora"])(
    "provider %s over uploaded claim is AI image", (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("ai");
      expect(item!.mediaLabel, provider).toBe("AI image");
    });

  it.each(["Source: Zynthora", "Credit: Foo Bar",
    "Image by Zynthora", "Sample imagery · Foo Bar AI",
    "AIpainted", "DomoAI 2.0"])(
    "caption label %s is AI image", (line) => {
      const [item] = toContentItems(detail({
        content: `Copy.\n${line}`, mediaSource: "stock",
        libraryAssetRefs: ref({ provider: "manual" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("ai");
      expect(item!.mediaLabel, line).toBe("AI image");
    });

  it("JSON caption label is AI image", () => {
    const [item] = toContentItems(detail({
      content: JSON.stringify(
        { caption: "Copy.\nSource: Zynthora" }),
      mediaSource: "stock",
      libraryAssetRefs: ref({ provider: "manual" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).toBe("ai");
    expect(item!.mediaLabel).toBe("AI image");
  });

  it.each(["Capture One", "DxO PhotoLab", "darktable",
    "Krita", "Audacity", "OBS Studio", "ShareX", "pCloud",
    "Proton Drive", "Synology", "Foo Photo Editor"])(
    "legit provider %s over uploaded is Your photo", (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("owner");
      expect(item!.mediaLabel, provider).toBe("Your photo");
    });

  it("legit caption label does not derive AI image", () => {
    const [item] = toContentItems(detail({
      content: "Copy.\nSource: Capture One",
      mediaSource: "stock",
      libraryAssetRefs: ref({ provider: "manual" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).not.toBe("ai");
  });
});
