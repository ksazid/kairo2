import type { PublishingFormat } from "@kairo/contracts";
import type { HunterRunDiagnostics } from "@kairo/contracts";
import { cookies } from "next/headers";
import { loadAccessibleBrandDirectory, resolveAccessibleBrand, workspaceForBrand } from "./brand-access";
import { buildContinueItems, enrichContinueItems, type CampaignSummary, type ContinueItem, type CreationFormat, type IdeaSummary, type QueueAssetInfo } from "./home";
import { settingsFallback, type PresenterResponse, type SettingsChannel, type SettingsData } from "./settings-data";
import type { ConceptMockupView } from "./concept-mockup";
import type { InsightIdeaReference } from "./insights";

export type HomeOpportunity = {
  id: string;
  title: string;
  rationale?: string;
  whyNow?: string;
  developmentDirection?: string;
  status?: "new" | "saved" | "ignored" | "developing";
  evidenceSources?: Array<{ id: string; title: string; summary?: string; sourceUrl: string; publisher?: string; publishedAt?: string; retrievedAt: string; provider: string }>;
  createdAt?: string;
  updatedAt?: string;
  scores?: { relevance?: number; audienceFit?: number; overall?: number };
  details?: {
    recommendedFormat?: string;
    recommendedChannel?: string;
    proposedAngle?: string;
    hook?: string;
    targetAudience?: string;
    objective?: string;
    confidence?: number;
    source?: string;
    evidenceSource?: string;
  };
  intelligence?: {
    schemaVersion: "2";
    title: string;
    sanitizedSummary: string;
    whyNow: string;
    proposedAngle: string;
    evidence: { confidence: number; confidenceLabel: "High" | "Medium" | "Emerging"; signalIds: string[] };
    explanation: { whyRecommended: string; evidenceSummary: string; brandFitReason: string; uncertainty?: string; userControl: string };
    provenance: { rankingVersion: string; eeiVersion: string; hunterRunId: string };
  };
  conceptMockup?: ConceptMockupView;
  conceptMockupGeneratedAt?: string;
};

export type HomeData = {
  authenticated: boolean;
  brandId?: string;
  brandName: string;
  opportunities: HomeOpportunity[];
  continueItems: ContinueItem[];
  /** Set when part of Home failed to load; the UI must say so instead of showing empty states. */
  loadError?: string;
  learning?: { statement: string; interpretation?: string };
};

export type CampaignView = {
  id: string;
  workspaceId: string;
  brandId: string;
  ideaId: string | null;
  name: string;
  objective: string;
  status: "draft" | "in-progress" | "scheduled" | "published";
  createdAt: string;
  plannedAssetCount?: number;
};

export type ContentAssetView = {
  id: string;
  campaignId: string;
  channel: "linkedin" | "instagram" | "facebook" | "manual";
  format: string;
  audience: string;
  topic: string;
  hookType: string;
  cta: string;
  currentVersion: number;
  status: "draft" | "archived";
  createdAt: string;
};

export type ContentVersionView = {
  id: string;
  assetId: string;
  version: number;
  content: string;
  actor: "user" | "ai";
  createdAt: string;
  libraryAssetRefs?: Array<{ libraryAssetId?: string; name?: string; kind: "image" | "video" | "document" | "other"; mimeType?: string; previewRef?: string; source?: string; provider?: string }>;
  /** Structured media provenance persisted on the version;
   *  recomputed from refs on read (QA e78a852 B.2). */
  mediaSource?: "owner" | "brand" | "stock" | "ai" | "none";
  mediaAttribution?: string;
};

export type CampaignDetailView = {
  saved?: boolean;
  campaign: CampaignView;
  assets: Array<{ asset: ContentAssetView; versions: ContentVersionView[] }>;
};

export type ContentReviewFinding = {
  code?: string;
  message: string;
  severity?: "hard-fail" | "revision" | "advisory";
  claimId?: string;
  evidence?: { text: string; freshness: "fresh" | "aging" | "stale" | "unknown"; sources: Array<{ sourceUrl: string; sourceTitle: string; publishedAt?: string; retrievedAt: string }> };
};
export type EditorialReviewClaimView = NonNullable<ContentReviewFinding["evidence"]> & {
  claimId: string;
  verificationState: "supported" | "contradicted" | "unresolved";
};
export type ContentReviewStatusView = {
  review: { versionId: string; status: "review" | "revision-required" | "passed" | "archived"; truth?: { findings: ContentReviewFinding[]; editorialClaims?: EditorialReviewClaimView[] }; critic?: { score: number; findings: ContentReviewFinding[] } } | null;
  approval: { versionId: string; approvedAt: string; destination?: { channel: "linkedin" | "instagram" | "facebook" | "manual"; accountRef: string } } | null;
};

export type ChannelAccountView = {
  id: string;
  channel: "linkedin" | "instagram" | "facebook" | "manual";
  accountRef: string;
  displayName: string;
  capabilities: Array<"publish-text" | "publish-image" | "publish-video" | "publish-carousel" | "publish-reel">;
  status: "connected" | "reconnect-required" | "disabled";
  /** How the account connected; Meta audio needs "facebook-login". */
  authMethod?: "facebook-login" | "instagram-login" | "provider-native";
};

export type PublishCommandView = {
  id?: string;
  approvedAssetVersionId?: string;
  attemptCount?: number;
  assetId: string;
  versionId: string;
  scheduledFor: string;
  status: "scheduled" | "dispatching" | "published" | "failed" | "unknown" | "manual-required" | "cancelled";
  createdAt: string;
  publishedUrl?: string;
  failureReason?: string;
};

export type ContentData = HomeData & {
  details: CampaignDetailView[];
  reviews: Record<string, ContentReviewStatusView | null>;
  commands: PublishCommandView[];
  publishingActivityAvailable?: boolean;
  channelAccounts: ChannelAccountView[];
  mediaPreviews: Record<string, string>;
  /** Rendered first-slide thumbnails for carousel assets, by asset id. */
  carouselPreviews: Record<string, { previewUrl: string; slideCount: number }>;
  /** Parts that failed to load (e.g. "your content", "publishing status"); empty means complete. */
  loadErrors?: string[];
};

export type SimpleCreation = {
  id: string;
  status: "queued" | "understanding-goal" | "researching" | "choosing-angle" | "building-campaign" | "ready" | "needs-attention";
  progress: { message: string };
  campaignId?: string;
  assetId?: string;
  failureReason?: string;
};

export type ManualHunterRun = {
  evidenceCount: number;
  candidateCount: number;
  opportunityCount: number;
  degradedSources?: string[];
  diagnostics?: HunterRunDiagnostics;
};

export type CreatedBrand = {
  id: string;
  name: string;
  workspaceId: string;
  enrichmentIncomplete?: true;
  analysis?: "analyzed" | "unavailable";
  analysisRetry?: boolean;
  analysisMessage?: string;
};

const apiBase = () => (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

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
  return await response.json() as T;
}

function emptyHomeData(authenticated: boolean, requestedBrandId?: string): HomeData {
  return {
    authenticated,
    brandName: authenticated ? (requestedBrandId ? "Brand unavailable" : "Choose Brand") : "Preview Brand",
    opportunities: [],
    continueItems: [],
  };
}

/** Lightweight identity for setup/brand pages (fresh 5d3e78 Step-2
 *  crash 5/5): directory only, never the four Home endpoints.
 *  OLD PATH DISABLED: getBrandBrainData rode getHomeData, so any
 *  Home 500/non-JSON crashed /setup for every fresh brand. */
export async function getBrandIdentity(requestedBrandId?: string): Promise<{ authenticated: boolean; brandId?: string; brandName: string }> {
  const token = await accessToken();
  if (!token) return { authenticated: false, brandName: "Preview Brand" };
  const directory = await loadAccessibleBrandDirectory({ token, apiBase: apiBase() });
  if (!directory.authenticated) return { authenticated: false, brandName: "Preview Brand" };
  const brand = resolveAccessibleBrand(directory.brands, requestedBrandId);
  if (!brand) return { authenticated: true, brandName: requestedBrandId ? "Brand unavailable" : "Choose Brand" };
  return { authenticated: true, brandId: brand.id, brandName: brand.name };
}

export async function getHomeData(requestedBrandId?: string): Promise<HomeData> {
  const token = await accessToken();
  if (!token) return emptyHomeData(false, requestedBrandId);

  const directory = await loadAccessibleBrandDirectory({ token, apiBase: apiBase() });
  if (!directory.authenticated) return emptyHomeData(false, requestedBrandId);

  const brand = resolveAccessibleBrand(directory.brands, requestedBrandId);
  if (!brand) return emptyHomeData(true, requestedBrandId);

  const base = `/api/v1/brands/${encodeURIComponent(brand.id)}`;
  const safeApi = (path: string) => api(token, path).catch(() => null);
  const safeJson = async <T,>(response: Response | null, fallback: T): Promise<T> =>
    response?.ok ? await response.json().catch(() => fallback) as T : fallback;
  const [opportunitiesResponse, campaignsResponse, ideasResponse, learningsResponse] = await Promise.all([
    safeApi(`${base}/opportunities`),
    safeApi(`${base}/campaigns`),
    safeApi(`${base}/ideas`),
    safeApi(`${base}/learnings`),
  ]);
  const rawOpportunities = await safeJson<HomeOpportunity[]>(opportunitiesResponse, []);
  const opportunities = await Promise.all(rawOpportunities.map(async (opportunity) => {
    if (!opportunity.conceptMockup) return opportunity;
    const assetsResponse = await safeApi(`${base}/opportunities/${encodeURIComponent(opportunity.id)}/concept-assets`);
    if (!assetsResponse?.ok) return opportunity;
    const assets = await safeJson<NonNullable<ConceptMockupView["assets"]> | null>(assetsResponse, null);
    if (!assets) return opportunity;
    return { ...opportunity, conceptMockup: { ...opportunity.conceptMockup, assets } };
  }));
  const campaigns = await safeJson<CampaignSummary[]>(campaignsResponse, []);
  const ideas = await safeJson<IdeaSummary[]>(ideasResponse, []);
  const learnings = await safeJson<Array<{ statement: string; interpretation?: string; status: string; createdAt: string }>>(learningsResponse, []);
  const learning = learnings.filter((item) => item.status === "accepted").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const homeLoadFailed = !opportunitiesResponse?.ok || !campaignsResponse?.ok || !ideasResponse?.ok;
  return {
    authenticated: true,
    brandId: brand.id,
    brandName: brand.name,
    opportunities,
    continueItems: buildContinueItems(brand.id, campaigns, ideas),
    ...(homeLoadFailed ? { loadError: "Couldn't load everything on Home. Your content is safe — this is not an empty account." } : {}),
    ...(learning ? { learning: { statement: learning.statement, ...(learning.interpretation ? { interpretation: learning.interpretation } : {}) } } : {}),
  };
}

/** This-week queue enrichment: first real asset per queued campaign, with
 *  its rendered thumbnail and review status, fetched in parallel. Any
 *  failure degrades that card to the labelled placeholder — Home never
 *  blocks on queue artwork. */
export async function getQueueItems(brandId: string, items: ContinueItem[]): Promise<ContinueItem[]> {
  const campaignItems = items.filter((item) => item.kind === "campaign");
  if (!campaignItems.length) return enrichContinueItems(items, brandId, {});
  const token = await accessToken();
  if (!token) return enrichContinueItems(items, brandId, {});
  const brand = encodeURIComponent(brandId);
  const [mediaResponse, carouselResponse, details] = await Promise.all([
    api(token, `/api/v1/brands/${brand}/home-media`).catch(() => null),
    api(token, `/api/v1/brands/${brand}/carousel-thumbnails`).catch(() => null),
    Promise.all(campaignItems.map(async (item) => {
      const response = await api(token, `/api/v1/brands/${brand}/campaigns/${encodeURIComponent(item.id)}`).catch(() => null);
      return response?.ok ? await response.json().catch(() => null) as CampaignDetailView | null : null;
    })),
  ]);
  const mediaAssets = mediaResponse?.ok ? await mediaResponse.json().catch(() => []) as Array<{ id: string; previewUrl: string }> : [];
  const mediaPreviews = Object.fromEntries((Array.isArray(mediaAssets) ? mediaAssets : []).map((a) => [a.id, a.previewUrl]));
  const carouselAssets = carouselResponse?.ok ? await carouselResponse.json().catch(() => []) as Array<{ assetId: string; previewUrl: string }> : [];
  const carouselPreviews = Object.fromEntries((Array.isArray(carouselAssets) ? carouselAssets : [])
    .filter((a) => a?.assetId && a?.previewUrl).map((a) => [a.assetId, a.previewUrl]));
  const assetsByCampaign: Record<string, QueueAssetInfo> = {};
  await Promise.all(details.map(async (detail) => {
    const entry = detail?.assets.find(({ asset }) => (asset as { status?: string }).status !== "archived");
    if (!detail || !entry) return;
    const { asset, versions } = entry;
    const current = versions.find((version) => version.version === asset.currentVersion);
    const libraryThumb = current?.libraryAssetRefs
      ?.filter((ref) => ref.kind === "image")
      .map((ref) => ref.previewRef ?? (ref.libraryAssetId ? mediaPreviews[ref.libraryAssetId] : undefined))
      .find((url): url is string => Boolean(url));
    const format = asset.format.toLowerCase();
    let statusLabel: string | undefined;
    const reviewResponse = await api(token, `/api/v1/brands/${brand}/assets/${encodeURIComponent(asset.id)}/review-status`).catch(() => null);
    if (reviewResponse?.ok) {
      const review = await reviewResponse.json().catch(() => null) as ContentReviewStatusView | null;
      statusLabel = review?.approval && review.approval.versionId === current?.id ? "Approved"
        : review?.review?.status === "passed" ? "Ready to approve"
        : review?.review?.status === "revision-required" ? "Changes needed"
        : "Draft — needs review";
    }
    assetsByCampaign[detail.campaign.id] = {
      campaignId: detail.campaign.id,
      assetId: asset.id,
      title: asset.topic,
      formatLabel: format.includes("carousel") ? "Carousel" : format.includes("reel") || format.includes("video") ? "Reel" : "Post",
      ...((carouselPreviews[asset.id] ?? libraryThumb) ? { thumbnailUrl: carouselPreviews[asset.id] ?? libraryThumb } : {}),
      ...(statusLabel ? { statusLabel } : {}),
    };
  }));
  return enrichContinueItems(items, brandId, assetsByCampaign);
}

export async function createBrand(input: { brandName: string; publicSourceUrl: string }): Promise<CreatedBrand> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to add a Brand.");
  const directory = await loadAccessibleBrandDirectory({ token, apiBase: apiBase() });
  if (!directory.authenticated) throw new Error("Sign in to add a Brand.");

  const workspace = directory.workspaces[0];
  const brand = workspace
    ? await bodyOrError<CreatedBrand>(
        await api(token, `/api/v1/workspaces/${encodeURIComponent(workspace.id)}/brands`, {
          method: "POST",
          body: JSON.stringify(input),
        }),
        "Kairo could not create this Brand.",
      )
    : (await bodyOrError<{ workspace: { id: string }; brand: CreatedBrand }>(
        await api(token, "/api/v1/workspaces", {
          method: "POST",
          body: JSON.stringify({
            workspaceName: input.brandName,
            brandName: input.brandName,
            publicSourceUrl: input.publicSourceUrl,
          }),
        }),
        "Kairo could not create your first workspace and Brand.",
      )).brand;

  // The Brand already exists. An enrichment failure must not send the user
  // back to the creation form, where a retry can create another Brand.
  try {
    const bootstrapResponse = await api(token, `/api/v1/brands/${encodeURIComponent(brand.id)}/brain/bootstrap`, {
      method: "POST",
      body: JSON.stringify({ publicReferenceUrl: input.publicSourceUrl }),
    });
    const unavailable = { ...brand, enrichmentIncomplete: true as const,
      analysis: "unavailable" as const, analysisRetry: true,
      analysisMessage: "We could not read your website. Retry analysis or add details manually — nothing was guessed." };
    if (!bootstrapResponse.ok) return unavailable;
    const result = await bootstrapResponse.json() as { generatorStatus?: string; sourceIds?: string[];
      analysis?: "analyzed" | "unavailable"; analysisRetry?: boolean; analysisMessage?: string };
    /* Explicit analysis state, never a silent orphan brand.
       OLD PATH DISABLED: bootstrap failure swallowed to a flag only. */
    return result.analysis === "analyzed"
      || (result.generatorStatus === "generated" && Array.isArray(result.sourceIds) && result.sourceIds.length > 0)
      ? { ...brand, analysis: "analyzed" as const, analysisRetry: false }
      : { ...unavailable, ...(result.analysisMessage ? { analysisMessage: result.analysisMessage } : {}) };
  } catch {
    return { ...brand, enrichmentIncomplete: true, analysis: "unavailable", analysisRetry: true,
      analysisMessage: "We could not read your website. Retry analysis or add details manually — nothing was guessed." };
  }
}

export async function getSettingsData(requestedBrandId?: string, requestedWorkspaceId?: string): Promise<SettingsData> {
  const token = await accessToken();
  if (!token) return settingsFallback();

  const directory = await loadAccessibleBrandDirectory({ token, apiBase: apiBase() });
  if (!directory.authenticated) return settingsFallback();

  const account = {
    ...(directory.account?.id ? { id: directory.account.id } : {}),
    displayName: directory.account?.displayName ?? directory.account?.email ?? "Kairo member",
    ...(directory.account?.email ? { email: directory.account.email } : {}),
  };
  const selectedWorkspace = requestedWorkspaceId ? directory.workspaces.find(item => item.id === requestedWorkspaceId) : undefined;
  const subset = requestedWorkspaceId ? selectedWorkspace ? directory.brands.filter(item => item.workspaceId === selectedWorkspace.id) : [] : directory.brands;
  const brand = resolveAccessibleBrand(subset, requestedBrandId);
  const workspace = workspaceForBrand(directory.workspaces, brand) ?? (requestedWorkspaceId ? selectedWorkspace ?? null : !requestedBrandId ? directory.workspaces[0] ?? null : null);

  if (!brand) {
    return {
      authenticated: true,
      account,
      workspace,
      workspaces: directory.workspaces,
      brand: null,
      brands: subset,
      channels: [],
      presenter: null,
    };
  }

  const base = `/api/v1/brands/${encodeURIComponent(brand.id)}`;
  const [channelsResponse, presenterResponse, brandResponse] = await Promise.all([
    api(token, `${base}/channel-accounts`),
    api(token, `${base}/presenter`),
    api(token, base).catch(() => null),
  ]);
  const brandDto = brandResponse?.ok ? await brandResponse.json().catch(() => null) as { publicSourceUrl?: string } | null : null;
  return {
    authenticated: true,
    account,
    workspace,
    workspaces: directory.workspaces,
    brand,
    brands: subset.filter(item => !workspace || item.workspaceId === workspace.id),
    channels: channelsResponse.ok ? await channelsResponse.json() as SettingsChannel[] : [],
    brandLink: brandDto?.publicSourceUrl,
    presenter: presenterResponse.ok ? await presenterResponse.json() as PresenterResponse : null,
  };
}

export async function saveSettingsPresenter(brandId: string, body: Record<string, unknown>): Promise<PresenterResponse> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to save this presenter.");
  return bodyOrError<PresenterResponse>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/presenter`, { method: "PUT", body: JSON.stringify(body) }),
    "Kairo could not save this presenter.",
  );
}

export async function getInsightIdeaTopic(brandId: string, reference: InsightIdeaReference): Promise<string | undefined> {
  const token = await accessToken();
  if (!token) return undefined;
  try {
    const result = await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(reference.campaignId)}`, { signal: AbortSignal.timeout(5_000) });
    if (!result.ok) return undefined;
    const detail = await result.json() as CampaignDetailView;
    if (detail.campaign?.brandId !== brandId || detail.campaign.id !== reference.campaignId || !Array.isArray(detail.assets)) return undefined;
    const entry = detail.assets.find(({ asset }) => asset.id === reference.assetId && asset.campaignId === reference.campaignId);
    if (!entry?.versions.some(version => version.id === reference.versionId && version.assetId === reference.assetId && version.version === entry.asset.currentVersion)) return undefined;
    return entry.asset.topic.trim() || undefined;
  } catch {
    return undefined;
  }
}

export async function getContentData(requestedBrandId?: string, scope?: { campaignId: string; assetId: string }): Promise<ContentData> {
  const identity = await getHomeData(requestedBrandId);
  if (!identity.authenticated || !identity.brandId) return { ...identity, details: [], reviews: {}, commands: [], channelAccounts: [], mediaPreviews: {}, carouselPreviews: {} };
  const token = await accessToken();
  if (!token) return { ...identity, details: [], reviews: {}, commands: [], channelAccounts: [], mediaPreviews: {}, carouselPreviews: {} };
  const brand = encodeURIComponent(identity.brandId);
  const [campaignsResponse, commandsResponse, accountsResponse, mediaResponse, carouselResponse] = await Promise.all([
    api(token, `/api/v1/brands/${brand}/campaigns${scope ? `/${encodeURIComponent(scope.campaignId)}` : ""}`),
    api(token, `/api/v1/brands/${brand}/calendar`),
    api(token, `/api/v1/brands/${brand}/channel-accounts`),
    api(token, `/api/v1/brands/${brand}/home-media`),
    // Rendered carousel slides are not library refs; without this the
    // content list can only show "Preview pending" for those cards.
    // A failure here (e.g. an older API during rollout) degrades to that
    // fallback rather than a load-error banner.
    api(token, `/api/v1/brands/${brand}/carousel-thumbnails`).catch(() => null),
  ]);
  const campaignPayload = campaignsResponse.ok ? await campaignsResponse.json() as CampaignView[] | CampaignDetailView : null;
  const commands = commandsResponse.ok ? await commandsResponse.json() as PublishCommandView[] : [];
  const channelAccounts = accountsResponse.ok ? await accountsResponse.json() as ChannelAccountView[] : [];
  const mediaAssets = mediaResponse.ok ? await mediaResponse.json() as Array<{ id: string; previewUrl: string }> : [];
  const mediaPreviews = Object.fromEntries(mediaAssets.map((asset) => [asset.id, asset.previewUrl]));
  const carouselAssets = carouselResponse?.ok ? await carouselResponse.json().catch(() => []) as Array<{ assetId: string; previewUrl: string; slideCount: number }> : [];
  const carouselPreviews = Object.fromEntries((Array.isArray(carouselAssets) ? carouselAssets : [])
    .filter((asset) => asset?.assetId && asset?.previewUrl)
    .map((asset) => [asset.assetId, { previewUrl: asset.previewUrl, slideCount: asset.slideCount }])) as ContentData["carouselPreviews"];
  const loadErrors: string[] = [];
  if (!campaignsResponse.ok) loadErrors.push("your content");
  if (!commandsResponse.ok) loadErrors.push("publishing status");
  if (!accountsResponse.ok) loadErrors.push("connected accounts");
  if (!mediaResponse.ok) loadErrors.push("media previews");
  let detailFailed = false;
  const details = scope ? (campaignPayload && !Array.isArray(campaignPayload) ? [campaignPayload] : []) :
    await Promise.all((Array.isArray(campaignPayload) ? campaignPayload : []).map(async (campaign) => {
      const response = await api(token, `/api/v1/brands/${brand}/campaigns/${encodeURIComponent(campaign.id)}`);
      if (!response.ok) detailFailed = true;
      return response.ok ? await response.json() as CampaignDetailView : { campaign, assets: [] };
    }));
  if (detailFailed && !loadErrors.includes("your content")) loadErrors.push("your content");
  const assets = details.flatMap((detail) => detail.assets.map((entry) => entry.asset)).filter((asset) => !scope || asset.id === scope.assetId);
  let reviewFailed = false;
  const reviews = Object.fromEntries(await Promise.all(assets.map(async (asset) => {
    const response = await api(token, `/api/v1/brands/${brand}/assets/${encodeURIComponent(asset.id)}/review-status`);
    if (!response.ok) reviewFailed = true;
    return [asset.id, response.ok ? await response.json() as ContentReviewStatusView : null] as const;
  })));
  if (reviewFailed) loadErrors.push("review status");
  return { ...identity, details, reviews, commands, channelAccounts, mediaPreviews, carouselPreviews, publishingActivityAvailable: campaignsResponse.ok && commandsResponse.ok, ...(loadErrors.length ? { loadErrors } : {}) };
}

export async function generateContentImage(brandId: string, campaignId: string, assetId: string, expectedVersion: number) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to generate a content image.");
  return bodyOrError<{ mediaAssetId: string; source: "generated"; mimeType: string; contentVersion: number }>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/generate-image`, { method: "POST", body: JSON.stringify({ expectedVersion }) }),
    "Kairo could not generate this image.",
  );
}

export async function selectContentLibraryAssets(brandId: string, campaignId: string, assetId: string, expectedVersion: number, libraryAssetIds: string[]) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to update draft media.");
  return bodyOrError<CampaignDetailView>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/library-assets`, { method: "POST", body: JSON.stringify({ expectedVersion, libraryAssetIds }) }),
    "Kairo could not update draft media.",
  );
}

export async function addCampaignPrivateDraft(brandId: string, campaignId: string, input: { requestId: string; format: string; topic: string; audience: string; cta: string; content: string }): Promise<{ assetId: string }> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to add a draft.");
  return bodyOrError<{ assetId: string }>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/private-drafts`, { method: "POST", body: JSON.stringify(input) }),
    "Kairo could not add this draft. Retry to check the same request.",
  );
}

export async function saveCampaignBookmark(brandId: string, campaignId: string, saved: boolean): Promise<{ saved: boolean }> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to save this campaign.");
  return bodyOrError<{ saved: boolean }>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/bookmark`, { method: "PUT", body: JSON.stringify({ saved }) }),
    "Kairo could not update this campaign bookmark.",
  );
}

export async function saveContentVersion(brandId: string, campaignId: string, assetId: string, input: { expectedVersion: number; content: string }): Promise<CampaignDetailView> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to save this content.");
  return bodyOrError<CampaignDetailView>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/versions`, { method: "POST", body: JSON.stringify(input) }), "Kairo could not save this content version.");
}

export type ClaimRecoveryOptionsView = { version: number; replacements: Array<{ id: string; text: string }>; clearsMedia: boolean };

export async function contentClaimRecoveryOptions(brandId: string, campaignId: string, assetId: string, expectedVersion: number) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to load claim recovery options.");
  return bodyOrError<ClaimRecoveryOptionsView>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/claim-recovery?expectedVersion=${expectedVersion}`),
    "Kairo could not load claim recovery options.",
  );
}

export async function recoverContentClaim(brandId: string, campaignId: string, assetId: string, input: { expectedVersion: number; mode: "remove" | "replace"; claimId?: string }) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to recover this claim.");
  return bodyOrError<CampaignDetailView>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/claim-recovery`, { method: "POST", body: JSON.stringify(input) }),
    "Kairo could not recover this claim.",
  );
}

export async function reviewContentVersion(brandId: string, campaignId: string, assetId: string, expectedVersion: number) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to review this content.");
  return bodyOrError<ContentReviewStatusView["review"]>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/review`, { method: "POST", body: JSON.stringify({ expectedVersion, brandContextVersion: `${brandId}@current`, revisionCycle: 0 }) }), "Kairo could not review this content version.");
}

export async function approveContentVersion(brandId: string, campaignId: string, assetId: string, input: { expectedVersion: number; destination: ChannelAccountView }) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to approve this content.");
  return bodyOrError<ContentReviewStatusView["approval"]>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/approve`, { method: "POST", body: JSON.stringify({ expectedVersion: input.expectedVersion, destination: { channel: input.destination.channel, accountRef: input.destination.accountRef } }) }), "Kairo could not approve this content version.");
}

export async function scheduleContentVersion(brandId: string, campaignId: string, assetId: string, input: { channelAccountId: string; contentType: PublishingFormat; scheduledFor?: string; expectedVersion: number; publishNowFrom?: { commandId: string; scheduledFor: string; status: "scheduled" | "cancelled" } }) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to publish or schedule this content.");
  return bodyOrError<PublishCommandView>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/schedule`, { method: "POST", body: JSON.stringify(input) }), "Kairo could not queue this content.");
}

export async function resumeInstagramPublish(brandId: string, commandId: string, input: { campaignId: string; assetId: string; expectedVersion: number }, format: "reel" | "carousel") {
  const token = await accessToken();
  if (!token) throw new Error("Sign in as the workspace owner to continue this Instagram post.");
  return bodyOrError<PublishCommandView>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/publish-commands/${encodeURIComponent(commandId)}/resume-instagram-${format}`, {
    method: "POST", body: JSON.stringify(input),
  }), "Kairo could not safely resume this Instagram post.");
}

export async function resolveUnknownPublish(brandId: string, commandId: string, input: { outcome: "published" | "not-published"; confirmedCheckedDestination: true; publishedUrl?: string }) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to resolve this publish result.");
  return bodyOrError<PublishCommandView>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/publish-commands/${encodeURIComponent(commandId)}/resolve-unknown`, { method: "POST", body: JSON.stringify(input) }), "Kairo could not record the checked publish result.");
}
export async function keepOneDuplicate(brandId: string, keepAssetId: string, archiveAssetIds: string[]) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to archive duplicates.");
  return bodyOrError<{ keptAssetId: string; archivedAssetIds: string[]; skipped: Array<{ assetId: string; reason: string }> }>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/content/duplicates/keep-one`, { method: "POST", body: JSON.stringify({ keepAssetId, archiveAssetIds, confirmed: true }) }),
    "Kairo could not archive the duplicate copies.");
}
export async function archiveDraft(brandId: string, assetId: string) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to archive this draft.");
  return bodyOrError<{ assetId: string; status: "archived" }>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/content/assets/${encodeURIComponent(assetId)}/archive`, { method: "POST", body: JSON.stringify({ confirmed: true }) }),
    "Kairo could not archive this draft.");
}
export async function changeCalendarCommand(brandId: string, commandId: string, action: "cancel" | "reschedule", input: { expectedScheduledFor: string; scheduledFor?: string; expectedStatus?: unknown }) {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to update this schedule.");
  return bodyOrError<PublishCommandView>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/publish-commands/${encodeURIComponent(commandId)}/${action}`, {
    method: "POST", body: JSON.stringify(input),
  }), "Kairo could not update this schedule.");
}

export type ExternalInstagramPostLink = { published_url: string; shortcode: string; version_id: string; linked_at: string };
function externalPostPath(brandId: string, campaignId: string, assetId: string) {
  return `/api/v1/brands/${encodeURIComponent(brandId)}/campaigns/${encodeURIComponent(campaignId)}/assets/${encodeURIComponent(assetId)}/external-instagram-post`;
}
export async function getExternalInstagramPostLink(brandId: string, campaignId: string, assetId: string): Promise<ExternalInstagramPostLink | null> {
  const token = await accessToken(); if (!token) return null;
  const response = await api(token, externalPostPath(brandId, campaignId, assetId));
  if (!response.ok) return null;
  return (await response.json() as { link: ExternalInstagramPostLink | null }).link;
}
export async function linkExternalInstagramPost(brandId: string, campaignId: string, assetId: string, input: { publishedUrl: string; channelAccountId?: string; expectedVersion: number }) {
  const token = await accessToken(); if (!token) throw new Error("Sign in to link an Instagram post.");
  return bodyOrError<{ link: ExternalInstagramPostLink; metricsStatus: "unavailable" }>(await api(token, externalPostPath(brandId, campaignId, assetId), { method: "POST", body: JSON.stringify(input) }), "Kairo could not link this Instagram post.");
}

export async function startHomeCreation(input: {
  brandId: string;
  requestId?: string;
  plannedAssetCount?: number;
  format: CreationFormat;
  opportunityId?: string;
  title?: string;
  direction?: string;
  source?: string;
}): Promise<SimpleCreation> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to create with Kairo.");
  const brand = encodeURIComponent(input.brandId);
  let ideaId: string | undefined;
  if (input.opportunityId) {
    const opportunity = encodeURIComponent(input.opportunityId);
    const opportunities = await bodyOrError<Array<{ id: string; status: string }>>(await api(token, `/api/v1/brands/${brand}/opportunities`), "Unable to load this idea.");
    if (opportunities.find((item) => item.id === input.opportunityId)?.status !== "developing") {
      await bodyOrError(await api(token, `/api/v1/brands/${brand}/opportunities/${opportunity}/develop`, { method: "POST" }), "Unable to prepare this idea.");
    }
    const development = await bodyOrError<{ ideaId: string }>(await api(token, `/api/v1/brands/${brand}/opportunities/${opportunity}/development`, { method: "POST" }), "Unable to develop this idea.");
    ideaId = development.ideaId;
  }
  const body = {
    goal: input.format === "campaign" ? "Build a coordinated campaign" : "Create useful Brand content",
    contentPreference: input.format,
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.plannedAssetCount === undefined ? {} : { plannedAssetCount: input.plannedAssetCount }),
    ...([input.title, input.direction].filter(Boolean).length ? { input: [input.title, input.direction].filter(Boolean).join("\n\n") } : {}),
    ...(input.source ? { source: input.source } : {}),
    ...(ideaId ? { ideaId } : {}),
  };
  return bodyOrError<SimpleCreation>(await api(token, `/api/v1/brands/${brand}/simple-creations`, { method: "POST", body: JSON.stringify(body) }), "Kairo could not start this creation.");
}

export async function getHomeCreation(brandId: string, creationId: string): Promise<SimpleCreation> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to continue.");
  return bodyOrError<SimpleCreation>(await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/simple-creations/${encodeURIComponent(creationId)}`), "Kairo could not read this creation.");
}

export async function ensureConceptAssets(brandId: string, opportunityId: string): Promise<void> {
  const token = await accessToken();
  if (!token) return;
  const response = await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/opportunities/${encodeURIComponent(opportunityId)}/concept-assets`, { method: "POST" });
  // Rendering is useful but must not block a real idea/content creation if storage is briefly unavailable.
  if (!response.ok && response.status !== 503) await bodyOrError(response, "Kairo could not prepare the concept visual.");
}

export type OpportunityFeedbackAction = "opened" | "saved" | "dismissed" | "not_relevant" | "seen_before" | "wrong_audience" | "wrong_brand" | "wrong_timing" | "not_credible" | "developed" | "generated" | "approved" | "published";

export async function recordOpportunityFeedback(
  brandId: string,
  opportunityId: string,
  action: OpportunityFeedbackAction,
  metadata: { surface?: string; rankingVersion?: string; reason?: string } = {},
): Promise<boolean> {
  const token = await accessToken();
  if (!token) return false;
  const response = await api(
    token,
    `/api/v1/brands/${encodeURIComponent(brandId)}/opportunities/${encodeURIComponent(opportunityId)}/feedback/${action}`,
    {
      method: "POST",
      body: JSON.stringify({
        surface: metadata.surface ?? "discover",
        rankingVersion: metadata.rankingVersion ?? "hunter-v2-deterministic-1",
        ...(metadata.reason?.trim() ? { reason: metadata.reason.trim().slice(0, 500) } : {}),
      }),
    },
  );
  return response.ok;
}

export async function actOnHomeOpportunity(brandId: string, opportunityId: string, action: "save" | "ignore"): Promise<HomeOpportunity> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to update this idea.");
  const opportunity = await bodyOrError<HomeOpportunity>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/opportunities/${encodeURIComponent(opportunityId)}/${action}`, { method: "POST" }),
    action === "save" ? "Kairo could not save this idea." : "Kairo could not dismiss this idea.",
  );
  const feedbackAction = action === "save" ? "saved" : "dismissed";
  await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/opportunities/${encodeURIComponent(opportunityId)}/feedback/${feedbackAction}`, {
    method: "POST",
    body: JSON.stringify({ surface: "discover", rankingVersion: opportunity.intelligence?.provenance.rankingVersion ?? "hunter-v2-deterministic-1" }),
  }).catch(() => undefined);
  return opportunity;
}

export async function runManualHunter(brandId: string): Promise<ManualHunterRun> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to find new ideas.");
  return bodyOrError<ManualHunterRun>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/recommendations`, { method: "POST" }),
    "Kairo could not find new ideas.",
  );
}

export async function getHomeOpportunities(brandId: string): Promise<HomeOpportunity[]> {
  const token = await accessToken();
  if (!token) throw new Error("Sign in to load ideas.");
  return bodyOrError<HomeOpportunity[]>(
    await api(token, `/api/v1/brands/${encodeURIComponent(brandId)}/opportunities`),
    "Kairo could not load ideas.",
  );
}
