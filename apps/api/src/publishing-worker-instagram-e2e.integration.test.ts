import { isolatedTestPostgres } from "./testing/isolated-postgres";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { PgApprovedMediaDelivery } from "./approved-media-delivery-postgres";
import { CarouselRenderService } from "./carousel-render-service";
import { PrivateCarouselImportService } from "./carousel-import-service";
import { readPinnedCarouselManifest } from "./carousel-import-manifest";
import { carouselImportProjectSha256, PgCarouselStudioStore } from "./carousel-studio-postgres";
import { ApprovedMediaPublishingWorker } from "@kairo/worker/publishing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { connectChannelAccount, createVerifiedPublishCommand } from "@kairo/domain/publishing";
import type { ContentApproval } from "@kairo/domain/review";
import { DeterministicPublishingWorker, PublishingJobRunner } from "@kairo/worker/publishing";
import { InstagramMetricCollector } from "@kairo/worker/instagram-insights";
import { PerformanceCollectionWorker } from "@kairo/worker/performance";
import { InstagramMetricCollectionRunner, PgMetricCollectionJobStore } from "./instagram-metric-runner";
import { InstagramProfessionalAdapter } from "@kairo/worker/publishing-adapters";
import { PgEncryptedChannelCredentialVault } from "./instagram-connection-postgres";
import { PgKairoRepository } from "./postgres-store";
import { PgPublishingExecutionStore } from "./publishing-execution-postgres-store";
import { PgPublishingRepository } from "./publishing-postgres-store";
import { PgCampaignRepository } from "./campaign-postgres-store";
import { PgReviewRepository } from "./review-postgres-store";
import { PublishingService } from "@kairo/domain/publishing-service";
import { ReviewService } from "@kairo/domain/review-service";
import { PgResearchRepository } from "./research-postgres-store";
import { independentInstagramPilotFromEnv } from "./independent-instagram-runtime";
import { independentInstagramContextDigest } from "./independent-instagram-review";
import { independentInstagramReviewFingerprint } from "./independent-instagram-review-binding";


type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const url = process.env.KAIRO_TEST_PG_ADMIN_URL;
const suite = url ? describe : describe.skip;
const encryptionKey = Buffer.alloc(32, 7).toString("base64");
const scheduledAt = "2026-08-17T04:00:00.000Z";

suite("VS-63 Instagram publishing worker end-to-end", () => {
  const { pool, setup, cleanup } = isolatedTestPostgres(url);
  const core = new PgKairoRepository(pool);
  const repo = new PgPublishingRepository(pool);

  beforeAll(setup, 30_000);
  beforeEach(async () => {
    await pool.query("truncate metric_collection_jobs,channel_oauth_candidates,channel_oauth_intents,channel_credentials,published_posts,publish_attempts,publish_commands,channel_accounts,content_approvals,content_reviews,content_versions,content_assets,campaigns,angles,claim_evidence,claims,evidence_references,research_dossiers,ideas,brand_opportunity_signals,brand_opportunities,public_signals,knowledge_source_derivations,brand_brain_field_sources,brand_brain_fields,knowledge_sources,audit_events,brands,workspace_memberships,workspaces,external_identities,accounts cascade");
  });

  afterAll(cleanup);

  it.each(["native rendering", "reviewed original JPEG import"])("publishes once through Meta and records a receipt after %s", async (mode) => {
    const calls: Array<{ url: string; authorization: string | null; body: Record<string, unknown> }> = [];
    let child = 0;
    const fetchImpl: FetchLike = async (input, init) => {
      const requestUrl = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      calls.push({ url: requestUrl, authorization: new Headers(init?.headers).get("authorization"), body });
      if (requestUrl.endsWith("/parent-1?fields=status_code")) return jsonResponse({ status_code: "FINISHED" });
      if (requestUrl.endsWith("/media_publish")) return jsonResponse({ id: "ig-post-1" });
      if (requestUrl.endsWith("/ig-post-1?fields=permalink")) return jsonResponse({ permalink: "https://www.instagram.com/p/kairo-e2e/" });
      if (body.is_carousel_item === true) return jsonResponse({ id: `child-${++child}` });
      if (body.media_type === "CAROUSEL") return jsonResponse({ id: "parent-1" });
      throw new Error(`Unexpected Meta request: ${requestUrl}`);
    };

    const seeded = await seedCarousel(fetchImpl,false,undefined,mode==="reviewed original JPEG import");
    expect(await seeded.runner.runOnce()).toBe(true);
    expect(await seeded.runner.runOnce()).toBe(false);

    expect(calls).toHaveLength(6);
    expect(calls.every(call => call.authorization === "Bearer test-page-token")).toBe(true);
    for (const [i, slide] of seeded.slides.entries()) {
      const expected = `https://cdn.example.com/${slide.objectKey}?expires=900`;
      expect(calls[i]?.body).toEqual({ image_url: expected, is_carousel_item: true });
      const stored = seeded.objects.get(slide.objectKey)!;
      expect(stored.type).toBe("image/jpeg");
      expect(await sharp(stored.bytes).metadata()).toMatchObject({ format: "jpeg", width: 1080, height: 1350 });
      expect(createHash("sha256").update(stored.bytes).digest("hex")).toBe(slide.sha256);
    }
    expect(calls[2]?.body).toEqual({ media_type: "CAROUSEL", children: "child-1,child-2", caption: "Carousel caption" });
    expect(calls[4]?.body).toEqual({ creation_id: "parent-1" });
    expect(calls[5]).toMatchObject({ url: "https://graph.facebook.com/v24.0/ig-post-1?fields=permalink", body: {} });

    const credential = await pool.query<{ ciphertext: string }>("select ciphertext from channel_credentials where credential_ref=$1", [seeded.credentialRef]);
    expect(credential.rows[0]?.ciphertext).toBeTruthy();
    expect(credential.rows[0]?.ciphertext).not.toContain("test-page-token");

    const command = await pool.query("select status,lifecycle_status,provider_publish_id,meta_container_id,published_url,attempt_count,lease_owner,lease_expires_at from publish_commands where id=$1",[seeded.commandId]);
    expect(command.rows[0]).toMatchObject({ status: "published", lifecycle_status: "published", provider_publish_id: "ig-post-1", meta_container_id: "parent-1", published_url: "https://www.instagram.com/p/kairo-e2e/", attempt_count: 1, lease_owner: null, lease_expires_at: null });

    const attempt = await pool.query("select status,external_post_id,provider_correlation_id,failure_code from publish_attempts where command_id=$1",[seeded.commandId]);
    expect(attempt.rows[0]).toMatchObject({ status: "published", external_post_id: "ig-post-1", provider_correlation_id: "parent-1", failure_code: null });

    const published = await pool.query("select channel,account_ref,external_post_id,published_url from published_posts where publish_command_id=$1",[seeded.commandId]);
    expect(published.rows).toEqual([{ channel: "instagram", account_ref: "123456", external_post_id: "ig-post-1", published_url: "https://www.instagram.com/p/kairo-e2e/" }]);
  });

  it("reads only the approved and rendered card text for the current carousel content version", async () => {
    const seeded = await seedCarousel(async () => { throw new Error("No provider requests during review"); });
    const reviews = new PgReviewRepository(pool);
    const visible = await reviews.getApprovedCarouselReviewCopy(seeded.userId, seeded.brandId, "c", "a", "v");
    expect(visible).toEqual({
      coverHook: "Choose with evidence", cta: "Save this", slides: [
        { headline: "Compare practical tradeoffs", body: "Check both options before deciding." },
        { headline: "Your next step", body: "Save this comparison for later." },
      ],
    });
    expect(await reviews.getApprovedCarouselReviewCopy(seeded.userId, seeded.brandId, "c", "a", "other-version")).toBeNull();
    expect(await reviews.getApprovedCarouselReviewCopy(seeded.userId, seeded.brandId, "wrong-campaign", "a", "v")).toBeNull();
    const other = await core.resolveAccount({ provider: "test", subject: "review-unrelated" });
    await expect(reviews.getApprovedCarouselReviewCopy(other.id, seeded.brandId, "c", "a", "v")).rejects.toThrow("Brand not found");
  });

  it("schedules the VS-62 transient retry hint and creates no published record when Meta returns HTTP 500", async () => {
    let calls = 0;
    const fetchImpl: FetchLike = async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: "temporary" }), { status: 500, headers: { "content-type": "application/json" } });
    };

    const seeded = await seedCarousel(fetchImpl);
    expect(await seeded.runner.runOnce()).toBe(true);
    expect(await seeded.runner.runOnce()).toBe(false);
    expect(calls).toBe(1);

    const command = await pool.query("select status,attempt_count,next_attempt_at,lease_owner from publish_commands where id='cmd'");
    expect(command.rows[0]?.status).toBe("scheduled");
    expect(command.rows[0]?.attempt_count).toBe(1);
    const retryDelayMs = new Date(command.rows[0]?.next_attempt_at).getTime() - Date.parse(scheduledAt);
    expect(retryDelayMs).toBe(30_000);
    expect(command.rows[0]?.lease_owner).toBeNull();

    const attempt = await pool.query("select status,failure_code,external_post_id from publish_attempts where command_id='cmd'");
    expect(attempt.rows[0]).toMatchObject({ status: "failed", failure_code: "instagram-carousel-child-http-500", external_post_id: null });
    expect((await pool.query("select count(*)::int count from published_posts where publish_command_id='cmd'")).rows[0]?.count).toBe(0);
  });

  it.each([
    { label: "missing Insights scope on shared token", code: 10, separate: false, rotated: false, status: "connected" },
    { label: "rejected analytics-only token", code: 190, separate: true, rotated: false, status: "connected" },
    { label: "rejected shared token", code: 190, separate: false, rotated: false, status: "reconnect-required" },
    { label: "stale rejection after reconnect", code: 190, separate: false, rotated: true, status: "connected" },
  ])("keeps analytics settlement isolated: $label", async ({ code, separate, rotated, status }) => {
    const seeded = await seedCarousel(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/parent?fields=status_code")) return jsonResponse({ status_code: "FINISHED" });
      if (url.endsWith("/media_publish")) return jsonResponse({ id: "ig-post-1" });
      if (url.includes("?fields=permalink")) return jsonResponse({ permalink: "https://www.instagram.com/p/kairo-e2e/" });
      const body = JSON.parse(String(init?.body));
      return jsonResponse({ id: body.is_carousel_item ? "child-" + body.image_url.split("/").pop() : "parent" });
    });
    const row = (await pool.query("select workspace_id, brand_id from channel_accounts where id='ca'")).rows[0];
    const vault = new PgEncryptedChannelCredentialVault(pool, encryptionKey);
    const insightsRef = separate ? "meta-instagram:insights:vs63-e2e" : seeded.credentialRef;
    if (separate) await vault.store(row.workspace_id, row.brand_id, insightsRef, "insights-token");
    await pool.query("update channel_accounts set insights_credential_ref=$1 where id='ca'", [insightsRef]);
    expect(await seeded.runner.runOnce()).toBe(true);
    const replacement = "meta-instagram-login:replacement";
    if (rotated) await vault.store(row.workspace_id, row.brand_id, replacement, "renewed-token");
    const collector = new InstagramMetricCollector(vault, "v24.0", async (_input, req) => {
      expect(new Headers(req?.headers).get("authorization")).toBe(separate ? "Bearer insights-token" : "Bearer test-page-token");
      if (rotated) await pool.query("update channel_accounts set credential_ref=$1,insights_credential_ref=$1 where id='ca'", [replacement]);
      return new Response(JSON.stringify({ error: { code } }), { status: 400 });
    });
    const metrics = new InstagramMetricCollectionRunner(
      new PgMetricCollectionJobStore(pool),
      new PerformanceCollectionWorker([collector]),
      "worker-insights-e2e",
      90,
      () => new Date("2026-08-17T05:10:00.000Z"),
    );
    expect(await metrics.runOnce()).toBe(true);
    expect((await pool.query("select status,unavailable_reason from metric_collection_jobs where collection_window='1h'")).rows)
      .toEqual([{ status: "unavailable", unavailable_reason: "permission-required" }]);
    expect((await pool.query("select status,credential_ref from channel_accounts where id='ca'")).rows)
      .toEqual([{ status, credential_ref: rotated ? replacement : seeded.credentialRef }]);
    expect((await pool.query("select count(*)::int as count from published_posts")).rows[0].count).toBe(1);
  });

  it("blocks an already-approved legacy PNG before making any Meta request", async () => {
    const seeded = await seedCarousel(async () => { throw new Error("Meta must not be called"); }, true);
    expect(await seeded.runner.runOnce()).toBe(true);
    expect(await seeded.runner.runOnce()).toBe(false);
    expect((await pool.query("select status,failure_reason from publish_commands where id='cmd'")).rows[0])
      .toEqual({ status: "failed", failure_reason: "carousel-jpeg-rerender-required" });
  });

  it("persists an ambiguous final write as unknown and never reclaims it", async () => {
    let writes = 0;
    const seeded = await seedCarousel(async (input, init) => {
      const url = String(input);
      if (url.endsWith("?fields=status_code")) return jsonResponse({ status_code: "FINISHED" });
      if (url.endsWith("/media_publish")) { writes++; throw new Error("lost response"); }
      const body = JSON.parse(String(init?.body));
      return jsonResponse({ id: body.is_carousel_item ? "child-" + body.image_url.split("/").pop() : "parent" });
    });
    expect(await seeded.runner.runOnce()).toBe(true);
    expect(await seeded.runner.runOnce()).toBe(false);
    expect(writes).toBe(1);
    expect((await pool.query("select status,failure_reason from publish_commands where id='cmd'")).rows[0])
      .toEqual({ status: "unknown", failure_reason: "instagram-carousel-publish-unconfirmed" });
  });

  it("recovers one carousel with the same rendered approval only after three pre-publish timeouts", async () => {
    let now = new Date(scheduledAt);
    let creates = 0, parentCalls = 0, finalWrites = 0;
    const seeded = await seedCarousel(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/parent?fields=status_code")) return jsonResponse({ status_code: "FINISHED" });
      if (url.endsWith("/media_publish")) {
        finalWrites += 1;
        expect(JSON.parse(String(init?.body))).toEqual({ creation_id: "parent" });
        return jsonResponse({ id: "approved-carousel" });
      }
      if (url.endsWith("/approved-carousel?fields=permalink")) return jsonResponse({ permalink: "https://www.instagram.com/p/ApprovedFixture/" });
      const body = JSON.parse(String(init?.body));
      if (body.is_carousel_item) return jsonResponse({ id: "child-" + ++creates });
      if (body.media_type === "CAROUSEL") {
        parentCalls += 1;
        if (parentCalls < 4) throw new DOMException("deadline reached", "TimeoutError");
        return jsonResponse({ id: "parent" });
      }
      throw new Error("unexpected provider call");
    }, false, () => now);
    for (let n=0; n<3; n+=1) {
      expect(await seeded.runner.runOnce()).toBe(true);
      now = new Date(now.getTime()+61_000);
    }
    const before = (await repo.getCommand(seeded.userId, seeded.brandId, "cmd"))!;
    expect(before).toMatchObject({ status: "failed", failureReason: "instagram-carousel-parent-unavailable", attemptCount: 3 });
    expect(finalWrites).toBe(0);
    await pool.query("update publish_attempts set failure_code='instagram-carousel-publish-unconfirmed' where command_id='cmd' and attempt_number=2");
    await expect(repo.resumeInstagramPublish(seeded.userId, before, now.toISOString())).rejects.toThrow("cannot safely resume");
    await pool.query("update publish_attempts set failure_code='instagram-carousel-parent-unavailable' where command_id='cmd' and attempt_number=2");
    const q = await repo.resumeInstagramPublish(seeded.userId, before, now.toISOString());
    expect(q).toMatchObject({ id: before.id, approvedAssetVersionId: before.approvedAssetVersionId, approvedMediaFingerprint: before.approvedMediaFingerprint, attemptCount: 3, status: "scheduled" });
    expect(await seeded.runner.runOnce()).toBe(true);
    expect(await seeded.runner.runOnce()).toBe(false);
    expect(finalWrites).toBe(1);
    expect(await repo.getCommand(seeded.userId, seeded.brandId, "cmd")).toMatchObject({
      status: "published", attemptCount: 4, publishedUrl: "https://www.instagram.com/p/ApprovedFixture/",
    });
  });

  it.each([["image", false], ["reel", false], ["image", true], ["reel", true]] as const)(
    "delivers a private Instagram %s through migrated Postgres (scoped independent review: %s)", async (format, reviewed) => {
    const seeded = await seedCarousel(async () => { throw new Error("Old fixture must not publish"); });
    const { userId, brandId } = seeded;
    await repo.cancelCommand(userId, brandId, "cmd");
    const channel = (await pool.query("select workspace_id from channel_accounts where id='ca'")).rows[0];
    const ws = channel.workspace_id;
    const kind = format === "image" ? "image" : "video";
    const mime = format === "image" ? "image/jpeg" : "video/mp4";
    const objectKey = `workspaces/${ws}/brands/${brandId}/media/scheduled/original`;
    await pool.query("update channel_accounts set capabilities=$1::jsonb where id='ca'", [JSON.stringify([`publish-${format}`])]);
    await pool.query(`insert into content_asset_libraries(id,workspace_id,brand_id,name,provider,status,created_at,updated_at)
      values('lib',$1,$2,'Private media','manual','connected',now(),now())`, [ws, brandId]);
    await pool.query(`insert into content_library_assets(id,workspace_id,brand_id,library_id,external_id,name,kind,mime_type,indexed_at)
      values('lib-item',$1,$2,'lib','item','Upload',$3,$4,now())`, [ws, brandId, kind, mime]);
    await pool.query(`insert into media_assets(id,account_id,workspace_id,brand_id,object_key,original_filename,kind,mime_type,
      size_bytes,status,library_asset_id,created_at,updated_at)
      values('private-media',$3,$1,$2,$4,'media',$5,$6,123,'ready','lib-item',now(),now())`, [ws, brandId, userId, objectKey, kind, mime]);
    await pool.query(`insert into content_assets(id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at)
      values('private-asset',$1,$2,'c','instagram',$3,'Audience','Topic','fact','Read','[]',1,'draft',now())`, [ws, brandId, format]);
    await pool.query(`insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,content,supporting_claim_ids,library_asset_refs,actor,action,created_at)
      values('private-version',$1,$2,'c','private-asset',1,'Locked caption','[]',$3::jsonb,'user','manual-edit',now())`, [ws, brandId, JSON.stringify([{ libraryAssetId: "lib-item", kind, name: "Upload" }])]);
    if (reviewed) {
      const now = () => new Date("2026-08-17T03:00:00.000Z");
      const content = "Locked caption";
      const bytes = Buffer.from("isolated media fixture");
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const scope = { accountId: userId, workspaceId: ws, brandId, campaignId: "c", assetId: "private-asset" };
      const binding = { versionId: "private-version", channelAccountId: "ca", accountRef: "123456", libraryAssetId: "lib-item",
        format, caption: content, sha256, sizeBytes: bytes.length };
      const criticDraft = { workspaceId: ws, brandId, versionId: binding.versionId, brandContextVersion: "brand:current",
        content, supportingClaims: [], presentation: { channel: "instagram" as const, format, audience: "Audience" } };
      const fingerprint = independentInstagramReviewFingerprint({ ...scope, versionId: binding.versionId,
        brandContextVersion: criticDraft.brandContextVersion, caption: content, format,
        media: { immutableVersionId: "lib-item:" + sha256, kind, sha256 },
        reviewContextSha256: independentInstagramContextDigest(criticDraft) });
      const receipt = JSON.stringify({ method: "independent-editorial-review", fingerprint, reviewedAt: "2026-08-17T02:55:00.000Z",
        expiresAt: "2026-08-17T04:00:00.000Z",
        criteria: ["evidence", "brand-fit", "clarity", "visual-media", "format-fit"].map(key => ({ key, verdict: "pass", note: "Fixture observation" })) });
      const config = { endpoint: "https://objects.example.test", bucket: "fixtures", region: "auto",
        accessKeyId: "fixture", secretAccessKey: "fixture", provider: "s3-private" };
      const fetchObject = vi.fn<typeof fetch>(async (url, init) => {
        expect(String(url)).toContain(sha256);
        expect(new Headers(init?.headers).get("cookie")).toBeNull();
        return new Response(bytes, { headers: { "content-type": mime } });
      });
      const campaigns = new PgCampaignRepository(pool), reviews = new PgReviewRepository(pool);
      const raw = JSON.stringify({ scope, binding, reviewReceipt: receipt,
        reviewReceiptPin: createHash("sha256").update(receipt).digest("hex") });
      const runtimeEnv = { KAIRO_INDEPENDENT_IG_REGISTRATION: raw,
        KAIRO_INDEPENDENT_IG_REGISTRATION_SHA256: createHash("sha256").update(raw).digest("hex") };
      expect(independentInstagramPilotFromEnv({}, pool, null)).toBeUndefined();
      expect(() => independentInstagramPilotFromEnv(runtimeEnv, pool, null)).toThrow("requires configured private storage");
      const pilot = independentInstagramPilotFromEnv(runtimeEnv, pool, config, { now, fetch: fetchObject })!;
      const publisherPilot = independentInstagramPilotFromEnv(runtimeEnv, pool, config, { now, fetch: fetchObject })!;
      const otherReceipt = receipt.replace("Fixture observation", "Different fixture observation");
      const otherRaw = JSON.stringify({ scope, binding, reviewReceipt: otherReceipt,
        reviewReceiptPin: createHash("sha256").update(otherReceipt).digest("hex") });
      const mismatchedPublisher = independentInstagramPilotFromEnv({
        KAIRO_INDEPENDENT_IG_REGISTRATION: otherRaw,
        KAIRO_INDEPENDENT_IG_REGISTRATION_SHA256: createHash("sha256").update(otherRaw).digest("hex"),
      }, pool, config, { now, fetch: fetchObject })!;

      const fallback = vi.fn(async () => { throw new Error("No model allowed for reviewed fixture"); });
      const review = new ReviewService(campaigns, new PgResearchRepository(pool), reviews, { evaluate: fallback }, now, pilot.review);
      expect((await review.review(userId, brandId, "c", scope.assetId,
        { expectedVersion: 1, brandContextVersion: "brand:current", revisionCycle: 0 })).status).toBe("passed");
      expect((await pool.query("select id from content_approvals where asset_id=$1", [scope.assetId])).rows).toHaveLength(0);
      await review.approve(userId, brandId, "c", scope.assetId, { expectedVersion: 1, destination: { channel: "instagram", accountRef: "123456" } });
      for (const [key, value] of Object.entries({ OBJECT_STORAGE_ENDPOINT: config.endpoint, OBJECT_STORAGE_REGION: config.region,
        OBJECT_STORAGE_BUCKET: config.bucket, OBJECT_STORAGE_ACCESS_KEY_ID: config.accessKeyId,
        OBJECT_STORAGE_SECRET_ACCESS_KEY: config.secretAccessKey, OBJECT_STORAGE_PROVIDER: config.provider })) vi.stubEnv(key, value);
      try {
        const pub = new PublishingService(core, campaigns, reviews, repo, now, true, pilot.enqueue);
        const request = { channelAccountId: "ca", contentType: format, expectedVersion: 1 };
        const first = await pub.schedule(userId, brandId, "c", scope.assetId, request);
        expect((await pub.schedule(userId, brandId, "c", scope.assetId, request)).id).toBe(first.id);
        const signer = { sign: vi.fn(async () => { throw new Error("Mutable original may not be signed"); }) };
        const delivery = new PgApprovedMediaDelivery(pool, signer, 900, now, "s3-private", publisherPilot.delivery);
        let sent = 0;
        const adapter = new InstagramProfessionalAdapter(new PgEncryptedChannelCredentialVault(pool, encryptionKey), "v24.0", async (input, init) => {
          const url = new URL(String(input));
          if (url.pathname.endsWith("/media_publish")) { sent++; return jsonResponse({ id: "987654" }); }
          if (url.searchParams.get("fields") === "permalink") return jsonResponse({ permalink: "https://www.instagram.com/p/ReviewedFixture/" });
          if (url.searchParams.get("fields") === "status_code,status") return jsonResponse({ status_code: "FINISHED" });
          const body = JSON.parse(String(init?.body));
          const mediaUrl = body[format === "image" ? "image_url" : "video_url"];
          expect(body.caption).toBe(content);
          const withoutKairoSession = await fetchObject(mediaUrl);
          expect(Buffer.from(await withoutKairoSession.arrayBuffer()).equals(bytes)).toBe(true);
          return jsonResponse({ id: "456789" });
        });
        const publishing = new DeterministicPublishingWorker([adapter]);
        const withRegistration = new ApprovedMediaPublishingWorker(publishing, delivery, now);
        const withoutRegistration = new ApprovedMediaPublishingWorker(publishing, new PgApprovedMediaDelivery(pool, signer, 900, now, "s3-private"), now);
        const withWrongRegistration = new ApprovedMediaPublishingWorker(publishing,
          new PgApprovedMediaDelivery(pool, signer, 900, now, "s3-private", mismatchedPublisher.delivery), now);
        const runner = new PublishingJobRunner(new PgPublishingExecutionStore(pool, { channels: ["instagram"] }), {
          execute: async job => {
            expect(await withoutRegistration.execute(job)).toMatchObject({ status: "failed", failureCode: "approved-media-unavailable" });
            expect(await withWrongRegistration.execute(job)).toMatchObject({ status: "failed", failureCode: "approved-media-unavailable" });
            expect(sent).toBe(0);
            expect(signer.sign).not.toHaveBeenCalled();
            return withRegistration.execute(job);
          },
        }, "scoped-review", 60, now);
        expect(await runner.runOnce()).toBe(true);
        expect(await runner.runOnce()).toBe(false);
        expect(sent).toBe(1);
        expect(fallback).not.toHaveBeenCalled();
        expect(signer.sign).not.toHaveBeenCalled();
        expect(await repo.getCommand(userId, brandId, first.id)).toMatchObject({
          status: "published", attemptCount: 1, providerPublishId: "987654", publishedUrl: "https://www.instagram.com/p/ReviewedFixture/",
        });
      } finally { vi.unstubAllEnvs(); }
      return;
    }
    await pool.query(`insert into content_reviews(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,status,truth,revision_cycle,requested_at,completed_at)
      values('private-review',$1,$2,'c','private-asset','private-version',1,'passed','{}',0,now(),now())`, [ws, brandId]);
    await pool.query(`insert into content_approvals(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,review_id,approver_account_id,destination,approved_at)
      values('private-approval',$1,$2,'c','private-asset','private-version',1,'private-review',$3,'{"channel":"instagram","accountRef":"123456"}',now())`, [ws, brandId, userId]);

    const env = { OBJECT_STORAGE_ENDPOINT: "https://storage.example.test", OBJECT_STORAGE_REGION: "us-east-1",
      OBJECT_STORAGE_BUCKET: "fixtures", OBJECT_STORAGE_ACCESS_KEY_ID: "fixture", OBJECT_STORAGE_SECRET_ACCESS_KEY: "fixture", OBJECT_STORAGE_PROVIDER: "s3-private" };
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    try {
      let now = new Date("2026-08-17T03:00:00.000Z");
      const clock = () => now;
      const service = new PublishingService(core, new PgCampaignRepository(pool), new PgReviewRepository(pool), repo, clock, true);
      const tomorrow = "2026-08-18T03:00:00.000Z", secondSlot = "2026-08-19T03:00:00.000Z", finalSlot = "2026-08-20T03:00:00.000Z";
      const request = { channelAccountId: "ca", contentType: format, scheduledFor: tomorrow, expectedVersion: 1 };
      const command = await service.schedule(userId, brandId, "c", "private-asset", request);
      expect(command).toMatchObject({ status: "scheduled", approvedAssetVersionId: "private-media", mediaItems: [] });
      expect(command.approvedMediaFingerprint).toMatch(/^[a-f0-9]{64}$/);
      expect((await service.schedule(userId, brandId, "c", "private-asset", request)).id).toBe(command.id);
      const move = { scheduledFor: secondSlot, expectedScheduledFor: tomorrow, expectedStatus: "scheduled" as const };
      await pool.query("update media_assets set object_key=$1 where id='private-media'", [objectKey + "-replaced"]);
      await expect(service.reschedule(userId, brandId, command.id, move)).rejects.toThrow("The original media does not match");
      await pool.query("update media_assets set object_key=$1 where id='private-media'", [objectKey]);
      const moved = await service.reschedule(userId, brandId, command.id, move);
      expect(moved).toMatchObject({ id: command.id, scheduledFor: secondSlot, approvedMediaFingerprint: command.approvedMediaFingerprint, mediaItems: [] });

      const signer = { sign: vi.fn(async () => "https://storage.example.test/signed-original") };
      const port = new PgApprovedMediaDelivery(pool, signer, 900, clock, "s3-private");
      const premature = await port.deliver({ commandId: command.id, approvedAssetVersionId: "private-media",
        approvedMediaFingerprint: command.approvedMediaFingerprint!, privateInstagram: format });
      expect(premature).toEqual({ failureCode: "approved-media-unavailable" });
      expect(signer.sign).not.toHaveBeenCalled();
      const privateVault = new PgEncryptedChannelCredentialVault(pool, encryptionKey);
      let finalWrites = 0;
      const adapter = new InstagramProfessionalAdapter(privateVault, "v24.0", async (input, init) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/media_publish")) { finalWrites += 1; return jsonResponse({ id: "987654" }); }
        if (url.searchParams.get("fields") === "permalink") return jsonResponse({ permalink: "https://www.instagram.com/p/PrivateFixture/" });
        if (url.searchParams.get("fields") === "status_code,status") return jsonResponse({ status_code: "FINISHED" });
        expect(JSON.parse(String(init?.body))).toMatchObject({ [format === "image" ? "image_url" : "video_url"]: "https://storage.example.test/signed-original" });
        return jsonResponse({ id: "456789" });
      });
      const runner = new PublishingJobRunner(new PgPublishingExecutionStore(pool, { channels: ["instagram"] }),
        new ApprovedMediaPublishingWorker(new DeterministicPublishingWorker([adapter]), port, clock), "private-media-test", 60, clock);
      now = new Date(tomorrow);
      expect(await runner.runOnce()).toBe(false);
      expect((await service.cancel(userId, brandId, command.id, secondSlot)).status).toBe("cancelled");
      now = new Date(secondSlot);
      expect(await runner.runOnce()).toBe(false);
      await service.reschedule(userId, brandId, command.id, { scheduledFor: finalSlot, expectedScheduledFor: secondSlot, expectedStatus: "cancelled" });
      expect(signer.sign).not.toHaveBeenCalled();
      expect(await runner.runOnce()).toBe(false);
      const direct = { channelAccountId: command.channelAccountId, contentType: format, expectedVersion: command.version,
        publishNowFrom: { commandId: command.id, scheduledFor: finalSlot, status: "scheduled" as const } };
      expect(await service.schedule(userId, brandId, command.campaignId, command.assetId, direct)).toMatchObject({
        id: command.id, versionId: command.versionId, approvedAssetVersionId: command.approvedAssetVersionId,
        scheduledFor: now.toISOString(), status: "scheduled", attemptCount: 0,
      });
      await expect(service.schedule(userId, brandId, command.campaignId, command.assetId, direct)).rejects.toThrow("original publish request changed");
      expect(await runner.runOnce()).toBe(true);
      expect(await runner.runOnce()).toBe(false);
      expect(signer.sign).toHaveBeenCalledExactlyOnceWith({ storageProvider: "s3-private", objectKey, expiresInSeconds: 900 });
      expect(finalWrites).toBe(1);
      expect(await repo.getCommand(userId, brandId, command.id)).toMatchObject({ status: "published", attemptCount: 1,
        publishedUrl: "https://www.instagram.com/p/PrivateFixture/", mediaItems: [] });
    } finally { vi.unstubAllEnvs(); }
  });

  async function seedCarousel(fetchImpl: FetchLike, legacyPng = false, clock = () => new Date(scheduledAt), exactImport = false) {
    const user = await core.resolveAccount({ provider: "test", subject: "vs63-e2e-user" });
    const made = await core.createWorkspaceWithBrand(user.id, { workspaceName: "Studio", brandName: "Kairo" });
    const workspaceId = made.workspace.id;
    const brandId = made.brand.id;

    const fixtures = [
      `insert into ideas(id,workspace_id,brand_id,title,premise,source_type,status,created_at) values('i',$1,$2,'Idea','Premise','user','research-ready',now())`,
      `insert into research_dossiers(id,workspace_id,brand_id,idea_id,summary,unresolved_uncertainties,status,created_at) values('r',$1,$2,'i','Research','[]','ready',now())`,
      `insert into angles(id,workspace_id,brand_id,idea_id,title,framing,audience,objective,hook_direction,expected_value,effort,recommended_format,recommended_channel,supporting_claim_ids,status,version) values('g',$1,$2,'i','Angle','Frame','Audience','Goal','Hook','Value','low','carousel','instagram','[]','selected',1)`,
      `insert into campaigns(id,workspace_id,brand_id,idea_id,research_id,angle_id,name,objective,supporting_claim_ids,status,created_at) values('c',$1,$2,'i','r','g','Campaign','Goal','[]','draft',now())`,
      `insert into content_assets(id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at) values('a',$1,$2,'c','instagram','carousel','Audience','Topic','fact','Read','[]',1,'draft',now())`,
      `insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,content,supporting_claim_ids,actor,action,created_at) values('v',$1,$2,'c','a',1,'Carousel caption','[]','user','manual-edit',now())`,
      `insert into content_reviews(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,status,truth,revision_cycle,requested_at,completed_at) values('q',$1,$2,'c','a','v',1,'passed','{}',0,now(),now())`,
    ];
    for (const sql of fixtures) await pool.query(sql, [workspaceId, brandId]);
    await pool.query(`insert into content_approvals(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,review_id,approver_account_id,destination,approved_at) values('p',$1,$2,'c','a','v',1,'q',$3,'{"channel":"instagram","accountRef":"123456"}',now())`, [workspaceId, brandId, user.id]);

    const credentialRef = "meta-instagram:publish:vs63-e2e";
    const vault = new PgEncryptedChannelCredentialVault(pool, encryptionKey, () => new Date("2026-08-17T03:00:00.000Z"));
    await vault.store(workspaceId, brandId, credentialRef, "test-page-token");

    const channel = await repo.saveChannelAccount(user.id, connectChannelAccount({
      id: "ca",
      workspaceId,
      brandId,
      channel: "instagram",
      accountRef: "123456",
      displayName: "@kairo_e2e",
      credentialRef,
      capabilities: ["publish-carousel"],
      connectedAt: "2026-08-17T03:00:00.000Z",
    }));
    const approval: ContentApproval = {
      id: "p",
      workspaceId,
      brandId,
      campaignId: "c",
      assetId: "a",
      versionId: "v",
      version: 1,
      reviewId: "q",
      approverAccountId: user.id,
      destination: { channel: "instagram", accountRef: "123456" },
      approvedAt: "2026-08-17T03:00:00.000Z",
    };
    await pool.query(`insert into carousel_projects(id,workspace_id,brand_id,campaign_id,content_asset_id,content_version_id,schema_version,structure,cover_hook,caption,cta,supporting_claim_ids,template_id,created_at,updated_at)
      values('pr',$1,$2,'c','a','v',1,'comparison','Choose with evidence','Carousel caption','Save this','["fixture-claim"]','comparison',now(),now())`, [workspaceId, brandId]);
    await pool.query(`insert into carousel_project_slides(project_id,id,position,role,headline,body,supporting_claim_ids,updated_at)
      values ('pr','first',0,'comparison','Compare practical tradeoffs','Check both options before deciding.','["fixture-claim"]',now()),
             ('pr','second',1,'cta','Your next step','Save this comparison for later.','["fixture-claim"]',now())`);
    const studio = new PgCarouselStudioStore(pool);
    const objects = new Map<string, { bytes: Uint8Array; type: string }>();
    const digest=(data:Buffer|string)=>createHash("sha256").update(data).digest("hex");
    const render = exactImport ? await (async()=>{
      const project=await studio.getRenderSource(user.id,brandId,"pr");
      const scope={accountId:user.id,workspaceId,brandId,projectId:"pr"};
      const input=await Promise.all(project.project.slides.map(async(slide,index)=>({
        slideId:slide.id,bytes:await sharp({create:{width:1080,height:1350,channels:3,background:index?"#fff0e1":"#17293b"}}).jpeg().toBuffer(),
      })));
      const manifest=Buffer.from(JSON.stringify({schemaVersion:1,
        draft:{workspaceId,brandId,projectId:"pr",projectRevision:project.revision,contentVersionId:"v",channelAccountId:channel.id},
        captionSha256:digest("Carousel caption"),destinationRef:channel.accountRef,
        slides:input.map(item=>({slideId:item.slideId,sha256:digest(item.bytes)})),
        visualReview:{method:"human-exact-artwork",projectSha256:carouselImportProjectSha256(project.project)},
      }));
      const service=new PrivateCarouselImportService(studio,async()=>readPinnedCarouselManifest(manifest,digest(manifest)),
        {provider:"s3-private",async ensurePrivateBatch(_scope,batch){
          for(const item of batch) objects.set(item.objectKey,{bytes:item.bytes,type:item.mimeType});
        }});
      const {id}=await service.stage(scope,input);
      expect((await studio.getReview(user.id,brandId,"c","a")).status).toBe("ready");
      const rows=await pool.query("select media_fingerprint from carousel_rendered_asset_versions where id=$1",[id]);
      expect((await pool.query("select id from publish_commands")).rows).toEqual([]);
      return {id,mediaFingerprint:String(rows.rows[0]?.media_fingerprint)};
    })() : await new CarouselRenderService(studio, { async putPrivateObject(item) {
      objects.set(item.objectKey, { bytes: item.bytes, type: item.contentType });
      return { objectId: item.objectKey };
    } }, "s3-private").render(user.id, brandId, "pr", 1);
    if (legacyPng) await pool.query("update carousel_rendered_slide_assets set mime_type='image/png' where rendered_version_id=$1", [render.id]);
    const mediaApproval = await studio.approve(user.id, brandId, "c", "a", 1, render.id);
    const slides = (await pool.query<{objectKey:string; sha256:string}>(
      'select object_key as "objectKey",sha256 from carousel_rendered_slide_assets where rendered_version_id=$1 order by position', [render.id],
    )).rows;
    const command = createVerifiedPublishCommand({
      id: "cmd",
      approval,
      renderedApproval: { id: mediaApproval.id, approvedAt: approval.approvedAt, workspaceId, brandId, assetId: "a", contentVersionId: "v", assetVersionId: render.id, mediaFingerprint: render.mediaFingerprint },
      currentVersionId: "v",
      channelAccount: channel,
      contentType: "carousel",
      mediaItems: [
        { kind: "image", url: "https://cdn.example.com/stale-1.jpg?expires=0" },
        { kind: "image", url: "https://cdn.example.com/stale-2.jpg?expires=0" },
      ],
      scheduledFor: scheduledAt,
      createdAt: "2026-08-17T03:00:00.000Z",
    });
    let commandId=command.id;
    if(exactImport){
      await pool.query("update content_approvals set destination_channel='instagram', destination_account_ref='123456' where id='p'");
      const service=new PublishingService(core,new PgCampaignRepository(pool),new PgReviewRepository(pool),repo,clock,true);
      const request={channelAccountId:channel.id,contentType:"carousel" as const,expectedVersion:1};
      const recorded=await service.schedule(user.id,brandId,"c","a",request);
      commandId=recorded.id;
      expect(recorded).toMatchObject({approvedAssetVersionId:render.id,scheduledFor:clock().toISOString(),attemptCount:0});
      expect((await service.schedule(user.id,brandId,"c","a",request)).id).toBe(commandId);
    }else{
      await repo.saveCommand(user.id, command);
    }

    const store = new PgPublishingExecutionStore(pool, { channels: ["instagram"] });
    const worker = new DeterministicPublishingWorker([
      new InstagramProfessionalAdapter(vault, "v24.0", fetchImpl),
    ]);
    const signer = { async sign({ objectKey, expiresInSeconds }: { objectKey: string; expiresInSeconds: number }) {
      expect(objects.get(objectKey)?.type).toBe("image/jpeg");
      return `https://cdn.example.com/${objectKey}?expires=${expiresInSeconds}`;
    } };
    const delivery = new PgApprovedMediaDelivery(pool, signer, 900, () => new Date(scheduledAt));
    const runner = new PublishingJobRunner(store, new ApprovedMediaPublishingWorker(worker, delivery, () => new Date(scheduledAt)), "worker-vs63-e2e", 60, clock);
    return { runner, credentialRef, objects, slides, userId: user.id, brandId,commandId };
  }
});

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
}
