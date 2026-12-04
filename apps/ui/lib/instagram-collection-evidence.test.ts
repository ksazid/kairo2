import { describe, expect, it } from "vitest";
import type { InsightCollectionStatus } from "./data-mode";
import type { LiveMetricRow } from "./insights-live";
import { instagramCollectionEvidence } from "./instagram-collection-evidence";

const scheduledFor = "2026-12-04T10:00:00Z";
const check: InsightCollectionStatus = {
  status: "complete", id: "job", publishedPostId: "post", versionId: "v1", window: "1h",
  scheduledFor, publishedUrl: "https://www.instagram.com/p/Example/",
};
const row: LiveMetricRow = {
  publishedPostId: "post", assetId: "asset", campaignId: "campaign", versionId: "v1", channel: "instagram",
  capturedAt: "2026-12-04T15:00:00Z", collectionWindow: "1h", collectionScheduledFor: scheduledFor,
  collectionFreshness: "delayed", name: "reach", status: "available", value: 0,
};

describe("Instagram collection evidence", () => {
  it("only attributes the matching receipt, content version and scheduled window", () => {
    const [result] = instagramCollectionEvidence([check], [
      row, { ...row, name: "likes", publishedPostId: "another" },
      { ...row, name: "shares", versionId: "v2" },
      { ...row, name: "comments", collectionWindow: "24h" },
      { ...row, name: "saves", status: "unavailable", value: undefined },
    ], []);
    expect(result).toMatchObject({
      windowLabel: "1-hour check", state: "Collected", scheduledFor, capturedAt: row.capturedAt,
      freshness: "collected late", permalink: check.publishedUrl,
      metrics: [{ name: "Reach", value: 0 }, { name: "Saves", value: undefined }],
    });
  });
  it("does not invent a date or expose an unverified link when access is missing", () => {
    const [result] = instagramCollectionEvidence([{ ...check, status: "unavailable",
      permission: "required", publishedUrl: "https://example.com/post" }], [], []);
    expect(result).toMatchObject({ state: "Analytics permission required", permalink: undefined,
      capturedAt: undefined, metrics: [] });
  });
  it("shows only a recognized safe collection diagnostic", () => {
    const [valid, invalid] = instagramCollectionEvidence([
      { ...check, status: "failed", failureCode: "meta-reach-http-400-code-100-subcode-5" },
      { ...check, status: "failed", failureCode: "provider-400 includes raw details" },
    ], [], []);
    expect(valid?.failureCode).toBe("meta-reach-http-400-code-100-subcode-5");
    expect(invalid?.failureCode).toBeUndefined();
  });
});
