/**
 * Placeholder / template fallback values are honest gaps, not evidence.
 * They must never be emitted (or displayed) as source-backed high-confidence
 * Brand DNA: onboarding either drops them (source-required fields) or keeps
 * them with no sourceIds so they render as ai-inferred suggestions.
 */
const PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /\bto be confirmed\b/i,
  /\bnot yet confirmed\b/i,
  /\bcould not be identified\b/i,
  /\bcategory not yet\b/i,
  /connected or readable source evidence/i,
  /detailed source evidence is unavailable/i,
  /^public reference for\b/i,
  /brand'?s audience/i,
  /people interested in this brand'?s products/i,
  /what the brand offers/i,
  /brand-relevant topics grounded/i,
  /business or organization website/i,
  /products or services described (?:on the brand website|in (?:the|its) public reference)/i,
  /provides the products and services on its website/i,
  /confirm the exact range/i,
  /clear, useful and audience-focused/i,
  /clear, thoughtful and editorial/i,
  /brand story, products or services/i,
  /website, email, social communities/i,
  /customers seeking .+ products or services/i,
  /no excluded topics identified in the public reference/i,
  /topics and themes from the brand'?s published content/i,
  /the connected social profile and other channels confirmed/i,
  /readers interested in the publication'?s subject/i,
  /public social profile — category/i,
  /primary audience to be confirmed/i,
  /product guidance, customer questions and collection updates/i,
];

export function isPlaceholderBrandValue(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(text));
}
