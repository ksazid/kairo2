/** Slice 4 held-out: claim admission parity (description/
 *  positioning same garble/truncation/superlative/casing gate as
 *  offers) + artwork text fit. Audit cases verbatim; legit
 *  evidenced claims preserved. */
import { describe, expect, it } from "vitest";
import {
  cleanServiceList, evaluateClaimText, isClaimFieldKey,
} from "./extraction-quality-gate";
import { evaluateFieldAdmission } from "./admission-eval";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { residualQueueFromFields, type WiringField } from "./brand-brain-wiring";
import { fitArtworkText, truncateArtworkText } from "./artwork-fit";

const F = (fieldKey: string, value: string, state = "inferred",
  section = "identity"): WiringField => ({ fieldKey, value, state, section });

describe("claim parity: audit cases rejected, never fact", () => {
  it.each([
    ["leading medical aesthetics clinic in malta", "claim-superlative"],
    ["Leading medical aesthetics clinic in Malta", "claim-superlative"],
    ["best coffee in malta | gzira & st", "claim-superlative"],
    ["fpistachio croisant", "claim-garble"],
    // Maison Juline class: lowercase truncated claim.
    ["maison juline is a boutique hotel in st julian's offering elegant rooms and a rooftop pool for gues", "claim-truncated"],
    ["boutique hotel in gzira & st", "claim-truncated"],
    ["Dental clinic in Birkirkara offering implants and whiteni", "claim-truncated"],
  ])("%s -> reject (%s)", (value, reason) => {
    const claim = evaluateClaimText(value, { fieldKey: "identity.description" });
    expect(claim.verdict).toBe("reject");
    expect(claim.reasons).toContain(reason);
    // Admission parity: description AND positioning block, exactly
    // like a garbled offer blocks.
    for (const fieldKey of ["identity.description", "positioning.value-proposition"]) {
      const slot = evaluateFieldAdmission(fieldKey, value);
      expect(slot.verdict).toBe("block");
    }
  });

  it("offer parity: fpistachio croisant is not a service either", () => {
    expect(cleanServiceList("fpistachio croisant").unknown).toBe(true);
    expect(cleanServiceList("Pistachio croissant, coffee").services)
      .toEqual(["Pistachio croissant", "coffee"]);
  });

  it("lowercase clean claim repairs casing, town canonical", () => {
    const claim = evaluateClaimText(
      "family-run dental clinic in birkirkara offering implants and orthodontics",
      { fieldKey: "identity.description" });
    expect(claim).toMatchObject({ verdict: "repair", reasons: ["claim-casing"] });
    expect(claim.value).toContain("Family-run dental clinic in Birkirkara");
    const slot = evaluateFieldAdmission("identity.description",
      "family-run dental clinic in birkirkara offering implants and orthodontics");
    expect(slot.verdict).toBe("repair");
    expect(slot.repairedValue).toContain("Birkirkara");
  });

  it("legit evidenced claim admits verbatim; receipt preserved at write gate", () => {
    const value = "Family-run dental clinic in Birkirkara offering implants and orthodontics since 1998.";
    expect(evaluateClaimText(value, { fieldKey: "identity.description" }).verdict).toBe("admit");
    const kept = validateAndDeduplicateBrandBrainProposals([{
      section: "identity", fieldKey: "identity.description", value,
      sourceIds: ["src-1"], evidence: "inferred",
      evidenceQuote: "Family-run dental clinic in Birkirkara since 1998",
    } as never], {
      inspectedSourceIds: new Set(["src-1"]), syntheticFallback: false,
      sourceRequiredFields: new Set(), valueLimit: () => 2000,
    });
    expect(kept).toHaveLength(1);
    expect(kept[0]!.value).toBe(value);
    expect(kept[0]!.evidenceQuote).toContain("since 1998");
  });

  it("write gate drops rejected claim, stores repaired casing", () => {
    const opts = {
      inspectedSourceIds: new Set(["src-1"]), syntheticFallback: false,
      sourceRequiredFields: new Set<string>(), valueLimit: () => 2000,
    };
    const dropped = validateAndDeduplicateBrandBrainProposals([{
      section: "identity", fieldKey: "identity.description",
      value: "leading medical aesthetics clinic in malta",
      sourceIds: ["src-1"], evidence: "inferred",
      evidenceQuote: "leading medical aesthetics clinic in malta",
    } as never], opts);
    expect(dropped.find((p) => p.fieldKey === "identity.description")).toBeUndefined();
    const repaired = validateAndDeduplicateBrandBrainProposals([{
      section: "identity", fieldKey: "identity.description",
      value: "hair and beauty salon in san gwann for colour and styling",
      sourceIds: ["src-1"], evidence: "inferred",
      evidenceQuote: "hair and beauty salon in san gwann",
    } as never], opts);
    expect(repaired[0]!.value).toContain("Hair and beauty salon in San Gwann");
  });

  it("legacy rejected claim becomes named Suggested residual; confirmed asks nothing", () => {
    const queue = residualQueueFromFields([
      F("identity.description", "best coffee in malta | gzira & st"),
      F("identity.geography", "Gzira, Malta", "confirmed"),
    ], "hospitality", "2026-12-23");
    const claim = queue.all.find((q) => q.slot === "description");
    expect(claim).toBeDefined();
    expect(claim!.options).toEqual([]);
    expect(claim!.receipt).toContain("not shown as fact");
    const confirmed = residualQueueFromFields([
      F("identity.description", "Best coffee in Malta, owner words", "confirmed"),
      F("identity.geography", "Gzira, Malta", "confirmed"),
    ], "hospitality", "2026-12-23");
    expect(confirmed.all.find((q) => q.slot === "description")).toBeUndefined();
  });

  it("claim field set is description/positioning/motivations only", () => {
    expect(isClaimFieldKey("identity.description")).toBe(true);
    expect(isClaimFieldKey("positioning.differentiation")).toBe(true);
    expect(isClaimFieldKey("audience.motivations")).toBe(true);
    expect(isClaimFieldKey("boundaries.claims-to-avoid")).toBe(false);
    expect(isClaimFieldKey("identity.offers")).toBe(false);
  });

  it("held-out legit terms are not near-miss garble", () => {
    for (const value of [
      "Orthodontic consultations and keratin treatments in Attard",
      "Balayage and colour correction studio in Sliema",
      "Pistachio croissants and sourdough baked daily in Gzira",
    ]) expect(evaluateClaimText(value, { fieldKey: "identity.description" }).verdict)
      .not.toBe("reject");
  });
});

describe("artwork text fit", () => {
  it("long brand name scales down on one line, no clip", () => {
    const fit = fitArtworkText("The Very Long Brand Name Hotel And Spa Malta",
      { width: 220, fontSize: 13, minFontSize: 10, maxLines: 1 });
    expect(fit.lines).toBe(1);
    expect(fit.fontSize).toBeLessThanOrEqual(13);
    if (fit.truncated) expect(fit.text.endsWith("…")).toBe(true);
    expect(fit.text.length).toBeLessThanOrEqual(44);
  });
  it("long headline shrinks before truncating, word boundary only", () => {
    const fit = fitArtworkText(
      "Fresh pistachio croissants and single origin coffee every morning in Gzira",
      { width: 260, fontSize: 19, minFontSize: 13, maxLines: 3 });
    expect(fit.lines).toBeLessThanOrEqual(3);
    expect(fit.fontSize).toBeLessThan(19);
    expect(truncateArtworkText("pistachio croissant morning", 14))
      .toBe("pistachio…");
  });
  it("short text untouched at full size", () => {
    expect(fitArtworkText("Dental implants", { width: 260, fontSize: 19, maxLines: 3 }))
      .toMatchObject({ text: "Dental implants", fontSize: 19, truncated: false });
  });
});
