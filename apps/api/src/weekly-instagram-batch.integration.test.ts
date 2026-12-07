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
    const fixtureWorker = new SimpleCreationService(jobs, research, campaigns, {
      develop: async ({ accountId, idea, workspaceId, brandId }) => {
        const at = "2026-12-07T10:00:00Z";
        const data = { workspaceId, brandId, ideaId: idea.id };
        await research.saveResearchDossier(accountId, createResearchDossier({
          ...data, id: "weekly-fixture-research", summary: "Practical advice from the fixture guide.", createdAt: at,
          evidence: [{ id: "weekly-fixture-evidence", sourceTitle: "Owner guide", sourceUrl: "https://example.com/ride", retrievedAt: at }],
          claims: [{ id: "weekly-fixture-claim", text: "Pick a place to stop before the ride.", classification: "fact",
            confidence: .9, evidenceStrength: "strong", verificationState: "supported", freshness: "fresh",
            evidenceIds: ["weekly-fixture-evidence"], firstPersonAuthorization: "not-applicable" }],
          unresolvedUncertainties: [],
        }));
        await research.saveCandidateAngles(accountId, ["one", "two"].map(id => ({
          ...data, id: `weekly-angle-${id}`, title: "Plan the ride", framing: "One practical planning step",
          audience: "Duke riders", objective: "Help riders plan a stop", hookDirection: "Plan one stop", expectedValue: "Useful",
          effort: "low" as const, recommendedChannel: "instagram", recommendedFormat: "carousel",
          supportingClaimIds: ["weekly-fixture-claim"], status: "candidate" as const, version: 1,
        })));
      },
    }, undefined, undefined, { generate: async input => appendContentVersion({
      id: randomUUID(), asset: input.asset, parent: input.parent, expectedVersion: input.parent.version,
      content: caption, supportingClaimIds: ["weekly-fixture-claim"], actor: "ai", action: "initial-draft", createdAt: "2026-12-07T10:01:00Z",
    }) });
    expect(await fixtureWorker.runOnce("fixture-caption")).toBe(true);
    const images = new Map<string, Uint8Array>();
    const studio = new PgCarouselStudioStore(pool, undefined, undefined, {
      sign: async ({ objectKey }) => {
        if (!images.has(objectKey)) throw new Error("Missing test media");
        return `https://fixture.invalid/${encodeURIComponent(objectKey)}`;
      },
    });
    let renderCount = 0;
    const realRenderer = new CarouselRenderService(studio, {
      putPrivateObject: async input => {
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
    expect((await render()).state).toBe("media-ready");
    expect(renderCount).toBe(1);
    expect([...images.values()].filter(bytes => bytes[0] === 255 && bytes[1] === 216)).toHaveLength(3);
    await pool.query("update claims set freshness='stale' where id='weekly-fixture-claim'");
    const stale = (await mediaPipeline().progress(scope, workPlan.weekOf)).items[1];
    expect(stale).toMatchObject({ state: "slides-need-attention", canRender: false });
    expect(stale).not.toHaveProperty("slides");
    await pool.query("update claims set freshness='fresh' where id='weekly-fixture-claim'");
    const asset = reopened.items[1]!;
    const project = await studio.getReview(scope.accountId, scope.brandId, asset.campaignId!, asset.assetId!);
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

    expect((await pool.query("select count(*)::int as count from carousel_rendered_approvals")).rows[0].count).toBe(0);
    expect((await pool.query("select count(*)::int as count from publish_commands")).rows[0].count).toBe(0);
  });
});
