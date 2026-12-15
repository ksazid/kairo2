import { describe, expect, it } from "vitest";
import { MetaChannelConnectionService, type MetaInstagramImportTarget } from "./meta-channel-connection";

function media() {
  return Array.from({ length: 50 }, (_, i) => ({
    id: `m${i}`, caption: `waterfront sky moment ${i}`, mediaType: i % 3 ? "IMAGE" : "VIDEO",
    mediaProductType: i % 3 ? "FEED" : "REELS", timestamp: "2026-12-01T00:00:00Z",
    likeCount: i, commentsCount: 50 - i, ...(i % 3 === 0 ? { viewCount: i * 10 } : {}),
  }));
}
function setup(target: Partial<MetaInstagramImportTarget> = {}, fail?: Error) {
  const sources: any[] = [{ id: "old", status: "active", contentType: "application/vnd.kairo.instagram-profile+json", contentHash: "old" }];
  const full: MetaInstagramImportTarget = {
    channelAccountId: "ch1", authMethod: "facebook-login", accountRef: "111", pageRef: "222",
    username: "dukeman", credentialRef: "ref1", tokenExpiresAt: "2027-01-01T00:00:00Z",
    grantedScopes: ["instagram_basic", "instagram_manage_insights"], status: "connected", ...target,
  };
  const snapshot = async (accountRef: string) => {
    if (fail) throw fail;
    return { accountRef, username: "dukeman", recentMedia: media(), retrievedAt: "2026-12-15T00:00:00Z" };
  };
  const service = new MetaChannelConnectionService({
    brands: { async getBrandForAccount() { return { id: "brand1", workspaceId: "ws1" }; } },
    publishing: { async saveChannelAccount(_a: string, c: any) { return c; } },
    knowledge: {
      async listKnowledgeSources() { return sources; },
      async createKnowledgeSource(_a: string, _b: string, input: any) { const s = { id: `s${sources.length}`, status: "active", ...input }; sources.push(s); return s; },
      async removeKnowledgeSource(_a: string, _b: string, id: string) { const s = sources.find((x) => x.id === id); if (s) s.status = "removed"; },
    },
    repo: { async instagramImportTarget() { return full; } } as any,
    vault: { async store() {}, async resolve() { return "stored-token"; }, async revoke() {} },
    directInstagram: { authorizationUrl: () => "", async exchangeAndDiscover() { throw new Error("unused"); }, readProfileSnapshot: snapshot } as any,
    facebook: { authorizationUrl: () => "", async exchangeAndDiscover() { throw new Error("unused"); }, readProfileSnapshot: snapshot } as any,
    now: () => new Date("2026-12-15T00:00:00Z"),
  });
  return { service, sources };
}

describe("refresh Instagram analysis", () => {
  it("imports bound 50, analyses cap 24, replaces snapshot", async () => {
    const { service, sources } = setup();
    const result = await service.refreshInstagramAnalysis("alice", "brand1", "ch1");
    expect(result).toMatchObject({ status: "updated", username: "dukeman", importedPosts: 50, analysedPosts: 24 });
    expect(result.topPerformerPosts).toBeGreaterThan(0);
    expect(result.recentPosts).toBe(10);
    expect(result.highestViewedMediaId).toBeTruthy();
    expect(sources.filter((s) => s.status === "active")).toHaveLength(1);
    expect(JSON.parse(sources.at(-1).rawContent).sourceIntelligence.sampleSize).toBe(50);
  });
  it("direct instagram-login uses stored token", async () => {
    const { service } = setup({ authMethod: "instagram-login", pageRef: undefined, grantedScopes: ["instagram_business_basic", "instagram_business_manage_insights"] });
    expect((await service.refreshInstagramAnalysis("alice", "brand1", "ch1")).importedPosts).toBe(50);
  });
  it("expired and missing permissions fail honestly", async () => {
    await expect(setup({ tokenExpiresAt: "2026-01-01T00:00:00Z" }).service.refreshInstagramAnalysis("alice", "brand1", "ch1")).rejects.toThrow(/expired.*Reconnect/i);
    await expect(setup({ grantedScopes: ["instagram_basic"] }).service.refreshInstagramAnalysis("alice", "brand1", "ch1")).rejects.toThrow(/permissions are missing.*instagram_manage_insights/i);
  });
  it("provider 403 keeps previous and says reconnect", async () => {
    const { service, sources } = setup({}, new Error("Meta provider instagram-media-import failed with HTTP 403"));
    await expect(service.refreshInstagramAnalysis("alice", "brand1", "ch1")).rejects.toThrow(/rejected.*previous analysis was kept/i);
    expect(sources[0].status).toBe("active");
  });
});
