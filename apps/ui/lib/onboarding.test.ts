import { describe, expect, it } from "vitest";
import { firstPostProgress, firstPostSteps, shouldShowFirstPostGuide } from "./onboarding";

describe("first-post guide", () => {
  it("derives completion from real state and never claims approval", () => {
    const steps = firstPostSteps({ brandId: "b 1", brandReady: true, ideaCount: 3, hasDraft: true });
    expect(steps.map((step) => step.done)).toEqual([true, true, true, false, false]);
    expect(steps[3]?.href).toBe("/content?brand=b%201&bucket=needs-you");
    expect(firstPostProgress(steps)).toMatchObject({ done: 3, total: 5 });
    expect(firstPostProgress(steps).next?.id).toBe("review");
  });

  it("queue pass counts ideas/draft/review from real statuses, not 1 of 5", () => {
    const steps = firstPostSteps({ brandId: "b1", brandReady: false, ideaCount: 0, hasDraft: true, queueStatuses: ["Approved", "Draft — needs review"] });
    expect(steps.map((step) => step.done)).toEqual([false, true, true, true, false]);
    expect(firstPostProgress(steps)).toMatchObject({ done: 3, total: 5 });
    const live = firstPostSteps({ brandId: "b1", brandReady: true, ideaCount: 0, hasDraft: true, queueStatuses: ["Scheduled"] });
    expect(live.every((step) => step.done)).toBe(true);
  });

  it("starts at the brand step for an empty workspace", () => {
    const steps = firstPostSteps({ brandId: "b1", brandReady: false, ideaCount: 0, hasDraft: false });
    expect(firstPostProgress(steps).next?.id).toBe("brand");
  });

  it("hides for established workspaces, errors and signed-out visitors", () => {
    const base = { brandId: "b1", brandReady: true, ideaCount: 9, hasDraft: true, authenticated: true };
    expect(shouldShowFirstPostGuide(base)).toBe(false);
    expect(shouldShowFirstPostGuide({ ...base, force: true })).toBe(true);
    expect(shouldShowFirstPostGuide({ ...base, hasDraft: false })).toBe(true);
    expect(shouldShowFirstPostGuide({ ...base, hasDraft: false, loadError: "down" })).toBe(false);
    expect(shouldShowFirstPostGuide({ ...base, hasDraft: false, authenticated: false })).toBe(false);
  });
});
