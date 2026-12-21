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
    [/\b(rooms? and suites?|accommodation|check-in|stay with us)\b/i, 3]],
  hospitality: [[/\b(restaurant|trattoria|pizzeria|bistro|eatery)\b/i, 5],
    [/\b(caf[eé]|bakery|brunch|menus?|dining|chef|kitchen)\b/i, 3]],
  "real-estate": [[/\b(real estate|estate agency|realty)\b/i, 5],
    [/\b(property sales|lettings?|properties for sale|valuations?|property management)\b/i, 3]],
  "salons-spas": [[/\b(salon|barbershop|hairdresser|hair studio|nail studio)\b/i, 5],
    [/\b(hair styling|hair colour|hair color|manicure|pedicure|barbering|beauty treatments?)\b/i, 3],
    [/\b(spa|massage|beauty)\b/i, 1]],
  "fitness-coaching": [[/\b(gym|fitness|personal training|pilates|yoga studio)\b/i, 5]],
};

/** Tokenise concatenated identity stems (prodentcare, hairhaven,
 *  dsquare-real-estate) so \b lexicon rules can match. Body text is
 *  only camel-split, never substring-guessed. */
export function tokeniseIdentity(text: string): string {
  return text
    .replace(/hairhaven/gi, "hair salon").replace(/prodent/gi, "dental")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/(prodent|dentcare|dental|dentist|hairhaven|hair|salon|barber|restaurant|bistro|hotel|resort|realestate|realty|clinic|aesthetic|fitness|gym|cafe|kitchen|spa)(?=[a-z])/gi, "$1 ")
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
  clinics: ["dental implants", "implants", "invisalign", "orthodontics", "teeth whitening", "scaling", "dental exam", "aesthetic treatments", "laser hair removal", "botox", "dermal fillers", "facials", "laser", "physiotherapy", "skin treatments", "dental treatments", "healthcare services"],
  "hotels-experiences": ["rooms and suites", "sea view suites", "roof terrace", "rooftop pool", "spa", "concierge", "breakfast", "pool", "boutique hotel", "dining options", "accommodation"],
  hospitality: ["fine dining", "tasting menu", "set menu", "wine cellar", "private dining", "tasting experiences", "premium seafood", "fresh pasta", "restaurant dining", "brunch", "lunch", "dinner", "cocktails", "coffee"],
  "real-estate": ["property sales", "residential sales", "commercial sales", "property management", "lettings", "rentals", "valuations", "property for sale", "property to let", "luxury properties"],
  "salons-spas": ["hair styling", "hair colour", "hair color", "nails", "manicure", "pedicure", "facials", "facial", "waxing", "massage", "blow-dry", "hair extensions", "extensions", "bridal hair", "barber"],
  "fitness-coaching": ["personal training", "pilates", "yoga classes", "classes", "gym membership"],
  generic: [],
};

const OFFER_JUNK = /\b(collections?|gifting|garage|basement|curries|curry|properties available|our collection|glimpse|art of|unknown|no evidenced offer|wait at least|our mission|address:|back|vouchers?|festive menus?|events|online booking|get directions|opening hours|closed on|register|book now|gift cards?|shop|checkout|what they say|owner login|saved properties)\b|\(\s*\d+\.\d+\s*,|\+?\d{3}[\s-]?\d{4}/i;

/** Offer suggestion generation gate: lexicon phrases literally present,
 *  junk segments dropped. No lexicon hit => undefined (owner pack/typed),
 *  never raw concatenated card text. */
export function straightOfferSuggestion(value: string | undefined, pack: string): string | undefined {
  if (!value) return undefined;
  const low = value.toLowerCase();
  const hits = (SECTOR_SERVICE_LEXICON[pack] ?? []).filter((p) => low.includes(p));
  if (hits.length) return hits.slice(0, 4).map((p) => p.replace(/\b\w/g, (c) => c.toUpperCase())).join(", ");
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
