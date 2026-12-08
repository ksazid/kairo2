import { describe, expect, it } from "vitest";
import type { HunterRunRecord } from "@kairo/domain/hunter-run-record";
import { readWeeklyResearchStatus } from "./weekly-research-status";

describe("weekly research status", () => {
  it("reports known degraded lanes and counts others without exposing raw metadata", () => {
    const run = {
      status: "succeeded", sourcesScanned: [" website ", "rss", "rss", "https://example.test/private"],
      degradedSources: ["rss", "private query", "private query", ""],
      failureMessage: "redacted details", evidenceCount: 2,
    } as HunterRunRecord;
    expect(readWeeklyResearchStatus(run)).toEqual({
      status: "succeeded", sourcesChecked: { sources: ["rss", "website"], otherCount: 1, total: 3 },
      sourcesUnavailable: { sources: ["rss"], otherCount: 1, total: 2 }, cost: { status: "unverified" },
    });
  });
  it("never infers zero cost or checked sources from a failed run with no metadata", () => {
    const run = { status: "failed", sourcesScanned: [], degradedSources: [] } as unknown as HunterRunRecord;
    expect(readWeeklyResearchStatus(run)).toEqual({
      status: "failed", sourcesChecked: { sources: [], otherCount: 0, total: 0 },
      sourcesUnavailable: { sources: [], otherCount: 0, total: 0 }, cost: { status: "unverified" },
    });
  });
});
