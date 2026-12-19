import { describe, expect, it } from "vitest";
import { FREE_TEAM_BUDGET, MARKETING_TEAM, MARKETING_TEAM_GUIDANCE, rolesForStage } from "./marketing-team";

describe("marketing team", () => {
  it("has CMO-led roles reporting to owner/CMO", () => {
    expect(MARKETING_TEAM.map(r => r.role)).toEqual(["cmo","hunter","writer","designer","qa","analyst"]);
    expect(MARKETING_TEAM[0]?.reportsTo).toBe("owner");
  });
  it("free budget, no paid fallback", () => {
    expect(FREE_TEAM_BUDGET).toEqual({ modelTier: "free", maxRolePasses: 6, paidFallback: false });
  });
  it("QA last before approval on draft stages", () => {
    expect(rolesForStage("onboarding").at(-1)).toBe("qa");
    expect(rolesForStage("draft").at(-1)).toBe("qa");
  });
  it("guidance keeps truth gate and owner approval", () => {
    expect(MARKETING_TEAM_GUIDANCE).toMatch(/owner approves/);
    expect(MARKETING_TEAM_GUIDANCE).toMatch(/truth gate/);
    expect(MARKETING_TEAM_GUIDANCE).toMatch(/invented price/);
  });
});
