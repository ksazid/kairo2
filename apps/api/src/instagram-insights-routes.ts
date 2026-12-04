import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import {
  KairoService,
  ResourceNotFoundError,
  type KairoRepository,
} from "@kairo/domain";
import type { IdentityVerifier } from "./auth";
export class PgInstagramInsightsStatusStore {
  constructor(
    private pool: Pool,
    private now: () => Date = () => new Date(),
  ) {}
  async list(accountId: string, brandId: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId),
        rows = (
          await client.query(
            `select j.id,j.published_post_id,j.collection_window,j.scheduled_for,j.status,j.attempt,j.next_attempt_at,j.failure_code,j.unavailable_reason,j.completed_at,
                    j.credential_ref is distinct from ca.insights_credential_ref
                    and cc.credential_ref is not null and ca.status='connected'
                    and (ca.token_expires_at is null or ca.token_expires_at > $3)
                    and ca.granted_scopes ? (case when ca.auth_method='instagram-login' then 'instagram_business_manage_insights' else 'instagram_manage_insights' end) as newer_analytics_access,
                    pp.asset_id,pp.version_id,pp.published_url
               from metric_collection_jobs j
               join published_posts pp on pp.id=j.published_post_id and pp.workspace_id=j.workspace_id and pp.brand_id=j.brand_id
               left join channel_accounts ca on ca.workspace_id=j.workspace_id and ca.brand_id=j.brand_id and ca.channel='instagram' and ca.account_ref=j.account_ref
               left join channel_credentials cc on cc.credential_ref=ca.insights_credential_ref and cc.workspace_id=j.workspace_id and cc.brand_id=j.brand_id and cc.revoked_at is null
              where j.workspace_id=$1 and j.brand_id=$2 and j.provider='instagram'
              order by j.scheduled_for desc,j.id`,
            [workspaceId, brandId, this.now().toISOString()],
          )
        ).rows,
        now = this.now().getTime();
      return rows.map((row) => {
        const scheduled = Date.parse(iso(row.scheduled_for)),
          completed = row.completed_at
            ? Date.parse(iso(row.completed_at))
            : undefined,
          permission =
            row.unavailable_reason === "permission-required" && row.newer_analytics_access !== true
              ? "required"
              : row.status === "complete"
                ? "granted"
                : "unknown",
          freshness =
            row.status === "unavailable"
              ? "unavailable"
              : completed !== undefined
                ? completed - scheduled > 900_000
                  ? "delayed"
                  : "fresh"
                : now < scheduled
                  ? "not-due"
                  : now - scheduled > 900_000
                    ? "delayed"
                    : "due";
        return {
          id: row.id,
          publishedPostId: row.published_post_id,
          assetId: row.asset_id,
          versionId: row.version_id,
          ...(row.published_url ? { publishedUrl: row.published_url } : {}),
          ...(row.newer_analytics_access === true && (row.status === "queued" || row.unavailable_reason === "permission-required") ? { newerAnalyticsAccess: true } : {}),
          window: row.collection_window,
          scheduledFor: iso(row.scheduled_for),
          status: row.status,
          attempt: Number(row.attempt),
          permission,
          freshness,
          ...(row.next_attempt_at
            ? { nextAttemptAt: iso(row.next_attempt_at) }
            : {}),
          ...(row.completed_at ? { completedAt: iso(row.completed_at) } : {}),
          ...(row.failure_code ? { failureCode: row.failure_code } : {}),
          ...(row.unavailable_reason
            ? { unavailableReason: row.unavailable_reason }
            : {}),
        };
      });
    } finally {
      client.release();
    }
  }

  async metrics(accountId: string, brandId: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const rows = (
        await client.query(
          `select n.published_post_id,n.name,n.captured_at,n.status,n.value,n.unavailable_reason,
                  s.campaign_id,s.asset_id,s.channel,p.version_id,p.published_url,
                  s.raw #>> '{_kairoCollection,window}' as collection_window,
                  s.raw #>> '{_kairoCollection,scheduledFor}' as collection_scheduled_for,
                  s.raw #>> '{_kairoCollection,freshness}' as collection_freshness
             from normalized_metrics n
             join metric_snapshots s on s.id=n.source_snapshot_id
             join published_posts p on p.id=n.published_post_id and p.workspace_id=n.workspace_id and p.brand_id=n.brand_id
            where n.workspace_id=$1 and n.brand_id=$2
            order by n.captured_at asc,n.published_post_id,n.name`,
          [workspaceId, brandId],
        )
      ).rows;
      return rows.map((row) => ({
        publishedPostId: String(row.published_post_id),
        campaignId: String(row.campaign_id),
        assetId: String(row.asset_id),
        versionId: String(row.version_id),
        channel: String(row.channel),
        ...(row.published_url ? { publishedUrl: String(row.published_url) } : {}),
        ...(row.collection_window ? { collectionWindow: String(row.collection_window) } : {}),
        ...(typeof row.collection_scheduled_for === "string" && Number.isFinite(Date.parse(row.collection_scheduled_for)) ? { collectionScheduledFor: iso(row.collection_scheduled_for) } : {}),
        ...(row.collection_freshness ? { collectionFreshness: String(row.collection_freshness) } : {}),
        name: String(row.name),
        capturedAt: iso(row.captured_at),
        status: row.status,
        ...(row.value === null ? {} : { value: Number(row.value) }),
        ...(row.unavailable_reason ? { reason: String(row.unavailable_reason) } : {}),
      }));
    } finally {
      client.release();
    }
  }
}
export function registerInstagramInsightsRoutes(
  app: FastifyInstance,
  deps: {
    coreStore: KairoRepository;
    identityVerifier: IdentityVerifier;
    store: PgInstagramInsightsStatusStore;
  },
) {
  const core = new KairoService(deps.coreStore);
  app.get<{ Params: { brandId: string } }>(
    "/api/v1/brands/:brandId/performance/instagram-insights",
    async (request, reply) => {
      const account = await auth(request, reply, core, deps.identityVerifier);
      if (!account) return;
      return deps.store.list(account.id, request.params.brandId);
    },
  );
  app.get<{ Params: { brandId: string } }>(
    "/api/v1/brands/:brandId/performance/insights-data",
    async (request, reply) => {
      const account = await auth(request, reply, core, deps.identityVerifier);
      if (!account) return;
      return deps.store.metrics(account.id, request.params.brandId);
    },
  );
}
async function auth(
  request: FastifyRequest,
  reply: FastifyReply,
  core: KairoService,
  verifier: IdentityVerifier,
) {
  const identity = await verifier.verify(request.headers.authorization);
  if (!identity) {
    await reply
      .status(401)
      .send({
        type: "about:blank",
        title: "Unauthorized",
        status: 401,
        detail: "Authentication is required",
        code: "unauthorized",
        correlationId: request.id,
      });
    return null;
  }
  return core.establishSession(identity);
}
async function scope(client: PoolClient, accountId: string, brandId: string) {
  const row = (
    await client.query(
      `select b.workspace_id from brands b join workspace_memberships m on m.workspace_id=b.workspace_id where m.account_id=$1 and m.active=true and b.id=$2`,
      [accountId, brandId],
    )
  ).rows[0];
  if (!row) throw new ResourceNotFoundError("Brand not found");
  return String(row.workspace_id);
}
function iso(value: Date | string) {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}
