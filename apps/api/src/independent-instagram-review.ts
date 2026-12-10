import { createHash } from "node:crypto";
import type { CriticResult } from "@kairo/domain/review";
import type { IndependentInstagramReviewPort } from "@kairo/domain/review-service";
import { independentInstagramReviewFingerprint, type InstagramReviewSubject } from "./independent-instagram-review-binding";

type Input = Parameters<IndependentInstagramReviewPort["evaluate"]>[0];
type Scope = { accountId: string; workspaceId: string; brandId: string; campaignId: string; assetId: string };
const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const isSha = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const rubric = ["evidence", "brand-fit", "clarity", "visual-media", "format-fit"] as const;

export const INDEPENDENT_INSTAGRAM_REVIEW_MARKER = "independent-instagram-review-receipt:";
export const independentInstagramReviewMarker = (pin: string) => INDEPENDENT_INSTAGRAM_REVIEW_MARKER + pin;

export function independentInstagramContextDigest(draft: Input["draft"]): string {
  return hash(JSON.stringify([
    "instagram-editorial-v1", rubric, draft.presentation ?? null, draft.editorial ?? null,
    draft.supportingClaims.map(c => [
      c.id, c.text, c.verificationState, c.freshness, c.evidence.map(e => [e.sourceUrl, e.sourceTitle]),
    ]),
  ]));
}

const blocked = (): CriticResult => ({ passed: false, score: 0, findings: [{
  code: "exact-instagram-review-required", severity: "revision",
  message: "This draft needs a current independent review of its exact caption, evidence and media.",
}] });

/** Both the pilot scope and the review pin must be supplied by trusted server configuration. */
export function independentInstagramReview(config: {
  scope: Scope; receipt?: string; receiptPin?: string; now?: () => Date;
  verifyMedia: (input: Input) => Promise<InstagramReviewSubject["media"] | null>;
}): IndependentInstagramReviewPort {
  const { scope } = config;
  const now = config.now ?? (() => new Date());
  let checked: { fingerprint: string; reviewedAt: number; expiresAt: number; notes: CriticResult["findings"] } | undefined;
  if (config.receipt && config.receipt.length <= 8192 && isSha(config.receiptPin) && hash(config.receipt) === config.receiptPin) {
    try {
      const r = JSON.parse(config.receipt);
      const reviewedAt = Date.parse(r?.reviewedAt), expiresAt = Date.parse(r?.expiresAt);
      const criteria: Array<{ key?: unknown; verdict?: unknown; note?: unknown }> = Array.isArray(r?.criteria) ? r.criteria : [];
      const ordered = rubric.map(key => criteria.find(c => c?.key === key));
      if (r?.method === "independent-editorial-review" && isSha(r.fingerprint) &&
          expiresAt > reviewedAt && expiresAt - reviewedAt <= 86_400_000 &&
          criteria.length === rubric.length && ordered.every(c => c && (c.verdict === "pass" || c.verdict === "revision") &&
            typeof c.note === "string" && c.note.trim() && c.note.length <= 300)) {
        checked = { fingerprint: r.fingerprint, reviewedAt, expiresAt, notes: ordered.flatMap((c, i) =>
          c?.verdict === "revision" ? [{ code: `review-${rubric[i]}`, severity: "revision" as const, message: String(c.note) }] : []) };
      }
    } catch { /* A missing or malformed receipt cannot enable a model fallback in this scope. */ }
  }

  return { evaluate: async input => {
    const { draft } = input;
    if (draft.workspaceId !== scope.workspaceId || draft.brandId !== scope.brandId ||
        input.campaignId !== scope.campaignId || input.assetId !== scope.assetId) return null;
    if (input.accountId !== scope.accountId) return blocked();
    const t = now().getTime();
    if (!checked || !(t >= checked.reviewedAt && t < checked.expiresAt)) return blocked();
    const format = draft.presentation?.format;
    if (draft.presentation?.channel !== "instagram" || !format ||
        !["image", "post", "static", "reel"].includes(format)) return blocked();
    try {
      const media = await config.verifyMedia(input);
      if (!media || independentInstagramReviewFingerprint({
        ...scope, versionId: draft.versionId, brandContextVersion: draft.brandContextVersion,
        format: format === "reel" ? "reel" : "image", caption: draft.content,
        reviewContextSha256: independentInstagramContextDigest(draft), media,
      }) !== checked.fingerprint) return blocked();
    } catch { return blocked(); }
    const finishedAt = now().getTime();
    if (!(finishedAt >= checked.reviewedAt && finishedAt < checked.expiresAt)) return blocked();
    const findings = checked.notes;
    return {
      passed: findings.length === 0, score: findings.length ? 0 : 100,
      findings: [{ code: independentInstagramReviewMarker(config.receiptPin!), severity: "advisory",
        message: "Independent review matched this exact caption and media. It did not approve publishing." }, ...findings],
    };
  } };
}
