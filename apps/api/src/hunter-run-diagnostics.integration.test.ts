import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PgKairoRepository } from "./postgres-store";
import { PgHunterRunRepository } from "./hunter-run-postgres";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("KAI-06 Hunter run diagnostics persistence", () => {
  const pool = new Pool({ connectionString: url });
  const core = new PgKairoRepository(pool);
  const runs = new PgHunterRunRepository(pool);
  const migrate = async (file: string) => {
    await pool.query(await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  };
  beforeAll(async () => {
    for (const [file, marker] of [
      ["0001_identity_workspace_brand.sql", "accounts"], ["0036_hunter_run_records.sql", "hunter_run_records"],
    ] as const) {
      const current = await pool.query("select to_regclass($1) as marker", [marker]);
      if (!current.rows[0]?.marker) await migrate(file);
    }
  });
  afterAll(() => pool.end());

  it("preserves old history and stores new safe diagnostics after the additive migration", async () => {
    const owner = await core.resolveAccount({ provider: "test", subject: "kai-06-owner" });
    const intruder = await core.resolveAccount({ provider: "test", subject: "kai-06-other" });
    const { brand } = await core.createWorkspaceWithBrand(owner.id, { workspaceName: "QA", brandName: "QA Diagnostics" });
    const start = (startedAt: string) => runs.start(owner.id, {
      workspaceId: brand.workspaceId, brandId: brand.id, snapshotVersion: "snapshot", planVersion: "plan",
      trigger: "manual", startedAt,
    });
    const old = await start("2026-12-01T10:00:00Z");
    await runs.complete(owner.id, old.runId, {
      completedAt: "2026-12-01T10:01:00Z", durationMs: 60_000, evidenceCount: 3, candidateCount: 0,
      opportunityCount: 0, sourcesScanned: ["web"], degradedSources: [],
    });
    await migrate("0050_hunter_run_diagnostics.sql");
    expect(await runs.getLatest(owner.id, brand.id)).not.toHaveProperty("diagnostics");

    const next = await start("2026-12-01T11:00:00Z");
    const diagnostic = {
      stage: "quality-filter" as const, fetchedCount: 12, scoredCount: 4, qualityFilteredCount: 4,
      rankingFilteredCount: 0, recordFilteredCount: 0, qualityExclusions: { "below-quality-floor": 4 },
    };
    await runs.complete(owner.id, next.runId, {
      completedAt: "2026-12-01T11:01:00Z", durationMs: 60_000, evidenceCount: 8, candidateCount: 4,
      opportunityCount: 0, sourcesScanned: ["web"], degradedSources: ["github"], diagnostics: diagnostic,
    });
    expect(await new PgHunterRunRepository(pool).getLatest(owner.id, brand.id)).toMatchObject({
      runId: next.runId, status: "succeeded", opportunityCount: 0, diagnostics: diagnostic,
    });
    expect(await runs.getLatest(intruder.id, brand.id)).toBeUndefined();
  });
});
