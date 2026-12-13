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
  homeMedia: Pick<HomeMediaService, "saveGeneratedImage"> & Partial<Pick<HomeMediaService, "readCarouselPhoto">>,
  accountId: string, workspaceId: string, brandId: string,
  raw: unknown, requestId: string,
  render: typeof renderTemplateJpeg = renderTemplateJpeg,
  brandFields: Array<{ fieldKey: string; value: string; state: string }> = [],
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
  let palette = [p.bg, p.fg, p.accent].every((v) => typeof v === "string" && hex.test(v))
    ? { bg: p.bg as string, fg: p.fg as string, accent: p.accent as string } : template.palette;
  const brandColours = (brandFields.find((f) => f.fieldKey === "content.color-direction" && f.state === "confirmed")?.value ?? "")
    .match(/#[0-9a-f]{6}/gi) ?? [];
  if (brandColours.length) palette = { bg: brandColours[0]!, fg: brandColours[1] ?? palette.fg, accent: brandColours[2] ?? brandColours[0]! };
  const photoMediaId = typeof t.photoMediaId === "string" && t.photoMediaId.trim() ? t.photoMediaId.trim().slice(0, 200) : "";
  let photoDataUri: string | undefined;
  if (photoMediaId) {
    if (!homeMedia.readCarouselPhoto) throw new DomainValidationError("Owner photo compositing is unavailable.");
    const photo = await homeMedia.readCarouselPhoto(accountId, brandId, photoMediaId, workspaceId);
    photoDataUri = `data:${photo.mimeType};base64,${Buffer.from(photo.bytes).toString("base64")}`;
  }
  const variant: FilledVariant = {
    templateId: template.id, format: template.format, variant: 1, layout: template.layout,
    media: photoDataUri ? { source: "owner", label: "Owner photo" } : { source: "placeholder", label: "Add your dish photo" },
    slots: { brand, photo: photoDataUri ? "Owner photo" : "Add your dish photo", headline, body, price: "", cta: "Visit us" },
    caption: headline, truth: { pass: true, reasons: [] },
  };
  const jpeg = await render(variant, await loadFonts(), { palette, photoDataUri });
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("Template render did not produce a JPEG.");
  const id = `template-${createHash("sha256").update(JSON.stringify([brandId, requestId, template.id, headline, palette, photoMediaId, template.layout])).digest("hex").slice(0, 40)}`;
  const saved = await homeMedia.saveGeneratedImage(accountId, workspaceId, brandId, {
    id, name: `${template.name} — ${headline}.jpg`.slice(0, 240), mimeType: "image/jpeg", bytes: jpeg,
  });
  return { mediaAssetIds: template.format === "reel" ? [] : [saved.id], coverMediaId: saved.id, format: template.format };
}
