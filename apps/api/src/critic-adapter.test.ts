import { describe, expect, it, vi } from "vitest";
import type { AgentInvocationRequest, AgentRuntimeResult } from "@kairo/agent-contracts";
import { CAROUSEL_CRITIC_RUBRIC, CriticEvaluationAdapter } from "./critic-adapter";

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
    expect(request.task.context.rubric).toEqual(["truth-consistency", "brand-fit", "audience-fit", "clarity", "usefulness", "channel-fit"]);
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

  it.each([{ channel: "instagram", format: "carousel" }, { channel: "linkedin", format: "image" }] as const)(
    "preserves the existing rubric for $channel/$format", async presentation => {
      const { adapter, invoke } = fixture();
      await adapter.evaluate({ ...base, presentation });
      expect(invoke.mock.calls[0]![0].task.context.rubric).toEqual([...CAROUSEL_CRITIC_RUBRIC]);
    },
  );
});
