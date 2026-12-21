import type { HunterRunDiagnostics, HunterDiagnosticStage, HunterQualityExclusion } from "@kairo/contracts";
import {
  prepareAgentInvocation,
  prepareToolRequest,
  type AgentRuntimePort,
  type DiscoveryEvidence,
  type JsonValue,
  type ToolGatewayPort,
  type NormalizedSourceDocument,
} from "@kairo/agent-contracts";
import type { DiscoveryService, OpportunityCandidateInput } from "@kairo/domain/discovery-service";
import {
  planSourceQueries,
  resolveBrandSourcePolicy,
  type BrandIntelligenceProfile,
  type DiscoverySourceDefinition,
} from "@kairo/domain/source-policy";
import { SECTOR_INTELLIGENCE_PACKS, selectSectorIntelligencePack } from "@kairo/domain/sector-packs";
import { isContaminatedTopic, isDemoSectorPackId } from "@kairo/domain/brand-discovery-plan";
import { DEFAULT_SOURCE_REGISTRY } from "@kairo/domain/source-registry";
import type { BrandIntelligenceTopicGraph } from "@kairo/domain/brand-intelligence";
import { evaluateManipulationRisk, type ManipulationRiskInput } from "@kairo/domain/eei";
import { confidenceLabelFor, prepareOpportunityIntelligence, type OpportunityIntelligence } from "@kairo/domain/opportunity-intelligence";
import {
  buildHunterScoreCalibrationSamples,
  evaluateHunterScoreCalibration,
  rankAndFilterHunterCandidates,
} from "./hunter-quality";
import { applyHunterEEIRerank, HUNTER_EEI_VERSION } from "./hunter-eei";
import { rankEvidenceHybrid } from "./hunter-hybrid-ranking";

export interface BrandContextProjection {
  workspaceId: string;
  brandId: string;
  contextVersion: string;
  brandName: string;
  positioning?: string;
  audience?: string;
  voice?: string;
  goals?: string;
  boundaries?: string;
}

export interface HunterJudgmentCandidate {
  sourceUrl: string;
  title: string;
  rationale: string;
  whyNow: string;
  developmentDirection: string;
  topic?: string;
  proposedAngle?: string;
  hook?: string;
  targetAudience?: string;
  objective?: string;
  recommendedFormat?: string;
  recommendedChannel?: string;
  confidence?: number;
  freshnessDays?: number;
  estimatedEffort?: "low" | "medium" | "high";
  engagementRisks?: ManipulationRiskInput;
  scores: {
    relevance: number;
    evidence: number;
    novelty: number;
    timeliness: number;
    brandAuthority: number;
    audienceFit: number;
  };
}

export interface HunterJudgmentOutput {
  candidates: HunterJudgmentCandidate[];
}

export interface HunterRunInput {
  accountId: string;
  brand: BrandContextProjection;
  /** Existing compatibility path. When supplied it takes precedence over sector-aware planning. */
  query?: string;
  /** Transient Brand-private projection; it is used for routing and never copied into shared source definitions. */
  intelligenceProfile?: BrandIntelligenceProfile;
  intelligenceGraph?: BrandIntelligenceTopicGraph;
  intelligenceVersion?: number;
  maxEvidence?: number;
  /** Changes the query rotation without weakening provenance or quality gates. */
  refreshSeed?: string;
  existingOpportunityTitles?: string[];
  snapshotVersion?: string;
  planVersion?: string;
  hunterRunId?: string;
  /** Shadow measurement control: single model attempt, no fallback,
   *  so retry/cost evidence stays comparable. Production never sets it. */
  disableModelFallback?: boolean;
  /** Low-readiness after owner 3 taps: guaranteed evergreen only,
   *  no external discovery/model spend, never a blocked 0. */
  evergreenOnly?: boolean;
}

export interface HunterRunResult {
  evidenceCount: number;
  candidateCount: number;
  opportunityCount: number;
  sourcesScanned: string[];
  degradedSources?: string[];
  diagnostics?: HunterRunDiagnostics;
}

export interface HunterFailureDiagnostic {
  phase: "discovery" | "enrichment" | "judgment";
  source: string;
  kind: string;
  statusCode?: number;
  providerCode?: "context-length" | "schema-rejected" | "model-unavailable" | "quota-exhausted" | "other";
  rateLimit?: { retryAfterSeconds?: number; remainingRequests?: number; remainingTokens?: number };
}

function boundedRateLimitHints(value: unknown): HunterFailureDiagnostic["rateLimit"] | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const hints = value as Record<string, unknown>;
  const bounded = (key: string, maximum: number): number | undefined => {
    const number = hints[key];
    return typeof number === "number" && Number.isFinite(number) && number >= 0 && number <= maximum
      ? number : undefined;
  };
  const retryAfterSeconds = bounded("retryAfterSeconds", 86_400);
  const remainingRequests = bounded("remainingRequests", 1_000_000_000);
  const remainingTokens = bounded("remainingTokens", 1_000_000_000);
  if (retryAfterSeconds === undefined && remainingRequests === undefined && remainingTokens === undefined) return undefined;
  return {
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(remainingRequests !== undefined ? { remainingRequests } : {}),
    ...(remainingTokens !== undefined ? { remainingTokens } : {}),
  };
}

export interface HunterOpportunityIntelligenceWriter {
  save(accountId: string, value: OpportunityIntelligence): Promise<void>;
}

interface ExecutableDiscoveryPlan {
  source: string;
  query: string;
  explicit: boolean;
}

const INTERNAL_FIELD_KEY = /\b(?:identity|audience|voice|boundaries|positioning|content|goals?)\.[a-z][a-z-]*\b/gi;
const INTERNAL_PACK_ID = /\b(?:capital-markets|development-bank|public-transport|public-safety|financial-regulation|planning-authority|taxi-cab|science-research|hospice-care|central-bank|government-public-service|banking-finance|construction-property|logistics-freight|energy-utilities|media-publishing|ngo-charity|arts-culture|fashion-retail|hotels-experiences|fitness-coaching|home-services|professional-services|real-estate|salons-spas|ai-technology|sector-pack-id)\b/gi;
/** Strip internal field keys / pack ids from any user-visible title,
 *  on every path (evergreen, fallback, model, RSS). */
export function sanitizeHunterTitle(value: string | undefined): string {
  return (value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|#0?38);/gi, "&").replace(/&(?:quot|#0?34);/gi, '"')
    .replace(/&(?:apos|#0?39);/gi, "'").replace(/&nbsp;/gi, " ")
    .replace(/[\u0000-\u001f\u007f\ufffd\u200b-\u200f\ufeff]/g, " ")
    .replace(/Ã©/g, "é").replace(/Ã¨/g, "è").replace(/â€™/g, "'").replace(/â€“|â€”/g, "—")
    .replace(INTERNAL_FIELD_KEY, " ").replace(INTERNAL_PACK_ID, " ")
    .replace(/\b(\w+)(\s+\1\b)+/gi, "$1")
    .replace(/\s*[:\-–—|]\s*(?=[:\-–—|]|$)/g, " ").replace(/^\s*[:\-–—|,]+\s*/, "")
    .replace(/\s+/g, " ").replace(/\s+([:,.!?])/g, "$1").trim().slice(0, 140);
}
/** Garbled scraped titles (nav pipe dumps, mojibake, entity remnants,
 *  concatenated tokens, symbol soup) are rejected, never saved. */
export function isGarbledHunterTitle(value: string | undefined): boolean {
  const raw = value ?? "";
  if (/[\ufffd\u0000-\u0008\u000e-\u001f]/.test(raw)) return true;
  if (/&[a-z]+;|&#\d+;/.test(raw) && !/&(?:amp|quot|apos|nbsp);/i.test(raw)) return true;
  const title = sanitizeHunterTitle(raw);
  if (title.length < 8) return true;
  if ((title.match(/\|/g) ?? []).length >= 2) return true;
  // Scraped artifacts: template keys (copy_Home), truncated fragments,
  // ALL-CAPS nav dumps, comma-separated menu lists, camelCase tokens.
  if (/\b\w+_\w+\b/.test(title)) return true;
  if (/(?:…|\.\.\.)\s*$/.test(raw.trim())) return true;
  if ((title.match(/,/g) ?? []).length >= 3) return true;
  const capsWords = title.split(/\s+/).filter((w) => /^[A-Z]{3,}$/.test(w.replace(/[^A-Za-z]/g, "")));
  if (capsWords.length >= 3) return true;
  if (title.split(/\s+/).some((w) => w.length > 18 && /[a-z][A-Z]/.test(w))) return true;
  if (/[Ãâ][\u0080-\u00bf€]/.test(title)) return true;
  const words = title.split(/\s+/).filter(Boolean);
  if (words.some((w) => w.length > 28)) return true;
  const letters = (title.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
  if (letters / Math.max(1, title.length) < 0.55) return true;
  if (words.length > 14) return true;
  if (/^questions?\b.*\bask\b.*:/i.test(title)) return true;
  if ((title.match(/:/g) ?? []).length >= 2) return true;
  if (/\b(?:creative brief|visual direction|target audience|call to action|home page|welcome to)\b/i.test(title)) return true;
  const vowelless = words.filter((w) => w.length >= 5 && !/[aeiouyà-ÿ]/i.test(w)).length;
  if (words.length >= 4 && vowelless / words.length > 0.4) return true;
  return false;
}
/** Sector correction invalidation for Hunter: when a demo pack is the
 *  confirmed sector, topics/pillars learned under a wrong sector
 *  (dining topics on a hotel, salon topics on a clinic, student
 *  topics on real estate) never anchor evergreen or external ideas. */
export function cleanDemoTopics(packId: string | undefined, topics: readonly string[] | undefined): string[] {
  const list = [...(topics ?? [])];
  if (!isDemoSectorPackId(packId)) return list;
  const pack = SECTOR_INTELLIGENCE_PACKS[packId as keyof typeof SECTOR_INTELLIGENCE_PACKS];
  const sectorText = `${packId} ${pack?.sector ?? ""}`;
  return list.filter((topic) => !isContaminatedTopic(topic, sectorText) && !isGarbledHunterTitle(topic));
}
export function normalizeHunterTitle(value: string): string {
  return sanitizeHunterTitle(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
/** Scraped audience sentences must never reach persistence whole:
 *  targetAudience is a short label (<=14 words, <=120 chars, cut on a
 *  word boundary), on every path (evergreen, fallback, model). */
export function truncateTargetAudience(value: string | undefined): string | undefined {
  const clean = sanitizeHunterTitle(value).replace(/[.;:,]+$/g, "").trim();
  if (!clean) return undefined;
  const words = clean.split(/\s+/).slice(0, 14);
  let out = words.join(" ");
  while (out.length > 120 && words.length > 1) { words.pop(); out = words.join(" "); }
  return out.slice(0, 120).trim() || undefined;
}
const TITLE_STOP = new Set(["a","an","and","are","as","at","be","by","for","from","how","in","is","it","of","on","or","the","to","what","with","your","you","our"]);
export function hunterTitleSimilarity(a: string, b: string): number {
  const tokens = (v: string) => new Set(normalizeHunterTitle(v).split(/\s+/).filter((t) => t.length > 2 && !TITLE_STOP.has(t)));
  const left = tokens(a); const right = tokens(b);
  if (!left.size || !right.size) return 0;
  const shared = [...left].filter((t) => right.has(t)).length;
  return shared / Math.max(left.size, right.size);
}
/** Near-duplicate = same idea reworded, not just exact title match.
 *  Threshold mirrors the domain materially-similar topic gate (0.70). */
export function isNearDuplicateHunterTitle(title: string, existing: readonly string[]): boolean {
  const key = normalizeHunterTitle(title);
  return existing.some((other) => normalizeHunterTitle(other) === key || hunterTitleSimilarity(title, other) >= 0.7);
}

export class HunterOrchestrator {
  constructor(
    private readonly tools: ToolGatewayPort,
    private readonly runtime: AgentRuntimePort,
    private readonly opportunities: Pick<DiscoveryService, "recordCandidate">,
    private readonly sourceRegistry: readonly DiscoverySourceDefinition[] = DEFAULT_SOURCE_REGISTRY,
    private readonly reportFailure?: (diagnostic: HunterFailureDiagnostic) => void,
    private readonly intelligenceWriter?: HunterOpportunityIntelligenceWriter,
  ) {}

  private diagnose(phase: HunterFailureDiagnostic["phase"], source: string, error: unknown): void {
    const kind = error && typeof error === "object" ? (error as { kind?: unknown }).kind : undefined;
    const statusCode = error && typeof error === "object" ? (error as { statusCode?: unknown }).statusCode : undefined;
    const providerCode = error && typeof error === "object" ? (error as { providerCode?: unknown }).providerCode : undefined;
    const rateLimit = error && typeof error === "object" ? (error as { rateLimit?: unknown }).rateLimit : undefined;
    const safeKind = typeof kind === "string" && ["unavailable", "rate-limited", "upstream", "invalid-response", "timeout"].includes(kind)
      ? kind : "unknown";
    const safeStatusCode = typeof statusCode === "number" && Number.isInteger(statusCode) && statusCode >= 400 && statusCode <= 599
      ? statusCode : undefined;
    const safeProviderCode = ["context-length", "schema-rejected", "model-unavailable", "quota-exhausted", "other"].includes(String(providerCode))
      ? providerCode as HunterFailureDiagnostic["providerCode"] : undefined;
    const safeRateLimit = safeStatusCode === 429 ? boundedRateLimitHints(rateLimit) : undefined;
    try { this.reportFailure?.({ phase, source, kind: safeKind, ...(safeStatusCode ? { statusCode: safeStatusCode } : {}), ...(safeProviderCode ? { providerCode: safeProviderCode } : {}), ...(safeRateLimit ? { rateLimit: safeRateLimit } : {}) }); } catch { /* Diagnostics must not fail the run. */ }
  }

  async runForAuthorizedBrand(input: HunterRunInput): Promise<HunterRunResult> {
    const maxEvidence = normalizeMaxEvidence(input.maxEvidence);
    if (input.evergreenOnly) {
      const evergreen = evergreenAnchoredCandidates(input);
      if (!evergreen.candidates.length) return { evidenceCount: 0, candidateCount: 0, opportunityCount: 0, sourcesScanned: [],
        diagnostics: emptyDiagnostics("no-candidates", 0) };
      return this.persistCandidates(input, evergreen.candidates, [...evergreen.evidence], new Map(), 0, 0, new Set(["low-readiness-evergreen"]), new Set());
    }
    const plans = executablePlans(input, this.sourceRegistry);
    if (!plans.length) {
      const evergreen = evergreenAnchoredCandidates(input);
      if (evergreen.candidates.length) return this.persistCandidates(input, evergreen.candidates, [...evergreen.evidence], new Map(), 0, 0, new Set(["no-source-plan"]), new Set());
      return { evidenceCount: 0, candidateCount: 0, opportunityCount: 0, sourcesScanned: [],
        diagnostics: emptyDiagnostics("no-source-plan", 0) };
    }
    const sourcesScanned = new Set<string>();

    // Source Registry/query planning owns the provider request ceilings. maxEvidence bounds the
    // evidence set sent to the model, not which relevant providers are allowed to participate.
    const maxResultsPerQuery = Math.max(2, Math.min(20, Math.ceil((maxEvidence * 2) / plans.length)));
    const discovered: DiscoveryEvidence[] = [];
    const degradedSources = new Set<string>();

    for (const plan of plans) {
      if (degradedSources.has(plan.source)) continue;
      sourcesScanned.add(plan.source);
      const toolRequest = prepareToolRequest({
        capability: "public-content-search",
        scope: { visibility: "global-public" },
        input: {
          query: plan.query,
          maxResults: maxResultsPerQuery,
          ...(plan.explicit && plan.source === "agent-reach" ? {} : { source: plan.source }),
        },
        timeoutMs: 20_000,
      });
      try {
        const discovery = await this.tools.invoke<DiscoveryEvidence[]>(toolRequest);
        discovered.push(...discovery.output);
      } catch (error) {
        // A provider is degraded for the rest of this run. Other providers continue; failure is
        // surfaced in the run result rather than fabricated as successful empty evidence.
        degradedSources.add(plan.source);
        this.diagnose("discovery", plan.source, error);
      }
    }

    const rankedEvidence = rankDiscoveryEvidence(uniqueEvidence(discovered), input).slice(0, maxEvidence);
    // Evergreen anchored ideas are the guaranteed base: computed
    // first, persisted first, and never replaced by external
    // evidence. External ideas only supplement them (below).
    const anchors = fallbackAnchors(input);
    // Evidence anchor only for demo sectors when evidence itself
    // carries a sector term: irrelevant evidence never anchors.
    const anchorItem = isDemoSectorPackId(anchors.packId)
      ? rankedEvidence.find((item) => {
          const tokens = fallbackTokens(`${item.title} ${item.summary ?? ""}`);
          return [...anchors.sector.keys()].some((stem) => tokens.some((t) => fallbackTokenMatches(t, stem)));
        }) : undefined;
    const evergreen = evergreenAnchoredCandidates(input, anchorItem?.sourceUrl);
    // External relevance is strict: Malta + sector + offer must all
    // match in the evidence itself. Anything looser never burns
    // fetch or model budget and never reaches persistence.
    const shortlisted = rankedEvidence
      .filter((item) => strictExternalMatch(item, anchors))
      .slice(0, HUNTER_MODEL_EVIDENCE_LIMIT);
    const enrichedDocuments = new Map<string, NormalizedSourceDocument>();
    const evidence: DiscoveryEvidence[] = [];
    for (const item of shortlisted) {
      try {
        const fetched = await this.tools.invoke<{ document: NormalizedSourceDocument }> (prepareToolRequest({
          capability: "public-content-fetch", scope: { visibility: "global-public" }, input: { url: item.sourceUrl }, timeoutMs: 20_000,
        }));
        enrichedDocuments.set(item.sourceUrl, fetched.output.document);
        evidence.push(enrichDiscoveryEvidence(item, fetched.output.document));
      } catch (error) { this.diagnose("enrichment", "public-content-fetch", error); evidence.push(item); }
    }
    // No strict Malta+sector+offer external evidence: the evergreen
    // base alone is the run. No model call is burned on it.
    if (!evidence.length) {
      if (!evergreen.candidates.length) return withDegraded({ evidenceCount: rankedEvidence.length, candidateCount: 0, opportunityCount: 0,
        diagnostics: emptyDiagnostics(rankedEvidence.length ? "no-candidates" : "search-empty", discovered.length) }, degradedSources, sourcesScanned);
      evidence.push(...evergreen.evidence);
      return this.persistCandidates(input, evergreen.candidates, evidence, enrichedDocuments, rankedEvidence.length, discovered.length, degradedSources, sourcesScanned);
    }

    const invocation = prepareAgentInvocation({
      role: "hunter",
      scope: { visibility: "brand-private", workspaceId: input.brand.workspaceId, brandId: input.brand.brandId },
      approvedContextVersion: input.brand.contextVersion,
      capabilities: ["public-content-search", "public-content-fetch"],
      task: {
        instruction: "Evaluate the supplied public evidence for this Brand. Review the strongest evidence first and assess every supplied item (at most six) against Brand/topic/audience relevance, concrete source support, timeliness and novelty. Return 1-3 evidence-linked candidates when any item clears those minimums. Zero candidates is valid only when none of the supplied evidence supports a credible Brand-relevant content move. Do not require exceptional or viral certainty: Kairo applies deterministic quality gates after your judgment. Never invent evidence, and every candidate must use an exact sourceUrl supplied in the evidence. Optimize for useful Brand action, not clicks or screen time. If the proposed angle itself relies on artificial urgency, fear/anxiety exploitation, deceptive re-engagement, hidden opt-outs, sensitive-trait targeting, outrage amplification, or a compulsive reward loop, flag the applicable boolean fields in optional engagementRisks; otherwise omit engagementRisks.",
        context: compactHunterContext(input, evidence, enrichedDocuments),
      },
      outputSchema: { name: "hunter-opportunities", version: "2" },
      budget: { maxOutputTokens: 1_200, maxToolCalls: 0, maxCostUsd: 0.04, timeoutMs: 30_000 },
    });

    // Model budget: exactly one judgment call per brand, then a deterministic
    // evidence-based fallback. A first Hunter run must never end at a
    // silent 0 because the model layer was unavailable (round 2:
    // ideas for only 1/6 brands, "model unavailable" on the rest).
    // Fallback candidates are evidence-linked, relevance-filtered
    // against confirmed Brand terms, and still pass through the same
    // deterministic quality gates below; degradedSources keeps the
    // failure visible, never hidden. Quota/rate-limit failures are
    // not retried inside the run: the gateway already retries a 429
    // internally, and an immediate second judgment call only burns
    // more of the same exhausted quota window (model unavailable
    // 6/6 in the standard-extract proof).
    let judgmentOutput: HunterJudgmentOutput | undefined;
    let modelUnavailable = false;
    const maxJudgmentAttempts = 1;
    for (let attempt = 0; attempt < maxJudgmentAttempts && !judgmentOutput; attempt++) {
      try {
        const judgment = await this.runtime.invoke<HunterJudgmentOutput>(invocation);
        if (isHunterJudgmentOutput(judgment.output)) judgmentOutput = judgment.output;
        else this.diagnose("judgment", "hunter-model", { kind: "invalid-response" });
      } catch (error) {
        this.diagnose("judgment", "hunter-model", error);
        if (isNonRetryableJudgmentFailure(error)) break;
      }
    }
    if (!judgmentOutput && input.disableModelFallback) {
      // Confirmed demo sector: deterministic evergreen bypasses the
      // unavailable model / failed manual evidence — never Hunter 0.
      if (evergreen.candidates.length) {
        for (const item of evergreen.evidence) if (!evidence.some((e) => e.sourceUrl === item.sourceUrl)) evidence.push(item);
        return this.persistCandidates(input, evergreen.candidates, evidence, enrichedDocuments, rankedEvidence.length, discovered.length, new Set([...degradedSources, "hunter-model", "evergreen-model-bypass"]), sourcesScanned);
      }
      return withDegraded({
        evidenceCount: rankedEvidence.length,
        candidateCount: 0,
        opportunityCount: 0,
        diagnostics: emptyDiagnostics("judgment-unavailable", discovered.length),
      }, new Set([...degradedSources, "hunter-model"]), sourcesScanned);
    }
    // Anchored deterministic candidates (sector pillar + confirmed
    // offer/audience, locally ranked) always supplement the model:
    // a model that returns zero/filtered candidates must not end a
    // first run at 0 when relevant evidence exists, and irrelevant
    // model candidates are dropped by the same relevance filter.
    const anchored = deterministicFallbackCandidates(input, evidence);
    if (judgmentOutput) {
      const relevantModel = judgmentOutput.candidates.filter((candidate) => {
        const source = evidence.find((item) => item.sourceUrl === candidate.sourceUrl);
        return source ? Boolean(strictExternalMatch(source, anchors)) : false;
      });
      const seen = new Set(relevantModel.map((c) => c.sourceUrl));
      judgmentOutput = { candidates: [...relevantModel, ...anchored.filter((c) => !seen.has(c.sourceUrl))].slice(0, 6) };
    }
    if (!judgmentOutput) {
      modelUnavailable = true;
      degradedSources.add("hunter-model");
      judgmentOutput = { candidates: anchored };
      console.info(JSON.stringify({
        event: "hunter_model_fallback",
        hunterRunId: input.hunterRunId?.trim() || "untracked",
        evidenceCount: rankedEvidence.length,
        fallbackCandidateCount: judgmentOutput.candidates.length,
        fallbackDroppedCount: evidence.length - judgmentOutput.candidates.length,
      }));
    }

    // Evergreen first, guaranteed: external strict-relevant ideas
    // supplement the base, they never replace or outrank it.
    {
      const evergreenUrls = new Set(evergreen.candidates.map((c) => c.sourceUrl));
      const evergreenTitles = new Set(evergreen.candidates.map((c) => c.title.toLowerCase()));
      for (const item of evergreen.evidence) if (!evidence.some((e) => e.sourceUrl === item.sourceUrl)) evidence.push(item);
      const supplement = judgmentOutput.candidates
        .filter((c) => !evergreenUrls.has(c.sourceUrl) && !evergreenTitles.has(c.title.toLowerCase()))
        .slice(0, 3);
      judgmentOutput = { candidates: [...evergreen.candidates, ...supplement].slice(0, 6) };
    }
    return this.persistCandidates(input, judgmentOutput.candidates, evidence, enrichedDocuments, rankedEvidence.length, discovered.length, degradedSources, sourcesScanned);
  }

  private async persistCandidates(
    input: HunterRunInput,
    candidates: HunterJudgmentCandidate[],
    evidence: DiscoveryEvidence[],
    enrichedDocuments: Map<string, NormalizedSourceDocument>,
    evidenceCount: number,
    fetchedCount: number,
    degradedSources: Set<string>,
    sourcesScanned: Set<string>,
    evergreenRetry = true,
  ): Promise<HunterRunResult> {
    // Title sanitizer on ALL paths before quality/persist: internal
    // keys (audience.primary etc.) never reach a saved idea title.
    const seenTitles = new Set<string>(); const seenUrls = new Set<string>();
    candidates = candidates.map((c) => ({ ...c, title: sanitizeHunterTitle(c.title),
      ...(c.hook ? { hook: sanitizeHunterTitle(c.hook) } : {}),
      ...(c.topic ? { topic: sanitizeHunterTitle(c.topic) } : {}),
      ...(truncateTargetAudience(c.targetAudience) ? { targetAudience: truncateTargetAudience(c.targetAudience) } : {}) }))
      .filter((c) => {
        // Duplicate Hunter retry guard: same/near-duplicate title or
        // same URL in this run, or a title already saved for the
        // brand, never persists twice. Evergreen rotation (below)
        // guarantees fresh titles, so no evergreen exemption: an
        // exact/near duplicate here is a rotation failure, dropped
        // rather than saved twice. Garbled titles never persist.
        const key = normalizeHunterTitle(c.title);
        if (c.title.length < 8 || isGarbledHunterTitle(c.title)) return false;
        if (seenTitles.has(key) || seenUrls.has(c.sourceUrl)) return false;
        if (isNearDuplicateHunterTitle(c.title, [...seenTitles, ...(input.existingOpportunityTitles ?? [])])) return false;
        seenTitles.add(key); seenUrls.add(c.sourceUrl); return true;
      });
    evidence = evidence.map((e) => ({ ...e, title: sanitizeHunterTitle(e.title) || e.title }));
    const initialCandidateCount = candidates.length;
    const retryCandidateCount: number | undefined = undefined;
    const byUrl = new Map(evidence.map((item) => [item.sourceUrl, item]));
    const qualityContext = {
      evidenceByUrl: byUrl,
      documentsByUrl: enrichedDocuments,
      ...(input.intelligenceProfile ? { intelligenceProfile: input.intelligenceProfile } : {}),
      ...(input.intelligenceGraph ? { intelligenceGraph: input.intelligenceGraph } : {}),
      ...(input.existingOpportunityTitles?.length ? { existingOpportunityTitles: input.existingOpportunityTitles } : {}),
      ...(input.refreshSeed ? { referenceTime: input.refreshSeed } : {}),
      maxCandidates: 12,
    };
    const calibration = evaluateHunterScoreCalibration(
      buildHunterScoreCalibrationSamples(candidates, qualityContext),
    );
    console.info(JSON.stringify({
      event: "hunter_score_calibration",
      hunterRunId: input.hunterRunId?.trim() || "untracked",
      ...calibration,
    }));

    const qualityDiagnostics = { scoredCount: 0, exclusions: {} as Partial<Record<HunterQualityExclusion, number>> };
    // Evergreen anchored candidates are pinned first: the quality
    // boundary ranks external supplements, it must not drop or
    // reorder the guaranteed relevant base. Domain recordCandidate
    // still applies its own truth/record gates to every candidate.
    const evergreenCandidates = candidates.filter((c) => byUrl.get(c.sourceUrl)?.provider === "kairo-evergreen");
    const externalCandidates = candidates.filter((c) => byUrl.get(c.sourceUrl)?.provider !== "kairo-evergreen");
    const qualityQualifiedExternal = rankAndFilterHunterCandidates(externalCandidates, { ...qualityContext, qualityDiagnostics });
    const qualityQualified = [
      ...evergreenCandidates.map((candidate) => ({
        candidate,
        source: byUrl.get(candidate.sourceUrl)!,
        scores: candidate.scores,
        overall: 1,
        topic: candidate.topic ?? "evergreen",
      })),
      ...qualityQualifiedExternal,
    ];
    const qualified = [
      ...qualityQualified.slice(0, evergreenCandidates.length),
      ...applyHunterEEIRerank(qualityQualifiedExternal, { maxCandidates: 12 }),
    ];

    console.info(JSON.stringify({
      event: "hunter_candidate_pipeline",
      evidenceCount: evidenceCount,
      initialCandidateCount,
      ...(retryCandidateCount !== undefined ? { retryCandidateCount } : {}),
      modelCandidateCount: candidates.length,
      qualityAcceptedCount: qualityQualified.length,
      qualityRejectedCount: Math.max(0, candidates.length - qualityQualified.length),
      eeiAcceptedCount: qualified.length,
      eeiRejectedCount: Math.max(0, qualityQualified.length - qualified.length),
      eeiVersion: HUNTER_EEI_VERSION,
    }));

    let opportunityCount = 0;
    for (const { candidate, source, scores: adjustedScores } of qualified) {
      const record: OpportunityCandidateInput = {
        signal: {
          title: source.title,
          ...(source.summary ? { summary: source.summary.slice(0, 2_000) } : {}),
          sourceUrl: source.sourceUrl,
          platform: source.platform,
          ...(source.publisher ? { publisher: source.publisher } : {}),
          ...(source.author ? { author: source.author } : {}),
          ...(source.publishedAt ? { publishedAt: source.publishedAt } : {}),
          retrievedAt: source.retrievedAt,
          provider: source.provider,
          ...(source.providerVersion ? { providerVersion: source.providerVersion } : {}),
          ...(source.contentHash ? { contentHash: source.contentHash.replace(/^sha256:/, "") } : {}),
        },
        title: candidate.title,
        rationale: candidate.rationale,
        whyNow: candidate.whyNow,
        developmentDirection: candidate.developmentDirection,
        brandContextVersion: input.brand.contextVersion,
        scores: adjustedScores,
        details: opportunityDetails(candidate, source, input),
      };
      const saved = await this.opportunities.recordCandidate(input.accountId, input.brand.brandId, record);
      if (saved.opportunity) {
        opportunityCount += 1;
        if (this.intelligenceWriter) {
          const intelligence = projectOpportunityIntelligenceV2({
            opportunityId: saved.opportunity.id,
            signalId: saved.signal.id,
            candidate,
            source,
            scores: adjustedScores,
            input,
          });
          await this.intelligenceWriter.save(input.accountId, intelligence).catch((error) => {
            console.warn(JSON.stringify({
              event: "hunter_opportunity_intelligence_persist_failed",
              opportunityId: saved.opportunity?.id,
              eeiVersion: HUNTER_EEI_VERSION,
              message: error instanceof Error ? error.message.slice(0, 300) : "unknown",
            }));
          });
        }
      }
    }

    console.info(JSON.stringify({
      event: "hunter_candidate_persistence",
      modelCandidateCount: candidates.length,
      qualityAcceptedCount: qualityQualified.length,
      eeiAcceptedCount: qualified.length,
      eeiVersion: HUNTER_EEI_VERSION,
      persistedOpportunityCount: opportunityCount,
      domainRejectedCount: Math.max(0, qualified.length - opportunityCount),
    }));

    if (opportunityCount === 0 && evergreenRetry) {
      // Hunter 0 retry evergreen immediate: garble/quality/record
      // filters must not end the run at 0 when a fresh evergreen
      // rotation (excluding every attempted/existing title) can persist.
      const attempted = [...candidates.map((c) => c.title), ...(input.existingOpportunityTitles ?? [])];
      const retry = evergreenAnchoredCandidates({ ...input, existingOpportunityTitles: attempted });
      if (retry.candidates.length) {
        const retried = await this.persistCandidates(input, retry.candidates, retry.evidence,
          new Map(), evidenceCount, fetchedCount, new Set([...degradedSources, "evergreen-retry"]), sourcesScanned, false);
        if (retried.opportunityCount > 0) return retried;
      }
    }
    return withDegraded({
      evidenceCount: evidenceCount,
      candidateCount: candidates.length,
      opportunityCount,
      diagnostics: {
        stage: opportunityCount > 0 ? "found" : !candidates.length ? "no-candidates"
          : !qualityQualified.length ? "quality-filter" : !qualified.length ? "ranking-filter" : "record-filter",
        fetchedCount: fetchedCount,
        scoredCount: qualityDiagnostics.scoredCount,
        qualityFilteredCount: candidates.length - qualityQualified.length,
        rankingFilteredCount: qualityQualified.length - qualified.length,
        recordFilteredCount: qualified.length - opportunityCount,
        qualityExclusions: qualityDiagnostics.exclusions,
      },
    }, degradedSources, sourcesScanned);
  }

}

function brandNameForDemo(input: HunterRunInput): string { return input.brand.brandName; }

/** Demo-perfect sectors: subsector-specific evergreen pillars.
 *  Clinics/dental/aesthetics, hotels/experiences, restaurants/cafes,
 *  real estate, salons/spas/fitness get concrete demo angles; every
 *  other sector keeps the generic pack fallback. No invented
 *  prices, claims, results or proof in any pillar. */
export function demoSectorPillars(packId: string | undefined, text: string): string[] {
  const s = text.toLowerCase();
  switch (packId) {
    case "clinics":
      if (/dental|dentist|implant|orthodont|teeth|smile/.test(s)) return [
        "Dental check-ups and hygiene: what happens at your first visit",
        "Dental implants explained: suitability, steps and aftercare questions",
        "Teeth whitening and smile care: options, limits and maintenance"];
      if (/aesthetic|botox|filler|skin|laser|dermal|cosmetic/.test(s)) return [
        "Aesthetic consultations explained: assessment before any treatment",
        "Skin treatment aftercare: what clients should plan for",
        "Choosing an aesthetic treatment: questions to ask your practitioner"];
      if (/physio|rehab|osteopath|chiropract/.test(s)) return [
        "Physiotherapy first visit: assessment and treatment plan explained",
        "Back and neck pain: when to book a physio assessment",
        "Recovery exercises and progress checks between sessions"];
      return [
        "First clinic visit explained: booking, assessment and next steps",
        "Preventive health checks: who they suit and what they cover",
        "Patient questions answered: appointments, referrals and follow-up"];
    case "hotels-experiences":
      if (/tour|experience|boat|cruise|attraction|excursion|dive|diving/.test(s) && !/hotel|resort|guest ?house|accommodation/.test(s)) return [
        "Planning your visit: timings, meeting point and what to bring",
        "First-time visitor guide: highlights without rushing the day",
        "Family and group visits: booking tips and best times to come"];
      return [
        "A slower stay: rooms, breakfast and time by the pool",
        "Weekend break guide: check-in, rooms and nearby highlights",
        "Guest questions answered: parking, late check-out and local tips"];
    case "hospitality":
      if (/caf[eé]|bakery|patisserie|coffee|brunch/.test(s) && !/restaurant|dining|bistro/.test(s)) return [
        "Morning coffee and fresh bakes: start the day with us",
        "Brunch favourites and seasonal specials on the counter",
        "Work-friendly cafe guide: quiet hours, wifi and lunch picks"];
      return [
        "Seasonal menu highlights: dishes to try this week",
        "Table for two or family lunch: booking and menu guide",
        "Chef's picks: local ingredients behind the menu"];
    case "real-estate":
      if (/letting|rental|rent|tenant|landlord/.test(s) && !/sales|buying|selling/.test(s)) return [
        "Renting guide: budgets, areas and viewing checklist",
        "Landlord guide: preparing a property for quality tenants",
        "Moving-in checklist: contracts, deposits and utilities"];
      return [
        "Buying guide: areas, budgets and viewing checklist",
        "Selling guide: valuation, presentation and pricing questions",
        "Neighbourhood living: schools, transport and daily life"];
    case "salons-spas":
      if (/barber|beard|fade/.test(s)) return [
        "Fresh cut guide: styles, beard care and booking ahead",
        "Barber consultation: choosing a cut that suits your hair",
        "Grooming maintenance between visits"];
      if (/nail|manicure|pedicure/.test(s)) return [
        "Nail care guide: shapes, finishes and aftercare",
        "Manicure and pedicure occasions: booking ahead for events",
        "Healthy nails between appointments"];
      if (/spa|massage|wellness|facial/.test(s)) return [
        "Spa day guide: treatments, timings and switching off",
        "Massage and facial aftercare: making results last",
        "Self-care occasions: gifts, couples and quiet hours"];
      return [
        "Hair consultation guide: colour, cut and condition first",
        "Seasonal hair refresh: trends adapted to your hair type",
        "Aftercare at home: products and routines stylists recommend"];
    case "fitness-coaching":
      if (/pilates|yoga|mobility/.test(s)) return [
        "First Pilates or yoga class: what beginners should expect",
        "Mobility and core strength: small sessions, steady progress",
        "Class guide: levels, timings and booking your spot"];
      if (/personal train|pt|coach/.test(s)) return [
        "Personal training explained: assessment, plan and progress checks",
        "Strength training basics: form, recovery and consistency",
        "Goal setting with a coach: realistic first 90 days"];
      return [
        "Gym starter guide: first week, classes and equipment basics",
        "Training habits that stick: scheduling, recovery and nutrition basics",
        "Member questions answered: peak hours, classes and support"];
    default:
      return [];
  }
}

/**
 * Evergreen anchored ideas: sector pillar + confirmed offer/audience.
 * Used when external evidence is irrelevant/empty (or too thin), so a
 * first Hunter run still returns relevant ideas instead of 0 or junk.
 * Anchored to the Brand's own website as the signal source — never a
 * fabricated external source, never invented facts/prices/claims.
 * Evergreen is the guaranteed first three; external evidence that
 * passes the strict Malta+sector+offer filter only supplements it.
 */
export function evergreenAnchoredCandidates(input: HunterRunInput, anchorUrl?: string): {
  candidates: HunterJudgmentCandidate[];
  evidence: DiscoveryEvidence[];
} {
  const profile = input.intelligenceProfile;
  const pack = profile?.sectorPackId ? SECTOR_INTELLIGENCE_PACKS[profile.sectorPackId] : undefined;
  const facts = (profile?.confirmedFacts ?? []).map((fact) => fact.trim()).filter(Boolean);
  const bareDomain = facts.find((fact) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?$/i.test(fact.trim()));
  // Evidence anchor: a brand with discovered evidence but no stored
  // website (bot-blocked restaurant) must not zero evergreen. The
  // evidence URL is a real retrieved source, never fabricated.
  const rawWebsite = profile?.websiteUrl?.trim()
    || facts.find((fact) => /^https?:\/\//i.test(fact))
    || (bareDomain ? `https://${bareDomain.trim()}` : undefined)
    || anchorUrl?.trim() || undefined;
  // A bare domain stored without scheme (rubinomalta.com) must not
  // silently zero the guaranteed evergreen base.
  const websiteUrl = rawWebsite && !/^https?:\/\//i.test(rawWebsite)
    && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?$/i.test(rawWebsite)
    ? `https://${rawWebsite}` : rawWebsite;
  // Sector+audience+offer confirmed (3 taps) guarantees evergreen
  // regardless of evidence/website: bot-blocked brands with no stored
  // website anchor to a clearly internal evergreen URL, never a
  // fabricated external source (provider stays kairo-evergreen).
  const aliasPack = ({ "salons-spas-fitness": "salons-spas", salons: "salons-spas", salon: "salons-spas", hotels: "hotels-experiences", restaurants: "hospitality", "restaurants-cafes": "hospitality", healthcare: "clinics", "dental-aesthetics": "clinics", realestate: "real-estate" } as Record<string,string>)[String(profile?.sectorPackId ?? "")];
  // Confirmed demo text in ANY confirmed field (sector, audience,
  // offer facts, topics) counts — real-estate brands confirmed as
  // "Property sales" / "Buyers and sellers" with a non-demo pack id
  // previously missed the signal and returned Hunter 0. Owner 3 taps
  // (evergreenOnly) guarantee evergreen outright, never 0.
  const confirmedText = [profile?.sector, profile?.subsector, input.brand.brandName,
    input.brand.audience ?? "", ...(profile?.audiences ?? []), ...(profile?.topics ?? []), ...facts].join(" ");
  const demoSignal = Boolean(input.evergreenOnly) || isDemoSectorPackId(profile?.sectorPackId) || Boolean(aliasPack)
    || (facts.length > 0 && /\b(?:restaurants?|caf[eé]s?|bistros?|salons?|barbershops?|dental|dentists?|clinics?|hotels?|resorts?|real[ -]?estate|estate agency|realty|property (?:sales|lettings?|management|viewings?)|lettings?|landlords?|tenants?|home ?buyers?|gym|pilates|hair (?:styling|treatments?|colour|color))\b/i
      .test(confirmedText));
  if (!websiteUrl && !demoSignal) return { candidates: [], evidence: [] };
  let base: URL;
  try { base = new URL(websiteUrl ?? `https://evergreen.kairo.invalid/brands/${encodeURIComponent(input.brand.brandId)}`); }
  catch { if (!demoSignal) return { candidates: [], evidence: [] }; base = new URL(`https://evergreen.kairo.invalid/brands/${encodeURIComponent(input.brand.brandId)}`); }
  if (!/^https?:$/.test(base.protocol)) { if (!demoSignal) return { candidates: [], evidence: [] }; base = new URL(`https://evergreen.kairo.invalid/brands/${encodeURIComponent(input.brand.brandId)}`); }
  // Pack aliases from older/other paths still get demo pillars:
  // restaurant and real-estate evergreen is guaranteed, not alias-lucky.
  const rawPackId = profile?.sectorPackId as string | undefined;
  const sectorSignalText = confirmedText;
  const inferredPackId = /\b(?:resorts?|hotels?|guest ?houses?)\b/i.test(sectorSignalText) ? "hotels-experiences" as const
    : /\b(?:restaurants?|caf[eé]s?|bistros?|dining|menus?)\b/i.test(sectorSignalText) ? "hospitality" as const
    : /\b(?:salons?|barbershops?|hair styling|nail studio|day spa)\b/i.test(sectorSignalText) ? "salons-spas" as const
    : /\b(?:dental|dentist|clinics?|aesthetic|physiotherapy)\b/i.test(sectorSignalText) ? "clinics" as const
    : /\b(?:real[ -]?estate|estate agency|realty|property (?:sales|lettings?|management|viewings?)|lettings?|landlords?|tenants?|home ?buyers?|buyers and sellers)\b/i.test(sectorSignalText) ? "real-estate" as const
    : /\b(?:gym|fitness|pilates|yoga|personal training)\b/i.test(sectorSignalText) ? "fitness-coaching" as const
    : undefined;
  // A confirmed demo pack wins; a non-demo/generic pack id must not
  // block demo pillars when confirmed text is demo (real-estate 0).
  const packId = isDemoSectorPackId(rawPackId) ? rawPackId
    : aliasPack ? aliasPack as NonNullable<typeof profile>["sectorPackId"]
    : inferredPackId ? inferredPackId
    : profile?.sectorPackId;
  const audienceGuard = (value: string) => {
    const clusters: Array<[RegExp,string[]]> = [
      [/\b(?:hotel guests?|travellers?|tourists?|guests staying|holidaymakers?)\b/i,["hotels-experiences"]],
      [/\b(?:diners?|foodies?|restaurant guests?)\b/i,["hospitality"]],
      [/\b(?:home ?buyers?|tenants?|landlords?|property (?:buyers?|sellers?|investors?))\b/i,["real-estate"]],
      [/\b(?:car (?:buyers?|owners?|drivers?)|motorists?|vehicle owners?)\b/i,[]],
      [/\b(?:patients?)\b/i,["clinics"]],
      [/\b(?:hair|nail|barber|salon) (?:clients?|customers?)\b/i,["salons-spas"]],
      [/\b(?:gym members?|fitness (?:clients?|members?))\b/i,["fitness-coaching","salons-spas"]],
    ];
    return clusters.some(([re,ok])=>re.test(value)&&!ok.includes(String(packId))) ? undefined : value;
  };
  const audience = truncateTargetAudience([input.brand.audience, ...(profile?.audiences ?? [])]
    .map((value) => cleanAnchoredValue(value)).map((v) => v && audienceGuard(v)).find(Boolean))
    ?? (packId === "hotels-experiences" ? "travellers" : packId === "hospitality" ? "local diners" : packId === "clinics" ? "patients" : "customers");
  const normalizeFact = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const excluded = new Set([input.brand.brandName, audience, pack?.sector ?? "", profile?.sector ?? "",
    ...(profile?.geographies ?? []), ...(profile?.languages ?? [])].map(normalizeFact));
  const offerGuard = (fact: string) =>
    /\b(?:related products?|related services?|you may also like|customers also|recently viewed|best sellers?|featured products?|shop by category|product categories)\b/i.test(fact) ? false :
    // Bot-blocked hotel scraped dining / clinic scraped salon terms
    // never become the anchored offer for the demo sector.
    packId === "hotels-experiences" && /\b(?:dining|restaurant|menus?|chef|brunch)\b/i.test(fact)
      && !/\b(?:hotel|rooms?|stays?|accommodation|resort)\b/i.test(fact) ? false
    : packId === "clinics" && /\b(?:hair|nails?|barber|manicure|pedicure|blow[- ]?dry)\b/i.test(fact) ? false
    // A long scraped sentence is not an offer; it garbles titles.
    : fact.split(/\s+/).length > 10 ? false
    : isDemoSectorPackId(packId) && isContaminatedTopic(fact, `${packId} ${pack?.sector ?? ""}`) ? false
    : !isGarbledHunterTitle(fact.length >= 8 ? fact : `${fact} services`);
  const offerCandidates = facts.map(cleanAnchoredValue)
    .filter((fact): fact is string => Boolean(fact))
    .filter((fact) => offerGuard(fact) && !excluded.has(normalizeFact(fact)) && !/^https?:\/\//i.test(fact)
      && fact.length >= 3 && fact.length <= 120);
  // Offer lock: a fact naming the confirmed subsector service beats
  // an earlier generic/sector fact (clinic top-idea mismatch).
  const OFFER_KEYWORDS: Record<string, RegExp> = {
    clinics: /dental|dentist|implant|whitening|aesthetic|skin|laser|physio|clinic|treatment|check-?up/i,
    hospitality: /restaurant|dining|menu|chef|cafe|café|brunch|bakery|coffee|bistro/i,
    "hotels-experiences": /hotel|room|stay|suite|tour|experience|breakfast|pool/i,
    "real-estate": /property|sales|letting|rental|valuation|apartment|home/i,
    "salons-spas": /hair|salon|spa|massage|nail|barber|beauty|facial/i,
    "fitness-coaching": /gym|fitness|pilates|yoga|training|class/i,
  };
  const offerKeyword = packId ? OFFER_KEYWORDS[packId as string] : undefined;
  const offerScore = (fact: string) => (offerKeyword?.test(fact) ? 2 : 0)
    - (/\b(?:competitor|guide|best|top \d|review|blog|news)\b/i.test(fact) ? 3 : 0);
  const offer = [...offerCandidates].sort((a, b) => offerScore(b) - offerScore(a))[0]
    ?? cleanAnchoredValue(pack?.sector) ?? "our services";
  // Guaranteed three: pad thin pillar lists (generic pack has two
  // topics) with sector/offer pillars instead of returning <3.
  const sectorLabel = cleanAnchoredValue(pack?.sector) ?? cleanAnchoredValue(profile?.sector) ?? "sector";
  // Pillar sub-flavour from confirmed offer/subsector/brand first;
  // scraped facts only when those carry no subsector signal, so a
  // contaminated fact cannot flip an aesthetic clinic to dental.
  const primaryPillarText = [brandNameForDemo(input), profile?.subsector, offer].join(" ");
  const SUBSECTOR_SIGNAL = /dental|dentist|implant|orthodont|teeth|smile|aesthetic|botox|filler|skin|laser|dermal|cosmetic|physio|rehab|tour|experience|boat|cruise|dive|caf[eé]|bakery|coffee|brunch|restaurant|dining|bistro|letting|rental|tenant|barber|beard|nail|manicure|spa|massage|facial|pilates|yoga|personal train/i;
  const demoPillars = demoSectorPillars(packId, SUBSECTOR_SIGNAL.test(primaryPillarText)
    ? primaryPillarText
    : [primaryPillarText, profile?.sector, ...facts].join(" "));
  const pillars = [...demoPillars, ...(demoPillars.length ? [] : pack?.topics ?? []), ...cleanDemoTopics(packId, profile?.topics).map((t) => cleanAnchoredValue(t)).filter((t): t is string => Boolean(t)),
    `${sectorLabel} guidance`, `${offer} questions`, `Choosing ${offer}`]
    .map((topic) => topic.trim())
    .filter((topic, index, all) => topic && all.findIndex((t) => t.toLowerCase() === topic.toLowerCase()) === index)
    .slice(0, 3);
  const brand = input.brand.brandName;
  const place = (profile?.geographies ?? []).some((g) => /malta|gozo/i.test(g))
    || /\.mt$/i.test(base.hostname) || /\bmalta\b/i.test(brand)
    // Demo-sector brand, location unknown (bot-blocked): Malta anchor,
    // never UK/Dubai evergreen or external relevance.
    || (isDemoSectorPackId(packId) && !(profile?.geographies ?? []).length) ? "Malta"
    : cleanAnchoredValue(profile?.geographies?.[0]);
  const inPlace = place ? ` in ${place}` : "";
  // Title uses the pillar head (before the colon): the full pillar
  // sentence dominates token similarity, so reworded retries all
  // read as near-duplicates and rotation exhausts by the third run.
  // Full pillar stays in topic/rationale/direction.
  const formulas = [
    (pillar: string) => `${pillar}${inPlace}: what ${audience} need to know`,
    (pillar: string) => `${offer} explained for ${audience}${inPlace}`,
    (pillar: string) => `Questions ${audience}${inPlace} ask about ${pillar.toLowerCase()}`,
    (pillar: string) => `${pillar}${inPlace}: a practical guide for ${audience}`,
    (pillar: string) => `Planning ahead${inPlace}: ${pillar.toLowerCase()} for ${audience}`,
    (pillar: string) => `${audience} guide${inPlace}: ${pillar.toLowerCase()} explained simply`,
    (pillar: string) => `Before you book${inPlace}: ${pillar.toLowerCase()} checklist`,
    (pillar: string) => `First visit${inPlace}: ${pillar.toLowerCase()} step by step`,
    (pillar: string) => `${brand} answers: ${pillar.toLowerCase()}${inPlace}`,
    (pillar: string) => `Save this${inPlace}: ${pillar.toLowerCase()} basics`,
    (pillar: string) => `Choosing well${inPlace}: ${pillar.toLowerCase()} questions`,
    (pillar: string) => `This week${inPlace}: ${pillar.toLowerCase()} for ${audience}`,
    (pillar: string) => `Local guide${inPlace}: ${pillar.toLowerCase()} without the guesswork`,
    (pillar: string) => `New here${inPlace}? Start with ${pillar.toLowerCase()}`,
    (pillar: string) => `Weekend plans${inPlace}: ${pillar.toLowerCase()} ideas`,
    (pillar: string) => `Behind the scenes${inPlace}: how we approach ${pillar.toLowerCase()}`,
  ];
  const takenTitles: string[] = [...(input.existingOpportunityTitles ?? [])];
  const candidates: HunterJudgmentCandidate[] = [];
  const evidence: DiscoveryEvidence[] = [];
  pillars.forEach((pillar, index) => {
    const slug = pillar.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const sourceUrl = base.hostname.endsWith(".invalid")
      ? `${base.origin}${base.pathname}/evergreen/${slug}`
      : `${base.origin}${base.pathname}#kairo-evergreen-${slug}`;
    // Retry rotation is near-duplicate aware: a reworded title that
    // the domain materially-similar gate would reject rotates to the
    // next formula, so the guaranteed three survive repeat runs
    // (restaurant/real-estate retries previously collapsed here).
    const pillarHead = sanitizeHunterTitle(pillar.split(":")[0] ?? pillar) || sanitizeHunterTitle(pillar);
    let title = "";
    for (let shift = 0; shift < formulas.length; shift++) {
      const candidate = sanitizeHunterTitle(formulas[(index + shift) % formulas.length]!(pillarHead));
      if (!isNearDuplicateHunterTitle(candidate, takenTitles)) { title = candidate; break; }
    }
    if (!title) title = sanitizeHunterTitle(`${brand} answers${inPlace}: your questions about ${offer.toLowerCase()}, part ${takenTitles.length + 1}`);
    takenTitles.push(title);
    evidence.push({
      title: sanitizeHunterTitle(`${brand} — ${pillar}`),
      summary: `${brand} offers ${offer} for ${audience}. Evergreen sector pillar: ${pillar}.`,
      sourceUrl,
      platform: "brand-website",
      publisher: brand,
      retrievedAt: new Date().toISOString(),
      provider: "kairo-evergreen",
    });
    candidates.push({
      sourceUrl,
      title,
      rationale: `Evergreen idea anchored in confirmed sector pillar (${pillar}), confirmed offer (${offer}) and confirmed audience (${audience}) for ${brand}.`,
      whyNow: "Evergreen guidance stays useful while external evidence is thin or irrelevant.",
      developmentDirection: `Build the ${pillar.toLowerCase()} post for ${audience} around confirmed ${offer} at ${brand}. Use confirmed brand facts only; do not add prices, claims or proof that are not confirmed.`,
      targetAudience: audience,
      topic: pillar,
      proposedAngle: `${pillar} for ${audience}, grounded in confirmed ${offer}`,
      hook: title,
      confidence: 0.72,
      estimatedEffort: "low" as const,
      scores: { relevance: 0.86, evidence: 0.72, novelty: 0.66, timeliness: 0.62, brandAuthority: 0.82, audienceFit: 0.86 },
    });
  });
  return { candidates, evidence };
}

/**
 * Junk values that must never become an anchored offer/audience:
 * filter-widget answers ("Yes"/"No"), nav labels and CTA text.
 * A comma list keeps its real segments ("Yes, Insurance policies"
 * -> "Insurance policies").
 */
export function cleanAnchoredValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  value = sanitizeHunterTitle(value);
  if (!value) return undefined;
  const junk = /^(?:related (?:products?|services?|items?)|you may also like|customers also (?:bought|viewed)|recently viewed|best sellers?|featured products?|shop by category|product categories|yes|no|true|false|home|contact(?: us)?|about(?: us)?|menu|search|log ?in|sign ?in|book now|learn more|read more|faq|privacy(?: policy)?|terms(?: and conditions)?|cookies?|cart|checkout|wishlist|account|services people book|products people buy|experiences people (?:join|book)|not known yet|to be confirmed|logo|site logo|brand logo|header|footer|navigation|nav|main menu|skip to content|back to top|follow us|subscribe|newsletter|share|print|download|brochure|view all|see all|show all|load more|our (?:story|team|services|products)|who we are|what we do|get in touch|find us|opening hours|warm and welcoming|expert and clear|playful and lively|identity\.[a-z-]+|audience\.[a-z-]+|voice\.[a-z-]+|boundaries\.[a-z-]+|positioning\.[a-z-]+|[a-z]+(?:-[a-z]+)+)$/i;
  const kept = value.split(/[,;]/).map((part) => part.trim()).filter((part) => part && !junk.test(part));
  const cleaned = kept.join(", ").trim();
  return cleaned && !junk.test(cleaned) ? cleaned : undefined;
}

/**
 * Deterministic fallback when the Hunter model is unavailable.
 * Candidates are built only from supplied evidence (exact sourceUrl,
 * evidence title/summary) and Brand context already confirmed; no
 * facts are invented. Scores are honest-moderate and the
 * deterministic quality boundary still decides persistence.
 *
 * Relevance is a hard filter, not a score: the evidence itself (its
 * title/summary, never candidate text that injects Brand terms) must
 * match confirmed sector/service/topic terms, the confirmed offer or
 * other confirmed facts, or the Brand name. Geography, audience
 * words and generic business/marketing vocabulary never count on
 * their own, so a local-but-tangential story (AML/accounting rules
 * for a postal brand, generic brand-rules for a hotel) is dropped
 * instead of saved. With no confirmed anchors, or no evidence that
 * matches them, the honest result is 0 candidates and the next run
 * retries; irrelevant ideas are never used to fill the list.
 */
export function deterministicFallbackCandidates(
  input: HunterRunInput,
  evidence: readonly DiscoveryEvidence[],
): HunterJudgmentCandidate[] {
  const brand = input.brand.brandName;
  const audience = truncateTargetAudience(input.brand.audience);
  const anchors = fallbackAnchors(input);
  if (!anchors.core.size && !anchors.brandPhrase) return [];

  const kept: Array<{ candidate: HunterJudgmentCandidate; strength: number; index: number }> = [];
  const seenFallback = new Set<string>();
  evidence.forEach((item, index) => {
    const title = sanitizeHunterTitle(item.title);
    if (title.length < 8 || isGarbledHunterTitle(item.title)) return;
    const dedupeKey = `${normalizeHunterTitle(title)}|${item.sourceUrl}`;
    if (seenFallback.has(dedupeKey) || seenFallback.has(normalizeHunterTitle(title))) return;
    seenFallback.add(dedupeKey); seenFallback.add(normalizeHunterTitle(title));
    const match = strictExternalMatch(item, anchors);
    if (!match) return;
    kept.push({
      index,
      strength: match.strength,
      candidate: {
        sourceUrl: item.sourceUrl,
        title,
        rationale: `Matches confirmed ${match.terms.join(", ")} for ${brand}: ${(item.summary ?? item.title).replace(/\s+/g, " ").trim().slice(0, 280)}`,
        whyNow: "Found in the latest Hunter evidence scan for this brand.",
        // No superlative/claim vocabulary here: the unsupported-claim
        // gate reads this text, and a stray "only" would exclude
        // every fallback candidate whenever confirmed facts exist.
        developmentDirection: `Turn this evidence into a useful post for ${brand} using the linked source and confirmed brand facts.`,
        ...(audience ? { targetAudience: audience } : {}),
        topic: match.pillar,
        proposedAngle: `${match.pillar} for ${audience ?? brand} customers, grounded in confirmed ${match.terms.join(", ")}`,
        hook: title,
        confidence: 0.68,
        estimatedEffort: "low" as const,
        scores: {
          relevance: match.strength >= 2 ? 0.84 : 0.78,
          evidence: 0.85,
          novelty: 0.68,
          timeliness: 0.72,
          brandAuthority: 0.78,
          audienceFit: match.audienceMatched ? 0.8 : 0.72,
        },
      },
    });
  });
  return kept
    .sort((left, right) => right.strength - left.strength || left.index - right.index)
    .slice(0, 6)
    .map((item) => item.candidate);
}

interface FallbackAnchors {
  /** Stem -> display term. Sector/subsector/topic/service/query/Brand terms. */
  strong: Map<string, string>;
  /** Strong terms plus confirmed facts, positioning and goals. */
  core: Map<string, string>;
  /** Confirmed audience terms; only ever a supporting signal. */
  audience: Map<string, string>;
  brandPhrase: string;
  pillars: string[];
  excludedPhrases: string[][];
  /** Sector/pillar stems for the strict external filter. */
  sector: Map<string, string>;
  /** Confirmed-offer stems (sector-topic proxy when offer is generic). */
  offer: Map<string, string>;
  offerIsProxy: boolean;
  geographies: string[];
  packId?: string;
  hasProfile: boolean;
  sectorText: string;
}

function fallbackAnchors(input: HunterRunInput): FallbackAnchors {
  const profile = input.intelligenceProfile;
  // Geography and language are context, not relevance: a story that
  // only shares the Brand's country/city must not pass.
  const contextTokens = new Set([
    ...(profile?.geographies ?? []).flatMap((value) => fallbackTokens(value)),
    ...(profile?.languages ?? []).flatMap((value) => fallbackTokens(value)),
  ]);
  const strong = new Map<string, string>();
  const core = new Map<string, string>();
  const audience = new Map<string, string>();
  const addAnchor = (map: Map<string, string>, text: string | undefined, allowWeak = false) => {
    for (const token of fallbackTokenPairs(text ?? "")) {
      if (contextTokens.has(token.stem)) continue;
      if (!allowWeak && NON_ANCHOR_TOKENS.has(token.stem)) continue;
      if (!map.has(token.stem)) map.set(token.stem, token.display);
    }
  };

  const pack = profile?.sectorPackId ? SECTOR_INTELLIGENCE_PACKS[profile.sectorPackId] : undefined;
  for (const text of [pack?.sector, ...(pack?.subsectors ?? []), ...(pack?.topics ?? [])]) {
    addAnchor(strong, text);
    addAnchor(core, text);
  }
  // Sector correction invalidation: a confirmed demo pack outranks
  // stale inferred sector/subsector text and wrong-sector topics, so
  // restaurant evidence cannot pass as relevant for a corrected hotel.
  const demoPack = isDemoSectorPackId(profile?.sectorPackId);
  const cleanTopics = cleanDemoTopics(profile?.sectorPackId, profile?.topics);
  const graphTopics = cleanDemoTopics(profile?.sectorPackId, (input.intelligenceGraph?.nodes ?? [])
    .filter((node) => !node.excluded)
    .flatMap((node) => [node.topic, ...node.aliases]));
  for (const text of [
    ...(demoPack ? [] : [profile?.sector, profile?.subsector]),
    ...cleanTopics,
    ...graphTopics,
    input.query,
  ]) {
    addAnchor(strong, text);
    addAnchor(core, text);
  }
  // Distinctive Brand-name tokens (MaltaPost, Luzzu, Corinthia) are
  // strong anchors; generic name words (Palace, Grand) are not.
  for (const token of fallbackTokenPairs(input.brand.brandName)) {
    if (token.stem.length < 4 || contextTokens.has(token.stem) || NON_ANCHOR_TOKENS.has(token.stem)) continue;
    if (!strong.has(token.stem)) strong.set(token.stem, token.display);
    if (!core.has(token.stem)) core.set(token.stem, token.display);
  }
  for (const text of [
    ...cleanDemoTopics(profile?.sectorPackId, profile?.confirmedFacts),
    input.brand.positioning,
    input.brand.goals,
    ...(profile?.goals ?? []),
  ]) addAnchor(core, text);
  for (const text of [...(profile?.audiences ?? []), input.brand.audience]) {
    addAnchor(audience, text, true);
  }
  for (const stem of [...audience.keys()]) {
    if (core.has(stem)) audience.delete(stem);
  }

  const sector = new Map<string, string>();
  for (const text of [pack?.sector, ...(pack?.subsectors ?? []), ...(pack?.topics ?? []),
    ...(demoPack ? [] : [profile?.sector, profile?.subsector]), ...cleanTopics, ...graphTopics]) {
    addAnchor(sector, text);
  }
  const offer = new Map<string, string>();
  const normalizeFact = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const excludedFacts = new Set([input.brand.brandName, ...(profile?.audiences ?? []),
    input.brand.audience ?? "", pack?.sector ?? "", profile?.sector ?? "",
    ...(profile?.geographies ?? []), ...(profile?.languages ?? [])].map(normalizeFact));
  for (const fact of [...cleanDemoTopics(profile?.sectorPackId, profile?.confirmedFacts), ...cleanTopics]) {
    const cleaned = cleanAnchoredValue(fact);
    if (!cleaned || excludedFacts.has(normalizeFact(cleaned)) || /^https?:\/\//i.test(cleaned)) continue;
    addAnchor(offer, cleaned);
  }
  // Generic confirmed offers ("Services people book") carry no
  // anchor tokens; sector topics are the honest offer proxy then.
  const offerIsProxy = offer.size === 0;
  if (offerIsProxy) {
    for (const text of [...(pack?.topics ?? []), ...(pack?.subsectors ?? []), ...cleanTopics]) {
      addAnchor(offer, text);
    }
  }
  const brandPhrase = input.brand.brandName.toLowerCase().replace(/\s+/g, " ").trim();
  return {
    sector,
    offer,
    offerIsProxy,
    geographies: profile?.geographies ?? [],
    packId: profile?.sectorPackId,
    hasProfile: Boolean(profile),
    strong,
    core,
    audience,
    brandPhrase: brandPhrase.length >= 4 ? brandPhrase : "",
    pillars: [...(pack?.topics ?? []), ...cleanTopics].filter(Boolean),
    sectorText: [profile?.sectorPackId ?? "", pack?.sector ?? "", ...(pack?.subsectors ?? []),
      ...(pack?.topics ?? []), ...(demoPack ? [] : [profile?.sector ?? "", profile?.subsector ?? ""])].join(" ").toLowerCase(),
    excludedPhrases: (profile?.excludedTopics ?? [])
      .map((topic) => fallbackTokens(topic))
      .filter((tokens) => tokens.length > 0),
  };
}

function fallbackRelevanceMatch(
  item: DiscoveryEvidence,
  anchors: FallbackAnchors,
): { terms: string[]; strength: number; audienceMatched: boolean; pillar: string } | undefined {
  const titleText = item.title.toLowerCase().replace(/\s+/g, " ");
  const bodyText = `${item.title} ${(item.summary ?? "").slice(0, 300)}`.toLowerCase().replace(/\s+/g, " ");
  const titleTokens = fallbackTokens(item.title);
  const bodyTokens = fallbackTokens(bodyText);

  if (anchors.excludedPhrases.some((phrase) =>
    phrase.every((stem) => bodyTokens.some((token) => fallbackTokenMatches(token, stem))))) {
    return undefined;
  }

  const matchedIn = (map: Map<string, string>, tokens: readonly string[]) =>
    [...map.entries()]
      .filter(([stem]) => tokens.some((token) => fallbackTokenMatches(token, stem)))
      .map(([, display]) => display);
  const strongInTitle = matchedIn(anchors.strong, titleTokens);
  const coreInTitle = matchedIn(anchors.core, titleTokens);
  const coreInBody = matchedIn(anchors.core, bodyTokens);
  const audienceInBody = matchedIn(anchors.audience, bodyTokens);
  const brandNamed = Boolean(anchors.brandPhrase)
    && (titleText.includes(anchors.brandPhrase) || bodyText.includes(anchors.brandPhrase));

  // Pass rules, strongest first. A single confirmed term mentioned
  // only in passing in the summary, an audience word, or generic
  // vocabulary is not relevance.
  // Strict anchor: one loose sector word in a headline is not
  // relevance (anchored proof saved irrelevant evidence on single
  // generic matches). Require two distinct anchor terms across
  // title+summary, brand name plus one anchor, or a title anchor
  // backed by an audience match.
  const distinctAnchors = new Set([...strongInTitle, ...coreInBody].map((t) => t.toLowerCase()));
  const strongBodyHits = [...anchors.strong.keys()]
    .reduce((count, stem) => count + bodyTokens.filter((token) => fallbackTokenMatches(token, stem)).length, 0);
  const passes = (brandNamed && strongInTitle.length >= 1)
    || (strongInTitle.length >= 1 && strongBodyHits >= 2)
    || distinctAnchors.size >= 2
    || (coreInTitle.length >= 1 && audienceInBody.length >= 1);
  if (!passes) return undefined;

  const terms = [...new Set([
    ...(brandNamed ? ["brand name"] : []),
    ...strongInTitle,
    ...coreInBody,
  ])].slice(0, 4);
  const pillar = [...anchors.pillars]
    .map((candidate) => ({ candidate, score: fallbackTokens(candidate)
      .filter((stem) => bodyTokens.some((token) => fallbackTokenMatches(token, stem))).length }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.candidate
    ?? terms[0] ?? "sector guidance";
  return {
    terms,
    strength: (brandNamed ? 2 : 0) + strongInTitle.length * 2 + coreInBody.length,
    audienceMatched: audienceInBody.length > 0,
    pillar,
  };
}

/**
 * Strict external supplement filter: Malta + sector + offer must
 * all match in the evidence itself (title/summary/source domain).
 * Malta alone, sector alone, or a generic local story never passes;
 * external ideas supplement the evergreen base, never replace it.
 */
function strictExternalMatch(
  item: DiscoveryEvidence,
  anchors: FallbackAnchors,
): { terms: string[]; strength: number; audienceMatched: boolean; pillar: string } | undefined {
  const base = fallbackRelevanceMatch(item, anchors);
  if (!base) return undefined;
  // Sensitive mismatch: death/crime/accident/disease/fraud headlines
  // only pass when the brand's own sector is that domain (hospice
  // bereavement, police crime) or the brand is named in the title.
  // A cab brand never gets crash news; a science brand never gets
  // outbreak news on a loose anchor match.
  {
    const title = item.title.toLowerCase();
    const brandInTitle = Boolean(anchors.brandPhrase) && title.includes(anchors.brandPhrase);
    const groups: Array<[RegExp, RegExp]> = [
      [/\b(?:death|dead|dies|died|funeral|bereavement|terminal)\b/, /hospice|palliative|bereavement|funeral/],
      [/\b(?:crime|arrest|arrested|murder|stabbing|shooting|theft|robbery|court case|charged)\b/, /police|public safety|legal|law firm/],
      [/\b(?:accident|crash|collision|pile-?up|fatal crash)\b/, /road safety|insurance|public transport|transport authority/],
      [/\b(?:outbreak|epidemic|pandemic|infection|disease)\b/, /clinic|hospital|health|medical|hospice/],
      [/\b(?:fraud|scam|scandal|corruption|bribery|money laundering)\b/, /financial regulation|regulator|police|public safety|consumer protection/],
      [/\b(?:war|conflict|attack|terror)\b/, /police|public safety|government|defence|defense/],
      [/\b(?:miracle|guaranteed results?|instant cure|100% effective|before and after)\b/, /$^/],
    ];
    if (!brandInTitle && groups.some(([sensitive, allowed]) =>
      sensitive.test(title) && !allowed.test(anchors.sectorText))) return undefined;
  }
  // Competitor/off-angle guard (fresh proof: rival MICHELIN
  // restaurant top for a restaurant, insoles for a dental clinic,
  // PADI for a hotel): award/listicle titles naming another venue
  // and known off-sector angles never supplement a demo brand
  // unless the brand itself is named.
  {
    const title = item.title;
    const brandInTitle = Boolean(anchors.brandPhrase) && title.toLowerCase().includes(anchors.brandPhrase.split(" ")[0]!);
    if (!brandInTitle && isDemoSectorPackId(anchors.packId)) {
      if (/\b(?:michelin|best (?:restaurants?|hotels?|clinics?|salons?)|top \d+|award[- ]winning)\b/i.test(title)) return undefined;
      if (/\b(?:insoles?|padi|scuba|diving courses?)\b/i.test(title)
        && !/\b(?:insoles?|padi|scuba|diving)\b/i.test(anchors.sectorText)) return undefined;
    }
  }
  const bodyText = `${item.title} ${(item.summary ?? "").slice(0, 300)}`.toLowerCase();
  const bodyTokens = fallbackTokens(bodyText);
  let host = "";
  try { host = new URL(item.sourceUrl).hostname.toLowerCase(); } catch { /* keep empty */ }
  // Malta brands: evidence must carry a Malta signal (strict
  // Malta+sector+offer). Other geographies keep sector+offer.
  const geos = anchors.geographies.map((g) => g.toLowerCase().trim()).filter(Boolean);
  const maltaBrand = geos.some((g) => /malta|gozo/.test(g)) || (isDemoSectorPackId(anchors.packId) && !geos.length);
  if (maltaBrand) {
    const malta = /\b(?:malta|gozo|maltese)\b/.test(bodyText) || host.endsWith(".mt");
    if (!malta) return undefined;
  }
  const matchedStems = (map: Map<string, string>) => [...map.keys()]
    .filter((stem) => bodyTokens.some((token) => fallbackTokenMatches(token, stem)));
  const sectorStems = matchedStems(anchors.sector);
  const offerStems = matchedStems(anchors.offer);
  if (anchors.hasProfile && (!sectorStems.length || !offerStems.length)) return undefined;
  if (!anchors.hasProfile) return base;
  const distinct = new Set([...sectorStems, ...offerStems]);
  // Real offer: sector and offer must contribute distinct terms.
  // Proxy offer (generic tap): require two strong anchor hits so a
  // single loose topic word cannot pass.
  if (!anchors.offerIsProxy && distinct.size < 2 && base.strength < 3) return undefined;
  if (anchors.offerIsProxy && base.strength < 3) return undefined;
  // RSS pool headlines are broad local news: a supplement must carry
  // sector AND offer terms in its title, not only in a summary aside,
  // and at least two distinct anchor terms (PR347 RSS relevance).
  if (item.provider === "rss" || item.platform === "rss") {
    const titleTokens = fallbackTokens(item.title);
    const inTitle = (map: Map<string, string>) => [...map.keys()]
      .some((stem) => titleTokens.some((token) => fallbackTokenMatches(token, stem)));
    const titleSector = [...anchors.sector.keys()]
      .filter((stem) => titleTokens.some((token) => fallbackTokenMatches(token, stem)));
    const brandInTitle = Boolean(anchors.brandPhrase) && item.title.toLowerCase().includes(anchors.brandPhrase.split(" ")[0]!);
    if (!titleSector.length || !(inTitle(anchors.offer) || brandInTitle || titleSector.length >= 2) || distinct.size < 2) return undefined;
  }
  return base;
}

function fallbackTokenPairs(text: string): Array<{ stem: string; display: string }> {
  const pairs: Array<{ stem: string; display: string }> = [];
  for (const raw of text.match(/[A-Za-z][A-Za-z'-]*/g) ?? []) {
    const display = raw.replace(/^[-']+|[-']+$/g, "");
    if (display.length < 3 || FALLBACK_STOP_WORDS.has(display.toLowerCase())) continue;
    pairs.push({ stem: fallbackStem(display.toLowerCase()), display });
  }
  return pairs;
}

function fallbackTokens(text: string): string[] {
  return fallbackTokenPairs(text).map((pair) => pair.stem);
}

function fallbackStem(token: string): string {
  let stem = token.replace(/'s$/, "");
  if (stem.length > 4 && stem.endsWith("ies")) stem = `${stem.slice(0, -3)}y`;
  else if (stem.length > 5 && /(?:ses|xes|zes|ches|shes)$/.test(stem)) stem = stem.slice(0, -2);
  else if (stem.length > 3 && stem.endsWith("s") && !/(?:ss|us|is)$/.test(stem)) stem = stem.slice(0, -1);
  if (stem.length > 6 && stem.endsWith("ing")) stem = stem.slice(0, -3);
  else if (stem.length > 5 && stem.endsWith("ed")) stem = stem.slice(0, -2);
  return stem;
}

function fallbackTokenMatches(token: string, anchorStem: string): boolean {
  // Exact stem only: prefix variants (post/postal, sport/sporting
  // venue hire) let loose evidence pass as sector-relevant.
  return token === anchorStem;
}

const FALLBACK_STOP_WORDS = new Set([
  "about", "after", "again", "against", "also", "and", "are", "because", "been", "before",
  "being", "between", "from", "have", "into", "more", "most", "over", "that", "the",
  "their", "them", "then", "there", "these", "this", "those", "through", "using", "what",
  "when", "where", "which", "with", "would", "your", "our", "you", "for", "all", "any",
]);

/**
 * Generic business/marketing/audience vocabulary. These words appear
 * in almost any story and in almost any confirmed profile, so they
 * can never anchor fallback relevance (brand-rules and AML stories
 * passed on exactly this vocabulary plus geography).
 */
const NON_ANCHOR_TOKENS = new Set([
  "advice", "amazing", "audience", "beautiful", "best", "brand", "business", "care",
  "choice", "client", "company", "content", "customer", "development", "discover",
  "enjoy", "experience", "expert", "explore", "family", "friendly", "grand", "great",
  "guest", "guidance", "home", "ideal", "leading", "life", "living", "local", "luxury",
  "market", "marketing", "media", "need", "occasion", "offer", "palace", "people",
  "perfect", "premium", "product", "professional", "quality", "question", "range",
  "real", "royal", "rule", "seasonal", "selection", "service", "social", "solution",
  "remember", "specialist", "stories", "story", "storytelling", "stunning", "style", "support", "team", "tourist", "trend", "trusted", "write",
  "community", "event", "news", "latest", "guide", "tips", "ideas", "future", "growth", "calendar", "programme", "program", "activities", "engagement", "habits", "occasions", "updates",
  "update", "value", "variety", "visitor", "welcome", "world",
].map((token) => fallbackStem(token)));

/**
 * Failures an immediate in-run retry cannot fix and only spends more
 * quota on: rate limit / exhausted quota, a decommissioned or unknown
 * model, and a provider-rejected schema. Transient upstream, timeout
 * and invalid-response failures still get the one retry.
 */
function isNonRetryableJudgmentFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { kind, statusCode, providerCode } = error as {
    kind?: unknown; statusCode?: unknown; providerCode?: unknown;
  };
  return kind === "rate-limited"
    || statusCode === 429
    || providerCode === "quota-exhausted"
    || providerCode === "model-unavailable"
    || providerCode === "schema-rejected";
}

export function projectOpportunityIntelligenceV2(inputValue: {
  opportunityId: string;
  signalId: string;
  candidate: HunterJudgmentCandidate;
  source: DiscoveryEvidence;
  scores: HunterJudgmentCandidate["scores"];
  input: HunterRunInput;
}): OpportunityIntelligence {
  const confidence = clampScore(inputValue.candidate.confidence ?? inputValue.scores.evidence);
  const manipulation = evaluateManipulationRisk(inputValue.candidate.engagementRisks ?? {});
  const actionability = inputValue.candidate.estimatedEffort === "high" ? 0.6
    : inputValue.candidate.estimatedEffort === "medium" ? 0.75 : 0.9;
  const rankingVersion = "hunter-v2-deterministic-1";
  const audience = truncateTargetAudience(inputValue.candidate.targetAudience);

  return prepareOpportunityIntelligence({
    id: inputValue.opportunityId,
    workspaceId: inputValue.input.brand.workspaceId,
    brandId: inputValue.input.brand.brandId,
    title: inputValue.candidate.title,
    sanitizedSummary: inputValue.candidate.rationale,
    whyNow: inputValue.candidate.whyNow,
    brandReason: inputValue.candidate.rationale,
    audienceReason: audience ? `Relevant to ${audience}.` : "Relevant to the Brand's priority audience.",
    proposedAngle: inputValue.candidate.proposedAngle?.trim() || inputValue.candidate.developmentDirection,
    ...(inputValue.candidate.hook?.trim() ? { hook: inputValue.candidate.hook.trim() } : {}),
    ...(audience ? { targetAudience: audience } : {}),
    ...(inputValue.candidate.objective?.trim() ? { objective: inputValue.candidate.objective.trim() } : {}),
    ...(inputValue.candidate.recommendedFormat?.trim() ? { recommendedFormat: inputValue.candidate.recommendedFormat.trim() } : {}),
    ...(inputValue.candidate.recommendedChannel?.trim() ? { recommendedChannel: inputValue.candidate.recommendedChannel.trim() } : {}),
    evidence: {
      signalIds: [inputValue.signalId],
      sourceCount: 1,
      independentPublisherCount: 1,
      sourceClasses: [inputValue.source.platform],
      confidence,
      confidenceLabel: confidenceLabelFor(confidence),
    },
    scores: {
      brandFit: inputValue.scores.relevance,
      audienceNeed: inputValue.scores.audienceFit,
      evidenceStrength: inputValue.scores.evidence,
      trendMomentum: inputValue.scores.timeliness,
      originality: inputValue.scores.novelty,
      actionability,
      expectedBrandPerformance: 0.5,
      freshness: inputValue.scores.timeliness,
      authority: inputValue.scores.brandAuthority,
      learningValue: inputValue.scores.novelty,
      duplicationPenalty: 0,
      saturationPenalty: 0,
      weakProvenancePenalty: Math.max(0, 0.55 - inputValue.scores.evidence),
      manipulationRiskPenalty: manipulation.score,
      brandBoundaryRiskPenalty: 0,
      overexposurePenalty: 0,
      lowConfidencePenalty: Math.max(0, 0.55 - confidence),
      recentRejectionSimilarityPenalty: 0,
      overall: clampScore(
        inputValue.scores.relevance * 0.24 +
        inputValue.scores.audienceFit * 0.18 +
        inputValue.scores.evidence * 0.18 +
        inputValue.scores.novelty * 0.12 +
        inputValue.scores.timeliness * 0.10 +
        inputValue.scores.brandAuthority * 0.10 +
        actionability * 0.08 -
        manipulation.score * 0.35,
      ),
      rankingVersion,
    },
    explanation: {
      whyRecommended: inputValue.candidate.rationale,
      evidenceSummary: `${inputValue.source.publisher ?? inputValue.source.platform}: ${inputValue.source.title}`.slice(0, 300),
      brandFitReason: inputValue.candidate.rationale,
      ...(confidence < 0.8 ? { uncertainty: "Evidence confidence is still developing; verify the source before making strong claims." } : {}),
      userControl: "Save, dismiss, or mark this recommendation not relevant to shape future Hunter results.",
    },
    provenance: {
      snapshotVersion: inputValue.input.snapshotVersion?.trim() || inputValue.input.brand.contextVersion,
      planVersion: inputValue.input.planVersion?.trim() || inputValue.input.brand.contextVersion,
      hunterRunId: inputValue.input.hunterRunId?.trim() || "untracked",
      rankingVersion,
      eeiVersion: HUNTER_EEI_VERSION,
    },
    createdAt: new Date().toISOString(),
  });
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

export function isHunterJudgmentOutput(value: unknown): value is HunterJudgmentOutput {
  if (!value || typeof value !== "object" || !Array.isArray((value as HunterJudgmentOutput).candidates)) return false;
  return (value as HunterJudgmentOutput).candidates.every((candidate) =>
    candidate && typeof candidate === "object" &&
    nonEmpty(candidate.sourceUrl) && nonEmpty(candidate.title) && nonEmpty(candidate.rationale) &&
    nonEmpty(candidate.whyNow) && nonEmpty(candidate.developmentDirection) && validScores(candidate.scores) &&
    validEngagementRisks(candidate.engagementRisks),
  );
}

function executablePlans(input: HunterRunInput, sourceRegistry: readonly DiscoverySourceDefinition[] = DEFAULT_SOURCE_REGISTRY): ExecutableDiscoveryPlan[] {
  const explicit = input.query?.trim();
  if (explicit) {
    const agentReach = sourceRegistry.find((source) => source.key === "agent-reach" && source.enabled && source.capabilities.includes("discovery"));
    if (agentReach) return [{ source: "agent-reach", query: explicit, explicit: true }];
    const sources = sourceRegistry
      .filter((source) => source.enabled && source.capabilities.includes("discovery"))
      .map((source) => source.key)
      .slice(0, 6);
    return sources.map((source) => ({ source, query: explicit, explicit: true }));
  }
  if (input.query !== undefined && !explicit) throw new Error("Hunter query is required");
  if (!input.intelligenceProfile) throw new Error("Hunter requires an explicit query or Brand Intelligence Profile");

  const pack = selectSectorIntelligencePack(input.intelligenceProfile, Object.values(SECTOR_INTELLIGENCE_PACKS));
  const policy = resolveBrandSourcePolicy(input.intelligenceProfile, pack, sourceRegistry);
  const base = planSourceQueries(input.intelligenceProfile, pack, policy, sourceRegistry);
  return expandIntentPlans(base, input).slice(0, 16);
}

function normalizeMaxEvidence(value: number | undefined): number {
  const maxEvidence = value ?? 20;
  if (!Number.isInteger(maxEvidence) || maxEvidence < 1 || maxEvidence > 20) {
    throw new Error("maxEvidence must be an integer from 1 to 20");
  }
  return maxEvidence;
}

function validScores(scores: HunterJudgmentCandidate["scores"] | undefined): boolean {
  if (!scores || typeof scores !== "object") return false;
  return [scores.relevance, scores.evidence, scores.novelty, scores.timeliness, scores.brandAuthority, scores.audienceFit]
    .every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1);
}

function validEngagementRisks(value: ManipulationRiskInput | undefined): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const allowed = new Set([
    "artificialUrgency",
    "fearOrAnxietyExploitation",
    "deceptiveReengagement",
    "hiddenOptOut",
    "sensitiveTraitTargeting",
    "outrageAmplificationObjective",
    "compulsiveRewardLoop",
  ]);
  return Object.entries(value).every(([key, item]) => allowed.has(key) && typeof item === "boolean");
}

function uniqueEvidence(items: DiscoveryEvidence[]): DiscoveryEvidence[] {
  const seen = new Set<string>();
  const storyKeys = new Set<string>();
  const result: DiscoveryEvidence[] = [];
  for (const item of items) {
    const key = canonicalEvidenceKey(item.sourceUrl);
    const storyKey = normalizedStoryKey(item.title);
    if (seen.has(key) || (storyKey && storyKeys.has(storyKey))) continue;
    seen.add(key);
    if (storyKey) storyKeys.add(storyKey);
    result.push(item);
  }
  return result;
}

function canonicalEvidenceKey(sourceUrl: string): string {
  try {
    const url = new URL(sourceUrl);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      const normalized = key.toLowerCase();
      if (normalized.startsWith("utm_") || ["fbclid", "gclid", "dclid", "msclkid"].includes(normalized)) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    return url.toString().replace(/\?$/, "");
  } catch {
    return sourceUrl.trim();
  }
}

function emptyDiagnostics(stage: HunterDiagnosticStage, fetchedCount: number): HunterRunDiagnostics {
  return { stage, fetchedCount, scoredCount: 0, qualityFilteredCount: 0, rankingFilteredCount: 0, recordFilteredCount: 0 };
}

function withDegraded(
  result: Omit<HunterRunResult, "degradedSources" | "sourcesScanned">,
  degraded: ReadonlySet<string>,
  scanned: ReadonlySet<string>,
): HunterRunResult {
  const sourcesScanned = [...scanned].sort();
  const degradedSources = [...degraded].sort();
  return degradedSources.length
    ? { ...result, sourcesScanned, degradedSources }
    : { ...result, sourcesScanned };
}

function compactBrand(brand: BrandContextProjection) {
  return {
    brandName: brand.brandName.slice(0, 300),
    ...(brand.positioning ? { positioning: brand.positioning.slice(0, 300) } : {}),
    ...(brand.audience ? { audience: brand.audience.slice(0, 300) } : {}),
    ...(brand.voice ? { voice: brand.voice.slice(0, 300) } : {}),
    ...(brand.goals ? { goals: brand.goals.slice(0, 300) } : {}),
    ...(brand.boundaries ? { boundaries: brand.boundaries.slice(0, 300) } : {}),
  };
}

function compactIntelligenceProfile(profile: BrandIntelligenceProfile) {
  return {
    ...(profile.sectorPackId ? { sectorPackId: profile.sectorPackId } : {}),
    ...(profile.sector ? { sector: profile.sector.slice(0, 200) } : {}),
    ...(profile.subsector ? { subsector: profile.subsector.slice(0, 200) } : {}),
    geographies: boundedStrings(profile.geographies, 10, 120),
    languages: boundedStrings(profile.languages, 10, 120),
    audiences: boundedStrings(profile.audiences, 4, 160),
    topics: boundedStrings(profile.topics, 8, 160),
    excludedTopics: boundedStrings(profile.excludedTopics, 8, 160),
    goals: boundedStrings(profile.goals, 4, 200),
  };
}

// The Hermes bridge and its upstream providers enforce a much smaller practical
// request ceiling than the worker's original 32k serialization budget. Keep the
// complete evidence set for provenance and quality checks, but send the model a
// compact judgment packet that has reliable transport headroom.
const HUNTER_MODEL_EVIDENCE_LIMIT = 6;
const HUNTER_CONTEXT_MAX_CHARS = 6_000;
const HUNTER_EVIDENCE_TEXT_CHARS = 280;

function compactHunterContext(
  input: HunterRunInput,
  evidence: readonly DiscoveryEvidence[],
  documents: ReadonlyMap<string, NormalizedSourceDocument>,
) {
  const base = {
    brand: compactBrand(input.brand),
    ...(input.intelligenceProfile ? { intelligenceProfile: compactIntelligenceProfile(input.intelligenceProfile) } : {}),
    ...(input.intelligenceGraph ? {
      topicGraph: compactTopicGraph(input.intelligenceGraph),
      ...(input.intelligenceVersion !== undefined ? { intelligenceVersion: input.intelligenceVersion } : {}),
    } : {}),
  };
  const compactedEvidence = compactHunterEvidence(evidence, documents, base);
  const context = { ...base, evidence: compactedEvidence };
  if (JSON.stringify(context).length > HUNTER_CONTEXT_MAX_CHARS) {
    throw new Error("Hunter model context exceeded its deterministic serialization budget");
  }
  return context;
}

function compactHunterEvidence(
  evidence: readonly DiscoveryEvidence[],
  documents: ReadonlyMap<string, NormalizedSourceDocument>,
  baseContext: Record<string, JsonValue>,
) {
  const result: Array<Record<string, JsonValue>> = [];
  for (const item of evidence) {
    const document = documents.get(item.sourceUrl);
    const sourceText = item.summary ?? document?.transcript ?? document?.body ?? document?.description;
    const summary = sourceText?.trim().slice(0, HUNTER_EVIDENCE_TEXT_CHARS);
    const candidate: Record<string, JsonValue> = {
      title: item.title.slice(0, 220),
      ...(summary ? { summary } : {}),
      sourceUrl: item.sourceUrl,
      platform: item.platform,
      ...(item.publisher ? { publisher: item.publisher.slice(0, 120) } : {}),
      ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
      retrievedAt: item.retrievedAt,
      ...(document?.tags?.length ? { tags: document.tags.slice(0, 6).map((tag) => tag.slice(0, 60)) } : {}),
    };
    if (JSON.stringify({ ...baseContext, evidence: [...result, candidate] }).length <= HUNTER_CONTEXT_MAX_CHARS) {
      result.push(candidate);
      continue;
    }
    const metadataOnly = { ...candidate };
    delete (metadataOnly as { summary?: unknown }).summary;
    if (JSON.stringify({ ...baseContext, evidence: [...result, metadataOnly] }).length <= HUNTER_CONTEXT_MAX_CHARS) {
      result.push(metadataOnly);
      continue;
    }
    break;
  }
  return result;
}

function boundedStrings(values: readonly string[], count: number, chars: number): string[] {
  return values.slice(0, count).map((value) => value.slice(0, chars));
}

const QUERY_INTENTS = ["latest developments", "new release", "trend", "debate", "benchmark", "audience pain", "regulation", "new research", "tutorial", "misconception", "contrarian viewpoint"] as const;
function expandIntentPlans(base: ReturnType<typeof planSourceQueries>, input: HunterRunInput): ExecutableDiscoveryPlan[] {
  const graphTopics = input.intelligenceGraph?.nodes.filter((node) => !node.excluded).sort((a, b) => b.priority - a.priority).slice(0, 4) ?? [];
  const aliases = new Map(graphTopics.map((node) => [node.topic.toLowerCase(), node.aliases[0]]));
  const excluded = input.intelligenceProfile?.excludedTopics ?? [];
  const language = input.intelligenceProfile?.languages[0]; const geography = input.intelligenceProfile?.geographies[0];
  const rotationOffset = refreshRotationOffset(input.refreshSeed);
  return base.flatMap((plan, index) => {
    const node = graphTopics[index % Math.max(1, graphTopics.length)];
    const topic = node?.topic ?? plan.query;
    const alias = aliases.get(topic.toLowerCase());
    const intent = plan.source === "github" ? "new repo tool" : QUERY_INTENTS[(index + rotationOffset) % QUERY_INTENTS.length];
    const freshness = node?.freshness === "fresh" ? "past week" : "recent";
    const negative = excluded.slice(0, 3).map((item) => `-${quoteQuery(item)}`).join(" ");
    const sourceSyntax = plan.source === "github" ? `in:name,description,readme pushed:>${dateDaysAgo(90)}` : "";
    const query = [topic, alias, intent, freshness, geography, language, negative, sourceSyntax].filter(Boolean).join(" ").replace(/\s+/g, " ").trim().slice(0, 600);
    return [{ source: plan.source, query, explicit: false }];
  });
}
function refreshRotationOffset(seed: string | undefined): number {
  if (!seed) return 0;
  return [...seed].reduce((total, character) => total + character.charCodeAt(0), 0) % QUERY_INTENTS.length;
}
function compactTopicGraph(graph: BrandIntelligenceTopicGraph) { return { schemaVersion: graph.schemaVersion, sectorPack: graph.sectorPack.slice(0, 120), fingerprint: graph.fingerprint.slice(0, 120), nodes: graph.nodes.slice(0, 6).map((node) => ({ topic: node.topic.slice(0, 180), aliases: boundedStrings(node.aliases, 2, 80), ...(node.parent ? { parent: node.parent.slice(0, 180) } : {}), priority: node.priority, ...(node.confidence !== undefined ? { confidence: node.confidence } : {}), sourceIds: boundedStrings(node.sourceIds, 3, 80), freshness: node.freshness, preferred: node.preferred, excluded: node.excluded, authority: node.authority, origin: node.origin })) }; }
function enrichDiscoveryEvidence(item: DiscoveryEvidence, document: NormalizedSourceDocument): DiscoveryEvidence {
  const summary = document.transcript ?? document.body ?? document.description ?? item.summary;
  return { ...item, ...(summary ? { summary: summary.slice(0, 8_000) } : {}), contentHash: document.contentHash, providerVersion: document.providerVersion };
}
function rankDiscoveryEvidence(items: DiscoveryEvidence[], input: HunterRunInput): DiscoveryEvidence[] {
  const profile = input.intelligenceProfile;
  const topics = cleanDemoTopics(profile?.sectorPackId,
    input.intelligenceGraph?.nodes.filter((node) => !node.excluded).map((node) => node.topic) ?? profile?.topics ?? []);
  // OSS hybrid: BM25 + Model2Vec semantic ordering over the confirmed
  // sector/audience/offer/topic query, blended with freshness/authority.
  const query = [...(isDemoSectorPackId(profile?.sectorPackId) ? [] : [profile?.sector]), ...(profile?.audiences ?? []), ...cleanDemoTopics(profile?.sectorPackId, profile?.topics),
    ...(profile?.geographies ?? []), input.brand.audience, ...topics].filter(Boolean).join(" ");
  const hybrid = new Map(rankEvidenceHybrid(query, items).map((entry) => [entry.item.sourceUrl, entry.score]));
  const ranked = [...items].sort((a, b) =>
    ((hybrid.get(b.sourceUrl) ?? 0) * 4 + discoveryScore(b, topics))
    - ((hybrid.get(a.sourceUrl) ?? 0) * 4 + discoveryScore(a, topics))
    || a.sourceUrl.localeCompare(b.sourceUrl));
  const result: DiscoveryEvidence[] = []; const queues = new Map<string, DiscoveryEvidence[]>();
  for (const item of ranked) queues.set(item.platform, [...(queues.get(item.platform) ?? []), item]);
  while (queues.size) for (const [platform, queue] of queues) { const item = queue.shift(); if (item) result.push(item); if (!queue.length) queues.delete(platform); }
  return result;
}
function discoveryScore(item: DiscoveryEvidence, topics: readonly string[]) { const text = `${item.title} ${item.summary ?? ""}`.toLowerCase(); const fit = topics.reduce((score, topic) => score + (text.includes(topic.toLowerCase()) ? 1 : 0), 0); const freshness = item.publishedAt ? Math.max(0, 1 - ((Date.now() - Date.parse(item.publishedAt)) / 86_400_000) / 180) : 0; return fit * 2 + freshness + sourceAuthority(item.platform); }
function opportunityDetails(candidate: HunterJudgmentCandidate, source: DiscoveryEvidence, input: HunterRunInput): NonNullable<OpportunityCandidateInput["details"]> {
  const confidence = clamp01(candidate.confidence ?? Object.values(candidate.scores).reduce((sum, score) => sum + score, 0) / 6);
  const freshnessDays = Math.max(1, Math.min(365, Math.round(candidate.freshnessDays ?? 30)));
  return { topic: candidate.topic?.trim() || bestTopic(source, input) || candidate.title, proposedAngle: candidate.proposedAngle?.trim() || candidate.developmentDirection,
    hook: candidate.hook?.trim() || candidate.title, targetAudience: truncateTargetAudience(candidate.targetAudience) || truncateTargetAudience(input.intelligenceProfile?.audiences[0]) || "Brand audience",
    objective: candidate.objective?.trim() || input.intelligenceProfile?.goals[0] || "Build relevant authority", recommendedFormat: candidate.recommendedFormat?.trim() || "post",
    recommendedChannel: candidate.recommendedChannel?.trim() || "best-fit channel", confidence, expiresAt: new Date(Date.now() + freshnessDays * 86_400_000).toISOString(),
    estimatedEffort: candidate.estimatedEffort ?? "medium", ...(input.intelligenceVersion !== undefined ? { intelligenceVersion: input.intelligenceVersion } : {}) };
}
function bestTopic(source: DiscoveryEvidence, input: HunterRunInput) { const text = `${source.title} ${source.summary ?? ""}`.toLowerCase(); return input.intelligenceGraph?.nodes.filter((node) => !node.excluded && text.includes(node.topic.toLowerCase())).sort((a, b) => b.priority - a.priority)[0]?.topic ?? input.intelligenceProfile?.topics[0]; }
function sourceAuthority(platform: string) { return ["github", "hacker-news", "rss"].includes(platform) ? 0.9 : platform === "youtube" ? 0.75 : 0.6; }
function quoteQuery(value: string) { return /\s/.test(value) ? `"${value.replaceAll('"', "")}"` : value; }
function dateDaysAgo(days: number) { return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10); }
function clamp01(value: number) { return Math.max(0, Math.min(1, value)); }
function normalizedStoryKey(title: string) { return title.toLowerCase().replace(/\b(breaking|new|latest|update|release|announcing)\b/g, " ").match(/[a-z0-9]+/g)?.filter((token) => token.length > 2).sort().slice(0, 8).join("|") ?? ""; }

function nonEmpty(value: unknown): value is string { return typeof value === "string" && value.trim().length > 0; }
