/**
 * ONE canonical price provenance format (permanent regression fix,
 * 2026-12-21): `(channel · YYYY-MM-DD)`.
 *
 * OLD PATH DISABLED: two formats coexisted — deep extraction emitted
 * `(source channel: website; observed 2026-12-21; https://…)` while
 * the wiring/residual/writer layer only recognised
 * `(website · 2026-12-21)`, so provenanced prices were treated as
 * unprovenanced, residual options came back empty and the price was
 * stripped from drafts. Every producer now emits the canonical form
 * and every consumer parses BOTH forms through here, so already-stored
 * deep-format values keep working.
 */
export interface PriceProvenance { channel: string; date: string; raw: string }

const CANONICAL_RE = /\((\w[\w -]*?)\s*·\s*(\d{4}-\d{2}-\d{2})\)/;
const DEEP_RE = /\(\s*source channel:\s*([^;()]+?)\s*;\s*observed(?:\s+date)?\s*:?\s*(\d{4}-\d{2}-\d{2})(?:\s*;[^()]*)?\)/i;
const OBSERVED_RE = /\(\s*([\w -]+?)\s*;\s*observed(?:\s+date)?\s*:?\s*(\d{4}-\d{2}-\d{2})(?:\s*;[^()]*)?\)/i;

export function parsePriceProvenance(value = ""): PriceProvenance | undefined {
  for (const re of [CANONICAL_RE, DEEP_RE, OBSERVED_RE]) {
    const m = value.match(re);
    if (m) return { channel: m[1]!.trim().toLowerCase(), date: m[2]!, raw: m[0] };
  }
  return undefined;
}

export function formatPriceProvenance(channel: string, date: string): string {
  return `(${channel.trim().toLowerCase()} · ${date.slice(0, 10)})`;
}

/** Rewrite any recognised provenance to the canonical form in place. */
export function normalizePriceProvenance(value: string): string {
  const prov = parsePriceProvenance(value);
  if (!prov) return value;
  return value.replace(prov.raw, formatPriceProvenance(prov.channel, prov.date));
}

export function stripPriceProvenance(value: string): string {
  const prov = parsePriceProvenance(value);
  return prov ? value.replace(prov.raw, "").replace(/\s+/g, " ").trim() : value;
}

export const PRICE_TOKEN_RE = /(?:EUR|€|GBP|£|USD|\$)\s?[\d,]+(?:\.\d{2})?/;
/** True only for a price token WITH channel+date provenance (either format). */
export function hasProvenancedPrice(value = ""): boolean {
  return PRICE_TOKEN_RE.test(value) && Boolean(parsePriceProvenance(value));
}
