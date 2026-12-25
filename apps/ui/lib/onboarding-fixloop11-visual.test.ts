/** Fixloop11 Slice B visual (QA 4b9b08a B: badge parity
 *  1/3, caption root): new GenAI providers in caption /
 *  attribution must render the AI badge on every surface
 *  that routes through domain resolveMediaSource +
 *  mediaLabelFor (content grid, calendar, preview share
 *  content.ts). Replicated-DOM proof desktop/mobile:
 *  badge emits data-media-source="ai" + "AI image" text,
 *  never "Your photo"/"Sample imagery", and the mobile
 *  week CSS wraps the short AI label whole. Builder
 *  replicated DOM — not QA sign-off, hybrid flag OFF. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mediaLabelFor } from "./content";
import {
  captionWithoutStockAttribution, resolveMediaSource,
} from "@kairo/domain/media-source";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");
const uiCss = read("../app/ui.css");
const mobile = uiCss.slice(uiCss.lastIndexOf("@media(max-width:620px)"));
const calendar = read("../app/calendar/calendar-client.tsx");

const PROVIDERS = [
  "NightCafe", "Craiyon", "Artbreeder", "DeepAI", "StarryAI",
  "TensorArt", "SeaArt", "DreamStudio", "Google Flow", "Whisk",
  "ImageFX", "Meta Movie Gen",
];

describe("AI badge parity for new GenAI providers (4b9b08a B)", () => {
  it.each(PROVIDERS)("%s caption renders AI image badge", (provider) => {
    for (const line of [`Made with ${provider}`, `${provider} image`,
      `Sample imagery · ${provider}`, `Source: ${provider}`]) {
      const info = resolveMediaSource({
        caption: `Brunch in Gzira\n${line}`, hasMedia: true,
        refs: [{ id: "x", kind: "image" }],
        mediaSource: "stock",
      });
      expect(info.mediaSource, line).toBe("ai");
      const label = mediaLabelFor(info);
      expect(label, line).toBe("AI image");
      // Replicated badge DOM mirrors calendar/content sites.
      const badge = `<span class="media-source-label" `
        + `data-media-source="${info.mediaSource}" `
        + `title="${label}">${label}</span>`;
      expect(badge).toContain('data-media-source="ai"');
      expect(badge).toContain(">AI image</span>");
      expect(badge).not.toContain("Your photo");
      expect(badge).not.toContain("Sample imagery");
      // Caption label line stripped from publishable copy.
      expect(captionWithoutStockAttribution(`Brunch in Gzira\n${line}`),
        line).toBe("Brunch in Gzira");
    }
  });

  it("attribution provider renders AI badge, stock photographer does not", () => {
    const ai = resolveMediaSource({
      mediaSource: "stock", mediaAttribution: "NightCafe",
      caption: "Brunch in Gzira", hasMedia: true,
    });
    expect(mediaLabelFor(ai)).toBe("AI image");
    const stock = resolveMediaSource({
      mediaSource: "stock", mediaAttribution: "Jane Doe",
      caption: "Brunch in Gzira\nSample imagery · Jane Doe",
      hasMedia: true,
    });
    expect(stock.mediaSource).toBe("stock");
    expect(mediaLabelFor(stock)).toContain("Sample imagery");
    expect(calendar).toContain('className="media-source-label"');
    expect(calendar).toContain("data-media-source={item.mediaSource}");
  });

  it("mobile week AI label wraps whole, never hidden", () => {
    const aiRule = mobile.match(
      /\.calendar-block \.media-source-label\[data-media-source="ai"\][^{]*\{[^}]*\}/)?.[0] ?? "";
    expect(aiRule).toContain("white-space:normal");
    expect(aiRule).toContain("text-overflow:clip");
    expect(mobile).not.toMatch(
      /\.media-source-label[^{]*\{[^}]*display:\s*none/);
  });
});
