import { createHash } from "node:crypto";
import { DomainValidationError } from "@kairo/domain";
import type { PrivateInstagramEnqueueGuard } from "@kairo/domain/publishing-service";

import { independentInstagramReview } from "./independent-instagram-review";
import { independentInstagramReviewedDelivery } from "./independent-instagram-reviewed-delivery";
const digest = (raw: string) => createHash("sha256").update(raw, "utf8").digest("hex");
const isSha = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const id = (value: unknown) => typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= 200;

export interface IndependentInstagramRegistration {
  scope: { accountId: string; workspaceId: string; brandId: string; campaignId: string; assetId: string };
  binding: {
    versionId: string; accountRef: string; channelAccountId: string; caption: string; libraryAssetId: string;
    format: "image" | "reel"; sha256: string; sizeBytes: number;
  };
  reviewReceipt: string;
  reviewReceiptPin: string;
}

/** Missing registration disables the pilot. Partial or changed trusted configuration must not silently enable fallback. */
export function readIndependentInstagramRegistration(raw?: string, pin?: string): IndependentInstagramRegistration | null {
  if (raw === undefined && pin === undefined) return null;
  const invalid = () => new Error("Independent Instagram review registration is invalid");
  if (!raw || raw.length > 16000 || !isSha(pin) || digest(raw) !== pin) throw invalid();
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw invalid(); }
  const { scope, binding, reviewReceipt, reviewReceiptPin } = parsed ?? {};
  if (!scope || !binding || ![scope.accountId, scope.workspaceId, scope.brandId, scope.campaignId, scope.assetId,
      binding.versionId, binding.channelAccountId, binding.libraryAssetId].every(id) ||
      typeof binding.accountRef !== "string" || !/^\d{1,40}$/.test(binding.accountRef) ||
      typeof binding.caption !== "string" || binding.caption.length > 2200 ||
      !["image", "reel"].includes(binding.format) || !isSha(binding.sha256) ||
      !Number.isSafeInteger(binding.sizeBytes) || binding.sizeBytes < 1 || binding.sizeBytes > 8 * 1024 * 1024 ||
      typeof reviewReceipt !== "string" || reviewReceipt.length > 8192 ||
      !isSha(reviewReceiptPin) || digest(reviewReceipt) !== reviewReceiptPin) throw invalid();
  return { scope, binding, reviewReceipt, reviewReceiptPin };
}

export function exactInstagramEnqueueGuard(registration: IndependentInstagramRegistration): PrivateInstagramEnqueueGuard {
  const { scope, binding } = registration;
  return { assertAllowed(request) {
    if (request.workspaceId !== scope.workspaceId || request.brandId !== scope.brandId ||
        request.campaignId !== scope.campaignId || request.assetId !== scope.assetId) return;
    const media = request.media.filter(item => item.kind === "image" || item.kind === "video");
    if (request.accountId !== scope.accountId || request.channel !== "instagram" || request.accountRef !== binding.accountRef ||
        request.channelAccountId !== binding.channelAccountId || request.versionId !== binding.versionId ||
        request.caption !== binding.caption || request.format !== binding.format ||
        request.suppliedMedia || request.scheduled || !request.privateMediaSupported || media.length !== 1 ||
        media[0]?.libraryAssetId !== binding.libraryAssetId || media[0].previewRef ||
        media[0].kind !== (binding.format === "image" ? "image" : "video"))
      throw new DomainValidationError("This reviewed Instagram draft can only use Publish now with its exact approved account and private file.");
  } };
}

/** One injectable scope for Review, enqueue and worker delivery. No side effects when composed. */
export function bindIndependentInstagramPilot(
  registration: IndependentInstagramRegistration,
  ports: {
    now?: () => Date;
    verifiedUrl: Parameters<typeof independentInstagramReviewedDelivery>[0]["verifiedRenditionUrl"];
    reviewStillValid: Parameters<typeof independentInstagramReviewedDelivery>[0]["reviewStillValid"];
  },
) {
  const { scope, binding } = registration;
  const rendition = {
    workspaceId: scope.workspaceId, brandId: scope.brandId, sha256: binding.sha256, sizeBytes: binding.sizeBytes,
    contentType: binding.format === "image" ? "image/jpeg" as const : "video/mp4" as const,
  };
  return {
    review: independentInstagramReview({
      scope, receipt: registration.reviewReceipt, receiptPin: registration.reviewReceiptPin, now: ports.now,
      verifyMedia: async ({ draft, media }) => {
        const visual = media.filter(item => item.kind === "image" || item.kind === "video");
        if (draft.versionId !== binding.versionId || draft.content !== binding.caption ||
            (draft.presentation?.format === "reel" ? "reel" : "image") !== binding.format ||
            visual.length !== 1 || visual[0]?.libraryAssetId !== binding.libraryAssetId || visual[0].previewRef ||
            visual[0].kind !== (binding.format === "image" ? "image" : "video")) return null;
        await ports.verifiedUrl(rendition, 120);
        return { immutableVersionId: binding.libraryAssetId + ":" + binding.sha256,
          sha256: binding.sha256, kind: binding.format === "image" ? "image" : "video" };
      },
    }),
    enqueue: exactInstagramEnqueueGuard(registration),
    delivery: independentInstagramReviewedDelivery({
      scope, binding, reviewStillValid: ports.reviewStillValid, verifiedRenditionUrl: ports.verifiedUrl,
    }),
  };
}
