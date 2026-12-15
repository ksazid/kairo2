import { describe, expect, it } from "vitest";
import { instagramRefreshNotice, isSocialProfileUrl } from "./instagram-refresh";

describe("instagram refresh notice", () => {
  it("reports bound, analysed cap split and no publish", () => {
    const text = instagramRefreshNotice({ status: "updated", username: "dukeman", importedPosts: 50, analysedPosts: 24, topPerformerPosts: 18, recentPosts: 10, limitations: [], retrievedAt: "2026-12-15T00:00:00Z" });
    expect(text).toContain("@dukeman analysis refreshed");
    expect(text).toContain("Imported 50 authorised posts, analysed 24");
    expect(text).toContain("Nothing was published");
  });
  it("detects public social profile links", () => {
    expect(isSocialProfileUrl("https://www.instagram.com/lush_life_living")).toBe(true);
    expect(isSocialProfileUrl("https://example.com/instagram")).toBe(false);
  });
});
