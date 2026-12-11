import { describe, expect, it } from "vitest";
import type { KairoRepository } from "./index";
import type { CampaignRepository } from "./campaign-service";
import type { ReviewRepository } from "./review-service";
import type { ChannelAccount, PublishAttempt, PublishCommand, PublishedPost } from "./publishing";
import { PublishingService, type PublishingRepository } from "./publishing-service";
import type { ContentApproval } from "./review";

const approval: ContentApproval = {
  id: "approval-1",
  reviewId: "review-1",
  approverAccountId: "human-1",
  workspaceId: "ws-1",
  brandId: "brand-1",
  campaignId: "campaign-1",
  assetId: "asset-1",
  versionId: "version-2",
  version: 2,
  destination: { channel: "linkedin", accountRef: "page-1" },
  approvedAt: "2026-08-13T10:00:00Z",
};

class Repo implements PublishingRepository {
  channels = new Map<string, ChannelAccount>();
  commands = new Map<string, PublishCommand>();
  attempts = new Map<string, PublishAttempt>();
  posts = new Map<string, PublishedPost>();

  async saveChannelAccount(_: string, value: ChannelAccount) { this.channels.set(value.id, value); return value; }
  async getChannelAccount(_: string, __: string, id: string) { return this.channels.get(id) ?? null; }
  async listChannelAccounts() { return [...this.channels.values()]; }
  async saveCommand(_: string, value: PublishCommand) { this.commands.set(value.id, value); return value; }
  async getCommand(_: string, __: string, id: string) { return this.commands.get(id) ?? null; }
  async getCommandByApproval(_: string, __: string, approvalId: string) { return [...this.commands.values()].find((command) => command.approvalId === approvalId) ?? null; }
  async listCommands() { return [...this.commands.values()]; }
  async rescheduleCommand(_: string, before: PublishCommand, after: PublishCommand) {
    const current = this.commands.get(before.id);
    if (current?.scheduledFor !== before.scheduledFor || current?.status !== before.status) throw new Error("Schedule changed");
    this.commands.set(after.id, after);
    return after;
  }
  async cancelCommand(_: string, __: string, id: string) { const command = this.commands.get(id)!; const next = { ...command, status: "cancelled" as const }; this.commands.set(id, next); return next; }
  async recordDispatch(_: string, command: PublishCommand, attempt: PublishAttempt) { this.commands.set(command.id, command); this.attempts.set(attempt.id, attempt); return attempt; }
  async getLatestAttempt(_: string, __: string, id: string) { return [...this.attempts.values()].find((attempt) => attempt.commandId === id) ?? null; }
  async recordOutcome(_: string, command: PublishCommand, attempt: PublishAttempt, post?: PublishedPost) { this.commands.set(command.id, command); this.attempts.set(attempt.id, attempt); if (post) this.posts.set(post.id, post); return command; }
}

describe("PublishingService", () => {
  it("queues publish-now at one captured server timestamp, keeps retries idempotent, and records successful dispatch", async () => {
    const repo = new Repo();
    const core = { getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "ws-1", name: "Kairo", createdAt: "2026-08-13T00:00:00Z" }) } as unknown as KairoRepository;
    const campaigns = {
      getCampaign: async () => ({
        campaign: { id: "campaign-1", workspaceId: "ws-1", brandId: "brand-1", ideaId: "idea-1", researchId: "research-1", angleId: "angle-1", name: "Launch", objective: "Reach", supportingClaimIds: [], createdAt: "2026-08-13T00:00:00Z" },
        assets: [{
          asset: { id: "asset-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", channel: "linkedin", format: "post", audience: "buyers", topic: "launch", hookType: "fact", cta: "read", currentVersion: 2, createdAt: "2026-08-13T00:00:00Z" },
          versions: [{ id: "version-2", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", version: 2, content: "Hello", supportingClaimIds: [], actor: "user", action: "manual-edit", createdAt: "2026-08-13T00:00:00Z" }],
        }],
      }),
    } as unknown as CampaignRepository;
    const reviews = { getApproval: async () => approval, getApprovalForDestination: async () => approval, listApprovals: async () => [approval] } as unknown as ReviewRepository;
    const service = new PublishingService(core, campaigns, reviews, repo, () => new Date("2026-08-14T10:00:00Z"));
    const account = await service.connect("human-1", "brand-1", { channel: "linkedin", accountRef: "page-1", displayName: "Kairo", credentialRef: "vault://1", capabilities: ["publish-text"] });

    await expect(service.schedule("human-1", "brand-1", "campaign-1", "asset-1", { channelAccountId: account.id, contentType: "text", expectedVersion: 1 })).rejects.toThrow("Content Version is stale.");
    expect(repo.commands.size).toBe(0);
    const immediate = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", {
      channelAccountId: account.id,
      contentType: "text",
    });
    expect(immediate).toMatchObject({
      status: "scheduled",
      scheduledFor: "2026-08-14T10:00:00.000Z",
      createdAt: "2026-08-14T10:00:00.000Z",
    });
    const immediateDuplicate = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", {
      channelAccountId: account.id,
      contentType: "text",
    });
    expect(immediateDuplicate.id).toBe(immediate.id);

    const request = { channelAccountId: account.id, contentType: "text" as const, scheduledFor: "2026-08-14T10:00:00Z" };
    const command = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", request);
    const duplicate = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", request);
    expect(duplicate.id).toBe(command.id);
    await expect(service.schedule("human-1", "brand-1", "campaign-1", "asset-1", { ...request, scheduledFor: "2026-08-14T11:00:00Z" })).rejects.toThrow(/different publish command/i);
    expect(repo.commands.size).toBe(1);
    const moved = await service.reschedule("human-1", "brand-1", command.id, {
      scheduledFor: "2026-08-14T11:00:00Z", expectedScheduledFor: command.scheduledFor, expectedStatus: "scheduled",
    });
    expect(moved).toMatchObject({ id: command.id, approvalId: command.approvalId, scheduledFor: "2026-08-14T11:00:00.000Z" });
    await expect(service.cancel("human-1", "brand-1", command.id, command.scheduledFor)).rejects.toThrow("Schedule changed");
    const cancelled = await service.cancel("human-1", "brand-1", command.id, moved.scheduledFor);
    expect(cancelled.status).toBe("cancelled");
    await expect(service.reschedule("human-1", "brand-1", command.id, {
      scheduledFor: "2026-08-14T12:00:00Z", expectedScheduledFor: moved.scheduledFor, expectedStatus: "scheduled",
    })).rejects.toThrow("Schedule changed");
    await expect(service.reschedule("human-1", "brand-1", command.id, {
      scheduledFor: "2026-02-31T12:00:00Z", expectedScheduledFor: moved.scheduledFor, expectedStatus: "cancelled",
    })).rejects.toThrow("valid UTC");
    await service.reschedule("human-1", "brand-1", command.id, {
      scheduledFor: "2026-08-14T12:00:00Z", expectedScheduledFor: moved.scheduledFor, expectedStatus: "cancelled",
    });
    expect(repo.commands.size).toBe(1);
    const reCancelled = await service.cancel("human-1", "brand-1", command.id, "2026-08-14T12:00:00Z");
    const direct = { channelAccountId: account.id, contentType: "text" as const, expectedVersion: 2,
      publishNowFrom: { commandId: command.id, scheduledFor: reCancelled.scheduledFor, status: "cancelled" as const } };
    await expect(service.schedule("human-1", "brand-1", "campaign-1", "asset-1", { ...direct, publishNowFrom: { ...direct.publishNowFrom, commandId: "other" } })).rejects.toThrow("original publish request changed");
    const immediateMoved = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", direct);
    expect(immediateMoved).toMatchObject({ id: command.id, approvalId: command.approvalId, versionId: command.versionId,
      scheduledFor: "2026-08-14T10:00:00.000Z", status: "scheduled", attemptCount: 0 });
    await expect(service.schedule("human-1", "brand-1", "campaign-1", "asset-1", direct)).rejects.toThrow("original publish request changed");
    expect(repo.commands.size).toBe(1);
    await service.begin("human-1", "brand-1", command.id);
    const completed = await service.reconcile("human-1", "brand-1", command.id, { outcome: "published", externalPostId: "urn:li:share:1" });
    expect(completed).toMatchObject({ status: "published", attemptCount: 1 });
    expect(repo.posts.size).toBe(1);
  });

  it("locks an approved Reel media fingerprint without requiring a Carousel render approval", async () => {
    const repo = new Repo();
    const core = { getBrandForAccount: async () => ({ id: "brand-1", workspaceId: "ws-1", name: "Kairo", createdAt: "2026-08-13T00:00:00Z" }) } as unknown as KairoRepository;
    const campaigns = { getCampaign: async () => ({
      campaign: { id: "campaign-1", workspaceId: "ws-1", brandId: "brand-1", ideaId: "idea-1", researchId: "research-1", angleId: "angle-1", name: "Reel", objective: "Reach", supportingClaimIds: [], createdAt: "2026-08-13T00:00:00Z" },
      assets: [{
        asset: { id: "asset-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", channel: "instagram", format: "reel", audience: "riders", topic: "launch", hookType: "fact", cta: "watch", currentVersion: 2, createdAt: "2026-08-13T00:00:00Z" },
        versions: [{ id: "version-2", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", version: 2, content: "Watch", supportingClaimIds: [], actor: "user", action: "manual-edit", createdAt: "2026-08-13T00:00:00Z", libraryAssetRefs: [{ kind: "video", libraryAssetId: "lib-reel", previewRef: "https://cdn.example.test/reel.mp4", mimeType: "video/mp4" }] }],
      }],
    }) } as unknown as CampaignRepository;
    const reelApproval = { ...approval, destination: { channel: "instagram" as const, accountRef: "ig-1" } };
    const reviews = { getApproval: async () => reelApproval, getApprovalForDestination: async () => reelApproval, listApprovals: async () => [reelApproval] } as unknown as ReviewRepository;
    const service = new PublishingService(core, campaigns, reviews, repo, () => new Date("2026-08-14T10:00:00Z"));
    const account = await service.connect("human-1", "brand-1", { channel: "instagram", accountRef: "ig-1", displayName: "@kairo", credentialRef: "vault://ig", capabilities: ["publish-reel"] });

    const command = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", {
      channelAccountId: account.id,
      contentType: "reel",
      mediaItems: [{ kind: "video", url: "https://cdn.example.test/reel.mp4" }],
    });

    expect(command).toMatchObject({ status: "scheduled", approvedAssetVersionId: "version-2" });
    expect(command.approvedMediaFingerprint).toMatch(/^[a-f0-9]{64}$/);
  });
});
