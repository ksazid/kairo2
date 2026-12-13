/**
 * Template-first restaurant pipeline (Predis/Viralyc lesson): finished visual
 * first. Layered templates with AI-editable slots; the model/deterministic
 * filler may only fill slots from CONFIRMED facts. Truth gate blocks any
 * price without channel+date and any claim word not present in confirmed
 * facts. Media priority: owner photo > licensed stock > labelled placeholder.
 */
export type TemplateFormat = "post" | "carousel" | "reel";
export type SlotKind = "headline" | "body" | "price" | "cta" | "photo" | "brand";
export type TemplateLayout = "full-bleed" | "split" | "editorial" | "price-badge" | "carousel-list" | "quote";
export interface TemplateLayer { id: string; kind: SlotKind; aiEditable: boolean; }
export interface RestaurantTemplate {
  id: string; name: string; format: TemplateFormat; hook: string;
  width: number; height: number; slides: number; layers: TemplateLayer[]; layout: TemplateLayout;
  palette: { bg: string; fg: string; accent: string };
}
const L = (kind: SlotKind, aiEditable = true): TemplateLayer => ({ id: kind, kind, aiEditable });
const layers = (): TemplateLayer[] => [L("brand", false), L("photo", false), L("headline"), L("body"), L("price"), L("cta")];
const P = [
  { bg: "#faf7f2", fg: "#1c1a17", accent: "#c2410c" },
  { bg: "#1c1a17", fg: "#faf7f2", accent: "#ea580c" },
  { bg: "#fef3c7", fg: "#451a03", accent: "#b45309" },
  { bg: "#ecfdf5", fg: "#022c22", accent: "#047857" },
];
const LAYOUTS: TemplateLayout[] = ["full-bleed", "price-badge", "split", "editorial", "full-bleed", "split", "quote", "editorial"];
const t = (id: string, name: string, format: TemplateFormat, hook: string, slides = 1, i = 0): RestaurantTemplate => ({
  id, name, format, hook, slides, layers: layers(), palette: P[i % P.length]!,
  layout: format === "carousel" ? "carousel-list" : LAYOUTS[(id.length + i) % LAYOUTS.length]!,
  width: 1080, height: format === "post" ? 1350 : format === "carousel" ? 1080 : 1920,
});
export const RESTAURANT_TEMPLATES: RestaurantTemplate[] = [
  t("hero-dish", "Hero dish", "post", "{product} at {brand}", 1, 0),
  t("price-anchor", "Price anchor", "post", "{product} — {price}", 1, 1),
  t("weekend-plan", "Weekend plan", "post", "Weekend = {product}", 1, 2),
  t("first-time", "First time here", "post", "First time at {brand}?", 1, 3),
  t("chef-pick", "House pick", "post", "Start with {product}", 1, 0),
  t("location-pin", "Find us", "post", "{brand}, {location}", 1, 1),
  t("question-hook", "Question hook", "post", "Craving {product}?", 1, 2),
  t("save-this", "Save this", "post", "Save this for your next {location} meal", 1, 3),
  t("menu-tour", "Menu tour", "carousel", "A tour of {brand}", 5, 0),
  t("three-picks", "Three picks", "carousel", "3 picks at {brand}", 4, 1),
  t("how-to-order", "How to order", "carousel", "How to order at {brand}", 4, 2),
  t("dish-story", "Dish story", "carousel", "The story of {product}", 5, 3),
  t("visitor-guide", "Visitor guide", "carousel", "Visiting {location}? Eat here", 5, 0),
  t("price-list", "Price list", "carousel", "{brand} prices, clearly", 4, 1),
  t("spice-scale", "Spice scale", "carousel", "How spicy do you like it?", 4, 2),
  t("first-bite", "First bite", "reel", "First bite: {product}", 1, 1),
  t("kitchen-sounds", "Kitchen sounds", "reel", "Sound on: {product}", 1, 0),
  t("plate-up", "Plate up", "reel", "Plating {product}", 1, 2),
  t("walk-in", "Walk in", "reel", "Walk into {brand}, {location}", 1, 3),
  t("order-this", "Order this", "reel", "Order this: {product}", 1, 1),
];

export interface ConfirmedOffer { name: string; price: string; channel?: string; observedDate?: string; }
export interface ConfirmedFacts {
  brandName: string; products: string[]; offers?: ConfirmedOffer[];
  location?: string; audience?: string; /** free confirmed text claims may rely on */
  confirmedText?: string;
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
  const priceMatch = text.match(/[€$£]\s?\d/);
  if (priceMatch) {
    const ok = (facts.offers ?? []).some((o) => o.channel && o.observedDate && text.includes(o.price));
    if (!ok) reasons.push("price without channel+date provenance");
  }
  return { pass: reasons.length === 0, reasons };
}
export function pickMedia(owner?: string, stock?: string): TemplateMedia {
  if (owner) return { source: "owner", url: owner, label: "Owner photo" };
  if (stock) return { source: "stock", url: stock, label: "Licensed stock" };
  return { source: "placeholder", label: "Add your dish photo" };
}
const fill = (s: string, f: ConfirmedFacts, product: string, price: string) =>
  s.replaceAll("{brand}", f.brandName).replaceAll("{product}", product)
   .replaceAll("{location}", f.location ?? "near you").replaceAll("{price}", price);

export function fillTemplate(
  templateId: string, facts: ConfirmedFacts,
  media: { owner?: string; stock?: string } = {},
): FilledVariant[] {
  const tpl = RESTAURANT_TEMPLATES.find((x) => x.id === templateId);
  if (!tpl) throw new Error(`unknown template ${templateId}`);
  const product = facts.products[0] ?? "";
  const offer = (facts.offers ?? []).find((o) => o.channel && o.observedDate);
  const price = offer ? offer.price : "";
  const hooks = [tpl.hook, `Try the ${product}`, product ? `${product}, done properly` : tpl.hook];
  return hooks.map((hook, i) => {
    const headline = product ? fill(hook, facts, product, price || "ask us").replace(/^./, (c) => c.toUpperCase()) : facts.brandName;
    const body = tpl.format === "carousel" && facts.products.length > 1 ? facts.products.slice(0, 4).join("; ") : facts.location ?? facts.audience ?? "";
    const caption = body && !headline.toLowerCase().includes(body.toLowerCase()) ? `${headline}. ${body}.` : `${headline}.`;
    const truth = truthGate(`${headline} ${caption} ${price}`, facts);
    if (!product) truth.reasons.push("no confirmed product"), truth.pass = false;
    if (tpl.id === "price-anchor" && !price) truth.reasons.push("no provenanced price"), truth.pass = false;
    return {
      templateId, format: tpl.format, variant: i + 1, layout: tpl.layout, media: pickMedia(media.owner, media.stock),
      slots: { brand: facts.brandName, photo: pickMedia(media.owner, media.stock).label, headline, body, price, cta: "Visit us" },
      caption, truth,
    };
  });
}
