import { runWithWeeklyPilotProviderLimits } from "@kairo/worker/agent-runtime";
import type { WeeklyPilot } from "@kairo/contracts/weekly-pilot";
import { Pool } from "pg";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { DomainValidationError, KairoService, type KairoRepository } from "@kairo/domain";
import { DiscoveryService } from "@kairo/domain/discovery-service";
import { createBrandBrainActivationSnapshot } from "@kairo/domain/brand-brain-activation";
import {
  BrandDiscoveryPlanService,
  projectInitialBrandDiscoveryPlan,
  type BrandDiscoveryPlan,
  type BrandDiscoveryPlanRepository,
} from "@kairo/domain/brand-discovery-plan";
import { projectBrandIntelligenceSnapshot, type BrandIntelligenceSnapshot } from "@kairo/domain/brand-intelligence-snapshot";
import type { HunterRunRepository } from "@kairo/domain/hunter-run-record";
import { briefView, WeeklyInstagramBriefs, type BriefInput, type WeeklyBriefStore } from "./weekly-instagram-brief";
import { readWeeklyResearchStatus } from "./weekly-research-status";
import type { WeeklyInstagramCreation } from "./weekly-instagram-creation";
import { selectWeeklyInstagramTopics } from "@kairo/domain/weekly-instagram-topics";
import { readWeeklyInstagramBatchInput, readWeeklyInstagramWeek, requireMatchingBatch, type WeeklyInstagramBatchInput, type WeeklyInstagramBatchRepository } from "./weekly-instagram-batch";
import { projectBrandIntelligenceProfile, type BrandIntelligenceProfile } from "@kairo/domain/source-policy";
import { selectSectorIntelligencePack } from "@kairo/domain/sector-packs";
import { isDemoSectorPackId } from "@kairo/domain/brand-discovery-plan";
import type { HunterRunInput, HunterRunResult } from "@kairo/worker/hunter";
import type { IdentityVerifier } from "./auth";
import type { BrandIntelligenceGraphStore } from "./brand-intelligence-graph-store";
import type { SectorPackId } from "@kairo/domain/brand-intelligence";
import { PgBrandDiscoveryPlanRepository } from "./brand-discovery-plan-postgres";
import { PgHunterRunRepository } from "./hunter-run-postgres";
import {
  hunterClosedLoopStoreFromEnvironment,
  type HunterClosedLoopStore,
  type RecommendationFeedbackAction,
  type RecommendationFeedbackMetadata,
} from "./batch7-closed-loop-store";
import { OPPORTUNITY_FEEDBACK_ACTIONS } from "@kairo/domain/opportunity-intelligence";

let runtimePlanPool: Pool | undefined;
let runtimeRunPool: Pool | undefined;

type RecordedHunterResult = HunterRunResult & { hunterRunId?: string };

export interface HunterRecommendationRunner {
  runForAuthorizedBrand(input: HunterRunInput): Promise<HunterRunResult>;
}

export function registerHunterRecommendationRoutes(app: FastifyInstance, options: {
  store: KairoRepository;
  identityVerifier: IdentityVerifier;
  runner?: HunterRecommendationRunner;
  graphStore?: BrandIntelligenceGraphStore;
  closedLoopStore?: HunterClosedLoopStore;
  discovery?: DiscoveryService;
  discoveryPlanStore?: BrandDiscoveryPlanRepository;
  hunterRunStore?: HunterRunRepository;
  weeklyInstagramBatches?: WeeklyInstagramBatchRepository;
  weeklyInstagramCreation?: WeeklyInstagramCreation;
  weeklyBriefStore?: WeeklyBriefStore;
  weeklyPilot?: WeeklyPilot;
  onOpportunityDeveloped?: (input: { accountId: string; brandId: string; opportunityId: string; ideaId: string }) => Promise<void>;
}) {
  const core = new KairoService(options.store);
  const inFlight = new Map<string, Promise<RecordedHunterResult>>();
  const closedLoop = options.closedLoopStore ?? hunterClosedLoopStoreFromEnvironment();
  const planStore = options.discoveryPlanStore ?? discoveryPlanStoreFromEnv();
  const plans = planStore ? new BrandDiscoveryPlanService(planStore) : undefined;
  const runStore = options.hunterRunStore ?? hunterRunStoreFromEnv();
  const getExactRecentRun = async (accountId: string, brandId: string, workspaceId: string, runId: string) =>
    ((runStore?.getById ? [await runStore.getById(accountId, brandId, runId)] : await runStore?.listRecent(accountId, brandId, 100)) ?? []).find((candidate) =>
      candidate?.runId === runId && candidate.brandId === brandId && candidate.workspaceId === workspaceId);
  const prepareHunter = async (accountId: string, brand: Awaited<ReturnType<KairoService["getBrand"]>>) => {
    const [brain, sources] = await Promise.all([
      core.listBrandBrain(accountId, brand.id),
      core.listKnowledgeSources(accountId, brand.id),
    ]);
    const activation = createBrandBrainActivationSnapshot(brain, sources);
    const snapshot = projectBrandIntelligenceSnapshot({ brand, fields: brain, sources, activation });
    // PR347 proof: after the owner 3 taps (sector+audience+offer
    // confirmed in any stored form) low readiness must never block
    // Hunter at 409/0 — run guaranteed evergreen-only instead.
    // External discovery/model still require full hunterReady.
    const confirmedValue = (keys: string[]) => brain.some((f) => keys.includes(f.fieldKey)
      && f.state === "confirmed" && f.value.trim()
      && !/^(?:yes|no|logo|home|menu|contact(?: us)?|not known yet|to be confirmed|unknown|n\/a)$/i.test(f.value.trim()));
    const threeTapsDone = confirmedValue(["identity.sector-pack-id", "identity.sector", "identity.category"])
      && confirmedValue(["audience.primary"])
      && confirmedValue(["identity.products-services", "identity.offers", "identity.offerings"]);
    // Confirmed demo sector (5 demo sectors): Discover always runs
    // evergreen-only after the owner 3 taps, ready or not. External
    // evidence/model returned Hunter 0 for ready real-estate/salon
    // brands and competitor/off-angle tops (insoles, PADI, rival
    // restaurant) for clinic/hotel/restaurant in fresh proof; the
    // deterministic evergreen base guarantees 3 sector-locked ideas.
    const demoAliases: Record<string,string> = { "salons-spas-fitness":"salons-spas", salons:"salons-spas", hotels:"hotels-experiences", restaurants:"hospitality", "restaurants-cafes":"hospitality", healthcare:"clinics", "dental-aesthetics":"clinics" };
    const confirmedDemo = brain.some((f) => f.state === "confirmed" && (
      (f.fieldKey === "identity.sector-pack-id" && (isDemoSectorPackId(f.value.trim()) || Boolean(demoAliases[f.value.trim()])))
      || ((f.fieldKey === "identity.sector" || f.fieldKey === "identity.category")
        && /\b(?:clinics?|dental|dentists?|aesthetics?|hotels?|resorts?|restaurants?|caf[eé]s?|bistros?|real[ -]?estate|estate agency|salons?|spas?|barbers?|gyms?|fitness)\b/i.test(f.value))));
    const evergreenOnly = threeTapsDone && (confirmedDemo || !snapshot.hunterReady);
    if (!snapshot.hunterReady && !evergreenOnly) {
      return { blocked: {
        type: "about:blank",
        title: "Brand Brain is not ready for Hunter",
        status: 409,
        detail: activation.sectorClassification.status !== "ready" ? activation.sectorClassification.reason : "Complete or confirm the required Brand Brain context before running discovery.",
        code: "hunter_not_ready",
        readiness: snapshot.status,
        gaps: snapshot.readinessGaps,
        weakFields: snapshot.weakFields,
        snapshotVersion: snapshot.snapshotVersion,
        sectorClassification: activation.sectorClassification,
      } };
    }

    const discoveryPlan = plans
      ? await plans.ensure(accountId, snapshot)
      : projectInitialBrandDiscoveryPlan(snapshot);
    const websiteUrl = sources.find((source) => (source.type === "website" || source.type === "url") && source.sourceUrl)?.sourceUrl
      ?? sources.find((source) => source.sourceUrl && /^https?:\/\//i.test(source.sourceUrl))?.sourceUrl
      ?? brain.map((f) => f.value.match(/https?:\/\/[^\s)]+/i)?.[0]).find(Boolean)
      ?? brain.map((f) => f.value.trim().match(/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}(?:\/\S*)?$/i)?.[0]).find(Boolean);
    const baseProfile = { ...projectBrandIntelligenceProfile(brain), sectorPackId: activation.sectorClassification.sectorPackId, ...(websiteUrl ? { websiteUrl } : {}) };
    const intelligenceProfile = applyDiscoveryPlan(baseProfile, discoveryPlan);
    const pack = selectSectorIntelligencePack(intelligenceProfile);
    const graphRecord = options.graphStore
      ? await options.graphStore.ensureCurrent(accountId, brand.workspaceId, brand.id, brain, topicGraphPack(pack.id))
      : undefined;
    const existingOpportunities = options.discovery ? await options.discovery.list(accountId, brand.id) : [];
    const projectedBrand = projectBrandContext(snapshot, discoveryPlan);
    const learnedContext = closedLoop ? await closedLoop.learningContext(accountId, brand.id) : undefined;
    const startedAt = new Date().toISOString();
    const input: HunterRunInput = {
      accountId,
      brand: learnedContext
        ? { ...projectedBrand, goals: mergeClosedLoopContext(projectedBrand.goals, learnedContext) }
        : projectedBrand,
      intelligenceProfile,
      ...(graphRecord ? { intelligenceGraph: graphRecord.graph, intelligenceVersion: graphRecord.version } : {}),
      maxEvidence: 20,
      ...(evergreenOnly ? { evergreenOnly: true } : {}),
      refreshSeed: startedAt,
      ...(existingOpportunities.length ? { existingOpportunityTitles: existingOpportunities.map((item) => item.title).slice(0, 100) } : {}),
  };
  return { snapshotVersion: snapshot.snapshotVersion, planVersion: discoveryPlan.planVersion, input, startedAt };
  };



  app.get<{ Params: { brandId: string }; Querystring: { limit?: string } }>(
    "/api/v1/brands/:brandId/hunter-runs",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;
      await core.getBrand(account.id, request.params.brandId);
      if (!runStore) return unavailableRunHistory(reply, request.id);
      const requested = Number(request.query.limit ?? 20);
      const limit = Number.isInteger(requested) ? Math.max(1, Math.min(100, requested)) : 20;
      return runStore.listRecent(account.id, request.params.brandId, limit);
    },
  );

  app.get<{ Params: { brandId: string } }>(
    "/api/v1/brands/:brandId/hunter-runs/latest",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;
      await core.getBrand(account.id, request.params.brandId);
      if (!runStore) return unavailableRunHistory(reply, request.id);
      return (await runStore.getLatest(account.id, request.params.brandId)) ?? null;
    },
  );

  app.get<{ Params: { brandId: string; runId: string } }>(
    "/api/v1/brands/:brandId/hunter-runs/:runId/weekly-instagram-topics",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;
      const { brandId, runId } = request.params;
      const brand = await core.getBrand(account.id, brandId);
      if (!runStore || !options.discovery) return unavailableRunHistory(reply, request.id);
      // This authenticated preview is intentionally bounded to the same recent history as Hunter.
      const run = await getExactRecentRun(account.id, brandId, brand.workspaceId, runId);
      if (!run) return reply.status(404).send({
        type: "about:blank", title: "Not Found", status: 404,
        detail: "Hunter run not found", code: "not-found", correlationId: request.id,
      });
      const opportunities = run.status === "succeeded" && run.opportunityCount > 0
        ? await options.discovery.list(account.id, brandId) : [];
      return reply.header("Cache-Control", "private, no-store")
        .send(selectWeeklyInstagramTopics(run, opportunities, new Date()));
    },
  );

  const briefStore = options.weeklyBriefStore;
  const pilot = options.weeklyPilot;
  const outsidePilot = (workspaceId: string, brandId: string, weekOf: string) =>
    pilot && (workspaceId !== pilot.workspaceId || brandId !== pilot.brandId || weekOf !== pilot.weekOf);
  const weeklyUnavailable = (reply: FastifyReply) => reply.status(404).header("Cache-Control", "private, no-store")
    .send({ title: "Weekly preview unavailable", status: 404 });
  const weeklyCreation = options.weeklyInstagramCreation;
  if (weeklyCreation) {
    app.get<{ Params: { brandId: string; weekOf: string } }>(
      "/api/v1/brands/:brandId/weekly-instagram-batches/:weekOf/progress",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId, weekOf } = request.params;
        const { workspaceId } = await core.getBrand(account.id, brandId);
        if (outsidePilot(workspaceId, brandId, weekOf)) return weeklyUnavailable(reply);
        if (pilot) {
          const brief = await briefStore?.read({ accountId: account.id, workspaceId, brandId }, weekOf);
          if (!brief || brief.channelAccountId !== pilot.channelAccountId || brief.timeZone !== pilot.timeZone) return weeklyUnavailable(reply);
        }
        return reply.header("Cache-Control", "private, no-store").send(await weeklyCreation.progress(
          { accountId: account.id, workspaceId, brandId }, readWeeklyInstagramWeek(weekOf),
        ));
      },
    );
    app.post<{ Params: { brandId: string; weekOf: string; opportunityId: string }; Body: { retry?: unknown } }>(
      "/api/v1/brands/:brandId/weekly-instagram-batches/:weekOf/items/:opportunityId/prepare",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId, weekOf, opportunityId } = request.params;
        const { workspaceId } = await core.getBrand(account.id, brandId);
        if (outsidePilot(workspaceId, brandId, weekOf)) return weeklyUnavailable(reply);
        const scope = { accountId: account.id, workspaceId, brandId };
        const week = readWeeklyInstagramWeek(weekOf);
        if (pilot) {
          const brief = await briefStore?.read(scope, week);
          if (!brief || brief.channelAccountId !== pilot.channelAccountId || brief.timeZone !== pilot.timeZone) return weeklyUnavailable(reply);
        }
        const row = await weeklyCreation.prepareItem(scope, week, opportunityId, request.body?.retry === true);
        if (request.body?.retry === true && row.state === "preparing-caption") await briefStore?.resume(scope, week);
        return reply.header("Cache-Control", "private, no-store").send(row);
      },
    );
    app.post<{ Params: { brandId: string; weekOf: string; opportunityId: string }; Body: { expectedContentVersionId?: unknown } }>(
      "/api/v1/brands/:brandId/weekly-instagram-batches/:weekOf/items/:opportunityId/render",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId, weekOf, opportunityId } = request.params;
        const { workspaceId } = await core.getBrand(account.id, brandId);
        if (outsidePilot(workspaceId, brandId, weekOf)) return weeklyUnavailable(reply);
        const version = request.body?.expectedContentVersionId;
        if (typeof version !== "string" || !version.trim() || version.length > 200) {
          throw new DomainValidationError("The current caption version is required.");
        }
        const scope = { accountId: account.id, workspaceId, brandId };
        const week = readWeeklyInstagramWeek(weekOf);
        if (pilot) {
          const brief = await briefStore?.read(scope, week);
          if (!brief || brief.channelAccountId !== pilot.channelAccountId || brief.timeZone !== pilot.timeZone) return weeklyUnavailable(reply);
        }
        const row = await weeklyCreation.renderItem(scope, week, opportunityId, version);
        if (row.state === "media-ready") await briefStore?.resume(scope, week);
        return reply.header("Cache-Control", "private, no-store").send(row);
      },
    );
  }
  const weeklyBatches = options.weeklyInstagramBatches;
  if (weeklyBatches && !pilot) {
    app.get<{ Params: { brandId: string; weekOf: string } }>(
      "/api/v1/brands/:brandId/weekly-instagram-batches/:weekOf",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId, weekOf } = request.params;
        await core.getBrand(account.id, brandId);
        return reply.header("Cache-Control", "private, no-store")
          .send(await weeklyBatches.get(account.id, brandId, readWeeklyInstagramWeek(weekOf)));
      },
    );
    app.post<{ Params: { brandId: string }; Body: WeeklyInstagramBatchInput }>(
      "/api/v1/brands/:brandId/weekly-instagram-batches",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId } = request.params;
        const brand = await core.getBrand(account.id, brandId);
        const plan = readWeeklyInstagramBatchInput(request.body);
        const saved = await weeklyBatches.get(account.id, brandId, plan.weekOf);
        if (saved) return reply.header("Cache-Control", "private, no-store").send(requireMatchingBatch(saved, plan));
        if (!runStore || !options.discovery) return unavailableRunHistory(reply, request.id);
        const exactRun = await getExactRecentRun(account.id, brandId, brand.workspaceId, plan.runId);
        if (!exactRun) return reply.status(404).send({
          type: "about:blank", title: "Not Found", status: 404,
          detail: "Hunter run not found", code: "not-found", correlationId: request.id,
        });
        const opportunities = exactRun.status === "succeeded" && exactRun.opportunityCount > 0
          ? await options.discovery.list(account.id, brandId) : [];
        const selection = selectWeeklyInstagramTopics(exactRun, opportunities, new Date());
        const batch = await weeklyBatches.put(account.id, { workspaceId: brand.workspaceId, brandId }, plan, selection);
        return reply.header("Cache-Control", "private, no-store").send(batch);
      },
    );
  }

  const weeklyDiscovery = options.discovery;
  const weeklyRunner = options.runner;
  const weeklyBriefs = briefStore && weeklyBatches && weeklyCreation && weeklyDiscovery && weeklyRunner && runStore
    ? new WeeklyInstagramBriefs(briefStore, weeklyBatches, weeklyCreation, {
      read: (scope, runId) => getExactRecentRun(scope.accountId, scope.brandId, scope.workspaceId, runId),
      run: async (scope, runId) => {
        const brand = await core.getBrand(scope.accountId, scope.brandId);
        const prepared = await prepareHunter(scope.accountId, brand);
        if (prepared.blocked) throw new DomainValidationError(prepared.blocked.detail);
        await runWithWeeklyPilotProviderLimits(() =>
          executeRecordedHunterRun({ ...scope, ...prepared, fixedRunId: runId, runStore, runner: weeklyRunner }));
      },
      select: async (scope, run) => selectWeeklyInstagramTopics(run,
        run.opportunityCount ? await weeklyDiscovery.list(scope.accountId, scope.brandId) : [], new Date()),
    }) : undefined;
  if (weeklyBriefs && briefStore) {
    app.post<{ Params: { brandId: string }; Body: BriefInput }>(
      "/api/v1/brands/:brandId/weekly-instagram-briefs",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId } = request.params;
        const { workspaceId } = await core.getBrand(account.id, brandId);
        const { weekOf, channelAccountId, timeZone } = readWeeklyInstagramBatchInput({ ...request.body, runId: "weekly" });
        if (outsidePilot(workspaceId, brandId, weekOf) ||
          pilot && (channelAccountId !== pilot.channelAccountId || timeZone !== pilot.timeZone)) return weeklyUnavailable(reply);
        const brief = await briefStore.start({ accountId: account.id, workspaceId, brandId }, { weekOf, channelAccountId, timeZone });
        return reply.status(202).header("Cache-Control", "private, no-store").send(briefView(brief));
      },
    );
    app.get<{ Params: { brandId: string; weekOf: string } }>(
      "/api/v1/brands/:brandId/weekly-instagram-briefs/:weekOf",
      async (request, reply) => {
        const account = await authenticate(request, reply, core, options.identityVerifier);
        if (!account) return;
        const { brandId, weekOf } = request.params;
        const { workspaceId } = await core.getBrand(account.id, brandId);
        if (outsidePilot(workspaceId, brandId, weekOf)) return weeklyUnavailable(reply);
        const brief = await briefStore.read({ accountId: account.id, workspaceId, brandId }, readWeeklyInstagramWeek(weekOf));
        if (!brief) return reply.header("Cache-Control", "private, no-store").send(null);
        // Diagnostics are additive; a temporary history read error must not hide an existing draft.
        const recorded = brief.stage === "queued" ? undefined :
          await getExactRecentRun(account.id, brandId, workspaceId, brief.id).catch(() => undefined);
        return reply.header("Cache-Control", "private, no-store").send({
          ...briefView(brief), ...(recorded ? { research: readWeeklyResearchStatus(recorded) } : {}),
        });
      },
    );
  }

  app.post<{ Params: { brandId: string } }>(
    "/api/v1/brands/:brandId/recommendations",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;

      const brand = await core.getBrand(account.id, request.params.brandId);
      if (!options.runner) {
        return reply.status(503).send({
          type: "about:blank",
          title: "Recommendations unavailable",
          status: 503,
          detail: "Kairo's recommendation runtime is not configured right now.",
          code: "hunter_unavailable",
          correlationId: request.id,
        });
      }

      const prepared = await prepareHunter(account.id, brand);
      if (prepared.blocked) return reply.status(409).send({ ...prepared.blocked, correlationId: request.id });

      const key = `${account.id}:${brand.id}`;
      let run = inFlight.get(key);
      if (!run) {
        run = executeRecordedHunterRun({
          accountId: account.id,
          workspaceId: brand.workspaceId,
          brandId: brand.id,
          snapshotVersion: prepared.snapshotVersion,
          planVersion: prepared.planVersion,
          startedAt: prepared.startedAt,
          input: prepared.input,
          runner: options.runner,
          runStore,
        }).finally(() => inFlight.delete(key));
        inFlight.set(key, run);
      }
      const result = await run;
      request.log.info({
        event: "hunter_run_completed",
        brandId: brand.id,
        evidenceCount: result.evidenceCount,
        candidateCount: result.candidateCount,
        opportunityCount: result.opportunityCount,
        sourcesScanned: authoritativeSources(result),
        degradedSources: result.degradedSources ?? [],
      }, "Hunter run completed");
      return result;
    },
  );

  app.post<{ Params: { brandId: string; opportunityId: string; action: string }; Body: RecommendationFeedbackMetadata }>(
    "/api/v1/brands/:brandId/opportunities/:opportunityId/feedback/:action",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;
      await core.getBrand(account.id, request.params.brandId);
      if (!closedLoop) return unavailableClosedLoop(reply, request.id);
      if (!isFeedbackAction(request.params.action)) {
        return reply.status(400).send({
          type: "about:blank",
          title: "Invalid feedback",
          status: 400,
          detail: "Recommendation feedback action is not supported.",
          code: "invalid_feedback_action",
          correlationId: request.id,
        });
      }
      return closedLoop.recordFeedback(account.id, request.params.brandId, request.params.opportunityId, request.params.action, request.body ?? {});
    },
  );

  app.post<{ Params: { brandId: string; opportunityId: string } }>(
    "/api/v1/brands/:brandId/opportunities/:opportunityId/development",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, options.identityVerifier);
      if (!account) return;
      await core.getBrand(account.id, request.params.brandId);
      if (!closedLoop) return unavailableClosedLoop(reply, request.id);
      const result = await closedLoop.developOpportunity(account.id, request.params.brandId, request.params.opportunityId);
      await closedLoop.recordFeedback(account.id, request.params.brandId, request.params.opportunityId, "developed", {
        surface: "discover",
        rankingVersion: "hunter-v2-deterministic-1",
      }).catch((error) => {
        request.log.warn({ err: error, opportunityId: request.params.opportunityId }, "Development feedback learning deferred");
      });
      // An idea is the explicit selection point. Asset rendering is best-effort here:
      // it must never undo the persisted idea if storage is temporarily unavailable.
      await options.onOpportunityDeveloped?.({ accountId: account.id, brandId: request.params.brandId, opportunityId: request.params.opportunityId, ideaId: result.ideaId }).catch((error) => {
        request.log.warn({ err: error, opportunityId: request.params.opportunityId }, "Concept asset rendering deferred");
      });
      return result;
    },
  );
  return weeklyBriefs;
}

async function executeRecordedHunterRun(options: {
  accountId: string;
  workspaceId: string;
  brandId: string;
  snapshotVersion: string;
  planVersion: string;
  startedAt: string;
  input: HunterRunInput;
  runner: HunterRecommendationRunner;
  runStore?: HunterRunRepository;
  fixedRunId?: string;
}): Promise<RecordedHunterResult> {
  const startedMs = Date.parse(options.startedAt);
  const record = options.runStore ? await options.runStore.start(options.accountId, {
    workspaceId: options.workspaceId,
    brandId: options.brandId,
    snapshotVersion: options.snapshotVersion,
    planVersion: options.planVersion,
    trigger: "manual",
    ...(options.fixedRunId ? { fixedRunId: options.fixedRunId } : {}),
    startedAt: options.startedAt,
  }) : undefined;
  try {
    const result = await options.runner.runForAuthorizedBrand({
      ...options.input,
      snapshotVersion: options.snapshotVersion,
      planVersion: options.planVersion,
      hunterRunId: record?.runId ?? `untracked:${options.brandId}:${options.startedAt}`,
    });
    if (record && options.runStore) {
      const completedAt = new Date().toISOString();
      await options.runStore.complete(options.accountId, record.runId, {
        completedAt,
        durationMs: elapsedMs(startedMs, completedAt),
        evidenceCount: result.evidenceCount,
        candidateCount: result.candidateCount,
        opportunityCount: result.opportunityCount,
        sourcesScanned: authoritativeSources(result),
        degradedSources: result.degradedSources ?? [],
        ...(result.diagnostics ? { diagnostics: result.diagnostics } : {}),
      });
      return { ...result, hunterRunId: record.runId };
    }
    return result;
  } catch (error) {
    if (record && options.runStore) {
      const completedAt = new Date().toISOString();
      await options.runStore.fail(options.accountId, record.runId, {
        completedAt,
        durationMs: elapsedMs(startedMs, completedAt),
        sourcesScanned: [],
        degradedSources: [],
        failureCode: failureCode(error),
        failureMessage: failureMessage(error),
      }).catch(() => undefined);
    }
    throw error;
  }
}

function authoritativeSources(result: HunterRunResult): string[] {
  const value = (result as HunterRunResult & { sourcesScanned?: unknown }).sourcesScanned;
  if (!Array.isArray(value)) return [];
  return unique(value.filter((item): item is string => typeof item === "string"));
}

function elapsedMs(startedMs: number, completedAt: string): number {
  if (!Number.isFinite(startedMs)) return 0;
  return Math.max(0, Math.round(Date.parse(completedAt) - startedMs));
}

function failureCode(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  return code.trim().slice(0, 120) || "hunter_run_failed";
}

function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Hunter run failed";
  return message.trim().slice(0, 1_000) || "Hunter run failed";
}

function discoveryPlanStoreFromEnv(): BrandDiscoveryPlanRepository | undefined {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return undefined;
  runtimePlanPool ??= new Pool({ connectionString });
  return new PgBrandDiscoveryPlanRepository(runtimePlanPool);
}

function hunterRunStoreFromEnv(): HunterRunRepository | undefined {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return undefined;
  runtimeRunPool ??= new Pool({ connectionString });
  return new PgHunterRunRepository(runtimeRunPool);
}

function applyDiscoveryPlan(profile: BrandIntelligenceProfile, plan: BrandDiscoveryPlan): BrandIntelligenceProfile {
  const topicNames = unique(plan.topics.map((topic) => topic.name));
  const topicAudiences = unique(plan.topics.map((topic) => topic.audience));
  const sourceClasses = unique(plan.topics.flatMap((topic) => topic.sourceClasses));
  return {
    ...profile,
    topics: topicNames.length ? topicNames : profile.topics,
    audiences: unique([...topicAudiences, ...profile.audiences]),
    excludedTopics: unique([...plan.excludedTopics, ...profile.excludedTopics]),
    ...(sourceClasses.length ? { sourceClasses } : profile.sourceClasses?.length ? { sourceClasses: profile.sourceClasses } : {}),
  };
}

function projectBrandContext(snapshot: BrandIntelligenceSnapshot, plan: BrandDiscoveryPlan): HunterRunInput["brand"] {
  const context = snapshot.context;
  return {
    workspaceId: snapshot.workspaceId,
    brandId: snapshot.brandId,
    contextVersion: `${snapshot.snapshotVersion}|${plan.planVersion}`,
    brandName: snapshot.brandName,
    ...(context.positioning ? { positioning: context.positioning } : {}),
    ...(context.audience ? { audience: context.audience } : {}),
    ...(context.voice ? { voice: context.voice } : {}),
    ...(context.goals ? { goals: context.goals } : {}),
    ...(context.boundaries ? { boundaries: context.boundaries } : {}),
  };
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values.map((item) => item.trim()).filter(Boolean)) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function isFeedbackAction(value: string): value is RecommendationFeedbackAction {
  return value === "seen" || (OPPORTUNITY_FEEDBACK_ACTIONS as readonly string[]).includes(value);
}

function unavailableClosedLoop(reply: FastifyReply, correlationId: string) {
  return reply.status(503).send({
    type: "about:blank",
    title: "Recommendation feedback unavailable",
    status: 503,
    detail: "Kairo's recommendation feedback store is not configured right now.",
    code: "closed_loop_unavailable",
    correlationId,
  });
}

function unavailableRunHistory(reply: FastifyReply, correlationId: string) {
  return reply.status(503).send({
    type: "about:blank",
    title: "Hunter run history unavailable",
    status: 503,
    detail: "Kairo's Hunter run history store is not configured right now.",
    code: "hunter_run_history_unavailable",
    correlationId,
  });
}

function mergeClosedLoopContext(existing: string | undefined, learnedContext: string): string {
  const prefix = existing?.trim() ? `${existing.trim()}\n\n` : "";
  return `${prefix}Closed-loop learning (use as guidance, not as public evidence):\n${learnedContext}`.slice(0, 8_000);
}

function topicGraphPack(packId: string): SectorPackId {
  if (packId === "ai-technology") return "ai-tech";
  if (packId === "umrah-religious-travel") return "umrah";
  if (packId === "ias-upsc-education") return "ias-upsc";
  if (packId === "motorcycles") return "motorcycles";
  return "generic";
}

async function authenticate(request: FastifyRequest, reply: FastifyReply, service: KairoService, verifier: IdentityVerifier) {
  const identity = await verifier.verify(request.headers.authorization);
  if (!identity) {
    await reply.status(401).send({
      type: "about:blank",
      title: "Unauthorized",
      status: 401,
      detail: "Authentication is required",
      code: "unauthorized",
      correlationId: request.id,
    });
    return null;
  }
  return service.establishSession(identity);
}
