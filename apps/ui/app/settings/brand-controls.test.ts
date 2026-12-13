import { describe, expect, it } from "vitest";
import { duplicateBrandCopies, isTestBrand } from "./brand-controls";

describe("isTestBrand", () => {
  it("matches test brand suffixes", () => {
    for (const name of ["Mdina Glass Test", "Frank Salt Test10", "Cambridge Satchel Test 5", "Spicee Hutt Test6"]) expect(isTestBrand(name)).toBe(true);
  });
  it("keeps real brands", () => {
    for (const name of ["TheDukeMan", "Naan Bar Malta", "Testament", "Latest News"]) expect(isTestBrand(name)).toBe(false);
  });
});

describe("duplicateBrandCopies", () => {
  it("keeps the current copy and returns the rest, case/space-insensitively", () => {
    const brands = [
      { id: "1", name: "Frank Salt" }, { id: "2", name: "frank  salt" },
      { id: "3", name: "Frank Salt" }, { id: "4", name: "Mdina Glass" },
    ];
    expect(duplicateBrandCopies(brands, "2").map((b) => b.id)).toEqual(["1", "3"]);
    expect(duplicateBrandCopies(brands).map((b) => b.id)).toEqual(["2", "3"]);
    expect(duplicateBrandCopies([{ id: "4", name: "Mdina Glass" }])).toEqual([]);
  });
  it("52 accumulated copies collapse to 51 archivable duplicates", () => {
    const brands = Array.from({ length: 52 }, (_, i) => ({ id: String(i), name: "Test Brand" }));
    expect(duplicateBrandCopies(brands, "0")).toHaveLength(51);
  });
});
