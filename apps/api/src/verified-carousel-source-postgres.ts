import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "@kairo/domain";
import { bindVerifiedCarouselSource } from "./verified-carousel-source";
import { hasMediaSourceColumn } from "./media-source-column";
import { resolveMediaSource } from "@kairo/domain/media-source";

type Snapshot = Parameters<typeof bindVerifiedCarouselSource>[1];
type Review = Parameters<typeof bindVerifiedCarouselSource>[2];

export class PgVerifiedCarouselSource {
  constructor(private readonly pool:Pool, private readonly clock=()=>new Date()) {}

  /** Trusted operator/service only. No public registration, source fetch, model or approval. */
  async attach(accountId:string, snapshot:Snapshot, review:Review) {
    const binding = {...review.binding};
    const attestation = {...review, binding};
    const captured = {...snapshot};
    const { workspaceId, brandId, campaignId, assetId } = binding;
    const scoped = [workspaceId,brandId,campaignId,assetId];
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const owner = await client.query(`select m.account_id from workspace_memberships m
        join brands b on b.workspace_id=m.workspace_id
        where m.workspace_id=$1 and b.id=$2 and m.account_id=$3 and m.active and m.role='owner'
        for share of m`,[workspaceId,brandId,accountId]);
      if(!owner.rowCount) throw new ResourceNotFoundError("Carousel draft not found.");
      // Lock the asset before reading the current content version. A separate
      // statement is required after a concurrent transaction installs a new version.
      const ownerDraft = (await client.query(`select a.current_version,a.hook_type,a.channel,a.format,a.audience,a.topic,
        c.manual_request_fingerprint,c.research_id from content_assets a
        join campaigns c on c.id=a.campaign_id and c.workspace_id=a.workspace_id and c.brand_id=a.brand_id
        where a.workspace_id=$1 and a.brand_id=$2 and a.campaign_id=$3 and a.id=$4 for update of a,c`,scoped)).rows[0];
      if(!ownerDraft || ownerDraft.hook_type!=="Owner-written" || ownerDraft.channel!=="instagram" ||
         String(ownerDraft.format).toLowerCase()!=="carousel") throw new ResourceNotFoundError("Carousel draft not found.");
      const hasMedia=await hasMediaSourceColumn(client);
      const version=(await client.query(`select id as version_id,content,supporting_claim_ids,library_asset_refs,${hasMedia?"media_source,media_attribution":"null as media_source,null as media_attribution"}
        from content_versions where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and asset_id=$4 and version=$5`,
        [...scoped,ownerDraft.current_version])).rows[0];
      if(!version) throw new ResourceNotFoundError("Carousel draft not found.");
      const row={...ownerDraft,...version};
      const now=this.clock();
      const captionSha256=createHash("sha256").update(String(row.content),"utf8").digest("hex");
      // Compute the expected version on identical retry, but never accept a
      // receipt just because another edit has the same caption.
      const source=bindVerifiedCarouselSource({...binding,captionSha256},captured,attestation,now);
      const key=source.proof.digest, nextId=`source-version-${key}`, dossierId=`source-research-${key}`;
      const receipt={campaignId,assetId,versionId:nextId,claimId:source.claim.id};
      if(row.version_id===nextId && row.research_id===dossierId &&
         Array.isArray(row.supporting_claim_ids) && row.supporting_claim_ids.length===1 && row.supporting_claim_ids[0]===source.claim.id) {
        await client.query("commit"); return {...receipt,version:row.current_version};
      }
      if(row.version_id!==binding.contentVersionId) throw new ConcurrencyConflictError("Draft changed before source attachment.");
      if(!row.manual_request_fingerprint || row.research_id || row.supporting_claim_ids?.length ||
        (await client.query(`select 1 from content_assets where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and id<>$4 limit 1`,scoped)).rowCount ||
        (await client.query(`select 1 from content_approvals where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and asset_id=$4 limit 1`,scoped)).rowCount ||
        (await client.query(`select 1 from publish_commands where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and asset_id=$4 limit 1`,scoped)).rowCount) {
        throw new DomainValidationError("Attach a verified source only to an unapproved standalone carousel draft.");
      }

      const at = now.toISOString(), ideaId=`source-idea-${key}`, angleId=`source-angle-${key}`;
      const claims=JSON.stringify([source.claim.id]);
      await client.query(`insert into ideas(id,workspace_id,brand_id,title,premise,source_type,status,created_at)
        values($1,$2,$3,$4,'An owner-written carousel with a verified public reference.','user','angles-ready',$5)`,
        [ideaId,workspaceId,brandId,row.topic,at]);
      const audit=JSON.stringify({runtime:"verified-carousel-source-v1",costUsd:0,latencyMs:0,
        verifiedSource:source.proof,originalManualRequestFingerprint:row.manual_request_fingerprint});
      await client.query(`insert into research_dossiers(id,workspace_id,brand_id,idea_id,summary,runtime_provenance,status,created_at)
        values($1,$2,$3,$4,$5,$6::jsonb,'ready',$7)`,
        [dossierId,workspaceId,brandId,ideaId,source.claim.text,audit,at]);
      await client.query(`insert into evidence_references(id,workspace_id,brand_id,research_id,source_url,source_title,retrieved_at)
        values($1,$2,$3,$4,$5,$6,$7)`,
        [source.evidence.id,workspaceId,brandId,dossierId,source.evidence.sourceUrl,source.evidence.sourceTitle,source.evidence.retrievedAt]);
      await client.query(`insert into claims(id,workspace_id,brand_id,research_id,text,classification,confidence,evidence_strength,
        verification_state,freshness,first_person_authorization) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [source.claim.id,workspaceId,brandId,dossierId,source.claim.text,source.claim.classification,source.claim.confidence,
         source.claim.evidenceStrength,source.claim.verificationState,source.claim.freshness,source.claim.firstPersonAuthorization]);
      await client.query("insert into claim_evidence(research_id,claim_id,evidence_id) values($1,$2,$3)",
        [dossierId,source.claim.id,source.evidence.id]);
      await client.query(`insert into angles(id,workspace_id,brand_id,idea_id,title,framing,audience,objective,hook_direction,
        expected_value,effort,recommended_format,recommended_channel,supporting_claim_ids,status,version)
        values($1,$2,$3,$4,$5,'Preserve the owner-written post and add a verified source.',$6,
        'Support the existing carousel.','Use the current caption.','Trace the post to the source.','low','carousel','instagram',$7::jsonb,'selected',1)`,
        [angleId,workspaceId,brandId,ideaId,row.topic,row.audience,claims]);
      await client.query(`update campaigns set idea_id=$4,research_id=$5,angle_id=$6,supporting_claim_ids=$7::jsonb,manual_request_fingerprint=null
        where workspace_id=$1 and brand_id=$2 and id=$3`,[workspaceId,brandId,campaignId,ideaId,dossierId,angleId,claims]);
      /* Recompute from refs, never copy a stale label (QA e78a852 B.2). */
      const media=resolveMediaSource({mediaSource:row.media_source??undefined,mediaAttribution:row.media_attribution??undefined,content:row.content,refs:row.library_asset_refs??[]});
      if(hasMedia){await client.query(`insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,parent_version_id,content,
        supporting_claim_ids,actor,action,library_asset_refs,media_source,media_attribution,created_at)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'user','manual-edit',$10::jsonb,$11,$12,$13)`,
        [nextId,...scoped,row.current_version+1,row.version_id,row.content,claims,JSON.stringify(row.library_asset_refs??[]),media.mediaSource??null,media.mediaAttribution??null,at]);}
      else{await client.query(`insert into content_versions(id,workspace_id,brand_id,campaign_id,asset_id,version,parent_version_id,content,
        supporting_claim_ids,actor,action,library_asset_refs,created_at)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'user','manual-edit',$10::jsonb,$11)`,
        [nextId,...scoped,row.current_version+1,row.version_id,row.content,claims,JSON.stringify(row.library_asset_refs??[]),at]);}
      await client.query(`update content_assets set current_version=$5,supporting_claim_ids=$6::jsonb
        where workspace_id=$1 and brand_id=$2 and campaign_id=$3 and id=$4`,[...scoped,row.current_version+1,claims]);
      await client.query("commit");
      return {...receipt,version:row.current_version+1};
    } catch(error) {
      await client.query("rollback").catch(()=>undefined);
      throw error;
    } finally {client.release()}
  }
}
