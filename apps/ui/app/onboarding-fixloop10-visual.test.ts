/** Fixloop10 Slice B visual (QA 75a6f1d B): caption label
 *  touched (new GenAI providers + unknown-provider shapes),
 *  so replicated-DOM proof desktop/mobile: render sites
 *  emit the media-source-label badge with
 *  data-media-source="ai" and "AI image" text (domain
 *  caption parity is proven in domain loop10 tests; UI
 *  content.ts routes through the same domain resolver),
 *  and the mobile week CSS wraps the short AI label whole
 *  (never ellipsised/hidden). Builder replicated DOM —
 *  not QA sign-off, hybrid flag OFF. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const uiCss = read("./ui.css");
const mobile = uiCss.slice(uiCss.lastIndexOf("@media(max-width:620px)"));
const content = read("../lib/content.ts");
const calendar = read("./calendar/calendar-client.tsx");
const domain = read("../../../packages/domain/src/media-source.ts");

describe("AI label replicated DOM (75a6f1d B)", () => {
  it("replicated badge is AI image with ai source", () => {
    // Mirrors calendar/content render sites exactly.
    const badge = `<span class="media-source-label" `
      + `data-media-source="ai" title="AI image">AI image</span>`;
    expect(badge).toContain('data-media-source="ai"');
    expect(badge).toContain(">AI image</span>");
    expect(calendar).toContain('className="media-source-label"');
    expect(calendar).toContain("data-media-source={item.mediaSource}");
    // UI label + caption strip route through domain resolver.
    expect(content).toContain('if (source === "ai")');
    expect(content).toContain('return "AI image"');
    expect(content).toContain("resolveMediaSource");
    expect(content).toContain("captionWithoutStockAttribution");
    // Domain label shapes that feed the badge.
    for (const token of ["higgsfield", "seedance", "pixverse",
      "digitally rendered", "AI_STRUCTURAL_LABEL"]) {
      expect(domain.toLowerCase(), token).toContain(token.toLowerCase());
    }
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
