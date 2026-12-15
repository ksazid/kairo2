/**
 * Deep brand grounding for onboarding (saleable backlog P0-3 + §7.4).
 *
 * Generation quality is capped by brand inputs. The basic gate
 * (audience, voice tone, pillars, topics) lets Kairo draft; the deep
 * fields below are what make drafts sound like this business in its own
 * language: dialect, signature phrases, never-say words, approved
 * examples, real offers/prices, service area, audience pains, menu /
 * product terminology and competitor watchlist.
 *
 * Research rules (free-first, legal):
 * - Instagram/Facebook only through official connect (OAuth). No
 *   scraping, no passwords, no third-party profile harvesting.
 * - Website/menu/reviews only from public pages the owner supplies, or
 *   text/files the owner pastes/uploads. Review themes come from
 *   owner-supplied exports, never scraped review sites.
 * - Everything research proposes stays "suggested" until the owner
 *   confirms it. Confirmed fields are the only facts generation may
 *   rely on without a research claim.
 */
import { isNavActionItem, isValidAudienceValue } from "./brand-field-cleanup";

export type ResearchSourceKindId =
  | "instagram-official"
  | "website"
  | "menu-price-list"
  | "reviews-owner-supplied"
  | "owner-examples";

export type ResearchSourceKind = {
  id: ResearchSourceKindId;
  label: string;
  /** The only legal/free route Kairo uses for this source. */
  route: string;
  yields: readonly string[];
  never: string;
};

export const RESEARCH_SOURCE_KINDS: readonly ResearchSourceKind[] = [
  {
    id: "instagram-official",
    label: "Instagram (official connect)",
    route: "Connect via Meta OAuth in Settings. Kairo reads your own profile and recent posts through the official API.",
    yields: ["voice.tone", "voice.vocabulary", "voice.examples", "content.pillars", "identity.language"],
    never: "Never your password, never scraping other accounts.",
  },
  {
    id: "website",
    label: "Website / public pages",
    route: "Paste your own public website, about or services URL. Kairo reads pages that open without signing in.",
    yields: ["identity.description", "identity.offers", "identity.geography", "positioning.value-proposition", "audience.primary"],
    never: "Never pages behind a login, never competitor sites copied as your facts.",
  },
  {
    id: "menu-price-list",
    label: "Menu / price list",
    route: "Paste the menu or price-list link, or paste the text. Prices become publishable only after you confirm them.",
    yields: ["identity.offers", "identity.products-services", "content.terminology"],
    never: "Never invented prices — unconfirmed menu items stay suggestions.",
  },
  {
    id: "reviews-owner-supplied",
    label: "Reviews you supply",
    route: "Paste or upload reviews you already have (Google export, screenshots transcribed, testimonial text with permission).",
    yields: ["audience.pains", "audience.motivations", "voice.vocabulary", "positioning.differentiation"],
    never: "Never scraped review sites, never fake or edited testimonials.",
  },
  {
    id: "owner-examples",
    label: "Your best posts & notes",
    route: "Paste 3–5 captions you love and any owner notes (FAQs, objections, seasonal dates).",
    yields: ["voice.examples", "voice.prohibited-wording", "content.terminology", "boundaries.claims-to-avoid"],
    never: "Examples teach style only — their facts are never copied into new drafts.",
  },
] as const;

export type DeepBrandField = {
  fieldKey: string;
  section: "identity" | "positioning" | "audience" | "voice" | "content-strategy" | "goals" | "boundaries";
  label: string;
  /** Why generation needs it, in owner language. */
  why: string;
  /** Question to ask instead of inventing it. */
  question: string;
  sources: readonly ResearchSourceKindId[];
  /** Instruction handed to the drafter when confirmed. */
  generationUse: string;
};

/** Deep fields beyond the basic generation gate, in grounding priority order. */
export const DEEP_BRAND_FIELDS: readonly DeepBrandField[] = [
  {
    fieldKey: "identity.language", section: "identity",
    label: "Language & dialect",
    why: "Drafts in the language your customers actually speak — including Hinglish or local dialect where that is how you post.",
    question: "Which language(s) and dialect should posts use? Any words you always keep in English/local language?",
    sources: ["instagram-official", "owner-examples"],
    generationUse: "Write in this language/dialect; keep listed terms untranslated.",
  },
  {
    fieldKey: "voice.vocabulary", section: "voice",
    label: "Signature phrases",
    why: "The phrases customers recognise as you, so drafts do not sound like every competitor.",
    question: "Which phrases, greetings or sign-offs do you always use?",
    sources: ["instagram-official", "reviews-owner-supplied", "owner-examples"],
    generationUse: "Use signature phrases naturally, at most once per draft; never force them.",
  },
  {
    fieldKey: "voice.prohibited-wording", section: "voice",
    label: "Never-say words",
    why: "Words and claims that would embarrass you or break rules in your niche.",
    question: "Which words, promises or topics must Kairo never use?",
    sources: ["owner-examples"],
    generationUse: "Never use these words or claims.",
  },
  {
    fieldKey: "voice.examples", section: "voice",
    label: "Approved examples",
    why: "Real captions that sound like you — the strongest voice signal Kairo can learn from.",
    question: "Paste 3–5 of your best past captions.",
    sources: ["instagram-official", "owner-examples"],
    generationUse: "Imitate rhythm and voice only; never copy their facts, offers or wording.",
  },
  {
    fieldKey: "identity.offers", section: "identity",
    label: "Offers & prices you may publish",
    why: "Specific offers beat generic promotion — and only confirmed prices may ever appear.",
    question: "What are your current offers/packages and starting prices we may publish?",
    sources: ["website", "menu-price-list"],
    generationUse: "Only these confirmed offers/prices may be stated; anything else needs a claim.",
  },
  {
    fieldKey: "identity.geography", section: "identity",
    label: "Location & service area",
    why: "Local relevance: neighbourhoods, delivery radius, landmarks customers search by.",
    question: "Where are you, and which areas do you serve?",
    sources: ["website", "instagram-official"],
    generationUse: "Ground local references in this area only; do not invent branches or coverage.",
  },
  {
    fieldKey: "audience.pains", section: "audience",
    label: "Customer pains & objections",
    why: "Hooks that name the real problem outperform feature lists.",
    question: "What do customers complain about, fear, or ask before buying?",
    sources: ["reviews-owner-supplied", "owner-examples"],
    generationUse: "Open from these pains where relevant; answer objections honestly.",
  },
  {
    fieldKey: "audience.motivations", section: "audience",
    label: "Why customers choose you",
    why: "Review themes and repeat reasons — proof language in customers' own words.",
    question: "What do happy customers say made them choose you?",
    sources: ["reviews-owner-supplied"],
    generationUse: "Reflect these motivations; never turn them into invented testimonials.",
  },
  {
    fieldKey: "content.terminology", section: "content-strategy",
    label: "Menu / product terminology",
    why: "Exact dish, treatment or product names — spelled your way, every time.",
    question: "List your menu/product names exactly as customers see them.",
    sources: ["menu-price-list", "website"],
    generationUse: "Use these exact names and spellings.",
  },
  {
    fieldKey: "content.competitors-watchlist", section: "content-strategy",
    label: "Competitors to watch",
    why: "Format and topic awareness without copying anyone's content or claims.",
    question: "Which 3–5 competitors should Kairo watch for formats and topics?",
    sources: ["owner-examples"],
    generationUse: "Awareness only: never copy competitor wording, offers or claims.",
  },
] as const;

/** Basic fields generation already hard-requires (see campaign-service gate). */
export const BASIC_GENERATION_FIELDS = [
  "audience.primary", "voice.tone", "content.pillars", "content.preferred-topics",
] as const;


/**
 * Core-field validity shared by readiness scoring and confirm-clean.
 * Extraction validators alone let Ta' Nenu junk through: a scraped
 * "Nevertheless…" sentence as audience, "baker, entertainment, pastries"
 * as offers, category "Baker", and mid-word truncated fields still
 * scored 65% with 13 "clean" suggestions. These checks are the
 * readiness-layer backstop: inferred junk never counts, never bulk-
 * confirms, and caps the score (see brand-dna-readiness).
 */

const OCCUPATION_NOUN = /^(?:master\s+|head\s+|chief\s+)?(?:baker|chef|barista|waiter|waitress|bartender|hairdresser|barber|therapist|dentist|doctor|nurse|teacher|trainer|coach|driver|rider|mechanic|plumber|electrician|artist|maker|photographer|designer|developer|consultant|manager|owner|founder|entertainer|performer|singer|musician)$/i;
const ABSTRACT_JUNK_ITEM = /^(?:entertainment|culture|experience|experiences|quality|service|services|hospitality|atmosphere|ambience|ambiance|lifestyle|community|tradition|heritage|passion|craft|excellence|innovation|solutions?|products?|offerings?|menu|menus|reservations?|events?|news|blog|gallery|about|contact|home|cart(?:\s+(?:drawer|item count|items?|count))?|bag|basket|checkout|wishlist|search|account|\d+)$/i;

/** A list item that is an occupation, abstract noun or nav label. */
export function isJunkBrandListItem(item: string): boolean {
  const text = item.replace(/\s+/g, " ").trim().replace(/[.:]+$/, "");
  if (!text) return true;
  return isNavActionItem(text) || OCCUPATION_NOUN.test(text) || ABSTRACT_JUNK_ITEM.test(text)
    // Duration/from price-list chrome ("MINUTES", "45 minutes", "from from").
    || /^(?:\d+\s*)?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|duration)$|^(?:from\s*)+$/i.test(text)
    || /\b(?:cart drawer|cart item count|item count|add to (?:cart|bag|basket)|checkout|wishlist)\b/i.test(text);
}

const PEOPLE_WORD = /\b(?:diners?|guests?|customers?|shoppers?|visitors?|tourists?|travell?ers?|famil(?:y|ies)|locals?|women|men|buyers?|patients?|readers?|developers?|households?|couples?|professionals?|businesses|collectors?|enthusiasts?|owners?|tenants?|landlords?|sellers?|students?|learners?|teams?|riders?|drivers?|founders?|parents?|children|kids|foodies|residents?|neighbours?|neighbors?|clients?|members?|creators?|artists?|makers?|homeowners?|renters?|investors?|managers?|operators?|merchants?|retailers?|people|audience)\b/i;

/**
 * Audience must be a short people segment. A discourse-starter sentence
 * ("Nevertheless, whether you visit… locals and tourists looking for…")
 * or verb-phrase junk ("locals cooking for baker demonstrations") is a
 * scraped sentence, not a segment, even when it mentions people.
 */
export function isValidCoreAudienceValue(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (!isValidAudienceValue(text)) return false;
  if (text.length > 180 || text.split(" ").length > 28) return false;
  if (/[.!?]\s+[A-ZÀ-Þ]/.test(text)) return false;
  if (/^(?:nevertheless|however|meanwhile|moreover|furthermore|consequently|therefore|thus|hence|in addition|as a result|for example|in fact|of course|whether|when|while|although|though|since|because|if|after|before|originally|today|now|here|there|it|this|that|they|he|she|we|our)\b/i.test(text)) return false;
  // People segment must arrive early; a late mention is sentence filler.
  const peopleAt = text.search(PEOPLE_WORD);
  if (peopleAt < 0 || text.slice(0, peopleAt).trim().split(/\s+/).filter(Boolean).length > 5) return false;
  // Verb-phrase junk: the audience is not cooking/working for an occupation.
  if (/\b(?:cooking|baking|working|performing|singing|dancing|catering)\s+for\b/i.test(text)) return false;
  if (/\bfor\s+(?:a\s+|an\s+|the\s+)?(?:baker|chef|barista|waiter|waitress|bartender|entertainer|performer)\b/i.test(text)) return false;
  // "Locals visit/enjoy/will…" is a sentence, not a segment (unless qualified).
  const words = text.replace(/[.,;:]+$/, "").split(" ");
  if (words.length > 2 && PEOPLE_WORD.test(words[0] ?? "")
    && /^(?:visit|visits|enjoy|enjoys|love|loves|come|comes|find|finds|will|can|are|is|were|was|have|has)$/i.test(words[1] ?? "")
    && !/\b(?:who|looking for|seeking)\b/i.test(text)) return false;
  return true;
}

const OFFER_PROVENANCE = /(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,].*\(\w[\w -]*\s*·\s*\d{4}-\d{2}-\d{2}\)/i;
const OFFER_PRICE = /(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?\d/i;
const OFFER_DEAL = /\b(?:\d+\s?%\s?off|discount|free\b|happy hour|set menu|package|deal|voucher|2[- ]for[- ]1|buy one|special offer|early bird)\b/i;

function offerEntries(value: string): string[] {
  return value.split(/;|\n/).map((entry) => entry.trim()).filter(Boolean);
}
function offerEntryName(entry: string): string {
  return (entry.split(/\s*[—–-]\s*/)[0] ?? entry).trim();
}
/** An offer entry whose name is an occupation/abstract/nav noun. */
export function hasJunkOfferEntry(value: string): boolean {
  return offerEntries(value).some((entry) => {
    const name = offerEntryName(entry);
    // Comma noun lists ("baker, entertainment, pastries") are one entry
    // here; any junk noun in the list poisons it.
    return name.split(",").some((item) => isJunkBrandListItem(item.trim()));
  });
}

/**
 * An offer needs a named item with price/provenance or an explicit deal.
 * Bare noun lists ("baker, entertainment, pastries", bare "Afternoon
 * Tea") are keyword leakage, not offers.
 */
export function isValidCoreOfferValue(value: string): boolean {
  const entries = offerEntries(value);
  if (!entries.length) return false;
  return entries.some((entry) => {
    const name = offerEntryName(entry);
    if (name.split(",").some((item) => isJunkBrandListItem(item.trim()))) return false;
    if (OFFER_PROVENANCE.test(entry) || OFFER_DEAL.test(entry)) return true;
    // Priced named item ("Ftira — EUR 8.00") counts for readiness;
    // confirm-clean additionally requires channel+date provenance.
    return OFFER_PRICE.test(entry) && name.split(/\s+/).length >= 1 && name.length >= 3;
  });
}

/**
 * Products/services: at least one real item and junk nouns must not
 * dominate ("baker, entertainment, pastries" is 2/3 junk).
 */
export function isValidCoreProductsValue(value: string): boolean {
  const items = value.split(/[,;\n]/).map((item) => item.trim()
    .replace(/^(?:collections?|categories|products?|services?)\s*:\s*/i, "")).filter(Boolean);
  if (!items.length) return false;
  const junk = items.filter((item) => isJunkBrandListItem(item)).length;
  return junk < items.length && junk * 2 < items.length + (items.length === 1 ? 1 : 0)
    && !(items.length >= 2 && junk >= Math.ceil(items.length / 2));
}

/**
 * Category must name a business type, not a person ("Baker") or a
 * wrong-sector label contradicted by the rest of the Brand.
 */
export function isValidCoreCategoryValue(value: string, contextText = ""): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 3 || isNavActionItem(text)) return false;
  const businessNoun = /\b(?:bakery|bakeries|bistro|restaurant|caf[eé]|bar|hotel|shop|store|retail|clinic|salon|studio|agency|company|producer|retailer|kitchen|deli|market|gallery|workshop|gym|school|service|services|brand|label|maker|craft|food|hospitality|fashion|software|technology|consultancy|practice|venue|experience|experiences|tour|tours|rental|rentals|estate|property|fitness|beauty|dental|medical|legal|financial|education|publisher|media|motorcycle|automotive|homeware|glassware|pottery|ceramics|satchels?|handbags?|jewellery|jewelry|clothing|apparel|florist|bakery-caf[eé])\b/i;
  if (OCCUPATION_NOUN.test(text)) return false;
  if (/^(?:master|head|chief)\s+\w+$/i.test(text) && !businessNoun.test(text)) return false;
  if (ABSTRACT_JUNK_ITEM.test(text)) return false;
  const context = contextText;
  const foodContext = /\b(?:bakery|bakeries|bistro|restaurant|caf[eé]|afternoon tea|sunday roast|bistro menus?|seasonal menus?|ftira|rabbit|traditional maltese)\b/i.test(context);
  const craftContext = /\b(?:glassware|pottery|ceramics|satchels?|handbags?|handmade craft|homeware)\b/i.test(context);
  // Salon service context: a fashion/retail/craft category is leakage.
  const salonContext = /\b(?:blow[-\s]?dry|facials?|manicures?|waxing|aesthetic treatments?|hair (?:salon|styling)|beauty salon)\b/i.test(context);
  if (salonContext && /\b(?:fashion|retail|craft|homeware|bakery|bistro|restaurant)\b/i.test(text)
    && !/\b(?:salon|spa|beauty|aesthetic)\b/i.test(text)) return false;
  if (foodContext && !craftContext
    && /\b(?:handmade craft|craft producer|retail\s*\/\s*craft|homeware)\b/i.test(text)) return false;
  if (craftContext && !foodContext
    && /\b(?:bakery|bistro|restaurant|caf[eé]|afternoon tea)\b/i.test(text)) return false;
  // A lone word that is not a known business type is a keyword, not a category.
  if (!/\s/.test(text) && !businessNoun.test(text) && !/^[A-Z][\w&/-]*$/.test(text)) return false;
  if (!/\s/.test(text) && /^(?:baker|entertainment|pastries|menu|reservations?)$/i.test(text)) return false;
  return true;
}

const SPECIFIC_OFFER_TERM = /\b(afternoon tea|sunday roast|bottomless brunch|happy hour)\b/i;
const MENU_SET_ITEM = /\b(?:sunday roast|bistro menus?|seasonal menus?|set menu|brunch menu|à la carte|a la carte|tasting menu)\b/gi;

/**
 * Invented specific offers (sector-template leakage: afternoon tea on a
 * traditional Maltese restaurant) must not bulk-confirm. Corroboration
 * is price provenance, the term in evidence-ish context fields, or a
 * real menu set in the same value (Manouche: "Afternoon Tea, Sunday
 * Roast, Bistro Menus"). Sibling generated fields do not corroborate.
 */
export function hasUnsupportedSpecificOffer(value: string, evidenceContext = ""): boolean {
  const term = value.match(SPECIFIC_OFFER_TERM)?.[1];
  if (!term) return false;
  if (OFFER_PROVENANCE.test(value)) return false;
  if (new RegExp(term.replace(/\s+/g, "\\s+"), "i").test(evidenceContext)) return false;
  const menuSet = value.replace(new RegExp(term, "gi"), " ").match(MENU_SET_ITEM) ?? [];
  return menuSet.length < 2;
}

/** Voice centred on an occupation/abstract noun is keyword leakage. */
export function isJunkVoiceValue(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (/\bcentred on\s+(?:baker|chef|barista|entertainment|culture|menu|reservations?|services)\b/i.test(text)) return true;
  if (/\b(?:craft-led|food-led|fashion-led)\b/i.test(text)
    && /\b(?:salon|hair|beauty|facial|blowdry|aesthetic)\b/i.test(text)) return true;
  if (/\bfood-led\b/i.test(text) && /\b(?:dresses|resort wear|womenswear|clothing|boutique|fashion|jewellery|jewelry|scarves)\b/i.test(text)) return true;
  if (/^(?:baker|chef|entertainment|culture)$/i.test(text)) return true;
  return false;
}

const TRUNCATION_CAPS = new Set([80, 100, 120, 140, 160, 180, 200, 240, 250, 300, 320, 400, 500, 600, 700, 800, 900, 1_000, 1_200]);

/**
 * A field value that looks cut off: ellipsis, dangling function word or
 * punctuation, or exactly a known slice cap with no terminal
 * punctuation (the mid-word truncation signature). Such inferred
 * values need review; they never count or bulk-confirm.
 */
export function looksTruncatedBrandValue(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return false;
  if (/(?:…|\.\.\.)\s*$/.test(text)) return true;
  if (/[,;:]\s*$/.test(text) || /\s[-–—]\s*$/.test(text)) return true;
  if (text.split(" ").length >= 3
    && /\b(?:and|or|the|of|to|with|for|a|an|in|on|by|from|that|which|are|is|en|met|van|voor|een|het|de)\s*$/i.test(text)) return true;
  if (TRUNCATION_CAPS.has(text.length) && text.split(" ").length >= 4
    && !/[.!?)"'”’\]]$/.test(text)) return true;
  // Mid-word cap fragments: "...location in v", "The Art of Gi" as a
  // list tail. A final 1-letter token (not a/I) or a capitalised
  // 2-letter fragment after of/the is a cut word, not a value.
  const last = text.split(/[\s,;]+/).filter(Boolean).at(-1) ?? "";
  if (/^[a-z]$/i.test(last) && !/^(?:a|i)$/i.test(last)) return true;
  if (/\b(?:of|the|in|to|for)\s+[A-Z][a-z]$/u.test(text)) return true;
  if (/[,;]\s*[^,;]*\b(?:of|the)\s+[A-Z][a-z]$/u.test(text)) return true;
  return false;
}

/**
 * Word-boundary truncation: never cut a word in half when a boundary
 * exists inside the budget; ellipsis only when text was actually cut.
 * A single token longer than the budget is hard-cut with ellipsis —
 * there is no word boundary to back up to.
 */
export function truncateAtWordBoundary(value: string, maxChars: number, options: { ellipsis?: boolean } = {}): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (maxChars <= 0) return "";
  if (text.length <= maxChars) return text;
  const ellipsis = options.ellipsis !== false;
  const budget = Math.max(1, ellipsis ? maxChars - 1 : maxChars);
  let cut = text.slice(0, budget);
  const next = text[cut.length];
  if (next && !/\s/.test(next) && !/\s$/.test(cut)) {
    const boundary = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("\n"));
    if (boundary > 0) cut = cut.slice(0, boundary);
  }
  cut = cut.replace(/[\s,:;—-]+$/, "").trimEnd();
  // Drop a dangling function word left at the boundary.
  cut = cut.replace(/\s+(?:and|or|the|of|to|with|for|a|an|in|on|by|from)$/i, "").trimEnd();
  if (!cut) cut = text.slice(0, budget).trimEnd();
  return ellipsis ? `${cut}…` : cut;
}

export type GroundingFieldState = "confirmed" | "suggested" | "missing";

export type BrandGroundingReport = {
  tier: "blocked" | "basic" | "deepening" | "deep";
  tierLabel: string;
  /** 0–100 across basic + deep fields; confirmed counts full, suggested half. */
  depthScore: number;
  basic: Array<{ fieldKey: string; state: GroundingFieldState }>;
  deep: Array<{ field: DeepBrandField; state: GroundingFieldState }>;
  /** Questions for the highest-value missing deep fields (max 5). */
  missingQuestions: string[];
};

type FieldLike = { fieldKey: string; value: string; state: string };

function stateOf(fields: readonly FieldLike[], key: string): GroundingFieldState {
  const field = fields.find((item) => item.fieldKey === key && item.state !== "stale" && item.value.trim());
  if (!field) return "missing";
  if (field.state === "confirmed") return "confirmed";
  // Inferred junk is missing, not suggested: a Nevertheless-sentence
  // audience, bare-noun offers or a truncated value must not raise depth.
  if (looksTruncatedBrandValue(field.value)) return "missing";
  if (key === "audience.primary" && !isValidCoreAudienceValue(field.value)) return "missing";
  if (key === "identity.offers" && (!isValidCoreOfferValue(field.value) || hasJunkOfferEntry(field.value))) return "missing";
  return "suggested";
}

export function brandGroundingReport(fields: readonly FieldLike[]): BrandGroundingReport {
  const basic = BASIC_GENERATION_FIELDS.map((fieldKey) => ({ fieldKey, state: stateOf(fields, fieldKey) }));
  const deep = DEEP_BRAND_FIELDS.map((field) => ({ field, state: stateOf(fields, field.fieldKey) }));
  const points = (state: GroundingFieldState) => state === "confirmed" ? 1 : state === "suggested" ? 0.5 : 0;
  const total = basic.length + deep.length;
  const depthScore = Math.round(
    ([...basic, ...deep].reduce((sum, item) => sum + points(item.state), 0) / total) * 100,
  );
  const basicReady = basic.every((item) => item.state !== "missing");
  const deepConfirmed = deep.filter((item) => item.state === "confirmed").length;
  const tier = !basicReady ? "blocked"
    : deepConfirmed >= 8 ? "deep"
    : deepConfirmed >= 3 ? "deepening"
    : "basic";
  return {
    tier,
    tierLabel: tier === "blocked" ? "Not ready to generate — basic brand facts missing"
      : tier === "deep" ? "Deep grounding — drafts can sound like you"
      : tier === "deepening" ? "Grounding deepening — confirm more to sharpen voice"
      : "Basic grounding — drafts will be correct but generic",
    depthScore,
    basic,
    deep,
    missingQuestions: deep
      .filter((item) => item.state !== "confirmed")
      .slice(0, 5)
      .map((item) => item.field.question),
  };
}

/**
 * Prioritised, labelled grounding pack for generation prompts.
 * Confirmed deep fields first with their instruction; suggested fields
 * are labelled as unconfirmed context, never as facts.
 */
export function generationGroundingPack(
  fields: readonly FieldLike[],
  budgetChars = 6_000,
): { lines: string[]; confirmedKeys: string[]; suggestedKeys: string[] } {
  const lines: string[] = [];
  const confirmedKeys: string[] = [];
  const suggestedKeys: string[] = [];
  let used = 0;
  for (const deepField of DEEP_BRAND_FIELDS) {
    const field = fields.find(
      (item) => item.fieldKey === deepField.fieldKey && item.state !== "stale" && item.value.trim(),
    );
    if (!field || used >= budgetChars) continue;
    if (field.state !== "confirmed" && looksTruncatedBrandValue(field.value)) continue;
    if (field.state !== "confirmed" && deepField.fieldKey === "identity.offers"
      && (!isValidCoreOfferValue(field.value) || hasJunkOfferEntry(field.value))) continue;
    const value = truncateAtWordBoundary(field.value, Math.min(900, budgetChars - used));
    if (!value) continue;
    if (field.state === "confirmed") {
      lines.push(`${deepField.label}: ${value} (${deepField.generationUse})`);
      confirmedKeys.push(deepField.fieldKey);
    } else {
      lines.push(`${deepField.label} (unconfirmed suggestion — context only, not a fact): ${value}`);
      suggestedKeys.push(deepField.fieldKey);
    }
    used += value.length;
  }
  return { lines, confirmedKeys, suggestedKeys };
}
