/**
 * Path to 100% Brand readiness.
 *
 * brandIntelligenceScore = gaps 50 + evidence 20 + confirmed 10 + deep 20,
 * so 100 needs: every deep field present, and every suggested field
 * owner-confirmed. Auto-learning alone cannot invent approved examples,
 * never-say words or competitors — those are guided owner inputs.
 */

import {
  crossBrandName, isMenuNavHeading, isNavActionItem, isTruncatedClaim,
} from "@kairo/domain/brand-field-cleanup";
import {
  hasJunkOfferEntry, hasUnsupportedSpecificOffer, isJunkBrandListItem, isJunkVoiceValue,
  isValidCoreAudienceValue, isValidCoreCategoryValue, isValidCoreOfferValue,
  looksTruncatedBrandValue,
} from "@kairo/domain/brand-grounding";
import { isStandardExtractField } from "@kairo/domain/standard-extract";
import { classifySuggestion, isJunkTerminology, offerPricesStatus } from "@kairo/domain/final-fix";

export interface BrainFieldLike {
  fieldKey: string;
  section: string;
  value: string;
  state: string;
  version?: number;
}

const JUNK = /\b(?:join (?:our|the) team|join us|careers?|vacanc|hiring|cookie|consent|see all (?:properties|products|listings)|reviews?,\s*ratings?|centred on (?:email|phone|contact|login))\b|[\w.+-]+@[\w-]+\.[\w.]+|^#{1,6}\s|…$|\.\.\.$|^(?:e-?mail|phone|contact)\s*,|,\s*(?:e-?mail|phone|contact)\s*(?:,|$)|\(\s*0\s*\)|^(?:niet|geen)\b|\bNIET\b|https?:\/\/|www\.|\bprice observed\b|\bconfirm before\b/i;
const PLACEHOLDER = /^(?:not known yet|no evidence yet|unknown|n\/a|none|tbc|to be confirmed|placeholder|coming soon|general audience|target audience|your customers|everyone|anyone)$/i;
const JUNK_ITEM = /^(?:home|contact(?: us)?|about(?: us)?|menu|search|cart(?:\s+(?:drawer|item count|items?|count))?|bag|basket|checkout|wishlist|\d+|account|log ?in|sign ?in|sign ?up|reviews?|ratings?|cookie.*|newsletter|subscribe.*|privacy.*|terms.*|checkout|wishlist|new in|sale|shop(?: all| now)?|niet|geen|order online|order now|reservations?|book(?: a table| now| online)?|allergen information|find us|locations?|opening hours|a la carte|à la carte|our team|concept|our process|culture|n\/a)$/i;
const FOOD_CONTEXT = /\b(?:bakery|bakeries|bistro|restaurant|caf[eé]|afternoon tea|sunday roast|bistro menus?|seasonal menus?)\b/i;
const VISUAL_FIELDS = new Set([
  "content.visual-direction", "content.imagery-direction", "content.color-direction",
  "content.typography-direction", "content.logo-guidance",
]);

/**
 * A suggestion safe for 1-tap confirm-all: real value, no junk markers.
 * Context fields (the rest of the Brand) let wrong-sector values be
 * excluded: craft/homeware copy on a bakery/bistro is never clean.
 */
export function isCleanSuggestion(field: BrainFieldLike, contextFields: readonly BrainFieldLike[] = []): boolean {
  const value = field.value?.trim() ?? "";
  if (field.state === "confirmed" || field.state === "stale") return false;
  // Standard-extract only: interpretive fields (sector, category,
  // audience, objective, tone, positioning, pillars…) are owner-tap
  // suggestions, never bulk-confirmed — template contamination must
  // not become fact via "Confirm all clean".
  if (!isStandardExtractField(field.fieldKey)) return false;
  // Location never bulk-confirms: a wrong locality (Intercomp "Gozo")
  // was confirmed by Confirm-all in fresh proof. Location is a single
  // owner tap via ask-later, however clean it looks.
  if (field.fieldKey === "identity.geography") return false;
  if (value.length < 3 || PLACEHOLDER.test(value) || JUNK.test(value)
    || /\bto be confirmed\b/i.test(value)) return false;
  // Truncated value (ellipsis, dangling word, mid-word cap cut) is not clean.
  if (looksTruncatedBrandValue(value)) return false;
  // Any junk list item poisons the whole suggestion for bulk confirm.
  const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean);
  if (items.some((item) => JUNK_ITEM.test(item) || isNavActionItem(item) || /\(\s*0\s*\)/.test(item)
    || /^(?:niet|geen)\b/i.test(item) || /(?:…|\.\.\.)\s*$/.test(item))) return false;
  // Audience must be a people segment, not an about/hero blurb or a
  // scraped Nevertheless sentence / verb-phrase junk.
  if (field.fieldKey === "audience.primary" && !isValidCoreAudienceValue(value)) return false;
  // Category/sector must name a business type, not a person ("Baker").
  if (["identity.category", "identity.sector", "identity.subsector"].includes(field.fieldKey)) {
    const context = contextFields.filter((other) => other.fieldKey !== field.fieldKey)
      .map((other) => other.value).join(" ");
    if (!isValidCoreCategoryValue(value, context)) return false;
  }
  // Products/terminology: any occupation/abstract/nav noun poisons bulk confirm.
  if (["identity.products-services", "content.terminology"].includes(field.fieldKey)
    && value.split(/[,;\n]/).some((item) => isJunkBrandListItem(item.trim()))) return false;
  // Voice centred on a keyword noun is leakage, not voice.
  if (field.fieldKey.startsWith("voice.") && isJunkVoiceValue(value)) return false;
  // Sector-template leakage against the rest of the Brand is never clean:
  // food-led/Fill tables/Menu on fashion retail, cart UI in products,
  // location suffix junk, pain typo.
  const allContext = contextFields.map((other) => other.value).join(" ");
  const retailContext = /\b(?:fashion|boutique|womenswear|resort wear|dresses|clothing|jewellery|jewelry|scarves|retail)\b/i.test(allContext);
  const foodVenueContext = /\b(?:restaurant|bakery|bistro|caf[eé]|dining room|book a table|afternoon tea|sunday roast)\b/i.test(allContext);
  if (retailContext && !foodVenueContext
    && /\b(?:food-led|fill tables|menu & prices|dining experiences|takeaway orders)\b/i.test(value)) return false;
  if (/\b(?:cart drawer|cart item count|add to (?:cart|bag|basket))\b/i.test(value)) return false;
  if (field.fieldKey === "identity.geography" && /—\s*online\s+(?!store\b|shop\b)\w+/i.test(value)) return false;
  if (field.fieldKey === "audience.pains" && /\b(?:light size|right fit and size guide)\b/i.test(value) && /light size/i.test(value)) return false;
  if (field.fieldKey === "content.terminology" && retailContext && !foodVenueContext
    && /^menu$/i.test(value.trim())) return false;
  // Invented specific offers (afternoon tea with no provenance, no
  // evidence-field mention and no menu set) never bulk-confirm.
  const evidenceContext = contextFields
    .filter((other) => ["identity.description", "identity.category", "content.terminology",
      "voice.vocabulary", "voice.examples", "identity.geography"].includes(other.fieldKey))
    .map((other) => other.value).join(" ");
  if (hasUnsupportedSpecificOffer(value, evidenceContext)) return false;
  // Menu/nav headings are not signature phrases.
  if (field.fieldKey === "voice.vocabulary"
    && value.split(";").some((part) => isMenuNavHeading(part.trim()))) return false;
  // Cross-brand names in visual identity are leakage, never bulk-confirm.
  if (VISUAL_FIELDS.has(field.fieldKey) && crossBrandName(value)) return false;
  // Truncated or duplicated claims are not clean.
  if (field.fieldKey === "boundaries.claims-to-avoid") {
    const claims = value.replace(/^verify before repeating:\s*/i, "")
      .split(";").map((claim) => claim.trim().toLowerCase()).filter(Boolean);
    if (!claims.length || new Set(claims).size !== claims.length
      || claims.some((claim) => isTruncatedClaim(claim))) return false;
  }
  // Messy location (nav segments / repeated locality) is not clean.
  if (field.fieldKey === "identity.geography") {
    const segments = value.split(",").map((part) => part.trim()).filter(Boolean);
    if (segments.some((part) => isNavActionItem(part))
      || new Set(segments.map((part) => part.toLowerCase())).size !== segments.length) return false;
  }
  // Wrong sector: food evidence in the Brand beats craft/homeware copy.
  const contextText = contextFields.filter((other) => other.fieldKey !== field.fieldKey)
    .map((other) => other.value).join(" ");
  if (FOOD_CONTEXT.test(contextText)
    && !/\b(?:glassware|pottery|ceramics|satchels?|handbags?)\b/i.test(contextText)) {
    if (["identity.category", "identity.sector", "identity.subsector"].includes(field.fieldKey)
      && /\b(?:handmade craft|craft producer|retail\s*\/\s*craft|homeware)\b/i.test(value)) return false;
    if (field.fieldKey === "audience.primary"
      && /\b(?:gift buyers|homeware shoppers)\b/i.test(value)
      && !/\b(?:diners?|guests?|families|locals|visitors?)\b/i.test(value)) return false;
    if (field.fieldKey.startsWith("content.")
      && /\b(?:maker process|choosing handmade|gifting|homeware)\b/i.test(value)) return false;
    if (field.fieldKey === "positioning.value-proposition"
      && /\b(?:keep and gift|homeware|handmade pieces people)\b/i.test(value)) return false;
  }
  // Offers are only clean with currency + channel + observed date,
  // a real named item, and no junk-noun entries.
  // Final fix: evidenced lexicon service offer unblocks (Suggested,
  // owner confirms); price publish still needs channel+date in value.
  // Old price-only clean gate preserved in git history.
  if (field.fieldKey === "identity.offers") {
    if (hasJunkOfferEntry(value)) return false;
    const pack = contextFields.find((f) => f.fieldKey === "identity.sector-pack-id")?.value ?? "";
    const evidenceText = contextFields.filter((f) => f.fieldKey !== field.fieldKey).map((f) => f.value).join(" ");
    const evidenced = offerPricesStatus(evidenceText, pack, "website", "2026-12-21");
    const valueIsService = evidenced.offer && value.toLowerCase().includes(evidenced.offer.toLowerCase());
    if (!evidenced.blocked && valueIsService) return true;
    if (!isValidCoreOfferValue(value)
      || !/(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,].*\(\w[\w -]*\s*·\s*\d{4}-\d{2}-\d{2}\)/i.test(value)) return false;
  }
  if (field.fieldKey === "content.terminology" && isJunkTerminology(value)) return false;
  if (classifySuggestion(field.fieldKey, value, allContext) === "junk") return false;
  return true;
}

/** Latest clean unconfirmed field per fieldKey, ready to confirm in bulk. */
export function cleanConfirmableFields(fields: readonly BrainFieldLike[]): BrainFieldLike[] {
  const byKey = new Map<string, BrainFieldLike>();
  for (const field of fields) if (isCleanSuggestion(field, fields)) byKey.set(field.fieldKey, field);
  return [...byKey.values()];
}

/** Deep fields that count toward the last 20% of readiness. */
export const DEEP_FIELDS: Array<{ fieldKey: string; section: string; label: string; prompt: string; placeholder: string }> = [
  { fieldKey: "identity.category", section: "identity", label: "Category", prompt: "What does your brand do, in one line?", placeholder: "e.g. Handmade glassware producer and retailer" },
  { fieldKey: "identity.products-services", section: "identity", label: "Products & services", prompt: "List your main products or services.", placeholder: "e.g. Vases, candleholders, custom commissions" },
  { fieldKey: "identity.offers", section: "identity", label: "Offers & prices", prompt: "Add one real offer with price, channel and date. Only confirmed offers publish.", placeholder: "e.g. Biryani — EUR 10.00 (instagram · 2026-12-03)" },
  { fieldKey: "identity.geography", section: "identity", label: "Location & service area", prompt: "Where are you, and who do you serve locally?", placeholder: "e.g. Birkirkara, Malta" },
  { fieldKey: "identity.language", section: "identity", label: "Language & dialect", prompt: "Which language should posts use?", placeholder: "e.g. English (Malta)" },
  { fieldKey: "audience.primary", section: "audience", label: "Primary audience", prompt: "Who is your primary customer?", placeholder: "e.g. Gift buyers and visitors to Malta" },
  { fieldKey: "audience.pains", section: "audience", label: "Customer pains", prompt: "What problems or objections do customers raise?", placeholder: "e.g. Dishes can be too spicy, even when milder is requested" },
  { fieldKey: "audience.motivations", section: "audience", label: "Why customers choose you", prompt: "Why do customers choose you, in their words?", placeholder: "e.g. Authentic flavour and friendly service" },
  { fieldKey: "positioning.value-proposition", section: "positioning", label: "Positioning", prompt: "Why are you meaningfully different?", placeholder: "e.g. Malta's original handmade glass, each piece unique" },
  { fieldKey: "voice.tone", section: "voice", label: "Voice", prompt: "How should your brand sound?", placeholder: "e.g. Warm, clear and craft-led" },
  { fieldKey: "voice.vocabulary", section: "voice", label: "Signature phrases", prompt: "Phrases customers recognise as you.", placeholder: "e.g. Handmade in Malta" },
  { fieldKey: "voice.prohibited-wording", section: "voice", label: "Never-say words", prompt: "Words and claims Kairo must never use.", placeholder: "e.g. cheap, mass-produced, guaranteed" },
  { fieldKey: "voice.examples", section: "voice", label: "Approved examples", prompt: "Paste 1–2 of your best past captions, for voice only.", placeholder: "Paste a caption you love…" },
  { fieldKey: "content.pillars", section: "content-strategy", label: "Content pillars", prompt: "What should you talk about every week?", placeholder: "e.g. Maker process, product stories, gift ideas" },
  { fieldKey: "content.visual-direction", section: "content-strategy", label: "Visual direction", prompt: "How should content look and feel?", placeholder: "e.g. Close-ups of materials and maker process" },
  { fieldKey: "content.terminology", section: "content-strategy", label: "Product terminology", prompt: "Exact names, spelled your way.", placeholder: "e.g. exact product or dish names" },
  { fieldKey: "content.competitors-watchlist", section: "content-strategy", label: "Competitors to watch", prompt: "Name competitors for format awareness, never copying.", placeholder: "e.g. Competitor A, Competitor B" },
  { fieldKey: "goals.objectives", section: "goals", label: "Primary objective", prompt: "What should content accomplish?", placeholder: "e.g. Sell products online, fill tables, or generate enquiries" },
  { fieldKey: "boundaries.excluded-topics", section: "boundaries", label: "Excluded topics", prompt: "Topics Kairo must avoid — or confirm none.", placeholder: "e.g. No excluded topics" },
  { fieldKey: "boundaries.claims-to-avoid", section: "boundaries", label: "Claims to verify", prompt: "Claims Kairo must verify before repeating.", placeholder: "e.g. Verify before repeating: first, leading, since 1968" },
];

/** Deep fields still missing or placeholder — the guided steps to 100. */
export function missingDeepFields(fields: readonly BrainFieldLike[]) {
  const present = new Set(fields
    .filter((f) => f.state !== "stale" && f.value?.trim() && !PLACEHOLDER.test(f.value.trim()) && !JUNK.test(f.value)
      // Inferred junk (nav offers, about audience, heading signature,
      // cross-brand visual, wrong sector) is still missing, not present.
      && (f.state === "confirmed" || isCleanSuggestion(f, fields)))
    .map((f) => f.fieldKey));
  return DEEP_FIELDS.filter((deep) => !present.has(deep.fieldKey));
}

/** Straight-path rebuild: onboarding residual manual max 3
 *  (location/contact/price). Rest optional-later, never 17 manual.
 *  OLD PATH DISABLED 2026-12-20: missingDeepFields full list kept
 *  for Brand improve-later, not onboarding manual count. */
export function onboardingResidualFields(fields: readonly BrainFieldLike[]) {
  const priority = ["identity.geography", "identity.offers", "audience.primary"];
  return missingDeepFields(fields)
    .filter((d) => priority.includes(d.fieldKey))
    .sort((a, b) => priority.indexOf(a.fieldKey) - priority.indexOf(b.fieldKey))
    .slice(0, 3);
}

/** Only stable fields may use a shared approval. An offer never includes approval of its price. */
export function stableReviewFields(fields: readonly BrainFieldLike[]) {
  return fields.filter(field => field.fieldKey === "identity.language" &&
    field.state === "inferred" && isCleanSuggestion(field, fields));
}
