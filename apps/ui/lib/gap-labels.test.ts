import { describe, expect, it } from "vitest";
import { dedupeGapLabels, gapLabel } from "./gap-labels";

describe("gap labels", () => {
  it("dedupes Audience / Primary audience aliases across readiness and generation gaps", () => {
    expect(dedupeGapLabels(["audience", "primary audience", "audience.primary", "primary-audience", "Audience"]))
      .toEqual(["Primary audience"]);
  });

  it("dedupes other alias pairs and keeps first-seen order", () => {
    expect(dedupeGapLabels(["topics", "voice tone", "preferred topics", "voice", "sector", "brand sector", "offerings", "products & services"]))
      .toEqual(["Search topics", "Voice", "Brand sector", "Products & services"]);
  });

  it("labels unknown gaps readably", () => {
    expect(gapLabel("visual-direction")).toBe("Visual direction");
    expect(gapLabel("proof points")).toBe("Proof points");
  });
});
