import { describe, expect, it } from "vitest";
import type { BrandOpportunityDto } from "@kairo/contracts";
import type { HunterRunRecord } from "./hunter-run-record";
import { selectWeeklyInstagramTopics } from "./weekly-instagram-topics";

const NOW = new Date("2026-12-07T18:00:00Z");
const RUN: HunterRunRecord = {
  schemaVersion: "1", runId: "run-1", workspaceId: "workspace-1", brandId: "brand-1",
  snapshotVersion: "brand-1@2", planVersion: "plan@3", trigger: "manual", status: "succeeded",
  startedAt: "2026-12-07T17:57:00Z", completedAt: "2026-12-07T17:58:00Z",
  evidenceCount: 6, candidateCount: 5, opportunityCount: 5, sourcesScanned: ["site-a", "site-b"],
  degradedSources: ["site-b"],
};

function opportunity(id: string, title: string, overall: number, runId = RUN.runId): BrandOpportunityDto {
  const signalId = `signal-${id}`;
  return {
    id, title, workspaceId: RUN.workspaceId, brandId: RUN.brandId, status: "new",
    developmentDirection: "Show owners a practical checklist at their next stop",
    signalIds: [signalId],
    evidenceSources: [{ id: signalId, title: "Retrieved owner guide", sourceUrl: `https://example.com/${id}`,
      provider: "fixture", retrievedAt: RUN.startedAt }],
    intelligence: {
      id, workspaceId: RUN.workspaceId, brandId: RUN.brandId,
      scores: { overall },
      provenance: { hunterRunId: runId, snapshotVersion: RUN.snapshotVersion, planVersion: RUN.planVersion },
      evidence: { signalIds: [signalId] },
      explanation: { brandFitReason: "Helps Duke riders with a practical ownership goal." },
    },
  } as BrandOpportunityDto;
}

const service = () => opportunity("service", "Record your next service", .8);
const photo = () => opportunity("photo", "Photograph your bike at a roadside stop", .9);

describe("weekly Instagram topic selection", () => {
  it("uses a cap of two, deterministic tie-breaking, stored evidence and brand explanation", () => {
    const trip = opportunity("trip", "Preparing a weekend route", .8);
    const selection = selectWeeklyInstagramTopics(RUN, [service(), trip, photo()], NOW);
    expect(selection).toMatchObject({
      runId: RUN.runId, target: 2, state: "topics-selected", degradedSourceCount: 1,
      topics: [
        { opportunityId: "photo", format: "carousel", sources: [{ id: "signal-photo" }] },
        { opportunityId: "service", format: "carousel", brandFitReason: "Helps Duke riders with a practical ownership goal." },
      ],
    });
    expect(selectWeeklyInstagramTopics(RUN, [photo(), trip, service()], NOW)).toEqual(selection);
  });

  it.each([["running", "research-running"], ["failed", "research-failed"]] as const)(
    "never replaces %s research with a historical or apparently valid candidate", (status, state) => {
      expect(selectWeeklyInstagramTopics({ ...RUN, status }, [photo()], NOW)).toMatchObject({ state, topics: [] });
    },
  );

  it("replays the same saved public signals despite duplicates, a failed source and reordered records", () => {
    const tyres = opportunity("tyre-checks", "Check your tyres before a ride", .9);
    tyres.evidenceSources![0]!.sourceUrl =
      "https://tires.bridgestone.com/en-us/learn/motorcycle/tire-maintenance/motorcycle-tire-safety-and-maintenance-manual";
    const light = opportunity("photo-light", "Use side light at a photo stop", .9);
    light.evidenceSources![0]!.sourceUrl =
      "https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/using-shadows-and-light-in-your-photographs";
    const duplicate = opportunity("duplicate-light", "  Use side light at a photo stop! ", .85);
    duplicate.evidenceSources![0]!.sourceUrl = light.evidenceSources![0]!.sourceUrl;
    const missing = opportunity("missing", "Old ride event without evidence", 1);
    missing.evidenceSources = [];
    const old = opportunity("older-run", "Historical recommendation", 1, "old-run");
    const saved = [missing, tyres, duplicate, old, light];
    const orders = [saved, [...saved].reverse(), [...saved.slice(2), ...saved.slice(0, 2)]];
    const results = orders.map(rows => selectWeeklyInstagramTopics(RUN, JSON.parse(JSON.stringify(rows)), NOW));
    expect(results[0]).toMatchObject({
      state: "topics-selected", degradedSourceCount: 1,
      topics: [
        { opportunityId: "photo-light", sources: [{ id: "signal-photo-light", sourceUrl: light.evidenceSources![0]!.sourceUrl }] },
        { opportunityId: "tyre-checks", sources: [{ id: "signal-tyre-checks", sourceUrl: tyres.evidenceSources![0]!.sourceUrl }] },
      ],
    });
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
    expect(selectWeeklyInstagramTopics(RUN, [light, duplicate, missing, old], NOW)).toMatchObject({
      state: "partial-selection", topics: [{ opportunityId: "photo-light" }],
    });
  });

  it("does not present a successful but empty run as freshly researched topics", () => {
    expect(selectWeeklyInstagramTopics({ ...RUN, opportunityCount: 0 }, [photo()], NOW))
      .toMatchObject({ state: "no-eligible-topics", topics: [] });
  });

  it("excludes historic, cross-brand, mismatched-context, ignored, untracked and expired opportunities", () => {
    const old = opportunity("old", "Old topics", 1, "run-old");
    const wrongContext = service(); wrongContext.intelligence!.provenance.snapshotVersion = "earlier";
    const expired = opportunity("expired", "Old deadlines", .98);
    expired.details = { expiresAt: NOW.toISOString() } as BrandOpportunityDto["details"];
    const ignored = opportunity("ignored", "Avoided topics", 1); ignored.status = "ignored";
    const untracked = opportunity("orphaned", "Missing lineage", 1); delete untracked.intelligence;
    expect(selectWeeklyInstagramTopics(RUN, [
      photo(), expired, old, wrongContext, ignored, untracked, { ...service(), brandId: "another-brand" },
    ], NOW)).toMatchObject({ state: "partial-selection", topics: [{ opportunityId: "photo" }] });
    expect(selectWeeklyInstagramTopics(RUN, [
      expired, old, wrongContext, ignored, untracked, { ...service(), workspaceId: "another-workspace" },
    ], NOW)).toMatchObject({ state: "no-eligible-topics", topics: [] });
  });

  it("does not count repeated topics or output unlinked, missing, or invalid citation URLs", () => {
    const duplicate = opportunity("dup", "  Photograph your bike at a roadside stop! ", .85);
    const fabricated = service(); fabricated.intelligence!.evidence.signalIds = ["unrelated"];
    const invalid = opportunity("invalid", "Packing for a ride", .9);
    invalid.evidenceSources![0]!.sourceUrl = "https://user:pass@example.com/";
    const picked = photo();
    picked.evidenceSources!.push({ ...picked.evidenceSources![0]!, id: "unlinked", sourceUrl: "https://example.com/unlinked" });
    expect(selectWeeklyInstagramTopics(RUN, [fabricated, invalid, duplicate, picked], NOW))
      .toMatchObject({ state: "partial-selection", topics: [{ opportunityId: "photo", sources: [{ id: "signal-photo" }] }] });
    expect(selectWeeklyInstagramTopics(RUN, [fabricated, invalid], NOW).topics).toEqual([]);
  });
});
