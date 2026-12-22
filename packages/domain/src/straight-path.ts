/**
 * Straight shadow path (2026-12-20, Sazid directive). One deterministic
 * path: homepage-first identity -> literal-evidence lexicon services ->
 * suggestions only -> G1-G12 gate at suggestion generation -> owner tap
 * confirms. Old multi-path suggestion code is preserved commented in
 * callers (OLD PATH DISABLED 2026-12-20), not deleted.
 */
import { cleanOfferSuggestion, parseLocation, sectorMediaAllowed } from "./shadow-core";
export { cleanOfferSuggestion, parseLocation };

export type DemoPack = "clinics" | "hotels-experiences" | "hospitality" | "real-estate" | "salons-spas" | "fitness-coaching" | "generic";

/** Weighted sector lexicon. Strong identity terms (aesthetic/botox/laser,
 *  salon in name) outweigh incidental mentions (Westin in address,
 *  spa inside hotel). */
const SECTOR_LEXICON: Record<Exclude<DemoPack, "generic">, Array<[RegExp, number]>> = {
  clinics: [[/\b(aesthetic|botox|filler|laser hair removal|dermal|skin clinic|cosmetic clinic)\b/i, 5],
    [/\b(dental|dentist|dent|implants?|orthodont\w*|teeth whitening)\b/i, 5],
    [/\b(clinic|medical|healthcare|hospital|physiotherapy|dermatolog\w*|treatments?)\b/i, 3]],
  "hotels-experiences": [[/\b(hotel|resort|guest ?house|boutique stay)\b/i, 5],
    // Boutique-hotel identity beats its own restaurant/dining
    // mentions (PR350 hotel-lock); a restaurant alone has no hotel.
    [/\bboutique hotel\b/i, 3],
    [/\b(rooms? and suites?|accommodation|check-in|stay with us)\b/i, 3]],
  hospitality: [[/\b(restaurant|trattoria|pizzeria|bistro|eatery)\b/i, 5],
    [/\b(caf[eé]|bakery|brunch|menus?|dining|chef|kitchen)\b/i, 3]],
  "real-estate": [[/\b(real estate|estate agency|realty)\b/i, 5],
    [/\b(property sales|lettings?|rentals?|properties for sale|valuations?|property management)\b/i, 3]],
  "salons-spas": [[/\b(salon|barber|barbershop|hairdresser|hair studio|nail studio)\b/i, 5],
    [/\b(hair styling|hair colour|hair color|manicure|pedicure|barbering|beauty treatments?)\b/i, 3],
    // Soul Solutions Spa proof: spa/massage is a primary sector
    // signal (3, identity-weighted double), beauty alone stays weak
    // so a dental clinic mentioning beauty never flips to salon.
    // OLD PATH DISABLED 2026-12-22: [/\b(spa|massage|beauty)\b/i, 1]
    // left spa brands generic; 5 flipped clinic/hotel locks.
    [/\b(spa|massage)\b/i, 3], [/\bbeauty\b/i, 1]],
  "fitness-coaching": [[/\b(gym|fitness|personal training|pilates|yoga studio)\b/i, 5]],
};

/** Tokenise concatenated identity stems (prodentcare, hairhaven,
 *  dsquare-real-estate) so \b lexicon rules can match. Body text is
 *  only camel-split, never substring-guessed. */
export function tokeniseIdentity(text: string): string {
  return text
    .replace(/hairhaven/gi, "hair salon").replace(/prodent/gi, "dental")
    .replace(/prolets?/gi, "lettings").replace(/\bpro\s?lets?\b/gi, "lettings").replace(/\blets\b/gi, "lettings")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/(prodent|dentcare|dental|dentist|hairhaven|hair|salon|barber|restaurant|bistro|hotel|resort|realestate|realty|clinic|aesthetic|fitness|gym|cafe|kitchen|spa|physio)(?=[a-z])/gi, "$1 ")
    .replace(/(?<=[a-z])(dentcare|dental|dentist|haven|salon|barber|restaurant|bistro|hotel|resort|realty|clinic|aesthetic|fitness|kitchen)(?=\b|[.\s/-])/gi, " $1");
}
export function straightSectorScores(text: string): Record<string, number> {
  const tokenised = tokeniseIdentity(text);
  const scores: Record<string, number> = {};
  for (const [pack, rules] of Object.entries(SECTOR_LEXICON))
    scores[pack] = rules.reduce((n, [re, w]) => n + (re.test(text) || re.test(tokenised) ? w : 0), 0);
  return scores;
}

/** Sector suggestion only; owner tap confirms. Name/domain identity text
 *  is weighted double (homepage-first), body mentions single. */
export function straightSectorPack(identityText: string, bodyText = ""): DemoPack {
  const a = straightSectorScores(identityText), b = straightSectorScores(bodyText);
  const ranked = Object.keys(a).map((k) => [k, (a[k] ?? 0) * 2 + (b[k] ?? 0)] as const)
    .sort((x, y) => y[1] - x[1]);
  const [top, second] = ranked;
  if (!top || top[1] < 3 || top[1] === (second?.[1] ?? 0)) return "generic";
  return top[0] as DemoPack;
}

/** Sector lexicon services: only phrases literally in evidence. */
export const SECTOR_SERVICE_LEXICON: Record<string, string[]> = {
  // Specificity shadow (2026-12-21): specific services first, generic
  // sector words last — drafts lead with evidenced specifics, never
  // "dental treatments" when implants/prices are in evidence.
  clinics: ["physiotherapy and rehabilitation", "physiotherapy", "rehabilitation", "dental implants", "implants", "invisalign", "orthodontics", "teeth whitening", "scaling", "dental exam", "aesthetic treatments", "laser hair removal", "botox", "dermal fillers", "facials", "laser", "skin treatments", "dental treatments", "healthcare services"],
  "hotels-experiences": ["rooms and suites", "sea view suites", "roof terrace", "rooftop pool", "spa", "concierge", "breakfast", "pool", "boutique hotel", "dining options", "accommodation"],
  hospitality: ["fine dining", "tasting menu", "set menu", "wine cellar", "private dining", "tasting experiences", "premium seafood", "fresh pasta", "restaurant dining", "brunch", "lunch", "dinner", "cocktails", "coffee"],
  "real-estate": ["property sales", "residential sales", "commercial sales", "property management", "lettings", "rentals", "valuations", "property for sale", "property to let", "luxury properties"],
  "salons-spas": ["barbering and grooming", "barbering", "grooming", "hair styling", "hair colour", "hair color", "nails and manicures", "nails", "manicure", "pedicure", "facials", "facial", "waxing", "massage", "blow-dry", "hair extensions", "extensions", "bridal hair", "barber"],
  "fitness-coaching": ["personal training", "pilates", "yoga classes", "classes", "gym membership"],
  generic: [],
};

/** Offer-first identity/sector evidence gate (gaps3 shadow 12/12).
 *  `evidence` MUST exclude the offer/products-services suggestion
 *  itself (callers strip unconfirmed identity.offers /
 *  identity.products-services): a "Dental treatments" suggestion can
 *  never evidence itself for a physio clinic, a café/brunch/bakery
 *  suggestion never for a restaurant, "Nails…" never for a barber.
 *  Primary cluster = earliest strong identity term in evidence
 *  (callers put brand name/domain/category first); weak terms
 *  (brunch/coffee) only count when no strong cluster is evidenced,
 *  so a restaurant serving brunch stays a restaurant. */
export interface OfferCluster { key: string; label: string; strong: RegExp; weak?: RegExp }
export const OFFER_CLUSTERS: Record<string, OfferCluster[]> = {
  clinics: [
    { key: "physio", label: "Physiotherapy and rehabilitation", strong: /\b(?:physio(?:therapy|therapist)?|rehabilitation|sports injur\w*)\b/i },
    { key: "dental", label: "Dental treatments", strong: /\b(?:dental|dentist|implants?|orthodont\w*|teeth whitening|invisalign)\b/i },
    { key: "aesthetic", label: "Aesthetic treatments", strong: /\b(?:aesthetic|botox|fillers?|laser|skin clinic|dermal)\b/i },
    { key: "clinic", label: "Clinic appointments and health checks", strong: /\b(?:clinic|medical|healthcare|doctor|gp|general pract\w*|health checks?)\b/i },
  ],
  hospitality: [
    { key: "restaurant", label: "Restaurant dining and menus", strong: /\b(?:restaurant|trattoria|pizzeria|bistro|eatery|fine dining|dining)\b/i },
    { key: "cafe", label: "Café, brunch and bakery", strong: /\b(?:caf[eé]|coffee shop|bakery|patisserie|boulangerie)\b/i, weak: /\b(?:brunch|coffee|pastries|croissants?)\b/i },
  ],
  "real-estate": [
    { key: "lettings", label: "Rentals and lettings", strong: /\b(?:lettings?|rentals?|tenants?|landlords?|to let|pro\s?lets?)\b/i },
    { key: "sales", label: "Property sales", strong: /\b(?:property sales|residential sales|commercial sales|for sale|sellers?)\b/i },
  ],
  "salons-spas": [
    { key: "barber", label: "Barbering and grooming", strong: /\b(?:barber(?:ing|shop)?|beard trims?|hot towel shaves?)\b/i },
    { key: "nails", label: "Nails and manicures", strong: /\b(?:nail (?:salon|studio|bar)|manicures?|pedicures?)\b/i, weak: /\bnails\b/i },
    { key: "spa", label: "Spa and massage treatments", strong: /\b(?:spa|massage|wellness retreat)\b/i },
    { key: "hair", label: "Hair and beauty treatments", strong: /\b(?:hair (?:salon|studio|styling|colour|color)|hairdress\w*|beauty salon|salon)\b/i, weak: /\b(?:hair|beauty)\b/i },
  ],
};
const firstIndex = (re: RegExp, text: string) => {
  const m = re.exec(text);
  return m ? m.index : Number.POSITIVE_INFINITY;
};
/** Primary evidenced offer cluster for a pack, or undefined when
 *  evidence names none (generic pack order then applies). */
export function primaryOfferCluster(pack: string, evidence = ""): OfferCluster | undefined {
  const clusters = OFFER_CLUSTERS[pack];
  if (!clusters || !evidence.trim()) return undefined;
  const text = tokeniseIdentity(evidence);
  const strong = clusters
    .map((c) => ({ c, at: firstIndex(c.strong, text) }))
    .filter((x) => Number.isFinite(x.at))
    .sort((a, b) => a.at - b.at);
  if (strong.length) return strong[0]!.c;
  const weak = clusters
    .filter((c) => c.weak)
    .map((c) => ({ c, at: firstIndex(c.weak!, text) }))
    .filter((x) => Number.isFinite(x.at))
    .sort((a, b) => a.at - b.at);
  return weak[0]?.c;
}
/** Ordered offer tap options: evidenced primary cluster first,
 *  contradictory clusters removed (physio never Dental first,
 *  restaurant never Café/brunch, barber never Nails first), the
 *  rest of the pack follows. No evidenced cluster => pack as-is. */
export function identityFirstOfferOptions(pack: string, evidence: string, packOptions: string[]): string[] {
  const primary = primaryOfferCluster(pack, evidence);
  if (!primary) return [...packOptions];
  const contradictory = new Set((OFFER_CLUSTERS[pack] ?? [])
    .filter((c) => c.key !== primary.key && c.key !== "clinic")
    .map((c) => c.label.toLowerCase()));
  const rest = packOptions.filter((o) =>
    o.toLowerCase() !== primary.label.toLowerCase() && !contradictory.has(o.toLowerCase()));
  return [primary.label, ...rest];
}
/** True when `value` names a cluster that the evidenced primary
 *  cluster contradicts (or no cluster evidence supports at all for
 *  café/brunch/bakery). Evidence excludes the suggestion itself. */
export function isUnevidencedClusterOffer(value = "", pack = "", evidence = ""): boolean {
  const clusters = OFFER_CLUSTERS[pack];
  if (!clusters) return false;
  // A long evidenced service list spanning clusters is not a cluster
  // suggestion; only short cluster phrases/labels are gated.
  if (value.trim().split(/\s+/).filter(Boolean).length > 7) return false;
  const valueCluster = clusters.find((c) => c.strong.test(value)
    || value.toLowerCase() === c.label.toLowerCase());
  if (!valueCluster) return false;
  const primary = primaryOfferCluster(pack, evidence);
  if (primary) return primary.key !== valueCluster.key && valueCluster.key !== "clinic";
  // No primary evidence: café/brunch/bakery still needs café evidence
  // (Gululu); other clusters keep pack order as owner-tap options.
  return valueCluster.key === "cafe";
}
/** Category expertise mapping, WHOLE category not first word
 *  (gaps3): "Nails, barbering and grooming" + a barber brand is
 *  "Barbering and grooming", never "Nails". Identity (brand
 *  name/category) picks the cluster present in the whole string;
 *  without identity, the earliest cluster in the category wins. */
export function categoryExpertiseLabel(category = "", identity = ""): string | undefined {
  const whole = category.trim();
  if (!whole) return undefined;
  for (const [pack, clusters] of Object.entries(OFFER_CLUSTERS)) {
    const present = clusters.filter((c) => c.strong.test(whole) || (c.weak?.test(whole) ?? false));
    if (!present.length) continue;
    // Specific services keep their own name ("Balayage, hair
    // styling" is not generic "Hair and beauty treatments"): only
    // a combined multi-cluster category, or an exact cluster label,
    // maps to the expertise label.
    const exact = clusters.find((c) => whole.toLowerCase() === c.label.toLowerCase());
    if (present.length < 2 && !exact) continue;
    const primary = primaryOfferCluster(pack, identity);
    if (primary && present.some((c) => c.key === primary.key)) return primary.label;
    // Both modes evidenced in the category itself: compound label,
    // never single-mode (Sotheby's sales+lettings).
    if (pack === "real-estate" && present.length > 1) return "Property sales and lettings";
    if (present.length > 1 || whole.includes(",")) {
      return present
        .map((c) => ({ c, at: Math.min(firstIndex(c.strong, whole), c.weak ? firstIndex(c.weak, whole) : Number.POSITIVE_INFINITY) }))
        .sort((a, b) => a.at - b.at)[0]!.c.label;
    }
    return present[0]!.label;
  }
  return undefined;
}

const OFFER_JUNK = /\b(collections?|gifting|garage|basement|curries|curry|properties available|our collection|glimpse|art of|unknown|no evidenced offer|wait at least|our mission|address:|back|vouchers?|festive menus?|events|online booking|get directions|opening hours|closed on|register|book now|gift cards?|shop|checkout|what they say|owner login|saved properties)\b|\(\s*\d+\.\d+\s*,|\+?\d{3}[\s-]?\d{4}/i;

/** Offer suggestion generation gate: lexicon phrases literally present,
 *  junk segments dropped. No lexicon hit => undefined (owner pack/typed),
 *  never raw concatenated card text. */
export function straightOfferSuggestion(value: string | undefined, pack: string, identity = ""): string | undefined {
  if (!value) return undefined;
  // Whole-category expertise first: a combined category suggestion
  // ("Nails, barbering and grooming") maps by brand identity, never
  // by its first word. OLD PATH DISABLED 2026-12-21: lexicon order
  // (nails before barber) decided the first tap.
  const expertise = categoryExpertiseLabel(value, identity);
  if (expertise && value.includes(",") && pack !== "real-estate") return expertise; // RE specifics (residential sales…) win over cluster label
  const low = value.toLowerCase();
  // Evidenced order, not lexicon order: earliest phrase in the value
  // leads (physio evidence never yields dental first, etc.).
  const hits = (SECTOR_SERVICE_LEXICON[pack] ?? []).filter((p) => low.includes(p))
    .sort((a, b) => low.indexOf(a) - low.indexOf(b) || b.length - a.length)
    .filter((p, i, all) => !all.some((q, j) => j < i && q.includes(p)));
  if (hits.length) return hits.slice(0, 4).map((p) => p.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bAnd\b/g, "and")).join(", ");
  if (OFFER_JUNK.test(value)) return undefined;
  if (/^(treatments?|services?|rooms?|spa|properties|collections?)[,\s]*$/i.test(value.trim())) return undefined;
  return cleanOfferSuggestion(value);
}

/** Clean location suggestion: locality+country or country-only or
 *  undefined (Unknown). Coordinates/postcode/address noise stripped. */
export function straightLocationSuggestion(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/\(\s*[\d.,\s-]+\)/g, " ").replace(/\b[A-Z]{3}\s?\d{4}\b/g, " ")
    .replace(/\b(address|our mission|westin dragonara resort)\b:?/gi, " ");
  const loc = parseLocation(cleaned);
  if (loc) return !loc.includes(",") && loc !== "Malta" ? `${loc}, Malta` : loc;
  /* Specificity (2026-12-21 shadow): single known Malta locality in
     evidence is a Suggested location (owner confirms); multiple
     localities stay country-only/Unknown — never guessed branch. */
  const known = ["San Gwann","Siggiewi","Valletta","Floriana","Mellieha","Sliema","St Julian's","St Julians","Gzira","Ta Xbiex","Victoria","Xaghra","Attard","Qawra","Birkirkara","Mosta","Naxxar","Gozo"];
  const found = known.filter((l) => new RegExp(`\\b${l.replace("'", "['’]?")}\\b`, "i").test(cleaned));
  if (found.length === 1) return found[0] === "Gozo" ? "Gozo, Malta" : `${found[0]}, Malta`;
  if (found.length > 1) return "Malta";
  return undefined;
}

export const OWNER_TAP_DEFAULTS: Record<string, { audience: string; tone: string }> = {
  clinics: { audience: "Local patients", tone: "Warm and clear, clinical expertise-led" },
  "hotels-experiences": { audience: "Couples and leisure travellers", tone: "Warm, welcoming, hospitality-led" },
  hospitality: { audience: "Local diners", tone: "Warm, appetite-led" },
  "real-estate": { audience: "Buyers and sellers", tone: "Trusted, local, property-led" },
  "salons-spas": { audience: "Local clients", tone: "Warm, polished, style-led" },
  "fitness-coaching": { audience: "Local clients", tone: "Friendly, fresh and confident" },
  generic: { audience: "People nearby", tone: "Clear, friendly and helpful" },
};

/** Sector-locked media pool: alt must positively match sector AND pass
 *  forbidden lock. Empty/unknown alt is rejected for demo sectors —
 *  no dental default across sectors. */
const MEDIA_POSITIVE: Record<string, RegExp> = {
  clinics: /dental|dentist|clinic|aesthetic|facial|medical|patient/i,
  "hotels-experiences": /hotel|resort|pool|room|suite|breakfast terrace|sea view/i,
  hospitality: /restaurant|cafe|café|food|dish|chef|coffee|table/i,
  "real-estate": /apartment|house|home|interior|living room|property/i,
  "salons-spas": /hair|salon|spa|massage|beauty|barber|nails/i,
  "fitness-coaching": /gym|fitness|training|yoga|pilates|workout/i,
};
export function straightMediaAllowed(pack: string, altText: string): boolean {
  const positive = MEDIA_POSITIVE[pack];
  if (!positive) return sectorMediaAllowed(pack, altText);
  return positive.test(altText) && sectorMediaAllowed(pack, altText);
}
