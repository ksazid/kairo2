import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { DomainValidationError } from "@kairo/domain";
import { RESTAURANT_TEMPLATES, type FilledVariant } from "@kairo/domain/restaurant-templates";
import type { HomeMediaService } from "./home-media";
import { renderTemplateJpeg } from "./template-render";

const hex = /^#[0-9a-f]{6}$/i;
let fonts: Promise<Array<{name:string;data:Uint8Array;weight:number}>> | undefined;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(new URL("../assets/fonts/Barlow-Medium.ttf", import.meta.url)),
    readFile(new URL("../assets/fonts/BarlowCondensed-Bold.ttf", import.meta.url)),
  ]).then(([body, heading]) => [
    { name: "Barlow", data: new Uint8Array(body), weight: 500 },
    { name: "Barlow", data: new Uint8Array(heading), weight: 700 },
  ]);
  return fonts;
}

/** Render template JPEG into Brand library; returns media id to attach (post/carousel). Reel: cover only, not attachable as video. */
export async function renderTemplateMedia(
  homeMedia: Pick<HomeMediaService, "saveGeneratedImage">,
  accountId: string, workspaceId: string, brandId: string,
  raw: unknown, requestId: string,
  render: typeof renderTemplateJpeg = renderTemplateJpeg,
): Promise<{ mediaAssetIds: string[]; coverMediaId: string; format: string }> {
  if (!raw || typeof raw !== "object") throw new DomainValidationError("Template details are required.");
  const t = raw as Record<string, unknown>;
  const template = RESTAURANT_TEMPLATES.find((x) => x.id === t.id);
  if (!template) throw new DomainValidationError("Choose a known template.");
  const text = (v: unknown, label: string, max: number) => {
    if (typeof v !== "string" || !v.trim() || v.length > max) throw new DomainValidationError(`${label} is required.`);
    return v.trim();
  };
  const brand = text(t.brandName, "Brand name", 120);
  const headline = text(t.headline, "Headline", 240);
  const body = typeof t.body === "string" ? t.body.slice(0, 300) : brand;
  const p = (t.palette ?? {}) as Record<string, unknown>;
  const palette = [p.bg, p.fg, p.accent].every((v) => typeof v === "string" && hex.test(v))
    ? { bg: p.bg as string, fg: p.fg as string, accent: p.accent as string } : template.palette;
  const variant: FilledVariant = {
    templateId: template.id, format: template.format, variant: 1,
    media: { source: "placeholder", label: "Add your dish photo" },
    slots: { brand, photo: "Add your dish photo", headline, body, price: "", cta: "Visit us" },
    caption: headline, truth: { pass: true, reasons: [] },
  };
  const jpeg = await render(variant, await loadFonts(), palette);
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("Template render did not produce a JPEG.");
  const id = `template-${createHash("sha256").update(JSON.stringify([brandId, requestId, template.id, headline, palette])).digest("hex").slice(0, 40)}`;
  const saved = await homeMedia.saveGeneratedImage(accountId, workspaceId, brandId, {
    id, name: `${template.name} — ${headline}.jpg`.slice(0, 240), mimeType: "image/jpeg", bytes: jpeg,
  });
  return { mediaAssetIds: template.format === "reel" ? [] : [saved.id], coverMediaId: saved.id, format: template.format };
}
