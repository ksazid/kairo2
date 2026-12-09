import { readBrandDiscoveryActivation } from "../lib/brand-brain-api";
import { describeDiscoveryReadiness } from "../lib/discovery-readiness";
import { DiscoveryReadinessNotice } from "../components/discovery-readiness-notice";
import Link from "next/link";
import { Compass, FileImage, FileText, LayoutGrid, Lightbulb, Megaphone, MoreVertical, PlaySquare, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { ConceptMockupPreview } from "../components/concept-mockup";
import { getHomeData, getInsightIdeaTopic } from "../lib/api";
import { readInsightIdeaReference } from "../lib/insights";
import type { ConceptMockupView } from "../lib/concept-mockup";
import { presentAiText, presentOpportunityCopy } from "../lib/ai-presentation";
import { creationFormatLabel, normalizeCreationFormat } from "../lib/home";
import { BrandDirectoryUnavailable, readAuthenticatedPage } from "../lib/page-auth";
import { WorkspaceUnavailable } from "../components/workspace-unavailable";
import { CreateButton, HeroControls } from "./home-controls";
import { KairoShell } from "./kairo-shell";

type SearchParams = Promise<{ brand?: string; format?: string; idea?: string; authError?: string; insightCampaign?: string; insightAsset?: string; insightVersion?: string }>;
type OpportunityWithConcept = { conceptMockup?: ConceptMockupView };

const previewOpportunity = {
  id: "preview-recommendation",
  title: "Create a practical introduction to your Brand",
  rationale: "Preview only — Hunter evidence will replace this once a real discovery run completes.",
  whyNow: "Use this placeholder to explore Kairo’s creation flow before using real Discovery results.",
  developmentDirection: "Introduce what the Brand helps customers achieve in a clear, useful format.",
  details: { recommendedFormat: "Carousel" },
};

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await readAuthenticatedPage(getHomeData(params.brand), "/");
  if (data instanceof BrandDirectoryUnavailable) return <WorkspaceUnavailable retryOnSessionTimeout={data.sessionTimeout} />;
  const insight = readInsightIdeaReference(params);
  const [activation, insightTopic] = await Promise.all([
    readBrandDiscoveryActivation(data.authenticated, data.brandId),
    insight && data.authenticated && data.brandId && data.brandId === params.brand
      ? getInsightIdeaTopic(data.brandId, insight) : undefined,
  ]);
  const insightTitle = insightTopic ? presentAiText(insightTopic, "title", "").slice(0, 240) : undefined;
  const readiness = describeDiscoveryReadiness({ authenticated: data.authenticated, brandId: data.brandId, activation, pathname: "/" });
  const previewMode = data.opportunities.length === 0;
  const opportunities = previewMode ? [previewOpportunity] : data.opportunities;
  const selectedFormat = normalizeCreationFormat(params.format);
  const featuredIndex = Math.max(0, opportunities.findIndex((item) => item.id === params.idea));
  const featured = opportunities[featuredIndex] ?? opportunities[0]!;
  const featuredMockup = (featured as OpportunityWithConcept).conceptMockup;
  const featuredAudience = featured.details && "targetAudience" in featured.details ? featured.details.targetAudience : undefined;
  const featuredCopy = presentOpportunityCopy({ title: featured.title, rationale: featured.rationale, whyNow: featured.whyNow, developmentDirection: featured.developmentDirection, audience: featuredAudience });
  const nextFeatured = opportunities[(featuredIndex + 1) % opportunities.length] ?? featured;
  const discoverHref = `/discover${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`;
  const featuredHref = previewMode ? discoverHref : `/discover/${encodeURIComponent(featured.id)}${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`;
  const insightsHref = `/insights${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`;
  const formatLabel = creationFormatLabel(selectedFormat);
  const FormatIcon = selectedFormat === "image" ? FileImage : selectedFormat === "carousel" ? LayoutGrid : selectedFormat === "campaign" ? Megaphone : PlaySquare;
  const formatDescription = selectedFormat === "campaign" ? "A coordinated content set keeps formats and timing connected." : selectedFormat === "carousel" ? "A save-worthy sequence gives each useful point room." : selectedFormat === "image" ? "A focused visual post makes the message quick to understand." : "Short, engaging video performs best for this opportunity.";
  const continueRows = data.continueItems;
  const nextQuery = new URLSearchParams({ format: selectedFormat, idea: nextFeatured.id });
  if (data.brandId) nextQuery.set("brand", data.brandId);

  return <KairoShell active="Home" authenticated={data.authenticated} brandId={data.brandId} brandName={data.brandName} discoveryReadiness={readiness}>
        {params.authError ? <p className="auth-error" role="alert">{params.authError}</p> : null}
        <section className="hero"><h1>What should we create next?</h1><p>{previewMode ? "Explore an example before your first grounded opportunities are available." : "Kairo found a promising opportunity for your Brand."}</p><HeroControls key={insightTitle && insight ? `insight:${data.brandId}:${insight.campaignId}:${insight.assetId}:${insight.versionId}` : "home"} brandId={data.brandId} selectedFormat={selectedFormat} insightTitle={insightTitle} insightUnavailable={Boolean(insight && !insightTitle)}/></section>
        <DiscoveryReadinessNotice readiness={readiness}/>
        <section className="recommendation">
          <div className="recommend-head"><h2><Sparkles aria-hidden="true"/>Kairo recommends</h2><div>{previewMode ? <span className="preview-badge">Preview only</span> : <><span><TrendingUp aria-hidden="true"/>Trending</span><span><ShieldCheck aria-hidden="true"/>Great fit</span></>}</div></div>
          <div className="recommend-grid">
            {featuredMockup ? <div className="hero-image concept-home-preview"><ConceptMockupPreview mockup={featuredMockup} mode="compact"/></div> : <div className="hero-image home-opportunity-visual"><FormatIcon aria-hidden="true"/><span>Grounded opportunity</span><strong>{featuredCopy.title}</strong></div>}
            <div className="recommend-copy"><h3>{selectedFormat === "campaign" ? `Build a campaign around: ${featuredCopy.title}` : featuredCopy.title}</h3><h4><ShieldCheck aria-hidden="true"/>Why this fits your Brand</h4><p>{featuredCopy.fit}</p><h4 className="trend-copy"><TrendingUp aria-hidden="true"/>{previewMode ? "What happens next" : "Why it is trending"}</h4><p>{featuredCopy.timing}</p><div className="actions"><CreateButton brandId={data.brandId} opportunityId={data.brandId && !previewMode ? featured.id : undefined} title={featured.title} direction={featured.developmentDirection ?? featured.rationale} format={selectedFormat}/>{previewMode ? <Link href={discoverHref}>Open Discovery</Link> : <>{nextFeatured.id !== featured.id ? <Link href={`/?${nextQuery.toString()}`}>See another</Link> : null}<Link href={featuredHref}>View evidence</Link></>}</div></div>
            <aside className="recommend-meta"><small>Recommended format</small><strong><FormatIcon aria-hidden="true"/>{formatLabel}</strong><p>{formatDescription}</p><hr/><small>Source</small>{previewMode ? <p className="preview-source">No Hunter evidence yet</p> : <Link href={featuredHref}>Trend &amp; public evidence</Link>}<p>{previewMode ? "Preview state" : "Updated today"}</p></aside>
          </div>
        </section>
        <section className="bottom-grid">
          <article><header><h2><FileText aria-hidden="true"/>Continue working</h2><Link href={data.brandId ? `/content?brand=${encodeURIComponent(data.brandId)}` : "/content"}>View all</Link></header>{continueRows.slice(0,2).map((item, index) => <Link className="draft" key={item.id} href={item.kind === "campaign" ? item.href : discoverHref}><span className={`draft-thumb ${index === 1 ? "second" : "first"}`}/><p><small>DRAFT</small><strong>{presentAiText(item.title, "title")}</strong><em>{presentAiText(item.context, "label")}</em></p><MoreVertical aria-hidden="true"/></Link>)}{continueRows.length === 0 ? <p className="empty-drafts">No unfinished content. Create from the recommendation above.</p> : null}</article>
          <article><header><h2><Lightbulb aria-hidden="true"/>What Kairo learned</h2></header><div className="learning"><b><Lightbulb aria-hidden="true"/></b><p>{presentAiText(data.learning?.statement, "summary", "No accepted performance learning yet.")}<small>{presentAiText(data.learning?.interpretation, "summary", "Accepted evidence-backed learnings will appear after content has measurable results.")}</small></p></div><Link className="bottom-link" href={insightsHref}>See all insights <span>›</span></Link></article>
          <article className="discover"><header><h2><Compass aria-hidden="true"/>Discover more</h2><Link href={discoverHref}>View all</Link></header><div className="discover-row">{opportunities.filter((item) => item.id !== featured.id).slice(0,3).map((item,index) => <Link key={item.id} className={`idea idea-${index + 1}`} href={`/discover/${encodeURIComponent(item.id)}${data.brandId ? `?brand=${encodeURIComponent(data.brandId)}` : ""}`}><span><i><TrendingUp aria-hidden="true"/>Trending</i><i><ShieldCheck aria-hidden="true"/>Great fit</i></span><strong>{presentAiText(item.title, "title")}</strong><small>{item.details?.recommendedFormat ?? "Post"} · <b>{index === 2 ? "Medium" : "High"} opportunity</b></small></Link>)}</div></article>
        </section>
  </KairoShell>;
}
