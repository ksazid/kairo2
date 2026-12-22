/**
 * Template-first restaurant pipeline (Predis/Viralyc lesson): finished visual
 * first. Layered templates with AI-editable slots; the model/deterministic
 * filler may only fill slots from CONFIRMED facts. Truth gate blocks any
 * price without channel+date and any claim word not present in confirmed
 * facts. Media priority: owner photo > licensed stock > labelled placeholder.
 */
import { pricedFactsFromValue } from "./typed-fact";
import { currenciesIn, expectedCurrencyForGeography, suppressPriceFragments } from "./extraction-quality-gate";
export type TemplateFormat = "post" | "carousel" | "reel";
export type SlotKind = "headline" | "body" | "price" | "cta" | "photo" | "brand" | "badge";
export type TemplateLayout = "full-bleed" | "split" | "editorial" | "price-badge" | "carousel-list" | "quote"
  | "checklist" | "before-after" | "announcement" | "countdown" | "proof" | "lead-magnet" | "myth-fact" | "tip" | "photo-hero";
export type TemplateGoal = "hero" | "question" | "checklist" | "before-after" | "offer" | "proof" | "announcement"
  | "tip" | "myth-fact" | "weekend" | "first-visit" | "tour" | "quote" | "countdown" | "lead-magnet" | "footfall" | "saves" | "conversion";
export type TemplateSector = "all" | "restaurant" | "retail-fashion" | "salon-clinic" | "real-estate" | "fitness-coach" | "bike-auto" | "hotel-experience" | "professional-services" | "education";
export type SlotRule = "price-channel-date" | "proof-evidence" | "event-date-evidence" | "photo-replaceable" | "ai-labelled" | "photo-required" | "sample-imagery-label";
export interface TemplateLayer { id: string; kind: SlotKind; aiEditable: boolean; }
export interface RestaurantTemplate {
  id: string; name: string; format: TemplateFormat; hook: string;
  width: number; height: number; slides: number; layers: TemplateLayer[]; layout: TemplateLayout;
  palette: { bg: string; fg: string; accent: string };
  goal: TemplateGoal; sectors: TemplateSector[]; slotRules: SlotRule[];
  /** Server-safe font pair: families aliased to DejaVu in the Canvix container. */
  fontPair: { heading: string; body: string }; badge: string;
}
const L = (kind: SlotKind, aiEditable = true): TemplateLayer => ({ id: kind, kind, aiEditable });
const layers = (): TemplateLayer[] => [L("brand", false), L("photo", false), L("badge"), L("headline"), L("body"), L("price"), L("cta")];
const P = [
  { bg: "#faf7f2", fg: "#1c1a17", accent: "#c2410c" },
  { bg: "#1c1a17", fg: "#faf7f2", accent: "#ea580c" },
  { bg: "#fef3c7", fg: "#451a03", accent: "#b45309" },
  { bg: "#ecfdf5", fg: "#022c22", accent: "#047857" },
];
const FONT_PAIRS = [
  { heading: "Poppins", body: "Inter" }, { heading: "Montserrat", body: "Inter" },
  { heading: "Inter", body: "Inter" }, { heading: "Poppins", body: "Poppins" },
];
const ALL: TemplateSector[] = ["all", "restaurant", "retail-fashion", "salon-clinic", "real-estate", "fitness-coach", "bike-auto", "hotel-experience", "professional-services", "education"];
interface PoolSpec { layout: TemplateLayout; goal: TemplateGoal; sectors?: TemplateSector[]; badge: string; rules?: SlotRule[] }
const t = (id: string, name: string, format: TemplateFormat, hook: string, spec: PoolSpec, slides = 1, i = 0): RestaurantTemplate => ({
  id, name, format, hook, slides, layers: layers(), palette: P[i % P.length]!,
  layout: spec.layout, goal: spec.goal, sectors: spec.sectors ?? ALL, badge: spec.badge,
  slotRules: [...new Set<SlotRule>(["photo-replaceable", "ai-labelled", ...(spec.rules ?? [])])],
  fontPair: FONT_PAIRS[i % FONT_PAIRS.length]!,
  width: 1080, height: format === "post" ? 1350 : format === "carousel" ? 1080 : 1920,
});
const PRICE: SlotRule[] = ["price-channel-date"], PROOF: SlotRule[] = ["proof-evidence"], DATE: SlotRule[] = ["event-date-evidence"];
export const RESTAURANT_TEMPLATES: RestaurantTemplate[] = [
  // ── Post (16) ──
  t("hero-dish", "Hero product", "post", "{product} at {brand}", { layout: "full-bleed", goal: "hero", badge: "Hero" }, 1, 0),
  t("price-anchor", "Price anchor", "post", "{product} — {price}", { layout: "price-badge", goal: "offer", badge: "Offer", rules: PRICE }, 1, 1),
  t("weekend-plan", "Weekend plan", "post", "Weekend = {product}", { layout: "split", goal: "weekend", badge: "Weekend" }, 1, 2),
  t("first-time", "First time here", "post", "First time at {brand}?", { layout: "editorial", goal: "first-visit", badge: "First visit" }, 1, 3),
  t("chef-pick", "House pick", "post", "Start with {product}", { layout: "full-bleed", goal: "hero", badge: "House pick" }, 1, 0),
  t("location-pin", "Find us", "post", "{brand}, {location}", { layout: "split", goal: "footfall", badge: "Find us" }, 1, 1),
  t("question-hook", "Question hook", "post", "Craving {product}?", { layout: "quote", goal: "question", badge: "Your call" }, 1, 2),
  t("save-this", "Save this", "post", "Save this for your next {location} visit", { layout: "editorial", goal: "saves", badge: "Save this" }, 1, 3),
  t("checklist-post", "Checklist", "post", "Before you start: {product}", { layout: "checklist", goal: "checklist", badge: "Checklist" }, 1, 0),
  t("before-after", "Before / after", "post", "Before and after {product}", { layout: "before-after", goal: "before-after", badge: "Before · After", sectors: ["all", "salon-clinic", "fitness-coach", "real-estate", "retail-fashion", "bike-auto"] }, 1, 1),
  t("announcement", "Announcement", "post", "New at {brand}: {product}", { layout: "announcement", goal: "announcement", badge: "New" }, 1, 2),
  t("tip-of-day", "Tip of the day", "post", "One tip for {product}", { layout: "tip", goal: "tip", badge: "Tip" }, 1, 3),
  t("myth-fact", "Myth / fact", "post", "Myth or fact: {product}?", { layout: "myth-fact", goal: "myth-fact", badge: "Myth · Fact" }, 1, 0),
  t("testimonial-proof", "Customer proof", "post", "What customers say about {brand}", { layout: "proof", goal: "proof", badge: "Proof", rules: PROOF }, 1, 1),
  t("countdown-event", "Countdown / event", "post", "{product} at {brand} — save the date", { layout: "countdown", goal: "countdown", badge: "Save the date", rules: DATE }, 1, 2),
  t("lead-magnet", "Free guide", "post", "Free guide: {product} basics", { layout: "lead-magnet", goal: "lead-magnet", badge: "Free guide" }, 1, 3),
  // ── Carousel (12) ──
  t("menu-tour", "Tour", "carousel", "A tour of {brand}", { layout: "carousel-list", goal: "tour", badge: "Tour" }, 5, 0),
  t("three-picks", "Three picks", "carousel", "3 picks at {brand}", { layout: "carousel-list", goal: "hero", badge: "3 picks" }, 4, 1),
  t("how-to-order", "How to order", "carousel", "How to order at {brand}", { layout: "carousel-list", goal: "conversion", badge: "How to" }, 4, 2),
  t("dish-story", "Product story", "carousel", "The story of {product}", { layout: "carousel-list", goal: "tour", badge: "Story" }, 5, 3),
  t("visitor-guide", "Visitor guide", "carousel", "Visiting {location}? Start here", { layout: "carousel-list", goal: "first-visit", badge: "Guide" }, 5, 0),
  t("price-list", "Price list", "carousel", "{brand} prices, clearly", { layout: "carousel-list", goal: "offer", badge: "Prices", rules: PRICE }, 4, 1),
  t("spice-scale", "Pick your level", "carousel", "How do you like your {product}?", { layout: "carousel-list", goal: "question", badge: "Your level" }, 4, 2),
  t("checklist-carousel", "Checklist carousel", "carousel", "The {product} checklist", { layout: "checklist", goal: "checklist", badge: "Checklist" }, 5, 3),
  t("before-after-carousel", "Before / after carousel", "carousel", "Before, during, after: {product}", { layout: "before-after", goal: "before-after", badge: "Before · After", sectors: ["all", "salon-clinic", "fitness-coach", "real-estate", "bike-auto"] }, 4, 0),
  t("myth-fact-carousel", "Myth / fact carousel", "carousel", "3 myths about {product}", { layout: "myth-fact", goal: "myth-fact", badge: "Myth · Fact" }, 5, 1),
  t("proof-carousel", "Proof carousel", "carousel", "Proof, not promises: {brand}", { layout: "proof", goal: "proof", badge: "Proof", rules: PROOF }, 4, 2),
  t("lead-magnet-carousel", "Guide carousel", "carousel", "Your {product} starter guide", { layout: "lead-magnet", goal: "lead-magnet", badge: "Free guide" }, 6, 3),
  // ── Reel cover / storyboard (10) ──
  t("first-bite", "First bite", "reel", "First bite: {product}", { layout: "full-bleed", goal: "hero", badge: "Reel" }, 1, 1),
  t("kitchen-sounds", "Behind the scenes", "reel", "Sound on: {product}", { layout: "split", goal: "tour", badge: "BTS" }, 1, 0),
  t("plate-up", "Making of", "reel", "Making {product}", { layout: "split", goal: "tour", badge: "Making of" }, 1, 2),
  t("walk-in", "Walk in", "reel", "Walk into {brand}, {location}", { layout: "full-bleed", goal: "footfall", badge: "Walk in" }, 1, 3),
  t("order-this", "Order this", "reel", "Order this: {product}", { layout: "price-badge", goal: "conversion", badge: "Order", rules: PRICE }, 1, 1),
  t("tip-reel", "Quick tip reel", "reel", "60-second tip: {product}", { layout: "tip", goal: "tip", badge: "Tip" }, 1, 0),
  t("myth-fact-reel", "Myth / fact reel", "reel", "Stop believing this about {product}", { layout: "myth-fact", goal: "myth-fact", badge: "Myth · Fact" }, 1, 2),
  t("countdown-reel", "Countdown reel", "reel", "Counting down: {product}", { layout: "countdown", goal: "countdown", badge: "Soon", rules: DATE }, 1, 3),
  t("proof-reel", "Proof reel", "reel", "Real results at {brand}", { layout: "proof", goal: "proof", badge: "Proof", rules: PROOF }, 1, 1),
  t("checklist-reel", "Checklist reel", "reel", "Check these before {product}", { layout: "checklist", goal: "checklist", badge: "Checklist" }, 1, 0),
  // ── Photo-hero (Phase 2): photo top ~65%, clean panel below. Hard
  // eligibility: real image asset required (owner > licensed stock/AI
  // sample, always labelled). No image = text templates, never empty hero.
  t("photo-hero-post", "Photo hero", "post", "{product} at {brand}", { layout: "photo-hero", goal: "hero", badge: "Sample concept", rules: ["photo-required", "sample-imagery-label"] }, 1, 0),
  t("photo-hero-carousel", "Photo hero carousel", "carousel", "{product} at {brand}", { layout: "photo-hero", goal: "hero", badge: "Sample concept", rules: ["photo-required", "sample-imagery-label"] }, 4, 1),
  t("photo-hero-reel", "Photo hero reel cover", "reel", "{product} at {brand}", { layout: "photo-hero", goal: "hero", badge: "Sample concept", rules: ["photo-required", "sample-imagery-label"] }, 1, 2),
];
export const TEMPLATE_POOL_COUNTS = {
  total: RESTAURANT_TEMPLATES.length,
  post: RESTAURANT_TEMPLATES.filter((x) => x.format === "post").length,
  carousel: RESTAURANT_TEMPLATES.filter((x) => x.format === "carousel").length,
  reel: RESTAURANT_TEMPLATES.filter((x) => x.format === "reel").length,
};
/** Split checklist body copy into items. Separators: comma, semicolon,
 * middle dot, bullet •, pipe, newline. Leading list markers (1. 2) - •)
 * are stripped so numbered/bulleted copy renders as clean items. */
export function splitChecklistItems(body: string, max = 4): string[] {
  return body.split(/[,;·•|\n]/)
    .map((v) => v.trim().replace(/^(?:\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean).slice(0, max);
}
export interface ConfirmedOffer { name: string; price: string; channel?: string; observedDate?: string; }
export interface ConfirmedFacts {
  brandName: string; products: string[]; offers?: ConfirmedOffer[];
  location?: string; audience?: string; /** free confirmed text claims may rely on */
  confirmedText?: string;
  /** Confirmed event date (ISO or "12 Dec 2026") for countdown templates. */
  eventDate?: string;
  /** A real free guide/checklist exists — "Free guide" is never invented. */
  hasFreeGuide?: boolean;
  /** Before/after evidence exists (results/photos the owner confirmed). */
  beforeAfterEvidence?: boolean;
}
export interface TemplateMedia { source: "owner" | "stock" | "placeholder"; url?: string; label: string; }
export interface FilledVariant {
  templateId: string; format: TemplateFormat; variant: number; layout: TemplateLayout;
  slots: Record<SlotKind, string>; media: TemplateMedia;
  caption: string; truth: { pass: boolean; reasons: string[] };
}
const CLAIM_WORDS = ["best", "local", "award", "authentic", "famous", "number one", "#1", "fresh daily", "homemade"];
export function truthGate(text: string, facts: ConfirmedFacts): { pass: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const hay = `${facts.brandName} ${facts.products.join(" ")} ${facts.location ?? ""} ${facts.confirmedText ?? ""}`.toLowerCase();
  for (const w of CLAIM_WORDS) if (text.toLowerCase().includes(w) && !hay.includes(w)) reasons.push(`unsupported claim: ${w}`);
  const low = text.toLowerCase();
  if (/(\d\s*-?\s*star|rated\s+\d|customers? (love|say)|reviews? say|testimonial|\u2605)/.test(low)
      && !/(review|testimonial|rated|star|\u2605|quote)/.test(hay)) reasons.push("proof/testimonial without evidence");
  if (/\d+%\s*off/.test(low) && !(facts.offers ?? []).some((o) => o.channel && o.observedDate))
    reasons.push("discount without channel+date provenance");
  /* Every price token binds to its own provenanced priced fact.
     OLD PATH DISABLED 2026-12-22: any one provenanced price in the
     text passed the whole copy, so "EUR 25/45" with only EUR 25
     confirmed let EUR 45 through (and the reverse pairing failed
     unpredictably by template). Currency equivalence is handled
     by pricedFactsFromValue normalising to EUR/GBP/USD amounts. */
  /* Save truth gate (fresh 35013b5): multi-currency / truncated
     price splice in the whole saved draft fails even when one
     price is provenanced. OLD PATH DISABLED 2026-12-22: per-price
     provenance binding only, EUR+GBP splice saved. */
  if (currenciesIn(text).length >= 2)
    reasons.push("price garble: multi-currency fragment in copy");
  if (/\b[A-Z]{1,2}\s*[—–-]\s*(?:EUR|€|GBP|£|USD|\$)\s?\d/.test(text))
    reasons.push("price garble: truncated fragment before price in copy");
  const textPrices = pricedFactsFromValue(text);
  if (textPrices.length) {
    const provenanced = new Set((facts.offers ?? [])
      .filter((o) => o.channel && o.observedDate)
      .flatMap((o) => pricedFactsFromValue(`${o.name} ${o.price}`).map((x) => `${x.currency}:${x.amount}`)));
    const unbound = textPrices.filter((x) => !provenanced.has(`${x.currency}:${x.amount}`));
    if (unbound.length)
      reasons.push(`price without channel+date provenance: ${[...new Set(unbound.map((x) => x.price))].join(", ")}`);
  }
  return { pass: reasons.length === 0, reasons };
}
export function pickMedia(owner?: string, stock?: string): TemplateMedia {
  if (owner) return { source: "owner", url: owner, label: "Owner photo" };
  if (stock) return { source: "stock", url: stock, label: "Sample imagery · Licensed stock" };
  return { source: "placeholder", label: "Add your photo" };
}
const fill = (s: string, f: ConfirmedFacts, product: string, price: string) =>
  // No confirmed location: drop the slot, never invent "near you".
  s.replaceAll("{brand}", f.brandName).replaceAll("{product}", product)
   .replace(/,\s*\{location\}/g, f.location ? `, ${f.location}` : "")
   .replace(/\{location\}\s+/g, f.location ? `${f.location} ` : "")
   .replaceAll("{location}", f.location ?? "").replaceAll("{price}", price)
   .replace(/\s+/g, " ").replace(/\s+([?.!,])/g, "$1").trim();

export function fillTemplate(
  templateId: string, facts: ConfirmedFacts,
  media: { owner?: string; stock?: string } = {},
): FilledVariant[] {
  const tpl = RESTAURANT_TEMPLATES.find((x) => x.id === templateId);
  if (!tpl) throw new Error(`unknown template ${templateId}`);
  // Generation-time suppression (fresh 1df7f11), same as freePosts:
  // foreign/multi-currency fragments never compose into a variant.
  // OLD PATH DISABLED: raw confirmed product/price filled slots,
  // truth gate then blocked some variants and passed others.
  const expectedCurrency = expectedCurrencyForGeography(facts.location);
  const clean = (text: string) => suppressPriceFragments(text, expectedCurrency);
  const product = clean(facts.products[0] ?? "");
  const offer = (facts.offers ?? []).find((o) => o.channel && o.observedDate);
  const price = offer ? clean(offer.price) : "";
  const hooks = [tpl.hook, `Try the ${product}`, product ? `${product}, done properly` : tpl.hook];
  return hooks.map((hook, i) => {
    const headline = clean(product ? fill(hook, facts, product, price || "ask us").replace(/^./, (c) => c.toUpperCase()) : facts.brandName);
    const body = clean(tpl.format === "carousel" && facts.products.length > 1 ? facts.products.slice(0, 4).join("; ") : facts.location ?? facts.audience ?? "");
    const caption = clean(body && !headline.toLowerCase().includes(body.toLowerCase()) ? `${headline}. ${body}.` : `${headline}.`);
    const truth = truthGate(`${headline} ${caption} ${price}`, facts);
    if (!product) truth.reasons.push("no confirmed product"), truth.pass = false;
    if (tpl.slotRules.includes("price-channel-date") && !price)
      truth.reasons.push("no provenanced price"), truth.pass = false;
    // Fill gates: free / before-after / location / reel media are never
    // invented to fill a slot.
    if ((tpl.goal === "lead-magnet" || /\bfree\b/i.test(`${tpl.badge} ${headline}`))
        && !facts.hasFreeGuide && !/\bfree\b/i.test(facts.confirmedText ?? ""))
      truth.reasons.push("free guide claim needs a confirmed free guide"), truth.pass = false;
    if (tpl.layout === "before-after"
        && !(facts.beforeAfterEvidence || /\bbefore\b[^.]{0,40}\bafter\b/i.test(facts.confirmedText ?? ""))
        )
      truth.reasons.push("before/after template needs confirmed before/after evidence"), truth.pass = false;
    if (tpl.layout === "before-after" && pickMedia(media.owner, media.stock).source === "placeholder")
      truth.reasons.push("before/after template needs owner media"), truth.pass = false;
    if (tpl.hook.includes("{location}") && !facts.location)
      truth.reasons.push("location template needs a confirmed location"), truth.pass = false;
    if (tpl.slotRules.includes("photo-required") && pickMedia(media.owner, media.stock).source === "placeholder")
      truth.reasons.push("photo-hero template needs an owner photo or licensed stock/AI sample image"), truth.pass = false;
    if (tpl.format === "reel" && pickMedia(media.owner, media.stock).source === "placeholder")
      truth.reasons.push("reel needs owner photo/video media — use a carousel/post fallback or add media"), truth.pass = false;
    if (tpl.slotRules.includes("proof-evidence")
        && !/(review|testimonial|rated|star|quote)/i.test(facts.confirmedText ?? ""))
      truth.reasons.push("proof template needs review/testimonial evidence"), truth.pass = false;
    if (tpl.slotRules.includes("event-date-evidence")
        && !facts.eventDate
        && !/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i.test(facts.confirmedText ?? ""))
      truth.reasons.push("countdown template needs a confirmed event date"), truth.pass = false;
    return {
      templateId, format: tpl.format, variant: i + 1, layout: tpl.layout, media: pickMedia(media.owner, media.stock),
      slots: { brand: facts.brandName, photo: pickMedia(media.owner, media.stock).label, headline, body, price, cta: "Visit us", badge: tpl.badge },
      caption, truth,
    };
  });
}
