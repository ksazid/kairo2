import { describe, expect, it } from "vitest";
import { cleanServiceList, isPriceGarble } from "./extraction-quality-gate";
import { confirmedOfferCopy, isJunkSuggestion, isUnanchoredPropertyTown, residualQuestionsFromFields } from "./brand-brain-wiring";
import { cleanAudienceValue } from "./brand-field-cleanup";

/** Fresh proof 7ddd4ce defects: price garble persisted (fitness),
 *  boutique audience for resort, Sliema property-area town. */
describe("fresh 7ddd4ce regression", () => {
  it("price garble splice is rejected everywhere", () => {
    const garble = "TO WHAT ONE SEEKS — EUR 50 TH — EUR 290 (website · 2026-12-22)";
    expect(isPriceGarble(garble)).toBe(true);
    expect(cleanServiceList(garble).unknown).toBe(true);
    expect(isJunkSuggestion(garble)).toBe(true);
    expect(confirmedOfferCopy(garble).phrase).toBe("");
    expect(confirmedOfferCopy(garble).blocked).toBe("price-garble-suppressed");
  });
  it("clean priced offers still pass", () => {
    expect(isPriceGarble("Group classes — EUR 50 (website · 2026-12-22)")).toBe(false);
    expect(isPriceGarble("Set menu — EUR 25/45 (website · 2026-12-22)")).toBe(false);
    expect(confirmedOfferCopy("Group classes — EUR 50 (website · 2026-12-22)").price).toContain("50");
  });
  it("resort audience is not boutique", () => {
    const out = cleanAudienceValue(
      "Guests, travellers and couples looking for a boutique hotel stay in Malta",
      "Qawra Palace Resort hotel resort pools families",
      "Qawra Palace Resort is a resort hotel in Qawra, Malta with pools and family rooms.",
    );
    expect(out).not.toMatch(/boutique/i);
    expect(out).toMatch(/resort/i);
  });
  it("boutique audience kept only when evidenced", () => {
    const out = cleanAudienceValue(
      "Shoppers looking for dresses",
      "Casa Ellul boutique hotel suites guests stay Valletta",
      "A small luxury boutique hotel with nine suites for guests to stay in Valletta, Malta.",
    );
    expect(out).toMatch(/boutique/i);
  });
  it("property-area town without address anchor is not suggested", () => {
    expect(isUnanchoredPropertyTown("real-estate", "Sliema, Malta", "Properties in Sliema and St Julian's")).toBe(true);
    expect(isUnanchoredPropertyTown("real-estate", "Naxxar, Malta", "Office: 12 Main Street, Naxxar NXR 1234")).toBe(false);
    expect(isUnanchoredPropertyTown("clinics", "Sliema, Malta", "")).toBe(false);
    const qs = residualQuestionsFromFields([
      { fieldKey: "identity.sector-pack-id", value: "real-estate", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "inferred", evidenceQuote: "Short lets in Sliema" },
    ], "real-estate", "2026-12-22");
    const loc = qs.find((q) => q.slot === "location");
    expect(loc?.options ?? []).not.toContain("Sliema, Malta");
  });
});
