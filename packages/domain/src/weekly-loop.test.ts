import { describe, expect, it } from "vitest";
import { weeklyLoopSummary } from "./weekly-loop";

describe("weeklyLoopSummary", () => {
  it("empty week asks for a brief, publish/report wait", () => {
    const s = weeklyLoopSummary([]);
    expect(s.nextAction).toContain("brief");
    expect(s.stages.map(x => x.state)).toEqual(["current", "waiting", "waiting", "waiting"]);
  });
  it("attention blocks approval first", () => {
    const s = weeklyLoopSummary([{ state: "media-ready" }, { state: "needs-attention" }]);
    expect(s).toMatchObject({ total: 2, ready: 1, attention: 1, preparing: 0 });
    expect(s.nextAction).toContain("Fix 1 item");
    expect(s.stages[1]?.state).toBe("attention");
  });
  it("all ready moves to approve, never claims published", () => {
    const s = weeklyLoopSummary([{ state: "media-ready" }, { state: "media-ready" }]);
    expect(s.nextAction).toContain("All drafts are ready");
    expect(s.stages[2]?.detail).toContain("Nothing scheduled");
  });
});
