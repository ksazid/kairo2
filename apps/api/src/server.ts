import { verifiedCarouselCritic } from "./verified-carousel-critic";
import { PgVerifiedCarouselSource } from "./verified-carousel-source-postgres";
import { privateVerifiedCarouselSource } from "./verified-carousel-source-registration";
import { readWeeklyPilot } from "@kairo/contracts/weekly-pilot";
import { SandboxBillingStore } from "./sandbox-billing-store";
import { registerSandboxBilling } from "./sandbox-billing-routes";
import { sandboxBillingConfig, StripeSandboxBillingProvider } from "./sandbox-billing-provider";
import { WorkspaceControls } from "./workspace-controls";
import { registerWorkspaceControls } from "./workspace-controls-routes";
import { randomUUID } from "node:crypto";
import { ManualDraftService } from "./manual-draft";
import { Pool } from "pg";
import type { DiscoveryEvidence } from "@kairo/agent-contracts";
import { buildApp } from "./app";
import { OidcJwtVerifier } from "./auth";
import { PgDiscoveryRepository } from"./discovery-postgres-store";
import { PgKairoRepository } from "./postgres-store";
import { PgResearchRepository } from "./research-postgres-store";
import { PgCampaignRepository } from "./campaign-postgres-store";
import{PgReviewRepository}from"./review-postgres-store";import{CriticEvaluationAdapter}from"./critic-adapter";
import{PgPublishingRepository}from"./publishing-postgres-store";
import{PgAnalyticsRepository}from"./analytics-postgres-store";
import{PgLearningRepository}from"./learning-postgres-store";
import{PgOperationsRepository}from"./operations-postgres-store";
import{registerOperationsRoutes}from"./operations-routes";
import{registerReadinessRoutes}from"./readiness-routes";
import{registerGuidedBrandBrainRoutes}from"./guided-brand-brain-routes";
import{registerHunterRecommendationRoutes}from"./hunter-recommendation-routes";
import { PgWeeklyInstagramBatchRepository } from "./weekly-instagram-batch-postgres";
import { WeeklyInstagramCreation } from "./weekly-instagram-creation";
import { WeeklyInstagramRender } from "./weekly-instagram-render";
import { PgWeeklyRenderAttempts } from "./weekly-instagram-render-attempts";
import { PgWeeklyBriefStore } from "./weekly-instagram-brief-postgres";
import { PgHunterClosedLoopStore } from "./batch7-closed-loop-store";
import{configuredHunterSourceRegistry,createHunterToolGateway}from"./hunter-tool-gateway";
import{PgBrandIntelligenceGraphStore}from"./brand-intelligence-graph-store";
import{HomeLinkAnalyzer}from"./home-link-analysis";
import{registerHomeLinkAnalysisRoutes}from"./home-link-analysis-routes";
import{createSourceIntelligenceRouter}from"./source-intelligence";
import{PgChannelAccountGroupRepository}from"./channel-account-group-postgres-store";
import{registerChannelAccountGroupRoutes}from"./channel-account-group-routes";
import{PgContentAssetLibraryRepository}from"./content-asset-library-postgres-store";
import{registerContentAssetLibraryRoutes}from"./content-asset-library-routes";
import{registerContentAssetSelectionRoutes}from"./content-asset-selection-routes";
import{PgCarouselStudioStore}from"./carousel-studio-postgres";
import{registerCarouselStudioRoutes}from"./carousel-studio-routes";
import{privateCarouselRegistration}from"./carousel-import-registration";
import{HmacObjectStorageTemporarySigner}from"./object-storage-temporary-signer";
import{S3PrivateCreativeObjectStore,S3TemporaryObjectSigner,s3PrivateObjectStorageConfigFromEnv}from"./private-object-storage";
import{CarouselRenderService}from"./carousel-render-service";
import{GoogleDriveContentAssetService}from"./google-drive-content-assets";
import{GoogleDriveOAuthClient}from"./google-drive-content-assets-client";
import{PgEncryptedContentAssetCredentialVault,PgGoogleDriveConnectionRepository}from"./google-drive-content-assets-postgres";
import{registerGoogleDriveContentAssetRoutes}from"./google-drive-content-assets-routes";
import{ObservedAgentRuntime}from"./operations-runtime";
import{PgOperationsTelemetrySink}from"./operations-telemetry-postgres";
import{PgBrandCreator}from"./brand-creator";
import{registerBrandRoutes}from"./brand-routes";
import {AgentRuntimeRouter,DirectModelRuntime,RoleRoutingRuntime,hermesBridgeRuntimeFromEnv}from"@kairo/worker/agent-runtime";import{hunterGatewayFromEnv,openAICompatibleGatewayFromEnv}from"@kairo/worker/model-gateway";import{BrandBrainBuilder}from"@kairo/worker/brand-brain-builder";import{isHunterDeepAnalysisOutput}from"@kairo/worker/hunter-shadow-lane-adapters";import{DrafterGenerationAdapter}from"./drafter-adapter";
import{HunterOrchestrator,isHunterJudgmentOutput}from"@kairo/worker/hunter";
import{ResearcherOrchestrator,buildFocusedResearchQuery,buildPublicEvidenceQuery,extractResearchUrls,isResearcherOutput}from"@kairo/worker/researcher";
import{StrategistOrchestrator,isStrategistOutput}from"@kairo/worker/strategist";
import{PgIdeaDevelopmentLock}from"./idea-development-lock";
import{deterministicFallbackAngles}from"./deterministic-angle-fallback";
import{SourceRoutingToolGateway}from"@kairo/worker/discovery-provider";
import{CrossrefResearchEvidenceProvider,OpenAlexResearchEvidenceProvider}from"@kairo/worker/research-evidence-adapters";
import{RetryingDiscoverySourceProvider}from"@kairo/worker/retrying-discovery-provider";
import{DiscoveryService}from"@kairo/domain/discovery-service";
import{ReviewService}from"@kairo/domain/review-service";
import{validateCarouselPlan}from"@kairo/domain/creative-formats";
import{PerformanceCollectionWorker}from"@kairo/worker/performance";
import{InstagramMetricCollector}from"@kairo/worker/instagram-insights";
import{InstagramConnectionService}from"./instagram-connection";
import{PgEncryptedChannelCredentialVault,PgInstagramConnectionRepository}from"./instagram-connection-postgres";
import{MetaInstagramOAuthClient}from"./meta-instagram-oauth";
import{registerInstagramConnectionRoutes}from"./instagram-connection-routes";
import{MetaDirectInstagramOAuthClient}from"./meta-direct-instagram-oauth";
import{MetaFacebookOAuthClient}from"./meta-facebook-oauth";
import{MetaChannelConnectionService}from"./meta-channel-connection";
import{registerBrandDnaReadinessRoutes}from"./brand-dna-readiness-routes";
import{PgMetaConnectionRepository}from"./meta-channel-connection-postgres";
import{registerMetaChannelConnectionRoutes}from"./meta-channel-connection-routes";
import{InstagramMetricCollectionRunner,PgMetricCollectionJobStore}from"./instagram-metric-runner";
import{PgInstagramInsightsStatusStore,registerInstagramInsightsRoutes}from"./instagram-insights-routes";
import{
  executeMarketingShadowEvidenceAttempt,
  marketingShadowEvidenceRequestFromEnv,
  PgMarketingShadowEvidenceRunStore,
  safeFailureKind,
}from"./marketing-shadow-evidence-run";
import{directModelProviderDiagnosticRequested,runDirectModelProviderDiagnostic}from"./direct-model-diagnostic";
import{PublicBrandReferenceHttpReader}from"./public-brand-reference";
import{KairoInstagramPublisher}from"@kairo/domain/instagram-publisher";
import{RepositoryInstagramPublishingOperations,StoredInstagramInsightsReader}from"./instagram-mcp-adapters";
import{MetaMcpToolHandler}from"./meta-mcp-tools";
import{registerMetaMcpRoutes}from"./meta-mcp-routes";
import{SimpleCreationService,type HunterPhotoPort}from"./simple-creation";import{renderTemplateMedia}from"./template-media";import{deterministicHunterHeadline}from"./hunter-caption";import{KairoService}from"@kairo/domain";import{PgSimpleCreationStore}from"./simple-creation-postgres";import{registerSimpleCreationRoutes}from"./simple-creation-routes";
import{homeMediaServiceFromEnv}from"./home-media-factory";
import{imageGeneratorFromEnv}from"./image-generator";
import{registerContentImageGenerationRoutes}from"./content-image-generation-routes";
import{BrandPresenterService}from"./brand-presenter";import{registerBrandPresenterRoutes}from"./brand-presenter-routes";
import{SimplePublishFlowService}from"@kairo/domain/simple-publish-flow";import{PgSimplePublishFlowRepository}from"./simple-publish-flow-postgres";import{registerSimplePublishFlowRoutes}from"./simple-publish-flow-routes";
import{registerExternalInstagramPostRoutes}from"./external-instagram-post-routes";
import{PgCommandSearchRepository}from"./command-search-postgres";import{registerCommandSearchRoutes}from"./command-search-routes";
import{PgBrandNotificationRepository}from"./brand-notifications-postgres";import{registerBrandNotificationRoutes}from"./brand-notifications-routes";
import{ConceptMockupAssetService}from"./concept-mockup-assets";import{registerConceptMockupAssetRoutes}from"./concept-mockup-asset-routes";
import{PgHunterOpportunityIntelligenceWriter}from"./hunter-opportunity-intelligence-postgres";import{executeHunterControlCapacityCheck,executeHunterShadowEvidenceRun,hunterControlCapacityCheckFromEnv,hunterShadowEvidenceRequestFromEnv,hunterShadowSearchCostUsdBySourceFromEnv}from"./hunter-shadow-evidence-run";

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const pool = new Pool({ connectionString: requiredEnv("DATABASE_URL"), connectionTimeoutMillis: 5_000, query_timeout: 15_000, statement_timeout: 15_000 });
const privateCarouselStorage=s3PrivateObjectStorageConfigFromEnv(process.env),legacyCarouselStorage=carouselObjectStorageConfig();
const carouselSigner=privateCarouselStorage?new S3TemporaryObjectSigner(privateCarouselStorage):legacyCarouselStorage?new HmacObjectStorageTemporarySigner(legacyCarouselStorage.publicBaseUrl,legacyCarouselStorage.signingSecret):undefined;
const conceptMockupAssets=new ConceptMockupAssetService(pool,privateCarouselStorage?new S3PrivateCreativeObjectStore(privateCarouselStorage):undefined,privateCarouselStorage?.provider,carouselSigner);
const coreStore=new PgKairoRepository(pool);
const discoveryStore=new PgDiscoveryRepository(pool);
const discoveryService=new DiscoveryService(discoveryStore);
const brandIntelligenceGraphStore=new PgBrandIntelligenceGraphStore(pool);
const hunterOpportunityIntelligenceWriter=new PgHunterOpportunityIntelligenceWriter(pool);
const researchStore=new PgResearchRepository(pool);
const campaignStore=new PgCampaignRepository(pool);
const reviewStore=new PgReviewRepository(pool);
const publishingStore=new PgPublishingRepository(pool);
const analyticsStore=new PgAnalyticsRepository(pool);
const groupStore=new PgChannelAccountGroupRepository(pool);
const contentAssetLibraryStore=new PgContentAssetLibraryRepository(pool);
const operationsStore=new PgOperationsRepository(pool);
const brandCreator=new PgBrandCreator(pool);
const telemetrySink=new PgOperationsTelemetrySink(pool,operationsStore);
const agentOutputValidators={
  "content-draft@1":(value:unknown)=>!!value&&typeof value==="object"&&typeof(value as{content?:unknown}).content==="string"&&Array.isArray((value as{supportingClaimIds?:unknown}).supportingClaimIds),
  "critic-review@1":(value:unknown)=>!!value&&typeof value==="object"&&typeof(value as{passed?:unknown}).passed==="boolean"&&typeof(value as{score?:unknown}).score==="number"&&Array.isArray((value as{findings?:unknown}).findings),
  "brand-brain-proposals@1":(value:unknown)=>!!value&&typeof value==="object"&&Array.isArray((value as{proposals?:unknown}).proposals),
  "hunter-opportunities@1":isHunterJudgmentOutput,
  "hunter-opportunities@2":isHunterJudgmentOutput,
  "hunter-deep-intelligence@1":isHunterDeepAnalysisOutput,
  "research-dossier@1":isResearcherOutput,
  "strategist-angles@1":isStrategistOutput,
  "marketing-carousel-plan@1":(value:unknown)=>{try{validateCarouselPlan(value as Parameters<typeof validateCarouselPlan>[0]);return true}catch{return false}},
};
const evidenceRequest=marketingShadowEvidenceRequestFromEnv();
const hunterShadowEvidenceRequest=hunterShadowEvidenceRequestFromEnv();
const hunterControlCapacityRequest=hunterControlCapacityCheckFromEnv();
const hunterShadowSearchCosts=hunterShadowSearchCostUsdBySourceFromEnv();
const evidenceStore=evidenceRequest?new PgMarketingShadowEvidenceRunStore(pool):undefined;
const directModelDiagnosticRequested=directModelProviderDiagnosticRequested();
const gateway=openAICompatibleGatewayFromEnv();
const directRuntime=gateway?new DirectModelRuntime({gateway,policy:request=>({qualityTier:"balanced",privacyClass:"brand-private",maxCostUsd:request.budget.maxCostUsd,maxOutputTokens:request.budget.maxOutputTokens,allowedProviders:[]}),validators:agentOutputValidators}):null;
const directModelDiagnosticRuntime=gateway&&directModelDiagnosticRequested?new DirectModelRuntime({gateway,policy:request=>({qualityTier:"balanced",privacyClass:"global-public",maxCostUsd:request.budget.maxCostUsd,maxOutputTokens:request.budget.maxOutputTokens,allowedProviders:[]}),validators:{"direct-model-diagnostic@1":(value:unknown)=>!!value&&typeof value==="object"&&!Array.isArray(value)&&(value as{ok?:unknown}).ok===true&&Object.keys(value as Record<string,unknown>).length===1}}):null;
const hermesRuntime=hermesBridgeRuntimeFromEnv(agentOutputValidators);
const sharedRuntime=hermesRuntime&&directRuntime?new AgentRuntimeRouter(hermesRuntime,directRuntime):(hermesRuntime??directRuntime??undefined);
// Dedicated Hunter supply: only when KAIRO_HUNTER_LLM_* is fully configured
// (explicit operator/spend decision). Hunter then bypasses the shared
// Hermes/shared-key quota; every other role is unchanged.
const hunterGateway=hunterGatewayFromEnv();
const hunterRuntime=hunterGateway?new DirectModelRuntime({gateway:hunterGateway,policy:request=>({qualityTier:"balanced",privacyClass:"brand-private",maxCostUsd:request.budget.maxCostUsd,maxOutputTokens:request.budget.maxOutputTokens,allowedProviders:[]}),validators:agentOutputValidators}):null;
const baseRuntime=sharedRuntime&&hunterRuntime?new RoleRoutingRuntime(sharedRuntime,{hunter:hunterRuntime}):sharedRuntime;
const runtime=baseRuntime?new ObservedAgentRuntime(baseRuntime,telemetrySink):undefined;
const contentGenerator=runtime?new DrafterGenerationAdapter(runtime):undefined;const criticEvaluator=runtime||process.env.KAIRO_VERIFIED_CAROUSEL_CRITIC?verifiedCarouselCritic({registration:process.env.KAIRO_VERIFIED_CAROUSEL_CRITIC,pin:process.env.KAIRO_VERIFIED_CAROUSEL_CRITIC_SHA256,fallback:runtime?new CriticEvaluationAdapter(runtime):undefined}):undefined;const brandBrainGenerator=runtime?new BrandBrainBuilder(runtime):undefined;
const hunterAgentRuntime=runtime??(hunterRuntime?new ObservedAgentRuntime(hunterRuntime,telemetrySink):undefined);
const hunter=hunterAgentRuntime?new HunterOrchestrator(createHunterToolGateway(),hunterAgentRuntime,discoveryService,configuredHunterSourceRegistry(),(diagnostic):void=>{app.log.warn({event:"hunter_dependency_failure",...diagnostic},"Hunter dependency degraded");},hunterOpportunityIntelligenceWriter):undefined;
const publicReferenceReader=new PublicBrandReferenceHttpReader({timeoutMs:10_000,maxBytes:2_000_000,maxRedirects:2});
const sharedSourceRouter=createSourceIntelligenceRouter({reader:publicReferenceReader});
const researchTools=createResearchToolGateway();
const researcher=runtime?new ResearcherOrchestrator(researchTools,runtime,researchStore):undefined;
const strategist=runtime?new StrategistOrchestrator(runtime,researchStore):undefined;
const ideaDevelopmentLock=new PgIdeaDevelopmentLock(pool);
const ideaDeveloper=researcher&&strategist?{
  async develop(input:{accountId:string;workspaceId:string;brandContextVersion:string;brandId:string;idea:{id:string;title:string;premise:string;source?:{type:"opportunity";opportunityId:string}|{type:"user"}}}){
   return ideaDevelopmentLock.run(input.brandId,input.idea.id,async()=>{
    let bundle=await researchStore.getIdeaBundle(input.accountId,input.brandId,input.idea.id);
    if(!bundle)throw new Error("Idea not found");
    if(!bundle.research){
      const explicitEvidence=await loadExplicitResearchEvidence(input.idea);
      const opportunityEvidence=input.idea.source?.type==="opportunity"
        ? await loadOpportunityResearchEvidence(input.accountId,input.brandId,input.idea.source.opportunityId)
        : [];
      const pinnedEvidence=[...new Map([...explicitEvidence,...opportunityEvidence].map((item)=>[item.sourceUrl,item])).values()];
      const publicResearchQuery=buildPublicEvidenceQuery(pinnedEvidence);
      await researcher.run({
        accountId:input.accountId,
        workspaceId:input.workspaceId,
        brandId:input.brandId,
        brandContextVersion:input.brandContextVersion,
        idea:input.idea,
        query:researchQuery(input.idea),
        ...(pinnedEvidence.length?{pinnedEvidence}:{}),
        ...(publicResearchQuery?{publicResearchQuery}:{}),
        maxEvidence:8,
      });
      bundle=await researchStore.getIdeaBundle(input.accountId,input.brandId,input.idea.id);
    }
    if(!bundle?.research)throw new Error("Research development did not persist a dossier");
    if(bundle.angles.length<2){
      try{
        await strategist.run({accountId:input.accountId,workspaceId:input.workspaceId,brandId:input.brandId,brandContextVersion:input.brandContextVersion,idea:input.idea,research:bundle.research});
      }catch{
        await researchStore.saveCandidateAngles(input.accountId,deterministicFallbackAngles({workspaceId:input.workspaceId,brandId:input.brandId,idea:input.idea,research:bundle.research}));
      }
    }
   });
  },
}:undefined;
const identityVerifier=new OidcJwtVerifier({
  issuer:requiredEnv("OIDC_ISSUER"),
  audience:requiredEnv("OIDC_AUDIENCE"),
  jwksUri:requiredEnv("OIDC_JWKS_URI"),
});
const workspaceControls = new WorkspaceControls(pool);
const requireBrandOwner = (accountId:string,brandId:string) => workspaceControls.requireBrandOwner(accountId,brandId);
const app = buildApp({
  requireBrandOwner,
  store:coreStore,
  discoveryStore,
  researchStore,
  ...(ideaDeveloper?{ideaDeveloper}:{}),
  campaignStore,
  reviewStore,
  publishingStore,
  publishingWorkerEnabled: process.env.KAIRO_INSTAGRAM_PUBLISHER_ENABLED?.trim() === "true",
  analyticsStore,
  learningStore:new PgLearningRepository(pool),
  ...(contentGenerator?{contentGenerator}:{}),
  ...(criticEvaluator?{criticEvaluator}:{}),
  identityVerifier,
  logger: true,
});
const simpleCreationStore=new PgSimpleCreationStore(pool);
const homeMediaService=homeMediaServiceFromEnv(simpleCreationStore.homeMedia);
const imageGenerator=imageGeneratorFromEnv();
const simpleCreationReviewer=criticEvaluator?new ReviewService(campaignStore,researchStore,reviewStore,criticEvaluator,undefined,(accountId,brandId)=>coreStore.listBrandBrainFields(accountId,brandId)):undefined;
registerBrandPresenterRoutes(app,{coreStore,identityVerifier,service:new BrandPresenterService(simpleCreationStore)});
registerContentImageGenerationRoutes(app,{coreStore,campaignStore,libraryStore:contentAssetLibraryStore,identityVerifier,...(homeMediaService?{homeMedia:homeMediaService}:{}),...(imageGenerator?{imageGenerator}:{})});
const simpleCreationWorkerId = `api-${randomUUID()}`;
let simpleCreationService:SimpleCreationService|undefined;let simpleCreationRunning=false;
const hunterPhoto:HunterPhotoPort|undefined=homeMediaService?{async attach({accountId,workspaceId,brandId,title,format,requestId}){
 const brand=await new KairoService(coreStore).getBrand(accountId,brandId).catch(()=>null);
 const fields=await coreStore.listBrandBrainFields(accountId,brandId).catch(()=>[]);
 const template=(headline:string)=>({id:format==="carousel"?"photo-hero-carousel":"photo-hero-post",brandName:brand?.name??"Your brand",headline,body:"",cta:"Visit us"});
 // Artwork headline is a deterministic sector phrase — the Hunter/
 // evidence title (often a competitor page title) never renders.
 const sector=fields.find((f)=>f.fieldKey==="identity.sector-pack-id"&&f.state==="confirmed")?.value;
 const offer=fields.filter((f)=>f.state==="confirmed"&&/identity\.(category|subsector|products-services|offers)/.test(f.fieldKey)).map((f)=>f.value).join(" ");
 const headline=deterministicHunterHeadline({title,sector,brandName:brand?.name,offer});
 const rendered=await renderTemplateMedia(homeMediaService,accountId,workspaceId,brandId,template(headline),`hunter-${requestId}`,undefined,fields)
  .catch(()=>renderTemplateMedia(homeMediaService,accountId,workspaceId,brandId,template(brand?.name??"Your brand"),`hunter-${requestId}`,undefined,fields));
 if(!rendered.mediaAssetIds.length||!rendered.stockAttribution)return null;
 return{mediaAssetIds:rendered.mediaAssetIds,attribution:rendered.stockAttribution};
}}:undefined;
if(ideaDeveloper){simpleCreationService=new SimpleCreationService(simpleCreationStore,researchStore,campaignStore,ideaDeveloper,undefined,undefined,contentGenerator,(accountId,brandId)=>coreStore.listBrandBrainFields(accountId,brandId),simpleCreationReviewer,hunterPhoto);}
registerHomeLinkAnalysisRoutes(app,{coreStore,identityVerifier,analyzer:new HomeLinkAnalyzer(new PublicBrandReferenceHttpReader({timeoutMs:4500,maxBytes:1_000_000,maxRedirects:2,includePublicPageMetadata:true}))});
registerSimpleCreationRoutes(app,{coreStore,identityVerifier,service:simpleCreationService,manualDraft:new ManualDraftService(campaignStore,simpleCreationStore.homeMedia,undefined,{campaigns:campaignStore,research:researchStore}),...(homeMediaService?{homeMedia:homeMediaService}:{}),trigger:()=>void collectSimpleCreationTick()});
registerWorkspaceControls(app,{coreStore,identityVerifier,controls:workspaceControls});
const billingConfig = sandboxBillingConfig(process.env);
const billing = new SandboxBillingStore(pool,billingConfig?.workspaceIds ?? new Set(),
  billingConfig ? new StripeSandboxBillingProvider(billingConfig) : undefined);
registerSandboxBilling(app,{coreStore,identityVerifier,billing,...(billingConfig ? {webhookSecret:billingConfig.webhookSecret} : {})});
registerBrandRoutes(app,{store:coreStore,creator:brandCreator,identityVerifier});
registerCommandSearchRoutes(app,{coreStore,identityVerifier,search:new PgCommandSearchRepository(pool)});
registerOperationsRoutes(app,{store:operationsStore,coreStore,identityVerifier,requireOwner:requireBrandOwner});
registerGuidedBrandBrainRoutes(app,{store:coreStore,identityVerifier,pool,...(brandBrainGenerator?{generator:brandBrainGenerator}:{})});
registerBrandDnaReadinessRoutes(app,{store:coreStore,identityVerifier});
const carouselStore=new PgCarouselStudioStore(pool,undefined,undefined,carouselSigner,(accountId,brandId)=>coreStore.listBrandBrainFields(accountId,brandId)),carouselRenderer=privateCarouselStorage?new CarouselRenderService(carouselStore,new S3PrivateCreativeObjectStore(privateCarouselStorage),privateCarouselStorage.provider,homeMediaService ? (accountId,brandId,id,workspaceId)=>homeMediaService.readCarouselPhoto(accountId,brandId,id,workspaceId) : undefined):undefined;
const weeklyPilot = readWeeklyPilot(process.env);
const weeklyInstagramBatches = weeklyPilot ? new PgWeeklyInstagramBatchRepository(pool) : undefined;
const weeklyInstagramCreation = weeklyInstagramBatches && simpleCreationService && contentGenerator
  ? new WeeklyInstagramCreation(weeklyInstagramBatches, new PgHunterClosedLoopStore(pool), simpleCreationService, () => void collectSimpleCreationTick(),
    carouselRenderer ? new WeeklyInstagramRender(campaignStore, researchStore, carouselStore, carouselRenderer, new PgWeeklyRenderAttempts(pool)) : undefined) : undefined;
const weeklyBriefs = registerHunterRecommendationRoutes(app,{store:coreStore,identityVerifier,graphStore:brandIntelligenceGraphStore,discovery:discoveryService,...(weeklyInstagramBatches ? { weeklyInstagramBatches } : {}),...(weeklyInstagramCreation ? { weeklyInstagramCreation } : {}),...(weeklyPilot ? {weeklyPilot} : {}),...(weeklyInstagramCreation && carouselRenderer && weeklyPilot ? {weeklyBriefStore:new PgWeeklyBriefStore(pool, weeklyPilot)} : {}),onOpportunityDeveloped:async({accountId,brandId,opportunityId})=>{await conceptMockupAssets.generate(accountId,brandId,opportunityId);},...(hunter?{runner:hunter}:{})});
registerChannelAccountGroupRoutes(app,{coreStore,groupStore,channelStore:publishingStore,identityVerifier});
registerContentAssetLibraryRoutes(app,{coreStore,libraryStore:contentAssetLibraryStore,identityVerifier});
registerContentAssetSelectionRoutes(app,{coreStore,campaignStore,libraryStore:contentAssetLibraryStore,identityVerifier});
const privateCarouselImportRoutes=(()=>{
  try { return privateCarouselRegistration({registration:process.env.KAIRO_PRIVATE_CAROUSEL_IMPORT,
    manifestPin:process.env.KAIRO_PRIVATE_CAROUSEL_MANIFEST_SHA256,storage:privateCarouselStorage,studio:carouselStore}); }
  catch { app.log.warn({event:"private_carousel_import_configuration_invalid"},"Private carousel import disabled"); return {}; }
})();
const verifiedCarouselSource=(()=>{
  try { return privateVerifiedCarouselSource({registration:process.env.KAIRO_VERIFIED_CAROUSEL_SOURCE,
    pin:process.env.KAIRO_VERIFIED_CAROUSEL_SOURCE_SHA256,store:new PgVerifiedCarouselSource(pool),
    prepare:(scope,contentVersionId,project)=>carouselStore.bootstrap(scope.accountId,scope.brandId,scope.campaignId,
      scope.assetId,"kairo-brand",{contentVersionId,project})}); }
  catch { app.log.warn({event:"verified_carousel_source_configuration_invalid"},"Verified carousel source disabled"); return undefined; }
})();
registerCarouselStudioRoutes(app,{coreStore,identityVerifier,store:carouselStore,verifiedSource:verifiedCarouselSource,
  ...privateCarouselImportRoutes,...(carouselRenderer?{renderer:carouselRenderer}:{}),...(homeMediaService?{requirePhoto:(accountId,brandId,id)=>homeMediaService.requireCarouselPhoto(accountId,brandId,id)}:{})});
registerConceptMockupAssetRoutes(app,{store:coreStore,identityVerifier,service:conceptMockupAssets});
registerSimplePublishFlowRoutes(app,{coreStore,identityVerifier,service:new SimplePublishFlowService(new PgSimplePublishFlowRepository(pool,carouselSigner))});
registerExternalInstagramPostRoutes(app,{pool,coreStore,identityVerifier});
registerBrandNotificationRoutes(app,{coreStore,identityVerifier,repository:new PgBrandNotificationRepository(pool),preferences:workspaceControls});

const googleDrive=googleDriveConfig();
let googleDriveService:GoogleDriveContentAssetService|undefined;
if(googleDrive){
  googleDriveService=new GoogleDriveContentAssetService({
    brands:coreStore,
    libraries:contentAssetLibraryStore,
    connections:new PgGoogleDriveConnectionRepository(pool),
    vault:new PgEncryptedContentAssetCredentialVault(pool,googleDrive.encryptionKey),
    oauth:new GoogleDriveOAuthClient(googleDrive.clientId,googleDrive.clientSecret,googleDrive.redirectUri),
    picker:{developerKey:googleDrive.pickerApiKey,appId:googleDrive.pickerAppId},
  });
}
registerGoogleDriveContentAssetRoutes(app,{coreStore,identityVerifier,requireOwner:requireBrandOwner,...(googleDriveService?{service:googleDriveService}:{})});
registerReadinessRoutes(app, {
  releaseSha: requiredEnv("KAIRO_RELEASE_SHA"),
  runtime: { render: process.env.RENDER, gitCommit: process.env.RENDER_GIT_COMMIT },
  check: async () => { await pool.query("select 1"); },
});
registerInstagramInsightsRoutes(app,{coreStore,identityVerifier,store:new PgInstagramInsightsStatusStore(pool)});
registerMetaMcpRoutes(app,{coreStore,identityVerifier,handler:new MetaMcpToolHandler(new KairoInstagramPublisher(new RepositoryInstagramPublishingOperations(publishingStore)),new StoredInstagramInsightsReader(analyticsStore))});

const meta=metaInstagramConfig();
let instagramMetricRunner:InstagramMetricCollectionRunner|undefined;
let instagramConnectionRepo:PgInstagramConnectionRepository|undefined;
if(meta){
  const vault=new PgEncryptedChannelCredentialVault(pool,meta.encryptionKey);
  instagramConnectionRepo=new PgInstagramConnectionRepository(pool);
  const connectionService=new InstagramConnectionService({
    brands:coreStore,
    publishing:publishingStore,
    knowledge:coreStore,
    repo:instagramConnectionRepo,
    vault,
    meta:new MetaInstagramOAuthClient(meta.appId,meta.appSecret,meta.graphVersion,meta.redirectUri),
  });
  registerInstagramConnectionRoutes(app,{coreStore,identityVerifier,requireOwner:requireBrandOwner,service:connectionService});
  const direct=metaDirectInstagramConfig(meta.graphVersion);
  // Meta channel routes (connect/disconnect/refresh analysis) must register
  // whenever Meta config exists. Direct Instagram Login is optional: gating
  // registration on it made refresh/disconnect 404 on Facebook-login-only
  // deployments even though publishing worked.
  registerMetaChannelConnectionRoutes(app,{coreStore,identityVerifier,requireOwner:requireBrandOwner,service:new MetaChannelConnectionService({
    brands:coreStore,
    publishing:publishingStore,
    knowledge:coreStore,
    repo:new PgMetaConnectionRepository(pool),
    vault,
    ...(direct?{directInstagram:new MetaDirectInstagramOAuthClient(direct.appId,direct.appSecret,direct.graphVersion,direct.redirectUri)}:{}),
    facebook:new MetaFacebookOAuthClient(meta.appId,meta.appSecret,meta.graphVersion,meta.redirectUri),
  })});
  instagramMetricRunner=new InstagramMetricCollectionRunner(
    new PgMetricCollectionJobStore(pool),
    new PerformanceCollectionWorker([new InstagramMetricCollector(vault,meta.graphVersion)]),
    `api-${process.pid}`,
  );
}

const port = Number(process.env.PORT ?? "4000");
const host = process.env.HOST ?? "0.0.0.0";
let metricTimer:NodeJS.Timeout|undefined;
let metricTickRunning=false;
let evidenceTimer:NodeJS.Timeout|undefined;
let evidenceTickRunning=false;
let evidenceTerminal=false;
let simpleCreationTimer:NodeJS.Timeout|undefined;
let weeklyBriefTimer:NodeJS.Timeout|undefined;
let processingWeeklyBrief=false;

try {
  await app.listen({ port, host });
  if(weeklyBriefs){
    weeklyBriefTimer=setInterval(async ()=>{
      if(processingWeeklyBrief)return;
      processingWeeklyBrief=true;
      try { await weeklyBriefs.runOnce(); }
      catch(error){ app.log.error({err:error}, "Weekly Instagram preparation failed"); }
      finally { processingWeeklyBrief=false; }
    },5_000);
    weeklyBriefTimer.unref();
  }
  if(simpleCreationService){void collectSimpleCreationTick();simpleCreationTimer=setInterval(()=>void collectSimpleCreationTick(),5_000);simpleCreationTimer.unref();}
  if(instagramMetricRunner){
    void collectMetricTick();
    metricTimer=setInterval(()=>void collectMetricTick(),60_000);
    metricTimer.unref();
  }
  if(directModelDiagnosticRequested){
    if(!directModelDiagnosticRuntime){
      app.log.error("KAIRO_DIRECT_MODEL_PROVIDER_DIAGNOSTIC_FAILED: DirectModelRuntime is not configured");
    }else{
      void runDirectModelProviderDiagnostic(directModelDiagnosticRuntime)
        .then(metadata=>app.log.warn({metadata},"KAIRO_DIRECT_MODEL_PROVIDER_DIAGNOSTIC_OK"))
        .catch(error=>app.log.error({err:error},"KAIRO_DIRECT_MODEL_PROVIDER_DIAGNOSTIC_FAILED"));
    }
  }
  if(evidenceRequest){
    if(!directRuntime){
      evidenceTerminal=true;
      app.log.error({runId:evidenceRequest.runId,releaseSha:evidenceRequest.releaseSha},"KAIRO_MARKETING_SHADOW_EVIDENCE_FAILED: DirectModelRuntime is not configured");
    }else{
      void collectEvidenceTick();
      evidenceTimer=setInterval(()=>void collectEvidenceTick(),5_000);
      evidenceTimer.unref();
    }
  }
  if(hunterShadowEvidenceRequest){
    if(!baseRuntime){
      app.log.error({runId:hunterShadowEvidenceRequest.runId,releaseSha:hunterShadowEvidenceRequest.releaseSha},"KAIRO_HUNTER_SHADOW_EVIDENCE_FAILED: base AgentRuntime is not configured");
    }else{
      void executeHunterShadowEvidenceRun({
        pool,
        store:coreStore,
        discovery:discoveryService,
        tools:createHunterToolGateway(),
        runtime:baseRuntime,
        sourceRegistry:configuredHunterSourceRegistry(),
        request:hunterShadowEvidenceRequest,
        searchCostUsdBySource:hunterShadowSearchCosts,
      }).then(evidence=>app.log.info({evidence},evidence.chunk ? "KAIRO_HUNTER_SHADOW_EVIDENCE_CHUNK_COMPLETE" : "KAIRO_HUNTER_SHADOW_EVIDENCE_COMPLETE"))
        .catch(error=>app.log.error({err:error,runId:hunterShadowEvidenceRequest.runId,releaseSha:hunterShadowEvidenceRequest.releaseSha},"KAIRO_HUNTER_SHADOW_EVIDENCE_FAILED"));
    }
  }
  if(hunterControlCapacityRequest){
    if(!baseRuntime){
      app.log.error({runId:hunterControlCapacityRequest.runId},"KAIRO_HUNTER_CONTROL_CAPACITY_CHECK_FAILED: base AgentRuntime is not configured");
    }else{
      void executeHunterControlCapacityCheck({
        pool,store:coreStore,discovery:discoveryService,tools:createHunterToolGateway(),
        runtime:baseRuntime,sourceRegistry:configuredHunterSourceRegistry(),
        request:hunterControlCapacityRequest,searchCostUsdBySource:hunterShadowSearchCosts,
      }).then(evidence=>app.log.warn({evidence},"KAIRO_HUNTER_CONTROL_CAPACITY_CHECK_COMPLETE"))
        .catch(()=>app.log.error({runId:hunterControlCapacityRequest.runId,releaseSha:hunterControlCapacityRequest.releaseSha},"KAIRO_HUNTER_CONTROL_CAPACITY_CHECK_FAILED"));
    }
  }
} catch (error) {
  app.log.error(error);
  await pool.end();
  process.exit(1);
}
async function collectSimpleCreationTick(){if(simpleCreationRunning||!simpleCreationService)return;simpleCreationRunning=true;try{for(let i=0;i<3&&await simpleCreationService.runOnce(simpleCreationWorkerId);i++);}catch(error){app.log.error({err:error},"simple creation runner failed");}finally{simpleCreationRunning=false;}}

async function collectMetricTick(){
  if(metricTickRunning||!instagramMetricRunner)return;
  metricTickRunning=true;
  try{
    const at=new Date().toISOString();
    await instagramConnectionRepo?.purgeExpiredPendingCredentials(at);
    await instagramConnectionRepo?.markExpiredConnectionsReconnectRequired(at);
    for(let i=0;i<5;i++)if(!(await instagramMetricRunner.runOnce()))break;
  }catch(error){app.log.error({err:error},"Instagram maintenance tick failed")}finally{metricTickRunning=false}
}

async function collectEvidenceTick(){
  if(evidenceTickRunning||evidenceTerminal||!evidenceRequest||!directRuntime||!evidenceStore)return;
  evidenceTickRunning=true;
  try{
    const result=await executeMarketingShadowEvidenceAttempt(evidenceStore,directRuntime,evidenceRequest);
    if(result.kind==="skipped"){
      if(result.priorStatus==="not-authorized")return;
      evidenceTerminal=true;
      stopEvidenceTimer();
      app.log.warn({runId:evidenceRequest.runId,releaseSha:evidenceRequest.releaseSha,priorStatus:result.priorStatus},"KAIRO_MARKETING_SHADOW_EVIDENCE_SKIPPED_ALREADY_CONSUMED");
      return;
    }
    evidenceTerminal=true;
    stopEvidenceTimer();
    app.log.info({
      runId:evidenceRequest.runId,
      releaseSha:evidenceRequest.releaseSha,
      persisted:true,
      pairCount:result.evidence.pairs.length,
      runtimeRoute:result.evidence.runtimeRoute,
    },"KAIRO_MARKETING_SHADOW_EVIDENCE_COMPLETE");
  }catch(error){
    const failureKind=safeFailureKind(error);
    let status:Awaited<ReturnType<PgMarketingShadowEvidenceRunStore["status"]>>|undefined;
    try{status=await evidenceStore.status(evidenceRequest.runId,evidenceRequest.releaseSha)}catch{}
    if(status==="authorized"){
      app.log.warn({runId:evidenceRequest.runId,releaseSha:evidenceRequest.releaseSha,failureKind},"KAIRO_MARKETING_SHADOW_EVIDENCE_CONTROL_RETRY");
      return;
    }
    if(status===undefined){
      app.log.error({runId:evidenceRequest.runId,releaseSha:evidenceRequest.releaseSha,failureKind},"KAIRO_MARKETING_SHADOW_EVIDENCE_CONTROL_CHECK_FAILED");
      return;
    }
    evidenceTerminal=true;
    stopEvidenceTimer();
    app.log.error({runId:evidenceRequest.runId,releaseSha:evidenceRequest.releaseSha,status,failureKind},"KAIRO_MARKETING_SHADOW_EVIDENCE_FAILED");
  }finally{evidenceTickRunning=false}
}

function stopEvidenceTimer(){if(evidenceTimer){clearInterval(evidenceTimer);evidenceTimer=undefined}}

async function shutdown(): Promise<void> {
  if(metricTimer)clearInterval(metricTimer);
  if(weeklyBriefTimer)clearInterval(weeklyBriefTimer);
  if(simpleCreationTimer)clearInterval(simpleCreationTimer);
  stopEvidenceTimer();
  await app.close();
  await pool.end();
}

process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());

function createResearchToolGateway(){
  const openAlexBase=new OpenAlexResearchEvidenceProvider({apiKey:process.env.OPENALEX_API_KEY});
  const crossrefBase=new CrossrefResearchEvidenceProvider({contactEmail:process.env.CROSSREF_CONTACT_EMAIL,userAgent:"Kairo/0.1"});
  const openAlex=new RetryingDiscoverySourceProvider(openAlexBase);
  const crossref=new RetryingDiscoverySourceProvider(crossrefBase);
  const fallback={
    async discover(request:Parameters<OpenAlexResearchEvidenceProvider["discover"]>[0]){
      const settled=await Promise.allSettled([openAlex.discover(request),crossref.discover(request)]);
      const evidence=settled.flatMap(result=>result.status==="fulfilled"?result.value:[]);
      const unique=[...new Map(evidence.map(item=>[item.sourceUrl,item])).values()].slice(0,request.maxResults);
      if(unique.length)return unique;
      const failed=settled.find(result=>result.status==="rejected");
      if(failed?.status==="rejected")throw failed.reason;
      return [];
    },
  };
  return new SourceRoutingToolGateway(fallback,{openalex:openAlex,crossref},sharedSourceRouter);
}

async function loadExplicitResearchEvidence(idea:{title:string;premise:string}){
  const urls=extractResearchUrls(idea);
  if(!urls.length)return[];
  const documents=await Promise.all(urls.map(async url=>(await sharedSourceRouter.fetch({url,scope:{visibility:"global-public"},timeoutMs:20_000})).document));
  return documents.map(document=>{
    const publisher=document.publisher??new URL(document.canonicalUrl).hostname.toLowerCase();
    const summary=[document.description,document.transcript,document.body].filter((value):value is string=>typeof value==="string"&&value.trim().length>0).join("\n").slice(0,8_000);
    return{
      title:document.title?.trim()||publisher,
      ...(summary?{summary}:{}),
      sourceUrl:document.canonicalUrl,
      platform:document.platform,
      publisher,
      retrievedAt:document.retrievedAt,
      provider:document.provider,
      providerVersion:document.providerVersion,
      contentHash:document.contentHash.replace(/^sha256:/,""),
    };
  });
}

function researchQuery(idea:{title:string;premise:string}){
  return buildFocusedResearchQuery(idea);
}

async function loadOpportunityResearchEvidence(accountId:string,brandId:string,opportunityId:string):Promise<DiscoveryEvidence[]>{
  const opportunity=await discoveryStore.getBrandOpportunity(accountId,brandId,opportunityId);
  return (opportunity?.evidenceSources??[]).map(source=>({
    title:source.title,
    ...(source.summary?{summary:source.summary}:{}),
    sourceUrl:source.sourceUrl,
    platform:"web",
    ...(source.publishedAt?{publishedAt:source.publishedAt}:{}),
    retrievedAt:source.retrievedAt,
    provider:source.provider,
  }));
}

function metaInstagramConfig(){
  const names=["META_APP_ID","META_APP_SECRET","META_GRAPH_VERSION","META_OAUTH_REDIRECT_URI","CHANNEL_CREDENTIAL_ENCRYPTION_KEY"] as const;
  const values=Object.fromEntries(names.map(name=>[name,process.env[name]?.trim()??""])) as Record<(typeof names)[number],string>;
  if(names.every(name=>!values[name]))return null;
  const missing=names.filter(name=>!values[name]);
  if(missing.length)throw new Error(`Meta Instagram configuration is incomplete: ${missing.join(", ")}`);
  return{appId:values.META_APP_ID,appSecret:values.META_APP_SECRET,graphVersion:values.META_GRAPH_VERSION,redirectUri:values.META_OAUTH_REDIRECT_URI,encryptionKey:values.CHANNEL_CREDENTIAL_ENCRYPTION_KEY};
}

function carouselObjectStorageConfig(){
  const publicBaseUrl=process.env.OBJECT_STORAGE_PUBLIC_BASE_URL?.trim()??"",signingSecret=process.env.OBJECT_STORAGE_SIGNING_SECRET?.trim()??"";
  if(!publicBaseUrl&&!signingSecret)return null;
  if(!publicBaseUrl||!signingSecret)throw new Error("Carousel object-storage signing configuration is incomplete");
  return{publicBaseUrl,signingSecret};
}

function metaDirectInstagramConfig(graphVersion:string){
  const names=["META_INSTAGRAM_APP_ID","META_INSTAGRAM_APP_SECRET","META_INSTAGRAM_OAUTH_REDIRECT_URI"] as const;
  const values=Object.fromEntries(names.map(name=>[name,process.env[name]?.trim()??""])) as Record<(typeof names)[number],string>;
  if(names.every(name=>!values[name]))return null;
  const missing=names.filter(name=>!values[name]);
  if(missing.length)throw new Error(`Meta Instagram Login configuration is incomplete: ${missing.join(", ")}`);
  return{appId:values.META_INSTAGRAM_APP_ID,appSecret:values.META_INSTAGRAM_APP_SECRET,redirectUri:values.META_INSTAGRAM_OAUTH_REDIRECT_URI,graphVersion};
}

function googleDriveConfig(){
  const names=["GOOGLE_DRIVE_CLIENT_ID","GOOGLE_DRIVE_CLIENT_SECRET","GOOGLE_DRIVE_OAUTH_REDIRECT_URI","GOOGLE_DRIVE_PICKER_API_KEY","GOOGLE_DRIVE_PICKER_APP_ID","CONTENT_ASSET_CREDENTIAL_ENCRYPTION_KEY"] as const;
  const values=Object.fromEntries(names.map(name=>[name,process.env[name]?.trim()??""])) as Record<(typeof names)[number],string>;
  if(names.every(name=>!values[name]))return null;
  const missing=names.filter(name=>!values[name]);
  if(missing.length)throw new Error(`Google Drive Content Asset configuration is incomplete: ${missing.join(", ")}`);
  return{clientId:values.GOOGLE_DRIVE_CLIENT_ID,clientSecret:values.GOOGLE_DRIVE_CLIENT_SECRET,redirectUri:values.GOOGLE_DRIVE_OAUTH_REDIRECT_URI,pickerApiKey:values.GOOGLE_DRIVE_PICKER_API_KEY,pickerAppId:values.GOOGLE_DRIVE_PICKER_APP_ID,encryptionKey:values.CONTENT_ASSET_CREDENTIAL_ENCRYPTION_KEY};
}
