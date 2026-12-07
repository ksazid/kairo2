import type { HunterRunDiagnostics, HunterDiagnosticStage, HunterQualityExclusion } from "@kairo/contracts";

export const HUNTER_RUN_SCHEMA_VERSION = "1" as const;

export type HunterRunTrigger = "manual" | "scheduled";
export type HunterRunStatus = "running" | "succeeded" | "failed";

export interface HunterRunRecord {
  schemaVersion: typeof HUNTER_RUN_SCHEMA_VERSION;
  runId: string;
  workspaceId: string;
  brandId: string;
  snapshotVersion: string;
  planVersion: string;
  trigger: HunterRunTrigger;
  status: HunterRunStatus;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  evidenceCount: number;
  candidateCount: number;
  opportunityCount: number;
  sourcesScanned: string[];
  degradedSources: string[];
  diagnostics?: HunterRunDiagnostics;
  failureCode?: string;
  failureMessage?: string;
}

export interface StartHunterRunInput {
  fixedRunId?: string;
  workspaceId: string;
  brandId: string;
  snapshotVersion: string;
  planVersion: string;
  trigger: HunterRunTrigger;
  startedAt: string;
}

export interface CompleteHunterRunInput {
  completedAt: string;
  durationMs: number;
  evidenceCount: number;
  candidateCount: number;
  opportunityCount: number;
  sourcesScanned: string[];
  degradedSources: string[];
  diagnostics?: HunterRunDiagnostics;
}

export interface FailHunterRunInput {
  completedAt: string;
  durationMs: number;
  sourcesScanned: string[];
  degradedSources: string[];
  failureCode: string;
  failureMessage: string;
}

export interface HunterRunRepository {
  start(accountId: string, input: StartHunterRunInput): Promise<HunterRunRecord>;
  complete(accountId: string, runId: string, input: CompleteHunterRunInput): Promise<HunterRunRecord>;
  fail(accountId: string, runId: string, input: FailHunterRunInput): Promise<HunterRunRecord>;
  listRecent(accountId: string, brandId: string, limit?: number): Promise<HunterRunRecord[]>;
  getById?(accountId: string, brandId: string, runId: string): Promise<HunterRunRecord | undefined>;
  getLatest(accountId: string, brandId: string): Promise<HunterRunRecord | undefined>;
}


const STAGES: ReadonlySet<string> = new Set<HunterDiagnosticStage>([
  "no-source-plan", "search-empty", "judgment-unavailable", "no-candidates",
  "quality-filter", "ranking-filter", "record-filter", "found",
]);
const EXCLUSIONS: readonly HunterQualityExclusion[] = [
  "missing-evidence", "brand-boundary", "repeat", "below-quality-floor", "diversity-or-limit",
];
const COUNTS = ["fetchedCount", "scoredCount", "qualityFilteredCount", "rankingFilteredCount", "recordFilteredCount"] as const;

export function parseHunterRunDiagnostics(value: unknown): HunterRunDiagnostics | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.stage !== "string" || !STAGES.has(raw.stage)) return undefined;
  if (COUNTS.some(key => !safeCount(raw[key]))) return undefined;
  const counts = Object.fromEntries(COUNTS.map(key => [key, raw[key]])) as Pick<HunterRunDiagnostics, typeof COUNTS[number]>;
  const reasons = raw.qualityExclusions && typeof raw.qualityExclusions === "object"
    ? raw.qualityExclusions as Record<string, unknown> : {};
  const qualityExclusions = Object.fromEntries(EXCLUSIONS.flatMap(key =>
    safeCount(reasons[key]) && reasons[key] > 0 ? [[key, reasons[key]]] : [],
  ));
  return { stage: raw.stage as HunterDiagnosticStage, ...counts,
    ...(Object.keys(qualityExclusions).length ? { qualityExclusions } : {}) };
}

function safeCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
}
