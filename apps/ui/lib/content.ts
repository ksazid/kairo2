import type { CampaignDetailView, ChannelAccountView, ContentReviewStatusView, PublishCommandView } from "./api";
import { normalizePublishableCopy } from "@kairo/domain/publishable-copy";
import {
  captionWithoutStockAttribution as stripStockAttribution,
  mediaSourceLabel,
  resolveMediaSource,
  sanitizeStockAttribution,
  stockAttributionFromCaption as legacyStockAttribution,
  type MediaSource,
  type MediaSourceInfo,
} from "@kairo/domain/media-source";
export type { MediaSource, MediaSourceInfo };
// Light semantic media guard (no classifier/vectors): unknown
// hyphen-role actors are stock + publish prompt, never owner/AI.
import { semanticMediaDecision } from "@kairo/domain/semantic-media";
export { sanitizeStockAttribution };
import { EMPTY_REEL_PLAN, normalizeReelPlan, type ReelPlan } from "@kairo/domain/reel-plan";
import { presentAiText, splitCampaignTitle, truncateDisplayText } from "./ai-presentation";

import { choosePublishCommand, publishingLabels, publishingState, type PublishingState } from "./publishing-state";
export { publishingStatusLabel } from "./publishing-state";

export type ContentStatus = "draft" | "in-review" | "approved" | PublishingState;
/** Consumer triage buckets: the five questions a brand owner actually asks. */
export type ContentBucket = "needs-you" | "ready" | "scheduled" | "live" | "problem";
export const contentBuckets: Array<{ value: ContentBucket; label: string }> = [
  { value: "needs-you", label: "Needs you" },
  { value: "ready", label: "Ready" },
  { value: "scheduled", label: "Scheduled" },
  { value: "live", label: "Live" },
  { value: "problem", label: "Problem" },
];
export function contentBucketFor(status: ContentStatus): ContentBucket {
  if (status === "approved") return "ready";
  if (status === "scheduled" || status === "pending" || status === "dispatching") return "scheduled";
  if (status === "published") return "live";
  if (status === "failed" || status === "unknown" || status === "manual-required" || status === "cancelled") return "problem";
  return "needs-you";
}
export const contentStatusLabels: Record<ContentStatus, string> = {
  ...publishingLabels, draft: "Draft", "in-review": "In review", approved: "Approved",
};
export type ContentFormat = "image" | "reel" | "carousel";

export type ContentItem = {
  id: string;
  campaignId: string;
  campaignName: string;
  title: string;
  summary: string;
  caption: string;
  channel: "Instagram" | "Facebook" | "LinkedIn";
  format: ContentFormat;
  formatLabel: "Post" | "Reel" | "Carousel";
  status: ContentStatus;
  statusLabel: string;
  updatedAt: string;
  image: string;
  media: string[];
  mediaKind?: "image" | "video";
  hasLibraryImage?: boolean;
  /** Structured media provenance from the persisted version
   *  (legacy versions derive stock from the caption line). */
  mediaSource?: MediaSource;
  mediaAttribution?: string;
  /** One label wording shared by grid, preview and publish. */
  mediaLabel?: string;
  duration?: string;
  cardCount?: number;
  audience: string;
  objective: string;
  cta: string;
  currentVersion: number;
  versionId?: string;
  rawChannel: "linkedin" | "instagram" | "facebook" | "manual";
  rawContent: string;
  /** Author-written image description, saved with the version. Advisory only. */
  altText?: string;
  publishCommand?: PublishCommandView;
  /** Destination account display name, when an approval names one. */
  destinationAccount?: string;
  /** True when another item looks like the same post (same title, channel and format). */
  possibleDuplicate?: boolean;
  duplicateIds?: string[];
};

const fallbackContent: ContentItem[] = [
  {
    id: "content-one", campaignId: "malta-summer", campaignName: "Malta Summer Rental Guide",
    title: "5 Rental Mistakes to Avoid in Malta", summary: "Five practical mistakes travellers can avoid before collecting their rental car.",
    caption: "Planning a Malta road trip? Avoid these five common rental mistakes and enjoy a smoother journey from the moment you arrive.",
    channel: "Instagram", format: "carousel", formatLabel: "Carousel", status: "draft", statusLabel: "Draft",
    updatedAt: "2024-05-20T10:15:00Z", image: "/malta-car.webp", media: ["/malta-car.webp", "/malta-drive.webp", "/car-keys.webp", "/malta-harbour.webp"], cardCount: 4,
    audience: "Travellers planning to rent a car in Malta", objective: "Build trust and drive summer rental bookings", cta: "Save this guide for your Malta trip", currentVersion: 1, rawChannel: "instagram", rawContent: "Planning a Malta road trip? Avoid these five common rental mistakes and enjoy a smoother journey from the moment you arrive.",
  },
  {
    id: "content-two", campaignId: "malta-summer", campaignName: "Malta Summer Rental Guide",
    title: "Scenic Drives Along the Maltese Coast", summary: "A short reel featuring Malta’s most memorable coastal driving routes.",
    caption: "Malta was made for the open road. Here are the coastal drives worth adding to your itinerary.",
    channel: "Instagram", format: "reel", formatLabel: "Reel", status: "in-review", statusLabel: "In review",
    updatedAt: "2024-05-24T14:45:00Z", image: "/malta-drive.webp", media: ["/malta-drive.webp"], duration: "0:28",
    audience: "Experience-led Malta visitors", objective: "Increase saves and rental consideration", cta: "Choose your route and start exploring", currentVersion: 1, rawChannel: "instagram", rawContent: "Malta was made for the open road. Here are the coastal drives worth adding to your itinerary.",
  },
  {
    id: "content-three", campaignId: "malta-summer", campaignName: "Malta Summer Rental Guide",
    title: "Best Car Rental Deals This Summer", summary: "A clear summer offer designed for value-conscious Malta travellers.",
    caption: "Explore more of Malta for less with flexible summer rental options made for your trip.",
    channel: "Facebook", format: "image", formatLabel: "Post", status: "scheduled", statusLabel: "Scheduled",
    updatedAt: "2024-05-28T09:00:00Z", image: "/malta-harbour.webp", media: ["/malta-harbour.webp"],
    audience: "Value-conscious summer travellers", objective: "Convert active travel planners", cta: "View this summer’s rental options", currentVersion: 1, rawChannel: "facebook", rawContent: "Explore more of Malta for less with flexible summer rental options made for your trip.",
  },
  {
    id: "content-four", campaignId: "malta-summer", campaignName: "Malta Summer Rental Guide",
    title: "Summer in Malta: Tips for the Perfect Trip", summary: "A save-worthy carousel covering the essentials for a relaxed Malta holiday.",
    caption: "The perfect Malta trip starts with a little local knowledge. Save these six tips before you travel.",
    channel: "LinkedIn", format: "carousel", formatLabel: "Carousel", status: "published", statusLabel: "Published",
    updatedAt: "2024-05-31T11:30:00Z", image: "/malta-harbour.webp", media: ["/malta-harbour.webp", "/malta-car.webp", "/malta-drive.webp", "/car-keys.webp"], cardCount: 6,
    audience: "Business and leisure travellers", objective: "Position the Brand as a trusted Malta guide", cta: "Share this with someone visiting Malta", currentVersion: 1, rawChannel: "linkedin", rawContent: "The perfect Malta trip starts with a little local knowledge. Save these six tips before you travel.",
  },
];

export function contentFallback(): ContentItem[] {
  return fallbackContent.map((item) => ({ ...item, media: [...item.media] }));
}

export function toContentItems(details: CampaignDetailView[], reviews: Record<string, ContentReviewStatusView | null>, commands: PublishCommandView[], mediaPreviews: Record<string, string> = {}, channelAccounts: ChannelAccountView[] = [], carouselPreviews: Record<string, { previewUrl: string; slideCount: number }> = {}): ContentItem[] {
  const items: ContentItem[] = details.flatMap((detail) => detail.assets.filter(({ asset }) => (asset as { status?: string }).status !== "archived").map(({ asset, versions }, index) => {
    const current = versions.find(version => version.version === asset.currentVersion);
    const command = choosePublishCommand(commands, asset.id, current?.id);
    const review = reviews[asset.id];
    const status = statusFor(command, review, current?.id);
    const format = normalizeFormat(asset.format);
    const libraryMedia = current?.libraryAssetRefs?.filter((item) => item.kind === (format === "reel" ? "video" : "image")).map((item) => (item.libraryAssetId ? mediaPreviews[item.libraryAssetId] : undefined) || item.previewRef).filter((url): url is string => Boolean(url)) ?? [];
    // A rendered carousel's first slide is the actual card artwork; library
    // refs (when present) are only its source photos. Prefer the rendered
    // thumbnail so Studio carousels never sit at "Preview pending".
    const carouselPreview = format === "carousel" ? carouselPreviews[asset.id] : undefined;
    const image = carouselPreview?.previewUrl ?? libraryMedia[0] ?? "/kairo-media-placeholder.svg";
    const content = current?.content?.trim() || asset.topic;
    /* Authority recomputed from refs on read (QA e78a852 B.2):
       zero-ref structured/legacy labels never resurrect; AI and
       owner refs are labelled from the refs themselves. */
    const resolvedMedia = resolveMediaSource({
      mediaSource: current?.mediaSource, mediaAttribution: current?.mediaAttribution,
      content: current?.content ?? "",
      refs: current?.libraryAssetRefs ?? [],
    });
    const semanticMedia = semanticMediaDecision({
      refs: current?.libraryAssetRefs ?? [],
      mediaSource: current?.mediaSource,
      mediaAttribution: current?.mediaAttribution,
    });
    const mediaInfo = semanticMedia.mediaSource === "stock"
      ? { mediaSource: "stock" as const, mediaAttribution: "Licensed stock" }
      : resolvedMedia;
    return {
      id: asset.id,
      campaignId: detail.campaign.id,
      campaignName: presentAiText(splitCampaignTitle(detail.campaign.name, detail.campaign.objective).title, "title", "Campaign"),
      title: presentAiText(asset.topic, "title", "Untitled content"),
      summary: presentAiText(summarize(content), "summary", "Generated content ready for review."),
      caption: normalizePublishableCopy(captionFrom(content)),
      channel: channelLabel(asset.channel),
      format,
      formatLabel: format === "image" ? "Post" : format === "carousel" ? "Carousel" : "Reel",
      status,
      statusLabel: contentStatusLabels[status],
      updatedAt: command?.createdAt ?? current?.createdAt ?? asset.createdAt,
      image,
      media: carouselPreview ? [carouselPreview.previewUrl] : libraryMedia.length ? libraryMedia : [image],
      ...(current?.libraryAssetRefs?.some(item => item.kind === "image" && item.libraryAssetId) ? { hasLibraryImage: true } : {}),
      ...(mediaInfo.mediaSource ? { mediaSource: mediaInfo.mediaSource } : {}),
      ...(mediaInfo.mediaAttribution ? { mediaAttribution: mediaInfo.mediaAttribution } : {}),
      ...(mediaLabelFor(mediaInfo) ? { mediaLabel: mediaLabelFor(mediaInfo) } : {}),
      ...(format === "reel" && libraryMedia.length ? { mediaKind: "video" as const } : {}),
      ...(format === "carousel" ? { cardCount: Math.max(carouselPreview?.slideCount ?? 0, libraryMedia.length, 1) } : {}),
      audience: presentAiText(asset.audience, "audience", "Your priority audience"),
      objective: presentAiText(detail.campaign.objective, "objective", "Build relevant engagement"),
      cta: presentAiText(asset.cta, "cta", "Not specified"),
      currentVersion: asset.currentVersion,
      ...(current ? { versionId: current.id } : {}),
      rawChannel: asset.channel,
      rawContent: current?.content ?? "",
      ...(altTextFrom(current?.content ?? "") ? { altText: altTextFrom(current?.content ?? "") } : {}),
      ...(command ? { publishCommand: command } : {}),
      ...destinationAccountFor(review, current?.id, channelAccounts),
    } satisfies ContentItem;
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const fingerprints = new Map<string, number>();
  for (const item of items) {
    const key = duplicateFingerprint(item);
    fingerprints.set(key, (fingerprints.get(key) ?? 0) + 1);
  }
  for (const item of items) if ((fingerprints.get(duplicateFingerprint(item)) ?? 0) > 1) {
    item.possibleDuplicate = true;
    item.duplicateIds = items.filter(other => other.id !== item.id && duplicateFingerprint(other) === duplicateFingerprint(item)).map(other => other.id);
  }
  return items;
}

function duplicateFingerprint(item: Pick<ContentItem, "title" | "channel" | "format" | "caption">): string {
  // Same title with different copy is a variant, not a duplicate. Only
  // title + channel + format + caption together flag a possible copy.
  const caption = item.caption.trim().toLowerCase().replace(/\s+/g, " ");
  return `${item.title.trim().toLowerCase()}|${item.channel}|${item.format}|${caption}`;
}

function destinationAccountFor(review: ContentReviewStatusView | null | undefined, versionId: string | undefined, accounts: ChannelAccountView[]): { destinationAccount: string } | Record<string, never> {
  const destination = review?.approval && review.approval.versionId === versionId ? review.approval.destination : undefined;
  if (!destination) return {};
  const account = accounts.find((candidate) => candidate.channel === destination.channel && candidate.accountRef === destination.accountRef);
  return { destinationAccount: account?.displayName ?? destination.accountRef };
}

/** Stock-now rule (Sazid 2026-12-23) + structured mediaSource
 *  (Slice 2): provenance is persisted on the draft version, not
 *  parsed from caption text. Legacy versions without the field
 *  derive stock from the "Sample imagery · …" caption line.
 *  OLD PATH DISABLED: caption regex only — admission repair
 *  could strip the line at save and the prompt/label vanished. */
export function stockAttributionFromCaption(caption: string): string | undefined {
  return legacyStockAttribution(caption);
}
export function captionWithoutStockAttribution(caption: string): string {
  return stripStockAttribution(caption);
}
export function mediaLabelFor(info: MediaSourceInfo): string | undefined {
  // Generic rendering for sources the domain label may not know
  // yet (e.g. mediaSource "ai" from the media slice): an AI image
  // is always labelled "AI image", never silently unlabelled or
  // dressed as owner/stock. Attribution is capped so a long credit
  // truncates instead of ballooning the badge (full text rides the
  // title attribute at render sites).
  const source = (info as { mediaSource?: string }).mediaSource;
  if (source === "ai") {
    const attribution = info.mediaAttribution?.trim();
    if (!attribution) return "AI image";
    const capped = attribution.length > 60
      ? `${attribution.slice(0, 59).trimEnd()}…` : attribution;
    return `AI image · ${capped}`;
  }
  return mediaSourceLabel(info);
}
export function needsStockPhotoPrompt(input: {
  caption: string; format: ContentFormat; approved: boolean;
  publishingLocked: boolean; authenticated: boolean;
  mediaSource?: MediaSource; mediaAttribution?: string;
  /** False = zero media refs: a stale structured/caption stock
   *  label must not prompt (QA e78a852 B.2). */
  hasMedia?: boolean;
  /** Explicitly NOT gates: the prompt renders before the
   *  Instagram-connect gate, even when IG is not connected or
   *  approve is disabled (Q14/Q17). */
  instagramConnected?: boolean; approveDisabled?: boolean;
  /** False when there is no actionContext to upload into: the
   *  prompt would be unactionable (QA B.4). Defaults actionable. */
  actionable?: boolean;
}): boolean {
  // Image posts only: replacing a Reel/carousel's media with a
  // single uploaded photo would change the format the owner
  // approved. Owner/brand structured source never prompts, even
  // with a stale caption line. Locked never prompts.
  const semanticMedia = semanticMediaDecision({
    mediaSource: input.mediaSource, mediaAttribution: input.mediaAttribution,
    caption: input.caption, hasMedia: input.hasMedia,
  });
  const info = semanticMedia.mediaSource === "stock"
    ? { mediaSource: "stock" as const }
    : resolveMediaSource({
      mediaSource: input.mediaSource, mediaAttribution: input.mediaAttribution,
      caption: input.caption, hasMedia: input.hasMedia,
    });
  /* Loop24 B/D integration: the persisted structured
     source was computed server-side from the media refs
     (owner/brand only from an explicit upload/brand
     ref). Re-resolving it here WITHOUT refs loses that
     proof and Slice B's stock default flips owner/brand
     back to stock, so the publish prompt reappeared on
     "Your photo" drafts. A structured non-stock source
     therefore never prompts, stale stock caption or
     not; structured stock and legacy caption-only
     drafts still resolve as before (AI disclosure and
     zero-media still suppress the prompt). */
  const structuredNonStock = semanticMedia.mediaSource !== "stock"
    && input.mediaSource !== undefined
    && input.mediaSource !== "stock";
  // Approved drafts never prompt (QA B.4): swapping the photo
  // after approval would invalidate the approved version.
  // OLD PATH DISABLED: approved still prompted.
  return input.authenticated && input.format === "image"
    && !input.approved && !input.publishingLocked
    && input.actionable !== false
    && !structuredNonStock
    && info.mediaSource === "stock";
}

/** Loop24 Slice D (Sazid decision): stock stays the default,
 *  labelled; the publish prompt offers exactly three options.
 *  "Add your photo" is the only owner path (explicit upload),
 *  "Generate AI" is the only AI path (explicit generation,
 *  labelled "AI image", never "Your photo"), and "Publish
 *  stock" keeps the labelled stock photo through approval and
 *  publishing. Generation reuses the existing explicit
 *  generate-image path, which only supports Instagram/Facebook
 *  single-image posts — other channels get an honest disabled
 *  option with the reason, never a fake generation. */
export type StockPublishPromptOption = {
  id: "add-your-photo" | "generate-ai" | "publish-stock";
  label: "Add your photo" | "Generate AI" | "Publish stock";
  disabled?: boolean;
  reason?: string;
};
export function stockPublishPromptOptions(input: {
  rawChannel: ContentItem["rawChannel"];
}): StockPublishPromptOption[] {
  const generateSupported = input.rawChannel === "instagram"
    || input.rawChannel === "facebook";
  return [
    { id: "add-your-photo", label: "Add your photo" },
    { id: "generate-ai", label: "Generate AI",
      ...(generateSupported ? {} : {
        disabled: true,
        reason: "Generate AI is available for Instagram and Facebook posts.",
      }) },
    { id: "publish-stock", label: "Publish stock" },
  ];
}

export function captionNeedsSave(rawContent: string, caption: string): boolean {
  return caption.replace(/\r\n?/g, "\n").trim() !== captionFrom(rawContent);
}

export const ALT_TEXT_LIMIT = 1_000;

/** Alt text lives beside the caption in the versioned content JSON. */
export function altTextFrom(rawContent: string): string {
  try {
    const parsed = JSON.parse(rawContent) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const value = (parsed as Record<string, unknown>).altText;
      if (typeof value === "string") return value.trim();
    }
  } catch {}
  return "";
}

export function altTextNeedsSave(rawContent: string, altText: string): boolean {
  return altText.replace(/\r\n?/g, "\n").trim() !== altTextFrom(rawContent);
}

/**
 * Save caption + alt text as one version. Plain-text content stays plain
 * when there is no alt text; with alt text it becomes the established
 * {caption, altText} JSON shape publishers already read the caption from.
 */
export function contentWithCaptionAndAlt(rawContent: string, caption: string, altText: string): string {
  const cleanAlt = altText.replace(/\r\n?/g, "\n").trim();
  if (cleanAlt.length > ALT_TEXT_LIMIT) throw new Error(`Alt text must be ${ALT_TEXT_LIMIT} characters or fewer.`);
  const withCaption = contentWithCaption(rawContent, caption);
  try {
    const parsed = JSON.parse(withCaption) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = { ...(parsed as Record<string, unknown>) };
      if (cleanAlt) record.altText = cleanAlt;
      else delete record.altText;
      return JSON.stringify(record);
    }
  } catch {}
  return cleanAlt ? JSON.stringify({ caption: withCaption, altText: cleanAlt }) : withCaption;
}

/**
 * Native Reel plan (audio licence lane, template, overlay captions,
 * hook/cover checklist) lives beside the caption in the versioned content
 * JSON, exactly like alt text. Publishers extract only the caption, so the
 * plan is the licence record for the approved version, never post copy.
 */
export function reelPlanFrom(rawContent: string): ReelPlan {
  try {
    const parsed = JSON.parse(rawContent) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const value = (parsed as Record<string, unknown>).reelPlan;
      if (value && typeof value === "object") return normalizeReelPlan(value);
    }
  } catch {}
  return { ...EMPTY_REEL_PLAN, checklist: { ...EMPTY_REEL_PLAN.checklist } };
}

export function reelPlanNeedsSave(rawContent: string, plan: ReelPlan): boolean {
  return JSON.stringify(normalizeReelPlan(plan)) !== JSON.stringify(reelPlanFrom(rawContent));
}

export function contentWithCaptionAltAndReelPlan(
  rawContent: string, caption: string, altText: string, plan: ReelPlan,
): string {
  const withAlt = contentWithCaptionAndAlt(rawContent, caption, altText);
  const clean = normalizeReelPlan(plan);
  const isDefault = JSON.stringify(clean) === JSON.stringify(EMPTY_REEL_PLAN);
  try {
    const parsed = JSON.parse(withAlt) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = { ...(parsed as Record<string, unknown>) };
      if (isDefault) delete record.reelPlan;
      else record.reelPlan = clean;
      // A lone caption key collapses back to plain text, as before.
      const keys = Object.keys(record);
      if (keys.length === 1 && keys[0] === "caption" && typeof record.caption === "string") {
        return record.caption;
      }
      return JSON.stringify(record);
    }
  } catch {}
  return isDefault ? withAlt : JSON.stringify({ caption: withAlt, reelPlan: clean });
}

export function contentWithCaption(rawContent: string, caption: string): string {
  const clean = caption.replace(/\r\n?/g, "\n").trim();
  if (!clean) throw new Error("Caption cannot be empty.");
  if (clean.length > 20_000) throw new Error("Caption is too long.");
  try {
    const parsed = JSON.parse(rawContent) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const key = ["caption", "copy", "text", "body", "description"].find((candidate) => typeof record[candidate] === "string") ?? "caption";
      return JSON.stringify({ ...record, [key]: clean });
    }
  } catch {}
  return clean;
}

export function filterContent(items: ContentItem[], input: { query: string; status: "all" | ContentStatus; format: "all" | ContentFormat; bucket?: "all" | ContentBucket }): ContentItem[] {
  const query = input.query.trim().toLowerCase();
  return items.filter((item) => {
    if (input.status !== "all" && item.status !== input.status) return false;
    if (input.bucket && input.bucket !== "all" && contentBucketFor(item.status) !== input.bucket) return false;
    if (input.format !== "all" && item.format !== input.format) return false;
    if (query && ![item.title, item.campaignName, item.channel, item.formatLabel, item.caption, item.statusLabel, item.destinationAccount ?? ""].some((value) => value.toLowerCase().includes(query))) return false;
    return true;
  });
}

export function contentPreviewHref(item: Pick<ContentItem, "campaignId" | "id">, brandId?: string): string {
  const path = `/content/${encodeURIComponent(item.campaignId)}/${encodeURIComponent(item.id)}`;
  return brandId ? `${path}?brand=${encodeURIComponent(brandId)}` : path;
}

function statusFor(command: PublishCommandView | undefined, review: ContentReviewStatusView | null | undefined, versionId?: string): ContentStatus {
  const state = publishingState(command);
  if (state) return state;
  if (versionId && review?.approval?.versionId === versionId) return "approved";
  if (versionId && review?.review?.versionId === versionId) return "in-review";
  return "draft";
}

function normalizeFormat(value: string): ContentFormat {
  const format = value.toLowerCase();
  if (format === "carousel") return "carousel";
  if (/reel|video|short/.test(format)) return "reel";
  return "image";
}

function channelLabel(value: string): ContentItem["channel"] {
  if (value.toLowerCase() === "facebook") return "Facebook";
  if (value.toLowerCase() === "linkedin") return "LinkedIn";
  return "Instagram";
}

function captionFrom(value: string) {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    for (const key of ["caption", "copy", "text", "body", "description"]) if (typeof parsed[key] === "string" && parsed[key]!.trim()) return parsed[key]!.trim();
  } catch {}
  return value.replace(/\r\n?/g, "\n").trim();
}

function summarize(value: string) {
  const compact = captionFrom(value);
  return truncateDisplayText(compact, 118);
}
