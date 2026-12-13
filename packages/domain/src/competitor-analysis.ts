/**
 * Competitor analysis v1: manual entries only, no scraping.
 *
 * The owner (or Kairo onboarding, from owner-supplied material) records what
 * a competitor visibly does — pillars, cadence, format mix, example hooks —
 * and Kairo compares it against the brand's own profile. Every number in
 * the comparison traces to an entered value; nothing is fetched from
 * Instagram/Google, no follower counts are invented, and recommendations
 * say "based on what you entered" rather than pretending to live data.
 */

export type CompetitorFormat = "reel" | "carousel" | "photo" | "story";
export const COMPETITOR_FORMATS: readonly CompetitorFormat[] = ["reel", "carousel", "photo", "story"];

export type HookPattern =
  | "question"
  | "number-list"
  | "before-after"
  | "myth-bust"
  | "offer"
  | "testimonial"
  | "how-to"
  | "mistake"
  | "other";

export interface CompetitorProfileInput {
  id: string;
  name: string;
  handle?: string;
  /** Content pillars, e.g. ["menu", "behind the scenes", "offers"]. */
  pillars?: string[];
  /** Posts per week as observed by the owner (0–21). */
  postsPerWeek?: number;
  /** Share of posts per format, percentages 0–100 (need not sum to 100). */
  formatMix?: Partial<Record<CompetitorFormat, number>>;
  /** Example hooks copied/pasted by the owner from posts they saw. */
  hooks?: string[];
  notes?: string;
  /** ISO date the owner last looked — staleness is shown, not hidden. */
  observedAt?: string;
}

export interface CompetitorProfile {
  id: string;
  name: string;
  handle?: string;
  pillars: string[];
  postsPerWeek: number;
  formatMix: Record<CompetitorFormat, number>;
  hooks: string[];
  hookPatterns: Record<HookPattern, number>;
  notes?: string;
  observedAt?: string;
  source: "manual";
}

export class CompetitorAnalysisError extends Error {
  readonly code = "competitor_analysis_error";
}

const HOOK_RULES: Array<{ pattern: HookPattern; test: RegExp }> = [
  { pattern: "before-after", test: /\b(before|after|transformation|glow[- ]?up|results? in)\b/i },
  { pattern: "myth-bust", test: /\b(myth|stop believing|truth about|nobody tells you|lie)\b/i },
  { pattern: "mistake", test: /\b(mistakes?|stop doing|avoid|wrong|never do|killing your)\b/i },
  { pattern: "number-list", test: /^\s*(top\s+)?\d+\b|\b\d+\s+(ways|tips|things|reasons|steps|signs)\b/i },
  { pattern: "how-to", test: /\b(how (to|i|we)|step[- ]by[- ]step|tutorial|guide)\b/i },
  { pattern: "offer", test: /(€|\$|£|% off|free|offer|discount|sale|until|limited)/i },
  { pattern: "testimonial", test: /\b(review|said|★★|stars?|customer|client story|testimonial)\b/i },
  { pattern: "question", test: /\?\s*$|^(why|what|when|where|who|which|are you|do you|did you)\b/i },
];

export function classifyHook(hook: string): HookPattern {
  const text = hook.trim();
  if (!text) return "other";
  for (const rule of HOOK_RULES) if (rule.test.test(text)) return rule.pattern;
  return "other";
}

export function normalizeCompetitorProfile(input: CompetitorProfileInput): CompetitorProfile {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 120) throw new CompetitorAnalysisError("Competitor name is required (max 120 chars)");
  const id = typeof input.id === "string" && input.id.trim() ? input.id.trim() : slug(name);
  const pillars = dedupe((input.pillars ?? []).map((p) => p.trim().toLowerCase()).filter(Boolean)).slice(0, 12);
  const postsPerWeek = clampNumber(input.postsPerWeek ?? 0, 0, 21, "postsPerWeek");
  const formatMix = Object.fromEntries(
    COMPETITOR_FORMATS.map((format) => [format, clampNumber(input.formatMix?.[format] ?? 0, 0, 100, `formatMix.${format}`)]),
  ) as Record<CompetitorFormat, number>;
  const hooks = dedupe((input.hooks ?? []).map((h) => h.trim()).filter(Boolean)).slice(0, 30);
  const hookPatterns = emptyHookPatterns();
  for (const hook of hooks) hookPatterns[classifyHook(hook)] += 1;
  const handle = input.handle?.trim().replace(/^@/, "");
  return {
    id,
    name,
    ...(handle ? { handle } : {}),
    pillars,
    postsPerWeek,
    formatMix,
    hooks,
    hookPatterns,
    ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 1000) } : {}),
    ...(input.observedAt ? { observedAt: validDate(input.observedAt) } : {}),
    source: "manual",
  };
}

export interface CompetitorComparison {
  /** Pillars competitors use that the brand does not (with who uses them). */
  pillarGaps: Array<{ pillar: string; usedBy: string[] }>;
  /** Pillars only the brand uses — a differentiator to protect. */
  uniquePillars: string[];
  cadence: {
    ownPerWeek: number;
    competitorMedianPerWeek: number;
    /** own − median; negative means competitors post more often. */
    deltaPerWeek: number;
  };
  formatDeltas: Array<{
    format: CompetitorFormat;
    ownShare: number;
    competitorMedianShare: number;
    delta: number;
  }>;
  hookPatterns: Array<{
    pattern: HookPattern;
    ownCount: number;
    competitorCount: number;
  }>;
  /** Deterministic, grounded in entered data only. */
  recommendations: string[];
  /** Always present: this is manual observation, not scraped/live data. */
  basis: string;
}

export function compareCompetitors(
  ownInput: CompetitorProfileInput,
  competitorInputs: CompetitorProfileInput[],
): CompetitorComparison {
  const own = normalizeCompetitorProfile(ownInput);
  const competitors = competitorInputs.map(normalizeCompetitorProfile);
  if (!competitors.length) throw new CompetitorAnalysisError("Add at least one competitor to compare");

  const pillarUse = new Map<string, string[]>();
  for (const competitor of competitors) {
    for (const pillar of competitor.pillars) {
      pillarUse.set(pillar, [...(pillarUse.get(pillar) ?? []), competitor.name]);
    }
  }
  const pillarGaps = [...pillarUse.entries()]
    .filter(([pillar]) => !own.pillars.includes(pillar))
    .map(([pillar, usedBy]) => ({ pillar, usedBy }))
    .sort((a, b) => b.usedBy.length - a.usedBy.length || a.pillar.localeCompare(b.pillar));
  const uniquePillars = own.pillars.filter((pillar) => !pillarUse.has(pillar));

  const competitorMedianPerWeek = median(competitors.map((c) => c.postsPerWeek));
  const formatDeltas = COMPETITOR_FORMATS.map((format) => {
    const competitorMedianShare = median(competitors.map((c) => c.formatMix[format]));
    return {
      format,
      ownShare: own.formatMix[format],
      competitorMedianShare,
      delta: round1(own.formatMix[format] - competitorMedianShare),
    };
  });
  const hookPatterns = (Object.keys(emptyHookPatterns()) as HookPattern[])
    .map((pattern) => ({
      pattern,
      ownCount: own.hookPatterns[pattern],
      competitorCount: competitors.reduce((sum, c) => sum + c.hookPatterns[pattern], 0),
    }))
    .filter((row) => row.ownCount > 0 || row.competitorCount > 0)
    .sort((a, b) => b.competitorCount - a.competitorCount);

  const recommendations: string[] = [];
  const sharedGap = pillarGaps.find((gap) => gap.usedBy.length >= Math.ceil(competitors.length / 2));
  if (sharedGap) {
    recommendations.push(
      `Most competitors you entered post about “${sharedGap.pillar}” (${sharedGap.usedBy.join(", ")}) and you do not — test one post in that pillar before committing to it.`,
    );
  }
  const deltaPerWeek = round1(own.postsPerWeek - competitorMedianPerWeek);
  if (deltaPerWeek <= -2) {
    recommendations.push(
      `You post ${own.postsPerWeek}×/week vs a competitor median of ${competitorMedianPerWeek}×/week — closing half that gap matters more than copying any single post.`,
    );
  } else if (deltaPerWeek >= 2) {
    recommendations.push(
      `You already out-post the competitor median (${own.postsPerWeek} vs ${competitorMedianPerWeek}×/week) — compete on hook quality, not volume.`,
    );
  }
  const reelDelta = formatDeltas.find((row) => row.format === "reel");
  if (reelDelta && reelDelta.delta <= -20) {
    recommendations.push(
      `Reels are ${reelDelta.competitorMedianShare}% of competitor posts vs ${reelDelta.ownShare}% of yours — convert your best carousel into a Reel first.`,
    );
  }
  const missingHook = hookPatterns.find((row) => row.ownCount === 0 && row.competitorCount >= 2);
  if (missingHook) {
    recommendations.push(
      `Competitors repeatedly use ${missingHook.pattern} hooks (${missingHook.competitorCount} examples entered); you use none — draft one in your own voice, do not copy theirs.`,
    );
  }
  if (uniquePillars.length) {
    recommendations.push(
      `“${uniquePillars[0]}” is yours alone among the profiles entered — keep it visible; it is the clearest reason to choose you.`,
    );
  }
  if (!recommendations.length) {
    recommendations.push("No clear gap in what you entered — add example hooks and format mix for sharper recommendations.");
  }

  return {
    pillarGaps,
    uniquePillars,
    cadence: { ownPerWeek: own.postsPerWeek, competitorMedianPerWeek, deltaPerWeek },
    formatDeltas,
    hookPatterns,
    recommendations,
    basis: "Based only on competitor details you entered manually — Kairo does not scrape competitor accounts, so re-check entries before acting on them.",
  };
}

function emptyHookPatterns(): Record<HookPattern, number> {
  return {
    question: 0, "number-list": 0, "before-after": 0, "myth-bust": 0,
    offer: 0, testimonial: 0, "how-to": 0, mistake: 0, other: 0,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return round1(value);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampNumber(value: number, min: number, max: number, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new CompetitorAnalysisError(`${name} must be a number between ${min} and ${max}`);
  }
  return round1(value);
}

function dedupe(values: string[]): string[] {
  return [...new Map(values.map((v) => [v.toLowerCase(), v])).values()];
}

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "competitor";
}

function validDate(value: string): string {
  if (!Number.isFinite(Date.parse(value))) throw new CompetitorAnalysisError("observedAt must be an ISO date");
  return value;
}
