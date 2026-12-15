import { describe, expect, it, vi } from "vitest";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";
import { CampaignService, validateBrandDnaForGeneration } from "./campaign-service";
import { PublishingService } from "./publishing-service";
import { ReviewService } from "./review-service";

const approval = { id: "approval-1", reviewId: "review-1", approverAccountId: "human-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", versionId: "version-1", version: 1, destination: { channel: "instagram", accountRef: "ig-1" }, approvedAt: "2026-08-13T10:00:00Z" } as const;
const channel = { id: "channel-1", workspaceId: "ws-1", brandId: "brand-1", channel: "instagram", accountRef: "ig-1", displayName: "IG", credentialRef: "vault://1", capabilities: ["publish-image"], status: "connected", connectedAt: "2026-08-13T10:00:00Z" } as const;
const detail = { campaign: { id: "campaign-1", workspaceId: "ws-1", brandId: "brand-1", ideaId: null, researchId: null, angleId: null, name: "C", objective: "O", supportingClaimIds: [], status: "draft", createdAt: "2026-08-13T10:00:00Z" },
  assets: [{ asset: { id: "asset-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", channel: "instagram", format: "image", audience: "a", topic: "t", hookType: "h", cta: "c", supportingClaimIds: [], currentVersion: 1, status: "draft", createdAt: "2026-08-13T10:00:00Z" },
    versions: [{ id: "version-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", version: 1, parentVersionId: null, content: "Caption. Follow us.", supportingClaimIds: [], actor: "user", action: "manual-edit", createdAt: "2026-08-13T10:00:00Z",
      libraryAssetRefs: [{ kind: "image", libraryAssetId: "lib-1", previewRef: "https://cdn.example/approved.jpg", mimeType: "image/jpeg" }] }] }] };

function publishingRepo(command?: Record<string, unknown>) {
  const commands = new Map(command ? [[command.id as string, command]] : []);
  return { commands,
    getChannelAccount: async () => channel, listChannelAccounts: async () => [channel],
    saveChannelAccount: async (_: string, v: never) => v, saveCommand: async (_: string, v: never) => { commands.set((v as { id: string }).id, v); return v; },
    getCommand: async (_: string, __: string, id: string) => commands.get(id) ?? null,
    getCommandByApproval: async () => null, listCommands: async () => [...commands.values()],
    rescheduleCommand: async (_: string, __: never, v: never) => v, cancelCommand: async () => { throw new Error("unused"); },
    recordDispatch: async () => { throw new Error("unused"); },
    getLatestAttempt: async () => ({ id: "attempt-1", commandId: "command-1", versionId: "version-1", idempotencyKey: "k", attemptNumber: 1, status: "unknown", startedAt: "2026-08-13T10:00:00Z" }),
    recordOutcome: async (_: string, v: never) => { commands.set((v as { id: string }).id, v); return v; } };
}
const unknownCommand = { id: "command-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", versionId: "version-1", version: 1, approvalId: "approval-1", channelAccountId: "channel-1", channel: "instagram", accountRef: "ig-1", contentType: "image", mediaItems: [{ kind: "image", url: "https://cdn.example/approved.jpg" }], scheduledFor: "2026-08-13T10:00:00Z", status: "unknown", attemptCount: 1, createdAt: "2026-08-13T10:00:00Z" };
function publishingService(repo: ReturnType<typeof publishingRepo>) {
  return new PublishingService({ getBrandForAccount: async () => ({ workspaceId: "ws-1" }) } as never,
    { getCampaign: async () => detail } as never,
    { getApprovalForDestination: async () => approval, listApprovals: async () => [approval] } as never,
    repo as never, () => new Date("2026-08-14T10:00:00Z"));
}

describe("reliability leftovers", () => {
  it("resolves unknown only after a checked destination, never by retrying", async () => {
    const repo = publishingRepo({ ...unknownCommand });
    const service = publishingService(repo);
    await expect(service.resolveUnknown("human-1", "brand-1", "command-1", { outcome: "not-published" })).rejects.toThrow(/Check the destination/);
    await expect(service.retry("human-1", "brand-1", "command-1")).rejects.toThrow(/unknown outcomes require reconciliation/);
    const resolved = await service.resolveUnknown("human-1", "brand-1", "command-1", { outcome: "published", confirmedCheckedDestination: true, publishedUrl: "https://www.instagram.com/p/example/" });
    expect(resolved).toMatchObject({ status: "published", publishedUrl: "https://www.instagram.com/p/example/" });
    await expect(service.resolveUnknown("human-1", "brand-1", "command-1", { outcome: "not-published", confirmedCheckedDestination: true })).rejects.toThrow(/no longer unknown/);
  });

  it("marks checked not-published as failed for a separate explicit retry", async () => {
    const service = publishingService(publishingRepo({ ...unknownCommand }));
    const resolved = await service.resolveUnknown("human-1", "brand-1", "command-1", { outcome: "not-published", confirmedCheckedDestination: true });
    expect(resolved).toMatchObject({ status: "failed", failureReason: "user-confirmed-not-published" });
  });

  it("rejects swapped approved media at schedule time", async () => {
    const service = publishingService(publishingRepo());
    await expect(service.schedule("human-1", "brand-1", "campaign-1", "asset-1", { channelAccountId: "channel-1", contentType: "image", mediaItems: [{ kind: "image", url: "https://cdn.example/other.jpg" }] }))
      .rejects.toThrow(/does not match the approved version/);
    const ok = await service.schedule("human-1", "brand-1", "campaign-1", "asset-1", { channelAccountId: "channel-1", contentType: "image", mediaItems: [{ kind: "image", url: "https://cdn.example/approved.jpg" }] });
    expect(ok.status).toBe("scheduled");
  });

  it("preserves an approved review and does not re-call the critic", async () => {
    const review = { id: "review-1", workspaceId: "ws-1", brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", versionId: "version-1", version: 1, status: "passed", truth: { passed: true, findings: [] }, revisionCycle: 0, requestedAt: "2026-08-13T10:00:00Z" };
    const critic = { evaluate: vi.fn(async () => { throw new Error("must not be called"); }) };
    const service = new ReviewService({ getCampaign: async () => detail } as never, { getIdeaBundle: async () => null } as never,
      { getLatestReview: async () => review, listApprovals: async () => [approval], saveReview: vi.fn() } as never, critic as never);
    await expect(service.review("human-1", "brand-1", "campaign-1", "asset-1", { expectedVersion: 1, brandContextVersion: "v1", revisionCycle: 1 })).resolves.toBe(review);
    expect(critic.evaluate).not.toHaveBeenCalled();
  });

  it("distinguishes idea-ready from generation-ready and blocks empty brand context", () => {
    const field = (fieldKey: string, value: string) => ({ id: fieldKey, workspaceId: "w", brandId: "b", section: "identity", fieldKey, value, state: "confirmed", sourceIds: ["s"], version: 1, updatedAt: "2026-08-13T10:00:00Z" }) as never;
    const result = evaluateBrandDnaReadiness([
      field("identity.sector-pack-id", "generic"), field("identity.description", "A bakery"), field("identity.products-services", "Bread"),
      field("audience.primary", "Neighbours"), field("positioning.value-proposition", "Fresh daily"),
      field("content.core-topics", "Baking"), field("boundaries.excluded-topics", "None"),
    ]);
    expect(result.status).toBe("ready");
    expect(result.generationReady).toBe(false);
    expect(result.generationGaps).toEqual(expect.arrayContaining(["Voice tone", "Content pillars", "Preferred topics"]));
    expect(() => validateBrandDnaForGeneration([])).toThrow(/not ready to generate/);
  });

  it("requires confirmation and a distinct keep copy for duplicate archiving", async () => {
    const archive = vi.fn(async () => ({ keptAssetId: "a", archivedAssetIds: ["b"], skipped: [] }));
    const service = new CampaignService({ archiveDuplicateAssets: archive } as never, {} as never);
    await expect(service.keepOneDuplicate("human-1", "brand-1", { keepAssetId: "a", archiveAssetIds: ["b"] })).rejects.toThrow(/Confirm/);
    await expect(service.keepOneDuplicate("human-1", "brand-1", { keepAssetId: "a", archiveAssetIds: ["a"], confirmed: true })).rejects.toThrow(/Choose one copy/);
    await expect(service.keepOneDuplicate("human-1", "brand-1", { keepAssetId: "a", archiveAssetIds: ["b", "b"], confirmed: true })).resolves.toMatchObject({ archivedAssetIds: ["b"] });
    expect(archive).toHaveBeenCalledWith("human-1", "brand-1", "a", ["b"]);
  });

  it("archives a single draft only after owner confirmation", async () => {
    const archiveAsset = vi.fn(async () => ({ assetId: "a", status: "archived" as const }));
    const service = new CampaignService({ archiveAsset } as never, {} as never);
    await expect(service.archiveDraft("human-1", "brand-1", "a", {})).rejects.toThrow(/Confirm archiving/);
    await expect(service.archiveDraft("human-1", "brand-1", " ", { confirmed: true })).rejects.toThrow(/Choose a draft/);
    await expect(service.archiveDraft("human-1", "brand-1", "a", { confirmed: true })).resolves.toEqual({ assetId: "a", status: "archived" });
  });
});
