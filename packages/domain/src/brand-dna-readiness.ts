import type { BrandBrainFieldDto, BrandDnaReadinessAction, BrandDnaReadinessGap, BrandDnaReadinessResponse } from "@kairo/contracts";
import { BRAND_SECTOR_FIELD_KEY, resolveBrandSectorClassification } from "./brand-sector";
import { isPlaceholderBrandValue } from "./brand-placeholder";
import {
  crossBrandName, isJunkClaimPhrase, isMenuNavHeading, isNavActionItem, isTruncatedClaim,
} from "./brand-field-cleanup";
import {
  hasJunkOfferEntry, isJunkVoiceValue, isValidCoreAudienceValue, isValidCoreCategoryValue,
  isValidCoreOfferValue, isValidCoreProductsValue, looksTruncatedBrandValue,
} from "./brand-grounding";

export {
  hasJunkOfferEntry, hasUnsupportedSpecificOffer, isJunkBrandListItem, isJunkVoiceValue,
  isValidCoreAudienceValue, isValidCoreCategoryValue, isValidCoreOfferValue,
  isValidCoreProductsValue, looksTruncatedBrandValue, truncateAtWordBoundary,
} from "./brand-grounding";
import {
  checkSectorCategoryConsistency, fieldGarbleRatio, isConcatenatedJunk,
  isGarbleClaimPhrase, isPriceGarble, isQualityField,
} from "./extraction-quality-gate";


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

/**
 * Inferred junk must not count toward readiness (Manouche: nav offers,
 * about-blurb audience, "A LA CARTE" signature, cross-brand visual and
 * messy location still scored 67%). Owner-confirmed fields are a
 * deliberate decision and always count.
 */
function isUsableInferredField(field: BrandBrainFieldDto, allFields: readonly BrandBrainFieldDto[]): boolean {
  if (field.state === "confirmed") return true;
  const value = field.value.trim();
  // Mid-word truncated inferred values never count toward readiness.
  if (looksTruncatedBrandValue(value)) return false;
  switch (field.fieldKey) {
    case "audience.primary":
      return isValidCoreAudienceValue(value);
    case "identity.products-services":
    case "content.terminology":
      return isValidCoreProductsValue(value);
    case "identity.offers":
      return isValidCoreOfferValue(value);
    case "voice.tone":
      return !isJunkVoiceValue(value);
    case "voice.vocabulary":
      return value.split(";").some((part) => part.trim() && !isMenuNavHeading(part.trim()));
    case "content.visual-direction":
    case "content.imagery-direction":
    case "content.color-direction":
    case "content.typography-direction":
    case "content.logo-guidance":
      return !crossBrandName(value);
    case "identity.geography": {
      const segments = value.split(",").map((part) => part.trim()).filter(Boolean);
      const deduped = new Set(segments.map((part) => part.toLowerCase()));
      return !segments.some((part) => isNavActionItem(part)) && deduped.size === segments.length;
    }
    case "boundaries.claims-to-avoid": {
      // Same truncated+junk+garble set as cleanup/admission/
      // shadow-core (r2 "proces" tail, "BlackNovember"): garbled
      // claims never count toward readiness/brand-to-100.
      // Case preserved for garble detection; dedupe lowercased.
      // OLD PATH DISABLED 2026-12-23: truncated/junk only, on
      // lowercased claims — camel garble was invisible here.
      const claims = value.replace(/^verify before repeating:\s*/i, "")
        .split(";").map((claim) => claim.trim()).filter(Boolean);
      return claims.length > 0
        && new Set(claims.map((claim) => claim.toLowerCase())).size === claims.length
        && !isConcatenatedJunk(value) && !isPriceGarble(value)
        && !claims.some((claim) => isTruncatedClaim(claim)
          || isJunkClaimPhrase(claim) || isGarbleClaimPhrase(claim));
    }
    case "identity.category":
    case "identity.sector":
    case "identity.subsector": {
      // Person-noun ("Baker") and wrong-sector categories never count.
      const otherText = allFields.filter((other) => other.fieldKey !== field.fieldKey)
        .map((other) => other.value).join(" ");
      return isValidCoreCategoryValue(value, otherText);
    }
    default:
      return true;
  }
}

export function invalidCoreGroups(fields: readonly BrandBrainFieldDto[]): Set<BrandDnaReadinessGap> {
  const invalid = new Set<BrandDnaReadinessGap>();
  // Only the latest version per fieldKey counts: a superseded junk
  // version must not cap a brand the owner/extraction already fixed.
  const latest = new Map<string, BrandBrainFieldDto>();
  for (const field of fields) {
    const current = latest.get(field.fieldKey);
    if (!current || stateRank(field.state) > stateRank(current.state)
      || (field.state === current.state && field.updatedAt > current.updatedAt)) latest.set(field.fieldKey, field);
  }
  for (const field of latest.values()) {
    if (field.state !== "inferred" || !field.value.trim() || isPlaceholderBrandValue(field.value)) continue;
    const value = field.value.trim();
    if (field.fieldKey === "audience.primary" && !isValidCoreAudienceValue(value)) invalid.add("audience");
    if ((field.fieldKey === "identity.offers" && (!isValidCoreOfferValue(value) || hasJunkOfferEntry(value)))
      || (field.fieldKey === "identity.products-services" && !isValidCoreProductsValue(value))) invalid.add("offerings");
    if (["identity.category", "identity.sector", "identity.subsector"].includes(field.fieldKey)) {
      const otherText = fields.filter((other) => other.fieldKey !== field.fieldKey)
        .map((other) => other.value).join(" ");
      if (!isValidCoreCategoryValue(value, otherText)) invalid.add("business");
    }
    // A truncated core field is invalid core, not just unusable.
    if (looksTruncatedBrandValue(value)) {
      if (field.fieldKey === "audience.primary") invalid.add("audience");
      if (field.fieldKey === "identity.offers" || field.fieldKey === "identity.products-services") invalid.add("offerings");
      if (["identity.category", "identity.sector", "identity.subsector"].includes(field.fieldKey)) invalid.add("business");
    }
  }
  return invalid;
}

export function evaluateBrandDnaReadiness(fields: readonly BrandBrainFieldDto[], options: BrandDnaReadinessOptions = {}): BrandDnaReadinessResponse {
  const usable = new Map<string, BrandBrainFieldDto>();
  for (const field of fields) {
    if (field.state !== "confirmed" && !isQualityField(field.fieldKey, field.value)) continue;
    if (field.state === "stale" || !field.value.trim() || isPlaceholderBrandValue(field.value)) continue;
    if (!isUsableInferredField(field, fields)) continue;
    const current = usable.get(field.fieldKey);
    if (!current || stateRank(field.state) > stateRank(current.state) || (field.state === current.state && field.updatedAt > current.updatedAt)) usable.set(field.fieldKey, field);
  }

  // Present-but-invalid core fields (inferred audience / offerings /
  // category junk) force their gap and cap the score, even when a
  // sibling field would otherwise cover the group. Ta' Nenu scored
  // 65% with a Nevertheless audience, noun-list offers and "Baker".
  const invalidCore = invalidCoreGroups(fields);
  const gaps: BrandDnaReadinessGap[] = [];
  const classification = resolveBrandSectorClassification(fields, options.activeSourceIds);
  for (const gap of Object.keys(FIELD_KEYS) as BrandDnaReadinessGap[]) {
    if (gap === "geography" && !options.geographyRequired) continue;
    if (gap === "sector") {
      if (classification.status !== "ready") gaps.push(gap);
      continue;
    }
    if (!FIELD_KEYS[gap].some((key) => usable.has(key)) || invalidCore.has(gap)) gaps.push(gap);
  }

  // Sector/category consistency: education contamination on a demo-sector
  // business (Bernards real estate → University/students) is a sector gap
  // until the owner corrects category/audience.
  const fieldValues: Record<string, string> = Object.fromEntries(
    fields.filter((field) => field.state !== "stale").map((field) => [field.fieldKey, field.value]),
  );
  const consistency = checkSectorCategoryConsistency(fieldValues);
  if (!consistency.consistent && !gaps.includes("sector")) gaps.push("sector");

  const total = options.geographyRequired ? 8 : 7;
  const cap = invalidCore.size >= 3 ? 39 : invalidCore.size === 2 ? 49 : invalidCore.size === 1 ? 59 : 100;
  const score = Math.min(cap, Math.round(((total - gaps.length) / total) * 100));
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
  const rawIntelligenceScore = Math.round(score * 0.5 + evidenceCoverage * 0.2 + confidence * 0.1 + deepCoverage * 0.2);
  // Hunter blocked (sector unknown) with no valid audience is not
  // two-thirds ready, however many deep fields were scraped.
  const cappedIntelligenceScore = Math.min(cap,
    gaps.includes("sector") && gaps.includes("audience")
      ? Math.min(rawIntelligenceScore, 49) : rawIntelligenceScore);
  const garbled = fields.filter((field) => field.state !== "confirmed" && field.state !== "stale"
    && fieldGarbleRatio(field.fieldKey, field.value) >= 0.5).length;
  const garblePenalty = Math.min(30, garbled * 10);
  const brandIntelligenceScore = Math.max(0, cappedIntelligenceScore - garblePenalty);
  const nextAction = nextReadinessAction(gaps, usable);
  // Generation requires a different, stricter set than idea search (see
  // validateBrandDnaForGeneration). Report it separately so "ready" for
  // finding ideas is never read as ready to generate.
  const generationRequirements: Array<[string, string]> = [
    ["audience.primary", "Primary audience"], ["voice.tone", "Voice tone"],
    ["content.pillars", "Content pillars"], ["content.preferred-topics", "Preferred topics"],
  ];
  const generationGaps = generationRequirements.filter(([key]) => !usable.has(key)).map(([, label]) => label);
  // Core consistency: template tone/pillars alone never make a brand
  // generation-ready (Ta' Kris enrichment failed, basics missing, yet
  // "Ready to generate"). Sector/audience/offerings/business gaps block.
  for (const core of ["sector", "audience", "offerings", "business"] as const) {
    if (gaps.includes(core)) generationGaps.push(`Core ${core}`);
  }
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
  if (gap === "sector") return { type: "confirm-field", fieldKey: BRAND_SECTOR_FIELD_KEY, prompt: "Review the Brand sector in Brand DNA. Confirm the primary sector before running Hunter." };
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
