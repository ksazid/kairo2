import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BrandBrainBootstrapService } from "@kairo/domain/brand-brain-bootstrap";
import { BrandDiscoveryPlanService } from "@kairo/domain/brand-discovery-plan";
import { projectBrandIntelligenceSnapshot } from "@kairo/domain/brand-intelligence-snapshot";
import { PgKairoRepository } from "./postgres-store";
import { PgBrandDiscoveryPlanRepository } from "./brand-discovery-plan-postgres";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("KAI-05 public evidence to persisted Discovery Plan", () => {
  const pool = new Pool({ connectionString: url });
  const repository = new PgKairoRepository(pool);

  beforeAll(async () => {
    for (const [file, marker] of [
      ["0001_identity_workspace_brand.sql", "accounts"],
      ["0002_brand_brain_knowledge.sql", "knowledge_sources"],
      ["0035_brand_discovery_plan_versions.sql", "brand_discovery_plan_versions"],
    ]) {
      const current = await pool.query("select to_regclass($1) as marker", [marker]);
      if (!current.rows[0]?.marker)
        await pool.query(await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    }
  });
  afterAll(() => pool.end());

  it("keeps Linear software audience evidence and owner confirmation across new source intake and plan reads", async () => {
    const owner = await repository.resolveAccount({ provider: "test", subject: "kai-05-audience-owner" });
    const { brand } = await repository.createWorkspaceWithBrand(owner.id, {
      workspaceName: "KAI-05 QA Studio", brandName: "Linear QA", publicSourceUrl: "https://linear.app/",
    });
    let revised = false;
    const bootstrap = new BrandBrainBootstrapService(repository, undefined, { read: async url => ({
      url, title: "Linear: the system for product development",
      excerpt: revised
        ? "The latest product planning workflows for product teams and agents. Issue tracking and changelogs help teams ship software."
        : "A product development system for teams and agents. An example iOS issue says the car briefly disappears.",
      retrievedAt: new Date().toISOString(),
    }) });
    const snapshot = async () => projectBrandIntelligenceSnapshot({
      brand, fields: await repository.listBrandBrainFields(owner.id, brand.id),
      sources: await repository.listKnowledgeSources(owner.id, brand.id),
    });
    const loadedPlan = () => new BrandDiscoveryPlanService(new PgBrandDiscoveryPlanRepository(pool));
    const build = await bootstrap.build(owner.id, brand.id, {});
    expect(build.brain.find(field => field.fieldKey === "audience.primary")).toMatchObject({
      state: "inferred", value: expect.stringMatching(/Product and engineering teams/),
      sourceIds: [build.sourceIds[0]],
    });
    const initial = await loadedPlan().ensure(owner.id, await snapshot());
    expect(initial.topics.length).toBeGreaterThan(1);
    expect(initial.topics.every(topic => /Product and engineering/.test(topic.audience))).toBe(true);
    await loadedPlan().updateTopic(owner.id, brand.id, initial.topics[0]!.id,
      { expectedRevision: initial.revision, audience: "Dedicated enterprise operations editors" });

    const confirmed = await repository.putConfirmedBrandBrainField(owner.id, brand.id, "audience.primary", {
      section: "audience", value: "Product operations leads at small teams",
    });
    revised = true;
    const refreshedBrain = await bootstrap.build(owner.id, brand.id, { publicReferenceUrl: "https://linear.app/changelog" });
    expect(refreshedBrain.sourceIds.length).toBeGreaterThan(1);
    expect(refreshedBrain.brain.find(field => field.fieldKey === "audience.primary")).toMatchObject({
      id: confirmed.id, value: confirmed.value, state: "confirmed",
    });

    const updated = await loadedPlan().ensure(owner.id, await snapshot());
    const reread = await loadedPlan().get(owner.id, brand.id);
    expect(updated.revision).toBe(initial.revision + 2);
    expect(reread?.topics[0]).toMatchObject({ audience: "Dedicated enterprise operations editors", audienceOrigin: "topic" });
    expect(reread?.topics.slice(1).every(topic => topic.audience === confirmed.value && topic.audienceOrigin === "brand")).toBe(true);
    expect((await loadedPlan().ensure(owner.id, await snapshot())).revision).toBe(updated.revision);
  });
});
