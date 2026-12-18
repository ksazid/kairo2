import { describe, expect, it } from "vitest";
import {
  BrandDiscoveryPlanService,
  projectInitialBrandDiscoveryPlan,
  type BrandDiscoveryPlan,
  type BrandDiscoveryPlanRepository,
} from "./brand-discovery-plan";
import type { BrandIntelligenceSnapshot } from "./brand-intelligence-snapshot";

const snapshot: BrandIntelligenceSnapshot = {
  schemaVersion: "1",
  snapshotVersion: "brand-1@2026-09-01T10:00:00.000Z",
  workspaceId: "workspace-1",
  brandId: "brand-1",
  brandName: "Kairo",
  status: "ready-for-hunter",
  hunterReady: true,
  completeness: { score: 92, knownGroups: 6, totalGroups: 6 },
  readiness: { status: "ready", score: 92, brandIntelligenceScore: 90, evidenceCoverage: 84, confidence: 88, gaps: [], generationReady: true, generationGaps: [], evaluatedAt: "2026-09-01T10:00:00.000Z" },
  context: { brandName: "Kairo" },
  fields: [
    { fieldKey: "audience.primary", section: "audience", value: "Malta founders", state: "confirmed", origin: "user-confirmed", confidence: { score: 1, level: "high" }, sourceIds: [], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "identity.geography", section: "identity", value: "Malta", state: "inferred", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "content.preferred-topics", section: "content-strategy", value: "AI automation, software architecture", state: "inferred", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "content.channels", section: "content-strategy", value: "LinkedIn, YouTube", state: "inferred", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "boundaries.excluded-topics", section: "boundaries", value: "Restricted topics; unsupported claims", state: "confirmed", origin: "user-confirmed", confidence: { score: 1, level: "high" }, sourceIds: [], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
  ],
  weakFields: [], readinessGaps: [], evidenceSourceIds: ["source-1"], activeSourceIds: ["source-1"], performanceMemory: [], updatedAt: "2026-09-01T10:00:00.000Z",
};

class MemoryPlanRepository implements BrandDiscoveryPlanRepository {
  readonly versions: BrandDiscoveryPlan[] = [];
  async getLatest(_accountId: string, brandId: string) { return this.versions.filter((plan) => plan.brandId === brandId).at(-1); }
  async append(_accountId: string, plan: BrandDiscoveryPlan) { this.versions.push(structuredClone(plan)); return structuredClone(plan); }
}

describe("Brand Discovery Plan", () => {
  it("derives truthful initial topics from canonical Brand intelligence without inventing a Hunter run", () => {
    const plan = projectInitialBrandDiscoveryPlan(snapshot);
    expect(plan.workspaceId).toBe(snapshot.workspaceId);
    expect(plan.brandId).toBe(snapshot.brandId);
    expect(plan.revision).toBe(1);
    expect(plan.snapshotVersion).toBe(snapshot.snapshotVersion);
    expect(plan.planVersion).toContain(snapshot.snapshotVersion);
    expect(plan.state).toBe("initial");
    expect(plan.topics.map((topic) => topic.name)).toEqual(["AI automation", "software architecture"]);
    expect(plan.topics[0]?.audience).toBe("Malta founders");
    expect(plan.topics[0]?.entities).toContain("AI automation Malta");
    expect(plan.topics[0]?.sourceClasses).toEqual(expect.arrayContaining(["Official sources", "Industry news", "LinkedIn", "YouTube"]));
    expect(plan.excludedTopics).toEqual(["Restricted topics", "unsupported claims"]);
  });

  it("persists once for the same snapshot and advances an untouched initial plan when Brand Intelligence changes", async () => {
    const repository = new MemoryPlanRepository();
    const service = new BrandDiscoveryPlanService(repository);
    const first = await service.ensure("account-1", snapshot);
    const repeated = await service.ensure("account-1", snapshot);
    expect(repeated.planVersion).toBe(first.planVersion);
    expect(repository.versions).toHaveLength(1);

    const newer = { ...snapshot, snapshotVersion: "brand-1@2026-09-01T11:00:00.000Z", updatedAt: "2026-09-01T11:00:00.000Z" };
    const refreshed = await service.ensure("account-1", newer);
    expect(refreshed.revision).toBe(2);
    expect(refreshed.snapshotVersion).toBe(newer.snapshotVersion);
    expect(repository.versions).toHaveLength(2);
  });

  it("persists the owner-confirmed audience on inherited topics without overwriting explicit topic audiences", async () => {
    const repo = new MemoryPlanRepository();
    const service = new BrandDiscoveryPlanService(repo);
    const first = await service.ensure("owner", snapshot);
    await service.updateTopic("owner", snapshot.brandId, first.topics[0]!.id, {
      expectedRevision: first.revision, audience: "Independently chosen readers",
    });
    const newer: BrandIntelligenceSnapshot = {
      ...snapshot, snapshotVersion: "audience-confirmed",
      fields: snapshot.fields.map(field => field.fieldKey === "audience.primary" ? { ...field, value: "Product operations leads" } : field),
    };
    const refreshed = await new BrandDiscoveryPlanService(repo).ensure("owner", newer);
    expect(refreshed.topics.map(topic => [topic.audience, topic.audienceOrigin])).toEqual([
      ["Independently chosen readers", "topic"], ["Product operations leads", "brand"],
    ]);
    const subsequent = { ...newer, snapshotVersion: "source-intake-complete" };
    expect((await service.ensure("owner", subsequent)).revision).toBe(refreshed.revision);
    expect((await service.get("owner", snapshot.brandId))?.topics[1]?.audience).toBe("Product operations leads");
  });

  it("does not pass the unknown audience placeholder through as a real segment", () => {
    const unknown: BrandIntelligenceSnapshot = {
      ...snapshot, fields: snapshot.fields.map(item => item.fieldKey === "audience.primary"
        ? { ...item, value: "Primary audience to be confirmed from public source evidence", state: "inferred" } : item),
    };
    expect(projectInitialBrandDiscoveryPlan(unknown).topics[0]?.audience).toBe("Audience not yet confirmed");
  });

  it("appends customized topic and source-policy revisions and never silently overwrites them after a later Brain snapshot", async () => {
    const repository = new MemoryPlanRepository();
    const service = new BrandDiscoveryPlanService(repository);
    const first = await service.ensure("account-1", snapshot);
    const edited = await service.updateTopic("account-1", snapshot.brandId, first.topics[0]!.id, {
      expectedRevision: first.revision,
      name: "Applied agent systems",
      audience: "Software teams",
      entities: ["agent architecture", "production agents"],
      sourceClasses: ["Official sources", "GitHub", "No Hacker News"],
    });
    expect(edited.revision).toBe(2);
    expect(edited.state).toBe("customized");
    expect(edited.topics[0]).toMatchObject({
      name: "Applied agent systems",
      audience: "Software teams",
      entities: ["agent architecture", "production agents"],
      sourceClasses: ["Official sources", "GitHub", "No Hacker News"],
    });

    const newer = { ...snapshot, snapshotVersion: "brand-1@2026-09-01T12:00:00.000Z", updatedAt: "2026-09-01T12:00:00.000Z" };
    const preserved = await service.ensure("account-1", newer);
    expect(preserved.planVersion).toBe(edited.planVersion);
    expect(preserved.snapshotVersion).toBe(snapshot.snapshotVersion);
    expect(repository.versions).toHaveLength(2);
  });
});

describe("search topics junk", () => {
  it("never projects (0), NIET, nav or truncated topics/entities", () => {
    const junky: BrandIntelligenceSnapshot = {
      ...snapshot,
      fields: [
        ...snapshot.fields.filter((f) => f.fieldKey !== "content.preferred-topics"),
        { fieldKey: "content.preferred-topics", section: "content-strategy", value: "Menu (0), Seasonal menus, NIET, Home, Reviews, Chef stories and", state: "inferred", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
        { fieldKey: "identity.products-services", section: "identity", value: "Starters (0), Chicken Biryani", state: "inferred", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
      ],
    };
    const plan = projectInitialBrandDiscoveryPlan(junky);
    expect(plan.topics.map((t) => t.name)).toContain("Seasonal menus");
    expect(plan.topics.map((t) => t.name).join(" ")).not.toMatch(/Services people book|People nearby/);
    expect(JSON.stringify(plan.topics)).not.toMatch(/\(0\)|NIET|Starters/);
  });
});
