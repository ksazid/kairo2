import type { BrandBrainActivationInput } from "./brand-brain-view-model";
import type { BrandBrainField, DiscoveryTopic } from "./brand-brain";
import { SECTOR_TAP_OPTIONS } from "./value-first";
import type { SectorBrandBrain } from "@kairo/domain/sector-brand-brain";
import type { ResidualQuestion } from "@kairo/domain/brand-brain-wiring";
import { evaluateClaimText, isClaimFieldKey } from "@kairo/domain/brand-brain-wiring";

export interface BrandDiscoveryPlanData {
  schemaVersion: "1";
  workspaceId: string;
  brandId: string;
  revision: number;
  planVersion: string;
  snapshotVersion: string;
  state: "initial" | "customized";
  topics: Array<{ id: string; name: string; priority: "High" | "Medium"; audience: string; entities: string[]; sourceClasses: string[] }>;
  excludedTopics: string[];
  updatedAt: string | null;
}

export interface BrandDiscoveryRunData {
  runId: string;
  completedAt: string;
  valuableDiscoveries: number;
  newTopicClusters: number;
  weakSignalsFiltered: number;
}

export interface BrandBrainRuntimeData extends BrandBrainActivationInput {
  intelligenceSnapshot?: {
    snapshotVersion: string;
    performanceMemory: Array<{ learningId: string; statement: string; interpretation: string; confidence: number; decidedAt: string }>;
  };
  discoveryPlan?: BrandDiscoveryPlanData;
  /** False only when a user-customized plan intentionally remains pinned to its earlier brand details snapshot. */
  discoveryPlanCurrent?: boolean;
  discoveryRun?: BrandDiscoveryRunData | null;
  schedule?: { nextRunAt: string } | null;
  /** Specificity wiring: sector Brand Brain evaluated from live
   *  fields + named residual questions (max 3). API consumer surface;
   *  answering confirms geography/offers/services for drafts. */
  brandBrain?: SectorBrandBrain;
  residualQuestions?: ResidualQuestion[];
  /** ADR-001 P6 server draft plan (flag ON only; absent = parity).
   *  Minimum confirmed facts, max 3 taps + 3 residuals, 3 drafts. */
  draftPlan?: {
    ready: boolean;
    allowedFacts: string[];
    excluded: string[];
    taps: Array<{ slot: string; fieldKey: string; value?: string }>;
    residuals: Array<{ slot: string; fieldKey: string; question: string; priority: number; state: string }>;
    queuedResidualCount: number;
    drafts: Array<{ angle: string; headline: string; caption: string; factsUsed: string[] }>;
  };
}

export interface BrandSourceUi {
  id: string;
  title: string;
  type: string;
  status: string;
  detail: string;
  synced: string;
  sourceUrl?: string;
}

export interface BrandLearningUi {
  id: string;
  title: string;
  detail: string;
  evidence: string;
  effect: string;
}

const FIELD_DEFS: Array<{ key: string; label: string; description: string; section: string; candidates: string[] }> = [
  { key: "category", label: "Category", description: "What your Brand does", section: "identity", candidates: ["identity.category", "identity.sector", "identity.description"] },
  { key: "sector", label: "Brand sector", description: "The subject area Kairo uses to choose sources and check relevance", section: "identity", candidates: ["identity.sector-pack-id"] },
  { key: "offerings", label: "Products & services", description: "What you provide", section: "identity", candidates: ["identity.products-services", "identity.offers"] },
  { key: "audience", label: "Primary audience", description: "Who you serve", section: "audience", candidates: ["audience.primary"] },
  { key: "positioning", label: "Positioning", description: "Why you are meaningfully different", section: "positioning", candidates: ["positioning.value-proposition", "positioning.differentiation", "positioning.market-position"] },
  { key: "voice", label: "Voice", description: "How your Brand communicates", section: "voice", candidates: ["voice.tone", "voice.vocabulary"] },
  { key: "content", label: "Content focus", description: "What you should talk about", section: "content-strategy", candidates: ["content.pillars", "content.preferred-topics", "content.core-topics", "content.authority-areas"] },
  { key: "visual-direction", label: "Visual direction", description: "How content should look and feel", section: "content-strategy", candidates: ["content.visual-direction"] },
  { key: "goals", label: "Primary objective", description: "What content should accomplish", section: "goals", candidates: ["goals.objectives"] },
  { key: "boundaries", label: "Boundaries", description: "Topics and claims Kairo must avoid", section: "boundaries", candidates: ["boundaries.excluded-topics", "boundaries.claims-to-avoid", "boundaries.prohibited-subjects", "boundaries.owner-directive"] },
  // Deep grounding fields: what makes generation sound like this business.
  { key: "language", label: "Language & dialect", description: "Language posts should use, including dialect", section: "identity", candidates: ["identity.language"] },
  { key: "signature", label: "Signature phrases", description: "Phrases customers recognise as you", section: "voice", candidates: ["voice.vocabulary"] },
  { key: "never-say", label: "Never-say words", description: "Words and claims Kairo must never use", section: "voice", candidates: ["voice.prohibited-wording"] },
  { key: "examples", label: "Approved examples", description: "Your best past captions, for voice only", section: "voice", candidates: ["voice.examples"] },
  { key: "offers", label: "Offers & prices", description: "Only confirmed offers may be published", section: "identity", candidates: ["identity.offers"] },
  { key: "geography", label: "Location & service area", description: "Where you are and who you serve locally", section: "identity", candidates: ["identity.geography"] },
  { key: "pains", label: "Customer pains", description: "Problems and objections customers raise", section: "audience", candidates: ["audience.pains"] },
  { key: "motivations", label: "Why customers choose you", description: "Review themes in customers' words", section: "audience", candidates: ["audience.motivations"] },
  { key: "terminology", label: "Product terminology", description: "Exact names, spelled your way", section: "content-strategy", candidates: ["content.terminology"] },
  { key: "competitors", label: "Competitors to watch", description: "Format awareness, never copying", section: "content-strategy", candidates: ["content.competitors-watchlist"] },
];

export function projectRuntimeFields(input?: BrandBrainRuntimeData): BrandBrainField[] {
  if (!input) return FIELD_DEFS.map((definition) => emptyField(definition));
  const activation = new Map(input.fields.map((field) => [field.fieldKey, field] as const));
  const sources = new Map(input.sources.map((source) => [source.id, source] as const));
  // The same long value copied into many fields is the onboarding template
  // failure mode, not evidence for each field.
  const chooseSource = (definition: typeof FIELD_DEFS[number]) => {
    const candidates = definition.candidates
      .map((key) => input.brain.find((field) => field.fieldKey === key && field.state !== "stale"))
      .filter(Boolean);
    // A placeholder candidate (e.g. excluded-topics template) must not shadow
    // a real captured value in a later candidate (claims-to-avoid).
    return candidates.find((field) => !isPlaceholderValue(field!.value, definition)) ?? candidates[0];
  };
  const chosenValues = FIELD_DEFS.map((definition) => chooseSource(definition)?.value);
  const valueCounts = new Map<string, number>();
  for (const value of chosenValues) {
    const normalized = normalizeValue(value ?? "");
    if (normalized.length >= 24) valueCounts.set(normalized, (valueCounts.get(normalized) ?? 0) + 1);
  }
  return FIELD_DEFS.map((definition) => {
    const source = chooseSource(definition);
    if (!source) {
      const suggestion = definition.key === "sector" && input.sectorClassification?.candidatePackIds.length === 1
        ? input.sectorClassification.candidatePackIds[0] : undefined;
      return suggestion ? { ...emptyField(definition), value: suggestion, evidence: ["Suggested from Brand context; confirm before finding ideas"] } : emptyField(definition);
    }
    const meta = activation.get(source.fieldKey);
    const evidence = [
      ...(source.evidenceQuote && source.evidenceQuote !== source.value ? [`“${source.evidenceQuote}”`] : []),
      ...source.sourceIds.map((sourceId) => sourceLabel(sources.get(sourceId))).filter(Boolean) as string[],
    ];
    // Placeholder/template values are never source-backed or high confidence,
    // however the upstream metadata labelled them.
    const placeholder = isPlaceholderValue(source.value, definition)
      || (valueCounts.get(normalizeValue(source.value)) ?? 0) >= 3;
    if (placeholder) {
      return {
        key: definition.key,
        fieldKey: source.fieldKey,
        section: source.section,
        version: source.version,
        label: definition.label,
        description: definition.description,
        value: source.value,
        state: "review",
        evidence: ["No evidence yet"],
        origin: "unknown",
        confidence: "unknown",
      };
    }
    // "Source backed" requires a resolvable evidence source, not just a claim
    // in metadata or a dangling source id.
    const claimedOrigin = meta?.origin ?? (source.state === "confirmed" ? "user-confirmed" : source.sourceIds.length ? "source-backed" : "ai-inferred");
    const origin = claimedOrigin === "source-backed" && !evidence.length ? "ai-inferred" : claimedOrigin;
    const claimedConfidence = source.confidence ?? meta?.confidence.level ?? (source.state === "confirmed" || evidence.length ? "high" : "medium");
    const confidence = origin !== "source-backed" && origin !== "user-confirmed" && claimedConfidence === "high" ? "medium" : claimedConfidence;
    // Claim parity (Slice 4): an unconfirmed description/
    // positioning claim failing the claim gate displays only as
    // review/Suggested residual with the reason, never as fact;
    // a repaired claim displays the repaired wording.
    const claim = source.state !== "confirmed" && isClaimFieldKey(source.fieldKey)
      ? evaluateClaimText(source.value, { fieldKey: source.fieldKey }) : undefined;
    const claimRejected = claim?.verdict === "reject";
    const state = claimRejected ? "review" : definition.key === "sector" && input.sectorClassification?.status !== "ready" ? "review" : source.state === "confirmed" ? "confirmed" : meta?.weak || confidence === "low" ? "review" : "suggested";
    return {
      key: definition.key,
      fieldKey: source.fieldKey,
      section: source.section,
      version: source.version,
      label: definition.label,
      description: definition.description,
      value: claim?.verdict === "repair" && claim.value ? claim.value : source.value,
      state,
      evidence: claimRejected
        ? [`Suggested — needs owner confirmation (${claim.reasons.join(", ")}); not shown as fact`, ...evidence]
        : evidence.length ? [...new Set(evidence)] : [origin === "user-confirmed" ? "Owner confirmed" : "AI inferred"],
      origin: claimRejected ? "ai-inferred" : origin,
      confidence: claimRejected ? "low" : confidence,
    };
  });
}

export const BRAND_SECTOR_OPTIONS = SECTOR_TAP_OPTIONS;

export function brandSectorLabel(value: string): string {
  return BRAND_SECTOR_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

export function projectRuntimeTopics(input?: BrandBrainRuntimeData): DiscoveryTopic[] {
  return (input?.discoveryPlan?.topics ?? []).map((topic) => ({
    id: topic.id,
    name: topic.name,
    priority: topic.priority,
    audience: topic.audience,
    entities: topic.entities,
    sources: topic.sourceClasses,
  }));
}

export function projectRuntimeSources(input?: BrandBrainRuntimeData): BrandSourceUi[] {
  return (input?.sources ?? []).map(projectBrandSource);
}

export function projectBrandSource(source: BrandBrainActivationInput["sources"][number]): BrandSourceUi {
  const sourceUrl = source.hasPrivateContent ? undefined : publicSourceLink(source.sourceUrl);
  return {
    id: source.id,
    title: source.title?.trim() || host(sourceUrl) || `${source.type} source`,
    type: source.type,
    status: source.status,
    detail: sourceUrl ?? (source.hasPrivateContent ? "Private Brand evidence" : "No public link available"),
    synced: source.updatedAt && Number.isFinite(Date.parse(source.updatedAt)) ? formatTimestamp(source.updatedAt) : "Not recorded",
    ...(sourceUrl ? { sourceUrl } : {}),
  };
}

function publicSourceLink(value?: string): string | undefined {
  try {
    const url = new URL(value ?? "");
    const host = url.hostname.toLowerCase();
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return undefined;
    // Keep evidence links to named public web hosts, not intranet or IP literals.
    if (!host.includes(".") || /^[0-9.]+$/.test(host) || host === "localhost" || /\.(?:local|localhost|internal|test|invalid)$/.test(host)) return undefined;
    url.hash = "";
    return url.href;
  } catch { return undefined; }
}


export function projectRuntimeLearnings(input?: BrandBrainRuntimeData): BrandLearningUi[] {
  return (input?.intelligenceSnapshot?.performanceMemory ?? []).map((learning) => ({
    id: learning.learningId,
    title: learning.statement,
    detail: learning.interpretation,
    evidence: `${Math.round(learning.confidence * 100)}% confidence · accepted ${formatTimestamp(learning.decidedAt)}`,
    effect: "Used as guidance for future idea search and recommendations",
  }));
}

function emptyField(definition: (typeof FIELD_DEFS)[number]): BrandBrainField {
  return {
    key: definition.key,
    fieldKey: definition.candidates[0]!,
    section: definition.section,
    label: definition.label,
    description: definition.description,
    value: "Not known yet",
    state: "review",
    evidence: ["No evidence yet"],
    origin: "unknown",
    confidence: "unknown",
  };
}

/**
 * Evidence label shows where the evidence actually came from: title plus the
 * source host/path, never the title alone (a page title proves nothing about
 * which site backed the field). Private sources never expose their URL.
 */
function sourceLabel(source: BrandBrainRuntimeData["sources"][number] | undefined): string {
  if (!source) return "";
  const title = source.title?.trim();
  const location = source.hasPrivateContent ? "" : sourceLocation(source.sourceUrl);
  if (title && location) return `${title} · ${location}`;
  return title || location || source.type;
}

function sourceLocation(value?: string): string {
  const link = publicSourceLink(value);
  if (!link) return "";
  try {
    const url = new URL(link);
    const path = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
    return `${url.hostname.replace(/^www\./, "")}${path}`;
  } catch { return ""; }
}

function host(value?: string): string {
  if (!value) return "";
  try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function normalizeValue(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "");
}

const PLACEHOLDER_VALUES = new Set([
  "", "not known yet", "no evidence yet", "unknown", "n/a", "na", "none", "tbc",
  "to be confirmed", "to be determined", "placeholder", "coming soon",
  // Generic onboarding templates seen when extraction finds nothing.
  "what the brand offers", "customer questions", "useful advice",
  "relevant updates", "brand story", "products or services",
  "practical guidance", "customer value", "general audience",
  "target audience", "primary audience", "your audience", "your customers",
  "potential customers", "everyone", "anyone",
]);

const PLACEHOLDER_PATTERNS = [
  /^(?:people|customers|anyone|everyone) interested in (?:what|the brand|our|this)\b/,
  /^(?:to be|yet to be) (?:confirmed|determined|added|filled)\b/,
  /^lorem ipsum\b/,
  /no excluded topics identified in the public reference/,
  /business or organization website/,
  /\bto be confirmed\b/,
  /products or services described (?:on the brand website|in (?:the|its) public reference)/,
];

function isPlaceholderValue(value: string, definition: (typeof FIELD_DEFS)[number]): boolean {
  const normalized = normalizeValue(value ?? "");
  if (PLACEHOLDER_VALUES.has(normalized)) return true;
  if (normalized === normalizeValue(definition.label) || normalized === normalizeValue(definition.description)) return true;
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(normalized));
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
