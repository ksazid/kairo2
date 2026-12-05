import { InstagramProfessionalAdapter } from "@kairo/worker/publishing-adapters";
import { isolatedTestPostgres } from "./testing/isolated-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectChannelAccount, createPublishCommand } from "@kairo/domain/publishing";
import type { ContentApproval } from "@kairo/domain/review";
import { PgKairoRepository } from "./postgres-store";
import { PgPublishingRepository } from "./publishing-postgres-store";
import { PgPublishingExecutionStore } from "./publishing-execution-postgres-store";

const url = process.env.KAIRO_TEST_PG_ADMIN_URL;
const suite = url ? describe : describe.skip;

suite("PostgreSQL VS-15 Instagram rich publishing", () => {
  const { pool, setup, cleanup } = isolatedTestPostgres(url);
  const core = new PgKairoRepository(pool);
  const repo = new PgPublishingRepository(pool);

  beforeAll(setup, 30_000);
  beforeEach(async () => {
    await pool.query("truncate published_posts,publish_attempts,publish_commands,channel_accounts,content_approvals,content_reviews,content_versions,content_assets,campaigns,angles,claim_evidence,claims,evidence_references,research_dossiers,ideas,brand_opportunity_signals,brand_opportunities,public_signals,knowledge_source_derivations,brand_brain_field_sources,brand_brain_fields,knowledge_sources,audit_events,brands,workspace_memberships,workspaces,external_identities,accounts cascade");
  });
  afterAll(cleanup);

  it("round-trips Reel media/options and hydrates them into the authoritative worker job", async () => {
    const user = await core.resolveAccount({ provider: "test", subject: "vs15-user" });
    const made = await core.createWorkspaceWithBrand(user.id, { workspaceName: "Studio", brandName: "Kairo" });
    const w = made.workspace.id, b = made.brand.id;

    const fixtures = [
      `insert into ideas(id,workspace_id,brand_id,title,premise,source_type,status,created_at) values('i',$1,$2,'Idea','Premise','user','research-ready',now())`,
      `insert into research_dossiers(id,workspace_id,brand_id,idea_id,summary,unresolved_uncertainties,status,created_at) values('r',$1,$2,'i','Research','[]','ready',now())`,
      `insert into angles(id,workspace_id,brand_id,idea_id,title,framing,audience,objective,hook_direction,expected_value,effort,recommended_format,recommended_channel,supporting_claim_ids,status,version) values('g',$1,$2,'i','Angle','Frame','Audience','Goal','Hook','Value','low','reel','instagram','[]','selected',1)`,
      `insert into campaigns(id,workspace_id,brand_id,idea_id,research_id,angle_id,name,objective,supporting_claim_ids,status,created_at) values('c',$1,$2,'i','r','g','Campaign','Goal','[]','draft',now())`,
      `insert into content_assets(id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at) values('a',$1,$2,'c','instagram','reel','Audience','Topic','fact','Read','[]',1,'draft',now())`,
      `insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,content,supporting_claim_ids,actor,action,created_at) values('v',$1,$2,'c','a',1,'Reel caption','[]','user','manual-edit',now())`,
      `insert into content_reviews(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,status,truth,revision_cycle,requested_at,completed_at) values('q',$1,$2,'c','a','v',1,'passed','{}',0,now(),now())`,
    ];
    for (const sql of fixtures) await pool.query(sql, [w, b]);
    await pool.query(`insert into content_approvals(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,review_id,approver_account_id,destination,approved_at) values('p',$1,$2,'c','a','v',1,'q',$3,'{"channel":"instagram","accountRef":"123"}',now())`, [w, b, user.id]);

    const channel = await repo.saveChannelAccount(user.id, connectChannelAccount({
      id: "ca", workspaceId: w, brandId: b, channel: "instagram", accountRef: "123", displayName: "Kairo IG",
      credentialRef: "vault://ig", capabilities: ["publish-reel"], connectedAt: "2026-08-15T02:00:00Z",
    }));
    const approval: ContentApproval = { id: "p", workspaceId: w, brandId: b, campaignId: "c", assetId: "a", versionId: "v", version: 1, reviewId: "q", approverAccountId: user.id, destination: { channel: "instagram", accountRef: "123" }, approvedAt: "2026-08-15T02:00:00Z" };
    const command = createPublishCommand({
      id: "cmd", approval, currentVersionId: "v", channelAccount: channel, contentType: "reel",
      mediaItems: [{ kind: "video", url: "https://cdn.example.com/reel.mp4" }],
      options: { instagram: { shareToFeed: true } },
      scheduledFor: "2026-08-15T03:00:00Z", createdAt: "2026-08-15T02:00:00Z",
    });

    await repo.saveCommand(user.id, command);
    expect(await repo.getCommand(user.id, b, "cmd")).toMatchObject({
      contentType: "reel",
      mediaItems: [{ kind: "video", url: "https://cdn.example.com/reel.mp4" }],
      options: { instagram: { shareToFeed: true } },
    });

    const pending = (await repo.getCommand(user.id, b, "cmd"))!;
    const to = "2026-08-15T04:30:00.000Z";
    const moved = await repo.rescheduleCommand(user.id, pending, {...pending, scheduledFor:to});
    expect(moved).toMatchObject({ id:"cmd", scheduledFor:to, status:"scheduled", approvalId:pending.approvalId });
    await expect(repo.cancelCommand(user.id,b,"cmd",pending.scheduledFor)).rejects.toThrow("no longer cancellable");
    const executor = new PgPublishingExecutionStore(pool);
    expect(await executor.claimNext("2026-08-15T03:00:00Z", "worker-vs15", 60)).toBeNull();
    const cancelled = await repo.cancelCommand(user.id,b,"cmd",to);
    expect(cancelled.status).toBe("cancelled");
    expect(await executor.claimNext("2026-08-15T04:30:00Z", "worker-vs15", 60)).toBeNull();
    await expect(repo.rescheduleCommand(user.id, moved, {...moved, scheduledFor:"2026-08-15T05:30:00Z"})).rejects.toThrow("Schedule changed");
    const other = await core.resolveAccount({ provider:"test", subject:"vs15-unrelated" });
    await expect(repo.rescheduleCommand(other.id, cancelled, {...cancelled, scheduledFor:"2026-08-15T05:30:00Z"})).rejects.toThrow("Brand not found");
    await pool.query(`insert into external_instagram_post_links(asset_id,workspace_id,brand_id,campaign_id,version_id,channel_account_id,shortcode,published_url,linked_by_account_id)
                      values ('a',$1,$2,'c','v','ca','AlreadyLive','https://www.instagram.com/reel/AlreadyLive/',$3)`,[w,b,user.id]);
    await expect(repo.rescheduleCommand(user.id, cancelled, {...cancelled, scheduledFor:"2026-08-15T05:30:00Z"})).rejects.toThrow("already linked");
    await pool.query("delete from external_instagram_post_links where asset_id='a'");
    await repo.rescheduleCommand(user.id, cancelled, {...cancelled, scheduledFor:"2026-08-15T05:30:00Z"});
    expect(await repo.listCommands(user.id,b)).toHaveLength(1);
    const job = await executor.claimNext("2026-08-15T05:30:00Z", "worker-vs15", 60);
    expect(job).toMatchObject({
      commandId: "cmd",
      content: "Reel caption",
      credentialRef: "vault://ig",
      contentType: "reel",
      mediaItems: [{ kind: "video", url: "https://cdn.example.com/reel.mp4" }],
      options: { instagram: { shareToFeed: true } },
    });
    expect(JSON.stringify(job)).not.toContain("secret-token");
    // Run across distinct leases and store instances, keeping the same upload.
    const beginning = Date.parse("2026-08-15T05:30:00Z");
    let active = job!;
    const offsets = [0, 120, 300, 480];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect(active).toMatchObject({ commandId: "cmd", versionId: "v", attemptNumber: attempt });
      if (attempt > 1) expect(active.reelProcessingContainerId).toBe("345");
      const at = new Date(beginning + offsets[attempt - 1]! * 1000).toISOString();
      await executor.settle(active, { status: "failed", failureCode: "provider-media-processing-pending", providerCorrelationId: "345", retryable: true }, at);
      const persisted = await repo.getCommand(user.id, b, "cmd");
      expect(persisted).toMatchObject({ status: attempt === 3 ? "unknown" : "scheduled", lifecycleStatus: "processing", metaContainerId: "345" });
      expect(await new PgPublishingExecutionStore(pool).claimNext(
        new Date(beginning + offsets[attempt]! * 1000 - 1).toISOString(), "early-worker", 60,
      )).toBeNull();
      const next = await new PgPublishingExecutionStore(pool).claimNext(
        new Date(beginning + offsets[attempt]! * 1000).toISOString(), "next-worker", 60,
      );
      if (attempt === 3) expect(next).toBeNull();
      else active = next!;
    }
    const count = await pool.query("select count(*)::int as count from published_posts where publish_command_id='cmd'");
    expect(count.rows[0].count).toBe(0);
    let beforeRecovery = (await repo.getCommand(user.id, b, "cmd"))!;
    const resumeAt = "2026-08-15T05:42:00.000Z";
    await pool.query("insert into workspace_memberships(workspace_id,account_id,role,active) values($1,$2,'member',true)", [w, other.id]);
    await expect(repo.resumeInstagramPublish(other.id, beforeRecovery, resumeAt)).rejects.toThrow("Brand not found");
    await pool.query("update publish_attempts set failure_code='instagram-reel-publish-unconfirmed' where command_id='cmd' and attempt_number=2");
    await expect(repo.resumeInstagramPublish(user.id, beforeRecovery, resumeAt)).rejects.toThrow("cannot safely resume");
    await pool.query("update publish_attempts set failure_code='provider-media-processing-pending' where command_id='cmd' and attempt_number=2");
    const competing = await Promise.allSettled([repo.resumeInstagramPublish(user.id, beforeRecovery, resumeAt), repo.resumeInstagramPublish(user.id, beforeRecovery, resumeAt)]);
    expect(competing.filter(x => x.status === "fulfilled")).toHaveLength(1);
    expect(competing.filter(x => x.status === "rejected")).toHaveLength(1);
    const recovery = await new PgPublishingExecutionStore(pool).claimNext(resumeAt, "recovery-worker", 60);
    expect(recovery).toMatchObject({ commandId: "cmd", versionId: "v", attemptNumber: 4, reelProcessingContainerId: "345" });
    const calls: string[] = [];
    const adapter = new InstagramProfessionalAdapter({ async resolve() { return "test-only"; } }, "v24.0", async (input, init) => {
      const url = String(input); calls.push(url);
      if (url.endsWith("/345?fields=status_code%2Cstatus")) return Response.json({ status_code: "FINISHED" });
      if (url.endsWith("/123/media_publish")) {
        expect(JSON.parse(String(init?.body))).toEqual({ creation_id: "345" });
        return Response.json({ id: "12345" });
      }
      if (url.endsWith("/12345?fields=permalink")) return Response.json({ permalink: "https://www.instagram.com/reel/FixtureOnly/" });
      throw new Error("The recovery cannot create another upload");
    });
    const result = await adapter.publish(recovery!);
    expect(result).toMatchObject({ status: "published", externalPostId: "12345" });
    await executor.settle(recovery!, result, "2026-08-15T05:42:01.000Z");
    expect(await repo.getCommand(user.id, b, "cmd")).toMatchObject({ status: "published", attemptCount: 4, publishedUrl: "https://www.instagram.com/reel/FixtureOnly/" });
    expect(calls).toHaveLength(3);
    expect(await executor.claimNext("2026-08-15T06:00:00Z", "after-worker", 60)).toBeNull();
    beforeRecovery = (await repo.getCommand(user.id, b, "cmd"))!;
    await expect(repo.resumeInstagramPublish(user.id, beforeRecovery, resumeAt)).rejects.toThrow("cannot safely resume");
    expect((await pool.query("select count(*)::int as count from audit_events where event_type='instagram_reel.processing_resume_requested'")).rows[0].count).toBe(1);


  });
});
