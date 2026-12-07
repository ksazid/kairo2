import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp, { type OverlayOptions } from "sharp";
import { DomainValidationError } from "@kairo/domain";
import type { CarouselPlan } from "@kairo/domain/creative-formats";
import {
  carouselSourceFingerprint,
  type CarouselRendererPort,
  type CreativeTextLayoutMetric,
  type NormalizedCreativeRenderTheme,
  type RenderedCreativeArtifact,
} from "@kairo/worker/creative-renderer";

export const EDITORIAL_CAROUSEL_VERSION = "kairo-editorial-barlow-v1";
export const EDITORIAL_HEADING = "Barlow Condensed";
export const EDITORIAL_BODY = "Barlow";

const headingFile = fileURLToPath(new URL("../assets/fonts/BarlowCondensed-Bold.ttf", import.meta.url));
const bodyFile = fileURLToPath(new URL("../assets/fonts/Barlow-Medium.ttf", import.meta.url));
const font = { heading: { name: "Barlow Condensed Bold", file: headingFile }, body: { name: "Barlow Medium", file: bodyFile } };
const safe = { x: 78, y: 76, width: 924, height: 1198 };
const panel = { x: 78, y: 792, width: 924, height: 454 };
const colors = (rgb: readonly [number, number, number]) => `#${rgb.map(v => v.toString(16).padStart(2, "0")).join("")}`;
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const markup = (input: string) => input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const sameCopy = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/gu, " ") === b.trim().toLowerCase().replace(/\s+/gu, " ");

// Explicitly supported by both vendored faces. Fail closed rather than publish missing glyph boxes.
const supported = /^[\n\x20-\x7e\u00a0-\u0113\u0116-\u012b\u012d-\u0131\u0133-\u0137\u0139-\u013e\u0140-\u0148\u014a-\u014d\u014f-\u017e\u2010\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2032\u2033\u20ac\u2122]+$/u;

let fontsReady: Promise<void> | undefined;
function registerFonts(): Promise<void> {
  // Register both vendored faces once, in order, before measuring any content.
  // Pango's matching can otherwise change after the first face registration.
  fontsReady ??= (async () => {
    for (const face of Object.values(font)) {
      await sharp({ text: { text: "Kairo 01", font: `${face.name} 32`, fontfile: face.file, dpi: 72 } }).png().toBuffer();
    }
  })();
  return fontsReady;
}

export async function prepareEditorialPhoto(bytes: Uint8Array, mimeType: string, background: readonly [number, number, number]) {
  const format = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" }[mimeType];
  try {
    const photo = sharp(Buffer.from(bytes), { limitInputPixels: 24_000_000, failOn: "warning" });
    const details = await photo.metadata();
    if (!format || details.format !== format || (details.pages ?? 1) !== 1) throw new Error("Unsupported photo");
    return await photo.rotate().resize(panel.width, panel.height, { fit: "contain", background: colors(background) })
      .flatten({ background: colors(background) }).toColourspace("srgb").png({ palette: false }).toBuffer();
  } catch {
    throw new DomainValidationError("Editorial Cards needs a readable, still JPEG, PNG or WebP photo under 24 megapixels.");
  }
}

export async function prepareEditorialCarousel(plan: CarouselPlan, theme: NormalizedCreativeRenderTheme, photos: readonly (Buffer | null)[] = []): Promise<CarouselRendererPort> {
  if (theme.width !== 1080 || theme.height !== 1350) throw new DomainValidationError("Editorial Cards requires the 1080 × 1350 carousel preset.");
  if (photos.length && photos.length !== plan.slides.length) throw new Error("Editorial photos do not match the slide set");
  const identities = photos.map(photo => photo ? sha256(photo) : null);
  if (JSON.stringify(identities.some(Boolean) ? identities : []) !== JSON.stringify(theme.carouselPhotoFingerprints ?? [])) {
    throw new Error("Editorial photos do not match their render identities");
  }
  await registerFonts();
  const sourceFingerprint = carouselSourceFingerprint(plan, theme, EDITORIAL_CAROUSEL_VERSION);
  const artifacts: RenderedCreativeArtifact[] = [];
  for (const [index, slide] of plan.slides.entries()) {
    const final = index === plan.slides.length - 1;
    const cover = index === 0;
    const fg = colors(theme.foreground), bg = colors(theme.background), accent = colors(theme.accent);
    const overlays: OverlayOptions[] = [];
    const metrics: CreativeTextLayoutMetric[] = [];
    const photo = photos[index];
    const textBottom = photo ? 762 : 910;
    let y = cover ? 225 : 201;
    async function add(copy: string, role: CreativeTextLayoutMetric["role"], sizes: number[], maxHeight: number) {
      if (!supported.test(copy)) throw new DomainValidationError(`Slide ${index + 1} has characters not supported by the Editorial Cards fonts. Edit the slide text or use Classic.`);
      const heading = role === "headline" || role === "cover";
      const chosen = heading ? font.heading : font.body;
      const color = role === "cover" || role === "cta" ? accent : fg;
      const available = Math.min(maxHeight, textBottom - y);
      if (available < 1) throw new DomainValidationError(`Shorten slide ${index + 1} to fit Editorial Cards.`);
      for (const size of sizes) {
        const { data, info } = await sharp({ text: { text: `<span foreground="${color}">${markup(copy)}</span>`, font: `${chosen.name} ${size}`, fontfile: chosen.file, width: safe.width, dpi: 72, rgba: true, wrap: "word-char" } }).png().toBuffer({ resolveWithObject: true });
        if (info.height > available || info.width > safe.width) continue;
        overlays.push({ input: data, left: safe.x, top: y });
        metrics.push({ role, alignment: "left", lineCount: Math.max(1, Math.ceil(info.height / (size * 1.15))), characterCount: copy.length, x: safe.x, y, width: info.width, height: info.height });
        y += info.height + (heading ? 36 : 28);
        return;
      }
      throw new DomainValidationError(`Shorten the ${role === "cta" ? "call to action" : role} on slide ${index + 1}; Editorial Cards keeps a readable type size.`);
    }
    if (cover) await add(plan.coverHook, "cover", [152, 128, 104, 84], 420);
    if (!cover || !sameCopy(plan.coverHook, slide.headline)) await add(slide.headline, "headline", [130, 110, 92, 76], 350);
    await add(slide.body, "body", [57, 50, 44], final ? 250 : 325);
    if (final && !sameCopy(plan.cta, slide.body) && !sameCopy(plan.cta, slide.headline)) await add(plan.cta, "cta", [49, 44, 40], 145);

    // Non-photographic geometric panel; do not insert invented or unlicensed imagery.
    const progress = Math.round(safe.width * ((index + 1) / plan.slides.length));
    const motif = cover
      ? '<path d="M92 1212V987H330M750 987H988V1212" fill="none" stroke-width="4"/><path d="M397 1100H683M637 1054L683 1100L637 1146" fill="none" stroke-width="7"/>'
      : final
        ? '<path d="M120 1125H590M640 1125H960M914 1080L960 1125L914 1170" fill="none" stroke-width="7"/>'
        : '<path d="M110 1010H356V1200H110ZM724 1010H970V1200H724Z" fill="none" stroke-width="4"/><path d="M430 1105H653M609 1065L653 1105L609 1145" fill="none" stroke-width="6"/>';
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="${bg}"/><rect x="78" y="88" width="924" height="6" fill="${fg}" opacity=".22"/><rect x="78" y="88" width="${progress}" height="6" fill="${accent}"/><rect x="78" y="952" width="924" height="294" rx="22" fill="${accent}" opacity=".12"/><g stroke="${accent}" opacity=".82" stroke-linecap="round" stroke-linejoin="round">${motif}</g></svg>`);
    const step = await sharp({ text: { text: `<span foreground="${accent}">${String(index + 1).padStart(2, "0")}</span>`, font: `${font.heading.name} 46`, fontfile: headingFile, dpi: 72, rgba: true } }).png().toBuffer();
    overlays.push({ input: step, left: 78, top: 118 });
    if (photo) overlays.push({ input: photo, left: panel.x, top: panel.y });
    // libvips composites in RGBA even over an opaque SVG; the shared thumbnail
    // and publishing contract accepts an 8-bit RGB PNG only.
    const composed = await sharp(svg).composite(overlays).png().toBuffer();
    const bytes = await sharp(composed).removeAlpha().toColourspace("srgb").png({ palette: false }).toBuffer();
    artifacts.push({
      role: "carousel-slide", filename: `carousel-${String(index + 1).padStart(2, "0")}.png`, contentType: "image/png",
      bytes, sha256: sha256(bytes), supportingClaimIds: [...slide.supportingClaimIds], index,
      layoutMetrics: {
        canvas: { width: theme.width, height: theme.height }, safeArea: safe,
        palette: { background: theme.background, foreground: theme.foreground, accent: theme.accent },
        text: metrics, textOccupiedRatio: metrics.reduce((sum, item) => sum + item.width * item.height, 0) / (theme.width * theme.height),
        logoPlacement: theme.logoPlacement, headingFontLabel: EDITORIAL_HEADING, bodyFontLabel: EDITORIAL_BODY,
      },
    });
  }
  return {
    version: EDITORIAL_CAROUSEL_VERSION,
    render(currentPlan, currentTheme) {
      if (carouselSourceFingerprint(currentPlan, currentTheme, EDITORIAL_CAROUSEL_VERSION) !== sourceFingerprint) {
        throw new Error("Editorial render does not match the checked carousel draft");
      }
      return { format: "carousel", rendererVersion: EDITORIAL_CAROUSEL_VERSION, sourceFingerprint, artifacts };
    },
  };
}
