import { readBrandDiscoveryActivation } from "../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../lib/discovery-readiness";
import { DiscoveryReadinessNotice } from "../components/discovery-readiness-notice";
import Link from "next/link";
import { Check, Compass, FileImage, FileText, LayoutGrid, Lightbulb, Megaphone, MoreVertical, PlaySquare, ShieldCheck, TrendingUp } from "lucide-react";
import { ConceptMockupPreview } from "../components/concept-mockup";
import { getHomeData, getInsightIdeaTopic, getQueueItems } from "../lib/api";
import { readInsightIdeaReference } from "../lib/insights";
import type { ConceptMockupView } from "../lib/concept-mockup";
import { presentAiText, presentOpportunityCopy } from "../lib/ai-presentation";
import { creationFormatLabel, normalizeCreationFormat } from "../lib/home";
import { readAuthenticatedPage } from "../lib/page-auth";
import { WorkspaceUnavailable } from "../components/workspace-unavailable";
import { CreateButton, HeroControls } from "./home-controls";
import { FirstPostGuide } from "./first-post-guide";
import { AskLaterCard } from "./value-first-panels";
import { firstPostSteps, shouldShowFirstPostGuide } from "../lib/onboarding";
import { KairoShell } from "./kairo-shell";
import { TrustChip, TrustLegend } from "./trust-chip";
import { classifyTrustLabel } from "@kairo/domain/trust-labels";

export const metadata = { title: "This week · Kairo" };
function weekLabel(){const n=new Date();const d=(n.getDay()+6)%7;const mon=new Date(n);mon.setDate(n.getDate()-d);const sun=new Date(mon);sun.setDate(mon.getDate()+6);const f=(x:Date)=>x.toLocaleDateString("en-GB",{day:"numeric",month:"short"});return `${f(mon)} – ${f(sun)}`;}

type SearchParams = Promise<{ brand?: string; format?: string; idea?: string; authError?: string; insightCampaign?: string; insightAsset?: string; insightVersion?: string; setup?: string }>;
type OpportunityWithConcept = { conceptMockup?: ConceptMockupView };

const previewOpportunity = {
  id: "preview-recommendation",
  title: "Create a practical introduction to your Brand",
  rationale: "Preview only — real evidence will replace this once Kairo has searched for ideas.",
  whyNow: "Use this example to explore how creating a post works before your first real ideas arrive.",
  developmentDirection: "Introduce what the Brand helps customers achieve in a clear, useful format.",
  details: { recommendedFormat: "Carousel" },
};

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getHomeData(params.brand), "/");
  if (!data) return <WorkspaceUnavailable />;
  const insight = readInsightIdeaReference(params);
  const [activation, insightTopic] = await Promise.all([
    readBrandDiscoveryActivation(data.authenticated, data.brandId),
    insight && data.authenticated && data.brandId && data.brandId === params.brand
      ? getInsightIdeaTopic(data.brandId, insight) : undefined,
  ]);
  const insightTitle = insightTopic ? presentAiText(insightTopic, "title", "").slice(0, 240) : undefined;
  const readiness = describeDiscoveryReadiness({ authenticated: data.authenticated, brandId: data.brandId, activation, pathname: "/" });
  const previewMode = data.opportunities.length === 0;
  const ideas = previewMode ? [previewOpportunity] : data.opportunities;
  const selectedFormat = normalizeCreationFormat(params.format);
  const featuredIndex = Math.max(0, ideas.findIndex((item) => item.id === params.idea));
  const featured = ideas[featuredIndex] ?? ideas[0]!;
  const featuredMockup = (featured as OpportunityWithConcept).conceptMockup;
  const featuredAudience = featured.details && "targetAudience" in featured.details ? featured.details.targetAudience : undefined;
  const featuredCopy = presentOpportunityCopy({ title: featured.title, rationale: featured.rationale, whyNow: featured.whyNow, developmentDirection: featured.developmentDirection, audience: featuredAudience });
  const nextFeatured = ideas[(featuredIndex + 1) % ideas.length] ?? featured;
  const discoverHref = `/discover${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`;
  const featuredHref = previewMode ? discoverHref : `/discover/${encodeURIComponent(featured.id)}${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`;
  const insightsHref = `/insights${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`;
  const formatLabel = creationFormatLabel(selectedFormat);
  const FormatIcon = selectedFormat === "image" ? FileImage : selectedFormat === "carousel" ? LayoutGrid : selectedFormat === "campaign" ? Megaphone : PlaySquare;
  const formatDescription = selectedFormat === "campaign" ? "A coordinated content set keeps formats and timing connected." : selectedFormat === "carousel" ? "A save-worthy sequence gives each useful point room." : selectedFormat === "image" ? "A focused visual post makes the message quick to understand." : "Short, engaging video performs best for this idea.";
  const queueItems = data.brandId ? await getQueueItems(data.brandId, data.continueItems) : data.continueItems;
  const seenTitles = new Set<string>();
  const continueRows = queueItems.filter((item) => {
    const key = item.title.trim().toLowerCase();
    if (seenTitles.has(key)) return false;
    seenTitles.add(key); return true;
  });
  const guideInput = { brandId: data.brandId, brandReady: readiness.canRun, ideaCount: data.opportunities.length, hasDraft: continueRows.length > 0, queueStatuses: continueRows.map((item) => item.context) };
  const showGuide = shouldShowFirstPostGuide({ ...guideInput, authenticated: data.authenticated, loadError: data.loadError, force: params.setup === "1" });
  const nextQuery = new URLSearchParams({ format: selectedFormat, idea: nextFeatured.id });
  if (data.brandId) nextQuery.set("brand", data.brandId);

  return <KairoShell active="Home" authenticated={data.authenticated} brandId={data.brandId} brandName={data.brandName} discoveryReadiness={readiness}>
        {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
        {data.loadError ? <section className="content-load-error" role="alert"><h2>Couldn’t load everything</h2><p>{data.loadError}</p><Link href={data.brandId ? `/?brand=${encodeURIComponent(data.brandId)}` : "/"}>Retry</Link></section> : null}
                {showGuide && data.brandId ? <FirstPostGuide brandId={data.brandId} steps={firstPostSteps(guideInput)} force={params.setup === "1"}/> : null}
        <section className="k-card week-queue" aria-label="This week queue"><p className="week-dates">{weekLabel()}</p><h1>This week</h1><h2>{continueRows.length ? `${continueRows.length} post${continueRows.length===1?"":"s"} need you` : "Nothing needs you"}</h2><p>{continueRows.length ? `Top ${Math.min(5,continueRows.length)} of ${continueRows.length}. Edit a post, or jump straight to Approve — approved posts move to Calendar.` : "Queue empty — Kairo recommends the next idea below."}</p><div className="week-queue-list">{continueRows.slice(0,5).map(item=>{const title=item.title.trim();return <article className="week-queue-card" key={item.id}>
          {item.thumbnailUrl
            ? <img className="week-queue-thumb" src={item.thumbnailUrl} alt="" loading="lazy"/>
            : <span className="week-queue-thumb week-queue-thumb-empty" role="img" aria-label={`Preview pending for ${title}`}>{item.formatLabel??"Draft"}</span>}
          <div><strong>{title}</strong><span className="week-status">{presentAiText(item.context,"label")}{item.formatLabel?` · ${item.formatLabel}`:""}<TrustChip label={classifyTrustLabel({state:"confirmed"})}/></span></div>
          <div className="week-queue-actions">
            <Link className="k-btn-secondary" href={item.editHref??item.href} aria-label={`Edit ${title}`}>Edit</Link>
            {item.approveHref?<Link className="k-btn" href={item.approveHref} aria-label={`Approve ${title}`}>Approve</Link>:null}
          </div>
        </article>;})}</div><TrustLegend/></section>
        <section className="hero"><h2>Create</h2><p>{previewMode ? "Explore an example while Kairo gets to know your brand" : `Start with: ${featuredCopy.title}`}</p><HeroControls key={insightTitle && insight ? `insight:${data.brandId}:${insight.campaignId}:${insight.assetId}:${insight.versionId}` : "home"} brandId={data.brandId} selectedFormat={selectedFormat} insightTitle={insightTitle} insightUnavailable={Boolean(insight && !insightTitle)}/></section>
        <DiscoveryReadinessNotice readiness={readiness}/>
        {data.authenticated&&data.brandId?<AskLaterCard key={data.brandId} brandId={data.brandId} brandName={data.brandName} fields={(activation as {brain?:Array<{fieldKey:string;value:string;state:string;version?:number}>}|null)?.brain??[]}/>:null}
        {continueRows.length===0 ? <section className="recommendation">
          <div className="recommend-head"><h2><Check aria-hidden="true"/>Kairo recommends</h2><div>{previewMode ? <span className="preview-badge">Preview only</span> : <span><TrendingUp aria-hidden="true"/>Trending</span>}<TrustChip label={classifyTrustLabel({state:"suggested"})}/></div></div>
          <div className={`recommend-grid${featuredMockup ? "" : " no-visual"}`}>
            {featuredMockup ? <div className="hero-image concept-home-preview"><ConceptMockupPreview mockup={featuredMockup} mode="compact"/></div> : null}
            <div className="recommend-copy"><h3>{selectedFormat === "campaign" ? `Build a campaign around: ${featuredCopy.title}` : featuredCopy.title}</h3><h4><ShieldCheck aria-hidden="true"/>Why this fits your Brand</h4><p>{featuredCopy.fit}</p><h4 className="trend-copy"><TrendingUp aria-hidden="true"/>{previewMode ? "What happens next" : "Why it is trending"}</h4><p>{featuredCopy.timing}</p><div className="actions"><CreateButton brandId={data.brandId} opportunityId={data.brandId && !previewMode ? featured.id : undefined} title={featured.title} direction={featured.developmentDirection ?? featured.rationale} format={selectedFormat}/>{previewMode ? <Link href={discoverHref}>See ideas</Link> : <>{nextFeatured.id !== featured.id ? <Link href={`/?${nextQuery.toString()}`}>See another</Link> : null}<Link href={featuredHref}>View evidence</Link></>}</div></div>
            <aside className="recommend-meta"><small>Recommended format</small><strong><FormatIcon aria-hidden="true"/>{formatLabel}</strong><p>{formatDescription}</p><hr/><small>Source</small>{previewMode ? <p className="preview-source">No evidence yet</p> : <Link href={featuredHref}>Trend &amp; public evidence</Link>}<p>{previewMode ? "Preview state" : "Updated today"}</p></aside>
          </div>
        </section> : null}
        <section className="bottom-grid">
          {continueRows.length > 5 ? <article><header><h2><FileText aria-hidden="true"/>Continue working</h2><Link href={data.brandId ? `/content?brand=${encodeURIComponent(data.brandId)}` : "/content"}>View all</Link></header>{continueRows.slice(5,7).map((item, index) => <Link className="draft" key={item.id} href={item.kind === "campaign" ? item.href : discoverHref}><span className={`draft-thumb ${index === 1 ? "second" : "first"}`}/><p><small>DRAFT</small><strong>{item.title.trim()}</strong><em>{presentAiText(item.context, "label")}</em></p><MoreVertical aria-hidden="true"/></Link>)}</article> : null}
          <article><header><h2><Lightbulb aria-hidden="true"/>What Kairo learned</h2><TrustChip label={classifyTrustLabel({state:"suggested"})}/></header><div className="learning"><b><Lightbulb aria-hidden="true"/></b><p>{presentAiText(data.learning?.statement, "summary", "No accepted performance learning yet.")}<small>{presentAiText(data.learning?.interpretation, "summary", "Accepted evidence-backed learnings will appear after content has measurable results.")}</small></p></div><Link className="bottom-link" href={insightsHref}>See all insights <span>›</span></Link></article>
          <article className="discover"><header><h2><Compass aria-hidden="true"/>More ideas</h2><Link href={discoverHref}>View all</Link></header><div className="discover-row">{ideas.filter((item) => item.id !== featured.id).slice(0,3).map((item,index) => <Link key={item.id} className={`idea idea-${index + 1}`} href={`/discover/${encodeURIComponent(item.id)}${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`}><span><i><TrendingUp aria-hidden="true"/>Trending</i></span><strong>{item.title.trim()}</strong><small>{item.details?.recommendedFormat ?? "Post"} · <b>{index === 2 ? "Medium" : "High"} fit</b></small></Link>)}</div></article>
        </section>
  </KairoShell>;
}
