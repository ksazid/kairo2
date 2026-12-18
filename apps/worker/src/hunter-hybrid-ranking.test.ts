import { describe, expect, it } from "vitest";
import type { DiscoveryEvidence } from "@kairo/agent-contracts";
import { bm25Scores, rankEvidenceHybrid } from "./hunter-hybrid-ranking";

function evidence(id: string, title: string, summary: string): DiscoveryEvidence {
  return {
    title, summary, sourceUrl: `https://example.com/${id}`, platform: "rss",
    retrievedAt: "2026-12-18T00:00:00.000Z", provider: "rss", providerVersion: "rss-atom-v2",
  };
}

describe("BM25 + Model2Vec hybrid ranking", () => {
  it("BM25 rewards repeated query terms and ignores stopwords", () => {
    const scores = bm25Scores("Malta hotel rooms for guests", [
      "Malta hotel rooms for guests in Malta hotels",
      "Malta weather forecast for the weekend",
      "Football results and league table",
    ]);
    expect(scores[0]).toBeGreaterThan(scores[1] ?? 0);
    expect(scores[1]).toBeGreaterThan(scores[2] ?? 0);
  });

  it("hybrid ranks sector+offer evidence above unrelated Malta news", () => {
    const ranked = rankEvidenceHybrid("Hotels Malta hotel rooms guests stays", [
      evidence("weather", "Malta weather warning issued", "Rain expected across Malta this weekend."),
      evidence("hotel", "Malta hotels report strong room bookings", "Hotel guests and room stays rose across Malta."),
      evidence("football", "Malta football league results", "Goals and points from the Malta league."),
    ]);
    expect(ranked[0]?.item.sourceUrl).toBe("https://example.com/hotel");
    expect(ranked[0]?.bm25).toBeGreaterThan(0);
    expect(ranked[0]?.score).toBeGreaterThan(ranked[2]?.score ?? 0);
  });

  it("is deterministic on ties", () => {
    const items = [evidence("b", "Same title", "Same summary"), evidence("a", "Same title", "Same summary")];
    expect(rankEvidenceHybrid("unrelated query terms", items).map((entry) => entry.item.sourceUrl))
      .toEqual(["https://example.com/a", "https://example.com/b"]);
  });
});
