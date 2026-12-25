import { canonicalizeHttpUrl, type BrandExtractionEvidence } from "./brand-brain-evidence-sanitizer";
import { isPlaceholderBrandValue } from "./brand-placeholder";
import type {
  BrandBrainBuildResponse,
  BrandBrainSection,
  BuildBrandBrainRequest,
  GuidedBrandObjective,
  KnowledgeSourceDto,
} from "@kairo/contracts";
import { DomainValidationError, type KairoRepository } from "./index";
import { sanitizeBrandEvidenceAtBoundary } from "./brand-brain-evidence-boundary";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { cleanServiceList } from "./extraction-quality-gate";
import { BRAND_SECTOR_FIELD_KEY, resolveBrandSectorClassification } from "./brand-sector";
import { isContaminatedTopic } from "./brand-discovery-plan";
import { straightSectorPack } from "./straight-path";
import { mergeStraightPathProposals, straightPathProposals } from "./onboarding-rebuild";
import { blockedIdentityProposals } from "./blocked-crawler";
import { formatPriceProvenance } from "./price-provenance";
import { placesFallbackFromEnv, type PlacesFallbackResult, type PlacesFallbackService } from "./places-fallback";
import {
  hybridResolverFromEnv, type HybridResolverService,
} from "./hybrid-resolver";
import { confirmedPublicContact, packetPublicContacts } from "./public-contact";
import {
  applySemanticEvidenceGate, buildSemanticPacket,
  semanticEvidenceConfigFromEnv, semanticSectorFromPack,
} from "./semantic-evidence";
/* ADR-001 evidence-first gateway (flag default OFF). When ON it is
   admission authority instead of the semantic classifier; packet
   allowlist/media/approval paths below are preserved. */
import { applyEvidenceFirstGate } from "./evidence-first";
import { evidenceFirstConfigFromEnv } from "./semantic-evidence-config";
import {
  BRAND_WEBSITE_FIELD_KEY, confirmedWebsiteDomain, identityWebsiteField,
  withIdentityWebsiteField,
} from "./brand-brain-wiring";
import {
  CLEANING_OBJECTIVE, CLEANING_PILLARS, CLEANING_SECTOR_LABEL, CLEANING_TOPICS,
  EDUCATION_OBJECTIVE, EDUCATION_PILLARS, EDUCATION_SECTOR_LABEL, EDUCATION_TOPICS,
  FITNESS_OBJECTIVE, FITNESS_PILLARS, FITNESS_SECTOR_LABEL, FITNESS_TOPICS,
  HOTEL_OBJECTIVE, HOTEL_PILLARS, HOTEL_SECTOR_LABEL, HOTEL_TOPICS,
  PROFESSIONAL_OBJECTIVE, PROFESSIONAL_PILLARS, PROFESSIONAL_SECTOR_LABEL, PROFESSIONAL_TOPICS,
  SALON_PILLARS, SALON_SECTOR_LABEL, SALON_TOPICS,
  AUTOMOTIVE_OBJECTIVE, AUTOMOTIVE_PILLARS, AUTOMOTIVE_SECTOR_LABEL, AUTOMOTIVE_TOPICS,
  CYCLING_OBJECTIVE, CYCLING_PILLARS, CYCLING_SECTOR_LABEL, CYCLING_TOPICS,
  DIVE_OBJECTIVE, DIVE_PILLARS, DIVE_SECTOR_LABEL, DIVE_TOPICS,
  automotiveBrandsFromEvidence, automotiveCategoryFromEvidence, automotiveServicesFromEvidence, cyclingCategoryFromEvidence, cyclingServicesFromEvidence, diveCategoryFromEvidence, diveServicesFromEvidence, hasAutomotiveDealerEvidence, hasCyclingEvidence, hasDiveEvidence,
  addressLocalitiesFromEvidence, boundaryClaimPhrases, cleanBrandFieldProposals, crossBrandName,
  evidencedFacts, formatAddressLocalities, formatGroupedProducts, hasRestaurantEvidence,
  cleaningCategoryFromEvidence, cleaningServicesFromEvidence, educationCategoryFromEvidence, educationServicesFromEvidence, fitnessCategoryFromEvidence, fitnessServicesFromEvidence, hasCleaningEvidence, hasEducationEvidence, hasFitnessEvidence, hasHotelEvidence, hasProfessionalServicesEvidence, hasRealEstateEvidence, hasSalonEvidence,
  hotelCategoryFromEvidence, hotelServicesFromEvidence, isJunkOfferItem, isMenuNavHeading, isNavActionItem, isNavLabelList, isReviewOrCollabText,
  hasExplicitEducationLabel, primaryNonEducationBusiness, unevidencedContamination,
  professionalCategoryFromEvidence, professionalServicesFromEvidence,
  isScraperJunkItem, isValidAudienceValue, namedProductBeforePrice, parseCompetitorNames,
  restaurantCategoryFromEvidence, salonCategoryFromEvidence, salonServicesFromEvidence,
  stripOfferDurationTail, stripOfferNamePrefix, unevidencedSectorDefaults,
} from "./brand-field-cleanup";

export interface PublicBrandReference {
  url: string;
  title?: string;
  summary?: string;
  excerpt: string;
  retrievedAt: string;
  contentType?: string;
  sizeBytes?: number;
  links?: string[];
  publicPageMetadata?: { url?: string; title?: string; description?: string };
  extraction?: BrandExtractionEvidence;
}

export interface PublicBrandReferenceReader {
  read(url: string): Promise<PublicBrandReference>;
}

export interface BrandBrainProposal {
  section: BrandBrainSection;
  fieldKey: string;
  value: string;
  sourceIds: string[];
  /**
   * "quote-derived" values are verbatim terms/sentences from the source.
   * "template" values are kind-based fallback wording: the write gate keeps
   * them only as ai-inferred suggestions, never source-backed.
   */
  evidence?: "quote-derived" | "template" | "inferred";
  /** Source sentence the clean value was derived from, stored separately. */
  evidenceQuote?: string;
  confidence?: "high" | "medium" | "low";
  /** Typed fact binding when the producer knows slot/item/provenance. */
  typedFact?: import("./typed-fact").TypedFact;
}

export interface BrandBrainProposalInput {
  workspaceId: string;
  brandId: string;
  brandName: string;
  primaryObjective?: string;
  existingConfirmed: Record<string, string>;
  references: Array<PublicBrandReference & { sourceId: string }>;
}

export interface BrandBrainProposalGenerator {
  propose(input: BrandBrainProposalInput): Promise<BrandBrainProposal[]>;
}

const OBJECTIVE_LABELS: Record<GuidedBrandObjective, string> = {
  "grow-audience": "Grow audience",
  "build-authority": "Build authority",
  "generate-leads": "Generate leads",
  "build-community": "Build community",
  "promote-offer": "Promote an offer",
};

const PROPOSAL_FIELDS = new Map<string, BrandBrainSection>([
  ["identity.description", "identity"],
  ["identity.category", "identity"],
  ["identity.geography", "identity"],
  ["identity.language", "identity"],
  ["identity.sector", "identity"],
  ["identity.subsector", "identity"],
  ["identity.products-services", "identity"],
  ["identity.offers", "identity"],
  // Places branch-pick options (Suggested, owner pick only): the
  // panel renders these as branch chips; picking confirms geography.
  ["identity.branch-options", "identity"],
  // Places/blocked sector pack + contact (Suggested typed facts):
  // persisted so sample media/audience/offer survive reload instead
  // of collapsing to generic/placeholder (DWL/Soul proof).
  ["identity.sector-pack-id", "identity"],
  ["identity.contact", "identity"],
  // Places attempt status (Suggested receipt, never a fact): setup
  // shows retry/no-match honestly after navigation.
  ["identity.places-fallback", "identity"],
  // Slice 3 bot-check enrichment residual marker (Suggested state,
  // never a fact): residual queue asks owner to confirm services.
  ["content.enrichment-residual", "content-strategy"],
  ["positioning.value-proposition", "positioning"],
  ["positioning.differentiation", "positioning"],
  ["positioning.market-position", "positioning"],
  ["audience.primary", "audience"],
  ["audience.pains", "audience"],
  ["audience.motivations", "audience"],
  ["audience.sophistication", "audience"],
  ["voice.tone", "voice"],
  ["voice.vocabulary", "voice"],
  ["voice.prohibited-wording", "voice"],
  ["voice.examples", "voice"],
  ["content.pillars", "content-strategy"],
  ["content.preferred-topics", "content-strategy"],
  ["content.channels", "content-strategy"],
  ["content.visual-direction", "content-strategy"],
  ["content.color-direction", "content-strategy"],
  ["content.typography-direction", "content-strategy"],
  ["content.imagery-direction", "content-strategy"],
  // Real brand photos extracted from the brand site (not logo/icon);
  // media uses these before labelled sample stock.
  ["content.brand-photos", "content-strategy"],
  ["content.logo-guidance", "content-strategy"],
  ["content.authority-areas", "content-strategy"],
  ["content.core-topics", "content-strategy"],
  ["content.related-topics", "content-strategy"],
  ["content.preferred-formats", "content-strategy"],
  ["content.visual-patterns", "content-strategy"],
  ["content.terminology", "content-strategy"],
  ["content.competitors-watchlist", "content-strategy"],
  ["content.evergreen-topics", "content-strategy"],
  ["content.freshness-topics", "content-strategy"],
  ["goals.objectives", "goals"],
  ["boundaries.claims-to-avoid", "boundaries"],
  ["boundaries.prohibited-subjects", "boundaries"],
  ["boundaries.sensitive-subjects", "boundaries"],
  ["boundaries.excluded-topics", "boundaries"],
]);

const SOURCE_REQUIRED_PROPOSAL_FIELDS = new Set([
  "content.visual-direction",
  "content.color-direction",
  "content.typography-direction",
  "content.imagery-direction", "content.brand-photos",
  "content.logo-guidance",
  "goals.objectives",
  "identity.sector", "identity.subsector", "identity.products-services", "identity.offers",
  "content.authority-areas", "content.core-topics", "content.related-topics", "content.preferred-formats",
  "content.visual-patterns", "content.terminology", "content.competitors-watchlist", "content.evergreen-topics", "content.freshness-topics",
  "boundaries.excluded-topics",
]);

const VISUAL_DIRECTION_VALUE_LIMIT = 2_000;

/** Bootstrap must never hang the API: a slow reader/generator falls
 *  back to deterministic proposals instead of holding the request. */
export const BOOTSTRAP_READ_TIMEOUT_MS = 15_000;
export const BOOTSTRAP_GENERATOR_TIMEOUT_MS = 40_000;
export function withBootstrapTimeout<T>(work: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work.finally(() => { if (timer) clearTimeout(timer); }),
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      timer.unref?.();
    }),
  ]);
}

const BOOTSTRAP_GATED_FIELDS = new Set([
  "identity.sector", "identity.category", "identity.subsector", "identity.description",
  "identity.products-services", "identity.offers", "audience.primary", "voice.tone",
]);
/** Cross-demo-sector terms that must never be suggested for a pack:
 *  hotel dining/menu/diners, restaurant stays/check-in/travellers,
 *  car/education leaks on any demo brand. Own-sector terms rescue. */
const BOOTSTRAP_CROSS_TERMS: Array<[RegExp, string[], RegExp?]> = [
  [/\b(?:hotels?|resorts?|accommodation|guest ?houses?)\b/i, ["hotels-experiences"]],
  [/\b(?:restaurants?|caf[eé]s?|bistros?|trattoria|pizzeria|dining)\b/i, ["hospitality"], /\b(?:hotel|resort|rooms?|stays?)\b/i],
  [/\b(?:salons?|barbershops?|hairdressers?)\b/i, ["salons-spas"]],
  [/\b(?:clinics?|medical|healthcare)\b/i, ["clinics"]],
  [/\baesthetic\b/i, ["clinics", "salons-spas"]],
  [/\b(?:real[ -]?estate|estate agency|realty)\b/i, ["real-estate"]],
  [/\b(?:diners?|foodies?|menus?|chef(?:'s|[- ]led)?|culinary|appetising|appetizing|tasting menus?|allergen)\b/i, ["hospitality"], /\b(?:hotel|resort|rooms?|stays?|accommodation)\b/i],
  [/\b(?:hotel guests?|guests staying|staying with us|check[- ]?in|check[- ]?out|concierge|hotel stays?|rooms? and suites?|holidaymakers?)\b/i, ["hotels-experiences"], /\b(?:restaurant|dining|menus?|chef)\b/i],
  [/\b(?:hair (?:styling|colour|color|treatments?)|manicures?|pedicures?|nail (?:salon|treatments?)|blow[- ]?dry|waxing|barbershop)\b/i, ["salons-spas"]],
  [/\b(?:dental|dentists?|implants?|teeth whitening|orthodont\w*|patients?|health screening)\b/i, ["clinics"]],
  [/\b(?:property (?:sales|lettings?|management|viewings?)|estate agency|landlords?|tenants?|home ?buyers?|buyers and sellers)\b/i, ["real-estate"]],
  [/\b(?:gym memberships?|personal training|pilates|yoga classes|workouts?)\b/i, ["fitness-coaching", "salons-spas"]],
  [/\b(?:car (?:buyers?|owners?|sales|hire|servicing)|test drives?|motorists?|vehicle owners?|students?|learners?|exam preparation|tuition)\b/i, []],
];
/**
 * Contamination gate at bootstrap suggestion generation: when brand
 * name/URL identity resolves a demo sector, sector/audience/offer/
 * tone proposals carrying another demo sector's terms are dropped
 * (suggestions only — UI pack fallback fills the tap options), never
 * persisted as inferred facts that anchor later Hunter runs.
 */
export function gateBootstrapProposals(
  proposals: BrandBrainProposal[],
  brandName: string,
  referenceUrls: readonly string[] = [],
): BrandBrainProposal[] {
  const identity = [brandName, ...referenceUrls].join(" ");
  // Identity-only signal: body/sector proposals are the contaminated
  // values being gated (resort wear fashion, aesthetic salon), so
  // they must not choose the pack that judges them.
  const pack = straightSectorPack(identity, "");
  if (pack === "generic") return proposals;
  return proposals.filter((proposal) => {
    if (!BOOTSTRAP_GATED_FIELDS.has(proposal.fieldKey)) return true;
    if (isContaminatedTopic(proposal.value, pack)) return false;
    return !BOOTSTRAP_CROSS_TERMS.some(([terms, okPacks, rescue]) =>
      terms.test(proposal.value) && !okPacks.includes(pack) && !(rescue?.test(proposal.value)));
  });
}

export class BrandBrainBootstrapService {
  /** Concurrent bootstrap guard: duplicate/concurrent calls for the
   *  same brand+input share one run instead of stacking reader/model
   *  work and racing field writes (API hang under concurrency). */
  private readonly inFlight = new Map<string, Promise<BrandBrainBuildResponse>>();

  constructor(
    private readonly repository: KairoRepository,
    private readonly generator: BrandBrainProposalGenerator | undefined,
    private readonly referenceReader: PublicBrandReferenceReader,
    // Stage 2 places fallback: env-gated (PLACES_FALLBACK_ENABLED,
    // no GOOGLE_PLACES_API_KEY => mock/shadow, no spend). Callers:
    // apps/api guided-brand-brain-routes passes placesFallbackFromEnv
    // explicitly; other callers get the same env-gated default.
    private readonly placesFallback: PlacesFallbackService = placesFallbackFromEnv(),
    // Hybrid resolver: deterministic synonyms first; Groq AI only
    // on miss/ambiguous/conflict/low-coverage behind
    // KAIRO_RESOLVER_LLM_ENABLED (default OFF = zero calls,
    // byte-identical deterministic behavior). Env factory is the
    // only construction site; key value never in code.
    private readonly hybridResolver: HybridResolverService = hybridResolverFromEnv(),
    // Solution 1+2 semantic evidence gate behind
    // KAIRO_SEMANTIC_EVIDENCE_ENABLED (default OFF = proposals
    // pass through untouched, byte-identical). Separate from the
    // hybrid Groq flag above; classifier never confirms. Env is
    // read per call (same timing as the server residual caller),
    // never captured at construction; an explicit boolean is a
    // test/operator override only.
    private readonly semanticEvidenceOverride?: boolean,
    // ADR-001 evidence-first override (test/operator only; env
    // KAIRO_EVIDENCE_FIRST_ENABLED default OFF = parity).
    private readonly evidenceFirstOverride?: boolean,
  ) {}

  private semanticEnabled(): boolean {
    return this.semanticEvidenceOverride
      ?? semanticEvidenceConfigFromEnv().enabled;
  }

  private evidenceFirstEnabled(): boolean {
    return this.evidenceFirstOverride
      ?? evidenceFirstConfigFromEnv().enabled;
  }

  /** Central gateway over assembled proposals (flags OFF =
   *  identity). ADR-001 ON: evidence/relationship verifier admits
   *  Suggested/Ask/Rejected from structural reference blocks.
   *  Semantic-only ON: existing classifier gate, unchanged. */
  private semanticGate(
    proposals: BrandBrainProposal[], brandName?: string,
    references?: Array<PublicBrandReference & { sourceId: string }>,
    existingConfirmed?: Record<string, string>,
  ): BrandBrainProposal[] {
    const sector = semanticSectorFromPack(
      proposals.find((p) => p.fieldKey === "identity.sector-pack-id")?.value);
    if (this.evidenceFirstEnabled()) {
      return [...applyEvidenceFirstGate(proposals, {
        enabled: true, sector,
        ...(brandName ? { brandName } : {}),
        ...(references ? { references } : {}),
        ...(existingConfirmed ? { existingConfirmed } : {}),
      })] as BrandBrainProposal[];
    }
    if (!this.semanticEnabled()) return proposals;
    return [...applySemanticEvidenceGate(proposals, {
      enabled: true, sector,
      ...(brandName ? { brandName } : {}),
    })];
  }

  build(accountId: string, brandId: string, input: BuildBrandBrainRequest): Promise<BrandBrainBuildResponse> {
    const key = `${accountId}:${brandId}:${JSON.stringify(input ?? {})}`;
    const existing = this.inFlight.get(key);
    if (existing) return existing;
    const run = this.buildOnce(accountId, brandId, input)
      .finally(() => { if (this.inFlight.get(key) === run) this.inFlight.delete(key); });
    this.inFlight.set(key, run);
    return run;
  }

  /** Straight path authoritative for core fields (2026-12-21 wiring). */
  private straight(references: Array<PublicBrandReference & { sourceId: string }>, brandName: string): BrandBrainProposal[] {
    return straightPathProposals(references, brandName, new Date().toISOString().slice(0, 10)) as BrandBrainProposal[];
  }

  private async buildOnce(accountId: string, brandId: string, input: BuildBrandBrainRequest): Promise<BrandBrainBuildResponse> {
    const objective = input.primaryObjective ? objectiveLabel(input.primaryObjective) : undefined;
    const brand = await this.repository.getBrandForAccount(accountId, brandId);
    if (!brand) throw new DomainValidationError("Brand is not available for guided setup");

    const scopedSourceId = optionalText(input.publicReferenceSourceId, 200, "Source ID");
    if (scopedSourceId && (input.publicReferenceUrl || objective || input.ownerBoundary)) {
      throw new DomainValidationError("Analyze one saved source without changing Brand settings.");
    }
    const before = await this.repository.listBrandBrainFields(accountId, brandId);
    const existingByKey = new Map(before.map((field) => [field.fieldKey, field]));

    /* Website writer production caller (QA 8a72518 Slice B.2):
       withIdentityWebsiteField had no production caller, so
       brand-domain photos fell back to labelled stock forever.
       Onboarding bootstrap now persists confirmed
       identity.website from structured owner-entered website
       ONLY: the bootstrap request's publicReferenceUrl, the
       saved website/url source being analyzed, or the brand's
       creation publicSourceUrl — each marked websiteConfirmed
       because the owner entered it as this brand's website in
       a structured field. Free-text identity.* fields are
       never scanned (writer contract), publicProfileUrl is
       excluded, and shared CDN/social hosts write nothing
       (confirmedWebsiteDomain). An existing owner-confirmed
       identity.website always wins and is never overwritten.
       OLD PATH DISABLED: writer existed in domain/UI exports
       with zero production callers; no identity.website row
       was ever persisted by onboarding. */
    const scopedWebsiteUrl = scopedSourceId
      ? (await this.repository.listKnowledgeSources(accountId, brandId))
        .find((source) => source.id === scopedSourceId && source.status === "active"
          && (source.type === "website" || source.type === "url"))?.sourceUrl
      : undefined;
    const structuredWebsiteCandidates = [
      optionalUrl(input.publicReferenceUrl), scopedWebsiteUrl, brand.publicSourceUrl,
    ].filter((value): value is string => Boolean(value));
    for (const websiteUrl of structuredWebsiteCandidates) {
      const writerField = withIdentityWebsiteField(before, {
        websiteUrl, websiteConfirmed: true,
      }).find((field) => field.fieldKey === BRAND_WEBSITE_FIELD_KEY
        && field.state === "confirmed")
        ?? identityWebsiteField(before, { websiteUrl, websiteConfirmed: true });
      if (!writerField) continue;
      const existingWebsite = existingByKey.get(BRAND_WEBSITE_FIELD_KEY);
      /* Repair path (QA 4e9ec08 Slice B): a valid confirmed
         website on a DIFFERENT domain always wins and is
         never overwritten; a confirmed-but-invalid row
         (shared platform / prose) is replaceable by the
         structured candidate, and a normalization-only
         difference (www / trailing dot / path / case) is
         repaired to the canonical domain. OLD PATH
         DISABLED: any confirmed row broke the loop, so an
         invalid confirmed website blocked repair forever. */
      const existingDomain = existingWebsite?.state === "confirmed"
        ? confirmedWebsiteDomain(existingWebsite.value) : undefined;
      if (existingDomain
        && existingDomain !== confirmedWebsiteDomain(writerField.value)) break;
      if (existingDomain && existingWebsite?.value === writerField.value) break;
      try {
        const persisted = await this.repository.putConfirmedBrandBrainField(
          accountId, brandId, BRAND_WEBSITE_FIELD_KEY, {
            section: "identity",
            value: writerField.value,
            ...(existingWebsite ? { expectedVersion: existingWebsite.version } : {}),
          });
        existingByKey.set(BRAND_WEBSITE_FIELD_KEY, persisted);
      } catch {
        // Writer persistence failure never blocks onboarding:
        // no confirmed website row means labelled stock decides
        // and the next bootstrap retries the write.
      }
      break;
    }

    if (objective) {
      await this.repository.putConfirmedBrandBrainField(accountId, brandId, "goals.objectives", {
        section: "goals",
        value: objective,
        ...(existingByKey.get("goals.objectives") ? { expectedVersion: existingByKey.get("goals.objectives")!.version } : {}),
      });
    }

    const ownerBoundary = optionalText(input.ownerBoundary, 4_000);
    if (ownerBoundary) {
      const existing = existingByKey.get("boundaries.owner-directive");
      await this.repository.putConfirmedBrandBrainField(accountId, brandId, "boundaries.owner-directive", {
        section: "boundaries",
        value: ownerBoundary,
        ...(existing ? { expectedVersion: existing.version } : {}),
      });
    }

    const successfulReferences = scopedSourceId
      ? await this.readSavedReference(accountId, brandId, scopedSourceId)
      : await this.readReferences(accountId, brandId, [
        brand.publicSourceUrl,
        brand.publicProfileUrl,
        optionalUrl(input.publicReferenceUrl),
      ]);
    /* Blocked scoped analyze falls through to Places + blocked-identity
       proposals below (synthetic fallback), with an explicit
       analysis-unavailable/retry state — never a silent orphan brand.
       OLD PATH DISABLED 2026-12-21 (permanent regression): early return
       before Places, generatorStatus unavailable, no retry state. */
    const scopedReadFailed = Boolean(scopedSourceId && !successfulReferences.length);
    if (!scopedSourceId) {
      const privateExtracts = await this.readActiveKnowledgeExtracts(accountId, brandId, new Set(successfulReferences.map((item) => item.sourceId)));
      successfulReferences.push(...privateExtracts);
    }
    let syntheticFallback = false;
    const scopedSourceUrl = scopedReadFailed
      ? (await this.repository.listKnowledgeSources(accountId, brandId))
        .find((source) => source.id === scopedSourceId)?.sourceUrl
      : undefined;
    const fallbackUrl = brand.publicProfileUrl || brand.publicSourceUrl || scopedSourceUrl;
    const fallbackHost = publicHostname(fallbackUrl);
    const isSocialFallback = fallbackHost === "instagram.com" || fallbackHost === "www.instagram.com"
      || fallbackHost === "facebook.com" || fallbackHost === "www.facebook.com";
    const isSubstackFallback = fallbackHost === "substack.com" || fallbackHost === "www.substack.com"
      || fallbackHost === "on.substack.com" || fallbackHost.endsWith(".substack.com");
    const fallbackPaused = !successfulReferences.length && fallbackUrl && (await this.repository.listKnowledgeSources(accountId, brandId)).some(
      source => source.status === "disabled" && canonicalizeHttpUrl(source.sourceUrl) === canonicalizeHttpUrl(fallbackUrl));
    if (!successfulReferences.length && fallbackUrl && fallbackHost && !fallbackPaused) {
      try {
        const fallbackReference = sanitizeBrandEvidenceAtBoundary({
          url: fallbackUrl,
          title: brand.name,
          excerpt: `Public reference for ${brand.name}. Detailed source evidence is unavailable until the source is connected or refreshed.`,
          retrievedAt: new Date().toISOString(),
        });
        // Unreadable source: placeholder suggestions only. Do not create a
        // knowledge source or attach provenance the evidence does not have;
        // the write gate strips sourceIds and drops source-required fields.
        successfulReferences.push({ ...fallbackReference, sourceId: "synthetic-fallback" });
        syntheticFallback = true;
      } catch {
        // A malformed persisted URL must not prevent the owner from continuing setup.
      }
    }

    /* OLD PATH DISABLED 2026-12-21 (stage 2): blocked brands got
       identity-only proposals at every merge site below:
       syntheticFallback ? blockedIdentityProposals(brand.name, fallbackUrl ?? "") : this.straight(...)
       Preserved recoverable; places proposals now lead, identity fills gaps. */
    let placesResult: PlacesFallbackResult | undefined;
    let placesAttemptError = false;
    /* Contact-missing trigger (fresh 632279a contact 1/5): straight
       path never emits identity.contact, so readable brands got no
       contact and no Places lookup (blocked-only) — Spinola/Zeris/
       MaterDei/HSBC etc. all contactless. Contract-first: contact
       is a required slot; if website evidence left it missing,
       fetch only that slot from Places (Suggested, owner confirms).
       Quota guard: a persisted places receipt means this brand was
       already attempted — never re-burn Enterprise on re-analyze
       (proof burned 8->21/32 across attempts).
       OLD PATH DISABLED: blocked-only lookup, readable = no contact. */
    const existingContact = existingByKey.get("identity.contact");
    const contactMissing = !existingContact || existingContact.state === "stale"
      || !existingContact.value.trim();
    const placesAlreadyAttempted = Boolean(existingByKey.get("identity.places-fallback")?.value.trim());
    const placesNeeded = syntheticFallback || (contactMissing && !placesAlreadyAttempted && Boolean(fallbackHost));
    /* Slice 3 Places confidence gate corroboration: website town
       only from address-context locality evidence (single town;
       multiple = no single corroboration) or an existing geography
       field; website contact from the existing contact field.
       Below 80 / town-conflict, Places town+contact become
       residual candidates, never Suggested proposals. */
    const referenceText = successfulReferences
      .map((r) => `${r.title ?? ""} ${r.summary ?? ""} ${r.excerpt ?? ""}`).join(" ");
    const addressTowns = syntheticFallback ? [] : addressLocalitiesFromEvidence(referenceText);
    // Existing geography corroborates only when owner-confirmed;
    // a Suggested geography must never corroborate itself.
    const existingGeo = existingByKey.get("identity.geography");
    const existingGeoTown = existingGeo?.state === "confirmed"
      ? existingGeo.value?.replace(/,\s*Malta$/i, "").trim() : undefined;
    const websiteTown = addressTowns.length === 1 ? addressTowns[0]
      : existingGeoTown && !/^malta$/i.test(existingGeoTown) ? existingGeoTown : undefined;
    if (placesNeeded) {
      try {
        placesResult = await this.placesFallback.lookup({ brandName: brand.name, websiteUrl: fallbackUrl ?? "", needContact: true,
          ...(websiteTown ? { websiteTown } : {}),
          ...(existingContact?.value.trim() ? { websiteContact: existingContact.value.trim() } : {}) });
      } catch { placesResult = undefined; placesAttemptError = true; /* manual continues */ }
    }
    const placesSummary = placesNeeded ? {
      status: placesAttemptError ? "api-error" as const : placesResult!.status,
      mode: (placesResult?.mode ?? "disabled") as "mock-shadow" | "live" | "disabled",
      query: placesResult?.query ?? brand.name,
      attribution: placesResult?.attribution ?? "Google Places lookup failed — retry analysis or add details manually.",
      branchOptions: placesResult?.branchOptions ?? [],
      ...(placesResult?.matchScore !== undefined ? { matchScore: placesResult.matchScore } : {}),
      ...(placesResult?.town ? { town: placesResult.town } : {}),
      ...(placesResult?.confidenceGate ? { confidenceGate: placesResult.confidenceGate } : {}),
      ...(placesResult?.townResidual ? { townResidual: placesResult.townResidual } : {}),
      ...(placesResult?.typedFacts?.length ? { typedFacts: placesResult.typedFacts } : {}),
      ...(placesResult?.usage ? { usage: placesResult.usage } : {}),
      ...(placesResult?.placeId ? { placeId: placesResult.placeId } : {}),
      ...(placesResult?.placeName ? { placeName: placesResult.placeName } : {}),
      autoConfirmed: [] as [], manualContinues: true as const,
      attempted: true, attemptCount: 1, retryOf: syntheticFallback ? "blocked-crawl" as const : "contact-missing" as const,
      reason: placesAttemptError ? "api-error" as const
        : placesResult!.status === "no-match" ? "no-match" as const
        : placesResult!.status === "cap-exceeded" ? "cap-exceeded" as const : undefined,
    } : undefined;
    /* Places receipt value (single builder, both merge sites):
       status|mode|attempted|town|match|entMonth/cap|entDay/cap|
       reason|name:<Places display name>. The trailing name segment
       (proof 8311d8a) persists the matched listing's own name so
       identityNameAllowlist can allowlist its variant at draft
       save after reload/confirmation; index parsers ignore it.
       OLD PATH DISABLED 2026-12-23: no name segment, Places
       identity dropped for readable brands (contact/geography
       proposals only) and the foreign gate blocked own variants. */
    const placesReceiptValue = (): string => {
      if (!placesSummary) return "";
      const usageSegments = placesSummary.usage?.receipt?.enterpriseMonthCalls != null
        && placesSummary.usage.receipt.enterpriseDayCalls != null
        ? [`${placesSummary.usage.receipt.enterpriseMonthCalls}/${placesSummary.usage.receipt.enterpriseMonthlyCap}`,
           `${placesSummary.usage.receipt.enterpriseDayCalls}/${placesSummary.usage.receipt.enterpriseDailyCap ?? "no-daily-cap"}`,
           placesSummary.usage.receipt.reason]
        : placesSummary.usage?.receipt?.reason === "counter-unavailable"
          ? ["", "", "counter-unavailable"]
          : placesSummary.placeName ? ["", "", ""] : [];
      return [placesSummary.status, placesSummary.mode, "attempted",
        placesSummary.town ?? "", placesSummary.matchScore ?? "",
        ...usageSegments,
        ...(placesSummary.placeName
          ? [`name:${placesSummary.placeName.replace(/\|/g, " ").trim()}`] : [])]
        .join("|").replace(/\|+$/, "");
    };
    /* Slice 3 resolver wiring (bootstrap path): terminology
       resolver over identity + website evidence + Places identity.
       Sector/cluster is Suggested+receipt gap-fill only (straight/
       Places proposals win); bot-check/unreadable persists an
       enrichment residual marker so the queue asks after reload.
       Nothing auto-confirms, offer stays residual. */
    const confirmedContact = this.semanticEnabled() || this.evidenceFirstEnabled()
      ? confirmedPublicContact([...existingByKey.values()]) : null;
    const resolver = await this.hybridResolver.resolve({
      identity: `${brand.name} ${fallbackHost ?? ""}`,
      evidence: syntheticFallback ? "" : referenceText,
      placesIdentity: [placesResult?.placeName,
        placesResult?.candidates[0]?.place.category].filter(Boolean).join(" "),
      // Loop24 Slice E: only the owner-confirmed public
      // contact/address literals may survive the AI packet
      // scrub; suggested/unknown/private contacts in the
      // evidence prose scrub exactly as before. Solution 1
      // packet allowlist is the production caller when the
      // semantic flag is ON: contacts reach the hybrid packet
      // only as exact kind-validated allowlist values. Flag OFF
      // keeps the existing packetPublicContacts path identical.
      publicContacts: this.semanticEnabled() || this.evidenceFirstEnabled()
        ? buildSemanticPacket({
          brandName: brand.name,
          sectorSuggested: existingByKey.get("identity.sector-pack-id")?.value,
          townConfirmed: existingByKey.get("identity.geography")?.state === "confirmed"
            ? existingByKey.get("identity.geography")?.value : undefined,
          website: existingByKey.get("identity.website")?.state === "confirmed"
            ? existingByKey.get("identity.website")?.value : undefined,
          publicContacts: [
            ...(confirmedContact?.parts ?? [])
              .filter((part): part is typeof part & { kind: "phone" | "email" | "address" | "website" } => part.kind !== "instruction")
              .map((part) => ({
                kind: part.kind, value: part.value,
                source: confirmedContact!.source,
              })),
            ...(existingByKey.get("identity.address")?.state === "confirmed"
              ? [{
                kind: "address" as const,
                value: existingByKey.get("identity.address")!.value,
                source: "owner-confirmed-public" as const,
              }] : []),
          ],
          confirmedServices: [...existingByKey.values()]
            .filter((f) => f.fieldKey === "identity.products-services")
            .map((f) => ({ value: f.value, state: f.state })),
          ownerApprovedPrices: [...existingByKey.values()]
            .filter((f) => f.fieldKey === "identity.offers"
              && f.state === "confirmed")
            .map((f) => ({ value: f.value, ownerApproved: true })),
        }).public_contacts.map((contact) => contact.value)
        : packetPublicContacts([...existingByKey.values()]),
    });
    const RESOLVER_PACK: Record<string, string> = {
      clinics: "clinics", hotels: "hotels-experiences", restaurants: "hospitality",
      "real-estate": "real-estate",
      "salons-spas-fitness": resolver.primaryCluster === "gym-fitness"
        ? "fitness-coaching" : "salons-spas",
    };
    const resolverPack = resolver.sector ? RESOLVER_PACK[resolver.sector] : undefined;
    const referenceSourceIds = syntheticFallback ? []
      : successfulReferences.map((r) => r.sourceId).filter((id) => id && id !== "synthetic-fallback");
    const resolverReceipt = (resolver.primaryCluster
      ? `Terminology resolver Suggested cluster ${resolver.primaryCluster}`
        + `${resolver.concepts[0] ? ` · receipt matched "${resolver.concepts[0].receipt.matchedTerm}" (${resolver.concepts[0].receipt.source})` : ""}`
        + ` · Suggested — owner must confirm`
      : `Terminology resolver Suggested sector ${resolver.sector ?? "unknown"} · Suggested — owner must confirm`)
      // AI hybrid provenance is labelled on the receipt; flag
      // off / synonyms hit carries no marker (byte-identical).
      + ((resolver.hybrid?.outcome === "ai-accepted"
        || resolver.hybrid?.outcome === "cache-hit")
        && resolver.hybrid.synonymCandidate
        ? ` · AI hybrid Suggested mapping "${resolver.hybrid.synonymCandidate?.term}" — owner must confirm`
        : "");
    const resolverGapProposals: BrandBrainProposal[] = resolver.sectorIdentity?.confirmable && resolverPack ? [
      { section: "identity", fieldKey: "identity.sector-pack-id", value: resolverPack,
        sourceIds: referenceSourceIds, evidence: "inferred", evidenceQuote: resolverReceipt,
        confidence: "medium" },
      ...(resolver.primaryCluster ? [{
        section: "identity" as const, fieldKey: "identity.subsector",
        value: resolver.primaryCluster, sourceIds: referenceSourceIds,
        evidence: "inferred" as const, evidenceQuote: resolverReceipt,
        confidence: "medium" as const,
      }] : []),
    ] : [];
    const enrichmentProposals: BrandBrainProposal[] =
      syntheticFallback || resolver.botCheck ? [{
        section: "content-strategy", fieldKey: "content.enrichment-residual",
        value: "bot-check: site could not be read — confirm main services manually",
        sourceIds: referenceSourceIds, evidence: "inferred",
        evidenceQuote: "Bot-check enrichment residual · Suggested — owner must confirm main services manually.",
        confidence: "medium",
      }] : [];
    /* Town residual candidates (low-score / website-town conflict)
       persist as branch-options so the residual town question
       offers the pick after reload; branch-pick status likewise.
       Candidates are not Suggested geography — owner pick confirms. */
    const townCandidateProposals: BrandBrainProposal[] = (() => {
      if (!placesResult || placesResult.mode === "disabled") return [];
      const branchValues = placesResult.status === "branch-pick" && placesResult.branchOptions.length > 1
        ? placesResult.branchOptions.map((b) => b.town
            ? `${b.town}${b.country === "MT" ? ", Malta" : b.country ? `, ${b.country}` : ""}`
            : b.locality ? `${b.locality}${b.country === "MT" ? ", Malta" : ""}` : b.address)
        : (placesResult.townResidual?.candidates ?? [])
            .map((t) => /,/.test(t) ? t : `${t}, Malta`);
      if (!branchValues.length) return [];
      const detail = placesResult.status === "branch-pick"
        ? `branch options: ${placesResult.branchOptions.map((b) => `${b.name}, ${b.address} (${b.placeId}, match ${b.score}/100)`).join("; ")}`
        : `town residual (${placesResult.townResidual!.reason}, match ${placesResult.matchScore ?? "?"}/100): candidates ${branchValues.join(" or ")}`;
      return [{
        section: "identity", fieldKey: "identity.branch-options",
        value: [...new Set(branchValues)].join(" | "),
        sourceIds: [], evidence: "inferred",
        evidenceQuote: `${placesResult.attribution} · ${detail} · slot branch · Suggested — owner must confirm.`.slice(0, 320),
        confidence: "medium",
      }];
    })();
    const analysisState = scopedReadFailed
      ? { analysis: "unavailable" as const, analysisRetry: true as const,
          analysisMessage: "We could not read that page. Suggested details below need your confirmation — retry analysis or add details manually." }
      : syntheticFallback
        ? { analysis: "unavailable" as const, analysisRetry: true as const,
            analysisMessage: "We could not read your website. Suggested details below need your confirmation — retry analysis or add details manually." }
        : { analysis: "analyzed" as const, analysisRetry: false as const };
    const blockedProposals: BrandBrainProposal[] = syntheticFallback ? [
      ...(placesResult?.proposals ?? []),
      // Persist Places attempt receipt so setup (fields-driven, after
      // redirect) can show retry + honest no-match/mock status.
      ...(placesSummary ? [{
        section: "identity", fieldKey: "identity.places-fallback",
        // Town/match persist in the value so reload shows the same
        // receipt; attribution leads the quote (never truncated).
        // OLD PATH DISABLED: status|mode|attempted only, attribution
        // at the end of a 320-char quote and dropped by the UI.
        // Enterprise usage receipt segments append after match
        // (status|mode|attempted|town|match|entMonth/cap|entDay/cap|reason);
        // absent when counts are unknown (disabled/counter down),
        // so older values/parsers are unchanged.
        value: placesReceiptValue(),
        sourceIds: [], evidence: "inferred" as const,
        evidenceQuote: `${placesSummary.attribution} · Google Places fallback after blocked crawl: ${placesSummary.status}`
          + `${placesSummary.matchScore !== undefined ? ` · match ${placesSummary.matchScore}/100` : ""}`
          + `${placesSummary.town ? ` · town ${placesSummary.town}` : ""}`
          + `${placesSummary.usage?.receipt?.enterpriseMonthCalls != null
            ? ` · Enterprise ${placesSummary.usage.receipt.enterpriseMonthCalls}/${placesSummary.usage.receipt.enterpriseMonthlyCap} mo · ${placesSummary.usage.receipt.enterpriseDayCalls} day, no daily cap (${placesSummary.usage.receipt.reason})`
            : placesSummary.usage?.receipt?.reason === "counter-unavailable"
              ? " · Enterprise not fetched (counter-unavailable)" : ""}`
          + ` · slot placesReceipt · Suggested — owner must confirm.`.slice(0, 320),
        confidence: "medium" as const,
      }] : []),
      // Branch-pick / town-residual candidates persist so the
      // panel + residual town question expose the owner pick after
      // navigation. Nothing auto-confirms; pick confirms geography.
      // OLD PATH DISABLED: branchOptions only in the bootstrap
      // response, which the UI discarded — no pick surface existed.
      ...townCandidateProposals,
      ...blockedIdentityProposals(brand.name, fallbackUrl ?? "")
        .filter((p) => !(placesResult?.proposals ?? []).some((q) => q.fieldKey === p.fieldKey)),
    ] as BrandBrainProposal[] : [];
    if (syntheticFallback) {
      const blockedKeys = new Set(blockedProposals.map((p) => p.fieldKey));
      blockedProposals.push(
        ...[...enrichmentProposals, ...resolverGapProposals]
          .filter((p) => !blockedKeys.has(p.fieldKey)));
    }
    /* Readable + contact-missing: merge ONLY the missing slots
       (contact, geography if straight lacks it, places receipt)
       from Places — website evidence stays authoritative for
       sector/offer/audience. Suggested only, never auto-confirmed. */
    const placesContactProposals: BrandBrainProposal[] = !syntheticFallback && placesSummary && placesSummary.mode !== "disabled" ? [
      ...(placesResult?.proposals ?? []).filter((proposal) =>
        proposal.fieldKey === "identity.contact" || proposal.fieldKey === "identity.geography"),
      // Gated town/conflict candidates: residual pick, not geography.
      ...townCandidateProposals,
      {
        section: "identity", fieldKey: "identity.places-fallback",
        value: placesReceiptValue(),
        sourceIds: [], evidence: "inferred" as const,
        evidenceQuote: `${placesSummary.attribution} · Google Places contact lookup (website contact missing): ${placesSummary.status}`
          + `${placesSummary.matchScore !== undefined ? ` · match ${placesSummary.matchScore}/100` : ""}`
          + `${placesSummary.town ? ` · town ${placesSummary.town}` : ""}`
          + `${placesSummary.usage?.receipt?.enterpriseMonthCalls != null
            ? ` · Enterprise ${placesSummary.usage.receipt.enterpriseMonthCalls}/${placesSummary.usage.receipt.enterpriseMonthlyCap} mo · ${placesSummary.usage.receipt.enterpriseDayCalls} day, no daily cap (${placesSummary.usage.receipt.reason})`
            : ""}`
          + ` · slot placesReceipt · Suggested — owner must confirm.`.slice(0, 320),
        confidence: "medium" as const,
      },
    ] as BrandBrainProposal[] : [];
    const coreProposals = (): BrandBrainProposal[] => {
      if (syntheticFallback) return blockedProposals;
      const straight = this.straight(successfulReferences, brand.name);
      const straightKeys = new Set(straight.map((proposal) => proposal.fieldKey));
      const placesKept = placesContactProposals.filter((proposal) =>
        proposal.fieldKey === "identity.places-fallback"
        || proposal.fieldKey === "identity.branch-options"
        || !straightKeys.has(proposal.fieldKey));
      // Resolver sector/cluster + enrichment fill gaps only;
      // straight-path options are never displaced (additive).
      const keptKeys = new Set([...straightKeys,
        ...placesKept.map((proposal) => proposal.fieldKey)]);
      return [...straight, ...placesKept,
        ...[...enrichmentProposals, ...resolverGapProposals]
          .filter((proposal) => !keptKeys.has(proposal.fieldKey))];
    };

    if (!this.generator) {
      const fallback = mergeStraightPathProposals(mergeDeepProposals(fallbackProposals(successfulReferences), successfulReferences, brand.name), coreProposals());
      const brain = await this.persistFallback(accountId, brandId, fallback, syntheticFallback, brand.name, successfulReferences);
      return {
        brain,
        generatorStatus: fallback.length ? "generated" : "unavailable",
        proposedCount: fallback.length,
        skippedConfirmedCount: 0,
        sourceIds: syntheticFallback ? [] : successfulReferences.map((item) => item.sourceId).filter(Boolean),
        ...analysisState, ...(placesSummary ? { placesFallback: placesSummary } : {}),
      };
    }

    const current = await this.repository.listBrandBrainFields(accountId, brandId);
    const confirmed = Object.fromEntries(current.filter((field) => field.state === "confirmed").map((field) => [field.fieldKey, field.value]));
    let proposals: BrandBrainProposal[];
    try {
      proposals = await withBootstrapTimeout(this.generator.propose({
        workspaceId: brand.workspaceId,
        brandId: brand.id,
        brandName: brand.name,
        ...(objective ? { primaryObjective: objective } : {}),
        existingConfirmed: confirmed,
        references: successfulReferences,
      }), BOOTSTRAP_GENERATOR_TIMEOUT_MS, "Brand Brain generator");
    } catch {
      const fallback = mergeStraightPathProposals(mergeDeepProposals(fallbackProposals(successfulReferences), successfulReferences, brand.name), coreProposals());
      const brain = await this.persistFallback(accountId, brandId, fallback, syntheticFallback, brand.name, successfulReferences);
      return {
        brain,
        generatorStatus: fallback.length ? "generated" : "unavailable",
        proposedCount: fallback.length,
        skippedConfirmedCount: 0,
        sourceIds: syntheticFallback ? [] : successfulReferences.map((item) => item.sourceId).filter(Boolean),
        ...analysisState, ...(placesSummary ? { placesFallback: placesSummary } : {}),
      };
    }
    const evidenced = syntheticFallback ? [] : highSignalWebsiteFallback(successfulReferences, proposals);
    if (evidenced.length) {
      const authoritative = new Set(evidenced.map((proposal) => proposal.fieldKey));
      proposals = [...proposals.filter((proposal) => !authoritative.has(proposal.fieldKey)), ...evidenced];
    }
    proposals = mergeStraightPathProposals(proposals, coreProposals());
    if (!proposals.length) {
      const fallback = mergeStraightPathProposals(mergeDeepProposals(fallbackProposals(successfulReferences), successfulReferences, brand.name), coreProposals());
      const brain = await this.persistFallback(accountId, brandId, fallback, syntheticFallback, brand.name, successfulReferences);
      return {
        brain,
        generatorStatus: fallback.length ? "generated" : "unavailable",
        proposedCount: fallback.length,
        skippedConfirmedCount: 0,
        sourceIds: syntheticFallback ? [] : successfulReferences.map((item) => item.sourceId).filter(Boolean),
        ...analysisState, ...(placesSummary ? { placesFallback: placesSummary } : {}),
      };
    }

    const liveFields = new Map((await this.repository.listBrandBrainFields(accountId, brandId)).map((field) => [field.fieldKey, field]));
    const inspectedSourceIds = successfulReferences.map((item) => item.sourceId);
    const inspectedSources = new Set(inspectedSourceIds);

    for (const proposal of proposals) {
      const section = PROPOSAL_FIELDS.get(proposal.fieldKey);
      if (!section || proposal.section !== section) throw new DomainValidationError("Brand Brain proposal is outside the guided allow-list");
    }

    // Provenance is checked before cleanup: an invalid-source proposal
    // must reject loudly, never be silently cleaned away.
    for (const proposal of proposals) {
      if (proposal.sourceIds.some((sourceId) => !inspectedSources.has(sourceId))) {
        throw new DomainValidationError("Brand Brain proposal provenance is invalid");
      }
    }
    proposals = mergeStraightPathProposals(mergeDeepProposals(proposals, successfulReferences, brand.name), coreProposals());
    proposals = this.semanticGate(proposals, brand.name, successfulReferences, confirmed);
    const gatedProposals = validateAndDeduplicateBrandBrainProposals(proposals, {
      inspectedSourceIds: inspectedSources,
      syntheticFallback,
      sourceRequiredFields: SOURCE_REQUIRED_PROPOSAL_FIELDS,
      valueLimit: (fieldKey) => SOURCE_REQUIRED_PROPOSAL_FIELDS.has(fieldKey) ? VISUAL_DIRECTION_VALUE_LIMIT : 10_000,
    });
    let proposedCount = 0;
    let skippedConfirmedCount = 0;

    for (const proposal of gatedProposals) {
      const section = PROPOSAL_FIELDS.get(proposal.fieldKey)!;
      const existing = liveFields.get(proposal.fieldKey);
      if (existing?.state === "confirmed") {
        skippedConfirmedCount += 1;
        continue;
      }
      const written = await this.repository.recordInferredBrandBrainField(accountId, brandId, {
        section,
        fieldKey: proposal.fieldKey,
        value: proposal.value,
        sourceIds: proposal.sourceIds,
        ...(proposal.evidenceQuote ? { evidenceQuote: proposal.evidenceQuote } : {}),
        ...(proposal.confidence ? { confidence: proposal.confidence } : {}),
        ...(existing ? { expectedVersion: existing.version } : {}),
      });
      liveFields.set(proposal.fieldKey, written);
      proposedCount += 1;
    }

    return {
      brain: syntheticFallback ? await this.repository.listBrandBrainFields(accountId, brandId) : await this.persistSector(accountId, brandId),
      generatorStatus: "generated",
      proposedCount,
      skippedConfirmedCount,
      sourceIds: syntheticFallback ? [] : inspectedSourceIds.filter(Boolean),
      ...analysisState, ...(placesSummary ? { placesFallback: placesSummary } : {}),
    };
  }

  private async persistFallback(accountId: string, brandId: string, proposals: BrandBrainProposal[], syntheticFallback = false, brandName?: string, references?: Array<PublicBrandReference & { sourceId: string }>) {
    for (const proposal of proposals) {
      const section = PROPOSAL_FIELDS.get(proposal.fieldKey);
      if (!section || proposal.section !== section) throw new DomainValidationError("Brand Brain proposal is outside the guided allow-list");
    }
    const inspectedSources = new Set(proposals.flatMap((proposal) => proposal.sourceIds));
    /* Best-live: persistFallback confirmed protection. Snapshot
       confirmed fields BEFORE the gate and pass them in (refresh
       never creates a competing Suggested), then re-check each
       field at write time with expectedVersion. The repository
       inferred-write also returns an existing confirmed row
       unchanged, so no ordering overwrites owner-confirmed. */
    const beforeFields = await this.repository.listBrandBrainFields(accountId, brandId);
    const existingConfirmed = Object.fromEntries(
      beforeFields.filter((f) => f.state === "confirmed")
        .map((f) => [f.fieldKey, f.value]));
    const gatedProposals = validateAndDeduplicateBrandBrainProposals(
      this.semanticGate(proposals, brandName, references, existingConfirmed), {
      inspectedSourceIds: inspectedSources,
      syntheticFallback,
      sourceRequiredFields: SOURCE_REQUIRED_PROPOSAL_FIELDS,
      valueLimit: (fieldKey) => SOURCE_REQUIRED_PROPOSAL_FIELDS.has(fieldKey) ? VISUAL_DIRECTION_VALUE_LIMIT : 10_000,
    });

    for (const proposal of gatedProposals) {
      const existing = (await this.repository.listBrandBrainFields(accountId, brandId)).find((field) => field.fieldKey === proposal.fieldKey);
      if (existing?.state === "confirmed") continue;
      await this.repository.recordInferredBrandBrainField(accountId, brandId, {
        section: proposal.section, fieldKey: proposal.fieldKey, value: proposal.value, sourceIds: proposal.sourceIds,
        ...(proposal.evidenceQuote ? { evidenceQuote: proposal.evidenceQuote } : {}),
        ...(proposal.confidence ? { confidence: proposal.confidence } : {}),
        ...(existing ? { expectedVersion: existing.version } : {}),
      });
    }
    return syntheticFallback ? this.repository.listBrandBrainFields(accountId, brandId) : this.persistSector(accountId, brandId);
  }

  private async persistSector(accountId: string, brandId: string) {
    const [fields, sources] = await Promise.all([
      this.repository.listBrandBrainFields(accountId, brandId), this.repository.listKnowledgeSources(accountId, brandId),
    ]);
    const existing = fields.find((field) => field.fieldKey === BRAND_SECTOR_FIELD_KEY);
    if (existing?.state === "confirmed") return fields;
    const classification = resolveBrandSectorClassification(fields.filter((field) => field.fieldKey !== BRAND_SECTOR_FIELD_KEY), sources.filter((source) => source.status === "active").map((source) => source.id));
    const sectorPackId = classification.candidatePackIds[0];
    if (classification.candidatePackIds.length !== 1 || !sectorPackId || !classification.sourceIds.length) return fields;
    if (existing?.value === sectorPackId && existing.state === "inferred"
      && [...existing.sourceIds].sort().join() === classification.sourceIds.join()) return fields;
    await this.repository.recordInferredBrandBrainField(accountId, brandId, {
      section: "identity", fieldKey: BRAND_SECTOR_FIELD_KEY, value: sectorPackId, sourceIds: classification.sourceIds,
      ...(existing ? { expectedVersion: existing.version } : {}),
    });
    return this.repository.listBrandBrainFields(accountId, brandId);
  }

  private async readActiveKnowledgeExtracts(
    accountId: string,
    brandId: string,
    excludedSourceIds: ReadonlySet<string>,
  ): Promise<Array<PublicBrandReference & { sourceId: string }>> {
    if (!this.repository.listActiveKnowledgeExtractsForBrandBrain) return [];
    const extracts = await this.repository.listActiveKnowledgeExtractsForBrandBrain(accountId, brandId);
    return extracts
      .filter((item) => !excludedSourceIds.has(item.sourceId) && item.excerpt.trim())
      .slice(0, 5)
      .flatMap((item) => {
        try {
          const internalUrl = `kairo-knowledge://${encodeURIComponent(item.sourceId)}`;
          const sanitized = sanitizeBrandEvidenceAtBoundary({
            url: item.sourceUrl ?? `https://kairo.invalid/knowledge/${encodeURIComponent(item.sourceId)}`,
            ...(item.title ? { title: item.title } : {}),
            excerpt: item.excerpt,
            retrievedAt: item.updatedAt,
            ...(item.contentType ? { contentType: item.contentType } : {}),
          }, "untrusted_knowledge");
          return [{
            sourceId: item.sourceId,
            ...sanitized,
            url: item.sourceUrl ? sanitized.url : internalUrl,
          }];
        } catch {
          // Unsafe or malformed knowledge evidence cannot cross into Brand Brain.
          return [];
        }
      });
  }

  private async readSavedReference(
    accountId: string,
    brandId: string,
    sourceId: string,
  ): Promise<Array<PublicBrandReference & { sourceId: string }>> {
    const readSource = async () => (await this.repository.listKnowledgeSources(accountId, brandId)).find((candidate) =>
      candidate.id === sourceId && candidate.status === "active" && (candidate.type === "website" || candidate.type === "url") && candidate.sourceUrl);
    const source = await readSource();
    if (!source?.sourceUrl) throw new DomainValidationError("Only active public links on this Brand can be analyzed.");
    let reference: PublicBrandReference;
    try {
      reference = sanitizeBrandEvidenceAtBoundary(await withBootstrapTimeout(
        this.referenceReader.read(source.sourceUrl), BOOTSTRAP_READ_TIMEOUT_MS, "Brand reference read"));
    } catch {
      return [];
    }
    const current = await readSource();
    if (!current || current.sourceUrl !== source.sourceUrl) return [];
    // The provider may resolve a public redirect; keep the saved reference and its evidence ID.
    return [{ ...reference, sourceId: source.id }];
  }

  private async readReferences(
    accountId: string,
    brandId: string,
    candidates: Array<string | undefined>,
  ): Promise<Array<PublicBrandReference & { sourceId: string }>> {
    const unique = [...new Set(candidates.filter((value): value is string => Boolean(value)).map((value) => value.trim()).filter(Boolean))];
    const existingSources = await this.repository.listKnowledgeSources(accountId, brandId);
    // Reads run concurrently with a hard timeout each: sequential
    // unbounded reads stacked into API hangs on bot-blocked sites.
    const references = await Promise.all(unique.slice(0, 3).map(async (candidate) => {
      try {
        const requested = canonicalizeHttpUrl(candidate);
        if (existingSources.some(source => source.status === "disabled" && canonicalizeHttpUrl(source.sourceUrl) === requested)) return undefined;
        const reference = sanitizeBrandEvidenceAtBoundary(await withBootstrapTimeout(
          this.referenceReader.read(candidate), BOOTSTRAP_READ_TIMEOUT_MS, "Brand reference read"));
        if (existingSources.some(source => source.status === "disabled" && canonicalizeHttpUrl(source.sourceUrl) === reference.url)) return undefined;
        return reference;
      } catch {
        // Public-reference failure/timeout or unsafe evidence is isolated.
        return undefined;
      }
    }));
    const result: Array<PublicBrandReference & { sourceId: string }> = [];
    for (const reference of references) {
      if (!reference) continue;
      const source = await this.ensureSource(accountId, brandId, reference, existingSources);
      result.push({ ...reference, sourceId: source.id });
    }
    return result;
  }

  private async ensureSource(
    accountId: string,
    brandId: string,
    reference: PublicBrandReference,
    existingSources: KnowledgeSourceDto[],
  ): Promise<KnowledgeSourceDto> {
    const existing = existingSources.find((source) => source.status === "active" && canonicalizeHttpUrl(source.sourceUrl) === reference.url);
    if (existing) return existing;
    const isPdf = reference.contentType?.toLowerCase() === "application/pdf";
    const created = await this.repository.createKnowledgeSource(accountId, brandId, {
      type: isPdf ? "document" : "url",
      status: "active",
      title: reference.title ?? (isPdf ? "Public Brand PDF" : "Public Brand reference"),
      sourceUrl: reference.url,
      ...(reference.contentType ? { contentType: reference.contentType } : {}),
      ...(reference.sizeBytes ? { sizeBytes: reference.sizeBytes } : {}),
    });
    existingSources.push(created);
    return created;
  }
}

function objectiveLabel(value: unknown): string {
  if (typeof value !== "string" || !(value in OBJECTIVE_LABELS)) throw new DomainValidationError("primaryObjective is not supported");
  return OBJECTIVE_LABELS[value as GuidedBrandObjective];
}

function optionalText(value: unknown, maxLength: number, label = "ownerBoundary"): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new DomainValidationError(`${label} must be text`);
  const normalized = value.trim();
  if (!normalized) return undefined;
  if (normalized.length > maxLength) throw new DomainValidationError(`${label} is too long`);
  return normalized;
}

function highSignalWebsiteFallback(
  references: Array<PublicBrandReference & { sourceId: string }>,
  proposed: BrandBrainProposal[],
): BrandBrainProposal[] {
  const website = references.find((reference) => {
    try {
      const host = new URL(reference.url).hostname.toLowerCase();
      return !["github.com", "instagram.com", "www.instagram.com", "facebook.com", "www.facebook.com"].includes(host)
        && !["substack.com", "www.substack.com", "on.substack.com"].includes(host)
        && !host.endsWith(".substack.com")
        && /^https?:/.test(reference.url)
        && (websiteAudienceKind(reference.title ?? "", reference.excerpt) === "editorial"
          || productTeamSoftware(`${reference.title ?? ""} ${reference.excerpt.slice(0, 400)}`));
    } catch {
      return false;
    }
  });
  if (!website) return [];
  const kind = websiteAudienceKind(website.title ?? "", website.excerpt);
  if (kind !== "editorial" && kind !== "software") return [];
  const authoritativeFields = new Set([
    "identity.category",
    "identity.products-services",
    "positioning.value-proposition",
    "audience.primary",
    "content.pillars",
    "content.preferred-topics",
  ]);
  const safe = fallbackProposals([website]).filter((proposal) => authoritativeFields.has(proposal.fieldKey));
  if (kind === "editorial") return safe;
  // Preserve richer, source-backed model proposals unless they clearly
  // repeat vehicle-demo or unrelated hospitality vocabulary as Brand facts.
  const disputed = /\b(?:drivers?|riders?|cars?|vehicles?|motorcycles?|motorbikes?|automotive|fleet|mobility|diners|hotel guests|restaurant patrons)\b/i;
  const byKey = new Map(proposed.map(value => [value.fieldKey, value]));
  return safe.filter(value => {
    const candidate = byKey.get(value.fieldKey);
    return candidate ? disputed.test(candidate.value) : value.fieldKey === "audience.primary";
  });
}


/**
 * Deterministic deep extraction: classify source sentences and structured
 * extraction (products/categories/offers/location/language wired from the
 * page reader) into distinct Brand DNA fields. Field values are
 * quote-derived: verbatim product/category names, terms present in the
 * source, or whole source sentences — never templated inventions. Each
 * field gets different evidence; title/meta repetition is stripped first.
 */
export function deepExtractionProposals(
  references: Array<PublicBrandReference & { sourceId: string }>,
): BrandBrainProposal[] {
  const proposals: BrandBrainProposal[] = [];
  const usedSentences = new Set<string>();
  const seenValues = new Set<string>();
  const add = (section: BrandBrainSection, fieldKey: string, value: string | undefined, sourceId: string) => {
    const rawClean = value ? cleanUrlsInText(value).replace(/\s+/g, " ").trim() : undefined;
    // Never truncate mid-word: cut at the last word boundary.
    const clean = rawClean && rawClean.length > 900
      ? rawClean.slice(0, 900).replace(/\s+\S*$/, "").trim() : rawClean;
    if (!clean || clean.length < 4 || isCodeLikeText(clean)) return;
    const key = clean.toLowerCase();
    if (seenValues.has(key)) return;
    seenValues.add(key);
    proposals.push({ section, fieldKey, value: clean, sourceIds: [sourceId], evidence: "quote-derived", evidenceQuote: wordBoundary(clean, 320) });
  };
  const addInferred = (section: BrandBrainSection, fieldKey: string, value: string, quote: string, sourceId: string) => {
    const key = value.toLowerCase();
    if (seenValues.has(key)) return; seenValues.add(key);
    proposals.push({ section, fieldKey, value, sourceIds: [sourceId], evidence: "inferred", evidenceQuote: wordBoundary(quote, 320), confidence: "medium" });
  };
  for (const reference of references) {
    const title = reference.title ?? "";
    const raw = `${reference.summary ?? ""}. ${reference.excerpt}`
      .replace(title ? new RegExp(escapeRegExp(title), "gi") : /$^/, " ")
      .replace(/\s+/g, " ");
    const sentences = [...new Set(raw.split(/(?<=[.!?])\s+/).map((s) => s.trim())
      .filter((s) => s.length >= 24 && s.length <= 320 && !isCodeLikeText(s) && !/^(?:products|categories|location|language|offer):/i.test(s)
        && !/\(\s*0\s*\)/.test(s) && !/^\s*(?:niet|geen)\b/i.test(s)
        && !/\b(?:join (?:our|the) team|join us|careers?|vacanc(?:y|ies)|hiring|cookie|consent|see all (?:properties|products|listings)|skip to content|privacy policy|reviews?,\s*ratings?)\b/i.test(s)
        && !/^#{1,6}\s/.test(s)))];
    const pick = (pattern: RegExp): string | undefined => {
      const hit = sentences.find((s) => pattern.test(s) && !usedSentences.has(s.toLowerCase())
        && !/\b\d{1,2}%\s?off\b|sign up|please (?:carefully )?return|return your|dust bag|refund|delivery instructions/i.test(s));
      if (hit) usedSentences.add(hit.toLowerCase());
      return hit;
    };
    const all = `${title} ${raw}`;
    const extraction = reference.extraction;
    const evidence = parseEvidenceLines(raw);

    // Concrete products: structured names, evidence lines, nav categories,
    // then product phrases actually present in the source text.
    // Offers come from menu/product evidence, not keyword nouns:
    // structured "Baker / Entertainment / Pastries" keyword lists are
    // junk without menu evidence in the prose (Ta' Nenu).
    const namedProducts = uniqueText([
      ...(extraction?.products ?? []).map((product) => product.name),
      ...evidence.products,
    ]).filter((name) => !isCodeLikeText(name) && !isScraperJunkItem(name) && !isNavActionItem(name)
      && !isJunkOfferItem(name, all));
    const categories = uniqueText([...(extraction?.categories ?? []), ...evidence.categories])
      .filter((name) => !isCodeLikeText(name) && !isScraperJunkItem(name) && !isNavActionItem(name)
      && !isJunkOfferItem(name, all) && !/^(?:home|contact|about|shop|cart(?:\s+(?:drawer|item count|items?|count))?|checkout|wishlist|\d+|menu|search|account|log ?in|sign ?in|book(?: an)? appointment|find a doctor|doctors?'? login|patient portal|locations?|contact us|our team|careers?)$/i.test(name)
        && !/@|https?:|www\./i.test(name)
        && !/\b(?:join (?:our|the) team|join us|careers?|vacanc|hiring|cookie|consent|see all|newsletter|subscribe)\b/i.test(name));
    const kindForProducts = websiteAudienceKind(title, raw);
    // Professional service labels are derived from the evidenced
    // cluster ("audit, tax and advisory services" evidences all three,
    // even though "audit services" never appears verbatim).
    const productTerms = kindForProducts === "professional"
      ? professionalServicesFromEvidence(all)
      : presentPhrases(all, [
      ...(websiteAudienceKind(title, raw) === "hotel" ? ["suites", "rooms", "stays", "breakfast"] : []),
      ...PRODUCT_PHRASES,
      ...(kindForProducts === "editorial" ? ["news", "music", "food", "sport", "shows", "entertainment", "culture", "lifestyle"] : []),
      ...(kindForProducts === "mobility" || kindForProducts === "rental"
        ? ["motorcycle rides", "ownership notes", "maintenance advice", "motorcycle maintenance"] : []),
    ]);
    const navLike = /^(?:new in|new arrivals|shop.*|sale|bestsellers?|men'?s|women'?s|collections?|gift cards?|autumn.*|spring.*)$/i;
    const usableName = (name: string) => stripOfferNamePrefix(name);
    const categoryListIsNav = isNavLabelList(categories.join(", "));
    const headingServices = evidence.headings.flatMap((heading) => cleanServiceList(heading).services)
      .filter((name) => name.split(" ").length <= 5 && !isJunkOfferItem(name, all));
    const concreteProducts = uniqueText([...namedProducts, ...headingServices, ...(categoryListIsNav ? [] : categories), ...productTerms.filter((term) => term !== "handmade")].map(usableName))
      .filter((name) => name && !navLike.test(name) && !isNavActionItem(name) && !isJunkOfferItem(name, all) && !/[…]$|'\d$/.test(name)
        && !unevidencedContamination(name, all)
        && !/\b(?:log ?in|sign ?in|appointment|portal)\b|@/i.test(name)).slice(0, 12);
    if (concreteProducts.length) {
      // Collections vs categories vs named products, split and deduped:
      // a category already named as a collection/product is not repeated.
      const collectionNames = concreteProducts.filter((name) => /\bcollection\b/i.test(name));
      const namedOnly = uniqueText(namedProducts.map(usableName))
        .filter((name) => name && !/\bcollection\b/i.test(name) && !navLike.test(name));
      const categoryNames = uniqueText([...categories, ...productTerms.filter((term) => term !== "handmade")].map(usableName))
        .filter((name) => name && !/\bcollection\b/i.test(name) && !navLike.test(name));
      add("identity", "identity.products-services",
        formatGroupedProducts({ collections: collectionNames, categories: categoryNames, products: namedOnly }, undefined, concreteProducts, all)
        ?? concreteProducts.join(", "), reference.sourceId);
    }
    // Category / sector from concrete signals (fashion bags beat "craft").
    const kind = websiteAudienceKind(title, raw);
    const fashionTerms = presentPhrases(all, FASHION_PHRASES);
    if (kind === "fashion" && fashionTerms.length) {
      add("identity", "identity.category", `Fashion / retail — ${fashionTerms.slice(0, 4).join(", ")}`, reference.sourceId);
      add("identity", "identity.sector", "Fashion / Retail", reference.sourceId);
      add("identity", "identity.subsector", titleCase(fashionTerms[0]!), reference.sourceId);
    } else if (kind === "craft") {
      const craftTerms = presentPhrases(all, CRAFT_PHRASES);
      if (craftTerms.length) {
        add("identity", "identity.category", `Handmade craft producer and retailer — ${craftTerms.slice(0, 4).join(", ")}`, reference.sourceId);
        add("identity", "identity.sector", "Retail / Craft", reference.sourceId);
        add("identity", "identity.subsector", titleCase(craftTerms[0]!), reference.sourceId);
      }
    }
    if (kind === "dive" || kind === "automotive" || kind === "cycling" || kind === "clinic" || kind === "realestate" || kind === "hospitality" || kind === "salon" || kind === "fitness" || kind === "hotel" || kind === "cleaning" || kind === "education" || kind === "professional" || kind === "attraction" || kind === "jewellery" || kind === "boattour" || kind === "winery" || kind === "veterinary") {
      add("identity", "identity.category", deriveWebsiteCategory(title, raw), reference.sourceId);
      add("identity", "identity.sector", kind === "dive" ? DIVE_SECTOR_LABEL : kind === "automotive" ? AUTOMOTIVE_SECTOR_LABEL : kind === "cycling" ? CYCLING_SECTOR_LABEL : kind === "clinic" ? "Clinics / Healthcare" : kind === "realestate" ? "Real Estate" : kind === "salon" ? SALON_SECTOR_LABEL : kind === "fitness" ? FITNESS_SECTOR_LABEL : kind === "hotel" ? HOTEL_SECTOR_LABEL : kind === "cleaning" ? CLEANING_SECTOR_LABEL : kind === "education" ? EDUCATION_SECTOR_LABEL : kind === "professional" ? PROFESSIONAL_SECTOR_LABEL : kind === "jewellery" ? "Retail / Jewellery" : kind === "boattour" ? "Tourism / Experiences" : kind === "winery" ? "Food & Drink / Winery" : kind === "veterinary" ? "Veterinary / Pet Care" : kind === "attraction" ? "Hotels / Experiences" : "Restaurants / Hospitality", reference.sourceId);
      if (kind === "automotive") {
        const items = [...automotiveBrandsFromEvidence(all),
          ...automotiveServicesFromEvidence(all).map((x) => x[0]!.toUpperCase() + x.slice(1))];
        if (items.length) add("identity", "identity.products-services", [...new Set(items)].slice(0, 10).join(", "), reference.sourceId);
      }
      if (kind === "cycling") {
        const services = cyclingServicesFromEvidence(all);
        if (services.length) add("identity", "identity.products-services",
          services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", "), reference.sourceId);
      }
      if (kind === "dive") {
        add("identity", "identity.subsector", diveCategoryFromEvidence(all), reference.sourceId);
        const services = diveServicesFromEvidence(all);
        if (services.length) add("identity", "identity.products-services",
          services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", "), reference.sourceId);
      }
      if (kind === "professional") {
        add("identity", "identity.subsector", professionalCategoryFromEvidence(all), reference.sourceId);
        const services = professionalServicesFromEvidence(all);
        if (services.length) add("identity", "identity.products-services",
          services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", "), reference.sourceId);
      }
      if (kind === "hotel") {
        add("identity", "identity.subsector", hotelCategoryFromEvidence(all), reference.sourceId);
      }
      if (kind === "cleaning") add("identity", "identity.subsector", "Cleaning", reference.sourceId);
      if (kind === "education") {
        add("identity", "identity.subsector", educationCategoryFromEvidence(all), reference.sourceId);
        const courses = educationServicesFromEvidence(all);
        if (courses.length) add("identity", "identity.products-services",
          courses.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", "), reference.sourceId);
      }
      if (kind === "salon") {
        const salonCategory = salonCategoryFromEvidence(all);
        add("identity", "identity.subsector",
          salonCategory === "Hair & beauty salon" ? "Hair & beauty"
            : salonCategory === "Aesthetic clinic" ? "Aesthetics" : salonCategory, reference.sourceId);
      }
    }
    // Geography: structured/evidence location, then explicit place quotes.
    const textLocation = extractLocation(all);
    const cleanLocation = (value: string | undefined): string | undefined => {
      if (!value) return undefined;
      if (value.includes("multiple locations")) return value;
      // Footer/contact/JSON-LD street address ("24 South Street,
      // Valletta") is location evidence; store its locality.
      const addressLocalities = addressLocalitiesFromEvidence(value);
      if (addressLocalities.length && /\b(?:triq|street|road|avenue|lane|drive|square)\b/i.test(value)) {
        return formatAddressLocalities(addressLocalities.slice(0, 2));
      }
      const segments = [...new Map(value.split(",").map((part) => part.trim()).filter(Boolean)
        .filter((part) => !isNavActionItem(part))
        .map((part) => [part.toLowerCase(), part] as const)).values()];
      return segments.length ? segments.join(", ") : undefined;
    };
    // Address-evidence locality beats a structured passing locality
    // ("Gozo" structured vs salon addresses in Sliema/St Julian's);
    // a structured street address still wins over text mentions.
    const structuredLocation = cleanLocation(extraction?.location) ?? cleanLocation(evidence.location);
    const structuredIsAddress = structuredLocation !== undefined
      && /\b(?:triq|street|road|avenue)\b/i.test(structuredLocation);
    add("identity", "identity.geography",
      textLocation?.includes("multiple locations") ? textLocation
        : textLocation && structuredLocation && !structuredIsAddress
          && textLocation.toLowerCase() !== structuredLocation.toLowerCase()
          && addressLocalitiesFromEvidence(all).length > 0 ? textLocation
          : structuredLocation ?? textLocation, reference.sourceId);
    // Offers: structured/evidence offers first, then priced/discount quotes.
    // Every offer carries currency (for prices), source channel, observed
    // date and a clean URL — a price without channel+date is not quotable.
    const offers = uniqueText([
      ...(extraction?.offers ?? [])
        // Listing isolation (gaps3): a €450,000 penthouse listing is
        // never a Suggested offer price. OLD PATH DISABLED: typed
        // extraction offers flowed into identity.offers unfiltered.
        .filter((offer) => offer.amount < 20000
          && !/\b(?:penthouse|apartment|villa|maisonette|listing|for sale|bedroom)\b/i.test(`${offer.name ?? ""} ${offer.url ?? ""}`))
        .filter((offer) => !offer.name || (!isNavActionItem(stripOfferNamePrefix(offer.name))
          && !isJunkOfferItem(stripOfferNamePrefix(offer.name), all)))
        .map((offer) => formatOffer(
        (offer.name && !/^(?:bags?|products?|items?|collections?)$/i.test(stripOfferNamePrefix(offer.name))
          ? stripOfferNamePrefix(offer.name) || undefined : undefined)
          ?? namedProductBeforePrice(sentences.find((x) => x.includes(String(offer.amount))) ?? "")
          ?? namedProducts.map(stripOfferNamePrefix).find((name) => name && !/collection/i.test(name)),
        offer.amount, offer.currency, offer.channel, offer.observedAt, offer.url ?? reference.url)),
      ...evidence.offers.map((offer) => cleanUrlsInText(offer)),
      ...textOffers(sentences, reference),
    ]).filter((offer) => !/\(\s*0\s*\)/.test(offer) && !/^\s*(?:niet|geen)\b/i.test(offer)
      && !isScraperJunkItem(offer.split(/\s*[—–-]\s*/)[0] ?? offer)
      && !isNavActionItem(offer.split(/\s*[—–-]\s*/)[0] ?? offer)
      && !isJunkOfferItem(offer.split(/\s*[—–-]\s*/)[0] ?? offer, all)).slice(0, 4);
    if (offers.length) add("identity", "identity.offers", offers.join("; "), reference.sourceId);
    // Terminology: materials/techniques/product terms present in source.
    const terms = uniqueText([
      ...presentPhrases(all, ["handmade", "hand-stitched", "full-grain leather", "vegetable-tanned leather", "leather", "hand-blown", "glassblowing", "lampwork"]),
      ...presentPhrases(all, TERMINOLOGY_PHRASES),
      ...categories,
      ...productTerms,
    ]).slice(0, 12);
    if (terms.length >= 2 && terms.join(", ").toLowerCase() !== concreteProducts.join(", ").toLowerCase()) {
      add("content-strategy", "content.terminology", terms.join(", "), reference.sourceId);
    }
    // Signature phrases: quoted natural language only. AST/JSON/code leaks
    // ("type", "root", "children", className, selectors) are rejected.
    const quoted = [...new Set([...all.matchAll(/[“"]([^“”"]{4,80})[”"]/g)].map((m) => stripOfferNamePrefix(m[1]!.trim())))]
      .filter(isSignaturePhrase).slice(0, 4);
    if (quoted.length) add("voice", "voice.vocabulary", quoted.join("; "), reference.sourceId);
    else {
      const slogan = sentences.find((x) => x.split(" ").length <= 9 && x.length >= 12
        && /\b(?:crafted|designed|made|built|drink|taste|wear|carry)\b/i.test(x)
        && !/\b(?:shop|buy|delivery|return|sign up|free|off)\b/i.test(x));
      if (slogan && isSignaturePhrase(slogan.replace(/[.!]+$/, ""))) add("voice", "voice.vocabulary", slogan.replace(/[.!]+$/, ""), reference.sourceId);
      else {
        const differentiatorPhrase = all.match(/\b(?:Handcrafted|Handmade|Hand-stitched|Designed|Made) in (?:the )?(?:UK|England|Malta|Italy|London)\b/)?.[0];
        if (differentiatorPhrase) add("voice", "voice.vocabulary", differentiatorPhrase, reference.sourceId);
      }
    }
    // Language: page-language metadata, explicit language terms, or the
    // language the quoted text itself is written in.
    add("identity", "identity.language",
      languageValue(extraction?.language ?? evidence.language, all), reference.sourceId);
    // Pains / motivations from review-like sentences (verbatim quotes).
    const painQuote = kind === "fitness"
      ? pick(/\b(?:consistency|motivation|staying on track|no time|busy schedule|plateau|injury|back pain)\b/i)
      : pick(/\b(?:too spicy|fragile|break|difficult|hard to choose|expensive|slow|queue|bland|worried|afraid|problem|complaint|scratches?|stains?|which size|size guide|care for|fits? (?:a )?(?:laptop|tablet)|too heavy|strap (?:hurts|digs))\b/i);
    if (painQuote) {
      const inferredPain = kind === "fitness" ? (/no time|busy/i.test(painQuote) ? "Finding time to train consistently" : "Staying consistent and motivated between sessions")
        : /size|fits?/i.test(painQuote) ? "Choosing the right size and fit"
        : /care|scratch|stain/i.test(painQuote) ? "Caring for the material and avoiding marks"
        : /spicy/i.test(painQuote) ? "Dishes can be too spicy, even when milder is requested"
        : /fragile|break/i.test(painQuote) ? "Fragile pieces need careful handling"
        : undefined;
      const menuDescription = /\b(?:served with|cooked in|garnished|ingredients?|sauce|rice|curry dish)\b/i.test(painQuote)
        && !/\b(?:too spicy|complaint|disappointed|problem|worried)\b/i.test(painQuote);
      if (!menuDescription) {
        if (inferredPain) addInferred("audience", "audience.pains", inferredPain, painQuote, reference.sourceId);
        else if (!isReviewOrCollabText(painQuote)) add("audience", "audience.pains", painQuote, reference.sourceId);
      }
    }
    // Competitors: named in an explicit comparison/list only. A generic
    // "unlike mass-produced bags" is differentiation, not a competitor.
    const competitorSentence = sentences.find((x) => /\b(?:competitors?|alternatives?|rival brands?|compared (?:with|to)|unlike|versus|vs\.?)\b/i.test(x)
      && parseCompetitorNames(x).length > 0);
    if (competitorSentence) {
      add("content-strategy", "content.competitors-watchlist", parseCompetitorNames(competitorSentence).join(", "), reference.sourceId);
    }
    // Unknown kind: no sector template objective without shop evidence.
    if ((kind !== "unknown" && (offers.length || kind === "clinic" || kind === "realestate" || kind === "salon" || kind === "fitness" || kind === "hotel" || kind === "cleaning" || kind === "education" || kind === "professional" || kind === "automotive" || kind === "cycling" || kind === "dive" || kind === "attraction" || kind === "jewellery" || kind === "boattour" || kind === "winery" || kind === "veterinary") && /\b(?:shop|collections?|book|order|menu|appointments?|properties|listings?|courses?|enrol\w*|enquir\w*|contact|audit|tax|advisory|test drives?|showroom|repairs?|tickets?|visit|GBP|EUR|£|€)\b/i.test(all)
      || (kind === "unknown" && offers.length > 0 && /\b(?:shop online|online store|add to cart|checkout|collections?)\b/i.test(all)))) {
      const repeatEvidence = /\b(?:repeat|returning|loyalty|members?|subscri(?:be|ption))\b/i.test(all);
      const objectiveQuote = sentences.find((x) => /\b(?:shop|collections?|book|order online|online store|reserve|courses?|enrol\w*|lessons?)\b/i.test(x)) ?? offers[0] ?? title;
      // Restaurant evidence beats a handmade/craft classification: a
      // restaurant objective is tables, never "sell products online".
      const restaurant = kind !== "attraction" && kind !== "salon" && kind !== "fitness" && kind !== "hotel" && kind !== "cleaning" && kind !== "education" && kind !== "professional" && kind !== "automotive" && kind !== "cycling" && kind !== "dive" && (kind === "hospitality"
        || (/\b(?:restaurants?|caf[eé]s?|bakery|bakeries|bistros?|dining room|cuisine|takeaway|book a table)\b/i.test(all)
          && kind !== "fashion" && kind !== "craft"));
      addInferred("goals", "goals.objectives",
        kind === "dive" ? DIVE_OBJECTIVE
          : kind === "automotive" ? AUTOMOTIVE_OBJECTIVE
          : kind === "cycling" ? CYCLING_OBJECTIVE
          : kind === "professional" ? PROFESSIONAL_OBJECTIVE
          : kind === "education" ? EDUCATION_OBJECTIVE
          : kind === "cleaning" ? CLEANING_OBJECTIVE
          : kind === "hotel" ? HOTEL_OBJECTIVE
          : kind === "fitness" ? FITNESS_OBJECTIVE
          : kind === "salon" ? "Book appointments"
          : restaurant
          ? `Fill tables${repeatEvidence ? " and grow repeat local customers" : ""}`
          : kind === "jewellery" ? "Book a consultation or boutique visit" : kind === "boattour" ? "Book tickets for the boat trip" : kind === "winery" ? "Grow online wine orders and wine-club sign-ups" : kind === "veterinary" ? "Book pet appointments by phone" : kind === "attraction" ? "Grow visits and ticket bookings"
          : kind === "clinic" ? "Fill appointments and help patients choose care with confidence"
          : kind === "realestate" ? "Generate buyer, seller, landlord and tenant enquiries"
          : `Sell products online${repeatEvidence ? " and grow repeat customers" : ""}`,
        objectiveQuote, reference.sourceId);
    }
    // Differentiation first: the craft/heritage sentence must not be consumed
    // as audience motivation. Title-evidenced craft counts too.
    const differentiationSentence = sentences.find((s) =>
      /\b(?:only|first|original|leading|unique|each (?:one|piece)|no two|handcrafted|handmade|hand-stitched|hand-blown|family[- ]run|heritage|since (?:18|19|20)\d{2}|founded|established|(?:made|designed|blown) in (?:the uk|england|malta|italy|london|valletta)|full-grain|vegetable-tanned|crafted to last|made to last)\b/i.test(s)
      && !usedSentences.has(s.toLowerCase()) && !/^(?:shop|buy|discover|explore)\b/i.test(s)
      && !isReviewOrCollabText(s) && !/\b\d{1,2}%\s?off\b|sign up|dust bag|refund/i.test(s));
    if (differentiationSentence) usedSentences.add(differentiationSentence.toLowerCase());
    const differentiation = differentiationSentence
      ?? (() => {
        const facts = evidencedFacts(title);
        const phrases = [facts.craftPlace, facts.since, facts.heritage !== "heritage" ? facts.heritage : undefined].filter(Boolean);
        return phrases.length ? phrases.join(", ") : undefined;
      })();
    if (differentiation && !isReviewOrCollabText(differentiation) && !/^(?:shop|buy|discover|explore)\b/i.test(differentiation)) {
      add("positioning", "positioning.differentiation", stripOfferNamePrefix(differentiation), reference.sourceId);
    }
    add("audience", "audience.motivations", pick(/\b(?:customers? (?:love|say|choose|praise)|reviews? praise|known for|famous for|best[- ]selling|versatile|quality|unique|authentic|durable|made to last)\b/i), reference.sourceId);
    add("positioning", "positioning.market-position", pick(/\b(?:premium|affordable|budget|luxury|mid[- ]range|value for money|investment piece)\b/i), reference.sourceId);
    // Visual direction: the source sentence itself, not an invented brief.
    const domainToken = (() => { try { return new URL(reference.url).hostname.toLowerCase().replace(/^www\./, "").split(".")[0]; } catch { return undefined; } })();
    const visualCandidate = sentences.find((x) => /\b(?:colours?|colors?|light|close[- ]up|process|workshop|furnace|plating|interior|booths?|prints?|glassblowing)\b/i.test(x)
      && !/\b(?:since (?:18|19|20)\d{2}|founded|established|family[- ]run|leading|award)\b/i.test(x)
      && !crossBrandName(x, cleanBrandTitle(title), domainToken) && !unevidencedContamination(x, all)
      && !usedSentences.has(x.toLowerCase()) && !isReviewOrCollabText(x));
    const visualQuote = visualCandidate && /\b(?:close[- ]up|process|workshop|furnace|interior|booths?|glassblowing|photograph|imagery)\b/i.test(visualCandidate)
      ? visualCandidate : undefined;
    if (visualQuote) { usedSentences.add(visualQuote.toLowerCase()); add("content-strategy", "content.visual-direction", visualQuote, reference.sourceId); }
    else if (kind === "professional") {
      const quote = sentences.find((x) => /\b(?:audit|tax|advisory|accounting|legal|firm|businesses)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Expert team at work, clear explainers and professional office scenes in natural light",
        quote, reference.sourceId);
    }
    else if (kind === "education") {
      const quote = sentences.find((x) => /\b(?:school|courses?|students?|learners?|teachers?)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Students and teachers in class, campus and student-life moments in natural light",
        quote, reference.sourceId);
    }
    else if (kind === "dive") {
      const quote = sentences.find((x) => /\b(?:dive|diving|scuba|PADI|underwater)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Divers underwater, wreck and reef scenes, instructors and boats in natural light",
        quote, reference.sourceId);
    }
    else if (kind === "hotel") {
      const quote = sentences.find((x) => /\b(?:hotel|suites?|rooms?|guests?|stay)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Suites and rooms in natural light, guest arrival moments and local scenes",
        quote, reference.sourceId);
    }
    else if (kind === "fitness") {
      const quote = sentences.find((x) => /\b(?:training|pilates|boxing|coach(?:ing)?|sessions?)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Training sessions in progress, coach guidance and member progress in natural light",
        quote, reference.sourceId);
    }
    else if (kind === "salon") {
      const quote = sentences.find((x) => /\b(?:salon|hair|beauty|facial|blowdry|treatments?)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Salon interior, hair and beauty treatments in progress and finished results in natural light",
        quote, reference.sourceId);
    }
    else if (kind === "cleaning") {
      const quote = sentences.find((x) => /\bclean/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Before and after cleaning results, team at work and spotless finished spaces in natural light",
        quote, reference.sourceId);
    }
    else if (kind === "automotive" || kind === "cycling" || kind === "clinic" || kind === "realestate") {
      const quote = sentences.find((x) => kind === "clinic"
        ? /\b(?:hospital|clinic|healthcare|patients?|treatments?)\b/i.test(x)
        : /\b(?:properties|property|lettings?|sales)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        kind === "clinic" ? "Calm clinic spaces, care teams at work and clear treatment explainers"
          : "Bright property walkthroughs, neighbourhood scenes and detail close-ups",
        quote, reference.sourceId);
    }
    else if (kind === "attraction") {
      const quote = sentences.find((x) => /\b(?:aquarium|zoo|museum|animals?|exhibits?|visitors?)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Animals and exhibits up close, visitor moments and bright natural light", quote, reference.sourceId);
    }
    else if (kind === "hospitality") {
      const quote = sentences.find((x) => /\b(?:bakery|bistro|restaurant|menu|interior|guests?)\b/i.test(x)
        && !crossBrandName(x, cleanBrandTitle(title), domainToken)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        !hasRestaurantEvidence(all) && /\bbaker(?:y|ies)\b/i.test(all) && /\bbistros?\b/i.test(all)
          ? "Warm bakery and bistro interior, fresh bakes and plated dishes in natural light"
          : "Warm dining interior, plated dishes and menu close-ups in natural light",
        quote, reference.sourceId);
    }
    else if (/\b(?:handcrafted|handmade|hand-stitched|full-grain|glassblowing|lampwork)\b/i.test(all)) {
      const quote = sentences.find((x) => /\b(?:handcrafted|handmade|hand-stitched|full-grain|glassblowing|lampwork)\b/i.test(x)) ?? title;
      addInferred("content-strategy", "content.visual-direction",
        "Close-ups of materials and maker process, finished pieces in real use", quote, reference.sourceId);
    }
    // Audience hint: a people segment only. About/hero blurbs and, for
    // food brands, gift/home mentions never become the audience.
    const audiencePattern = kind === "professional"
      ? /\b(?:for (?:businesses|finance leaders|companies|clients?)|(?:businesses|finance leaders|companies|clients?) (?:looking|seeking|who|choose|love|enjoy|need))\b/i
      : kind === "education"
      ? /\b(?:for (?:students?|learners?)|(?:students?|learners?) (?:looking|seeking|who|choose|love|enjoy|study|learn))\b/i
      : kind === "cleaning"
      ? /\b(?:for (?:homeowners?|households?|businesses|landlords?|hosts?)|(?:homeowners?|households?|businesses|hosts?) (?:looking|seeking|who|choose|love|enjoy))\b/i
      : kind === "dive"
      ? /\b(?:for (?:divers?|beginners?|visitors?)|(?:divers?|beginners?) (?:looking|seeking|who|choose|love|enjoy|dive))\b/i
      : kind === "hotel"
      ? /\b(?:for (?:guests?|travellers?|travelers?|couples?|visitors?)|(?:guests?|travellers?|travelers?|couples?) (?:looking|seeking|who|choose|love|enjoy|stay))\b/i
      : kind === "fitness"
      ? /\b(?:for (?:clients?|members?)|(?:clients?|members?) (?:looking|seeking|who|choose|love|enjoy|train))\b/i
      : kind === "salon"
      ? /\b(?:for (?:clients?|guests?)|(?:clients?|guests?) (?:looking|seeking|who|choose|love|enjoy))\b/i
      : kind === "attraction"
      ? /\b(?:for (?:visitors?|families|tourists?)|(?:visitors?|families|tourists?) (?:looking|seeking|who|choose|love|enjoy|visit))\b/i
      : kind === "hospitality"
      ? /\b(?:for (?:diners?|guests?|families|locals|visitors?|tourists?)|(?:diners?|guests?|families|locals|visitors?|tourists?) (?:looking|seeking|who|choose|love|enjoy))\b/i
      : /\b(?:for (?:gift|home|families|visitors|tourists|locals|businesses|weddings|women|men)|gift buyers|homeware shoppers|collectors)\b/i;
    const audienceHint = sentences.find((sentence) => audiencePattern.test(sentence)
      && isValidAudienceValue(sentence) && !usedSentences.has(sentence.toLowerCase()));
    if (audienceHint) {
      usedSentences.add(audienceHint.toLowerCase());
      add("audience", "audience.primary", audienceHint, reference.sourceId);
    } else if (["jewellery", "boattour", "winery", "veterinary"].includes(kind)) {
      // Primary-business audience suggestion; cleanup marks it medium,
      // owner confirms — never presented as evidenced fact.
      addInferred("audience", "audience.primary", deriveWebsiteAudience(title, all), title, reference.sourceId);
    }
    // Claims to avoid: evidenced superlative/craft/since claims needing owner
    // proof, as concise phrases — never a review line or the SEO title.
    const claimSentences = sentences.filter((s) => !isReviewOrCollabText(s)
      && !/^(?:shop|buy|discover|explore)\b/i.test(s));
    const claimPhrases = boundaryClaimPhrases(`${title} ${claimSentences.join(" ")}`);
    if (claimPhrases.length) {
      add("boundaries", "boundaries.claims-to-avoid", `Verify before repeating: ${claimPhrases.join("; ")}`, reference.sourceId);
    }
  }
  return proposals;
}

function wordBoundary(value: string, max: number): string { if (value.length<=max) return value; const cut=value.slice(0,max); const i=cut.lastIndexOf(' '); return (i>max*0.6?cut.slice(0,i):cut).replace(/[\s,;:.]+$/,''); }
const FASHION_PHRASES = [
  "satchels", "satchel", "handbags", "handbag", "leather bags", "leather bag",
  "tote bags", "crossbody bags", "crossbody", "clutch bags", "clutches",
  "leather goods", "womenswear", "menswear", "dresses", "resort wear",
  "ready-to-wear", "garments", "clothing collections", "fashion collections",
];
const CRAFT_PHRASES = [
  "hand-blown glass", "blown glass", "handmade glassware", "glassware",
  "glass vases", "glassblowing", "handmade", "lampwork", "pottery", "ceramics",
];
const SALON_PHRASES = [
  "hair styling", "hair colour", "hair color", "blowdry", "blow-dry", "facials", "facial treatment",
  "manicure", "pedicure", "waxing", "aesthetic treatments", "beauty treatments", "nail treatments",
];
const PRODUCT_PHRASES = [
  ...SALON_PHRASES,
  ...FASHION_PHRASES, ...CRAFT_PHRASES,
  "glassware sets", "candleholders", "lanterns", "tumblers", "vases", "jewellery", "lighting",
  "biryani", "nihari", "karahi", "halwa puri", "naan", "thali", "dal tadka", "curries", "grills",
  "traditional maltese dishes", "maltese dishes", "ftira", "rabbit",
  "seasonal menu", "restaurant menu", "dining experiences",
  "afternoon tea", "sunday roast", "bistro menus", "bistro menu",
  "patisserie", "viennoiserie", "croissants", "sourdough", "brunch",
  "outdoor clothing", "jackets", "fleece", "packs", "gear",
  "car rental", "vehicle rental", "online booking", "vehicle fleet",
  "motorcycle maintenance", "motorcycle ownership", "riding advice",
  "product planning", "issue tracking", "software delivery", "programming language",
  "developer tooling", "documentation", "database system", "open source", "software teams",
  "local news", "community stories",
  "leather wallets", "purses", "belts", "scarves", "shoes", "footwear",
  "healthcare", "medical care", "dental care", "physiotherapy", "health screening", "treatments", "patient care",
  "residential cleaning", "commercial cleaning", "deep cleaning", "move-in cleaning", "move-out cleaning", "airbnb cleaning", "regular cleaning",
  "residential sales", "lettings", "commercial property", "property management", "properties for sale", "properties to let",
  "apartments", "penthouses", "villas", "maisonettes", "townhouses",
];
const TERMINOLOGY_PHRASES = [
  "full-grain leather", "vegetable-tanned leather", "bridle leather", "leather",
  "hand-stitched", "handmade", "hand-blown", "blown glass", "glassblowing",
  "lampwork", "fusion techniques", "bubble range", "riviera tumblers",
  "maltese tile prints", "tile prints", "heritage prints", "prints",
  "biryani", "nihari", "karahi", "halwa puri", "naan", "thali", "dal tadka", "tandoor",
  "traditional maltese dishes", "ftira", "rabbit",
  ...SALON_PHRASES, ...FASHION_PHRASES, ...CRAFT_PHRASES,
];

function presentPhrases(text: string, phrases: readonly string[]): string[] {
  const lower = text.toLowerCase();
  const present = phrases
    .map((phrase) => ({ phrase, index: lower.indexOf(phrase) }))
    .filter((hit) => hit.index >= 0)
    // Prefer the longer form ("satchels" over "satchel") when both occur.
    .filter((hit) => !phrases.some((other) => other.length > hit.phrase.length
      && other.includes(hit.phrase) && lower.includes(other)));
  return present
    // Drop a phrase contained in an earlier longer hit ("satchel" in "satchels").
    .sort((a, b) => a.index - b.index || b.phrase.length - a.phrase.length)
    .filter((hit, index, hits) => !hits.slice(0, index).some((earlier) =>
      earlier.phrase.includes(hit.phrase) || hit.phrase.includes(earlier.phrase)))
    .map((hit) => hit.phrase);
}

function uniqueText(values: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const text = value?.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const key = text.toLowerCase().replace(/s$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function titleCase(value: string): string {
  return value.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

/** AST/JSON/code fragments must never become Brand DNA field values. */
export function isCodeLikeText(value: string): boolean {
  const text = value.trim();
  if (/[{}[\]<>]|=>|::|;\s*(?:type|root|children|props|className)\s*:/.test(text)) return true;
  if (/["'](?:type|root|children|props|className|key|ref|href|src)["']\s*:/.test(text)) return true;
  if (/\b(?:className|__next|__NEXT_DATA__|function|const|var|return|undefined|null|true|false)\b/.test(text)
    && /\b(?:type|root|children|props|div|span|className)\b/.test(text)) return true;
  if (/^(?:type|root|children|props|div|span|p|a|img|ul|li|section|main|header|footer)$/i.test(text)) return true;
  if (/^[a-z]+(?:[A-Z][a-z]+)+$/.test(text) || /^[a-z_]+(?:_[a-z]+)+$/.test(text) || text.includes("__")) return true;
  if (/^(?:https?:\/\/|www\.)/i.test(text) || /\.(?:com|net|org|io|co|mt|uk)\b/i.test(text) && !/\s/.test(text)) return true;
  return false;
}

const AST_WORDS = new Set([
  "type", "root", "children", "props", "key", "ref", "div", "span", "class",
  "classname", "href", "src", "alt", "id", "name", "value", "data", "node",
  "element", "component", "function", "return", "true", "false", "null",
  "undefined", "home", "menu", "contact", "about", "shop", "cart", "search",
]);

export function isSignaturePhrase(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 4 || text.length > 80 || isCodeLikeText(text)) return false;
  // Menu/nav headings ("A LA CARTE", "SIGNATURE ITEMS") are not voice.
  if (isMenuNavHeading(text)) return false;
  // A shop CTA / review line is not a signature phrase.
  if (/^(?:shop|buy|discover|explore|welcome to|official (?:site|store)|explore areas|ladies only|gentlemen only)\b/i.test(text)
    || /\b(?:most[- ]stylish|entrepreneur of the year|award winner \d{4})\b/i.test(text)
    || /\bverified\s+(?:buyer|review|purchase)\b/i.test(text) || isReviewOrCollabText(text)) return false;
  if (/https?:|www\.|@|\/|\.(?:com|net|org|io|co|mt|uk)\b/i.test(text)) return false;
  const words = text.split(" ");
  if (words.length > 10) return false;
  if (words.every((word) => AST_WORDS.has(word.toLowerCase().replace(/[^a-z]/gi, "")))) return false;
  if (words.some((word) => /^[a-z]+(?:[A-Z][a-z]+)+$/.test(word) || /^[a-z]+(?:_[a-z]+)+$/.test(word)
    || /^[a-z]+(?:-[a-z]+){2,}$/.test(word))) return false;
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  return letters >= 4 && letters / text.length >= 0.6;
}

interface EvidenceLines { products: string[]; categories: string[]; headings: string[]; location?: string; language?: string; offers: string[] }

/** Parse the reader's structured evidence lines back out of the excerpt. */
function parseEvidenceLines(raw: string): EvidenceLines {
  const grab = (label: string): string | undefined =>
    raw.match(new RegExp(`${label}:\\s*([^]*?)(?=\\s+(?:Products|Categories|Location|Language|Offer):|$)`, "i"))?.[1]?.trim();
  const list = (value: string | undefined, separator: RegExp): string[] =>
    value ? value.split(separator).map((item) => item.trim().replace(/[.;]+$/, "")).filter(Boolean).slice(0, 20) : [];
  const offers = [...raw.matchAll(/Offer:\s*([^]*?\))\./gi)]
    .map((match) => match[1]!.trim()).filter(Boolean).slice(0, 6);
  const locationText = grab("Location")?.split(/(?<=[.!?])\s/)[0]?.replace(/[.;]+$/, "");
  const location = locationText ? wordBoundary(locationText, 120) : undefined;
  const language = grab("Language")?.match(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*/i)?.[0];
  return {
    products: list(grab("Products"), /;/),
    categories: list(grab("Categories"), /,/),
    headings: list(grab("Headings"), /;/),
    ...(location ? { location } : {}),
    ...(language ? { language } : {}),
    offers,
  };
}

const MALTA_LOCALITIES = [
  "Mdina", "Valletta", "Birkirkara", "Sliema", "St Julian's", "Mellieha", "Marsaxlokk",
  "Rabat", "Mosta", "Qormi", "Paola", "Fgura", "Zabbar", "Attard", "Balzan", "Lija",
"Naxxar", "Swieqi", "Pembroke", "Bugibba", "Qawra", "Gozo", "San Gwann", "San Ġwann", "Burmarrad", "Zejtun", "Żejtun", "Mellieħa", "Żabbar", "Marsaskala", "Saint Julian's", "St. Julian's", "San Giljan",
  "Ta' Qali", "Birkirkara", "Santa Venera", "Hamrun", "Ħamrun", "Gzira", "Msida", "Zebbug", "Victoria",
];

function extractLocation(text: string): string | undefined {
  // Multi-office service area beats one branch address (Perry).
  if (/\bMalta\s+and\s+Gozo\b/i.test(text) && /\b(?:offices?|branches|across|throughout)\b/i.test(text)) return "Malta and Gozo";
  if (/\bMalta\b/.test(text) && /\b(?:\d+\s+offices?|offices across|branches across|multiple (?:offices|branches|locations))\b/i.test(text)) {
    const places = [...new Set(MALTA_LOCALITIES.filter((place) =>
      new RegExp(`\\b${escapeRegExp(place)}\\b`, "i").test(text)))].slice(0, 4);
    return places.length >= 2 ? `Malta (multiple locations: ${places.join(", ")})` : "Malta (multiple locations: offices across Malta)";
  }
  // Street-address localities first (Sliema/St Julian's salon addresses
  // beat "clients travel from Gozo" passing mentions).
  const addressLocalities = addressLocalitiesFromEvidence(text);
  if (addressLocalities.length >= 2) {
    // Two evidenced addresses = two sites, honest multiple-locations
    // geography (Elena Sliema + St Julian's), not multi-city guess.
    return `Malta (multiple locations: ${addressLocalities.slice(0, 4).join(", ")})`;
  }
  if (addressLocalities.length >= 1) return formatAddressLocalities(addressLocalities);
  // Score localities by address context; a listing page mentioning Valletta
  // in passing must not beat the street address in San Gwann, and a brand
  // with sites in 3+ localities is multi-site, not single-site.
  // Wrong-location guard: another named country with no Malta evidence
  // means Malta locality names (Rabat, Victoria…) are not Malta here.
  const maltaEvidence = /\b(?:Malta|Gozo)\b|\.mt\b/i.test(text);
  const otherCountry = /\b(?:Netherlands|Nederland|Morocco|Maroc|Belgium|United Kingdom|England|Scotland|Wales|India|Italy|France|Spain|Germany|Ireland|Australia|United States)\b/i.test(text);
  const ambiguous = new Set(["Victoria", "Rabat", "Paola", "Mosta"]);
  // Diacritic-insensitive scoring: Gżira counts as Gzira (Ta' Kris).
  const folded = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const scored = (otherCountry && !maltaEvidence ? [] : [...new Set(MALTA_LOCALITIES)]
    .filter((place) => maltaEvidence || !ambiguous.has(place))).map((place) => {
    let score = 0;
    const foldedPlace = place.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (const m of folded.matchAll(new RegExp(`\\b${escapeRegExp(foldedPlace)}\\b`, "gi"))) {
      const ctx = folded.slice(Math.max(0, (m.index ?? 0) - 45), (m.index ?? 0) + place.length + 45);
      // Closed old site never wins (Ta' Kris Sliema closed → Gzira).
      if (/\bclosed\b/i.test(ctx)) { score -= 6; continue; }
      if (/\b(?:now open|visit us|find us|new location)\b/i.test(ctx)) score += 5;
      score += 1;
      if (/\b(?:triq|street|road|avenue|address|visit us)\b/i.test(ctx)) score += 5;
      else if (/\b(?:located|situated|based|clinic|hospital|restaurant|salon|shop|store|outlet|branch)\b/i.test(ctx)) score += 3;
      if (/\b(?:Malta|MT)\b/.test(ctx)) score += 2;
      if (/\b(?:delivery|deliver to|areas? served|near|close to|travel from|clients? from|visiting from|ferry)\b/i.test(ctx)) score -= 4;
    }
    return { place, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  const strong = scored.filter((x) => x.score >= 3);
  // Dominant locality (George: St Julian's everywhere, Valletta passing)
  // is single-site; only balanced multi-site evidence is multiple.
  if (strong.length >= 3 && !(scored[0] && scored[1] && scored[0].score >= scored[1].score * 2)) {
    return `Malta (multiple locations: ${strong.slice(0, 4).map((x) => x.place).join(", ")})`;
  }
  if (scored[0] && scored[0].score >= 3) {
    const place = /^(?:saint julian's|st\. julian's|san giljan)$/i.test(scored[0].place) ? "St Julian's" : scored[0].place;
    return place === "Gozo" ? "Gozo, Malta" : `${place}, Malta`;
  }
  const explicit = text.match(/\b(?:based|located|situated|studio|workshop|atelier|flagship|shop|store|made|handmade|designed)\s+in\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+){0,2}(?:,\s*[A-Z][a-z]+(?:\s[A-Z][a-z]+)?)?)/);
  if (explicit?.[1] && !/^(?:our|the|a|an)\b/i.test(explicit[1])) return explicit[1].trim();
  const cityCountry = text.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s*(?:Malta|Gozo|England|Scotland|Wales|United Kingdom|UK|India|Italy|France|Spain|Germany|Ireland|Netherlands|Nederland|Morocco|Belgium))\b/);
  if (cityCountry?.[1]) return cityCountry[1];
  // Multi-office service area (Perry: Malta and Gozo, 8 offices) is
  // honest geography, never one guessed branch or missing location.
  if (/\bMalta\s+and\s+Gozo\b/i.test(text) && /\b(?:offices?|branches|across|throughout)\b/i.test(text)) return "Malta and Gozo";
  if (/\bMalta\b/.test(text) && /\b(?:\d+\s+offices?|offices across|branches across|multiple (?:offices|branches|locations))\b/i.test(text)) {
    const places = scored.filter((x) => x.score >= 2).slice(0, 4).map((x) => x.place);
    return places.length >= 2 ? `Malta (multiple locations: ${places.join(", ")})` : "Malta (multiple locations: offices across Malta)";
  }
  if (/\bMalta\b/.test(text)) return "Malta";
  if (/\bmade in England\b/i.test(text)) return "England";
  return undefined;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", mt: "Maltese", hi: "Hindi", ur: "Urdu", ar: "Arabic",
  it: "Italian", fr: "French", de: "German", es: "Spanish",
};

function languageValue(code: string | undefined, text: string): string | undefined {
  const explicit = text.match(/\b(hinglish|hindi|urdu|maltese|arabic)\b/i)?.[1];
  if (explicit && !/^maltese$/i.test(explicit)) {
    return `English with ${titleCase(explicit.toLowerCase())} terms kept as customers use them`;
  }
  if (code) {
    const [base = "", region] = code.toLowerCase().split("-");
    const name = LANGUAGE_NAMES[base];
    if (name) {
      if (region === "gb" || region === "uk") return `${name} (UK)`;
      if (region === "mt") return `${name} (Malta)`;
      if (region === "us") return /\b(?:Malta|Gozo|Birkirkara|Sliema|Valletta|Burmarrad|Mellieha|San Gwann)\b|\.mt\b/i.test(text) ? `${name} (Malta)` : `${name} (US)`;
      return name;
    }
  }
  const english = /\b(?:the|and|for|with|our|your|from|made|shop)\b/gi;
  if ((text.match(english) ?? []).length >= 4) {
    return /\bMalta\b/.test(text) ? "English (Malta)" : "English";
  }
  return undefined;
}

function sourceChannel(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (host.includes("instagram.")) return "instagram";
    if (host.includes("facebook.")) return "facebook";
    if (host.includes("bolt.")) return "bolt";
    if (host.includes("wolt.")) return "wolt";
    return "website";
  } catch {
    return "website";
  }
}

function formatOffer(
  name: string | undefined,
  amount: number,
  currency: string,
  channel: string,
  observedAt: string,
  url: string,
): string {
  void url; // source URL lives in evidenceQuote/sourceIds, not field copy
  /* OLD PATH DISABLED 2026-12-21 (permanent regression): deep format
     "(source channel: website; observed date; url)" was unrecognised
     by wiring/residual. One canonical format everywhere now; parsers
     still accept the deep form for already-stored values. */
  return `${name ? `${name} — ` : ""}${currency.toUpperCase()} ${amount.toFixed(2)} ${formatPriceProvenance(channel, observedAt)}`;
}

const CURRENCY_BY_SYMBOL: Record<string, string> = { "€": "EUR", "£": "GBP", "$": "USD", "₹": "INR" };

function textOffers(
  sentences: readonly string[],
  reference: PublicBrandReference & { sourceId: string },
): string[] {
  const channel = sourceChannel(reference.url);
  const date = reference.retrievedAt.slice(0, 10);
  const offers: string[] = [];
  for (const sentence of sentences) {
    if (/\(\s*0\s*\)/.test(sentence) || /^\s*(?:niet|geen)\b/i.test(sentence) || /\bNIET\b/.test(sentence)) continue;
    const pricedMatches = [...sentence.matchAll(/(€|£|\$|₹|EUR|GBP|USD|INR)\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s?(€|£|\$|₹|EUR|GBP|USD|INR)(?![A-Za-z])/gi)];
    if (pricedMatches.length) {
      for (const priced of pricedMatches) {
        const currencyRaw = (priced[1] ?? priced[4] ?? "").toUpperCase();
        const amount = Number((priced[2] ?? priced[3] ?? "").replace(/,/g, ""));
        const currency = CURRENCY_BY_SYMBOL[currencyRaw] ?? currencyRaw;
        if (!Number.isFinite(amount) || amount <= 0 || (amount >= 1900 && amount <= 2099 && Number.isInteger(amount)) || !/^[A-Z]{3}$/.test(currency)) continue;
        const before = sentence.slice(0, priced.index ?? 0);
        // A price preceded only by duration/from chrome ("45 MINUTES
        // from €35" with no service named) is not a named offer.
        const beforeName = stripOfferDurationTail(before.replace(/\b\d+\s*(?:minutes?|mins?|hours?|hrs?)\b/gi, " ").trim());
        if (before.trim() && !/[\p{L}]{3,}/u.test(beforeName)) continue;
        const rawName = namedProductBeforePrice(sentence)
          ?? presentPhrases(before, PRODUCT_PHRASES).filter((term) => !/^(?:bags?|collections?)$/i.test(term)).at(-1);
        const name = rawName ? stripOfferDurationTail(rawName) : undefined;
        if (name !== undefined && (!name || isJunkOfferItem(name, sentence))) continue;
        offers.push(formatOffer(name ? (name[0] === name[0]!.toUpperCase() ? name : titleCase(name)) : undefined, amount, currency, channel, date, reference.url));
      }
      continue;
    }
    const discount = sentence.match(/\b\d{1,2}%\s?off\b[^.!?]*/i);
    if (discount) {
      offers.push(`${cleanUrlsInText(stripOfferNamePrefix(sentence))} ${formatPriceProvenance(channel, date)}`);
    }
    if (offers.length >= 4) break;
  }
  return offers;
}

/** Strip tracking parameters from any URL quoted inside a field value. */
export function cleanUrlsInText(value: string): string {
  return value.replace(/https?:\/\/[^\s)"']+/gi, (url) => {
    const trailing = url.match(/[.,;:]+$/)?.[0] ?? "";
    const core = trailing ? url.slice(0, -trailing.length) : url;
    return `${canonicalizeHttpUrl(core) ?? core}${trailing}`;
  });
}

function mergeDeepProposals(base: BrandBrainProposal[], references: Array<PublicBrandReference & { sourceId: string }>, brandName?: string): BrandBrainProposal[] {
  const byField = new Map(base.map((p) => [p.fieldKey, p]));
  const values = new Map<string, string>();
  for (const p of base) values.set(p.value.trim().toLowerCase(), p.fieldKey);
  for (const deep of deepExtractionProposals(references)) {
    // An invalid deep audience (about blurb) must not displace the
    // sector-derived template audience, only to be dropped in cleanup.
    if (deep.fieldKey === "audience.primary" && !isValidAudienceValue(deep.value)) continue;
    const existing = byField.get(deep.fieldKey);
    // Quote-derived deep values replace missing, placeholder, template,
    // repetitive or junk existing values; richer model proposals are kept.
    // Junk = a baker/bakery category against restaurant evidence, an
    // all-keyword-noun offer list, an invalid audience, voice centred on
    // a junk noun, or topics carrying unevidenced sector defaults — deep
    // menu evidence must displace those, not be blocked by them.
    const evidenceText = references.flatMap((reference) => [reference.title ?? "", reference.excerpt]).join(" ");
    const salonLeakage = hasSalonEvidence(evidenceText) && existing !== undefined && (
      (["identity.category", "identity.sector", "identity.subsector"].includes(deep.fieldKey)
        && /\b(?:fashion|retail|craft|bakery|bistro|restaurant|hospitality)\b/i.test(existing.value)
        && !/\b(?:salon|spa|beauty|aesthetic)\b/i.test(existing.value))
      || (deep.fieldKey === "audience.primary" && /\b(?:shoppers?|fashion|dresses|diners?)\b/i.test(existing.value))
      || (deep.fieldKey === "positioning.value-proposition" && /\b(?:fashion|dresses|collections?|craft|dining)\b/i.test(existing.value))
      || (["content.pillars", "content.preferred-topics"].includes(deep.fieldKey)
        && /\b(?:collections?|materials|maker|gifting|dining|menus?)\b/i.test(existing.value))
      || (deep.fieldKey === "goals.objectives" && /\b(?:fill tables|sell (?:products )?online)\b/i.test(existing.value))
      || (deep.fieldKey === "voice.tone" && /\b(?:craft-led|food-led|fashion-led|centred on services)\b/i.test(existing.value))
      || (deep.fieldKey === "identity.geography" && /\bgozo\b/i.test(existing.value)
        && addressLocalitiesFromEvidence(evidenceText).some((place) => place !== "Gozo"))
    );
    const junkExisting = existing !== undefined && (salonLeakage ||
      (["identity.category", "identity.sector", "identity.subsector"].includes(deep.fieldKey)
        && /\b(?:baker|bakery|bistro)\b/i.test(existing.value) && !/\brestaurant\b/i.test(existing.value)
        && hasRestaurantEvidence(evidenceText))
      || (["identity.products-services", "identity.offers"].includes(deep.fieldKey)
        && existing.value.split(/[,;]/).map((item) => item.trim().split(/\s*[—–-]\s*/)[0] ?? item)
          .filter(Boolean).every((item) => isJunkOfferItem(item, evidenceText) || isNavActionItem(item)))
      || (deep.fieldKey === "audience.primary" && !isValidAudienceValue(existing.value))
      || (deep.fieldKey === "voice.tone" && /\bcentred on (?:baker|entertainment|pastries)\b/i.test(existing.value))
      || (["content.pillars", "content.preferred-topics"].includes(deep.fieldKey)
        && unevidencedSectorDefaults(existing.value, evidenceText).length > 0)
    );
    const repetitive = existing && base.filter((p) => p.value.trim().toLowerCase() === existing.value.trim().toLowerCase()).length > 1;
    if (!existing || repetitive || junkExisting || existing.evidence === "template" || isPlaceholderBrandValue(existing.value)) {
      if (existing) values.delete(existing.value.trim().toLowerCase());
      if (!values.has(deep.value.trim().toLowerCase())) {
        byField.set(deep.fieldKey, deep);
        values.set(deep.value.trim().toLowerCase(), deep.fieldKey);
      }
    }
  }
  return gateBootstrapProposals(cleanBrandFieldProposals([...byField.values()], {
    ...(brandName ? { brandName } : {}),
    ...(references[0]?.title ? { pageTitle: references[0].title } : {}),
    vocabulary: references.flatMap((reference) => [reference.title ?? "", reference.excerpt]),
    sourceUrls: references.map((reference) => reference.url),
  }), brandName ?? "", references.map((reference) => reference.url));
}

function fallbackProposals(references: Array<PublicBrandReference & { sourceId: string }>): BrandBrainProposal[] {
  const github = references.find((reference) => {
    try { return new URL(reference.url).hostname.toLowerCase() === "github.com"; } catch { return false; }
  });
  const social = references.find((reference) => {
    try { return ["instagram.com", "facebook.com", "www.instagram.com", "www.facebook.com"].includes(new URL(reference.url).hostname.toLowerCase()); } catch { return false; }
  });
  const substack = references.find((reference) => {
    try { const host = new URL(reference.url).hostname.toLowerCase(); return host === "substack.com" || host === "www.substack.com" || host === "on.substack.com" || host.endsWith(".substack.com"); } catch { return false; }
  });
  const reference = github ?? social ?? substack ?? references[0];
  if (!reference) return [];
  const isSocial = reference === social;
  const isSubstack = reference === substack;
  const isGithub = reference === github;
  const title = reference.title?.trim()
    || (isSocial ? "Public social profile"
      : isSubstack ? "Public newsletter"
        : isGithub ? "Public GitHub repository"
          : "Public Brand website");
  const excerpt = wordBoundary(reference.excerpt.trim().replace(/\s+/g, " "), 800);
  const sourceIds = [reference.sourceId];
  if (isSocial) return [
    { section: "identity", fieldKey: "identity.description", value: excerpt ? `${title}. ${excerpt}` : title, sourceIds },
    { section: "identity", fieldKey: "identity.category", value: "Public social profile — category not yet confirmed", sourceIds },
    { section: "audience", fieldKey: "audience.primary", value: "The Brand's audience, to be confirmed from connected or readable source evidence", sourceIds, evidence: "template" as const },
    { section: "voice", fieldKey: "voice.tone", value: "To be confirmed from the Brand's published content", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.pillars", value: "Topics and themes from the Brand's published content, to be confirmed", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.preferred-topics", value: "Brand-relevant topics grounded in connected or readable source evidence", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.channels", value: "The connected social profile and other channels confirmed by the Brand owner", sourceIds, evidence: "template" as const },
  ];
  if (isSubstack) return [
    { section: "identity", fieldKey: "identity.description", value: excerpt ? `${title}. ${excerpt}` : title, sourceIds },
    { section: "identity", fieldKey: "identity.category", value: "Independent publishing and newsletter media", sourceIds },
    { section: "audience", fieldKey: "audience.primary", value: "Readers interested in the publication's subject and perspective", sourceIds, evidence: "template" as const },
    { section: "voice", fieldKey: "voice.tone", value: "Clear, thoughtful and editorial", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.pillars", value: "Editorial stories, analysis, practical guidance and community perspectives", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.preferred-topics", value: "Publication themes, timely analysis, useful explainers and reader questions", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.channels", value: "Substack, email newsletters, web articles and social communities", sourceIds, evidence: "template" as const },
  ];
  if (!isSocial && !isSubstack && !github) return [
    { section: "identity", fieldKey: "identity.description", value: conciseWebsiteDescription(title, excerpt), sourceIds },
    { section: "identity", fieldKey: "identity.category", value: deriveWebsiteCategory(title, excerpt), sourceIds },
    { section: "identity", fieldKey: "identity.products-services", value: deriveWebsiteOfferings(title, excerpt), sourceIds, evidence: "template" as const },
    { section: "positioning", fieldKey: "positioning.value-proposition", value: deriveWebsitePositioning(title, excerpt), sourceIds, evidence: "template" as const },
    { section: "audience", fieldKey: "audience.primary", value: deriveWebsiteAudience(title, excerpt), sourceIds, evidence: "template" as const },
    { section: "voice", fieldKey: "voice.tone", value: "Clear, useful and audience-focused", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.pillars", value: deriveWebsitePillars(title, excerpt), sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.preferred-topics", value: deriveWebsitePreferredTopics(title, excerpt), sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.channels", value: "Website, email, social communities and relevant professional channels", sourceIds, evidence: "template" as const },
    { section: "boundaries", fieldKey: "boundaries.excluded-topics", value: "No excluded topics identified in the public reference; confirm before Hunter activation", sourceIds, evidence: "template" as const },
  ];
  return [
    { section: "identity", fieldKey: "identity.description", value: excerpt ? `${title}. ${excerpt}` : title, sourceIds },
    { section: "identity", fieldKey: "identity.category", value: "Open-source software and developer tools", sourceIds },
    { section: "audience", fieldKey: "audience.primary", value: "Software developers and technical practitioners interested in this repository's subject", sourceIds, evidence: "template" as const },
    { section: "voice", fieldKey: "voice.tone", value: "Clear, practical and technically precise", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.pillars", value: "Open-source software, developer tutorials, implementation examples and project updates", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.preferred-topics", value: "Repository capabilities, APIs, usage examples, releases and developer workflows", sourceIds, evidence: "template" as const },
    { section: "content-strategy", fieldKey: "content.channels", value: "Developer communities, technical blogs, LinkedIn and YouTube", sourceIds, evidence: "template" as const },
  ];
}

function cleanBrandTitle(title: string): string {
  // SEO titles repeat across fields ("Mdina Glass Malta | Blown Glass | …").
  return wordBoundary(title.split(/[|·–—]/)[0]!.trim(), 80) || wordBoundary(title, 80);
}

function conciseWebsiteDescription(title: string, excerpt: string): string {
  const brand = cleanBrandTitle(title);
  // An SEO title ("Leather Satchels & Handbags Handcrafted in the UK") is a
  // description, not a brand name — never prepend it as one.
  const seoTitle = brand.split(" ").length > 5
    || /\b(?:handcrafted|handmade|shop|buy|best|official site)\b/i.test(brand);
  const normalized = excerpt.replace(/\s+/g, " ").trim()
    .replace(new RegExp(`^${escapeRegExp(title)}[.!|:\\-–— ]*`, "i"), "").trim();
  if (!normalized) return seoTitle ? title : brand;
  const sentences = normalized.split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(new RegExp(`^${escapeRegExp(title)}[.!|:\\-–— ]*`, "i"), "").trim())
    .filter((sentence) => sentence.length >= 24 && sentence.length <= 280
      && !/^(?:shop|buy|discover|explore|products|categories|location|language|offer):?\b/i.test(sentence)
      && !isReviewOrCollabText(sentence));
  const description = sentences.find((sentence) =>
    /\b(?:handcrafted|handmade|hand-stitched|heritage|since (?:18|19|20)\d{2}|founded|established|family[- ]run)\b/i.test(sentence))
    ?? sentences[0] ?? wordBoundary(normalized, 260);
  // Title-stripped sentence fragment ("is a traditional Maltese
  // restaurant…") rejoins the brand name as a sentence, not "Brand. is…".
  const text = seoTitle || description.toLowerCase().startsWith(brand.toLowerCase())
    ? description
    : /^(?:is|are|was|were|has|have|offers|serves)\b/i.test(description)
      ? `${brand} ${description}` : `${brand}. ${description}`;
  return (text.length > 320 ? text.slice(0, 320).replace(/\s+\S*$/, "") : text)
    .replace(/\s+([,.;:!?])/g, "$1").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Menu/dish evidence only: venue types (bakery, bistro) and keyword
// nouns (pastries, cakes, coffee) are not offers (Ta' Nenu).
const FOOD_PHRASES = [
  "traditional maltese dishes", "maltese dishes", "ftira", "rabbit",
  "afternoon tea", "sunday roast", "bistro menus", "bistro menu", "seasonal menu",
  "restaurant menu", "patisserie", "pâtisserie", "viennoiserie",
  "croissants", "sourdough", "brunch", "breakfast", "lunch",
];

function foodKindLabel(title: string, excerpt: string): string {
  const text = `${title} ${excerpt}`;
  // Restaurant evidence outranks a baker/bakery mention (Ta' Nenu is a
  // traditional Maltese restaurant, not "Baker"); a craft bakery &
  // bistro without restaurant evidence keeps its label (Manouche).
  const restaurant = restaurantCategoryFromEvidence(text);
  if (restaurant) return restaurant;
  const bakery = /\bbaker(?:y|ies)\b/i.test(text);
  const bistro = /\bbistros?\b/i.test(text);
  if (bakery && bistro) return /\bcraft\b/i.test(text) ? "Craft bakery & bistro" : "Bakery & bistro";
  if (bakery) return /\bcraft\b/i.test(text) ? "Craft bakery" : "Bakery";
  if (bistro) return "Bistro";
  if (/\bpatisserie|pâtisserie\b/i.test(text)) return "Patisserie";
  if (/\bcaf[eé]s?\b/i.test(text)) return "Café";
  return "Restaurant, food and hospitality";
}

function deriveWebsiteOfferings(title: string, excerpt: string): string {
  const kind = websiteAudienceKind(title, excerpt);
  if (kind === "jewellery") { const t=presentPhrases(`${title} ${excerpt}`,["fine jewellery","engagement rings","wedding bands","diamonds","gemstones","designer jewellery","timepieces","jewellery"]); return t.length?titleCase(t.slice(0,6).join(", ")):"Fine jewellery"; }
  if (kind === "boattour") { const t=presentPhrases(`${title} ${excerpt}`,["catamaran day trip","boat trip","boat tour","swim stops","open bar","buffet lunch","blue lagoon"]); return t.length?titleCase(t.slice(0,6).join(", ")):"Boat tours"; }
  if (kind === "winery") { const t=presentPhrases(`${title} ${excerpt}`,["premium estate wines","estate wines","online wine shop","wine club","wine tastings","wines"]); return t.length?titleCase(t.slice(0,6).join(", ")):"Estate wines"; }
  if (kind === "veterinary") { const t=presentPhrases(`${title} ${excerpt}`,["consultations","check-ups","vaccinations","surgery","diagnostics","exotic animal care","wellbeing plans"]); return t.length?titleCase(t.slice(0,6).join(", ")):"Veterinary care for pets"; }
  if (kind === "outdoor") return "Outdoor clothing, apparel, gear and equipment for outdoor activities";
  if (kind === "editorial") return "Editorial news, culture, lifestyle and community media content";
  if (kind === "rental") return "Vehicle rental and fleet booking services, including online reservations";
  if (kind === "dive") { const terms = diveServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? titleCase(terms.slice(0, 8).join(", ")) : "Dive courses, try dives and guided dives"; }
  if (kind === "automotive") { const items = [...automotiveBrandsFromEvidence(`${title} ${excerpt}`), ...automotiveServicesFromEvidence(`${title} ${excerpt}`).map((x) => x[0]!.toUpperCase() + x.slice(1))]; return items.length ? [...new Set(items)].slice(0, 10).join(", ") : "New models, test drives and servicing"; }
  if (kind === "cycling") { const services = cyclingServicesFromEvidence(`${title} ${excerpt}`); return services.length ? services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ") : "Bicycles, e-bikes and repairs"; }
  if (kind === "mobility") return "Automotive, vehicle or mobility products and related owner services";
  if (kind === "software") return productTeamSoftware(`${title} ${excerpt}`)
    ? "Product planning, work tracking and software delivery tools"
    : "Programming language, developer tooling, documentation and software ecosystem resources";
  if (kind === "professional") { const terms = professionalServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? terms.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ") : "Audit, tax and advisory services"; }
  if (kind === "hospitality") { const terms = presentPhrases(`${title} ${excerpt}`, FOOD_PHRASES); return terms.length ? titleCase(terms.slice(0, 5).join(", ")) : "Food, dining, menu and restaurant services for customers and guests"; }
  if (kind === "attraction") return /\baquarium\b/i.test(`${title} ${excerpt}`) ? "Aquarium visits, animal exhibits and visitor experiences" : "Visitor attraction experiences and exhibits";
  if (kind === "education") { const terms = educationServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? titleCase(terms.slice(0, 6).join(", ")) : "Courses and lessons"; }
  if (kind === "hotel") { const terms = hotelServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? titleCase(terms.slice(0, 6).join(", ")) : "Suites, rooms and stays"; }
  if (kind === "fitness") { const terms = fitnessServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? titleCase(terms.slice(0, 6).join(", ")) : "Personal training and fitness coaching"; }
  if (kind === "salon") { const terms = salonServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? titleCase(terms.slice(0, 6).join(", ")) : "Hair, beauty and aesthetic treatments"; }
  if (kind === "cleaning") { const terms = cleaningServicesFromEvidence(`${title} ${excerpt}`); return terms.length ? titleCase(terms.slice(0, 6).join(", ")) : "Professional cleaning services"; }
  if (kind === "clinic") return "Medical, clinic and healthcare services, treatments and patient care";
  if (kind === "realestate") return "Residential sales, lettings, commercial property and property management";
  if (kind === "craft") { const terms = presentPhrases(`${title} ${excerpt}`, [...CRAFT_PHRASES.filter((t) => t !== "lampwork" && t !== "glassblowing"), "vases", "candleholders", "tumblers", "jewellery"]); return terms.length ? titleCase(terms.slice(0, 5).join(", ")) : "Handmade craft products, including glassware, vases and gift pieces sold online and in outlets"; }
  if (kind === "fashion") { const terms = presentPhrases(`${title} ${excerpt}`, FASHION_PHRASES); return terms.length ? titleCase(terms.slice(0, 5).join(", ")) : "Designer fashion collections, garments and accessories sold online and in stores"; }
  return "Products or services described on the Brand website — confirm the exact range";
}

function deriveWebsiteCategory(title: string, excerpt: string): string {
  const kind = websiteAudienceKind(title, excerpt);
  if (kind === "jewellery") return "Fine jewellery boutique";
  if (kind === "boattour") return /\bcatamaran\b/i.test(`${title} ${excerpt}`)?"Catamaran day trip and boat tour":"Boat tour";
  if (kind === "winery") return /\b(?:online wine shop|shop wines online)\b/i.test(`${title} ${excerpt}`)?"Winery and online wine shop":"Winery";
  if (kind === "veterinary") return "Veterinary clinic for pets";
  if (kind === "outdoor") return "Outdoor apparel and gear retailer";
  if (kind === "editorial") return "News, culture and lifestyle media publisher";
  if (kind === "rental") return "Vehicle rental, fleet and mobility services";
  if (kind === "dive") return diveCategoryFromEvidence(`${title} ${excerpt}`) ?? "Dive centre";
  if (kind === "automotive") return automotiveCategoryFromEvidence(`${title} ${excerpt}`) ?? "Car dealer and service centre";
  if (kind === "cycling") return cyclingCategoryFromEvidence(`${title} ${excerpt}`) ?? "Bicycle shop and repair service";
  if (kind === "mobility") return "Automotive, vehicles and mobility";
  if (kind === "software") return "Software, developer tools and technology";
  if (kind === "professional") return professionalCategoryFromEvidence(`${title} ${excerpt}`) ?? "Professional services firm";
  if (kind === "hospitality") return foodKindLabel(title, excerpt);
  if (kind === "attraction") return /\baquarium\b/i.test(`${title} ${excerpt}`) ? "Aquarium" : /\bzoo\b/i.test(`${title} ${excerpt}`) ? "Zoo" : /\bmuseum\b/i.test(`${title} ${excerpt}`) ? "Museum" : "Visitor attraction";
  if (kind === "education") return educationCategoryFromEvidence(`${title} ${excerpt}`) ?? "School";
  if (kind === "hotel") return hotelCategoryFromEvidence(`${title} ${excerpt}`) ?? "Hotel";
  if (kind === "fitness") return fitnessCategoryFromEvidence(`${title} ${excerpt}`) ?? "Fitness studio";
  if (kind === "salon") return salonCategoryFromEvidence(`${title} ${excerpt}`) ?? "Hair & beauty salon";
  if (kind === "cleaning") return cleaningCategoryFromEvidence(`${title} ${excerpt}`) ?? "Professional cleaning service";
  if (kind === "clinic") return /hospital/i.test(`${title} ${excerpt}`) ? "Private hospital and healthcare" : "Clinic and healthcare";
  if (kind === "realestate") return /malta/i.test(`${title} ${excerpt}`) ? "Real estate agency in Malta" : "Real estate agency";
  if (kind === "craft") return "Handmade craft producer and retailer";
  if (kind === "fashion") { const terms = presentPhrases(`${title} ${excerpt}`, FASHION_PHRASES); return terms.length ? `Fashion / retail — ${terms.slice(0, 4).join(", ")}` : "Designer fashion label and retailer"; }
  return "Business or organization website";
}

function deriveWebsitePositioning(title: string, excerpt: string): string {
  const kind = websiteAudienceKind(title, excerpt);
  if (kind === "jewellery") return `${cleanBrandTitle(title)} is a fine jewellery boutique for engagement, wedding and gift pieces.`;
  if (kind === "boattour") return `${cleanBrandTitle(title)} runs catamaran day trips with swim stops for visitors and groups.`;
  if (kind === "winery") return `${cleanBrandTitle(title)} is a winery making premium estate wines for wine lovers.`;
  if (kind === "veterinary") return `${cleanBrandTitle(title)} is a veterinary clinic caring for pets and their owners.`;
  if (kind === "outdoor") return `${title} offers clothing and gear for outdoor activities.`;
  if (kind === "editorial") return `${title} publishes timely local news, culture, lifestyle and community stories for its audience.`;
  if (kind === "rental") return `${title} provides vehicle rental, booking and mobility services for customers and fleets.`;
  if (kind === "dive") { const text = `${title} ${excerpt}`; const place = /\bmalta\b/i.test(text) ? " in Malta" : ""; const services = diveServicesFromEvidence(text).slice(0,4); const list = services.length>1?`${services.slice(0,-1).join(", ")} and ${services.at(-1)}`:services[0]??"dive courses and guided dives"; return `${cleanBrandTitle(title)} is a ${(diveCategoryFromEvidence(text) ?? "dive centre").toLowerCase()}${place} offering ${list} for beginners and certified divers.`; }
  if (kind === "automotive") { const text = `${title} ${excerpt}`; const place = /\bmalta\b/i.test(text) ? " in Malta" : ""; return `${cleanBrandTitle(title)} is a ${(automotiveCategoryFromEvidence(text) ?? "car dealer").toLowerCase()}${place} offering new models, test drives and servicing.`; }
  if (kind === "cycling") { const text = `${title} ${excerpt}`; const place = /\bmalta\b/i.test(text) ? " in Malta" : ""; return `${cleanBrandTitle(title)} is a bicycle shop and repair service${place} offering road, mountain, electric and kids bikes.`; }
  if (kind === "mobility") return `${title} provides vehicle, mobility or ownership value for drivers and riders.`;
  if (kind === "software") return `${title} provides software capabilities, documentation and ecosystem resources for developers and technical teams.`;
  if (kind === "professional") {
    const text = `${title} ${excerpt}`;
    const category = (professionalCategoryFromEvidence(text) ?? "Professional services firm").toLowerCase();
    const services = professionalServicesFromEvidence(text).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "audit, tax and advisory services";
    const place = /\bmalta\b/i.test(text) ? " in Malta" : "";
    return `${cleanBrandTitle(title)} is ${/^[aeiou]/i.test(category) ? "an" : "a"} ${category}${place} offering ${list} for businesses and finance leaders.`;
  }
  if (kind === "hospitality") {
    const text = `${title} ${excerpt}`;
    const label = foodKindLabel(title, excerpt).toLowerCase();
    const french = /\bfrench\b/i.test(text) && !/traditional maltese/i.test(label);
    const terms = presentPhrases(text, ["traditional maltese dishes", "ftira", "rabbit", "afternoon tea", "sunday roast", "seasonal menu", "bistro menus"])
      .filter((term) => !label.includes(term));
    const people = /\blocals?\b/i.test(text) && /\btourists?\b/i.test(text) ? "locals and tourists" : "diners and guests";
    return `${cleanBrandTitle(title)} is a ${french ? "French " : ""}${label}${terms.length ? ` serving ${terms.join(", ")}` : " serving food, menus and dining experiences"} for ${people}.`
      .replace(/\bmaltese\b/gi, "Maltese");
  }
  if (kind === "attraction") { const place = /\bmalta\b/i.test(`${title} ${excerpt}`) ? " in Malta" : ""; return `${cleanBrandTitle(title)} is a visitor attraction${place} welcoming visitors and families.`; }
  if (kind === "education") {
    const text = `${title} ${excerpt}`;
    const category = (educationCategoryFromEvidence(text) ?? "School").toLowerCase();
    const services = educationServicesFromEvidence(text).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "courses and lessons";
    const place = /\bst\.? julian/i.test(text) ? " in St Julian's, Malta" : /\bmalta\b/i.test(text) ? " in Malta" : "";
    return `${cleanBrandTitle(title)} is an ${category}${place} offering ${list} for students and learners.`;
  }
  if (kind === "hotel") {
    const text = `${title} ${excerpt}`;
    const category = (hotelCategoryFromEvidence(text) ?? "Hotel").toLowerCase();
    const suites = text.match(/\b(nine|\d+)\s+suites?\b/i)?.[0]?.toLowerCase();
    const loc = extractLocation(text);
    const place = loc && !loc.includes("multiple locations") ? ` in ${loc.replace(/, Malta$/, "")}` : /\bmalta\b/i.test(text) ? " in Malta" : "";
    return `${cleanBrandTitle(title)} is a ${category}${suites ? ` with ${suites}` : ""}${place}, welcoming guests, travellers and couples.`;
  }
  if (kind === "fitness") {
    const text = `${title} ${excerpt}`;
    const category = (fitnessCategoryFromEvidence(text) ?? "Fitness studio").toLowerCase();
    const services = fitnessServicesFromEvidence(text).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "personal training and coaching";
    const since = evidencedFacts(text).since;
    return `${cleanBrandTitle(title)} is a ${category} offering ${list} for clients and members${since ? `, ${since}` : ""}.`;
  }
  if (kind === "salon") {
    const text = `${title} ${excerpt}`;
    const category = (salonCategoryFromEvidence(text) ?? "Hair & beauty salon").toLowerCase();
    const services = salonServicesFromEvidence(text).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "hair and beauty treatments";
    return `${cleanBrandTitle(title)} is a ${category} offering ${list} for clients and guests.`;
  }
  if (kind === "cleaning") {
    const text = `${title} ${excerpt}`;
    const services = cleaningServicesFromEvidence(text).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "professional cleaning";
    const place = /\bmalta\b/i.test(text) ? " in Malta" : "";
    return `${cleanBrandTitle(title)} is a ${(cleaningCategoryFromEvidence(text) ?? "professional cleaning service").toLowerCase()}${place} offering ${list} for homeowners, businesses and hosts.`;
  }
  if (kind === "clinic") return `${cleanBrandTitle(title)} provides healthcare, treatments and patient care.`;
  if (kind === "realestate") return `${cleanBrandTitle(title)} helps buyers, sellers, landlords and tenants with property in its market.`;
  if (kind === "craft") return `${cleanBrandTitle(title)} makes handmade pieces people keep and gift — each one slightly different.`;
  if (kind === "fashion") { const terms = presentPhrases(`${title} ${excerpt}`, FASHION_PHRASES).map((term) => term === "crossbody" ? "crossbody bags" : term); const list = terms.slice(0, 4); const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]; return terms.length ? `${cleanBrandTitle(title)} makes ${joined}.` : `${cleanBrandTitle(title)} creates designer collections with a distinct print and heritage identity.`; }
  const claim = excerpt.match(/[^.!?]*(?:lowest|best|trusted|quality|value|specialist|expert)[^.!?]*/i)?.[0]?.trim();
  return claim ? `${cleanBrandTitle(title)}: ${claim}` : `${cleanBrandTitle(title)} provides the products and services on its website.`;
}

function deriveWebsiteAudience(title: string, excerpt: string): string {
  const kind = websiteAudienceKind(title, excerpt);
  if (kind === "jewellery") return "Engagement and wedding couples, jewellery and timepiece buyers, and luxury gift buyers";
  if (kind === "boattour") return "Adult visitors and groups looking for a lively day at sea";
  if (kind === "winery") return "Wine lovers and premium-wine buyers, including wine-club members";
  if (kind === "veterinary") return "Pet owners looking for trusted veterinary care for their animals";
  if (kind === "outdoor") return "Outdoor enthusiasts looking for clothing and gear for their activities";
  if (kind === "editorial") return "Readers seeking timely local news, culture, entertainment, events and lifestyle updates";
  if (kind === "rental") return "People and businesses seeking vehicle rental, mobility or fleet services";
  if (kind === "dive") { const place = /\bmalta\b/i.test(`${title} ${excerpt}`) ? " in Malta" : ""; return `Beginners, certified divers and visitors looking for dive courses, try dives and guided dives${place}`; }
  if (kind === "automotive") { const text = `${title} ${excerpt}`; const place = /\bmalta\b/i.test(text) ? " in Malta" : ""; const moto = /\b(?:motorcycles?|ktm|husqvarna)\b/i.test(text); const cars = /\b(?:new cars?|hybrid|electric cars?)\b/i.test(text); const people = moto && cars ? "Drivers, riders and vehicle owners" : moto ? "Riders and motorcycle owners" : "Drivers and car buyers"; return `${people} looking for new models, test drives and servicing${place}`; }
  if (kind === "cycling") { const place = /\bmalta\b/i.test(`${title} ${excerpt}`) ? " in Malta" : ""; return `Cyclists, families and riders looking for bikes, e-bikes and repair servicing${place}`; }
  if (kind === "mobility") return "Drivers, riders, owners and people researching vehicles or mobility";
  if (kind === "software") {
    if (productTeamSoftware(`${title} ${excerpt}`))
      return "Product and engineering teams that plan projects, track work and ship software";
    return "Software developers, learners and technical teams using the language, tools or platform";
  }
  if (kind === "professional") { const services = professionalServicesFromEvidence(`${title} ${excerpt}`).slice(0, 3); const place = /\bmalta\b/i.test(`${title} ${excerpt}`) ? " in Malta" : ""; return `Businesses, finance leaders and decision-makers looking for ${services.length ? services.join(", ") : "audit, tax and advisory services"}${place}`; }
  if (kind === "hospitality") {
    const text = `${title} ${excerpt}`;
    const people = ([
      ["locals", /\blocals?\b/i], ["tourists", /\btourists?\b/i], ["diners", /\bdiners?\b/i],
      ["guests", /\bguests?\b/i], ["families", /\bfamil(?:y|ies)\b/i],
      ["visitors", /\bvisitors?\b/i], ["customers", /\bcustomers?\b/i],
    ] as const).filter(([, pattern]) => pattern.test(text.replace(/\bguest rooms?\b/gi, " "))).map(([name]) => name);
    const audience = people.length ? titleCase(people.slice(0, 4).join(", ")) : "Diners, guests and customers";
    // Only evidenced food terms: no bakery/bistro/afternoon-tea template
    // leakage into a traditional restaurant's audience (Ta' Nenu), while
    // a bakery & bistro with evidenced afternoon tea keeps it (Manouche).
    const terms = presentPhrases(text, ["traditional maltese dishes", "ftira", "rabbit", "afternoon tea", "sunday roast", "seasonal menu", "bistro menus"]);
    const venue = /\bbaker(?:y|ies)\b/i.test(text) && /\bbistros?\b/i.test(text) && !hasRestaurantEvidence(text)
      ? ["bakery and bistro menus"] : [];
    const looking = [...venue, ...terms].slice(0, 4);
    return `${audience} looking for ${looking.length ? looking.join(", ") : "food, menus or restaurant experiences"}`;
  }
  if (kind === "attraction") { const place = /\bmalta\b/i.test(`${title} ${excerpt}`) ? " in Malta" : ""; return `Visitors, families and tourists looking for a day out and things to see${place}`; }
  if (kind === "education") { const services = educationServicesFromEvidence(`${title} ${excerpt}`).slice(0, 3); const place = /\bmalta\b/i.test(`${title} ${excerpt}`) ? " in Malta" : ""; return `Students and learners looking for ${services.length ? services.map((s) => s.toLowerCase()).join(", ") : "courses and lessons"}${place}`; }
  if (kind === "hotel") { const ev = `${title} ${excerpt}`; const place = /\bvalletta\b/i.test(ev) ? " in Valletta" : /\bmalta\b/i.test(ev) ? " in Malta" : "";
    // Resort evidence beats boutique template (Qawra Palace Resort).
    if (/\bresort\b/i.test(ev.replace(/\bresort wear\b/gi, " "))) return `Families, couples and leisure travellers looking for a resort stay${place}`;
    if (/\bboutique\b/i.test(ev)) return `Guests, travellers and couples looking for a boutique hotel stay${place}`;
    return `Guests, travellers and couples looking for a hotel stay${place}`; }
  if (kind === "fitness") { const services = fitnessServicesFromEvidence(`${title} ${excerpt}`).slice(0, 3); return `Clients and members looking for ${services.length ? services.join(", ") : "personal training and coaching"}`; }
  if (kind === "salon") { const services = salonServicesFromEvidence(`${title} ${excerpt}`).slice(0, 3); return `Clients and guests looking for ${services.length ? services.join(", ") : "hair, beauty and aesthetic treatments"}`; }
  if (kind === "cleaning") { const text = `${title} ${excerpt}`; const segments = ["Homeowners and households"]; if (/\b(?:commercial|office|business)/i.test(text)) segments.push("businesses"); if (/\b(?:airbnb|short[- ]let|holiday let)/i.test(text)) segments.push("Airbnb and short-let hosts"); else if (/\blandlords?\b/i.test(text)) segments.push("landlords"); const place = /\bmalta\b/i.test(text) ? " in Malta" : ""; return `${segments.join(", ")} looking for professional cleaning${place}`; }
  if (kind === "clinic") return "Patients and families looking for trusted healthcare, treatments and clear guidance";
  if (kind === "realestate") return "Buyers, sellers, landlords and tenants looking for property guidance and listings";
  if (kind === "craft") return "Gift buyers and homeware shoppers looking for handmade pieces with a story";
  if (kind === "fashion") { const terms = presentPhrases(`${title} ${excerpt}`, FASHION_PHRASES); return terms.length ? `Shoppers looking for ${terms.slice(0, 4).join(", ")}` : "Shoppers looking for designer fashion, distinctive prints and heritage-inspired collections"; }
  return "Primary audience to be confirmed from public source evidence";
}

/**
 * Hospitality content focus from evidenced items only. Afternoon tea,
 * Sunday roast, bistro and fresh bakes appear only when the source
 * evidences them — the Manouche template must not leak into a
 * traditional Maltese restaurant (Ta' Nenu), and Manouche itself keeps
 * its evidenced afternoon tea / Sunday roast / bakery & bistro menus.
 */
function hospitalityTopics(title: string, excerpt: string, mode: "pillars" | "topics"): string {
  const text = `${title} ${excerpt}`;
  const items: string[] = [];
  if (/\bbaker(?:y|ies)\b/i.test(text) && /\bbistros?\b/i.test(text) && !hasRestaurantEvidence(text)) {
    items.push("Bakery and bistro menus");
  }
  for (const term of presentPhrases(text, [
    "traditional maltese dishes", "ftira", "rabbit", "afternoon tea", "sunday roast", "seasonal menu",
  ])) items.push(mode === "topics" ? `${titleCase(term)} highlights` : titleCase(term));
  if (mode === "topics" && /\b(?:fresh bakes|baked (?:every day|daily)|bakes are)\b/i.test(text)) items.push("Fresh bakes");
  if (!items.length && /\bmenus?\b/i.test(text)) items.push("Menus");
  if (mode === "pillars" && /\bfood\b/i.test(text)) items.push("Food");
  items.push(mode === "pillars" ? "Dining experiences" : "Dining guidance");
  if (mode === "topics" && items.length < 3) items.push("Restaurant updates");
  return items.slice(0, 5).join(", ");
}

function deriveWebsitePillars(title: string, excerpt: string): string {
  const kind = websiteAudienceKind(title, excerpt);
  if (kind === "jewellery") return "Engagement guidance, craftsmanship, choosing jewellery and gifting";
  if (kind === "boattour") return "Day-trip highlights, swim stops, planning guidance and group moments";
  if (kind === "winery") return "Estate wines, wine guidance, club moments and food pairing";
  if (kind === "veterinary") return "Pet care guidance, check-up reminders, owner questions and clinic updates";
  if (kind === "outdoor") return "Outdoor clothing and gear, product use and care, and stories about outdoor activities";
  if (kind === "editorial") return "Local news, culture, entertainment, food, sport, events and community stories";
  if (kind === "software") return productTeamSoftware(`${title} ${excerpt}`)
    ? "Product planning, issue tracking, collaboration, releases and software delivery workflows"
    : "Software development, programming tutorials, documentation, releases and community updates";
  if (kind === "rental") return "Vehicle selection, rental booking guidance, mobility and fleet updates";
  if (kind === "dive") return DIVE_PILLARS;
  if (kind === "automotive") return AUTOMOTIVE_PILLARS;
  if (kind === "cycling") return CYCLING_PILLARS;
  if (kind === "mobility") return "Vehicles, ownership guidance, driving or riding insights and mobility updates";
  if (kind === "hospitality") return hospitalityTopics(title, excerpt, "pillars");
  if (kind === "professional") return PROFESSIONAL_PILLARS;
  if (kind === "attraction") return "Animals and exhibits, visitor guidance, family day-out moments";
  if (kind === "education") return EDUCATION_PILLARS;
  if (kind === "hotel") return HOTEL_PILLARS;
  if (kind === "fitness") return FITNESS_PILLARS;
  if (kind === "salon") return SALON_PILLARS;
  if (kind === "cleaning") return CLEANING_PILLARS;
  if (kind === "clinic") return "Preventive care, treatment guidance, patient questions and clinic updates";
  if (kind === "realestate") return "New listings, buying and renting guidance, neighbourhood living and market updates";
  if (kind === "craft") return "Maker process, choosing handmade pieces, care guidance and gifting";
  if (kind === "fashion") return /prints?|heritage/i.test(`${title} ${excerpt}`) ? "Collections, prints, heritage inspiration, styling and occasion dressing" : "Collections, styling, materials and care guidance";
  return "Brand story, products or services, practical guidance and customer value";
}

function deriveWebsitePreferredTopics(title: string, excerpt: string): string {
  const kind = websiteAudienceKind(title, excerpt);
  if (kind === "jewellery") return "Ring guidance, diamonds and gemstones, timepieces and gift occasions";
  if (kind === "boattour") return "Blue Lagoon days, swim stops, what to bring and booking guidance";
  if (kind === "winery") return "Estate wines, vintages, wine club and pairing guidance";
  if (kind === "veterinary") return "Vaccinations, check-ups, exotic pet care and owner guidance";
  if (kind === "outdoor") return "Outdoor gear selection, clothing and layering, product care, and outdoor activities";
  if (kind === "editorial") return "Timely local news, events, culture, entertainment, food, sport and community conversations";
  if (kind === "software") return productTeamSoftware(`${title} ${excerpt}`)
    ? "Product roadmaps, issue tracking, team workflows, software launches and changelogs"
    : "Programming capabilities, developer tutorials, documentation, releases and ecosystem news";
  if (kind === "rental") return "Vehicle availability, rental booking, trip planning, mobility guidance and fleet updates";
  if (kind === "dive") return DIVE_TOPICS;
  if (kind === "automotive") return AUTOMOTIVE_TOPICS;
  if (kind === "cycling") return CYCLING_TOPICS;
  if (kind === "mobility") return "Vehicle features, ownership, maintenance, driving or riding guidance and mobility news";
  if (kind === "hospitality") return hospitalityTopics(title, excerpt, "topics");
  if (kind === "professional") return PROFESSIONAL_TOPICS;
  if (kind === "attraction") return "Exhibit highlights, animal facts, visiting guidance and family day-out tips";
  if (kind === "education") return EDUCATION_TOPICS;
  if (kind === "hotel") return HOTEL_TOPICS;
  if (kind === "fitness") return FITNESS_TOPICS;
  if (kind === "salon") return SALON_TOPICS;
  if (kind === "cleaning") return CLEANING_TOPICS;
  if (kind === "clinic") return "Health screening, treatment explainers, patient questions and appointment guidance";
  if (kind === "realestate") return "Properties for sale and to let, area guides, buying and renting guidance";
  if (kind === "craft") return "Handmade process, choosing and caring for pieces, gifting occasions and new collections";
  if (kind === "fashion") return /prints?|heritage/i.test(`${title} ${excerpt}`) ? "New collections, print stories, styling guidance and heritage inspiration" : "New collections, styling guidance, materials and care";
  return "Product guidance, customer questions and collection updates";
}

function productTeamSoftware(value: string): boolean {
  return /\b(?:software development|issue track(?:er|ing)|project management software)\b/i.test(value)
    || (/\bproduct (?:development|planning|roadmaps?)\b/i.test(value)
      && /\b(?:software|issues?|product teams|engineering teams|agents|changelogs?|roadmaps?|workflows?)\b/i.test(value));
}

function isDeveloperSoftwareText(value: string): boolean {
  if (/\b(?:mobile network|broadband|fibre|fiber internet|pay bill|top up|telecom)\b/i.test(value)
    && !/\b(?:saas|developer tools?|programming language)\b/i.test(value)) return false;
  const signals = [/\bprogramming language\b/i,/\bsaas\b/i,/\bdeveloper tools?\b/i,/\bapi documentation\b/i,/\bweb framework\b/i,/\bopen[ -]source\b/i,/\bdatabase system\b/i]
    .filter((r) => r.test(value)).length;
  return productTeamSoftware(value) || signals >= 1 && /\b(?:developers?|software|platform|documentation)\b/i.test(value);
}

type WebsiteAudienceKind = "jewellery" | "boattour" | "winery" | "veterinary" | "attraction" | "dive" | "automotive" | "cycling" | "outdoor" | "editorial" | "rental" | "mobility" | "software" | "hospitality" | "craft" | "fashion" | "clinic" | "realestate" | "salon" | "fitness" | "hotel" | "cleaning" | "education" | "professional" | "unknown";

function websiteAudienceKind(title: string, excerpt: string): WebsiteAudienceKind {
  const text = `${title} ${excerpt}`;
  // Primary-business lock: title/hero/schema identity decides first.
  // A restaurant/aquarium/dental title with a secondary school
  // programme, patient-education section or cooking classes is never
  // education (Galea's Kitchen, Malta National Aquarium, Zerafa).
  // Education wins only on an explicit school/courses identity, which
  // also protects a language school with student accommodation/hotel
  // options from the hotel lock (ESE Malta, UniLang).
  const titlePrimary = primaryNonEducationBusiness(title);
  if (hasExplicitEducationLabel(title) && hasEducationEvidence(text)) return "education";
  if (!titlePrimary && hasEducationEvidence(text)) return "education";
  // Primary-business locks before body-text attraction: a winery with a
  // cellar museum, or a boat tour with hotel pickup, keeps its identity.
  // Title attraction (aquarium/zoo) still wins first.
  if (titlePrimary === "attraction") return "attraction";
  if (/\b(?:veterinary (?:clinic|practice|hospital|surgeons?)|animal clinic|pet clinic)\b/i.test(text)
    || (/\bveterinary\b/i.test(title) && /\b(?:pets?|cats?|dogs?|animals?)\b/i.test(text))) return "veterinary";
  // Title identity wins: "Luzzu Cruises" is a boat business even when
  // body copy mentions handmade/craft words (round-2 contamination).
  if ((/\b(?:catamaran|cruises?|boat (?:tours?|trips?|cruises?)|ferries|yacht charter|sailing (?:tours?|trips?))\b/i.test(title)
    || (/\b(?:catamaran|boat (?:tours?|trips?|cruises?)|harbour cruises?|sea cruises?)\b/i.test(text)
      && /\b(?:swim stops?|open bar|departures?|ferries|day trips?|tickets?|harbour|lagoon)\b/i.test(text)))
    && !/\b(?:boutique hotel|hotel|suites?|guest rooms?)\b/i.test(title)) return "boattour";
  if (/\b(?:winery|vineyard|wine estate|winemaking)\b/i.test(text)) return "winery";
  const jewelleryHard = [/engagement rings?/i,/wedding bands?/i,/diamonds?/i,/gemstones?/i,/timepieces?/i,/fine jewellery/i,/jewellers?/i,/goldsmith/i]
    .filter((r)=>r.test(text)).length;
  if ((/\b(?:fine jewellery|jewellers?|goldsmith)\b/i.test(title) || jewelleryHard>=2)
    && !(/\b(?:dresses|womenswear|resort wear|clothing collections?)\b/i.test(text) && jewelleryHard<2)) return "jewellery";
  if (primaryNonEducationBusiness(text) === "attraction") return "attraction";
  // Professional services before mobility/retail/hotel/real-estate: an
  // audit, tax and advisory firm serves businesses and finance leaders,
  // never drivers and riders (Grant Thornton Malta). The cluster rule
  // (>=2 services incl. a hard service, or firm label + service) keeps
  // generic consulting and passing tax mentions out.
  if (hasProfessionalServicesEvidence(text)) return "professional";
  // Dealer/distributor before editorial: model news pages do not make
  // a car dealer a publisher (Toyota Malta). Cycling before mobility:
  // bicycles are not motorcycles (Magri Cycles).
  if (hasAutomotiveDealerEvidence(text)) return "automotive";
  if (hasCyclingEvidence(text)) return "cycling";
  // Cleaning before real estate/hotel: landlords, Airbnb hosts and
  // property managers are cleaning customers (Tidy Malta). An agency
  // with a cleaning add-on keeps real estate via its agency label.
  // OLD PATH DISABLED: narrow agency-label regex only — an agency
  // evidenced by sales/lettings cluster (no literal "estate agency")
  // with a cleaning add-on was classified cleaning (Pillars proof).
  // hasRealEstateEvidence needs agency label or sales/lettings
  // cluster, so a cleaning company serving landlords (Tidy Malta)
  // still wins cleaning below.
  if (hasCleaningEvidence(text) && !hasRealEstateEvidence(text)) return "cleaning";
  // Real estate before hotel: an agency listing hotel properties is
  // not a hotel (Perry Estate Agents read as boutique-hotel guests).
  if (hasRealEstateEvidence(text)) return "realestate";
  // Dive before hotel: a dive centre inside a resort hotel is a dive
  // business, not the hotel (Divewise Malta).
  if (hasDiveEvidence(text)) return "dive";
  // Primary hair/barber/beauty salon before hotel (fresh 5d3e78):
  // a salon mentioning partner-hotel guests is not a hotel. Spa-only
  // amenity evidence stays hotel-eligible (Domus Zamittello).
  // OLD PATH DISABLED: hotel checked before salon despite comment.
  const primarySalon = salonCategoryFromEvidence(text);
  if (primarySalon && /hair|barber|beauty salon/i.test(primarySalon)
    && /\b(?:hair salon|barbershop|beauty salon|hairdress\w*|blow[-\s]?dry)\b/i.test(text)) return "salon";
  // Hotel: boutique hotel + suites/stay beats fashion "boutique"
  // and stray brunch/sushi food words (Casa Ellul).
  if (hasHotelEvidence(text)) return "hotel";
  // Salon/aesthetic cluster first: an aesthetic clinic offering
  // facials/waxing is salons-spas, not medical clinics. A hospital /
  // dental practice with a stray spa mention stays clinic.
  if (hasSalonEvidence(text)
    && !(/\b(?:hospitals?|dental|dentists?)\b/i.test(text)
      && !/\b(?:salons?|barbershop|aesthetic clinic|beauty clinic)\b/i.test(text))
    && !(/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|dining room|book a table)\b/i.test(text)
      && !/\b(?:salons?|barbershop|day spa)\b/i.test(text))) return "salon";
  if (hasFitnessEvidence(text)
    && !(/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|dining room|book a table)\b/i.test(text)
      && !/\b(?:personal\s+train|fitness\s+studio|gyms?)\b/i.test(text))) return "fitness";
  if (/\b(?:hospitals?|clinics?|healthcare|medical cent(?:er|re)|dental|dentists?|physiotherap\w*|patients?|doctors?)\b/i.test(text)
    && /\b(?:hospitals?|clinics?|healthcare|medical|dental|patients?|treatments?|appointments?)\b/i.test(text)) return "clinic";
  if (/\b(?:real estate|estate agents?|estate agency|properties (?:for sale|to let)|property (?:sales|lettings?)|lettings?)\b/i.test(text)
    && /\b(?:buyers?|sellers?|viewings?|for sale|to let|estate)\b/i.test(text)) return "realestate";
  // Strong fashion retail beats stray food words: "resort wear", an
  // ecommerce "menu" and "collections" do not make a women's boutique
  // hospitality (Vallettina). Explicit food venues still win below.
  const strongFashion = /\b(?:women'?s boutique|boutique|womenswear|menswear|resort wear|ready-to-wear|dresses|clothing collections?|garments?|silk|linen|cashmere|scarves|jewellery|jewelry)\b/i.test(text)
    && /\b(?:boutique|womenswear|menswear|resort wear|dresses|clothing|fashion|collections?|scarves|jewellery|jewelry)\b/i.test(text);
  const explicitFoodVenue = /\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|brasseries?|patisserie|pâtisserie|eater(?:y|ies)|dining room|cuisine|chefs?|takeaway|book a table|afternoon tea|sunday roast|traditional\s+(?:maltese\s+)?(?:dishes|cuisine))\b/i.test(text);
  if (strongFashion && !explicitFoodVenue) return "fashion";
  // Explicit food evidence beats secondary handmade/fashion signals
  // ("handmade pasta" and "craft bakery & bistro" are hospitality,
  // not craft retailers — Manouche was misread as homeware retail).
  if (explicitFoodVenue
    && /\b(?:menus?|food|dishes|dining|tables?|reservations?|takeaway|cuisine|baked|bakes?|pastries|bread|guests?|breakfast|brunch|lunch|coffee|tea|roast|ftira|rabbit)\b/i.test(text)) return "hospitality";
  if (/\b(?:womenswear|menswear|fashion designer|designer fashion|clothing collections?|garments?|resort wear|prints? and heritage|satchels?|handbags?|leather (?:bags?|goods)|tote bags?|crossbody(?: bags?)?|clutch(?:es| bags?)?|dresses)\b/i.test(text)) return "fashion";
  // Craft needs a product context: a stray "handmade" mention (reviews,
  // food, decor) must not classify a boat/hotel/service brand as craft.
  if (/\b(?:hand-blown|blown glass|glassware|glassblowing|pottery|ceramics?)\b/i.test(text)
    || /\b(?:handmade|handcrafted|artisan|craft(?:ed|s)?)\b[^.]{0,60}\b(?:pieces?|glassware|pottery|ceramics?|jewellery|jewelry|leather|bags?|homeware|gifts?|products?|collections?)\b/i.test(text)
    || /\b(?:craft (?:producer|retailer|shop|store)|artisan (?:craft|retail|goods))\b/i.test(text)) return "craft";
  if (isOutdoorApparelText(text)) return "outdoor";
  // A term such as "driver" or a customer's industry is not what the
  // Brand sells. Prefer an explicit, first-party software product purpose.
  if (productTeamSoftware(`${title} ${excerpt.slice(0, 400)}`)) return "software";
  if (isEditorialPublisherText(text)) return "editorial";
  if (isVehicleRentalText(text)) return "rental";
  const mobility = isAutomotiveText(text);
  const hospitality = isFoodHospitalityText(text);
  const software = isDeveloperSoftwareText(text);
  if (mobility && hospitality && !isAutomotiveText(title) && !isFoodHospitalityText(title)) return "unknown";
  if (mobility && (isAutomotiveText(title) || (!hospitality && !software))) return "mobility";
  if (hospitality) return "hospitality";
  if (software) return "software";
  return "unknown";
}

function isEditorialPublisherText(value: string): boolean {
  const normalized = value.toLowerCase();
  if (/\b(?:news|journalism|journalist|editorial|publication|publisher|magazine|media outlet)\b/.test(normalized)) return true;
  const editorialSignals = ["culture", "lifestyle", "entertainment", "music", "sport", "sports", "shows", "events", "community stories"];
  return editorialSignals.filter((signal) => normalized.includes(signal)).length >= 2;
}

function isOutdoorApparelText(value: string): boolean {
  const hasApparel = /\b(?:clothing|apparel|outerwear|jackets|fleece|footwear|worn wear)\b/i.test(value);
  const hasOutdoorContext = /\b(?:outdoor|climbing|hiking|trail|surf|ski|snow|gear|packs)\b/i.test(value);
  return hasApparel && hasOutdoorContext;
}

function isVehicleRentalText(value: string): boolean {
  return /\b(?:rental|rentals|rent|hire|booking|fleet|fleets)\b/i.test(value)
    && /\b(?:vehicle|vehicles|car|cars|motorcycle|motorcycles|bike|bikes|mobility)\b/i.test(value);
}

function isAutomotiveText(value: string): boolean {
  return /\b(?:motorcycles?|automotive|vehicle ownership|car ownership|car hire|car rental|car dealership|bike maintenance|fleet management|mobility services|vehicles? for sale|electric vehicles?|motorbike|motorbikes)\b/i.test(value)
    || (/\b(?:vehicles?|cars?|bikes?|mobility)\b/i.test(value)
      && /\b(?:models?|dealers?|ownership|maintenance|test drive|driving|riding|ride|drivers|riders|lease)\b/i.test(value));
}

function isFoodHospitalityText(value: string): boolean {
  // "resort wear" is fashion, not a resort hotel; an ecommerce "menu"
  // is navigation, not a food menu.
  const withoutResortWear = value.replace(/\bresort wear\b/gi, " ");
  return /\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|brasseries?|patisserie|pâtisserie|dining room|chefs?|cuisine|hotels?|resorts?|hospitality|hotel guests|guest rooms|room reservations|afternoon tea|sunday roast)\b/i.test(withoutResortWear)
    || /\b(?:seasonal menu|restaurant menu|food menu|dishes)\b/i.test(value);
}

function publicHostname(value: string | undefined): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.hostname.toLowerCase() : "";
  } catch { return ""; }
}

function optionalUrl(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new DomainValidationError("publicReferenceUrl must be a URL");
  const text = value.trim();
  if (!text) return undefined;
  try {
    const url = new URL(text);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("unsafe");
    return url.toString();
  } catch {
    throw new DomainValidationError("publicReferenceUrl must be a valid public HTTP(S) URL");
  }
}
