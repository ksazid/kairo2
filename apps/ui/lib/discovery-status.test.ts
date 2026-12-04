import { describe, expect, it } from "vitest";
import { discoveryEmptyState, discoveryRefreshMessage, explainHunterResult } from "./discovery-status";

describe("Discover status", () => {
  it("does not imply discoveries exist before Hunter has run", () => {
    expect(discoveryEmptyState({ authenticated: true, brandId: "brand-1", latestRun: null })).toEqual({
      title: "Ready to discover",
      message: expect.stringContaining("no discovery run has completed yet"),
    });
  });

  it("distinguishes a successful zero-opportunity run from readiness", () => {
    expect(discoveryEmptyState({
      authenticated: true,
      brandId: "brand-1",
      latestRun: {
        runId: "run-1",
        trigger: "manual",
        status: "succeeded",
        startedAt: "2026-09-06T00:00:00.000Z",
        completedAt: "2026-09-06T00:01:00.000Z",
        evidenceCount: 8,
        candidateCount: 3,
        opportunityCount: 0,
      },
    })).toEqual({
      title: "No new discoveries found",
      message: expect.stringContaining("will not fill Discover with demo or weak matches"),
    });
  });

  it("surfaces a failed latest Hunter run without exposing technical details", () => {
    const state = discoveryEmptyState({
      authenticated: true,
      brandId: "brand-1",
      latestRun: {
        runId: "run-1",
        trigger: "manual",
        status: "failed",
        startedAt: "2026-09-06T00:00:00.000Z",
        completedAt: "2026-09-06T00:01:00.000Z",
        evidenceCount: 0,
        candidateCount: 0,
        opportunityCount: 0,
        failureMessage: "could not determine data type of parameter $1",
      },
    });
    expect(state.title).toBe("Last discovery run failed");
    expect(state.message).not.toContain("parameter $1");
  });

  it.each([
    ["no-source-plan", "No enabled source"],
    ["search-empty", "Add a current source"],
    ["judgment-unavailable", "could not score it"],
    ["no-candidates", "found no supported new angle"],
    ["quality-filter", "did not meet the evidence or Brand-fit bar"],
    ["ranking-filter", "none passed final ranking"],
    ["record-filter", "none became new opportunities"],
  ] as const)("gives a specific next step for %s", (stage, expected) => {
    expect(explainHunterResult({
      evidenceCount: 2, candidateCount: 1, opportunityCount: 0,
      diagnostics: { stage, fetchedCount: 4, scoredCount: 1, qualityFilteredCount: 1, rankingFilteredCount: 0, recordFilteredCount: 0 },
    })).toContain(expected);
  });

  it("reports degraded sources after a zero-opportunity refresh", () => {
    expect(discoveryRefreshMessage({ evidenceCount: 0, candidateCount: 0, opportunityCount: 0, degradedSources: ["instagram"] }))
      .toContain("1 source was unavailable");
  });
});
