import { describe, expect, it } from "vitest";
import type { AgentInvocationRequest, AgentRuntimePort, AgentRuntimeResult } from "@kairo/agent-contracts";
import type { ContentAsset, ContentVersion } from "@kairo/domain/campaign";
import { DrafterOrchestrator } from "./drafter";

class Runtime implements AgentRuntimePort {
  last: AgentInvocationRequest | null = null;
  constructor(private output: unknown) {}

  async invoke<T>(request: AgentInvocationRequest): Promise<AgentRuntimeResult<T>> {
    this.last = request;
    return {
      output: this.output as T,
      metadata: {
        runtime: "fixture",
        provider: "fixture",
        model: "draft-1",
        inputTokens: 10,
        outputTokens: 20,
        costUsd: 0.01,
        latencyMs: 2,
      },
    };
  }
}

const asset: ContentAsset = {
  id: "asset-1",
  workspaceId: "ws-1",
  brandId: "brand-1",
  campaignId: "campaign-1",
  channel: "linkedin",
  format: "text",
  audience: "Founders",
  topic: "Evidence",
  hookType: "data-led",
  cta: "Read",
  supportingClaimIds: ["claim-1"],
  currentVersion: 1,
  status: "draft",
  createdAt: "2026-08-13T10:00:00Z",
};

const parent: ContentVersion = {
  id: "version-1",
  workspaceId: "ws-1",
  brandId: "brand-1",
  campaignId: "campaign-1",
  assetId: "asset-1",
  version: 1,
  parentVersionId: null,
  content: "Original",
  supportingClaimIds: ["claim-1"],
  actor: "user",
  action: "manual-edit",
  createdAt: "2026-08-13T10:00:00Z",
};

const input = {
  workspaceId: "ws-1",
  brandId: "brand-1",
  brandContextVersion: "brand-1@1",
  campaign: { id: "campaign-1", name: "Campaign", objective: "Educate" },
  asset,
  parent,
  action: "simplify" as const,
  claims: [{ id: "claim-1", text: "Supported", classification: "fact", verificationState: "supported" }],
};

describe("Drafter", () => {
  it("creates a provenance-linked zero-tool draft version with LinkedIn profile context", async () => {
    const runtime = new Runtime({ content: "Simpler", supportingClaimIds: ["claim-1"] });
    const version = await new DrafterOrchestrator(runtime).run(input);

    expect(runtime.last).toMatchObject({ role: "drafter", capabilities: [], budget: { maxToolCalls: 0 } });
    expect(runtime.last?.task.context).toMatchObject({
      channelProfile: {
        channel: "linkedin",
        format: "text",
        contentMode: "text-first",
        hardLimits: { maxCharacters: 3000 },
      },
    });
    expect(version).toMatchObject({
      version: 2,
      parentVersionId: "version-1",
      actor: "ai",
      action: "simplify",
      provenance: { provider: "fixture", model: "draft-1" },
    });
  });

  it("passes deep brand grounding lines to the drafter, unconfirmed labelled", async () => {
    const runtime = new Runtime({ content: "Simpler", supportingClaimIds: ["claim-1"] });
    await new DrafterOrchestrator(runtime).run({
      ...input,
      brandBrain: [
        { fieldKey: "identity.language", value: "Hinglish, dish names in Hindi", state: "confirmed" },
        { fieldKey: "identity.offers", value: "Maybe 20% off", state: "inferred" },
      ],
    });
    const context = runtime.last?.task.context as { brandGrounding?: string[] };
    expect(context.brandGrounding?.[0]).toContain("Language & dialect");
    expect(context.brandGrounding?.[1]).toContain("unconfirmed suggestion");
    expect(runtime.last?.task.instruction).toContain("brandGrounding");
  });

  it("injects an Instagram carousel profile for an Instagram execution", async () => {
    const runtime = new Runtime({ content: "Save this checklist.", supportingClaimIds: ["claim-1"] });
    await new DrafterOrchestrator(runtime).run({
      ...input,
      asset: { ...asset, channel: "instagram", format: "carousel" },
    });

    expect(runtime.last?.task.context).toMatchObject({
      channelProfile: {
        channel: "instagram",
        format: "carousel",
        contentMode: "visual-caption",
        hardLimits: { maxCharacters: 2200 },
        presentation: { visualPrimary: true, videoPrimary: false },
      },
    });
  });

  it("instructs the model to keep research context separate from Brand-specific claims", async () => {
    const runtime = new Runtime({ content: "Supported", supportingClaimIds: ["claim-1"] });
    await new DrafterOrchestrator(runtime).run(input);
    const instruction = runtime.last?.task.instruction ?? "";
    expect(instruction).toMatch(/general marketing or platform research as context, never as proof/i);
    expect(instruction).toMatch(/Do not invent discounts, offers, endorsements, demographics/i);
    expect(instruction).toContain("Shareability (STEPPS)");
    expect(instruction).toContain("never invent popularity");
  });

  it("rejects invented Claim references before persistence", async () => {
    await expect(
      new DrafterOrchestrator(new Runtime({ content: "Invented", supportingClaimIds: ["unknown"] })).run(input),
    ).rejects.toThrow(/unknown claim/i);
  });

  it("rejects over-limit channel output instead of truncating it", async () => {
    const content = "x".repeat(3001);
    await expect(
      new DrafterOrchestrator(new Runtime({ content, supportingClaimIds: ["claim-1"] })).run(input),
    ).rejects.toThrow(/LinkedIn content exceeds 3000 characters/i);
  });
});

describe("Selected evidence drafting", () => {
  it("excludes unselected claims from model context", async () => {
    const runtime = new Runtime({content:"Supported",supportingClaimIds:["claim-1"]});
    await new DrafterOrchestrator(runtime).run({...input, claims:[...input.claims,{id:"unrelated",text:"Post-Keynesian economics",classification:"fact",verificationState:"supported"}]});
    expect(runtime.last?.task.context).toMatchObject({claims:input.claims});
  });
  it("stops unsupported selected facts before invoking the model", async () => {
    const runtime = new Runtime({content:"Unsupported",supportingClaimIds:["claim-1"]});
    await expect(new DrafterOrchestrator(runtime).run({...input,claims:[{...input.claims[0]!,verificationState:"unresolved"}]})).rejects.toThrow(/unsupported/i);
    expect(runtime.last).toBeNull();
  });
  it("removes known inline citations but rejects unknown ones", async () => {
    const selected = {...input,asset:{...asset,supportingClaimIds:["source:claim-1"]},claims:[{...input.claims[0]!,id:"source:claim-1"}]};
    const version = await new DrafterOrchestrator(new Runtime({content:"**Road racing** 【source:claim-1】",supportingClaimIds:["source:claim-1"]})).run(selected);
    expect(version.content).toBe("Road racing");
    expect(version.supportingClaimIds).toEqual(["source:claim-1"]);
    await expect(new DrafterOrchestrator(new Runtime({content:"Road racing 【other:claim-1】",supportingClaimIds:["source:claim-1"]})).run(selected)).rejects.toThrow(/unknown inline/i);
  });
  it("repeats the same restricted brief without drafting excluded dated release details", async () => {
    const editorial = {
      topic: "How to read the changelog",
      brief: { theme: "Product literacy", audience: "Product managers", useCase: "Read an entry", callToAction: "Bookmark the checklist",
        restrictions: { omitDates: true, omitAnnouncements: true, excludedTerms: ["BYOK"] } },
      direction: "Do not announce product releases or dates.",
    };
    const scoped = { ...input, action: "initial-draft" as const, editorial, claims: [
      { id: "claim-1", text: "November 12: Linear announced BYOK.", classification: "fact", verificationState: "supported" },
    ] };
    const runtime = new Runtime({ content: "Illustrative example: Read the title before comparing it with the entry’s summary. Bookmark the checklist.", supportingClaimIds: [] });
    const drafter = new DrafterOrchestrator(runtime);
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await drafter.run(scoped);
      expect(result.content).not.toMatch(/November|BYOK|announced/i);
      expect(runtime.last?.task.context).toMatchObject({ editorial, claims: [] });
      expect(runtime.last?.task.context).not.toHaveProperty("parent");
    }
    await expect(new DrafterOrchestrator(new Runtime({
      content: "The November 12 update added a BYOK option.", supportingClaimIds: [],
    })).run(scoped)).rejects.toThrow(/excludes them/);
    await expect(new DrafterOrchestrator(new Runtime({
      content: "Spend 2 minutes, avoid weeks of unnecessary work. Discuss one question at your next sync.", supportingClaimIds: [],
    })).run(scoped)).rejects.toThrow(/time references/);
  });
});
