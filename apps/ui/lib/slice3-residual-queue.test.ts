/** Slice 3 UI: askLater audience/objective/tone wired into the
 *  residual queue, honest taps label, skip persists across reload. */
import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, residualQueue, residualQuestions,
  residualSkippedValue, type BrainFieldLike,
} from "./value-first";

const fields: BrainFieldLike[] = [
  { fieldKey: "identity.name", value: "SkinLab Malta", state: "confirmed", section: "identity" },
  { fieldKey: "identity.sector-pack-id", value: "clinics", state: "inferred", section: "identity" },
  { fieldKey: "identity.description", state: "inferred", section: "identity",
    value: "Medical aesthetics clinic. Botox, dermal fillers and laser hair removal in Is-Swieqi." },
  { fieldKey: "identity.products-services", value: "Clinic appointments and health checks", state: "inferred", section: "identity" },
  { fieldKey: "identity.geography", value: "Swieqi, Malta", state: "inferred", section: "identity" },
];
const ctx = { brandName: "SkinLab Malta", websiteUrl: "https://skinlab.example.mt" };

describe("slice3 residual queue (UI)", () => {
  it("audience/objective/tone are in the queue with ask-later options", () => {
    const queue = residualQueue(fields, ctx);
    const slots = queue.open.map((q) => q.slot);
    for (const slot of ["audience", "objective", "tone"])
      expect(slots, slot).toContain(slot);
    expect(queue.tapsLabel).toBe(`3 taps + ${queue.openCount} residual questions`);
    const ask = askLaterQuestions(fields, ctx);
    for (const [slot, fieldKey] of [
      ["audience", "audience.primary"], ["objective", "goals.objectives"],
      ["tone", "voice.tone"],
    ] as const) {
      const merged = queue.open.find((q) => q.slot === slot);
      const askQ = ask.find((q) => q.fieldKey === fieldKey);
      expect(askQ, fieldKey).toBeDefined();
      expect(merged?.options, slot).toEqual(askQ!.options);
    }
    // Resolver cluster receipt flows into the feature question.
    const feature = queue.open.find((q) => q.slot === "specialties");
    expect(feature?.receipt).toContain("Suggested cluster aesthetics");
    expect(feature?.options.join(" ")).not.toMatch(/health checks/i);
  });

  it("queue is not capped at 3 and skips persist after reload", () => {
    expect(residualQuestions(fields, ctx).length).toBeGreaterThan(3);
    const stored = residualSkippedValue(fields, "audience");
    const reloaded = [...fields, {
      fieldKey: "content.residual-skipped", value: stored,
      state: "confirmed", section: "content-strategy",
    }];
    const queue = residualQueue(reloaded, ctx);
    expect(queue.open.map((q) => q.slot)).not.toContain("audience");
    expect(queue.skipped.map((q) => q.slot)).toContain("audience");
    expect(queue.tapsLabel).toContain("1 skipped");
  });
});
