import { formatEditorialBrief } from "@kairo/contracts";
import { describe, expect, it } from "vitest";
import { appendContentVersion, type Campaign, type ContentAsset, type ContentVersion } from "@kairo/domain/campaign";
import type { CampaignDetail, CampaignRepository, ContentGenerationPort } from "@kairo/domain/campaign-service";
import type { Idea, ResearchDossier, Angle } from "@kairo/domain/research";
import type { ResearchRepository } from "@kairo/domain/research-service";
import type { ContentReview } from "@kairo/domain/review";
import type { BrandPresenterDto } from "@kairo/contracts/presenter";
import type { IdeaDevelopmentPort } from "./app";
import {
  SimpleCreationService,
  type SimpleCreationRequest,
  type SimpleCreationReviewPort,
  type SimpleCreationStore,
} from "./simple-creation";

const now = () => new Date("2026-09-05T12:00:00.000Z");

describe("Create with Kairo generation v1", () => {
  it("uses the persisted Opportunity Concept Mockup premise as the Drafter creative brief", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.research.seedOpportunity({
      accountId: "account-a",
      premise: [
        "Turn the Hunter signal into a practical carousel.",
        "Concept brief:",
        "Format: carousel",
        "Hook: Three costly mistakes most teams still make",
        "Visual direction: clean comparison cards",
        "CTA: Save this before your next planning session",
      ].join("\n"),
    });

    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Develop this recommendation",
      input: "This UI summary must not replace the persisted concept brief",
      contentPreference: "carousel",
      ideaId: "idea-opportunity",
    });

    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(harness.generator.seeds).toHaveLength(1);
    expect(harness.generator.seeds[0]).toContain("Creative brief:\nTurn the Hunter signal into a practical carousel.");
    expect(harness.generator.seeds[0]).toContain("Hook: Three costly mistakes most teams still make");
    expect(harness.generator.seeds[0]).toContain("Visual direction: clean comparison cards");
    expect(harness.generator.seeds[0]).not.toContain("This UI summary must not replace");
    expect(harness.store.row(created.id)?.status).toBe("ready");
  });

  it("keeps weekly work private and on Instagram even when Hunter recommends another destination", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Use the owner guide", channel: "linkedin" });
    const input = {
      requestId: "aa942ddd-1f93-4a56-a112-799a7ae471b9",
      goal: "Prepare the private weekly draft",
      contentPreference: "carousel" as const,
      ideaId: "idea-opportunity",
    };
    const first = await harness.service.start("account-a", "workspace-a", "brand-a", input, "weekly-instagram");
    expect(await harness.service.start("account-a", "workspace-a", "brand-a", input, "weekly-instagram")).toEqual(first);
    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(await harness.service.runOnce("worker-b")).toBe(false);
    expect(harness.generator.inputs).toHaveLength(1);
    expect(harness.generator.inputs[0]?.asset).toMatchObject({ channel: "instagram", format: "carousel" });
    expect(harness.store.row(first.id)?.recommendation).toMatchObject({ channel: "instagram", format: "carousel" });
  });

  it("preserves custom-idea creation through Researcher -> Strategist -> Drafter", async () => {
    const harness = createHarness({ critic: "passed" });
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Explain why reliable AI workflows need evidence",
      input: "Make it useful for software architects",
      source: "https://example.com/reference",
      contentPreference: "image",
    });

    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(harness.developedIdeas).toHaveLength(1);
    expect(harness.generator.seeds[0]).toContain("Creative brief:\nExplain why reliable AI workflows need evidence");
    expect(harness.generator.seeds[0]).toContain("Input: Make it useful for software architects");
    expect(harness.generator.seeds[0]).toContain("Source: https://example.com/reference");
    expect(harness.store.row(created.id)?.status).toBe("ready");
  });

  it("persists the selected theme, reader task, audience, evidence and CTA through Instagram draft creation", async () => {
    const harness = createHarness({ critic: "passed" });
    const theme = {
      theme: "Duke 390 Owner Lab",
      audience: "First-time 390 Duke buyers",
      useCase: "Check fit, controls and low-speed feel before choosing a first bike",
      callToAction: "Save this for your dealership visit",
    };
    const source = "https://www.ktm.com/en-gb/models/naked-bike/2026-ktm-390-duke/technical-specifications.html";
    const original = { goal: "Create useful Brand content", input: `Will the 390 Duke fit me?\n\n${formatEditorialBrief(theme)}`, contentPreference: "carousel" as const };
    await expect(harness.service.start("account-a", "workspace-a", "brand-a", original)).rejects.toThrow("public evidence link");
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", { ...original, source });

    expect(await harness.service.runOnce("worker-a")).toBe(true);
    const [draft] = harness.generator.inputs;
    expect(draft?.campaign).toMatchObject({ name: "Duke 390 Owner Lab: Will the 390 Duke fit me?", objective: theme.useCase });
    expect(draft?.asset).toMatchObject({ channel: "instagram", format: "carousel", audience: theme.audience, topic: "Will the 390 Duke fit me?", cta: theme.callToAction });
    expect(draft?.editorial).toEqual({ topic: "Will the 390 Duke fit me?", brief: theme, source });
    expect(draft?.parent.content).toBe("Draft generation pending.");
    expect(harness.store.row(created.id)?.status).toBe("ready");
  });

  it.each([
    ["passed", "passed", 92],
    ["revision-required", "revision-required", 61],
    ["runtime-failure", "unavailable", undefined],
  ] as const)("keeps generated content usable when Critic outcome is %s", async (criticMode, expectedStatus, expectedScore) => {
    const harness = createHarness({ critic: criticMode });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Concept brief:\nHook: Evidence before hype" });
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Develop",
      contentPreference: "carousel",
      ideaId: "idea-opportunity",
    });

    expect(await harness.service.runOnce("worker-a")).toBe(true);
    const row = harness.store.row(created.id)!;
    const critic = (row.recommendation?.critic ?? {}) as { status?: string; score?: number };
    expect(row.status).toBe("ready");
    expect(row.assetId).toBeTruthy();
    expect(critic.status).toBe(expectedStatus);
    if (expectedScore === undefined) expect(critic).not.toHaveProperty("score");
    else expect(critic.score).toBe(expectedScore);
    expect(harness.reviewer.calls).toHaveLength(1);
  });

  it("reuses the persisted job, campaign, seed version and intent after a provider 429 and timeout", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.generator.failures.push(Object.assign(new Error("Model provider returned 429"), { statusCode: 429 }), new DOMException("timeout", "TimeoutError"));
    const input = {
      goal: "Keep editorial purpose after temporary failure", input: "Specific audience and copy direction",
      contentPreference: "image" as const, requestId: "55d01524-6582-42de-9faa-934eb3bb0e84",
    };
    const job = await harness.service.start("account-a", "workspace-a", "brand-a", input);
    expect((await harness.service.start("account-a", "workspace-a", "brand-a", input)).id).toBe(job.id);
    await expect(harness.service.start("account-a", "workspace-a", "brand-a", { ...input, goal: "Different job" })).rejects.toThrow("different details");
    expect((await harness.service.getByRequestId("account-a", "workspace-a", "brand-a", input.requestId)).id).toBe(job.id);
    await expect(harness.service.getByRequestId("other-account", "workspace-a", "brand-a", input.requestId)).rejects.toThrow("not found");
    await harness.service.runOnce("worker-a");
    const first = harness.store.row(job.id)!;
    expect(first).toMatchObject({ status: "queued", retryAfter: "2026-09-05T12:00:15.000Z" });
    expect(first.assetId).toBeTruthy();
    await harness.service.runOnce("worker-a");
    expect(harness.store.row(job.id)).toMatchObject({ status: "queued", retryAfter: "2026-09-05T12:00:45.000Z", assetId: first.assetId });
    await harness.service.runOnce("worker-a");
    expect(harness.store.row(job.id)).toMatchObject({ status: "ready", attempt: 3, campaignId: first.campaignId, assetId: first.assetId });
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", first.campaignId!);
    expect(harness.store.rows).toHaveLength(1);
    expect(harness.developedIdeas).toHaveLength(1);
    expect(detail?.assets).toHaveLength(1);
    expect(detail?.assets[0]?.versions).toHaveLength(2);
    expect(harness.generator.seeds).toHaveLength(3);
    expect(new Set(harness.generator.seeds).size).toBe(1);
    expect(harness.generator.seeds[0]).toContain(input.input);
  });

  it.each([
    ["rate limit", () => Object.assign(new Error("Model provider returned 429"), { statusCode: 429 })],
    ["timeout", () => new DOMException("timeout", "TimeoutError")],
  ] as const)("does not automatically repeat weekly caption generation after a %s", async (_scenario, failure) => {
    const harness = createHarness({ critic: "passed" });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Use the owner guide" });
    harness.generator.failures.push(failure());
    const job = await harness.service.start("account-a", "workspace-a", "brand-a", {
      requestId: "aa942ddd-1f93-4a56-a112-799a7ae471b9",
      goal: "Prepare the private weekly draft",
      contentPreference: "carousel",
      ideaId: "idea-opportunity",
    }, "weekly-instagram");

    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(await harness.service.runOnce("worker-b")).toBe(false);
    expect(harness.generator.inputs).toHaveLength(1);
    expect(harness.store.row(job.id)).toMatchObject({
      status: "needs-attention", attempt: 1, assetId: expect.any(String),
    });
    expect(harness.store.row(job.id)?.retryAfter).toBeUndefined();
  });

  it("reuses the weekly draft for one explicit retry after a transient generation failure", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Use the owner guide" });
    harness.generator.failures.push(new DOMException("timeout", "TimeoutError"), new DOMException("timeout", "TimeoutError"));
    const job = await harness.service.start("account-a", "workspace-a", "brand-a", {
      requestId: "aa942ddd-1f93-4a56-a112-799a7ae471b9",
      goal: "Prepare the private weekly draft",
      contentPreference: "carousel",
      ideaId: "idea-opportunity",
    }, "weekly-instagram");

    await harness.service.runOnce("worker-a");
    const saved = harness.store.row(job.id)!;
    expect((await harness.service.get("account-a", "brand-a", job.id)).canRetry).toBe(true);
    await harness.service.retryWeeklyInstagram("account-a", "brand-a", job.id);
    await harness.service.runOnce("worker-b");
    expect((await harness.service.retryWeeklyInstagram("account-a", "brand-a", job.id)).canRetry).toBe(false);
    expect(await harness.service.runOnce("worker-c")).toBe(false);
    expect(harness.generator.inputs).toHaveLength(2);
    expect(harness.store.rows).toHaveLength(1);
    expect(harness.store.row(job.id)).toMatchObject({
      status: "needs-attention", attempt: 2, campaignId: saved.campaignId, assetId: saved.assetId,
    });
  });

  it.each([false, true])("does not replay a weekly provider call after an interrupted lease (explicit retry: %s)", async (weeklyRetryUsed) => {
    const harness = createHarness({ critic: "passed" });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Use the owner guide" });
    const job = await harness.service.start("account-a", "workspace-a", "brand-a", {
      requestId: "aa942ddd-1f93-4a56-a112-799a7ae471b9",
      goal: "Prepare the private weekly draft",
      contentPreference: "carousel",
      ideaId: "idea-opportunity",
    }, "weekly-instagram");
    harness.generator.failures.push(...Array.from({ length: weeklyRetryUsed ? 2 : 1 },
      () => new DOMException("timeout", "TimeoutError")));
    await harness.service.runOnce("original");
    if (weeklyRetryUsed) {
      await harness.service.retryWeeklyInstagram("account-a", "brand-a", job.id);
      await harness.service.runOnce("explicit-retry");
    }
    const saved = harness.store.row(job.id)!;
    const providerCalls = harness.generator.inputs.length;
    expect(providerCalls).toBe(weeklyRetryUsed ? 2 : 1);
    // Model the same saved job before the vanished worker recorded its outcome.
    await harness.store.advance(job.id, "interrupted", "building-campaign", { failureReason: undefined });

    expect(await harness.service.runOnce("recovery")).toBe(true);
    expect(await harness.service.runOnce("next-tick")).toBe(false);
    expect(harness.generator.inputs).toHaveLength(providerCalls);
    expect(harness.store.row(job.id)).toMatchObject({
      status: "needs-attention", assetId: saved.assetId, campaignId: saved.campaignId,
      failureReason: expect.stringContaining("interrupted"),
    });
    expect((await harness.service.get("account-a", "brand-a", job.id)).canRetry).toBe(!weeklyRetryUsed);
    if (!weeklyRetryUsed) {
      await harness.service.retryWeeklyInstagram("account-a", "brand-a", job.id);
      expect(await harness.service.runOnce("explicit-recovery")).toBe(true);
      expect(harness.generator.inputs).toHaveLength(providerCalls + 1);
      expect(harness.store.row(job.id)).toMatchObject({
        status: "ready", assetId: saved.assetId, campaignId: saved.campaignId,
      });
    }
  });

  it("does not overwrite a caption the owner edited while generation was waiting", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.generator.failures.push(new DOMException("timeout", "TimeoutError"));
    const job = await harness.service.start("account-a", "workspace-a", "brand-a", { goal: "Keep manual work", contentPreference: "image" });
    await harness.service.runOnce("worker-a");
    const seed = harness.store.row(job.id)!;
    await harness.campaigns.appendVersion("account-a", "brand-a", seed.campaignId!, seed.assetId!, 1, (asset, parent) => appendContentVersion({
      id: "owner-version", asset, parent, expectedVersion: 1, content: "My saved caption",
      actor: "user", action: "manual-edit", supportingClaimIds: [], createdAt: now().toISOString(),
    }));
    await harness.service.runOnce("worker-b");
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", seed.campaignId!);
    expect(detail?.assets[0]?.versions).toHaveLength(2);
    expect(detail?.assets[0]?.versions[1]?.content).toBe("My saved caption");
    expect(harness.generator.inputs).toHaveLength(1);
    expect(harness.store.row(job.id)?.status).toBe("ready");
  });

  it("backs off twice and stops after the third transient failure", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.generator.failures.push(...Array.from({ length: 3 }, () => Object.assign(new Error("Model provider returned 503"), { statusCode: 503 })));
    const job = await harness.service.start("account-a", "workspace-a", "brand-a", { goal: "Original work", contentPreference: "image" });
    for (let i = 0; i < 3; i++) await harness.service.runOnce("worker-a");
    expect(await harness.service.runOnce("worker-a")).toBe(false);
    expect(harness.store.row(job.id)).toMatchObject({ status: "needs-attention", attempt: 3, assetId: expect.any(String) });
  });

  it("attaches licensed photo-hero + attribution to a Hunter draft, never text-concept", async () => {
    const harness = createHarness({ critic: "passed", hunterPhoto: true });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Hunter signal premise" });
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Develop this recommendation", contentPreference: "image", ideaId: "idea-opportunity",
    });
    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(harness.hunterCalls).toEqual(["Hunter opportunity"]);
    const row = harness.store.row(created.id)!;
    expect(row.status).toBe("ready");
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", row.campaignId!);
    const versions = detail!.assets[0]!.versions;
    expect(versions.at(-1)?.libraryAssetRefs?.map((r) => r.libraryAssetId)).toEqual(["template-hunter-1"]);
    expect(versions.at(-1)?.content).toContain("Sample imagery · Photo by Jane Doe on Unsplash");
  });

  it("provider unavailable: Hunter draft falls back to polished caption, not creative brief", async () => {
    const harness = createHarness({ critic: "passed", hunterPhoto: true });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Concept brief:\nHook: Evidence before hype" });
    harness.generator.failures.push(Object.assign(new Error("Writing provider unavailable"), { providerCode: "model-unavailable" }));
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Develop", contentPreference: "image", ideaId: "idea-opportunity",
    });
    expect(await harness.service.runOnce("worker-a")).toBe(true);
    const row = harness.store.row(created.id)!;
    expect(row.status).toBe("ready");
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", row.campaignId!);
    const content = detail!.assets[0]!.versions.at(-1)!.content;
    expect(content).not.toMatch(/creative brief|concept brief/i);
    expect(content).not.toContain("Hunter opportunity");
    expect(content).toContain("Sample imagery · Photo by Jane Doe on Unsplash");
  });

  it.each([
    ["provider unavailable at researcher step", Object.assign(new Error("Model provider returned 503"), { statusCode: 503 })],
    ["insufficient relevant sources", new Error("Research has insufficient relevant evidence: 1/2")],
  ])("Hunter draft completes deterministically when development fails: %s", async (_label, failure) => {
    const harness = createHarness({ critic: "passed", hunterPhoto: true, developerFailure: failure });
    harness.research.seedOpportunityUndeveloped({ accountId: "account-a", premise: "Hunter signal premise" });
    harness.generator.failures.push(Object.assign(new Error("Writing provider unavailable"), { providerCode: "model-unavailable" }));
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Develop", contentPreference: "image", ideaId: "idea-opportunity",
    });
    expect(await harness.service.runOnce("worker-a")).toBe(true);
    const row = harness.store.row(created.id)!;
    expect(row.status).toBe("ready");
    expect(row.retryAfter).toBeUndefined();
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", row.campaignId!);
    const versions = detail!.assets[0]!.versions;
    expect(versions.at(-1)?.libraryAssetRefs?.map((r) => r.libraryAssetId)).toEqual(["template-hunter-1"]);
    const content = versions.at(-1)!.content;
    expect(content).not.toMatch(/creative brief|concept brief/i);
    expect(content).not.toContain("Hunter opportunity");
    expect(content).toContain("Sample imagery · Photo by Jane Doe on Unsplash");
  });

  it.each(["reel","video","carousel"] as const)("attaches photo-hero cover to Hunter %s draft (all formats)", async (contentPreference) => {
    const harness = createHarness({ critic: "passed", hunterPhoto: true });
    harness.research.seedOpportunity({ accountId: "account-a", premise: "Hunter signal premise" });
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "Develop", contentPreference, ideaId: "idea-opportunity",
    });
    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(harness.hunterCalls).toEqual(["Hunter opportunity"]);
    const row = harness.store.row(created.id)!;
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", row.campaignId!);
    expect(detail!.assets[0]!.versions.at(-1)?.libraryAssetRefs?.map((r) => r.libraryAssetId)).toEqual(["template-hunter-1"]);
  });

  it("does not attach stock photo to a manual user idea", async () => {
    const harness = createHarness({ critic: "passed", hunterPhoto: true });
    const created = await harness.service.start("account-a", "workspace-a", "brand-a", {
      goal: "My own idea", contentPreference: "image",
    });
    expect(await harness.service.runOnce("worker-a")).toBe(true);
    expect(harness.hunterCalls).toEqual([]);
    const row = harness.store.row(created.id)!;
    const detail = await harness.campaigns.getCampaign("account-a", "brand-a", row.campaignId!);
    expect(detail!.assets[0]!.versions.at(-1)?.content).not.toContain("Unsplash");
  });

  it("rejects an Opportunity Idea owned by another account before creating any request", async () => {
    const harness = createHarness({ critic: "passed" });
    harness.research.seedOpportunity({ accountId: "account-owner", premise: "Private concept brief" });

    await expect(harness.service.start("account-intruder", "workspace-a", "brand-a", {
      goal: "Develop",
      contentPreference: "carousel",
      ideaId: "idea-opportunity",
    })).rejects.toThrow("Idea not found");

    expect(harness.store.rows).toHaveLength(0);
    expect(harness.generator.seeds).toHaveLength(0);
    expect(harness.reviewer.calls).toHaveLength(0);
  });
});

function createHarness(options: { critic: "passed" | "revision-required" | "runtime-failure"; hunterPhoto?: boolean; developerFailure?: Error }) {
  const store = new MemoryCreationStore();
  const hunterCalls: string[] = [];
  if (options.hunterPhoto) {
    store.homeMedia = { async requireAssets(_a: string, _b: string, ids: string[]) {
      return ids.map((id) => ({ id, libraryId: "lib-1", name: "Photo hero.jpg", kind: "image" as const, mimeType: "image/jpeg", sizeBytes: 10, indexedAt: now().toISOString() }));
    } };
  }
  const research = new MemoryResearchRepository();
  const campaigns = new MemoryCampaignRepository();
  const generator = new CapturingGenerator();
  const reviewer = new StubReviewer(options.critic);
  const developedIdeas: string[] = [];
  const developer: IdeaDevelopmentPort = {
    develop: async (input) => {
      developedIdeas.push(input.idea.id);
      if (options.developerFailure) throw options.developerFailure;
      research.develop(input.accountId, input.idea.id);
    },
  };
  const service = new SimpleCreationService(
    store,
    research,
    campaigns,
    developer,
    now,
    undefined,
    generator,
    undefined,
    reviewer,
    options.hunterPhoto ? { async attach(input: { title: string }) {
      hunterCalls.push(input.title);
      return { mediaAssetIds: ["template-hunter-1"], attribution: "Photo by Jane Doe on Unsplash" };
    } } : undefined,
  );
  return { store, research, campaigns, generator, reviewer, developedIdeas, service, hunterCalls };
}

class MemoryCreationStore implements SimpleCreationStore {
  rows: SimpleCreationRequest[] = [];
  homeMedia?: SimpleCreationStore["homeMedia"];
  async create(value: SimpleCreationRequest) { const found = this.row(value.id); if (found) return found; this.rows.push(structuredClone(value)); return value; }
  async get(accountId: string, brandId: string, id: string) { return this.rows.find((row) => row.accountId === accountId && row.brandId === brandId && row.id === id) ?? null; }
  async retryWeeklyInstagram(accountId: string, brandId: string, id: string) {
    const row = await this.get(accountId, brandId, id);
    if (row?.weeklyInstagram && row.status === "needs-attention" && !row.weeklyRetryUsed) {
      Object.assign(row, { status: "queued", weeklyRetryUsed: true, retryAfter: undefined, failureReason: undefined });
    }
  }
  async claim() { const found = this.rows.find((row) => row.status !== "ready" && row.status !== "needs-attention"); return found ? { ...found, attempt: ++found.attempt } : null; }
  async advance(id: string, _workerId: string, status: SimpleCreationRequest["status"], patch: Partial<SimpleCreationRequest> = {}) {
    const index = this.rows.findIndex((row) => row.id === id);
    if (index < 0) throw new Error("Creation not found");
    this.rows[index] = { ...this.rows[index]!, ...structuredClone(patch), status, updatedAt: now().toISOString() };
  }
  async getPresenter() { return null; }
  async putPresenter(value: BrandPresenterDto) { return value; }
  row(id: string) { return this.rows.find((row) => row.id === id); }
}

type StoredBundle = {
  accountId: string;
  idea: Idea;
  research: ResearchDossier | null;
  angles: Angle[];
};

class MemoryResearchRepository implements ResearchRepository {
  private bundles = new Map<string, StoredBundle>();

  seedOpportunity(input: { accountId: string; premise: string; channel?: string }) {
    const idea: Idea = {
      id: "idea-opportunity",
      workspaceId: "workspace-a",
      brandId: "brand-a",
      title: "Hunter opportunity",
      premise: input.premise,
      source: { type: "opportunity", opportunityId: "opportunity-a" },
      status: "angles-ready",
      createdAt: now().toISOString(),
    };
    this.bundles.set(idea.id, { accountId: input.accountId, idea, research: dossier(idea),
      angles: angles(idea).map(angle => ({ ...angle, recommendedChannel: input.channel ?? angle.recommendedChannel })),
    });
  }

  seedOpportunityUndeveloped(input: { accountId: string; premise: string }) {
    const idea: Idea = {
      id: "idea-opportunity",
      workspaceId: "workspace-a",
      brandId: "brand-a",
      title: "Hunter opportunity",
      premise: input.premise,
      source: { type: "opportunity", opportunityId: "opportunity-a" },
      status: "new",
      createdAt: now().toISOString(),
    };
    this.bundles.set(idea.id, { accountId: input.accountId, idea, research: null, angles: [] });
  }

  async saveResearchDossier(accountId: string, dossier: ResearchDossier) {
    const bundle = this.bundles.get(dossier.ideaId);
    if (!bundle || bundle.accountId !== accountId) throw new Error("Idea not found");
    if (!bundle.research) bundle.research = dossier;
  }

  async saveCandidateAngles(accountId: string, angles: readonly Angle[]) {
    const bundle = this.bundles.get(angles[0]!.ideaId);
    if (!bundle || bundle.accountId !== accountId) throw new Error("Idea not found");
    if (bundle.angles.length < 2) bundle.angles = [...bundle.angles, ...angles];
  }

  develop(accountId: string, ideaId: string) {
    const bundle = this.bundles.get(ideaId);
    if (!bundle || bundle.accountId !== accountId) throw new Error("Idea not found");
    bundle.research = dossier(bundle.idea);
    bundle.angles = angles(bundle.idea);
    bundle.idea.status = "angles-ready";
  }

  async createIdea(accountId: string, idea: Idea) {
    this.bundles.set(idea.id, { accountId, idea: structuredClone(idea), research: null, angles: [] });
    return idea;
  }
  async listIdeas(accountId: string, brandId: string) {
    return [...this.bundles.values()].filter((bundle) => bundle.accountId === accountId && bundle.idea.brandId === brandId).map((bundle) => bundle.idea);
  }
  async getIdeaBundle(accountId: string, brandId: string, ideaId: string) {
    const bundle = this.bundles.get(ideaId);
    if (!bundle || bundle.accountId !== accountId || bundle.idea.brandId !== brandId) return null;
    return { idea: bundle.idea, research: bundle.research, angles: bundle.angles };
  }
  async selectAngle(accountId: string, brandId: string, ideaId: string, angleId: string) {
    const bundle = this.bundles.get(ideaId);
    if (!bundle || bundle.accountId !== accountId || bundle.idea.brandId !== brandId) throw new Error("Idea not found");
    bundle.angles = bundle.angles.map((angle) => ({ ...angle, status: angle.id === angleId ? "selected" : "candidate" }));
    return bundle.angles;
  }
  async editAngleFraming(
    accountId: string,
    brandId: string,
    ideaId: string,
    angleId: string,
    framing: string,
    expectedVersion: number,
  ) {
    const bundle = this.bundles.get(ideaId);
    if (!bundle || bundle.accountId !== accountId || bundle.idea.brandId !== brandId) throw new Error("Idea not found");
    const index = bundle.angles.findIndex((angle) => angle.id === angleId);
    if (index < 0) throw new Error("Angle not found");
    const current = bundle.angles[index]!;
    if (current.version !== expectedVersion) throw new Error("stale");
    const updated: Angle = { ...current, framing, version: current.version + 1 };
    bundle.angles[index] = updated;
    return updated;
  }
}

class MemoryCampaignRepository implements CampaignRepository {
  private entries = new Map<string, { accountId: string; detail: CampaignDetail }>();

  async saveCampaign(accountId: string, campaign: Campaign) {
    this.entries.set(campaign.id, { accountId, detail: { campaign, assets: [] } });
    return campaign;
  }
  async listCampaigns(accountId: string, brandId: string) {
    return [...this.entries.values()].filter((entry) => entry.accountId === accountId && entry.detail.campaign.brandId === brandId).map((entry) => entry.detail.campaign);
  }
  async getCampaign(accountId: string, brandId: string, campaignId: string) {
    const entry = this.entries.get(campaignId);
    return entry && entry.accountId === accountId && entry.detail.campaign.brandId === brandId ? entry.detail : null;
  }
  async saveAssetWithVersion(accountId: string, asset: ContentAsset, version: ContentVersion) {
    const entry = this.entries.get(asset.campaignId);
    if (!entry || entry.accountId !== accountId) throw new Error("Campaign not found");
    entry.detail.assets.push({ asset: { ...asset, currentVersion: version.version }, versions: [version] });
    return entry.detail;
  }
  async appendVersion(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    expectedVersion: number,
    build: (asset: ContentAsset, parent: ContentVersion) => ContentVersion,
  ) {
    const entry = this.entries.get(campaignId);
    if (!entry || entry.accountId !== accountId || entry.detail.campaign.brandId !== brandId) throw new Error("Campaign not found");
    const assetEntry = entry.detail.assets.find((candidate) => candidate.asset.id === assetId);
    if (!assetEntry) throw new Error("Asset not found");
    const parent = assetEntry.versions.at(-1)!;
    if (parent.version !== expectedVersion) throw new Error("stale");
    const next = build(assetEntry.asset, parent);
    assetEntry.versions.push(next);
    assetEntry.asset = { ...assetEntry.asset, currentVersion: next.version };
    return entry.detail;
  }
}

class CapturingGenerator implements ContentGenerationPort {
  seeds: string[] = [];
  inputs: Array<Parameters<ContentGenerationPort["generate"]>[0]> = [];
  failures: Error[] = [];
  private sequence = 0;
  async generate(input: Parameters<ContentGenerationPort["generate"]>[0]) {
    this.seeds.push(input.parent.content);
    this.inputs.push(input);
    this.sequence += 1;
    const failure = this.failures.shift();
    if (failure) throw failure;
    return appendContentVersion({
      id: `generated-${this.sequence}`,
      asset: input.asset,
      parent: input.parent,
      expectedVersion: input.parent.version,
      content: "Generated Kairo draft",
      supportingClaimIds: input.parent.supportingClaimIds,
      actor: "ai",
      action: input.action,
      createdAt: now().toISOString(),
    });
  }
}

class StubReviewer implements SimpleCreationReviewPort {
  calls: Array<{ accountId: string; brandId: string; campaignId: string; assetId: string; expectedVersion: number }> = [];
  constructor(private mode: "passed" | "revision-required" | "runtime-failure") {}
  async review(
    accountId: string,
    brandId: string,
    campaignId: string,
    assetId: string,
    input: { expectedVersion: number; brandContextVersion: string; revisionCycle: number },
  ): Promise<ContentReview> {
    this.calls.push({ accountId, brandId, campaignId, assetId, expectedVersion: input.expectedVersion });
    if (this.mode === "runtime-failure") throw new Error("critic runtime unavailable");
    const passed = this.mode === "passed";
    return {
      id: `review-${this.mode}`,
      workspaceId: "workspace-a",
      brandId,
      campaignId,
      assetId,
      versionId: "generated-1",
      version: input.expectedVersion,
      status: passed ? "passed" : "revision-required",
      truth: {
        workspaceId: "workspace-a",
        brandId,
        campaignId,
        assetId,
        versionId: "generated-1",
        version: input.expectedVersion,
        passed: true,
        findings: [],
      },
      revisionCycle: input.revisionCycle,
      requestedAt: now().toISOString(),
      completedAt: now().toISOString(),
      critic: {
        passed,
        score: passed ? 92 : 61,
        findings: passed ? [] : [{ code: "hook-quality", severity: "revision", message: "Strengthen the opening." }],
      },
    };
  }
}

function dossier(idea: Idea): ResearchDossier {
  return {
    id: `research-${idea.id}`,
    workspaceId: idea.workspaceId,
    brandId: idea.brandId,
    ideaId: idea.id,
    summary: "Research-backed direction",
    evidence: [],
    claims: [],
    unresolvedUncertainties: [],
    status: "ready",
    createdAt: now().toISOString(),
  };
}

function angles(idea: Idea): Angle[] {
  return [
    {
      id: `angle-primary-${idea.id}`,
      workspaceId: idea.workspaceId,
      brandId: idea.brandId,
      ideaId: idea.id,
      title: "Primary direction",
      framing: "Evidence-first framing",
      audience: "Software leaders",
      objective: "Teach one practical lesson",
      hookDirection: "Lead with the costly mistake",
      expectedValue: "Useful and actionable",
      effort: "medium",
      recommendedFormat: "carousel",
      recommendedChannel: "instagram",
      supportingClaimIds: [],
      status: "candidate",
      version: 1,
    },
    {
      id: `angle-secondary-${idea.id}`,
      workspaceId: idea.workspaceId,
      brandId: idea.brandId,
      ideaId: idea.id,
      title: "Secondary direction",
      framing: "Checklist framing",
      audience: "Software leaders",
      objective: "Offer a reusable checklist",
      hookDirection: "Open with a checklist",
      expectedValue: "Easy to save",
      effort: "low",
      recommendedFormat: "image",
      recommendedChannel: "instagram",
      supportingClaimIds: [],
      status: "candidate",
      version: 1,
    },
  ];
}
