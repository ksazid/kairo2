import { describe, expect, it } from "vitest";
import { projectRuntimeFields, projectRuntimeLearnings, projectRuntimeSources, projectRuntimeTopics, type BrandBrainRuntimeData } from "./brand-brain-runtime";

const activation: BrandBrainRuntimeData = {
  brain: [
    { fieldKey: "audience.primary", section: "audience", value: "Malta founders", state: "confirmed", sourceIds: [], version: 2, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "content.preferred-topics", section: "content-strategy", value: "AI automation", state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "content.visual-direction", section: "content-strategy", value: "Clean editorial layouts with bold type", state: "confirmed", sourceIds: [], version: 3, updatedAt: "2026-09-01T10:00:00.000Z" },
  ],
  sources: [{ id: "source-1", type: "website", status: "active", title: "Kairo", sourceUrl: "https://example.com" }],
  status: "needs-enrichment",
  hunterReady: false,
  readiness: { status: "needs-enrichment", score: 33, brandIntelligenceScore: 33, evidenceCoverage: 50, confidence: 70, gaps: ["business", "offerings", "positioning", "boundaries"] },
  completeness: { score: 33, knownGroups: 2, totalGroups: 6 },
  fields: [
    { fieldKey: "audience.primary", origin: "user-confirmed", confidence: { score: 1, level: "high" }, sourceIds: [], critical: true, weak: false, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "content.preferred-topics", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], critical: true, weak: false, updatedAt: "2026-09-01T10:00:00.000Z" },
    { fieldKey: "content.visual-direction", origin: "user-confirmed", confidence: { score: 1, level: "high" }, sourceIds: [], critical: true, weak: false, updatedAt: "2026-09-01T10:00:00.000Z" },
  ],
  weakFields: ["identity.description"],
  recommendedSources: [],
  evidenceSourceCount: 1,
  updatedAt: "2026-09-01T10:00:00.000Z",
  discoveryPlan: {
    schemaVersion: "1",
    workspaceId: "workspace-1",
    brandId: "brand-1",
    revision: 1,
    planVersion: "brand-1@v1:discovery:1",
    snapshotVersion: "brand-1@v1",
    state: "initial",
    topics: [{ id: "ai-automation", name: "AI automation", priority: "High", audience: "Malta founders", entities: ["AI automation", "AI automation Malta"], sourceClasses: ["Official sources", "Industry news"] }],
    excludedTopics: [],
    updatedAt: "2026-09-01T10:00:00.000Z",
  },
  discoveryPlanCurrent: true,
  discoveryRun: null,
  schedule: null,
  intelligenceSnapshot: { snapshotVersion: "brand-1@v1", performanceMemory: [] },
};

describe("Brand Brain runtime projection", () => {
  it("binds onboarding facts, sources and persisted initial Discovery Plan without fabricating learning", () => {
    const fields = projectRuntimeFields(activation);
    expect(fields.find((field) => field.key === "audience")).toMatchObject({ value: "Malta founders", state: "confirmed", fieldKey: "audience.primary", version: 2 });
    expect(fields.find((field) => field.key === "content")).toMatchObject({ value: "AI automation", state: "suggested", evidence: ["Kairo · example.com"] });
    expect(fields.find((field) => field.key === "visual-direction")).toMatchObject({ value: "Clean editorial layouts with bold type", state: "confirmed", fieldKey: "content.visual-direction", version: 3 });
    expect(fields.find((field) => field.key === "category")).toMatchObject({ value: "Not known yet", state: "review" });
    expect(projectRuntimeTopics(activation)).toEqual([expect.objectContaining({ name: "AI automation", audience: "Malta founders" })]);
    expect(projectRuntimeSources(activation)).toEqual([expect.objectContaining({ id: "source-1", title: "Kairo", status: "active" })]);
    expect(projectRuntimeLearnings(activation)).toEqual([]);
  });

  it("shows the sector suggestion as needing review and exposes the persisted selection", () => {
    const sectorClassification = { status: "needs-confirmation" as const, candidatePackIds: ["motorcycles"], evidenceFieldKeys: ["content.pillars"], sourceIds: ["source-1"], reason: "Confirm the Brand sector." };
    expect(projectRuntimeFields({ ...activation, sectorClassification }).find((field) => field.key === "sector")).toMatchObject({ fieldKey: "identity.sector-pack-id", value: "motorcycles", state: "review" });
    const selected = { ...activation, sectorClassification: { ...sectorClassification, status: "ready" as const, sectorPackId: "motorcycles" }, brain: [...activation.brain, { fieldKey: "identity.sector-pack-id", section: "identity" as const, value: "motorcycles", state: "confirmed" as const, sourceIds: [], version: 2, updatedAt: activation.updatedAt! }] };
    expect(projectRuntimeFields(selected).find((field) => field.key === "sector")).toMatchObject({ value: "motorcycles", state: "confirmed", version: 2 });
    expect(projectRuntimeFields({ ...selected, sectorClassification: { ...sectorClassification, status: "conflicting" } }).find((field) => field.key === "sector")?.state).toBe("review");
  });
  it("does not display a Brand-wide timestamp as source freshness or expose private source links", () => {
    const rows = projectRuntimeSources({ ...activation, sources: [
      { id: "absent", type: "website", status: "active", sourceUrl: "https://example.com/" },
      { id: "private", type: "note", status: "active", sourceUrl: "https://example.com/private", hasPrivateContent: true },
      { id: "local", type: "website", status: "active", sourceUrl: "http://127.0.0.1/" },
    ] });
    expect(rows[0]).toMatchObject({ synced: "Not recorded", sourceUrl: "https://example.com/" });
    expect(rows[1]).toMatchObject({ detail: "Private Brand evidence" });
    expect(rows[1]).not.toHaveProperty("sourceUrl");
    expect(rows[2]).not.toHaveProperty("sourceUrl");
  });
});

describe("Brand Brain runtime honesty", () => {
  it("shows evidence host/path, not just the page title, and hides private URLs", () => {
    const fields = projectRuntimeFields({
      ...activation,
      sources: [
        { id: "source-1", type: "website", status: "active", title: "About us", sourceUrl: "https://www.charlesandron.com/about/" },
      ],
    });
    expect(fields.find((field) => field.key === "content")?.evidence).toEqual(["About us · charlesandron.com/about"]);
    const privateFields = projectRuntimeFields({
      ...activation,
      sources: [{ id: "source-1", type: "note", status: "active", title: "Owner note", sourceUrl: "https://example.com/private", hasPrivateContent: true }],
    });
    expect(privateFields.find((field) => field.key === "content")?.evidence).toEqual(["Owner note"]);
  });

  it("never marks placeholder values source-backed or high confidence", () => {
    const fields = projectRuntimeFields({
      ...activation,
      brain: [
        { fieldKey: "audience.primary", section: "audience", value: "People interested in what the brand offers", state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: activation.updatedAt! },
        { fieldKey: "content.preferred-topics", section: "content-strategy", value: "What the brand offers", state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: activation.updatedAt! },
        { fieldKey: "identity.description", section: "identity", value: "Not known yet", state: "confirmed", sourceIds: ["source-1"], version: 1, updatedAt: activation.updatedAt! },
      ],
      fields: [
        { fieldKey: "audience.primary", origin: "source-backed", confidence: { score: .95, level: "high" }, sourceIds: ["source-1"], critical: true, weak: false, updatedAt: activation.updatedAt! },
        { fieldKey: "content.preferred-topics", origin: "source-backed", confidence: { score: .95, level: "high" }, sourceIds: ["source-1"], critical: true, weak: false, updatedAt: activation.updatedAt! },
        { fieldKey: "identity.description", origin: "source-backed", confidence: { score: .95, level: "high" }, sourceIds: ["source-1"], critical: true, weak: false, updatedAt: activation.updatedAt! },
      ],
    });
    for (const key of ["audience", "content", "category"]) {
      expect(fields.find((field) => field.key === key)).toMatchObject({
        state: "review", origin: "unknown", confidence: "unknown", evidence: ["No evidence yet"],
      });
    }
  });

  it("downgrades source-backed/high claims with no resolvable evidence source", () => {
    const fields = projectRuntimeFields({
      ...activation,
      brain: [{ fieldKey: "audience.primary", section: "audience", value: "Malta founders", state: "inferred", sourceIds: ["missing-source"], version: 1, updatedAt: activation.updatedAt! }],
      fields: [{ fieldKey: "audience.primary", origin: "source-backed", confidence: { score: .95, level: "high" }, sourceIds: ["missing-source"], critical: true, weak: false, updatedAt: activation.updatedAt! }],
    });
    expect(fields.find((field) => field.key === "audience")).toMatchObject({ origin: "ai-inferred", confidence: "medium" });
  });
});

describe("Test 4 boundaries", () => {
  it("placeholder excluded-topics does not shadow captured claims-to-avoid", () => {
    const fields = projectRuntimeFields({
      ...activation,
      brain: [
        { fieldKey: "boundaries.excluded-topics", section: "boundaries", value: "No excluded topics identified in the public reference; confirm before Hunter activation", state: "inferred", sourceIds: [], version: 1, updatedAt: activation.updatedAt! },
        { fieldKey: "boundaries.claims-to-avoid", section: "boundaries", value: "Verify before repeating: handcrafted in the UK", state: "inferred", sourceIds: ["source-1"], version: 1, updatedAt: activation.updatedAt! },
      ],
      fields: [
        { fieldKey: "boundaries.claims-to-avoid", origin: "source-backed", confidence: { score: .85, level: "high" }, sourceIds: ["source-1"], critical: true, weak: false, updatedAt: activation.updatedAt! },
      ],
    });
    expect(fields.find((field) => field.key === "boundaries")).toMatchObject({
      fieldKey: "boundaries.claims-to-avoid",
      value: "Verify before repeating: handcrafted in the UK",
    });
  });
});
