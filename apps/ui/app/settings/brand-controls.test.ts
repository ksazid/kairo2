import { describe, expect, it } from "vitest";
import { isTestBrand } from "./brand-controls";

describe("isTestBrand", () => {
  it("matches test brand suffixes", () => {
    for (const name of ["Mdina Glass Test", "Frank Salt Test10", "Cambridge Satchel Test 5", "Spicee Hutt Test6"]) expect(isTestBrand(name)).toBe(true);
  });
  it("keeps real brands", () => {
    for (const name of ["TheDukeMan", "Naan Bar Malta", "Testament", "Latest News"]) expect(isTestBrand(name)).toBe(false);
  });
});
