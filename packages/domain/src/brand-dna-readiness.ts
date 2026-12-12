import type { BrandBrainFieldDto, BrandDnaReadinessAction, BrandDnaReadinessGap, BrandDnaReadinessResponse } from "@kairo/contracts";
import { BRAND_SECTOR_FIELD_KEY, resolveBrandSectorClassification } from "./brand-sector";
import { isPlaceholderBrandValue } from "./brand-placeholder";


const FIELD_KEYS = {
  business: ["identity.description", "identity.category", "identity.sector", "identity.subsector"],
  offerings: ["identity.products-services", "identity.offers"],
  audience: ["audience.primary"],
  positioning: ["positioning.value-proposition", "positioning.differentiation", "positioning.market-position"],
  topics: ["content.core-topics", "content.preferred-topics", "content.pillars", "content.related-topics"],
  boundaries: ["boundaries.excluded-topics", "boundaries.prohibited-subjects", "boundaries.claims-to-avoid", "boundaries.owner-directive"],
  geography: ["identity.geography"],
  sector: [BRAND_SECTOR_FIELD_KEY],
} as const satisfies Record<BrandDnaReadinessGap, readonly string[]>;

export interface BrandDnaReadinessOptions {
  now?: () => Date;
  /** Location is only required when the caller has identified a location-dependent business. */
  geographyRequired?: boolean;
  activeSourceIds?: readonly string[];
}

export function evaluateBrandDnaReadiness(fields: readonly BrandBrainFieldDto[], options: BrandDnaReadinessOptions = {}): BrandDnaReadinessResponse {
  const usable = new Map<string, BrandBrainFieldDto>();
  for (const field of fields) {
    if (field.state === "stale" || !field.value.trim() || isPlaceholderBrandValue(field.value)) continue;
    const current = usable.get(field.fieldKey);
    if (!current || stateRank(field.state) > stateRank(current.state) || (field.state === current.state && field.updatedAt > current.updatedAt)) usable.set(field.fieldKey, field);
  }

  const gaps: BrandDnaReadinessGap[] = [];
  const classification = resolveBrandSectorClassification(fields, options.activeSourceIds);
  for (const gap of Object.keys(FIELD_KEYS) as BrandDnaReadinessGap[]) {
    if (gap === "geography" && !options.geographyRequired) continue;
    if (gap === "sector") {
      if (classification.status !== "ready") gaps.push(gap);
      continue;
    }
    if (!FIELD_KEYS[gap].some((key) => usable.has(key))) gaps.push(gap);
  }

  const total = options.geographyRequired ? 8 : 7;
  const score = Math.round(((total - gaps.length) / total) * 100);
  // Only readiness fields count. Previously every field mapped to a gap
  // (unknown keys defaulted to "business"), so confirming many manual
  // fields collapsed coverage from 100% to ~10%. Owner-confirmed fields
  // are evidence too: confirming must never punish the score.
  const readinessKeys = new Set<string>(Object.values(FIELD_KEYS).flat());
  const relevant = [...usable.values()].filter((field) => readinessKeys.has(field.fieldKey));
  const evidenceCoverage = relevant.length ? Math.round((relevant.filter((field) => field.sourceIds.length > 0 || field.state === "confirmed").length / relevant.length) * 100) : 0;
  const confidence = relevant.length ? Math.round((relevant.filter((field) => field.state === "confirmed").length / relevant.length) * 100) : 0;
  // Deep fields (visual, objective, signature, pains…) count toward overall
  // completeness, so filling them visibly moves readiness instead of leaving
  // the score frozen while unknowns shrink.
  const deepKeys = [
    "identity.category", "identity.products-services", "identity.offers", "identity.geography", "identity.language",
    "audience.primary", "audience.pains", "audience.motivations", "positioning.value-proposition",
    "voice.tone", "voice.vocabulary", "voice.prohibited-wording", "voice.examples",
    "content.pillars", "content.visual-direction", "content.terminology", "content.competitors-watchlist",
    "goals.objectives", "boundaries.excluded-topics", "boundaries.claims-to-avoid",
  ];
  const deepCoverage = Math.round((deepKeys.filter((key) => usable.has(key)).length / deepKeys.length) * 100);
  const brandIntelligenceScore = Math.round(score * 0.5 + evidenceCoverage * 0.2 + confidence * 0.1 + deepCoverage * 0.2);
  const nextAction = nextReadinessAction(gaps, usable);
  // Generation requires a different, stricter set than idea search (see
  // validateBrandDnaForGeneration). Report it separately so "ready" for
  // finding ideas is never read as ready to generate.
  const generationRequirements: Array<[string, string]> = [
    ["audience.primary", "Primary audience"], ["voice.tone", "Voice tone"],
    ["content.pillars", "Content pillars"], ["content.preferred-topics", "Preferred topics"],
  ];
  const generationGaps = generationRequirements.filter(([key]) => !usable.has(key)).map(([, label]) => label);
  return {
    status: gaps.length ? "needs-enrichment" : "ready",
    generationReady: generationGaps.length === 0,
    generationGaps,
    score,
    brandIntelligenceScore,
    evidenceCoverage,
    confidence,
    gaps,
    ...(nextAction ? { nextAction } : {}),
    evaluatedAt: (options.now ?? (() => new Date()))().toISOString(),
  };
}

function gapForField(fieldKey: string): BrandDnaReadinessGap {
  for (const [gap, keys] of Object.entries(FIELD_KEYS) as Array<[BrandDnaReadinessGap, readonly string[]]>) {
    if (keys.includes(fieldKey)) return gap;
  }
  return "business";
}

function nextReadinessAction(gaps: readonly BrandDnaReadinessGap[], usable: ReadonlyMap<string, BrandBrainFieldDto>): BrandDnaReadinessAction | undefined {
  const gap = gaps[0];
  if (!gap) return undefined;
  if (gap === "sector") return { type: "confirm-field", fieldKey: BRAND_SECTOR_FIELD_KEY, prompt: "Review the Brand sector in Brand DNA. Correct conflicting Category, Products & services or Content focus before running Hunter." };
  if (gap === "offerings") return { type: "add-source", acceptedSource: "website", prompt: "Add your website so Kairo can understand your products or services." };
  if (gap === "business") return { type: "add-source", acceptedSource: "public-link", prompt: "Add a public Brand link so Kairo can identify what your business does." };
  if (gap === "audience") return { type: "confirm-field", fieldKey: "audience.primary", prompt: "Who is the primary customer or audience for this Brand?" };
  if (gap === "positioning") return { type: "confirm-field", fieldKey: "positioning.value-proposition", prompt: "What is the clearest value this Brand provides?" };
  if (gap === "topics") return { type: "confirm-field", fieldKey: "content.core-topics", prompt: "Which topics should Kairo focus on for this Brand?" };
  if (gap === "boundaries") {
    if (usable.has("boundaries.prohibited-subjects") || usable.has("boundaries.claims-to-avoid")) return { type: "confirm-field", fieldKey: "boundaries.excluded-topics", prompt: "Which topics should Kairo avoid?" };
    return { type: "confirm-none", fieldKey: "boundaries.excluded-topics", prompt: "Are there any topics Kairo should avoid? If none, confirm that." };
  }
  return { type: "confirm-field", fieldKey: "identity.geography", prompt: "Which geography does this Brand serve?" };
}

function stateRank(state: BrandBrainFieldDto["state"]): number { return state === "confirmed" ? 2 : state === "inferred" ? 1 : 0; }
