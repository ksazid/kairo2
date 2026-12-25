import { describe, expect, it } from "vitest";
import { BrandBrainBootstrapService } from "./brand-brain-bootstrap";

const NOW = "2026-12-25T00:00:00.000Z";

function fakeRepo() {
  const brand = {
    id: "brand-1", workspaceId: "workspace-1", name: "Spa Brand",
    publicSourceUrl: "https://spa.example.mt/",
  };
  const fields: Array<Record<string, unknown>> = [];
  const sources: Array<Record<string, unknown>> = [];
  return {
    brand, fields, sources,
    getBrandForAccount: async () => brand,
    listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [...(f.sourceIds as string[])] })),
    listKnowledgeSources: async () => sources.map((s) => ({ ...s })),
    putConfirmedBrandBrainField: async (_a: string, _b: string, fieldKey: string, input: { section: string; value: string }) => {
      const field = { id: `f-${fields.length + 1}`, workspaceId: "workspace-1", brandId: "brand-1",
        section: input.section, fieldKey, value: input.value, state: "confirmed",
        sourceIds: [], version: 1, updatedAt: NOW };
      fields.splice(0, fields.length, ...fields.filter((f) => f.fieldKey !== fieldKey), field);
      return field;
    },
    recordInferredBrandBrainField: async (_a: string, _b: string, input: { section: string; fieldKey: string; value: string; sourceIds: string[]; evidenceQuote?: string; confidence?: string }) => {
      const existing = fields.find((f) => f.fieldKey === input.fieldKey);
      if (existing?.state === "confirmed") return existing;
      const field = { id: `f-${fields.length + 1}`, workspaceId: "workspace-1", brandId: "brand-1",
        section: input.section, fieldKey: input.fieldKey, value: input.value, state: "inferred",
        sourceIds: [...input.sourceIds], version: 1, updatedAt: NOW,
        ...(input.evidenceQuote ? { evidenceQuote: input.evidenceQuote } : {}) };
      fields.splice(0, fields.length, ...fields.filter((f) => f.fieldKey !== input.fieldKey), field);
      return field;
    },
    createKnowledgeSource: async (_a: string, _b: string, input: Record<string, unknown>) => {
      const source = { id: `source-${sources.length + 1}`, workspaceId: "workspace-1",
        brandId: "brand-1", status: "active", createdAt: NOW, updatedAt: NOW, ...input };
      sources.push(source);
      return source;
    },
  };
}

const reader = {
  read: async (url: string) => ({
    url, title: "Spa Brand", retrievedAt: NOW,
    excerpt: "Spa Brand is a salon and spa in Sliema, Malta. We offer facials and massage for clients. Service evidence (https://spa.example.mt/spa/japanese-head-spa): Japanese Head Spa — A relaxing scalp ritual with warm water and massage for clients. Book now.",
    extraction: {
      evidenceBlocks: [{
        title: "Japanese Head Spa",
        text: "Our team runs this ritual for clients, with warm water, massage and aromatherapy. Book now.",
        sourceUrl: "https://spa.example.mt/spa/japanese-head-spa",
        pageType: "service-detail" as const, blockType: "service-card" as const,
        position: 0, action: "book" as const,
      }],
    },
  }),
};

describe("ADR-001 bootstrap wiring", () => {
  it("flag ON: recovered unknown service persists Suggested only", async () => {
    const repo = fakeRepo();
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader as never,
      undefined, undefined, false, true,
    );
    await service.build("account-1", "brand-1", {});
    const services = repo.fields.find((f) => f.fieldKey === "identity.products-services");
    expect(services?.value).toContain("Japanese Head Spa");
    expect(services?.state).toBe("inferred");
    expect(String(services?.evidenceQuote ?? "")).toContain("Evidence-first");
    expect(repo.fields.some((f) => f.state === "confirmed"
      && String(f.value).includes("Japanese Head Spa"))).toBe(false);
  }, 20_000);

  it("flag OFF: no evidence-first receipt (parity)", async () => {
    const repo = fakeRepo();
    const service = new BrandBrainBootstrapService(
      repo as never, undefined, reader as never,
      undefined, undefined, false, false,
    );
    await service.build("account-1", "brand-1", {});
    expect(repo.fields.map((f) => String(f.evidenceQuote ?? "")).join())
      .not.toContain("Evidence-first");
  }, 20_000);
});
