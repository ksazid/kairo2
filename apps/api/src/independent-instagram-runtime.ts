import type { Pool } from "pg";
import { readIndependentInstagramRegistration, bindIndependentInstagramPilot } from "./independent-instagram-registration";
import { independentInstagramReviewMarker } from "./independent-instagram-review";
import { S3ReviewedInstagramRenditions, type S3PrivateObjectStorageConfig } from "./private-object-storage";

/** Both executables consume the same pinned registration. No network access or staging at startup. */
export function independentInstagramPilotFromEnv(
  env: NodeJS.ProcessEnv,
  pool: Pool,
  storage: S3PrivateObjectStorageConfig | null,
  options: { now?: () => Date; fetch?: typeof fetch } = {},
) {
  const registration = readIndependentInstagramRegistration(env.KAIRO_INDEPENDENT_IG_REGISTRATION, env.KAIRO_INDEPENDENT_IG_REGISTRATION_SHA256);
  if (!registration) return undefined;
  if (!storage) throw new Error("Independent Instagram review requires configured private storage");
  const now = options.now ?? (() => new Date());
  const renditionStore = new S3ReviewedInstagramRenditions(storage, { now, fetch: options.fetch });
  const marker = independentInstagramReviewMarker(registration.reviewReceiptPin);
  let receiptExpiry = NaN;
  try { receiptExpiry = Date.parse(JSON.parse(registration.reviewReceipt).expiresAt); } catch { /* exact scope remains blocked */ }
  return bindIndependentInstagramPilot(registration, {
    now,
    verifiedUrl: (rendition, ttl) => renditionStore.verifiedUrl(rendition, ttl),
    reviewStillValid: async request => {
      if (!(now().getTime() < receiptExpiry)) return false;
      const result = await pool.query(
        `select 1 from content_approvals a
         join content_reviews r on r.id=a.review_id and r.workspace_id=a.workspace_id and r.brand_id=a.brand_id
           and r.campaign_id=a.campaign_id and r.asset_id=a.asset_id and r.version_id=a.version_id and r.version=a.version
         where a.id=$1 and a.approver_account_id=$2 and a.workspace_id=$3 and a.brand_id=$4
           and a.campaign_id=$5 and a.asset_id=$6 and a.version_id=$7 and a.destination_channel='instagram'
           and a.destination_account_ref=$8 and r.status='passed' and r.truth->>'passed'='true'
           and r.critic->>'passed'='true' and r.critic->'findings' @> $9::jsonb`,
        [request.approvalId, registration.scope.accountId, request.workspaceId, request.brandId, request.campaignId,
          request.assetId, request.versionId, request.accountRef, JSON.stringify([{ code: marker, severity: "advisory" }])],
      );
      return Boolean(result.rowCount);
    },
  });
}
