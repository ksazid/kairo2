import { describe, expect, it } from "vitest";
import { instagramRefreshNotice, isSocialProfileUrl } from "./instagram-refresh";

describe("instagram refresh notice", () => {
  it("reports bound, analysed cap split and no publish", () => {
    const text = instagramRefreshNotice({ status: "updated", username: "dukeman", importedPosts: 50, analysedPosts: 24, topPerformerPosts: 18, recentPosts: 10, limitations: [], retrievedAt: "2026-12-15T00:00:00Z" });
    expect(text).toContain("@dukeman analysis refreshed");
    expect(text).toContain("Imported 50 authorised posts, analysed 24");
    expect(text).toContain("Nothing was published");
  });
  it("reports category counts and honest missing views", () => {
    const ranking = { importLimit: 50, importedPosts: 30, analysisLimit: 24, analysedPosts: 20, topPerformerPosts: 12,
      highestViewed: { count: 4, posts: [] }, mostLiked: { count: 10, posts: [] },
      mostDiscussed: { count: 5, posts: [] }, recent: { count: 10, posts: [] },
      viewsAvailablePosts: 4, viewsMissingPosts: 26 };
    const text = instagramRefreshNotice({ status: "updated", username: "dukeman", importedPosts: 30, analysedPosts: 20, topPerformerPosts: 12, recentPosts: 10, ranking, limitations: [], retrievedAt: "2026-12-15T00:00:00Z" });
    expect(text).toContain("Imported 30/50");
    expect(text).toContain("analysed 20 (cap 24)");
    expect(text).toContain("highest-viewed 4, most-liked 10, most-discussed 5, recent 10");
    expect(text).toContain("missing for 26 (excluded, never counted as zero)");
  });
  it("detects public social profile links", () => {
    expect(isSocialProfileUrl("https://www.instagram.com/lush_life_living")).toBe(true);
    expect(isSocialProfileUrl("https://example.com/instagram")).toBe(false);
  });
});
