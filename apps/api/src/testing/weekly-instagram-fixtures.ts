import type { WeeklyInstagramTopicSelection } from "@kairo/domain/weekly-instagram-topics";

export const sampleBatchInput = { runId: "run", channelAccountId: "instagram", weekOf: "2026-12-14", timeZone: "Europe/Malta" };
export function sampleSelection(runId = "run"): WeeklyInstagramTopicSelection {
  return {
    runId, target: 2, state: "topics-selected", degradedSourceCount: 0,
    topics: ["service", "ride"].map(topic => ({
      opportunityId: topic, title: topic, direction: "Give riders one useful action",
      format: "carousel", brandFitReason: "Matches the practical ownership theme.",
      sources: [{ id: topic, title: "Owner guide", sourceUrl: `https://example.com/${topic}`, retrievedAt: "2026-12-07T10:00:00Z", provider: "fixture" }],
    })),
  };
}

