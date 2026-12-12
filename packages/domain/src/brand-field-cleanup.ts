/**
 * Clean-up layer between raw extraction and Brand Brain fields.
 *
 * Raw snippets are evidence, never field values. This module:
 * - rejects noise (structured-data leaks, social URLs, delivery/checkout
 *   boilerplate, AST/JSON keys, navigation labels);
 * - rewrites a clean value from the evidence sentence and keeps the
 *   sentence separately as the field's evidence quote;
 * - normalises the brand name (page titles are not brand names, and
 *   near-miss spellings of the brand's own words are corrected);
 * - dedupes topic lists across near-duplicates;
 * - marks audience / voice / objective as medium-confidence inference;
 * - drops anything it cannot clean — unknown stays unknown.
 */
import type { BrandBrainProposal } from "./brand-brain-bootstrap";
import { isPlaceholderBrandValue } from "./brand-placeholder";

export const MEDIUM_INFERRED_FIELDS = new Set([
  "audience.primary", "audience.pains", "audience.motivations", "audience.sophistication",
  "voice.tone", "voice.vocabulary", "goals.objectives",
]);

const SOCIAL_URL = /https?:\/\/(?:www\.)?(?:facebook|instagram|tiktok|youtube|pinterest|x|twitter|linkedin)\.com\/[^\s)"']*/gi;
const ANY_URL = /https?:\/\/[^\s)"']+/gi;
const NOISE_PATTERNS: RegExp[] = [
  /\bListItem\b/i,
  /\b(?:BreadcrumbList|ItemList|WebPage|Organization|LocalBusiness|Product|Offer|AggregateRating)\s*:/,
  /"@type"\s*:/,
  /\b(?:type|root|children|props|className)\s*[:;]/i,
  /^(?:type|root|children|props|paragraph|heading|text|span|div)(?:\s*;\s*(?:type|root|children|props|paragraph|heading|text|span|div))+$/i,
  /\b(?:leave in a safe place|safe place|delivery instructions|track (?:your )?order|returns? (?:&|and) exchanges?|shipping (?:&|and) returns?|free (?:uk )?delivery|checkout|add to (?:cart|bag|basket)|buy now|shop now|read more|learn more|sign up|subscribe|cookie|privacy policy|terms (?:&|and) conditions|please (?:carefully )?return|return your|dust bag|refund|exchange (?:your|within)|warranty claim)\b/i,
  /\bSocial:\s*https?:/i,
];

export function isNoiseText(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return true;
  if (NOISE_PATTERNS.some((pattern) => pattern.test(text))) return true;
  // A value that is mostly URLs is a link dump, not a brand fact.
  if (/https?:\/\//i.test(text)) {
    const withoutUrls = text.replace(ANY_URL, " ").replace(/\s+/g, " ").trim();
    if (withoutUrls.length < Math.max(12, text.length * 0.45)) return true;
  }
  return false;
}

/** Noise that must not even appear as an evidence quote. */
export function isHardNoiseText(value: string): boolean {
  return /\bListItem\b|\bSocial:\s*https?:|"@type"\s*:|\b(?:type|root|children|props|className)\s*[:;]|\b(?:leave in a safe place|delivery instructions|checkout|add to (?:cart|bag|basket)|please (?:carefully )?return|return your|dust bag|refund)\b/i.test(value)
    || /^(?:type|root|children|props|paragraph)(?:\s*;\s*(?:type|root|children|props|paragraph))+$/i.test(value.trim());
}

/** Strip noise fragments; return undefined when nothing usable remains. */
export function stripNoise(value: string): string | undefined {
  let text = value.replace(/\s+/g, " ").trim();
  text = text.replace(SOCIAL_URL, " ");
  text = text.replace(/\bSocial:\s*/gi, " ");
  text = text.replace(/\bListItem:\s*/gi, " ");
  text = text.replace(/\s+/g, " ").replace(/^[\s,;:·|–—-]+|[\s,;:·|–—-]+$/g, "").trim();
  if (!text || isNoiseText(text)) return undefined;
  return text;
}

/**
 * Short brand name from a page title / owner name. SEO titles such as
 * "Leather Satchels & Handbags Handcrafted in the UK" are descriptions,
 * not names; prefer the owner-supplied name, else the first title segment
 * only when it looks like a name (short, no product-list verbs).
 */
export function normaliseBrandName(ownerName: string | undefined, title: string | undefined): string | undefined {
  const owner = ownerName?.replace(/\s+/g, " ").trim().replace(/\s+Test(?:\s*\d+)?$/i, "").trim();
  if (owner && owner.length >= 2 && owner.length <= 60) return owner;
  const first = title?.split(/[|·–—]/)[0]?.trim();
  if (first && first.length <= 40 && !/\b(?:handcrafted|handmade|shop|buy|best|official site|home)\b/i.test(first)
    && first.split(" ").length <= 5) return first;
  return undefined;
}

/** Correct near-miss spellings: brand words win, then frequent source words.
 * A misspelling present in the source ("Satchell" in nav) must not legitimise
 * itself — the correct form ("Satchel"/"satchels") is far more frequent. */
export function correctNearMissSpellings(value: string, vocabulary: readonly string[], brandName?: string): string {
  const counts = new Map<string, number>();
  for (const item of vocabulary) for (const w of item.toLowerCase().split(/[^a-zà-ÿ]+/i)) {
    if (w.length >= 4) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const brandWords = new Set((brandName ?? "").toLowerCase().split(/[^a-zà-ÿ]+/i).filter((w) => w.length >= 4));
  return value.replace(/[A-Za-zÀ-ÿ]{5,}/g, (word) => {
    const lower = word.toLowerCase();
    if (brandWords.has(lower)) return word;
    let best: string | undefined; let bestCount = 0;
    for (const candidateRaw of [...brandWords, ...counts.keys()]) {
      const candidate = candidateRaw.replace(/sses$/, "ss").replace(/ies$/, "y").replace(/s$/, "");
      if (candidate.length < 4 || candidate === lower || lower === `${candidate}s` || lower === `${candidate}es` || (lower.endsWith("s") && candidate === lower.slice(0,-1)) || editDistance(lower, candidate) !== 1) continue;
      const count = brandWords.has(candidate) ? Number.MAX_SAFE_INTEGER : (counts.get(candidateRaw) ?? 0) + (counts.get(`${candidate}s`) ?? 0);
      if (count > bestCount) { best = candidate; bestCount = count; }
    }
    if (!best) return word;
    // Only override a spelling the source also uses when correct form dominates.
    if (counts.has(lower) && bestCount < (counts.get(lower) ?? 0) * 2 && !brandWords.has(best)) return word;
    return /^[A-Z]/.test(word) ? best[0]!.toUpperCase() + best.slice(1) : best;
  });
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return 2;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (a.length - i) + (b.length - j);
}

const TOPIC_FIELDS = new Set(["content.pillars", "content.preferred-topics", "content.core-topics", "content.related-topics", "content.evergreen-topics", "content.freshness-topics"]);

/** Dedupe a topic list, dropping near-duplicates ("Collections" vs "New collections"). */
export function dedupeTopics(value: string): string {
  const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean);
  const kept: string[] = [];
  for (const item of items) {
    const norm = item.toLowerCase().replace(/^(?:new|latest)\s+/, "").replace(/\s+(?:guidance|updates?|stories)$/, "").trim();
    const duplicateIndex = kept.findIndex((existing) => {
      const existingNorm = existing.toLowerCase().replace(/^(?:new|latest)\s+/, "").replace(/\s+(?:guidance|updates?|stories)$/, "").trim();
      return existingNorm === norm || existingNorm.includes(norm) || norm.includes(existingNorm);
    });
    if (duplicateIndex >= 0) {
      // Keep the more specific (longer) phrasing.
      if (item.length > kept[duplicateIndex]!.length) kept[duplicateIndex] = item;
      continue;
    }
    kept.push(item);
  }
  return kept.join(", ");
}


const NAV_ITEM = /^(?:new in|new arrivals|shop(?: all| by.*| now)?|sale|bestsellers?|best sellers?|men'?s|women'?s|unisex|collections?|gift cards?|about(?: us)?|contact|home|search|account|cart|bag|basket|wishlist|stores?|journal|blog|autumn\s*\|\s*winter.*|spring\s*\|\s*summer.*|ss\d{2}|aw\d{2})$/i;

/** Clean product/terminology list: drop nav labels, brand name, truncated items. */
export function cleanProductList(value: string, brandName?: string): string | undefined {
  const brand = brandName?.toLowerCase();
  const items = value.split(/[,;]/).map((i) => i.trim().replace(/\s+/g, " ")).filter(Boolean)
    .filter((i) => !NAV_ITEM.test(i) && !/[…]$|\.\.\.$|'\d$/.test(i) && i.length <= 60)
    .filter((i) => i.toLowerCase() !== brand && !/^(?:the\s+)?(?:shop|buy|discover|explore)\b/i.test(i));
  const seen = new Set<string>(); const kept: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase().replace(/s$/, "");
    if (seen.has(key)) continue; seen.add(key); kept.push(item);
  }
  return kept.length ? kept.slice(0, 10).join(", ") : undefined;
}

function cleanMotivations(value: string): string | undefined {
  const text = stripNoise(value);
  if (!text) return undefined;
  if (/\b(?:return|refund|exchange|dust bag|delivery|shipping|checkout|warranty|please)\b/i.test(text)) return undefined;
  if (!/\b(?:love|choose|praise|designed|versatile|quality|unique|handmade|handcrafted|crafted|durable|lasts?|known for|famous|original|leading|authentic|flavou?r|friendly|value)\b/i.test(text)) return undefined;
  return text;
}

function cleanGeography(value: string, vocabulary: readonly string[]): string | undefined {
  const text = stripNoise(value); if (!text) return undefined;
  const online = /\b(?:shop online|online store|order online|delivery worldwide|ships? worldwide|e-?commerce)\b/i.test(vocabulary.join(" "));
  // Full postal address -> service area (city, country), keep address as quote.
  if (/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/.test(text) || (text.match(/,/g) ?? []).length >= 3) {
    const parts = text.split(",").map((x) => x.trim()).filter(Boolean);
    const country = parts.find((x) => /^(?:UK|United Kingdom|England|Malta|Gozo|India|Italy|France|Spain|Germany|Ireland)$/i.test(x));
    const city = [...parts].reverse().find((x) => /^[A-Z][a-z]+(?:\s[A-Z][a-z]+)?$/.test(x) && x.toLowerCase() !== country?.toLowerCase());
    if (city || country) return `${[city, country].filter(Boolean).join(", ")}${online ? " — online store" : ""}`;
  }
  return online && !/online/i.test(text) ? `${text} — online store` : text;
}

const GENERIC_OFFER_LABEL = /^(?:bags?|products?|items?|collections?|shop|range|goods)$/i;

function cleanOffers(value: string, productHint?: string, evidenceQuote?: string): string | undefined {
  if (isHardNoiseText(value)) return undefined;
  const entries = value.replace(SOCIAL_URL, " ").split(/;\s+(?=(?:[A-Z£€$₹]|GBP|EUR|USD|INR|Price observed))/).map((e) => e.replace(/\s+/g, " ").trim()).filter(Boolean);
  const cleaned = entries.map((entry) => {
    // Source URL/host is provenance for the evidence quote, never publishable
    // field copy. Keep only concise channel + observed date.
    let text = entry
      .replace(/\(source:\s*[^)]+\)/gi, "")
      .replace(/\(source channel:\s*([^;]+);\s*observed\s*([0-9-]+)(?:;\s*https?:\/\/[^)]+)?\)/gi, "($1 · $2)")
      .replace(/\s+—\s+observed via\s+(\w+)\s+on\s+([0-9-]+)(?:,\s*source channel\s+\w+)?/gi, " ($1 · $2)")
      .replace(ANY_URL, "")
      .replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
    const generic = text.match(/^([^—–-]+?)\s*[—–-]\s*((?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,].*)$/i);
    if (generic && GENERIC_OFFER_LABEL.test(generic[1]!.trim())) {
      const named = namedProductBeforePrice(evidenceQuote ?? "") ?? (productHint && !GENERIC_OFFER_LABEL.test(productHint) ? productHint : undefined);
      text = named ? `${named} — ${generic[2]}` : `Price observed — ${generic[2]}`;
    } else if (/^(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,]/i.test(text)) {
      const named = namedProductBeforePrice(evidenceQuote ?? "") ?? (productHint && !GENERIC_OFFER_LABEL.test(productHint) ? productHint : undefined);
      text = `${named ?? "Price observed"} — ${text}`;
    }
    return text;
  }).filter(Boolean);
  const byOffer = new Map<string, string>();
  for (const entry of cleaned) {
    const key = entry.toLowerCase().replace(/^the\s+/, "").replace(/\s*\([^)]*\)\s*$/, "");
    const existing = byOffer.get(key);
    const date = entry.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
    const existingDate = existing?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
    if (!existing || date > existingDate) byOffer.set(key, entry);
  }
  return byOffer.size ? [...byOffer.values()].join("; ") : undefined;
}

/** Nearest capitalised product name before a price in evidence text. */
export function namedProductBeforePrice(text: string): string | undefined {
  const beforePrice = text.split(/(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?\d/i)[0] ?? "";
  const candidates = [...beforePrice.matchAll(/\b((?:The\s+)?[A-Z][\p{L}'-]+(?:\s+(?:[A-Z][\p{L}'-]+|in|of|&)){1,5})\b/gu)]
    .map((m) => m[1]!.trim())
    .filter((name) => !GENERIC_OFFER_LABEL.test(name) && !/^(?:New In|Shop|Bestsellers?|Collections?)$/i.test(name));
  return candidates.at(-1)?.replace(/^(?:Shop|Bags?|Products?|Items?|Collections?)\s+/i, "");
}

function cleanAudience(value: string): string | undefined {
  const text = stripNoise(value.replace(/^read more\s*/i, ""));
  if (!text) return undefined;
  // Raw page snippet -> clean audience phrase from the signals inside it.
  if (/^(?:new arrivals|shop|discover|explore)\b/i.test(text) || text.length > 140) {
    const signals: string[] = [];
    if (/\bwomen'?s?\b/i.test(text)) signals.push("women");
    if (/\bmen'?s?\b/i.test(text)) signals.push("men");
    if (/\bgift/i.test(text)) signals.push("gift buyers");
    if (/\bhome(?:ware)?\b/i.test(text)) signals.push("homeware shoppers");
    if (/\bvisitors?|tourists?\b/i.test(text)) signals.push("visitors");
    if (/\bfamil(?:y|ies)\b/i.test(text)) signals.push("families");
    const product = text.match(/\b(leather bags|handbags|satchels|glassware|womenswear|menswear|collections?)\b/i)?.[1]?.toLowerCase();
    if (signals.length && product) return `Shoppers looking for ${product}${signals.includes("women") ? ", especially women" : ""}`;
    if (signals.length) return titleCaseList(signals);
    return undefined; // unknown stays unknown
  }
  return text;
}

function titleCaseList(items: string[]): string {
  const joined = items.join(", ");
  return joined[0]!.toUpperCase() + joined.slice(1);
}

function cleanSignature(value: string): string | undefined {
  const parts = value.split(";").map((part) => stripNoise(part)).filter((part): part is string => Boolean(part))
    .filter((part) => !/\b(?:safe place|delivery|checkout|returns?|shipping)\b/i.test(part));
  return parts.length ? parts.join("; ") : undefined;
}

function cleanBoundaries(value: string): string | undefined {
  // A claim buried in structured-data/social noise is not recoverable.
  if (isHardNoiseText(value)) return undefined;
  const text = stripNoise(value.replace(/^verify before repeating:\s*/i, ""));
  if (!text) return undefined;
  // Keep only a short claim phrase; a noisy tail means unknown.
  const claim = text.split(/(?<=[.!?])\s/)[0]!.trim();
  if (claim.length > 180 || isNoiseText(claim)) return undefined;
  return `Verify before repeating: ${claim.replace(/[.\s]+$/, "")}`;
}

export function isReviewOrCollabText(value: string): boolean {
  return /\b(?:customer review|reviewer|rated|stars?|collaboration|collab|in partnership with|\bi (?:love|bought|ordered|received|wear|use)\b|my (?:bag|order|purchase)|gifted|unboxing)\b/i.test(value)
    || /^[“"']/.test(value.trim());
}

function cleanVisualDirection(value: string): string | undefined {
  const text = stripNoise(value);
  if (!text) return undefined;
  // A shop tagline, customer review or collaboration post is not visual direction.
  if (/^shop\b/i.test(text) || /\bshop (?:online|now|the collection)\b/i.test(text)) return undefined;
  if (isReviewOrCollabText(text)) return undefined;
  return text;
}

function cleanObjective(value: string, evidenceQuote?: string): string | undefined {
  let text = stripNoise(value);
  if (!text) return undefined;
  const evidence = evidenceQuote ?? "";
  // Unsupported repeat/loyalty claims are stripped, not laundered by a price.
  if (/\brepeat\b/i.test(text) && !/\b(?:repeat|returning|loyalty|members?|subscri(?:be|ption))\b/i.test(evidence)) {
    text = text.replace(/\s+and grow repeat(?: local)? customers/i, "").replace(/\s+and grow repeat\b/i, "").trim();
  }
  if (/\bonline\b/i.test(text) && evidence && !/\b(?:online|shop|store|order|collections?|cart|checkout|GBP|EUR|£|€)\b/i.test(evidence)) {
    text = text.replace(/\s+online/i, "").trim();
  }
  return text;
}

function cleanPositioning(value: string, brandName: string | undefined, evidenceText = ""): string | undefined {
  let text = stripNoise(value);
  if (!text) return undefined;
  const differentiator = `${value} ${evidenceText}`.match(/\b(handcrafted|handmade|hand-stitched|made|designed|blown) in (the UK|UK|England|Malta|Italy|London)\b/i)
    ?? `${value} ${evidenceText}`.match(/\b(since \d{4}|family[- ]run|full-grain leather|vegetable-tanned leather)\b/i);
  // Page title used as the subject ("Leather Satchels … UK makes …").
  const verb = text.match(/^(.{20,}?)\s+(makes|provides|offers|creates|publishes|sells)\s+(.+)$/i);
  if (verb && brandName && verb[1]!.split(" ").length >= 5) {
    text = `${brandName} ${verb[2]!.toLowerCase()} ${verb[3]!}`;
  }
  if (differentiator && !text.toLowerCase().includes(differentiator[0].toLowerCase().replace(/^made/i, "handcrafted"))) {
    const phrase = differentiator[0].replace(/^Made in/i, "handcrafted in").replace(/^(Handcrafted|Handmade|Hand-stitched|Designed|Blown)/, (m) => m.toLowerCase());
    text = `${text.replace(/[.\s]+$/, "")}, ${phrase}.`;
  }
  // Grammar: bare adjectives become nouns, lists get an Oxford-style join.
  text = text
    .replace(/\bcrossbody(?=\s*(?:,|and|\.|$))/gi, "crossbody bags")
    .replace(/\btote(?=\s*(?:,|and|\.|$))/gi, "tote bags")
    .replace(/,\s*([^,]+),\s*([^,]+?)\s+and\s+/g, ", $1, $2 and ")
    .replace(/\s+/g, " ").trim();
  if (!/[.!?]$/.test(text)) text += ".";
  return text;
}

export interface CleanupContext {
  brandName?: string;
  pageTitle?: string;
  vocabulary?: readonly string[];
}

/**
 * Clean every proposal: value rewritten, evidence sentence kept separate,
 * noise dropped, confidence normalised. Returns only usable proposals.
 */
export function cleanBrandFieldProposals(
  proposals: readonly BrandBrainProposal[],
  context: CleanupContext = {},
): BrandBrainProposal[] {
  const brandName = normaliseBrandName(context.brandName, context.pageTitle);
  const vocabulary = context.vocabulary ?? proposals.map((proposal) => proposal.value);
  const productHintRaw = proposals.find((x) => x.fieldKey === "identity.products-services")?.value ?? "";
  const productItems = cleanProductList(correctNearMissSpellings(productHintRaw, vocabulary, brandName), brandName)?.split(",").map((x) => x.trim()) ?? [];
  const productHint = (productItems.find((x) => /\b(?:satchels?|handbags?|glassware|vases|biryani|dresses|womenswear|menswear)\b/i.test(x) && !/collection/i.test(x))
    ?? productItems.find((x) => !/collection/i.test(x) && !/^(?:bags?|products?|items?)$/i.test(x)))?.replace(/^(?:the\s+)/i, "");
  const signalText = proposals.map((x) => x.value).join(" ") + " " + vocabulary.join(" ");
  const out: BrandBrainProposal[] = [];
  for (const proposal of proposals) {
    const rawValue = correctNearMissSpellings(proposal.value.replace(/\s+/g, " ").trim(), vocabulary, brandName);
    if (isPlaceholderBrandValue(rawValue)) {
      // Placeholders survive only as unlabelled gaps handled by the write
      // gate; never attach an evidence quote or confidence to them.
      out.push({ ...proposal, evidenceQuote: undefined, confidence: undefined });
      continue;
    }
    let value: string | undefined;
    switch (proposal.fieldKey) {
      case "audience.primary": value = cleanAudience(rawValue); break;
      case "voice.vocabulary": value = cleanSignature(rawValue); break;
      case "boundaries.claims-to-avoid": value = cleanBoundaries(rawValue); break;
      case "content.visual-direction":
      case "content.imagery-direction": value = cleanVisualDirection(rawValue); break;
      case "positioning.value-proposition": value = cleanPositioning(rawValue, brandName, `${context.pageTitle ?? ""} ${proposal.evidenceQuote ?? ""}`); break;
      case "identity.products-services": value = cleanProductList(rawValue, brandName); break;
      case "content.terminology": {
        value = cleanProductList(rawValue, brandName);
        if (value) {
          // Exact spelling includes case: restore product/collection casing.
          const casing = new Map(productItems.map((item) => [item.toLowerCase(), item]));
          value = value.split(",").map((item) => casing.get(item.trim().toLowerCase()) ?? item.trim()).join(", ");
        }
        break;
      }
      case "goals.objectives": value = cleanObjective(rawValue, proposal.evidenceQuote); break;
      case "audience.motivations":
      case "positioning.differentiation": value = cleanMotivations(rawValue) ?? (proposal.fieldKey === "positioning.differentiation" ? stripNoise(rawValue) : undefined); break;
      case "identity.geography": value = cleanGeography(rawValue, vocabulary); break;
      case "identity.offers": value = cleanOffers(rawValue, productHint ? productHint[0]!.toUpperCase() + productHint.slice(1) : undefined, proposal.evidenceQuote ?? rawValue); break;
      case "voice.tone": {
        value = stripNoise(rawValue);
        // Generic template voice -> brand-specific from evidenced signals.
        if (value && /^(?:clear, useful|warm, clear|clear and|warm and helpful)/i.test(value)) {
          const craft = /\b(handcrafted|handmade|craft)/i.test(signalText);
          const product = productHint?.toLowerCase();
          if (craft || product) value = `${craft ? "Warm, clear and craft-led" : "Warm and clear"}${product ? `, centred on ${product}` : ""}${/handcrafted in (?:the )?uk/i.test(signalText) ? " handcrafted in the UK" : ""}`;
        }
        break;
      }
      default: value = stripNoise(rawValue);
    }
    if (!value) continue; // unknown stays unknown
    if (TOPIC_FIELDS.has(proposal.fieldKey)) value = dedupeTopics(value);
    value = correctNearMissSpellings(value, vocabulary, brandName);
    if (brandName && context.pageTitle && value.includes(context.pageTitle)) {
      value = value.split(context.pageTitle).join(brandName);
    }
    let quoteCandidate = (proposal.fieldKey === "identity.products-services" || proposal.fieldKey === "content.terminology") ? value : proposal.evidenceQuote ?? (rawValue !== value || MEDIUM_INFERRED_FIELDS.has(proposal.fieldKey) ? rawValue : undefined);
    if (proposal.fieldKey === "positioning.value-proposition" && quoteCandidate && context.pageTitle && quoteCandidate.includes(context.pageTitle)) {
      // Page title is not a quote for the whole claim; keep only the
      // differentiator fragment that actually supports the value.
      const diff = quoteCandidate.match(/\b(?:handcrafted|handmade|designed|made) in (?:the )?(?:UK|England|Malta|Italy|London)\b/i)?.[0];
      quoteCandidate = diff ? `${brandName ?? "Brand"} — ${diff.toLowerCase()}` : value;
    }
    if ((proposal.fieldKey === "content.visual-direction" || proposal.fieldKey === "content.imagery-direction") && quoteCandidate && isReviewOrCollabText(quoteCandidate)) quoteCandidate = undefined;
    const evidenceQuote = quoteCandidate && !isHardNoiseText(quoteCandidate)
      ? correctNearMissSpellings(quoteCandidate.replace(SOCIAL_URL, " ").replace(/\s+/g, " ").trim(), vocabulary, brandName).slice(0, 320) : undefined;
    const medium = MEDIUM_INFERRED_FIELDS.has(proposal.fieldKey)
      || ((proposal.fieldKey === "content.visual-direction" || proposal.fieldKey === "content.imagery-direction") && proposal.evidence === "inferred");
    out.push({
      ...proposal,
      value,
      ...(evidenceQuote ? { evidenceQuote } : { evidenceQuote: undefined }),
      confidence: medium ? "medium" : proposal.confidence ?? (proposal.evidence === "template" ? "medium" : "high"),
      ...(medium && proposal.evidence !== "template" ? { evidence: "inferred" as const } : {}),
    });
  }
  // Cross-field topic dedupe: pillars and preferred-topics must not repeat.
  const seenTopics = new Set<string>();
  return out.map((proposal) => {
    if (!TOPIC_FIELDS.has(proposal.fieldKey)) return proposal;
    const items = proposal.value.split(/[,;]/).map((item) => item.trim()).filter(Boolean)
      .filter((item) => {
        const norm = item.toLowerCase().replace(/^(?:new|latest)\s+/, "").replace(/\s+(?:guidance|updates?|stories)$/, "").trim();
        if (seenTopics.has(norm)) return false;
        seenTopics.add(norm);
        return true;
      });
    return { ...proposal, value: items.join(", ") };
  }).filter((proposal) => proposal.value.trim().length >= 3);
}

/** Golden-set scoring: share of expected signals present, noise absent. */
export function scoreBrandFields(
  proposals: readonly BrandBrainProposal[],
  expected: { present: readonly string[]; absent: readonly string[] },
): { score: number; hits: string[]; misses: string[]; noise: string[] } {
  const haystack = proposals.map((proposal) => `${proposal.fieldKey}: ${proposal.value}`).join("\n").toLowerCase();
  const hits = expected.present.filter((signal) => haystack.includes(signal.toLowerCase()));
  const misses = expected.present.filter((signal) => !haystack.includes(signal.toLowerCase()));
  const noise = expected.absent.filter((signal) => haystack.includes(signal.toLowerCase()));
  const total = expected.present.length + expected.absent.length;
  const score = total ? Math.round(((hits.length + (expected.absent.length - noise.length)) / total) * 100) : 100;
  return { score, hits, misses, noise };
}
