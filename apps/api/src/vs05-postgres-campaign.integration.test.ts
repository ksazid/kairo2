import { isolatedTestPostgres } from "./testing/isolated-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { CampaignService } from "@kairo/domain/campaign-service";
import { createCampaign, createContentAsset, createInitialContentVersion } from "@kairo/domain/campaign";
import { PgKairoRepository } from "./postgres-store";
import { PgResearchRepository } from "./research-postgres-store";
import { PgSimpleCreationStore } from "./simple-creation-postgres";
import { ManualDraftService } from "./manual-draft";
import { HomeMediaService, PgHomeMediaRepository } from "./home-media";
import { PgContentAssetLibraryRepository } from "./content-asset-library-postgres-store";
import { registerContentImageGenerationRoutes } from "./content-image-generation-routes";
import { S3PrivateUploadSigner, S3TemporaryObjectSigner } from "./private-object-storage";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { PgCampaignRepository } from "./campaign-postgres-store";
import { createIdea, createResearchDossier, type Angle } from "@kairo/domain/research";

const connectionString=process.env.KAIRO_TEST_PG_ADMIN_URL; const describePg=connectionString?describe:describe.skip;
describePg("PostgreSQL VS-05 Campaign repository",()=>{
 const { pool, setup, cleanup } = isolatedTestPostgres(connectionString); const core=new PgKairoRepository(pool); const research=new PgResearchRepository(pool); const repo=new PgCampaignRepository(pool);
 beforeAll(setup, 30_000);
  beforeEach(async()=>{await pool.query("truncate content_approvals,content_reviews,content_versions,content_assets,campaigns,angles,claim_evidence,claims,evidence_references,research_dossiers,ideas,brand_opportunity_signals,brand_opportunities,public_signals,knowledge_source_derivations,brand_brain_field_sources,brand_brain_fields,knowledge_sources,audit_events,brands,workspace_memberships,workspaces,external_identities,accounts cascade");}); afterAll(cleanup);
 it("persists bookmarks per account without leaking across brands or inactive memberships", async () => {
   const a = await core.resolveAccount({ provider: "test", subject: "bookmarks-a" });
   const b = await core.resolveAccount({ provider: "test", subject: "bookmarks-b" });
   const first = await core.createWorkspaceWithBrand(a.id, { workspaceName: "Campaign QA", brandName: "First" });
   const other = await core.createWorkspaceWithBrand(b.id, { workspaceName: "Other", brandName: "Other" });
   await pool.query("insert into workspace_memberships(workspace_id,account_id,role,active) values($1,$2,'member',true)", [first.workspace.id,b.id]);
   await pool.query("insert into campaigns(id,workspace_id,brand_id,name,objective,supporting_claim_ids,status,created_at,manual_request_fingerprint) values('qa-bookmark',$1,$2,'Campaign','QA','[]','draft',now(),'bookmark-test')", [first.workspace.id, first.brand.id]);
   await expect(repo.setCampaignSaved(a.id, first.brand.id, "qa-bookmark", true)).resolves.toBe(true);
   await expect(repo.setCampaignSaved(a.id, first.brand.id, "qa-bookmark", true)).resolves.toBe(true);
   const otherInstance = new PgCampaignRepository(pool);
   await expect(otherInstance.getCampaign(a.id, first.brand.id, "qa-bookmark")).resolves.toMatchObject({ saved:true });
   await expect(otherInstance.getCampaign(b.id, first.brand.id, "qa-bookmark")).resolves.toMatchObject({ saved:false });
   await expect(otherInstance.setCampaignSaved(b.id, first.brand.id, "qa-bookmark", false)).resolves.toBe(false);
   await expect(otherInstance.getCampaign(a.id, first.brand.id, "qa-bookmark")).resolves.toMatchObject({ saved:true });
   await expect(otherInstance.setCampaignSaved(b.id, other.brand.id, "qa-bookmark", true)).rejects.toThrow("Campaign not found");
   await pool.query("update workspace_memberships set active=false where workspace_id=$1 and account_id=$2", [first.workspace.id,b.id]);
   await expect(otherInstance.setCampaignSaved(b.id, first.brand.id, "qa-bookmark", true)).rejects.toThrow("Campaign not found");
   await expect(otherInstance.setCampaignSaved(a.id, first.brand.id, "qa-bookmark", false)).resolves.toBe(false);
   await expect(repo.getCampaign(a.id, first.brand.id, "qa-bookmark")).resolves.toMatchObject({ saved:false });
 });
 it("creates one private draft for concurrent retries of the same campaign request", async () => {
   const a = await core.resolveAccount({ provider: "test", subject: "add-private-draft" });
   const first = await core.createWorkspaceWithBrand(a.id, { workspaceName: "Campaign QA", brandName: "First" });
   await pool.query("insert into campaigns(id,workspace_id,brand_id,name,objective,supporting_claim_ids,status,created_at,manual_request_fingerprint) values('qa-add',$1,$2,'Campaign','QA','[]','draft',now(),'add-test')", [first.workspace.id, first.brand.id]);
   const service = new CampaignService(repo, research);
   const request = { requestId: "qa-private-campaign-request", format: "carousel", topic: "Private caption", audience: "Owners", cta: "Save this", content: "Try a worksheet." };
   const submit = () => service.addPrivateDraft(a.id, first.brand.id, "qa-add", request);
   const [firstResult, secondResult] = await Promise.all([submit(), submit()]);
   expect(firstResult).toEqual(secondResult);
   const detail = await repo.getCampaign(a.id, first.brand.id, "qa-add");
   expect(detail?.assets).toHaveLength(1);
   expect(detail?.assets[0]).toMatchObject({ asset: { id: firstResult.assetId, campaignId: "qa-add", currentVersion: 1 }, versions: [{ content: request.content }] });
 });
 it("round-trips an optional campaign asset target through the async creation store", async () => {
   const account=await core.resolveAccount({provider:"test",subject:"planned-campaign"});
   const made=await core.createWorkspaceWithBrand(account.id,{workspaceName:"Plan Studio",brandName:"Brand"});
   const store=new PgSimpleCreationStore(pool);
   const request={id:"plan-job",accountId:account.id,workspaceId:made.workspace.id,brandId:made.brand.id,
     goal:"Plan a series",contentPreference:"campaign" as const,plannedAssetCount:4,status:"queued" as const,
     attempt:0,createdAt:"2026-08-13T10:00:00Z",updatedAt:"2026-08-13T10:00:00Z"};
   await store.create(request);
   expect(await store.get(account.id,made.brand.id,request.id)).toMatchObject({plannedAssetCount:4});
 });
 it("commits an owner draft and scoped artwork once without AI, lineage or publish commands", async () => {
   const a = await core.resolveAccount({ provider: "test", subject: "manual-draft" });
   const b = await core.resolveAccount({ provider: "test", subject: "another-account" });
   const first = await core.createWorkspaceWithBrand(a.id, { workspaceName: "Manual", brandName: "Test Brand" });
   const other = await core.createWorkspaceWithBrand(b.id, { workspaceName: "Other", brandName: "Other Brand" });
   const media = new PgHomeMediaRepository(pool);
   const at = "2026-12-01T10:00:00Z";
   const uploaded = {
     id: "image-draft-1", accountId: a.id, workspaceId: first.workspace.id, brandId: first.brand.id,
     source: "uploaded" as const, objectKey: "test/qa.png", fileName: "QA.png", kind: "image" as const, mimeType: "image/png", sizeBytes: 200,
     status: "uploading" as const, uploadExpiresAt: "2099-12-01T10:00:00Z", createdAt: at, updatedAt: at,
   };
   await media.createUploading(uploaded);
   await media.markReady(uploaded, at);
   const service = new ManualDraftService(repo, media, () => new Date(at));
   const input = {
     requestId: "55d01524-6582-42de-9faa-934eb3bb0e84", title: "Owner draft",
     caption: "Caption already written.\n\nKeep these paragraphs.", intent: "Compare two options with no fabricated evidence",
     audience: "First-time buyers", cta: "Save this", format: "image", mediaAssetIds: ["image-draft-1"],
   };
   const submit = (body: typeof input) => service.save(a.id, first.workspace.id, first.brand.id, body);
   const [one, two] = await Promise.all([submit(input), submit(input)]);
   expect(two).toEqual(one);
   expect(await repo.listCampaigns(a.id, first.brand.id)).toHaveLength(1);
   const saved = await repo.getCampaign(a.id, first.brand.id, one.campaignId);
   expect(saved?.campaign).toMatchObject({ ideaId: null, researchId: null, angleId: null, objective: input.intent, supportingClaimIds: [] });
   expect(saved?.assets).toHaveLength(1);
   expect(saved?.assets[0]?.versions).toMatchObject([{ actor: "user", action: "manual-edit", version: 1, content: input.caption, libraryAssetRefs: [{ libraryAssetId: "image-draft-1" }] }]);
   await expect(submit({ ...input, caption: "Different" })).rejects.toThrow("different details");
   await expect(service.save(b.id, other.workspace.id, other.brand.id, input)).rejects.toThrow("unavailable for this Brand");
   expect(await repo.listCampaigns(b.id, other.brand.id)).toHaveLength(0);
   const commands = await pool.query("select id from publish_commands where asset_id=$1", [one.assetId]);
   expect(commands.rowCount).toBe(0);
 });

 it("attaches just the chosen current campaign claim and can start the owner’s private carousel", async () => {
   const account = await core.resolveAccount({ provider: "test", subject: "manual-carousel" });
   const { workspace, brand } = await core.createWorkspaceWithBrand(account.id, { workspaceName: "Editorial QA", brandName: "Editorial" });
   const other = await core.createWorkspaceWithBrand(account.id, { workspaceName: "Other QA", brandName: "Different Brand" });
   const at = "2026-12-07T10:00:00Z";
   const idea = createIdea({ id: "carousel-idea", workspaceId: workspace.id, brandId: brand.id, title: "Reviews", premise: "Explain the review process", source: { type: "user" }, createdAt: at });
   await research.createIdea(account.id, idea);
   const dossier = createResearchDossier({
     id: "carousel-dossier", workspaceId: workspace.id, brandId: brand.id, ideaId: idea.id, summary: "Supported facts",
     evidence: [{ id: "process-doc", sourceTitle: "Workflow documentation", sourceUrl: "https://example.com/process", retrievedAt: at }],
     claims: (["fresh", "stale"] as const).map(freshness => ({
       id: freshness, text: `Workflow documented as ${freshness}`, classification: "fact", confidence: .9, evidenceStrength: "strong",
       verificationState: "supported", freshness, evidenceIds: ["process-doc"], firstPersonAuthorization: "not-applicable",
     })),
     unresolvedUncertainties: [], createdAt: at,
   });
   await research.saveResearchDossier(account.id, dossier);
   const angle: Angle = { id: "carousel-angle", workspaceId: workspace.id, brandId: brand.id, ideaId: idea.id, title: "Review early", framing: "Frame", audience: "Owners", objective: "Educate", hookDirection: "Evidence", expectedValue: "Clarity", effort: "low", recommendedFormat: "carousel", recommendedChannel: "instagram", supportingClaimIds: ["fresh", "stale"], status: "selected", version: 1 };
   await research.saveCandidateAngles(account.id, [angle]);
   const campaign = await repo.saveCampaign(account.id, createCampaign({ id: "carousel-campaign", name: "Review workflow", objective: "Educate", lineage: { workspaceId: workspace.id, brandId: brand.id, ideaId: idea.id, researchId: dossier.id, angleId: angle.id, angleStatus: "selected", supportingClaimIds: angle.supportingClaimIds }, createdAt: at }));
   const service = new ManualDraftService(repo, new PgHomeMediaRepository(pool), () => new Date(at), { campaigns: repo, research });
   expect(await service.listSources(account.id, brand.id)).toMatchObject({ sources: [{ claimId: "fresh", links: [{ url: "https://example.com/process" }] }] });
   expect(await service.listSources(account.id, other.brand.id)).toEqual({ sources: [] });
   const input = {
     requestId: "55d01524-6582-42de-9faa-934eb3bb0e84", title: "Workflow", caption: "The documented workflow has a review step.",
     format: "carousel", sourceCampaignId: campaign.id, claimId: "fresh",
   };
   const submit = (body: typeof input) => service.save(account.id, workspace.id, brand.id, body);
   await expect(submit({ ...input, claimId: "stale" })).rejects.toThrow("no longer current");
   await expect(service.save(account.id, other.workspace.id, other.brand.id, input)).rejects.toThrow("unavailable for this Brand");
   const original = await submit({ ...input, requestId: "63d138a8-d676-46e6-97b8-894eb3fd1820", sourceCampaignId: "", claimId: "" });
   const [one, two] = await Promise.all([submit(input), submit(input)]);
   expect(two).toEqual(one);
   expect(one.campaignId).not.toBe(original.campaignId);
   const originalSaved = await repo.getCampaign(account.id, brand.id, original.campaignId);
   expect(originalSaved?.assets[0]?.versions).toMatchObject([{ content: input.caption, supportingClaimIds: [] }]);
   const detail = await repo.getCampaign(account.id, brand.id, campaign.id);
   expect(detail?.assets).toHaveLength(1);
   expect(detail?.assets[0]?.versions).toMatchObject([{ content: input.caption, supportingClaimIds: ["fresh"], actor: "user" }]);
   await expect(submit({ ...input, title: "Different title" })).rejects.toThrow("different details");
   const studio = await new PgCarouselStudioStore(pool).bootstrap(account.id, brand.id, campaign.id, one.assetId);
   expect(studio.status).toBe("draft");
   expect(studio.slides.map(slide => slide.body)).toEqual([
     "A source-backed takeaway.", input.caption, "Save this for later.",
   ]);
   expect(studio.slides.map(slide => slide.supportingClaimIds)).toEqual([["fresh"], ["fresh"], ["fresh"]]);
   expect((await pool.query("select id from publish_commands where asset_id=$1", [one.assetId])).rowCount).toBe(0);
 });

 it("blocks private content and PII without persisting any draft", async () => {
   const account = await core.resolveAccount({ provider: "test", subject: "private-copy-rejected" });
   const made = await core.createWorkspaceWithBrand(account.id, { workspaceName: "Copy QA", brandName: "Notebook Shop" });
   const service = new ManualDraftService(repo, new PgHomeMediaRepository(pool));
   const input = {
     requestId: "63d138a8-d676-46e6-97b8-894eb3fd1820", title: "Notebook ideas",
     format: "image", mediaAssetIds: [],
   };
   // "private" belongs to the draft's storage/approval state, not publishable copy.
   for (const caption of [
     "Original private caption.",
     "Confidential staff note. Do not publish.",
     "Send your details to staff@example.test.",
     "Call 55512345.",
   ]) {
     await expect(service.save(account.id, made.workspace.id, made.brand.id, { ...input, caption }))
       .rejects.toThrow(/truth gateway|admission eval/);
   }
   expect((await pool.query("select id from campaigns where brand_id=$1", [made.brand.id])).rowCount).toBe(0);
   expect((await pool.query("select id from content_assets")).rowCount).toBe(0);
   expect((await pool.query("select id from publish_commands")).rowCount).toBe(0);
 });

 it.each([["image/jpeg", ".jpg"], ["image/png", ".png"]] as const)(
  "generates and attaches %s in a new private draft version on fully migrated PostgreSQL", async (mimeType, extension) => {
   const identity = { provider: "test", subject: "generated-private-draft" };
   const account = await core.resolveAccount(identity);
   const made = await core.createWorkspaceWithBrand(account.id, { workspaceName: "Generated QA", brandName: "Test Brand" });
   await core.putConfirmedBrandBrainField(account.id, made.brand.id, "content.imagery-direction", {
     section: "content-strategy", value: "Use muted natural textures",
   });
   const another = await core.createWorkspaceWithBrand(account.id, { workspaceName: "Unrelated QA", brandName: "Another Brand" });
   await core.putConfirmedBrandBrainField(account.id, another.brand.id, "content.imagery-direction", {
     section: "content-strategy", value: "Other brand only",
   });
   const media = new PgHomeMediaRepository(pool);
   const assetLibrary = new PgContentAssetLibraryRepository(pool);
   const at = "2026-12-01T10:00:00Z";
   const draftService = new ManualDraftService(repo, media, () => new Date(at));
   const draft = await draftService.save(account.id, made.workspace.id, made.brand.id, {
     requestId: "63d138a8-d676-46e6-97b8-894eb3fd1820", title: "Test notebook",
     caption: "Explore everyday notebook ideas.", format: "image", mediaAssetIds: [],
   });
   const config = { endpoint: "https://objects.example.test", region: "auto", bucket: "private-media",
     provider: "s3-private", accessKeyId: "fixture-access", secretAccessKey: "fixture-secret" };
   const bytes = Uint8Array.from([1, 2, 3, 4]);
   const put = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status: 200 }));
   const generated = vi.fn(async (_prompt: string) => ({ bytes, mimeType, model: "fixture" }));
   const homeMedia = new HomeMediaService(media, new S3PrivateUploadSigner(config), new S3TemporaryObjectSigner(config),
     config.provider, put as typeof fetch, () => new Date(at));
   const identityVerifier = { verify: async (auth: string | undefined) => auth === "Bearer fixture" ? identity : null };
   const app = buildApp({ store: core, identityVerifier });
   registerContentImageGenerationRoutes(app, { coreStore: core, campaignStore: repo, libraryStore: assetLibrary,
     identityVerifier, homeMedia, imageGenerator: { generate: generated } });
   try {
     const url = `/api/v1/brands/${made.brand.id}/campaigns/${draft.campaignId}/assets/${draft.assetId}/generate-image`;
     const send = () => app.inject({ method: "POST", url, headers: { authorization: "Bearer fixture" }, payload: { expectedVersion: 1 } });
     const result = await send();
     expect(result.statusCode).toBe(201);
     const reply = result.json();
     expect(reply).toMatchObject({ source: "generated", mimeType, contentVersion: 2 });
     expect(JSON.stringify(reply)).not.toContain("X-Amz-");
     expect(put).toHaveBeenCalledOnce();
     expect(put.mock.calls[0]?.[1]).toMatchObject({ method: "PUT", headers: { "content-type": mimeType } });
     const ready = await media.listReady(account.id, made.brand.id);
     expect(ready).toMatchObject([{
       id: reply.mediaAssetId, libraryAssetId: reply.mediaAssetId, source: "generated", mimeType,
     }]);
     expect(ready[0]?.fileName.endsWith(extension)).toBe(true);
     const saved = await repo.getCampaign(account.id, made.brand.id, draft.campaignId);
     expect(saved?.assets[0]?.versions).toMatchObject([
       { version: 1, content: "Explore everyday notebook ideas." },
       { version: 2, content: "Explore everyday notebook ideas.", libraryAssetRefs: [{ libraryAssetId: reply.mediaAssetId, mimeType }] },
     ]);
     expect((await send()).statusCode).toBe(409);
     expect(generated).toHaveBeenCalledOnce();
     expect(generated.mock.calls[0]?.[0]).toContain("Use muted natural textures");
     expect(generated.mock.calls[0]?.[0]).not.toContain("Other brand only");
     expect((await pool.query("select id from publish_commands where asset_id=$1", [draft.assetId])).rowCount).toBe(0);
   } finally { await app.close(); }
 });

 it("leases a recoverable AI request once and does not claim it before retry is due", async () => {
   const account=await core.resolveAccount({provider:"test",subject:"retry-creation"});
   const made=await core.createWorkspaceWithBrand(account.id,{workspaceName:"Retry",brandName:"Brand"});
   const store = new PgSimpleCreationStore(pool);
   const timestamp = new Date().toISOString();
   const input = { id:"retry-job", accountId:account.id, brandId:made.brand.id, workspaceId:made.workspace.id,
     status:"queued" as const, goal:"Retry safely", contentPreference:"image" as const, attempt:0,
     requestFingerprint:"same-request", createdAt:timestamp, updatedAt:timestamp };
   await Promise.all([store.create(input), store.create(input)]);
   const claims = await Promise.all([store.claim("worker-a", 30), store.claim("worker-b", 30)]);
   expect(claims.filter(Boolean)).toHaveLength(1);
   const owner = claims[0] ? "worker-a" : "worker-b";
   await store.advance(input.id, owner, "queued", { retryAfter: new Date(Date.now()+60_000).toISOString() });
   expect(await store.claim("worker-c", 30)).toBeNull();
   await pool.query("update simple_creation_requests set retry_after=now()-interval '1 second' where id=$1", [input.id]);
   expect(await store.claim("worker-c", 30)).toMatchObject({ id:input.id, attempt:2 });
 });
 it("persists scoped lineage and rejects stale version appends",async()=>{const account=await core.resolveAccount({provider:"test",subject:"alice"});const made=await core.createWorkspaceWithBrand(account.id,{workspaceName:"Studio",brandName:"Brand"});const idea=createIdea({id:"idea-1",workspaceId:made.workspace.id,brandId:made.brand.id,title:"Idea",premise:"Explain evidence",source:{type:"user"},createdAt:"2026-08-13T10:00:00Z"});await research.createIdea(account.id,idea);const dossier=createResearchDossier({id:"research-1",workspaceId:made.workspace.id,brandId:made.brand.id,ideaId:idea.id,summary:"Supported research",evidence:[{id:"evidence-1",sourceUrl:"https://example.com",sourceTitle:"Source",retrievedAt:"2026-08-13T10:00:00Z"}],claims:[{id:"claim-1",text:"Supported",classification:"fact",confidence:.9,evidenceStrength:"strong",verificationState:"supported",freshness:"fresh",evidenceIds:["evidence-1"],firstPersonAuthorization:"not-applicable"}],unresolvedUncertainties:[],createdAt:"2026-08-13T10:01:00Z"});await research.saveResearchDossier(account.id,dossier);const angle:Angle={id:"angle-1",workspaceId:made.workspace.id,brandId:made.brand.id,ideaId:idea.id,title:"Angle",framing:"Frame",audience:"Founders",objective:"Educate",hookDirection:"Evidence",expectedValue:"Clarity",effort:"low",recommendedFormat:"text",recommendedChannel:"linkedin",supportingClaimIds:["claim-1"],status:"selected",version:1};await research.saveCandidateAngles(account.id,[angle]);const campaign=createCampaign({id:"campaign-1",name:"Campaign",objective:"Educate",plannedAssetCount:3,lineage:{workspaceId:made.workspace.id,brandId:made.brand.id,ideaId:idea.id,researchId:dossier.id,angleId:angle.id,angleStatus:"selected",supportingClaimIds:["claim-1"]},createdAt:"2026-08-13T10:02:00Z"});await repo.saveCampaign(account.id,campaign);const asset=createContentAsset({id:"asset-1",campaign,channel:"linkedin",format:"text",audience:"Founders",topic:"Evidence",hookType:"data-led",cta:"Read",createdAt:"2026-08-13T10:03:00Z"});const version=createInitialContentVersion({id:"version-1",asset,content:"First",supportingClaimIds:["claim-1"],actor:"user",action:"manual-edit",createdAt:"2026-08-13T10:04:00Z"});await repo.saveAssetWithVersion(account.id,{...asset,currentVersion:1},version);const detail=await repo.getCampaign(account.id,made.brand.id,campaign.id);expect(detail?.assets[0]?.versions).toHaveLength(1);expect(detail?.campaign.plannedAssetCount).toBe(3);expect(detail?.assets).toHaveLength(1);await expect(repo.appendVersion(account.id,made.brand.id,campaign.id,asset.id,0,()=>version)).rejects.toThrow(/stale/i);});
});
