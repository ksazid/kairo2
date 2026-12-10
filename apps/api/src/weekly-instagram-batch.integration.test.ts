import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isolatedTestPostgres } from "./testing/isolated-postgres";
import { sampleBatchInput, sampleSelection } from "./testing/weekly-instagram-fixtures";
import { PgKairoRepository } from "./postgres-store";
import { PgHunterRunRepository } from "./hunter-run-postgres";
import { PgWeeklyInstagramBatchRepository } from "./weekly-instagram-batch-postgres";
import { buildApp } from "./app";
import { DiscoveryService } from "@kairo/domain/discovery-service";
import type { BrandOpportunityDto } from "@kairo/contracts";
import { registerHunterRecommendationRoutes } from "./hunter-recommendation-routes";


import { PgDiscoveryRepository } from "./discovery-postgres-store";
import { PgResearchRepository } from "./research-postgres-store";
import { PgCampaignRepository } from "./campaign-postgres-store";
import { PgSimpleCreationStore } from "./simple-creation-postgres";
import { SimpleCreationService } from "./simple-creation";
import { PgHunterClosedLoopStore } from "./batch7-closed-loop-store";
import { WeeklyInstagramCreation } from "./weekly-instagram-creation";
import { WeeklyInstagramRender } from "./weekly-instagram-render";
import { PgWeeklyRenderAttempts } from "./weekly-instagram-render-attempts";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { CarouselRenderService } from "./carousel-render-service";
import { appendContentVersion } from "@kairo/domain/campaign";
import { createResearchDossier } from "@kairo/domain/research";
import { PgWeeklyBriefStore } from "./weekly-instagram-brief-postgres";
import { PgHunterOpportunityIntelligenceWriter } from "./hunter-opportunity-intelligence-postgres";
import { projectOpportunityIntelligenceV2 } from "@kairo/worker/hunter";
import { OpenAICompatibleModelGateway } from "@kairo/worker/model-gateway";



const url = process.env.KAIRO_TEST_PG_ADMIN_URL;
const postgres = url ? describe : describe.skip;
postgres("weekly Instagram batch persistence", () => {
  const { pool, setup, cleanup } = isolatedTestPostgres(url);
  beforeAll(setup, 30_000);
  afterAll(cleanup);
  const core = new PgKairoRepository(pool);
  const hunter = new PgHunterRunRepository(pool);
  const batches = new PgWeeklyInstagramBatchRepository(pool);

  it("keeps one immutable plan across a double submit and restart, denies cross-brand data and does not enqueue a publish", async () => {
    async function setupBrand(subject: string, capability = "publish-carousel") {
      const account = await core.resolveAccount({ provider: "test", subject });
      const { brand } = await core.createWorkspaceWithBrand(account.id, { workspaceName: subject, brandName: subject });
      const scope = { workspaceId: brand.workspaceId, brandId: brand.id };
      const run = await hunter.start(account.id, { ...scope, snapshotVersion: "snapshot", planVersion: "plan", trigger: "manual", startedAt: "2026-12-07T10:00:00Z" });
      await hunter.complete(account.id, run.runId, { completedAt: "2026-12-07T10:00:01Z", durationMs: 1000,
        evidenceCount: 2, candidateCount: 2, opportunityCount: 2, sourcesScanned: ["fixture"], degradedSources: [] });
      const channelAccountId = randomUUID();
      await pool.query(`insert into channel_accounts (id,workspace_id,brand_id,channel,account_ref,display_name,credential_ref,capabilities,status,connected_at,auth_method)
        values($1,$2,$3,'instagram',$1,$4,'fixture',$5::jsonb,'connected',now(),'instagram-login')`,
        [channelAccountId, brand.workspaceId, brand.id, subject, JSON.stringify([capability])]);
      return { account, scope, input: { ...sampleBatchInput, runId: run.runId, channelAccountId } };
    }

    const owner = await setupBrand("weekly-owner");
    const another = await setupBrand("weekly-other");
    const incapable = await setupBrand("weekly-no-carousel", "publish-image");
    const save = () => batches.put(owner.account.id, owner.scope, owner.input, sampleSelection(owner.input.runId));
    await expect(batches.put(owner.account.id, owner.scope, { ...owner.input, channelAccountId: another.input.channelAccountId }, sampleSelection(owner.input.runId))).rejects.toThrow("connected Instagram");
    await expect(batches.put(incapable.account.id, incapable.scope, incapable.input, sampleSelection(incapable.input.runId))).rejects.toThrow("connected Instagram");

    const [first, second] = await Promise.all([save(), save()]);
    expect(first).toEqual(second);
    expect(first.items).toHaveLength(2);
    const restarted = new PgWeeklyInstagramBatchRepository(pool);
    expect(await restarted.get(owner.account.id, owner.scope.brandId, owner.input.weekOf)).toEqual(first);
    expect(await restarted.get(another.account.id, owner.scope.brandId, owner.input.weekOf)).toBeNull();
    await expect(batches.put(owner.account.id, owner.scope, { ...owner.input, timeZone: "UTC" }, sampleSelection(owner.input.runId))).rejects.toThrow("already saved");
    expect((await pool.query("select count(*)::int as count from weekly_instagram_batches")).rows[0].count).toBe(1);
    const plan = { ...owner.input, weekOf: "2026-12-21" };
    const discoveries = sampleSelection(plan.runId).topics.map(topic => ({
      id: topic.opportunityId, ...owner.scope, title: topic.title, developmentDirection: topic.direction,
      status: "new", signalIds: topic.sources.map(source => source.id), evidenceSources: topic.sources,
      intelligence: {
        id: topic.opportunityId, ...owner.scope, scores: { overall: .9 },
        provenance: { hunterRunId: plan.runId, snapshotVersion: "snapshot", planVersion: "plan" },
        evidence: { signalIds: topic.sources.map(source => source.id) },
        explanation: { brandFitReason: topic.brandFitReason },
      },
    } as BrandOpportunityDto));
    const app = () => {
      const verifier = { verify: async (authorization?: string) =>
        authorization === "Bearer local-fixture" ? { provider: "test", subject: "weekly-owner" } : null };
      const api = buildApp({ store: core, identityVerifier: verifier });
      const discovery = new DiscoveryService({ listBrandOpportunities: async () => discoveries } as never);
      registerHunterRecommendationRoutes(api, {
        store: core, identityVerifier: verifier, hunterRunStore: hunter, discovery,
        weeklyInstagramBatches: new PgWeeklyInstagramBatchRepository(pool),
      });
      return api;
    };
    const url = `/api/v1/brands/${owner.scope.brandId}/weekly-instagram-batches`;
    const headers = { authorization: "Bearer local-fixture" };
    const server = app();
    try {
      expect((await server.inject({ method: "POST", url, payload: plan })).statusCode).toBe(401);
      const response = await server.inject({ method: "POST", url, headers, payload: plan });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ weekOf: plan.weekOf, items: [{ state: "planned" }, { state: "planned" }] });
      const replacement = app();
      try {
        expect((await replacement.inject({ url: `${url}/${plan.weekOf}`, headers })).json()).toEqual(response.json());
        const replay = await replacement.inject({ method: "POST", url, headers, payload: plan });
        expect(replay.statusCode).toBe(200);
        expect(replay.json()).toEqual(response.json());
      } finally { await replacement.close(); }
    } finally { await server.close(); }
    expect((await pool.query("select count(*)::int as count from simple_creation_requests")).rows[0].count).toBe(0);
    const realDiscovery = new DiscoveryService(new PgDiscoveryRepository(pool));
    const selected = sampleSelection(owner.input.runId);
    for (const [index, topic] of selected.topics.entries()) {
      const row = await realDiscovery.recordCandidate(owner.account.id, owner.scope.brandId, {
        signal: { title: topic.title, sourceUrl: topic.sources[0]!.sourceUrl, platform: "website", provider: "fixture",
          retrievedAt: "2026-12-07T10:00:00Z" },
        title: topic.title, rationale: "Useful to riders.", whyNow: "Practical owner advice.",
        developmentDirection: topic.direction, brandContextVersion: "snapshot",
        scores: { relevance: .9, evidence: .9, novelty: .9, timeliness: .9, brandAuthority: .9, audienceFit: .9 },
      });
      expect(row.opportunity).not.toBeNull();
      selected.topics[index]!.opportunityId = row.opportunity!.id;
    }
    const workPlan = await batches.put(owner.account.id, owner.scope, { ...owner.input, weekOf: "2026-12-28" }, selected);
    const scope = { ...owner.scope, accountId: owner.account.id };
    const jobs = new PgSimpleCreationStore(pool);
    const jobService = new SimpleCreationService(jobs, new PgResearchRepository(pool), new PgCampaignRepository(pool),
      { develop: async () => { throw new Error("Uncalled outside of the fixture worker"); } });
    const pipeline = () => new WeeklyInstagramCreation(new PgWeeklyInstagramBatchRepository(pool),
      new PgHunterClosedLoopStore(pool), jobService);
    const [itemA, itemB] = workPlan.items;
    const queued = await Promise.all([
      pipeline().prepareItem(scope, workPlan.weekOf, itemA!.opportunityId, false),
      pipeline().prepareItem(scope, workPlan.weekOf, itemA!.opportunityId, false),
    ]);
    expect(queued[0]).toEqual(queued[1]);
    expect(queued[0]!.state).toBe("preparing-caption");
    expect((await pipeline().progress(scope, workPlan.weekOf)).items.map(item => item.state)).toEqual(["preparing-caption", "planned"]);
    await pipeline().prepareItem(scope, workPlan.weekOf, itemB!.opportunityId, false);
    const a = await jobs.claim("first", 120);
    const b = await jobs.claim("second", 120);
    expect(a?.weeklyInstagram).toBe(true);
    expect(b?.weeklyInstagram).toBe(true);
    const aJob = await jobService.getByRequestId(scope.accountId, scope.workspaceId, scope.brandId, itemA!.creationRequestId);
    const [failedJob, failedWorker] = a?.id === aJob.id ? [a, "first"] : [b, "second"];
    expect(failedJob?.id).toBe(aJob.id);
    await jobs.advance(aJob.id, failedWorker!, "needs-attention", { failureReason: "Fixture failure" });
    const before = await pipeline().progress(scope, workPlan.weekOf);
    expect(before.items[0]).toMatchObject({ state: "needs-attention", canRetry: true });
    const recovered = await Promise.all([
      pipeline().prepareItem(scope, workPlan.weekOf, itemA!.opportunityId, true),
      pipeline().prepareItem(scope, workPlan.weekOf, itemA!.opportunityId, true),
    ]);
    expect(recovered[0]).toMatchObject({ state: "preparing-caption", canRetry: false });
    expect((await pipeline().progress(scope, workPlan.weekOf)).items[1]).toEqual(before.items[1]);
    const latched = await jobs.claim("retry", 120);
    expect(latched).toMatchObject({ id: aJob.id, weeklyRetryUsed: true });
    await jobs.advance(aJob.id, "retry", "needs-attention", { failureReason: "Fixture failure persists" });
    expect(await pipeline().prepareItem(scope, workPlan.weekOf, itemA!.opportunityId, true))
      .toMatchObject({ state: "needs-attention", canRetry: false });
    expect((await pool.query("select count(*)::int as count from simple_creation_requests")).rows[0].count).toBe(2);
    expect((await pool.query("select count(*)::int as count from ideas")).rows[0].count).toBe(2);
    const bJob = await jobService.getByRequestId(scope.accountId, scope.workspaceId, scope.brandId, itemB!.creationRequestId);
    await jobs.advance(bJob.id, bJob.id === a?.id ? "first" : "second", "queued");
    const research = new PgResearchRepository(pool);
    const campaigns = new PgCampaignRepository(pool);
    const caption = "Pick a place to stop before the ride. Save the route for later.";
    const transportAttempts: string[] = [];
    // Probe the real gateway in each workflow callback without making a network
    // request. The synthetic content below remains deterministic.
    async function verifyWeeklyTransport(stage: "hunter" | "caption") {
      const gateway = new OpenAICompatibleModelGateway({
        provider: "fixture", baseUrl: "https://models.fixture.invalid/v1", apiKey: "fixture", model: "fixture",
        pricing: { inputUsdPerMillionTokens: 0, outputUsdPerMillionTokens: 0, version: "fixture" },
        fetchImpl: async (_url, init) => {
          transportAttempts.push(`${stage}:${init?.redirect ?? "normal"}`);
          return new Response("synthetic 429", { status: 429 });
        },
        sleep: async () => {},
      });
      const role = stage === "hunter" ? "hunter" : "drafter";
      const before = transportAttempts.length;
      await expect(gateway.generate({
        role, scope: { visibility: "global-public" },
        policy: { qualityTier: "balanced", privacyClass: "global-public", maxCostUsd: 0, maxOutputTokens: 10, allowedProviders: [] },
        input: "Synthetic evidence", outputSchema: { name: "fixture-transport", version: "1" },
      })).rejects.toMatchObject({ statusCode: 429 });
      expect(transportAttempts.slice(before)).toEqual([`${stage}:error`]);
    }
    let fixtureIdea = 0;
    const fixtureWorker = new SimpleCreationService(jobs, research, campaigns, {
      develop: async ({ accountId, idea, workspaceId, brandId }) => {
        const at = "2026-12-07T10:00:00Z";
        const data = { workspaceId, brandId, ideaId: idea.id };
        const suffix = ++fixtureIdea === 1 ? "" : `-${fixtureIdea}`;
        const cl = `weekly-fixture-claim${suffix}`, ev = `weekly-fixture-evidence${suffix}`;
        const photography = idea.title === "Keep a photo checklist";
        await research.saveResearchDossier(accountId, createResearchDossier({
          ...data, id: `weekly-fixture-research${suffix}`, summary: "Practical advice from the fixture guide.", createdAt: at,
          evidence: [{ id: ev, sourceTitle: "Owner guide", sourceUrl: photography ? "https://example.com/fixture-1" : "https://example.com/ride", retrievedAt: at }],
          claims: [{ id: cl, text: photography ? "Clean the camera lens before taking photos at your stop." : "Pick a place to stop before the ride.", classification: "fact",
            confidence: .9, evidenceStrength: "strong", verificationState: "supported", freshness: "fresh",
            evidenceIds: [ev], firstPersonAuthorization: "not-applicable" }],
          unresolvedUncertainties: [],
        }));
        await research.saveCandidateAngles(accountId, ["one", "two"].map(id => ({
          ...data, id: `weekly-angle-${id}${suffix}`, title: "Plan the ride", framing: "One practical planning step",
          audience: "Duke riders", objective: "Help riders plan a stop", hookDirection: "Plan one stop", expectedValue: "Useful",
          effort: "low" as const, recommendedChannel: "instagram", recommendedFormat: "carousel",
          supportingClaimIds: [cl], status: "candidate" as const, version: 1,
        })));
      },
    }, undefined, undefined, { generate: async input => {
      await verifyWeeklyTransport("caption");
      return appendContentVersion({
        id: randomUUID(), asset: input.asset, parent: input.parent, expectedVersion: input.parent.version,
        content: input.asset.topic === "Keep a photo checklist" ? "Clean the camera lens before taking photos at your stop." : caption, supportingClaimIds: input.claims.map(claim => claim.id), actor: "ai", action: "initial-draft", createdAt: "2026-12-07T10:01:00Z",
      });
    } });
    expect(await fixtureWorker.runOnce("fixture-caption")).toBe(true);
    expect(transportAttempts.splice(0)).toEqual(["caption:error"]);
    const images = new Map<string, Uint8Array>();
    const studio = new PgCarouselStudioStore(pool, undefined, undefined, {
      sign: async ({ objectKey }) => {
        if (!images.has(objectKey)) throw new Error("Missing test media");
        return `https://fixture.invalid/${encodeURIComponent(objectKey)}`;
      },
    });
    let renderCount = 0;
    const storageWrites: { key: string; mime: string }[] = [];
    const storageFailures: string[] = [];
    let failNextObjectWrite = false;
    const realRenderer = new CarouselRenderService(studio, {
      putPrivateObject: async input => {
        if (failNextObjectWrite) {
          failNextObjectWrite = false;
          storageFailures.push(input.objectKey);
          throw new Error("Synthetic private storage failure");
        }
        storageWrites.push({ key: input.objectKey, mime: input.contentType });
        images.set(input.objectKey, input.bytes);
        return { objectId: input.objectKey };
      },
    }, "fixture-local");
    const mediaPipeline = () => new WeeklyInstagramCreation(new PgWeeklyInstagramBatchRepository(pool),
      new PgHunterClosedLoopStore(pool), jobService, undefined,
      new WeeklyInstagramRender(campaigns, research, studio, {
        render: async (...args) => { renderCount += 1; return realRenderer.render(...args); },
      }, new PgWeeklyRenderAttempts(pool)));
    const unrendered = await mediaPipeline().progress(scope, workPlan.weekOf);
    expect(unrendered.items[0]?.state).toBe("needs-attention");
    expect(unrendered.items[1]).toMatchObject({ state: "caption-ready", caption });
    const candidate = unrendered.items[1];
    if (!candidate || !("contentVersionId" in candidate) || typeof candidate.contentVersionId !== "string") {
      throw new Error("Caption version missing from fixture.");
    }
    const version = candidate.contentVersionId;
    await expect(mediaPipeline().renderItem(scope, workPlan.weekOf, itemB!.opportunityId, "old-version")).rejects.toThrow("caption changed");
    const render = () => mediaPipeline().renderItem(scope, workPlan.weekOf, itemB!.opportunityId, version);
    await Promise.all([render(), render()]);
    const reopened = await mediaPipeline().progress(scope, workPlan.weekOf);
    expect(reopened.items[0]).toEqual(unrendered.items[0]);
    expect(reopened.items[1]).toMatchObject({
      state: "media-ready", caption, contentVersionId: version,
      evidence: [{ title: "Owner guide", url: "https://example.com/ride" }],
      slides: [0, 1, 2].map(position => ({ position, imageUrl: expect.stringMatching(/^https:\/\/fixture\.invalid\//) })),
      renderVersionId: expect.any(String),
    });
    expect(renderCount).toBe(1);
    expect(storageWrites).toHaveLength(5);
    expect((await render()).state).toBe("media-ready");
    expect(renderCount).toBe(1);
    expect(storageWrites).toHaveLength(5);
    expect([...images.values()].filter(bytes => bytes[0] === 255 && bytes[1] === 216)).toHaveLength(3);
    await pool.query("update claims set freshness='stale' where id='weekly-fixture-claim'");
    const stale = (await mediaPipeline().progress(scope, workPlan.weekOf)).items[1];
    expect(stale).toMatchObject({ state: "slides-need-attention", canRender: false });
    expect(stale).not.toHaveProperty("slides");
    await pool.query("update claims set freshness='fresh' where id='weekly-fixture-claim'");
    const asset = reopened.items[1]!;
    const project = await studio.getReview(scope.accountId, scope.brandId, asset.campaignId!, asset.assetId!);
    expect(project.slides[1]).toMatchObject({ headline: "Where this comes from", body: "Owner guide" });
    expect(project.slides.at(-1)).toMatchObject({ body: "Pick a place to stop before the ride." });
    const savedSlides = await pool.query("select id, supporting_claim_ids from carousel_project_slides where project_id=$1 order by position",
      [project.id]);
    expect(savedSlides.rows).toEqual(["hook", "insight", "cta"].map(id => ({
      id, supporting_claim_ids: ["weekly-fixture-claim"],
    })));
    const attemptService = new PgWeeklyRenderAttempts(pool);
    const nextTarget = { batchId: workPlan.id, itemKey: itemB!.creationRequestId, projectId: project.id, revision: project.assetVersion + 1 };
    const [leaseA, leaseB] = await Promise.all([attemptService.reserve(nextTarget), attemptService.reserve(nextTarget)]);
    expect([leaseA, leaseB].filter(Boolean)).toHaveLength(1);
    expect(await attemptService.read(nextTarget)).toEqual({ attempts: 1, active: true });
    await pool.query("update weekly_instagram_render_attempts set lease_expires_at=now()-interval '1 second' where lease_id=$1", [leaseA ?? leaseB]);
    const replacementLease = await attemptService.reserve(nextTarget);
    expect(replacementLease).toBeTruthy();
    await attemptService.finish(nextTarget, leaseA ?? leaseB!);
    expect(await attemptService.read(nextTarget)).toEqual({ attempts: 2, active: true });
    await attemptService.finish(nextTarget, replacementLease!);
    expect(await attemptService.reserve(nextTarget)).toBeNull();

    for (const [fieldKey, section, value] of [
      ["identity.sector-pack-id", "identity", "motorcycles"],
      ["identity.description", "identity", "Practical motorcycle ownership and weekend ride planning"],
      ["identity.products-services", "identity", "Useful guides for owners of the Duke 390 motorcycle"],
      ["audience.primary", "audience", "Duke 390 owners and weekend riders in Malta"],
      ["positioning.value-proposition", "positioning", "Practical tips riders can save before leaving home"],
      ["content.pillars", "content-strategy", "Motorcycle ownership and weekend routes"],
      ["boundaries.excluded-topics", "boundaries", "Unverified safety claims"],
      ["goal", "goals", "Help riders plan a stop and document their rides"],
    ] as const) {
      await core.putConfirmedBrandBrainField(owner.account.id, owner.scope.brandId, fieldKey, { section, value });
    }
    const briefInput = { weekOf: "2027-01-04", channelAccountId: owner.input.channelAccountId, timeZone: owner.input.timeZone };
    const associations: string[] = [];
    const pilot = { workspaceId: owner.scope.workspaceId, brandId: owner.scope.brandId, ...briefInput };
    function startApp(pilotOnly = true) {
      const verifier = { verify: async (authorization?: string) =>
        authorization === "Bearer local-fixture" ? { provider: "test", subject: "weekly-owner" } : null };
      const api = buildApp({ store: core, identityVerifier: verifier });
      const runner = registerHunterRecommendationRoutes(api, {
        store: core, identityVerifier: verifier, weeklyInstagramBatches: batches,
        hunterRunStore: hunter, discovery: realDiscovery, weeklyInstagramCreation: mediaPipeline(),
        weeklyBriefStore: new PgWeeklyBriefStore(pool, pilotOnly ? pilot : undefined),
        ...(pilotOnly ? { weeklyPilot: pilot } : {}),
        runner: { async runForAuthorizedBrand(input) {
          await verifyWeeklyTransport("hunter");
          expect((await hunter.getById(scope.accountId, scope.brandId, input.hunterRunId!))?.status).toBe("running");
          associations.push(input.hunterRunId!);
          const scores = { relevance: .9, evidence: .9, novelty: .9, timeliness: .9, brandAuthority: .9, audienceFit: .9 };
          for (const [index, title] of ["Plan a roadside stop", "Keep a photo checklist"].entries()) {
            const source = { title, sourceUrl: `https://example.com/fixture-${index}`, platform: "website",
              provider: "fixture", retrievedAt: new Date().toISOString() };
            const candidate = { title, sourceUrl: source.sourceUrl, rationale: "Useful to weekend Duke riders.", whyNow: "Practical guides merit saving.",
              developmentDirection: title, scores };
            const result = await realDiscovery.recordCandidate(scope.accountId, scope.brandId, {
              ...candidate, signal: source, brandContextVersion: input.brand.contextVersion,
            });
            await new PgHunterOpportunityIntelligenceWriter(pool).save(scope.accountId,
              projectOpportunityIntelligenceV2({ input, candidate, source, opportunityId: result.opportunity!.id,
                signalId: result.signal.id, scores }));
          }
          return { evidenceCount: 2, candidateCount: 2, opportunityCount: 2, sourcesScanned: ["rss", "website"], degradedSources: ["rss", "fixture-private-source-label"] };
        } },
      })!;
      return { api, runner };
    }
    const route = `/api/v1/brands/${owner.scope.brandId}/weekly-instagram-briefs`;
    const intake = startApp();
    const submit = (payload: typeof briefInput) => intake.api.inject({ method: "POST", url: route, headers, payload });
    for (const payload of [
      { ...briefInput, weekOf: "2027-01-11" },
      { ...briefInput, channelAccountId: randomUUID() },
      { ...briefInput, timeZone: "UTC" },
    ]) expect((await submit(payload)).statusCode).toBe(404);
    const wrongWeek = { ...briefInput, weekOf: "2027-01-11" };
    const outOfScope = await new PgWeeklyBriefStore(pool).start(scope, wrongWeek);
    expect(await intake.runner.runOnce()).toBe(false);
    expect(associations).toEqual([]);
    const [submission, duplicate] = await Promise.all([1, 2].map(() => intake.api.inject({
      method: "POST", url: route, headers, payload: briefInput,
    })));
    expect(submission!.statusCode).toBe(202);
    expect(submission!.json()).toEqual(duplicate!.json());
    const briefId = submission!.json().id;
    expect(associations).toEqual([]);
    await intake.api.close();
    const writesBeforeBrief = storageWrites.length;
    const processor = startApp();
    try {
      expect(await processor.runner.runOnce()).toBe(true);
      expect(associations).toEqual([briefId]);
      expect(await fixtureWorker.runOnce("fixture-brief-caption-a")).toBe(true);
      expect(await fixtureWorker.runOnce("fixture-brief-caption-b")).toBe(true);
      failNextObjectWrite = true;
      await pool.query("update weekly_instagram_briefs set next_check_at=now() where id=$1", [briefId]);
      expect(await processor.runner.runOnce()).toBe(true);
      await pool.query("update weekly_instagram_briefs set next_check_at=now() where id=$1", [briefId]);
      expect(await processor.runner.runOnce()).toBe(true);

      const batchUrl = "/api/v1/brands/" + owner.scope.brandId + "/weekly-instagram-batches/" + briefInput.weekOf;
      const interrupted = (await processor.api.inject({ url: batchUrl + "/progress", headers })).json();
      const failedItem = interrupted.items.find((item: { state: string }) => item.state === "slides-need-attention");
      const readyItem = interrupted.items.find((item: { state: string }) => item.state === "media-ready");
      expect(interrupted.items).toHaveLength(2);
      expect(failedItem).toMatchObject({ canRender: true, reason: "Slides did not finish. Retry this item." });
      expect(readyItem).toMatchObject({ renderVersionId: expect.any(String), caption: expect.any(String) });
      expect((await processor.api.inject({ url: route + "/" + briefInput.weekOf, headers })).json())
        .toMatchObject({ stage: "needs-attention" });
      expect(storageFailures).toHaveLength(1);
      const successfulSiblingWrites = storageWrites.slice(writesBeforeBrief);
      expect(successfulSiblingWrites).toHaveLength(5);
      expect(await processor.runner.runOnce()).toBe(false);
      expect(storageWrites.slice(writesBeforeBrief)).toEqual(successfulSiblingWrites);

      const retry = await processor.api.inject({ method: "POST",
        url: batchUrl + "/items/" + failedItem.opportunityId + "/render", headers,
        payload: { expectedContentVersionId: failedItem.contentVersionId } });
      expect(retry.statusCode).toBe(200);
      expect(retry.json()).toMatchObject({ state: "media-ready", assetId: failedItem.assetId });
      const recovered = (await processor.api.inject({ url: batchUrl + "/progress", headers })).json();
      expect(recovered.items.find((item: { assetId: string }) => item.assetId === readyItem.assetId))
        .toMatchObject({ renderVersionId: readyItem.renderVersionId, caption: readyItem.caption });
      expect(storageWrites.slice(writesBeforeBrief, writesBeforeBrief + 5)).toEqual(successfulSiblingWrites);
      expect(storageFailures).toHaveLength(1);
      await pool.query("update weekly_instagram_briefs set next_check_at=now() where id=$1", [briefId]);
      expect(await processor.runner.runOnce()).toBe(true);
      expect((await processor.api.inject({ url: `${route}/${briefInput.weekOf}`, headers })).json())
        .toMatchObject({ stage: "review-ready", id: briefId, research: {
          status: "succeeded", sourcesChecked: { sources: ["rss", "website"], otherCount: 0, total: 2 },
          sourcesUnavailable: { sources: ["rss"], otherCount: 1, total: 2 },
          cost: { status: "unverified" },
        } });
      const status = await processor.api.inject({ url: `${route}/${briefInput.weekOf}`, headers });
      expect(status.headers["cache-control"]).toBe("private, no-store");
      expect(status.body).not.toContain("fixture-private-source-label");
      const result = await processor.api.inject({ url: `/api/v1/brands/${owner.scope.brandId}/weekly-instagram-batches/${briefInput.weekOf}/progress`, headers });
      expect(result.statusCode).toBe(200);
      const actual = result.json();
      expect(actual.runId).toBe(briefId);
      expect(actual.items).toHaveLength(2);
      expect(new Set(actual.items.map((item: {caption: string}) => item.caption)).size).toBe(2);
      for (const item of actual.items) {
        expect(item).toMatchObject({ state: "media-ready", caption: expect.any(String), evidence: [{ title: "Owner guide" }] });
        expect(item.slides).toHaveLength(3);
        const review = await studio.getReview(scope.accountId, scope.brandId, item.campaignId, item.assetId);
        const expectedAction = item.caption.includes("camera lens")
          ? "Clean the camera lens before taking photos at your stop." : "Pick a place to stop before the ride.";
        expect(review.slides.at(-1)).toMatchObject({ body: expectedAction });
      }
      const savedPlan = await batches.get(owner.account.id, owner.scope.brandId, briefInput.weekOf);
      const projectIds = actual.items.map((item: {assetId: string; renderVersionId: string}) => [item.assetId, item.renderVersionId]);
      const count = renderCount;
      const briefWrites = storageWrites.slice(writesBeforeBrief);
      expect(briefWrites.map(write => write.mime).sort()).toEqual([
        ...Array<string>(2).fill("application/json"),
        ...Array<string>(6).fill("image/jpeg"),
        ...Array<string>(2).fill("image/png"),
      ]);
      expect(new Set(briefWrites.map(write => write.key)).size).toBe(10);
      for (let reload = 0; reload < 3; reload += 1) {
        const reopened = startApp();
        try {
          const duplicateRequest = await reopened.api.inject({ method: "POST", url: route, headers, payload: briefInput });
          expect(duplicateRequest.statusCode).toBe(202);
          expect(duplicateRequest.json().id).toBe(briefId);
          const reread = await new PgWeeklyInstagramBatchRepository(pool).get(owner.account.id, owner.scope.brandId, briefInput.weekOf);
          expect(reread).toEqual(savedPlan);
          const progress = await reopened.api.inject({ url: `/api/v1/brands/${owner.scope.brandId}/weekly-instagram-batches/${briefInput.weekOf}/progress`, headers });
          expect(progress.statusCode).toBe(200);
          expect(progress.json().items.map((item: {assetId: string; renderVersionId: string}) => [item.assetId, item.renderVersionId])).toEqual(projectIds);
          expect(await reopened.runner.runOnce()).toBe(false);
        } finally { await reopened.api.close(); }
      }
      expect(renderCount).toBe(count);
      expect(storageWrites.slice(writesBeforeBrief)).toEqual(briefWrites);
      expect(transportAttempts).toEqual(["hunter:error", "caption:error", "caption:error"]);
      expect(associations).toEqual([briefId]);
      expect(await processor.runner.runOnce()).toBe(false);
      const photo = actual.items.find((item: {caption: string}) => item.caption.includes("camera lens"))!;
      const photoReview = await studio.getReview(scope.accountId, scope.brandId, photo.campaignId, photo.assetId);
      const newAction = "Clean the camera lens before taking a photo.";
      const edited = await studio.editText(scope.accountId, scope.brandId, photo.campaignId, photo.assetId,
        "cta", photoReview.assetVersion, { headline: "Your next step", body: newAction });
      const editedInput = await studio.getRenderSource(scope.accountId, scope.brandId, photoReview.id);
      expect(editedInput.project.cta).toBe(newAction);
      expect(editedInput.project.slides.at(-1)?.body).toBe(newAction);
      await realRenderer.render(scope.accountId, scope.brandId, edited.id, edited.assetVersion);
      const rerendered = await studio.getReview(scope.accountId, scope.brandId, photo.campaignId, photo.assetId);
      expect(rerendered.renderVersionId).not.toBe(photoReview.renderVersionId);
      expect(rerendered.slides.at(-1)).toMatchObject({ body: newAction });
      // An interrupted earlier worker already wrote its run identity.
      // Even if it never committed a result, do not repeat external research.
      const interruptedInput = wrongWeek;
      const interruptedId = outOfScope.id;
      const unscopedFixture = startApp(false);
      await hunter.start(scope.accountId, {
        ...scope, fixedRunId: interruptedId, snapshotVersion: "fixture-stop", planVersion: "fixture-stop",
        trigger: "manual", startedAt: "2026-01-01T10:00:00Z",
      });
      try {
        expect(await unscopedFixture.runner.runOnce()).toBe(true);
        expect((await unscopedFixture.api.inject({ url: `${route}/${interruptedInput.weekOf}`, headers })).json())
          .toMatchObject({ stage: "needs-attention" });
      } finally { await unscopedFixture.api.close(); }
      expect(associations).toEqual([briefId]);
      expect(await batches.get(scope.accountId, scope.brandId, interruptedInput.weekOf)).toBeNull();
    } finally { await processor.api.close(); }
    expect((await pool.query("select count(*)::int as count from carousel_rendered_approvals")).rows[0].count).toBe(0);
    expect((await pool.query("select count(*)::int as count from publish_commands")).rows[0].count).toBe(0);
  }, 15_000); // Includes multiple actual renders and fresh server instances.
});
