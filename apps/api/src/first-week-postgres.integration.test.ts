import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { isolatedTestPostgres } from "./testing/isolated-postgres";
import { PgKairoRepository, readLockedFirstWeekSnapshot } from "./postgres-store";
import { PgCampaignRepository, firstWeekSessionPoolAllowed } from "./campaign-postgres-store";
import { ManualDraftService } from "./manual-draft";
import { HomeMediaService, PgHomeMediaRepository } from "./home-media";
import { S3PrivateUploadSigner, S3TemporaryObjectSigner } from "./private-object-storage";
import { buildApp } from "./app";
import { registerBrandDnaReadinessRoutes } from "./brand-dna-readiness-routes";
import { registerSimpleCreationRoutes } from "./simple-creation-routes";
import { renderTemplateMedia } from "./template-media";
import type { FirstWeekPostDto, ExternalIdentity } from "@kairo/contracts";

const pgUrl=process.env.KAIRO_TEST_PG_ADMIN_URL;
const suite=pgUrl?describe:describe.skip;
suite("first-week native migrated PostgreSQL reliability",()=>{
  const {pool,setup,cleanup}=isolatedTestPostgres(pgUrl);
  const core=new PgKairoRepository(pool);
  let objects:string;
  beforeAll(async()=>{await setup();objects=await mkdtemp(join(tmpdir(),"first-week-object-fixture-"));},30000);
  afterEach(()=>vi.unstubAllEnvs());
  afterAll(async()=>{if(objects)await rm(objects,{recursive:true,force:true});await cleanup();});
  const config={endpoint:"https://first-week-fixture.invalid",region:"auto",bucket:"private-media",provider:"s3-private",accessKeyId:"fixture-access",secretAccessKey:"fixture-secret"};
  const put=vi.fn();
  const get=vi.fn();
  const objectFetch:typeof fetch=async(input,init)=>{
    const u=new URL(String(input));if(u.hostname!=="first-week-fixture.invalid")throw new Error("Non-fixture provider forbidden");
    const file=join(objects,createHash("sha256").update(u.pathname).digest("hex"));
    if(init?.method==="PUT"){put();await writeFile(file,Buffer.from(init.body as Uint8Array));return new Response(null,{status:200});}
    get();try{const bytes=await readFile(file);return new Response(bytes,{status:200,headers:{"content-type":"image/jpeg","content-length":String(bytes.length)}});}catch{return new Response(null,{status:404});}
  };
  let subjectNumber=0;
  async function seed(){
    vi.stubEnv("KAIRO_FIRST_WEEK_SERVER_ENABLED","1");
    const identity:ExternalIdentity={provider:"test",subject:"first-week-"+(++subjectNumber)};
    const account=await core.resolveAccount(identity);
    const {brand,workspace}=await core.createWorkspaceWithBrand(account.id,{workspaceName:"Fixture",brandName:"Example Dental Clinic"});
    await core.putConfirmedBrandBrainField(account.id,brand.id,"identity.sector-pack-id",{section:"identity",value:"clinics"});
    await core.putConfirmedBrandBrainField(account.id,brand.id,"identity.products-services",{section:"identity",value:"Dental implants"});
    const auth={authorization:"Bearer fixture"};
    const identityVerifier={verify:async(s:string|undefined)=>s==="Bearer fixture"?identity:null};
    const path="/api/v1/brands/"+brand.id;
    function open(p:Pool=pool,renderer:typeof renderTemplateMedia=renderTemplateMedia,breakSave=false){
      const dbCore=new PgKairoRepository(p),campaigns=new PgCampaignRepository(p),mediaRepo=new PgHomeMediaRepository(p);
      const media=new HomeMediaService(mediaRepo,new S3PrivateUploadSigner(config),new S3TemporaryObjectSigner(config),config.provider,objectFetch);
      const draftRepo=breakSave?{saveManualDraft:async()=>{throw new Error("Fixture crash before draft commit");}}:campaigns;
      const app=buildApp({store:dbCore,identityVerifier});
      registerBrandDnaReadinessRoutes(app,{store:dbCore,identityVerifier});
      registerSimpleCreationRoutes(app,{coreStore:dbCore,identityVerifier,firstWeekPersistence:campaigns,homeMedia:media,manualDraft:new ManualDraftService(draftRepo,mediaRepo),renderTemplate:renderer});
      const post=(payload:Record<string,unknown>)=>app.inject({method:"POST",url:path+"/first-week-drafts",headers:auth,payload});
      const activation=async()=>(await app.inject({method:"GET",url:path+"/first-week-plan",headers:auth})).json();
      const postLegacy=(payload:Record<string,unknown>)=>app.inject({method:"POST",url:path+"/manual-drafts",headers:auth,payload});
      return {app,post,postLegacy,activation,campaigns,mediaRepo};
    }
    const select=(revision:string,card:FirstWeekPostDto)=>({brandId:brand.id,requestId:card.requestId,firstWeek:{revision,cardId:card.cardId}});
    const counts=async()=>({drafts:Number((await pool.query("select count(*) from campaigns where brand_id=$1",[brand.id])).rows[0].count),media:Number((await pool.query("select count(*) from media_assets where brand_id=$1",[brand.id])).rows[0].count)});
    return {account,brand,workspace,open,select,counts};
  }
  it("does not allow known transaction-pooler endpoints even with declaration",async()=>{
    vi.stubEnv("KAIRO_FIRST_WEEK_DIRECT_SESSION_POOL","1");
    const pretend=new Pool({connectionString:"postgresql://fixture:fixture@fictional-pooler.invalid/test"});
    try{expect(firstWeekSessionPoolAllowed(pretend)).toBe(false);}finally{await pretend.end();}
  });
  it("replays the exact committed receipt across instances, blocks concurrent duplicate render, and survives later Brand changes",async()=>{
    const f=await seed();
    const otherPool=new Pool({connectionString:pool.options.connectionString});
    let entered!:()=>void,release!:()=>void;
    const began=new Promise<void>(r=>entered=r),unblock=new Promise<void>(r=>release=r);
    const render=vi.fn(async(...args:Parameters<typeof renderTemplateMedia>)=>{entered();await unblock;return renderTemplateMedia(...args);});
    const a=f.open(pool,render),b=f.open(otherPool,render);
    try{
      const p=await a.activation();expect(p.posts).toHaveLength(3);const raw=f.select(p.revision,p.posts[0]);
      const first=a.post(raw);await began;
      const samePoolBusy=await a.post(raw);expect(samePoolBusy.statusCode).toBe(503);expect(samePoolBusy.json().code).toBe("first_week_busy");
      const busy=await b.post(raw);expect(busy.statusCode,busy.body).toBe(503);expect(busy.json().code).toBe("first_week_busy");
      release();const saved=await first;expect(saved.statusCode,saved.body).toBe(201);
      const retry=await b.post(raw);expect(retry.statusCode,retry.body).toBe(201);expect(retry.json()).toEqual(saved.json());
      expect(render).toHaveBeenCalledTimes(1);expect(await f.counts()).toEqual({drafts:1,media:1});
      const receipt=saved.json();const detail=await b.campaigns.getCampaign(f.account.id,f.brand.id,receipt.campaignId);
      expect(detail?.assets[0]?.versions[0]).toMatchObject({id:receipt.versionId,content:p.posts[0].caption,provenance:{firstWeek:{requestId:raw.requestId,...raw.firstWeek}},libraryAssetRefs:[{libraryAssetId:receipt.templateMedia.coverMediaId}]});
      await core.putConfirmedBrandBrainField(f.account.id,f.brand.id,"identity.products-services",{section:"identity",value:"Teeth whitening"});
      expect((await b.post(raw)).json()).toEqual(receipt);
      expect((await b.post(f.select(p.revision,p.posts[1]))).statusCode).toBe(409);
      expect(render).toHaveBeenCalledTimes(1);expect(await f.counts()).toEqual({drafts:1,media:1});
      // Missing byte object after commit is reported honestly; the exact
      // receipt remains, never replaced by a newly rendered artifact.
      const [stored]=await b.mediaRepo.listReady(f.account.id,f.brand.id,[receipt.templateMedia.coverMediaId]);
      const signed=await new S3TemporaryObjectSigner(config).sign({storageProvider:config.provider,objectKey:stored!.objectKey,expiresInSeconds:120});
      await rm(join(objects,createHash("sha256").update(new URL(signed).pathname).digest("hex")));
      const missing=await b.post(raw);expect(missing.statusCode,missing.body).toBe(503);expect(missing.json().code).toBe("artwork_unavailable");
      expect(render).toHaveBeenCalledTimes(1);expect(await f.counts()).toEqual({drafts:1,media:1});
    }finally{release();await a.app.close();await b.app.close();await otherPool.end();}
  },30000);
  it("isolates strict saves from legacy free-post requests with identical UUID and a changed artwork body",async()=>{
    const f=await seed();
    const render=vi.fn(renderTemplateMedia),a=f.open(pool,render);
    try{
      const plan=await a.activation();const card=plan.posts[0];const raw=f.select(plan.revision,card);
      // Exactly what the unchanged Kairo2 client sends: client copy and template.
      const legacy={requestId:card.requestId,title:card.headline,caption:card.caption,intent:"Free post preview · "+card.template,
        format:"image",audience:"",cta:card.cta,template:{id:card.template,brandName:"Example Dental Clinic",headline:card.headline,body:"Message us to learn about Dental implants.",cta:card.cta,palette:card.palette,imageSource:"placeholder",exactTextArtwork:true},__exactFirstWeek:true};
      const one=await a.postLegacy(legacy);expect(one.statusCode,one.body).toBe(201);
      const old=one.json();expect(old.templateMedia.attached).toBe(true);
      const two=await a.post(raw);expect(two.statusCode,two.body).toBe(201);
      const strict=two.json();
      expect(strict.campaignId).not.toBe(old.campaignId);
      expect(strict.assetId).not.toBe(old.assetId);
      expect(strict.templateMedia.coverMediaId).not.toBe(old.templateMedia.coverMediaId);
      expect((await a.post(raw)).json()).toEqual(strict);
      expect(await f.counts()).toEqual({drafts:2,media:2});
      const oldDetail=await a.campaigns.getCampaign(f.account.id,f.brand.id,old.campaignId);
      const newDetail=await a.campaigns.getCampaign(f.account.id,f.brand.id,strict.campaignId);
      expect(oldDetail?.assets[0]?.versions[0]?.provenance?.firstWeek).toBeUndefined();
      expect(newDetail?.assets[0]?.versions[0]?.provenance?.firstWeek).toEqual({requestId:raw.requestId,...raw.firstWeek});
      expect(render).toHaveBeenCalledTimes(2);
    }finally{await a.app.close();}
  },30000);
  it("recovers durable generated artwork after failure before draft commit without rendering twice",async()=>{
    const f=await seed();const beforePut=put.mock.calls.length,beforeGet=get.mock.calls.length;
    const render=vi.fn(renderTemplateMedia),crash=f.open(pool,render,true),retry=f.open(pool,render);
    try{
      const p=await crash.activation();const raw=f.select(p.revision,p.posts[0]);
      expect((await crash.post(raw)).statusCode).toBe(500);
      expect(await f.counts()).toEqual({drafts:0,media:1});
      await crash.app.close();
      const saved=await retry.post(raw);expect(saved.statusCode,saved.body).toBe(201);
      expect(render).toHaveBeenCalledTimes(1);expect(put.mock.calls.length-beforePut).toBe(1);expect(get.mock.calls.length-beforeGet).toBe(1);
      expect(await f.counts()).toEqual({drafts:1,media:1});
    }finally{await crash.app.close();await retry.app.close();}
  },30000);
  it("does not commit stale copy when a real owner fact write completes during render",async()=>{
    const f=await seed();
    const render=vi.fn(async(...args:Parameters<typeof renderTemplateMedia>)=>{
      const result=await renderTemplateMedia(...args);
      await core.putConfirmedBrandBrainField(f.account.id,f.brand.id,"identity.products-services",{section:"identity",value:"Teeth whitening"});
      return result;
    });
    const a=f.open(pool,render);
    try{
      const p=await a.activation();const result=await a.post(f.select(p.revision,p.posts[0]));
      expect(result.statusCode,result.body).toBe(409);
      expect(await f.counts()).toEqual({drafts:0,media:1});
      // Exact old media may remain private, but the stale draft never exists.
    }finally{await a.app.close();}
  },30000);
  it("actual Brand writer waits for the same final transaction fact lock",async()=>{
    const f=await seed();const client=await pool.connect();let write:Promise<unknown>|undefined;
    try{
      await client.query("begin");await readLockedFirstWeekSnapshot(client,f.account.id,f.brand.id);
      write=core.putConfirmedBrandBrainField(f.account.id,f.brand.id,"identity.products-services",{section:"identity",value:"Teeth whitening"});
      let waiting=false;
      for(let i=0;i<30&&!waiting;i++){
        waiting=Boolean((await pool.query("select 1 from pg_locks where locktype='advisory' and not granted")).rowCount);
        if(!waiting)await new Promise(r=>setTimeout(r,20));
      }
      expect(waiting).toBe(true);
      await client.query("commit");await write;
    }finally{await client.query("rollback").catch(()=>{});client.release();await write?.catch(()=>{});}
  },10000);
});
