import { AgentReachDiscoveryProvider, DiscoveryProviderError, SourceRoutingToolGateway } from "@kairo/worker/discovery-provider";
import {
  GitHubDiscoveryProvider,
  HackerNewsDiscoveryProvider,
  RssAtomDiscoveryProvider,
  type RssFeedDefinition,
  YouTubeDiscoveryProvider,
} from "@kairo/worker/public-discovery-adapters";
import { createSourceIntelligenceRouter } from "./source-intelligence";
import { RetryingDiscoverySourceProvider } from "@kairo/worker/retrying-discovery-provider";
import { DEFAULT_SOURCE_REGISTRY } from "@kairo/domain/source-registry";
import { agentReachSearchBackendFromEnv } from "./agent-reach-exa-backend";

/**
 * Runtime discovery wiring for Home recommendations.
 *
 * Agent Reach is available only when its approved server-side Exa binding is configured. Public
 * providers are independently routed; they are never presented as Agent Reach evidence.
 */
export function createHunterToolGateway(env: NodeJS.ProcessEnv = process.env) {
  const hackerNews = new RetryingDiscoverySourceProvider(new HackerNewsDiscoveryProvider());
  const bluesky = new UnavailableDiscoverySourceProvider("Bluesky search requires authenticated runtime support and is disabled.");
  const github = new RetryingDiscoverySourceProvider(new GitHubDiscoveryProvider());
  const feeds = hunterRssFeeds(env);
  const rss = new RetryingDiscoverySourceProvider(new RssAtomDiscoveryProvider({ feeds, maxFeedsPerRequest: 6 }));
  const youtubeKey = env.YOUTUBE_API_KEY?.trim();
  const youtube = youtubeKey ? new RetryingDiscoverySourceProvider(new YouTubeDiscoveryProvider({ apiKey: youtubeKey })) : undefined;
  const agentReachBackend = agentReachSearchBackendFromEnv(env);
  const agentReach = agentReachBackend
    ? new RetryingDiscoverySourceProvider(new AgentReachDiscoveryProvider(agentReachBackend))
    : new UnavailableDiscoverySourceProvider("Agent Reach is not configured");

  return new SourceRoutingToolGateway(agentReach, {
    "agent-reach": agentReach,
    "hacker-news": hackerNews,
    bluesky,
    github,
    rss,
    ...(youtube ? { youtube } : {}),
  }, createSourceIntelligenceRouter());
}

export function configuredHunterSourceRegistry(env: NodeJS.ProcessEnv = process.env) {
  const hasYouTube = Boolean(env.YOUTUBE_API_KEY?.trim());
  const hasRssFeeds = hunterRssFeeds(env).length > 0;
  const hasAgentReach = Boolean(env.EXA_API_KEY?.trim());
  return DEFAULT_SOURCE_REGISTRY.map((source) => ({
    ...source,
    enabled: source.enabled
      && (source.key !== "agent-reach" || hasAgentReach)
      && (source.key !== "youtube" || hasYouTube)
      && (source.key !== "rss" || hasRssFeeds),
  }));
}

class UnavailableDiscoverySourceProvider {
  constructor(private readonly message: string) {}
  async discover(): Promise<never> {
    throw new DiscoveryProviderError(this.message);
  }
}

function rssFeedsFromEnv(value: string | undefined): RssFeedDefinition[] {
  if (!value?.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item, index) => {
      if (!item || typeof item !== "object") return [];
      const value = item as Record<string, unknown>;
      if (typeof value.url !== "string" || !/^https?:\/\//i.test(value.url)) return [];
      return [{ key: typeof value.key === "string" && value.key.trim() ? value.key.trim() : `feed-${index + 1}`, url: value.url,
        tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === "string" && Boolean(tag.trim())) : [],
        ...(typeof value.publisher === "string" && value.publisher.trim() ? { publisher: value.publisher.trim() } : {}) }];
    });
  } catch { return []; }
}

/**
 * Malta/sector RSS pool (OSS Hunter). Public feeds are an invitation
 * to subscribe, not a republication licence: Hunter keeps only
 * headline + link + a <=280-char excerpt for internal ranking and
 * original idea generation, always attributed to the publisher, and
 * never republishes article bodies or images. Feed failures are
 * isolated per-feed. Disable with KAIRO_HUNTER_RSS_POOL=off; extra
 * feeds via KAIRO_HUNTER_RSS_FEEDS_JSON.
 */
export const MALTA_RSS_POOL: RssFeedDefinition[] = [
  { key: "times-of-malta", url: "https://rss.timesofmalta.com/", publisher: "Times of Malta",
    tags: ["malta", "gozo", "business", "sport", "property", "health", "education", "tourism", "banking", "finance"] },
  { key: "malta-independent", url: "https://www.independent.com.mt/newsfeed", publisher: "The Malta Independent",
    tags: ["malta", "gozo", "business", "sport", "property", "health", "education", "tourism", "banking", "finance"] },
  { key: "lovin-malta", url: "https://lovinmalta.com/feed/", publisher: "Lovin Malta",
    tags: ["malta", "gozo", "food", "restaurant", "lifestyle", "fashion", "retail", "sport", "entertainment"] },
  { key: "newsbook", url: "https://newsbook.com.mt/en/feed/", publisher: "Newsbook",
    tags: ["malta", "gozo", "business", "health", "education", "sport", "energy", "transport"] },
  { key: "maltatoday", url: "https://www.maltatoday.com.mt/rss", publisher: "MaltaToday",
    tags: ["malta", "gozo", "business", "property", "banking", "finance", "health", "education"] },
  { key: "malta-housing-authority", url: "https://housingauthority.gov.mt/tag/releases/feed/", publisher: "Housing Authority Malta",
    tags: ["malta", "housing", "property", "real", "estate", "construction"] },
];

export function hunterRssFeeds(env: NodeJS.ProcessEnv = process.env): RssFeedDefinition[] {
  const pool = env.KAIRO_HUNTER_RSS_POOL?.trim().toLowerCase() === "off" ? [] : MALTA_RSS_POOL;
  const extra = rssFeedsFromEnv(env.KAIRO_HUNTER_RSS_FEEDS_JSON);
  const seen = new Set<string>();
  return [...pool, ...extra].filter((feed) => {
    if (seen.has(feed.url)) return false;
    seen.add(feed.url);
    return true;
  });
}
