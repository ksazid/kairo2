import { describe, expect, it } from "vitest";
import { planWeeklyCarousel } from "./weekly-carousel-plan";

const action = { id: "action", text: "Check tyre pressure when the tyres are cold.", sourceTitle: "Tyre maintenance guide" };
const evidence = { id: "evidence", text: "The owner’s manual lists the recommended pressures.", sourceTitle: "Owner’s manual" };
const caption = "Opening copy that should not be copied onto the evidence slide.";
const args = { topic: "Tyre checks before a ride", caption, action: action.text };

describe("weekly carousel slide plan", () => {
  it("uses different claims for the takeaway and the sourced action", () => {
    const plan = planWeeklyCarousel({ ...args, claims: [action, evidence] });
    expect(plan.caption).toBe(caption);
    expect(plan.slides.map(s => [s.id, s.role, s.body, s.supportingClaimIds])).toEqual([
      ["hook", "hook", "One practical takeaway.", ["evidence"]],
      ["insight", "list-item", evidence.text, ["evidence"]],
      ["cta", "cta", action.text, ["action"]],
    ]);
  });

  it("uses source context instead of repeating a lone action", () => {
    const plan = planWeeklyCarousel({ ...args, action: action.text.slice(0, -1), claims: [action] });
    expect(plan.slides[1]).toMatchObject({ headline: "Where this comes from", body: action.sourceTitle, supportingClaimIds: ["action"] });
    expect(plan.slides[2]!.body).toBe(action.text.slice(0, -1));
  });

  it("uses a safe topic-specific fallback for an unsubstantiated action", () => {
    const plan = planWeeklyCarousel({ ...args, action: "Set every bike to the same pressure.", claims: [evidence] });
    expect(plan.cta).toBe("Save this guide for later: Tyre checks before a ride");
    expect(plan.slides[1]!.body).toBe(evidence.text);
    expect(plan.slides[2]!.supportingClaimIds).toEqual(["evidence"]);
  });

  it("does not truncate a long claim into potentially misleading advice", () => {
    const long = { ...evidence, text: "This detail has caveats. ".repeat(20) };
    const plan = planWeeklyCarousel({ ...args, claims: [long] });
    expect(plan.slides[1]!.body).toBe(long.sourceTitle);
    expect(plan.slides.some(slide => slide.body.includes("This detail"))).toBe(false);
  });

  it("cannot build a plan without evidence", () => {
    expect(() => planWeeklyCarousel({ ...args, claims: [] })).toThrow("requires a source-linked claim");
  });
});
