import type { ManualDraftService } from "./manual-draft";
import type{FastifyInstance,FastifyReply,FastifyRequest}from"fastify";
import{KairoService,type KairoRepository}from"@kairo/domain";
import type{IdentityVerifier}from"./auth";
import type{BeginHomeMediaUploadInput,HomeMediaService}from"./home-media";
import{SimpleCreationService,type StartSimpleCreationInput}from"./simple-creation";
import{renderTemplateMedia}from"./template-media";
import{clinicStockQueries,searchSectorUnsplash,unsplashConfigFromEnv}from"./unsplash-stock";
import type{DemoSector}from"./pexels-stock";
import{mediaQueriesForItem,packFromFields}from"@kairo/domain/typed-fact";

export function registerSimpleCreationRoutes(app:FastifyInstance,d:{
  coreStore:KairoRepository;
  identityVerifier:IdentityVerifier;
  service?:SimpleCreationService;
  manualDraft?:ManualDraftService;
  homeMedia?:HomeMediaService;
  trigger?:()=>void;
}){
 const core=new KairoService(d.coreStore);
 app.post<{Params:{brandId:string};Body:StartSimpleCreationInput}>("/api/v1/brands/:brandId/simple-creations",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;const b=await core.getBrand(a.id,q.params.brandId);if(!d.service)return r.status(503).send({detail:"AI creation is not configured. You can still save a written draft."});const value=await d.service.start(a.id,b.workspaceId,b.id,q.body??({}as StartSimpleCreationInput));d.trigger?.();return r.status(202).send(await d.service.get(a.id,b.id,value.id));});
 app.get<{Params:{brandId:string;creationId:string}}>("/api/v1/brands/:brandId/simple-creations/:creationId",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;if(!d.service)return r.status(503).send({detail:"AI creation is not configured."});return d.service.get(a.id,q.params.brandId,q.params.creationId);});

 app.get<{Params:{brandId:string;requestId:string}}>("/api/v1/brands/:brandId/simple-creation-requests/:requestId", async(q,r)=>{
   const a=await auth(q,r,core,d.identityVerifier);if(!a)return;
   const b=await core.getBrand(a.id,q.params.brandId);
   if(!d.service)return r.status(503).send({detail:"AI creation is not configured."});
   return d.service.getByRequestId(a.id,b.workspaceId,b.id,q.params.requestId);
 });

 app.get<{Params:{brandId:string}}>("/api/v1/brands/:brandId/manual-draft-sources", async (q, r) => {
   const a = await auth(q, r, core, d.identityVerifier);
   if (!a) return;
   const brand = await core.getBrand(a.id, q.params.brandId);
   if (!d.manualDraft) return r.status(503).send({ detail: "Draft sources are unavailable." });
   return d.manualDraft.listSources(a.id, brand.id);
 });
 app.post<{ Params: { brandId: string }; Body: Record<string, unknown> }>("/api/v1/brands/:brandId/manual-drafts", async (q, r) => {
   const a = await auth(q, r, core, d.identityVerifier);
   if (!a) return;
   const brand = await core.getBrand(a.id, q.params.brandId);
   if (!d.manualDraft) return r.status(503).send({ detail: "Manual draft saving is unavailable." });
   const body={...(q.body??{})};
   if(body.template!==undefined){
     if(!d.homeMedia) return r.status(503).send({detail:"Template media rendering is unavailable: private media storage is not configured."});
     const brandFields=await core.listBrandBrain(a.id,brand.id).catch(()=>[]);
     // Whole saved draft enters the truth gate (title+caption), not
     // only template body. OLD PATH DISABLED: template payload alone.
     const template={...(body.template as Record<string,unknown>),caption:body.caption,title:body.title};
     const rendered=await renderTemplateMedia(d.homeMedia,a.id,brand.workspaceId,brand.id,template,String(body.requestId??""),undefined,brandFields);
     body.mediaAssetIds=rendered.mediaAssetIds; delete body.template;
     if(rendered.stockAttribution&&typeof body.caption==="string"&&!body.caption.includes(rendered.stockAttribution))body.caption=`${body.caption.trim()}\n\nSample imagery · ${rendered.stockAttribution}`;
     const saved=await d.manualDraft.save(a.id,brand.workspaceId,brand.id,body);
     return r.status(201).send({...saved,templateMedia:{coverMediaId:rendered.coverMediaId,attached:rendered.mediaAssetIds.length>0,format:rendered.format,engine:rendered.engine,...(rendered.designId?{designId:rendered.designId}:{}),...(rendered.fallbackReason?{fallbackReason:rendered.fallbackReason}:{}),brandPhotoUsed:rendered.brandPhotoUsed??false}});
   }
   return r.status(201).send(await d.manualDraft.save(a.id, brand.workspaceId, brand.id, body));
 });

 app.get<{Params:{brandId:string};Querystring:{count?:string}}>("/api/v1/brands/:brandId/stock-photos", async (q, r) => {
   const a = await auth(q, r, core, d.identityVerifier); if (!a) return;
   const brand = await core.getBrand(a.id, q.params.brandId);
   const config = unsplashConfigFromEnv();
   if (!config) return { connected:false, provider:"unsplash", assets:[], detail:"KAIRO_UNSPLASH_ACCESS_KEY not set" };
   const fields = await core.listBrandBrain(a.id, brand.id).catch(()=>[]);
   // Suggested pack/category is enough for labelled sample media;
   // confirmed-only left blocked brands placeholder after reload.
   const pack = packFromFields(fields,brand.name);
   const map:Record<string,DemoSector>={clinics:"clinics","dental-aesthetics":"clinics",healthcare:"clinics",hotels:"hotels","hotels-experiences":"hotels",hospitality:"restaurants",restaurants:"restaurants","restaurants-cafes":"restaurants","real-estate":"real-estate","salons-spas":"salons-spas-fitness","fitness-coaching":"salons-spas-fitness",salons:"salons-spas-fitness"};
   const sector = map[pack]; if(!sector) return {connected:true,provider:"unsplash",assets:[],detail:"Sector unknown — no sample photo guessed"};
   const count = Math.min(6, Math.max(1, Number(q.query.count)||3));
   const item=fields.find(f=>f.fieldKey==="identity.products-services"&&f.state==="confirmed")?.value??"";
   try { const {assets}=await searchSectorUnsplash(sector,count,config,undefined,mediaQueriesForItem(pack,item).length?mediaQueriesForItem(pack,item):clinicStockQueries(brand.name,fields));
     return {connected:true,provider:"unsplash",sector,assets:assets.map(x=>({id:x.providerId,url:x.url,attribution:x.attribution,photographer:x.photographer,photographerUrl:x.photographerUrl,attributionUrl:x.attributionUrl,label:x.label}))};
   } catch(e){ return r.status(502).send({connected:true,provider:"unsplash",assets:[],detail:e instanceof Error?e.message:"Unsplash search failed"}); }
 });
 app.get<{Params:{brandId:string}}>("/api/v1/brands/:brandId/home-media",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;await core.getBrand(a.id,q.params.brandId);if(!d.homeMedia)return unavailable(r,q.id);return d.homeMedia.list(a.id,q.params.brandId);});
 app.post<{Params:{brandId:string};Body:BeginHomeMediaUploadInput}>("/api/v1/brands/:brandId/home-media/uploads",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;const b=await core.getBrand(a.id,q.params.brandId);if(!d.homeMedia)return unavailable(r,q.id);return r.status(201).send(await d.homeMedia.begin(a.id,b.workspaceId,b.id,q.body??({}as BeginHomeMediaUploadInput)));});
 app.post<{Params:{brandId:string;mediaAssetId:string}}>("/api/v1/brands/:brandId/home-media/uploads/:mediaAssetId/complete",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;await core.getBrand(a.id,q.params.brandId);if(!d.homeMedia)return unavailable(r,q.id);return d.homeMedia.complete(a.id,q.params.brandId,q.params.mediaAssetId);});
}
function unavailable(r:FastifyReply,id:string){return r.status(503).send({type:"about:blank",title:"Media unavailable",status:503,detail:"Kairo private media storage is not configured right now.",code:"media_unavailable",correlationId:id});}
async function auth(q:FastifyRequest,r:FastifyReply,s:KairoService,v:IdentityVerifier){const i=await v.verify(q.headers.authorization);if(!i){await r.status(401).send({title:"Unauthorized",status:401,code:"unauthorized",correlationId:q.id});return null;}return s.establishSession(i);}
