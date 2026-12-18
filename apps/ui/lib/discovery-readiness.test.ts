import { describe, expect, it } from "vitest";
import { describeDiscoveryReadiness } from "./discovery-readiness";

const base = { authenticated: true, brandId: "brand /1", pathname: "/settings" } as const;
type Activation = NonNullable<Parameters<typeof describeDiscoveryReadiness>[0]["activation"]>;
const ready: Activation = {
  status: "ready-for-hunter", hunterReady: true,
  readiness: { status: "ready", score: 100, brandIntelligenceScore: 90, confidence: 90, evidenceCoverage: 90, gaps: [] },
};

describe("shared Discovery readiness", () => {
  it("uses the actual Hunter gate rather than a label or score", () => {
    expect(describeDiscoveryReadiness({ ...base, activation: ready })).toMatchObject({ state: "ready", canRun: true });
    const blocked = describeDiscoveryReadiness({ ...base, activation: { ...ready, hunterReady: false, status: "needs-review" } });
    expect(blocked).toMatchObject({ state: "needs-review", canRun: false, action: { href: "/brand?brand=brand%20%2F1&section=dna#brand-brain" } });
  });

  it("never names positioning/content as Hunter blockers (exactly-3-tap gate)", () => {
    const blocked = describeDiscoveryReadiness({ ...base, activation: {
      ...ready, hunterReady: false, status: "needs-review",
      weakFields: ["positioning.value-proposition", "content.pillars"],
    } });
    expect(blocked.detail).not.toContain("positioning");
    expect(blocked.detail).toContain("sector, audience and offer");
  });

  it("turns missing context into concrete next steps", () => {
    const blocked = describeDiscoveryReadiness({ ...base, activation: {
      ...ready, status: "needs-enrichment", hunterReady: false,
      readiness: { ...ready.readiness, gaps: ["audience", "positioning", "unknown-future-key"] },
    } });
    expect(blocked.detail).toContain("audience");
    expect(blocked.detail).not.toContain("positioning");
    expect(blocked.detail).not.toContain("unknown-future-key");
  });

  it("links sector blockers to the editor without enabling Discovery", () => {
    const blocked = describeDiscoveryReadiness({ ...base, activation: {
      ...ready, status: "needs-enrichment", hunterReady: false,
      sectorClassification: { status: "needs-confirmation", candidatePackIds: ["motorcycles"], sourceIds: [], evidenceFieldKeys: [], reason: "Confirm the suggested sector." },
    } });
    expect(blocked).toMatchObject({ canRun: false, needsSector: true, detail: "Confirm the suggested sector.",
      action: { label: "Confirm your sector", href: "/brand?brand=brand%20%2F1&section=dna&review=sector" } });
  });

  it("distinguishes no Brand from a transient failure and retries the same route", () => {
    expect(describeDiscoveryReadiness({ ...base, brandId: undefined })).toMatchObject({ state: "no-brand", canRun: false });
    expect(describeDiscoveryReadiness(base)).toMatchObject({ state: "unavailable", canRun: false, action: { href: "/settings?brand=brand%20%2F1", reload: true } });
    expect(describeDiscoveryReadiness({ ...base, authenticated: false })).toMatchObject({ state: "preview", canRun: false });
  });
});
