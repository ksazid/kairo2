import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PgKairoRepository } from "./postgres-store";
import type { SimpleCreationRequest } from "./simple-creation";
import { PgSimpleCreationStore } from "./simple-creation-postgres";
import { isolatedTestPostgres } from "./testing/isolated-postgres";

const url = process.env.KAIRO_TEST_PG_ADMIN_URL;
(url ? describe : describe.skip)("ordinary draft creation before weekly migration", () => {
  const { pool, setup, cleanup } = isolatedTestPostgres(url);
  beforeAll(setup, 30_000);
  afterAll(cleanup);

  it("creates, rereads, deduplicates and claims a normal draft without the pilot columns", async () => {
    const core = new PgKairoRepository(pool);
    const account = await core.resolveAccount({ provider: "test", subject: "legacy-drafts" });
    const { workspace, brand } = await core.createWorkspaceWithBrand(account.id, { workspaceName: "Legacy fixture", brandName: "Fixture brand" });
    // This database is isolated. Restore the pre-0059 shape for the table under test.
    await pool.query(`alter table simple_creation_requests
      drop constraint weekly_instagram_creation_shape,
      drop column weekly_instagram,
      drop column weekly_retry_used`);
    const createdAt = new Date().toISOString();
    const draft: SimpleCreationRequest = {
      id: "ordinary-draft-before-weekly-migration", accountId: account.id, workspaceId: workspace.id, brandId: brand.id,
      goal: "Prepare one private carousel", contentPreference: "carousel", status: "queued", attempt: 0,
      createdAt, updatedAt: createdAt,
    };
    const store = new PgSimpleCreationStore(pool);
    await expect(store.create(draft)).resolves.toMatchObject(draft);
    await expect(store.create(draft)).resolves.toMatchObject(draft);
    await expect(store.create({ ...draft, id: "weekly-on-legacy", weeklyInstagram: true })).rejects.toMatchObject({ code: "42703" });
    expect((await pool.query("select count(*)::int as count from simple_creation_requests")).rows[0].count).toBe(1);
    expect(await store.claim("legacy-fixture-worker", 60)).toMatchObject({ id: draft.id, attempt: 1 });
    await store.advance(draft.id, "legacy-fixture-worker", "needs-attention", { failureReason: "Fixture stopped before generation." });
    expect(await store.get(account.id, brand.id, draft.id)).toMatchObject({ status: "needs-attention" });
    expect(await store.claim("legacy-fixture-worker", 60)).toBeNull();
    expect((await pool.query("select count(*)::int as count from publish_commands")).rows[0].count).toBe(0);
  });
});
