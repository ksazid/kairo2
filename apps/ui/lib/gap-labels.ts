/**
 * Canonical labels for Brand readiness/generation gaps.
 *
 * Readiness gaps and generation gaps use different vocabularies for the same
 * missing fact (e.g. "audience" vs "primary audience" vs "audience.primary").
 * Normalising every alias to one label lets GapChecklist dedupe across both
 * lists on the Brand and Ideas pages instead of showing the same gap twice.
 */
const gapLabels: Record<string, string> = {
  business: "Business basics",
  "business basics": "Business basics",
  sector: "Brand sector",
  "brand sector": "Brand sector",
  offerings: "Products & services",
  "products services": "Products & services",
  "products and services": "Products & services",
  "products & services": "Products & services",
  audience: "Primary audience",
  "primary audience": "Primary audience",
  "audience primary": "Primary audience",
  "target audience": "Primary audience",
  positioning: "Positioning",
  topics: "Search topics",
  "search topics": "Search topics",
  "preferred topics": "Search topics",
  boundaries: "Boundaries",
  voice: "Voice",
  "voice tone": "Voice",
  "tone of voice": "Voice",
  "content pillars": "Content focus",
  "content focus": "Content focus",
  "visual direction": "Visual direction",
};

function normalizeGap(gap: string): string {
  return gap.trim().toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ");
}

export function gapLabel(gap: string): string {
  const normalized = normalizeGap(gap);
  return gapLabels[normalized] ?? normalized.replace(/^./, (letter) => letter.toUpperCase());
}

/** Deduped canonical labels, first-seen order preserved. */
export function dedupeGapLabels(gaps: readonly string[]): string[] {
  return [...new Set(gaps.map(gapLabel).filter(Boolean))];
}
