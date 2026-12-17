import type { BrandBrainFieldDto, BrandDnaReadinessGap, BrandDnaReadinessResponse, KnowledgeSourceDto } from "@kairo/contracts";
import { evaluateBrandDnaReadiness, invalidCoreGroups, type BrandDnaReadinessOptions } from "./brand-dna-readiness";
import { BRAND_SECTOR_FIELD_KEY, resolveBrandSectorClassification, type BrandSectorClassification } from "./brand-sector";
import { isPlaceholderBrandValue } from "./brand-placeholder";
import { ownerTapsRequiredBeforeHunter } from "./standard-extract";

export type BrandBrainValueOrigin = "user-confirmed" | "source-backed" | "ai-inferred";
export type BrandBrainConfidenceLevel = "high" | "medium" | "low";
export type BrandBrainActivationStatus = "ready-for-hunter" | "needs-review" | "needs-enrichment";

export interface BrandBrainFieldActivation {
  fieldKey: string;
  origin: BrandBrainValueOrigin;
  confidence: { score: number; level: BrandBrainConfidenceLevel };
  sourceIds: string[];
  critical: boolean;
  weak: boolean;
  updatedAt: string;
}

export interface BrandBrainSourceRecommendation {
  gap: BrandDnaReadinessGap | "review";
  type: "website" | "public-link" | "confirm-field";
  fieldKey?: string;
  label: string;
  reason: string;
}

export interface BrandBrainActivationSnapshot {
  status: BrandBrainActivationStatus;
  hunterReady: boolean;
  sectorClassification: BrandSectorClassification;
  readiness: BrandDnaReadinessResponse;
  completeness: {
    score: number;
    knownGroups: number;
    totalGroups: number;
  };
  fields: BrandBrainFieldActivation[];
  weakFields: string[];
  recommendedSources: BrandBrainSourceRecommendation[];
  evidenceSourceCount: number;
  updatedAt: string | null;
}

const GROUP_KEYS: Record<BrandDnaReadinessGap, readonly string[]> = {
  business: ["identity.description", "identity.category", "identity.sector", "identity.subsector"],
  offerings: ["identity.products-services", "identity.offers"],
  audience: ["audience.primary"],
  positioning: ["positioning.value-proposition", "positioning.differentiation", "positioning.market-position"],
  topics: ["content.core-topics", "content.preferred-topics", "content.pillars", "content.related-topics"],
  boundaries: ["boundaries.excluded-topics", "boundaries.prohibited-subjects", "boundaries.claims-to-avoid", "boundaries.owner-directive"],
  geography: ["identity.geography"],
  sector: [BRAND_SECTOR_FIELD_KEY],
};

const CANONICAL_CONFIRM_FIELD: Partial<Record<BrandDnaReadinessGap, string>> = {
  business: "identity.description",
  offerings: "identity.products-services",
  audience: "audience.primary",
  positioning: "positioning.value-proposition",
  topics: "content.pillars",
  boundaries: "boundaries.excluded-topics",
  geography: "identity.geography",
  sector: BRAND_SECTOR_FIELD_KEY,
};

const CRITICAL_KEYS = new Set(Object.values(GROUP_KEYS).flat());

export function createBrandBrainActivationSnapshot(
  fields: readonly BrandBrainFieldDto[],
  sources?: readonly KnowledgeSourceDto[],
  options: BrandDnaReadinessOptions = {},
): BrandBrainActivationSnapshot {
  const activeSourceIds = sources?.filter((source) => source.status === "active").map((source) => source.id);
  const readiness = evaluateBrandDnaReadiness(fields, { ...options, ...(activeSourceIds ? { activeSourceIds } : {}) });
  const fieldActivation = newestByField(fields).map(activateField);
  const requiredGroups = (Object.keys(GROUP_KEYS) as BrandDnaReadinessGap[]).filter((gap) => gap !== "geography" || options.geographyRequired);
  const reviewGroups = requiredGroups.filter((gap) => {
    if (readiness.gaps.includes(gap)) return false;
    const members = fieldActivation.filter((field) => GROUP_KEYS[gap].includes(field.fieldKey));
    return members.length > 0 && !members.some((field) => !field.weak);
  });
  // Stable first Hunter run: >=4/7 groups usable, sector+business+
  // offerings present, wrong-as-fact (invalid core) = 0. Optional
  // audience/tone/location/objective gaps become ask-later questions,
  // never a block. Full readiness still reported separately.
  const knownForHunter = requiredGroups.filter((gap) => !readiness.gaps.includes(gap));
  // Standard-extract contract: inferred interpretive fields never
  // unlock Hunter. Owner must tap sector + audience + offer first
  // (suggestions shown during onboarding and later on Ask/Today).
  const ownerTapsMissing = ownerTapsRequiredBeforeHunter(fields);
  const ownerTapsDone = ownerTapsMissing.length === 0;
  const firstRunReady = ownerTapsDone
    && knownForHunter.length >= 4
    && ["sector", "business", "offerings"].every((gap) => knownForHunter.includes(gap as BrandDnaReadinessGap))
    && invalidCoreGroups(fields).size === 0
    && reviewGroups.length === 0
    && knownForHunter.includes("boundaries");
  const hunterReady = firstRunReady
    || (ownerTapsDone && readiness.status === "ready" && reviewGroups.length === 0);
  const status: BrandBrainActivationStatus = hunterReady
    ? "ready-for-hunter"
    : readiness.gaps.length
      ? "needs-enrichment"
      : "needs-review";
  const totalGroups = options.geographyRequired ? 8 : 7;
  const knownGroups = Math.max(0, totalGroups - readiness.gaps.length);
  const tapField: Record<string, string> = {
    sector: "identity.sector", audience: "audience.primary", offer: "identity.products-services",
  };
  const weakFields = [...new Set([
    ...ownerTapsMissing.map((tap) => tapField[tap]).filter((value): value is string => Boolean(value)),
    ...readiness.gaps.map((gap) => CANONICAL_CONFIRM_FIELD[gap] ?? GROUP_KEYS[gap][0]).filter((value): value is string => Boolean(value)),
    ...reviewGroups.map((gap) => CANONICAL_CONFIRM_FIELD[gap] ?? GROUP_KEYS[gap][0]).filter((value): value is string => Boolean(value)),
  ])];
  const recommendedSources = recommendations(readiness.gaps, reviewGroups);
  const evidenceSourceCount = new Set([
    ...(sources ?? []).filter((source) => source.status === "active").map((source) => source.id),
    ...fields.flatMap((field) => field.sourceIds),
  ]).size;
  const updatedAt = fields.map((field) => field.updatedAt).sort().at(-1) ?? null;

  return {
    status,
    hunterReady,
    sectorClassification: resolveBrandSectorClassification(fields, activeSourceIds),
    readiness,
    completeness: { score: readiness.score, knownGroups, totalGroups },
    fields: fieldActivation,
    weakFields,
    recommendedSources,
    evidenceSourceCount,
    updatedAt,
  };
}

function newestByField(fields: readonly BrandBrainFieldDto[]): BrandBrainFieldDto[] {
  const newest = new Map<string, BrandBrainFieldDto>();
  for (const field of fields) {
    const current = newest.get(field.fieldKey);
    if (!current || stateRank(field) > stateRank(current) || (stateRank(field) === stateRank(current) && field.updatedAt > current.updatedAt)) {
      newest.set(field.fieldKey, field);
    }
  }
  return [...newest.values()].sort((a, b) => a.fieldKey.localeCompare(b.fieldKey));
}

function activateField(field: BrandBrainFieldDto): BrandBrainFieldActivation {
  // A persisted placeholder is a gap to confirm, never source-backed
  // high-confidence evidence, even if an older build attached a source.
  const placeholder = field.state !== "confirmed" && isPlaceholderBrandValue(field.value);
  const origin: BrandBrainValueOrigin = field.state === "confirmed"
    ? "user-confirmed"
    : field.sourceIds.length && !placeholder && field.confidence !== "medium"
      ? "source-backed"
      : "ai-inferred";
  // Stored confidence wins: clean-up marks audience/voice/objective
  // medium inferred, so they need owner confirmation before Hunter.
  const stored = field.confidence === "high" ? 0.85 : field.confidence === "medium" ? 0.55 : field.confidence === "low" ? 0.35 : undefined;
  const score = field.state === "stale" ? 0.2 : origin === "user-confirmed" ? 1
    : stored ?? (origin === "source-backed" ? 0.85 : 0.55);
  const level: BrandBrainConfidenceLevel = score >= 0.8 ? "high" : score >= 0.5 ? "medium" : "low";
  return {
    fieldKey: field.fieldKey,
    origin,
    confidence: { score, level },
    sourceIds: placeholder ? [] : [...new Set(field.sourceIds)],
    critical: CRITICAL_KEYS.has(field.fieldKey),
    // Medium inferred with a stored evidence quote is usable context
    // (labelled medium, owner can confirm) without blocking Hunter.
    weak: field.state === "stale" || level === "low" || (level === "medium" && !field.evidenceQuote),
    updatedAt: field.updatedAt,
  };
}

function recommendations(
  gaps: readonly BrandDnaReadinessGap[],
  reviewGroups: readonly BrandDnaReadinessGap[],
): BrandBrainSourceRecommendation[] {
  const output: BrandBrainSourceRecommendation[] = [];
  for (const gap of gaps) {
    if (gap === "business" || gap === "offerings") {
      output.push({ gap, type: "website", label: "Add website", reason: gap === "business" ? "A website can establish what the Brand does." : "A website can verify products, services and offers." });
    } else if (gap === "geography") {
      output.push({ gap, type: "public-link", label: "Add location source", reason: "A public profile or website can verify the Brand's service geography." });
    } else {
      const fieldKey = CANONICAL_CONFIRM_FIELD[gap] ?? GROUP_KEYS[gap][0];
      output.push({ gap, type: "confirm-field", ...(fieldKey ? { fieldKey } : {}), label: `Confirm ${gap}`, reason: `Owner confirmation can resolve the missing ${gap} context.` });
    }
  }
  for (const gap of reviewGroups) {
    const fieldKey = CANONICAL_CONFIRM_FIELD[gap] ?? GROUP_KEYS[gap][0];
    output.push({ gap: "review", type: "confirm-field", ...(fieldKey ? { fieldKey } : {}), label: `Review ${gap}`, reason: `Confirm the ${gap} context before Hunter relies on it.` });
  }
  const seen = new Set<string>();
  return output.filter((item) => {
    const key = `${item.type}:${item.fieldKey ?? item.gap}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
}

function stateRank(field: BrandBrainFieldDto): number {
  return field.state === "confirmed" ? 3 : field.state === "inferred" ? 2 : 1;
}
