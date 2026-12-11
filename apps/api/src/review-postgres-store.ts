import type { Pool } from "pg";
import { ResourceNotFoundError } from "@kairo/domain";
import type { ApprovalDestination, ContentApproval, ContentReview } from "@kairo/domain/review";
import type { ApprovedCarouselReviewCopy, ReviewRepository } from "@kairo/domain/review-service";

export class PgReviewRepository implements ReviewRepository {
  constructor(private pool: Pool) {}

  async getApprovedCarouselReviewCopy(accountId: string, brandId: string, campaignId: string, assetId: string, versionId: string): Promise<ApprovedCarouselReviewCopy | null> {
    const workspaceId = await this.scope(accountId, brandId);
    const result = await this.pool.query<{ cover_hook: string; cta: string; headline: string; body: string; position: number; slide_count: number; render_id:string; media_fingerprint:string }>(
      `with locked as (
        select p.id,p.cover_hook,p.cta,r.id as render_id,r.media_fingerprint
        from carousel_projects p
        join content_assets a on a.workspace_id=p.workspace_id and a.brand_id=p.brand_id and a.campaign_id=p.campaign_id and a.id=p.content_asset_id
        join content_versions v on v.workspace_id=a.workspace_id and v.brand_id=a.brand_id and v.campaign_id=a.campaign_id
          and v.asset_id=a.id and v.id=p.content_version_id and v.version=a.current_version
        join carousel_rendered_approvals approval
          on approval.project_id=p.id and approval.workspace_id=p.workspace_id and approval.brand_id=p.brand_id
        join carousel_rendered_asset_versions r
          on r.id=approval.rendered_version_id and r.project_id=p.id and r.workspace_id=p.workspace_id and r.brand_id=p.brand_id
          and r.status='ready' and r.project_revision=p.revision
        where p.workspace_id=$1 and p.brand_id=$2 and p.campaign_id=$3 and a.id=$4 and v.id=$5
          and a.channel='instagram' and lower(a.format)='carousel'
        order by approval.approved_at desc,approval.id limit 1
      )
      select l.cover_hook,l.cta,s.headline,s.body,s.position,l.render_id,l.media_fingerprint,
        (select count(*)::int from carousel_project_slides where project_id=l.id) as slide_count
      from locked l join carousel_project_slides s on s.project_id=l.id
      join carousel_rendered_slide_assets material on material.rendered_version_id=l.render_id
        and material.slide_id=s.id and material.position=s.position
      order by s.position`,
      [workspaceId, brandId, campaignId, assetId, versionId],
    );
    const first = result.rows[0];
    if (!first || result.rows.length < 2 || result.rows.length > 10 || result.rows.length !== first.slide_count ||
        result.rows.some((row, i) => row.position !== i)) return null;
    return { coverHook: first.cover_hook, cta: first.cta, slides: result.rows.map(({ headline, body }) => ({ headline, body })),
      ...(/^carousel-import-[a-f0-9]{64}$/.test(first.render_id) && /^[a-f0-9]{64}$/.test(first.media_fingerprint)
        ? {exactImport:{renderVersionId:first.render_id,mediaFingerprint:first.media_fingerprint}} : {}),
    };
  }

  async saveReview(accountId: string, review: ContentReview) {
    await this.scope(accountId, review.brandId);
    const saved = await this.pool.query(
      `insert into content_reviews(id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,status,truth,critic,revision_cycle,requested_at,completed_at)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13)
       on conflict(asset_id,version) do update set status=excluded.status,truth=excluded.truth,critic=excluded.critic,revision_cycle=excluded.revision_cycle,completed_at=excluded.completed_at
       where not exists (select 1 from content_approvals a where a.asset_id=excluded.asset_id and a.version_id=excluded.version_id)
       returning *`,
      [
        review.id,
        review.workspaceId,
        review.brandId,
        review.campaignId,
        review.assetId,
        review.versionId,
        review.version,
        review.status,
        JSON.stringify(review.truth),
        review.critic ? JSON.stringify(review.critic) : null,
        review.revisionCycle,
        review.requestedAt,
        review.completedAt ?? null,
      ],
    );
    if (saved.rows[0]) return toReview(saved.rows[0]);
    // Approved exact version: the stored review is preserved untouched.
    const existing = await this.getLatestReview(accountId, review.brandId, review.assetId);
    if (existing?.versionId === review.versionId) return existing;
    return review;
  }

  async getLatestReview(accountId: string, brandId: string, assetId: string) {
    const workspaceId = await this.scope(accountId, brandId);
    const query = await this.pool.query(
      `select * from content_reviews where workspace_id=$1 and brand_id=$2 and asset_id=$3 order by version desc limit 1`,
      [workspaceId, brandId, assetId],
    );
    return query.rows[0] ? toReview(query.rows[0]) : null;
  }

  async saveApproval(accountId: string, approval: ContentApproval) {
    await this.scope(accountId, approval.brandId);
    const query = await this.pool.query(
      `insert into content_approvals(
         id,workspace_id,brand_id,campaign_id,asset_id,version_id,version,review_id,approver_account_id,destination,destination_channel,destination_account_ref,approved_at
       ) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13)
       on conflict(workspace_id,brand_id,asset_id,version,destination_channel,destination_account_ref)
       do update set destination=content_approvals.destination
       returning *`,
      [
        approval.id,
        approval.workspaceId,
        approval.brandId,
        approval.campaignId,
        approval.assetId,
        approval.versionId,
        approval.version,
        approval.reviewId,
        approval.approverAccountId,
        JSON.stringify(approval.destination),
        approval.destination.channel,
        approval.destination.accountRef,
        approval.approvedAt,
      ],
    );
    return toApproval(query.rows[0]);
  }

  async getApproval(accountId: string, brandId: string, assetId: string) {
    const workspaceId = await this.scope(accountId, brandId);
    const query = await this.pool.query(
      `select * from content_approvals
       where workspace_id=$1 and brand_id=$2 and asset_id=$3
       order by version desc,approved_at desc,id limit 1`,
      [workspaceId, brandId, assetId],
    );
    return query.rows[0] ? toApproval(query.rows[0]) : null;
  }

  async getApprovalForDestination(accountId: string, brandId: string, assetId: string, destination: ApprovalDestination) {
    const workspaceId = await this.scope(accountId, brandId);
    const query = await this.pool.query(
      `select * from content_approvals
       where workspace_id=$1 and brand_id=$2 and asset_id=$3 and destination_channel=$4 and destination_account_ref=$5
       order by version desc,approved_at desc,id limit 1`,
      [workspaceId, brandId, assetId, destination.channel, destination.accountRef],
    );
    return query.rows[0] ? toApproval(query.rows[0]) : null;
  }

  async listApprovals(accountId: string, brandId: string, assetId: string) {
    const workspaceId = await this.scope(accountId, brandId);
    const query = await this.pool.query(
      `select * from content_approvals
       where workspace_id=$1 and brand_id=$2 and asset_id=$3
       order by version desc,approved_at desc,id`,
      [workspaceId, brandId, assetId],
    );
    return query.rows.map(toApproval);
  }

  private async scope(accountId: string, brandId: string) {
    const query = await this.pool.query(
      `select b.workspace_id from brands b join workspace_memberships m on m.workspace_id=b.workspace_id where m.account_id=$1 and m.active=true and b.id=$2`,
      [accountId, brandId],
    );
    if (!query.rows[0]) throw new ResourceNotFoundError("Brand not found");
    return query.rows[0].workspace_id as string;
  }
}

function toReview(row: any): ContentReview {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
    campaignId: row.campaign_id,
    assetId: row.asset_id,
    versionId: row.version_id,
    version: row.version,
    status: row.status,
    truth: row.truth,
    revisionCycle: row.revision_cycle,
    requestedAt: new Date(row.requested_at).toISOString(),
    ...(row.completed_at ? { completedAt: new Date(row.completed_at).toISOString() } : {}),
    ...(row.critic ? { critic: row.critic } : {}),
  };
}

function toApproval(row: any): ContentApproval {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    brandId: row.brand_id,
    campaignId: row.campaign_id,
    assetId: row.asset_id,
    versionId: row.version_id,
    version: row.version,
    reviewId: row.review_id,
    approverAccountId: row.approver_account_id,
    destination: row.destination,
    approvedAt: new Date(row.approved_at).toISOString(),
  };
}
