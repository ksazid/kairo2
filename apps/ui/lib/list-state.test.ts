import { describe, expect, it } from "vitest";
import { oneOf, pageFromState, pageNumbers, paginate, parseListState, serializeListState } from "./list-state";

const defaults = { q: "", bucket: "all", format: "all", view: "grid", page: "1" };

describe("list URL state", () => {
  it("parses known keys and ignores the rest", () => {
    expect(parseListState("?brand=b1&bucket=ready&page=3&nope=x", defaults))
      .toEqual({ q: "", bucket: "ready", format: "all", view: "grid", page: "3" });
  });

  it("serialises canonically, preserving unrelated params", () => {
    expect(serializeListState("?brand=b1&bucket=ready", { ...defaults, bucket: "all", q: "ride" }, defaults))
      .toBe("?brand=b1&q=ride");
    expect(serializeListState("?brand=b1", defaults, defaults)).toBe("?brand=b1");
  });

  it("round-trips a shareable filtered link", () => {
    const state = { q: "long title search", bucket: "needs-you", format: "reel", view: "table", page: "2" };
    expect(parseListState(serializeListState("?brand=b1", state, defaults), defaults)).toEqual(state);
  });

  it("reads a safe page number", () => {
    expect(pageFromState({ page: "4" })).toBe(4);
    expect(pageFromState({ page: "0" })).toBe(1);
    expect(pageFromState({ page: "abc" })).toBe(1);
    expect(pageFromState({})).toBe(1);
  });

  it("validates allow-listed values", () => {
    expect(oneOf("reel", ["all", "reel"], "all")).toBe("reel");
    expect(oneOf("bogus", ["all", "reel"], "all")).toBe("all");
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 52 }, (_, index) => index + 1);

  it("slices a middle page with an honest range", () => {
    const window = paginate(items, 3, 12);
    expect(window).toMatchObject({ page: 3, pageCount: 5, total: 52, from: 25, to: 36 });
    expect(window.items).toHaveLength(12);
  });

  it("clamps past-the-end and invalid pages instead of showing nothing", () => {
    expect(paginate(items, 99, 12)).toMatchObject({ page: 5, from: 49, to: 52 });
    expect(paginate(items, Number.NaN, 12).page).toBe(1);
    expect(paginate([], 4, 12)).toMatchObject({ page: 1, pageCount: 1, from: 0, to: 0, items: [] });
  });

  it("windows numbered buttons with gaps", () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(10, 20)).toEqual([1, 2, "gap", 9, 10, 11, "gap", 19, 20]);
    expect(pageNumbers(20, 20)).toEqual([1, 2, "gap", 19, 20]);
  });
});
