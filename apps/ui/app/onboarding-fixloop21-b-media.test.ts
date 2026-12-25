/** Fixloop21 Slice B (QA 61f4f08 B, ui): content-read
 *  label parity stock-library/licensed-stock/
 *  commercial-use/hired/versioned-dot agency +
 *  sourced/supplied/provided/courtesy Sample imagery
 *  (never Your photo, never AI image), text.to.image/
 *  gen.ai.image/prompt-based AI image, Kingston
 *  Canvas Select Your photo; mobile week/month long
 *  single-token attribution wraps anywhere, never
 *  mid-word clip. Builder geometry screenshots:
 *  /tmp/loop21b-{desktop1280,mobile390,mobile360}.png
 *  (static harness, real ui.css + template-studio.css,
 *  long-token labels). Builder tests only, local,
 *  flag OFF. */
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

describe("content read label parity (61f4f08 B)", () => {
  it.each(SECTOR_COPY)(
    "acquisition/provision is Sample imagery: %s", (copy) => {
      for (const line of ["Stock library image",
        "Licensed stock photo", "Commercial-use image",
        "editorial use only", "Hired from Velmora",
        "agency_image_v2", "third.party.image",
        "rights.cleared.image", "Sourced from Velmora",
        "Supplied by Velmora", "Provided by Velmora",
        "Courtesy of Velmora"]) {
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

  it.each(["text.to.image", "gen.ai.image",
    "prompt-based image", "prompt-based — Velmora",
    "text-to-image — Velmora"])(
    "GenAI dot/em-dash caption %s is AI image", (line) => {
      for (const copy of SECTOR_COPY) {
        const [item] = toContentItems(detail({
          content: `${copy}\n${line}`, mediaSource: "owner",
          libraryAssetRefs: ref({ source: "uploaded" }),
        }), {}, [], {}, []);
        expect(item!.mediaSource, line).toBe("ai");
        expect(item!.mediaLabel, line).toBe("AI image");
      }
    });

  it("legit Kingston Canvas Select is Your photo", () => {
    const [item] = toContentItems(detail({
      content: "Copy.", mediaSource: "owner",
      libraryAssetRefs: ref({
        provider: "Kingston Canvas Select", source: "uploaded" }),
    }), {}, [], {}, []);
    expect(item!.mediaSource).toBe("owner");
    expect(item!.mediaLabel).toBe("Your photo");
  });
});

describe("mobile long-token attribution wrap (61f4f08 B)",
  () => {
    const uiCss = readFileSync(
      new URL("./ui.css", import.meta.url), "utf8");
    const mobile = uiCss.slice(
      uiCss.lastIndexOf("@media(max-width:620px)"));
    it("week + month labels wrap anywhere, never clip", () => {
      // No mobile label rule may override anywhere with
      // normal (the mid-word clip root cause).
      expect(mobile).not.toContain(
        "overflow-wrap:normal;word-break:normal");
      const week = mobile.match(
        /\.calendar-block \.media-source-label\{[^}]*\}/)?.[0]
        ?? "";
      expect(week).toContain("overflow-wrap:anywhere");
      expect(week).toContain("white-space:normal");
      expect(week).toContain("text-overflow:clip");
      expect(week).not.toContain("ellipsis");
      const month = mobile.match(
        /\.calendar-month-grid article>div button \.media-source-label\{[^}]*\}/)?.[0]
        ?? "";
      expect(month).toContain("overflow-wrap:anywhere");
      expect(month).not.toContain("ellipsis");
      const scoped = mobile.slice(mobile.indexOf(
        '.calendar-block .media-source-label[data-media-source="ai"]'));
      expect(scoped).toContain("overflow-wrap:anywhere");
      expect(scoped).not.toContain(
        "overflow-wrap:normal");
    });
  });
