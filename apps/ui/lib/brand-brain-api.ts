import type { BrandDto, BrandBrainBuildResponse, BrandBrainFieldDto, KnowledgeSourceDto } from "@kairo/contracts";
import { cookies } from "next/headers";
import { getBrandIdentity } from "./api";
import type { BrandBrainRuntimeData } from "./brand-brain-runtime";
import { instagramConnectionStatus, type InstagramChannelLike, type InstagramConnectionStatus } from "./instagram-connection-status";
import type { InstagramAnalysisSummary } from "./instagram-refresh";
import { brandBrainFromFields, residualQuestionsFromFields } from "@kairo/domain/brand-brain-wiring";
// Server-only module (next/headers above): semantic classifier
// vectors stay out of the browser bundle; routes are injected
// into light residual wiring. Env read per request, aligned
// with bootstrap's per-call read.
import {
  semanticEvidenceConfigFromEnv, semanticRoutesForFields,
} from "@kairo/domain/semantic-evidence";
/* ADR-001 (server-only, flag default OFF): evidence routes +
   draft planner computed here and injected; no model assets and
   no evidence-first code in the browser bundle. */
import {
  evidenceFirstConfigFromEnv, semanticSectorFromPack,
} from "@kairo/domain/semantic-evidence-config";
import {
  evidenceRoutesForFields, planEvidenceFirstDrafts,
} from "@kairo/domain/evidence-first";
import { suggestedSectorPack } from "./value-first";

/** Specificity wiring API consumer: every activation response carries
 *  the sector Brand Brain + named residual questions (max 3) derived
 *  from live fields. Suggested stays Suggested; owner answer via
 *  edit-field confirms geography/offers/services for draft regen. */
export function enrichActivation(data: BrandBrainRuntimeData): BrandBrainRuntimeData {
  // Preserve evidenceQuote/brandId (fresh 5d3e78): stripping them
  // lost Places/contact typed-fact receipts for activation consumers.
  const fields = (data.brain ?? []).map((f) => ({ ...f }));
  const pack = data.sectorClassification?.sectorPackId ?? suggestedSectorPack(fields);
  const date = new Date().toISOString().slice(0, 10);
  const evidenceFirst = evidenceFirstConfigFromEnv().enabled;
  return {
    ...data,
    brandBrain: brandBrainFromFields(fields, pack, date),
    residualQuestions: residualQuestionsFromFields(fields, pack, date, {
      ...(evidenceFirst
        ? { semanticRoutes: evidenceRoutesForFields(fields, pack) }
        : semanticEvidenceConfigFromEnv().enabled
          ? { semanticRoutes: semanticRoutesForFields(fields, pack) }
          : {}),
    }),
    ...(evidenceFirst ? {
      draftPlan: planEvidenceFirstDrafts({
        sector: semanticSectorFromPack(pack),
        fields: fields.map((f) => ({
          fieldKey: f.fieldKey, value: f.value, state: f.state,
          ...(f.evidenceQuote ? { evidenceQuote: f.evidenceQuote } : {}),
        })),
      }),
    } : {}),
  };
}

const apiBase = () => (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

export interface BrandBrainPageData {
  authenticated: boolean;
  brandId?: string;
  brandName: string;
  publicSourceUrl?: string;
  activation?: BrandBrainRuntimeData;
  instagram?: InstagramConnectionStatus;
  instagramAnalysis?: InstagramAnalysisSummary | null;
}

async function accessToken() {
  return (await cookies()).get("kairo_access_token")?.value ?? null;
}

function api(token: string, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("authorization", `Bearer ${token}`);
  if (init?.body != null) headers.set("content-type", "application/json");
  return fetch(`${apiBase()}${path}`, { ...init, cache: "no-store", headers });
}

async function bodyOrError<T>(response: Response, fallback: string): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(body?.detail ?? fallback);
  }
  return response.json() as Promise<T>;
}

export async function getBrandBrainData(requestedBrandId?: string, includeRecoveryLink = false): Promise<BrandBrainPageData> {
  const identity = await getBrandIdentity(requestedBrandId);
  if (!identity.authenticated || !identity.brandId) return { authenticated: identity.authenticated, brandName: identity.brandName };
  const [activation, publicSourceUrl, instagram, instagramAnalysis] = await Promise.all([
    readBrandDiscoveryActivation(identity.authenticated, identity.brandId),
    includeRecoveryLink && requestedBrandId === identity.brandId ? readBrandRecoveryLink(identity.brandId) : undefined,
    readInstagramConnectionStatus(identity.brandId),
    readInstagramAnalysisSummary(identity.brandId),
  ]);
  return { authenticated: identity.authenticated, brandId: identity.brandId, brandName: identity.brandName, publicSourceUrl, activation, instagram, instagramAnalysis };
}

/** Connection status from channel_accounts (same rows Settings reads),
 *  never inferred from a pasted link. */
export async function readInstagramConnectionStatus(brandId: string): Promise<InstagramConnectionStatus> {
  const token = await accessToken();
  if (!token) return instagramConnectionStatus({});
  const brand = encodeURIComponent(brandId);
  const [channelsRes, brandRes] = await Promise.all([
    api(token, `/api/v1/brands/${brand}/channel-accounts`).catch(() => null),
    api(token, `/api/v1/brands/${brand}`).catch(() => null),
  ]);
  const channels = channelsRes?.ok ? await channelsRes.json().catch(() => []) as InstagramChannelLike[] : [];
  const dto = brandRes?.ok ? await brandRes.json().catch(() => null) as BrandDto | null : null;
  return instagramConnectionStatus({ channels: Array.isArray(channels) ? channels : [], brandLink: dto?.publicSourceUrl });
}
export async function readInstagramAnalysisSummary(brandId: string): Promise<InstagramAnalysisSummary | null> {
  const token = await accessToken();
  if (!token) return null;
  try {
    const response = await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/channels/meta/instagram-analysis-summary`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return null;
    const body = await response.json().catch(() => null) as InstagramAnalysisSummary | null;
    return body?.ranking ? body : null;
  } catch { return null; }
}
async function readBrandRecoveryLink(brandId: string): Promise<string | undefined> {
  const token = await accessToken();
  if (!token) return undefined;
  try {
    const response = await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return undefined;
    const brand = await response.json() as BrandDto;
    return brand.id === brandId && typeof brand.publicSourceUrl === "string" ? brand.publicSourceUrl : undefined;
  } catch { return undefined; }
}

export async function readBrandDiscoveryActivation(authenticated: boolean, brandId?: string) {
  return authenticated && brandId ? getBrandBrainActivation(brandId).catch(() => undefined) : undefined;
}

export async function getBrandBrainActivation(brandId: string): Promise<BrandBrainRuntimeData> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to refresh Brand voice & facts.");
  return enrichActivation(await bodyOrError<BrandBrainRuntimeData>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/brain/activation`),
    "Kairo could not refresh Brand voice & facts.",
  ));
}

export interface SaveBrandBrainFieldInput {
  brandId: string;
  fieldKey: string;
  section: string;
  value: string;
  expectedVersion?: number;
  confirmationCandidateId?: string;
  confirmationCandidateRevision?: string;
  confirmationChannel?: "generic" | "bulk" | "residual" | "manual" | "ask" | "legacy" | "explicit-approval";
  explicitApproval?: boolean;
  provenance?: string;
  substantiation?: string;
}

/** PUT one field without the activation refresh, so bulk confirm can save
 *  distinct fields concurrently and refresh activation exactly once
 *  (was 2 serial API calls per field — a 15-field confirm took ~30). */
export async function putBrandBrainField(input: SaveBrandBrainFieldInput): Promise<BrandBrainFieldDto> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to edit Brand voice & facts.");
  const brand = encodeURIComponent(input.brandId);
  const field = encodeURIComponent(input.fieldKey);
  // Return the stored DTO: server union merges (residual skips)
  // can store more than the client sent, and the ack must report
  // what is actually stored. OLD PATH DISABLED 2026-12-22: DTO
  // discarded, ack echoed the client value.
  return bodyOrError<BrandBrainFieldDto>(await api(token, `/api/v1/brands/${brand}/brain/${field}`, {
    method: "PUT",
    body: JSON.stringify({ section: input.section, value: input.value, ...(input.expectedVersion !== undefined ? { expectedVersion: input.expectedVersion } : {}),
      ...(input.confirmationCandidateId ? { confirmationCandidateId: input.confirmationCandidateId } : {}),
      ...(input.confirmationCandidateRevision ? { confirmationCandidateRevision: input.confirmationCandidateRevision } : {}),
      ...(input.confirmationChannel ? { confirmationChannel: input.confirmationChannel } : {}),
      ...(input.explicitApproval ? { explicitApproval: true } : {}),
      ...(input.provenance ? { provenance: input.provenance } : {}),
      ...(input.substantiation ? { substantiation: input.substantiation } : {}) }),
  }), "Kairo could not save this brand detail.");
}

export async function saveBrandBrainField(input: SaveBrandBrainFieldInput): Promise<BrandBrainRuntimeData> {
  await putBrandBrainField(input);
  return getBrandBrainActivation(input.brandId);
}

export interface SourceAnalysisResult {
  source?: KnowledgeSourceDto;
  runtime?: BrandBrainRuntimeData;
  analysis: "analyzed" | "unavailable";
  /** Explicit retry state: blocked analysis is surfaced, never silent. */
  analysisRetry?: boolean;
  analysisMessage?: string;
  /** Places branch options (Suggested, owner pick only), when the
   *  blocked-site fallback returned them. Mock/shadow without a key. */
  placesFallback?: BrandBrainBuildResponse["placesFallback"];
}

async function analyzeSavedSource(
  token: string, brand: string, sourceId: string,
): Promise<Omit<SourceAnalysisResult, "source">> {
  let analysis: SourceAnalysisResult["analysis"] = "unavailable";
  let analysisRetry = true;
  let analysisMessage: string | undefined =
    "We could not read that page. Retry analysis or add details manually — nothing was guessed.";
  let placesFallback: SourceAnalysisResult["placesFallback"];
  try {
    const result = await bodyOrError<BrandBrainBuildResponse>(await api(token, `/api/v1/brands/${brand}/brain/bootstrap`, {
      method: "POST",
      body: JSON.stringify({ publicReferenceSourceId: sourceId }),
    }), "The public page could not be analyzed.");
    /* Blocked scoped analysis falls through server-side to Places;
       its explicit unavailable/retry state is surfaced verbatim.
       OLD PATH DISABLED 2026-12-21: failure swallowed, orphan brand
       with no analysis state. */
    if (result.analysis === "analyzed"
      || (result.sourceIds.includes(sourceId) && result.generatorStatus === "generated")) {
      analysis = "analyzed"; analysisRetry = false; analysisMessage = undefined;
    } else if (result.analysisMessage) analysisMessage = result.analysisMessage;
    placesFallback = result.placesFallback;
  } catch {
    // Saving a source and being able to inspect it are separate
    // outcomes — but the failure state above is returned, not hidden.
  }
  const state = { analysis, analysisRetry, ...(analysisMessage ? { analysisMessage } : {}) };
  try {
    const runtime = enrichActivation(await bodyOrError<BrandBrainRuntimeData>(await api(token, `/api/v1/brands/${brand}/brain/activation`), "Kairo could not refresh Brand voice & facts."));
    return { runtime, ...state, ...(placesFallback ? { placesFallback } : {}) };
  } catch {
    return { ...state, ...(placesFallback ? { placesFallback } : {}) };
  }
}

export async function addBrandBrainSource(input: { brandId: string; url: string }): Promise<SourceAnalysisResult> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to add a Brand source.");
  const brand = encodeURIComponent(input.brandId);
  const source = await bodyOrError<KnowledgeSourceDto>(await api(token, `/api/v1/brands/${brand}/sources`, {
    method: "POST",
    body: JSON.stringify({ type: "website", url: input.url }),
  }), "Kairo could not add this source.");
  return { source, ...(await analyzeSavedSource(token, brand, source.id)) };
}

export async function refreshBrandBrainSource(input: { brandId: string; sourceId: string }): Promise<SourceAnalysisResult> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to refresh a Brand source.");
  return analyzeSavedSource(token, encodeURIComponent(input.brandId), input.sourceId);
}

export async function setBrandBrainSourceStatus(input: { brandId: string; sourceId: string; status: "active" | "disabled" }): Promise<BrandBrainRuntimeData> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to manage Brand sources.");
  const brand = encodeURIComponent(input.brandId);
  const source = encodeURIComponent(input.sourceId);
  const action = input.status === "active" ? "enable" : "disable";
  await bodyOrError(await api(token, `/api/v1/brands/${brand}/sources/${source}/${action}`, { method: "POST" }), "Kairo could not update this source.");
  return enrichActivation(await bodyOrError<BrandBrainRuntimeData>(await api(token, `/api/v1/brands/${brand}/brain/activation`), "Kairo could not refresh Brand voice & facts."));
}

export async function saveBrandDiscoveryTopic(input: {
  brandId: string;
  topicId: string;
  expectedRevision: number;
  name: string;
  audience: string;
  entities: string[];
}): Promise<BrandBrainRuntimeData> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to edit Idea search.");
  const brand = encodeURIComponent(input.brandId);
  const topic = encodeURIComponent(input.topicId);
  await bodyOrError(await api(token, `/api/v1/brands/${brand}/discovery-plan/topics/${topic}`, {
    method: "PATCH",
    body: JSON.stringify({ expectedRevision: input.expectedRevision, name: input.name, audience: input.audience, entities: input.entities }),
  }), "Kairo could not save this search topic.");
  return enrichActivation(await bodyOrError<BrandBrainRuntimeData>(await api(token, `/api/v1/brands/${brand}/brain/activation`), "Kairo could not refresh Idea search."));
}
