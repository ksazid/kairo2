import type { Pool } from "pg";
import type { ApprovedMediaDeliveryPort } from "@kairo/worker/publishing";
import type { TemporaryObjectSigner } from "./carousel-studio-postgres";
import { INDEPENDENT_INSTAGRAM_REVIEW_MARKER } from "./independent-instagram-review";

import { privatePublishingFingerprint, type PrivatePublishingAssetRow } from "./private-publishing-fingerprint";

/** Only server-selected assets can use this path. Null is a hard stop, not an original-file fallback. */
export interface ReviewedInstagramDeliveryPort {
  resolve(input: {
    workspaceId: string; brandId: string; campaignId: string; assetId: string;
    versionId: string; approvalId: string; accountRef: string; channelAccountId: string;
    caption: string; libraryAssetId: string; format: "image" | "reel"; expiresInSeconds: number;
  }): Promise<string | null | undefined>;
}

type PrivateDeliveryRow = PrivatePublishingAssetRow & {
  workspace_id: string; brand_id: string; campaign_id: string; asset_id: string; version_id: string;
  approval_id: string; account_ref: string; channel_account_id: string; content: string; independent_review: boolean;
};

export class PgApprovedMediaDelivery implements ApprovedMediaDeliveryPort {
  constructor(
    private pool: Pool,
    private signer: TemporaryObjectSigner,
    private ttlSeconds = 900,
    private now: () => Date = () => new Date(),
    private privateStorageProvider?: string,
    private reviewedInstagram?: ReviewedInstagramDeliveryPort,
  ) {}
  async deliver(input: { commandId: string; approvedAssetVersionId: string; approvedMediaFingerprint: string; privateInstagram?: "image" | "reel" }) {
    if (input.privateInstagram) return this.deliverPrivateInstagram(input, input.privateInstagram);
    const client = await this.pool.connect();
    try {
      const version = (await client.query(
        `select v.id,v.storage_provider,v.media_fingerprint,c.channel
          from publish_commands c
          join carousel_rendered_asset_versions v
            on v.id=c.approved_asset_version_id and v.workspace_id=c.workspace_id
            and v.brand_id=c.brand_id and v.media_fingerprint=c.approved_media_fingerprint
          join carousel_rendered_approvals a
            on a.rendered_version_id=v.id and a.workspace_id=v.workspace_id and a.brand_id=v.brand_id
            and a.project_id=v.project_id and (a.content_approval_id is null or a.content_approval_id=c.approval_id)
          join carousel_projects p
            on p.id=v.project_id and p.workspace_id=v.workspace_id and p.brand_id=v.brand_id
            and p.campaign_id=c.campaign_id and p.content_asset_id=c.asset_id and p.content_version_id=c.version_id
          where c.id=$1 and c.approved_asset_version_id=$2 and c.approved_media_fingerprint=$3 and v.status='ready'
          and (v.id not like 'carousel-import-%' or
            (c.channel='instagram' and v.quality_report#>>'{exactImport,destinationRef}'=c.account_ref
             and v.quality_report#>>'{exactImport,channelAccountId}'=c.channel_account_id))`,
        [input.commandId, input.approvedAssetVersionId, input.approvedMediaFingerprint],
      )).rows[0];
      if (!version) return { failureCode: "approved-media-unavailable" as const };
      const slides = (await client.query(
        `select object_key,mime_type,position from carousel_rendered_slide_assets where rendered_version_id=$1 order by position`,
        [version.id],
      )).rows;
      if (slides.length < 2 || slides.length > 10 || slides.some((row, i) => row.position !== i))
        return { failureCode: "approved-media-unavailable" as const };
      if (version.channel === "instagram" && slides.some(row => row.mime_type !== "image/jpeg"))
        return { failureCode: "carousel-jpeg-rerender-required" as const };
      const seconds = Math.max(60, Math.min(3600, Math.floor(this.ttlSeconds)));
      const signedAt = this.now().getTime();
      const mediaItems = await Promise.all(slides.map(async row => ({
        kind: "image" as const,
        url: await this.signer.sign({
          storageProvider: String(version.storage_provider),
          objectKey: String(row.object_key),
          expiresInSeconds: seconds,
        }),
      })));
      return {
        approvedAssetVersionId: String(version.id), approvedMediaFingerprint: String(version.media_fingerprint),
        mediaItems, expiresAt: new Date(signedAt + seconds * 1000).toISOString(),
      };
    } finally { client.release(); }
  }

  private async deliverPrivateInstagram(
    input: { commandId: string; approvedAssetVersionId: string; approvedMediaFingerprint: string },
    format: "image" | "reel",
  ) {
    const unavailable = { failureCode: "approved-media-unavailable" as const };
    if (!this.privateStorageProvider) return unavailable;
    const { rows } = await this.pool.query<PrivateDeliveryRow>(
      `select m.id,m.library_asset_id,m.object_key,m.kind,m.mime_type,m.size_bytes,m.checksum,
              c.workspace_id,c.brand_id,c.campaign_id,c.asset_id,c.version_id,c.approval_id,c.account_ref,c.channel_account_id,v.content,
              exists(select 1 from content_reviews review,
                jsonb_array_elements(case when jsonb_typeof(review.critic->'findings')='array'
                  then review.critic->'findings' else '[]'::jsonb end) finding
                where review.id=a.review_id and review.workspace_id=c.workspace_id and review.brand_id=c.brand_id
                  and review.asset_id=c.asset_id and review.version_id=c.version_id
                  and left(finding->>'code',length($6::text))=$6) as independent_review
       from publish_commands c
       join content_approvals a on a.id=c.approval_id and a.workspace_id=c.workspace_id and a.brand_id=c.brand_id
         and a.campaign_id=c.campaign_id and a.asset_id=c.asset_id and a.version_id=c.version_id and a.version=c.version
         and a.destination->>'channel'=c.channel and a.destination->>'accountRef'=c.account_ref
       join content_versions v on v.id=c.version_id and v.workspace_id=c.workspace_id and v.brand_id=c.brand_id
         and v.campaign_id=c.campaign_id and v.asset_id=c.asset_id and v.version=c.version
       join content_assets ca on ca.id=c.asset_id and ca.workspace_id=c.workspace_id and ca.brand_id=c.brand_id
         and ca.campaign_id=c.campaign_id and ca.current_version=c.version
       join media_assets m on m.id=c.approved_asset_version_id and m.workspace_id=c.workspace_id and m.brand_id=c.brand_id
         and m.status='ready' and m.kind=$5
       where c.id=$1 and c.approved_asset_version_id=$2 and c.approved_media_fingerprint=$3
         and c.channel='instagram' and c.content_type=$4 and c.status='dispatching'
         and jsonb_array_length(c.media_items)=0
         and (select count(*) from jsonb_array_elements(v.library_asset_refs) ref where ref->>'kind' in ('image','video'))=1
         and exists (select 1 from jsonb_array_elements(v.library_asset_refs) ref
           where ref->>'libraryAssetId'=m.library_asset_id and ref->>'kind'=m.kind and coalesce(ref->>'previewRef','')='')`,
      [input.commandId, input.approvedAssetVersionId, input.approvedMediaFingerprint, format, format === "image" ? "image" : "video", INDEPENDENT_INSTAGRAM_REVIEW_MARKER],
    );
    const asset = rows[0];
    if (!asset || privatePublishingFingerprint(asset) !== input.approvedMediaFingerprint) return unavailable;
    const seconds = Math.max(60, Math.min(3600, Math.floor(this.ttlSeconds)));
    const signedAt = this.now().getTime();
    let url: string;
    try {
      const reviewedUrl = await this.reviewedInstagram?.resolve({
        workspaceId: asset.workspace_id, brandId: asset.brand_id, campaignId: asset.campaign_id, assetId: asset.asset_id,
        versionId: asset.version_id, approvalId: asset.approval_id, accountRef: asset.account_ref,
        channelAccountId: asset.channel_account_id, caption: asset.content, libraryAssetId: asset.library_asset_id,
        format, expiresInSeconds: seconds,
      });
      if (reviewedUrl === null || (asset.independent_review && !reviewedUrl)) return unavailable;
      url = reviewedUrl ?? await this.signer.sign({
        storageProvider: this.privateStorageProvider, objectKey: asset.object_key, expiresInSeconds: seconds,
      });
    } catch { return unavailable; }
    return { approvedAssetVersionId: asset.id, approvedMediaFingerprint: input.approvedMediaFingerprint,
      mediaItems: [{ kind: asset.kind, url }], expiresAt: new Date(signedAt + seconds * 1000).toISOString() };
  }
}
