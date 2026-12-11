import type{FastifyInstance,FastifyReply,FastifyRequest}from"fastify";
import{DomainValidationError,KairoService,ResourceNotFoundError,type KairoRepository}from"@kairo/domain";
import type{CarouselProject}from"@kairo/domain/carousel-project";
import type{IdentityVerifier}from"./auth";
import{PgCarouselStudioStore,type RenderedVersionInput}from"./carousel-studio-postgres";
import type{CarouselRenderService}from"./carousel-render-service";
import type{PrivateCarouselImportService}from"./carousel-import-service";
import type{readPrivateImportedSlide}from"./carousel-import-review";
import type{privateVerifiedCarouselSource}from"./verified-carousel-source-registration";

type Scope={brandId:string;campaignId:string;assetId:string};
type PrivateImport={
 scope:Parameters<PrivateCarouselImportService["stage"]>[0];
 stage:PrivateCarouselImportService["stage"];
};
export function registerCarouselStudioRoutes(app:FastifyInstance,deps:{coreStore:KairoRepository;identityVerifier:IdentityVerifier;store:PgCarouselStudioStore;renderer?:CarouselRenderService; privateImport?:PrivateImport; verifiedSource?:ReturnType<typeof privateVerifiedCarouselSource>; readPendingSlide?:(query:Parameters<typeof readPrivateImportedSlide>[2])=>ReturnType<typeof readPrivateImportedSlide>; requirePhoto?:(accountId:string,brandId:string,id:string)=>Promise<void>}){const core=new KairoService(deps.coreStore);
 app.get<{Params:Scope;Querystring:{approvedRenderVersionId?:string}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
  const review=await deps.store.getReview(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,request.query.approvedRenderVersionId);
  const target=deps.privateImport?.scope;
  const importAvailable=target?.accountId===account.id && target.brandId===request.params.brandId &&
    target.projectId===review.id && !["ready","approved"].includes(review.status);
  const privateImport=Boolean(deps.readPendingSlide && review.status==="rendering" && /^carousel-import-[a-f0-9]{64}$/.test(review.renderVersionId));
  if(importAvailable || privateImport) return reply.header("Cache-Control","private, no-store").send({
    ...review,...(importAvailable?{importAvailable:true}:{}),...(privateImport?{privateImport:true}:{}),
  });
  return review;
 });
 app.get<{Params:{brandId:string}}>("/api/v1/brands/:brandId/carousel-thumbnails",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
  return reply.header("Cache-Control","private, no-store").send(await deps.store.listContentThumbnails(account.id,request.params.brandId));
 });
 if(deps.readPendingSlide) app.get<{Params:{brandId:string;projectId:string;versionId:string;position:string}}>(
  "/api/v1/brands/:brandId/carousel-projects/:projectId/import-preview/:versionId/:position",async(request,reply)=>{
   const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
   const {position,...scope}=request.params;
   if(!/^[0-9]$/.test(position)||!/^carousel-import-[a-f0-9]{64}$/.test(scope.versionId))throw new DomainValidationError("Invalid private slide identifier");
   const image=await deps.readPendingSlide!({...scope,accountId:account.id,position:Number(position)});
   return reply.header("Cache-Control",image.cacheControl).header("X-Content-Type-Options","nosniff").type(image.mimeType).send(image.bytes);
 });
 if(deps.verifiedSource){
  const source=deps.verifiedSource;
  const path="/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/verified-source";
  const authorized=(accountId:string,target:Scope)=>source.scope.accountId===accountId &&
    source.scope.brandId===target.brandId && source.scope.campaignId===target.campaignId && source.scope.assetId===target.assetId;
  app.get<{Params:Scope}>(path,async(request,reply)=>{
   const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
   if(!authorized(account.id,request.params))throw new ResourceNotFoundError("Verified source not found");
   return reply.header("Cache-Control","private, no-store").send({available:true});
  });
  app.post<{Params:Scope;Body:unknown}>(path,{bodyLimit:1024},async(request,reply)=>{
   const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
   if(!authorized(account.id,request.params))throw new ResourceNotFoundError("Verified source not found");
   const body=request.body;
   if(!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).length)
    throw new DomainValidationError("This operation accepts no draft or source data.");
   return reply.header("Cache-Control","private, no-store").send(await source.attach());
  });
 }
 const providedImport=deps.privateImport;
 if(providedImport){
  const importScope={...providedImport.scope};
  app.post<{Params:{brandId:string;projectId:string};Body:unknown}>(
   "/api/v1/brands/:brandId/carousel-projects/:projectId/import-preview",
   {bodyLimit:16_010_000,onRequest:async(request,reply)=>{
    const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
    const {brandId,projectId}=request.params;
    if(account.id!==importScope.accountId||brandId!==importScope.brandId||projectId!==importScope.projectId)
     throw new ResourceNotFoundError("Private carousel import not found");
   }},
   async(request,reply)=>{
    const slides=decodePrivateImport(request.body);
    const pending=await providedImport.stage(importScope,slides);
    return reply.status(201).header("Cache-Control","private, no-store").send(pending);
   });
 }
 app.post<{Params:Scope;Body:{templateId?:unknown}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/bootstrap",async(request,reply)=>{
  const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;
  const {brandId,campaignId,assetId}=request.params;
  const templateId=request.body?.templateId;
  const registered=deps.verifiedSource;
  if(templateId===undefined&&registered?.prepareStudio&&registered.scope.accountId===account.id&&
    registered.scope.brandId===brandId&&registered.scope.campaignId===campaignId&&registered.scope.assetId===assetId){
    await registered.attach();
    return reply.status(201).send(await deps.store.getReview(account.id,brandId,campaignId,assetId));
  }
  if(templateId===undefined)return reply.status(201).send(await deps.store.bootstrap(account.id,brandId,campaignId,assetId));
  if(templateId!=="kairo-brand"&&templateId!=="kairo-editorial-v1")throw new DomainValidationError("Choose a supported carousel template.");
  return reply.status(201).send(await deps.store.bootstrap(account.id,brandId,campaignId,assetId,templateId));
 });
 app.post<{Params:Scope;Body:{contentVersionId:string;project:CarouselProject;templateId:string;style?:Record<string,unknown>}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return reply.status(201).send(await deps.store.upsert(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,request.body))});
 app.post<{Params:Scope;Body:{expectedAssetVersion:number;headline:string;body:string}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/slides",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return reply.status(201).send(await deps.store.addSlide(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,version(request.body?.expectedAssetVersion),request.body))});
 app.patch<{Params:Scope&{slideId:string};Body:{expectedAssetVersion:number;headline:string;body:string}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/slides/:slideId/text",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return deps.store.editText(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,request.params.slideId,version(request.body?.expectedAssetVersion),request.body)});
 app.patch<{Params:Scope&{slideId:string};Body:{expectedAssetVersion:number;imageAssetId:string|null}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/slides/:slideId/image",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;const {brandId,campaignId,assetId,slideId}=request.params;const expected=version(request.body?.expectedAssetVersion),photo=request.body?.imageAssetId;if(photo!==null){if(typeof photo!=="string"||!photo.trim())throw new DomainValidationError("Choose a Brand photo or remove the current photo.");if(!deps.requirePhoto)throw new DomainValidationError("Brand photo selection is unavailable.");await deps.requirePhoto(account.id,brandId,photo);}return deps.store.replaceImage(account.id,brandId,campaignId,assetId,slideId,expected,photo)});
 app.post<{Params:Scope;Body:{expectedAssetVersion:number;slideIds:string[]}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/slides/reorder",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return deps.store.reorder(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,version(request.body?.expectedAssetVersion),request.body?.slideIds??[])});
 app.patch<{Params:Scope;Body:{expectedAssetVersion:number;slideIds:string[]}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/slides/reorder",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return deps.store.reorder(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,version(request.body?.expectedAssetVersion),request.body?.slideIds??[])});
 app.post<{Params:Scope&{slideId:string};Body:{expectedAssetVersion:number;instruction?:string}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/slides/:slideId/regenerate",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return reply.status(202).send(await deps.store.requestRegeneration(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,request.params.slideId,version(request.body?.expectedAssetVersion),request.body?.instruction))});
 app.patch<{Params:Scope;Body:{expectedAssetVersion:number;templateId:string;style:Record<string,unknown>}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/style",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return deps.store.changeStyle(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,version(request.body?.expectedAssetVersion),request.body)});
 app.post<{Params:Scope;Body:{expectedAssetVersion:number;templateId:string;style?:Record<string,unknown>;styleId?:string}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/style",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return deps.store.changeStyle(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,version(request.body?.expectedAssetVersion),{templateId:request.body.templateId,style:request.body.style??{styleId:request.body.styleId??"default"}})});
 app.post<{Params:Scope;Body:{expectedAssetVersion:number;renderVersionId:string}}>("/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/carousel-review/approve",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return reply.status(201).send(await deps.store.approve(account.id,request.params.brandId,request.params.campaignId,request.params.assetId,version(request.body?.expectedAssetVersion),request.body.renderVersionId))});
 app.post<{Params:{brandId:string;projectId:string};Body:RenderedVersionInput}>("/api/v1/brands/:brandId/carousel-projects/:projectId/rendered-asset-versions",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return reply.status(201).send(await deps.store.saveRenderedVersion(account.id,request.params.brandId,request.params.projectId,request.body))});
 app.post<{Params:{brandId:string;projectId:string};Body:{expectedAssetVersion:number}}>("/api/v1/brands/:brandId/carousel-projects/:projectId/render",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;if(!deps.renderer)throw new DomainValidationError("Production Carousel rendering is not configured");return reply.status(201).send(await deps.renderer.render(account.id,request.params.brandId,request.params.projectId,version(request.body?.expectedAssetVersion)))});
 app.post<{Params:{brandId:string;projectId:string;versionId:string};Body:{expiresInSeconds?:number}}>("/api/v1/brands/:brandId/carousel-projects/:projectId/rendered-asset-versions/:versionId/temporary-delivery",async(request,reply)=>{const account=await auth(request,reply,core,deps.identityVerifier);if(!account)return;return deps.store.temporaryDelivery(account.id,request.params.brandId,request.params.projectId,request.params.versionId,request.body?.expiresInSeconds??900)});
}
function version(value:unknown){if(!Number.isInteger(value)||Number(value)<1)throw new DomainValidationError("expectedAssetVersion must be a positive integer");return Number(value)}
async function auth(request:FastifyRequest,reply:FastifyReply,core:KairoService,verifier:IdentityVerifier){const identity=await verifier.verify(request.headers.authorization);if(!identity){await reply.status(401).send({type:"about:blank",title:"Unauthorized",status:401,detail:"Authentication is required",code:"unauthorized",correlationId:request.id});return null}return core.establishSession(identity)}


// Authorization is checked before JSON parsing. The request supplies only bytes and order, never hashes,
// approval, or a destination: those come from the separate trusted server registration.
function decodePrivateImport(value:unknown){
 const body=value as {slides?:unknown}|null;
 if(!body||typeof body!=="object"||Object.keys(body).length!==1||!Array.isArray(body.slides)||
     body.slides.length<2||body.slides.length>10)throw new DomainValidationError("Provide 2 to 10 private carousel slides.");
 let total=0;
 const seen=new Set<string>();
 return body.slides.map(item=>{
  const slide=item as {slideId?:unknown;jpegBase64?:unknown}|null;
  if(!slide||typeof slide!=="object"||Object.keys(slide).length!==2||typeof slide.slideId!=="string"||
     !slide.slideId||slide.slideId.trim()!==slide.slideId||slide.slideId.length>300||seen.has(slide.slideId)||
     typeof slide.jpegBase64!=="string"||!slide.jpegBase64.length||slide.jpegBase64.length>2_666_668||
     slide.jpegBase64.length%4!==0) throw new DomainValidationError("Invalid private carousel slide.");
  const bytes=Buffer.from(slide.jpegBase64,"base64");
  if(!bytes.length||bytes.length>2_000_000||(total+=bytes.length)>12_000_000||
     bytes.toString("base64")!==slide.jpegBase64)throw new DomainValidationError("Invalid private carousel slide bytes.");
  seen.add(slide.slideId);
  return {slideId:slide.slideId,bytes};
 });
}
