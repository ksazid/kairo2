import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type {
  AgentRuntimePort,
  ToolGatewayPort,
} from "@kairo/agent-contracts";
import { KairoService, type KairoRepository } from "@kairo/domain";
import {
  DEFAULT_HUNTER_ROLLOUT_POLICY,
  evaluateHunterRolloutReadiness,
  type HunterCriticalViolation,
} from "@kairo/domain/hunter-rollout";
import { BrandBrainBootstrapService } from "@kairo/domain/brand-brain-bootstrap";
import { SanitizingPublicBrandReferenceReader } from "@kairo/domain/brand-brain-sanitizing-reader";
import { createBrandBrainActivationSnapshot } from "@kairo/domain/brand-brain-activation";
import {
  projectInitialBrandDiscoveryPlan,
  type BrandDiscoveryPlan,
} from "@kairo/domain/brand-discovery-plan";
import {
  buildTopicGraph,
  type SectorPackId,
} from "@kairo/domain/brand-intelligence";
import {
  projectBrandIntelligenceSnapshot,
  type BrandIntelligenceSnapshot,
} from "@kairo/domain/brand-intelligence-snapshot";
import {
  prepareBrandPreferenceState,
  type BrandPreferenceState,
} from "@kairo/domain/brand-preference-state";
import type { DiscoveryService } from "@kairo/domain/discovery-service";
import {
  projectBrandIntelligenceProfile,
  type BrandIntelligenceProfile,
  type DiscoverySourceDefinition,
} from "@kairo/domain/source-policy";
import { selectSectorIntelligencePack } from "@kairo/domain/sector-packs";
import {
  ReadOnlyHunterShadowLaneExecutor,
  type HunterShadowCandidateTrace,
  type HunterShadowExecutionContext,
} from "@kairo/worker/hunter-shadow-lane-adapters";
import {
  hunterShadowControlComparabilityFailures,
  isHunterShadowControlComparable,
  runHunterShadowEvidenceBatch,
  type HunterShadowControlLaneResult,
  type HunterShadowEvidenceBatch,
  type HunterShadowRunCase,
} from "@kairo/worker/hunter-shadow-evidence-runner";
import type { HunterRunInput } from "@kairo/worker/hunter";
import { PgHunterClosedLoopStore } from "./batch7-closed-loop-store";
import { PgBrandDiscoveryPlanRepository } from "./brand-discovery-plan-postgres";
import { buildEphemeralPublicBrandContexts } from "./hunter-shadow-ephemeral-brands";
import { PgBrandCreator } from "./brand-creator";
import { SourceIntelligenceBrandReferenceReader } from "./source-intelligence";

const SHA40 = /^[0-9a-f]{40}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface HunterShadowOperationalRequest {
  runId: string;
  releaseSha: string;
  brandCount: number;
  runsPerBrand: number;
  allowEphemeralPublicBrands: boolean;
  allowDisposablePersistedAnchor: boolean;
  preGate: boolean;
  includeDetails: boolean;
  anchorBrandId?: string;
  caseIndex?: number;
  persistedAnchorBrandKey?: string;
}

export interface HunterShadowOperationalEvidence {
  schemaVersion: 1;
  evidenceKind: "hunter-v2-shadow-operational";
  runId: string;
  releaseSha: string;
  startedAt: string;
  completedAt: string;
  brandCount: number;
  pairCount: number;
  cohort: { persistedBrands: number; disposablePersistedBrands: number; ephemeralPublicBrands: number };
  costScope: "model-plus-configured-search";
  gateMode: "pre-gate" | "full";
  chunk?: { caseIndex: number; caseCount: 9; cohortFingerprint: string };
  readiness: HunterShadowEvidenceBatch["readiness"];
  observations: Array<{
    comparisonId: string;
    brandKey: string;
    v1QualityScore: number;
    v2QualityScore: number;
    retrievalCoverage: number;
    v1LatencyMs: number;
    v2LatencyMs: number;
    v1CostUsd: number;
    v2CostUsd: number;
    v2Failure: boolean;
    explorationShare: number;
    maximumTopicShare: number;
    criticalViolations?: string[];
  }>;
  brandEvidence?: Array<{
    brandKey: string;
    brandName: string;
    discoveryTopics: Array<{ id: string; name: string; audience: string }>;
    intents: HunterShadowCandidateTrace["intents"];
    runs: Array<{
      comparisonId: string;
      selected: HunterShadowCandidateTrace["selected"];
      diagnostics: HunterShadowCandidateTrace["diagnostics"];
    }>;
  }>;
}

/** Combines independently captured Free-plan pre-gate pairs; never certifies the 30-pair gate. */
export function aggregateHunterShadowPreGateChunks(chunks: readonly HunterShadowOperationalEvidence[]) {
  if (chunks.length !== 9) throw new Error("The 3-by-3 pre-gate requires all nine one-pair chunks");
  const first = chunks[0]!;
  if (!first.chunk) throw new Error("Missing one-pair chunk metadata");
  const seen = new Set<number>();
  const brandByPosition = new Map<number, string>();
  for (const item of chunks) {
    const index = item.chunk?.caseIndex;
    if (
      item.schemaVersion !== 1 || item.evidenceKind !== "hunter-v2-shadow-operational" ||
      item.gateMode !== "pre-gate" || item.costScope !== "model-plus-configured-search" ||
      item.runId !== first.runId || item.releaseSha !== first.releaseSha ||
      item.chunk?.cohortFingerprint !== first.chunk.cohortFingerprint ||
      item.chunk?.caseCount !== 9 || !Number.isInteger(index) ||
      index === undefined || index < 1 || index > 9 || seen.has(index) ||
      item.pairCount !== 1 || item.observations.length !== 1 ||
      item.cohort.persistedBrands !== first.cohort.persistedBrands ||
      item.cohort.disposablePersistedBrands !== first.cohort.disposablePersistedBrands ||
      item.cohort.ephemeralPublicBrands !== first.cohort.ephemeralPublicBrands
    ) throw new Error("One-pair chunks have missing, duplicate or inconsistent provenance");
    seen.add(index);
    const observation = item.observations[0]!;
    if (observation.comparisonId !== `${item.runId}:${observation.brandKey}:${String((index - 1) % 3 + 1).padStart(2, "0")}`) {
      throw new Error("One-pair chunk does not match its planned case index");
    }
    const brandPosition = Math.floor((index - 1) / 3);
    const prior = brandByPosition.get(brandPosition);
    if (prior && prior !== observation.brandKey) throw new Error("Brand changed within the planned cohort");
    brandByPosition.set(brandPosition, observation.brandKey);
  }
  if (new Set(brandByPosition.values()).size !== 3) throw new Error("The pre-gate requires three distinct Brands");
  const observations = [...chunks].sort((a, b) => a.chunk!.caseIndex - b.chunk!.caseIndex)
    .map((item) => {
      const { comparisonId, brandKey, criticalViolations, ...metrics } = item.observations[0]!;
      return {
        runId: comparisonId, brandId: brandKey, ...metrics,
        ...(criticalViolations ? { criticalViolations: criticalViolations as HunterCriticalViolation[] } : {}),
      };
    });
  const readiness = evaluateHunterRolloutReadiness({
    shadow: observations,
    policy: { ...DEFAULT_HUNTER_ROLLOUT_POLICY, minShadowRuns: 9 },
    productionEnableApproved: false,
  });
  return {
    runId: first.runId,
    releaseSha: first.releaseSha,
    cohortFingerprint: first.chunk.cohortFingerprint,
    pairCount: 9 as const,
    preGatePassed: readiness.shadowReady,
    metrics: readiness.metrics,
    blockers: readiness.blockers,
  };
}

export const HUNTER_SHADOW_DISPOSABLE_BOOTSTRAP_MODE = "source-backed-deterministic" as const;

export const HUNTER_SHADOW_MODEL_PRESSURE_POLICY = {
  deepAnalysisConcurrency: 1,
  betweenControlPreflightsMs: 90_000,
  afterScreeningDelayMs: 90_000,
  betweenPairsDelayMs: 90_000,
} as const;

export const HUNTER_SHADOW_OPERATIONAL_CANDIDATE_PROFILE = {
  maxIntents: 2,
  maxSourcesPerIntent: 2,
  maxPaidIntents: 2,
  maxExternalCalls: 2,
  maxSemanticCalls: 0,
  deepLimit: 2,
  deepAnalysisConcurrency: HUNTER_SHADOW_MODEL_PRESSURE_POLICY.deepAnalysisConcurrency,
  maxCandidates: 6,
  enforceCertifiedFinalShares: true,
  preferMeasuredQuality: true,
} as const;

export interface ExecuteHunterShadowEvidenceOptions {
  pool: Pool;
  store: KairoRepository;
  discovery: DiscoveryService;
  tools: ToolGatewayPort;
  runtime: AgentRuntimePort;
  sourceRegistry: readonly DiscoverySourceDefinition[];
  request: HunterShadowOperationalRequest;
  searchCostUsdBySource?: Readonly<Record<string, number>>;
  sleep?: (ms: number) => Promise<void>;
}

export function hunterControlCapacityCheckFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): { runId: string; releaseSha: string } | undefined {
  const runId = env.KAIRO_HUNTER_CONTROL_CAPACITY_CHECK_RUN_ID?.trim();
  if (!runId) return undefined;
  if (!RUN_ID.test(runId)) throw new Error("Hunter control capacity check run ID is invalid");
  const releaseSha = env.KAIRO_RELEASE_SHA?.trim() ?? "";
  if (!SHA40.test(releaseSha)) throw new Error("Hunter control capacity check requires exact release SHA");
  return { runId, releaseSha };
}

export async function executeHunterControlCapacityCheck(
  options: Omit<ExecuteHunterShadowEvidenceOptions, "request"> & {
    request: { runId: string; releaseSha: string };
  },
): Promise<{
  runId: string;
  releaseSha: string;
  comparable: boolean;
  evidenceCount: number;
  modelInvocationCount: number;
  recommendationCount: number;
  costUsd: number;
  latencyMs: number;
  criticalDependencyFailures: HunterShadowControlLaneResult["criticalDependencyFailures"];
}> {
  const core = new KairoService(options.store);
  const planStore = new PgBrandDiscoveryPlanRepository(options.pool);
  const closedLoop = new PgHunterClosedLoopStore(options.pool);
  let selected: Omit<HunterShadowExecutionContext, "referenceTime"> | undefined;
  for (const candidate of await listCandidateBrands(options.pool, 30)) {
    selected = await loadReadOnlyBrandContext({
      pool: options.pool, core, discovery: options.discovery, planStore, closedLoop,
      accountId: candidate.accountId, brandId: candidate.brandId,
    }).catch(() => undefined);
    if (selected) break;
  }
  if (!selected) throw new Error("Hunter control capacity check found no Hunter-ready persisted Brand");
  const referenceTime = new Date().toISOString();
  const context: HunterShadowExecutionContext = {
    ...selected, referenceTime,
    hunterInput: { ...selected.hunterInput, refreshSeed: referenceTime },
  };
  const executor = new ReadOnlyHunterShadowLaneExecutor({
    loadContext: async () => context,
    tools: options.tools,
    runtime: options.runtime,
    sourceRegistry: options.sourceRegistry,
    searchCostUsdBySource: options.searchCostUsdBySource ?? {},
    controlRetry: { maxAttempts: 1 },
  });
  const control = await executor.runControl({
    comparisonId: options.request.runId + ":control-capacity",
    workspaceId: context.hunterInput.brand.workspaceId,
    brandId: context.hunterInput.brand.brandId,
    inputFingerprint: createHash("sha256").update(options.request.runId + options.request.releaseSha).digest("hex"),
  });
  return {
    ...options.request,
    comparable: isHunterShadowControlComparable(control),
    evidenceCount: control.evidenceCount,
    modelInvocationCount: control.modelInvocationCount,
    recommendationCount: control.recommendationCount,
    costUsd: control.metadata.costUsd,
    latencyMs: control.metadata.latencyMs,
    criticalDependencyFailures: control.criticalDependencyFailures,
  };
}

export function hunterShadowEvidenceRequestFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): HunterShadowOperationalRequest | undefined {
  const runId = env.KAIRO_HUNTER_SHADOW_EVIDENCE_RUN_ID?.trim();
  if (!runId) return undefined;
  if (!RUN_ID.test(runId)) {
    throw new Error("KAIRO_HUNTER_SHADOW_EVIDENCE_RUN_ID is invalid");
  }

  const releaseSha = env.KAIRO_HUNTER_SHADOW_EVIDENCE_RELEASE_SHA?.trim() ?? "";
  if (!SHA40.test(releaseSha)) {
    throw new Error(
      "KAIRO_HUNTER_SHADOW_EVIDENCE_RELEASE_SHA must be an exact lowercase 40-character SHA",
    );
  }
  const configuredRelease = env.KAIRO_RELEASE_SHA?.trim() ?? "";
  if (configuredRelease !== releaseSha) {
    throw new Error(
      "Hunter shadow evidence release SHA must match KAIRO_RELEASE_SHA",
    );
  }

  const preGate =
    env.KAIRO_HUNTER_SHADOW_EVIDENCE_PRE_GATE?.trim().toLowerCase() === "true";
  const includeDetails =
    env.KAIRO_HUNTER_SHADOW_EVIDENCE_INCLUDE_DETAILS?.trim().toLowerCase() === "true";

  const brandCount = boundedInteger(
    env.KAIRO_HUNTER_SHADOW_EVIDENCE_BRANDS,
    3,
    "KAIRO_HUNTER_SHADOW_EVIDENCE_BRANDS",
    3,
    10,
  );
  const runsPerBrand = boundedInteger(
    env.KAIRO_HUNTER_SHADOW_EVIDENCE_RUNS_PER_BRAND,
    10,
    "KAIRO_HUNTER_SHADOW_EVIDENCE_RUNS_PER_BRAND",
    1,
    20,
  );
  const minimumPairs = preGate ? 9 : 30;
  if (brandCount * runsPerBrand < minimumPairs) {
    throw new Error(
      "Hunter shadow evidence requires at least " + minimumPairs + " paired runs",
    );
  }
  const caseIndexRaw = env.KAIRO_HUNTER_SHADOW_EVIDENCE_CASE_INDEX?.trim();
  const caseIndex = caseIndexRaw
    ? boundedInteger(caseIndexRaw, 1, "KAIRO_HUNTER_SHADOW_EVIDENCE_CASE_INDEX", 1, 9)
    : undefined;
  if (caseIndex !== undefined && (!preGate || brandCount !== 3 || runsPerBrand !== 3)) {
    throw new Error("One-pair Hunter shadow evidence requires the 3-by-3 pre-gate cohort");
  }
  const persistedAnchorBrandKey = env.KAIRO_HUNTER_SHADOW_EVIDENCE_PERSISTED_BRAND_KEY?.trim();
  if (persistedAnchorBrandKey && (
    !/^[0-9a-f]{16}$/.test(persistedAnchorBrandKey) ||
    !preGate || brandCount !== 3 || runsPerBrand !== 3 ||
    env.KAIRO_HUNTER_SHADOW_EVIDENCE_EPHEMERAL_PUBLIC_BRANDS?.trim().toLowerCase() !== "true"
  )) throw new Error("Pinned persisted Hunter anchor requires a 3-by-3 pre-gate with public fixtures");

  if (
    env.EXA_API_KEY?.trim() &&
    !env.KAIRO_HUNTER_AGENT_REACH_SEARCH_COST_USD?.trim()
  ) {
    throw new Error(
      "KAIRO_HUNTER_AGENT_REACH_SEARCH_COST_USD is required when Agent Reach/Exa is enabled for shadow evidence",
    );
  }

  const anchorBrandIdRaw =
    env.KAIRO_HUNTER_SHADOW_EVIDENCE_ANCHOR_BRAND_ID?.trim().toLowerCase();
  if (anchorBrandIdRaw && !UUID.test(anchorBrandIdRaw)) {
    throw new Error(
      "KAIRO_HUNTER_SHADOW_EVIDENCE_ANCHOR_BRAND_ID must be a valid lowercase UUID",
    );
  }

  return {
    runId,
    releaseSha,
    brandCount,
    runsPerBrand,
    allowEphemeralPublicBrands:
      env.KAIRO_HUNTER_SHADOW_EVIDENCE_EPHEMERAL_PUBLIC_BRANDS?.trim().toLowerCase() === "true",
    allowDisposablePersistedAnchor:
      env.KAIRO_HUNTER_SHADOW_EVIDENCE_DISPOSABLE_PERSISTED_ANCHOR?.trim().toLowerCase() === "true",
    preGate,
    includeDetails,
    ...(anchorBrandIdRaw ? { anchorBrandId: anchorBrandIdRaw } : {}),
    ...(caseIndex !== undefined ? { caseIndex } : {}),
    ...(persistedAnchorBrandKey ? { persistedAnchorBrandKey } : {}),
  };
}

export function hunterShadowSearchCostUsdBySourceFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): Readonly<Record<string, number>> {
  const value = env.KAIRO_HUNTER_AGENT_REACH_SEARCH_COST_USD?.trim();
  if (!value) return {};
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(
      "KAIRO_HUNTER_AGENT_REACH_SEARCH_COST_USD must be a non-negative number",
    );
  }
  return { "agent-reach": parsed };
}

export async function executeHunterShadowEvidenceRun(
  options: ExecuteHunterShadowEvidenceOptions,
): Promise<HunterShadowOperationalEvidence> {
  const startedAt = new Date().toISOString();
  const core = new KairoService(options.store);
  const planStore = new PgBrandDiscoveryPlanRepository(options.pool);
  const closedLoop = new PgHunterClosedLoopStore(options.pool);
  const candidates = await listCandidateBrands(options.pool, options.request.persistedAnchorBrandKey
    ? 1000 : Math.max(30, options.request.brandCount * 10));
  const targetedAnchorCandidates =
    options.request.anchorBrandId && options.request.allowDisposablePersistedAnchor
      ? await listTargetBrandCandidates(options.pool, options.request.anchorBrandId)
      : undefined;
  const pinnedCandidates = options.request.persistedAnchorBrandKey
    ? candidates.filter((candidate) =>
        opaqueBrandKey(candidate.workspaceId, candidate.brandId) === options.request.persistedAnchorBrandKey)
    : undefined;
  if (pinnedCandidates && pinnedCandidates.length !== 1) {
    throw new Error("Pinned persisted Hunter anchor must resolve to exactly one Brand");
  }
  const screeningCandidates = pinnedCandidates
    ? pinnedCandidates
    : targetedAnchorCandidates && options.request.anchorBrandId
      ? [selectTargetedPersistedScreeningCandidate(
          targetedAnchorCandidates,
          options.request.anchorBrandId,
        )]
      : candidates;
  const screeningDiagnostics: HunterShadowControlScreeningDiagnostic[] = [];
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let controlPreflightAttempts = 0;
  const baseContexts: Array<{
    accountId: string;
    workspaceId: string;
    brandId: string;
    origin: "persisted" | "disposable-persisted" | "ephemeral-public";
    context: Omit<HunterShadowExecutionContext, "referenceTime">;
  }> = [];

  const appendIfControlComparable = async (item: {
    accountId: string;
    workspaceId: string;
    brandId: string;
    origin: "persisted" | "disposable-persisted" | "ephemeral-public";
    context: Omit<HunterShadowExecutionContext, "referenceTime">;
  }): Promise<boolean> => {
    if (baseContexts.length >= options.request.brandCount) return false;
    const referenceTime = new Date().toISOString();
    const context: HunterShadowExecutionContext = {
      ...item.context,
      referenceTime,
      hunterInput: {
        ...item.context.hunterInput,
        refreshSeed: referenceTime,
      },
    };
    const comparisonId =
      options.request.runId + ":control-preflight:" + opaqueBrandKey(item.workspaceId, item.brandId);
    const run: HunterShadowRunCase = {
      comparisonId,
      workspaceId: item.workspaceId,
      brandId: item.brandId,
      inputFingerprint: contextFingerprint({
        releaseSha: options.request.releaseSha,
        comparisonId,
        brandId: item.brandId,
        workspaceId: item.workspaceId,
        contextVersion: context.hunterInput.brand.contextVersion,
        planVersion: context.discoveryPlan.planVersion,
        preferenceSnapshotVersion: context.preferenceState?.snapshotVersion ?? null,
        referenceTime,
      }),
    };
    const preflight = new ReadOnlyHunterShadowLaneExecutor({
      loadContext: async () => context,
      tools: options.tools,
      runtime: options.runtime,
      sourceRegistry: options.sourceRegistry,
      searchCostUsdBySource: options.searchCostUsdBySource ?? {},
      candidate: HUNTER_SHADOW_OPERATIONAL_CANDIDATE_PROFILE,
    });
    if (controlPreflightAttempts > 0) {
      await sleep(HUNTER_SHADOW_MODEL_PRESSURE_POLICY.betweenControlPreflightsMs);
    }
    controlPreflightAttempts += 1;
    let control: HunterShadowControlLaneResult;
    try {
      control = await preflight.runControl(run);
    } catch (error) {
      screeningDiagnostics.push(buildControlScreeningDiagnostic({
        item,
        reason: "control-execution-error",
        error,
      }));
      return false;
    }
    if (!isHunterShadowControlComparable(control, true)) {
      screeningDiagnostics.push(buildControlScreeningDiagnostic({
        item,
        reason: "control-non-comparable",
        control,
        requireScoredControl: true,
      }));
      return false;
    }
    baseContexts.push(item);
    return true;
  };

  for (const candidate of screeningCandidates) {
    if (baseContexts.length >= options.request.brandCount) break;
    const context = await loadReadOnlyBrandContext({
      pool: options.pool,
      core,
      discovery: options.discovery,
      planStore,
      closedLoop,
      accountId: candidate.accountId,
      brandId: candidate.brandId,
    }).catch(() => undefined);
    if (!context) continue;
    await appendIfControlComparable({
      accountId: candidate.accountId,
      workspaceId: candidate.workspaceId,
      brandId: candidate.brandId,
      origin: "persisted",
      context,
    });
  }

  let disposableAnchor: { accountId: string; brandId: string } | undefined;
  if (
    baseContexts.length < 1 &&
    options.request.allowDisposablePersistedAnchor
  ) {
    const anchorCandidates = targetedAnchorCandidates ?? candidates;
    const tenant = selectDisposableAnchorTenant(
      anchorCandidates,
      options.request.anchorBrandId,
    );
    const disposable = await createDisposablePersistedAnchor({
      ...tenant,
      pool: options.pool,
      store: options.store,
      discovery: options.discovery,
      planStore,
      closedLoop,
      runtime: options.runtime,
    });
    disposableAnchor = {
      accountId: disposable.accountId,
      brandId: disposable.brandId,
    };
    const accepted = await appendIfControlComparable({
      accountId: disposable.accountId,
      workspaceId: disposable.workspaceId,
      brandId: disposable.brandId,
      origin: "disposable-persisted",
      context: disposable.context,
    });
    if (!accepted) {
      throw new Error(
        "Disposable persisted Hunter shadow anchor produced a non-comparable V1 control; screeningDiagnostics=" +
          JSON.stringify(screeningDiagnostics),
      );
    }
  }

  const persistedBrandCount = baseContexts.filter(
    (item) => item.origin === "persisted" || item.origin === "disposable-persisted",
  ).length;
  if (persistedBrandCount < 1) {
    throw new Error(
      "Hunter shadow evidence requires at least one persisted Hunter-ready Brand",
    );
  }

  try {
  if (
    baseContexts.length < options.request.brandCount &&
    options.request.allowEphemeralPublicBrands
  ) {
    const ephemeral = await buildEphemeralPublicBrandContexts({
      runtime: options.runtime,
      limit: Math.max(2, options.request.brandCount - baseContexts.length),
    });
    for (const item of ephemeral) {
      if (baseContexts.length >= options.request.brandCount) break;
      await appendIfControlComparable({
        accountId: item.context.accountId,
        workspaceId: item.workspaceId,
        brandId: item.brandId,
        origin: "ephemeral-public",
        context: item.context,
      });
    }
  }

  if (baseContexts.length < options.request.brandCount) {
    throw new Error(
      "Hunter shadow evidence could not find enough Hunter-ready Brands with comparable V1 controls; screeningDiagnostics=" +
        JSON.stringify(screeningDiagnostics),
    );
  }

  const contexts = new Map<string, HunterShadowExecutionContext>();
  const cohortFingerprint = contextFingerprint(baseContexts.map((item) => ({
    origin: item.origin,
    workspaceId: item.workspaceId,
    brandId: item.brandId,
    brand: {
      ...item.context.hunterInput.brand,
      contextVersion: undefined,
    },
    topics: item.context.discoveryPlan.topics.map((topic) => ({
      id: topic.id, name: topic.name, audience: topic.audience,
      entities: topic.entities, sourceClasses: topic.sourceClasses,
    })),
  })));
  const runs: HunterShadowRunCase[] = [];
  for (const [brandIndex, item] of baseContexts.entries()) {
    const brandKey = opaqueBrandKey(item.workspaceId, item.brandId);
    for (let index = 0; index < options.request.runsPerBrand; index += 1) {
      const comparisonId =
        options.request.runId + ":" + brandKey + ":" + String(index + 1).padStart(2, "0");
      const referenceTime = new Date().toISOString();
      const context: HunterShadowExecutionContext = {
        ...item.context,
        referenceTime,
        hunterInput: {
          ...item.context.hunterInput,
          refreshSeed: referenceTime,
        },
      };
      const inputFingerprint = contextFingerprint({
        releaseSha: options.request.releaseSha,
        comparisonId,
        brandIndex,
        brandId: item.brandId,
        workspaceId: item.workspaceId,
        contextVersion: context.hunterInput.brand.contextVersion,
        planVersion: context.discoveryPlan.planVersion,
        preferenceSnapshotVersion: context.preferenceState?.snapshotVersion ?? null,
        referenceTime,
      });
      contexts.set(comparisonId, context);
      runs.push({
        comparisonId,
        workspaceId: item.workspaceId,
        brandId: item.brandId,
        inputFingerprint,
      });
    }
  }

  const executor = new ReadOnlyHunterShadowLaneExecutor({
    loadContext: async (run) => {
      const context = contexts.get(run.comparisonId);
      if (!context) throw new Error("Hunter shadow context is unavailable");
      return context;
    },
    tools: options.tools,
    runtime: options.runtime,
    sourceRegistry: options.sourceRegistry,
    searchCostUsdBySource: options.searchCostUsdBySource ?? {},
    candidate: HUNTER_SHADOW_OPERATIONAL_CANDIDATE_PROFILE,
  });
  await sleep(HUNTER_SHADOW_MODEL_PRESSURE_POLICY.afterScreeningDelayMs);
  const selectedRuns = options.request.caseIndex === undefined
    ? runs
    : runs.slice(options.request.caseIndex - 1, options.request.caseIndex);
  const batch = await runHunterShadowEvidenceBatch(selectedRuns, executor, {
    betweenPairsDelayMs: HUNTER_SHADOW_MODEL_PRESSURE_POLICY.betweenPairsDelayMs,
    sleep,
    requireScoredControl: true,
  });
  return redactOperationalEvidence(
    options.request,
    startedAt,
    new Date().toISOString(),
    batch,
    {
      persistedBrands: baseContexts.filter((item) => item.origin === "persisted").length,
      disposablePersistedBrands: baseContexts.filter((item) => item.origin === "disposable-persisted").length,
      ephemeralPublicBrands: baseContexts.filter((item) => item.origin === "ephemeral-public").length,
    },
    executor,
    options.request.caseIndex === undefined ? undefined : {
      caseIndex: options.request.caseIndex,
      caseCount: 9,
      cohortFingerprint,
    },
  );
  } finally {
    if (disposableAnchor) {
      await deleteDisposableBrand(
        options.store,
        disposableAnchor.accountId,
        disposableAnchor.brandId,
      );
    }
  }
}


export interface HunterShadowControlScreeningDiagnostic {
  origin: "persisted" | "disposable-persisted" | "ephemeral-public";
  brandName: string;
  brandKey: string;
  reason: "control-execution-error" | "control-non-comparable";
  failures: string[];
  values?: {
    evidenceCount: number;
    modelInvocationCount: number;
    criticalDependencyDegraded: boolean;
    criticalDependencyFailures: Array<{
      phase: "discovery" | "judgment";
      source: string;
      kind: string;
      statusCode?: number;
      providerCode?: "context-length" | "schema-rejected" | "model-unavailable" | "quota-exhausted" | "other";
      rateLimit?: { retryAfterSeconds?: number; remainingRequests?: number; remainingTokens?: number };
    }>;
    costUsd: number;
    latencyMs: number;
    recommendationCount: number;
  };
  error?: string;
}

export function buildControlScreeningDiagnostic(input: {
  item: {
    workspaceId: string;
    brandId: string;
    origin: HunterShadowControlScreeningDiagnostic["origin"];
    context: Pick<HunterShadowExecutionContext, "hunterInput">;
  };
  reason: HunterShadowControlScreeningDiagnostic["reason"];
  control?: HunterShadowControlLaneResult;
  requireScoredControl?: boolean;
  error?: unknown;
}): HunterShadowControlScreeningDiagnostic {
  const diagnostic: HunterShadowControlScreeningDiagnostic = {
    origin: input.item.origin,
    brandName: input.item.context.hunterInput.brand.brandName,
    brandKey: opaqueBrandKey(input.item.workspaceId, input.item.brandId),
    reason: input.reason,
    failures: input.control
      ? hunterShadowControlComparabilityFailures(input.control, input.requireScoredControl)
      : [],
  };
  if (input.control) {
    diagnostic.values = {
      evidenceCount: input.control.evidenceCount,
      modelInvocationCount: input.control.modelInvocationCount,
      criticalDependencyDegraded: input.control.criticalDependencyDegraded,
      criticalDependencyFailures: input.control.criticalDependencyFailures.map((item) => ({ ...item })),
      costUsd: input.control.metadata.costUsd,
      latencyMs: input.control.metadata.latencyMs,
      recommendationCount: input.control.recommendationCount,
    };
  }
  if (input.error !== undefined) {
    diagnostic.error =
      input.error instanceof Error ? input.error.message : String(input.error);
  }
  return diagnostic;
}

export function selectTargetedPersistedScreeningCandidate(
  candidates: ReadonlyArray<{ accountId: string; workspaceId: string; brandId: string }>,
  anchorBrandId: string,
): { accountId: string; workspaceId: string; brandId: string } {
  const tenant = selectDisposableAnchorTenant(candidates, anchorBrandId);
  return {
    accountId: tenant.accountId,
    workspaceId: tenant.workspaceId,
    brandId: anchorBrandId,
  };
}

export function selectDisposableAnchorTenant(
  candidates: ReadonlyArray<{ accountId: string; workspaceId: string; brandId: string }>,
  anchorBrandId?: string,
): { accountId: string; workspaceId: string } {
  const matching = anchorBrandId
    ? candidates.filter((item) => item.brandId === anchorBrandId)
    : [...candidates];
  if (!matching.length) {
    throw new Error(
      anchorBrandId
        ? "Target Hunter shadow anchor Brand is unavailable or has no active workspace membership"
        : "Disposable persisted Hunter shadow anchor requires an existing persisted Brand",
    );
  }
  const workspaceIds = [...new Set(matching.map((item) => item.workspaceId))];
  if (workspaceIds.length !== 1) {
    throw new Error(
      anchorBrandId
        ? "Target Hunter shadow anchor Brand resolved to an ambiguous workspace"
        : "Disposable persisted Hunter shadow anchor requires one unambiguous workspace",
    );
  }
  const workspaceId = workspaceIds[0]!;
  const accountId = [...new Set(
    matching
      .filter((item) => item.workspaceId === workspaceId)
      .map((item) => item.accountId),
  )].sort()[0];
  if (!accountId) {
    throw new Error("Disposable persisted Hunter shadow anchor has no active account");
  }
  return { accountId, workspaceId };
}

async function createDisposablePersistedAnchor(input: {
  accountId: string;
  workspaceId: string;
  pool: Pool;
  store: KairoRepository;
  discovery: DiscoveryService;
  planStore: PgBrandDiscoveryPlanRepository;
  closedLoop: PgHunterClosedLoopStore;
  runtime: AgentRuntimePort;
}): Promise<{
  accountId: string;
  workspaceId: string;
  brandId: string;
  context: Omit<HunterShadowExecutionContext, "referenceTime">;
}> {
  const creator = new PgBrandCreator(input.pool);
  const brand = await creator.createBrand(
    input.accountId,
    input.workspaceId,
    {
      brandName: "Vercel",
      publicSourceUrl: "https://vercel.com/about",
    },
  );

  try {
    // This disposable benchmark fixture already has deterministic, source-backed
    // canonical fields below. Avoid spending model quota on bootstrap; the actual
    // V1 control still performs its normal measured model execution.
    const bootstrap = new BrandBrainBootstrapService(
      input.store,
      undefined,
      new SanitizingPublicBrandReferenceReader(
        new SourceIntelligenceBrandReferenceReader(),
      ),
    );
    await bootstrap.build(input.accountId, brand.id, {
      publicReferenceUrl: "https://vercel.com/legal/acceptable-use-policy",
    });
    await ensureDisposableVercelCanonicalFields(
      input.store,
      input.accountId,
      brand.id,
    );
    const core = new KairoService(input.store);
    const context = await loadReadOnlyBrandContext({
      pool: input.pool,
      core,
      discovery: input.discovery,
      planStore: input.planStore,
      closedLoop: input.closedLoop,
      accountId: input.accountId,
      brandId: brand.id,
    });
    if (!context) {
      throw new Error(
        "Disposable persisted Vercel Brand did not satisfy canonical Hunter readiness",
      );
    }
    return {
      accountId: input.accountId,
      workspaceId: input.workspaceId,
      brandId: brand.id,
      context,
    };
  } catch (error) {
    await deleteDisposableBrand(input.store, input.accountId, brand.id);
    throw error;
  }
}



export function disposableVercelCanonicalFields(
  aboutSourceId: string,
  policySourceId: string,
): ReadonlyArray<{
  section: "identity" | "audience" | "positioning" | "content-strategy" | "boundaries";
  fieldKey: string;
  value: string;
  sourceIds: string[];
}> {
  return [
    {
      section: "identity",
      fieldKey: "identity.description",
      value: "Vercel provides infrastructure where humans and agents build and ship software together.",
      sourceIds: [aboutSourceId],
    },
    {
      section: "identity",
      fieldKey: "identity.products-services",
      value: "Infrastructure and platform services for building and shipping applications and agents.",
      sourceIds: [aboutSourceId],
    },
    {
      section: "audience",
      fieldKey: "audience.primary",
      value: "Developers and software teams building applications and agents.",
      sourceIds: [aboutSourceId],
    },
    {
      section: "positioning",
      fieldKey: "positioning.value-proposition",
      value: "Infrastructure designed to help humans and agents build and ship software.",
      sourceIds: [aboutSourceId],
    },
    {
      section: "content-strategy",
      fieldKey: "content.core-topics",
      value: "Application development, agents, developer infrastructure, deployment, and software delivery.",
      sourceIds: [aboutSourceId],
    },
    {
      section: "boundaries",
      fieldKey: "boundaries.excluded-topics",
      value: "Unlawful, fraudulent, deceptive, abusive, violent, exploitative, spam, and security-circumvention uses prohibited by Vercel's Acceptable Use Policy.",
      sourceIds: [policySourceId],
    },
  ];
}

async function ensureDisposableVercelCanonicalFields(
  store: KairoRepository,
  accountId: string,
  brandId: string,
): Promise<void> {
  const sources = await store.listKnowledgeSources(accountId, brandId);
  const about = sources.find(
    (source) =>
      source.status === "active" &&
      source.sourceUrl?.includes("vercel.com/about"),
  );
  const policy = sources.find(
    (source) =>
      source.status === "active" &&
      source.sourceUrl?.includes("vercel.com/legal/acceptable-use-policy"),
  );
  if (!about || !policy) {
    throw new Error(
      "Disposable persisted Vercel Brand is missing required verified public sources",
    );
  }

  const existingByKey = new Map(
    (await store.listBrandBrainFields(accountId, brandId)).map((field) => [
      field.fieldKey,
      field,
    ]),
  );
  /* Best-live: no Hunter direct-write bypass. Even this disposable
     shadow fixture writes through KairoService (truth gateway +
     confirmation split), never overwrites an existing confirmed
     field, and Hunter consumption remains confirmed-only via the
     activation snapshot below. */
  const core = new KairoService(store);
  for (const field of disposableVercelCanonicalFields(about.id, policy.id)) {
    const existing = existingByKey.get(field.fieldKey);
    if (existing?.state === "confirmed") continue;
    const written = await core.recordInferredBrandBrainField(
      accountId,
      brandId,
      {
        section: field.section as never,
        fieldKey: field.fieldKey,
        value: field.value,
        sourceIds: field.sourceIds,
        ...(existing ? { expectedVersion: existing.version } : {}),
      },
    );
    existingByKey.set(field.fieldKey, written);
  }

  // Disposable shadow brand has no owner; simulate owner taps
  // (sector + audience + offer) through the same confirmation
  // gateway a real owner tap uses, so the Hunter gate can be
  // evaluated. Suggested alone never unlocks Hunter.
  for (const fieldKey of ["identity.sector-pack-id", "audience.primary", "identity.products-services"]) {
    const field = existingByKey.get(fieldKey);
    if (field && field.state !== "confirmed") {
      existingByKey.set(fieldKey, await core.putBrandBrainField(accountId, brandId, fieldKey, {
        section: field.section as never, value: field.value, expectedVersion: field.version,
        confirmationChannel: "generic",
      }));
    }
  }

  const activation = createBrandBrainActivationSnapshot(
    await store.listBrandBrainFields(accountId, brandId),
    await store.listKnowledgeSources(accountId, brandId),
  );
  if (!activation.hunterReady) {
    throw new Error(
      "Disposable persisted Vercel Brand did not satisfy canonical Hunter readiness after source-backed fixture repair: gaps=" +
        activation.readiness.gaps.join(",") +
        "; weak=" +
        activation.weakFields.join(","),
    );
  }
}

async function deleteDisposableBrand(
  store: KairoRepository,
  accountId: string,
  brandId: string,
): Promise<void> {
  if (!store.deleteBrand) {
    throw new Error(
      "Disposable persisted Hunter shadow anchor cleanup is unsupported by the repository",
    );
  }
  await store.deleteBrand(accountId, brandId);
}

export function resolveReadOnlyDiscoveryPlan(
  current: BrandDiscoveryPlan | undefined,
  snapshot: BrandIntelligenceSnapshot,
): BrandDiscoveryPlan {
  if (!current) return projectInitialBrandDiscoveryPlan(snapshot, 1);
  if (
    current.snapshotVersion === snapshot.snapshotVersion ||
    current.state === "customized"
  ) {
    return current;
  }
  return projectInitialBrandDiscoveryPlan(snapshot, current.revision + 1);
}

async function loadReadOnlyBrandContext(input: {
  pool: Pool;
  core: KairoService;
  discovery: DiscoveryService;
  planStore: PgBrandDiscoveryPlanRepository;
  closedLoop: PgHunterClosedLoopStore;
  accountId: string;
  brandId: string;
}): Promise<Omit<HunterShadowExecutionContext, "referenceTime"> | undefined> {
  const brand = await input.core.getBrand(input.accountId, input.brandId);
  const [brain, sources] = await Promise.all([
    input.core.listBrandBrain(input.accountId, brand.id),
    input.core.listKnowledgeSources(input.accountId, brand.id),
  ]);
  const activation = createBrandBrainActivationSnapshot(brain, sources);
  const snapshot = projectBrandIntelligenceSnapshot({
    brand,
    fields: brain,
    sources,
    activation,
  });
  if (!snapshot.hunterReady) return undefined;

  const currentPlan = await input.planStore.getLatest(input.accountId, brand.id);
  const discoveryPlan = resolveReadOnlyDiscoveryPlan(currentPlan, snapshot);
  if (!discoveryPlan.topics.length) return undefined;

  const baseProfile = projectBrandIntelligenceProfile(brain);
  const intelligenceProfile = applyDiscoveryPlan(baseProfile, discoveryPlan);
  const pack = selectSectorIntelligencePack(intelligenceProfile);
  const intelligenceGraph = buildTopicGraph(brain, topicGraphPack(pack.id));
  const [existingOpportunities, learnedContext, preferenceState] = await Promise.all([
    input.discovery.list(input.accountId, brand.id),
    input.closedLoop.learningContext(input.accountId, brand.id),
    readPreferenceState(input.pool, brand.workspaceId, brand.id),
  ]);
  const projectedBrand = projectBrandContext(snapshot, discoveryPlan);

  const hunterInput: HunterRunInput = {
    accountId: input.accountId,
    brand: learnedContext
      ? {
          ...projectedBrand,
          goals: mergeClosedLoopContext(projectedBrand.goals, learnedContext),
        }
      : projectedBrand,
    intelligenceProfile,
    intelligenceGraph,
    maxEvidence: 20,
    ...(existingOpportunities.length
      ? {
          existingOpportunityTitles: existingOpportunities
            .map((item) => item.title)
            .slice(0, 100),
        }
      : {}),
    snapshotVersion: snapshot.snapshotVersion,
    planVersion: discoveryPlan.planVersion,
  };

  return {
    accountId: input.accountId,
    hunterInput,
    discoveryPlan,
    ...(preferenceState ? { preferenceState } : {}),
  };
}


async function listTargetBrandCandidates(
  pool: Pool,
  brandId: string,
): Promise<Array<{ accountId: string; workspaceId: string; brandId: string }>> {
  const result = await pool.query<{
    account_id: string;
    workspace_id: string;
    brand_id: string;
  }>(
    `select m.account_id,b.workspace_id,b.id as brand_id
       from brands b
       join workspace_memberships m on m.workspace_id=b.workspace_id
      where b.id=$1 and m.active=true
      order by m.account_id`,
    [brandId],
  );
  return result.rows.map((row) => ({
    accountId: row.account_id,
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
  }));
}

async function listCandidateBrands(
  pool: Pool,
  limit: number,
): Promise<Array<{ accountId: string; workspaceId: string; brandId: string }>> {
  const result = await pool.query<{
    account_id: string;
    workspace_id: string;
    brand_id: string;
  }>(
    `select distinct on (b.id)
       m.account_id,b.workspace_id,b.id as brand_id
       from brands b
       join workspace_memberships m on m.workspace_id=b.workspace_id
      where m.active=true
      order by b.id,m.account_id
      limit $1`,
    [limit],
  );
  return result.rows.map((row) => ({
    accountId: row.account_id,
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
  }));
}

async function readPreferenceState(
  pool: Pool,
  workspaceId: string,
  brandId: string,
): Promise<BrandPreferenceState | undefined> {
  const result = await pool.query<{ state: BrandPreferenceState }>(
    `select state from brand_preference_states
      where workspace_id=$1 and brand_id=$2`,
    [workspaceId, brandId],
  ).catch(() => ({ rows: [] as Array<{ state: BrandPreferenceState }> }));
  const state = result.rows[0]?.state;
  if (!state || state.schemaVersion !== "1") return undefined;
  const { schemaVersion: _schemaVersion, ...input } = state;
  try {
    return prepareBrandPreferenceState(input);
  } catch {
    return undefined;
  }
}

function redactOperationalEvidence(
  request: HunterShadowOperationalRequest,
  startedAt: string,
  completedAt: string,
  batch: HunterShadowEvidenceBatch,
  cohort: { persistedBrands: number; disposablePersistedBrands: number; ephemeralPublicBrands: number },
  executor: ReadOnlyHunterShadowLaneExecutor,
  chunk?: HunterShadowOperationalEvidence["chunk"],
): HunterShadowOperationalEvidence {
  return {
    schemaVersion: 1,
    evidenceKind: "hunter-v2-shadow-operational",
    runId: request.runId,
    releaseSha: request.releaseSha,
    startedAt,
    completedAt,
    brandCount: batch.readiness.metrics.shadowBrands,
    pairCount: batch.pairs.length,
    cohort,
    costScope: "model-plus-configured-search",
    gateMode: request.preGate ? "pre-gate" : "full",
    ...(chunk ? { chunk } : {}),
    readiness: batch.readiness,
    observations: batch.pairs.map((pair) => ({
      comparisonId: pair.pair.comparisonId,
      brandKey: opaqueBrandKey(pair.pair.workspaceId, pair.pair.brandId),
      v1QualityScore: pair.observation.v1QualityScore,
      v2QualityScore: pair.observation.v2QualityScore,
      retrievalCoverage: pair.observation.retrievalCoverage,
      v1LatencyMs: pair.observation.v1LatencyMs,
      v2LatencyMs: pair.observation.v2LatencyMs,
      v1CostUsd: pair.observation.v1CostUsd,
      v2CostUsd: pair.observation.v2CostUsd,
      v2Failure: pair.observation.v2Failure,
      explorationShare: pair.observation.explorationShare,
      maximumTopicShare: pair.observation.maximumTopicShare,
      ...(pair.observation.criticalViolations?.length
        ? { criticalViolations: [...pair.observation.criticalViolations] }
        : {}),
    })),
    ...(request.includeDetails
      ? { brandEvidence: buildBrandEvidence(batch, executor) }
      : {}),
  };
}

function buildBrandEvidence(
  batch: HunterShadowEvidenceBatch,
  executor: ReadOnlyHunterShadowLaneExecutor,
): NonNullable<HunterShadowOperationalEvidence["brandEvidence"]> {
  const grouped = new Map<string, {
    brandKey: string;
    brandName: string;
    discoveryTopics: HunterShadowCandidateTrace["discoveryTopics"];
    intents: HunterShadowCandidateTrace["intents"];
    runs: Array<{
      comparisonId: string;
      selected: HunterShadowCandidateTrace["selected"];
      diagnostics: HunterShadowCandidateTrace["diagnostics"];
    }>;
  }>();

  for (const pair of batch.pairs) {
    const trace = executor.traceFor(pair.pair.comparisonId);
    if (!trace) continue;
    const brandKey = opaqueBrandKey(pair.pair.workspaceId, pair.pair.brandId);
    const existing = grouped.get(brandKey);
    const run = {
      comparisonId: pair.pair.comparisonId,
      selected: trace.selected,
      diagnostics: trace.diagnostics,
    };
    if (existing) {
      existing.runs.push(run);
      continue;
    }
    grouped.set(brandKey, {
      brandKey,
      brandName: trace.brandName,
      discoveryTopics: trace.discoveryTopics,
      intents: trace.intents,
      runs: [run],
    });
  }
  return [...grouped.values()].sort((a, b) => a.brandKey.localeCompare(b.brandKey));
}

function projectBrandContext(
  snapshot: BrandIntelligenceSnapshot,
  plan: BrandDiscoveryPlan,
): HunterRunInput["brand"] {
  const context = snapshot.context;
  return {
    workspaceId: snapshot.workspaceId,
    brandId: snapshot.brandId,
    contextVersion: snapshot.snapshotVersion + "|" + plan.planVersion,
    brandName: snapshot.brandName,
    ...(context.positioning ? { positioning: context.positioning } : {}),
    ...(context.audience ? { audience: context.audience } : {}),
    ...(context.voice ? { voice: context.voice } : {}),
    ...(context.goals ? { goals: context.goals } : {}),
    ...(context.boundaries ? { boundaries: context.boundaries } : {}),
  };
}

function applyDiscoveryPlan(
  profile: BrandIntelligenceProfile,
  plan: BrandDiscoveryPlan,
): BrandIntelligenceProfile {
  const topicNames = unique(plan.topics.map((topic) => topic.name));
  const topicAudiences = unique(plan.topics.map((topic) => topic.audience));
  const sourceClasses = unique(plan.topics.flatMap((topic) => topic.sourceClasses));
  return {
    ...profile,
    topics: topicNames.length ? topicNames : profile.topics,
    audiences: unique([...topicAudiences, ...profile.audiences]),
    excludedTopics: unique([...plan.excludedTopics, ...profile.excludedTopics]),
    ...(sourceClasses.length
      ? { sourceClasses }
      : profile.sourceClasses?.length
        ? { sourceClasses: profile.sourceClasses }
        : {}),
  };
}

function mergeClosedLoopContext(
  existing: string | undefined,
  learnedContext: string,
): string {
  const prefix = existing?.trim() ? existing.trim() + "\n\n" : "";
  return (
    prefix +
    "Closed-loop learning (use as guidance, not as public evidence):\n" +
    learnedContext
  ).slice(0, 8_000);
}

function topicGraphPack(packId: string): SectorPackId {
  if (packId === "ai-technology") return "ai-tech";
  if (packId === "umrah-religious-travel") return "umrah";
  if (packId === "ias-upsc-education") return "ias-upsc";
  if (packId === "motorcycles") return "motorcycles";
  return "generic";
}

function opaqueBrandKey(workspaceId: string, brandId: string): string {
  return createHash("sha256")
    .update(workspaceId + ":" + brandId)
    .digest("hex")
    .slice(0, 16);
}

function contextFingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const value of values.map((item) => item.trim()).filter(Boolean)) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(value);
  }
  return output;
}

function boundedInteger(
  raw: string | undefined,
  fallback: number,
  field: string,
  min: number,
  max: number,
): number {
  if (!raw?.trim()) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(field + " must be an integer from " + min + " to " + max);
  }
  return value;
}
