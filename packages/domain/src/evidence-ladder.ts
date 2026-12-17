/**
 * Onboarding evidence ladder + canonical deterministic validator.
 *
 * Order (never guess past it):
 *   homepage -> service/about/FAQ -> structured data (confirm-only)
 *   -> authorised Instagram -> owner Yes/No residual -> honest unknown.
 *
 * A field is only "confirmed" here when it carries a verbatim evidence
 * quote and a source URL, clears the deterministic validator, and (for
 * prices/discounts) channel + observed-date provenance. Anything else
 * routes to a residual owner question (max 3) or stays unknown.
 * Shadow evidence: homepage 88.1%, +service/about/FAQ 91.7-94%,
 * wrong/invented 0, audience the weak field — so audience auto-confirm
 * is deliberately strict and residual unknowns are asked, not guessed.
 */

export type CanonicalField =
  | "sector" | "category" | "audience" | "offer" | "tone" | "location" | "objective";

export const CANONICAL_FIELDS: readonly CanonicalField[] = [
  "sector", "category", "audience", "offer", "tone", "location", "objective",
];

/** Canonical field -> Brand Brain field key. */
export const CANONICAL_FIELD_KEYS: Record<CanonicalField, string> = {
  sector: "identity.sector",
  category: "identity.category",
  audience: "audience.primary",
  offer: "identity.offers",
  tone: "voice.tone",
  location: "identity.geography",
  objective: "goals.objectives",
};

export function canonicalFieldForKey(fieldKey: string): CanonicalField | undefined {
  const entry = (Object.entries(CANONICAL_FIELD_KEYS) as Array<[CanonicalField, string]>)
    .find(([, key]) => key === fieldKey);
  if (entry) return entry[0];
  if (fieldKey === "identity.products-services") return "offer";
  if (fieldKey === "identity.subsector") return "category";
  return undefined;
}

export type EvidenceTier =
  | "homepage" | "service-about-faq" | "structured-data"
  | "authorised-instagram" | "owner";

export const EVIDENCE_TIER_ORDER: Record<EvidenceTier, number> = {
  homepage: 0,
  "service-about-faq": 1,
  "structured-data": 2,
  "authorised-instagram": 3,
  owner: 4,
};

export type RejectReason =
  | "empty" | "junk-or-filter" | "nav-chrome" | "truncated"
  | "generic-audience" | "audience-not-people" | "service-as-audience"
  | "borderline-audience" | "hotel-location-leak" | "location-only-audience"
  | "price-without-channel-date" | "discount-without-channel-date"
  | "stale-price" | "claim-without-provenance" | "weak-objective"
  | "missing-evidence-quote" | "trivial-evidence-quote"
  | "quote-not-verbatim" | "missing-source-url" | "source-url-not-allowed"
  | "unauthorised-instagram" | "low-confidence" | "invented"
  | "sector-default-tone" | "another-brand";

export interface EvidenceCandidate {
  field: CanonicalField;
  value: string;
  /** Verbatim quote from the source page. Required to confirm. */
  evidenceQuote?: string;
  sourceUrl?: string;
  tier: EvidenceTier;
  /** 0..1; <0.70 routes to unknown/question, never auto-confirms. */
  confidence?: number;
  /** Price/discount provenance. */
  channel?: string;
  observedDate?: string;
  /** Raw source text the quote must appear in verbatim, when available. */
  sourceText?: string;
  /** Sector context for hotel-leak checks (e.g. "dive", "hotel"). */
  sectorHint?: string;
  brandName?: string;
  /** Must be true for the authorised-instagram tier; scraping never counts. */
  instagramAuthorised?: boolean;
}

export interface ValidatedField {
  field: CanonicalField;
  value: string;
  evidenceQuote: string;
  sourceUrl: string;
  tier: EvidenceTier;
  confidence: number;
}

export interface RejectedCandidate {
  candidate: EvidenceCandidate;
  reasons: RejectReason[];
}

export interface OwnerQuestion {
  field: CanonicalField;
  prompt: string;
  /** Suggestion wording only ("Is this right?"), never an assertion. */
  alternatives: string[];
  allowNoneOfThese: true;
  allowSkip: true;
}

export interface CanonicalEvidenceResult {
  confirmed: Partial<Record<CanonicalField, ValidatedField>>;
  rejected: RejectedCandidate[];
  /** Fields with no valid evidence — honest unknown, never guessed. */
  unknown: CanonicalField[];
  /** Residual owner Yes/No questions, max 3, audience/objective/tone first. */
  questions: OwnerQuestion[];
  /** When set, do not interrogate field-by-field; use this fallback. */
  fallback?: "voice-or-upload" | "honest-unknown";
}

const norm = (v: string) => v.replace(/\s+/g, " ").trim();
const lower = (v: string) => norm(v).toLowerCase();

const PRICE_RE = /(?:€|£|\$|₹|\bEUR\b|\bGBP\b|\bUSD\b|\bINR\b)\s?\d|\d\s?(?:€|£|\$|₹|\bEUR\b|\bGBP\b|\bUSD\b|\bINR\b)/i;
const DISCOUNT_RE = /\b\d{1,3}\s?%\s?off\b/i;
const CLAIM_RE = /\b(?:\d(?:\.\d)?\s*-?\s*star|★|best[- ](?:in|of|selling)|number one|#1|award[- ]winning|countdown|save the date)\b/i;
const CHANNEL_RE = /\b(?:instagram|facebook|website|in[- ]store|menu|bolt|wolt|whatsapp|online store|shop)\b/i;
const DATE_RE = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i;

const FILTER_JUNK = /^(?:no|yes|all|any|none|filter|filters|sort by|show all|view all|load more|home|menu|search|cart|checkout|wishlist|account|log ?in|sign ?in)$/i;
const FILTER_RANGE = /^\d+\s*[-–—]\s*\d+\b/;
const NAV_CHROME = /^(?:order online|order now|reservations?|book(?: a table| a treatment| an appointment| a session| a class| now| online)?|online booking|booking|appointments?|allergen information|find us|locations?|opening hours|brochures?|menus?|a la carte|à la carte|our team|our story|about(?: us)?|contact(?: us)?|n\/a|not available|coming soon|view (?:menu|all)|see (?:menu|all)|download(?: menu| brochure)?|home|all services|services|our services|all products|products|classes|timetable|schedule|privacy policy|terms(?: and| &) conditions|cookie(?:s| policy| consent)?|skip to (?:main )?content|see all (?:properties|products|listings)|brands?|pricing|prices?|rates?|cart(?:\s*\(?\d+\)?)?|basket(?:\s*\(?\d+\)?)?|checkout|wishlist|account|my account|patient education|winter school(?: programme| program)?|school (?:programme|program)|new to .+|faq|faqs|gallery|offers?|promotions?)$/i;
const JUNK_PHRASE = /\b(?:skip to (?:main )?content|accept (?:all )?cookies|cookie consent|privacy policy|terms (?:and|&) conditions|add to (?:cart|bag|basket)|checkout|log ?in|sign ?in|patient portal|reviews?,\s*ratings?)\b|\(\s*0\s*\)/i;

const PEOPLE_NOUN = /\b(?:diners?|guests?|customers?|shoppers?|visitors?|tourists?|travell?ers?|famil(?:y|ies)|locals?|women|men|buyers?|patients?|readers?|developers?|households?|couples?|professionals?|businesses|companies|collectors?|enthusiasts?|owners?|tenants?|landlords?|sellers?|students?|learners?|teams?|riders?|drivers?|divers?|snorkellers?|beginners?|founders?|parents?|children|kids|residents?|clients?|members?|subscribers?|creators?|homeowners?|renters?|investors?|managers?|operators?|merchants?|retailers?|finance leaders|decision[- ]makers?|hosts?|mums|moms|teens?|adults?)\b/i;
const GENERIC_AUDIENCE = /^(?:(?:local|all|our|the|new|valued|loyal|regular|happy|satisfied)\s+)*(?:customers?|clients?|guests?|people|audience|users?|everyone|anyone)(?:\s+(?:in|from|across|around)\s+[\p{L} ]+)?$/iu;
const BORDERLINE_ADJECTIVE = /^(?:discerning|quality[- ]conscious|premium|luxury|upmarket|select|exclusive|sophisticated)\s+(?:travell?ers?|guests?|customers?|clients?|visitors?|diners?)$/i;
const HOTEL_LEAK = /\b(?:boutique hotel|hotel guests?|guests? of the hotel|hotel visitors?|stay guests?|hospitality-led|guest stays)\b/i;
const NAV_INFO_ITEM = /^(?:what's on|become a patron|be part of us!?|accessibility(?: & facilities)?|annual reports?|departments? directory|leaflets? and brochures?|meet the team|subsidiaries|diagnostic science laboratories|digiarc|about\b.*|our (?:purpose|heritage|awards?|story|team)|group of companies|corporate|board of directors|leadership team|business|wholesale|pay bill|top up|open search dialog|best mobile network|certifications?|travel info|agent|my booking|en|commercials?|travel made simple)$/i;
const SAAS_TEMPLATE = /\b(?:ai,? saas|saas & developer|software developers|developer tools|software, developer tools)\b/i;
const SERVICE_AS_AUDIENCE = /\b(?:implants?|cleaning|treatments?|courses?|lessons?|repairs?|servicing|consultations?|appointments?|classes|training sessions?)\b/i;
const WEAK_OBJECTIVE = /^(?:learn more|find out more|discover more|explore|subscribe(?: to (?:our|the) newsletter)?|join (?:our|the) newsletter|sign up|follow us|visit (?:our|the) website|get in touch|contact us|read more)$/i;
const SECTOR_DEFAULT_TONE = /^(?:clear,? useful and audience[- ]focused|friendly and professional|warm and welcoming|professional and friendly|clear and helpful)$/i;

function isTruncated(value: string): boolean {
  const text = norm(value);
  return /(?:…|\.\.\.)\s*$/.test(text)
    || /\b(?:and|or|the|of|to|with|for|a|an|in|on|are|is|by|from|that|which)\s*$/i.test(text)
    || /\bwith an?\s+(?:store|shop|outlet|location|website|studio|workshop)\s*$/i.test(text);
}

function hasChannelDate(candidate: EvidenceCandidate, value: string): boolean {
  const channel = candidate.channel ?? (CHANNEL_RE.test(value) ? "stated" : undefined);
  const date = candidate.observedDate ?? value.match(DATE_RE)?.[0];
  return Boolean(channel && date);
}

function staleDate(candidate: EvidenceCandidate, now: Date): boolean {
  const raw = candidate.observedDate ?? candidate.value.match(DATE_RE)?.[0];
  if (!raw) return false;
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return false;
  return now.getTime() - parsed > 366 * 24 * 60 * 60 * 1000;
}

/**
 * Hard value-level checks shared by the strict ladder and the existing
 * cleanup path. Returns reason codes; empty means the value may proceed
 * (strict confirmation additionally needs quote + URL + confidence).
 */
export function validateCanonicalValue(
  field: CanonicalField,
  rawValue: string,
  context: { sectorHint?: string; evidenceText?: string; brandName?: string } = {},
): RejectReason[] {
  const value = norm(rawValue);
  const reasons: RejectReason[] = [];
  if (!value) return ["empty"];
  if (FILTER_JUNK.test(value) || FILTER_RANGE.test(value) || JUNK_PHRASE.test(value)) reasons.push("junk-or-filter");
  if (NAV_CHROME.test(value.replace(/[.:]+$/, ""))) reasons.push("nav-chrome");
  if (isTruncated(value)) reasons.push("truncated");

  const sectorIsHotel = context.sectorHint
    ? /hotel|hospitality|guesthouse|resort/i.test(context.sectorHint)
    : /\bhotel\b/i.test(context.evidenceText ?? "") && field === "sector";
  if (HOTEL_LEAK.test(value) && !sectorIsHotel && field !== "location") {
    reasons.push("hotel-location-leak");
  }
  // Template phrases need their own evidence even when a stray hotel
  // mention set the sector hint (Farsons beverage/Heritage museum read
  // as boutique-hotel/hospitality guest stays in PR337 fresh proof).
  const evidenceLower = lower(context.evidenceText ?? "");
  if (/\b(?:boutique hotel stay|hospitality-led|guest stays)\b/i.test(value)
    && evidenceLower
    && !(/\b(?:boutique hotels?|hotel stays?|guest stays|book (?:your|a) stay)\b/.test(evidenceLower) || (/\bhotels?\b/.test(evidenceLower) && /\b(?:guest ?rooms?|rooms?|suites?)\b/.test(evidenceLower)))) {
    reasons.push("hotel-location-leak");
  }
  // SaaS/developer template needs developer-product evidence; a telecom
  // mentioning software/developers in passing is not SaaS (GO Malta).
  if (SAAS_TEMPLATE.test(value) && evidenceLower
    && !/\b(?:saas|developer tools?|programming language|api documentation|software platform|developer platform|product development system|software delivery|open[ -]source database)\b/.test(evidenceLower)) {
    reasons.push("invented");
  }
  if (SAAS_TEMPLATE.test(value)
    && /\b(?:mobile network|broadband|fibre|fiber internet|pay bill|top up|telecom)\b/.test(evidenceLower)
    && !/\b(?:saas|developer tools?|programming language)\b/.test(evidenceLower)) {
    reasons.push("invented");
  }
  // A dive/clinic/salon brand located inside a hotel is not a hotel brand.
  // "Hotels / Experiences" is the shared experiences taxonomy (dive tours
  // included) — only a leak when the evidenced sector is neither hotel
  // nor an experience sector. Pure hotel/hospitality always leaks there.
  if ((field === "sector" || field === "category") && context.sectorHint
    && !/hotel|hospitality/i.test(context.sectorHint)
    && (/^(?:hotels?|hospitality)$/i.test(value)
      || (/^hotels?\s*\/\s*experiences$/i.test(value) && !/dive|experience|tour/i.test(context.sectorHint)))) {
    reasons.push("hotel-location-leak");
  }

  if (field === "audience") {
    if (GENERIC_AUDIENCE.test(value)) reasons.push("generic-audience");
    if (BORDERLINE_ADJECTIVE.test(value)) reasons.push("borderline-audience");
    if (!PEOPLE_NOUN.test(value)) {
      reasons.push(SERVICE_AS_AUDIENCE.test(value) ? "service-as-audience" : "audience-not-people");
    } else if (SERVICE_AS_AUDIENCE.test(value)
      && !/\b(?:looking for|seeking|who|for)\b/i.test(value)
      && value.split(/[,;]/).every((part) => SERVICE_AS_AUDIENCE.test(part) || !PEOPLE_NOUN.test(part))) {
      reasons.push("service-as-audience");
    }
    // Location alone ("Malta", "people in Malta" with no segment) is not an audience.
    if (/^(?:people|customers?|clients?|locals?)\s+(?:in|from)\s+[\p{L} ]+$/iu.test(value)
      && !GENERIC_AUDIENCE.test(value)) reasons.push("location-only-audience");
  }
  if (field === "offer") {
    // Nav-list fragments glued into an offer list ("…, & Experience, …"
    // Phoenicia) are truncated chrome, never a sellable offer item.
    const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean);
    if (items.some((item) => /^(?:&|and\b|or\b)/i.test(item))) reasons.push("truncated");
    // Nav/cart/pricing label lists are chrome, not offers (Onsen:
    // "Brands, Book a Treatment, Gift Vouchers, … Cart 0"; FreeMyMe:
    // "Pricing, New to Freemyme, online booking, gear, packs…").
    // Majority-nav lists reject whole; the non-nav tail is not an offer.
    const navItems = items.filter((item) => {
      const cleanItem = item.replace(/^(?:…|\.\.\.)\s*/, "").replace(/\s*(?:…|\.\.\.)$/, "").replace(/[.:]+$/, "");
      return NAV_CHROME.test(cleanItem) || NAV_INFO_ITEM.test(cleanItem)
        || /^(?:gift (?:vouchers?|cards?|certificates?)|vouchers?)$/i.test(cleanItem);
    }).length;
    if (items.length >= 3 && navItems >= 2 && navItems / items.length >= 0.3) reasons.push("nav-chrome");
    if (items.length >= 6 && navItems >= 3) reasons.push("nav-chrome");
    else if (items.length > 0 && navItems === items.length) reasons.push("nav-chrome");
    // Contamination: cross-sector terms absent from the brand's own
    // evidence (Zerafa "apartments") never confirm as an offer.
    const evidence = lower(context.evidenceText ?? "");
    if (evidence && /\bapartments?\b/i.test(value) && !/\bapartments?\b/.test(evidence)) reasons.push("invented");
    if (evidence && /\bbedrooms?\b/i.test(value) && !/\bbedrooms?\b/.test(evidence)) reasons.push("invented");
  }
  if (field === "objective" && WEAK_OBJECTIVE.test(value.replace(/[.!]+$/, ""))) {
    reasons.push("weak-objective");
  }
  if (field === "tone" && SECTOR_DEFAULT_TONE.test(value)) {
    // A default tone is only kept when the evidence itself uses those words.
    const evidence = lower(context.evidenceText ?? "");
    const words = lower(value).split(/[^a-z]+/).filter((w) => w.length > 3);
    if (!evidence || words.filter((w) => evidence.includes(w)).length < 2) {
      reasons.push("sector-default-tone");
    }
  }
  return [...new Set(reasons)];
}

/** Strict confirmation check for one ladder candidate. */
export function validateEvidenceCandidate(
  candidate: EvidenceCandidate,
  options: { brandUrl?: string; now?: Date } = {},
): RejectReason[] {
  const value = norm(candidate.value);
  const reasons = validateCanonicalValue(candidate.field, value, {
    ...(candidate.sectorHint ? { sectorHint: candidate.sectorHint } : {}),
    ...(candidate.sourceText ? { evidenceText: candidate.sourceText } : {}),
    ...(candidate.brandName ? { brandName: candidate.brandName } : {}),
  });
  const now = options.now ?? new Date();

  if (candidate.tier === "authorised-instagram" && candidate.instagramAuthorised !== true) {
    reasons.push("unauthorised-instagram");
  }
  if (candidate.confidence !== undefined && candidate.confidence < 0.7) {
    reasons.push("low-confidence");
  }

  const quote = norm(candidate.evidenceQuote ?? "");
  if (candidate.tier !== "owner") {
    if (!quote) reasons.push("missing-evidence-quote");
    else if (quote.length < 12 || quote.split(" ").length < 3) reasons.push("trivial-evidence-quote");
    else if (candidate.sourceText && !lower(candidate.sourceText).includes(lower(quote))) {
      reasons.push("quote-not-verbatim");
    }
    if (!candidate.sourceUrl) reasons.push("missing-source-url");
    else {
      try {
        const url = new URL(candidate.sourceUrl);
        if (url.protocol !== "http:" && url.protocol !== "https:") reasons.push("source-url-not-allowed");
        else if (options.brandUrl && candidate.tier !== "authorised-instagram") {
          const brandHost = new URL(options.brandUrl).hostname.toLowerCase().replace(/^www\./, "");
          const host = url.hostname.toLowerCase().replace(/^www\./, "");
          if (host !== brandHost && !host.endsWith(`.${brandHost}`)) reasons.push("source-url-not-allowed");
        }
      } catch {
        reasons.push("source-url-not-allowed");
      }
    }
    // Invented: neither the value nor its quote appears in the source text.
    if (candidate.sourceText && quote
      && !lower(candidate.sourceText).includes(lower(quote))
      && !lower(candidate.sourceText).includes(lower(value))) {
      reasons.push("invented");
    }
  }

  if (PRICE_RE.test(value) && !hasChannelDate(candidate, value)) reasons.push("price-without-channel-date");
  if (DISCOUNT_RE.test(value) && !hasChannelDate(candidate, value)) reasons.push("discount-without-channel-date");
  if ((PRICE_RE.test(value) || DISCOUNT_RE.test(value)) && staleDate(candidate, now)) reasons.push("stale-price");
  if (CLAIM_RE.test(value) && !hasChannelDate(candidate, value)
    && !/\b(?:review|testimonial|provenance|source channel)\b/i.test(value)) {
    reasons.push("claim-without-provenance");
  }
  return [...new Set(reasons)];
}

const QUESTION_PRIORITY: CanonicalField[] = [
  "audience", "objective", "tone", "offer", "category", "sector", "location",
];
const QUESTION_PROMPTS: Record<CanonicalField, string> = {
  audience: "Who is this mainly for? Is one of these right?",
  objective: "What should posts mainly achieve? Is one of these right?",
  tone: "How should posts sound? Is one of these right?",
  offer: "What is the main offer? Is one of these right?",
  category: "Which category fits best? Is one of these right?",
  sector: "Which sector fits best? Is one of these right?",
  location: "Where are you based? Is one of these right?",
};

/**
 * Run the ladder: earliest valid tier wins per field (structured data is
 * confirm-only and never overrides page evidence), invalid candidates are
 * rejected with reasons, residuals become at most 3 owner questions or an
 * honest unknown / voice-or-upload fallback. Never guesses.
 */
export function buildCanonicalEvidence(
  candidates: readonly EvidenceCandidate[],
  options: {
    brandUrl?: string;
    now?: Date;
    /** Site could not be read (bot-blocked / JS-empty): do not interrogate. */
    siteUnreadable?: boolean;
    /** Taxonomy alternatives per field — suggestions only, never auto-confirm. */
    alternatives?: Partial<Record<CanonicalField, string[]>>;
  } = {},
): CanonicalEvidenceResult {
  const ordered = [...candidates].sort(
    (a, b) => EVIDENCE_TIER_ORDER[a.tier] - EVIDENCE_TIER_ORDER[b.tier],
  );
  const confirmed: CanonicalEvidenceResult["confirmed"] = {};
  const rejected: RejectedCandidate[] = [];
  for (const candidate of ordered) {
    const reasons = validateEvidenceCandidate(candidate, options);
    if (reasons.length) {
      rejected.push({ candidate, reasons });
      continue;
    }
    if (confirmed[candidate.field]) continue; // earlier tier already won
    confirmed[candidate.field] = {
      field: candidate.field,
      value: norm(candidate.value),
      evidenceQuote: norm(candidate.evidenceQuote ?? candidate.value),
      sourceUrl: candidate.sourceUrl ?? "owner-confirmed",
      tier: candidate.tier,
      confidence: candidate.confidence ?? (candidate.tier === "owner" ? 1 : 0.8),
    };
  }
  const unknown = CANONICAL_FIELDS.filter((field) => !confirmed[field]);
  if (!unknown.length) return { confirmed, rejected, unknown, questions: [] };
  if (options.siteUnreadable || unknown.length > 3) {
    return { confirmed, rejected, unknown, questions: [], fallback: "voice-or-upload" };
  }
  const questions = QUESTION_PRIORITY.filter((field) => unknown.includes(field))
    .slice(0, 3)
    .map((field): OwnerQuestion => ({
      field,
      prompt: QUESTION_PROMPTS[field],
      alternatives: (options.alternatives?.[field] ?? []).slice(0, 3),
      allowNoneOfThese: true,
      allowSkip: true,
    }));
  return { confirmed, rejected, unknown, questions };
}

/* ------------------------------------------------------------------ links */

const LADDER_EXCLUDE = /\/(?:blog|news|legal|privacy|terms|cookies?|cart|checkout|account|login|sign-?in|wishlist|search|tag|category\/[^/]+\/?$|wp-admin|wp-json)(?:\/|$)/i;
const LADDER_TIERS: Array<{ tier: EvidenceTier; pattern: RegExp }> = [
  { tier: "service-about-faq", pattern: /\/(?:services?|treatments?|courses?|classes|menu|products?|offerings?|what-we-do|experiences?|rooms?|suites?|spa|wellness|restaurants?|bars?|dining|facilities|amenities|pool|gardens?)(?:[-/]|$)/i },
  { tier: "service-about-faq", pattern: /\/(?:about(?:-us)?|our-story|story|heritage|team|who-we-are)(?:\/|$)/i },
  { tier: "service-about-faq", pattern: /\/(?:faq|faqs|frequently-asked-questions|help|questions)(?:\/|$)/i },
  { tier: "service-about-faq", pattern: /\/(?:pricing|prices|rates|book|booking|appointments?|contact)(?:\/|$)/i },
];

/** Classify a same-domain link for the ladder; undefined = do not crawl it. */
export function classifyLadderLink(rawUrl: string, rootUrl: string): EvidenceTier | undefined {
  try {
    const url = new URL(rawUrl);
    const root = new URL(rootUrl);
    if (url.hostname.toLowerCase() !== root.hostname.toLowerCase()) return undefined;
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    // Filter/sort query chrome is junk surface, not evidence.
    if ([...url.searchParams.keys()].some((key) => /^(?:filter|sort|orderby|colour|color|size|price|facet)/i.test(key))) return undefined;
    if (url.pathname === "/" || url.pathname === root.pathname) return "homepage";
    if (LADDER_EXCLUDE.test(url.pathname)) return undefined;
    for (const { tier, pattern } of LADDER_TIERS) if (pattern.test(url.pathname)) return tier;
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Rank crawl candidates for the ladder: service, then about, then FAQ,
 * then pricing/contact; same-domain only; junk excluded; capped so the
 * whole ladder stays within ~4 pages including the homepage.
 */
export function rankEvidenceLadderLinks(
  links: readonly string[],
  rootUrl: string,
  cap = 3,
): string[] {
  const seen = new Set<string>();
  const scored: Array<{ url: string; rank: number; index: number }> = [];
  links.forEach((link, index) => {
    let url: URL;
    try { url = new URL(link, rootUrl); } catch { return; }
    const clean = `${url.origin}${url.pathname.replace(/\/$/, "") || "/"}`;
    if (seen.has(clean)) return;
    seen.add(clean);
    if (classifyLadderLink(clean, rootUrl) !== "service-about-faq") return;
    const rank = LADDER_TIERS.findIndex(({ pattern }) => pattern.test(url.pathname));
    scored.push({ url: clean, rank: rank < 0 ? 99 : rank, index });
  });
  return scored.sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, Math.max(0, cap)).map((item) => item.url);
}

/** Extract candidate URLs from sitemap XML/text, then ladder-rank them. */
export function ladderLinksFromSitemap(sitemapText: string, rootUrl: string, cap = 3): string[] {
  const urls = [...sitemapText.matchAll(/https?:\/\/[^\s<>"']+/gi)]
    .map((match) => match[0].replace(/[),.;]+$/, ""));
  return rankEvidenceLadderLinks(urls, rootUrl, cap);
}
