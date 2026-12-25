/** Fixloop26 Slice B (ui): content-read label parity
 *  external/AI cues (partner/courtesy/PR-kit/
 *  publicity/unnamed/anonymous/community/
 *  collateral/no-credit/not-our/illustrative/
 *  placeholder/reference/thanks) Sample imagery,
 *  never Your photo; neural-model/software-avatar/
 *  CGI/generative/virtual/digital-human AI image;
 *  legit person/camera Your photo; stock publish
 *  prompt exactly Add your photo / Generate AI /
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
const STOCK_LINES = [
  "Partner image", "Photo from our partner",
  "Image courtesy of Jane Doe", "PR kit",
  "Publicity photo", "Unnamed photographer",
  "Anonymous image", "Community image",
  "Marketing collateral", "No credit given",
  "External image", "Not our photo",
  "Illustrative image", "Placeholder image",
  "Reference image", "Thanks to Jane Doe",
];
const AI_LINES = [
  "Neural model", "Made with a neural model",
  "Software avatar", "CGI image", "Generative image",
  "Virtual avatar", "Digital human",
];

describe("content read label parity (loop26 B)", () => {
  it.each(SECTOR_COPY)(
    "external cue is Sample imagery: %s", (copy) => {
      for (const line of STOCK_LINES) {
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
        const [jsonItem] = toContentItems(detail({
          content: JSON.stringify({
            caption: copy, partner: "Jane Doe" }),
          mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(jsonItem!.mediaSource).toBe("stock");
        expect(jsonItem!.mediaLabel).toContain("Sample imagery");
      }
    });

  it.each(AI_LINES)("AI cue %s is AI image", (line) => {
    for (const copy of SECTOR_COPY) {
      const [item] = toContentItems(detail({
        content: `${copy}\n${line}`, mediaSource: "owner",
        libraryAssetRefs: ref({ source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, line).toBe("ai");
      expect(item!.mediaLabel, line).toBe("AI image");
    }
    const [jsonItem] = toContentItems(detail({
      content: JSON.stringify({
        caption: SECTOR_COPY[0], neuralModel: "Velmora" }),
      mediaSource: "owner",
      libraryAssetRefs: ref({ source: "uploaded" }),
    }), {}, [], {}, []);
    expect(jsonItem!.mediaSource).toBe("ai");
    expect(jsonItem!.mediaLabel).toBe("AI image");
  });

  it.each([
    ["Photo by Jane Doe", { source: "uploaded" }],
    ["Creator: Jane Doe", { source: "uploaded" }],
    ["Software: Photoshop", { source: "uploaded" }],
    ["Camera: Sony A7 IV", { source: "uploaded" }],
    ["Courtesy of our team", { source: "uploaded" }],
    ["Thanks to Lexar JumpDrive", { source: "uploaded" }],
    ["Virtual tour of the hotel", { source: "uploaded" }],
    ["Copy.", { source: "uploaded" }],
  ] as const)("legit %s is Your photo", (line, extra) => {
    const [item] = toContentItems(detail({
      content: line === "Copy." ? line : `Copy.\n${line}`,
      mediaSource: "owner",
      libraryAssetRefs: ref({ ...extra }),
    }), {}, [], {}, []);
    expect(item!.mediaSource, line).toBe("owner");
    expect(item!.mediaLabel, line).toBe("Your photo");
  });

  it("stock publish prompt exactly three options", () => {
    expect(stockPublishPromptOptions({
      rawChannel: "instagram",
    }).map((o) => o.label)).toEqual([
      "Add your photo", "Generate AI", "Publish stock",
    ]);
    expect(stockPublishPromptOptions({
      rawChannel: "facebook",
    }).map((o) => o.label)).toEqual([
      "Add your photo", "Generate AI", "Publish stock",
    ]);
  });
});
