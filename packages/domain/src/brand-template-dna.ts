/**
 * Brand DNA → template mapping layer.
 *
 * Dynamic, not static fill: confirmed Brand Brain (sector, audience, offers
 * with channel+date prices, voice phrases, pillars, proof/reviews,
 * competitors, approved examples, language) + Brand Kit (colours, monogram,
 * photos) drive WHICH pool template is chosen and HOW its slots are filled.
 * Canvix then creates a per-brand layered design from the pool JSON with the
 * brand palette/layout/copy — two brands, same goal, visibly different posts.
 *
 * Hard rule: only CONFIRMED DNA enters a slot. Unconfirmed/suggested fields
 * are dropped by dnaFromBrandFields, and the truth gate still runs on the
 * filled variant (price needs channel+date, proof needs evidence).
 */
import {
  RESTAURANT_TEMPLATES, fillTemplate, truthGate,
  type ConfirmedFacts, type ConfirmedOffer, type FilledVariant,
  type RestaurantTemplate, type TemplateFormat, type TemplateGoal, type TemplateSector,
} from "./restaurant-templates";
import { truncateAtWordBoundary } from "./brand-grounding";

export interface BrandDna {
  brandName: string;
  sector?: TemplateSector;
  audience?: string;
  products: string[];
  offers: ConfirmedOffer[];
  location?: string;
  /** Confirmed voice phrases, e.g. "explained simply". */
  voicePhrases: string[];
  pillars: string[];
  /** Confirmed proof text (reviews/testimonials) — empty means no proof claims. */
  proof: string[];
  competitors: string[];
  approvedExamples: string[];
  language?: string;
  objective?: "enquiries" | "footfall" | "saves" | "sales" | "followers";
  kit: { colours: string[]; hasPhoto: boolean; monogram?: string };
}
export interface DnaField { fieldKey: string; value: string; state: string }

const split = (v: string) => v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
const CHANNELS = ["instagram", "facebook", "bolt", "wolt", "website", "in-store", "in store", "menu", "whatsapp"];
const DATE_RE = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i;
export function sectorFromText(text: string): TemplateSector | undefined {
  const t = text.toLowerCase();
  // Professional services / education first: an audit firm mentioning
  // "mobility" or a language school with student accommodation must
  // not be scored as bike-auto or hotel-experience.
  if (/professional services|audit,? tax|tax and advisory|accounting firm|audit firm|law firm|legal services/.test(t)) return "professional-services";
  if (/education|language school|english school|tutoring|university|college/.test(t)) return "education";
  if (/restaurant|cafe|food|kitchen|bakery/.test(t)) return "restaurant";
  if (/salon|clinic|dental|spa|beauty|physio/.test(t)) return "salon-clinic";
  if (/real estate|property|estate agent/.test(t)) return "real-estate";
  if (/fitness|coach|gym|trainer/.test(t)) return "fitness-coach";
  if (/motorcycle|bike|auto|car|garage|riding/.test(t)) return "bike-auto";
  if (/hotel|experience|tour|guest/.test(t)) return "hotel-experience";
  if (/retail|fashion|shop|store|boutique/.test(t)) return "retail-fashion";
  return undefined;
}

/** Confirmed fields only — suggested/inferred DNA never fills a template. */
export function dnaFromBrandFields(brandName: string, fields: DnaField[], kit: BrandDna["kit"] = { colours: [], hasPhoto: false }): BrandDna {
  const confirmed = fields.filter((f) => f.state === "confirmed" && f.value.trim());
  const get = (...keys: string[]) => confirmed.find((f) => keys.includes(f.fieldKey))?.value.trim() ?? "";
  const offers: ConfirmedOffer[] = [];
  for (const line of get("identity.offers").split(/\n|;/)) {
    const channel = CHANNELS.find((c) => line.toLowerCase().includes(c));
    const date = line.match(DATE_RE)?.[1];
    for (const price of line.match(/[€$£]\s?\d+(?:[.,]\d{2})?/g) ?? [])
      if (channel && date) offers.push({ name: truncateAtWordBoundary(line.trim(), 80), price: price.replace(/\s/g, ""), channel, observedDate: date });
  }
  const colours = [...kit.colours, ...(get("content.color-direction").match(/#[0-9a-f]{6}/gi) ?? [])];
  return {
    brandName,
    sector: sectorFromText(`${get("identity.sector", "identity.category")} ${get("identity.description")}`),
    audience: get("audience.primary") || undefined,
    products: split(get("identity.products-services")),
    offers,
    location: get("identity.geography") || undefined,
    voicePhrases: split(get("voice.phrases", "voice.tone")),
    pillars: split(get("content.pillars", "content.preferred-topics")),
    proof: split(get("proof.reviews", "identity.proof")),
    competitors: split(get("market.competitors")),
    approvedExamples: split(get("voice.approved-examples", "content.approved-examples")),
    language: get("identity.language", "voice.language") || undefined,
    kit: { ...kit, colours: [...new Set(colours.map((c) => c.toLowerCase()))] },
  };
}

export function dnaPalette(dna: BrandDna, fallback: RestaurantTemplate["palette"]) {
  const [bg, fg, accent] = dna.kit.colours;
  return bg ? { bg, fg: fg ?? fallback.fg, accent: accent ?? bg } : fallback;
}
const CTA_BY_OBJECTIVE: Record<string, string> = {
  enquiries: "Message us", footfall: "Visit us", saves: "Save this", sales: "Order now", followers: "Follow for more",
};

/** Score pool templates for this brand: sector, goal, format, photo, proof/price availability. */
export function selectTemplatesForBrand(
  dna: BrandDna, opts: { goal?: TemplateGoal; format?: TemplateFormat; count?: number } = {},
): Array<{ template: RestaurantTemplate; score: number; reasons: string[] }> {
  return RESTAURANT_TEMPLATES
    .filter((tpl) => (!opts.format || tpl.format === opts.format))
    .map((tpl) => {
      let score = 0; const reasons: string[] = [];
      if (opts.goal && tpl.goal === opts.goal) { score += 40; reasons.push(`goal ${opts.goal}`); }
      if (dna.sector && tpl.sectors.includes(dna.sector)) { score += 25; reasons.push(`sector ${dna.sector}`); }
      // Insight/guide goals fit professional services and education;
      // hero/first-visit/tour/footfall/weekend are retail-visit framing.
      if (dna.sector === "professional-services" || dna.sector === "education") {
        if (["hero", "first-visit", "tour", "footfall", "weekend"].includes(tpl.goal)) { score -= 60; reasons.push("visit/retail framing does not fit sector"); }
        if (["tip", "checklist", "lead-magnet", "myth-fact", "question", "announcement"].includes(tpl.goal)) { score += 15; reasons.push("insight/guide goal fits sector"); }
      }
      if (tpl.slotRules.includes("price-channel-date") && dna.offers.length) { score += 15; reasons.push("provenanced price available"); }
      if (tpl.slotRules.includes("price-channel-date") && !dna.offers.length) { score -= 60; reasons.push("no provenanced price — deprioritised"); }
      if (tpl.slotRules.includes("proof-evidence") && dna.proof.length) { score += 15; reasons.push("proof evidence available"); }
      if (tpl.slotRules.includes("proof-evidence") && !dna.proof.length) { score -= 90; reasons.push("no proof evidence — deprioritised"); }
      if (dna.kit.hasPhoto && ["full-bleed", "split", "before-after"].includes(tpl.layout)) { score += 10; reasons.push("owner photo fits layout"); }
      if (!dna.kit.hasPhoto && ["editorial", "quote", "checklist", "myth-fact"].includes(tpl.layout)) { score += 10; reasons.push("works without photo"); }
      if (dna.pillars.some((p) => tpl.name.toLowerCase().includes(p.toLowerCase()))) { score += 5; reasons.push("matches a content pillar"); }
      return { template: tpl, score, reasons };
    })
    .sort((a, b) => b.score - a.score || a.template.id.localeCompare(b.template.id))
    .slice(0, opts.count ?? 5);
}

export interface DnaVariant extends FilledVariant {
  palette: RestaurantTemplate["palette"];
  dnaReasons: string[];
}
/** Fill one template from DNA: voice phrase in body, audience/pillar context,
 * CTA by objective, price/badge only with provenance, brand palette. */
export function fillTemplateWithDna(templateId: string, dna: BrandDna): DnaVariant[] {
  const tpl = RESTAURANT_TEMPLATES.find((x) => x.id === templateId);
  if (!tpl) throw new Error(`unknown template ${templateId}`);
  const facts: ConfirmedFacts = {
    brandName: dna.brandName, products: dna.products, offers: dna.offers,
    location: dna.location, audience: dna.audience,
    confirmedText: [...dna.voicePhrases, ...dna.pillars, ...dna.proof, ...dna.approvedExamples].join(" "),
  };
  return fillTemplate(templateId, facts, dna.kit.hasPhoto ? { owner: "brand-photo" } : {}).map((variant) => {
    const voice = dna.voicePhrases[0];
    const body = variant.slots.body || dna.pillars[0] || dna.audience || "";
    const slots = {
      ...variant.slots,
      body: voice && !body.toLowerCase().includes(voice.toLowerCase()) ? truncateAtWordBoundary(`${body}${body ? " — " : ""}${voice}`, 160) : body,
      cta: dna.sector === "professional-services" || dna.sector === "education"
        ? "Talk to our team"
        : CTA_BY_OBJECTIVE[dna.objective ?? ""] ?? variant.slots.cta,
      badge: tpl.badge,
      price: tpl.slotRules.includes("price-channel-date") ? variant.slots.price : "",
    };
    const truth = truthGate(`${slots.headline} ${slots.body} ${slots.price}`, facts);
    const reasons = [...variant.truth.reasons.filter((r) => !truth.reasons.includes(r)), ...truth.reasons];
    return {
      ...variant, slots, palette: dnaPalette(dna, tpl.palette),
      truth: { pass: reasons.length === 0, reasons },
      dnaReasons: [
        dna.sector ? `sector ${dna.sector}` : "sector-neutral",
        voice ? `voice “${voice}”` : "no confirmed voice phrase",
        dna.kit.colours.length ? "brand colours" : "template palette",
        dna.kit.hasPhoto ? "owner photo" : "labelled placeholder",
      ],
    };
  });
}
