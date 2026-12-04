import { describe, expect, it } from "vitest";
import type { CampaignDetailView, ContentReviewStatusView, PublishCommandView } from "./api";
import { campaignHref, campaignReadiness, filterCampaigns, toCampaignItems } from "./campaigns";

const date = "2026-08-01T10:00:00Z";
const scheduledFor = "2099-12-10T09:00:00Z";
function detail(count: number, plannedAssetCount?: number): CampaignDetailView {
  return {
    campaign: { id: "c", workspaceId: "w", brandId: "b", ideaId: "i", name: "Changelog Literacy", objective: "Help readers act on evidence", status: "draft", createdAt: date, plannedAssetCount },
    assets: Array.from({ length: count }, (_, n) => ({
      asset: { id: `a${n}`, campaignId: "c", topic: `Asset ${n}`, channel: n === 0 ? "instagram" : n === 1 ? "manual" : "facebook", format: n === 0 ? "image" : "carousel", audience: "Readers", hookType: "checklist", cta: "Save the guide", currentVersion: 1, status: "draft", createdAt: date },
      versions: [{ id: `v${n}`, assetId: `a${n}`, version: 1, content: "Read the entry.", actor: "ai", createdAt: date }],
    })),
  };
}
const cmd = (n: number, status: PublishCommandView["status"], versionId = `v${n}`): PublishCommandView =>
  ({ id: `cmd-${n}-${status}`, assetId: `a${n}`, versionId, status, createdAt: date, scheduledFor });
const approval = (versionId: string): ContentReviewStatusView => ({
  review: { versionId, status: "passed" }, approval: { versionId, approvedAt: date },
});
const item = (d: CampaignDetailView, commands: PublishCommandView[] = [], reviews: Record<string, ContentReviewStatusView> = {}) => toCampaignItems([d], reviews, commands)[0]!;

describe("Campaign readiness", () => {
  it.each([1, 3, 4])("counts %i real assets without fictitious slots", count => {
    const campaign = item(detail(count));
    expect(campaign.assets).toHaveLength(count);
    expect(campaign).toMatchObject({ totalAssets: count, readyAssets: 0, status: "in-progress" });
    expect(campaignReadiness(campaign)).toBe(`0 of ${count} assets ready`);
    expect(campaign.startsAt).toBeUndefined();
    expect(campaign.endsAt).toBeUndefined();
    expect(campaign.plannedAssetCount).toBeUndefined();
  });

  it("does not invent a channel, format, start or end for an empty plan", () => {
    const campaign = item(detail(0, 3));
    expect(campaign).toMatchObject({ plannedAssetCount: 3, totalAssets: 0, readyAssets: 0, formats: [], channels: [], status: "draft" });
    expect(campaignReadiness(campaign)).toBe("No assets yet");
    expect(campaign).not.toHaveProperty("endsAt");
  });

  it("reports all phases from exact commands and never calls a mixed campaign fully published", () => {
    const campaign = item(detail(4, 4), [cmd(0, "published"), cmd(1, "failed"), cmd(2, "unknown"), cmd(3, "scheduled")], { a1: approval("v1") });
    expect(campaign).toMatchObject({ status: "partially-published", publishedAssets: 1, totalAssets: 4, plannedAssetCount: 4, startsAt: scheduledFor, endsAt: scheduledFor });
    expect(campaign.channels).toEqual(expect.arrayContaining(["Instagram", "Manual", "Facebook"]));
    expect(campaign.channels).not.toContain("LinkedIn");
    expect(campaign.assets.map(x => x.readinessLabel)).toEqual(expect.arrayContaining(["Published", "Publishing failed", "Awaiting confirmation", "Scheduled"]));
    expect(filterCampaigns([campaign], { query: "manual", status: "partially-published" })).toEqual([campaign]);
    expect(filterCampaigns([campaign], { query: "", status: "published" })).toEqual([]);
  });

  it("distinguishes a one-post campaign from an unfinished three-asset plan", () => {
    expect(item(detail(1), [cmd(0, "published")])).toMatchObject({ status: "published", publishedAssets: 1, totalAssets: 1 });
    expect(item(detail(1, 3), [cmd(0, "published")])).toMatchObject({ status: "partially-published", publishedAssets: 1, totalAssets: 1, plannedAssetCount: 3 });
    expect(item(detail(1, 1), [cmd(0, "published")]).endsAt).toBeUndefined();
    expect(item(detail(3, 3), [0,1,2].map(n => cmd(n, "published"))).status).toBe("published");
  });

  it("does not count old approvals or publish commands as current, but preserves publication history", () => {
    const d = detail(1);
    const entry = d.assets[0]!;
    entry.asset.currentVersion = 2;
    entry.versions.push({ ...entry.versions[0]!, version: 2, id: "v-new" });
    const updated = item(d, [cmd(0, "published"), cmd(0, "scheduled", "ghost")], { a0: approval("v0") });
    expect(updated).toMatchObject({ status: "partially-published", publishedAssets: 0, readyAssets: 0 });
    expect(updated.assets[0]).toMatchObject({ previouslyPublished: true, readinessLabel: "Draft" });
    expect(updated.endsAt).toBeUndefined();
  });

  it("keeps failed or uncertain commands out of a schedule and respects exact approval", () => {
    expect(item(detail(1), [cmd(0, "failed")]).status).toBe("needs-attention");
    expect(item(detail(1), [cmd(0, "unknown")]).endsAt).toBeUndefined();
    expect(item(detail(1), [cmd(0, "dispatching")]).status).toBe("publishing");
    expect(item(detail(1), [], { a0: { ...approval("v0"), approval: null } }).readyAssets).toBe(0);
    expect(item(detail(1), [], { a0: approval("v0") }).readyAssets).toBe(1);
  });

  it("builds encoded campaign detail routes", () => {
    expect(campaignHref("summer guide", "brand/one")).toBe("/campaigns/summer%20guide?brand=brand%2Fone");
  });
});
