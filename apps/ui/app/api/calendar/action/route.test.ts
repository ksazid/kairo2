import { beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ getContentData: vi.fn(), scheduleContentVersion: vi.fn(), changeCalendarCommand: vi.fn() }));
vi.mock("../../../../lib/api", () => api);
import { POST } from "./route";

const id = "command-1";
const future = new Date(Date.now() + 2 * 3600000).toISOString();
const original = new Date(Date.now() + 3600000).toISOString();
const scope = { brandId: "brand-1", campaignId: "campaign-1", assetId: "asset-1", expectedVersion: 4 };
const channel = { id: "account-1", channel: "instagram", accountRef: "ig-1", displayName: "Test channel", capabilities: ["publish-image"], status: "connected" };
const approved = { versionId: "version-4", destination: { accountRef: "ig-1", channel: "instagram" } };
function data(a: typeof approved | null = approved, candidate = channel) {
  return { authenticated: true, brandId: scope.brandId, details: [{ campaign: { id: scope.campaignId }, assets: [{
    asset: { id: scope.assetId, channel: "instagram", format: "image", currentVersion: 4 }, versions: [{ id: "version-4" }],
  }] }], reviews: { "asset-1": { approval: a } }, channelAccounts: [candidate] };
}
function request(action: string, extra: Record<string, unknown> = {}) {
  return new Request("http://localhost/api/calendar/action", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ ...scope, action, scheduledFor: future, ...extra }) });
}
const persisted = { id, assetId: scope.assetId, versionId:"version-4", status:"scheduled", scheduledFor:future, attemptCount:0, createdAt:original, mediaItems:[{ url:"https://private.example/internal" }] };
describe("Calendar action", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.getContentData.mockResolvedValue(data());
    api.scheduleContentVersion.mockResolvedValue(persisted);
    api.changeCalendarCommand.mockResolvedValue(persisted);
  });
  it("uses only the server-verified approved account and returns no media secrets", async () => {
    const response = await POST(request("schedule", { channelAccountId:"spoofed-account" }));
    expect(response.status).toBe(200);
    expect(api.scheduleContentVersion).toHaveBeenCalledWith(scope.brandId, scope.campaignId, scope.assetId, { channelAccountId: channel.id, contentType:"image", expectedVersion:4, scheduledFor:future });
    const output = await response.json();
    expect(output.command).not.toHaveProperty("mediaItems");
    expect(output.command.id).toBe(id);
  });
  it("rejects unapproved, stale, disconnected and incapable destinations", async () => {
    api.getContentData.mockResolvedValueOnce(data(null)).mockResolvedValueOnce(data(approved,{...channel,status:"reconnect-required"}))
      .mockResolvedValueOnce(data(approved,{...channel,capabilities:[]}));
    for (let i=0;i<3;i++) expect((await POST(request("schedule"))).status).toBe(400);
    expect((await POST(request("schedule",{expectedVersion:3}))).status).toBe(409);
    expect(api.scheduleContentVersion).not.toHaveBeenCalled();
  });
  it("does not claim success for unknown provider result, impossible dates or past slots", async () => {
    api.scheduleContentVersion.mockResolvedValueOnce({...persisted,status:"manual-required"});
    expect((await POST(request("schedule"))).status).toBe(409);
    expect((await POST(request("schedule",{scheduledFor:"2099-02-31T03:00:00Z"}))).status).toBe(400);
    expect((await POST(request("schedule",{scheduledFor:"2020-12-01T10:00:00Z"}))).status).toBe(400);
  });
  it("moves and cancels the exact command using the previously seen schedule", async () => {
    expect((await POST(request("reschedule",{commandId:id,expectedScheduledFor:original,expectedStatus:"scheduled"}))).status).toBe(200);
    expect(api.changeCalendarCommand).toHaveBeenLastCalledWith(scope.brandId,id,"reschedule",{ expectedScheduledFor:original,expectedStatus:"scheduled",scheduledFor:future });
    api.changeCalendarCommand.mockResolvedValueOnce({...persisted,status:"cancelled"});
    expect((await POST(request("cancel",{commandId:id,expectedScheduledFor:future}))).status).toBe(200);
    expect(api.changeCalendarCommand).toHaveBeenLastCalledWith(scope.brandId,id,"cancel",{expectedScheduledFor:future});
  });
});
