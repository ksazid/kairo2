"use client";

import Image from "next/image";
import { DiscoveryReadinessNotice } from "../../components/discovery-readiness-notice";
import { ProcessingSpark } from "../../components/kairo-spark";
import { GapChecklist, GuidedFlowStrip, type BrandContextSummary } from "../../components/guided-flow";
import type { DiscoveryReadiness } from "../../lib/discovery-readiness";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Check,
  Eye,
  Facebook,
  FileImage,
  Instagram,
  LayoutGrid,
  Linkedin,
  Megaphone,
  PlaySquare,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
  Youtube,
} from "lucide-react";
import { ConceptMockupPreview } from "../../components/concept-mockup";
import {
  discoverPreviewHref,
  filterDiscoverCards,
  toDiscoverCards,
  type DiscoverCard,
  type DiscoverFilter,
} from "../../lib/discover";
import { discoveryEmptyState, discoveryRefreshMessage, explainHunterResult, formatHunterRunTime, hunterExclusionLabels } from "../../lib/discovery-status";
import { DEFAULT_LISTING_VIEW, normalizeListingView, type ListingView } from "../../lib/listing-view";
import type { HomeOpportunity, ManualHunterRun } from "../../lib/api";
import type { HunterRunStatus } from "../../lib/hunter-run-status";
import type { DataModeState } from "../../lib/data-mode";
import { oneOf, pageFromState, paginate } from "../../lib/list-state";
import { ListingViewToggle } from "../listing-view-toggle";
import { Pagination, useUrlListState } from "../list-controls";

const filters: Array<{ value: DiscoverFilter; label: string }> = [
  { value: "all", label: "Recommended" },
  { value: "trending", label: "Trending" },
  { value: "saved", label: "Saved" },
  { value: "developing", label: "Developing" },
];

const listingPreferenceKey = "kairo:list-view";

export function DiscoverClient({
  initialCards,
  brandId,
  authenticated,
  latestRun,
  snapshotVersion,
  planVersion,
  initialDataState,
  readiness,
  readinessScore,
  initialSearch = "",
  brandContext,
}: {
  initialCards: DiscoverCard[];
  brandId?: string;
  authenticated: boolean;
  latestRun?: HunterRunStatus | null;
  snapshotVersion?: string;
  planVersion?: string;
  initialDataState: DataModeState;
  readiness: DiscoveryReadiness;
  readinessScore?: number;
  initialSearch?: string;
  brandContext?: BrandContextSummary;
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initialCards);
  const [dataState, setDataState] = useState(initialDataState);
  const [listState, updateList] = useUrlListState({ q: "", filter: "all", format: "all", channel: "all", source: "all", view: DEFAULT_LISTING_VIEW, page: "1" }, initialSearch);
  const query = listState.q ?? "";
  const filter = oneOf(listState.filter, filters.map((item) => item.value), "all");
  const format = oneOf(listState.format, ["all", "image", "reel", "carousel", "campaign"], "all");
  const channel = oneOf(listState.channel, ["all", "instagram", "facebook", "linkedin", "youtube"], "all");
  const source = listState.source ?? "all";
  const view = normalizeListingView(listState.view);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [refreshMessage, setRefreshMessage] = useState("");
  const [returnedRun, setReturnedRun] = useState<HunterRunStatus | null | undefined>();
  // The persisted record returned with refresh shows diagnostics immediately,
  // while routing revalidation brings in the authoritative history.
  const run = returnedRun && (!latestRun || returnedRun.startedAt >= latestRun.startedAt) ? returnedRun : latestRun;
  const completedLabel = formatHunterRunTime(run?.completedAt);
  const runOutdated = Boolean(run?.status !== "running" && (
    (run?.snapshotVersion && snapshotVersion && run.snapshotVersion !== snapshotVersion)
      || (run?.planVersion && planVersion && run.planVersion !== planVersion)
  ));
  const visible = useMemo(() => filterDiscoverCards(cards, { query, filter, format, channel, source }), [cards, channel, filter, format, query, source]);
  const pageWindow = paginate(visible, pageFromState(listState));
  const savedCount = cards.filter((card) => card.status === "saved").length;
  const developingCount = cards.filter((card) => card.status === "developing").length;
  const sources = useMemo(() => [...new Set(cards.map((card) => card.source))], [cards]);
  const emptyState = discoveryEmptyState({ authenticated, brandId, latestRun: run });

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("view")) {
      const stored = normalizeListingView(window.localStorage.getItem(listingPreferenceKey));
      if (stored !== DEFAULT_LISTING_VIEW) updateList({ view: stored }, "replace");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setReturnedRun(undefined); setCards(initialCards); setDataState(initialDataState); }, [brandId]);

  function chooseView(next: ListingView) {
    window.localStorage.setItem(listingPreferenceKey, next);
    updateList({ view: next });
  }

  function resetDiscovery() {
    updateList({ q: "", filter: "all", format: "all", channel: "all", source: "all", page: "1" });
    setError("");
    setRefreshMessage("");
  }

  async function refreshDiscovery() {
    if (!brandId || pending) return;
    if (!readiness.canRun) {
      setError(readiness.detail);
      return;
    }
    setPending("refresh");
    setError("");
    setRefreshMessage("");
    try {
      const response = await fetch("/api/discover/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brandId }),
      });
      const body = await response.json().catch(() => ({})) as { run?: ManualHunterRun; latestRun?: HunterRunStatus | null; opportunities?: HomeOpportunity[]; error?: string };
      if (!response.ok || !body.opportunities) throw new Error(body.error ?? "Kairo could not find new ideas.");
      setCards(toDiscoverCards(body.opportunities));
      if (body.latestRun) setReturnedRun(body.latestRun);
      setDataState(body.opportunities.length ? {
        mode: "live",
        label: "Ideas for your brand",
        message: "These are saved ideas for this Brand. Check Latest search below to see what the most recent run found.",
        usesSampleData: false,
        isLive: true,
      } : {
        mode: "empty",
        label: "No strong ideas yet",
        message: body.run ? explainHunterResult(body.run) : "This refresh did not return run details. Check the latest search status below.",
        usesSampleData: false,
        isLive: false,
      });
      updateList({ q: "", filter: "all", format: "all", channel: "all", source: "all", page: "1" }, "replace");
      setRefreshMessage(body.run ? discoveryRefreshMessage(body.run) : "Ideas refreshed.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kairo could not find new ideas.");
      router.refresh();
    } finally {
      setPending("");
    }
  }

  async function act(card: DiscoverCard, action: "save" | "ignore") {
    const key = `${card.id}:${action}`;
    if (pending) return;
    setPending(key);
    setError("");
    try {
      if (brandId) {
        const response = await fetch("/api/discover/action", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ brandId, opportunityId: card.id, action }),
        });
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (!response.ok) throw new Error(body.error ?? "Kairo could not update this idea.");
      }
      setCards((current) => action === "ignore" ? current.filter((item) => item.id !== card.id) : current.map((item) => item.id === card.id ? { ...item, status: "saved" } : item));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kairo could not update this idea.");
    } finally {
      setPending("");
    }
  }

  const usingParts = [
    brandContext?.audience ? `Audience: ${brandContext.audience}` : null,
    brandContext?.voice ? `Voice: ${brandContext.voice}` : null,
    brandContext?.topics.length ? `Topics: ${brandContext.topics.slice(0, 3).join(", ")}${brandContext.topics.length > 3 ? ` +${brandContext.topics.length - 3} more` : ""}` : null,
  ].filter(Boolean) as string[];
  return <>
    <GuidedFlowStrip current={2} brandId={brandId}/>
    <header className="discover-page-header">
      <div><h1>Ideas</h1><p>Find your next post idea</p></div>
      <div className="discover-header-actions"><ListingViewToggle value={view} onChange={chooseView}/><button type="button" onClick={() => void refreshDiscovery()} disabled={!brandId || !readiness.canRun || pending === "refresh"} aria-busy={pending === "refresh"} aria-describedby={!brandId || !readiness.canRun ? "discover-find-disabled-reason" : undefined}>{pending === "refresh" ? <ProcessingSpark/> : <RefreshCw aria-hidden="true"/>}{pending === "refresh" ? "Finding ideas…" : "Find new ideas"}</button>{!brandId || !readiness.canRun ? <p id="discover-find-disabled-reason" className="disabled-reason">{!brandId ? "Choose a Brand before finding ideas." : readiness.detail}</p> : null}</div>
    </header>

    <section className="discover-using" aria-label="Brand context in use">
      <p><strong>Using</strong> {usingParts.length ? usingParts.join(" · ") : "your Brand facts — add audience, voice and topics to sharpen these ideas."}</p>
      {brandId ? <Link href={`/brand?brand=${encodeURIComponent(brandId)}`}>Edit</Link> : null}
    </section>
    <GapChecklist gaps={brandContext?.gaps ?? []} brandId={brandId}/>
    <DiscoveryReadinessNotice readiness={readiness}/>
    <section className={`kairo-data-mode-notice is-${dataState.mode}`} role="status" aria-label="Ideas data mode">
      <div><strong>{dataState.label}</strong><p>{dataState.message}</p></div>
      {typeof readinessScore === "number" ? <span><small>Brand readiness</small><b>{Math.round(readinessScore)}%</b></span> : null}
    </section>

    <section className="discover-toolbar" aria-label="Idea filters">
      <label className="discover-search"><Search aria-hidden="true"/><input type="search" value={query} onChange={(event) => updateList({ q: event.target.value, page: "1" }, "replace")} placeholder="Search ideas…" aria-label="Search ideas"/></label>
      <div className="discover-filter-row">
        <div className="discover-pills">{filters.map((item) => {
          const count = item.value === "saved" ? savedCount : item.value === "developing" ? developingCount : 0;
          return <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => updateList({ filter: item.value, page: "1" })}>{item.label}{count ? <span>{count}</span> : null}</button>;
        })}</div>
        <label>Format<select value={format} onChange={(event) => updateList({ format: event.target.value, page: "1" })}><option value="all">All formats</option><option value="image">Post</option><option value="reel">Reel</option><option value="carousel">Carousel</option><option value="campaign">Campaign</option></select></label>
        <label>Channel<select value={channel} onChange={(event) => updateList({ channel: event.target.value, page: "1" })}><option value="all">All channels</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="linkedin">LinkedIn</option><option value="youtube">YouTube</option></select></label>
        <label>Source<select value={source} onChange={(event) => updateList({ source: event.target.value, page: "1" })}><option value="all">All sources</option>{sources.map((item) => <option key={item} value={item.toLowerCase().replaceAll(" ", "-")}>{item}</option>)}</select></label>
      </div>
    </section>

    <div className="discover-result-line"><p>Showing <strong>{visible.length}</strong> of {cards.length} {dataState.usesSampleData ? "sample ideas" : "ideas"}</p><span>{view === "table" ? "Detailed view" : "Visual view"} · {dataState.usesSampleData ? "examples only — not Brand evidence" : "based on search results and your Brand fit"}</span></div>
    {error ? <p className="discover-inline-error" role="alert">{error}</p> : null}
    {refreshMessage ? <p className="discover-inline-status" role="status">{refreshMessage}</p> : null}
    {run ? <div className="discover-run-status" role="status" aria-label="Latest search status">
      <strong>Latest search</strong>
      <span>{run.status === "running" ? "Running" : run.status === "failed" ? "Failed" : "Completed"}{completedLabel ? <> · <time dateTime={run.completedAt}>{completedLabel}</time></> : null}</span>
      {run.status === "succeeded" ? <span>{run.evidenceCount} evidence checked · {run.candidateCount} ideas considered · {run.opportunityCount} ideas saved</span> : null}
      {run.status === "succeeded" && run.diagnostics ? <>
        <span>{run.diagnostics.fetchedCount} results found · {run.diagnostics.scoredCount} checked for fit · {run.diagnostics.qualityFilteredCount + run.diagnostics.rankingFilteredCount + run.diagnostics.recordFilteredCount} set aside</span>
        {Object.keys(run.diagnostics.qualityExclusions ?? {}).length ? <span>{Object.entries(run.diagnostics.qualityExclusions ?? {}).map(([key, count]) => `${hunterExclusionLabels[key as keyof typeof hunterExclusionLabels]}: ${count}`).join(" · ")}</span> : null}
      </> : run.status === "succeeded" ? <span>Detailed counts were not recorded for this run.</span> : null}
      <span>Evidence: {run.sourcesScanned?.length ? run.sourcesScanned.map(sourceLabel).join(", ") : "not recorded"}</span>
      {run.degradedSources?.length ? <span>Unavailable: {run.degradedSources.map(sourceLabel).join(", ")}</span> : null}
      {runOutdated ? <span>This run used an earlier Brand voice & facts or search plan. Refresh to use your current settings.</span> : null}
      {run.status === "succeeded" && run.opportunityCount === 0 && cards.length > 0 ? <span>{explainHunterResult(run)} Older ideas below are still available.</span> : null}
      {run.status === "succeeded" && run.opportunityCount === 0 && brandId ? <Link href={`/brand?brand=${encodeURIComponent(brandId)}`}>Review brand sources and search topics</Link> : null}
    </div> : null}

    {visible.length ? view === "table" ? <DiscoverTable cards={pageWindow.items} brandId={brandId} pending={pending} onAct={act} sample={dataState.usesSampleData}/> : <DiscoverGrid cards={pageWindow.items} brandId={brandId} pending={pending} onAct={act} sample={dataState.usesSampleData}/> : cards.length === 0 ? <section className="discover-empty" aria-live="polite"><RefreshCw aria-hidden="true"/><h2>{emptyState.title}</h2><p>{emptyState.message}</p>{brandId ? <><button type="button" onClick={() => void refreshDiscovery()} disabled={!readiness.canRun || pending === "refresh"} aria-busy={pending === "refresh"} aria-describedby={!readiness.canRun ? "discover-empty-find-disabled-reason" : undefined}>{pending === "refresh" ? <><ProcessingSpark/>Finding ideas…</> : "Find new ideas"}</button>{!readiness.canRun ? <p id="discover-empty-find-disabled-reason" className="disabled-reason" style={{ textAlign: "center" }}>{readiness.detail}</p> : null}</> : null}</section> : <section className="discover-empty" aria-live="polite"><Search aria-hidden="true"/><h2>No ideas match these filters</h2><p>Clear a filter or try a broader search. Kairo will not fill this page with weak matches.</p><button type="button" onClick={resetDiscovery}>Clear filters</button></section>}
    <Pagination window={pageWindow} label="Idea pages" noun="ideas" onPage={(page) => updateList({ page: String(page) })}/>
  </>;
}

function DiscoverTable({ cards, brandId, pending, onAct, sample }: ViewProps) {
  return <div className="discover-table-scroll" data-testid="discover-table-view"><div className="discover-table" role="table" aria-label="Ideas">
    <div className="discover-table-head" role="row"><span role="columnheader">Idea</span><span role="columnheader">Why it fits your Brand</span><span role="columnheader">Why it’s trending</span><span role="columnheader">Format</span><span role="columnheader">Source</span><span role="columnheader">Brand fit</span><span role="columnheader">Actions</span></div>
    <div role="rowgroup">{cards.map((card) => {
      const FormatIcon = formatIcon(card.format);
      const ChannelIcon = channelIcon(card.channel);
      const confidenceLabel = card.confidence >= 90 ? "Very high" : card.confidence >= 82 ? "High" : "Good";
      return <div className="discover-table-row" role="row" key={card.id}>
        <div className="discover-opportunity-cell" role="cell"><OpportunityLink sample={sample} className={card.conceptMockup ? "discover-concept-thumb" : undefined} href={discoverPreviewHref(card.id, brandId)} ariaLabel={`Open ${card.title}`}>{card.conceptMockup ? <ConceptMockupPreview mockup={card.conceptMockup} mode="compact"/> : <Image src={card.image} alt={card.title} width={112} height={92}/>}</OpportunityLink><span><strong><OpportunityLink sample={sample} href={discoverPreviewHref(card.id, brandId)}>{card.title}</OpportunityLink></strong><small>{card.developmentDirection ?? card.rationale}</small></span></div>
        <div className="discover-reason-cell" role="cell"><p><ShieldCheck aria-hidden="true"/>{card.rationale ?? "Strong Brand alignment"}</p><small>Relevant to {card.details?.targetAudience ?? "your priority audience"}</small></div>
        <div className="discover-trend-cell" role="cell"><p><TrendingUp aria-hidden="true"/>{card.whyNow ?? "Public interest is growing around this topic."}</p><small>Strong {card.formatLabel.toLowerCase()} engagement potential</small></div>
        <div className="discover-format-cell" role="cell"><span><ChannelIcon aria-hidden="true"/><FormatIcon aria-hidden="true"/>{card.formatLabel}</span><small>{card.channel}</small></div>
        <div className="discover-source-cell" role="cell">{card.source}</div>
        <div className="discover-confidence-cell" role="cell"><span className="confidence-ring" style={{ "--confidence": `${card.confidence * 3.6}deg` } as CSSProperties}><b>{card.confidence}</b></span><small>{confidenceLabel}</small></div>
        <CardActions card={card} brandId={brandId} pending={pending} onAct={onAct} inTable sample={sample}/>
      </div>;
    })}</div>
  </div></div>;
}

function DiscoverGrid({ cards, brandId, pending, onAct, sample }: ViewProps) {
  return <section className="discover-card-grid" aria-label="Ideas ideas" data-testid="discover-grid-view">{cards.map((card) => {
    const FormatIcon = formatIcon(card.format);
    const ChannelIcon = channelIcon(card.channel);
    return <article className="discover-card" key={card.id}>
      <OpportunityLink sample={sample} className={`discover-card-media${card.conceptMockup ? " discover-card-concept" : ""}`} href={discoverPreviewHref(card.id, brandId)} ariaLabel={`Open ${card.title}`}>{card.conceptMockup ? <ConceptMockupPreview mockup={card.conceptMockup} mode="card"/> : <><Image src={card.image} alt={card.title} fill sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 33vw"/><span className="discover-media-shade"/></>}<span className="discover-badges">{sample ? <i>SAMPLE</i> : null}<i><TrendingUp aria-hidden="true"/>{card.trend}</i><i><ShieldCheck aria-hidden="true"/>{card.fit}</i></span><span className="discover-channel"><ChannelIcon aria-hidden="true"/>{card.channel}</span></OpportunityLink>
      <div className="discover-card-body"><div className="discover-card-meta"><span><FormatIcon aria-hidden="true"/>{card.formatLabel}</span><span>{sample ? "Sample idea" : card.opportunity}</span></div><h2><OpportunityLink sample={sample} href={discoverPreviewHref(card.id, brandId)}>{card.title}</OpportunityLink></h2><p>{card.rationale ?? "A timely, Brand-fit direction ready for your review."}</p><CardActions card={card} brandId={brandId} pending={pending} onAct={onAct} sample={sample}/></div>
    </article>;
  })}</section>;
}

type ViewProps = { cards: DiscoverCard[]; brandId?: string; pending: string; onAct: (card: DiscoverCard, action: "save" | "ignore") => Promise<void>; sample: boolean };

function CardActions({ card, brandId, pending, onAct, inTable = false, sample }: { card: DiscoverCard; brandId?: string; pending: string; onAct: ViewProps["onAct"]; inTable?: boolean; sample: boolean }) {
  const saved = card.status === "saved";
  if (sample || card.sample) return <div className="discover-card-actions" role={inTable ? "cell" : undefined}><span className="discover-preview-button" aria-disabled="true"><Eye aria-hidden="true"/>Sample</span><button type="button" disabled aria-label="Sample ideas cannot be used or saved"><Bookmark aria-hidden="true"/></button><button type="button" disabled aria-label="Sample ideas cannot be dismissed"><X aria-hidden="true"/></button></div>;
  return <div className="discover-card-actions" role={inTable ? "cell" : undefined}><Link className="discover-preview-button" href={discoverPreviewHref(card.id, brandId)}><Eye aria-hidden="true"/>Preview</Link><button className={saved ? "saved" : ""} type="button" disabled={saved || Boolean(pending)} onClick={() => void onAct(card, "save")} aria-label={saved ? `${card.title} saved` : `Save ${card.title}`} title={saved ? "Saved" : "Save idea"}>{saved ? <Check aria-hidden="true"/> : <Bookmark aria-hidden="true"/>}</button><button type="button" disabled={Boolean(pending)} onClick={() => void onAct(card, "ignore")} aria-label={`Dismiss ${card.title}`} title="Dismiss idea"><X aria-hidden="true"/></button></div>;
}

function OpportunityLink({ sample, href, className, ariaLabel, children }: { sample: boolean; href: string; className?: string; ariaLabel?: string; children: ReactNode }) {
  if (sample) return <span className={className} aria-label={ariaLabel}>{children}</span>;
  return <Link className={className} href={href} aria-label={ariaLabel}>{children}</Link>;
}

function formatIcon(format: DiscoverCard["format"]) {
  if (format === "image") return FileImage;
  if (format === "carousel") return LayoutGrid;
  if (format === "campaign") return Megaphone;
  return PlaySquare;
}

function channelIcon(channel: string) {
  if (channel === "LinkedIn") return Linkedin;
  if (channel === "Facebook") return Facebook;
  if (channel === "YouTube") return Youtube;
  return Instagram;
}


function sourceLabel(source: string) {
  return source.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
