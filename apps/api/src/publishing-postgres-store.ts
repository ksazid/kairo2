import { randomUUID } from "node:crypto";
import { INSTAGRAM_CAROUSEL_PARENT_UNAVAILABLE, INSTAGRAM_CAROUSEL_RECOVERY_QUEUED, INSTAGRAM_REEL_PENDING, INSTAGRAM_REEL_RECOVERY_QUEUED } from "@kairo/worker/publishing";
import { S3TemporaryObjectSigner, s3PrivateObjectStorageConfigFromEnv } from "./private-object-storage";
import type { Pool, PoolClient } from "pg";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "@kairo/domain";
import type { ChannelAccount, PublishAttempt, PublishCommand, PublishedPost } from "@kairo/domain/publishing";
import type { PublishingRepository } from "@kairo/domain/publishing-service";
import{enqueueInstagramMetricJobs}from"./instagram-metric-runner";

import { privatePublishingFingerprint, type PrivatePublishingAssetRow } from "./private-publishing-fingerprint";

export class PgPublishingRepository implements PublishingRepository {
  constructor(private pool: Pool) {}

  async bindPrivateMedia(accountId: string, brandId: string, libraryAssetId: string) {
    if (!s3PrivateObjectStorageConfigFromEnv(process.env)) throw new DomainValidationError("Private publishing storage is unavailable.");
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const { rows } = await client.query<PrivatePublishingAssetRow>(
        `select id,library_asset_id,object_key,kind,mime_type,size_bytes,checksum from media_assets
            where workspace_id=$1 and brand_id=$2 and library_asset_id=$3 and status='ready' limit 2`,
        [workspaceId, brandId, libraryAssetId],
      );
      const row = rows[0];
      if (rows.length !== 1 || !row || !["image", "video"].includes(row.kind))
        throw new ResourceNotFoundError("Approved private media not found in Brand");
      return { assetId: row.id, kind: row.kind, fingerprint: privatePublishingFingerprint(row) };
    } finally { client.release(); }
  }

  async resolvePrivateMedia(accountId: string, brandId: string, ids: string[], scheduledFor: string) {
    const config = s3PrivateObjectStorageConfigFromEnv(process.env);
    if (!config) throw new Error("Private publishing storage is unavailable");
    const ttl = Math.ceil((Date.parse(scheduledFor) - Date.now()) / 1000) + 900;
    if (!Number.isFinite(ttl) || ttl < 900 || ttl > 3600) throw new Error("Private image publishing currently requires a slot within the next 45 minutes");
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const result = await client.query(`select library_asset_id,object_key,kind from media_assets where workspace_id=$1 and brand_id=$2 and status='ready' and library_asset_id=any($3::text[])`, [workspaceId, brandId, ids]);
      const signer = new S3TemporaryObjectSigner(config);
      return Promise.all(ids.map(async id => {
        const row = result.rows.find(row => row.library_asset_id === id);
        if (!row || !["image", "video"].includes(row.kind)) throw new ResourceNotFoundError("Approved private media not found in Brand");
        return { kind: row.kind as "image" | "video", url: await signer.sign({storageProvider: config.provider, objectKey: row.object_key, expiresInSeconds: ttl}) };
      }));
    } finally { client.release(); }
  }

  async saveChannelAccount(accountId: string, channel: ChannelAccount) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, channel.brandId);
      if (workspaceId !== channel.workspaceId) throw new ResourceNotFoundError("Brand not found");
      await client.query(
        `insert into channel_accounts(id,workspace_id,brand_id,channel,account_ref,display_name,credential_ref,auth_method,capabilities,status,connected_at)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11)
         on conflict(brand_id,channel,account_ref) do update set display_name=excluded.display_name,credential_ref=excluded.credential_ref,auth_method=excluded.auth_method,capabilities=excluded.capabilities,status=excluded.status,connected_at=excluded.connected_at`,
        [
          channel.id,
          channel.workspaceId,
          channel.brandId,
          channel.channel,
          channel.accountRef,
          channel.displayName,
          channel.credentialRef,
          channel.authMethod ?? (channel.channel === "instagram" || channel.channel === "facebook" ? "facebook-login" : "provider-native"),
          JSON.stringify(channel.capabilities),
          channel.status,
          channel.connectedAt,
        ],
      );
      const found = await this.byAccount(client, workspaceId, channel.brandId, channel.channel, channel.accountRef);
      return found!;
    } finally {
      client.release();
    }
  }

  async getChannelAccount(accountId: string, brandId: string, id: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(`select * from channel_accounts where workspace_id=$1 and brand_id=$2 and id=$3`, [workspaceId, brandId, id]);
      return query.rows[0] ? channel(query.rows[0]) : null;
    } finally {
      client.release();
    }
  }

  async listChannelAccounts(accountId: string, brandId: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(`select * from channel_accounts where workspace_id=$1 and brand_id=$2 order by connected_at desc,id`, [workspaceId, brandId]);
      return query.rows.map(channel);
    } finally {
      client.release();
    }
  }

  async getRenderedMediaApproval(accountId: string, brandId: string, assetId: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(
        `select a.id,p.content_asset_id,p.content_version_id,v.id asset_version_id,v.media_fingerprint,a.approved_at
         from carousel_rendered_approvals a
         join carousel_projects p on p.id=a.project_id and p.workspace_id=a.workspace_id and p.brand_id=a.brand_id
         join carousel_rendered_asset_versions v on v.id=a.rendered_version_id and v.project_id=p.id
         join content_assets ca on ca.workspace_id=p.workspace_id and ca.brand_id=p.brand_id and ca.campaign_id=p.campaign_id and ca.id=p.content_asset_id
         join content_versions cv on cv.workspace_id=ca.workspace_id and cv.brand_id=ca.brand_id and cv.campaign_id=ca.campaign_id
           and cv.asset_id=ca.id and cv.version=ca.current_version and cv.id=p.content_version_id
         where a.workspace_id=$1 and a.brand_id=$2 and p.content_asset_id=$3
         order by a.approved_at desc,a.id limit 1`,
        [workspaceId, brandId, assetId],
      );
      const row = query.rows[0];
      return row ? {
        id: String(row.id), workspaceId, brandId, assetId: String(row.content_asset_id),
        contentVersionId: String(row.content_version_id), assetVersionId: String(row.asset_version_id),
        mediaFingerprint: String(row.media_fingerprint), approvedAt: new Date(row.approved_at).toISOString(),
      } : null;
    } finally {
      client.release();
    }
  }

  async saveCommand(accountId: string, commandValue: PublishCommand) {
    const client = await this.pool.connect();
    const reel = isInstagramVideo(commandValue);
    try {
      if (reel) await client.query("begin");
      const workspaceId = await scope(client, accountId, commandValue.brandId);
      if (reel) await guardExternalReel(client, workspaceId, commandValue);
      if (commandValue.approvedAssetVersionId?.startsWith("carousel-import-")) {
        const target = await client.query(
          `select 1 from carousel_rendered_asset_versions
           where id=$1 and workspace_id=$2 and brand_id=$3 and status='ready'
             and quality_report#>>'{exactImport,destinationRef}'=$4
             and quality_report#>>'{exactImport,channelAccountId}'=$5`,
          [commandValue.approvedAssetVersionId, workspaceId, commandValue.brandId, commandValue.accountRef, commandValue.channelAccountId],
        );
        if (commandValue.channel !== "instagram" || !target.rowCount)
          throw new DomainValidationError("Imported carousel must use its reviewed Instagram destination.");
      }
      const query = await client.query(
        `insert into publish_commands(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,approval_id,channel_account_id,channel,account_ref,content_type,media_items,publish_options,scheduled_for,status,attempt_count,created_at,last_attempt_at,approved_asset_version_id,approved_media_fingerprint,lifecycle_status,meta_container_id,provider_publish_id,failure_reason,published_url)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
         on conflict(id) do update set status=excluded.status,last_attempt_at=excluded.last_attempt_at,lifecycle_status=excluded.lifecycle_status,meta_container_id=excluded.meta_container_id,provider_publish_id=excluded.provider_publish_id,failure_reason=excluded.failure_reason,published_url=excluded.published_url
         where publish_commands.status='failed' and excluded.status='scheduled' and publish_commands.attempt_count=excluded.attempt_count
         returning *`,
        params(commandValue),
      );
      if (!query.rows[0]) throw new ConcurrencyConflictError("Publish Command changed");
      if (reel) await client.query("commit");
      return command(query.rows[0]);
    } catch (error) {
      if (reel) await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getCommand(accountId: string, brandId: string, id: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(`select * from publish_commands where workspace_id=$1 and brand_id=$2 and id=$3`, [workspaceId, brandId, id]);
      return query.rows[0] ? command(query.rows[0]) : null;
    } finally {
      client.release();
    }
  }

  async getCommandByApproval(accountId: string, brandId: string, approvalId: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(
        `select * from publish_commands where workspace_id=$1 and brand_id=$2 and approval_id=$3 limit 1`,
        [workspaceId, brandId, approvalId],
      );
      return query.rows[0] ? command(query.rows[0]) : null;
    } finally {
      client.release();
    }
  }

  async listCommands(accountId: string, brandId: string, from?: string, to?: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(
        `select * from publish_commands
         where workspace_id=$1 and brand_id=$2 and ($3::timestamptz is null or scheduled_for >= $3) and ($4::timestamptz is null or scheduled_for <= $4)
         order by scheduled_for,id`,
        [workspaceId, brandId, from ?? null, to ?? null],
      );
      return query.rows.map(command);
    } finally {
      client.release();
    }
  }

  async resumeInstagramPublish(accountId: string, before: PublishCommand, at: string) {
    const reel = before.contentType === "reel";
    const failure = reel ? INSTAGRAM_REEL_PENDING : INSTAGRAM_CAROUSEL_PARENT_UNAVAILABLE;
    const queued = reel ? INSTAGRAM_REEL_RECOVERY_QUEUED : INSTAGRAM_CAROUSEL_RECOVERY_QUEUED;
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const workspaceId = await scope(client, accountId, before.brandId);
      const owner = await client.query(
        "select 1 from workspace_memberships where workspace_id=$1 and account_id=$2 and active and role='owner' for update",
        [workspaceId, accountId],
      );
      if (!owner.rowCount) throw new ResourceNotFoundError("Brand not found");
      await guardExternalReel(client, workspaceId, before);
      // All three previous attempts must be known to have stopped before the
      // provider publish call. Never recover an ambiguous prior final write.
      const result = await client.query(
        `update publish_commands c set status='scheduled', lifecycle_status=case when c.content_type='reel' then 'processing' else 'approved' end, next_attempt_at=$6, failure_reason=$8
        where c.workspace_id=$1 and c.brand_id=$2 and c.id=$3 and c.version_id=$4 and c.version=$5
          and c.channel='instagram' and c.content_type in ('reel','carousel') and c.content_type=$9 and c.status in ('failed','unknown')
          and c.failure_reason=$7 and c.attempt_count=3 and c.lease_owner is null and c.lease_expires_at is null
          and c.provider_publish_id is null and c.published_url is null
          and ((c.content_type='reel' and c.meta_container_id ~ '^[0-9]{1,32}$')
            or (c.content_type='carousel' and c.meta_container_id is null and c.status='failed'
              and c.approved_asset_version_id is not null and c.approved_media_fingerprint is not null))
          and not exists(select 1 from published_posts p where p.workspace_id=c.workspace_id and p.brand_id=c.brand_id and p.asset_id=c.asset_id)
          and not exists(select 1 from publish_commands other where other.brand_id=c.brand_id and other.asset_id=c.asset_id
            and other.id<>c.id and other.status in ('scheduled','dispatching','unknown','manual-required','published'))
          and exists(select 1 from channel_accounts a where a.id=c.channel_account_id and a.status='connected' and a.capabilities ? ('publish-' || c.content_type))
          and (select count(*) from publish_attempts t where t.command_id=c.id and t.version_id=c.version_id
            and t.attempt_number between 1 and 3 and t.status in ('failed','unknown') and t.failure_code=$7
            and t.external_post_id is null and t.completed_at is not null
            and ((c.content_type='reel' and t.provider_correlation_id ~ '^[0-9]{1,32}$')
              or (c.content_type='carousel' and t.status='failed' and t.provider_correlation_id is null)))=3
          and (c.content_type='carousel' or exists(select 1 from publish_attempts t where t.command_id=c.id and t.attempt_number=3 and t.provider_correlation_id=c.meta_container_id))
        returning c.*`,
        [workspaceId, before.brandId, before.id, before.versionId, before.version, at, failure, queued, before.contentType],
      );
      if (!result.rows[0]) throw new ConcurrencyConflictError("This Instagram post cannot safely resume. No new upload was sent.");
      await client.query("insert into audit_events(id,workspace_id,account_id,event_type,subject_id) values($1,$2,$3,$4,$5)",
        [randomUUID(), workspaceId, accountId, reel ? "instagram_reel.processing_resume_requested" : "instagram_carousel.prepublish_retry_requested", before.id]);
      await client.query("commit");
      return command(result.rows[0]);
    } catch (error) {
      await rollback(client);
      throw error;
    } finally { client.release(); }
  }

  async rescheduleCommand(accountId: string, before: PublishCommand, after: PublishCommand) {
    const client = await this.pool.connect();
    const reel = isInstagramVideo(before);
    try {
      if (reel) await client.query("begin");
      const workspaceId = await scope(client, accountId, before.brandId);
      if (reel) await guardExternalReel(client, workspaceId, before);
      const query = await client.query(
        `update publish_commands c set scheduled_for=$7, status='scheduled', lifecycle_status='approved',
             media_items=$8::jsonb, approved_media_fingerprint=$9, approved_asset_version_id=$10, next_attempt_at=null
           where c.workspace_id=$1 and c.brand_id=$2 and c.id=$3 and c.version_id=$4
             and c.scheduled_for=$5 and c.status=$6 and c.attempt_count=0 and c.lease_owner is null
             and c.meta_container_id is null and c.provider_publish_id is null and c.published_url is null
             and not exists (select 1 from publish_attempts t where t.command_id=c.id)
             and not exists (select 1 from published_posts p where p.workspace_id=c.workspace_id and p.brand_id=c.brand_id and p.asset_id=c.asset_id and p.version_id=c.version_id)
             and c.approved_asset_version_id is not distinct from $11 and c.approved_media_fingerprint is not distinct from $12
             and exists (select 1 from content_assets a where a.workspace_id=c.workspace_id and a.brand_id=c.brand_id and a.id=c.asset_id and a.current_version=c.version)
             and exists (select 1 from channel_accounts a where a.id=c.channel_account_id and a.status='connected' and a.capabilities ? ('publish-' || c.content_type))
           returning c.*`,
        [workspaceId, before.brandId, before.id, before.versionId, before.scheduledFor, before.status, after.scheduledFor, JSON.stringify(after.mediaItems ?? []), after.approvedMediaFingerprint ?? null, after.approvedAssetVersionId ?? null, before.approvedAssetVersionId ?? null, before.approvedMediaFingerprint ?? null],
      );
      if (!query.rows[0]) throw new ConcurrencyConflictError("Schedule changed or was already dispatched. Refresh Calendar.");
      if (reel) await client.query("commit");
      return command(query.rows[0]);
    } catch (error) {
      if (reel) await client.query("rollback").catch(() => undefined);
      throw error;
    } finally { client.release(); }
  }

  async cancelCommand(accountId: string, brandId: string, id: string, expectedScheduledFor?: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(
        `update publish_commands set status='cancelled',lease_owner=null,lease_expires_at=null
         where workspace_id=$1 and brand_id=$2 and id=$3 and status in ('scheduled','manual-required','cancelled') and ($4::timestamptz is null or scheduled_for=$4) returning *`,
        [workspaceId, brandId, id, expectedScheduledFor ?? null],
      );
      if (!query.rows[0]) throw new ConcurrencyConflictError("Publish Command is no longer cancellable");
      return command(query.rows[0]);
    } finally {
      client.release();
    }
  }

  async recordDispatch(accountId: string, commandValue: PublishCommand, attemptValue: PublishAttempt) {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      await scope(client, accountId, commandValue.brandId);
      const query = await client.query(
        `update publish_commands set status='dispatching',lifecycle_status='publishing',attempt_count=$2,last_attempt_at=$3
         where id=$1 and version_id=$4 and attempt_count=$2-1 and status in ('scheduled','failed') returning id`,
        [commandValue.id, commandValue.attemptCount, commandValue.lastAttemptAt, commandValue.versionId],
      );
      if (!query.rows[0]) throw new ConcurrencyConflictError("Publish Command is no longer dispatchable");
      await insertAttempt(client, attemptValue);
      await client.query("commit");
      return attemptValue;
    } catch (error) {
      await rollback(client);
      throw error;
    } finally {
      client.release();
    }
  }

  async getLatestAttempt(accountId: string, brandId: string, id: string) {
    const client = await this.pool.connect();
    try {
      const workspaceId = await scope(client, accountId, brandId);
      const query = await client.query(
        `select t.* from publish_attempts t join publish_commands c on c.id=t.command_id
         where c.workspace_id=$1 and c.brand_id=$2 and c.id=$3 order by t.attempt_number desc limit 1`,
        [workspaceId, brandId, id],
      );
      return query.rows[0] ? attempt(query.rows[0]) : null;
    } finally {
      client.release();
    }
  }

  async recordOutcome(accountId: string, commandValue: PublishCommand, attemptValue: PublishAttempt, post?: PublishedPost) {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      await scope(client, accountId, commandValue.brandId);
      const query = await client.query(
        `update publish_commands set status=$2,last_attempt_at=$3,lifecycle_status=$6,meta_container_id=$7,provider_publish_id=$8,failure_reason=$9,published_url=$10
         where id=$1 and version_id=$4 and status in ('dispatching','unknown') and attempt_count=$5 returning *`,
        [commandValue.id, commandValue.status, commandValue.lastAttemptAt, commandValue.versionId, commandValue.attemptCount,commandValue.lifecycleStatus??"publishing",commandValue.metaContainerId??null,commandValue.providerPublishId??null,commandValue.failureReason??null,commandValue.publishedUrl??null],
      );
      if (!query.rows[0]) throw new ConcurrencyConflictError("Publish Attempt changed");
      const attemptQuery = await client.query(
        `update publish_attempts set status=$2,completed_at=$3,external_post_id=$4,provider_correlation_id=$5,failure_code=$6
         where id=$1 and command_id=$7 and status in ('dispatching','unknown') returning id`,
        [
          attemptValue.id,
          attemptValue.status,
          attemptValue.completedAt ?? null,
          attemptValue.externalPostId ?? null,
          attemptValue.providerCorrelationId ?? null,
          attemptValue.failureCode ?? null,
          commandValue.id,
        ],
      );
      if (!attemptQuery.rows[0]) throw new ConcurrencyConflictError("Publish Attempt changed");
      if (post) {
        await client.query(
          `insert into published_posts(id,workspace_id,brand_id,campaign_id,asset_id,version_id,publish_command_id,channel,account_ref,external_post_id,published_at,published_url)
           values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [post.id, post.workspaceId, post.brandId, post.campaignId, post.assetId, post.versionId, post.publishCommandId, post.channel, post.accountRef, post.externalPostId, post.publishedAt,commandValue.publishedUrl??null],
        );
        await enqueueInstagramMetricJobs(client,post.id,post.publishedAt);
      }
      await client.query("commit");
      return command(query.rows[0]);
    } catch (error) {
      await rollback(client);
      throw error;
    } finally {
      client.release();
    }
  }

  private async byAccount(client: PoolClient, workspaceId: string, brandId: string, channelValue: string, accountRef: string) {
    const query = await client.query(
      `select * from channel_accounts where workspace_id=$1 and brand_id=$2 and channel=$3 and account_ref=$4`,
      [workspaceId, brandId, channelValue, accountRef],
    );
    return query.rows[0] ? channel(query.rows[0]) : null;
  }
}

function params(value: PublishCommand) {
  return [
    value.id,
    value.workspaceId,
    value.brandId,
    value.campaignId,
    value.assetId,
    value.versionId,
    value.version,
    value.approvalId,
    value.channelAccountId,
    value.channel,
    value.accountRef,
    value.contentType,
    JSON.stringify(value.mediaItems ?? []),
    JSON.stringify(value.options ?? {}),
    value.scheduledFor,
    value.status,
    value.attemptCount,
    value.createdAt,
    value.lastAttemptAt ?? null,
    value.approvedAssetVersionId ?? null,
    value.approvedMediaFingerprint ?? null,
    value.lifecycleStatus ?? "approved",
    value.metaContainerId ?? null,
    value.providerPublishId ?? null,
    value.failureReason ?? null,
    value.publishedUrl ?? null,
  ];
}

async function insertAttempt(client: PoolClient, value: PublishAttempt) {
  await client.query(
    `insert into publish_attempts(id,command_id,version_id,idempotency_key,attempt_number,status,started_at) values($1,$2,$3,$4,$5,$6,$7)`,
    [value.id, value.commandId, value.versionId, value.idempotencyKey, value.attemptNumber, value.status, value.startedAt],
  );
}

function channel(row: any): ChannelAccount {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
    channel: row.channel,
    accountRef: row.account_ref,
    displayName: row.display_name,
    ...(row.username ? { username: row.username } : {}),
    credentialRef: row.credential_ref,
    ...(row.auth_method ? { authMethod: row.auth_method } : {}),
    capabilities: row.capabilities,
    status: row.status,
    connectedAt: iso(row.connected_at),
  };
}

function command(row: any): PublishCommand {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
    campaignId: row.campaign_id,
    assetId: row.asset_id,
    versionId: row.version_id,
    version: row.version,
    approvalId: row.approval_id,
    channelAccountId: row.channel_account_id,
    channel: row.channel,
    accountRef: row.account_ref,
    contentType: row.content_type,
    mediaItems: Array.isArray(row.media_items) ? row.media_items : [],
    options: row.publish_options && typeof row.publish_options === "object" ? row.publish_options : {},
    scheduledFor: iso(row.scheduled_for),
    status: row.status,
    attemptCount: row.attempt_count,
    createdAt: iso(row.created_at),
    ...(row.last_attempt_at ? { lastAttemptAt: iso(row.last_attempt_at) } : {}),
    ...(row.approved_asset_version_id ? { approvedAssetVersionId: row.approved_asset_version_id } : {}),
    ...(row.approved_media_fingerprint ? { approvedMediaFingerprint: row.approved_media_fingerprint } : {}),
    ...(row.lifecycle_status ? { lifecycleStatus: row.lifecycle_status } : {}),
    ...(row.meta_container_id ? { metaContainerId: row.meta_container_id } : {}),
    ...(row.provider_publish_id ? { providerPublishId: row.provider_publish_id } : {}),
    ...(row.failure_reason ? { failureReason: row.failure_reason } : {}),
    ...(row.published_url ? { publishedUrl: row.published_url } : {}),
  };
}

function attempt(row: any): PublishAttempt {
  return {
    id: row.id,
    commandId: row.command_id,
    versionId: row.version_id,
    idempotencyKey: row.idempotency_key,
    attemptNumber: row.attempt_number,
    status: row.status,
    startedAt: iso(row.started_at),
    ...(row.completed_at ? { completedAt: iso(row.completed_at) } : {}),
    ...(row.external_post_id ? { externalPostId: row.external_post_id } : {}),
    ...(row.provider_correlation_id ? { providerCorrelationId: row.provider_correlation_id } : {}),
    ...(row.failure_code ? { failureCode: row.failure_code } : {}),
  };
}

async function scope(client: PoolClient, accountId: string, brandId: string) {
  const query = await client.query(
    `select b.workspace_id from brands b join workspace_memberships m on m.workspace_id=b.workspace_id where m.account_id=$1 and m.active=true and b.id=$2`,
    [accountId, brandId],
  );
  if (!query.rows[0]) throw new ResourceNotFoundError("Brand not found");
  return query.rows[0].workspace_id as string;
}

function iso(value: Date | string) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function rollback(client: PoolClient) {
  try {
    await client.query("rollback");
  } catch {}
}

function isInstagramVideo(value: PublishCommand) {
  return value.channel === "instagram" && (value.contentType === "reel" || value.contentType === "video");
}

async function guardExternalReel(client: PoolClient, workspaceId: string, value: PublishCommand) {
  // Serialize against linking an external Reel, which takes this same asset lock first.
  const current = await client.query(
    `select current_version from content_assets where workspace_id=$1 and brand_id=$2 and id=$3 for update`,
    [workspaceId, value.brandId, value.assetId],
  );
  if (Number(current.rows[0]?.current_version) !== value.version) throw new ConcurrencyConflictError("Content Version is stale.");
  const linked = await client.query(
    `select 1 from external_instagram_post_links where workspace_id=$1 and brand_id=$2 and asset_id=$3`,
    [workspaceId, value.brandId, value.assetId],
  );
  if (linked.rowCount) throw new ConcurrencyConflictError("This Reel is already linked to a live Instagram post.");
}
