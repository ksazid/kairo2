/** Fixloop3 Slice C visual/UI (QA e78a852 Slice B.4/B.6): mobile
 *  week/month long attribution label was vertically clipped
 *  (wrapped text under a max-height); broken stock thumbnail had
 *  no retry. Mobile label now truncates on one line like desktop
 *  (full attribution in title); thumbnail retries with cache-bust
 *  before falling back, and the fallback tap retries again. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const uiCss = read("./ui.css");
const studio = read("./template-studio.tsx");
const mobile = uiCss.slice(uiCss.lastIndexOf("@media(max-width:620px)"));

describe("mobile calendar media label never vertically clips", () => {
  it("week label wraps whole words, no ellipsis/max-height clip (loop19)", () => {
    const week = mobile.match(/\.calendar-block \.media-source-label\{[^}]*\}/g) ?? [];
    expect(week.length).toBeGreaterThan(0);
    const joined = week.join(" ");
    expect(joined).toContain("white-space:normal");
    expect(joined).toContain("text-overflow:clip");
    expect(joined).not.toContain("ellipsis");
    expect(joined).not.toMatch(/max-height:(?!none)/);
  });
  it("month label wraps whole words, no ellipsis/max-height clip (loop19)", () => {
    const month = mobile.match(
      /\.calendar-month-grid article>div button \.media-source-label\{[^}]*\}/g) ?? [];
    expect(month.length).toBeGreaterThan(0);
    const joined = month.join(" ");
    expect(joined).toContain("white-space:normal");
    expect(joined).toContain("text-overflow:clip");
    expect(joined).not.toContain("ellipsis");
    expect(joined).not.toMatch(/max-height:(?!none)/);
  });
  it("label is never display:none on mobile", () => {
    expect(mobile).not.toMatch(/\.media-source-label[^{]*\{[^}]*display:\s*none/);
  });
});

describe("stock thumbnail retry onError", () => {
  it("retries with cache-bust before the fallback, tap retries again", () => {
    expect(studio).toContain("thumbAttempts");
    expect(studio).toContain("thumbRetry");
    expect(studio).toContain("retryThumb");
    expect(studio).toContain("ts-thumb-fallback");
    expect(studio).toContain("tap to retry");
    // Fallback only after retries are exhausted, not first error.
    expect(studio).toMatch(/attempt < 2|attempt<2/);
  });
});
