import { describe, expect, it, vi } from "vitest";
import { CloudflareImageGenerator, imageGeneratorFromEnv, imagePrompt, OpenAIImageGenerator } from "./image-generator";

function jpegBytes() {
  const bytes = Buffer.alloc(40);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(bytes);
  Buffer.from([0xff, 0xd9]).copy(bytes, 38);
  return bytes;
}

describe("OpenAIImageGenerator", () => {
  it("sends an image prompt and returns the decoded JPEG (Instagram rejects PNG posts)", async () => {
    const bytes = jpegBytes();
    const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toMatchObject({ model: "test-image-model", n: 1, size: "1024x1536", quality: "medium", output_format: "jpeg" });
      return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
    });
    const generator = new OpenAIImageGenerator("test-key", "test-image-model", fetcher as typeof fetch);
    await expect(generator.generate("A calm coastal scene")).resolves.toMatchObject({ bytes, mimeType: "image/jpeg", model: "test-image-model" });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("supports configured size and quality, and rejects invalid env values without a provider", async () => {
    const bytes = jpegBytes();
    const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ size: "1024x1024", quality: "high" });
      return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
    });
    const generator = new OpenAIImageGenerator("test-key", "test-image-model", fetcher as typeof fetch, { size: "1024x1024", quality: "high" });
    await generator.generate("A calm coastal scene");
    expect(imageGeneratorFromEnv({ OPENAI_API_KEY: "k", KAIRO_IMAGE_SIZE: "9999x9999" })).toBeUndefined();
    expect(imageGeneratorFromEnv({ OPENAI_API_KEY: "k", KAIRO_IMAGE_QUALITY: "ultra" })).toBeUndefined();
    expect(imageGeneratorFromEnv({ OPENAI_API_KEY: "k", KAIRO_IMAGE_SIZE: "1024x1536", KAIRO_IMAGE_QUALITY: "high" })).toBeInstanceOf(OpenAIImageGenerator);
  });

  it("rejects invalid provider output and stays disabled without a key", async () => {
    const generator = new OpenAIImageGenerator("test-key", "test-image-model", async () => Response.json({ data: [{ b64_json: "bm90LWEtcG5n" }] }));
    await expect(generator.generate("a scene")).rejects.toThrow(/unsupported image/);
    expect(imageGeneratorFromEnv({})).toBeUndefined();
  });

  it.each([
    [401, "invalid_api_key", "authentication"],
    [403, "unknown", "access"],
    [404, "model_not_found", "model"],
    [429, "insufficient_quota", "billing"],
    [429, "billing_hard_limit_reached", "billing"],
    [429, "rate_limit_exceeded", "rate-limit"],
    [400, "unknown", "rejected"],
    [503, "upstream_busy", "upstream"],
  ])("returns a safe reason for provider HTTP %d (%s)", async (status, code, kind) => {
    const secret = "sensitive-redaction-fixture";
    const generator = new OpenAIImageGenerator(secret, "test-image-model", async () =>
      Response.json({ error: { code, message: secret } }, { status }));
    try {
      await generator.generate("A calm coastal scene");
      throw new Error("expected a provider failure");
    } catch (error) {
      expect(error).toMatchObject({ kind, providerStatus: status });
      expect(String(error)).not.toContain(secret);
      expect(JSON.stringify(error)).not.toContain(secret);
    }
  });
});

it("builds an editorial prompt without treating the image as an exact branded product photo", () => {
  const prompt = imagePrompt({ brand: "Brand", topic: "Wool shoe", audience: "Runners", objective: "Awareness", caption: "Try it" });
  expect(prompt).toContain("no written words");
  expect(prompt).toContain("Do not depict an exact branded product");
});

it("passes only confirmed visual cues; no inferred imagery, logo or typography instruction", () => {
  const input = { brand: "Brand", topic: "Ride notes", audience: "Riders", objective: "Education", caption: "Don't forget your notes" };
  const prompt = imagePrompt({ ...input, brandKit: [
    { fieldKey: "content.visual-direction", state: "confirmed", value: "Warm natural light" },
    { fieldKey: "content.imagery-direction", state: "inferred", value: "Unapproved imagery" },
    { fieldKey: "content.color-direction", state: "confirmed", value: "#aa8833 #080809" },
    { fieldKey: "content.typography-direction", state: "confirmed", value: "This font name must not be sent" },
    { fieldKey: "content.logo-guidance", state: "confirmed", value: "Logo tag must not be sent" },
  ] });
  expect(prompt).toContain("Warm natural light");
  expect(prompt).toContain("#AA8833, #080809");
  expect(prompt).toContain("license plates, dashboards");
  expect(prompt).not.toMatch(/unapproved imagery|font name|Logo tag/i);
  const stale = imagePrompt({ ...input, brandKit: [
    { fieldKey: "content.visual-direction", state: "stale", value: "Stale direction" },
    { fieldKey: "content.color-direction", state: "confirmed", value: "#aabbcc rogue" },
  ] });
  expect(stale).not.toMatch(/stale direction|#AABBCC|rogue/i);
});

it("keeps required no-lettering direction and confirmed visual cues within the provider budget for long Unicode fields", () => {
  const long = "🏍️".repeat(2200);
  const prompt = imagePrompt({
    brand: long, topic: long, audience: long, objective: long, caption: long,
    brandKit: [
      { fieldKey: "content.visual-direction", state: "confirmed", value: "Soft lighting " + long },
      { fieldKey: "content.imagery-direction", state: "confirmed", value: "Detail closeups " + long },
      { fieldKey: "content.color-direction", state: "confirmed", value: "#112233 #EEEEEE #883300" },
    ],
  });
  expect(Array.from(prompt).length).toBeLessThanOrEqual(2048);
  expect(prompt).toContain("no written words");
  expect(prompt).toContain("Soft lighting");
  expect(prompt).toContain("Detail closeups");
  expect(prompt).toContain("#112233, #EEEEEE, #883300");
});

describe("CloudflareImageGenerator", () => {
  const account = "1234567890abcdef".repeat(2);
  const token = "private-test-fixture";
  it("uses only the fixed FLUX model and returns JPEG from the documented envelope", async () => {
    const bytes = Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(20), Buffer.from([255, 217])]);
    const fetcher = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      Response.json({ success: true, result: { image: bytes.toString("base64") } }));
    await expect(new CloudflareImageGenerator(account, token, fetcher as typeof fetch).generate("A notebook and pencil"))
      .resolves.toMatchObject({ bytes, mimeType: "image/jpeg", model: "@cf/black-forest-labs/flux-1-schnell" });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-1-schnell`);
    expect(init).toMatchObject({ method: "POST", redirect: "error", headers: { authorization: `Bearer ${token}` } });
    expect(JSON.parse(String(init?.body))).toEqual({ prompt: "A notebook and pencil", steps: 4 });
  });

  it("does not fail over or call the provider for a malformed configuration or oversized prompt", async () => {
    expect(imageGeneratorFromEnv({ KAIRO_IMAGE_PROVIDER: "cloudflare", OPENAI_API_KEY: "unused" })).toBeUndefined();
    expect(imageGeneratorFromEnv({ KAIRO_IMAGE_PROVIDER: "cloudflare", KAIRO_CLOUDFLARE_ACCOUNT_ID: "../bad", KAIRO_CLOUDFLARE_API_TOKEN: token })).toBeUndefined();
    expect(imageGeneratorFromEnv({ KAIRO_IMAGE_PROVIDER: "off", OPENAI_API_KEY: "unused" })).toBeUndefined();
    expect(imageGeneratorFromEnv({ KAIRO_IMAGE_PROVIDER: "cloudflare", KAIRO_CLOUDFLARE_ACCOUNT_ID: account, KAIRO_CLOUDFLARE_API_TOKEN: token })).toBeInstanceOf(CloudflareImageGenerator);
    const fetcher = vi.fn<typeof fetch>();
    await expect(new CloudflareImageGenerator(account, token, fetcher).generate("x".repeat(2049))).rejects.toThrow("prompt");
    expect(fetcher).not.toHaveBeenCalled();
    const long = "x".repeat(2500);
    expect(Array.from(imagePrompt({ brand: long, topic: long, audience: long, objective: long, caption: long })).length).toBeLessThanOrEqual(2048);
  });

  it("reports a limit once without retrying, logging the provider payload or calling OpenAI", async () => {
    const fetcher = vi.fn(async () => Response.json({ errors: [{ message: token }] }, { status: 429 }));
    const generator = new CloudflareImageGenerator(account, token, fetcher as typeof fetch);
    await expect(generator.generate("notebook")).rejects.toMatchObject({ kind: "rate-limit", providerStatus: 429, provider: "cloudflare" });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each([{ success: false, result: { image: "abcd" } }, { success: true, result: { image: "bm90IGpwZWc=" } }])(
    "rejects a failed response or non-JPEG", async payload => {
      const generator = new CloudflareImageGenerator(account, token, async () => Response.json(payload));
      await expect(generator.generate("notebook")).rejects.toMatchObject({ kind: "upstream", provider: "cloudflare" });
    },
  );
});
