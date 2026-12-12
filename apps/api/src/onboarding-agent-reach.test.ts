import { describe, expect, it, vi } from "vitest";
import {
  AgentReachOnboardingReferenceReader,
  onboardingResearchBudgetFromEnv,
  scopedOnboardingQueries,
} from "./onboarding-agent-reach";
import type { PublicBrandReference } from "@kairo/domain/brand-brain-bootstrap";

const reference: PublicBrandReference = {
  url: "https://www.mdinaglass.com/",
  title: "Mdina Glass Malta | Blown Glass",
  excerpt: "Handmade blown glassware from Malta.",
  retrievedAt: "2026-12-12T00:00:00.000Z",
};
const inner = { read: vi.fn(async () => reference) };

describe("onboarding Agent Reach research", () => {
  it("fails closed without key, cost, or budget", () => {
    expect(onboardingResearchBudgetFromEnv({})).toBeUndefined();
    expect(onboardingResearchBudgetFromEnv({ EXA_API_KEY: "k" })).toBeUndefined();
    expect(onboardingResearchBudgetFromEnv({ EXA_API_KEY: "k", KAIRO_ONBOARDING_AGENT_REACH_SEARCH_COST_USD: "0" })).toBeUndefined();
    expect(onboardingResearchBudgetFromEnv({
      EXA_API_KEY: "k",
      KAIRO_ONBOARDING_AGENT_REACH_SEARCH_COST_USD: "0.01",
      KAIRO_ONBOARDING_AGENT_REACH_MAX_COST_USD: "0.005",
    })).toBeUndefined();
    expect(onboardingResearchBudgetFromEnv({
      EXA_API_KEY: "k",
      KAIRO_ONBOARDING_AGENT_REACH_SEARCH_COST_USD: "0.004",
    })?.maxSearches).toBe(3);
  });

  it("scopes queries to official, reviews and competitors", () => {
    const queries = scopedOnboardingQueries("Mdina Glass", "mdinaglass.com");
    expect(queries).toHaveLength(3);
    expect(queries.join(" ")).toMatch(/official products/);
    expect(queries.join(" ")).toMatch(/reviews/);
    expect(queries.join(" ")).toMatch(/competitors/);
  });

  it("adds public evidence, excludes social results, and searches once per host", async () => {
    const search = vi.fn(async () => [
      { title: "Mdina Glass vases", url: "https://www.mdinaglass.com/vases", summary: "Handmade glass vases from €25.50, each piece unique." },
      { title: "Instagram post", url: "https://www.instagram.com/mdinaglass/", summary: "Should never be scraped." },
    ]);
    const reader = new AgentReachOnboardingReferenceReader(inner, { search }, { searchCostUsd: 0.004, maxCostUsd: 0.015, maxSearches: 3 });
    const enriched = await reader.read(reference.url);
    expect(search).toHaveBeenCalledTimes(3);
    expect(enriched.excerpt).toContain("Public research evidence (Agent Reach)");
    expect(enriched.excerpt).toContain("€25.50");
    expect(enriched.excerpt).not.toContain("Should never be scraped");
    expect(enriched.links).toContain("https://www.mdinaglass.com/vases");
    await reader.read(reference.url);
    expect(search).toHaveBeenCalledTimes(3);
  });

  it("never blocks onboarding when research fails or is unconfigured", async () => {
    const failing = new AgentReachOnboardingReferenceReader(
      inner,
      { search: vi.fn(async () => { throw new Error("down"); }) },
      { searchCostUsd: 0.004, maxCostUsd: 0.015, maxSearches: 3 },
    );
    expect((await failing.read(reference.url)).excerpt).toBe(reference.excerpt);
    const unconfigured = new AgentReachOnboardingReferenceReader(inner, undefined, undefined);
    expect((await unconfigured.read(reference.url)).excerpt).toBe(reference.excerpt);
  });
});
