import { describe, expect, it } from "vitest";
import {
  classifyTrustLabel,
  TRUST_LABEL_META,
  trustLabelForBrandField,
  trustLabelForMetric,
} from "./trust-labels";

describe("classifyTrustLabel", () => {
  it("verified requires a connected source and a known sync time", () => {
    expect(classifyTrustLabel({
      kind: "metric",
      source: { connected: true, syncedAt: "2026-12-19T10:00:00Z" },
    })).toBe("verified");
    expect(classifyTrustLabel({
      kind: "metric",
      source: { connected: true, capturedAt: "2026-12-19T10:00:00Z" },
    })).toBe("verified");
    // Connected but never synced, or synced but not connected: not verified.
    expect(classifyTrustLabel({ kind: "metric", source: { connected: true } })).toBe("ai-inferred");
    expect(classifyTrustLabel({
      kind: "metric", source: { syncedAt: "2026-12-19T10:00:00Z" },
    })).toBe("ai-inferred");
    expect(classifyTrustLabel({
      kind: "metric", source: { connected: true, syncedAt: "not-a-date" },
    })).toBe("ai-inferred");
  });

  it("confirmed/owner values are owner-declared, never verified without sync", () => {
    expect(classifyTrustLabel({ kind: "fact", state: "confirmed" })).toBe("owner-declared");
    expect(classifyTrustLabel({ kind: "price", origin: "user-confirmed" })).toBe("owner-declared");
    expect(classifyTrustLabel({
      kind: "fact", state: "confirmed", source: { connected: true },
    })).toBe("owner-declared");
  });

  it("suggested/inferred/unknown values are ai-inferred", () => {
    expect(classifyTrustLabel({ kind: "fact", state: "suggested" })).toBe("ai-inferred");
    expect(classifyTrustLabel({ kind: "fact", origin: "ai-inferred" })).toBe("ai-inferred");
    expect(classifyTrustLabel({ kind: "fact", origin: "source-backed" })).toBe("ai-inferred");
    expect(classifyTrustLabel({})).toBe("ai-inferred");
  });

  it("inferred price, proof or discount claims are blocked", () => {
    for (const kind of ["price", "proof", "discount"]) {
      expect(classifyTrustLabel({ kind, state: "suggested" })).toBe("blocked");
      expect(classifyTrustLabel({ kind, origin: "ai-inferred" })).toBe("blocked");
    }
    // Even a connected, synced source does not rescue an inferred claim.
    expect(classifyTrustLabel({
      kind: "discount", state: "inferred",
      source: { connected: true, syncedAt: "2026-12-19T10:00:00Z" },
    })).toBe("blocked");
    // Owner-confirmed price/proof/discount is declared, not blocked.
    expect(classifyTrustLabel({ kind: "discount", state: "confirmed" })).toBe("owner-declared");
  });

  it("exposes plain-words meta for every label", () => {
    for (const meta of Object.values(TRUST_LABEL_META)) {
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.description.length).toBeGreaterThan(0);
    }
  });
});

describe("trust label derivation helpers", () => {
  it("brand fields: confirmed is owner-declared, suggested is ai-inferred", () => {
    expect(trustLabelForBrandField({ fieldKey: "audience", state: "confirmed" })).toBe("owner-declared");
    expect(trustLabelForBrandField({ fieldKey: "audience", state: "suggested" })).toBe("ai-inferred");
    expect(trustLabelForBrandField({ fieldKey: "offer.price", state: "suggested" })).toBe("blocked");
    expect(trustLabelForBrandField({ fieldKey: "offer.price", state: "confirmed" })).toBe("owner-declared");
  });

  it("metrics: sample is ai-inferred, live synced is verified, live unsynced is not", () => {
    expect(trustLabelForMetric({ sample: true, connected: true, syncedAt: "2026-12-19T10:00:00Z" }))
      .toBe("ai-inferred");
    expect(trustLabelForMetric({ connected: true, capturedAt: "2026-12-19T10:00:00Z" })).toBe("verified");
    expect(trustLabelForMetric({ connected: true })).toBe("ai-inferred");
    expect(trustLabelForMetric({})).toBe("ai-inferred");
  });
});
