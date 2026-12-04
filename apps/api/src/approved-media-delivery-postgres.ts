import type { Pool } from "pg";
import type { ApprovedMediaDeliveryPort } from "@kairo/worker/publishing";
import type { TemporaryObjectSigner } from "./carousel-studio-postgres";

export class PgApprovedMediaDelivery implements ApprovedMediaDeliveryPort {
  constructor(
    private pool: Pool,
    private signer: TemporaryObjectSigner,
    private ttlSeconds = 900,
    private now: () => Date = () => new Date(),
  ) {}
  async deliver(input: { commandId: string; approvedAssetVersionId: string; approvedMediaFingerprint: string }) {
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
          where c.id=$1 and c.approved_asset_version_id=$2 and c.approved_media_fingerprint=$3 and v.status='ready'`,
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
}
