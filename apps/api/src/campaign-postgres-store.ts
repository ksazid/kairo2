import type { Pool, PoolClient } from "pg";
import { ConcurrencyConflictError, ResourceNotFoundError } from "@kairo/domain";
import type { Campaign, ContentAsset, ContentVersion } from "@kairo/domain/campaign";
import type { CampaignDetail, CampaignRepository } from "@kairo/domain/campaign-service";
import { resolveMediaSource } from "@kairo/domain/media-source";
import { hasMediaSourceColumn } from "./media-source-column";

export class PgCampaignRepository implements CampaignRepository {
  constructor(private readonly pool: Pool) {}
  async saveCampaign(accountId: string, c: Campaign): Promise<Campaign> { const client=await this.pool.connect(); try { const ws=await scope(client,accountId,c.brandId); if(ws!==c.workspaceId) throw new ResourceNotFoundError("Brand not found"); await client.query(`insert into campaigns(id,workspace_id,brand_id,idea_id,research_id,angle_id,name,objective,supporting_claim_ids,status,created_at,planned_asset_count) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)`,[c.id,c.workspaceId,c.brandId,c.ideaId,c.researchId,c.angleId,c.name,c.objective,JSON.stringify(c.supportingClaimIds),c.status,c.createdAt,c.plannedAssetCount??null]); return c; } finally { client.release(); } }
  async saveManualDraft(accountId: string, c: Campaign, a: ContentAsset, v: ContentVersion, fingerprint: string): Promise<{ campaignId: string; assetId: string }> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const ws = await scope(client, accountId, c.brandId);
      if (ws !== c.workspaceId) throw new ResourceNotFoundError("Brand not found");
      const result = await client.query(
        `insert into campaigns(id,workspace_id,brand_id,name,objective,supporting_claim_ids,status,created_at,planned_asset_count,manual_request_fingerprint)
         values($1,$2,$3,$4,$5,'[]','draft',$6,1,$7) on conflict do nothing`,
        [c.id, ws, c.brandId, c.name, c.objective, c.createdAt, fingerprint],
      );
      if (!result.rowCount) {
        const existing = await client.query<{ manual_request_fingerprint: string }>(
          `select coalesce(c.manual_request_fingerprint,
            case when r.runtime_provenance->>'runtime'='verified-carousel-source-v1'
              then r.runtime_provenance->>'originalManualRequestFingerprint' end) as manual_request_fingerprint
            from campaigns c left join research_dossiers r on r.id=c.research_id and r.workspace_id=c.workspace_id and r.brand_id=c.brand_id
            where c.id=$1 and c.workspace_id=$2 and c.brand_id=$3`, [c.id, ws, c.brandId],
        );
        if (existing.rows[0]?.manual_request_fingerprint !== fingerprint) throw new ConcurrencyConflictError("This draft was already saved with different details.");
      } else {
        await client.query(
          `insert into content_assets(id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at)
           values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'[]',1,'draft',$11)`,
          [a.id, ws, c.brandId, c.id, a.channel, a.format, a.audience, a.topic, a.hookType, a.cta, a.createdAt],
        );
        await insertVersion(client, v);
      }
      await client.query("commit");
      return { campaignId: c.id, assetId: a.id };
    } catch (e) { await rollback(client); throw e; } finally { client.release(); }
  }
  async listCampaigns(accountId:string,brandId:string):Promise<Campaign[]>{const client=await this.pool.connect();try{const ws=await scope(client,accountId,brandId);const r=await client.query<CampaignRow>(campaignSelect+` where workspace_id=$1 and brand_id=$2 order by created_at desc,id`,[ws,brandId]);return r.rows.map(toCampaign);}finally{client.release();}}
  async getCampaign(accountId:string,brandId:string,id:string):Promise<CampaignDetail|null>{
    const client=await this.pool.connect();
    try {
      const ws=await scope(client,accountId,brandId);
      const detail=await loadDetail(client,ws,brandId,id);
      if(!detail) return null;
      try {
        const bookmark=await client.query(
          "select 1 from campaign_bookmarks where account_id=$1 and workspace_id=$2 and brand_id=$3 and campaign_id=$4",
          [accountId,ws,brandId,id],
        );
        return {...detail,saved:Boolean(bookmark.rowCount)};
      } catch (error) {
        // Keep campaign opening usable during a staged schema rollout. Omit
        // the saved state rather than make the web client show a false Save.
        if (error && typeof error === "object" && "code" in error && error.code === "42P01") return detail;
        throw error;
      }
    } finally { client.release(); }
  }
  async setCampaignSaved(accountId:string,brandId:string,campaignId:string,saved:boolean):Promise<boolean>{
    const action=saved
      ? `insert into campaign_bookmarks(account_id,workspace_id,brand_id,campaign_id)
         select $1,workspace_id,brand_id,id from target on conflict (account_id,campaign_id) do nothing returning 1`
      : `delete from campaign_bookmarks b using target t
         where b.account_id=$1 and b.workspace_id=t.workspace_id and b.brand_id=t.brand_id and b.campaign_id=t.id returning 1`;
    const result=await this.pool.query(
      `with target as (
         select c.workspace_id,c.brand_id,c.id from campaigns c
         join workspace_memberships m on m.workspace_id=c.workspace_id
         where m.account_id=$1 and m.active=true and c.brand_id=$2 and c.id=$3
       ), changed as (${action}) select id from target`,
      [accountId,brandId,campaignId],
    );
    if (!result.rowCount) throw new ResourceNotFoundError("Campaign not found");
    return saved;
  }
  async saveAssetWithVersion(accountId:string,a:ContentAsset,v:ContentVersion):Promise<CampaignDetail>{const client=await this.pool.connect();try{await client.query("begin");const ws=await scope(client,accountId,a.brandId);const campaign=await loadDetail(client,ws,a.brandId,a.campaignId);if(!campaign)throw new ResourceNotFoundError("Campaign not found");await client.query(`insert into content_assets(id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)`,[a.id,ws,a.brandId,a.campaignId,a.channel,a.format,a.audience,a.topic,a.hookType,a.cta,JSON.stringify(a.supportingClaimIds),a.currentVersion,a.status,a.createdAt]);await insertVersion(client,v);await client.query("commit");return (await loadDetail(client,ws,a.brandId,a.campaignId))!;}catch(e){await rollback(client);throw e;}finally{client.release();}}
  async archiveDuplicateAssets(accountId:string,brandId:string,keepAssetId:string,archiveAssetIds:string[]){
    const client=await this.pool.connect();
    try{
      await client.query("begin");
      const ws=await scope(client,accountId,brandId);
      const keep=await client.query(`select id from content_assets where workspace_id=$1 and brand_id=$2 and id=$3 and status<>'archived' for update`,[ws,brandId,keepAssetId]);
      if(!keep.rowCount) throw new ResourceNotFoundError("The copy to keep was not found.");
      const archived:string[]=[]; const skipped:Array<{assetId:string;reason:string}>=[];
      for(const assetId of archiveAssetIds){
        const row=(await client.query(`select id,status from content_assets where workspace_id=$1 and brand_id=$2 and id=$3 for update`,[ws,brandId,assetId])).rows[0];
        if(!row){skipped.push({assetId,reason:"Not found in this Brand."});continue;}
        if(row.status==="archived"){archived.push(assetId);continue;}
        const locked=await client.query(`select 1 from content_approvals where workspace_id=$1 and brand_id=$2 and asset_id=$3
          union all select 1 from publish_commands where workspace_id=$1 and brand_id=$2 and asset_id=$3 and status<>'cancelled' limit 1`,[ws,brandId,assetId]);
        if(locked.rowCount){skipped.push({assetId,reason:"Approved or publishing copies are kept. Open it to check before archiving."});continue;}
        await client.query(`update content_assets set status='archived' where workspace_id=$1 and brand_id=$2 and id=$3`,[ws,brandId,assetId]);
        archived.push(assetId);
      }
      await client.query("commit");
      return {keptAssetId:keepAssetId,archivedAssetIds:archived,skipped};
    }catch(e){await rollback(client);throw e;}finally{client.release();}
  }
  async archiveAsset(accountId:string,brandId:string,assetId:string){
    const client=await this.pool.connect();
    try{
      await client.query("begin");
      const ws=await scope(client,accountId,brandId);
      const row=(await client.query(`select id,status from content_assets where workspace_id=$1 and brand_id=$2 and id=$3 for update`,[ws,brandId,assetId])).rows[0];
      if(!row) throw new ResourceNotFoundError("Draft not found in this Brand.");
      if(row.status!=="archived"){
        const locked=await client.query(`select 1 from content_approvals where workspace_id=$1 and brand_id=$2 and asset_id=$3
          union all select 1 from publish_commands where workspace_id=$1 and brand_id=$2 and asset_id=$3 and status<>'cancelled' limit 1`,[ws,brandId,assetId]);
        if(locked.rowCount) throw new ConcurrencyConflictError("Approved or publishing copies cannot be archived. Open it to check its status first.");
        await client.query(`update content_assets set status='archived' where workspace_id=$1 and brand_id=$2 and id=$3`,[ws,brandId,assetId]);
      }
      await client.query("commit");
      return {assetId,status:"archived" as const};
    }catch(e){await rollback(client);throw e;}finally{client.release();}
  }
  async appendVersion(accountId:string,brandId:string,campaignId:string,assetId:string,expectedVersion:number,build:(a:ContentAsset,p:ContentVersion)=>ContentVersion):Promise<CampaignDetail>{const client=await this.pool.connect();try{await client.query("begin");const ws=await scope(client,accountId,brandId);const ar=await client.query<AssetRow>(assetSelect+` where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and id=$4 for update`,[ws,brandId,campaignId,assetId]);const row=ar.rows[0];if(!row)throw new ResourceNotFoundError("Content Asset not found");if(row.current_version!==expectedVersion)throw new ConcurrencyConflictError("Content Version is stale");const vr=await client.query<VersionRow>(versionSelect(await hasMediaSourceColumn(client))+` where asset_id=$1 and version=$2`,[assetId,expectedVersion]);if(!vr.rows[0])throw new ResourceNotFoundError("Content Version not found");const next=build(toAsset(row),toVersion(vr.rows[0]));await insertVersion(client,next);await client.query(`update content_assets set current_version=$1 where id=$2`,[next.version,assetId]);await client.query("commit");return (await loadDetail(client,ws,brandId,campaignId))!;}catch(e){await rollback(client);throw e;}finally{client.release();}}
}
type CampaignRow={id:string;workspace_id:string;brand_id:string;idea_id:string|null;research_id:string|null;angle_id:string|null;name:string;objective:string;supporting_claim_ids:string[];status:"draft";created_at:Date|string;planned_asset_count:number|null};
type AssetRow={id:string;workspace_id:string;brand_id:string;campaign_id:string;channel:ContentAsset["channel"];format:string;audience:string;topic:string;hook_type:string;cta:string;supporting_claim_ids:string[];current_version:number;status:"draft"|"archived";created_at:Date|string};
type VersionRow={id:string;workspace_id:string;brand_id:string;campaign_id:string;asset_id:string;version:number;parent_version_id:string|null;content:string;supporting_claim_ids:string[];actor:ContentVersion["actor"];action:ContentVersion["action"];library_asset_refs:NonNullable<ContentVersion["libraryAssetRefs"]>;provenance:ContentVersion["provenance"]|null;media_source:ContentVersion["mediaSource"]|null;media_attribution:string|null;created_at:Date|string};
const campaignSelect=`select id,workspace_id,brand_id,idea_id,research_id,angle_id,name,objective,supporting_claim_ids,status,created_at,planned_asset_count from campaigns`;
const assetSelect=`select id,workspace_id,brand_id,campaign_id,channel,format,audience,topic,hook_type,cta,supporting_claim_ids,current_version,status,created_at from content_assets`;
/* Deploy-order resilient (QA B.8): media_source selected/inserted
   only when migration 0066 has landed; before that, NULL
   provenance + legacy caption derivation in toVersion. */
const versionSelect=(hasMedia:boolean)=>`select id,workspace_id,brand_id,campaign_id,asset_id,version,parent_version_id,content,supporting_claim_ids,actor,action,library_asset_refs,provenance,${hasMedia?"media_source,media_attribution":"null as media_source,null as media_attribution"},created_at from content_versions`;
async function loadDetail(c:PoolClient,ws:string,b:string,id:string):Promise<CampaignDetail|null>{const cr=await c.query<CampaignRow>(campaignSelect+` where workspace_id=$1 and brand_id=$2 and id=$3`,[ws,b,id]);if(!cr.rows[0])return null;const hasMedia=await hasMediaSourceColumn(c);const ar=await c.query<AssetRow>(assetSelect+` where campaign_id=$1 order by created_at,id`,[id]);const assets=[];for(const row of ar.rows){const vr=await c.query<VersionRow>(versionSelect(hasMedia)+` where asset_id=$1 order by version`,[row.id]);assets.push({asset:toAsset(row),versions:vr.rows.map(toVersion)});}return{campaign:toCampaign(cr.rows[0]),assets};}
async function insertVersion(c:PoolClient,v:ContentVersion){const hasMedia=await hasMediaSourceColumn(c);if(hasMedia){await c.query(`insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,parent_version_id,content,supporting_claim_ids,actor,action,library_asset_refs,provenance,media_source,media_attribution,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12::jsonb,$13::jsonb,$14,$15,$16)`,[v.id,v.workspaceId,v.brandId,v.campaignId,v.assetId,v.version,v.parentVersionId,v.content,JSON.stringify(v.supportingClaimIds),v.actor,v.action,JSON.stringify(v.libraryAssetRefs??[]),v.provenance?JSON.stringify(v.provenance):null,v.mediaSource??null,v.mediaAttribution??null,v.createdAt]);}else{await c.query(`insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,parent_version_id,content,supporting_claim_ids,actor,action,library_asset_refs,provenance,created_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12::jsonb,$13::jsonb,$14)`,[v.id,v.workspaceId,v.brandId,v.campaignId,v.assetId,v.version,v.parentVersionId,v.content,JSON.stringify(v.supportingClaimIds),v.actor,v.action,JSON.stringify(v.libraryAssetRefs??[]),v.provenance?JSON.stringify(v.provenance):null,v.createdAt]);}}
function toCampaign(r:CampaignRow):Campaign{return{id:r.id,workspaceId:r.workspace_id,brandId:r.brand_id,ideaId:r.idea_id,researchId:r.research_id,angleId:r.angle_id,name:r.name,objective:r.objective,supportingClaimIds:r.supporting_claim_ids,status:r.status,createdAt:iso(r.created_at),...(r.planned_asset_count==null?{}:{plannedAssetCount:r.planned_asset_count})}}
function toAsset(r:AssetRow):ContentAsset{return{id:r.id,workspaceId:r.workspace_id,brandId:r.brand_id,campaignId:r.campaign_id,channel:r.channel,format:r.format,audience:r.audience,topic:r.topic,hookType:r.hook_type,cta:r.cta,supportingClaimIds:r.supporting_claim_ids,currentVersion:r.current_version,status:r.status,createdAt:iso(r.created_at)}}
function toVersion(r:VersionRow):ContentVersion{/* Authority recomputed from refs on read (QA e78a852 B.2): structured/legacy labels with zero refs never resurrect; AI/owner refs are labelled from the refs themselves. */const refs=r.library_asset_refs??[];const media=resolveMediaSource({mediaSource:r.media_source??undefined,mediaAttribution:r.media_attribution??undefined,content:r.content,refs});return{id:r.id,workspaceId:r.workspace_id,brandId:r.brand_id,campaignId:r.campaign_id,assetId:r.asset_id,version:r.version,parentVersionId:r.parent_version_id,content:r.content,supportingClaimIds:r.supporting_claim_ids,actor:r.actor,action:r.action,createdAt:iso(r.created_at),libraryAssetRefs:refs,...(media.mediaSource?{mediaSource:media.mediaSource}:{}),...(media.mediaAttribution?{mediaAttribution:media.mediaAttribution}:{}),...(r.provenance?{provenance:r.provenance}:{})}}
async function scope(c:PoolClient,a:string,b:string){const r=await c.query<{workspace_id:string}>(`select b.workspace_id from brands b join workspace_memberships m on m.workspace_id=b.workspace_id where m.account_id=$1 and m.active=true and b.id=$2`,[a,b]);if(!r.rows[0])throw new ResourceNotFoundError("Brand not found");return r.rows[0].workspace_id;}
function iso(v:Date|string){return v instanceof Date?v.toISOString():new Date(v).toISOString()} async function rollback(c:PoolClient){try{await c.query("rollback")}catch{}}
