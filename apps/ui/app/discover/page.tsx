import { readBrandDiscoveryActivation } from "../../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { getHomeData } from "../../lib/api";
import { resolveDiscoveryDataMode } from "../../lib/data-mode";
import { discoverPreviewFallback, toDiscoverCards } from "../../lib/discover";
import { getLatestHunterRun } from "../../lib/hunter-run-status";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { DiscoverClient } from "./discover-client";
import { projectRuntimeFields, projectRuntimeTopics } from "../../lib/brand-brain-runtime";

export const metadata = { title: "Ideas · Kairo" };

type SearchParams = Promise<{ brand?: string; authError?: string; q?: string; filter?: string; format?: string; channel?: string; source?: string; view?: string; page?: string }>;

function initialSearch(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `?${text}` : "";
}



export default async function DiscoverPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getHomeData(params.brand), "/discover");
  if (!data) return <WorkspaceUnavailable />;
  const [latestRun, activation] = await Promise.all([
    data.authenticated ? getLatestHunterRun(data.brandId) : undefined,
    readBrandDiscoveryActivation(data.authenticated, data.brandId),
  ]);
  const readiness = describeDiscoveryReadiness({ authenticated: data.authenticated, brandId: data.brandId, activation, pathname: "/discover" });
  const dataState = resolveDiscoveryDataMode({
    authenticated: data.authenticated,
    brandId: data.brandId,
    realItemCount: data.opportunities.length,
    hunterReady: readiness.state === "unavailable" ? undefined : readiness.canRun,
    readinessScore: activation?.readiness?.brandIntelligenceScore,
    latestRunStatus: latestRun?.status,
  });
  const brandFields = projectRuntimeFields(activation);
  const fieldValue = (key: string) => brandFields.find((field) => field.key === key && field.value && field.state !== "review")?.value;
  const brandContext = {
    audience: fieldValue("audience"),
    voice: fieldValue("voice"),
    topics: projectRuntimeTopics(activation).map((topic) => topic.name).filter((name) => !/^(?:what the brand offers|customer questions|useful advice|relevant updates|brand story|products or services|practical guidance|customer value)$/i.test(name.trim())),
    gaps: [...(activation?.readiness.gaps ?? []), ...(activation?.readiness.generationGaps ?? [])],
  };
  // Sector-aware samples: car-hire samples only for rental Brands; other
  // Brands get sector-matched or neutral samples, never Malta car ideas.
  const rawFieldValue = (key: string) => {
    const value = brandFields.find((field) => field.key === key)?.value;
    return value && value !== "Not known yet" ? value : undefined;
  };
  const opportunities = dataState.usesSampleData ? discoverPreviewFallback({
    sector: activation?.sectorClassification?.sectorPackId
      ?? (activation?.sectorClassification?.candidatePackIds.length === 1 ? activation.sectorClassification.candidatePackIds[0] : undefined)
      ?? rawFieldValue("sector"),
    category: rawFieldValue("category"),
    offerings: rawFieldValue("offerings"),
    topics: brandContext.topics,
    brandName: data.brandName,
  }) : data.opportunities;
  const cards = toDiscoverCards(opportunities);

  return <KairoShell active="Discover" authenticated={data.authenticated} brandId={data.brandId} brandName={data.brandName} discoveryReadiness={readiness} workspaceClassName="discover-workspace">
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    <DiscoverClient
      initialCards={cards}
      brandId={data.brandId}
      authenticated={data.authenticated}
      latestRun={latestRun}
      snapshotVersion={activation?.intelligenceSnapshot?.snapshotVersion}
      planVersion={activation?.discoveryPlan?.planVersion}
      initialDataState={dataState}
      readiness={readiness}
      readinessScore={activation?.readiness?.brandIntelligenceScore}
      initialSearch={initialSearch(params)}
      brandContext={brandContext}
    />
  </KairoShell>;
}
