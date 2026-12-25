/**
 * Live partial (Melita/Radisson/Commando/OpenHouse/Truxton,
 * saved 12/15, restaurant 0/3): residual skip returned after
 * reload, Places town not admitted (residual town 5/5), media
 * placeholder/broken after reload, claims garble, hotel save 41s.
 */
import { describe, expect, it } from "vitest";
import {
  confirmedOfferCopy, placesTownOptions, residualQuestionsFromFields,
  residualSkippedValue, skippedResidualSlots, RESIDUAL_SKIPPED_FIELD,
} from "./brand-brain-wiring";
import { evaluateAdmission, evaluateDraftAdmission } from "./admission-eval";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { projectBrainFields } from "./shadow-core";

const DATE = "2026-12-22";
const f = (fieldKey: string, value: string, state = "inferred", evidenceQuote?: string) =>
  ({ fieldKey, value, state, ...(evidenceQuote ? { evidenceQuote } : {}) });

describe("residual skip persistence merge", () => {
  it("second skip never overwrites the first (stale fields snapshot)", () => {
    const fields = [f("identity.geography", "Malta")];
    const first = residualSkippedValue(fields, "location");
    // Panel fields prop does not refresh after the write; the
    // second skip merges locally-known skips instead.
    const second = residualSkippedValue(fields, "stayOffer", [first, "ask:audience.primary"]);
    const reloaded = [...fields, f(RESIDUAL_SKIPPED_FIELD, second, "confirmed")];
    // Price skip expands to every pack alias (fresh 5abb322);
    // Slice 3: ask:/location/audience alias-sync across surfaces.
    expect([...skippedResidualSlots(reloaded)].sort())
      .toEqual(["ask:audience.primary", "ask:identity.geography", "audience",
        "consultation", "location", "offerPrice", "setMenuPrice",
        "stayOffer", "treatmentOffer"]);
    const qs = residualQuestionsFromFields(reloaded, "hotels-experiences", DATE);
    expect(qs.some((q) => q.slot === "location")).toBe(false);
    expect(qs.some((q) => q.slot === "stayOffer")).toBe(false);
  });
});

describe("Places town admission", () => {
  const placesReceipt = f("identity.places-fallback", "suggested|live|attempted|St Julian's|88",
    "inferred", "Powered by Google · match 88/100 · town St Julian's · slot placesReceipt · Suggested — owner must confirm.");

  it("country-only geography + Places receipt town = Suggested town, not typed-only", () => {
    const fields = [f("identity.geography", "Malta"), placesReceipt,
      f("identity.sector-pack-id", "hotels-experiences")];
    const projected = projectBrainFields(fields);
    const geo = projected.find((x) => x.fieldKey === "identity.geography");
    expect(geo?.value).toBe("St Julian's, Malta");
    expect(geo?.state).toBe("inferred"); // never auto-confirmed
    const qs = residualQuestionsFromFields(fields, "hotels-experiences", DATE);
    const town = qs.find((q) => q.slot === "location");
    expect(town?.options).toEqual(["St Julian's, Malta"]);
    expect(town?.receipt).toContain("Powered by Google");
  });

  it("branch options become tap options; nothing picked for owner", () => {
    const fields = [f("identity.branch-options", "Mosta, Malta | Birkirkara, Malta",
      "inferred", "Powered by Google · branch options · Suggested — owner must confirm.")];
    expect(placesTownOptions(fields).options).toEqual(["Mosta, Malta", "Birkirkara, Malta"]);
    expect(projectBrainFields(fields).some((x) => x.fieldKey === "identity.geography")).toBe(false);
  });

  it("write gate admits Places geography on synthetic fallback, attribution first", () => {
    const kept = validateAndDeduplicateBrandBrainProposals([{
      section: "identity", fieldKey: "identity.geography", value: "St Julian's, Malta",
      sourceIds: [], evidence: "inferred",
      evidenceQuote: "Powered by Google · match 88/100 · town St Julian's · slot location · Suggested — owner must confirm. "
        + "Google Places listing abc: \"Radisson\", Hotel, St Julian's, Malta. ".repeat(4),
    } as never], {
      inspectedSourceIds: new Set(), syntheticFallback: true,
      sourceRequiredFields: new Set(["identity.geography"]),
      valueLimit: () => 10_000,
    });
    expect(kept.map((p) => p.fieldKey)).toContain("identity.geography");
    expect(kept[0]?.evidenceQuote?.startsWith("Powered by Google")).toBe(true);
    expect(kept[0]?.evidenceQuote?.length).toBeLessThanOrEqual(320);
  });
});

describe("claims garble / admission", () => {
  it("claims-to-avoid naming blocked claims admits; garbled list blocks", () => {
    const clean = evaluateAdmission([{
      fieldKey: "boundaries.claims-to-avoid",
      value: "Verify before repeating: best in Malta; number one",
    }]).slots[0]!;
    expect(clean.verdict).not.toBe("block");
    const garbled = evaluateAdmission([{
      fieldKey: "boundaries.claims-to-avoid",
      value: "Home, About, Menu, Gallery, Reviews, BestHotelInMaltaAwardWinningGuaranteedResults",
    }]).slots[0]!;
    expect(garbled.verdict).toBe("block");
    expect(garbled.reasons).toContain("claims-garble");
  });

  it("blocked-claim offer clause suppressed, clean priced clause survives", () => {
    expect(confirmedOfferCopy("Best in Malta dining (website · 2026-12-22)").blocked)
      .toBe("claim-suppressed");
    const kept = confirmedOfferCopy("Set menu — EUR 32.00; best in Malta (website · 2026-12-22)");
    expect(kept.phrase).toContain("EUR 32.00");
    expect(kept.phrase.toLowerCase()).not.toContain("best in malta");
  });

  it("draft caption without claim copy admits (restaurant save path)", () => {
    expect(evaluateDraftAdmission({
      title: "Restaurant dining in Valletta",
      caption: "Restaurant dining at Commando in Valletta. Book a table.",
    }).verdict).toBe("admit");
  });

  it("read projection drops garbled claims rows", () => {
    const projected = projectBrainFields([
      f("boundaries.claims-to-avoid", "Home, About, Menu, Gallery, Reviews, Contact"),
    ]);
    expect(projected.some((x) => x.fieldKey === "boundaries.claims-to-avoid")).toBe(false);
  });
});
