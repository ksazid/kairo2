/** Fixloop19 Slice B (QA 7178401 B, ui): visual label
 *  CONTENT + geometry CSS -- explicit acquisition reads
 *  Sample imagery (never Your photo), text-to-image
 *  reads AI image, legit storage keeps Your photo, and
 *  the Sample imagery label wraps instead of
 *  ellipsising on mobile calendar week/month and every
 *  other surface. Builder geometry screenshots:
 *  /tmp/loop19b-{desktop1280,mobile390,mobile360}.png
 *  (static harness, real ui.css; 18 labels/surface,
 *  ellipsised 0, clipped 0). Builder tests only,
 *  local, flag OFF. */
import { readFileSync } from "node:fs";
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

describe("content read label parity (7178401 B)", () => {
  it.each(SECTOR_COPY)(
    "explicit acquisition is Sample imagery, not Your photo: %s",
    (copy) => {
      for (const line of ["Procured from Velmora",
        "Rights-managed image", "Royalty-free photo",
        "Archive footage", "Library picture", "Media library",
        "Editorial image", "Syndicated from Velmora",
        "Distributed by Velmora",
        "Reproduced with permission from Velmora",
        "Borrowed from Velmora"]) {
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

  it.each(["Text-to-image", "Text to image",
    "Created with text-to-image", "Procured from GenAI"])(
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

  it.each(["Samsung T7 Shield", "ProGrade Digital",
    "Toshiba Canvio"])(
    "legit storage %s over uploaded is Your photo",
    (provider) => {
      const [item] = toContentItems(detail({
        content: "Copy.", mediaSource: "owner",
        libraryAssetRefs: ref({ provider, source: "uploaded" }),
      }), {}, [], {}, []);
      expect(item!.mediaSource, provider).toBe("owner");
      expect(item!.mediaLabel, provider).toBe("Your photo");
    });
});

describe("Sample imagery label never ellipsises (7178401 B)", () => {
  const uiCss = readFileSync(
    new URL("./ui.css", import.meta.url), "utf8");
  const mobile = uiCss.slice(
    uiCss.lastIndexOf("@media(max-width:620px)"));
  it("base label wraps; mobile calendar stock wraps + grows",
    () => {
      const base = uiCss.match(
        /\.media-source-label\{[^}]*\}/)?.[0] ?? "";
      expect(base).toContain("white-space:normal");
      expect(base).toContain("text-overflow:clip");
      expect(base).not.toContain("ellipsis");
      expect(mobile).toContain(
        '.calendar-block .media-source-label[data-media-source="stock"]');
      expect(mobile).toContain(
        '.calendar-month-grid article>div button .media-source-label[data-media-source="stock"]');
      const stockRule = mobile.match(
        /\.calendar-block \.media-source-label\[data-media-source="ai"\][\s\S]*?\{[^}]*\}/)?.[0] ?? "";
      expect(stockRule).toContain("white-space:normal");
      expect(stockRule).toContain("text-overflow:clip");
      expect(stockRule).not.toContain("ellipsis");
      expect(mobile).toContain(
        '.calendar-block:has(.media-source-label[data-media-source="stock"]){height:auto;min-height:132px}');
      expect(uiCss).toContain(
        '.calendar-block:has(.media-source-label[data-media-source="stock"]){height:auto;min-height:140px}');
      expect(mobile).not.toMatch(
        /\.media-source-label[^{]*\{[^}]*display:\s*none/);
      expect(mobile).not.toMatch(
        /\.calendar-(?:block|month-grid)[^{]*\.media-source-label[^{]*\{[^}]*text-overflow:\s*ellipsis/);
    });
});
