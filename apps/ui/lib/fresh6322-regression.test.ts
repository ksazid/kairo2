/** Fresh 632279a: save unconfirmed 0/3 (parallel render contention). */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { saveAllSequential } from "./value-first";

describe("sequential save-all", () => {
  it("never runs two saves at once; failures do not stop later drafts", async () => {
    let active = 0; let maxActive = 0; const order: number[] = [];
    const results = await saveAllSequential([1, 2, 3], async (n) => {
      active += 1; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1; order.push(n);
      if (n === 2) throw new Error("boom");
      return n;
    });
    expect(maxActive).toBe(1);
    expect(order).toEqual([1, 2, 3]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
  });
  it("setup panel wires sequential, not parallel", () => {
    const panel = readFileSync(new URL("../app/value-first-panels.tsx", import.meta.url), "utf8");
    expect(panel).toContain("saveAllSequential(todo,savePost)");
    expect(panel).not.toContain("saveAllInParallel(todo");
    expect(panel).toContain("<strong>Places checked</strong>");
  });
});
