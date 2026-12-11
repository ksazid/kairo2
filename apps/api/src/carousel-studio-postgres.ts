import{createHash,randomUUID}from"node:crypto";
import type{Pool,PoolClient}from"pg";
import{DomainValidationError,ResourceNotFoundError}from"@kairo/domain";
import{sameCarouselCopy,validateCarouselProject,type CarouselProject,type CarouselProjectSlide}from"@kairo/domain/carousel-project";

export interface CarouselProjectInput{contentVersionId:string;project:CarouselProject;templateId:string;style?:Record<string,unknown>}
export interface RenderedSlideInput{slideId:string;position:number;objectKey:string;sha256:string;mimeType:"image/png"|"image/jpeg"|"image/webp";width:number;height:number;sizeBytes:number}
export interface RenderedThumbnailInput{objectKey:string;sha256:string;mimeType:"image/png";width:number;height:number;sizeBytes:number}
export interface RenderedVersionInput{id?:string;version:number;projectRevision:number;storageProvider:string;manifestObjectKey:string;manifestSha256:string;thumbnail?:RenderedThumbnailInput;qualityReport:{findings:unknown[];blockingErrorCount:number};status:"rendering"|"ready"|"failed";failureReason?:string;slides:RenderedSlideInput[]}
type ImportBinding={contentVersionId:string;channelAccountId:string;captionSha256:string;destinationRef:string;reviewedProjectSha256?:string};
export const carouselImportProjectSha256=(project:CarouselProject)=>createHash("sha256").update(JSON.stringify(validateCarouselProject(project))).digest("hex");
export interface TemporaryObjectSigner{sign(input:{storageProvider:string;objectKey:string;expiresInSeconds:number}):Promise<string>}

export class PgCarouselStudioStore{
 constructor(private pool:Pool,private now:()=>Date=()=>new Date(),private id:()=>string=randomUUID,private signer?:TemporaryObjectSigner,private brandBrain?: (accountId:string, brandId:string) => Promise<Array<{fieldKey:string;value:string;state:string}>>){}
 async getReview(accountId:string,brandId:string,campaignId:string,assetId:string,approvedRenderVersionId?:string){const client=await this.pool.connect();try{const workspaceId=await scope(client,accountId,brandId);const projectResult=await client.query(`select p.* from carousel_projects p
    join content_assets a on a.workspace_id=p.workspace_id and a.brand_id=p.brand_id and a.campaign_id=p.campaign_id and a.id=p.content_asset_id
    join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.campaign_id=a.campaign_id and v.asset_id=a.id and v.version=a.current_version and v.id=p.content_version_id
    where p.workspace_id=$1 and p.brand_id=$2 and p.campaign_id=$3 and p.content_asset_id=$4
    order by p.updated_at desc,p.id limit 1`,[workspaceId,brandId,campaignId,assetId]);const project=projectResult.rows[0];if(!project)throw new ResourceNotFoundError("Carousel project not found");return await this.view(client,project,approvedRenderVersionId)}finally{client.release()}}
 /**
  * First-slide thumbnails for the content list, keyed by content asset.
  * Rendered carousel slides are not library media refs, so the list had no
  * preview for Carousel Studio cards. Mirrors getReview's render choice:
  * the approved render when one exists, otherwise the latest ready render
  * of the current project revision, bound to the asset's current content
  * version. Tenant scope is checked first and only short-lived signed URLs
  * leave the API — never object keys.
  */
 async listContentThumbnails(accountId:string,brandId:string){
  const client=await this.pool.connect();
  try{
   const workspaceId=await scope(client,accountId,brandId);
   if(!this.signer)return[];
   const result=await client.query(`
    select a.id as asset_id,r.storage_provider,
     coalesce(r.thumbnail_object_key,first_slide.object_key) as object_key,
     (select count(*)::int from carousel_rendered_slide_assets s where s.rendered_version_id=r.id) as slide_count,
     (approval.id is not null) as approved,r.version as render_version,p.updated_at as project_updated_at
    from carousel_projects p
    join content_assets a on a.workspace_id=p.workspace_id and a.brand_id=p.brand_id
     and a.campaign_id=p.campaign_id and a.id=p.content_asset_id and lower(a.format)='carousel'
    join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id
     and v.campaign_id=a.campaign_id and v.asset_id=a.id and v.version=a.current_version
     and v.id=p.content_version_id
    left join lateral (
     select id,rendered_version_id from carousel_rendered_approvals
     where workspace_id=p.workspace_id and brand_id=p.brand_id and project_id=p.id
     order by approved_at desc,id limit 1
    ) approval on true
    join carousel_rendered_asset_versions r on r.workspace_id=p.workspace_id and r.brand_id=p.brand_id
     and r.project_id=p.id and r.status='ready'
     and (r.id=approval.rendered_version_id
       or (approval.id is null and r.project_revision=p.revision))
    left join lateral (
     select object_key from carousel_rendered_slide_assets
     where rendered_version_id=r.id order by position limit 1
    ) first_slide on true
    where p.workspace_id=$1 and p.brand_id=$2
     and coalesce(r.thumbnail_object_key,first_slide.object_key) is not null
    order by a.id,approved desc,r.version desc,p.updated_at desc,p.id`,[workspaceId,brandId]);
   const seen=new Set<string>(),thumbnails=[];
   for(const row of result.rows){
    const assetId=String(row.asset_id);
    if(seen.has(assetId))continue;
    seen.add(assetId);
    thumbnails.push({assetId,slideCount:Number(row.slide_count),
     previewUrl:await this.signer.sign({storageProvider:row.storage_provider,objectKey:row.object_key,expiresInSeconds:900})});
   }
   return thumbnails;
  }finally{client.release()}
 }
 async bootstrap(accountId:string,brandId:string,campaignId:string,assetId:string,templateId: "kairo-brand" | "kairo-editorial-v1" = "kairo-brand", prepared?: {contentVersionId:string;project:CarouselProject}){const client=await this.pool.connect();let input:CarouselProjectInput;try{const workspaceId=await scope(client,accountId,brandId),row=(await client.query(`select a.*,v.id content_version_id,v.content,v.supporting_claim_ids version_claim_ids,c.supporting_claim_ids campaign_claim_ids from content_assets a join content_versions v on v.asset_id=a.id and v.version=a.current_version join campaigns c on c.id=a.campaign_id and c.workspace_id=a.workspace_id and c.brand_id=a.brand_id where a.workspace_id=$1 and a.brand_id=$2 and a.campaign_id=$3 and a.id=$4`,[workspaceId,brandId,campaignId,assetId])).rows[0];if(!row)throw new ResourceNotFoundError("Carousel Content Asset not found");if(String(row.format).toLowerCase()!=="carousel")throw new DomainValidationError("Content Asset is not a Carousel");const claimIds=((row.hook_type==="Owner-written" ? (Array.isArray(row.version_claim_ids) ? row.version_claim_ids : []) : [...(Array.isArray(row.supporting_claim_ids)?row.supporting_claim_ids:[]),...(Array.isArray(row.campaign_claim_ids)?row.campaign_claim_ids:[])]) as unknown[]).filter((value,index,all)=>typeof value==="string"&&value.trim()&&all.indexOf(value)===index) as string[];if(!claimIds.length)throw new DomainValidationError("Carousel requires at least one supporting Claim");const content=required(row.content,"content",5000);
    const previous=(await client.query(`select id,template_id from carousel_projects
      where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and content_asset_id=$4
        and content_version_id<>$5 order by updated_at desc,id limit 1`,[workspaceId,brandId,campaignId,assetId,row.content_version_id])).rows[0];
    if (prepared && (prepared.contentVersionId !== row.content_version_id ||
      prepared.project.caption !== content ||
      prepared.project.supportingClaimIds.some(id => !(Array.isArray(row.version_claim_ids) && row.version_claim_ids.includes(id))))) {
      throw new DomainValidationError("The caption changed. Reload before preparing its slides.");
    }
    if(previous){
      const inherited=await this.readRenderSource(accountId,brandId,String(previous.id),client,workspaceId);
      input={contentVersionId:String(row.content_version_id),templateId:String(previous.template_id),style:inherited.style,project:{...inherited.project,caption:content}};
    }else if(prepared){
      input={contentVersionId:prepared.contentVersionId,templateId,style:await this.brandStyle(accountId,brandId),project:prepared.project};
    }else{
      const sentences = content.split(/(?<=[.!?])\s+/).filter(Boolean);
      const insight = (sentences.slice(0, 2).join(" ") || content).slice(0, 2000);
      const manual = row.hook_type === "Owner-written";
      const audience = required(row.audience, "audience", 400);
      const authoredCta = required(row.cta, "cta", 500);
      // The manual draft keeps placeholder metadata for older readers. Keep it
      // out of slide copy while preserving the validated three-part layout.
      const coverBody = manual && audience === "Not specified" ? "A source-backed takeaway." : `For ${audience}.`;
      const cta = manual && authoredCta === "Not specified" ? "Save this for later." : authoredCta;
      const topic = required(row.topic, "topic", 300);
      input = {
        contentVersionId: String(row.content_version_id), templateId, style: await this.brandStyle(accountId, brandId),
        project: {
          schemaVersion: 1, format: "carousel", structure: "listicle", coverHook: topic, caption: content, cta,
          supportingClaimIds: claimIds,
          slides: [
            { id: "hook", role: "hook", headline: required(topic, "topic", 240), body: coverBody, supportingClaimIds: claimIds },
            { id: "insight", role: "list-item", headline: manual ? "Key takeaway" : required(row.hook_type, "hookType", 240), body: insight, supportingClaimIds: claimIds },
            { id: "cta", role: "cta", headline: "Your next step", body: cta, supportingClaimIds: claimIds },
          ],
        },
      };
    }
  } finally { client.release(); }
  return this.upsert(accountId, brandId, campaignId, assetId, input, true);
 }
 private async brandStyle(accountId:string,brandId:string):Promise<Record<string,unknown>>{
    const fields = this.brandBrain ? await this.brandBrain(accountId, brandId) : [];
    // Suggestions are for review; do not make a sampled palette a Brand rule.
    const visualValue = (key: string) => fields.find(field => field.fieldKey === key && field.state === "confirmed")?.value.trim();
    const font = visualValue("content.typography-direction");
    const color = visualValue("content.color-direction");
    const visualDirection = visualValue("content.visual-direction");
    const imageryDirection = visualValue("content.imagery-direction");
    const brandDescription = fields.find(field => field.fieldKey === "identity.description" && field.state !== "stale")?.value.trim();
    const hexes = [...(color?.match(/#[0-9a-f]{6}/gi) ?? [])].slice(0, 3)
      .map(hex => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)));
    return {
      styleId: "brand-brain",
      ...(font ? { headingFontLabel: font.slice(0, 200), bodyFontLabel: font.slice(0, 200) } : {}),
      ...(hexes[0] ? { background: hexes[0] } : {}),
      ...(hexes[1] ? { foreground: hexes[1] } : {}),
      ...(hexes[2] ? { accent: hexes[2] } : {}),
      ...(visualDirection ? { visualDirection } : {}),
      ...(imageryDirection ? { imageryDirection } : {}),
      ...(brandDescription ? { brandDescription } : {}),
    };
 }
 async getRenderSource(accountId:string,brandId:string,projectId:string){return this.readRenderSource(accountId,brandId,projectId)}
 private async readRenderSource(accountId:string,brandId:string,projectId:string,scopedClient?:PoolClient,scopedWorkspaceId?:string){const client=scopedClient??await this.pool.connect();try{const workspaceId=scopedWorkspaceId??await scope(client,accountId,brandId),project=(await client.query(`select * from carousel_projects where workspace_id=$1 and brand_id=$2 and id=$3`,[workspaceId,brandId,projectId])).rows[0];if(!project)throw new ResourceNotFoundError("Carousel project not found");const slides=(await client.query(`select * from carousel_project_slides where project_id=$1 order by position`,[projectId])).rows,next=(await client.query(`select coalesce(max(version),0)+1 as version from carousel_rendered_asset_versions where project_id=$1`,[projectId])).rows[0];return{workspaceId,brandId,projectId,revision:Number(project.revision),version:Number(next.version),templateId:String(project.template_id),style:object(project.style??{},"style"),project:validateCarouselProject({schemaVersion:1,format:"carousel",structure:project.structure,coverHook:project.cover_hook,slides:slides.map((row):CarouselProjectSlide=>({id:String(row.id),role:row.role,headline:String(row.headline),body:String(row.body),supportingClaimIds:row.supporting_claim_ids,...(row.image_asset_id?{imageAssetId:String(row.image_asset_id)}:{})})),caption:project.caption,cta:project.cta,supportingClaimIds:project.supporting_claim_ids})}}finally{if(!scopedClient)client.release()}}
 async upsert(accountId:string,brandId:string,campaignId:string,assetId:string,input:CarouselProjectInput,reuseExisting=false){const project=validateCarouselProject(input.project),now=this.now().toISOString(),projectId=/^source-version-[a-f0-9]{64}$/.test(input.contentVersionId)?`carousel-${input.contentVersionId.slice("source-version-".length)}`:`carousel-${this.id()}`,templateId=required(input.templateId,"templateId",300),style=object(input.style??{},"style");const client=await this.pool.connect();try{const workspaceId=await scope(client,accountId,brandId);await client.query("begin");try{// Serialize bootstrap for a Content Asset and reject a version edited while loading the previous draft.
    const current=(await client.query(`select v.id from content_assets a
      join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.campaign_id=a.campaign_id and v.asset_id=a.id and v.version=a.current_version
      where a.workspace_id=$1 and a.brand_id=$2 and a.campaign_id=$3 and a.id=$4 for update of a`,[workspaceId,brandId,campaignId,assetId])).rows[0];
    if(!current||current.id!==input.contentVersionId)throw new DomainValidationError("Carousel must use the current Content Version");
    const existing=await client.query(`select * from carousel_projects where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and content_asset_id=$4 and content_version_id=$5 order by updated_at desc,id limit 1 for update`,[workspaceId,brandId,campaignId,assetId,input.contentVersionId]);
    if(reuseExisting&&existing.rows[0]){await client.query("commit");return await this.view(client,existing.rows[0]);}
    const id=existing.rows[0]?.id??projectId;if(existing.rows[0])await client.query(`update carousel_projects set content_version_id=$5,structure=$6,cover_hook=$7,caption=$8,cta=$9,supporting_claim_ids=$10::jsonb,template_id=$11,style=$12::jsonb,revision=revision+1,updated_at=$13 where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and content_asset_id=$4 and content_version_id=$5 and id=$14`,[workspaceId,brandId,campaignId,assetId,input.contentVersionId,project.structure,project.coverHook,project.caption,project.cta,JSON.stringify(project.supportingClaimIds),templateId,JSON.stringify(style),now,id]);else await client.query(`insert into carousel_projects(id,workspace_id,brand_id,campaign_id,content_asset_id,content_version_id,schema_version,structure,cover_hook,caption,cta,supporting_claim_ids,template_id,style,created_at,updated_at) values($1,$2,$3,$4,$5,$6,1,$7,$8,$9,$10,$11::jsonb,$12,$13::jsonb,$14,$14)`,[id,workspaceId,brandId,campaignId,assetId,input.contentVersionId,project.structure,project.coverHook,project.caption,project.cta,JSON.stringify(project.supportingClaimIds),templateId,JSON.stringify(style),now]);await client.query(`delete from carousel_project_slides where project_id=$1`,[id]);for(const[ position,slide]of project.slides.entries())await client.query(`insert into carousel_project_slides(project_id,id,position,role,headline,body,image_asset_id,supporting_claim_ids,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,[id,slide.id,position,slide.role,slide.headline,slide.body,slide.imageAssetId??null,JSON.stringify(slide.supportingClaimIds),now]);await client.query("commit");const row=(await client.query(`select * from carousel_projects where id=$1`,[id])).rows[0];return await this.view(client,row)}catch(error){await rollback(client);throw error}}finally{client.release()}}
 async editText(accountId:string,brandId:string,campaignId:string,assetId:string,slideId:string,expected:number,input:{headline:string;body:string}){
  return this.mutate(accountId,brandId,campaignId,assetId,expected,async(client,project)=>{
   const headline=required(input.headline,"headline",240);
   const body=required(input.body,"body",2000);
   const result=await client.query<{ position: number; role: string; previousHeadline: string; previousBody: string }>(
    `with previous as materialized (
       select position,role,headline,body from carousel_project_slides where project_id=$1 and id=$2
     )
     update carousel_project_slides as slide set headline=$3,body=$4,revision=slide.revision+1,updated_at=$5
       from previous where slide.project_id=$1 and slide.id=$2
       returning slide.position,previous.role,previous.headline as "previousHeadline",previous.body as "previousBody"`,
    [project.id,slideId,headline,body,this.now().toISOString()]
   );
   const previous=result.rows[0];
   if(!previous)throw new ResourceNotFoundError("Carousel slide not found");
   // A mirrored project CTA must change with its editable slide, or both versions render.
   // Preserve deliberately distinct project CTAs on existing authored carousels.
   if(previous.role==="cta" && typeof project.cta==="string"){
    const replacement = sameCarouselCopy(project.cta,previous.previousBody) ? body
      : sameCarouselCopy(project.cta,previous.previousHeadline) ? headline : undefined;
    if(replacement!==undefined)await client.query(
     `update carousel_projects set cta=$2 where id=$1`,[project.id,required(replacement,"cta",500)]
    );
   }
   // The renderer draws project-level cover copy on slide one. If it stays stale, the
   // edited headline appears alongside the old hook and can fail the copy-density gate.
   if(Number(previous.position)===0)await client.query(
    `update carousel_projects set cover_hook=$2 where id=$1`,[project.id,headline]
   );
  });
 }
 async addSlide(accountId:string,brandId:string,campaignId:string,assetId:string,expected:number,input:{headline:string;body:string}){
  const headline=required(input.headline,"headline",240),body=required(input.body,"body",2000);
  return this.mutate(accountId,brandId,campaignId,assetId,expected,async(client,project)=>{
   const slides=(await client.query(`select id,position,role from carousel_project_slides where project_id=$1 order by position`,[project.id])).rows;
   if(slides.length>=10)throw new DomainValidationError("Instagram carousel allows at most 10 slides");
   const cta=slides.at(-1);
   if(!cta||cta.role!=="cta"||Number(cta.position)!==slides.length-1)throw new DomainValidationError("Carousel must end with a CTA");
   const claimIds=project.supporting_claim_ids;
   if(!Array.isArray(claimIds)||!claimIds.length)throw new DomainValidationError("Carousel requires at least one supporting Claim");
   const now=this.now().toISOString();
   await client.query(`update carousel_project_slides set position=$3,revision=revision+1,updated_at=$4 where project_id=$1 and id=$2`,[project.id,cta.id,slides.length,now]);
   await client.query(`insert into carousel_project_slides(project_id,id,position,role,headline,body,supporting_claim_ids,updated_at) values($1,$2,$3,'list-item',$4,$5,$6::jsonb,$7)`,[project.id,`slide-${this.id()}`,slides.length-1,headline,body,JSON.stringify(claimIds),now]);
  });
 }
 async replaceImage(accountId:string,brandId:string,campaignId:string,assetId:string,slideId:string,expected:number,imageAssetId:string|null){return this.mutate(accountId,brandId,campaignId,assetId,expected,async(client,project)=>{const result=await client.query(`update carousel_project_slides set image_asset_id=$3,revision=revision+1,updated_at=$4 where project_id=$1 and id=$2 returning id`,[project.id,slideId,imageAssetId?required(imageAssetId,"imageAssetId",600):null,this.now().toISOString()]);if(!result.rowCount)throw new ResourceNotFoundError("Carousel slide not found")})}
 async reorder(accountId:string,brandId:string,campaignId:string,assetId:string,expected:number,slideIds:string[]){return this.mutate(accountId,brandId,campaignId,assetId,expected,async(client,project)=>{const rows=await client.query(`select id from carousel_project_slides where project_id=$1 order by position`,[project.id]),existing=rows.rows.map(row=>String(row.id));if(slideIds.length!==existing.length||new Set(slideIds).size!==existing.length||existing.some(id=>!slideIds.includes(id)))throw new DomainValidationError("slideIds must contain every project slide exactly once");await client.query(`update carousel_project_slides set position=position+100 where project_id=$1`,[project.id]);for(const[position,id]of slideIds.entries())await client.query(`update carousel_project_slides set position=$3,revision=revision+1,updated_at=$4 where project_id=$1 and id=$2`,[project.id,id,position,this.now().toISOString()])})}
 async changeStyle(accountId:string,brandId:string,campaignId:string,assetId:string,expected:number,input:{templateId:string;style:Record<string,unknown>}){return this.mutate(accountId,brandId,campaignId,assetId,expected,async(client,project)=>{await client.query(`update carousel_projects set template_id=$2,style=$3::jsonb where id=$1`,[project.id,required(input.templateId,"templateId",300),JSON.stringify(object(input.style,"style"))])})}
 async requestRegeneration(accountId:string,brandId:string,campaignId:string,assetId:string,slideId:string,expected:number,instruction?:string){let requestId="";const review=await this.mutate(accountId,brandId,campaignId,assetId,expected,async(client,project)=>{const slide=await client.query(`select 1 from carousel_project_slides where project_id=$1 and id=$2`,[project.id,slideId]);if(!slide.rowCount)throw new ResourceNotFoundError("Carousel slide not found");requestId=`carousel-regeneration-${this.id()}`;await client.query(`insert into carousel_slide_regeneration_requests(id,workspace_id,brand_id,project_id,slide_id,requested_by_account_id,instruction,status,requested_at) values($1,$2,$3,$4,$5,$6,$7,'queued',$8)`,[requestId,project.workspace_id,brandId,project.id,slideId,accountId,instruction?required(instruction,"instruction",2000):null,this.now().toISOString()])});return{requestId,status:"queued" as const,review}}
 async saveRenderedVersion(accountId:string,brandId:string,projectId:string,input:RenderedVersionInput){
  // The externally callable renderer cannot claim identities reserved for the trusted importer.
  if(input.id?.startsWith("carousel-import-")) throw new DomainValidationError("Private import versions use a separate save path");
  return this.persistRenderedVersion(accountId,brandId,projectId,input);
 }
 async getPrivateImportBinding(accountId:string,brandId:string,projectId:string,channelAccountId:string){
  const client=await this.pool.connect();
  try{
   const workspaceId=await scope(client,accountId,brandId);
   const result=await client.query(`select p.revision,p.content_version_id,v.content as caption,d.account_ref,
    array(select s.id from carousel_project_slides s where s.project_id=p.id order by s.position) as slide_ids
    from carousel_projects p
    join content_assets a on a.workspace_id=p.workspace_id and a.brand_id=p.brand_id and a.id=p.content_asset_id
    join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.asset_id=a.id
     and v.version=a.current_version and v.id=p.content_version_id
    join channel_accounts d on d.workspace_id=p.workspace_id and d.brand_id=p.brand_id and d.id=$4
     and d.channel='instagram' and d.status='connected' and d.capabilities ? 'publish-carousel'
    where p.workspace_id=$1 and p.brand_id=$2 and p.id=$3 and a.channel='instagram' and a.format='carousel'`,[workspaceId,brandId,projectId,channelAccountId]);
   const row=result.rows[0];
   return row ? {workspaceId,brandId,projectId,channelAccountId,projectRevision:Number(row.revision),
    contentVersionId:String(row.content_version_id),caption:String(row.caption),
    destinationRef:String(row.account_ref),slideIds:row.slide_ids as string[]} : null;
  }finally{client.release()}
 }
 async getPendingImportedSlide(accountId:string,brandId:string,projectId:string,versionId:string,position:number){
  const client=await this.pool.connect();
  try{
   const workspaceId=await scope(client,accountId,brandId);
   if(!/^carousel-import-[a-f0-9]{64}$/.test(versionId) || !Number.isInteger(position) || position<0 || position>9) {
    throw new ResourceNotFoundError("Private carousel slide not found");
   }
   const result=await client.query<{workspaceId:string;provider:string;objectKey:string;sha256:string;sizeBytes:number}>(`
     select p.workspace_id as "workspaceId",r.storage_provider as provider,s.object_key as "objectKey",s.sha256,s.size_bytes::int as "sizeBytes"
     from carousel_projects p
     join content_assets a on a.workspace_id=p.workspace_id and a.brand_id=p.brand_id and a.id=p.content_asset_id
     join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.asset_id=a.id
      and v.version=a.current_version and v.id=p.content_version_id
     join carousel_rendered_asset_versions r on r.workspace_id=p.workspace_id and r.brand_id=p.brand_id and r.project_id=p.id
      and r.project_revision=p.revision and r.status='rendering'
     join carousel_rendered_slide_assets s on s.rendered_version_id=r.id and s.mime_type='image/jpeg'
     where p.workspace_id=$1 and p.brand_id=$2 and p.id=$3 and r.id=$4 and s.position=$5`,
     [workspaceId,brandId,projectId,versionId,position]);
   const slide=result.rows[0];
   if(!slide)throw new ResourceNotFoundError("Private carousel slide not found");
   return slide;
  }finally{client.release()}
 }
 async savePendingImportedVersion(accountId:string,brandId:string,projectId:string,input:RenderedVersionInput,expected:{contentVersionId:string;channelAccountId:string;captionSha256:string;destinationRef:string}){
  if(!input.id || !/^carousel-import-[a-f0-9]{64}$/.test(input.id) || input.status!=="rendering" || input.qualityReport.blockingErrorCount<1) {
   throw new DomainValidationError("Imported versions must stay pending private review");
  }
  return this.persistRenderedVersion(accountId,brandId,projectId,input,expected);
 }
 async saveReviewedImportedVersion(accountId:string,brandId:string,projectId:string,input:RenderedVersionInput,
   binding:ImportBinding & {reviewedProjectSha256:string}){
  if(!input.id || !/^carousel-import-[a-f0-9]{64}$/.test(input.id) || input.status!=="rendering" ||
    !/^[a-f0-9]{64}$/.test(binding.reviewedProjectSha256) || input.slides.some(slide=>slide.mimeType!=="image/jpeg")) {
   throw new DomainValidationError("Invalid reviewed carousel import");
  }
  // Ready for Kairo review only: neither an app approval nor a publish command.
  return this.persistRenderedVersion(accountId,brandId,projectId,{...input,status:"ready",
   qualityReport:{findings:[{severity:"advisory",message:"Exact artwork visually reviewed. Imported JPEG integrity and dimensions verified; renderer measurements do not apply."}],blockingErrorCount:0}},binding);
 }
 private async persistRenderedVersion(accountId:string,brandId:string,projectId:string,input:RenderedVersionInput,importBinding?:ImportBinding){
  const client=await this.pool.connect();
  try{
   const workspaceId=await scope(client,accountId,brandId);
   await client.query("begin");
   try{
    // Match the content-save lock order: asset before project.
    if(importBinding){
     const current=await client.query(`select v.id,v.content as caption
       from carousel_projects p join content_assets a on a.workspace_id=p.workspace_id and a.brand_id=p.brand_id and a.id=p.content_asset_id
       join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.asset_id=a.id and v.version=a.current_version
       where p.workspace_id=$1 and p.brand_id=$2 and p.id=$3 for update of a`,[workspaceId,brandId,projectId]);
     const row=current.rows[0];
     if(row?.id!==importBinding.contentVersionId || createHash("sha256").update(String(row.caption),"utf8").digest("hex")!==importBinding.captionSha256) {
      throw new DomainValidationError("Carousel content version changed");
     }
    }
    const project=(await client.query(`select * from carousel_projects where workspace_id=$1 and brand_id=$2 and id=$3 for update`,[workspaceId,brandId,projectId])).rows[0];
    if(!project)throw new ResourceNotFoundError("Carousel project not found");
    if(input.projectRevision!==Number(project.revision))throw new DomainValidationError("Rendered asset project revision is stale");
    if(importBinding){
     if(project.content_version_id!==importBinding.contentVersionId)throw new DomainValidationError("Carousel content version changed");
     const destination=await client.query(`select 1 from channel_accounts where workspace_id=$1 and brand_id=$2 and id=$3
       and channel='instagram' and status='connected' and capabilities ? 'publish-carousel' and account_ref=$4 for share`,[workspaceId,brandId,importBinding.channelAccountId,importBinding.destinationRef]);
     if(destination.rowCount!==1)throw new DomainValidationError("Instagram carousel destination is no longer connected");
     if(input.status==="ready"){
      const source=await this.readRenderSource(accountId,brandId,projectId,client,workspaceId);
      if(!importBinding.reviewedProjectSha256 ||
         createHash("sha256").update(source.project.caption,"utf8").digest("hex")!==importBinding.captionSha256 ||
         carouselImportProjectSha256(source.project)!==importBinding.reviewedProjectSha256) {
       throw new DomainValidationError("Reviewed carousel copy does not match the current project");
      }
     }
    }
    const expected=(await client.query(`select id,position from carousel_project_slides where project_id=$1 order by position`,[projectId])).rows;if(input.slides.length!==expected.length||expected.some(row=>!input.slides.some(slide=>slide.slideId===row.id&&slide.position===Number(row.position))))throw new DomainValidationError("Rendered version must contain every project slide exactly once");if(input.status==="ready"&&input.slides.some(slide=>slide.width!==1080||slide.height!==1350))throw new DomainValidationError("Ready Carousel slides must be 1080x1350");if(input.status==="ready"&&!input.thumbnail)throw new DomainValidationError("Ready Carousel version requires a deterministic thumbnail");const thumbnail=input.thumbnail?validatedThumbnail(input.thumbnail):undefined,quality=qualityReport(input.qualityReport),mediaFingerprint=fingerprint(input.slides,thumbnail),id=input.id??`carousel-render-${this.id()}`,now=this.now().toISOString();
    const persistedQuality=importBinding?.reviewedProjectSha256 && input.status==="ready"
      ? {...quality,exactImport:{destinationRef:importBinding.destinationRef,channelAccountId:importBinding.channelAccountId,
                                 projectSha256:importBinding.reviewedProjectSha256}}
      : quality;
    let version=input.version;
    if(importBinding){
     const existing=(await client.query(`select * from carousel_rendered_asset_versions where workspace_id=$1 and brand_id=$2 and project_id=$3 and id=$4`,[workspaceId,brandId,projectId,id])).rows[0];
     if(existing){
      if(!["rendering",input.status].includes(existing.status) || Number(existing.project_revision)!==input.projectRevision ||
         existing.media_fingerprint!==mediaFingerprint || existing.manifest_sha256!==input.manifestSha256 ||
         existing.manifest_object_key!==input.manifestObjectKey || existing.storage_provider!==input.storageProvider) {
       throw new DomainValidationError("Existing import does not match the same pending version");
      }
      if(input.status==="ready"){
       if(existing.status==="rendering"){
        await client.query(`update carousel_rendered_asset_versions set status='ready',quality_report=$2::jsonb,
          ready_at=$3,failure_reason=null where id=$1 and status='rendering'`,[id,JSON.stringify(persistedQuality),now]);
       }else{
        const saved=existing.quality_report?.exactImport;
        if(!saved || saved.destinationRef!==importBinding.destinationRef ||
           saved.channelAccountId!==importBinding.channelAccountId || saved.projectSha256!==importBinding.reviewedProjectSha256)
         throw new DomainValidationError("Existing import review does not match");
       }
      }
      await client.query("commit");
      return {id,version:Number(existing.version),status:input.status,qualityReport:quality,mediaFingerprint,...(thumbnail?{thumbnail}:{})};
     }
     const next=await client.query(`select coalesce(max(version),0)+1 as next from carousel_rendered_asset_versions where project_id=$1`,[projectId]);
     version=Number(next.rows[0].next);
    }
    await client.query(`insert into carousel_rendered_asset_versions(id,workspace_id,brand_id,project_id,version,project_revision,storage_provider,manifest_object_key,manifest_sha256,thumbnail_object_key,thumbnail_sha256,thumbnail_mime_type,thumbnail_width,thumbnail_height,thumbnail_size_bytes,media_fingerprint,quality_report,status,failure_reason,created_at,ready_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21)`,[id,workspaceId,brandId,projectId,version,input.projectRevision,required(input.storageProvider,"storageProvider",100),required(input.manifestObjectKey,"manifestObjectKey",1000),sha(input.manifestSha256),thumbnail?.objectKey??null,thumbnail?.sha256??null,thumbnail?.mimeType??null,thumbnail?.width??null,thumbnail?.height??null,thumbnail?.sizeBytes??null,mediaFingerprint,JSON.stringify(persistedQuality),input.status,input.failureReason??null,now,input.status==="ready"?now:null]);for(const slide of input.slides)await client.query(`insert into carousel_rendered_slide_assets(rendered_version_id,slide_id,position,object_key,sha256,mime_type,width,height,size_bytes) values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,slide.slideId,slide.position,required(slide.objectKey,"objectKey",1000),sha(slide.sha256),slide.mimeType,slide.width,slide.height,slide.sizeBytes]);
    await client.query("commit");
    return{id,version,status:input.status,qualityReport:quality,mediaFingerprint,...(thumbnail?{thumbnail}: {})}
   }catch(error){await rollback(client);throw error}
  }finally{client.release()}
 }
 async temporaryDelivery(accountId:string,brandId:string,projectId:string,versionId:string,expiresInSeconds:number){const client=await this.pool.connect();try{const workspaceId=await scope(client,accountId,brandId),version=(await client.query(`select * from carousel_rendered_asset_versions where workspace_id=$1 and brand_id=$2 and project_id=$3 and id=$4 and status='ready'`,[workspaceId,brandId,projectId,versionId])).rows[0];if(!version)throw new ResourceNotFoundError("Ready rendered asset version not found");const seconds=Math.max(60,Math.min(3600,Math.floor(expiresInSeconds))),slides=await client.query(`select slide_id,position,object_key,sha256,mime_type,width,height,size_bytes from carousel_rendered_slide_assets where rendered_version_id=$1 order by position`,[versionId]),manifest={objectKey:version.manifest_object_key,sha256:version.manifest_sha256,...(this.signer?{publicUrl:await this.signer.sign({storageProvider:version.storage_provider,objectKey:version.manifest_object_key,expiresInSeconds:seconds})}:{})},thumbnail=version.thumbnail_object_key?{objectKey:version.thumbnail_object_key,sha256:version.thumbnail_sha256,mimeType:version.thumbnail_mime_type,width:Number(version.thumbnail_width),height:Number(version.thumbnail_height),sizeBytes:Number(version.thumbnail_size_bytes),...(this.signer?{publicUrl:await this.signer.sign({storageProvider:version.storage_provider,objectKey:version.thumbnail_object_key,expiresInSeconds:seconds})}:{})}:undefined,slideViews=await Promise.all(slides.rows.map(async row=>({...renderedSlide(row),...(this.signer?{publicUrl:await this.signer.sign({storageProvider:version.storage_provider,objectKey:row.object_key,expiresInSeconds:seconds})}:{})})));return{access:"temporary-public" as const,storageProvider:version.storage_provider,expiresInSeconds:seconds,expiresAt:new Date(this.now().getTime()+seconds*1000).toISOString(),manifest,...(thumbnail?{thumbnail}:{}),slides:slideViews}}finally{client.release()}}
 async approve(accountId:string,brandId:string,campaignId:string,assetId:string,expected:number,renderVersionId:string){const client=await this.pool.connect();try{const workspaceId=await scope(client,accountId,brandId);await client.query("begin");try{const project=(await this.lockProject(client,workspaceId,brandId,campaignId,assetId,expected)),render=(await client.query(`select * from carousel_rendered_asset_versions where workspace_id=$1 and brand_id=$2 and project_id=$3 and id=$4 and status='ready'`,[workspaceId,brandId,project.id,renderVersionId])).rows[0];if(!render||Number(render.project_revision)!==expected)throw new DomainValidationError("Approval requires a ready render of the expected asset version");if(!render.thumbnail_object_key||!render.thumbnail_sha256)throw new DomainValidationError("Approval requires the rendered version thumbnail lineage");const quality=qualityReport(render.quality_report),projectSlides=await client.query(`select count(*)::int as count from carousel_project_slides where project_id=$1`,[project.id]),renderedSlides=await client.query(`select count(*)::int as count from carousel_rendered_slide_assets where rendered_version_id=$1 and width=1080 and height=1350 and sha256 ~ '^[a-f0-9]{64}$'`,[renderVersionId]);if(quality.blockingErrorCount>0||Number(projectSlides.rows[0]?.count)!==Number(renderedSlides.rows[0]?.count))throw new DomainValidationError("Carousel render has blocking quality or completeness errors");const id=`carousel-render-approval-${this.id()}`;await client.query(`insert into carousel_rendered_approvals(id,workspace_id,brand_id,project_id,rendered_version_id,content_approval_id,approved_by_account_id,approved_at) values($1,$2,$3,$4,$5,null,$6,$7)`,[id,workspaceId,brandId,project.id,renderVersionId,accountId,this.now().toISOString()]);await client.query("commit");return{id,renderVersionId,assetVersion:expected,locked:true}}catch(error){await rollback(client);throw error}}finally{client.release()}}
 async getRenderedApproval(accountId:string,brandId:string,assetId:string){const client=await this.pool.connect();try{const workspaceId=await scope(client,accountId,brandId),row=(await client.query(`select a.id,p.content_asset_id,p.content_version_id,v.id rendered_version_id,v.media_fingerprint from carousel_rendered_approvals a join carousel_projects p on p.id=a.project_id join carousel_rendered_asset_versions v on v.id=a.rendered_version_id where a.workspace_id=$1 and a.brand_id=$2 and p.content_asset_id=$3
    and p.content_version_id in (select v.id from content_assets ca join content_versions v on v.asset_id=ca.id and v.version=ca.current_version where ca.id=$3 and ca.workspace_id=$1 and ca.brand_id=$2) order by a.approved_at desc limit 1`,[workspaceId,brandId,assetId])).rows[0];return row?{id:row.id,workspaceId,brandId,assetId:row.content_asset_id,contentVersionId:row.content_version_id,assetVersionId:row.rendered_version_id,mediaFingerprint:row.media_fingerprint}:null}finally{client.release()}}
 private async mutate(accountId:string,brandId:string,campaignId:string,assetId:string,expected:number,change:(client:PoolClient,project:any)=>Promise<void>){const client=await this.pool.connect();try{const workspaceId=await scope(client,accountId,brandId);await client.query("begin");try{const project=await this.lockProject(client,workspaceId,brandId,campaignId,assetId,expected);const approved=await client.query(`select 1 from carousel_rendered_approvals where project_id=$1`,[project.id]);if(approved.rowCount)throw new DomainValidationError("Approved Carousel assets are immutable");await change(client,project);await client.query(`update carousel_projects set revision=revision+1,updated_at=$2 where id=$1`,[project.id,this.now().toISOString()]);await client.query("commit");const row=(await client.query(`select * from carousel_projects where id=$1`,[project.id])).rows[0];return await this.view(client,row)}catch(error){await rollback(client);throw error}}finally{client.release()}}
 private async lockProject(client:PoolClient,workspaceId:string,brandId:string,campaignId:string,assetId:string,expected:number){const row=(await client.query(`select * from carousel_projects where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and content_asset_id=$4
    and content_version_id=(select v.id from content_assets a join content_versions v
      on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.campaign_id=a.campaign_id and v.asset_id=a.id and v.version=a.current_version
      where a.workspace_id=$1 and a.brand_id=$2 and a.campaign_id=$3 and a.id=$4)
    order by updated_at desc,id limit 1 for update`,[workspaceId,brandId,campaignId,assetId])).rows[0];if(!row)throw new ResourceNotFoundError("Carousel project not found");if(Number(row.revision)!==expected)throw new DomainValidationError("Carousel asset version conflict");return row}
  private async view(client: PoolClient, project: any, approvedRenderVersionId?: string) {
    const [slides, renders, approvals] = await Promise.all([
      client.query(`select * from carousel_project_slides where project_id=$1 order by position`, [project.id]),
      client.query(`select * from carousel_rendered_asset_versions where project_id=$1 order by version desc,id`, [project.id]),
      client.query(`select rendered_version_id,content_approval_id,approved_at from carousel_rendered_approvals where project_id=$1
        order by approved_at desc,id`, [project.id]),
    ]);
    const approved = approvedRenderVersionId
      ? approvals.rows.find(row => row.rendered_version_id === approvedRenderVersionId)
      : approvals.rows[0];
    const render = approved ? renders.rows.find(row => row.id === approved.rendered_version_id)
      : approvedRenderVersionId ? undefined : renders.rows.find(row => Number(row.project_revision) === Number(project.revision));
    const quality = qualityReport(render?.quality_report);
    const rendered = render?.status === "ready" ? await client.query(
      `select * from carousel_rendered_slide_assets where rendered_version_id=$1 order by position`, [render.id],
    ) : { rows: [] };
    const renderedBySlide = new Map(rendered.rows.map(row => [String(row.slide_id), row]));
    const slideViews = await Promise.all(slides.rows.map(async row => {
      const asset = renderedBySlide.get(String(row.id));
      return {
        ...projectSlide(row),
        qualityFindings: quality.findings.filter((finding: any) => finding?.slideId === row.id),
        ...(asset && this.signer ? { renderedUrl: await this.signer.sign({
          storageProvider: render.storage_provider, objectKey: asset.object_key, expiresInSeconds: 900,
        }) } : {}),
      };
    }));
    const styleId = typeof project.style?.styleId === "string" ? project.style.styleId : "default";
    return {
      id: project.id, assetId: project.content_asset_id, contentVersionId: project.content_version_id,
      assetVersion: Number(project.revision), renderVersionId: render?.id ?? "",
      status: approved ? "approved" : render?.status ?? "draft", templateId: project.template_id,
      styleId, templates: [{ id: project.template_id, label: project.template_id }], styles: [{ id: styleId, label: styleId }],
      slides: slideViews, qualitySummary: qualitySummary(quality.findings),
      qualityFindings: quality.findings.filter((finding: any) => !finding?.slideId),
      ...(approved ? { approvedAt: new Date(approved.approved_at).toISOString() } : {}),
    };
  }
}
async function scope(client:PoolClient,accountId:string,brandId:string){const row=(await client.query(`select b.workspace_id from brands b join workspace_memberships m on m.workspace_id=b.workspace_id where m.account_id=$1 and m.active=true and b.id=$2`,[accountId,brandId])).rows[0];if(!row)throw new ResourceNotFoundError("Brand not found");return String(row.workspace_id)}
function required(value:unknown,field:string,max:number){if(typeof value!=="string"||!value.trim())throw new DomainValidationError(`${field} is required`);const normalized=value.trim();if(normalized.length>max)throw new DomainValidationError(`${field} is too long`);return normalized}
function object(value:unknown,field:string){if(!value||typeof value!=="object"||Array.isArray(value))throw new DomainValidationError(`${field} must be an object`);return value as Record<string,unknown>}
function sha(value:unknown){const normalized=required(value,"sha256",64).toLowerCase();if(!/^[a-f0-9]{64}$/.test(normalized))throw new DomainValidationError("sha256 is invalid");return normalized}
function renderedSlide(row:any){return{slideId:row.slide_id,position:Number(row.position),objectKey:row.object_key,sha256:row.sha256,mimeType:row.mime_type,width:Number(row.width),height:Number(row.height),sizeBytes:Number(row.size_bytes)}}
function projectSlide(row:any){return{id:row.id,position:Number(row.position),role:row.role,headline:row.headline,body:row.body,...(row.image_asset_id?{imageAssetId:row.image_asset_id}:{}),supportingClaimIds:row.supporting_claim_ids,revision:Number(row.revision),updatedAt:new Date(row.updated_at).toISOString()}}
function renderedVersion(row:any){return{id:row.id,version:Number(row.version),projectRevision:Number(row.project_revision),storageProvider:row.storage_provider,manifestObjectKey:row.manifest_object_key,manifestSha256:row.manifest_sha256,status:row.status,...(row.failure_reason?{failureReason:row.failure_reason}:{}),createdAt:new Date(row.created_at).toISOString(),...(row.ready_at?{readyAt:new Date(row.ready_at).toISOString()}:{})}}
function qualityReport(value:unknown):{findings:any[];blockingErrorCount:number}{if(value===undefined||value===null)return{findings:[],blockingErrorCount:0};if(typeof value!=="object"||Array.isArray(value))throw new DomainValidationError("qualityReport must be an object");const raw=value as Record<string,unknown>;if(!Array.isArray(raw.findings)||!Number.isInteger(raw.blockingErrorCount)||Number(raw.blockingErrorCount)<0)throw new DomainValidationError("qualityReport is invalid");return{findings:raw.findings,blockingErrorCount:Number(raw.blockingErrorCount)}}
function qualitySummary(findings:any[]){return{errors:findings.filter(item=>item?.severity==="error").length,warnings:findings.filter(item=>item?.severity==="warning").length,advisories:findings.filter(item=>item?.severity==="advisory").length}}
function validatedThumbnail(value:RenderedThumbnailInput):RenderedThumbnailInput{const width=positive(value.width,"thumbnail.width"),height=positive(value.height,"thumbnail.height"),sizeBytes=positive(value.sizeBytes,"thumbnail.sizeBytes");return{objectKey:required(value.objectKey,"thumbnail.objectKey",1000),sha256:sha(value.sha256),mimeType:"image/png",width,height,sizeBytes}}
function positive(value:unknown,field:string){if(!Number.isSafeInteger(value)||Number(value)<=0)throw new DomainValidationError(`${field} is invalid`);return Number(value)}
function fingerprint(slides:RenderedSlideInput[],thumbnail?:RenderedThumbnailInput){return createHash("sha256").update(JSON.stringify({slides:[...slides].sort((a,b)=>a.position-b.position).map(slide=>({position:slide.position,slideId:slide.slideId,sha256:sha(slide.sha256),mimeType:slide.mimeType,sizeBytes:slide.sizeBytes})),thumbnail:thumbnail?{sha256:thumbnail.sha256,mimeType:thumbnail.mimeType,width:thumbnail.width,height:thumbnail.height,sizeBytes:thumbnail.sizeBytes}:null})).digest("hex")}
async function rollback(client:PoolClient){try{await client.query("rollback")}catch{}}
