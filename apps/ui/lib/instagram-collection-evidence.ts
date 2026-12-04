import type { ContentItem } from "./content";
import type { InsightCollectionStatus } from "./data-mode";
import type { LiveMetricRow } from "./insights-live";

const windows: Record<string, string> = { "1h": "1-hour check", "24h": "24-hour check", "7d": "7-day check" };
const metricNames: Record<LiveMetricRow["name"], string> = {
  reach: "Reach", impressions: "Impressions", reactions: "Reactions", likes: "Likes",
  comments: "Comments", shares: "Shares", saves: "Saves", clicks: "Clicks", videoViews: "Views",
};

function instagramLink(value?: string) {
  return value && /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[a-z\d_-]+\/?$/i.test(value) ? value : undefined;
}

export function instagramCollectionEvidence(
  jobs: readonly InsightCollectionStatus[],
  metrics: readonly LiveMetricRow[],
  items: readonly ContentItem[],
) {
  const itemById = new Map(items.map(item => [item.id, item]));
  return jobs.filter(job => job.id && job.publishedPostId).slice(0, 12).map(job => {
    const currentItem = job.assetId ? itemById.get(job.assetId) : undefined;
    const matchesVersion = Boolean(currentItem?.versionId && currentItem.versionId === job.versionId);
    const delivered = metrics.filter(row =>
      row.publishedPostId === job.publishedPostId && row.versionId === job.versionId &&
      row.collectionWindow === job.window && Date.parse(row.collectionScheduledFor ?? "") === Date.parse(job.scheduledFor ?? "") &&
      Number.isFinite(Date.parse(row.capturedAt)),
    ).sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt));
    const capturedAt = delivered[0]?.capturedAt;
    const snapshot = delivered.filter(row => row.capturedAt === capturedAt);
    const state = job.status === "complete" ? (snapshot.some(row => row.status === "available") ? "Collected" : "No metrics returned")
      : job.status === "running" ? "Collecting"
      : job.newerAnalyticsAccess && job.unavailableReason === "permission-required" ? "Access renewed · awaiting retry"
      : job.status === "queued" ? "Queued"
      : job.permission === "required" ? "Analytics permission required"
      : job.status === "failed" ? "Collection failed" : "Unavailable";
    return {
      id: job.id!,
      title: matchesVersion ? currentItem!.title : "Published Instagram post",
      permalink: instagramLink(job.publishedUrl),
      windowLabel: windows[job.window ?? ""] ?? "Collection window not recorded",
      state,
      retryEligible: job.retryEligible === true,
      failureCode: job.status === "failed" && job.failureCode &&
        /^(?:attempt-limit|provider-[1-5][0-9]{2}|meta-(?:reach|impressions|shares|saved|views|plays|engagement)-http-[1-5][0-9]{2}(?:-code-[0-9]{1,9})?(?:-subcode-[0-9]{1,9})?)$/.test(job.failureCode)
        ? job.failureCode : undefined,
      scheduledFor: job.scheduledFor,
      capturedAt,
      freshness: capturedAt && snapshot.some(row => row.collectionFreshness === "delayed") ? "collected late" : undefined,
      metrics: snapshot.map(row => ({
        name: metricNames[row.name] ?? "Metric",
        value: row.status === "available" && typeof row.value === "number" && Number.isFinite(row.value) && row.value >= 0
          ? row.value : undefined,
      })),
    };
  });
}
