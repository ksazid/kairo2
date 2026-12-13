import { getContentData } from "../../lib/api";
import { contentFallback, toContentItems } from "../../lib/content";
import { resolveInsightsDataMode } from "../../lib/data-mode";
import { hasSufficientLiveMetrics } from "../../lib/insights-live";
import { getInsightsMetricData, getInstagramInsightCollectionStatus } from "../../lib/insights-status";
import { instagramCollectionEvidence } from "../../lib/instagram-collection-evidence";
import { publishingActivity } from "../../lib/publishing-activity";
import { readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { InsightsClient } from "./insights-client";
import { RetryMetricCheck } from "./retry-metric-check";
import { LeadsReviewsPanel } from "./leads-reviews-panel";
import { CompetitorPanel } from "./competitor-panel";
import { RoiPanel } from "./roi-panel";

export const metadata = { title: "Insights · Kairo" };

type SearchParams = Promise<{ brand?: string; authError?: string }>;

export default async function InsightsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getContentData(params.brand), "/insights");
  if (!data) return <WorkspaceUnavailable />;
  const projected = toContentItems(data.details, data.reviews, data.commands, data.mediaPreviews, data.channelAccounts, data.carouselPreviews);
  const [statuses, liveRows] = data.authenticated
    ? await Promise.all([
        getInstagramInsightCollectionStatus(data.brandId),
        getInsightsMetricData(data.brandId),
      ])
    : [undefined, []];

  const hasLiveMetrics = hasSufficientLiveMetrics(liveRows);
  const dataState = resolveInsightsDataMode({
    authenticated: data.authenticated,
    brandId: data.brandId,
    hasLiveMetrics,
    statuses,
  });
  const items = dataState.usesSampleData ? contentFallback() : projected;

  return <KairoShell
    active="Insights"
    authenticated={data.authenticated}
    brandId={data.brandId}
    brandName={data.brandName}
    workspaceClassName="insights-workspace"
  >
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    {statuses?.some(job => job.id && job.publishedPostId) ? <section className="insights-top-content" aria-label="Instagram collection evidence">
      <header><div><h2>Instagram collection evidence</h2><p>Collection results from Meta for individual published posts.</p></div></header>
      <ul>{instagramCollectionEvidence(statuses, liveRows, projected).map(check => <li key={check.id}>
        <strong>{check.permalink ? <a href={check.permalink} target="_blank" rel="noopener noreferrer">{check.title}</a> : check.title}</strong>
        <p>{check.windowLabel}: {check.state}{check.freshness ? ` (${check.freshness})` : ""}</p>
        {check.retryEligible && data.brandId ? <RetryMetricCheck brandId={data.brandId} jobId={check.id}/> : null}
        {check.failureCode ? <p>Kairo could not collect metrics for this check yet.</p> : null}
        {check.scheduledFor ? <p>Scheduled check: <time dateTime={check.scheduledFor}>{utcText(check.scheduledFor)}</time></p> : null}
        {check.capturedAt ? <p>Metrics captured: <time dateTime={check.capturedAt}>{utcText(check.capturedAt)}</time></p> : null}
        {check.metrics.length ? <ul>{check.metrics.map(metric => <li key={metric.name}>{metric.name}: {metric.value === undefined ? "Unavailable" : metric.value.toLocaleString("en")}</li>)}</ul> : null}
      </li>)}</ul>
    </section> : null}
    <InsightsClient items={items} brandId={data.brandId} dataState={dataState} liveRows={liveRows} activity={publishingActivity(projected, data.brandId)}/>
    <LeadsReviewsPanel brandName={data.brandName}/>
    <CompetitorPanel brandName={data.brandName}/>
    <RoiPanel brandName={data.brandName} seeded={{
      draftsReviewed: projected.filter(item => item.status !== "draft" && item.status !== "in-review").length,
      draftsApproved: projected.filter(item => ["approved","scheduled","pending","dispatching","published"].includes(item.status)).length,
      publishAttempts: projected.filter(item => ["published","failed","unknown","manual-required"].includes(item.status)).length,
      publishSucceeded: projected.filter(item => item.status === "published").length,
    }}/>
  </KairoShell>;
}

function utcText(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })
    .format(new Date(value)) + " UTC";
}
