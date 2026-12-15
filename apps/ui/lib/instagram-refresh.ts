export interface InstagramRankedPost { id: string; caption?: string; mediaType?: string; permalink?: string; timestamp?: string; viewCount?: number; likeCount?: number; commentsCount?: number }
export interface InstagramRankingCategory { count: number; posts: InstagramRankedPost[] }
export interface InstagramRankingSummary {
  importLimit: number; importedPosts: number; analysisLimit: number; analysedPosts: number; topPerformerPosts: number;
  highestViewed: InstagramRankingCategory; mostLiked: InstagramRankingCategory; mostDiscussed: InstagramRankingCategory; recent: InstagramRankingCategory;
  viewsAvailablePosts: number; viewsMissingPosts: number;
}
export interface InstagramAnalysisSummary { username?: string; retrievedAt?: string; ranking: InstagramRankingSummary; limitations: string[] }
export type InstagramAnalysisRefreshResult = {
  status: "updated" | "unchanged";
  username?: string;
  importedPosts: number;
  analysedPosts: number;
  topPerformerPosts: number;
  recentPosts: number;
  highestViewedMediaId?: string;
  mostLikedMediaId?: string;
  mostDiscussedMediaId?: string;
  ranking?: InstagramRankingSummary;
  limitations: string[];
  retrievedAt: string;
};

export function instagramRefreshNotice(result: InstagramAnalysisRefreshResult): string {
  const who = result.username ? `@${result.username}` : "Instagram";
  const base = result.status === "unchanged"
    ? `${who} analysis is already up to date.`
    : `${who} analysis refreshed. Brand DNA suggestions were updated from the new snapshot; confirmed details were kept.`;
  const r = result.ranking;
  const counts = r
    ? `Imported ${r.importedPosts}/${r.importLimit} authorised posts, analysed ${r.analysedPosts} (cap ${r.analysisLimit}): highest-viewed ${r.highestViewed.count}, most-liked ${r.mostLiked.count}, most-discussed ${r.mostDiscussed.count}, recent ${r.recent.count}. Views available for ${r.viewsAvailablePosts}, missing for ${r.viewsMissingPosts} (excluded, never counted as zero).`
    : `Imported ${result.importedPosts} authorised posts, analysed ${result.analysedPosts} (${result.topPerformerPosts} top performers + ${result.recentPosts} recent, highest-viewed/most-liked/most-discussed ranked within the import).`;
  return `${base} ${counts} Nothing was published.`;
}

export function isSocialProfileUrl(value?: string | null): boolean {
  if (!value) return false;
  try {
    const host = new URL(value).hostname.toLowerCase();
    return /(^|\.)instagram\.com$/.test(host) || /(^|\.)facebook\.com$/.test(host) || /(^|\.)linkedin\.com$/.test(host);
  } catch { return false; }
}

export const PUBLIC_SOCIAL_REFRESH_GUIDANCE =
  "Public profile link — refresh cannot read authorised Instagram posts. Use Refresh Instagram analysis above (or Settings → Channels) for the connected account.";
