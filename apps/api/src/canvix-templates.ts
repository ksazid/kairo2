/**
 * Kairo-owned Canvix template designs (layered, editable).
 *
 * Canvix (MIT, pinned pilot commit d0c249a) supplies the design engine only.
 * The layouts, slots and copy below are Kairo's own template JSON mapped from
 * the existing Satori layouts, so no bundled Canvix templates/fonts/media are
 * redistributed. Slots are filled ONLY from a truth-gated FilledVariant —
 * this module never invents copy, prices or claims.
 *
 * The photo slot is a reserved rectangle: Canvix add_image only accepts
 * public https URLs, so private owner/AI photos never leave Kairo. The
 * adapter composites the photo into `photoRect` after export instead.
 */
import { RESTAURANT_TEMPLATES, splitChecklistItems, type FilledVariant } from "@kairo/domain/restaurant-templates";
import { fitArtworkText, truncateArtworkText } from "@kairo/domain/artwork-fit";

export interface CanvixStep { tool: string; args: Record<string, unknown>; }
export interface CanvixDesignPlan {
  name: string; width: number; height: number;
  background: { kind: "solid"; color: string };
  photoRect: { x: number; y: number; width: number; height: number } | null;
  steps: CanvixStep[];
}
export interface CanvixPlanOptions {
  palette: { bg: string; fg: string; accent: string };
  /** owner | ai | stock | placeholder — AI must stay visibly labelled. */
  imageSource?: string;
  hasPhoto?: boolean;
}

// Word-boundary ellipsis clamp (Slice 4 artwork fit): never a
// mid-word slice. OLD PATH DISABLED: slice(max-1) + ellipsis.
const clampText = truncateArtworkText;
export function brandInitials(brand: string): string {
  return brand.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "K";
}

export function buildCanvixDesignPlan(variant: FilledVariant, options: CanvixPlanOptions): CanvixDesignPlan {
  const tpl = RESTAURANT_TEMPLATES.find((t) => t.id === variant.templateId);
  if (!tpl) throw new Error(`unknown template ${variant.templateId}`);
  const { bg, fg, accent } = options.palette;
  const W = tpl.width, H = tpl.height;
  // Grid-crop safety: square carousels crop sides in the profile grid
  // (visible x 135..945), reels crop to the centre square (y 420..1500).
  // Keep brand/headline/CTA inside the crop so the template reads in grid.
  const M = tpl.format === "carousel" ? 150 : 72, CW = W - M * 2;
  const brandY = tpl.format === "reel" ? 470 : tpl.format === "post" ? 150 : 64; // post grid crop y135..1215
  const headline = clampText(variant.slots.headline.trim().replace(/\b(?:WebSite|WebPage|LocalBusiness)\b/gi," ").replace(/\s+/g," "), 60);
  const body = variant.slots.body && variant.slots.body.trim().toLowerCase() !== variant.slots.brand.trim().toLowerCase()
    ? clampText(variant.slots.body.trim(), 160) : "";
  const brand = clampText(variant.slots.brand.trim(), 48);
  const cta = clampText(variant.slots.cta.trim() || "Visit us", 40);
  const price = variant.slots.price.trim();
  const layout = variant.layout ?? tpl.layout;
  const steps: CanvixStep[] = [];
  const shape = (args: Record<string, unknown>) => steps.push({ tool: "add_shape", args });
  const text = (args: Record<string, unknown>) => steps.push({ tool: "add_text", args: { fontFamily: tpl.fontPair.body, align: "left", ...args } });
  const heading = (args: Record<string, unknown>) => text({ fontFamily: tpl.fontPair.heading, ...args });

  if (layout === "photo-hero") {
    // Photo top ~62%, clean panel below (v2 standard). Photo composited
    // by adapter into photoRect; sample label drawn after compositing.
    const photoY = tpl.format === "reel" ? 420 : 0;
    const photoH = Math.round(H * (tpl.format === "reel" ? 0.36 : 0.56));
    const panelY = photoY + photoH + 44;
    const lines = (t2: string, w: number, fs: number) => Math.max(1, Math.ceil(t2.length / Math.max(8, w / (fs * 0.58))));
    shape({ shape: "rect", x: 0, y: photoY, width: W, height: photoH, fill: accent });
    // No photo bytes: the rect is a labelled sample placeholder,
    // never a blank colour block (fresh 1df7f11 blank media).
    // OLD PATH DISABLED: accent rect + badge only.
    if (!options.hasPhoto)
      text({ text: variant.slots.photo || "Sample imagery · add your photo", x: M, y: photoY + photoH - 84, width: CW, fontSize: 34, bold: true, color: "#ffffff" });
    shape({ shape: "rect", x: M, y: photoY + 36, width: 264, height: 64, fill: "#111111", cornerRadius: 32 });
    text({ text: clampText(variant.slots.badge?.trim() || tpl.badge, 24), x: M, y: photoY + 50, width: 264, fontSize: 28, bold: true, color: "#ffffff", align: "center" });
    shape({ shape: "ellipse", x: M, y: panelY, width: 72, height: 72, fill: accent });
    text({ text: brandInitials(brand), x: M, y: panelY + 16, width: 72, fontSize: 30, bold: true, color: "#ffffff", align: "center" });
    const heroBrand = fitArtworkText(brand, { width: CW - 92, fontSize: 36, minFontSize: 24, maxLines: 1 });
    heading({ text: heroBrand.text, x: M + 92, y: panelY + 14, width: CW - 92, fontSize: heroBrand.fontSize, bold: true, color: fg });
    const heroHeadline = fitArtworkText(headline, {
      width: CW, fontSize: headline.length > 52 ? 44 : headline.length > 36 ? 52 : 60,
      minFontSize: 36, maxLines: 2,
    });
    const hfs = heroHeadline.fontSize;
    const headlineY = panelY + 104;
    const headlineBottom = headlineY + heroHeadline.lines * Math.round(hfs * 1.18);
    heading({ text: heroHeadline.text, x: M, y: headlineY, width: CW, fontSize: hfs, bold: true, color: fg });
    const bodyY = headlineBottom + 16;
    const bodyFits = body && bodyY + lines(clampText(body, 64), CW, 34) * 42 <= (tpl.format === "reel" ? 1384 : H - 238) - 24;
    if (bodyFits) text({ text: clampText(body, 64), x: M, y: bodyY, width: CW, fontSize: 34, color: fg });
    const ctaW2 = Math.min(CW, 120 + cta.length * 22);
    // Pill always below headline/body, never fixed over it; attribution
    // gets its own full-width line under the pill.
    const contentBottom = bodyFits ? bodyY + lines(clampText(body, 64), CW, 34) * 42 : headlineBottom;
    const ctaReserve = tpl.format === "reel" ? 1384 : H - 238;
    const ctaY = Math.min(Math.max(contentBottom + 24, ctaReserve - 40), ctaReserve);
    shape({ shape: "rect", x: M, y: ctaY, width: ctaW2, height: 72, fill: accent, cornerRadius: 36 });
    text({ text: cta, x: M, y: ctaY + 16, width: ctaW2, fontSize: 34, bold: true, color: "#ffffff", align: "center" });
    if (options.imageSource === "stock" || options.imageSource === "ai" || options.imageSource === "placeholder")
      text({ text: /photo by/i.test(variant.slots.photo) ? `${variant.slots.photo} · Not official content` : "Sample imagery · Not official content", x: M, y: ctaY + 92, width: CW, fontSize: 26, color: fg, align: "left" });
    return { name: `${brand} — ${tpl.name}`.slice(0, 80), width: W, height: H,
      background: { kind: "solid", color: bg }, photoRect: { x: 0, y: photoY, width: W, height: photoH }, steps };
  }
  // Brand row: monogram disc + brand name — present on every layout so the
  // rendered post visibly reads as a designed template, not a plain photo.
  shape({ shape: "ellipse", x: M, y: brandY, width: 84, height: 84, fill: accent });
  text({ text: brandInitials(brand), x: M, y: brandY + 20, width: 84, fontSize: 34, bold: true, color: "#ffffff", align: "center" });
  const brandFit = fitArtworkText(brand, { width: CW - 380, fontSize: 38, minFontSize: 24, maxLines: 1 });
  heading({ text: brandFit.text, x: M + 108, y: brandY + 18, width: CW - 380, fontSize: brandFit.fontSize, bold: true, color: fg });
  const badge = clampText(variant.slots.badge?.trim() || tpl.badge, 24);
  shape({ shape: "rect", x: W - M - 264, y: brandY + 8, width: 264, height: 64, fill: accent, cornerRadius: 32 });
  text({ text: badge, x: W - M - 264, y: brandY + 22, width: 264, fontSize: 28, bold: true, color: "#ffffff", align: "center" });
  shape({ shape: "rect", x: M, y: brandY + 112, width: 160, height: 10, fill: accent, cornerRadius: 5 });

  const photoH = tpl.format === "reel" ? 440 : layout === "carousel-list" || layout === "checklist" ? 240 : tpl.format === "carousel" ? 300 : 420;
  const photoY = brandY + 156;
  const showPhoto = !["quote", "editorial", "myth-fact"].includes(layout);
  const halfW = Math.round((CW - 24) / 2);
  const photoRect = !showPhoto ? null
    : layout === "before-after" ? { x: M + halfW + 24, y: photoY, width: halfW, height: photoH }
    : { x: M, y: photoY, width: CW, height: photoH };
  if (layout === "before-after") {
    shape({ shape: "rect", x: M, y: photoY, width: halfW, height: photoH, fill: accent, cornerRadius: 32 });
    text({ text: "BEFORE", x: M, y: photoY + photoH - 64, width: halfW, fontSize: 32, bold: true, color: "#ffffff", align: "center" });
    text({ text: "AFTER →", x: M + halfW + 24, y: photoY + photoH + 8, width: halfW, fontSize: 28, bold: true, color: accent, align: "center" });
  }
  if (photoRect) {
    shape({ shape: "rect", ...photoRect, fill: accent, cornerRadius: 32 });
    if (!options.hasPhoto) {
      text({
        text: options.imageSource === "ai" ? "AI image" : variant.slots.photo || "Add your photo",
        x: photoRect.x + 24, y: photoY + photoH - 84, width: photoRect.width - 48, fontSize: 32, bold: true, color: "#ffffff",
      });
    }
  }

  const hs = tpl.format === "carousel" ? 64 : headline.length <= 28 ? 92 : headline.length <= 48 ? 74 : 60;
  const lines = (text: string, width: number, fontSize: number) =>
    Math.max(1, Math.ceil(text.length / Math.max(8, width / (fontSize * 0.58))));
  let y = showPhoto ? photoY + photoH + 56 : brandY + 256;
  if (layout === "quote") {
    text({ text: "“", x: M, y: brandY + 236, width: CW, fontSize: 150, bold: true, color: accent, align: "center" });
    y = brandY + 436;
  }
  if (layout === "announcement") shape({ shape: "rect", x: M, y: y - 18, width: CW, height: 16, fill: accent, cornerRadius: 8 });
  if (layout === "proof") text({ text: "★★★★★", x: M, y: y - 8, width: CW, fontSize: 44, bold: true, color: accent });
  if (layout === "countdown") {
    shape({ shape: "ellipse", x: W - M - 200, y: y - 24, width: 200, height: 200, fill: accent });
    text({ text: badge, x: W - M - 200, y: y + 52, width: 200, fontSize: 30, bold: true, color: "#ffffff", align: "center" });
  }
  if (layout === "myth-fact") {
    shape({ shape: "rect", x: M, y: y - 24, width: CW, height: 300, fill: accent, cornerRadius: 32 });
    text({ text: "MYTH", x: M + 40, y: y + 8, width: CW - 80, fontSize: 34, bold: true, color: "#ffffff" });
    const mythFit = fitArtworkText(headline, { width: CW - 80, fontSize: 58, minFontSize: 36, maxLines: 3 });
    heading({ text: mythFit.text, x: M + 40, y: y + 64, width: CW - 80, fontSize: mythFit.fontSize, bold: true, color: "#ffffff" });
    text({ text: "FACT", x: M, y: y + 316, width: CW, fontSize: 34, bold: true, color: accent });
  } else {
    const headlineFit = fitArtworkText(headline, {
      width: layout === "countdown" ? CW - 224 : CW,
      fontSize: layout === "editorial" ? hs + 16 : hs, minFontSize: 40, maxLines: 3,
    });
    heading({
      text: headlineFit.text, x: M, y: layout === "proof" ? y + 56 : y,
      width: layout === "countdown" ? CW - 224 : CW, fontSize: headlineFit.fontSize,
      bold: true, color: fg, align: layout === "quote" ? "center" : "left",
    });
    y += headlineFit.lines * Math.round(headlineFit.fontSize * 1.18) + (layout === "proof" ? 84 : 28);
  }
  if (layout === "myth-fact") y += 392;
  if (body) {
    const items = layout === "carousel-list" || layout === "checklist" || layout === "lead-magnet"
      ? splitChecklistItems(body) : [];
    if (items.length) {
      // 2-column checklist so a square carousel cover stays filled, not sparse,
      // and never collides with the bottom CTA pill.
      items.forEach((item, i) => {
        const colX = M + (i % 2) * Math.round(CW / 2), rowY = y + Math.floor(i / 2) * 76;
        shape({ shape: "ellipse", x: colX, y: rowY, width: 52, height: 52, fill: accent });
        text({ text: String(i + 1), x: colX, y: rowY + 7, width: 52, fontSize: 28, bold: true, color: "#ffffff", align: "center" });
        text({ text: clampText(item, 24), x: colX + 72, y: rowY + 4, width: Math.round(CW / 2) - 72, fontSize: 38, bold: true, color: fg });
      });
      y += Math.ceil(items.length / 2) * 76 + 16;
    } else {
      text({ text: body, x: M, y, width: CW, fontSize: 40, color: fg, align: layout === "quote" ? "center" : "left" });
      y += lines(body, CW, 40) * 54 + 24;
    }
  }
  if (tpl.format === "carousel" && !body) {
    text({ text: "Swipe for the details →", x: M, y, width: CW, fontSize: 42, bold: true, color: accent });
  }
  if (price) {
    // Price slot only ever carries a truth-gated, provenanced price.
    shape({ shape: "ellipse", x: W - M - 210, y: Math.min(y, H - 330), width: 190, height: 190, fill: accent });
    text({ text: price, x: W - M - 210, y: Math.min(y, H - 330) + 62, width: 190, fontSize: 52, bold: true, color: "#ffffff", align: "center" });
  }

  // CTA pill + format footer anchored to the bottom edge.
  const ctaW = Math.min(CW, 120 + cta.length * 22);
  const ctaY = tpl.format === "reel" ? 1400 : tpl.format === "post" ? H - 210 : H - 168;
  shape({ shape: "rect", x: M, y: ctaY, width: ctaW, height: 72, fill: accent, cornerRadius: 36 });
  text({ text: cta, x: M, y: ctaY + 16, width: ctaW, fontSize: 34, bold: true, color: "#ffffff", align: "center" });
  if (tpl.format === "reel") { // fill full frame below grid crop, caption-safe
    shape({ shape: "rect", x: 0, y: 1620, width: W, height: 300, fill: accent });
    text({ text: brand, x: M, y: 1736, width: CW, fontSize: 40, bold: true, color: "#ffffff", align: "center" });
  }
  const footer = tpl.format === "carousel" ? `1 / ${tpl.slides}  ›`
    : tpl.format === "reel" ? "▶ Reel · captions on" : "";
  if (footer) text({ text: footer, x: W - M - 320, y: ctaY + 16, width: 320, fontSize: 32, bold: true, color: accent, align: "right" });
  // AI label with a real photo is drawn by the adapter AFTER compositing the
  // photo into photoRect, otherwise the photo would cover the label.

  return {
    name: `${brand} — ${tpl.name}`.slice(0, 80), width: W, height: H,
    background: { kind: "solid", color: bg }, photoRect, steps,
  };
}
