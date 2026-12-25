/** Fixloop20 Slice B (QA 76d812c B, ui): visual label
 *  CONTENT + geometry CSS -- purchased/agency/third-
 *  party/glued/em-dash acquisition reads Sample
 *  imagery (never Your photo), GenAI tail reads AI
 *  image, legit storage keeps Your photo, long/longer
 *  week label wraps with no squeeze/overlap (block
 *  grows to content) and Studio preview-source wraps
 *  instead of ellipsising at every viewport. Builder
 *  geometry screenshots: /tmp/loop20b-{desktop1280,
 *  mobile390,mobile360}.png (static harness, real
 *  ui.css + template-studio.css, long+longer labels).
 *  Builder tests only, local, flag OFF. */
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

describe("content read label parity (76d812c B)", () => {
  it.each(SECTOR_COPY)(
    "acquisition is Sample imagery, not Your photo: %s",
    (copy) => {
      for (const line of ["Purchased from Velmora",
        "Bought from Velmora", "Rented from Velmora",
        "On loan from Velmora", "Archival footage",
        "Footage library", "Rights-cleared image",
        "Editorial-use image", "Agency image",
        "Third-party image", "Syndicated clip",
        "Borrowed reel", "PurchasedImage",
        "BorrowedFromVelmora", "Purchased — Velmora"]) {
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

  it.each(["Text-to-image model", "Text-to-image prompt",
    "Diffusion model", "Synthetic photograph", "txt2img",
    "img2img", "text_to_image", "Borrowed from diffusion"])(
    "GenAI tail caption %s is AI image", (line) => {
      for (const copy of SECTOR_COPY) {
        const [item] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(item!.mediaSource, line).toBe("ai");
        expect(item!.mediaLabel, line).toBe("AI image");
      }
    });

  it.each(["ProGrade Iridium", "Toshiba Canvio Advance",
    "Samsung T9 Shield"])(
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

describe("long label week + Studio preview-source (76d812c B)",
  () => {
    const uiCss = readFileSync(
      new URL("./ui.css", import.meta.url), "utf8");
    const tsCss = readFileSync(
      new URL("./template-studio.css", import.meta.url), "utf8");
    const mobile = uiCss.slice(
      uiCss.lastIndexOf("@media(max-width:620px)"));
    it("week block grows to content, no fixed-height squeeze",
      () => {
        expect(uiCss).toContain(
          '.calendar-block:has(.media-source-label[data-media-source="stock"]){height:auto;min-height:140px}');
        expect(uiCss).toContain(
          ".calendar-block{height:auto;min-height:118px;grid-template-rows:auto auto;align-content:start}");
        expect(uiCss).toContain(
          ".calendar-block>span{min-width:0;overflow:visible;display:flex;flex-direction:column;gap:2px;align-items:flex-start}");
        expect(mobile).toContain(
          '.calendar-block:has(.media-source-label[data-media-source="stock"]){height:auto;min-height:132px}');
        expect(mobile).toContain(
          ".calendar-block{height:auto;min-height:104px;grid-template-rows:auto}");
        expect(uiCss).not.toMatch(
          /\.calendar-block[^{]*\{[^}]*(?<!min-)height:(?:118|140|132|104)px/);
        const base = uiCss.match(
          /\.media-source-label\{[^}]*\}/)?.[0] ?? "";
        expect(base).toContain("white-space:normal");
        expect(base).toContain("text-overflow:clip");
        expect(base).not.toContain("ellipsis");
      });
    it("Studio preview-source wraps, never ellipsises", () => {
      const rule = tsCss.match(
        /\.ts-preview-source\{[^}]*\}/)?.[0] ?? "";
      expect(rule).toContain("white-space:normal");
      expect(rule).toContain("text-overflow:clip");
      expect(rule).toContain("overflow:visible");
      expect(rule).toContain("overflow-wrap:anywhere");
      expect(rule).not.toContain("ellipsis");
      expect(rule).not.toContain("nowrap");
    });
  });
