/** Fixloop7 Slice B visual (QA de6323e B): mobile week
 *  "AI image" label ellipsised in the narrow day column.
 *  Short provenance labels wrap whole words; long stock
 *  attribution wraps too (loop19). Builder geometry
 *  screenshots: /tmp/fixloop7-b-week-{desktop,mobile360,
 *  mobile390}.png (static harness, real ui.css). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const uiCss = read("./ui.css");
const mobile = uiCss.slice(uiCss.lastIndexOf("@media(max-width:620px)"));

describe("mobile week AI label never ellipsises (de6323e B)", () => {
  it("ai/owner/brand/stock labels wrap, none ellipsises (loop19)", () => {
    expect(mobile).toContain(
      '.calendar-block .media-source-label[data-media-source="ai"]');
    const aiRule = mobile.match(
      /\.calendar-block \.media-source-label\[data-media-source="ai"\][^{]*\{[^}]*\}/)?.[0] ?? "";
    expect(aiRule).toContain("white-space:normal");
    expect(aiRule).toContain("text-overflow:clip");
    expect(aiRule).toContain("overflow:visible");
    expect(aiRule).not.toContain("ellipsis");
    const base = mobile.match(
      /\.calendar-block \.media-source-label\{[^}]*\}/g)?.join(" ") ?? "";
    expect(base).toContain("white-space:normal");
    expect(base).toContain("text-overflow:clip");
    expect(mobile).toContain(
      '.calendar-block .media-source-label[data-media-source="stock"]');
    expect(mobile).not.toMatch(/\.media-source-label[^{]*\{[^}]*display:\s*none/);
  });
});
