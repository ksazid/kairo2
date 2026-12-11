import { describe, expect, it, vi } from "vitest";
import type { AgentInvocationRequest, AgentRuntimeResult } from "@kairo/agent-contracts";
import { CriticEvaluationAdapter } from "./critic-adapter";
import { buildReviewEvidence } from "@kairo/domain/content-quality";

const caption = "Pick one stop for the weekend ride. Leave the rest of the route loose enough for a detour.";
const base = {
  workspaceId: "workspace", brandId: "dukeman", versionId: "exact-version",
  content: caption, supportingClaims: [], brandContextVersion: "dukeman@1",
};

describe("format-aware Instagram readiness", () => {
  function fixture(passed = true) {
    const invoke = vi.fn(async (_request: AgentInvocationRequest) => ({
      output: { passed, score: passed ? 92 : 35, findings: passed ? [] : [
        { code: "unsupported-claim", severity: "revision", message: "Verify the stated claim." },
      ] },
      metadata: { runtime: "fixture", latencyMs: 1 },
    }));
    return { invoke, adapter: new CriticEvaluationAdapter({ async invoke<T>(request: AgentInvocationRequest) { return await invoke(request) as AgentRuntimeResult<T>; } }) };
  }

  it("uses the exact simple-post caption, not the rubric or instructions as copy", async () => {
    const { invoke, adapter } = fixture();
    await expect(adapter.evaluate({ ...base, presentation: { channel: "instagram", format: "image" } })).resolves.toMatchObject({ passed: true });
    const request = invoke.mock.calls[0]![0];
    expect(request.task.context).toMatchObject({
      version: { id: "exact-version", content: caption },
      presentation: { channel: "instagram", format: "image" },
    });
    // No voice/audience evidence supplied: those criteria are not judged.
    expect(request.task.context.rubric).toEqual(["truth-consistency", "clarity", "usefulness", "shareability", "memorability", "channel-fit"]);
    expect(request.task.context.evidence).toMatchObject({ hasVoiceEvidence: false, ctaRequired: false });
    expect(request.task.instruction).toContain("Do not require a separate headline");
    expect(request.task.instruction).toContain("version.content is the actual Instagram caption");
    expect(request.task.instruction).toContain("Flag any unsupported assertion that is present");
  });

  it("does not claim to have watched a Reel when given its caption only", async () => {
    const { invoke, adapter } = fixture(false);
    const result = await adapter.evaluate({ ...base, presentation: { channel: "instagram", format: "reel", audience: "Weekend riders" } });
    const request = invoke.mock.calls[0]![0];
    expect(request.task.context).toMatchObject({ presentation: { format: "reel", audience: "Weekend riders" } });
    expect(request.task.context.rubric).not.toContain("structure");
    expect(request.task.context.rubric).not.toContain("cta");
    expect(request.task.instruction).toContain("do not claim to have watched the video");
    expect(result).toMatchObject({ passed: false, findings: [{ severity: "revision", code: "unsupported-claim" }] });
  });

  it("uses a carousel rubric only for carousels, with supplied brand evidence", async () => {
    const { adapter, invoke } = fixture();
    const evidence = buildReviewEvidence([
      { fieldKey: "voice.tone", value: "Warm and plain-spoken", state: "confirmed" },
      { fieldKey: "voice.examples", value: "An approved caption.", state: "confirmed" },
    ], { objective: "Drive saves", audience: "Riders", cta: "Save this" });
    await adapter.evaluate({ ...base, presentation: { channel: "instagram", format: "carousel" }, evidence });
    const request = invoke.mock.calls[0]![0];
    expect(request.task.context.rubric).toEqual(expect.arrayContaining(["brand-fit", "structure", "cta"]));
    expect(request.task.context.evidence).toMatchObject({
      hasVoiceEvidence: true, ctaRequired: true,
      brandVoice: { tone: "Warm and plain-spoken", approvedExamples: ["An approved caption."] },
    });
    expect(request.task.instruction).toContain("approved examples show style, never facts to copy");
  });

  it("does not apply the carousel rubric to LinkedIn", async () => {
    const { adapter, invoke } = fixture();
    await adapter.evaluate({ ...base, presentation: { channel: "linkedin", format: "text" } });
    const rubric = invoke.mock.calls[0]![0].task.context.rubric as string[];
    expect(rubric).not.toContain("hook-quality");
    expect(rubric).not.toContain("cta");
  });
});
