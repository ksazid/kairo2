/**
 * Typed fact binding (contract regression, 2026-12-22 proof:
 * Medina / be.HOTEL / OPA / DWL / Soul Solutions Spa).
 *
 * Root cause class: facts travelled as loose strings, so a price
 * could pair with the wrong item, a pool photo could illustrate
 * clinic treatments, a website quote could become the audience,
 * a Places town could collapse to the country, and Google
 * attribution/match score were dropped between API, persistence
 * and UI. Every contract fact now binds:
 *   slot + item + value + provenance + confirmedBy
 * Suggested facts carry confirmedBy=null and never enter drafts;
 * only an owner tap/answer sets confirmedBy="owner".
 * Persistence rides the existing evidence_quote column as a short
 * human-readable receipt (attribution first, fits the 320-char
 * write-gate cap); no DB migration, design unchanged.
 */
import { parsePriceProvenance } from "./price-provenance";
import { isLogoLikeMedia, isUsableMediaUrl, normalizeTownName, repairTextEncoding, townKeyOf } from "./extraction-quality-gate";
export { isLogoLikeMedia, isUsableMediaUrl };

export type FactSlot =
  | "name" | "sector" | "location" | "audience" | "heroOffer"
  | "offerPrice" | "ctaContact" | "tone" | "media" | "category"
  | "description" | "placesReceipt" | "branch" | "other";
export interface FactProvenance {
  /** Owning brand: a fact bound to another brandId is foreign and
   *  must never enter this brand's drafts (fresh f069237). */
  brandId?: string;
  source: string;
  evidence: string;
  date?: string;
  attribution?: string;
  matchScore?: number;
  placeId?: string;
  channel?: string;
  town?: string;
  /** Pre-save admission eval persisted in the receipt. */
  admission?: { score: number; verdict: string; reasons: string[] };
}
export interface TypedFact {
  brandId?: string;
  slot: FactSlot;
  /** The specific thing the value belongs to (dish, treatment,
   *  room, branch, photo subject) — never a different item. */
  item: string;
  value: string;
  provenance: FactProvenance;
  confirmedBy: "owner" | null;
  state: "Suggested" | "Confirmed" | "Unknown";
}
export interface FactFieldLike {
  fieldKey: string; value: string; state?: string;
  evidenceQuote?: string; confirmedByAccountId?: string;
  brandId?: string;
}
/** Reject foreign-brand facts: when a brandId is bound, facts
 *  carrying a different brandId (or none, when strict) are out. */
export function factsForBrand<T extends { brandId?: string }>(
  facts: readonly T[], brandId: string, opts: { strict?: boolean } = {},
): T[] {
  return facts.filter((fact) => fact.brandId === brandId
    || (!fact.brandId && !opts.strict));
}
export function isFactForBrand(fact: { brandId?: string }, brandId: string): boolean {
  return fact.brandId === brandId;
}

const SLOT_BY_FIELD: Record<string, FactSlot> = {
  "identity.name": "name",
  "identity.sector": "sector", "identity.sector-pack-id": "sector",
  "identity.geography": "location",
  "audience.primary": "audience",
  "identity.products-services": "heroOffer", "identity.offerings": "heroOffer",
  "offerings.products": "heroOffer",
  "identity.offers": "offerPrice",
  "identity.contact": "ctaContact",
  "voice.tone": "tone",
  "content.brand-photos": "media",
  "identity.category": "category", "identity.subsector": "category",
  "identity.description": "description",
  "identity.places-fallback": "placesReceipt",
  "identity.branch-options": "branch",
};
export function slotForFieldKey(fieldKey: string): FactSlot {
  return SLOT_BY_FIELD[fieldKey] ?? "other";
}

/** Item a priced/media value belongs to: text before the price or
 *  dash, trimmed of provenance. "Lunch set menu — EUR 25" -> item
 *  "Lunch set menu"; a bare price has no item (Unknown pairing). */
export function itemFromValue(value = ""): string {
  const clean = value.replace(/\([^)]*(?:·|observed)[^)]*\)/gi, " ").replace(/\s+/g, " ").trim();
  const beforePrice = clean.split(/(?:EUR|€|GBP|£|USD|\$)\s?\d/i)[0] ?? "";
  return beforePrice.replace(/\s*[—–:,-]\s*$/, "").trim().slice(0, 80);
}

/** Short receipt persisted in evidence_quote. Attribution and
 *  match/town come FIRST so the 320-char cap can never truncate
 *  "Powered by Google" away (proof: no attribution anywhere). */
export function typedFactReceipt(fact: TypedFact): string {
  const p = fact.provenance;
  const head = [
    p.attribution,
    p.matchScore !== undefined ? `match ${p.matchScore}/100` : undefined,
    p.town ? `town ${p.town}` : undefined,
    `slot ${fact.slot}`,
    fact.item ? `item ${fact.item}` : undefined,
    fact.confirmedBy === "owner" ? "confirmed by owner" : "Suggested — owner must confirm",
  ].filter(Boolean).join(" · ");
  return `${head}. ${p.evidence}`.replace(/\s+/g, " ").trim().slice(0, 320);
}
export function parseTypedFactReceipt(receipt = ""): Partial<FactProvenance> & { slot?: FactSlot; item?: string } {
  const out: Partial<FactProvenance> & { slot?: FactSlot; item?: string } = {};
  if (/Powered by Google/i.test(receipt)) out.attribution = "Powered by Google";
  // Strict score shape (fix-loop10 A.4): no leading zero,
  // denominator exactly 100 — "match 091/100" and
  // "match 91/1000" parse no score, never a forged 91.
  const match = receipt.match(
    /\bmatch (0|[1-9]\d?|100)\/100(?!\d)/i);
  if (match) out.matchScore = Number(match[1]);
  const town = receipt.match(/town\s+([^·.]+?)(?:\s*·|\s*\.)/i);
  if (town) out.town = town[1]!.trim();
  const slot = receipt.match(/slot\s+([a-zA-Z]+)/);
  if (slot) out.slot = slot[1] as FactSlot;
  const item = receipt.match(/item\s+([^·.]+?)(?:\s*·|\s*\.)/i);
  if (item) out.item = item[1]!.trim();
  const place = receipt.match(/listing\s+([A-Za-z0-9_-]+)/i);
  if (place) out.placeId = place[1];
  const admission = receipt.match(/admission\s+\w+\s+(0|[1-9]\d?|100)\/100(?!\d)\s+(admit|repair|ask-owner|block)(?:\s*\(([^)]*)\))?/i);
  if (admission) {
    out.admission = {
      score: Number(admission[1]),
      verdict: admission[2]!.toLowerCase(),
      reasons: (admission[3] ?? "").split(",").map((r) => r.trim()).filter(Boolean),
    };
  }
  return out;
}

/** Derive the typed fact for a stored field. Confirmed state is
 *  owner confirmation (confirmed_by_account_id in Postgres);
 *  inferred/stale is Suggested with confirmedBy=null. */
export function typedFactFromField(field: FactFieldLike, brandId?: string): TypedFact {
  const slot = slotForFieldKey(field.fieldKey);
  const parsed = parseTypedFactReceipt(field.evidenceQuote ?? "");
  const priceProv = slot === "offerPrice" ? parsePriceProvenance(field.value) : undefined;
  const confirmed = field.state === "confirmed";
  const ownerBrandId = field.brandId ?? brandId;
  return {
    ...(ownerBrandId ? { brandId: ownerBrandId } : {}),
    slot: parsed.slot ?? slot,
    item: parsed.item ?? (slot === "offerPrice" || slot === "heroOffer" ? itemFromValue(field.value) : ""),
    value: field.value,
    provenance: {
      ...(ownerBrandId ? { brandId: ownerBrandId } : {}),
      source: parsed.attribution ? "google-places" : field.evidenceQuote ? "evidence-receipt" : "brand-field",
      evidence: field.evidenceQuote ?? "",
      ...(parsed.attribution ? { attribution: parsed.attribution } : {}),
      ...(parsed.matchScore !== undefined ? { matchScore: parsed.matchScore } : {}),
      ...(parsed.placeId ? { placeId: parsed.placeId } : {}),
      ...(parsed.town ? { town: parsed.town } : {}),
      ...(parsed.admission ? { admission: parsed.admission } : {}),
      ...(priceProv ? { channel: priceProv.channel, date: priceProv.date } : {}),
    },
    confirmedBy: confirmed ? "owner" : null,
    state: confirmed ? "Confirmed" : "Suggested",
  };
}

/* ── Audience sanitization ─────────────────────────────────────
 * A website quote/sentence is evidence, never an audience segment
 * (OPA proof). Audience = short people noun phrase. Quoted,
 * first-person, verb-sentence or long values are rejected so the
 * sector-pack suggestion is offered instead; the quote stays in
 * the evidence receipt only. */
const PEOPLE = /\b(?:people|local|client|patient|diner|guest|visitor|traveller|traveler|couple|famil(?:y|ies)|wom[ae]n|m[ae]n|buyer|seller|landlord|tenant|owner|homeowner|business(?:es)?|leader|professional|team|organisation|organization|compan(?:y|ies)|student|learner|diver|snorkeller|driver|rider|cyclist|member|reader|user|developer|parent|child|children|kid|athlete|runner|anyone|everyone|resident|customer|shopper|foodie|enthusiast|beginner|expat|tourist|holidaymaker|worker|manager|founder|creator|artist|musician|farmer|teacher|doctor|nurse|lawyer|accountant|investor|borrower|saver|passenger|commuter|fan|supporter|volunteer|donor|regular|newcomer|lover|goer|neighbour|neighbor|household|renter|operator|merchant|retailer|host|mum|mom|teen|adult|subscriber|collector|decision[- ]maker|finance leader|community|audience|market|segment)s?\b/i;
export function sanitizeAudienceValue(value = ""): string | undefined {
  const text = value.replace(/\s+/g, " ").trim().replace(/^["\u201c\u201d'\u2018\u2019]+|["\u201c\u201d'\u2018\u2019]+$/g, "").trim();
  if (!text || text.length < 3 || text.length > 140) return undefined;
  // Quoted website copy anywhere in the value is a quote, not a segment.
  if (/["\u201c\u201d]/.test(value) || /^\s*['\u2018]/.test(value)) return undefined;
  if (/[!?]/.test(text)) return undefined;
  // First-person / marketing-imperative copy is website voice, not a segment.
  if (/\b(?:we|our|us|welcome|discover|enjoy|visit us|book now|join us|taste the|serving|offering|located|nestled|situated)\b/i.test(text)) return undefined;
  if (/^(?:at|in|the|a|an)\s+[A-Z]/.test(text) && /\b(?:is|are|was|were|has|have)\b/i.test(text)) return undefined;
  // A full sentence about the business ("X offers/serves/provides...")
  // is copy; a people-led phrase with a subordinate clause is a segment.
  if (/\b(?:offers?|serves?|provides?|speciali[sz]es?|brings?|delivers?)\b/i.test(text)
    && !PEOPLE.test(text.split(/\b(?:offers?|serves?|provides?|speciali[sz]es?|brings?|delivers?)\b/i)[0] ?? "")) return undefined;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length > 18) return undefined; // cap-sliced fragment guard
  if (/\.\s+[A-Z]/.test(text)) return undefined; // two sentences = copy
  if (!PEOPLE.test(text)) return undefined;
  return text;
}
export const AUDIENCE_BY_PACK: Record<string, string> = {
  clinics: "Local patients",
  "hotels-experiences": "Couples and leisure travellers",
  hospitality: "Local diners",
  "real-estate": "Buyers and sellers",
  "salons-spas": "Local clients",
  "fitness-coaching": "Local clients",
  generic: "People nearby",
};

/* ── Town extraction ───────────────────────────────────────────
 * Places locality is often absent for Malta (postal_town /
 * administrative areas / formatted address only), which collapsed
 * St Julian's to "Malta" (be.HOTEL proof). Town is extracted from
 * locality, then address segments, then a known-locality scan —
 * a single town only; multiple towns stay ambiguous. */
export const MALTA_TOWNS = [
  "St Julian's", "St Paul's Bay", "San Gwann", "Santa Venera", "Ta' Xbiex",
  "Valletta", "Floriana", "Sliema", "Gzira", "Msida", "Birkirkara", "Mosta",
  "Naxxar", "Attard", "Balzan", "Lija", "Swieqi", "Pembroke", "Mellieha",
  "Qawra", "Bugibba", "Marsaskala", "Marsaxlokk", "Zabbar", "Zejtun",
  "Qormi", "Hamrun", "Paola", "Fgura", "Tarxien", "Mdina", "Rabat",
  "Siggiewi", "Dingli", "Birzebbuga", "Victoria", "Xaghra", "Marsalforn",
  "Xlendi", "Gozo",
];
// Encoding-repaired, diacritic-insensitive town key: "San %C4%A0wann",
  // "San Ġwann" and "San Gwann" are the same town (fresh f069237).
  // OLD PATH DISABLED 2026-12-22: ASCII-only key, encoded towns missed.
const townKey = (s: string) => townKeyOf(s);
export function extractTown(address = "", locality?: string): string | undefined {
  const known = new Map(MALTA_TOWNS.map((t) => [townKey(t), t]));
  if (locality?.trim()) {
    const hit = known.get(townKey(locality));
    if (hit) return hit;
    // A non-Malta locality from Places is still the town.
    if (!/^(?:malta|gozo)$/i.test(locality.trim())) return normalizeTownName(locality);
  }
  // Address segments: "…, St Julian's STJ 1234, Malta" / "…, Mosta, Malta"
  for (const segment of address.split(",").map((s) => s.trim()).filter(Boolean)) {
    const cleaned = segment.replace(/\b[A-Z]{3}\s?\d{4}\b/g, "").trim();
    const hit = known.get(townKey(cleaned));
    if (hit && hit !== "Gozo") return hit;
  }
  const hay = ` ${townKey(address)} `;
  const found = MALTA_TOWNS.filter((t) => t !== "Gozo" && hay.includes(` ${townKey(t)} `));
  if (found.length === 1) return found[0];
  return undefined; // zero or ambiguous: never guess a branch town
}
export function geographyFromTown(town: string | undefined, country = ""): string | undefined {
  const countryLabel = country === "MT" ? "Malta" : repairTextEncoding(country);
  const cleanTown = town ? normalizeTownName(town) : undefined;
  if (cleanTown) return countryLabel && cleanTown !== countryLabel ? `${cleanTown}, ${countryLabel}` : cleanTown;
  return countryLabel || undefined;
}

/* ── Price binding ─────────────────────────────────────────────
 * Every price token binds to its own item. "EUR 25/45" is two
 * priced facts for the same item; a second unprovenanced price
 * can no longer hide behind the first (OPA EUR25/45 proof). */
export interface PricedFact { item: string; price: string; amount: number; currency: string }
const PRICE_TOKEN = /(EUR|€|GBP|£|USD|\$)\s?([\d][\d,]*(?:[.,]\d{2})?)(?:\s?\/\s?([\d][\d,]*(?:[.,]\d{2})?))?/g;
export function pricedFactsFromValue(value = ""): PricedFact[] {
  const out: PricedFact[] = [];
  for (const m of value.matchAll(PRICE_TOKEN)) {
    const currency = m[1] === "€" ? "EUR" : m[1] === "£" ? "GBP" : m[1] === "$" ? "USD" : m[1]!;
    const before = value.slice(0, m.index);
    const segment = before.split(/[;,]/).pop() ?? "";
    const item = itemFromValue(segment) || itemFromValue(value);
    [m[2], m[3]].filter(Boolean).forEach((raw, i) => {
      const amount = Number((raw as string).replace(/,/g, ""));
      if (!amount) return;
      // Preserve the written token (€65 stays €65); the slash-second
      // price inherits the same currency prefix (EUR 25/45 -> EUR 45).
      const price = i === 0 ? `${m[1]}${/^[€£$]$/.test(m[1]!) ? "" : " "}${raw}` : `${m[1]}${/^[€£$]$/.test(m[1]!) ? "" : " "}${raw}`;
      out.push({ item, price, amount, currency });
    });
  }
  return out;
}
export function priceTokensInText(text = ""): string[] {
  return pricedFactsFromValue(text).map((p) => p.price);
}

/* ── Media relevance ───────────────────────────────────────────
 * Media binds to the post item + sector. A pool/person/team photo
 * does not illustrate clinic treatments (Medina proof); hotel
 * pool is relevant only for a hotel/stay item. Irrelevant brand
 * photos are rejected for that post so labelled sector sample
 * media is used instead of a misleading "Your photo". */
const MEDIA_FORBIDDEN_BY_PACK: Record<string, RegExp> = {
  clinics: /\b(?:pool|swimming|beach|hotel|resort|restaurant|chef|dining|hair salon|gym|team|staff|portrait|person|people|founder)\b/i,
  "hotels-experiences": /\b(?:dental|dentist|clinic|medical|hair salon|gym|office desk)\b/i,
  hospitality: /\b(?:dental|dentist|clinic|medical|hotel room|gym|spa|massage|pool)\b/i,
  "real-estate": /\b(?:dental|dentist|restaurant|chef|hair salon|gym|spa|pool party)\b/i,
  "salons-spas": /\b(?:dental|dentist|clinic|medical|restaurant|chef|hotel pool|apartment|office|gym|fitness|training|workout|pilates|yoga|weights|dumbbells?)\b/i,
  "fitness-coaching": /\b(?:dental|dentist|restaurant|chef|hotel room|hair salon|spa|salon|hair|nails|manicure|pedicure|beauty|massage|facial|barber|waxing)\b/i,
};
const MEDIA_POSITIVE_BY_PACK: Record<string, RegExp> = {
  clinics: /\b(?:clinic|dental|dentist|medical|treatment|patient|doctor|physio|aesthetic|facial|consultation|healthcare)\b/i,
  "hotels-experiences": /\b(?:hotel|resort|room|suite|pool|terrace|breakfast|sea view|stay|reception|lobby)\b/i,
  hospitality: /\b(?:restaurant|food|dish|chef|dining|table|menu|cuisine|coffee|cafe|café|plating)\b/i,
  "real-estate": /\b(?:apartment|house|home|interior|living|property|villa|penthouse|exterior|terrace)\b/i,
  "salons-spas": /\b(?:salon|hair|spa|massage|beauty|barber|nails|facial|treatment|wellness)\b/i,
  "fitness-coaching": /\b(?:gym|fitness|training|yoga|pilates|workout|class)\b/i,
};
const mediaText = (urlOrAlt: string) => {
  try {
    const u = new URL(urlOrAlt);
    return decodeURIComponent(`${u.hostname} ${u.pathname}`).replace(/[-_/]+/g, " ");
  } catch { return urlOrAlt.replace(/[-_/]+/g, " "); }
};
export function mediaRelevanceScore(
  urlOrAlt: string, context: { pack?: string; item?: string; headline?: string } = {},
): number {
  const text = mediaText(urlOrAlt).toLowerCase();
  // Word-boundary mark tokens (re-QA 5ba19f7): substring matching
  // rank-excluded iconic-harbour-view.jpg; discovery must not
  // score as cover either.
  if (/\b(?:logo|logos|icon|icons|sprite|pixel|favicon)\b/.test(text)) return -100;
  let score = /\b(?:hero|cover|banner|gallery)\b/.test(text) ? 2 : 0;
  const pack = context.pack ?? "";
  if (MEDIA_POSITIVE_BY_PACK[pack]?.test(text)) score += 10;
  if (MEDIA_FORBIDDEN_BY_PACK[pack]?.test(text)) score -= 20;
  const itemTokens = `${context.item ?? ""} ${context.headline ?? ""}`.toLowerCase()
    .split(/[^a-z]+/).filter((t) => t.length > 3 && !/^(?:with|from|your|this|that|treatments?|services?)$/.test(t));
  // Whole-word item match: "class" must not score on "classic",
  // "spa" not on "space" (substring audit, re-QA 5ba19f7).
  for (const token of new Set(itemTokens)) {
    if (new RegExp(`\\b${token}(?:s|es)?\\b`).test(text)) score += 4;
  }
  return score;
}
/** Relevant brand photos only, best first. A photo with a
 *  cross-sector subject (negative score) is excluded for this
 *  post; neutral real photos (score >= 0) still beat sample. */
export function rankMediaUrls(
  urls: readonly string[], context: { pack?: string; item?: string; headline?: string; brandName?: string } = {},
): string[] {
  // Brand-named logo files (4strength-gym.png) rejected here so
  // every consumer (preview, stock route, template render) agrees.
  return [...new Set(urls.filter((url) => isUsableMediaUrl(url) && !isLogoLikeMedia(url, "", context.brandName ?? "")))]
    .map((url, i) => ({ url, i, score: mediaRelevanceScore(url, context) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.url);
}
/** Stock query bound to the confirmed item, not just the sector:
 *  spa -> massage, hotel rooms -> room (not pool first), clinic
 *  item -> that treatment. Sample media stays labelled. */
export function mediaQueriesForItem(pack: string, item = ""): string[] {
  const t = item.toLowerCase();
  if (pack === "clinics") {
    if (/dental|dentist|implant|teeth|orthodont/.test(t)) return ["dentist consultation patient smile", "dental clinic interior bright"];
    if (/physio|rehab/.test(t)) return ["physiotherapy treatment clinic", "physical therapy exercise patient"];
    if (/aesthetic|skin|laser|facial|botox|filler/.test(t)) return ["aesthetic facial treatment clinic", "medical spa treatment room"];
    return ["doctor consultation patient clinic", "medical clinic consultation bright"];
  }
  if (pack === "hotels-experiences") {
    if (/spa|massage|wellness/.test(t)) return ["hotel spa massage treatment", "hotel room sea view"];
    if (/breakfast|dining|restaurant/.test(t)) return ["hotel breakfast terrace", "hotel room sea view"];
    return ["hotel room sea view", "hotel pool mediterranean", "hotel breakfast terrace"];
  }
  if (pack === "hospitality") {
    if (/coffee|caf[eé]|bakery|brunch|pastry/.test(t)) return ["cafe coffee pastry table", "restaurant table food plating"];
    if (/seafood|fish/.test(t)) return ["seafood dish restaurant plating", "restaurant table food"];
    return ["restaurant table food plating", "chef plating dish restaurant"];
  }
  if (pack === "real-estate") {
    if (/letting|rental|tenant/.test(t)) return ["modern apartment interior light", "living room sea view apartment"];
    return ["mediterranean house exterior", "modern apartment interior light"];
  }
  if (pack === "salons-spas") {
    if (/spa|massage|wellness/.test(t)) return ["spa massage treatment", "spa wellness treatment room"];
    if (/barber|grooming|beard/.test(t)) return ["barber haircut salon", "barbershop grooming"];
    if (/nail|manicure|pedicure/.test(t)) return ["nails manicure salon", "beauty salon treatment"];
    return ["hair salon styling", "spa massage treatment"];
  }
  if (pack === "fitness-coaching") return ["gym training class", "pilates yoga studio class"];
  return [];
}
/** Pack for media/sample purposes from any persisted field state:
 *  Suggested sector is enough to choose labelled sample media
 *  (it is not a copy claim), so a blocked brand never falls back
 *  to generic/placeholder after reload (DWL proof). */
export function packFromFields(fields: readonly FactFieldLike[], brandName = ""): string {
  const get = (key: string) => fields.find((f) => f.fieldKey === key && f.state !== "stale" && f.value.trim())?.value.trim() ?? "";
  const stored = get("identity.sector-pack-id");
  if (stored) return stored;
  const core = `${brandName} ${get("identity.sector")} ${get("identity.category")} ${get("identity.subsector")} ${get("identity.description")}`.toLowerCase();
  if (/dental|dentist|clinic|medical|healthcare|physio|aesthetic|hospital/.test(core)) return "clinics";
  if (/hotel|resort|guest ?house|accommodation/.test(core)) return "hotels-experiences";
  if (/restaurant|caf[eé]|bakery|bistro|dining|trattoria/.test(core)) return "hospitality";
  if (/real estate|estate agency|realty|lettings|property sales/.test(core)) return "real-estate";
  if (/gym|fitness|pilates|yoga|personal training/.test(core)) return "fitness-coaching";
  if (/salon|barber|hair|beauty|spa|massage|nails/.test(core)) return "salons-spas";
  return "generic";
}

/* ── Preview-media persistence (fresh 35013b5) ───────────────────
 * The persisted content.preview-media selection is what setup
 * reload renders. OLD PATH DISABLED 2026-12-22:
 * JSON.stringify(assets).slice(0, 4000) truncated mid-string, so
 * JSON.parse failed on reload (API re-searched, UI fell back to
 * placeholder initials) whenever 6 stock assets exceeded 4k. */
export interface PreviewMediaAsset {
  id: string; url: string; attribution: string; photographer?: string;
}
export function encodePreviewMedia(
  assets: readonly PreviewMediaAsset[], limit = 4000, brandName = "",
): string {
  const kept: PreviewMediaAsset[] = [];
  for (const asset of assets) {
    // Brand-named/hero.png logos never persist as preview media
    // (QA 37129be persistence leak). OLD PATH DISABLED: isUsable only.
    if (!asset?.url || !isUsableMediaUrl(asset.url) || isLogoLikeMedia(asset.url, "", brandName)) continue;
    const next = [...kept, asset];
    if (JSON.stringify(next).length > limit && kept.length >= 1) break;
    kept.push(asset);
    if (JSON.stringify(kept).length > limit) break;
  }
  return JSON.stringify(kept.slice(0, Math.max(1, kept.length)));
}
export function decodePreviewMedia(raw: string | undefined | null, brandName = ""): PreviewMediaAsset[] {
  if (!raw) return [];
  const clean = (rows: unknown[]): PreviewMediaAsset[] => rows
    .filter((x): x is Record<string, unknown> =>
      Boolean(x) && typeof x === "object" && typeof (x as Record<string, unknown>).url === "string"
      && isUsableMediaUrl(String((x as Record<string, unknown>).url))
      && !isLogoLikeMedia(String((x as Record<string, unknown>).url), "", brandName))
    .map((x) => ({
      id: String(x.id ?? x.url), url: String(x.url),
      attribution: String(x.attribution ?? "Licensed stock"),
      ...(x.photographer ? { photographer: String(x.photographer) } : {}),
    }));
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return clean(parsed);
  } catch { /* legacy truncated row: salvage complete entries below */ }
  const salvaged: unknown[] = [];
  for (const match of raw.matchAll(/\{[^{}]*"url"\s*:\s*"[^"]+"[^{}]*\}/g)) {
    try { salvaged.push(JSON.parse(match[0])); } catch { /* incomplete entry */ }
  }
  return clean(salvaged);
}
