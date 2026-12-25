import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  approveContentVersion: vi.fn(), generateContentImage: vi.fn(), getContentData: vi.fn(), reviewContentVersion: vi.fn(), saveContentVersion: vi.fn(), scheduleContentVersion: vi.fn(), selectContentLibraryAssets: vi.fn(),
}));
vi.mock("../../../../lib/api", () => api);
import { POST } from "./route";

const scope = { brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", expectedVersion: 2 };
const account = { id: "account-1", channel: "instagram", accountRef: "ig-1", displayName: "Kairo IG", capabilities: ["publish-image"], status: "connected" };
function request(action: string, extra: Record<string, unknown> = {}) {
  return new Request("http://localhost/api/content/action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...scope, ...extra }) });
}

describe("V2 content actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getContentData.mockResolvedValue({ authenticated: true, brandId: "brand-1", channelAccounts: [account], publishingActivityAvailable: true, reviews: { "asset-1": { approval: null } }, commands: [], details: [{ campaign: { id: "campaign-1" }, assets: [{ asset: { id: "asset-1", currentVersion: 2, channel: "instagram", format: "image" }, versions: [{ id: "version-2", version: 2, libraryAssetRefs: [] }] }] }] });
  });

  it("persists a new immutable content version", async () => {
    api.saveContentVersion.mockResolvedValue({ assets: [{ asset: { id: "asset-1" }, versions: [{ version: 3, id: "version-3" }] }] });
    expect((await POST(request("save", { content: "Clean caption" }))).status).toBe(200);
    expect(api.saveContentVersion).toHaveBeenCalledWith("brand-1", "campaign-1", "asset-1", { expectedVersion: 2, content: "Clean caption" });
  });

  it("runs the real readiness review", async () => {
    api.reviewContentVersion.mockResolvedValue({ status: "passed" });
    expect((await POST(request("review"))).status).toBe(200);
    expect(api.reviewContentVersion).toHaveBeenCalledWith("brand-1", "campaign-1", "asset-1", 2);
  });

  it("generates an image for the authenticated Brand and campaign asset", async () => {
    api.generateContentImage.mockResolvedValue({ mediaAssetId: "media-1", source: "generated", mimeType: "image/png", contentVersion: 3, replacedStock: true });
    const response = await POST(request("generate-image"));
    expect(response.status).toBe(200);
    expect(api.generateContentImage).toHaveBeenCalledWith("brand-1", "campaign-1", "asset-1", 2);
    const body = await response.json();
    expect(body).toMatchObject({ version: 3, message: expect.stringContaining("labelled AI image, not your photo") });
  });

  it("Loop24 Slice D: Generate AI never swaps an approved/locked version", async () => {
    const data = await api.getContentData();
    data.reviews = { [scope.assetId]: { approval: { versionId: "version-2" } } };
    expect((await POST(request("generate-image"))).status).toBe(409);
    data.reviews = { [scope.assetId]: { approval: null } };
    data.commands = [{ assetId: scope.assetId, versionId: "version-2" }];
    expect((await POST(request("generate-image"))).status).toBe(409);
    data.commands = [];
    data.reviews = { [scope.assetId]: null };
    expect((await POST(request("generate-image"))).status).toBe(503);
    expect(api.generateContentImage).not.toHaveBeenCalled();
  });

  it("detaches only image refs from the exact unlocked version; it does not call generation", async () => {
    const data = await api.getContentData();
    data.publishingActivityAvailable = true;
    data.reviews = { [scope.assetId]: { approval: null } };
    data.commands = [];
    data.details[0].assets[0].versions = [{ id: "version-2", version: 2, libraryAssetRefs: [
      { libraryAssetId: "image-to-remove", kind: "image" }, { libraryAssetId: "document-to-keep", kind: "document" },
    ] }];
    api.selectContentLibraryAssets.mockResolvedValue({ campaign: { id: scope.campaignId }, assets: [{ asset: { id: scope.assetId }, versions: [{ version: 3, id: "version-3" }] }] });
    const result = await POST(request("remove-draft-image", { libraryAssetIds: ["untrusted"] }));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ version: 3, message: expect.stringContaining("remains in the Brand media library") });
    expect(api.selectContentLibraryAssets).toHaveBeenCalledWith(scope.brandId, scope.campaignId, scope.assetId, 2, ["document-to-keep"]);
    expect(api.generateContentImage).not.toHaveBeenCalled();

    data.reviews[scope.assetId].approval = { versionId: "version-2" };
    expect((await POST(request("remove-draft-image"))).status).toBe(409);
    data.reviews[scope.assetId] = null;
    expect((await POST(request("remove-draft-image"))).status).toBe(503);
    expect(api.selectContentLibraryAssets).toHaveBeenCalledTimes(1);
  });

  it("binds approval to a server-verified connected destination", async () => {
    expect((await POST(request("approve", { channelAccountId: "account-1" }))).status).toBe(200);
    expect(api.approveContentVersion).toHaveBeenCalledWith("brand-1", "campaign-1", "asset-1", { expectedVersion: 2, destination: account });
  });

  it("rejects mismatched destinations and stale versions", async () => {
    expect((await POST(request("approve", { channelAccountId: "other" }))).status).toBe(400);
    api.getContentData.mockResolvedValueOnce({ authenticated: true, brandId: "brand-1", channelAccounts: [account], details: [{ campaign: { id: "campaign-1" }, assets: [{ asset: { id: "asset-1", currentVersion: 3, channel: "instagram" }, versions: [] }] }] });
    expect((await POST(request("approve", { channelAccountId: "account-1" }))).status).toBe(409);
    expect(api.approveContentVersion).not.toHaveBeenCalled();
  });

  it("schedules only a capable destination at a future time", async () => {
    const future = new Date(Date.now() + 3_600_000).toISOString();
    api.scheduleContentVersion.mockResolvedValue({ scheduledFor: future });
    expect((await POST(request("schedule", { channelAccountId: "account-1", scheduledFor: future }))).status).toBe(200);
    expect(api.scheduleContentVersion).toHaveBeenCalledWith("brand-1", "campaign-1", "asset-1", { channelAccountId: "account-1", contentType: "image", expectedVersion: 2, scheduledFor: future });
  });
  it("publishes now through the worker queue without a user-supplied time", async () => {
    api.scheduleContentVersion.mockResolvedValue({ status: "scheduled", scheduledFor: new Date().toISOString() });
    const response = await POST(request("publish-now", { channelAccountId: "account-1", scheduledFor: "2099-12-01T10:00:00Z" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("Queued for immediate publishing"), command: { status: "scheduled" } });
    expect(api.scheduleContentVersion).toHaveBeenCalledWith("brand-1", "campaign-1", "asset-1", { channelAccountId: "account-1", contentType: "image", expectedVersion: 2 });
  });

  it("does not queue a stale version, mismatched account, or unsupported format", async () => {
    expect((await POST(request("publish-now", { channelAccountId: "account-1", expectedVersion: 1 }))).status).toBe(409);
    expect((await POST(request("publish-now", { channelAccountId: "other" }))).status).toBe(400);
    const data = await api.getContentData();
    api.getContentData.mockResolvedValueOnce({ ...data, channelAccounts: [{ ...account, capabilities: [] }] });
    expect((await POST(request("publish-now", { channelAccountId: "account-1" }))).status).toBe(400);
    expect(api.scheduleContentVersion).not.toHaveBeenCalled();
  });

});
