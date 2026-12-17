import { describe, expect, it } from "vitest";
import { evaluateFirstHunterGate, scoreBenchmark, type HunterFieldInput } from "./hunter-first-run";

const f = (field: HunterFieldInput["field"], status: HunterFieldInput["status"]): HunterFieldInput =>
  ({ field, status, value: status === "unknown" ? undefined : "x" });

describe("first Hunter gate", () => {
  it("ready at 4/7 with optional fields unknown, wrong 0", () => {
    const gate = evaluateFirstHunterGate([
      f("sector", "source-backed"), f("category", "source-backed"),
      f("offer", "source-backed"), f("location", "source-backed"),
      f("audience", "suggestion"), f("tone", "unknown"), f("objective", "suggestion"),
    ]);
    expect(gate.ready).toBe(true);
    expect(gate.usableCount).toBe(4);
    expect(gate.askLater.map((q) => q.field)).toEqual(["audience", "tone", "objective"]);
    expect(gate.askLater[0]?.surfaces).toEqual(["onboarding", "ask", "today"]);
  });
  it("wrong-as-fact blocks even at 6/7", () => {
    const gate = evaluateFirstHunterGate([
      f("sector", "source-backed"), f("category", "wrong"), f("offer", "source-backed"),
      f("audience", "source-backed"), f("tone", "source-backed"),
      f("location", "source-backed"), f("objective", "source-backed"),
    ]);
    expect(gate.ready).toBe(false);
    expect(gate.wrongCount).toBe(1);
  });
  it("missing offer blocks; suggestions never count as fact", () => {
    const gate = evaluateFirstHunterGate([
      f("sector", "source-backed"), f("category", "source-backed"),
      f("offer", "suggestion"), f("audience", "suggestion"),
      f("tone", "suggestion"), f("location", "source-backed"), f("objective", "suggestion"),
    ]);
    expect(gate.ready).toBe(false);
    expect(gate.missingRequired).toEqual(["offer"]);
    expect(gate.usableCount).toBe(3);
  });
});

describe("benchmark across observed brands (fresh-6 + re-proof-6, pre-fix production)", () => {
  // Status per canonical field from production proofs 2026-12-16/17.
  // tone/objective uncaptured in fresh-6 = unknown, never assumed correct.
  const brand = (name: string, s: HunterFieldInput["status"][]) => ({
    brand: name,
    fields: (["sector", "category", "audience", "offer", "tone", "location", "objective"] as const)
      .map((field, i) => f(field, s[i]!)),
  });
  const C = "source-backed" as const, U = "unknown" as const, W = "wrong" as const;
  const result = scoreBenchmark([
    brand("Zerafa Dental", [C, C, C, W, U, U, U]),
    brand("Onsen Hair Spa", [C, C, C, W, U, U, U]),
    brand("Galea's Kitchen", [W, W, W, C, U, C, U]),
    brand("Cesca", [C, C, C, C, U, U, U]),
    brand("FreeMyMe", [C, C, C, W, U, U, U]),
    brand("UniLang", [C, C, C, C, U, U, U]),
    brand("Frank Zampa", [C, W, W, W, W, C, C]),
    brand("Spirit of Malta", [C, W, W, W, W, C, W]),
    brand("Christie's Malta", [U, U, U, U, U, C, U]),
    brand("Fenech & Fenech", [C, C, C, C, C, C, C]),
    brand("Marsovin", [C, W, U, C, W, W, W]),
    brand("Animal Kingdom Vets", [C, C, U, W, W, C, C]),
  ]);
  it("records honest baseline: wrong blocks most brands", () => {
    expect(result.total).toBe(84);
    expect(result.wrong).toBeGreaterThan(0);
    // Only brands with wrong=0 and >=4 usable incl. sector/category/offer.
    expect(result.brands.filter((b) => b.hunterReady).map((b) => b.brand))
      .toEqual(["Cesca", "UniLang", "Fenech & Fenech"]);
    expect(result.hunterReady).toBe(3);
  });
});
