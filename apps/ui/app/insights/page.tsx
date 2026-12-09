import { getContentData } from "../../lib/api";
import { contentFallback, toContentItems } from "../../lib/content";
import { resolveInsightsDataMode } from "../../lib/data-mode";
import { hasSufficientLiveMetrics } from "../../lib/insights-live";
import { getInsightsMetricData, getInstagramInsightCollectionStatus } from "../../lib/insights-status";
import { instagramCollectionEvidence } from "../../lib/instagram-collection-evidence";
import { publishingActivity } from "../../lib/publishing-activity";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../../lib/page-auth";
import { WorkspaceUnavailable } from "../../components/workspace-unavailable";
import { KairoShell } from "../kairo-shell";
import { InsightsClient } from "./insights-client";
import { RetryMetricCheck } from "./retry-metric-check";

type SearchParams = Promise<{ brand?: string; authError?: string }>;

export default async function InsightsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getContentData(params.brand), "/insights");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const projected = toContentItems(data.details, data.reviews, data.commands, data.mediaPreviews);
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
    proTip={dataState.isLive ? "Compare real channel and content evidence, then repeat patterns that hold up." : "This dashboard is a sample until enough real performance evidence is available."}
    proTipAction="Review top content"
    proTipHref="#insights-top-content"
  >
    {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
    {statuses?.some(job => job.id && job.publishedPostId) ? <section className="insights-top-content" aria-label="Instagram collection evidence">
      <header><div><h2>Instagram collection evidence</h2><p>Collection results from Meta for individual published posts.</p></div></header>
      <ul>{instagramCollectionEvidence(statuses, liveRows, projected).map(check => <li key={check.id}>
        <strong>{check.permalink ? <a href={check.permalink} target="_blank" rel="noopener noreferrer">{check.title}</a> : check.title}</strong>
        <p>{check.windowLabel}: {check.state}{check.freshness ? ` (${check.freshness})` : ""}</p>
        {check.retryEligible && data.brandId ? <RetryMetricCheck brandId={data.brandId} jobId={check.id}/> : null}
        {check.failureCode ? <p>Collection diagnostic: <code>{check.failureCode}</code></p> : null}
        {check.scheduledFor ? <p>Scheduled check: <time dateTime={check.scheduledFor}>{utcText(check.scheduledFor)}</time></p> : null}
        {check.capturedAt ? <p>Metrics captured: <time dateTime={check.capturedAt}>{utcText(check.capturedAt)}</time></p> : null}
        {check.metrics.length ? <ul>{check.metrics.map(metric => <li key={metric.name}>{metric.name}: {metric.value === undefined ? "Unavailable" : metric.value.toLocaleString("en")}</li>)}</ul> : null}
      </li>)}</ul>
    </section> : null}
    <InsightsClient items={items} brandId={data.brandId} dataState={dataState} liveRows={liveRows} activity={publishingActivity(projected, data.brandId)}/>
  </KairoShell>;
}

function utcText(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })
    .format(new Date(value)) + " UTC";
}
