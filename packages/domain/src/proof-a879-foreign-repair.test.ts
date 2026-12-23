import { describe, expect, it } from "vitest";
import { evaluateDraftAdmission } from "./admission-eval";
import {
  isTrueCompetitorClaim, repairForeignNameCopy, stripSampleCredits,
} from "./brand-field-cleanup";

/* Proof a879: StMary/Salini/Cockneys/Christies/ProFit 3/15 —
   foreign gate blocked whole drafts for suppressible tokens,
   sample-credit contamination, wrong CTA. Redesign: repair/
   suppress foreign tokens, block only true competitor claims. */
describe("proof a879 foreign repair-first", () => {
  it("suppresses foreign clause, keeps own copy", () => {
    const fix = repairForeignNameCopy(
      "Dinner at Cockneys in Valletta tonight. Sunset at Ta' Cenc Hotel & Spa.",
      "Cockneys");
    expect(fix.value).toContain("Cockneys");
    expect(fix.value).not.toMatch(/Ta' Cenc/);
    expect(fix.competitorClaim).toBe(false);
  });
  it("removes foreign phrase inside a sentence", () => {
    const fix = repairForeignNameCopy(
      "Spa days at Ta' Cenc and slow mornings in San Lawrenz", "Kempinski");
    expect(fix.value).not.toMatch(/Ta' Cenc/);
    expect(fix.value).toContain("San Lawrenz");
  });
  it("blocks only true competitor claims", () => {
    expect(isTrueCompetitorClaim("Better than Ta' Cenc", "Ta' Cenc")).toBe(true);
    expect(isTrueCompetitorClaim("Switch from Ta' Cenc today", "Ta' Cenc")).toBe(true);
    expect(isTrueCompetitorClaim("Dinner at Ta' Cenc", "Ta' Cenc")).toBe(false);
    const ev = evaluateDraftAdmission(
      { caption: "Cheaper than Ta' Cenc for spa days" }, { brandName: "Kempinski" });
    expect(ev.verdict).toBe("block");
    expect(ev.slots[0]?.reasons).toContain("foreign-competitor-claim");
  });
  it("strips sample credits, keeps own sentence", () => {
    expect(stripSampleCredits(
      "Fresh pasta at Cockneys. Photo by Jane Doe on Unsplash."))
      .toBe("Fresh pasta at Cockneys.");
    expect(stripSampleCredits("Sample image: pool at Salini. Credit: Pexels"))
      .not.toMatch(/Pexels|Sample/);
    // Rendered-retry fingerprint identity: sample label + credit
    // appended to same caption must strip to the identical copy.
    expect(stripSampleCredits(
      "Property sales in Sliema, Malta.\n\nSample imagery · Photo by Fixture on Unsplash"))
      .toBe("Property sales in Sliema, Malta.");
    const ev = evaluateDraftAdmission(
      { caption: "Training at ProFit Malta. Photo by John Smith on Unsplash." },
      { brandName: "ProFit" });
    expect(ev.verdict).not.toBe("block");
    expect(ev.slots[0]?.repairedValue ?? "").not.toMatch(/Unsplash|John Smith/);
  });
  it("foreign token in CTA repairs, draft saves", () => {
    const ev = evaluateDraftAdmission(
      { title: "Spa days", caption: "Slow mornings at Kempinski.", cta: "Book at Ta' Cenc" },
      { brandName: "Kempinski" });
    expect(ev.verdict).toBe("repair");
    expect(ev.slots.at(-1)?.repairedValue).not.toMatch(/Ta' Cenc/);
  });
});
