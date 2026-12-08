import { createHash } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readPinnedCarouselManifest } from "./carousel-import-manifest";
import { readPrivateImportedSlide } from "./carousel-import-review";
import { PrivateCarouselImportService } from "./carousel-import-service";
import { carouselImportBundleId } from "./carousel-import-staging";
import { createPrivateCarouselStorage } from "./carousel-import-storage";
import { PgPublishingRepository } from "./publishing-postgres-store";
import { PgSimplePublishFlowRepository } from "./simple-publish-flow-postgres";
import { carouselImportProjectSha256, PgCarouselStudioStore } from "./carousel-studio-postgres";
import { PgKairoRepository } from "./postgres-store";
import { isolatedTestPostgres } from "./testing/isolated-postgres";

const url = process.env.KAIRO_TEST_PG_ADMIN_URL;
const suite = url ? describe : describe.skip;
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

suite("exact carousel render record on the actual migrated Kairo database", () => {
  const { pool, setup, cleanup } = isolatedTestPostgres(url);
  beforeAll(setup,30_000);
  afterAll(cleanup);

  it("keeps pending imports private and moves only exact reviewed media into normal approval", async () => {
    const core = new PgKairoRepository(pool);
    const user = await core.resolveAccount({provider:"fixture",subject:"exact-import-owner"});
    const other = await core.resolveAccount({provider:"fixture",subject:"exact-import-other"});
    const made = await core.createWorkspaceWithBrand(user.id,{workspaceName:"Fixture Studio",brandName:"Fixture Brand"});
    const workspaceId = made.workspace.id;
    const brandId = made.brand.id;
    for (const q of [
      `insert into ideas(id,workspace_id,brand_id,title,premise,source_type,status,created_at) values('i',$1,$2,'Idea','Premise','user','research-ready',now())`,
      `insert into research_dossiers(id,workspace_id,brand_id,idea_id,summary,unresolved_uncertainties,status,created_at) values('r',$1,$2,'i','Research','[]','ready',now())`,
      `insert into angles(id,workspace_id,brand_id,idea_id,title,framing,audience,objective,hook_direction,expected_value,effort,recommended_format,recommended_channel,supporting_claim_ids,status,version) values('g',$1,$2,'i','Angle','Frame','Audience','Goal','Hook','Value','low','carousel','instagram','[]','selected',1)`,
      `insert into campaigns(id,workspace_id,brand_id,idea_id,research_id,angle_id,name,objective,supporting_claim_ids,status,created_at) values('c',$1,$2,'i','r','g','Campaign','Goal','[]','draft',now())`,
      `insert into content_assets(id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at) values('a',$1,$2,'c','instagram','carousel','Audience','Topic','fact','Read','[]',1,'draft',now())`,
      `insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,content,supporting_claim_ids,actor,action,created_at) values('v',$1,$2,'c','a',1,'Exact fixture caption','[]','user','manual-edit',now())`,
      `insert into carousel_projects(id,workspace_id,brand_id,campaign_id,content_asset_id,content_version_id,schema_version,structure,cover_hook,caption,cta,supporting_claim_ids,template_id,created_at,updated_at) values('pr',$1,$2,'c','a','v',1,'comparison','Choose with evidence','Exact fixture caption','Save this','["fixture-claim"]','comparison',now(),now())`,
    ]) await pool.query(q,[workspaceId,brandId]);
    await pool.query(`insert into carousel_project_slides(project_id,id,position,role,headline,body,supporting_claim_ids,updated_at)
      values('pr','first',0,'comparison','Compare practical tradeoffs','Check both options before deciding.','["fixture-claim"]',now()),
            ('pr','second',1,'cta','Your next step','Save this comparison for later.','["fixture-claim"]',now())`);

    await pool.query(`insert into channel_accounts(id,workspace_id,brand_id,channel,account_ref,display_name,credential_ref,capabilities,status,connected_at,auth_method)
      values('test-destination',$1,$2,'instagram','fixture','Fixture account','fixture-credential','["publish-carousel"]','connected',now(),'instagram-login')`,[workspaceId,brandId]);
    const studio = new PgCarouselStudioStore(pool);
    const source = await studio.getRenderSource(user.id,brandId,"pr");
    const scope = {accountId:user.id,workspaceId,brandId,projectId:"pr"};
    const draft = {workspaceId,brandId,projectId:"pr",projectRevision:source.revision,contentVersionId:"v",channelAccountId:"test-destination"};
    const slides = await Promise.all(source.project.slides.map(async ({id},i)=> ({
      slideId:id,bytes:await sharp({create:{width:1080,height:1350,channels:3,background:i?"#664422":"#113355"}}).jpeg().toBuffer(),
    })));
    const hashes = slides.map(s=>({slideId:s.slideId,sha256:hash(s.bytes)}));
    const objects = new Map<string,Buffer>(); // no R2 or provider writes
    const manifestBytes=Buffer.from(JSON.stringify({schemaVersion:1,draft,slides:hashes,
      captionSha256:hash(Buffer.from("Exact fixture caption")),destinationRef:"fixture"}));
    const pin=hash(manifestBytes);
    const exactStorage=createPrivateCarouselStorage({
      scope,bundleId:carouselImportBundleId(draft,hashes.map((slide,position)=>({...slide,position}))),
      storage:{provider:"fixture",bucket:"import-proof",endpoint:"https://fixture.invalid",
        region:"eu-central-1",accessKeyId:"fixture-access",secretAccessKey:"fixture-secret"},
      verifyFreePrivateStorage:async()=>true,
      async fetch(req,init){
        const address=new URL(String(req));
        expect(address.origin).toBe("https://fixture.invalid");
        const objectKey=address.pathname.replace(/^\/import-proof\//,"");
        if(init?.method==="PUT"){
          const incoming=Buffer.from(init.body as Buffer);
          const existing=objects.get(objectKey);
          if(existing)expect(existing).toEqual(incoming);
          else objects.set(objectKey,incoming);
          return new Response(null,{status:200});
        }
        const stored=objects.get(objectKey);
        return stored?new Response(Uint8Array.from(stored),{headers:{"content-length":String(stored.length)}}):new Response(null,{status:404});
      },
    });
    const service = new PrivateCarouselImportService(studio,async()=>readPinnedCarouselManifest(manifestBytes,pin),exactStorage);
    const save = () => service.stage(scope,slides);
    await pool.query("update content_versions set content='Different caption' where id='v'");
    await expect(save()).rejects.toThrow("No matching carousel draft");
    await pool.query("update content_versions set content='Exact fixture caption' where id='v'");
    await pool.query("update channel_accounts set account_ref='different' where id='test-destination'");
    await expect(save()).rejects.toThrow("No matching carousel draft");
    await pool.query("update channel_accounts set account_ref='fixture' where id='test-destination'");
    expect(objects.size).toBe(0);
    const [receipt,retry] = await Promise.all([save(),save()]);
    expect(retry).toEqual(receipt);
    expect(await save()).toEqual(receipt);
    expect((await pool.query("select count(*)::int as n from carousel_rendered_asset_versions")).rows[0].n).toBe(1);
    const {rows} = await pool.query(
      `select s.position,s.object_key,s.sha256,v.status from carousel_rendered_slide_assets s
      join carousel_rendered_asset_versions v on v.id=s.rendered_version_id
      where v.id=$1 order by s.position`,[receipt.id]);
    expect(rows.map(row=>[row.position,row.sha256,hash(objects.get(row.object_key)!)]))
      .toEqual(hashes.map((s,i)=>[i,s.sha256,s.sha256]));
    expect(rows.every(row=>row.status==="rendering")).toBe(true);
    await expect(studio.approve(user.id,brandId,"c","a",source.revision,receipt.id)).rejects.toThrow("ready render");
    await expect(studio.getRenderSource(other.id,brandId,"pr")).rejects.toThrow("Brand not found");
    const preview = {accountId:user.id,brandId,projectId:"pr",versionId:receipt.id,position:0};
    const reader=exactStorage;
    const image=await readPrivateImportedSlide(new PgCarouselStudioStore(pool),reader,preview);
    expect(image.cacheControl).toBe("private, no-store");
    expect(hash(image.bytes)).toBe(hashes[0]?.sha256);
    await expect(readPrivateImportedSlide(studio,reader,{...preview,accountId:other.id})).rejects.toThrow("Brand not found");
    await expect(readPrivateImportedSlide(studio,{provider:"fixture",async readBounded(){return Buffer.alloc(image.bytes.length)}},preview))
      .rejects.toThrow("Private carousel slide not found");
    const previewSigner={sign:async()=>{throw new Error("Pending render must not receive shareable preview URLs")}};
    const pendingFlow=await new PgSimplePublishFlowRepository(pool,previewSigner).read(user.id,brandId,"a");
    expect(pendingFlow?.media).toMatchObject({approved:false,qualityStatus:"blocked",previewUrls:[]});

    const reviewed=(projectSha256:string)=>{
      const bytes=Buffer.from(JSON.stringify({...JSON.parse(manifestBytes.toString("utf8")),
        visualReview:{method:"human-exact-artwork",projectSha256}}));
      return new PrivateCarouselImportService(studio,async()=>readPinnedCarouselManifest(bytes,hash(bytes)),exactStorage);
    };
    await expect(reviewed("a".repeat(64)).stage(scope,slides)).rejects.toThrow("Reviewed carousel copy does not match");
    const approvedImport=reviewed(carouselImportProjectSha256(source.project));
    const [ready,again]=await Promise.all([approvedImport.stage(scope,slides),approvedImport.stage(scope,slides)]);
    expect(again).toEqual(ready);
    expect(ready.id).toBe(receipt.id);
    expect((await new PgCarouselStudioStore(pool).getReview(user.id,brandId,"c","a")).status).toBe("ready");
    expect((await pool.query("select count(*)::int as n from carousel_rendered_asset_versions")).rows[0].n).toBe(1);
    const publishing=new PgPublishingRepository(pool);
    await expect(publishing.saveCommand(user.id,{
      brandId,channel:"instagram",channelAccountId:"test-destination",accountRef:"different",approvedAssetVersionId:ready.id,
    } as Parameters<typeof publishing.saveCommand>[1])).rejects.toThrow("reviewed Instagram destination");

    await pool.query("update channel_accounts set status='disabled' where id='test-destination'");
    await expect(save()).rejects.toThrow("No matching carousel draft");
    expect(objects.size).toBe(4);
    for (const table of ["carousel_rendered_approvals","content_approvals","publish_commands"]) {
      expect((await pool.query(`select count(*)::int as count from ${table}`)).rows[0].count).toBe(0);
    }
    await pool.query("update channel_accounts set status='connected' where id='test-destination'");
    const lock=await studio.approve(user.id,brandId,"c","a",source.revision,ready.id);
    expect(lock).toMatchObject({locked:true,renderVersionId:ready.id});
    expect((await pool.query("select count(*)::int as n from publish_commands")).rows[0].n).toBe(0);
  });
});
