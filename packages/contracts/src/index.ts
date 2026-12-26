export type WorkspaceRole = "owner" | "member";

/** Structured media provenance (server-only): owner upload,
 *  validated brand photo, labelled stock, AI-generated, or
 *  explicit detached/text-only. Caption text never sets this. */
export type MediaSourceDto = "owner" | "brand" | "stock" | "ai" | "none";
export const MEDIA_SOURCE_VALUES: readonly MediaSourceDto[] =
  ["owner", "brand", "stock", "ai", "none"];

export interface ExternalIdentity {
  provider: string;
  subject: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
}

export interface AccountDto {
  id: string;
  email?: string;
  displayName?: string;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface BrandDto {
  id: string;
  workspaceId: string;
  name: string;
  publicSourceUrl?: string;
  publicProfileUrl?: string;
  archivedAt?: string;
}

export interface CreateWorkspaceWithBrandRequest {
  workspaceName: string;
  brandName: string;
  publicSourceUrl?: string;
  publicProfileUrl?: string;
}

export interface CreateWorkspaceWithBrandResponse {
  workspace: WorkspaceDto;
  brand: BrandDto;
}

export interface CreateBrandRequest {
  brandName: string;
  publicSourceUrl?: string;
  publicProfileUrl?: string;
}

export interface SessionResponse {
  account: AccountDto;
  workspaces: WorkspaceDto[];
}

export type BrandBrainFieldState = "inferred" | "confirmed" | "stale";
export type BrandBrainSection =
  | "identity"
  | "positioning"
  | "audience"
  | "voice"
  | "content-strategy"
  | "goals"
  | "boundaries";

export interface BrandBrainFieldDto {
  id: string;
  workspaceId: string;
  brandId: string;
  section: BrandBrainSection;
  fieldKey: string;
  value: string;
  state: BrandBrainFieldState;
  sourceIds: string[];
  /** Source sentence this field was derived from, kept apart from the clean value. */
  evidenceQuote?: string;
  confidence?: "high" | "medium" | "low";
  version: number;
  updatedAt: string;
  confirmedByAccountId?: string;
  /** Typed fact binding (additive): slot/item/value/provenance/
   *  confirmedBy derived server-side; Suggested => confirmedBy null. */
  typedFact?: {
    slot: string; item: string; value: string;
    provenance: {
      source: string; evidence: string; date?: string;
      attribution?: string; matchScore?: number; placeId?: string;
      channel?: string; town?: string;
    };
    confirmedBy: "owner" | null;
    state: "Suggested" | "Confirmed" | "Unknown";
  };
}

export interface PutBrandBrainFieldRequest {
  section: BrandBrainSection;
  value: string;
  /** 0 requires the field to be absent; a positive number requires an exact existing version. */
  expectedVersion?: number;
  /** Server-issued confirmation candidate (service/price/claim split).
      Optional for legacy UI: server derives candidates from the
      stored Suggested value; forged/stale IDs are rejected. */
  confirmationCandidateId?: string;
  confirmationCandidateRevision?: string;
  confirmationChannel?: "generic" | "bulk" | "residual" | "manual" | "ask" | "legacy" | "explicit-approval";
  explicitApproval?: boolean;
  provenance?: string;
  substantiation?: string;
}

export type GuidedBrandObjective =
  | "grow-audience"
  | "build-authority"
  | "generate-leads"
  | "build-community"
  | "promote-offer";

export interface BuildBrandBrainRequest {
  primaryObjective?: GuidedBrandObjective;
  publicReferenceUrl?: string;
  /** Inspect only this stored public source, using its original Brand lineage. */
  publicReferenceSourceId?: string;
  ownerBoundary?: string;
}

export interface BrandBrainBuildResponse {
  brain: BrandBrainFieldDto[];
  generatorStatus: "generated" | "unavailable";
  /** Explicit analysis state (additive): blocked/unreadable analysis is
   *  "unavailable" with analysisRetry true — never a silent orphan. */
  analysis?: "analyzed" | "unavailable";
  analysisRetry?: boolean;
  analysisMessage?: string;
  proposedCount: number;
  skippedConfirmedCount: number;
  sourceIds: string[];
  /** Stage 2 blocked-only Google Places fallback summary (additive;
   *  absent when disabled/readable). Suggested only, never confirmed. */
  placesFallback?: {
    status: "disabled" | "no-match" | "branch-pick" | "suggested" | "cap-exceeded" | "api-error";
    mode: "mock-shadow" | "live" | "disabled";
    query: string;
    attribution: string;
    branchOptions: Array<{ placeId: string; name: string; address: string; locality?: string; town?: string; country?: string; category: string; score: number }>;
    /** Top accepted Places match + extracted town (additive). */
    matchScore?: number;
    /** Town only past the Slice 3 confidence gate (>=80 or
     *  corroborated); gated towns are townResidual candidates. */
    town?: string;
    confidenceGate?: { townContactAllowed: boolean;
      reason: "high-score" | "corroborated" | "owner-picked" | "low-score" | "town-conflict";
      score: number; threshold: number; town?: string; websiteTown?: string;
      candidates: string[] };
    townResidual?: { candidates: string[];
      reason: "high-score" | "corroborated" | "owner-picked" | "low-score" | "town-conflict";
      attribution: string };
    placeId?: string;
    /** Places billing usage this onboarding: Pro identify +
     *  Enterprise contact only when needed (cache hit = 0). */
    usage?: { date: string; proCalls: number; enterpriseCalls: number;
      cacheHits: number; totalCalls: number; enterpriseReason?: string;
      /** Shared Enterprise usage receipt (UTC): month/day counts vs
       *  hard cap 900/month, no daily cap, remaining, reason. Counts
       *  null only when the persistent counter was unavailable
       *  (Enterprise failed closed; Pro/manual continued). */
      receipt?: { month: string; date: string;
        enterpriseMonthCalls: number | null; enterpriseDayCalls: number | null;
        enterpriseMonthlyCap: number; enterpriseDailyCap: number | null;
        enterpriseMonthRemaining: number | null; enterpriseDayRemaining: number | null;
        reason: string; counter: "persistent" | "in-memory" | "unavailable" } };
    typedFacts?: NonNullable<BrandBrainFieldDto["typedFact"]>[];
    autoConfirmed: [];
    manualContinues: true;
    attempted: boolean;
    attemptCount: number;
    retryOf: "blocked-crawl" | "contact-missing";
    reason?: "no-match" | "api-error" | "cap-exceeded";
  };
}

export type BrandDnaReadinessStatus = "ready" | "needs-enrichment";
export type BrandDnaReadinessGap = "business" | "offerings" | "audience" | "positioning" | "topics" | "boundaries" | "geography" | "sector";
export type BrandDnaReadinessAction =
  | { type: "add-source"; prompt: string; acceptedSource: "website" | "public-link" }
  | { type: "confirm-field"; fieldKey: string; prompt: string }
  | { type: "confirm-none"; fieldKey: "boundaries.excluded-topics"; prompt: string };

export interface BrandDnaReadinessResponse {
  status: BrandDnaReadinessStatus;
  /** Distinct from idea-search readiness: the fields generation actually requires. */
  generationReady: boolean;
  generationGaps: string[];
  score: number;
  brandIntelligenceScore: number;
  evidenceCoverage: number;
  confidence: number;
  gaps: BrandDnaReadinessGap[];
  nextAction?: BrandDnaReadinessAction;
  evaluatedAt: string;
}

export type KnowledgeSourceType = "url" | "website" | "document" | "note" | "pasted" | "research" | "product";
export type KnowledgeSourceStatus = "active" | "disabled" | "replaced" | "removed" | "quarantined" | "failed";

export interface KnowledgeSourceDto {
  id: string;
  workspaceId: string;
  brandId: string;
  type: KnowledgeSourceType;
  status: KnowledgeSourceStatus;
  title?: string;
  sourceUrl?: string;
  contentType?: string;
  sizeBytes?: number;
  contentHash?: string;
  hasPrivateContent: boolean;
  createdAt: string;
  updatedAt: string;
  removedAt?: string;
}

export interface CreateKnowledgeSourceRequest {
  type: KnowledgeSourceType;
  title?: string;
  url?: string;
  content?: string;
  contentType?: string;
  sizeBytes?: number;
  contentHash?: string;
}

export interface PublicSignalDto {
  id: string;
  title: string;
  summary?: string;
  sourceUrl: string;
  duplicateKey: string;
  platform: string;
  publisher?: string;
  author?: string;
  publishedAt?: string;
  retrievedAt: string;
  provider: string;
  providerVersion?: string;
  contentHash?: string;
  createdAt: string;
  updatedAt: string;
}

export type OpportunityStatus = "new" | "saved" | "ignored" | "developing";
export type OpportunityAction = "save" | "ignore" | "develop";

export interface OpportunityScoresDto {
  relevance: number;
  evidence: number;
  novelty: number;
  timeliness: number;
  brandAuthority: number;
  audienceFit: number;
  overall: number;
  scoringVersion: string;
}

export interface OpportunityDetailsDto {
  topic: string;
  proposedAngle: string;
  hook: string;
  targetAudience: string;
  objective: string;
  recommendedFormat: string;
  recommendedChannel: string;
  supportingSourceIds: string[];
  confidence: number;
  expiresAt?: string;
  estimatedEffort: "low" | "medium" | "high";
  intelligenceVersion?: number;
}

export interface OpportunityIntelligenceDto {
  schemaVersion: "2";
  id: string;
  workspaceId: string;
  brandId: string;
  title: string;
  sanitizedSummary: string;
  whyNow: string;
  brandReason: string;
  audienceReason: string;
  proposedAngle: string;
  hook?: string;
  targetAudience?: string;
  objective?: string;
  recommendedFormat?: string;
  recommendedChannel?: string;
  evidence: {
    signalIds: string[];
    sourceCount: number;
    independentPublisherCount: number;
    sourceClasses: string[];
    confidence: number;
    confidenceLabel: "High" | "Medium" | "Emerging";
  };
  scores: {
    brandFit: number;
    audienceNeed: number;
    evidenceStrength: number;
    trendMomentum: number;
    originality: number;
    actionability: number;
    expectedBrandPerformance: number;
    freshness: number;
    authority: number;
    learningValue: number;
    duplicationPenalty: number;
    saturationPenalty: number;
    weakProvenancePenalty: number;
    manipulationRiskPenalty: number;
    brandBoundaryRiskPenalty: number;
    overexposurePenalty: number;
    lowConfidencePenalty: number;
    recentRejectionSimilarityPenalty: number;
    overall: number;
    rankingVersion: string;
  };
  explanation: {
    whyRecommended: string;
    evidenceSummary: string;
    brandFitReason: string;
    uncertainty?: string;
    userControl: string;
  };
  provenance: {
    snapshotVersion: string;
    planVersion: string;
    hunterRunId: string;
    rankingVersion: string;
    eeiVersion: string;
  };
  createdAt: string;
}

export interface BrandOpportunityDto {
  id: string;
  workspaceId: string;
  brandId: string;
  title: string;
  rationale: string;
  whyNow: string;
  developmentDirection: string;
  status: OpportunityStatus;
  signalIds: string[];
  evidenceSources?: Array<Pick<PublicSignalDto, "id" | "title" | "summary" | "sourceUrl" | "publisher" | "publishedAt" | "retrievedAt" | "provider">>;
  scores: OpportunityScoresDto;
  brandContextVersion: string;
  details?: OpportunityDetailsDto;
  intelligence?: OpportunityIntelligenceDto;
  createdAt: string;
  updatedAt: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  code: string;
  correlationId?: string;
}

export type ContentDevelopmentType = "carousel" | "reel";
export type CarouselStructure = "aida" | "pas" | "listicle" | "case-study" | "story" | "comparison";
export type CarouselSlideRole = "hook" | "attention" | "interest" | "desire" | "problem" | "agitation" | "solution" | "list-item" | "context" | "challenge" | "approach" | "result" | "story-beat" | "comparison" | "evidence" | "insight" | "cta";
export type ReelSceneRole = "hook" | "problem" | "insight" | "evidence" | "solution" | "cta" | "story-beat";

export interface ContentDevelopmentLineageDto {
  ideaId: string;
  angleId: string;
  supportingClaimIds: string[];
}

export interface ProductionCarouselSlideDto {
  id: string;
  role: CarouselSlideRole;
  headline: string;
  body: string;
  imageAssetId?: string;
  supportingClaimIds: string[];
}

export interface ProductionCarouselProjectDto {
  schemaVersion: 1;
  format: "carousel";
  structure: CarouselStructure;
  coverHook: string;
  caption: string;
  cta: string;
  slides: ProductionCarouselSlideDto[];
  supportingClaimIds: string[];
}

export interface ProductionReelSceneDto {
  id: string;
  role: ReelSceneRole;
  startSecond: number;
  endSecond: number;
  visual: string;
  onScreenText: string;
  voiceover: string;
  supportingClaimIds: string[];
}

export interface ProductionReelProjectDto {
  schemaVersion: 1;
  contentType: "reel";
  title: string;
  hook: string;
  targetDurationSeconds: number;
  caption: string;
  cta: string;
  scenes: ProductionReelSceneDto[];
  supportingClaimIds: string[];
}

export type ProductionContentProjectDto = ProductionCarouselProjectDto | ProductionReelProjectDto;

export interface StructuredContentDevelopmentDto {
  schemaVersion: 1;
  lineage: ContentDevelopmentLineageDto;
  contentType: ContentDevelopmentType;
  recommendationRationale: string;
  project: ProductionContentProjectDto;
}

export interface SimpleReviewSummaryDto{status:"needs-review"|"ready";contentType:"image"|"carousel"|"reel"|"video"|"text";title:string;itemCount:number;approvedAssetVersionId?:string;previewUrls:string[];quality:{status:"unchecked"|"passed"|"blocked";blockingIssues:number}}
export interface SimplePublishReadinessDto{status:"needs-review"|"needs-destination"|"ready"|"scheduled";destination?:{channel:string;accountRef:string;displayName:string;health:"connected"|"reconnect-required"|"disabled"};scheduledFor?:string;reason?:string}
export interface SimplePublishResultDto{status:"not-started"|"approved"|"publishing"|"processing"|"published"|"failed";publishCommandId?:string;publishId?:string;publishedUrl?:string;failureReason?:string;publishedAt?:string}
export interface SimplePerformanceMetricDto{name:string;status:"available"|"unavailable";value?:number;capturedAt:string;reason?:string}
export interface SimpleAdvancedLinkDto{key:"media-editor"|"approval-history"|"publishing-details"|"performance-details";label:string;href:string}
export type BrandNotificationKind="approval-required"|"publishing-failed"|"connection-reconnect-required";
export interface BrandNotificationDto{id:string;kind:BrandNotificationKind;brandId:string;occurredAt:string;source:{type:"content-review"|"publish-command"|"channel-account";id:string};context:{campaignId?:string;assetId?:string;channel?:string;accountRef?:string;failureReason?:string}}
export interface BrandNotificationsDto{brandId:string;items:BrandNotificationDto[]}
export interface SimpleReviewPublishResultsDto{brandId:string;campaignId:string;assetId:string;review:SimpleReviewSummaryDto;publish:SimplePublishReadinessDto;result:SimplePublishResultDto;performance:{status:"waiting"|"available";metrics:SimplePerformanceMetricDto[]};advancedLinks:SimpleAdvancedLinkDto[]}

export type MetaMcpToolName="publish_reel"|"publish_carousel"|"publish_image"|"get_publish_status"|"get_instagram_insights";
export type InstagramPublishToolInput={brandId:string;publishCommandId:string};
export type GetPublishStatusToolInput={brandId:string;publishCommandId:string};
export type GetInstagramInsightsToolInput={brandId:string;publishedPostId:string};
export type MetaMcpToolInputMap={publish_reel:InstagramPublishToolInput;publish_carousel:InstagramPublishToolInput;publish_image:InstagramPublishToolInput;get_publish_status:GetPublishStatusToolInput;get_instagram_insights:GetInstagramInsightsToolInput};
export type InstagramPublishToolResult={publishCommandId:string;status:"approved"|"publishing"|"processing"|"published"|"failed";containerId?:string;publishId?:string;publishedUrl?:string;failureReason?:string};
export type InstagramInsightValue={name:string;status:"available"|"unavailable";value?:number;reason?:string;capturedAt:string};
export type GetInstagramInsightsToolResult={publishedPostId:string;metrics:InstagramInsightValue[]};
export type MetaMcpToolResultMap={publish_reel:InstagramPublishToolResult;publish_carousel:InstagramPublishToolResult;publish_image:InstagramPublishToolResult;get_publish_status:InstagramPublishToolResult;get_instagram_insights:GetInstagramInsightsToolResult};
export interface MetaMcpToolDefinition{name:MetaMcpToolName;description:string;inputSchema:{type:"object";additionalProperties:false;required:readonly string[];properties:Record<string,{type:"string";minLength:number;maxLength:number}>}}

export type CommandSearchResultKind = "brand" | "campaign" | "content-asset";

export interface CommandSearchResultDto {
  kind: CommandSearchResultKind;
  id: string;
  brandId: string;
  brandName: string;
  label: string;
  detail: string;
  href: string;
  campaignId?: string;
}

export interface CommandSearchResponse {
  query: string;
  scope: { brandId?: string };
  results: CommandSearchResultDto[];
}

export { formatEditorialBrief, normalizeEditorialBrief, readEditorialBrief, readEditorialBriefFromPremise, type EditorialBrief, type EditorialDraftScope, type EditorialRestrictions } from "./editorial-brief";

export type HunterDiagnosticStage = "no-source-plan" | "search-empty" | "judgment-unavailable" | "no-candidates" | "quality-filter" | "ranking-filter" | "record-filter" | "found";
export type HunterQualityExclusion = "missing-evidence" | "brand-boundary" | "repeat" | "below-quality-floor" | "diversity-or-limit";
/** Provider-agnostic counts only. No raw search text, errors or source addresses. */
export interface HunterRunDiagnostics {
  stage: HunterDiagnosticStage;
  fetchedCount: number;
  scoredCount: number;
  qualityFilteredCount: number;
  rankingFilteredCount: number;
  recordFilteredCount: number;
  qualityExclusions?: Partial<Record<HunterQualityExclusion, number>>;
}

export { META_PUBLISHING_CHANNELS, automaticPublishingBlock, automaticPublishingMediaBlock, publishingCapabilityFor, publishingTypeForFormat, type PublishingFormat, type PublishingTransport } from "./publishing-capabilities";

/** Instagram shares both singular and plural Reel permalinks. Drop tracking parameters. */
export function instagramReelShortcode(input: unknown): string | undefined {
  if (typeof input !== "string" || input.length > 2000) return undefined;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || !["www.instagram.com", "instagram.com"].includes(url.host) ||
      url.username || url.password) return undefined;
    return /^\/(?:[A-Za-z0-9._]+\/)?reels?\/([A-Za-z0-9_-]{1,100})\/?$/.exec(url.pathname)?.[1];
  } catch { return undefined; }
}


export type HomeLinkAnalysis =
  | { status: "unavailable"; message: string }
  | {
    status: "read";
    source: { url: string; label: string; retrievedAt: string };
    evidence: { kind: "page-text" | "post-description" | "video-description" | "video-title"; excerpt: string };
    suggestion: { format: "carousel" | "reel"; title: string; reason: string };
  };

/** Private first-week preview, admitted and version-bound by the API.
 * No generated imagery, prices or inferred facts in this initial shadow slice. */
export interface FirstWeekPostDto {
  cardId: string; requestId: string; template: string; label: string;
  format: "post"; day: string; headline: string; caption: string; why: string; cta: string;
  styleId: "clean" | "playful" | "bold";
  palette: { bg: string; fg: string; accent: string };
}
export type FirstWeekPlanDto = {mode: "authoritative"; brandId: string; revision: string; posts: FirstWeekPostDto[]; reason?: string};
