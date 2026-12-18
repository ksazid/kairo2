import { describe, expect, it } from "vitest";
import { configuredHunterSourceRegistry, createHunterToolGateway, hunterRssFeeds, MALTA_RSS_POOL } from "./hunter-tool-gateway";

describe("configured Hunter source registry", () => {
  it("does not plan providers whose runtime prerequisites are absent", () => {
    const registry = configuredHunterSourceRegistry({});
    expect(registry.find((source) => source.key === "youtube")?.enabled).toBe(false);
    expect(registry.find((source) => source.key === "rss")?.enabled).toBe(true); // Malta RSS pool is on by default
    expect(registry.find((source) => source.key === "agent-reach")?.enabled).toBe(false);
    expect(registry.find((source) => source.key === "bluesky")).toMatchObject({ enabled: false, requiresCredential: true });
    expect(registry.find((source) => source.key === "github")?.enabled).toBe(true);
  });

  it("enables credential and feed backed sources when configured", () => {
    const registry = configuredHunterSourceRegistry({
      YOUTUBE_API_KEY: "key",
      EXA_API_KEY: "key",
      KAIRO_HUNTER_RSS_FEEDS_JSON: JSON.stringify([{ key: "news", url: "https://example.com/feed.xml", tags: ["technology"] }]),
    });
    expect(registry.find((source) => source.key === "youtube")?.enabled).toBe(true);
    expect(registry.find((source) => source.key === "rss")?.enabled).toBe(true);
    expect(registry.find((source) => source.key === "agent-reach")?.enabled).toBe(true);
  });

  it("keeps Bluesky unavailable until authenticated search is implemented", async () => {
    const gateway = createHunterToolGateway({});
    await expect(gateway.invoke({
      capability: "public-content-search", scope: { visibility: "brand-private", workspaceId: "workspace", brandId: "brand" }, timeoutMs: 1_000,
      input: { source: "bluesky", query: "restaurant Malta", maxResults: 2 },
    })).rejects.toThrow("Bluesky search requires authenticated runtime support");
  });

  it("does not disguise public providers as Agent Reach when its binding is absent", async () => {
    const gateway = createHunterToolGateway({});
    await expect(gateway.invoke({
      capability: "public-content-search", scope: { visibility: "brand-private", workspaceId: "workspace", brandId: "brand" }, timeoutMs: 1_000,
      input: { source: "agent-reach", query: "notion", maxResults: 2 },
    })).rejects.toThrow("Agent Reach is not configured");
  });
});

describe("Malta RSS pool", () => {
  it("is on by default, deduplicates env extras, and can be disabled", () => {
    expect(hunterRssFeeds({}).length).toBe(MALTA_RSS_POOL.length);
    expect(hunterRssFeeds({ KAIRO_HUNTER_RSS_POOL: "off" })).toEqual([]);
    const withExtra = hunterRssFeeds({
      KAIRO_HUNTER_RSS_FEEDS_JSON: JSON.stringify([
        { key: "dup", url: MALTA_RSS_POOL[0]!.url, tags: ["malta"] },
        { key: "extra", url: "https://example.com/feed.xml", tags: ["malta"] },
      ]),
    });
    expect(withExtra.length).toBe(MALTA_RSS_POOL.length + 1);
    expect(configuredHunterSourceRegistry({ KAIRO_HUNTER_RSS_POOL: "off" })
      .find((source) => source.key === "rss")?.enabled).toBe(false);
  });
});
