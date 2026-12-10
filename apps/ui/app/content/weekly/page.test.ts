import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("weekly content page", () => {
  it("is rendered dynamically so pilot availability is read at runtime, not baked in at build time", () => {
    const source = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
    expect(source).toContain('export const dynamic = "force-dynamic";');
  });
});
