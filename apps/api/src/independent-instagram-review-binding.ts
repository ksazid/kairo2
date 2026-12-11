import { createHash } from "node:crypto";

type Kind = "image" | "reel";

/** Values must come from the saved version and verification of its actual media bytes, not a browser request. */
export interface InstagramReviewSubject {
  workspaceId: string;
  brandId: string;
  campaignId: string;
  assetId: string;
  versionId: string;
  brandContextVersion: string;
  format: Kind;
  caption: string;
  /** Digest of canonical claims, source evidence, and review rubric/version. */
  reviewContextSha256: string;
  media: { immutableVersionId: string; kind: "image" | "video"; sha256: string };
}

export function independentInstagramReviewFingerprint(subject: InstagramReviewSubject): string | null {
  const { workspaceId, brandId, campaignId, assetId, versionId, brandContextVersion, format, caption, reviewContextSha256, media } = subject;
  if (![workspaceId, brandId, campaignId, assetId, versionId, brandContextVersion, media?.immutableVersionId]
    .every(value => typeof value === "string" && value.trim().length > 0) ||
    !["image", "reel"].includes(format) ||
    typeof caption !== "string" ||
    media?.kind !== (format === "image" ? "image" : "video") ||
    ![reviewContextSha256, media.sha256].every(value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value))) return null;

  return createHash("sha256").update(JSON.stringify([
    "kairo-independent-instagram-review-v1",
    workspaceId, brandId, campaignId, assetId, versionId, brandContextVersion,
    format, caption, reviewContextSha256, media.immutableVersionId, media.kind, media.sha256,
  ]), "utf8").digest("hex");
}
