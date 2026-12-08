import { createHash } from "node:crypto";
import { DomainValidationError } from "@kairo/domain";
import type { Claim, EvidenceReference } from "@kairo/domain/research";

type Binding = Readonly<{
  workspaceId: string; brandId: string; campaignId: string;
  assetId: string; contentVersionId: string; captionSha256: string;
}>;
type TrustedSnapshot = Readonly<{ url: string; title: string; visibleText: string; retrievedAt: string }>;
type TrustedReview = Readonly<{
  binding: Binding; sourceUrl: string; exactExcerpt: string; supportedClaim: string;
  retrievedAt: string; reviewedAt: string; validUntil: string;
}>;

const fields = ["workspaceId", "brandId", "campaignId", "assetId", "contentVersionId", "captionSha256"] as const;
const digest = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const space = (value: string) => value.replace(/\s+/gu, " ").trim();
const timestamp = (value: string) => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? parsed : NaN;
};
const day = 86_400_000;

/**
 * Checks one reviewer-attested claim against an independently captured public
 * excerpt and the exact draft. This is not a claim verifier for client input.
 * It cannot fetch URLs, save a draft, approve any content or publish.
 */
export function bindVerifiedCarouselSource(
  current: Binding, snapshot: TrustedSnapshot, review: TrustedReview, now: Date,
): { evidence: EvidenceReference; claim: Claim; proof: { digest: string; excerpt: string; reviewedAt: string; validUntil: string } } {
  if (fields.some(key => !current[key] || current[key] !== review.binding[key]) || !/^[a-f0-9]{64}$/.test(current.captionSha256)) {
    throw new DomainValidationError("Verified source belongs to a different draft version.");
  }
  const time = now.getTime(), retrieved = timestamp(snapshot.retrievedAt), checked = timestamp(review.reviewedAt);
  const expiry = timestamp(review.validUntil);
  if (!(retrieved <= checked && checked <= time && time < expiry && expiry - retrieved <= 7 * day) ||
      snapshot.retrievedAt !== review.retrievedAt) {
    throw new DomainValidationError("Verify the source again before attaching it.");
  }
  let source: URL;
  try { source = new URL(snapshot.url); }
  catch { throw new DomainValidationError("Expected the verified HTTPS source."); }
  if (source.protocol !== "https:" || source.username || source.password || source.hash ||
      source.href !== review.sourceUrl || snapshot.url !== source.href || source.href.length > 2000) {
    throw new DomainValidationError("Expected the verified HTTPS source.");
  }
  const excerpt = space(review.exactExcerpt), claim = space(review.supportedClaim), title = space(snapshot.title);
  if (excerpt.length < 24 || excerpt.length > 1200 || !claim || claim.length > 500 || !title || title.length > 500 ||
      snapshot.visibleText.length > 1_000_000 || !space(snapshot.visibleText).includes(excerpt)) {
    throw new DomainValidationError("The reviewed excerpt is missing from this source snapshot.");
  }
  const key = digest(JSON.stringify([
    "verified-carousel-source-v1", ...fields.map(field => current[field]),
    source.href, title, snapshot.retrievedAt, review.reviewedAt, review.validUntil, excerpt, claim,
  ]));
  const evidenceId = `manual-evidence-${key}`;
  return {
    evidence: { id: evidenceId, sourceUrl: source.href, sourceTitle: title, retrievedAt: snapshot.retrievedAt },
    claim: { id: `manual-claim-${key}`, text: claim, classification: "fact", confidence: 1, evidenceStrength: "strong",
      verificationState: "supported", freshness: "fresh", firstPersonAuthorization: "not-applicable", evidenceIds: [evidenceId] },
    proof: { digest: key, excerpt, reviewedAt: review.reviewedAt, validUntil: review.validUntil },
  };
}
