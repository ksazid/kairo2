import type { CampaignDetailView, ContentAssetView, ContentReviewStatusView, PublishCommandView } from "./api";
import { presentCampaignCopy } from "./ai-presentation";
import { toContentItems, type ContentItem } from "./content";
import { choosePublishCommand, publishingState } from "./publishing-state";

export type CampaignStatus = "draft" | "in-progress" | "scheduled" | "publishing" | "partially-published" | "published" | "needs-attention";
export type CampaignChannel = "Instagram" | "LinkedIn" | "Facebook" | "Manual";
export type CampaignAsset = ContentItem & {
  destination: CampaignChannel;
  readinessLabel: string;
  ready: boolean;
  scheduledAt?: string;
  previouslyPublished: boolean;
};

export type CampaignItem = {
  id: string;
  name: string;
  objective: string;
  previewObjective: string;
  status: CampaignStatus;
  statusLabel: string;
  image: string;
  formats: ContentItem["formatLabel"][];
  channels: CampaignChannel[];
  readyAssets: number;
  totalAssets: number;
  plannedAssetCount?: number;
  publishedAssets: number;
  startsAt?: string;
  endsAt?: string;
  audience: string;
  message: string;
  cta: string;
  assets: CampaignAsset[];
};

const channels: Record<ContentAssetView["channel"], CampaignChannel> = {
  instagram: "Instagram", linkedin: "LinkedIn", facebook: "Facebook", manual: "Manual",
};
const active = new Set(["scheduled", "dispatching"]);
const issue = new Set(["failed", "unknown", "manual-required"]);

export function toCampaignItems(
  details: CampaignDetailView[],
  reviews: Record<string, ContentReviewStatusView | null>,
  commands: PublishCommandView[],
  mediaPreviews: Record<string, string> = {},
  carouselPreviews: Record<string, { previewUrl: string; slideCount: number }> = {},
): CampaignItem[] {
  const commandsByAsset = new Map<string, PublishCommandView[]>();
  for (const command of commands) {
    const bucket = commandsByAsset.get(command.assetId) ?? [];
    bucket.push(command);
    commandsByAsset.set(command.assetId, bucket);
  }
  return details.map((detail) => {
    const entries = new Map(detail.assets.map((entry) => [entry.asset.id, entry]));
    const assets: CampaignAsset[] = toContentItems([detail], reviews, detail.assets.flatMap(({ asset }) => commandsByAsset.get(asset.id) ?? []), mediaPreviews, [], carouselPreviews).map((item) => {
      const entry = entries.get(item.id)!;
      const current = entry.versions.find((version) => version.version === entry.asset.currentVersion);
      const review = reviews[item.id];
      const scoped = (commandsByAsset.get(item.id) ?? []).filter((command) =>
        entry.versions.some((version) => version.id === command.versionId));
      const command = choosePublishCommand(scoped, item.id, current?.id);
      const confirmed = command?.status === "published";
      const approved = Boolean(current && (review?.approval?.versionId === current.id || (command && active.has(command.status))));
      const currentReview = current && review?.review?.versionId === current.id ? review.review : undefined;
      const scheduledAt = command && publishingState(command) === "scheduled" && Number.isFinite(Date.parse(command.scheduledFor)) ? command.scheduledFor : undefined;
      const readinessLabel = (command ? item.statusLabel : undefined)
        ?? (approved ? "Approved" : currentReview?.status === "revision-required" ? "Changes needed"
          : currentReview?.status === "passed" ? "Ready for approval" : currentReview ? "In review" : "Draft");
      return {
        ...item,
        destination: channels[entry.asset.channel],
        readinessLabel,
        ready: Boolean(confirmed || approved),
        previouslyPublished: scoped.some((candidate) => candidate.status === "published" && candidate.versionId !== current?.id),
        ...(command ? { publishCommand: command } : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
      };
    });
    const dates = assets.flatMap((asset) => asset.scheduledAt ? [asset.scheduledAt] : []).sort((a, b) => Date.parse(a) - Date.parse(b));
    const totalAssets = assets.length;
    const plannedAssetCount = detail.campaign.plannedAssetCount;
    const publishedAssets = assets.filter((asset) => asset.publishCommand?.status === "published").length;
    const fullyPublished = totalAssets > 0 && publishedAssets === totalAssets && publishedAssets >= (plannedAssetCount ?? 0);
    const status: CampaignStatus = fullyPublished ? "published"
      : publishedAssets > 0 || assets.some((asset) => asset.previouslyPublished) ? "partially-published"
      : assets.some((asset) => asset.publishCommand && issue.has(asset.publishCommand.status)) ? "needs-attention"
      : assets.some((asset) => asset.status === "dispatching" || asset.status === "pending") ? "publishing"
      : dates.length > 0 ? "scheduled" : totalAssets ? "in-progress" : "draft";
    const copy = presentCampaignCopy({
      name: detail.campaign.name, objective: detail.campaign.objective, audience: assets[0]?.audience,
      message: assets[0]?.summary ?? detail.campaign.objective, cta: assets[0]?.cta,
    });
    return {
      id: detail.campaign.id, name: copy.name, objective: copy.objective, previewObjective: copy.objective, status, statusLabel: statusLabel(status),
      image: assets[0]?.image ?? "/kairo-media-placeholder.svg",
      formats: [...new Set(assets.map((asset) => asset.formatLabel))],
      channels: [...new Set(assets.map((asset) => asset.destination))],
      readyAssets: assets.filter((asset) => asset.ready).length, totalAssets, publishedAssets,
      ...(plannedAssetCount === undefined ? {} : { plannedAssetCount }),
      ...(dates.length ? { startsAt: dates[0], endsAt: dates.at(-1) } : {}),
      audience: copy.audience, message: copy.message, cta: copy.cta, assets,
    };
  });
}

export function campaignReadiness(item: Pick<CampaignItem, "readyAssets" | "totalAssets">) {
  return item.totalAssets ? `${item.readyAssets} of ${item.totalAssets} assets ready` : "No assets yet";
}

export function filterCampaigns(items: CampaignItem[], input: { query: string; status: "all" | CampaignStatus }) {
  const query = input.query.trim().toLowerCase();
  return items.filter((item) => (input.status === "all" || item.status === input.status) &&
    (!query || [item.name, item.objective, ...item.channels, ...item.formats].some((value) => value.toLowerCase().includes(query))));
}

export function campaignHref(campaignId: string, brandId?: string) {
  const path = `/campaigns/${encodeURIComponent(campaignId)}`;
  return brandId ? `${path}?brand=${encodeURIComponent(brandId)}` : path;
}

export function statusLabel(status: CampaignStatus) {
  return ({ draft: "Draft", "in-progress": "In progress", scheduled: "Scheduled", publishing: "Publishing",
    "partially-published": "Partially published", published: "Published", "needs-attention": "Needs attention" })[status];
}
