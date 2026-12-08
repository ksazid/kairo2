import type { BrandOpportunityDto } from "@kairo/contracts";
import { materiallySimilarOpportunity } from "./discovery";
import type { HunterRunRecord } from "./hunter-run-record";

const TARGET = 2 as const;
type Evidence = NonNullable<BrandOpportunityDto["evidenceSources"]>[number];

export interface WeeklyInstagramTopic {
  opportunityId: string;
  title: string;
  direction: string;
  brandFitReason: string;
  sources: Evidence[];
  format: "carousel";
}

export interface WeeklyInstagramTopicSelection {
  runId: string;
  target: typeof TARGET;
  state: "research-running" | "research-failed" | "no-eligible-topics" | "partial-selection" | "topics-selected";
  degradedSourceCount: number;
  topics: WeeklyInstagramTopic[];
}

/** Selects inputs for drafting, not approved claims or review-ready content. Never fills gaps from an older run. */
export function selectWeeklyInstagramTopics(
  run: HunterRunRecord,
  opportunities: readonly BrandOpportunityDto[],
  now: Date,
): WeeklyInstagramTopicSelection {
  const base = { runId: run.runId, target: TARGET, degradedSourceCount: new Set(run.degradedSources).size };
  if (run.status !== "succeeded") return {
    ...base, state: run.status === "running" ? "research-running" : "research-failed", topics: [],
  };
  if (!Number.isFinite(now.getTime()) || !run.completedAt || !Number.isFinite(Date.parse(run.completedAt)) ||
    Date.parse(run.completedAt) > now.getTime() || run.evidenceCount < 1 || run.opportunityCount < 1) {
    return { ...base, state: "no-eligible-topics", topics: [] };
  }

  const ranked = opportunities
    .filter((opportunity) => {
      const intelligence = opportunity.intelligence;
      const expiresAt = opportunity.details?.expiresAt;
      if (!intelligence || opportunity.workspaceId !== run.workspaceId || opportunity.brandId !== run.brandId ||
        intelligence.workspaceId !== run.workspaceId || intelligence.brandId !== run.brandId ||
        intelligence.id !== opportunity.id || intelligence.provenance.hunterRunId !== run.runId ||
        intelligence.provenance.snapshotVersion !== run.snapshotVersion || intelligence.provenance.planVersion !== run.planVersion ||
        !Number.isFinite(intelligence.scores.overall) || !opportunity.title.trim() ||
        !opportunity.developmentDirection.trim() || !intelligence.explanation.brandFitReason.trim() ||
        (expiresAt !== undefined && !(Date.parse(expiresAt) > now.getTime()))) return false;
      return opportunity.status === "new" || opportunity.status === "saved";
    })
    .sort((a, b) => b.intelligence!.scores.overall - a.intelligence!.scores.overall ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const topics: WeeklyInstagramTopic[] = [];
  for (const candidate of ranked) {
    if (topics.some((topic) => topic.opportunityId === candidate.id ||
      normalizedTitle(topic.title) === normalizedTitle(candidate.title) ||
      materiallySimilarOpportunity(
        { topic: topic.title, developmentDirection: topic.direction },
        { topic: candidate.title, developmentDirection: candidate.developmentDirection },
      ))) continue;

    const supportedIds = new Set(candidate.intelligence!.evidence.signalIds);
    const opportunityIds = new Set(candidate.signalIds);
    const sources = [...new Map((candidate.evidenceSources ?? [])
      .filter((source) => supportedIds.has(source.id) && opportunityIds.has(source.id) &&
        source.title.trim() && hasSourceUrl(source.sourceUrl))
      .map((source) => [source.id, source])).values()];
    if (sources.length === 0) continue;
    topics.push({
      opportunityId: candidate.id, title: candidate.title, direction: candidate.developmentDirection,
      brandFitReason: candidate.intelligence!.explanation.brandFitReason, sources, format: "carousel",
    });
    if (topics.length === Math.min(TARGET, run.opportunityCount)) break;
  }
  return {
    ...base,
    state: topics.length === TARGET ? "topics-selected" : topics.length ? "partial-selection" : "no-eligible-topics",
    topics,
  };
}

function normalizedTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function hasSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch {
    return false;
  }
}
