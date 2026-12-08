import {privateVerifiedCarouselSource} from "./verified-carousel-source-registration";
import sharp from "sharp";
import {ReviewService, type CriticEvaluationPort} from "@kairo/domain/review-service";
import {connectChannelAccount} from "@kairo/domain/publishing";
import {PublishingService} from "@kairo/domain/publishing-service";
import {PrivateCarouselImportService} from "./carousel-import-service";
import {carouselImportProjectSha256} from "./carousel-studio-postgres";
import {PgReviewRepository} from "./review-postgres-store";
import {PgPublishingRepository} from "./publishing-postgres-store";
import { CAROUSEL_CRITIC_RUBRIC } from "./critic-adapter";
import { exactCriticReviewFingerprint, verifiedCarouselCritic } from "./verified-carousel-critic";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ManualDraftService } from "./manual-draft";
import { PgCampaignRepository } from "./campaign-postgres-store";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { PgKairoRepository } from "./postgres-store";
import { PgResearchRepository } from "./research-postgres-store";
import { PgVerifiedCarouselSource } from "./verified-carousel-source-postgres";
import { isolatedTestPostgres } from "./testing/isolated-postgres";

const url=process.env.KAIRO_TEST_PG_ADMIN_URL;
(url ? describe : describe.skip)("attach a reviewed public source to an existing owner-written carousel",()=>{
 const db=isolatedTestPostgres(url);
 beforeAll(db.setup,30_000);
 afterAll(db.cleanup);
 it("preserves the exact caption and URL; bootstrap works; only one claim, no approvals or sends",async()=>{
  const {pool}=db;
  const core=new PgKairoRepository(pool);
  const own=await core.resolveAccount({provider:"fixture",subject:"source-owner"});
  const outsider=await core.resolveAccount({provider:"fixture",subject:"someone-else"});
  const made=await core.createWorkspaceWithBrand(own.id,{workspaceName:"Fixture workspace",brandName:"Fixture sources"});
  const ws=made.workspace.id, brand=made.brand.id;
  const campaigns=new PgCampaignRepository(pool), research=new PgResearchRepository(pool);
  const manual=new ManualDraftService(campaigns,{async requireAssets(){throw new Error("No uploads for this source")}},undefined,{campaigns,research});
  const caption="Check the pressure while the tyres are cold. See the owner’s manual.";
  const input={requestId:"5770af6c-821c-4c44-977f-cf07e9eb604f",title:"A pre-ride check",caption,format:"carousel"};
  const target=await manual.save(own.id,ws,brand,input);
  const before=await campaigns.getCampaign(own.id,brand,target.campaignId);
  const firstVersion=before!.assets[0]!.versions[0]!;
  const binding={workspaceId:ws,brandId:brand,...target,contentVersionId:firstVersion.id,
    captionSha256:createHash("sha256").update(caption).digest("hex")};
  const now=new Date(), at=(ms:number)=>new Date(now.getTime()+ms).toISOString();
  const doc={url:"https://example.test/guide",title:"Fixture guide",retrievedAt:at(-7200000),visibleText:caption};
  const attestation={binding,sourceUrl:doc.url,exactExcerpt:caption,supportedClaim:"Check the pressure while the tyres are cold.",
    retrievedAt:doc.retrievedAt,reviewedAt:at(-3600000),validUntil:at(3600000)};
  const source=new PgVerifiedCarouselSource(pool,()=>now);
  await expect(source.attach(outsider.id,doc,attestation)).rejects.toThrow("not found");
  await expect(source.attach(own.id,doc,{...attestation,binding:{...binding,contentVersionId:"another"}})).rejects.toThrow("Draft changed");
  expect((await campaigns.getCampaign(own.id,brand,target.campaignId))?.campaign.ideaId).toBeNull();
  const studio=new PgCarouselStudioStore(pool);
  const registry=JSON.stringify({accountId:own.id,snapshot:doc,review:attestation,project:{
    schemaVersion:1,format:"carousel",structure:"listicle",coverHook:"A pre-ride check",caption,cta:"Save for later",
    slides:[{id:"hook",role:"hook",headline:"A pre-ride check",body:"For weekend riders."},
      {id:"insight",role:"list-item",headline:"Start with cold tyres",body:caption},
      {id:"cta",role:"cta",headline:"Your next step",body:"Save for later"}],
  }});
  const registered=privateVerifiedCarouselSource({registration:registry,pin:createHash("sha256").update(registry).digest("hex"),
    now:()=>now,store:source,prepare:(scope,contentVersionId,project)=>studio.bootstrap(scope.accountId,scope.brandId,
      scope.campaignId,scope.assetId,"kairo-brand",{contentVersionId,project})})!;
  const [a,b]=await Promise.all([registered.attach(),registered.attach()]);
  expect(a).toEqual(b);
  expect(await manual.save(own.id,ws,brand,input)).toEqual(target);
  await expect(manual.save(own.id,ws,brand,{...input,caption:caption+" Different."})).rejects.toThrow("different details");
  const fresh=new PgCampaignRepository(pool);
  const after=(await fresh.getCampaign(own.id,brand,target.campaignId))!;
  expect(after.assets).toHaveLength(1);
  const versions=after.assets[0]!.versions;
  expect(versions).toHaveLength(2);
  expect(versions[1]).toMatchObject({id:a.versionId,content:caption,parentVersionId:firstVersion.id,supportingClaimIds:[a.claimId]});
  const saved=(await research.getIdeaBundle(own.id,brand,after.campaign.ideaId!))!.research!;
  expect(saved.claims).toMatchObject([{id:a.claimId,freshness:"fresh"}]);
  expect(saved.evidence).toMatchObject([{sourceUrl:doc.url}]);
  expect(saved.runtimeProvenance).toEqual({runtime:"verified-carousel-source-v1",costUsd:0,latencyMs:0});
  const carousel=await studio.getReview(own.id,brand,target.campaignId,target.assetId);
  expect(carousel).toMatchObject({id:`carousel-${a.versionId.slice("source-version-".length)}`,contentVersionId:a.versionId,status:"draft",
    slides:[{id:"hook"},{id:"insight",headline:"Start with cold tyres",body:caption},{id:"cta"}]});
  const changed=await pool.query("select id from content_approvals union all select id from carousel_rendered_approvals union all select id from publish_commands");
  expect(changed.rows).toEqual([]);
  const publishRepo=new PgPublishingRepository(pool), reviewRepo=new PgReviewRepository(pool);
  const channel=await publishRepo.saveChannelAccount(own.id, connectChannelAccount({
    id:"test-ig",workspaceId:ws,brandId:brand,channel:"instagram",accountRef:"123456",
    displayName:"Fixture destination",credentialRef:"fixture-ref",capabilities:["publish-carousel"],connectedAt:now.toISOString(),
  }));
  const studioProject=await studio.getRenderSource(own.id,brand,carousel.id);
  const inputs=await Promise.all(studioProject.project.slides.map(async(slide,index)=>({
    slideId:slide.id,bytes:await sharp({create:{width:1080,height:1350,channels:3,background:index===1?"#334455":"#332244"}}).jpeg().toBuffer(),
  })));
  const hash=(value:string|Buffer)=>createHash("sha256").update(value).digest("hex");
  const carouselScope={accountId:own.id,workspaceId:ws,brandId:brand,projectId:carousel.id};
  const importer=new PrivateCarouselImportService(studio,async()=>({
    draft:{workspaceId:ws,brandId:brand,projectId:carousel.id,projectRevision:studioProject.revision,contentVersionId:a.versionId,
      channelAccountId:channel.id},captionSha256:hash(caption),destinationRef:channel.accountRef,
    reviewedProjectSha256:carouselImportProjectSha256(studioProject.project),
    slides:inputs.map(s=>({slideId:s.slideId,sha256:hash(s.bytes)})),
  }),{provider:"fixture-only",ensurePrivateBatch:async()=>{}});
  const imported=await importer.stage(carouselScope,inputs);
  expect((await studio.getReview(own.id,brand,target.campaignId,target.assetId)).status).toBe("ready");
  const beforeReview=await pool.query("select id from content_approvals union all select id from carousel_rendered_approvals union all select id from publish_commands");
  expect(beforeReview.rows).toEqual([]);
  await studio.approve(own.id,brand,target.campaignId,target.assetId,studioProject.revision,imported.id);
  const media=await reviewRepo.getApprovedCarouselReviewCopy(own.id,brand,target.campaignId,target.assetId,a.versionId);
  expect(media?.exactImport?.renderVersionId).toBe(imported.id);
  const context=`${brand}@current`;
  const reviewBundle:Parameters<CriticEvaluationPort["evaluate"]>[0]={
    workspaceId:ws,brandId:brand,versionId:a.versionId,brandContextVersion:context,content:caption,
    supportingClaims:[{id:a.claimId,text:attestation.supportedClaim,verificationState:"supported",freshness:"fresh",
      evidence:[{sourceUrl:doc.url,sourceTitle:doc.title}]}],carousel:media!,
  };
  const editorReview=JSON.stringify({method:"independent-editorial-review",fingerprint:exactCriticReviewFingerprint(reviewBundle),
    versionId:a.versionId,reviewedAt:at(-3600000),validUntil:at(3600000),
    criteria:CAROUSEL_CRITIC_RUBRIC.map(key=>({key,verdict:"pass",note:"Isolated fixture evaluation."}))});
  let modelCalls=0;
  const critic=verifiedCarouselCritic({registration:editorReview,pin:hash(editorReview),now:()=>now,
    fallback:{async evaluate(){modelCalls++;throw new Error("No model in this test");}}});
  const reviews=new ReviewService(campaigns,research,reviewRepo,critic,()=>now);
  const evaluated=await reviews.review(own.id,brand,target.campaignId,target.assetId,{expectedVersion:2,brandContextVersion:context,revisionCycle:0});
  expect(evaluated.status).toBe("passed");
  expect(evaluated.truth.editorialClaims).toMatchObject([{sources:[{sourceUrl:doc.url}]}]);
  const publisher=new PublishingService(core,campaigns,reviewRepo,publishRepo,()=>now,true);
  const publishNow={channelAccountId:channel.id,contentType:"carousel" as const,expectedVersion:2};
  await expect(publisher.schedule(own.id,brand,target.campaignId,target.assetId,publishNow)).rejects.toThrow("Content Approval not found");
  await reviews.approve(own.id,brand,target.campaignId,target.assetId,{expectedVersion:2,destination:{channel:"instagram",accountRef:channel.accountRef}});
  const command=await publisher.schedule(own.id,brand,target.campaignId,target.assetId,publishNow);
  expect(command).toMatchObject({approvedAssetVersionId:imported.id,scheduledFor:now.toISOString()});
  expect(command.providerPublishId).toBeUndefined();
  expect((await publisher.schedule(own.id,brand,target.campaignId,target.assetId,publishNow)).id).toBe(command.id);
  expect(modelCalls).toBe(0);
  expect((await pool.query("select id from published_posts")).rows).toEqual([]);
  await pool.query("update research_dossiers set runtime_provenance=jsonb_set(runtime_provenance,'{verifiedSource,validUntil}',to_jsonb($2::text)) where id=$1",[after.campaign.researchId,at(-1)]);
  expect((await research.getIdeaBundle(own.id,brand,after.campaign.ideaId!))?.research?.claims[0]?.freshness).toBe("stale");
 });
});
