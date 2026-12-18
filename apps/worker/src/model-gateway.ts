import { weeklyPilotProviderLimitsActive } from "./weekly-pilot-provider-scope";
import type {
  ModelGatewayPort,
  ModelGatewayRequest,
  ModelGatewayResult,
} from "@kairo/agent-contracts";
import { responseFormatForOutputSchema } from "./model-output-schemas";

export class ModelGatewayError extends Error {
  readonly code = "model_gateway_error";
  constructor(
    message: string,
    readonly kind: "unknown" | "rate-limited" | "upstream" | "invalid-response" | "timeout" = "unknown",
    readonly statusCode?: number,
    readonly providerCode?: "context-length" | "schema-rejected" | "model-unavailable" | "quota-exhausted" | "other",
    readonly rateLimit?: ModelRateLimitHints,
  ) {
    super(message);
  }
}

export interface ModelRateLimitHints {
  retryAfterSeconds?: number;
  remainingRequests?: number;
  remainingTokens?: number;
}

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
type SleepLike = (ms: number) => Promise<void>;

export interface ModelTokenPricing {
  inputUsdPerMillionTokens: number;
  outputUsdPerMillionTokens: number;
  version: string;
}

export interface OpenAICompatibleGatewayOptions {
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Optional per-role model overrides (e.g. drafter/critic/strategist). */
  modelOverrides?: Partial<Record<string, string>>;
  pricing: ModelTokenPricing;
  fetchImpl?: FetchLike;
  maxAttempts?: number;
  maxRetryDelayMs?: number;
  minIntervalMs?: number;
  sleep?: SleepLike;
}

export class OpenAICompatibleModelGateway implements ModelGatewayPort {
  private readonly fetchImpl: FetchLike;
  private readonly provider: string;
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly modelOverrides: Partial<Record<string, string>>;
  private readonly apiKey: string;
  private readonly pricing: ModelTokenPricing;
  private readonly maxAttempts: number;
  private readonly maxRetryDelayMs: number;
  private readonly minIntervalMs: number;
  private readonly sleep: SleepLike;
  private queue: Promise<unknown> = Promise.resolve();
  private lastStartedAt = 0;

  constructor(options: OpenAICompatibleGatewayOptions) {
    this.provider = required(options.provider, "provider").toLowerCase();
    this.baseUrl = required(options.baseUrl, "baseUrl").replace(/\/$/, "");
    this.model = required(options.model, "model");
    this.modelOverrides = Object.fromEntries(
      Object.entries(options.modelOverrides ?? {}).flatMap(([role, model]) =>
        model?.trim() ? [[role, model.trim()]] : []),
    );
    this.apiKey = required(options.apiKey, "apiKey");
    this.pricing = validatePricing(options.pricing);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxAttempts = boundedInteger(options.maxAttempts ?? 3, "maxAttempts", 1, 5);
    this.maxRetryDelayMs = boundedInteger(options.maxRetryDelayMs ?? 5_000, "maxRetryDelayMs", 0, 30_000);
    this.minIntervalMs = boundedInteger(options.minIntervalMs ?? 0, "minIntervalMs", 0, 120_000);
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    if (!/^https:\/\//.test(this.baseUrl) && !/^http:\/\/127\.0\.0\.1(?::\d+)?$/.test(this.baseUrl) && !/^http:\/\/localhost(?::\d+)?$/.test(this.baseUrl)) {
      throw new ModelGatewayError("Model gateway baseUrl must use HTTPS outside local development");
    }
  }

  async generate<TOutput>(request: ModelGatewayRequest): Promise<ModelGatewayResult<TOutput>> {
    if (!this.minIntervalMs) return this.generateOnce<TOutput>(request);
    const run = this.queue.then(async () => {
      const waitMs = this.lastStartedAt + this.minIntervalMs - Date.now();
      if (waitMs > 0) await this.sleep(waitMs);
      this.lastStartedAt = Date.now();
      return this.generateOnce<TOutput>(request);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
  private async generateOnce<TOutput>(request: ModelGatewayRequest): Promise<ModelGatewayResult<TOutput>> {
    if (request.policy.allowedProviders.length && !request.policy.allowedProviders.includes(this.provider)) {
      throw new ModelGatewayError(`Provider ${this.provider} is not allowed by this invocation policy`);
    }
    const weeklyPilot = weeklyPilotProviderLimitsActive();
    if (weeklyPilot && (this.pricing.inputUsdPerMillionTokens !== 0 || this.pricing.outputUsdPerMillionTokens !== 0)) {
      throw new ModelGatewayError("Weekly pilot requires a model configured with zero token prices");
    }
    const model = this.modelOverrides[request.role] ?? this.model;
    const started = performance.now();
    const signal = request.timeoutMs ? AbortSignal.timeout(boundedInteger(request.timeoutMs, "request timeout", 1, 180_000)) : undefined;
    const response = await fetchWithRetry(
      this.fetchImpl,
      `${this.baseUrl}/chat/completions`,
      {
        method: "POST",
        ...(weeklyPilot ? { redirect: "error" as const } : {}),
        signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: `Return only valid JSON matching Kairo schema ${request.outputSchema.name}@${request.outputSchema.version}.` },
            { role: "user", content: request.input },
          ],
          max_tokens: request.policy.maxOutputTokens,
          response_format: responseFormatForOutputSchema(this.provider, model, request.outputSchema, request.input),
        }),
      },
      weeklyPilot ? 1 : this.maxAttempts,
      this.maxRetryDelayMs,
      this.sleep,
    );
    if (!response.ok) {
      const rateLimit = response.status === 429 ? safeRateLimitHints(response.headers) : undefined;
      const providerCode = response.status === 400 || response.status === 429
        ? await safeProviderFailureCode(response) : undefined;
      throw new ModelGatewayError(`Model provider returned ${response.status}`, statusFailureKind(response.status), response.status, providerCode, rateLimit);
    }
    const payload = await response.json().catch(error => {
      if (signal?.aborted) throw new ModelGatewayError("Model provider timed out", "timeout");
      throw error;
    }) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new ModelGatewayError("Model provider returned no content", "invalid-response");
    const inputTokens = usageInt(payload.usage?.prompt_tokens, "prompt_tokens");
    const outputTokens = usageInt(payload.usage?.completion_tokens, "completion_tokens");
    const costUsd = calculateCostUsd(inputTokens, outputTokens, this.pricing);
    let output: TOutput;
    try { output = JSON.parse(content) as TOutput; }
    catch { throw new ModelGatewayError("Model provider returned invalid JSON", "invalid-response"); }
    return {
      output,
      metadata: {
        provider: this.provider,
        model: payload.model ?? model,
        inputTokens,
        outputTokens,
        costUsd,
        pricingVersion: this.pricing.version,
        latencyMs: Math.max(0, Math.round(performance.now() - started)),
      },
    };
  }
}

async function safeProviderFailureCode(response: Response): Promise<ModelGatewayError["providerCode"]> {
  try {
    const payload = await response.json() as { error?: { code?: unknown; type?: unknown } };
    const code = payload?.error?.code;
    const type = payload?.error?.type;
    if (code === "context_length_exceeded" || code === "context_window_exceeded") return "context-length";
    if (code === "invalid_json_schema" || code === "invalid_schema") return "schema-rejected";
    if (code === "model_not_found" || code === "model_decommissioned") return "model-unavailable";
    if (code === "insufficient_quota" || type === "insufficient_quota") return "quota-exhausted";
  } catch { /* Never include provider response text in diagnostics. */ }
  return "other";
}

function safeRateLimitHints(headers: Headers): ModelRateLimitHints | undefined {
  const retryAfterSeconds = boundedHeaderNumber(headers.get("retry-after"), 86_400);
  const remainingRequests = boundedHeaderNumber(headers.get("x-ratelimit-remaining-requests"), 1_000_000_000);
  const remainingTokens = boundedHeaderNumber(headers.get("x-ratelimit-remaining-tokens"), 1_000_000_000);
  if (retryAfterSeconds === undefined && remainingRequests === undefined && remainingTokens === undefined) return undefined;
  return {
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(remainingRequests !== undefined ? { remainingRequests } : {}),
    ...(remainingTokens !== undefined ? { remainingTokens } : {}),
  };
}

function boundedHeaderNumber(value: string | null, maximum: number): number | undefined {
  if (value === null || !/^\d+(?:\.\d+)?$/.test(value.trim())) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= maximum ? parsed : undefined;
}

export function openAICompatibleGatewayFromEnv(env: NodeJS.ProcessEnv = process.env): OpenAICompatibleModelGateway | null {
  const apiKey = env.KAIRO_LLM_API_KEY?.trim();
  const baseUrl = env.KAIRO_LLM_BASE_URL?.trim();
  const model = env.KAIRO_LLM_MODEL?.trim();
  const provider = env.KAIRO_LLM_PROVIDER?.trim();
  const inputRate = env.KAIRO_LLM_INPUT_USD_PER_1M_TOKENS?.trim();
  const outputRate = env.KAIRO_LLM_OUTPUT_USD_PER_1M_TOKENS?.trim();
  const pricingVersion = env.KAIRO_LLM_PRICING_VERSION?.trim();
  const coreValues = [apiKey, baseUrl, model, provider];
  const pricingValues = [inputRate, outputRate, pricingVersion];
  if ([...coreValues, ...pricingValues].every((value) => !value)) return null;
  if (coreValues.some((value) => !value)) {
    throw new ModelGatewayError("KAIRO_LLM_PROVIDER, KAIRO_LLM_BASE_URL, KAIRO_LLM_MODEL and KAIRO_LLM_API_KEY must be configured together");
  }
  if (pricingValues.some((value) => !value)) {
    throw new ModelGatewayError("KAIRO_LLM_INPUT_USD_PER_1M_TOKENS, KAIRO_LLM_OUTPUT_USD_PER_1M_TOKENS and KAIRO_LLM_PRICING_VERSION must be configured together");
  }
  const modelOverrides = {
    ...(env.KAIRO_LLM_DRAFT_MODEL?.trim() ? { drafter: env.KAIRO_LLM_DRAFT_MODEL.trim() } : {}),
    ...(env.KAIRO_LLM_REVIEW_MODEL?.trim()
      ? { critic: env.KAIRO_LLM_REVIEW_MODEL.trim(), judge: env.KAIRO_LLM_REVIEW_MODEL.trim() } : {}),
    ...(env.KAIRO_LLM_STRATEGY_MODEL?.trim()
      ? { strategist: env.KAIRO_LLM_STRATEGY_MODEL.trim(), researcher: env.KAIRO_LLM_STRATEGY_MODEL.trim() } : {}),
    ...(env.KAIRO_LLM_HUNTER_MODEL?.trim() ? { hunter: env.KAIRO_LLM_HUNTER_MODEL.trim() } : {}),
  };
  return new OpenAICompatibleModelGateway({
    provider: provider!,
    baseUrl: baseUrl!,
    model: model!,
    ...(Object.keys(modelOverrides).length ? { modelOverrides } : {}),
    apiKey: apiKey!,
    pricing: {
      inputUsdPerMillionTokens: pricingRate(inputRate!, "KAIRO_LLM_INPUT_USD_PER_1M_TOKENS"),
      outputUsdPerMillionTokens: pricingRate(outputRate!, "KAIRO_LLM_OUTPUT_USD_PER_1M_TOKENS"),
      version: pricingVersion!,
    },
  });
}

/**
 * Dedicated Hunter gateway (separate provider/key/model) so shared-key
 * quota exhaustion stops taking Hunter down. Dormant until every
 * KAIRO_HUNTER_LLM_* value is configured together; configuring it is an
 * explicit operator decision (possible spend), never a code default.
 */
export function hunterGatewayFromEnv(env: NodeJS.ProcessEnv = process.env): OpenAICompatibleModelGateway | null {
  const values = {
    provider: env.KAIRO_HUNTER_LLM_PROVIDER?.trim(),
    baseUrl: env.KAIRO_HUNTER_LLM_BASE_URL?.trim(),
    model: env.KAIRO_HUNTER_LLM_MODEL?.trim(),
    apiKey: env.KAIRO_HUNTER_LLM_API_KEY?.trim(),
    inputRate: env.KAIRO_HUNTER_LLM_INPUT_USD_PER_1M_TOKENS?.trim(),
    outputRate: env.KAIRO_HUNTER_LLM_OUTPUT_USD_PER_1M_TOKENS?.trim(),
    pricingVersion: env.KAIRO_HUNTER_LLM_PRICING_VERSION?.trim(),
  };
  if (Object.values(values).every((value) => !value)) return null;
  if (Object.values(values).some((value) => !value)) {
    throw new ModelGatewayError("KAIRO_HUNTER_LLM_PROVIDER, KAIRO_HUNTER_LLM_BASE_URL, KAIRO_HUNTER_LLM_MODEL, KAIRO_HUNTER_LLM_API_KEY and KAIRO_HUNTER_LLM_* pricing must be configured together");
  }
  return new OpenAICompatibleModelGateway({
    provider: values.provider!, baseUrl: values.baseUrl!, model: values.model!, apiKey: values.apiKey!,
    maxAttempts: 1, minIntervalMs: 20_000,
    pricing: {
      inputUsdPerMillionTokens: pricingRate(values.inputRate!, "KAIRO_HUNTER_LLM_INPUT_USD_PER_1M_TOKENS"),
      outputUsdPerMillionTokens: pricingRate(values.outputRate!, "KAIRO_HUNTER_LLM_OUTPUT_USD_PER_1M_TOKENS"),
      version: values.pricingVersion!,
    },
  });
}

async function fetchWithRetry(
  fetchImpl: FetchLike,
  input: string,
  init: RequestInit,
  maxAttempts: number,
  maxRetryDelayMs: number,
  sleep: SleepLike,
): Promise<Response> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (init.signal?.aborted) throw new ModelGatewayError("Model provider timed out", "timeout");
    let response: Response;
    try {
      response = await fetchImpl(input, init);
    } catch {
      if (init.signal?.aborted) throw new ModelGatewayError("Model provider timed out", "timeout");
      if (attempt >= maxAttempts) throw new ModelGatewayError("Model provider request failed", "upstream");
      await sleep(Math.min(maxRetryDelayMs, 250 * (2 ** (attempt - 1))));
      continue;
    }
    if (!retryableStatus(response.status) || attempt >= maxAttempts) return response;
    // Quota window longer than our bounded delay: do not retry into a
    // still-closed window (429 amplification across brands). Surface
    // rate-limited with the provider hint instead.
    if (response.status === 429 && retryAfterMs(response.headers.get("retry-after")) > maxRetryDelayMs) return response;
    try { await response.body?.cancel(); } catch { /* best-effort cleanup */ }
    await sleep(retryDelayMs(response.headers.get("retry-after"), attempt, maxRetryDelayMs));
  }
  throw new ModelGatewayError("Model provider request failed", "upstream");
}

function statusFailureKind(status: number): ModelGatewayError["kind"] {
  if (status === 408) return "timeout";
  if (status === 429) return "rate-limited";
  if (status >= 500) return "upstream";
  if (status >= 400) return "invalid-response";
  return "unknown";
}

function retryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function retryAfterMs(retryAfter: string | null): number {
  if (!retryAfter) return 0;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1_000);
  const dateMs = Date.parse(retryAfter);
  return Number.isNaN(dateMs) ? 0 : Math.max(0, dateMs - Date.now());
}

function retryDelayMs(retryAfter: string | null, attempt: number, maxRetryDelayMs: number): number {
  const fallback = Math.min(maxRetryDelayMs, 250 * (2 ** (attempt - 1)));
  if (!retryAfter) return fallback;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(maxRetryDelayMs, Math.round(seconds * 1_000));
  const dateMs = Date.parse(retryAfter);
  if (Number.isNaN(dateMs)) return fallback;
  return Math.min(maxRetryDelayMs, Math.max(0, dateMs - Date.now()));
}

function validatePricing(value: ModelTokenPricing): ModelTokenPricing {
  if (!value || typeof value !== "object") throw new ModelGatewayError("Model token pricing is required");
  return {
    inputUsdPerMillionTokens: nonNegativeRate(value.inputUsdPerMillionTokens, "input pricing rate"),
    outputUsdPerMillionTokens: nonNegativeRate(value.outputUsdPerMillionTokens, "output pricing rate"),
    version: required(value.version, "pricing version"),
  };
}

function calculateCostUsd(inputTokens: number, outputTokens: number, pricing: ModelTokenPricing): number {
  return ((inputTokens * pricing.inputUsdPerMillionTokens) + (outputTokens * pricing.outputUsdPerMillionTokens)) / 1_000_000;
}

function pricingRate(value: string, field: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new ModelGatewayError(`${field} must be a non-negative number`);
  return parsed;
}

function usageInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new ModelGatewayError(`Model provider usage ${field} must be a non-negative integer`);
  }
  return value;
}

function nonNegativeRate(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new ModelGatewayError(`${field} must be a non-negative number`);
  return value;
}

function boundedInteger(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new ModelGatewayError(`${field} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function required(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) throw new ModelGatewayError(`${field} is required`);
  return normalized;
}
