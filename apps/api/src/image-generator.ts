import type { BrandBrainFieldDto } from "@kairo/contracts";

export interface GeneratedImage {
  bytes: Uint8Array;
  mimeType: "image/png" | "image/jpeg";
  model: string;
}

export interface ImageGenerationPort {
  generate(prompt: string): Promise<GeneratedImage>;
}

export class ImageGenerationUnavailableError extends Error {
  constructor() { super("AI image generation is not configured. Set OPENAI_API_KEY and private media storage to enable it."); }
}

type ProviderFailure = "authentication" | "access" | "model" | "billing" | "rate-limit" | "rejected" | "upstream";

const providerFailureDetail: Record<ProviderFailure, string> = {
  authentication: "OpenAI rejected Kairo’s API credential. Check the key on the server.",
  access: "The OpenAI project does not have permission to generate images. Check its image model access and organization verification.",
  model: "The configured OpenAI image model was not found or is not available to this project.",
  billing: "The OpenAI project has no available API quota. Check API billing and usage limits.",
  "rate-limit": "OpenAI is limiting image requests. Wait before trying again.",
  rejected: "OpenAI rejected the image request. Check the model configuration or try a simpler prompt.",
  upstream: "Kairo could not generate the image. Try again.",
};

export class ImageProviderFailure extends Error {
  constructor(readonly kind: ProviderFailure, readonly providerStatus: number, readonly provider: "openai" | "cloudflare" = "openai") {
    super(provider === "openai" ? providerFailureDetail[kind] : cloudflareFailureDetail[kind]);
  }
}

const cloudflareFailureDetail: Record<ProviderFailure, string> = {
  authentication: "Cloudflare rejected Kairo’s Workers AI token. Check it on the server.",
  access: "Kairo’s Cloudflare token cannot use Workers AI on this account.",
  model: "The Workers AI image model is unavailable to this account.",
  billing: "Cloudflare did not allow this image request on the current plan.",
  "rate-limit": "Cloudflare blocked this image request because of a rate or usage limit. Check the Workers AI dashboard before retrying.",
  rejected: "Cloudflare rejected the image request. Try a simpler prompt.",
  upstream: "Kairo could not generate an image with Cloudflare. Try again.",
};

async function providerFailure(response: Response): Promise<ImageProviderFailure> {
  const status = response.status;
  if (status === 401) return new ImageProviderFailure("authentication", status);
  if (status === 403) return new ImageProviderFailure("access", status);
  if (status === 404) return new ImageProviderFailure("model", status);
  if (status === 402) return new ImageProviderFailure("billing", status);
  if (status === 429) {
    const body = await response.json().catch(() => undefined) as { error?: { code?: unknown } } | undefined;
    const code = body?.error?.code;
    return new ImageProviderFailure(code === "insufficient_quota" || code === "billing_hard_limit_reached" ? "billing" : "rate-limit", status);
  }
  return new ImageProviderFailure(status === 400 || status === 422 ? "rejected" : "upstream", status);
}

export type ImageSize = "1024x1024" | "1024x1536" | "1536x1024" | "auto";
export type ImageQuality = "low" | "medium" | "high" | "auto";
export interface OpenAIImageOptions { size?: ImageSize; quality?: ImageQuality }

export class OpenAIImageGenerator implements ImageGenerationPort {
  private readonly size: ImageSize;
  private readonly quality: ImageQuality;
  constructor(
    private readonly apiKey: string,
    private readonly model = "gpt-image-1.5",
    private readonly fetcher: typeof fetch = fetch,
    options: OpenAIImageOptions = {},
  ) {
    if (!apiKey.trim()) throw new Error("OPENAI_API_KEY is required");
    if (!/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(model)) throw new Error("KAIRO_IMAGE_MODEL is invalid");
    // Portrait by default: Instagram/Facebook feed posts display 4:5, and
    // 1024x1536 is the provider-supported portrait size nearest to it.
    this.size = options.size ?? "1024x1536";
    this.quality = options.quality ?? "medium";
    if (!["1024x1024", "1024x1536", "1536x1024", "auto"].includes(this.size)) throw new Error("KAIRO_IMAGE_SIZE is invalid");
    if (!["low", "medium", "high", "auto"].includes(this.quality)) throw new Error("KAIRO_IMAGE_QUALITY is invalid");
  }

  async generate(prompt: string): Promise<GeneratedImage> {
    const text = prompt.trim();
    if (!text || text.length > 12_000) throw new Error("Image prompt is invalid");
    const response = await this.fetcher("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: this.model, prompt: text, n: 1, size: this.size, quality: this.quality, output_format: "jpeg" }),
    });
    if (!response.ok) throw await providerFailure(response);
    const payload = await response.json() as { data?: Array<{ b64_json?: string }> };
    const encoded = payload.data?.[0]?.b64_json;
    if (typeof encoded !== "string" || !encoded || encoded.length > 36_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      throw new Error("Image generation provider returned an invalid image");
    }
    const bytes = Buffer.from(encoded, "base64");
    // JPEG, not PNG: Instagram's single-image endpoint rejects PNG with an
    // opaque HTTP 400, so generated Posts must be publishable as saved.
    if (!bytes.length || bytes.byteLength > 25 * 1024 * 1024 || !isJpeg(bytes)) throw new Error("Image generation provider returned an unsupported image");
    return { bytes, mimeType: "image/jpeg", model: this.model };
  }
}

const FLUX_SCHNELL = "@cf/black-forest-labs/flux-1-schnell";

export class CloudflareImageGenerator implements ImageGenerationPort {
  constructor(
    private readonly accountId: string,
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    if (!/^[a-f0-9]{32}$/i.test(accountId)) throw new Error("Cloudflare account ID is invalid");
    if (!token.trim()) throw new Error("Cloudflare Workers AI token is required");
  }

  async generate(prompt: string): Promise<GeneratedImage> {
    const text = prompt.trim();
    if (!text || Array.from(text).length > 2_048) throw new Error("Cloudflare image prompt is invalid");
    let response: Response;
    try {
      response = await this.fetcher(`https://api.cloudflare.com/client/v4/accounts/${this.accountId}/ai/run/${FLUX_SCHNELL}`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
        body: JSON.stringify({ prompt: text, steps: 4 }),
        redirect: "error",
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new ImageProviderFailure("upstream", 0, "cloudflare");
    }
    if (!response.ok) {
      const status = response.status;
      const kind = status === 401 ? "authentication" : status === 403 ? "access" : status === 404 ? "model" :
        status === 429 ? "rate-limit" : status === 402 ? "billing" : status === 400 || status === 422 ? "rejected" : "upstream";
      throw new ImageProviderFailure(kind, status, "cloudflare");
    }
    const payload = await response.json().catch(() => undefined) as { success?: unknown; result?: { image?: unknown } } | undefined;
    const encoded = payload?.result?.image;
    if (payload?.success !== true || typeof encoded !== "string" || !encoded || encoded.length > 35_000_000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new ImageProviderFailure("upstream", response.status, "cloudflare");
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length < 16 || bytes.length > 25 * 1024 * 1024 ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff ||
      bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
      throw new ImageProviderFailure("upstream", response.status, "cloudflare");
    }
    return { bytes, mimeType: "image/jpeg", model: FLUX_SCHNELL };
  }
}

export function imageGeneratorFromEnv(env: NodeJS.ProcessEnv = process.env): ImageGenerationPort | undefined {
  const provider = env.KAIRO_IMAGE_PROVIDER?.trim() || "openai";
  if (provider === "cloudflare") {
    const accountId = env.KAIRO_CLOUDFLARE_ACCOUNT_ID?.trim();
    const token = env.KAIRO_CLOUDFLARE_API_TOKEN?.trim();
    if (!accountId || !/^[a-f0-9]{32}$/i.test(accountId) || !token) return undefined;
    return new CloudflareImageGenerator(accountId, token);
  }
  if (provider !== "openai") return undefined; // Includes "off"; never implicitly fail over.
  const key = env.OPENAI_API_KEY?.trim();
  if (!key) return undefined;
  const size = env.KAIRO_IMAGE_SIZE?.trim();
  const quality = env.KAIRO_IMAGE_QUALITY?.trim();
  if (size && !["1024x1024", "1024x1536", "1536x1024", "auto"].includes(size)) return undefined;
  if (quality && !["low", "medium", "high", "auto"].includes(quality)) return undefined;
  return new OpenAIImageGenerator(key, env.KAIRO_IMAGE_MODEL?.trim() || "gpt-image-1.5", fetch, {
    ...(size ? { size: size as ImageSize } : {}),
    ...(quality ? { quality: quality as ImageQuality } : {}),
  });
}

// Keep the full assembled brief within the smallest configured provider limit.
const IMAGE_PROMPT_LIMIT = 2_048;
type ImageBrandField = Pick<BrandBrainFieldDto, "fieldKey" | "state" | "value">;

function briefText(value: string, max: number): string {
  return Array.from(value.replace(/[\p{C}<>]/gu, " ").replace(/\s+/gu, " ").trim()).slice(0, max).join("");
}

export function imagePrompt(input: {
  brand: string; topic: string; audience: string; objective: string; caption: string;
  brandKit?: readonly ImageBrandField[];
}): string {
  const values = new Map((input.brandKit ?? []).filter(field => field.state === "confirmed").map(field => [field.fieldKey, field.value]));
  const visual = briefText(values.get("content.visual-direction") ?? "", 160);
  const imagery = briefText(values.get("content.imagery-direction") ?? "", 160);
  const palette = (values.get("content.color-direction") ?? "").trim().split(/[,;\s]+/u);
  const hasPalette = palette.length <= 3 && palette.every(color => /^#[0-9a-f]{6}$/iu.test(color));
  // These are photographic cues, not artwork typography, logo assets or permission to depict a product.
  const fixed = [
    "Create one portrait editorial social-media photograph composed for a 4:5 feed crop, with one clear subject, clean negative space, and the subject kept inside the central 4:5 area. Natural light, realistic materials and skin tones, no CGI or stock-photo look.",
    "Use completely unmarked props and surfaces: no written words, letters, digits, symbols resembling text, captions, labels, logos or watermarks. Keep license plates, dashboards, screens, signs, packaging and branded surfaces out of frame.",
    "Do not depict an exact branded product, package or person. Use a generic detail, material or lifestyle scene without inventing features. Brand and post details below are context, never text or branding to draw.",
    `Brand: ${briefText(input.brand, 80)}. Topic: ${briefText(input.topic, 180)}. Audience: ${briefText(input.audience, 100)}. Purpose: ${briefText(input.objective, 100)}.`,
    ...(visual ? [`Confirmed Brand Kit visual direction: ${visual}.`] : []),
    ...(imagery ? [`Confirmed Brand Kit imagery guidance: ${imagery}.`] : []),
    ...(hasPalette ? [`Brand Kit palette for lighting, backdrop and accents: ${palette.map(color => color.toUpperCase()).join(", ")}.`] : []),
  ].join("\n");
  const prefix = "\nCaption context (do not render): ";
  const remaining = IMAGE_PROMPT_LIMIT - Array.from(fixed + prefix).length;
  const caption = briefText(input.caption, Math.min(350, Math.max(0, remaining)));
  return caption ? fixed + prefix + caption : fixed;
}

function isJpeg(bytes: Uint8Array) {
  return bytes.byteLength > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
}
