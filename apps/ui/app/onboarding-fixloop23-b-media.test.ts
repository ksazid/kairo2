/** Fixloop23 Slice B (ui): content-read label parity
 *  fresh acquisition (procurement/licensor/
 *  supplier/contributor/freelancer/rights-holder/
 *  creative-commons) Sample imagery (never Your
 *  photo, never AI image), model-generated/
 *  rendered-visual/prompt-visual AI image, legit
 *  camera/storage Your photo. No ui.css change;
 *  label text only. Builder tests only, local,
 *  flag OFF. */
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

describe("content read label parity (loop23 B)", () => {
  it.each(SECTOR_COPY)(
    "acquisition/provision is Sample imagery: %s", (copy) => {
      for (const line of ["Procurement: Velmora",
        "Licensor: Velmora", "Supplier: Velmora",
        "Contributor: Velmora", "Freelancer: Jane Doe",
        "Rights holder: Velmora", "Creative Commons image",
        "Commissioned imagery", "Library imagery",
        "Agency-supplied image", "With courtesy of Velmora",
        "Thank you to Velmora"]) {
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

  it.each(["model-generated", "Rendered visual",
    "Prompt visual", "Model: Velmora",
    "Unknown provider image"])(
    "GenAI caption %s is AI image", (line) => {
      for (const copy of SECTOR_COPY) {
        const [item] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(item!.mediaSource, line).toBe("ai");
        expect(item!.mediaLabel, line).toBe("AI image");
      }
    });

  it.each(["Lexar JumpDrive", "Sony Tough"])(
    "legit %s is Your photo", (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource).toBe("owner");
      expect(item!.mediaLabel).toBe("Your photo");
    });
});
