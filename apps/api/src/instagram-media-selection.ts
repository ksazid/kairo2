import type { InstagramRecentMedia } from "./instagram-connection";

/** Bounded authorised import: enough history to find winners, small enough for Graph API + storage. */
export const INSTAGRAM_IMPORT_LIMIT = 50;
export const INSTAGRAM_RECENT_ANALYSIS_LIMIT = 10;
export const INSTAGRAM_TOP_ANALYSIS_LIMIT = 10;
export const INSTAGRAM_ANALYSIS_LIMIT = 24;

export interface InstagramMediaSelection {
  /** Top performers first (views, then likes, then comments), then recent posts not already included. */
  analysisMedia: InstagramRecentMedia[];
  topPerformerMediaIds: string[];
  recentMediaIds: string[];
  highestViewedMediaIds: string[];
  mostLikedMediaIds: string[];
  mostDiscussedMediaIds: string[];
  analysedMediaIds: string[];
  highestViewedMediaId?: string;
  mostLikedMediaId?: string;
  mostCommentedMediaId?: string;
}

function byMetric(metric: "viewCount" | "likeCount" | "commentsCount") {
  return (a: InstagramRecentMedia, b: InstagramRecentMedia) =>
    (b[metric] ?? -1) - (a[metric] ?? -1)
    || (b.likeCount ?? -1) - (a.likeCount ?? -1)
    || (b.commentsCount ?? -1) - (a.commentsCount ?? -1)
    || String(b.timestamp ?? "").localeCompare(String(a.timestamp ?? ""));
}

function ranked(media: InstagramRecentMedia[], metric: "viewCount" | "likeCount" | "commentsCount", limit: number) {
  return media.filter((item) => item[metric] !== undefined).sort(byMetric(metric)).slice(0, limit);
}

/**
 * Analyse winners + recency, not only the newest posts.
 * Missing metrics are excluded from that ranking, never treated as zero.
 */
export function selectInstagramAnalysisMedia(media: InstagramRecentMedia[]): InstagramMediaSelection {
  const imported = media.slice(0, INSTAGRAM_IMPORT_LIMIT);
  const recent = imported.slice(0, INSTAGRAM_RECENT_ANALYSIS_LIMIT);
  const byViews = ranked(imported, "viewCount", INSTAGRAM_TOP_ANALYSIS_LIMIT);
  const byLikes = ranked(imported, "likeCount", INSTAGRAM_TOP_ANALYSIS_LIMIT);
  const byComments = ranked(imported, "commentsCount", 5);
  const top: InstagramRecentMedia[] = [];
  const seen = new Set<string>();
  for (const item of [...byViews, ...byLikes, ...byComments]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    top.push(item);
  }
  const analysisMedia = [...top];
  for (const item of recent) {
    if (analysisMedia.length >= INSTAGRAM_ANALYSIS_LIMIT) break;
    if (!seen.has(item.id)) { seen.add(item.id); analysisMedia.push(item); }
  }
  return {
    analysisMedia: analysisMedia.slice(0, INSTAGRAM_ANALYSIS_LIMIT),
    topPerformerMediaIds: top.map((item) => item.id),
    recentMediaIds: recent.map((item) => item.id),
    highestViewedMediaIds: byViews.map((item) => item.id),
    mostLikedMediaIds: byLikes.map((item) => item.id),
    mostDiscussedMediaIds: byComments.map((item) => item.id),
    analysedMediaIds: analysisMedia.slice(0, INSTAGRAM_ANALYSIS_LIMIT).map((item) => item.id),
    ...(byViews[0] ? { highestViewedMediaId: byViews[0].id } : {}),
    ...(byLikes[0] ? { mostLikedMediaId: byLikes[0].id } : {}),
    ...(byComments[0] ? { mostCommentedMediaId: byComments[0].id } : {}),
  };
}

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * Views are not a media-edge field; they come from per-media insights.
 * Best-effort and bounded to imported reels/video. Any failure leaves
 * viewCount undefined so ranking honestly falls back to likes/comments.
 */
export async function enrichInstagramViewCounts(
  media: InstagramRecentMedia[],
  input: { graphHost: string; graphVersion: string; accessToken: string; fetchImpl: FetchLike },
): Promise<InstagramRecentMedia[]> {
  const targets = media.filter((item) =>
    item.viewCount === undefined
    && /reels|video/i.test(`${item.mediaProductType ?? ""} ${item.mediaType ?? ""}`));
  if (!targets.length) return media;
  const views = new Map<string, number>();
  for (let index = 0; index < targets.length; index += 8) {
    await Promise.all(targets.slice(index, index + 8).map(async (item) => {
      try {
        const url = new URL(`https://${input.graphHost}/${input.graphVersion}/${encodeURIComponent(item.id)}/insights`);
        url.searchParams.set("metric", "views");
        const response = await input.fetchImpl(url, { headers: { authorization: `Bearer ${input.accessToken}` } });
        if (!response.ok) return;
        const body = await response.json() as { data?: Array<{ values?: Array<{ value?: unknown }>; total_value?: { value?: unknown } }> };
        const raw = body.data?.[0]?.total_value?.value ?? body.data?.[0]?.values?.[0]?.value;
        const count = typeof raw === "number" ? raw : Number(raw);
        if (Number.isSafeInteger(count) && count >= 0) views.set(item.id, count);
      } catch { /* metrics unavailable for this post; do not fabricate */ }
    }));
  }
  return media.map((item) => views.has(item.id) ? { ...item, viewCount: views.get(item.id) } : item);
}
