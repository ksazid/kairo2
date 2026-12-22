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
import { isPriceGarble } from "./extraction-quality-gate";
export { isPriceGarble };
export { sanitizeAudienceValue } from "./typed-fact";
export { formatPriceProvenance, hasProvenancedPrice, normalizePriceProvenance, parsePriceProvenance, priceContext, pricedOfferCompatible, type PriceContext } from "./price-provenance";
export { categoryExpertiseLabel, identityFirstOfferOptions, primaryOfferCluster } from "./straight-path";

export interface WiringField {
  fieldKey: string; value: string; state: string; section?: string; version?: number;
  evidenceQuote?: string;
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
/** Strip proof/workspace labels wherever they sit (final proof
 *  0c90a25: "0c90a25 Clinic - GiltHealth" leaked into draft copy —
 *  hyphen separator + SHA-first order beat the em-dash-only regex).
 *  OLD PATH DISABLED 2026-12-22: ^TEST.*?—<sha> prefix only. */
export function stripTestShaLabel(value = ""): string {
  return value
    .replace(/\bTEST\b/gi, " ")
    .replace(TEST_SHA_TOKEN, " ")
    .replace(/^\s*(?:Clinic|Hotel|Restaurant|Real Estate|Salon|Fitness)\s*[-—–:]\s*/i, "")
    .replace(/\s*[-—–:]\s*$/,"")
    .replace(/^\s*[-—–:]\s*/,"")
    .replace(/\s{2,}/g, " ").trim();
}
export function displayBrandName(name = ""): string {
  const cleaned = stripTestShaLabel(name);
  return cleaned || name;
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
  if (opts.pack === "salons-spas" && /\bbarber(?:ing|shop)?\b/.test(ev)
    && /\b(?:treatments?|hair styling|facials?|waxing|manicures?|pedicures?|nails?)\b/.test(t)
    && !/\bbarber/.test(t)) return true;
  // Website quote/sentence audience is junk as a tap option; the
  // sector-pack audience is offered instead (OPA proof).
  if (/["“”]/.test(value) && !sanitizeAudienceValue(value)) return true;
  if (/\b(?:cooking|baking) for\b/.test(t)) return true;
  if (/^people \w+ing for (?:property|sale|rent|baker)/.test(t)) return true;
  if (/^(?:follow us|christmas wishes|home|about(?: us)?|contact(?: us)?)\b/.test(t)) return true;
  return false;
}

export interface ConfirmedOfferCopy { phrase: string; price: string; receipt: string; blocked?: string }
/** Confirmed identity.offers -> draft copy. Offer phrase enters
 *  headline/caption; price only with channel+date provenance
 *  (website tap or owner stamp); listing prices isolated, never
 *  offer copy; unprovenanced price stripped, phrase kept. */
export function confirmedOfferCopy(value = "", opts: { allowListing?: boolean } = {}): ConfirmedOfferCopy {
  // Garbled priced splice never reaches copy even if companion-
  // confirmed before this gate existed (fresh 7ddd4ce fitness).
  if (isPriceGarble(value)) return { phrase: "", price: "", receipt: "", blocked: "price-garble-suppressed" };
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
export function residualQuestionsFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
): ResidualQuestion[] {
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
  if (townMissing) {
    out.push({
      slot: "location", label: "Location",
      fieldKey: "identity.geography", section: "identity",
      question: "Which town are you in?",
      options: [],
      ...(geoField?.version ? { version: geoField.version } : {}),
    });
  }
  // Targeted owner questions (max 3 open): town, price/offer
  // confirm-or-update, main push, then CTA fills any free slot.
  const slots = ["location", PRICE_SLOT[pack] ?? "offerPrice",
    ...(SERVICE_SLOT[pack] ? [SERVICE_SLOT[pack]!] : []), "ctaContact"];
  for (const slot of slots) {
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
      && !(slot === "location" && isUnanchoredPropertyTown(pack, suggestedRaw, f?.evidenceQuote ?? ""))
      ? suggestedRaw : undefined;
    out.push({
      slot, label: slot === "location" ? "Location" : mapped.fieldKey === "identity.offers" ? "Offer" : "Services",
      fieldKey: mapped.fieldKey, section: mapped.section,
      question: mapped.fieldKey === "identity.offers"
        ? (suggested ? "Confirm this price/offer, or update it — prices go stale."
          : "What is the current price/offer?")
        : slot === "ctaContact" ? "How should people book or contact you?"
        : brainSlot.question,
      options: suggested ? [suggested] : [],
      ...(suggested && brainSlot.receipt
        ? { receipt: (() => {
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
  return out.slice(0, 3);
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
      // Typed town wins verbatim (curly apostrophe normalised);
      // multi-location "Across Malta" is preserved, never collapsed.
      ? value.replace(/[’‘]/g, "'").trim()
      : value.trim();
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
