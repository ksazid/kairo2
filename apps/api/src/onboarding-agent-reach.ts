import type { PublicBrandReference, PublicBrandReferenceReader } from "@kairo/domain/brand-brain-bootstrap";
import { AgentReachDiscoveryProvider, type AgentReachSearchBackend } from "@kairo/worker/discovery-provider";
import { agentReachSearchBackendFromEnv } from "./agent-reach-exa-backend";

/**
 * Agent Reach scoped discovery for onboarding research.
 *
 * Official/owner sources are read first by the wrapped reader. Only then, and
 * only when the paid binding is fully configured with an explicit per-search
 * cost and budget cap, up to three scoped public-web searches add evidence
 * (official products/prices, reviews, competitors) that the deep extractor
 * turns into distinct Brand Brain fields for owner confirmation.
 *
 * Fail-closed cost rules:
 * - No EXA_API_KEY -> no searches.
 * - EXA_API_KEY without a valid positive
 *   KAIRO_ONBOARDING_AGENT_REACH_SEARCH_COST_USD -> no searches.
 * - Searches are capped at floor(maxCost / searchCost), max 3.
 * Social platforms are never searched or scraped here (no cookies, no
 * Instagram/Facebook/TikTok results); those stay owner-connected or
 * owner-pasted. Search failure never blocks onboarding.
 */
const BLOCKED_HOSTS = ["instagram.com", "facebook.com", "tiktok.com", "x.com", "twitter.com", "threads.net"];
const MAX_SEARCHES = 3;

export interface OnboardingResearchBudget { searchCostUsd: number; maxCostUsd: number; maxSearches: number }

export function onboardingResearchBudgetFromEnv(env: NodeJS.ProcessEnv = process.env): OnboardingResearchBudget | undefined {
  if (!env.EXA_API_KEY?.trim()) return undefined;
  const searchCostUsd = Number(env.KAIRO_ONBOARDING_AGENT_REACH_SEARCH_COST_USD);
  if (!Number.isFinite(searchCostUsd) || searchCostUsd <= 0) return undefined;
  const parsedCap = Number(env.KAIRO_ONBOARDING_AGENT_REACH_MAX_COST_USD ?? "0.015");
  const maxCostUsd = Number.isFinite(parsedCap) && parsedCap > 0 ? parsedCap : 0.015;
  const maxSearches = Math.min(MAX_SEARCHES, Math.floor(maxCostUsd / searchCostUsd));
  if (maxSearches < 1) return undefined;
  return { searchCostUsd, maxCostUsd, maxSearches };
}

export function scopedOnboardingQueries(brandLabel: string, hostname: string): string[] {
  const label = brandLabel.trim().slice(0, 80);
  return [
    `${label} ${hostname} official products services prices`,
    `${label} reviews customers Malta`,
    `${label} competitors alternatives`,
  ];
}

export class AgentReachOnboardingReferenceReader implements PublicBrandReferenceReader {
  private readonly enrichedHosts = new Set<string>();
  constructor(
    private readonly inner: PublicBrandReferenceReader,
    private readonly backend: AgentReachSearchBackend | undefined,
    private readonly budget: OnboardingResearchBudget | undefined,
  ) {}

  async read(url: string): Promise<PublicBrandReference> {
    const reference = await this.inner.read(url);
    if (!this.backend || !this.budget) return reference;
    let hostname: string;
    try { hostname = new URL(reference.url).hostname.replace(/^www\./, ""); } catch { return reference; }
    if (BLOCKED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))) return reference;
    if (this.enrichedHosts.has(hostname)) return reference;
    this.enrichedHosts.add(hostname);
    const brandLabel = (reference.title ?? hostname).split(/[|–—-]/)[0]?.trim() || hostname;
    const provider = new AgentReachDiscoveryProvider(this.backend);
    const sections: string[] = [];
    const links: string[] = [];
    const queries = scopedOnboardingQueries(brandLabel, hostname).slice(0, this.budget.maxSearches);
    for (const query of queries) {
      try {
        const evidence = await provider.discover({
          query,
          scope: { visibility: "global-public" },
          maxResults: 5,
          timeoutMs: 10_000,
        });
        for (const item of evidence) {
          let host = "";
          try { host = new URL(item.sourceUrl).hostname.replace(/^www\./, ""); } catch { continue; }
          if (BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) continue;
          if (item.summary?.trim()) sections.push(`${item.title}. ${item.summary.trim()}`);
          links.push(item.sourceUrl);
        }
      } catch {
        // Research is enrichment only; official-source onboarding continues.
      }
    }
    if (!sections.length) return reference;
    console.info(JSON.stringify({
      event: "onboarding_agent_reach_research",
      hostname,
      searches: queries.length,
      estimatedCostUsd: Number((queries.length * this.budget.searchCostUsd).toFixed(6)),
      evidenceItems: sections.length,
    }));
    return {
      ...reference,
      excerpt: `${reference.excerpt}\n\nPublic research evidence (Agent Reach):\n${sections.join("\n\n")}`.slice(0, 2_000_000),
      links: [...new Set([...(reference.links ?? []), ...links])].slice(0, 100),
    };
  }
}

export function withAgentReachOnboardingResearch(
  inner: PublicBrandReferenceReader,
  env: NodeJS.ProcessEnv = process.env,
): PublicBrandReferenceReader {
  return new AgentReachOnboardingReferenceReader(inner, agentReachSearchBackendFromEnv(env), onboardingResearchBudgetFromEnv(env));
}
