/**
 * Canvix MCP adapter — env-configured, disabled by default.
 *
 * Production safety: without KAIRO_CANVIX_BASE_URL + KAIRO_CANVIX_MCP_TOKEN
 * this returns null and template rendering falls back to Satori+Sharp, so
 * deploying this code without a Canvix host cannot break rendering.
 *
 * Auth: use a per-workspace scoped Canvix API key (cvx_…, mcp scope) so
 * designs are owned/scoped per workspace. The unscoped operator token
 * (CANVIX_MCP_TOKEN on the Canvix side) must not be used for multi-tenant
 * production. Secrets live in env only — never in code or logs.
 *
 * Truth gate runs BEFORE this adapter is called (template-media.ts); the
 * adapter only renders the already-gated variant. Private owner/AI photos
 * are composited locally into the plan's photoRect after export because
 * Canvix add_image only accepts public https URLs.
 */
import type { FilledVariant } from "@kairo/domain/restaurant-templates";
import { buildCanvixDesignPlan, type CanvixPlanOptions } from "./canvix-templates";

export interface CanvixConfig { baseUrl: string; token: string; timeoutMs: number; }
export type FetchImpl = (url: string, init: Record<string, unknown>) => Promise<{
  ok: boolean; status: number; json: () => Promise<unknown>;
}>;

export function canvixConfigFromEnv(env: Record<string, string | undefined> = process.env): CanvixConfig | null {
  const baseUrl = env.KAIRO_CANVIX_BASE_URL?.trim().replace(/\/$/, "");
  const token = env.KAIRO_CANVIX_MCP_TOKEN?.trim();
  if (!baseUrl || !token) return null;
  let url: URL;
  try { url = new URL(baseUrl); } catch { return null; }
  if (url.protocol !== "https:" && url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return null;
  // Default budget capped at 8s (gaps2 latency): a cold/sleeping
  // Canvix host falls back to honest Satori sooner instead of
  // holding every parallel draft save for the full 12s.
  // OLD PATH DISABLED 2026-12-21: 12000ms default.
  const timeoutMs = Number(env.KAIRO_CANVIX_TIMEOUT_MS ?? 8000);
  return { baseUrl, token, timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 8000 };
}

interface McpContent { type: string; text?: string; data?: string; mimeType?: string; }

export class CanvixMcpClient {
  private seq = 0;
  /** Overall render deadline: timeoutMs bounds the WHOLE render, not each
   *  MCP step (per-step 20s × ~8 steps is how save-all blew past 30s;
   *  expiry falls back to Satori in template-media). */
  private deadline: number;
  constructor(private config: CanvixConfig, private fetchImpl: FetchImpl = fetch as unknown as FetchImpl) {
    this.deadline = Date.now() + config.timeoutMs;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpContent[]> {
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) throw new Error(`Canvix render exceeded ${this.config.timeoutMs}ms budget before ${name}.`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);
    try {
      const res = await this.fetchImpl(`${this.config.baseUrl}/api/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.config.token}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++this.seq, method: "tools/call", params: { name, arguments: args } }),
        signal: controller.signal,
      });
      const body = await res.json().catch(() => null) as
        { result?: { content?: McpContent[]; isError?: boolean }; error?: { message?: string } } | null;
      if (!res.ok || body?.error) throw new Error(`Canvix ${name} failed (${res.status}): ${body?.error?.message ?? "no detail"}`);
      const content = body?.result?.content ?? [];
      if (body?.result?.isError) throw new Error(`Canvix ${name} failed: ${content.find((c) => c.type === "text")?.text ?? "tool error"}`);
      return content;
    } finally { clearTimeout(timer); }
  }

  async callJson(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const content = await this.callTool(name, args);
    const text = content.find((c) => c.type === "text")?.text ?? "";
    try { return JSON.parse(text) as Record<string, unknown>; }
    catch { throw new Error(`Canvix ${name} returned non-JSON: ${text.slice(0, 160)}`); }
  }
}

export interface CanvixRenderResult { jpeg: Buffer; designId: string; }

/**
 * Render a truth-gated variant through Canvix and return a JPEG.
 * Throws on any Canvix failure — caller falls back to Satori+Sharp.
 */
export async function renderCanvixTemplateJpeg(
  variant: FilledVariant,
  options: CanvixPlanOptions & { photoBytes?: Uint8Array },
  config: CanvixConfig,
  fetchImpl?: FetchImpl,
): Promise<CanvixRenderResult> {
  const plan = buildCanvixDesignPlan(variant, { ...options, hasPhoto: Boolean(options.photoBytes) });
  const client = new CanvixMcpClient(config, fetchImpl);
  const created = await client.callJson("create_design", { name: plan.name, width: plan.width, height: plan.height });
  const designId = typeof created.design_id === "string" ? created.design_id : "";
  if (!designId) throw new Error("Canvix create_design returned no design_id.");
  await client.callTool("set_background", { design_id: designId, ...plan.background });
  for (const step of plan.steps) await client.callTool(step.tool, { design_id: designId, ...step.args });
  const exported = await client.callTool("export_design", { design_id: designId, format: "png", page: 0 });
  const image = exported.find((c) => c.type === "image" && c.data);
  if (!image?.data) throw new Error("Canvix export_design returned no PNG image.");
  const png = Buffer.from(image.data, "base64");
  if (png.length < 8 || png[0] !== 0x89 || png[1] !== 0x50) throw new Error("Canvix export was not a PNG.");

  const sharp = (await import("sharp")).default as never as (input: Buffer) => {
    resize: (w: number, h: number, o: object) => { png: () => { toBuffer: () => Promise<Buffer> } };
    composite: (items: object[]) => { jpeg: (o: object) => { toBuffer: () => Promise<Buffer> } };
    jpeg: (o: object) => { toBuffer: () => Promise<Buffer> };
  };
  let jpeg: Buffer;
  if (options.photoBytes && plan.photoRect) {
    const photo = await sharp(Buffer.from(options.photoBytes))
      .resize(plan.photoRect.width, plan.photoRect.height, { fit: "cover", position: "top" }).png().toBuffer();
    const layers: object[] = [{ input: photo, left: plan.photoRect.x, top: plan.photoRect.y }];
    if (options.imageSource === "ai") {
      // AI imagery stays labelled on the artwork itself, never passed off as real.
      const label = Buffer.from(
        `<svg width="190" height="56"><rect width="190" height="56" rx="28" fill="#1c1a17"/>` +
        `<text x="95" y="37" font-family="sans-serif" font-size="28" font-weight="bold" fill="#ffffff" text-anchor="middle">AI image</text></svg>`);
      layers.push({ input: label, left: plan.photoRect.x + 24, top: plan.photoRect.y + 24 });
    }
    jpeg = await sharp(png).composite(layers).jpeg({ quality: 88 }).toBuffer();
  } else {
    jpeg = await sharp(png).jpeg({ quality: 88 }).toBuffer();
  }
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("Canvix render did not produce a JPEG.");
  return { jpeg, designId };
}
