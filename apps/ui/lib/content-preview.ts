import { automaticPublishingBlock, automaticPublishingMediaBlock, publishingCapabilityFor, publishingTypeForFormat } from "@kairo/contracts";
import type { CampaignDetailView, ChannelAccountView, ContentData, ContentReviewStatusView, ContentReviewFinding, EditorialReviewClaimView } from "./api";
import { toContentItems } from "./content";

export type ContentPreviewActionContext = {
  brandId: string;
  reviewStatus: "review" | "revision-required" | "passed" | "archived" | null;
  approved: boolean;
  ownerCarouselNeedsEvidence?: boolean;
  findings: ContentReviewFinding[];
  editorialClaims?: EditorialReviewClaimView[];
  eligibleAccounts: ChannelAccountView[];
  publishingBlock?: string;
  /** Approve & Lock would trap this version: format/media/destination cannot publish. */
  approveBlocked?: boolean;
  /** Instagram format mismatch that a corrected copy can recover. */
  formatRecovery?: boolean;
  approvedAccountId?: string;
};

export function projectContentPreview(data: ContentData, campaignId: string, assetId: string) {
  const detail = data.details.find(({ campaign }) => campaign.id === campaignId);
  const entry = detail?.assets.find(({ asset }) => asset.id === assetId);
  const current = entry?.versions.at(-1);
  if (!detail || !entry || !current || current.version !== entry.asset.currentVersion) return undefined;
  const item = toContentItems([{ ...detail, assets: [entry] }], data.reviews, data.commands, data.mediaPreviews, data.channelAccounts, data.carouselPreviews)[0];
  if (!item) return undefined;
  const review = data.reviews[assetId]?.review;
  const approval = data.reviews[assetId]?.approval;
  const currentReview = review?.versionId === current.id ? review : undefined;
  const currentApproval = approval?.versionId === current.id ? approval : undefined;
  const publishType = publishingTypeForFormat(entry.asset.format);
  const supported = automaticPublishingBlock(item.rawChannel, publishType);
  const connected = data.channelAccounts.filter((account) => account.channel === item.rawChannel && account.status === "connected");
  const dispatchAccounts = !supported && publishType ? connected.filter(account => account.capabilities.includes(publishingCapabilityFor(publishType))) : [];
  // Approval destinations: when automatic publishing is unsupported (e.g. LinkedIn/manual),
  // a connected account may still be approved for manual use; when it is supported, only
  // dispatch-capable accounts are eligible so approval cannot trap content in a dead end.
  const eligibleAccounts = supported ? connected : dispatchAccounts;
  const destination = currentApproval?.destination;
  const approvedAccount = destination ? dispatchAccounts.find((account) => account.channel === destination.channel && account.accountRef === destination.accountRef) : undefined;
  const mediaBlock = automaticPublishingMediaBlock(item.rawChannel, publishType,
    (current.libraryAssetRefs ?? []).filter(ref => ref.kind === "image").map(ref => ref.mimeType));
  const publishingBlock = supported ?? mediaBlock ?? (destination && !approvedAccount
    ? "The approved account is disconnected or does not allow this publishing format."
    : !dispatchAccounts.length && connected.length ? "The connected account does not allow this publishing format." : undefined);
  const actionContext: ContentPreviewActionContext | undefined = data.brandId ? {
    brandId: data.brandId,
    reviewStatus: currentReview?.status ?? null,
    approved: Boolean(currentApproval),
    ...(entry.asset.format === "carousel" && detail.campaign.ideaId === null ? { ownerCarouselNeedsEvidence: true } : {}),
    findings: contentReviewFindings(currentReview),
    editorialClaims: currentReview?.truth?.editorialClaims,
    eligibleAccounts,
    ...((item.rawChannel === "instagram" || item.rawChannel === "facebook") && (supported || mediaBlock || (connected.length > 0 && dispatchAccounts.length === 0)) ? { approveBlocked: true } : {}),
    ...(item.rawChannel === "instagram" && supported ? { formatRecovery: true } : {}),
    ...(publishingBlock ? { publishingBlock } : {}),
    ...(approvedAccount ? { approvedAccountId: approvedAccount.id } : {}),
  } : undefined;
  return { item, actionContext };
}

export type ContentPreviewSnapshot = NonNullable<ReturnType<typeof projectContentPreview>>;

/** A successful append owns expectedVersion+1, even if a concurrent writer advanced the returned detail. */
export function appendedContentVersion(detail: CampaignDetailView | null, campaignId: string, assetId: string, expectedVersion: number) {
  if (detail?.campaign?.id !== campaignId || !Array.isArray(detail.assets)) return undefined;
  const entry = detail.assets.find(({ asset }) => asset.id === assetId);
  const version = entry?.versions.find((candidate) => candidate.version === expectedVersion + 1);
  return version?.id ? version.version : undefined;
}


export function contentReviewFindings(review?: Pick<NonNullable<ContentReviewStatusView["review"]>, "truth" | "critic"> | null): ContentReviewFinding[] {
  return [
    ...(review?.truth?.findings ?? []).map((finding) => ({ ...finding, severity: "hard-fail" as const })),
    ...(review?.critic?.findings ?? []),
  ];
}

export function evidenceLink(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
