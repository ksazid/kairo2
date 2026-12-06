import { describe, expect, it } from "vitest";
import { seatFitEvidenceFinding } from "./editorial-compliance";

const scope = { topic: "390 Duke seat height: a dealer-visit checklist", brief: { theme: "Duke Owner Lab", audience: "New buyers", useCase: "Check fit in person", callToAction: "Ask your dealer" } };
const source = ["KTM 390 Duke\nSeat height\n\n820/800 mm\nWheelbase\n1357 mm"];
const supported = ["The KTM UK specifications list seat heights of 820 mm and 800 mm."];
const unsafe = [
  "The standard seat is 820 mm and the optional seat is 800 mm.",
  "Seat height is 820 mm. It is adjustable.",
  "The seat height is 830 mm.",
  "The seat height is 1357 mm.",
  "Visually identify which seat is fitted.",
];
describe("Editorial seat fit evidence", () => {
  it.each(unsafe)("rejects an unsupported interpretation: %s", (text) => {
    expect(seatFitEvidenceFinding(scope, text, source, "source-excerpts")).toMatchObject({ code: "editorial-seat-fit-evidence", severity: "revision" });
    expect(seatFitEvidenceFinding(scope, text, supported, "claim-summaries")).toBeDefined();
  });
  it("accepts listed values without inferring which option is fitted", () => {
    const text = "KTM lists the seat heights as 820 mm and 800 mm. Ask the dealer which seat is fitted. Ask to test-sit the parked bike.";
    expect(seatFitEvidenceFinding(scope, text, source, "source-excerpts")).toBeUndefined();
    expect(seatFitEvidenceFinding(scope, text, supported, "claim-summaries")).toBeUndefined();
  });
  it("does not borrow measurements from adjacent rows in a flattened source", () => {
    const flat = ["Front suspension travel 150 mm Seat height 820/800 mm Wheelbase 1357 mm"];
    expect(seatFitEvidenceFinding(scope, "Seat height is 150 mm.", flat, "source-excerpts")).toBeDefined();
    expect(seatFitEvidenceFinding(scope, "Seat height is 1357 mm.", flat, "source-excerpts")).toBeDefined();
    expect(seatFitEvidenceFinding(scope, "Seat height is 800 mm or 820 mm.", flat, "source-excerpts")).toBeUndefined();
  });
  it("does not accept an old model summary as proof of the configuration", () => {
    expect(seatFitEvidenceFinding(scope, unsafe[0]!, [unsafe[0]!], "claim-summaries")).toBeDefined();
    expect(seatFitEvidenceFinding(scope, "Ask which seat is fitted.", [], "claim-summaries")).toBeUndefined();
  });
  it("does not change unrelated editorial drafts", () => {
    expect(seatFitEvidenceFinding({ ...scope, topic: "First parking practice" }, "Try a standard routine.", [], "claim-summaries")).toBeUndefined();
  });
  it("checks audience-facing structured content", () => {
    expect(seatFitEvidenceFinding(scope, JSON.stringify({ slides: [{ body: unsafe[0] }] }), supported, "claim-summaries")).toBeDefined();
  });
});
