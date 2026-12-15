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
  limitations: string[];
  retrievedAt: string;
};

export function instagramRefreshNotice(result: InstagramAnalysisRefreshResult): string {
  const who = result.username ? `@${result.username}` : "Instagram";
  const base = result.status === "unchanged"
    ? `${who} analysis is already up to date.`
    : `${who} analysis refreshed. Brand DNA suggestions were updated from the new snapshot; confirmed details were kept.`;
  return `${base} Imported ${result.importedPosts} authorised posts, analysed ${result.analysedPosts} (${result.topPerformerPosts} top performers + ${result.recentPosts} recent, highest-viewed/most-liked/most-discussed ranked within the import). Nothing was published.`;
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
