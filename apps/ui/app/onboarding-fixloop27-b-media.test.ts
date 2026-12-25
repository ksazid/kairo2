/** Fixloop27 Slice B (ui): content-read label parity
 *  handout/web cues (press/PR/media handout,
 *  partner photo, community member, supplied venue,
 *  provided developer, reposted guest, web, no
 *  attribution, illustration, temporary placeholder,
 *  not-actual) Sample imagery, never Your photo;
 *  virtual/digital presenter/spokesperson,
 *  foundation model, generative fill AI image;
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
  "Press handout", "PR handout", "Media handout",
  "Partner photo", "Community member photo",
  "Supplied venue photo", "Provided developer photo",
  "Reposted guest photo", "Web image",
  "Image from web", "No attribution",
  "Illustration", "Illustration by Jane Doe",
  "Temporary placeholder", "Not actual photo",
  "This is not the actual photo",
];
const AI_LINES = [
  "Virtual presenter", "Digital presenter",
  "Virtual spokesperson", "Digital spokesperson",
  "Presenter: virtual", "Foundation model",
  "Made with a foundation model", "Generative fill",
  "Generative Fill image",
];

describe("content read label parity (loop27 B)", () => {
  it.each(SECTOR_COPY)(
    "handout/web cue is Sample imagery: %s", (copy) => {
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
            caption: copy, handout: "Jane Doe" }),
          mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(jsonItem!.mediaSource).toBe("stock");
        expect(jsonItem!.mediaLabel).toContain("Sample imagery");
      }
    });

  it.each(AI_LINES)("presenter/foundation/fill AI cue %s is AI image", (line) => {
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
        caption: SECTOR_COPY[0], virtualPresenter: "Velmora" }),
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
    ["Our presenter", { source: "uploaded" }],
    ["Illustration by our team", { source: "uploaded" }],
    ["Handout photo by our team", { source: "uploaded" }],
    ["Foundation image", { source: "uploaded" }],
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
