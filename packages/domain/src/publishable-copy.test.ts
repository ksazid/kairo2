import { describe, expect, it } from "vitest";
import { normalizePublishableCopy, publishableCaption, publicCopyFindings } from "./publishable-copy";
describe("Public copy boundary", () => {
  it("removes internal lineage and Markdown while preserving copy and paragraph breaks", () => {
    expect(normalizePublishableCopy("# Alphafly 4\n\n**Road racing** 【source:claim-1】\n[Read](https://nike.com) [size 4]")).toBe("Alphafly 4\n\nRoad racing\nRead (https://nike.com) [size 4]");
  });
  it("reports structured Instagram caption overflow without truncation", () => {
    const caption = "x".repeat(2201);
    expect(publicCopyFindings("instagram", JSON.stringify({ caption, scenes: [] }))).toEqual([expect.objectContaining({code:"channel-copy-limit",severity:"revision"})]);
    expect(normalizePublishableCopy(caption)).toHaveLength(2201);
    expect(publicCopyFindings("instagram", "x".repeat(2200))).toEqual([]);
  });
  it("extracts only caption from reelPlan/altText JSON, never internal fields", () => {
    const content = JSON.stringify({ caption: "Somewhere by the water.", altText: "Waterfront", reelPlan: { hookText: "Somewhere", audioLane: "original" } });
    expect(publishableCaption(content)).toBe("Somewhere by the water.");
    expect(publishableCaption(JSON.stringify({ reelPlan: {} }))).toBe("");
    expect(publishableCaption("Plain caption")).toBe("Plain caption");
  });
  it("blocks TEST DRAFT / do-not-publish captions at readiness", () => {
    const content = JSON.stringify({ caption: "TEST DRAFT — do not publish yet.\n\nSomewhere by the water.", reelPlan: {} });
    expect(publicCopyFindings("instagram", content)).toEqual([expect.objectContaining({code:"test-draft-caption",severity:"revision"})]);
  });
  it("reports leaked claim IDs for manual versions", () => {
    expect(publicCopyFindings("linkedin", "Road racing 【source:claim-1】")).toEqual([expect.objectContaining({code:"public-copy-format"})]);
  });
});
