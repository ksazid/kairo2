import { firstWeekReceipt, firstWeekDraftIds, parseFirstWeekSelection, type FirstWeekPersistence } from "./first-week-save-contract";
import { firstWeekServerEnabled, manualDraftContext, resolveFirstWeekPlan, resolveFirstWeekSave } from "./first-week-plan";
import type { ManualDraftService } from "./manual-draft";
import type{FastifyInstance,FastifyReply,FastifyRequest}from"fastify";
import{displayBrandName,foreignProperName,identityNameAllowlist,KairoService,type KairoRepository}from"@kairo/domain";
import type{IdentityVerifier}from"./auth";
import type{BeginHomeMediaUploadInput,HomeMediaService}from"./home-media";
import{SimpleCreationService,type StartSimpleCreationInput}from"./simple-creation";
import{isBrandDomainPhotoUrl,renderTemplateMedia,sharedAssetFetch}from"./template-media";
import{clinicStockQueries,searchSectorUnsplash,unsplashConfigFromEnv}from"./unsplash-stock";
import{pexelsConfigFromEnv,searchSectorStock,type DemoSector}from"./pexels-stock";
import{decodePreviewMedia,encodePreviewMedia,isUsableMediaUrl,mediaQueriesForItem,packFromFields,rankMediaUrls}from"@kairo/domain/typed-fact";
import{sanitizeStockAttribution}from"@kairo/domain/media-source";

export function registerSimpleCreationRoutes(app:FastifyInstance,d:{
  coreStore:KairoRepository;
  identityVerifier:IdentityVerifier;
  service?:SimpleCreationService;
  manualDraft?:ManualDraftService;
  homeMedia?:HomeMediaService;
  renderTemplate?:typeof renderTemplateMedia;
  firstWeekPersistence?:FirstWeekPersistence;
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
 // Humaz opts into a separate version-bound draft contract. The legacy
 // Kairo2 frontend and activation DTO remain untouched by the feature flag.
 app.get<{Params:{brandId:string}}>("/api/v1/brands/:brandId/first-week-plan",async(q,r)=>{
   const a=await auth(q,r,core,d.identityVerifier);if(!a)return;
   const brand=await core.getBrand(a.id,q.params.brandId);
   if(!firstWeekServerEnabled())return r.status(503).send({detail:"First-week preview preparation is not enabled.",code:"first_week_unavailable"});
   return resolveFirstWeekPlan(brand,await core.listBrandBrain(a.id,brand.id));
 });
 app.post<{Params:{brandId:string};Body:Record<string,unknown>}>("/api/v1/brands/:brandId/first-week-drafts",async(q,r)=>{
   const a=await auth(q,r,core,d.identityVerifier);if(!a)return;
   const brand=await core.getBrand(a.id,q.params.brandId);
   if(!firstWeekServerEnabled()||!d.manualDraft)return r.status(503).send({detail:"Reliable first-week saving is not configured.",code:"first_week_unavailable"});
   const body=q.body;
   if(!body||typeof body!=="object"||Array.isArray(body))
     return r.status(409).send({detail:"This first-week preview changed or is unavailable. Refresh before saving.",code:"first_week_stale"});
   const requested=parseFirstWeekSelection(brand.id,body);
   if(!requested)return r.status(409).send({detail:"This first-week preview changed or is unavailable. Refresh before saving.",code:"first_week_stale"});
   if(!d.firstWeekPersistence||!d.homeMedia)return r.status(503).send({detail:"Reliable first-week saving is not configured.",code:"first_week_unavailable"});
   const persistence=d.firstWeekPersistence, media=d.homeMedia, save=d.manualDraft;
   const work=await persistence.withFirstWeekSaveLock(a.id,brand.workspaceId,brand.id,requested,async()=>{
     // An already-committed exact selection is historical receipt
     // retrieval, not a new draft. It remains safe after a fact edit.
     const receipt=await persistence.findFirstWeekReceipt(a.id,brand.workspaceId,brand.id,requested);
     if(receipt){
       // A DB attachment alone is not proof the object is readable.
       // Verify the exact historical JPEG, but never regenerate it.
       try{
         if(await media.readReadyFirstWeekArtwork(a.id,brand.id,brand.workspaceId,receipt.templateMedia.coverMediaId))return {status:201,body:receipt};
       }catch{/* unchanged receipt, unavailable artwork */}
       return {status:503,body:{detail:"The saved first-week artwork is unavailable. Retry to check the same draft; it will not be regenerated.",code:"artwork_unavailable"}};
     }
     const [currentBrand,fields]=await Promise.all([core.getBrand(a.id,brand.id),core.listBrandBrain(a.id,brand.id)]);
     const exact=resolveFirstWeekSave(currentBrand,fields,body);
     if(!exact)return {status:409,body:{detail:"This first-week preview changed or is unavailable. Refresh before saving.",code:"first_week_stale"}};
     try{
       // Recovery covers a renderer that persisted media before the
       // HTTP response/DB commit was lost. Verify existing bytes rather
       // than generate a replacement. No DB metadata = fresh attempt.
       const recovered=await media.readReadyFirstWeekArtwork(a.id,brand.id,brand.workspaceId,exact.artworkId);
       if(!recovered){
         const template={...exact.body.template,caption:exact.body.caption,title:exact.body.title};
         // No detached Promise.race here: a retry cannot begin while
         // the previous provider/upload is still active. This text-only
         // path uses local Satori and the existing 8s upload timeout.
         const rendered=await (d.renderTemplate??renderTemplateMedia)(media,a.id,brand.workspaceId,brand.id,template,requested.requestId,undefined,fields,{exactTextArtwork:true,canvixConfig:null});
         if(rendered.mediaAssetIds.length!==1||rendered.mediaAssetIds[0]!==exact.artworkId||rendered.coverMediaId!==exact.artworkId||
           rendered.stockAttribution||rendered.brandPhotoUsed||rendered.engine!=="satori"||rendered.mediaSource&&rendered.mediaSource!=="none")
           return {status:503,body:{detail:"Exact first-week artwork unavailable. Retry this preview.",code:"artwork_unavailable"}};
       }
     }catch{
       return {status:503,body:{detail:"Exact first-week artwork unavailable. Retry this preview.",code:"artwork_unavailable"}};
     }
     const {template:_,...copy}=exact.body;
     // The repository rechecks this same selection under the shared
     // Brand-fact lock in the campaign/version write transaction.
     // Stored version provenance is the durable replay receipt.
     const saved=await save.save(a.id,brand.workspaceId,brand.id,{...copy,...manualDraftContext(currentBrand,fields),__exactFirstWeek:true,__mediaSource:null,mediaAssetIds:[exact.artworkId]},requested);
     const {versionId}=firstWeekDraftIds(a.id,brand.workspaceId,brand.id,requested.requestId);
     return {status:201,body:firstWeekReceipt({...saved,versionId},exact.artworkId)};
   });
   if(!work.acquired&&work.reason==="session-pool-required")return r.status(503).send({detail:"Reliable first-week saving requires a direct session database connection.",code:"first_week_unavailable"});
   if(!work.acquired)return r.status(503).send({detail:"Your preview is already being saved. Retry to check the same draft.",code:"first_week_busy"});
   return r.status(work.value.status).send(work.value.body);
 });
 app.post<{ Params: { brandId: string }; Body: Record<string, unknown> }>("/api/v1/brands/:brandId/manual-drafts", async (q, r) => {
   const a = await auth(q, r, core, d.identityVerifier);
   if (!a) return;
   const brand = await core.getBrand(a.id, q.params.brandId);
   if (!d.manualDraft) return r.status(503).send({ detail: "Manual draft saving is unavailable." });
   const body={...(q.body??{})};
   // A version-bound Humaz request must use its dedicated endpoint;
   // never silently treat it as owner-supplied manual copy.
   if(body.firstWeek!==undefined)return r.status(409).send({detail:"Save this selection through the first-week draft endpoint.",code:"first_week_stale"});
   delete body.__exactFirstWeek;
   // Draft admission context (fresh 1df7f11): geography/sector from
   // persisted brand fields, server-side only (client values are
   // overwritten), so Malta GBP/USD copy is ask-owner consistently
   // for every draft. OLD PATH DISABLED: admission had no
   // geography, foreign-currency copy admitted silently.
   const admissionFields=await core.listBrandBrain(a.id,brand.id).catch(()=>[]);
   // Foreign-name admission context (fresh7457r2): brand name
   // from the persisted brand (covers template and plain saves;
   // client __* values overwritten), confirmed text from
   // owner-confirmed identity/voice fields only. Copy-source
   // fields (products/offers/audience/geography/claims/content)
   // are excluded: they are the contamination vector and must
   // never self-allowlist a foreign name ("Ta' Cenc" confirmed
   // into products would otherwise excuse itself in the draft).
   // A geography that is itself foreign for this brand is
   // dropped, not passed as an allowlist. OLD PATH DISABLED
   // 2026-12-23: geography/sector only, no identity context.
   body.__brandName=brand.name;
   // Own/Places identity allowlist (proof 8311d8a): Places display
   // name + town + own variants derived server-side from persisted
   // identity fields/receipts (identityNameAllowlist overlap/
   // confirmed guard; copy-source fields never contribute), so a
   // Places-matched brand's own variant ("LivingWell Health &
   // Fitness Club") admits while Ta' Cenc on Kempinski blocks.
   // Client __allowlist is overwritten. OLD PATH DISABLED
   // 2026-12-23: brandName/confirmedText only, Places identity
   // never reached the gate, own variants saved 9/15.
   body.__allowlist=identityNameAllowlist(admissionFields,brand.name);
   // Own domain token from owner-confirmed contact website only.
   const confirmedContact=admissionFields.find(f=>f.fieldKey==="identity.contact"&&f.state==="confirmed")?.value??"";
   const contactUrl=confirmedContact.match(/https?:\/\/[^\s·]+/)?.[0];
   body.__domainToken=(()=>{try{const host=contactUrl?new URL(contactUrl).hostname.toLowerCase().replace(/^www\./,""):"";const token=host.split(".")[0];return token&&token.length>=3?token:undefined;}catch{return undefined;}})();
   const geographyRaw=admissionFields.find(f=>f.fieldKey==="identity.geography"&&f.state!=="stale")?.value;
   body.__geography=geographyRaw&&!foreignProperName(geographyRaw,displayBrandName(brand.name),undefined,{allowlist:body.__allowlist as string[]})?geographyRaw:undefined;
   body.__sectorPack=admissionFields.find(f=>f.fieldKey==="identity.sector-pack-id"&&f.state!=="stale")?.value;
   body.__confirmedText=admissionFields
     .filter(f=>f.state==="confirmed"&&!/^(?:identity\.(?:products-services|offers|geography)|audience\.|boundaries\.claims-to-avoid|content\.)/.test(f.fieldKey))
     .map(f=>f.value).join("\n")||undefined;
   if(body.template!==undefined){
     if(!d.homeMedia) return r.status(503).send({detail:"Template media rendering is unavailable: private media storage is not configured."});
     const brandFields=admissionFields;
     // Whole saved draft enters the truth gate (title+caption), not
     // only template body. OLD PATH DISABLED: template payload alone.
     const template={...(body.template as Record<string,unknown>),caption:body.caption,title:body.title};
     // Save deadline (fresh 7ddd4ce: save-all failed at 67.6s, retry
     // ok; live hotel save 41s): render gets 12s; on timeout/failure the TEXT draft still
     // saves under the same requestId with honest artwork fallback —
     // render failure degrades artwork, never the save. Truth-gate
     // validation errors still reject (copy must not bypass gate).
     // OLD PATH DISABLED: unbounded render-before-save, 0/3 saved.
     let rendered:Awaited<ReturnType<typeof renderTemplateMedia>>|undefined;
     let renderFallback:string|undefined;
     try{
       rendered=await Promise.race([
         (d.renderTemplate??renderTemplateMedia)(d.homeMedia,a.id,brand.workspaceId,brand.id,template,String(body.requestId??""),undefined,brandFields),
         new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error("render-deadline")),8_000)),
       ]);
     }catch(e){
       const msg=e instanceof Error?e.message:"";
       if(/truth gate|Choose a known template|is required|previously rendered|Photo-hero/.test(msg))throw e;
       renderFallback=msg==="render-deadline"?"Artwork render exceeded 8s deadline; draft saved without artwork, retry to render.":`Artwork render failed (${msg.slice(0,120)}); draft saved without artwork.`;
     }
     // A text-only save consumes the idempotency key and strands a blank card.
     if(typeof body.intent==="string" && body.intent.startsWith("Free post preview") && !rendered?.mediaAssetIds.length)
       return r.status(503).send({detail:"Artwork unavailable. Retry this draft.",code:"artwork_unavailable"});
     body.mediaAssetIds=rendered?.mediaAssetIds??[]; delete body.template;
     if(rendered?.stockAttribution&&typeof body.caption==="string"&&!body.caption.includes(rendered.stockAttribution))body.caption=`${body.caption.trim()}\n\nSample imagery · ${rendered.stockAttribution}`;
     // Structured mediaSource from the actual render outcome
     // (Slice 2), server-set like __brandName: stock attribution
     // => stock, validated brand photo => brand, owner-selected
     // photoMediaId => owner, placeholder artwork => none.
     // OLD PATH DISABLED: source existed only as caption text.
     // Render-verified provenance only: AI photoMediaId => "ai",
     // never owner from the mere presence of an id (QA B.2).
     body.__mediaSource=rendered?.mediaSource??null;
     body.__mediaAttribution=rendered?.stockAttribution;
     const saved=await d.manualDraft.save(a.id,brand.workspaceId,brand.id,body);
     return r.status(201).send({...saved,templateMedia:{coverMediaId:rendered?.coverMediaId,attached:(rendered?.mediaAssetIds.length??0)>0,format:rendered?.format,engine:rendered?.engine,...(rendered?.designId?{designId:rendered.designId}:{}),...((rendered?.fallbackReason??renderFallback)?{fallbackReason:rendered?.fallbackReason??renderFallback}:{}),brandPhotoUsed:rendered?.brandPhotoUsed??false}});
   }
   delete body.__mediaSource; delete body.__mediaAttribution;
   return r.status(201).send(await d.manualDraft.save(a.id, brand.workspaceId, brand.id, body));
 });

 app.get<{Params:{brandId:string};Querystring:{count?:string}}>("/api/v1/brands/:brandId/stock-photos", async (q, r) => {
   const a = await auth(q, r, core, d.identityVerifier); if (!a) return;
   const brand = await core.getBrand(a.id, q.params.brandId);
   const fields = await core.listBrandBrain(a.id, brand.id).catch(()=>[]);
   // Persisted preview selection wins (fresh 7ddd4ce: sample media
   // relevant pre-save, placeholder after reload 5/5 — selection was
   // recomputed per reload and search/alt-lock returned empty).
   // OLD PATH DISABLED: Unsplash-only live search every reload.
   const persistedRaw=fields.find(f=>f.fieldKey==="content.preview-media"&&f.state!=="stale")?.value;
   // decode salvages legacy slice-truncated rows (fresh 35013b5:
   // JSON.stringify(assets).slice(0,4000) corrupted the selection,
   // reload fell back to placeholder). OLD PATH DISABLED: raw
   // JSON.parse, truncated row discarded.
   const persisted=decodePreviewMedia(persistedRaw,brand.name);
   // Persisted selection is revalidated (fresh f069237): a broken
   // "Your photo" selection persisted earlier must not win forever.
   // Sample-stock selections stay; brand-photo selections are
   // reachability-checked below and replaced by labelled stock
   // when dead. OLD PATH DISABLED 2026-12-22: persisted returned
   // unchecked, broken image rendered as "Your photo".
   // Persisted selection revalidated against the CURRENT pack:
   // a wrong-sector selection persisted earlier (combined
   // salons/fitness pool) must not win forever after the sector
   // is confirmed. OLD PATH DISABLED: persisted sample returned
   // unchecked for every pack.
   const persistedPack=packFromFields(fields,brand.name);
   if(persisted.length&&persisted.length<=6&&persisted.every(asset=>{
       try { const url=new URL(asset.url);
         return asset.attribution!=="Your photo" && url.protocol==="https:" &&
           ["images.unsplash.com","images.pexels.com"].includes(url.host);
       } catch { return false; }
     })
     &&rankMediaUrls(persisted.map(asset=>asset.url),{pack:persistedPack,brandName:brand.name}).length===persisted.length
     &&(await reachableMediaUrls(persisted.map(asset=>asset.url))).length===persisted.length)
     return{connected:true,provider:"persisted",assets:persisted.map(asset=>({...asset,attribution:sanitizeStockAttribution(asset.attribution)})),persisted:true};
   const pack = packFromFields(fields,brand.name);
   const count0 = Math.min(6, Math.max(1, Number(q.query.count)||3));
   // Real brand website photos first (fresh 35013b5 real media
   // 0/5): ranked content.brand-photos become the persisted
   // preview selection; labelled sector stock is fallback only.
   // OLD PATH DISABLED 2026-12-22: stock search only, brand photos
   // never persisted as the preview selection.
   const brandPhotoUrls=(fields.find(f=>f.fieldKey==="content.brand-photos"&&f.state!=="stale")?.value??"")
     .split(/\s+/).filter(u=>isUsableMediaUrl(u)&&isBrandDomainPhotoUrl(u,fields)); // competitor persisted URL never "Your photo" (QA B.3)
   // Preview = saved admission (fresh 525030c Duke Boutique):
   // HEAD reachability alone labelled abstract logo-mark
   // fragments "Your photo" in setup previews while the saved
   // render's fetch content gate (alpha/entropy) rejected them.
   // Brand photos must pass the SAME sharedAssetFetch content
   // gate before the "Your photo" label; unsure -> sector stock
   // below, labelled. OLD PATH DISABLED: reachableMediaUrls
   // (HEAD only) as the preview brand-photo check.
   const rankedBrandPhotos=(await verifiedBrandPhotoUrls(rankMediaUrls(brandPhotoUrls,{pack,brandName:brand.name}).slice(0,count0+2))).slice(0,count0);
   if(rankedBrandPhotos.length){
     const assets=rankedBrandPhotos.map((url,i)=>({id:`brand-photo-${i}`,url,attribution:"Your photo"}));
     // Owner-state persistence: no knowledge source required.
     // OLD PATH DISABLED: skipped silently when no source row,
     // reload re-searched and placeholder returned.
     try{const sources=await core.listKnowledgeSources(a.id,brand.id).catch(()=>[]);
       await core.recordInferredBrandBrainField(a.id,brand.id,{section:"content-strategy",fieldKey:"content.preview-media",value:encodePreviewMedia(assets,4000,brand.name),sourceIds:sources[0]?.id?[sources[0].id]:[]});
     }catch{/* persistence best-effort; assets still returned */}
     return{connected:true,provider:"brand",assets,persisted:true};
   }
   const map:Record<string,DemoSector>={clinics:"clinics","dental-aesthetics":"clinics",healthcare:"clinics",hotels:"hotels","hotels-experiences":"hotels",hospitality:"restaurants",restaurants:"restaurants","restaurants-cafes":"restaurants","real-estate":"real-estate","salons-spas":"salons-spas","fitness-coaching":"fitness-coaching",salons:"salons-spas"};
   const sector = map[pack]; if(!sector) return {connected:true,provider:"unsplash",assets:[],detail:"Sector unknown — no sample photo guessed"};
   const count = Math.min(6, Math.max(1, Number(q.query.count)||3));
   const item=fields.find(f=>f.fieldKey==="identity.products-services"&&f.state==="confirmed")?.value??"";
   const queries=mediaQueriesForItem(pack,item).length?mediaQueriesForItem(pack,item):clinicStockQueries(brand.name,fields);
   let assets:Array<{id:unknown;url:string;attribution:string;photographer?:string}>=[];
   let provider="unsplash";
   const config = unsplashConfigFromEnv();
   if(config){try{const found=await searchSectorUnsplash(sector,count,config,undefined,queries);
     assets=found.assets.map(x=>({id:x.providerId,url:x.url,attribution:sanitizeStockAttribution(x.attribution),photographer:x.photographer}));}catch{/* Pexels fallback below */}}
   // Item-bound queries alt-locked to empty: retry sector-generic
   // queries before Pexels (fresh 35013b5 placeholder persists).
   if(!assets.length&&config){try{const found=await searchSectorUnsplash(sector,count,config,undefined,undefined);
     assets=found.assets.map(x=>({id:x.providerId,url:x.url,attribution:sanitizeStockAttribution(x.attribution),photographer:x.photographer}));}catch{/* Pexels fallback below */}}
   if(!assets.length){const pexels=pexelsConfigFromEnv();
     if(pexels){try{const found=await searchSectorStock(sector,count,pexels,undefined,queries);
       assets=found.assets.map(x=>({id:x.providerId,url:x.url,attribution:sanitizeStockAttribution(`Licensed stock · ${x.photographer}`),photographer:x.photographer}));provider="pexels";}catch{/* honest empty below */}}
     if(!assets.length&&pexels){try{const found=await searchSectorStock(sector,count,pexels,undefined,undefined);
       assets=found.assets.map(x=>({id:x.providerId,url:x.url,attribution:sanitizeStockAttribution(`Licensed stock · ${x.photographer}`),photographer:x.photographer}));provider="pexels";}catch{/* honest empty below */}}}
   if(!assets.length)return{connected:!!config||!!pexelsConfigFromEnv(),provider,assets:[],detail:"No sector-matched sample photo found — placeholder stays labelled"};
   // Persist selection (inferred, source-backed) so setup reload
   // shows the exact preview media the owner saw. encode drops
   // trailing assets to fit; never slice-truncate JSON.
   try{const sources=await core.listKnowledgeSources(a.id,brand.id).catch(()=>[]);
     await core.recordInferredBrandBrainField(a.id,brand.id,{section:"content-strategy",fieldKey:"content.preview-media",value:encodePreviewMedia(assets.map(x=>({id:String(x.id),url:x.url,attribution:x.attribution,...(x.photographer?{photographer:x.photographer}:{})})),4000,brand.name),sourceIds:sources[0]?.id?[sources[0].id]:[]});
   }catch{/* persistence best-effort; assets still returned */}
   return {connected:true,provider,sector,assets};
 });
 app.get<{Params:{brandId:string}}>("/api/v1/brands/:brandId/home-media",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;await core.getBrand(a.id,q.params.brandId);if(!d.homeMedia)return unavailable(r,q.id);return d.homeMedia.list(a.id,q.params.brandId);});
 app.post<{Params:{brandId:string};Body:BeginHomeMediaUploadInput}>("/api/v1/brands/:brandId/home-media/uploads",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;const b=await core.getBrand(a.id,q.params.brandId);if(!d.homeMedia)return unavailable(r,q.id);return r.status(201).send(await d.homeMedia.begin(a.id,b.workspaceId,b.id,q.body??({}as BeginHomeMediaUploadInput)));});
 app.post<{Params:{brandId:string;mediaAssetId:string}}>("/api/v1/brands/:brandId/home-media/uploads/:mediaAssetId/complete",async(q,r)=>{const a=await auth(q,r,core,d.identityVerifier);if(!a)return;await core.getBrand(a.id,q.params.brandId);if(!d.homeMedia)return unavailable(r,q.id);return d.homeMedia.complete(a.id,q.params.brandId,q.params.mediaAssetId);});
}
/** Content-verified brand photos for preview labelling: the
 *  same sharedAssetFetch alpha/entropy gate the saved-draft
 *  render uses, so preview and saved admission agree. A logo
 *  fragment that is merely reachable never becomes "Your
 *  photo"; the caller falls through to labelled sector stock. */
export async function verifiedBrandPhotoUrls(urls:string[],fetchImpl:typeof fetch=fetch):Promise<string[]>{
 const verdicts=await Promise.all(urls.map(async url=>({url,ok:Boolean(await sharedAssetFetch(url,fetchImpl))})));
 return verdicts.filter(v=>v.ok).map(v=>v.url);
}
/** Bounded reachability check for brand photos before they are
 *  persisted/labelled "Your photo": HEAD (GET fallback), image
 *  content-type when sent, 2.5s cap. Dead/hotlink-blocked URLs
 *  fall through to labelled sector stock (fresh f069237). */
export async function reachableMediaUrls(urls:string[],fetchImpl:typeof fetch=fetch):Promise<string[]>{
 const check=async(url:string):Promise<boolean>=>{
  try{
   let response=await fetchImpl(url,{method:"HEAD",signal:AbortSignal.timeout(2_500),redirect:"follow"});
   if(response.status===405||response.status===501)
     response=await fetchImpl(url,{method:"GET",headers:{range:"bytes=0-0"},signal:AbortSignal.timeout(2_500),redirect:"follow"});
   if(!response.ok)return false;
   const type=response.headers.get("content-type")??"";
   return !type||/^image\//i.test(type);
  }catch{return false;}
 };
 const verdicts=await Promise.all(urls.map(async url=>({url,ok:await check(url)})));
 return verdicts.filter(v=>v.ok).map(v=>v.url);
}
function unavailable(r:FastifyReply,id:string){return r.status(503).send({type:"about:blank",title:"Media unavailable",status:503,detail:"Kairo private media storage is not configured right now.",code:"media_unavailable",correlationId:id});}
async function auth(q:FastifyRequest,r:FastifyReply,s:KairoService,v:IdentityVerifier){const i=await v.verify(q.headers.authorization);if(!i){await r.status(401).send({title:"Unauthorized",status:401,code:"unauthorized",correlationId:q.id});return null;}return s.establishSession(i);}
