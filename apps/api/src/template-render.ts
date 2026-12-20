/** Satori+Sharp renderer: pool layout archetypes, owner-photo compositing,
 * brand palette/monogram, de-duplicated copy. Placeholder is a quiet
 * labelled panel, never a giant empty accent block. */
import { RESTAURANT_TEMPLATES, splitChecklistItems, type FilledVariant } from "@kairo/domain/restaurant-templates";
import { clampCopy, type PostCardFont, type SatoriElement } from "./oss-media";

export interface TemplateRenderOptions {
  palette?: { bg: string; fg: string; accent: string };
  photoDataUri?: string;
  photoLabel?: string;
}
type Palette = { bg: string; fg: string; accent: string };
const el = (style: Record<string, string | number>, children?: SatoriElement | SatoriElement[] | string): SatoriElement =>
  ({ type: "div", props: { style: { boxSizing: "border-box", display: "flex", ...style }, children } });
const txt = (style: Record<string, string | number>, s: string) =>
  el({ maxWidth: "100%", overflow: "hidden", overflowWrap: "break-word", ...style }, s);
const img = (src: string, style: Record<string, string | number>): SatoriElement =>
  ({ type: "img", props: { src, style } } as unknown as SatoriElement);

export function brandInitials(brand: string): string {
  return brand.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "K";
}
export function dedupeBody(headline: string, body: string, brand: string): string {
  const b = body.trim(); if (!b) return "";
  const low = b.toLowerCase();
  if (low === brand.trim().toLowerCase()) return "";
  if (headline.toLowerCase().includes(low) || low.includes(headline.toLowerCase())) return "";
  return clampCopy(b, 160);
}

export function buildTemplateElement(variant: FilledVariant, fontFamily = "Barlow", paletteOrOptions?: Palette | TemplateRenderOptions): SatoriElement {
  const tpl = RESTAURANT_TEMPLATES.find((t: { id: string }) => t.id === variant.templateId)!;
  const options: TemplateRenderOptions = paletteOrOptions && "bg" in paletteOrOptions
    ? { palette: paletteOrOptions as Palette } : (paletteOrOptions ?? {});
  const { bg, fg, accent } = options.palette ?? tpl.palette;
  const headline = clampCopy(variant.slots.headline, 90);
  const body = dedupeBody(headline, variant.slots.body, variant.slots.brand);
  const showBrand = !headline.toLowerCase().includes(variant.slots.brand.trim().toLowerCase());
  const hs = headline.length <= 28 ? 96 : headline.length <= 48 ? 76 : 60;
  const photo = options.photoDataUri;
  const brandRow = el({ flexDirection: "row", alignItems: "center", gap: 24 }, [
    el({ width: 84, height: 84, borderRadius: 999, backgroundColor: accent, color: "#ffffff", alignItems: "center", justifyContent: "center", flexShrink: 0 },
      txt({ fontSize: 34, fontWeight: 800 }, brandInitials(variant.slots.brand))),
    ...(showBrand ? [txt({ fontSize: 38, fontWeight: 700 }, clampCopy(variant.slots.brand, 48))] : []),
  ]);
  const cta = el({ alignSelf: "flex-start", backgroundColor: accent, borderRadius: 999, padding: "18px 42px" },
    txt({ fontSize: 34, fontWeight: 700, color: "#ffffff" }, clampCopy(variant.slots.cta, 40)));
  const price = variant.slots.price ? txt({ fontSize: 58, fontWeight: 800, color: accent }, variant.slots.price) : null;
  const footer = tpl.format === "carousel" ? txt({ fontSize: 32, color: accent, fontWeight: 700 }, `1 / ${tpl.slides}  ›`)
    : tpl.format === "reel" ? txt({ fontSize: 32, color: accent, fontWeight: 700 }, "▶ Reel · captions on") : null;
  const photoPanel = (height: number): SatoriElement => photo
    ? img(photo, { width: "100%", height, objectFit: "cover", objectPosition: "50% 18%", borderRadius: 32, flexShrink: 0 })
    : el({ width: "100%", height, borderRadius: 32, flexShrink: 0, alignItems: "flex-end", padding: 36,
        backgroundImage: `linear-gradient(150deg, ${accent}33, ${accent}14 55%, ${bg})`, border: `2px dashed ${accent}66` },
      el({ backgroundColor: bg, borderRadius: 999, padding: "12px 28px" },
        txt({ fontSize: 30, fontWeight: 700, color: accent }, options.photoLabel ?? variant.slots.photo)));
  const textBlock = (ink = fg): SatoriElement[] => [
    txt({ fontSize: hs, fontWeight: 800, lineHeight: 1.05, color: ink }, headline),
    ...(body ? [txt({ fontSize: 40, lineHeight: 1.25, opacity: 0.88, color: ink }, body)] : []),
    ...(price ? [price] : []), cta, ...(footer ? [footer] : []),
  ];
  // Grid-crop safety: carousel sides crop in profile grid; reel centre
  // square crops top/bottom. Keep brand/headline inside the visible crop.
  const padX = tpl.format === "carousel" ? 150 : 72;
  const padTop = tpl.format === "reel" ? 470 : 72;
  const root = (children: SatoriElement[]) => el({
    flexDirection: "column", width: tpl.width, height: tpl.height, overflow: "hidden",
    backgroundColor: bg, color: fg, fontFamily,
    paddingTop: padTop, paddingBottom: 72, paddingLeft: padX, paddingRight: padX, gap: 36,
  }, children);
  const bottomRow = el({ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, [cta, ...(footer ? [footer] : [])]);

  const layoutKey = ({ checklist: "carousel-list", "lead-magnet": "carousel-list", proof: "quote",
    "before-after": "split", announcement: "editorial", countdown: "price-badge",
    "myth-fact": "editorial", tip: "split" } as Record<string, string>)[variant.layout ?? tpl.layout]
    ?? variant.layout ?? tpl.layout;
  switch (layoutKey) {
    case "photo-hero": {
      // v2 standard: photo hero top ~65%, clean brand panel below,
      // headline + one support line + CTA, sample label on stock/AI.
      const photoH = Math.round(tpl.height * (tpl.format === "reel" ? 0.52 : 0.56));
      const sample = /sample|stock|ai/i.test(options.photoLabel ?? variant.slots.photo);
      return el({ flexDirection: "column", width: tpl.width, height: tpl.height, overflow: "hidden", backgroundColor: bg, color: fg, fontFamily }, [
        el({ position: "relative", width: "100%", height: photoH, flexShrink: 0 }, [
          photo ? img(photo, { width: "100%", height: photoH, objectFit: "cover", objectPosition: "50% 18%" })
            : el({ width: "100%", height: photoH, alignItems: "center", justifyContent: "center", backgroundImage: `linear-gradient(150deg, ${accent}33, ${bg})` },
                txt({ fontSize: 34, fontWeight: 700, color: accent }, options.photoLabel ?? variant.slots.photo)),
          ...(sample && photo ? [el({ position: "absolute", top: 36, left: 36, backgroundColor: "#111111cc", borderRadius: 999, padding: "12px 28px" },
            txt({ fontSize: 28, fontWeight: 700, color: "#ffffff" }, "SAMPLE CONCEPT"))] : []),
        ]),
        el({ flexDirection: "column", flexGrow: 1, paddingTop: 36, paddingBottom: tpl.format === "post" ? 40 : 48, paddingLeft: padX, paddingRight: padX, gap: 18, overflow: "hidden" }, [
          el({ flexDirection: "column", gap: 20 }, [
            brandRow,
            txt({ fontSize: headline.length > 52 ? 42 : headline.length > 36 ? 50 : Math.min(hs, 58), fontWeight: 800, lineHeight: 1.06, color: fg, maxHeight: 150, flexShrink: 1 }, clampCopy(headline, 60)),
            ...(body ? [txt({ fontSize: 32, lineHeight: 1.2, opacity: 0.88, color: fg, maxHeight: 84, flexShrink: 1 }, clampCopy(body, 64))] : []),
          ]),
          el({ flexDirection: "column", alignItems: "flex-start", gap: 18 }, [
            cta,
            ...(sample ? [txt({ fontSize: 26, opacity: 0.9, color: fg }, /photo by/i.test(options.photoLabel ?? "") ? `${options.photoLabel} · Not official content` : "Sample imagery · Not official content")] : footer ? [footer] : []),
          ]),
        ]),
      ]);
    }
    case "full-bleed":
      return el({ flexDirection: "column", width: tpl.width, height: tpl.height, overflow: "hidden", backgroundColor: bg, color: fg, fontFamily, position: "relative" }, [
        ...(photo ? [img(photo, { position: "absolute", top: 0, left: 0, width: tpl.width, height: tpl.height, objectFit: "cover", objectPosition: "50% 18%" })] : []),
        el({ flexDirection: "column", justifyContent: "space-between", height: "100%", paddingTop: padTop, paddingBottom: 72, paddingLeft: padX, paddingRight: padX, gap: 36 }, [
          brandRow,
          el({ flexDirection: "column", gap: 28, backgroundColor: fg, borderRadius: 36, padding: 48 }, textBlock(bg)),
        ]),
      ]);
    case "split":
      return root([brandRow, photoPanel(tpl.format === "reel" ? 560 : 600),
        el({ flexDirection: "column", gap: 28, flexGrow: 1, justifyContent: "center" }, textBlock())]);
    case "editorial":
      return root([brandRow, el({ width: 160, height: 10, borderRadius: 999, backgroundColor: accent }),
        el({ flexDirection: "column", gap: 32, flexGrow: 1, justifyContent: "center" }, [
          txt({ fontSize: hs + 16, fontWeight: 800, lineHeight: 1.02 }, headline),
          ...(body ? [txt({ fontSize: 44, lineHeight: 1.3, opacity: 0.88 }, body)] : []),
          ...(price ? [price] : []),
        ]), bottomRow]);
    case "price-badge":
      return root([brandRow,
        el({ position: "relative", width: "100%", flexShrink: 0 }, [
          photoPanel(tpl.format === "reel" ? 560 : 560),
          ...(variant.slots.price ? [el({ position: "absolute", right: 36, bottom: -56, width: 190, height: 190, borderRadius: 999, backgroundColor: accent, alignItems: "center", justifyContent: "center" },
            txt({ fontSize: 52, fontWeight: 800, color: "#ffffff", textAlign: "center" }, variant.slots.price))] : []),
        ]),
        el({ flexDirection: "column", gap: 28, flexGrow: 1, justifyContent: "center" }, [
          txt({ fontSize: hs, fontWeight: 800, lineHeight: 1.05, color: fg }, headline),
          ...(body ? [txt({ fontSize: 40, opacity: 0.88 }, body)] : []), cta, ...(footer ? [footer] : []),
        ])]);
    case "carousel-list": {
      const items = body ? splitChecklistItems(body) : [];
      return root([brandRow, photoPanel(240),
        txt({ fontSize: Math.min(hs, 56), fontWeight: 800, lineHeight: 1.05, color: fg }, headline),
        el({ flexDirection: "column", gap: 20, flexGrow: 1 }, items.length
          ? items.map((item, i) => el({ flexDirection: "row", alignItems: "center", gap: 24 }, [
              el({ width: 56, height: 56, borderRadius: 999, backgroundColor: accent, alignItems: "center", justifyContent: "center", flexShrink: 0 },
                txt({ fontSize: 30, fontWeight: 800, color: "#ffffff" }, String(i + 1))),
              txt({ fontSize: 42, fontWeight: 600 }, clampCopy(item, 60)),
            ]))
          : [txt({ fontSize: 40, opacity: 0.88 }, "Swipe for the details →")]),
        bottomRow]);
    }
    case "quote":
      return root([brandRow,
        el({ flexDirection: "column", gap: 30, flexGrow: 1, justifyContent: "center", alignItems: "center" }, [
          txt({ fontSize: 150, fontWeight: 800, color: accent, lineHeight: 0.8 }, "“"),
          txt({ fontSize: hs, fontWeight: 800, lineHeight: 1.12, textAlign: "center" }, headline),
          ...(body ? [txt({ fontSize: 40, opacity: 0.88, textAlign: "center" }, body)] : []),
          ...(price ? [price] : []),
        ]), bottomRow]);
    default:
      return root([brandRow, photoPanel(560),
        el({ flexDirection: "column", gap: 28, flexGrow: 1, justifyContent: "center" }, textBlock())]);
  }
}

export async function renderTemplateSvg(variant: FilledVariant, fonts: readonly PostCardFont[], paletteOrOptions?: Palette | TemplateRenderOptions): Promise<string> {
  const tpl = RESTAURANT_TEMPLATES.find((t: { id: string }) => t.id === variant.templateId)!;
  const satori = (await import("satori")).default as never as (e: SatoriElement, o: object) => Promise<string>;
  return satori(buildTemplateElement(variant, fonts[0]?.name, paletteOrOptions), {
    width: tpl.width, height: tpl.height,
    fonts: fonts.map((f) => ({ name: f.name, data: f.data instanceof ArrayBuffer ? f.data : f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength), weight: f.weight ?? 700, style: "normal" })),
  });
}
export async function renderTemplateJpeg(variant: FilledVariant, fonts: readonly PostCardFont[], paletteOrOptions?: Palette | TemplateRenderOptions): Promise<Buffer> {
  const tpl = RESTAURANT_TEMPLATES.find((t: { id: string }) => t.id === variant.templateId)!;
  const satori = (await import("satori")).default as never as (e: SatoriElement, o: object) => Promise<string>;
  const sharp = (await import("sharp")).default as never as (b: Buffer) => { jpeg: (o: object) => { toBuffer: () => Promise<Buffer> } };
  const svg = await satori(buildTemplateElement(variant, fonts[0]?.name, paletteOrOptions), {
    width: tpl.width, height: tpl.height,
    fonts: fonts.map((f) => ({ name: f.name, data: f.data instanceof ArrayBuffer ? f.data : f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength), weight: f.weight ?? 700, style: "normal" })),
  });
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}
