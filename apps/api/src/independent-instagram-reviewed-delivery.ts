import type { ReviewedInstagramDeliveryPort } from "./approved-media-delivery-postgres";

type Input = Parameters<ReviewedInstagramDeliveryPort["resolve"]>[0];
type Scope = Pick<Input, "workspaceId" | "brandId" | "campaignId" | "assetId">;
type Binding = Pick<Input, "versionId" | "accountRef" | "channelAccountId" | "caption" | "libraryAssetId" | "format"> & {
  sha256: string;
  sizeBytes: number;
};

/** Scope and binding come from verified server registration, never from the command or request. */
export function independentInstagramReviewedDelivery(input: {
  scope: Scope;
  binding?: Binding;
  // Must revalidate the same independent receipt against current saved data.
  reviewStillValid: (draft: Input, rendition: Binding) => Promise<boolean>;
  verifiedRenditionUrl: (rendition: {
    workspaceId: string; brandId: string; sha256: string; sizeBytes: number; contentType: "image/jpeg" | "video/mp4";
  }, ttl: number) => Promise<string>;
}): ReviewedInstagramDeliveryPort {
  const { scope, binding } = input;
  return { resolve: async draft => {
    if (draft.workspaceId !== scope.workspaceId || draft.brandId !== scope.brandId ||
        draft.campaignId !== scope.campaignId || draft.assetId !== scope.assetId) return undefined;
    if (!binding || typeof draft.approvalId !== "string" || !draft.approvalId.trim() || (["versionId", "accountRef", "channelAccountId", "caption", "libraryAssetId", "format"] as const)
      .some(key => draft[key] !== binding[key])) return null;
    try {
      if (!await input.reviewStillValid(draft, binding)) return null;
      const link = await input.verifiedRenditionUrl({
        workspaceId: scope.workspaceId, brandId: scope.brandId, sha256: binding.sha256, sizeBytes: binding.sizeBytes,
        contentType: binding.format === "image" ? "image/jpeg" : "video/mp4",
      }, draft.expiresInSeconds);
      // Do not hand a URL to Instagram if receipt validity changed during readback.
      return await input.reviewStillValid(draft, binding) ? link : null;
    } catch { return null; }
  } };
}
