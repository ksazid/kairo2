/** Fixloop14 Slice B (QA 5c718e5 B, ui): novel/versioned/
 *  glued GenAI provider refs and caption labels read as
 *  AI image on the content surface, never Your photo;
 *  legit editing/storage providers keep owner/stock.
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

describe("content read novel/versioned provider parity (5c718e5 B)", () => {
  it.each(["CapCut", "Remini", "InVideo", "FaceApp",
    "Prisma", "Tavus", "CogVideoX-5B", "Vidu Q2",
    "Veo 3.1 Fast", "Sora 2 Pro", "Luma Dream Machine",
    "Kling Elements", "Zynth"])(
    "provider %s over uploaded claim is AI image", (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("ai");
      expect(item!.mediaLabel, provider).toBe("AI image");
    });

  it.each(["CapCut", "CapCutvideo", "VisualbyPrisma",
    "CogVideoX-5B", "Luma Dream Machine",
    "Made with Tavus", "AI-generated in Photoshop"])(
    "caption label %s is AI image", (line) => {
      const [item] = toContentItems(detail({
        content: `Copy.\n${line}`, mediaSource: "stock",
        libraryAssetRefs: ref({ provider: "manual" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("ai");
      expect(item!.mediaLabel, line).toBe("AI image");
    });

  it.each(["google-photos", "Lightroom", "Photoshop",
    "WhatsApp", "scanner"])(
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
      content: "Copy.\nMade with Photoshop",
      mediaSource: "stock",
      libraryAssetRefs: ref({ provider: "manual" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).not.toBe("ai");
  });
});
