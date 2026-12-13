import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND_LEARNING_STEPS } from "../components/brand-learning-loader";
import { STYLE_PRESETS } from "./value-first";

describe("unslop copy and type", () => {
  it("style presets use original names, not borrowed competitor labels", () => {
    expect(STYLE_PRESETS.map((s) => s.label)).toEqual(
      ["Morning paper", "Night market", "Gallery white", "Citrus stall", "After hours"]);
  });
  it("user-facing loader steps use no internal Brain/Hunter names", () => {
    expect(BRAND_LEARNING_STEPS.join(" ")).not.toMatch(/brain|hunter/i);
    expect(BRAND_LEARNING_STEPS[2]).toBe("Saving your brand facts");
  });
  it("unslop.css removes uppercase/tracking and floors reading text at 12px", () => {
    const css = readFileSync(new URL("../app/unslop.css", import.meta.url), "utf8");
    expect(css).toContain("text-transform: none");
    expect(css).toContain("letter-spacing: 0");
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
    expect(css).not.toMatch(/font-size:\s*11px/);
    expect(css).toContain("font-size: 12px");
  });
});
