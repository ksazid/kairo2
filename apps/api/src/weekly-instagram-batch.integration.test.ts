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
    expect((await pool.query("select count(*)::int as count from publish_commands")).rows[0].count).toBe(0);
  });
});
