import { describe, expect, it, vi } from "vitest";
import type { AgentInvocationRequest, AgentRuntimePort, DiscoveryRequest, ModelGatewayRequest } from "@kairo/agent-contracts";
import { AgentRuntimeError, AgentRuntimeRouter, composeKairoAgentRuntime, DirectModelRuntime, HermesBridgeRuntime, runWithWeeklyPilotProviderLimits } from "./agent-runtime";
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

  it("blocks both real runtime transports for a weekly invocation while ordinary routing still uses its fallback", async () => {
    const validators = { "fixture@1": () => true };
    const bridgeFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    const directFetch = vi.fn<typeof fetch>(async () => Response.json({
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 3, completion_tokens: 2 },
    }));
    const bridge = new HermesBridgeRuntime({
      endpoint: "https://bridge.example.test", serviceToken: "fixture-token", validators, fetchImpl: bridgeFetch,
    });
    const direct = new DirectModelRuntime({
      gateway: new OpenAICompatibleModelGateway({ ...config, fetchImpl: directFetch }),
      policy: () => request.policy, validators,
    });
    // Match server wiring when both runtimes are configured.
    const runtime = new AgentRuntimeRouter(bridge, direct);
    await expect(runWithWeeklyPilotProviderLimits(() => runtime.invoke(invocation)))
      .rejects.toThrow("Hermes is not verified for the weekly pilot");
    expect(bridgeFetch).not.toHaveBeenCalled();
    expect(directFetch).not.toHaveBeenCalled();

    await expect(runtime.invoke(invocation)).resolves.toMatchObject({
      output: { ok: true }, metadata: { runtime: "direct-model" },
    });
    expect(bridgeFetch).toHaveBeenCalledTimes(1);
    expect(directFetch).toHaveBeenCalledTimes(1);
  });

  it("uses only the explicitly selected direct runtime for the weekly pilot, leaving ordinary fallback unchanged", async () => {
    const validators = { "fixture@1": () => true };
    const bridgeFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    const directFetch = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(Response.json({
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 3, completion_tokens: 2 },
      }));
    const bridge = new HermesBridgeRuntime({
      endpoint: "https://bridge.example.test", serviceToken: "fixture-token", validators, fetchImpl: bridgeFetch,
    });
    const direct = new DirectModelRuntime({
      gateway: new OpenAICompatibleModelGateway({ ...config, fetchImpl: directFetch }),
      policy: () => request.policy, validators,
    });
    const off = composeKairoAgentRuntime(bridge, direct, false)!;
    await expect(runWithWeeklyPilotProviderLimits(() => off.invoke(invocation)))
      .rejects.toThrow("Hermes is not verified for the weekly pilot");
    expect(bridgeFetch).not.toHaveBeenCalled();
    expect(directFetch).not.toHaveBeenCalled();

    const enabled = composeKairoAgentRuntime(bridge, direct, true)!;
    await expect(runWithWeeklyPilotProviderLimits(() => enabled.invoke(invocation))).rejects.toThrow();
    expect(directFetch).toHaveBeenCalledTimes(1);
    expect(directFetch.mock.calls[0]?.[1]?.redirect).toBe("error");
    expect(bridgeFetch).not.toHaveBeenCalled();

    await expect(enabled.invoke(invocation)).resolves.toMatchObject({
      output: { ok: true }, metadata: { runtime: "direct-model" },
    });
    expect(bridgeFetch).toHaveBeenCalledTimes(1);
    expect(directFetch).toHaveBeenCalledTimes(2);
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
