import { describe, expect, it } from "vitest";
import { flowBBlockedReason, flowBSteps } from "./flow-b";
import { withConfirmedSteps, yesRightSteps } from "./value-first";

const suggested = [
  { fieldKey: "audience.primary", value: "Diners in Malta", state: "suggested" },
  { fieldKey: "identity.products-services", value: "Chicken biryani, kebab", state: "suggested" },
];
const confirmed = suggested.map((f) => ({ ...f, state: "confirmed" }));

describe("flow B", () => {
  it("starts at paste link with no brand", () => {
    const steps = flowBSteps({ fields: [] });
    expect(steps.map((s) => s.state)).toEqual(["current", "next", "next", "next"]);
    expect(flowBBlockedReason({ fields: [] })).toMatch(/Add your brand link/);
  });
  it("confirm is current until audience+offer confirmed", () => {
    const steps = flowBSteps({ brandId: "b1", fields: suggested });
    expect(steps.map((s) => s.state)).toEqual(["done", "current", "next", "next"]);
    expect(flowBBlockedReason({ brandId: "b1", fields: suggested })).toMatch(/Confirm the audience/);
  });
  it("connect is last and never auto-done", () => {
    const steps = flowBSteps({ brandId: "b1", fields: confirmed });
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "current"]);
    expect(steps[3]?.href).toContain("/channels/instagram/start?brand=b1");
    expect(flowBBlockedReason({ brandId: "b1", fields: confirmed })).toBeUndefined();
  });
  it("gate clears immediately after Yes, even on the pre-confirm snapshot", () => {
    const keys = new Set(yesRightSteps(suggested).map((s) => s.fieldKey));
    const applied = withConfirmedSteps(suggested, keys);
    expect(flowBBlockedReason({ brandId: "b1", fields: applied })).toBeUndefined();
    expect(flowBSteps({ brandId: "b1", fields: applied }).map((s) => s.state))
      .toEqual(["done", "done", "done", "current"]);
  });
  it("missing facts give a plain reason, not a dead button", () => {
    expect(flowBBlockedReason({ brandId: "b1", fields: [] })).toMatch(/could not find/);
  });
});
