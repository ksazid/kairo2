/**
 * Specificity wiring (2026-12-21, shadow 25/25 first in
 * ~/workspace/specificity-wiring-shadow). Live consumer for sector
 * Brand Brain: slots map onto live Brand fields with receipts,
 * residual questions are NAMED (max 3) in the existing setup panel,
 * answering confirms geography/offers/services so freePosts drafts
 * regenerate with location/service/price. Suggested never enters
 * drafts before owner answer; nothing auto-confirms. Old unnamed
 * residual count path preserved commented in callers, not deleted.
 */
import { evaluateSectorBrandBrain, type SectorBrandBrain } from "./sector-brand-brain";
import { isUnevidencedClusterOffer } from "./straight-path";
import { formatPriceProvenance, normalizePriceProvenance, parsePriceProvenance, stripPriceProvenance } from "./price-provenance";
import { parseTypedFactReceipt, sanitizeAudienceValue } from "./typed-fact";
import { localitiesIn, deglueBrandName, hasGarbleClause, isGluedNameGarble, isPriceGarble, isTaglineOrNavJunk, normalizeTownName, repairTextEncoding, suppressGarbleClauses, suppressPriceFragments } from "./extraction-quality-gate";
export { deglueBrandName, isTaglineOrNavJunk, normalizeTownName };
export { hasGarbleClause, isPriceGarble, suppressGarbleClauses };
export {
  hasGarbleToken, isGarbleClaimPhrase, isGarbleToken, isTruncatedFinalToken,
  isTruncatedToken, repairGarblePhrase, repairGarbleText, repairGarbleToken,
} from "./extraction-quality-gate";
export { sanitizeAudienceValue } from "./typed-fact";
export { formatPriceProvenance, hasProvenancedPrice, normalizePriceProvenance, parsePriceProvenance, priceContext, pricedOfferCompatible, type PriceContext } from "./price-provenance";
export { categoryExpertiseLabel, identityFirstOfferOptions, primaryOfferCluster } from "./straight-path";

export interface WiringField {
  fieldKey: string; value: string; state: string; section?: string; version?: number;
  evidenceQuote?: string;
  /** Owning brand when known: foreign-brand fields are rejected
   *  by draft/residual consumers (fresh f069237 cross-brand). */
  brandId?: string;
}

/** Slot -> live field. Hero/service slots share products-services;
 *  price slots share offers (channel+date provenance in the value). */
export const SLOT_FIELD_MAP: Record<string, { fieldKey: string; section: string }> = {
  name: { fieldKey: "identity.name", section: "identity" },
  sector: { fieldKey: "identity.sector-pack-id", section: "identity" },
  location: { fieldKey: "identity.geography", section: "identity" },
  audience: { fieldKey: "audience.primary", section: "audience" },
  heroOffer: { fieldKey: "identity.products-services", section: "identity" },
  specialties: { fieldKey: "identity.products-services", section: "identity" },
  cuisine: { fieldKey: "identity.products-services", section: "identity" },
  amenity: { fieldKey: "identity.products-services", section: "identity" },
  roomTypes: { fieldKey: "identity.products-services", section: "identity" },
  services: { fieldKey: "identity.products-services", section: "identity" },
  focus: { fieldKey: "identity.products-services", section: "identity" },
  treatments: { fieldKey: "identity.products-services", section: "identity" },
  offerPrice: { fieldKey: "identity.offers", section: "identity" },
  setMenuPrice: { fieldKey: "identity.offers", section: "identity" },
  consultation: { fieldKey: "identity.offers", section: "identity" },
  stayOffer: { fieldKey: "identity.offers", section: "identity" },
  treatmentOffer: { fieldKey: "identity.offers", section: "identity" },
  ctaContact: { fieldKey: "identity.contact", section: "identity" },
  tone: { fieldKey: "voice.tone", section: "voice" },
};
const SERVICE_SLOT: Record<string, string> = {
  clinics: "specialties", hospitality: "cuisine",
  "hotels-experiences": "amenity", "real-estate": "focus",
  "salons-spas": "treatments", "fitness-coaching": "treatments",
};
const PRICE_SLOT: Record<string, string> = {
  clinics: "consultation", hospitality: "setMenuPrice",
  "hotels-experiences": "stayOffer", "real-estate": "offerPrice",
  "salons-spas": "treatmentOffer", "fitness-coaching": "treatmentOffer",
};

/** Proof/workspace test labels never reach customer copy:
 *  "TEST Clinic — 69f6ff9 The Dental Practice" -> "The Dental Practice". */
const TEST_SHA_TOKEN = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi;
const SECTOR_LABEL = "(?:Clinics?(?:,?\\s*(?:Dental|&|and)\\s*Aesthetics?)?|Dental(?:\\s*&\\s*Aesthetics?)?|Hotels?(?:\\s*(?:&|and|/)\\s*Experiences?)?|Restaurants?(?:\\s*(?:&|and|/)\\s*Caf[eé]s?)?|Caf[eé]s?|Real\\s+Estate|Salons?(?:,?\\s*(?:Spas?|&|and)\\s*(?:Fitness|Barbers?))?|Spas?|Fitness(?:\\s*(?:&|and)\\s*Coaching)?|Sector|Brand)";
/** Common words that may follow a capitalised TEST in real copy
 *  ("TEST DRIVE", "TEST DRAFT") — never a workspace brand label.
 *  TEST DRAFT stays distinct: it is a draft state, not a brand. */
const TEST_FOLLOWER_WORD = /^(?:DRAFT|DRIVE|DRIVES|RESULTS?|BOOKING|APPOINTMENT|SESSION|CLASS|MENU|OFFER|EVENT|DAY|WEEK|MODE|RUN|VERSION|PHASE|GROUP|CASE|CASES|QUESTION|QUESTIONS|ANSWER|ANSWERS|PAPER|EXAM|EXAMS)$/;
/** Strip proof/workspace labels wherever they sit, in every layer
 *  (display, headline, caption, CTA, offer): "TEST <sha> Sector -
 *  Name", "<sha> Sector - Name", and the bare forms that leaked in
 *  fresh 7457f5b r2 — "TEST Kempinski" and "TEST r2 Hotel -
 *  Kempinski" — mid-sentence included (fresh f069237: TEST prefix
 *  leaked into captions because only the display name was
 *  stripped, and only at string start). This is the single source
 *  for TEST stripping; hasTestShaLabel derives from it below.
 *  Uppercase TEST only: a lowercase "blood test" is real copy,
 *  and "TEST DRAFT" is a draft state, kept distinct.
 *  OLD PATH DISABLED 2026-12-22: case-insensitive TEST anywhere +
 *  sector strip anchored at ^ only.
 *  OLD PATH DISABLED 2026-12-23 (r2): only TEST+sha / TEST+sector+
 *  dash / TEST+dash shapes stripped, so bare "TEST <Name>" and
 *  "TEST r2 Hotel - <Name>" leaked into display and drafts. */
export function stripTestShaLabel(value = ""): string {
  return repairTextEncoding(value)
    // "TEST r2 Hotel - Name" / "TEST <sha> Sector - Name" /
    // "TEST r2 - Name": round/sha token + optional sector + dash.
    .replace(new RegExp(`\\bTEST\\b(?!\\s+DRAFT\\b)\\s+(?:(?:r\\d+|round\\s*\\d+|v\\d+)\\s+)?(?:[0-9a-f]{7,40}\\s+)?(?:${SECTOR_LABEL}\\s*)?[-—–:]\\s*`, "gi"), " ")
    .replace(new RegExp(`\\bTEST\\b\\s+(?:[0-9a-f]{7,40}\\s+)?${SECTOR_LABEL}\\s*[-—–:]\\s*`, "gi"), " ")
    .replace(new RegExp(`\\b[0-9a-f]{7,40}\\s+${SECTOR_LABEL}\\s*[-—–:]\\s*`, "gi"), " ")
    .replace(/\bTEST\b(?!\s+DRAFT\b)\s*[-—–:]\s*/g, " ")
    .replace(/\bTEST\b(?!\s+DRAFT\b)(?=\s+[0-9a-f]{7,40}\b)/g, " ")
    // Bare "TEST <Proper Name>" / "TEST r2 <Proper Name>", leading
    // or mid-sentence: TEST is the workspace label, the capitalised
    // name that follows is the brand and stays. A common-word
    // follower (DRAFT/DRIVE/RESULTS…) is real copy and stays whole.
    .replace(/\bTEST\b\s+(?:(?:r\d+|round\s*\d+|v\d+)\s+)?(?=[A-ZÀ-Þ][\p{L}'-]*\b)/gu,
      (match, offset: number, whole: string) => {
        const follower = whole.slice(offset + match.length)
          .match(/^[A-ZÀ-Þ][\p{L}'-]*/u)?.[0] ?? "";
        return TEST_FOLLOWER_WORD.test(follower.toUpperCase()) ? match : " ";
      })
    // A lone trailing/standalone TEST label ("Kempinski TEST").
    .replace(/\bTEST\b(?!\s+DRAFT\b)(?=\s*(?:[.!?]|$))/g, " ")
    .replace(TEST_SHA_TOKEN, " ")
    .replace(/^\s*(?:Clinic|Hotel|Restaurant|Real Estate|Salon|Fitness)\s*[-—–:]\s*/i, "")
    .replace(/[ \t]+[-—–:][ \t]*$/,"")
    .replace(/^[ \t]*[-—–:][ \t]*/,"")
    // Paragraph breaks preserved; only inline runs collapse.
    .replace(/[ \t]{2,}/g, " ").trim();
}
/** True when copy still carries a proof/workspace label. Single
 *  source: the label exists exactly when stripping changes the
 *  value (encoding repair / whitespace alone do not count), so
 *  detection can never diverge from stripping again (r2: bare
 *  "TEST Kempinski" stripped nowhere and detected nowhere).
 *  OLD PATH DISABLED 2026-12-23: hand-rolled TEST+sha/dash regex
 *  that missed every bare-TEST shape the strip also missed. */
export function hasTestShaLabel(value = ""): boolean {
  const comparable = repairTextEncoding(value)
    .replace(/[ \t]{2,}/g, " ").trim();
  return stripTestShaLabel(value) !== comparable;
}
export function displayBrandName(name = ""): string {
  // Deglue extraction-concatenated names at display too, so a stored
  // "GeorgeHotel" never renders/captions glued (fresh f069237).
  // No raw fallback: a name that is only a TEST/sha label displays
  // as empty, never as the raw label (r2 "TEST Kempinski" leak).
  // OLD PATH DISABLED 2026-12-23: `cleaned || name` resurrected
  // the raw TEST label whenever stripping emptied the name.
  return deglueBrandName(stripTestShaLabel(name)).trim();
}
const live = (fields: readonly WiringField[], fieldKey: string) =>
  fields.find((f) => f.fieldKey === fieldKey && f.state === "confirmed" && f.value?.trim())
  ?? fields.find((f) => f.fieldKey === fieldKey && f.state !== "stale" && f.value?.trim());
  // OLD PATH DISABLED 2026-12-21: first non-stale copy, inferred could shadow confirmed.

/** Draft-writer specificity (shadow 9/9, ~/workspace/draft-writer-shadow).
 *  Owner residual answer is price provenance: stamp channel+date so
 *  the writer guard passes deterministically. */
const PRICE_RE = /(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/;
/* OLD PATH DISABLED 2026-12-21 (permanent regression): canonical-only
   PROV_RE rejected deep "(source channel: website; observed date)"
   provenance. One format now: parse both, emit canonical only.
const PROV_RE = /\((\w[\w -]*)\s*·\s*(\d{4}-\d{2}-\d{2})\)/;
*/
export function stampOwnerProvenance(value: string, date: string): string {
  const v = normalizePriceProvenance(value.trim());
  return PRICE_RE.test(v) && !parsePriceProvenance(v) ? `${v} ${formatPriceProvenance("owner", date)}` : v;
}
/** Honest-unknown price/offer wording ("price not stated on website",
 *  "no current dated offer", "no priced set menu") is receipt/Unknown
 *  state, never draft copy and never a Yes-confirmable suggestion. */
export const NOT_STATED_RE = /\b(?:not stated|no\b[^.;]*\bstated\b|price not|offer not|none stated|not shown on (?:the )?website|no current dated|no priced|no (?:set menu |menu )?price (?:is )?(?:shown|listed|published)|price (?:is )?not (?:shown|listed|published))\b/i;
export function isNotStatedPhrase(value = ""): boolean {
  return NOT_STATED_RE.test(value);
}

/** Suggestion quality gate (gaps2 shadow): generic nav labels,
 *  unevidenced café/brunch/bakery, scraped audience verb-phrases and
 *  not-stated wording must never be the first/Yes-confirmable option.
 *  `evidence` is text OUTSIDE the suggestion itself (brand name,
 *  category, description) — a café suggestion cannot evidence itself. */
export function unsafeOfferText(raw: string, pack: string): boolean {
  const value = stripPriceProvenance(raw);
  if (pack === "hospitality" && /\b(?:gioiell\w*|jewell?ery|jewell?ers?|goldsmiths?|bijouterie|orafi?)\b/i.test(value)) return true;
  return hasGarbleClause(value) || /(?:https?:\/\/|www\.|<[^>]+>|&(?:nbsp|amp);|[|]{2,}|\.{3}|…|\b(?:read more|add to cart|privacy policy|accept cookies|view details)\b)/i.test(value);
}

/** Ask for a typed answer when town sources disagree. Never infer a replacement. */
export function conflictingTown(fields: readonly WiringField[], value: string): boolean {
  const town = localitiesIn(value);
  if (!town.length) return false;
  const evidence = fields.filter(f => f.state !== "stale" &&
    /^identity\.(?:geography|address|contact|places-fallback)$/.test(f.fieldKey))
    .map(f => f.fieldKey === "identity.places-fallback" ? f.value.split("|")[3] ?? "" :
      [f.value, f.evidenceQuote].join(" ")).join(" ");
  return localitiesIn(evidence).some(other => !town.includes(other));
}

export function isJunkSuggestion(value = "", opts: { pack?: string; evidence?: string } = {}): boolean {
  const t = value.trim().toLowerCase();
  if (!t) return true;
  if (isPriceGarble(value)) return true;
  if (isNotStatedPhrase(t)) return true;
  if (/^(?:restaurant menu|menu|menus|our menu|main menu|food menu|drink menu)$/.test(t)) return true;
  if (/^restaurant dining(?: and menus?)?$/.test(t) && opts.pack && opts.pack !== "hospitality") return true;
  if (/caf[eé][^.;]*brunch[^.;]*bakery|brunch[^.;]*bakery/.test(t)
    && !/caf[eé]|brunch|bakery|coffee|pastry|pastries|croissant/i.test(opts.evidence ?? "")) return true;
  // Offer-first identity gate (gaps3): a cluster suggestion that the
  // evidenced primary cluster contradicts is junk as first/Yes tap —
  // physio clinic never "Dental treatments", restaurant never
  // café/brunch (brunch on a menu is not café-primary evidence),
  // barber never "Nails…". Evidence excludes the suggestion itself.
  if (opts.pack && opts.evidence !== undefined
    && isUnevidencedClusterOffer(value, opts.pack, opts.evidence)) return true;
  // Final-proof taxonomy gates: identity evidence decides mutually
  // exclusive service modes. Pro Lets (lettings) never sales/sellers;
  // a barber never hair-styling/treatments/facials/waxing.
  const ev = (opts.evidence ?? "").toLowerCase();
  if (opts.pack === "real-estate" && ev) {
    const lettingsEv = /\b(?:lettings?|rentals?|tenants?|landlords?|to let|pro\s?lets?)\b/.test(ev);
    const salesEv = /\b(?:property sales|residential sales|commercial sales|for sale|sellers?)\b/.test(ev);
    if (lettingsEv && !salesEv && /\b(?:sales|sellers?)\b/.test(t)) return true;
    if (salesEv && !lettingsEv && /\b(?:lettings?|rentals?|tenants?|landlords?)\b/.test(t)) return true;
  }
  // Cross-sector cleaning junk (fresh proof Pillars real-estate):
  // a cleaning add-on/cluster on an agency site is not the offer.
  // Dental cleaning in clinics is a real service and stays.
  if (opts.pack && opts.pack !== "home-services" && opts.pack !== "generic"
    && /\bcleaning\b/.test(t) && !/\bdental cleaning\b/.test(t)) return true;
  if (opts.pack === "salons-spas" && /\bbarber(?:ing|shop)?\b/.test(ev)
    && /\b(?:treatments?|hair styling|facials?|waxing|manicures?|pedicures?|nails?)\b/.test(t)
    && !/\bbarber/.test(t)) return true;
  // Website quote/sentence audience is junk as a tap option; the
  // sector-pack audience is offered instead (OPA proof).
  if (/["“”]/.test(value) && !sanitizeAudienceValue(value)) return true;
  if (/\b(?:cooking|baking) for\b/.test(t)) return true;
  if (/^people \w+ing for (?:property|sale|rent|baker)/.test(t)) return true;
  // Offer = nav/tagline junk, glued-name garble (fresh f069237).
  if (isTaglineOrNavJunk(value)) return true;
  if (isGluedNameGarble(value)) return true;
  if (/^(?:follow us|christmas wishes|home|about(?: us)?|contact(?: us)?)\b/.test(t)) return true;
  return false;
}

/** Unverifiable superlative/cure claim copy. It belongs in
 *  boundaries.claims-to-avoid (a warning list), never in draft
 *  copy: a caption carrying it blocks at admission/truth gate and
 *  the whole save fails (live restaurant 0/3). */
export const BLOCKED_CLAIM_RE = /\b(cure[sd]?|guaranteed|best in malta|number one|#1|miracle|permanent results?)\b/i;
export function isBlockedClaimCopy(value = ""): boolean {
  return BLOCKED_CLAIM_RE.test(value);
}

export interface ConfirmedOfferCopy { phrase: string; price: string; receipt: string; blocked?: string }
/** Confirmed identity.offers -> draft copy. Offer phrase enters
 *  headline/caption; price only with channel+date provenance
 *  (website tap or owner stamp); listing prices isolated, never
 *  offer copy; unprovenanced price stripped, phrase kept. */
export function confirmedOfferCopy(
  value = "", opts: { allowListing?: boolean; expectedCurrency?: string } = {},
): ConfirmedOfferCopy {
  // Generation-time suppression (fresh 1df7f11): a multi-currency
  // splice with a bound expected-currency price keeps that price
  // and loses the foreign fragment, instead of the whole phrase
  // being blocked in some drafts and composed in others.
  // OLD PATH DISABLED: any garble blocked the whole offer phrase.
  if (opts.expectedCurrency) value = suppressPriceFragments(value, opts.expectedCurrency);
  // Clause-level garble (extra batch): a garble clause inside an
  // otherwise clean confirmed offer drops / loses its price; the
  // clean remainder still enters copy. OLD PATH DISABLED:
  // whole-value garble check only, diluted clause passed.
  // Only when a clean clause survives: a single garble clause
  // stays blocked whole below, never price-stripped into copy.
  if (hasGarbleClause(value) && suppressGarbleClauses(value, opts.expectedCurrency)
    && value.split(/(?<=[.!?])\s+|;\s+/).length > 1)
    value = suppressGarbleClauses(value, opts.expectedCurrency);
  // Garbled priced splice never reaches copy even if companion-
  // confirmed before this gate existed (fresh 7ddd4ce fitness).
  // Clause-aware (recurrence 2026-12-23): whole-value isPriceGarble
  // re-blocked a clean remainder whose sentences each carry one
  // bound price (legit EUR 65 beside a foreign-suppressed clause),
  // losing the legit price. A remaining garble CLAUSE blocks; a
  // single-clause garble value blocks; clean clauses pass.
  // OLD PATH DISABLED: whole-value isPriceGarble after suppression.
  if (hasGarbleClause(value)
    || (value.split(/(?<=[.!?])\s+|\n+/).filter(Boolean).length <= 1
      && isPriceGarble(value)))
    return { phrase: "", price: "", receipt: "", blocked: "price-garble-suppressed" };
  // Nav/tagline junk never reaches copy even if previously
  // confirmed (fresh f069237 offer defect).
  if (isTaglineOrNavJunk(stripTestShaLabel(value))) return { phrase: "", price: "", receipt: "", blocked: "tagline-nav-suppressed" };
  const prov = parsePriceProvenance(value);
  // Suppress not-stated clauses from copy (receipt/Unknown stays in
  // Brand Brain, not in drafts). A provenanced price clause beside
  // one survives; without a price the whole phrase is suppressed
  // ("Paid consultation — price not stated" never reaches a caption).
  // OLD PATH DISABLED 2026-12-21: not-stated wording copied verbatim.
  let raw = value;
  if (isNotStatedPhrase(raw)) {
    const kept = raw.split(/\s*[—–;]\s*|\s+-\s+/).filter((clause) => !isNotStatedPhrase(clause));
    raw = prov && PRICE_RE.test(kept.join(" ")) ? kept.join(" — ") : "";
    if (!raw.trim()) return { phrase: "", price: "", receipt: "", blocked: "not-stated-suppressed" };
  }
  // Blocked-claim clauses never reach copy even if previously
  // confirmed; a clean priced clause beside one survives.
  // OLD PATH DISABLED: claim phrase copied verbatim, save blocked.
  if (isBlockedClaimCopy(raw)) {
    const kept = raw.split(/\s*[—–;]\s*|\s+-\s+|,\s+(?!\d)/).filter((clause) => !isBlockedClaimCopy(clause));
    raw = kept.join(" — ");
    if (!raw.trim()) return { phrase: "", price: "", receipt: "", blocked: "claim-suppressed" };
  }
  const clean = stripTestShaLabel(stripPriceProvenance(raw)).replace(/\s+/g, " ").trim()
    .replace(/^(?:paid|offer)\s*[—-]\s*/i, "");
  const price = clean.match(PRICE_RE)?.[0] ?? "";
  const listing = /\b(?:penthouse|apartment|house|villa|maisonette|listing|for sale)\b/i.test(clean)
    && price && Number(price.replace(/[^\d.]/g, "")) >= 10000;
  if (listing && !(opts.allowListing && prov)) return { phrase: "", price: "", receipt: "", blocked: "listing-price-isolated" };
  if (price && !prov) return {
    phrase: clean.replace(PRICE_RE, "").replace(/\s*[—,-]\s*$/, "").trim(),
    price: "", receipt: "", blocked: "price-no-provenance",
  };
  return { phrase: clean, price, receipt: prov ? `${prov.channel} · ${prov.date}` : "" };
}
const GENERIC_SERVICE = /^(?:dental treatments?|hotel stays?(?: and rooms)?|restaurant dining(?: and menus)?|property sales|hair and beauty treatments?|aesthetic treatments?|gym memberships?(?: and classes)?|physiotherapy and rehabilitation|barbering and grooming|nails and manicures|spa and massage treatments?|caf[eé], brunch and bakery|clinic appointments and health checks)$/i;

/** Evidence text with the offer/products-services SUGGESTION itself
 *  excluded everywhere (gaps3 core bug: clinics fallback core
 *  included every field, so a "Dental treatments" suggestion
 *  evidenced itself for a physio clinic). Owner-confirmed offer
 *  values are facts and stay; identity fields lead so the primary
 *  cluster is the brand's identity, not incidental body copy. */
export function evidenceExcludingOfferSuggestion(
  fields: readonly WiringField[], identityPrefix = "",
): string {
  const usable = fields.filter((f) => f.state !== "stale"
    // Pack id ("clinics"/"salons-spas") is routing, not identity
    // evidence — it must not evidence a clinic/salon cluster.
    && f.fieldKey !== "identity.sector-pack-id"
    && !(f.state !== "confirmed" && /identity\.(products-services|offers)/.test(f.fieldKey)));
  const identity = usable.filter((f) => /identity\.(name|category|sector|subsector|description)/.test(f.fieldKey));
  const rest = usable.filter((f) => !identity.includes(f));
  return [identityPrefix, ...identity.map((f) => f.value), ...rest.map((f) => f.value)]
    .filter(Boolean).join(" ");
}
/** Named services only: a generic confirmed hero ("Dental
 *  treatments") never fills the specialties/treatments slot. */
export function specificServiceNames(value = ""): string[] {
  return value.split(/[,;]/).map((v) => v.trim())
    .filter((v) => v && !GENERIC_SERVICE.test(v));
}

/** Sector Brand Brain evaluated from live fields: confirmed taps are
 *  Confirmed slots; suggested fields carry a suggested-field receipt
 *  (literal value, observed date) and stay Suggested until answered. */
export function brandBrainFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
): SectorBrandBrain {
  const confirmed: Record<string, string> = {};
  const suggested: Record<string, { value: string; receipt: { source: string; evidence: string; date: string }; channel?: string }> = {};
  for (const [slot, { fieldKey }] of Object.entries(SLOT_FIELD_MAP)) {
    const f = live(fields, fieldKey);
    if (!f) continue;
    if (f.state === "confirmed") {
      const isServiceSlot = Object.values(SERVICE_SLOT).includes(slot);
      if (!isServiceSlot || specificServiceNames(f.value).length) confirmed[slot] ??= f.value;
      // else: generic hero confirmed, named-service slot stays Unknown -> residual asks.
    }
    else if (!suggested[slot]) {
      const channel = parsePriceProvenance(f.value)?.channel;
      suggested[slot] = {
        value: f.value,
        receipt: { source: `suggested-field:${fieldKey}`, evidence: f.value, date: observedDate },
        ...(channel ? { channel } : {}),
      };
    }
  }
  if (pack && !confirmed.sector) confirmed.sector = pack;
  return evaluateSectorBrandBrain({ sector: pack, confirmed, suggested });
}


/** Real-estate town gate (fresh 7ddd4ce Shortletsmalta): a property
 *  area mentioned in listings ("Sliema") is not the office town
 *  (Naxxar). Suggested town needs an address anchor (street/postcode/
 *  office/address wording) in its evidence; otherwise typed answer.
 *  OLD PATH DISABLED: any locality mention became the Yes town. */
export function isUnanchoredPropertyTown(pack: string, suggested: string, evidenceQuote = ""): boolean {
  if (pack !== "real-estate") return false;
  const town = suggested.replace(/,\s*Malta$/i, "").trim();
  if (!town || /^malta$/i.test(town)) return false;
  const ev = evidenceQuote;
  const anchored = /\b(?:street|road|triq|avenue|lane|square|office|address|head office|based in|located in)\b/i.test(ev)
    || /\b[A-Z]{3}\s?\d{4}\b/.test(ev) || /^\d+\s/.test(ev.trim());
  return !anchored;
}

export interface ResidualQuestion {
  slot: string; fieldKey: string; section: string; question: string; label: string;
  /** Tap option when evidence suggested a value; empty = typed answer. */
  options: string[]; receipt?: string; version?: number;
}

/** Named residual questions, max 3, ranked location -> price ->
 *  service. A Suggested geography/offers value is offered for owner
 *  confirmation (that tap is what lets it into drafts); Unknown
 *  slots ask the sector question for a typed answer. Confirmed
 *  slots are never re-asked. */
/** Persisted residual-skip state (fresh f069237): skipping was
 *  component-local state only, so reload/remount re-asked every
 *  skipped residual. Skips now persist as an owner field
 *  (content.residual-skipped, comma-separated slots) and are
 *  honoured on every read. OLD PATH DISABLED 2026-12-22:
 *  useState<Set> in the panel, lost on reload. */
export const RESIDUAL_SKIPPED_FIELD = "content.residual-skipped";
/** Canonical residual-skip alias groups (fresh 5abb322 night proof:
 *  clinic price question reappeared after skip/reload). Price slots
 *  are pack-specific names for ONE field (identity.offers) and
 *  service slots pack-specific names for identity.products-services,
 *  so a skip stored under one pack's name ("consultation") did not
 *  match the same question under another pack ("offerPrice") when
 *  the suggested/confirmed pack changed after the skip. Skipping
 *  any alias therefore skips the whole group, on read and on write,
 *  so legacy single-alias rows heal without a migration. Groups are
 *  derived from PRICE_SLOT/SERVICE_SLOT (+ the generic offerPrice
 *  fallback) so a new pack alias joins automatically. `ask:` slots
 *  are field-keyed, not pack aliases, and pass through untouched;
 *  expansion never confirms anything — Suggested stays Suggested.
 *  OLD PATH DISABLED 2026-12-22: skip stored/read as the literal
 *  pack-specific slot name only. */
export const RESIDUAL_PRICE_SLOTS: readonly string[] =
  [...new Set([...Object.values(PRICE_SLOT), "offerPrice"])];
export const RESIDUAL_SERVICE_SLOTS: readonly string[] =
  [...new Set(Object.values(SERVICE_SLOT))];
export function expandResidualSkipSlot(slot: string): string[] {
  const clean = slot.trim();
  if (!clean || clean.startsWith("ask:")) return clean ? [clean] : [];
  if (RESIDUAL_PRICE_SLOTS.includes(clean)) return [...RESIDUAL_PRICE_SLOTS];
  if (RESIDUAL_SERVICE_SLOTS.includes(clean)) return [...RESIDUAL_SERVICE_SLOTS];
  return [clean];
}
export function expandResidualSkipSlots(slots: Iterable<string>): Set<string> {
  const out = new Set<string>();
  // Entries may themselves be comma/space-joined stored values.
  for (const entry of slots)
    for (const slot of entry.split(/[,;\s]+/))
      for (const alias of expandResidualSkipSlot(slot)) out.add(alias);
  return out;
}
export function skippedResidualSlots(fields: readonly WiringField[]): Set<string> {
  // Union EVERY non-stale row, alias-expanded: duplicate rows must
  // not shadow each other. OLD PATH DISABLED 2026-12-22: first
  // non-stale row only, literal slot names only.
  return expandResidualSkipSlots(fields
    .filter((f) => f.fieldKey === RESIDUAL_SKIPPED_FIELD && f.state !== "stale")
    .map((f) => f.value ?? ""));
}
export function residualSkippedValue(
  fields: readonly WiringField[], slot: string,
  extraSlots: Iterable<string> = [],
): string {
  // Merge persisted + locally-skipped (this session) + new slot,
  // alias-expanded so the stored value is canonical for any pack.
  // OLD PATH DISABLED: persisted snapshot + new slot only — the
  // panel's fields prop never refreshes after a skip write, so a
  // second skip overwrote the first and it returned after reload.
  const slots = skippedResidualSlots(fields);
  for (const alias of expandResidualSkipSlots(extraSlots)) slots.add(alias);
  for (const alias of expandResidualSkipSlot(slot)) slots.add(alias);
  return [...slots].join(",");
}

/** Evidenced town options from Places receipts already persisted
 *  on the brand (places-fallback town segment, branch options,
 *  geography receipt). Suggested only: the owner tap confirms.
 *  OLD PATH DISABLED: town-missing residual was typed-only even
 *  when Places evidence with a town was already stored, so the
 *  town question re-asked with no tap option on every brand. */
export function placesTownOptions(fields: readonly WiringField[]): { options: string[]; receipt?: string } {
  const options: string[] = [];
  const add = (raw?: string) => {
    const town = normalizeTownName(stripTestShaLabel(raw ?? "")).trim();
    if (!town || /^malta$/i.test(town)) return;
    const value = /,\s*malta$/i.test(town) ? town : `${town}, Malta`;
    if (!options.some((o) => o.toLowerCase() === value.toLowerCase())) options.push(value);
  };
  let receipt: string | undefined;
  const places = fields.find((f) => f.fieldKey === "identity.places-fallback" && f.state !== "stale");
  if (places) {
    // value: status|mode|attempted|town|matchScore
    add(places.value.split("|")[3]);
    const parsed = parseTypedFactReceipt(places.evidenceQuote ?? "");
    add(parsed.town);
    if (options.length) receipt = [parsed.attribution ?? "Powered by Google",
      parsed.matchScore !== undefined ? `match ${parsed.matchScore}/100` : undefined,
      "Suggested — owner must confirm"].filter(Boolean).join(" · ");
  }
  const branch = fields.find((f) => f.fieldKey === "identity.branch-options" && f.state !== "stale");
  if (branch) {
    for (const option of branch.value.split("|")) add(option);
    if (options.length && !receipt) {
      const parsed = parseTypedFactReceipt(branch.evidenceQuote ?? "");
      receipt = [parsed.attribution ?? "Powered by Google", "Suggested branches — owner must confirm"].join(" · ");
    }
  }
  const geo = fields.find((f) => f.fieldKey === "identity.geography" && f.state !== "stale");
  if (geo?.evidenceQuote) {
    const parsed = parseTypedFactReceipt(geo.evidenceQuote);
    if (parsed.town) {
      add(parsed.town);
      if (!receipt && parsed.attribution) receipt = [parsed.attribution,
        parsed.matchScore !== undefined ? `match ${parsed.matchScore}/100` : undefined,
        "Suggested — owner must confirm"].filter(Boolean).join(" · ");
    }
  }
  return { options: options.filter(t => !conflictingTown(fields, t)).slice(0, 4), ...(receipt ? { receipt } : {}) };
}

/** Own/Places identity allowlist for the foreign proper-name gate
 *  (proof 8311d8a, PR409): the gate knew only the persisted brand
 *  name, so a Places display-name variant in copy/products
 *  ("Malta Homes Real Estate" on MaltaHomes, "LivingWell Health
 *  & Fitness Club" on LivingWell) blocked as foreign and drafts
 *  saved 9/15. This derives the brand's own identity names from
 *  persisted fields — server-side in the draft route, same helper
 *  in UI freePosts — with no hardcoded brand list:
 *  - brand name raw + display (deglued) form, identity.name;
 *  - Google Places display name from typed-fact receipt items
 *    (contact/geography/description/category proposals carry
 *    `item <place name>`), the description head
 *    ("<place name> — <category> in <town>"), the places-fallback
 *    receipt `name:` segment, and overlapping branch-option names;
 *  - Places town from receipts (geography/category values never
 *    allowlist themselves).
 *  Safety: a merely Suggested Places name is allowlisted only
 *  when it overlaps the brand name (squashed containment or a
 *  shared distinctive token), so a wrong match ("Ta' Cenc" on
 *  Kempinski) never self-allowlist; an owner-confirmed Places
 *  field allowlists its listing name outright — the owner has
 *  confirmed that listing is the brand. Copy-source fields
 *  (products/offers/audience/claims/content) never contribute:
 *  they are the contamination vector.
 *  OLD PATH DISABLED 2026-12-23: brandName + confirmed text only;
 *  Places identity was persisted in receipts nobody passed to
 *  the gate. */
export function identityNameAllowlist(
  fields: readonly WiringField[], brandName = "",
): string[] {
  const out: string[] = [];
  const add = (raw?: string) => {
    const value = stripTestShaLabel(raw ?? "").replace(/\s+/g, " ").trim();
    if (value.length < 3 || value.length > 120) return;
    if (!out.some((v) => v.toLowerCase() === value.toLowerCase())) out.push(value);
  };
  const squash = (text: string) => text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
  const GENERIC = new Set((
    "the hotel hotels restaurant restaurants cafe cafes clinic clinics dental salon salons "
    + "spa spas gym fitness health wellness real estate agency malta gozo club clubs centre "
    + "center studio studios bar bars kitchen dining resort resorts suites rooms boutique luxury"
  ).split(" "));
  const tokensOf = (text: string) => text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/).filter(Boolean);
  const brandSquash = squash(displayBrandName(brandName) || brandName);
  const brandTokens = new Set(tokensOf(`${brandName} ${displayBrandName(brandName)}`)
    .flatMap((t) => [t, ...t.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(" ")]));
  // Camel halves of the raw brand ("LivingWell" -> living, well).
  for (const part of brandName.split(/[^A-Za-zÀ-ÿ0-9]+/)) {
    for (const half of part.replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2").split(" "))
      brandTokens.add(half.toLowerCase());
  }
  const overlapsBrand = (name: string): boolean => {
    const nameSquash = squash(name);
    if (!brandSquash || !nameSquash) return false;
    if (brandSquash.length >= 4 && nameSquash.includes(brandSquash)) return true;
    if (nameSquash.length >= 4 && brandSquash.includes(nameSquash)) return true;
    return tokensOf(name).some((token) =>
      token.length >= 3 && !GENERIC.has(token) && brandTokens.has(token));
  };
  add(brandName);
  add(displayBrandName(brandName));
  for (const field of fields) {
    if (field.state === "stale" || !field.value?.trim()) continue;
    const confirmed = field.state === "confirmed";
    if (field.fieldKey === "identity.name") { add(field.value); continue; }
    if (field.fieldKey === "identity.geography") {
      // Geography VALUE never allowlists itself (recurrence:
      // confirmed "<Foreign>, Gozo" geography excused itself in
      // freePosts). Only the Places receipt town contributes;
      // ordinary towns pass via the locality vocabulary.
      const parsed = parseTypedFactReceipt(field.evidenceQuote ?? "");
      if (parsed.town) add(normalizeTownName(parsed.town));
    }
    // Category/sector values likewise never allowlist: descriptor
    // vocabulary covers them, a contaminated category must not
    // excuse its own foreign name.
    if (field.fieldKey === "identity.places-fallback") {
      const segments = field.value.split("|");
      if (segments[3]) add(normalizeTownName(segments[3]));
      const nameSegment = segments.find((s) => s.startsWith("name:"));
      const placeName = nameSegment?.slice("name:".length).trim();
      if (placeName && (confirmed || overlapsBrand(placeName))) add(placeName);
    }
    if (field.fieldKey === "identity.branch-options" && field.evidenceQuote) {
      // "branch options: Name, Address (placeId, match n/100); …"
      const list = field.evidenceQuote.split(/branch options:\s*/i)[1] ?? "";
      for (const entry of list.split(";")) {
        const name = entry.split(",")[0]?.trim();
        if (name && overlapsBrand(name)) add(name);
      }
    }
    if (field.fieldKey === "identity.description") {
      const head = field.value.split(/\s+[—–-]\s+/)[0]?.trim();
      const placesEvidenced = /Powered by Google|Google Places/.test(field.evidenceQuote ?? "");
      if (head && (confirmed || placesEvidenced) && (confirmed || overlapsBrand(head)))
        add(head);
    }
    // Places typed-fact receipt item = matched listing display
    // name. Identity fields only; copy-source fields excluded.
    if (/^(?:identity\.(?:contact|geography|description|category|sector|subsector|sector-pack-id)|audience\.primary)$/
      .test(field.fieldKey)
      && /Powered by Google|Google Places/.test(field.evidenceQuote ?? "")) {
      const item = parseTypedFactReceipt(field.evidenceQuote ?? "").item;
      if (item && (confirmed || overlapsBrand(item))) add(item);
      const parsedTown = parseTypedFactReceipt(field.evidenceQuote ?? "").town;
      if (parsedTown) add(normalizeTownName(parsedTown));
    }
  }
  return out.slice(0, 12);
}

export function residualQuestionsFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
): ResidualQuestion[] {
  const skipped = skippedResidualSlots(fields);
  const brain = brandBrainFromFields(fields, pack, observedDate);
  const bySlot = new Map(brain.slots.map((s) => [s.key, s]));
  const out: ResidualQuestion[] = [];
  /* Town never silently missing (fresh 35013b5, 3/5): country-only
     geography ("Malta", even companion-confirmed) or no geography
     at all — incl. generic pack where the sector brain has no
     slots — becomes a named typed town question first. Owner
     multi-location ("Across Malta") is deliberate, not missing.
     OLD PATH DISABLED 2026-12-22: Confirmed "Malta" closed the
     location slot; generic pack returned no questions. */
  const geoField = live(fields, "identity.geography");
  const geoValue = geoField?.value.trim() ?? "";
  const townMissing = !geoValue || /^malta$/i.test(geoValue);
  if (townMissing && !skipped.has("location")) {
    // Places town evidence already on the brand becomes the tap
    // option (Suggested, Powered by Google receipt); typed answer
    // remains. Nothing auto-confirms.
    const placesTown = placesTownOptions(fields);
    out.push({
      slot: "location", label: "Location",
      fieldKey: "identity.geography", section: "identity",
      question: "Which town are you in?",
      options: placesTown.options,
      ...(placesTown.receipt ? { receipt: placesTown.receipt } : {}),
      ...(geoField?.version ? { version: geoField.version } : {}),
    });
  }
  // Targeted owner questions (max 3 open): town, price/offer
  // confirm-or-update, main push, then CTA fills any free slot.
  // Contact receipt when ranked out: contactReceiptFromFields
  // below (fresh 1df7f11) — the panel shows it regardless.
  const slots = ["location", PRICE_SLOT[pack] ?? "offerPrice",
    ...(SERVICE_SLOT[pack] ? [SERVICE_SLOT[pack]!] : []), "ctaContact"];
  for (const slot of slots) {
    if (skipped.has(slot)) continue; // owner skipped: never re-ask
    if (slot === "location" && townMissing) continue; // typed town question above
    const mapped = SLOT_FIELD_MAP[slot];
    const brainSlot = bySlot.get(slot);
    if (!mapped || !brainSlot || brainSlot.status === "Confirmed"
      || brainSlot.status === "Not applicable") continue;
    const f = live(fields, mapped.fieldKey);
    const isServiceSlot = SERVICE_SLOT[pack] === slot;
    if (f?.state === "confirmed"
      && (!isServiceSlot || specificServiceNames(f.value).length)) continue;
    // Quality gate at source: junk suggestions (generic nav,
    // unevidenced café/brunch/bakery, not-stated) are never the
    // Yes-confirmable option — the question falls back to typed.
    // Evidence excludes the suggested field itself.
    // OLD PATH DISABLED 2026-12-21: evidence excluded only the mapped
    // field, so the sibling offer/products-services suggestion could
    // evidence itself. Both unconfirmed offer fields are excluded.
    const evidence = evidenceExcludingOfferSuggestion(
      fields.filter((x) => x.fieldKey !== mapped.fieldKey));
    const suggestedRaw = brainSlot.status === "Suggested" && brainSlot.value
      ? brainSlot.value : undefined;
    const suggested = suggestedRaw && !isJunkSuggestion(suggestedRaw, { pack, evidence })
      && !((isServiceSlot || mapped.fieldKey === "identity.offers") && unsafeOfferText(f?.value || suggestedRaw, pack))
      && !(slot === "location" && conflictingTown(fields, suggestedRaw))
      && !(slot === "location" && isUnanchoredPropertyTown(pack, suggestedRaw, f?.evidenceQuote ?? ""))
      ? suggestedRaw : undefined;
    out.push({
      slot, label: slot === "location" ? "Location" : slot === "ctaContact" ? "Contact" : mapped.fieldKey === "identity.offers" ? "Offer" : "Services",
      fieldKey: mapped.fieldKey, section: mapped.section,
      question: mapped.fieldKey === "identity.offers"
        ? (suggested ? "Confirm this price/offer, or update it — prices go stale."
          : "What is the current price/offer?")
        : slot === "ctaContact" ? "How should people book or contact you?"
        : brainSlot.question,
      options: suggested ? [suggested] : [],
      // Contact receipt even when Unknown (fresh 5d3e78): explicit
      // no-contact-found line, never a missing/generic receipt.
      ...(slot === "ctaContact" && !suggested
        ? { receipt: "No contact found on your site or Google listing — type it or skip" } : {}),
      ...(suggested && brainSlot.receipt
        ? { receipt: slot === "ctaContact"
            // Contact question carries the same persisted-field
            // receipt as the panel line (Suggested contact +
            // Powered by Google), never a bare "Suggested value".
            // OLD PATH DISABLED: generic suggested-value receipt.
            ? contactReceiptFromFields(fields).receipt
            : (() => {
            const parsed = parseTypedFactReceipt(f?.evidenceQuote ?? "");
            return [parsed.attribution,
              parsed.matchScore !== undefined ? `match ${parsed.matchScore}/100` : undefined,
              parsed.town ? `town ${parsed.town}` : undefined,
              `Suggested value · ${brainSlot.receipt.date}`].filter(Boolean).join(" · ");
          })() }
        : {}),
      ...(f?.version ? { version: f.version } : {}),
    });
  }
  // Generic/non-demo pack has no sector-brain slots, so the loop
  // above never emits contact (fresh 1df7f11 receipt absent).
  // Contact is pack-independent: ask it with its receipt whenever
  // it is neither confirmed nor skipped. Suggested stays Suggested.
  if (!out.some((q) => q.slot === "ctaContact") && !skipped.has("ctaContact")) {
    const contact = live(fields, "identity.contact");
    if (contact?.state !== "confirmed") {
      const suggested = contact?.value.trim() && !isJunkSuggestion(contact.value)
        ? contact.value.trim() : undefined;
      out.push({
        slot: "ctaContact", label: "Contact",
        fieldKey: "identity.contact", section: "identity",
        question: "How should people book or contact you?",
        options: suggested ? [suggested] : [],
        // Same persisted-field receipt (attribution included);
        // OLD PATH DISABLED: `Suggested value · ${observedDate}`
        // dropped Powered by Google on generic-pack brands.
        receipt: contactReceiptFromFields(fields).receipt,
        ...(contact?.version ? { version: contact.version } : {}),
      });
    }
  }
  return out.slice(0, 3);
}

/** Contact receipt from persisted fields alone (fresh 1df7f11):
 *  shown even when the contact question itself is skipped or
 *  ranked out, and identical after reload because it derives
 *  only from the persisted contact field + residual-skip field.
 *  OLD PATH DISABLED: receipt lived only inside the residual
 *  question, so skipping/ranking-out erased it from the panel. */
export function contactReceiptFromFields(
  fields: readonly WiringField[],
): { status: "confirmed" | "suggested" | "unknown" | "skipped"; receipt: string } {
  const contact = live(fields, "identity.contact");
  // Places attribution rides the receipt in every state it sourced
  // (fresh 9133129: receipt existed but carried no Powered by
  // Google, and the panel suppressed it when asked/confirmed, so
  // setup showed a contact receipt on 0/5 brands).
  // OLD PATH DISABLED: bare value, no attribution/match.
  const parsed = parseTypedFactReceipt(contact?.evidenceQuote ?? "");
  const attribution = [parsed.attribution,
    parsed.matchScore !== undefined ? `match ${parsed.matchScore}/100` : undefined,
  ].filter(Boolean).join(" · ");
  const suffix = attribution ? ` · ${attribution}` : "";
  const usable = contact?.value.trim() && !isJunkSuggestion(contact.value)
    ? contact.value.trim() : undefined;
  if (contact?.state === "confirmed" && usable)
    return { status: "confirmed", receipt: `Contact confirmed: ${usable}${suffix}` };
  if (skippedResidualSlots(fields).has("ctaContact"))
    return { status: "skipped", receipt: "Contact skipped — no contact shown in posts until you add one" };
  if (usable)
    return { status: "suggested",
      receipt: `Suggested contact (not confirmed): ${usable}${suffix} · Suggested — owner must confirm` };
  return { status: "unknown", receipt: "No contact found on your site or Google listing — type it or skip" };
}

/** Answering a residual question confirms exactly that live field;
 *  freePosts then regenerates with confirmed geography/offers. */
export function applyResidualAnswer<T extends WiringField>(
  fields: readonly T[], question: ResidualQuestion, value: string,
  date = new Date().toISOString().slice(0, 10),
): T[] {
  const rest = fields.filter((f) => f.fieldKey !== question.fieldKey);
  const prior = live(fields, question.fieldKey);
  const answer = question.fieldKey === "identity.offers"
    ? stampOwnerProvenance(value, date)
    : question.fieldKey === "identity.geography"
      // Typed town wins; encoding repaired + canonicalised
      // ("San %C4%A0wann" -> "San Gwann"); multi-location
      // "Across Malta" preserved, never collapsed.
      ? normalizeTownName(stripTestShaLabel(value))
      : stripTestShaLabel(value).trim();
  // Service/offer residual merges behind the confirmed hero offer so
  // the Offer header is never overwritten by the last answer.
  // OLD PATH DISABLED 2026-12-21: replace field with residual answer.
  const merged = prior?.state === "confirmed" && prior.value.trim()
    && question.fieldKey !== "identity.geography"
    && !prior.value.toLowerCase().includes(answer.toLowerCase())
    ? `${prior.value.trim()}, ${answer}` : answer;
  return [...rest, {
    fieldKey: question.fieldKey, section: question.section,
    value: merged, state: "confirmed",
  } as T];
}
