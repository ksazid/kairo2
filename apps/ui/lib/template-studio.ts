import { truncateDisplayText } from "./ai-presentation";
import { dnaFromBrandFields, fillTemplateWithDna, selectTemplatesForBrand, type DnaField } from "@kairo/domain/brand-template-dna";

// Template Studio (lite) + WhatsApp intake pure logic.
// Catalog ids are exactly the backend-known template ids (RESTAURANT_TEMPLATES
// in @kairo/domain); sector/goal tags are gallery metadata only, so saving a
// draft always sends a template id the renderer accepts.
export type TemplateFormat = "post" | "carousel" | "reel";
export interface CatalogTemplate {
  id: string; label: string; format: TemplateFormat;
  sectors: string[]; goal: string; hint: string;
}
const t = (id: string, label: string, format: TemplateFormat, sectors: string[], goal: string, hint: string): CatalogTemplate =>
  ({ id, label, format, sectors, goal, hint });
export const TEMPLATE_CATALOG: CatalogTemplate[] = [
  t("hero-dish", "Hero product", "post", ["restaurant", "retail", "salon"], "Showcase", "One hero product, big and simple"),
  t("price-anchor", "Price anchor", "post", ["restaurant", "retail", "clinic"], "Offer", "Product with a clear, proven price"),
  t("weekend-plan", "Weekend plan", "post", ["restaurant", "hotel", "experience"], "Footfall", "Weekend reason to visit"),
  t("first-time", "First time here", "post", ["restaurant", "salon", "clinic", "fitness"], "New customers", "Welcome first-timers"),
  t("chef-pick", "House pick", "post", ["restaurant", "retail"], "Showcase", "The one to start with"),
  t("location-pin", "Find us", "post", ["restaurant", "retail", "salon", "clinic"], "Footfall", "Where you are, clearly"),
  t("question-hook", "Question hook", "post", ["restaurant", "fitness", "salon", "professional-services", "education"], "Engagement", "A question worth answering"),
  t("save-this", "Save this", "post", ["restaurant", "hotel", "experience", "retail"], "Saves", "Worth saving for later"),
  t("menu-tour", "Tour", "carousel", ["restaurant", "salon", "clinic", "retail"], "Showcase", "Walk through the range"),
  t("three-picks", "Three picks", "carousel", ["restaurant", "retail", "hotel"], "Showcase", "Three picks, one per slide"),
  t("how-to-order", "How to order", "carousel", ["restaurant", "retail"], "Conversion", "Remove ordering friction"),
  t("dish-story", "Product story", "carousel", ["restaurant", "retail", "experience"], "Trust", "The story behind it"),
  t("visitor-guide", "Visitor guide", "carousel", ["hotel", "experience", "restaurant"], "New customers", "Guide for visitors"),
  t("price-list", "Price list", "carousel", ["restaurant", "salon", "clinic", "fitness"], "Offer", "Prices, clearly (verify first)"),
  t("spice-scale", "Pick your level", "carousel", ["restaurant", "fitness", "salon"], "Engagement", "Choose-your-level prompt"),
  t("first-bite", "First bite", "reel", ["restaurant", "retail"], "Showcase", "First reaction, close up"),
  t("kitchen-sounds", "Behind the scenes", "reel", ["restaurant", "salon", "retail"], "Trust", "Real sounds, real work"),
  t("plate-up", "Making of", "reel", ["restaurant", "retail", "salon"], "Trust", "Watch it come together"),
  t("walk-in", "Walk in", "reel", ["restaurant", "hotel", "salon", "clinic"], "Footfall", "Walk through the door"),
  t("order-this", "Order this", "reel", ["restaurant", "retail"], "Conversion", "Direct call to order"),
  t("checklist-post", "Checklist", "post", ["all", "bike-auto", "fitness", "clinic", "real-estate"], "Checklist", "Numbered checks worth saving"),
  t("before-after", "Before / after", "post", ["salon", "clinic", "fitness", "real-estate", "bike-auto"], "Before-after", "Two panels, honest progress"),
  t("announcement", "Announcement", "post", ["all", "restaurant", "retail", "salon"], "Announcement", "New thing, clearly announced"),
  t("tip-of-day", "Tip of the day", "post", ["all", "fitness", "bike-auto", "clinic", "professional-services", "education"], "Tip", "One useful tip"),
  t("myth-fact", "Myth / fact", "post", ["all", "clinic", "fitness", "bike-auto"], "Myth-fact", "Myth panel, fact answer"),
  t("testimonial-proof", "Customer proof", "post", ["all", "salon", "clinic", "real-estate"], "Proof", "Only with real review evidence"),
  t("countdown-event", "Countdown / event", "post", ["all", "restaurant", "hotel", "experience"], "Countdown", "Save the date (confirmed date only)"),
  t("lead-magnet", "Free guide", "post", ["all", "fitness", "clinic", "real-estate"], "Lead magnet", "Free guide checklist"),
  t("checklist-carousel", "Checklist carousel", "carousel", ["all", "bike-auto", "fitness", "clinic", "professional-services", "education"], "Checklist", "Swipeable numbered checks"),
  t("before-after-carousel", "Before / after carousel", "carousel", ["salon", "clinic", "fitness", "real-estate", "bike-auto"], "Before-after", "Before, during, after"),
  t("myth-fact-carousel", "Myth / fact carousel", "carousel", ["all", "clinic", "fitness"], "Myth-fact", "Three myths, answered"),
  t("proof-carousel", "Proof carousel", "carousel", ["all", "salon", "real-estate"], "Proof", "Evidence slides only"),
  t("lead-magnet-carousel", "Guide carousel", "carousel", ["all", "fitness", "clinic", "real-estate"], "Lead magnet", "Starter guide, slide by slide"),
  t("tip-reel", "Quick tip reel", "reel", ["all", "fitness", "bike-auto"], "Tip", "60-second tip cover"),
  t("myth-fact-reel", "Myth / fact reel", "reel", ["all", "clinic", "fitness", "bike-auto"], "Myth-fact", "Stop believing this"),
  t("countdown-reel", "Countdown reel", "reel", ["all", "restaurant", "hotel", "experience"], "Countdown", "Counting down (confirmed date)"),
  t("proof-reel", "Proof reel", "reel", ["all", "salon", "fitness"], "Proof", "Real results, evidenced"),
  t("checklist-reel", "Checklist reel", "reel", ["all", "bike-auto", "fitness"], "Checklist", "Check these first"),
  t("photo-hero-post", "Photo hero", "post", ["clinic", "hotel", "restaurant", "real-estate", "salon", "fitness"], "Showcase", "Photo hero + clean panel (image required)"),
  t("photo-hero-carousel", "Photo hero carousel", "carousel", ["clinic", "hotel", "restaurant", "real-estate", "salon", "fitness"], "Showcase", "Photo cover + proof slides"),
  t("photo-hero-reel", "Photo hero reel cover", "reel", ["clinic", "hotel", "restaurant", "real-estate", "salon", "fitness"], "Showcase", "9:16 photo cover"),
];
export const SECTORS = [...new Set(TEMPLATE_CATALOG.flatMap((x) => x.sectors))].sort();

/** Brand-isolated Studio thumbnail: rendered live from the CURRENT brand
 *  only. The old pre-rendered /template-pool/*.svg thumbnails were baked
 *  with another brand's name/copy (TheDukeMan) and leaked into every
 *  brand's Studio — never reintroduce static sample-brand artwork. */
const THUMBNAIL_PALETTES = [
  { bg: "#faf7f2", fg: "#1c1a17", accent: "#c2410c" },
  { bg: "#1c1a17", fg: "#faf7f2", accent: "#ea580c" },
  { bg: "#ffffff", fg: "#202020", accent: "#646464" },
  { bg: "#fef3c7", fg: "#451a03", accent: "#b45309" },
  { bg: "#101014", fg: "#f4f3ef", accent: "#c2410c" },
] as const;
export function studioThumbnail(template: CatalogTemplate, brand: string) {
  let hash = 0;
  for (const ch of template.id) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  const name = brand.trim() || "Your brand";
  return {
    brand: name,
    monogram: monogram(name),
    headline: template.label,
    format: template.format,
    palette: THUMBNAIL_PALETTES[hash % THUMBNAIL_PALETTES.length]!,
  };
}

export interface StudioInitialInput {
  templateId?: string; headline?: string; body?: string; cta?: string;
  styleId?: string; replaceImage?: boolean;
}
/** Validate a Change-design deep link (first-week card → Studio). Unknown
 *  template/style ids are dropped, copy is length-capped. */
export function parseStudioInitial(params: {
  template?: string; headline?: string; caption?: string; cta?: string;
  style?: string; replace?: string;
}): StudioInitialInput | undefined {
  const templateId = TEMPLATE_CATALOG.some((x) => x.id === params.template) ? params.template : undefined;
  const headline = params.headline?.trim() ? truncateDisplayText(params.headline.trim(), 240) : undefined;
  if (!templateId && !headline) return undefined;
  return {
    ...(templateId ? { templateId } : {}),
    ...(headline ? { headline } : {}),
    ...(params.caption?.trim() ? { body: truncateDisplayText(params.caption.trim(), 300) } : {}),
    ...(params.cta?.trim() ? { cta: truncateDisplayText(params.cta.trim(), 80) } : {}),
    ...(["clean", "bold", "elegant", "playful", "dark"].includes(params.style ?? "")
      ? { styleId: params.style } : {}),
    ...(params.replace === "1" ? { replaceImage: true } : {}),
  };
}
export const GOALS = [...new Set(TEMPLATE_CATALOG.map((x) => x.goal))].sort();

export function filterTemplates(query: string, sector: string, goal: string, format: string): CatalogTemplate[] {
  const q = query.trim().toLowerCase();
  return TEMPLATE_CATALOG.filter((x) =>
    (!sector || x.sectors.includes(sector) || x.sectors.includes("all")) &&
    (!goal || x.goal === goal) &&
    (!format || x.format === format) &&
    (!q || `${x.label} ${x.id} ${x.goal} ${x.hint} ${x.sectors.join(" ")}`.toLowerCase().includes(q)));
}

export type LayerId = "photo" | "logo" | "badge" | "headline" | "body" | "price" | "cta";
export interface StudioLayer { id: LayerId; label: string; visible: boolean }
export const DEFAULT_LAYERS: StudioLayer[] = [
  { id: "photo", label: "Photo / placeholder", visible: true },
  { id: "logo", label: "Logo / monogram", visible: true },
  { id: "badge", label: "Badge / sticker", visible: true },
  { id: "headline", label: "Headline", visible: true },
  { id: "body", label: "Body", visible: true },
  { id: "price", label: "Price", visible: true },
  { id: "cta", label: "Call to action", visible: true },
];
/** Move a layer one step in stacking order; returns a new array, clamped. */
export function moveLayer(layers: StudioLayer[], id: LayerId, dir: -1 | 1): StudioLayer[] {
  const i = layers.findIndex((l) => l.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layers.length) return layers;
  const next = [...layers];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

export const FONT_PAIRS = [
  { id: "editorial", label: "Editorial serif + sans", heading: "Georgia, 'Times New Roman', serif", body: "system-ui, sans-serif" },
  { id: "bold", label: "Bold condensed + sans", heading: "'Arial Narrow', 'Helvetica Neue Condensed', sans-serif", body: "system-ui, sans-serif" },
  { id: "clean", label: "Clean sans pair", heading: "system-ui, sans-serif", body: "system-ui, sans-serif" },
  { id: "warm", label: "Warm rounded + sans", heading: "'Trebuchet MS', Verdana, sans-serif", body: "Verdana, system-ui, sans-serif" },
] as const;
export type FontPairId = typeof FONT_PAIRS[number]["id"];

export const BADGE_SHAPES = ["pill", "circle", "ribbon", "outline"] as const;
export type BadgeShape = typeof BADGE_SHAPES[number];
export const STICKERS = [
  { id: "none", label: "No sticker", glyph: "" },
  { id: "star", label: "Star", glyph: "★" },
  { id: "heart", label: "Heart", glyph: "♥" },
  { id: "spark", label: "Spark", glyph: "✦" },
  { id: "dot", label: "Dot", glyph: "●" },
] as const;
export type StickerId = typeof STICKERS[number]["id"];

/** Two-letter monogram from a brand name ("Naan Bar" -> "NB", "Kinnie" -> "K"). */
export function monogram(brand: string): string {
  const words = brand.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

export interface StudioDesign {
  templateId: string; styleId: string; headline: string; body: string;
  cta: string; price: string; badgeText: string; badgeShape: BadgeShape;
  sticker: StickerId; fontPair: FontPairId; logoMode: "monogram" | "name" | "none";
  focalX: number; focalY: number; zoom: number; layers: StudioLayer[];
}
export const brandTemplateKey = (brandId: string) => `kairo:brand-templates:${brandId}`;
export interface SavedBrandTemplate { name: string; savedAt: string; design: StudioDesign }

export function parseBrandTemplates(raw: string | null): SavedBrandTemplate[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is SavedBrandTemplate =>
      !!x && typeof x === "object" && typeof (x as SavedBrandTemplate).name === "string" &&
      typeof (x as SavedBrandTemplate).design?.templateId === "string" &&
      TEMPLATE_CATALOG.some((c) => c.id === (x as SavedBrandTemplate).design.templateId));
  } catch { return []; }
}
export function upsertBrandTemplate(list: SavedBrandTemplate[], entry: SavedBrandTemplate): SavedBrandTemplate[] {
  return [entry, ...list.filter((x) => x.name.toLowerCase() !== entry.name.toLowerCase())].slice(0, 24);
}

/** Caption folded from visible text layers so nothing edited is silently lost. */
export function studioCaption(d: StudioDesign): string {
  const vis = (id: LayerId) => d.layers.find((l) => l.id === id)?.visible;
  return [vis("headline") ? d.headline : "", vis("body") ? d.body : "",
    vis("price") && d.price.trim() ? d.price.trim() : "",
    vis("cta") && d.cta.trim() ? d.cta.trim() : ""].filter(Boolean).join("\n");
}
/** Honest record of preview-only choices, carried in the draft intent. */
export function studioIntent(d: StudioDesign, styleLabel: string): string {
  const order = d.layers.filter((l) => l.visible).map((l) => l.id).join(">");
  return `Template ${d.templateId} · ${styleLabel} · studio: font=${d.fontPair} badge=${d.badgeShape}:${d.badgeText || "-"} sticker=${d.sticker} logo=${d.logoMode} focal=${d.focalX},${d.focalY} zoom=${d.zoom} layers=${order}`;
}

/** Stock search is not connected (no provider key): suggestions are search
 *  phrases for the owner, never fetched or faked stock results. */
export function stockSearchPhrases(query: string, sector: string): string[] {
  const q = query.trim();
  if (!q) return [];
  return [q, `${q} close up`, sector ? `${q} ${sector}` : `${q} lifestyle`, `${q} natural light`];
}

// --- WhatsApp intake -------------------------------------------------------
/** Digits-only international number, or "" when it cannot be a wa.me target. */
export function normalizeWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "").replace(/^00/, "");
  return digits.length >= 7 && digits.length <= 15 ? digits : "";
}
export function whatsAppLink(rawNumber: string, message: string): string {
  const number = normalizeWhatsAppNumber(rawNumber);
  if (!number) return "";
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
export interface IntakeBriefInput {
  brand: string; kind: "photo" | "voice" | "text"; description: string;
  offer?: string; price?: string; cta?: string;
}
/** Draft brief text. Never invents a price/offer the owner did not type. */
export function intakeBrief(input: IntakeBriefInput): { title: string; caption: string } {
  const description = input.description.trim();
  const source = input.kind === "photo" ? "Photo brief" : input.kind === "voice" ? "Voice-note brief" : "WhatsApp brief";
  const title = truncateDisplayText(description.split(/[.!?\n]/)[0]?.trim() || `${source} for ${input.brand}`, 120);
  const caption = [description,
    input.offer?.trim() ? `Offer: ${input.offer.trim()}` : "",
    input.price?.trim() ? `Price (owner-stated, verify channel/date): ${input.price.trim()}` : "",
    input.cta?.trim() ? input.cta.trim() : "",
    `Source: ${source} typed into Kairo — attach the original ${input.kind === "voice" ? "voice note" : input.kind} before approving.`,
  ].filter(Boolean).join("\n");
  return { title, caption };
}

export interface RecommendedTemplate {
  template: CatalogTemplate;
  score: number;
  reasons: string[];
  headline: string;
  body: string;
  cta: string;
}
/** "Recommended for your brand": DNA selection (confirmed fields only)
 *  over the same catalog ids Studio saves. Proof/price templates are
 *  deprioritised by the domain scorer when evidence is missing, and the
 *  filled headline/body/CTA come from confirmed DNA — never suggested
 *  fields. With no confirmed DNA this is honestly sector-neutral. */
export function recommendedTemplates(
  brand: string,
  fields: DnaField[] = [],
  hasPhoto = false,
  count = 6,
): { items: RecommendedTemplate[]; confirmedFields: number; sector?: string } {
  const dna = dnaFromBrandFields(brand, fields, { colours: [], hasPhoto });
  const confirmedFields = fields.filter((f) => f.state === "confirmed" && f.value.trim()).length;
  const items = selectTemplatesForBrand(dna, { count: count * 2 })
    .flatMap(({ template, score, reasons }) => {
      const catalog = TEMPLATE_CATALOG.find((x) => x.id === template.id);
      if (!catalog) return [];
      const variant = fillTemplateWithDna(template.id, dna).find((v) => v.truth.pass) ?? fillTemplateWithDna(template.id, dna)[0];
      return [{
        template: catalog, score, reasons,
        headline: variant?.slots.headline ?? `${catalog.label} at ${brand}`,
        body: variant?.slots.body ?? "",
        cta: variant?.slots.cta ?? "Visit us",
      }];
    })
    .slice(0, count);
  return { items, confirmedFields, ...(dna.sector ? { sector: dna.sector } : {}) };
}
