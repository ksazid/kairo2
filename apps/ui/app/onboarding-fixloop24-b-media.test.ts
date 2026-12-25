/** Fixloop24 Slice B (ui): content-read label parity
 *  default-deny acquisition (vendor/partner/origin/
 *  provisioned/external/unknown-source) Sample
 *  imagery (never Your photo, never AI image),
 *  explicit disclosure (algorithmic/synthesised/
 *  AI-generated) AI image, unknown provider
 *  (engine/software/Velmora-made) Sample imagery,
 *  legit
 *  person/camera/storage Your photo. No ui.css
 *  change; label text only. Builder tests only,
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

describe("content read label parity (loop24 B)", () => {
  it.each(SECTOR_COPY)(
    "default-deny acquisition is Sample imagery: %s", (copy) => {
      for (const line of ["Vendor: Velmora",
        "Partner: Velmora", "Origin: Velmora",
        "Provisioned by Velmora", "External image",
        "Unknown source image", "Photographer: Velmora",
        "User-generated image"]) {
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
          expect(item!.mediaLabel, line).not.toBe("AI image");
        }
      }
    });

  it.each(["Algorithmic visual",
    "Synthesised visual", "AI-generated image",
    "Made with GenAI"])(
    "explicit disclosure %s is AI image", (line) => {
      for (const copy of SECTOR_COPY) {
        const [item] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(item!.mediaSource, line).toBe("ai");
        expect(item!.mediaLabel, line).toBe("AI image");
      }
    });

  it.each(["Engine: Velmora", "Velmora-made",
    "Unknown creator image", "Software: Velmora"])(
    "unknown provider %s is Sample imagery", (line) => {
      for (const copy of SECTOR_COPY) {
        const [item] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(item!.mediaSource, line).toBe("stock");
        expect(item!.mediaLabel, line)
          .toContain("Sample imagery");
      }
    });

  it.each([
    ["Photo by Jane Doe", { source: "uploaded" }],
    ["Software: Photoshop", { source: "uploaded" }],
    ["Camera: Sony A7 IV", { source: "uploaded" }],
    ["Copy.", { provider: "Lexar JumpDrive",
      source: "uploaded" }],
    ["Copy.", { provider: "Sony Tough",
      source: "uploaded" }],
  ] as const)("legit %s is Your photo", (line, extra) => {
    const [item] = toContentItems(detail({
      content: line === "Copy." ? line : `Copy.\n${line}`,
      mediaSource: "owner",
      libraryAssetRefs: ref({ ...extra }),
    }), {}, [], {}, []);
    expect(item!.mediaSource, line).toBe("owner");
    expect(item!.mediaLabel, line).toBe("Your photo");
  });
});
