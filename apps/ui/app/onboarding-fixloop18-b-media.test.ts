/** Fixloop18 Slice B (QA 5a107cc B, ui): visual label
 *  CONTENT check -- acquisition synonyms read Sample
 *  imagery (never Your photo), disclosure heads read
 *  AI image, legit camera/storage/person credits keep
 *  Your photo, in all sectors. Builder tests only,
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
const SECTOR_COPY = [
  "Dental implants in Mosta", "Sea-view rooms in Sliema",
  "Wood-fired pizza in Valletta", "Penthouse for sale in Attard",
  "Balayage in Birkirkara",
];

describe("content read label parity (5a107cc B)", () => {
  it.each(SECTOR_COPY)(
    "acquisition label is Sample imagery, not Your photo: %s",
    (copy) => {
      for (const line of ["Footage credit: Velmora",
        "Delivered by Velmora", "Licensed from Velmora",
        "Downloaded from Velmora", "Stock source: Velmora"]) {
        for (const refs of [
          ref({ source: "uploaded" }),
          ref({ source: "stock" }),
          ref({ provider: "manual" }),
        ]) {
          const [item] = toContentItems(detail({
            content: `${copy}\n${line}`,
            mediaSource: "owner", libraryAssetRefs: refs,
          }), {}, [], {}, []);
          expect(item!.mediaSource, line).toBe("stock");
          expect(item!.mediaLabel, line)
            .toContain("Sample imagery");
          expect(item!.mediaLabel, line).not.toBe("Your photo");
        }
      }
    });

  it.each(["Neural image", "Neural image — Velmora",
    "Gen-AI image", "Gen-AI", "A.I. image",
    "Artificial intelligence image", "Artificial intelligence",
    "AI social", "AI social image", "Machine made",
    "Machine-made image"])(
    "disclosure caption %s is AI image", (line) => {
      for (const copy of SECTOR_COPY) {
        const [item] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(item!.mediaSource, line).toBe("ai");
        expect(item!.mediaLabel, line).toBe("AI image");
      }
    });

  it.each(["Canon EOS R6 Mark II", "Canon PowerShot",
    "Sigma fp L", "Seagate", "WD My Passport", "SanDisk Extreme",
    "Lexar", "Kingston DataTraveler"])(
    "legit camera/storage %s over uploaded is Your photo",
    (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("owner");
      expect(item!.mediaLabel, provider).toBe("Your photo");
    });

  it.each(["Photo by Sofia Coppola", "Photo by Ingrid Bergman",
    "Credit — Canon EOS R6 Mark II",
    "Delivered by Jane Doe", "Imported from Google Drive"])(
    "relief caption %s keeps Your photo", (line) => {
      const [item] = toContentItems(detail({
        content: `Copy.\n${line}`, mediaSource: "owner",
        libraryAssetRefs: ref({ source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("owner");
      expect(item!.mediaLabel, line).toBe("Your photo");
    });

  it("JSON acquisition attribution is Sample imagery", () => {
    const [item] = toContentItems(detail({
      content: JSON.stringify({ caption: "Copy.",
        attribution_line: "Downloaded from Velmora" }),
      mediaSource: "owner",
      libraryAssetRefs: ref({ source: "uploaded" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).toBe("stock");
    expect(item!.mediaLabel).toContain("Sample imagery");
  });
});
