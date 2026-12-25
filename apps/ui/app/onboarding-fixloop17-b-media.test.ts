/** Fixloop17 Slice B (QA bb66961 B, ui): visual label
 *  CONTENT check -- new separators/synonyms and AI
 *  disclosure heads read AI image on the content
 *  surface in all sectors, never Sample imagery;
 *  legit camera/storage/person credits keep Your
 *  photo; JSON visual_caption/attribution_line/nested
 *  label AI. Builder tests only, local, flag OFF. */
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
const SECTOR_COPY = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta", "Penthouse for sale in Attard",
  "Balayage in Birkirkara",
];

describe("content read label parity (bb66961 B)", () => {
  it.each(SECTOR_COPY)(
    "AI image — Velmora is AI image, not Sample imagery: %s",
    (copy) => {
      for (const refs of [
        ref({ source: "stock" }),
        ref({ source: "uploaded" }),
        ref({ provider: "manual" }),
      ]) {
        const [item] = toContentItems(detail({
          content: `${copy}\nAI image — Velmora`,
          mediaSource: "stock", libraryAssetRefs: refs,
        }), {}, [], {}, []);
        expect(item!.mediaSource, copy).toBe("ai");
        expect(item!.mediaLabel, copy).toBe("AI image");
        expect(item!.mediaLabel, copy)
          .not.toContain("Sample imagery");
      }
    });

  it.each(["Credit; Velmora", "Credit, Velmora",
    "Credit » Velmora", "Credit @ Velmora", "Credit # Velmora",
    "Credit :: Velmora", "Credit || Velmora", "Credit => Velmora",
    "Content credit: Velmora", "Attributed to Velmora",
    "Image source: Velmora",
    "Shot by Velmora", "Generative image",
    "Generative image — Velmora", "Sample imagery; Velmora"])(
    "caption label %s is AI image", (line) => {
      const [item] = toContentItems(detail({
        content: `Copy.\n${line}`, mediaSource: "stock",
        libraryAssetRefs: ref({ source: "stock" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("ai");
      expect(item!.mediaLabel, line).toBe("AI image");
    });

  it.each([
    JSON.stringify({ visual_caption: "Copy.\nCredit — Velmora" }),
    JSON.stringify({ caption: "Copy.", attribution_line: "Velmora" }),
    JSON.stringify({ caption: "Copy.",
      media: { attribution: { line: "Velmora" } } }),
  ])("JSON content label is AI image: %s", (content) => {
    const [item] = toContentItems(detail({
      content, mediaSource: "stock",
      libraryAssetRefs: ref({ source: "stock" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).toBe("ai");
    expect(item!.mediaLabel).toBe("AI image");
  });

  it.each(["Leica SL3", "Fujifilm GFX", "GoPro Hero", "Nikon Zf",
    "Sony Alpha", "DJI Mavic 3", "Panasonic S5II", "Ricoh GR III",
    "Sigma fp", "Olympus OM-1", "pCloud Drive", "Synology Photos"])(
    "legit camera/storage %s over uploaded is Your photo",
    (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("owner");
      expect(item!.mediaLabel, provider).toBe("Your photo");
    });

  it.each(["Credit — Leica SL3", "Shot by Elena Petrova",
    "Photo by Elena Petrova", "Provided by our team"])(
    "relief caption %s keeps Your photo", (line) => {
      const [item] = toContentItems(detail({
        content: `Copy.\n${line}`, mediaSource: "owner",
        libraryAssetRefs: ref({ source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("owner");
      expect(item!.mediaLabel, line).toBe("Your photo");
    });
});
