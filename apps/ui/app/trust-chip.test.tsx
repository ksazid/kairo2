import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TrustChip, TrustLegend } from "./trust-chip";

describe("trust chips", () => {
  it("renders each label as a pill with its plain-words explanation", () => {
    for (const [label, text] of [
      ["verified", "Verified"],
      ["owner-declared", "Owner-declared"],
      ["ai-inferred", "AI-inferred"],
      ["blocked", "Blocked"],
    ] as const) {
      const html = renderToStaticMarkup(createElement(TrustChip, { label }));
      expect(html).toContain(`trust-chip-${label}`);
      expect(html).toContain(text);
    }
  });

  it("legend explains all four labels", () => {
    const html = renderToStaticMarkup(createElement(TrustLegend));
    for (const text of ["Verified", "Owner-declared", "AI-inferred", "Blocked",
      "connected source", "never shown as fact"]) {
      expect(html).toContain(text);
    }
  });
});
