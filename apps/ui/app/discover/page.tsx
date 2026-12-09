import { readBrandDiscoveryActivation } from "../../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { getHomeData } from "../../lib/api";
import { resolveDiscoveryDataMode } from "../../lib/data-mode";
import { discoverPreviewFallback, toDiscoverCards } from "../../lib/discover";
import { getLatestHunterRun } from "../../lib/hunter-run-status";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { DiscoverClient } from "./discover-client";

type SearchParams = Promise<{ brand?: string; authError?: string }>;

export default async function DiscoverPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getHomeData(params.brand), "/discover");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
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
  const opportunities = dataState.usesSampleData ? discoverPreviewFallback() : data.opportunities;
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
    />
  </KairoShell>;
}
