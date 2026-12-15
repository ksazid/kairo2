import { describe, expect, it, vi } from "vitest";
import { enrichInstagramViewCounts, selectInstagramAnalysisMedia, INSTAGRAM_IMPORT_LIMIT } from "./instagram-media-selection";

describe("Instagram media selection", () => {
  it("ranks winners beyond recent and excludes missing metrics", () => {
    const media = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, likeCount: i }));
    media[40] = { id: "m40", likeCount: 1, viewCount: 5000 } as never;
    const selection = selectInstagramAnalysisMedia(media as never);
    expect(selection.highestViewedMediaId).toBe("m40");
    expect(selection.mostLikedMediaId).toBe("m49"); // import bound is 50
    expect(selection.analysisMedia.length).toBeLessThanOrEqual(24);
    expect(INSTAGRAM_IMPORT_LIMIT).toBe(50);
  });
  it("enriches reel views best-effort and leaves failures undefined", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("/r1/insights")) return new Response(JSON.stringify({ data: [{ name: "views", total_value: { value: 1234 } }] }), { status: 200 });
      return new Response("{}", { status: 400 });
    });
    const result = await enrichInstagramViewCounts(
      [{ id: "r1", mediaProductType: "REELS" }, { id: "r2", mediaType: "VIDEO" }, { id: "p1", mediaType: "IMAGE" }],
      { graphHost: "graph.facebook.com", graphVersion: "v24.0", accessToken: "token", fetchImpl },
    );
    expect(result[0]?.viewCount).toBe(1234);
    expect(result[1]).not.toHaveProperty("viewCount");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
