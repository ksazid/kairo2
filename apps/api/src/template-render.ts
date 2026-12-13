/** Satori+Sharp renderer for layered restaurant templates. */
import { RESTAURANT_TEMPLATES, type FilledVariant } from "@kairo/domain/restaurant-templates";
import { clampCopy, type PostCardFont, type SatoriElement } from "./oss-media";

const el = (style: Record<string, string | number>, children?: SatoriElement | SatoriElement[] | string): SatoriElement =>
  ({ type: "div", props: { style: { boxSizing: "border-box", ...style }, children } });
const txt = (style: Record<string, string | number>, s: string) =>
  el({ display: "flex", maxWidth: "100%", overflow: "hidden", overflowWrap: "break-word", ...style }, s);

export function buildTemplateElement(variant: FilledVariant, fontFamily = "Barlow", palette?: {bg:string;fg:string;accent:string}): SatoriElement {
  const tpl = RESTAURANT_TEMPLATES.find((t: {id:string}) => t.id === variant.templateId)!;
  const { bg, fg, accent } = palette ?? tpl.palette;
  const headline = clampCopy(variant.slots.headline, 90);
  return el({
    display: "flex", flexDirection: "column", width: tpl.width, height: tpl.height,
    overflow: "hidden", backgroundColor: bg, color: fg, fontFamily, padding: 72, gap: 36,
  }, [
    txt({ fontSize: 36, fontWeight: 700, letterSpacing: 2 }, clampCopy(variant.slots.brand, 48)),
    el({ display: "flex", width: "100%", height: tpl.format === "reel" ? 900 : 520, borderRadius: 32, backgroundColor: accent, alignItems: "center", justifyContent: "center", flexShrink: 0 },
      txt({ fontSize: 40, fontWeight: 700, color: "#ffffff" }, variant.slots.photo)),
    txt({ fontSize: headline.length <= 36 ? 92 : 68, fontWeight: 800, lineHeight: 1.08 }, headline),
    txt({ fontSize: 40, opacity: 0.85 }, clampCopy(variant.slots.body, 160)),
    ...(variant.slots.price ? [txt({ fontSize: 56, fontWeight: 800, color: accent }, variant.slots.price)] : []),
    el({ display: "flex", alignSelf: "flex-start", backgroundColor: accent, borderRadius: 999, padding: "20px 44px" },
      txt({ fontSize: 36, fontWeight: 700, color: "#ffffff" }, clampCopy(variant.slots.cta, 40))),
    ...(tpl.format === "carousel" ? [txt({ fontSize: 32, color: accent }, `1 / ${tpl.slides}  ›`)] : []),
    ...(tpl.format === "reel" ? [txt({ fontSize: 36, color: accent }, "▶ Reel · captions on")] : []),
  ]);
}

export async function renderTemplateJpeg(variant: FilledVariant, fonts: readonly PostCardFont[], palette?: {bg:string;fg:string;accent:string}): Promise<Buffer> {
  const tpl = RESTAURANT_TEMPLATES.find((t: {id:string}) => t.id === variant.templateId)!;
  const satori = (await import("satori")).default as never as (e: SatoriElement, o: object) => Promise<string>;
  const sharp = (await import("sharp")).default as never as (b: Buffer) => { jpeg: (o: object) => { toBuffer: () => Promise<Buffer> } };
  const svg = await satori(buildTemplateElement(variant, fonts[0]?.name, palette), {
    width: tpl.width, height: tpl.height,
    fonts: fonts.map((f) => ({ name: f.name, data: f.data instanceof ArrayBuffer ? f.data : f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength), weight: f.weight ?? 700, style: "normal" })),
  });
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}
