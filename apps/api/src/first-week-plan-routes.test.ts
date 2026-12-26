import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { firstWeekReceipt, firstWeekDraftIds } from "./first-week-save-contract";
import { templateArtworkId } from "./template-media";
import { RESTAURANT_TEMPLATES } from "@kairo/domain/restaurant-templates";
import type { ExternalIdentity } from "@kairo/contracts";
import { buildApp } from "./app";
import { MemoryKairoRepository } from "./store";
import { registerBrandDnaReadinessRoutes } from "./brand-dna-readiness-routes";
import { registerSimpleCreationRoutes } from "./simple-creation-routes";
import type { IdentityVerifier } from "./auth";
class Verifier implements IdentityVerifier {
  async verify(value: string | undefined): Promise<ExternalIdentity|null> {
    return value?.startsWith("Bearer test:") ? { provider:"test", subject:value.slice(12) } : null;
  }
}
const auth={authorization:"Bearer test:alice"};
const opened:ReturnType<typeof buildApp>[]=[];
afterEach(async()=>{for(const app of opened.splice(0))await app.close();vi.unstubAllEnvs();vi.unstubAllGlobals();});
async function fixture(brandName="Example Dental Clinic",realRenderer=false){
  vi.stubEnv("KAIRO_FIRST_WEEK_SERVER_ENABLED","1");
  const store=new MemoryKairoRepository();
  const identityVerifier=new Verifier();
  const app=buildApp({store,identityVerifier});opened.push(app);
  const receipts=new Map<string,ReturnType<typeof firstWeekReceipt>>();
  const save=vi.fn(async(a:string,w:string,b:string,raw:any,selection?:any)=>{
    if(!selection)return {campaignId:"c",assetId:"a"};
    const ids=firstWeekDraftIds(a,w,b,selection.requestId);
    receipts.set(selection.requestId,firstWeekReceipt({campaignId:ids.campaignId,assetId:ids.assetId,versionId:ids.versionId},raw.mediaAssetIds[0]));
    return {campaignId:ids.campaignId,assetId:ids.assetId};
  });
  const render=vi.fn(async(_media:any,_a:string,_w:string,b:string,t:any,requestId:string,_render?:any,_fields?:any,deps?:any)=>{
    const id=templateArtworkId(b,requestId,t.id,t.headline,t.palette,"",RESTAURANT_TEMPLATES.find(x=>x.id===t.id)!.layout,deps?.exactTextArtwork===true);
    return {mediaAssetIds:[id],coverMediaId:id,format:"post",engine:"satori" as const,mediaSource:"none" as const};
  });
  registerBrandDnaReadinessRoutes(app,{store,identityVerifier});
  const saveGeneratedImage=vi.fn(async(_a:string,_w:string,_b:string,input:{id:string;bytes:Uint8Array})=>({id:input.id}));
  registerSimpleCreationRoutes(app,{coreStore:store,identityVerifier,manualDraft:{save} as any,homeMedia:{saveGeneratedImage,readReadyFirstWeekArtwork:async(_a:string,_b:string,_w:string,id:string)=>[...receipts.values()].some(r=>r.templateMedia.coverMediaId===id)} as any,firstWeekPersistence:{withFirstWeekSaveLock:async(_a:any,_w:any,_b:any,_s:any,run:any)=>({acquired:true,value:await run()}),findFirstWeekReceipt:async(_a:any,_w:any,_b:any,s:any)=>receipts.get(s.requestId)},...(realRenderer?{}:{renderTemplate:render})} as any);
  const setup=await app.inject({method:"POST",url:"/api/v1/workspaces",headers:auth,payload:{workspaceName:"Fixture",brandName}});
  const brandId=setup.json().brand.id;
  const path="/api/v1/brands/"+brandId;
  async function put(field:string,value:string){
    const res=await app.inject({method:"PUT",url:path+"/brain/"+field,headers:auth,payload:{section:"identity",value}});
    expect(res.statusCode,res.body).toBe(200);
  }
  async function activation(){return app.inject({method:"GET",url:path+"/brain/activation",headers:auth});}
  async function plan(){return app.inject({method:"GET",url:path+"/first-week-plan",headers:auth});}
  async function post(payload:Record<string,unknown>){return app.inject({method:"POST",url:path+"/first-week-drafts",headers:auth,payload});}
  async function postLegacy(payload:Record<string,unknown>){return app.inject({method:"POST",url:path+"/manual-drafts",headers:auth,payload});}
  const legacy=async(field:string,value:string)=>store.putConfirmedBrandBrainField((await store.resolveAccount({provider:"test",subject:"alice"})).id,brandId,field,{section:"identity",value});
  return {app,brandId,put,legacy,activation,plan,post,postLegacy,save,render,saveGeneratedImage};
}
describe("authoritative first-week route",()=>{
 it("binds exact admitted preview to a deterministic save; refuses mutation and stale facts before rendering",async()=>{
   const f=await fixture(); await f.put("identity.sector-pack-id","clinics");await f.put("identity.products-services","Dental implants");
   const p=(await f.plan()).json();
   expect(p?.mode).toBe("authoritative");
   expect(p.posts,p.reason).toHaveLength(3);
   expect((await f.plan()).json()).toEqual(p);
   const card=p.posts[0]; const body={brandId:f.brandId,requestId:card.requestId,firstWeek:{revision:p.revision,cardId:card.cardId}};
   expect((await f.post({...body,caption:"Changed caption"})).statusCode).toBe(409);
   expect((await f.post({...body,brandId:"other"})).statusCode).toBe(409);
   expect((await f.post({...body,requestId:"forged"})).statusCode).toBe(409);
   expect((await f.post({...body,firstWeek:{...body.firstWeek,cardId:"another"}})).statusCode).toBe(409);
   expect((await f.post({intent:"Free post preview",title:"legacy"})).statusCode).toBe(409);
   expect(f.render).not.toHaveBeenCalled();expect(f.save).not.toHaveBeenCalled();
   const saved=await f.post(body);expect(saved.statusCode,saved.body).toBe(201);
   expect(f.render.mock.calls.length).toBe(1);expect(f.save.mock.calls.length).toBe(1);
   const replay=await f.post(body);expect(replay.statusCode,replay.body).toBe(201);
   expect(f.render.mock.calls.length).toBe(1);expect(f.save.mock.calls.length).toBe(1);
   const raw=(f.save.mock.calls[0] as unknown as any[])[3];
   expect(raw.title).toBe(card.headline);expect(raw.caption).toBe(card.caption);
   await f.put("identity.products-services","Teeth whitening");
   const historical=await f.post(body);expect(historical.statusCode).toBe(201);expect(historical.json()).toEqual(saved.json());
   const notSaved=p.posts[1];expect((await f.post({requestId:notSaved.requestId,firstWeek:{revision:p.revision,cardId:notSaved.cardId}})).statusCode).toBe(409);
   expect(f.render.mock.calls.length).toBe(1);expect(f.save.mock.calls.length).toBe(1);
 });
 it("does not turn a confirmed foreign-sector fact into a preview",async()=>{
   const f=await fixture();await f.put("identity.sector-pack-id","clinics");await f.legacy("identity.products-services","Jewellery");
   const p=(await f.plan()).json();
   expect(p?.mode).toBe("authoritative");expect(p.posts).toEqual([]);expect(p.reason).toBeTruthy();
   expect(f.render).not.toHaveBeenCalled();expect(f.save).not.toHaveBeenCalled();
 });
 it("keeps legacy Kairo2 free-post and ordinary manual-draft callers unchanged at either flag state",async()=>{
   const f=await fixture();await f.put("identity.sector-pack-id","clinics");await f.put("identity.products-services","Dental implants");
   const p=(await f.plan()).json();expect(p.posts).toHaveLength(3);
   const card=p.posts[0]; const body={brandId:f.brandId,requestId:card.requestId,firstWeek:{revision:p.revision,cardId:card.cardId}};
   const legacyBody={requestId:card.requestId,title:card.headline,caption:card.caption,intent:"Free post preview · "+card.template,
     format:"image",audience:"",cta:card.cta,template:{id:card.template,brandName:"Example Dental Clinic",headline:card.headline,body:card.caption,cta:card.cta,palette:card.palette,imageSource:"placeholder"}};
   const enabled=await f.activation();expect(enabled.statusCode).toBe(200);expect(enabled.json()).not.toHaveProperty("firstWeekPlan");
   expect((await f.postLegacy(body)).statusCode).toBe(409);
   expect((await f.post({title:"Owner draft",caption:"This is my copy",intent:"Owner-written"})).statusCode).toBe(409);
   expect((await f.postLegacy(legacyBody)).statusCode).toBe(201);
   expect((await f.postLegacy({title:"Owner draft",caption:"This is my copy",intent:"Owner-written"})).statusCode).toBe(201);
   expect(f.save.mock.calls.every(c=>c[4]===undefined)).toBe(true);
   vi.stubEnv("KAIRO_FIRST_WEEK_SERVER_ENABLED","0");
   const disabled=await f.activation();expect(disabled.statusCode).toBe(200);expect(disabled.json()).not.toHaveProperty("firstWeekPlan");
   // The existing activation reports wall-clock evaluation time.
   const stable=(x:unknown)=>JSON.parse(JSON.stringify(x,(k,v)=>k==="evaluatedAt"?undefined:v));
   expect(stable(disabled.json())).toEqual(stable(enabled.json()));
   expect((await f.plan()).statusCode).toBe(503);
   expect((await f.post(body)).statusCode).toBe(503);
   expect((await f.postLegacy(body)).statusCode).toBe(409);
   expect((await f.postLegacy(legacyBody)).statusCode).toBe(201);
   expect(f.render).toHaveBeenCalledTimes(2);expect(f.save.mock.calls.length).toBe(3);
 });
 it("requires authentication and brand membership on both dedicated endpoints",async()=>{
   const f=await fixture();await f.put("identity.sector-pack-id","clinics");await f.put("identity.products-services","Dental implants");
   const p=(await f.plan()).json();const card=p.posts[0];
   const raw={requestId:card.requestId,firstWeek:{revision:p.revision,cardId:card.cardId}};
   const path="/api/v1/brands/"+f.brandId;
   expect((await f.app.inject({method:"GET",url:path+"/first-week-plan"})).statusCode).toBe(401);
   expect((await f.app.inject({method:"POST",url:path+"/first-week-drafts",payload:raw})).statusCode).toBe(401);
   const other={authorization:"Bearer test:bob"};
   expect((await f.app.inject({method:"GET",url:path+"/first-week-plan",headers:other})).statusCode).toBe(404);
   expect((await f.app.inject({method:"POST",url:path+"/first-week-drafts",headers:other,payload:raw})).statusCode).toBe(404);
   expect(f.render).not.toHaveBeenCalled();expect(f.save).not.toHaveBeenCalled();
 });
 it("fails closed if rendering is unavailable rather than persisting a blank draft",async()=>{
   const f=await fixture();await f.put("identity.sector-pack-id","clinics");await f.put("identity.products-services","Dental implants");
   const p=(await f.plan()).json();const card=p.posts[0];
   f.render.mockResolvedValueOnce({mediaAssetIds:[],coverMediaId:"",format:"post",engine:"satori",mediaSource:"none"});
   expect((await f.post({requestId:card.requestId,firstWeek:{revision:p.revision,cardId:card.cardId}})).statusCode).toBe(503);
   expect(f.save).not.toHaveBeenCalled();
 });
 it("real built-in text artwork emits a valid JPEG, no provider call, exact copy passed to save",async()=>{
   const f=await fixture("Example Dental Clinic",true);await f.put("identity.sector-pack-id","clinics");await f.put("identity.products-services","Dental implants");
   const p=(await f.plan()).json();const card=p.posts[0];
   const network=vi.fn(async()=>{throw new Error("Unexpected provider call");});vi.stubGlobal("fetch",network);
   const result=await f.post({requestId:card.requestId,firstWeek:{revision:p.revision,cardId:card.cardId}});
   expect(result.statusCode,result.body).toBe(201);
   expect(network).not.toHaveBeenCalled();
   const bytes=f.saveGeneratedImage.mock.calls[0]?.[3].bytes;
   expect(bytes).toBeTruthy(); const dimensions=await sharp(bytes).metadata();
   expect(dimensions).toMatchObject({format:"jpeg",width:1080,height:1350});
   expect((f.save.mock.calls[0] as unknown as any[])[3].caption).toBe(card.caption);
 },20000);
});
