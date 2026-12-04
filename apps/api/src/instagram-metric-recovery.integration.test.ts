import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { PgInstagramInsightsStatusStore } from "./instagram-insights-routes";
import { recoverInstagramMetricJobs } from "./instagram-metric-runner";

const url = process.env.TEST_DATABASE_URL;
const pg = url ? describe : describe.skip;
pg("Instagram credential recovery in PostgreSQL", () => {
  it("rebinds only exact permission/queued jobs after a real credential change", async () => {
    const pool = new Pool({ connectionString: url });
    const connection = await pool.connect();
    try {
      // Session-local relation names exercise the actual query without touching persisted data.
      await connection.query(`
        set time zone 'UTC';
        create temp table published_posts(id text primary key,workspace_id text,brand_id text,channel text,account_ref text,external_post_id text);
        create temp table channel_accounts(workspace_id text,brand_id text,channel text,account_ref text,status text,insights_credential_ref text,token_expires_at timestamptz,granted_scopes jsonb,auth_method text);
        create temp table channel_credentials(credential_ref text primary key,workspace_id text,brand_id text,revoked_at timestamptz);
        create temp table metric_collection_jobs(id text primary key,published_post_id text,workspace_id text,brand_id text,account_ref text,external_post_id text,provider text,credential_ref text,scheduled_for timestamptz,status text,attempt int,next_attempt_at timestamptz,lease_owner text,lease_expires_at timestamptz,failure_code text,unavailable_reason text,completed_at timestamptz);
        insert into published_posts values ('post','ws','brand','instagram','account','provider-post');
        insert into channel_accounts values ('ws','brand','instagram','account','connected','new','2027-01-01','["instagram_manage_insights"]','facebook-login');
        insert into channel_credentials values ('new','ws','brand',null);
        insert into metric_collection_jobs
          (id,published_post_id,workspace_id,brand_id,account_ref,external_post_id,provider,credential_ref,scheduled_for,status,attempt,next_attempt_at,unavailable_reason,lease_owner)
        values
          ('permission','post','ws','brand','account','provider-post','instagram','old','2026-12-03','unavailable',1,'2026-12-10','permission-required',null),
          ('future','post','ws','brand','account','provider-post','instagram','old','2026-12-09','queued',0,null,null,null),
          ('unchanged','post','ws','brand','account','provider-post','instagram','new','2026-12-03','unavailable',1,null,'permission-required',null),
          ('ineligible','post','ws','brand','account','provider-post','instagram','old','2026-12-03','unavailable',1,null,'post-not-eligible',null),
          ('other-brand','post','ws','another','account','provider-post','instagram','old','2026-12-03','unavailable',1,null,'permission-required',null),
          ('mismatch','post','ws','brand','account','wrong-post','instagram','old','2026-12-03','queued',0,null,null,null),
          ('leased','post','ws','brand','account','provider-post','instagram','old','2026-12-03','running',1,null,null,'owner'),
          ('completed','post','ws','brand','account','provider-post','instagram','old','2026-12-03','complete',1,null,null,null);
      `);
      await recoverInstagramMetricJobs(connection, "2026-12-04T10:00:00Z");
      const q = () => connection.query("select id,credential_ref,status,attempt,unavailable_reason,scheduled_for,lease_owner,next_attempt_at from metric_collection_jobs order by id");
      const recovered = await q();
      const byId = Object.fromEntries(recovered.rows.map(row => [row.id, row]));
      expect(byId.permission).toMatchObject({ credential_ref: "new", status: "queued", attempt: 0, unavailable_reason: null, next_attempt_at: null });
      expect(byId.permission.scheduled_for.toISOString()).toBe("2026-12-03T00:00:00.000Z");
      expect(byId.future).toMatchObject({ credential_ref: "new", status: "queued" });
      expect(byId.future.scheduled_for.toISOString()).toBe("2026-12-09T00:00:00.000Z");
      expect(byId.unchanged).toMatchObject({ status: "unavailable", attempt: 1 });
      expect(byId.ineligible).toMatchObject({ status: "unavailable", credential_ref: "old" });
      expect(byId["other-brand"]).toMatchObject({ status: "unavailable", credential_ref: "old" });
      expect(byId.mismatch).toMatchObject({ status: "queued", credential_ref: "old" });
      expect(byId.leased).toMatchObject({ status: "running", credential_ref: "old", lease_owner: "owner" });
      expect(byId.completed).toMatchObject({ status: "complete", credential_ref: "old" });
      await recoverInstagramMetricJobs(connection, "2026-12-04T10:05:00Z");
      expect((await q()).rows).toEqual(recovered.rows);
    } finally {
      connection.release();
      await pool.end();
    }
  });
  it("allows one exact owner-authorized recovery read without resetting the existing attempt", async () => {
    const pool = new Pool({ connectionString: url, max: 1 });
    try {
      await pool.query(`
        set time zone 'UTC';
        create temp table workspace_memberships(workspace_id text,account_id text,active boolean,role text);
        create temp table published_posts(id text,workspace_id text,brand_id text,channel text,account_ref text,external_post_id text);
        create temp table channel_accounts(workspace_id text,brand_id text,channel text,account_ref text,status text,insights_credential_ref text,token_expires_at timestamptz,granted_scopes jsonb,auth_method text);
        create temp table channel_credentials(credential_ref text,workspace_id text,brand_id text,revoked_at timestamptz);
        create temp table metric_collection_jobs(id text,published_post_id text,workspace_id text,brand_id text,account_ref text,external_post_id text,provider text,credential_ref text,scheduled_for timestamptz,status text,attempt int,next_attempt_at timestamptz,lease_owner text,failure_code text,completed_at timestamptz);
        insert into workspace_memberships values ('ws','owner',true,'owner'),('ws','member',true,'member'),('ws','disabled',false,'owner');
        insert into published_posts values ('post','ws','brand','instagram','account','provider-post');
        insert into channel_accounts values ('ws','brand','instagram','account','connected','new','2027-01-01','["instagram_manage_insights"]','facebook-login');
        insert into channel_credentials values ('new','ws','brand',null);
        insert into metric_collection_jobs values
        ('job','post','ws','brand','account','provider-post','instagram','new','2026-12-03','failed',1,null,null,'provider-400','2026-12-03'),
        ('unrelated','post','ws','brand','account','other-post','instagram','new','2026-12-03','failed',1,null,null,'provider-400','2026-12-03'),
        ('previous','post','ws','brand','account','provider-post','instagram','new','2026-12-03','failed',2,null,null,'provider-400','2026-12-03');
      `);
      const tick = "2026-12-04T10:00:00Z";
      const store = new PgInstagramInsightsStatusStore(pool, () => new Date(tick));
      expect(await store.retryLegacyFailure("member", "brand", "job")).toBe(false);
      expect(await store.retryLegacyFailure("disabled", "brand", "job")).toBe(false);
      expect(await store.retryLegacyFailure("owner", "wrong-brand", "job")).toBe(false);
      expect(await store.retryLegacyFailure("owner", "brand", "unrelated")).toBe(false);
      expect(await store.retryLegacyFailure("owner", "brand", "previous")).toBe(false);
      const applied = await Promise.all([store.retryLegacyFailure("owner", "brand", "job"), store.retryLegacyFailure("owner", "brand", "job")]);
      expect(applied.filter(Boolean)).toHaveLength(1);
      const result = await pool.query("select status,attempt,scheduled_for,next_attempt_at from metric_collection_jobs where id='job'");
      expect(result.rows[0]).toMatchObject({ status: "queued", attempt: 1,
        scheduled_for: new Date("2026-12-03T00:00:00Z"), next_attempt_at: new Date(tick) });
    } finally { await pool.end(); }
  });
});
