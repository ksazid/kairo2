import { describe, expect, it } from "vitest";
import { weeklyCarouselAction } from "./weekly-carousel-action";

const claim = { id: "action", text: "Check tyre pressure when the tyres are cold.",
  verificationState: "supported", freshness: "fresh", evidenceIds: ["guide"] };

describe("weekly carousel action", () => {
  it("uses only the selected evidence-linked action without adding details", () => {
    expect(weeklyCarouselAction("Tyre checks", [claim, { ...claim, id: "other", text: "Clean the camera lens." }], ["action"]))
      .toBe(claim.text);
  });

  it.each([
    { freshness: "stale" }, { verificationState: "unverified" }, { evidenceIds: [] },
    { text: "Learn more." }, { text: "Save this for later." }, { text: "Cold tyres are easier to check." },
    { text: "Check tyre pressure. Add a different instruction." }, { text: "Take " + "x".repeat(95) },
  ])("falls back to the topic instead of inventing or copying unusable advice (%j)", fields => {
    expect(weeklyCarouselAction("Tyre checks", [{ ...claim, ...fields }], ["action"]))
      .toBe("Save this guide for later: Tyre checks");
  });

  it("keeps fallback distinct and within the layout budget", () => {
    expect(weeklyCarouselAction("Photo stops", [claim], ["missing"])).not.toBe(weeklyCarouselAction("Tyre checks", [], []));
    expect(Array.from(weeklyCarouselAction("🚲".repeat(120), [], [])).length).toBeLessThanOrEqual(95);
  });
});
