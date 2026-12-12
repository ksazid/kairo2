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
  /\b(?:leave in a safe place|safe place|delivery instructions|track (?:your )?order|returns? (?:&|and) exchanges?|shipping (?:&|and) returns?|free (?:uk )?delivery|checkout|add to (?:cart|bag|basket)|buy now|shop now|read more|learn more|sign up|subscribe|cookie|privacy policy|terms (?:&|and) conditions)\b/i,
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
  return /\bListItem\b|\bSocial:\s*https?:|"@type"\s*:|\b(?:type|root|children|props|className)\s*[:;]|\b(?:leave in a safe place|delivery instructions|checkout|add to (?:cart|bag|basket))\b/i.test(value)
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

/** Correct near-miss spellings of words the source itself uses ("Satchell" -> "Satchel"). */
export function correctNearMissSpellings(value: string, vocabulary: readonly string[]): string {
  const vocab = new Set(vocabulary.flatMap((item) => item.toLowerCase().split(/[^a-zà-ÿ]+/i)).filter((w) => w.length >= 4));
  return value.replace(/[A-Za-zÀ-ÿ]{7,}/g, (word) => {
    const lower = word.toLowerCase();
    if (vocab.has(lower) || vocab.has(`${lower}s`)) return word;
    for (const candidate of vocab) {
      const singular = candidate.replace(/s$/, "");
      if (singular.length >= 4 && editDistance(lower, singular) === 1) {
        return /^[A-Z]/.test(word) ? singular[0]!.toUpperCase() + singular.slice(1) : singular;
      }
    }
    return word;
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

function cleanVisualDirection(value: string): string | undefined {
  const text = stripNoise(value);
  if (!text) return undefined;
  // A shop tagline is not visual direction.
  if (/^shop\b/i.test(text) || /\bshop (?:online|now|the collection)\b/i.test(text)) return undefined;
  return text;
}

function cleanPositioning(value: string, brandName: string | undefined): string | undefined {
  let text = stripNoise(value);
  if (!text) return undefined;
  // Page title used as the subject ("Leather Satchels … UK makes …").
  const verb = text.match(/^(.{20,}?)\s+(makes|provides|offers|creates|publishes|sells)\s+(.+)$/i);
  if (verb && brandName && verb[1]!.split(" ").length >= 5) {
    text = `${brandName} ${verb[2]!.toLowerCase()} ${verb[3]!}`;
  }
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
  const out: BrandBrainProposal[] = [];
  for (const proposal of proposals) {
    const rawValue = proposal.value.replace(/\s+/g, " ").trim();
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
      case "positioning.value-proposition": value = cleanPositioning(rawValue, brandName); break;
      case "identity.offers": value = isHardNoiseText(rawValue) ? undefined : rawValue.replace(SOCIAL_URL, " ").replace(/\s+/g, " ").trim(); break;
      default: value = stripNoise(rawValue);
    }
    if (!value) continue; // unknown stays unknown
    if (TOPIC_FIELDS.has(proposal.fieldKey)) value = dedupeTopics(value);
    value = correctNearMissSpellings(value, vocabulary);
    if (brandName && context.pageTitle && value.includes(context.pageTitle)) {
      value = value.split(context.pageTitle).join(brandName);
    }
    const quoteCandidate = proposal.evidenceQuote ?? (rawValue !== value || MEDIUM_INFERRED_FIELDS.has(proposal.fieldKey) ? rawValue : undefined);
    const evidenceQuote = quoteCandidate && !isHardNoiseText(quoteCandidate)
      ? quoteCandidate.replace(SOCIAL_URL, " ").replace(/\s+/g, " ").trim().slice(0, 320) : undefined;
    const medium = MEDIUM_INFERRED_FIELDS.has(proposal.fieldKey);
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
