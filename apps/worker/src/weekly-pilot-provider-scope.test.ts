import { describe, expect, it, vi } from "vitest";
import type { AgentInvocationRequest, AgentRuntimePort, DiscoveryRequest, ModelGatewayRequest } from "@kairo/agent-contracts";
import { AgentRuntimeError, AgentRuntimeRouter, HermesBridgeRuntime, runWithWeeklyPilotProviderLimits } from "./agent-runtime";
import { OpenAICompatibleModelGateway } from "./model-gateway";
import { RetryingDiscoverySourceProvider } from "./retrying-discovery-provider";

const request: ModelGatewayRequest = {
  role: "hunter", scope: { visibility: "global-public" },
  policy: { qualityTier: "balanced", privacyClass: "global-public", maxCostUsd: 0, maxOutputTokens: 25, allowedProviders: [] },
  input: "Synthetic evidence", outputSchema: { name: "fixture", version: "1" },
};
const invocation: AgentInvocationRequest = {
  role: request.role, scope: request.scope, approvedContextVersion: "fixture@1", capabilities: [],
  task: { instruction: "Review synthetic evidence", context: {} }, outputSchema: request.outputSchema,
  budget: { maxCostUsd: 0, maxOutputTokens: 25, maxToolCalls: 0, timeoutMs: 2000 },
};
const pricing = { inputUsdPerMillionTokens: 0, outputUsdPerMillionTokens: 0, version: "synthetic" };
const config = { provider: "fixture", baseUrl: "https://models.example.test/v1", apiKey: "test-key", model: "synthetic", pricing };

describe("weekly pilot provider scope", () => {
  it("uses one attempt, no redirects and no backoff without leaking into a concurrent normal run", async () => {
    const sleep = vi.fn(async () => {});
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response("rate limit", { status: 429 }));
    const gateway = new OpenAICompatibleModelGateway({ ...config, fetchImpl, sleep });
    const results = await Promise.allSettled([
      runWithWeeklyPilotProviderLimits(() => gateway.generate(request)),
      gateway.generate(request),
    ]);
    expect(results.every(result => result.status === "rejected")).toBe(true);
    expect(fetchImpl.mock.calls.filter(([, init]) => init?.redirect === "error")).toHaveLength(1);
    expect(fetchImpl.mock.calls.filter(([, init]) => init?.redirect === undefined)).toHaveLength(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it.each(["inputUsdPerMillionTokens", "outputUsdPerMillionTokens"] as const)("sends nothing for configured nonzero %s", async (rate) => {
    const fetchImpl = vi.fn<typeof fetch>();
    const gateway = new OpenAICompatibleModelGateway({ ...config, fetchImpl, pricing: { ...pricing, [rate]: 1 } });
    await expect(runWithWeeklyPilotProviderLimits(() => gateway.generate(request))).rejects.toThrow("zero token prices");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("blocks the unverified bridge and never touches the fallback", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const primary = new HermesBridgeRuntime({
      endpoint: "https://bridge.example.test", serviceToken: "fixture-token", validators: { "fixture@1": () => true }, fetchImpl,
    });
    const invoke = vi.fn(async () => { throw new AgentRuntimeError("fallback fixture"); });
    const fallback: AgentRuntimePort = { invoke };
    for (const router of [new AgentRuntimeRouter(primary, fallback), new AgentRuntimeRouter(null, fallback)]) {
      await expect(runWithWeeklyPilotProviderLimits(() => router.invoke(invocation))).rejects.toThrow(/weekly pilot/i);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("makes one source attempt after a retryable upstream failure", async () => {
    const discover = vi.fn(async () => { throw Object.assign(new Error("source busy"), { kind: "upstream" }); });
    const sleep = vi.fn(async () => {});
    const source = new RetryingDiscoverySourceProvider({ discover }, { sleep });
    await expect(runWithWeeklyPilotProviderLimits(() =>
      source.discover({ timeoutMs: 2500 } as DiscoveryRequest))).rejects.toThrow("source busy");
    expect(discover).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
