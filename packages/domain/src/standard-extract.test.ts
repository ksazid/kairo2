import { describe, expect, it } from "vitest";
import {
  isOwnerTapField, isStandardExtractField, ownerTapsRequiredBeforeHunter,
} from "./standard-extract";

describe("standard extract contract", () => {
  it("standard fields are only reliably-present website data", () => {
    for (const key of ["identity.geography", "identity.products-services", "identity.offers", "identity.language"])
      expect(isStandardExtractField(key), key).toBe(true);
    for (const key of ["identity.sector", "identity.category", "audience.primary", "goals.objectives", "voice.tone", "positioning.value-proposition", "content.pillars"])
      expect(isStandardExtractField(key), key).toBe(false);
  });

  it("interpretive fields are owner-tap, never auto-confirmed", () => {
    for (const key of ["identity.sector-pack-id", "identity.category", "audience.primary", "goals.objectives", "voice.tone"])
      expect(isOwnerTapField(key), key).toBe(true);
    expect(isOwnerTapField("identity.geography")).toBe(false);
  });

  it("Hunter needs owner taps for sector, audience and offer; inferred never counts", () => {
    const inferred = [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "inferred" },
      { fieldKey: "audience.primary", value: "Local diners", state: "inferred" },
      { fieldKey: "identity.products-services", value: "Ftira, rabbit", state: "inferred" },
    ];
    expect(ownerTapsRequiredBeforeHunter(inferred)).toEqual(["sector", "audience", "offer"]);
    const tapped = inferred.map((f) => ({ ...f, state: "confirmed" }));
    expect(ownerTapsRequiredBeforeHunter(tapped)).toEqual([]);
    expect(ownerTapsRequiredBeforeHunter([])).toEqual(["sector", "audience", "offer"]);
  });
});
