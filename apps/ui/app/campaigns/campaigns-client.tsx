"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import {
  CalendarDays,
  ChevronDown,
  Eye,
  FileImage,
  Grid2X2,
  Instagram,
  Linkedin,
  MoreHorizontal,
  PlaySquare,
  Plus,
  Search,
} from "lucide-react";
import { campaignHref, campaignReadiness, filterCampaigns, type CampaignItem, type CampaignStatus } from "../../lib/campaigns";
import { DEFAULT_LISTING_VIEW, normalizeListingView, type ListingView } from "../../lib/listing-view";
import { oneOf, pageFromState, paginate } from "../../lib/list-state";
import { ListingViewToggle } from "../listing-view-toggle";
import { Pagination, useUrlListState } from "../list-controls";

const preferenceKey = "kairo:campaign-view";
const statuses: Array<{ value: "all" | CampaignStatus; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "in-progress", label: "In progress" },
  { value: "scheduled", label: "Scheduled" },
  { value: "publishing", label: "Publishing" },
  { value: "partially-published", label: "Partially published" },
  { value: "published", label: "Published" },
  { value: "needs-attention", label: "Needs attention" },
];

const listDefaults = { q: "", status: "all", date: "all", view: DEFAULT_LISTING_VIEW, page: "1" };

export function CampaignsClient({ initialCampaigns, brandId, initialSearch = "" }: { initialCampaigns: CampaignItem[]; brandId?: string; initialSearch?: string }) {
  const [state, update] = useUrlListState(listDefaults, initialSearch);
  const query = state.q ?? "";
  const status = oneOf(state.status, statuses.map((item) => item.value), "all");
  const view = normalizeListingView(state.view);
  const dateFilter = oneOf(state.date, ["all", "upcoming", "past"], "all");
  const visible = useMemo(() => {
    const filtered = filterCampaigns(initialCampaigns, { query, status });
    if (dateFilter === "all") return filtered;
    const now = Date.now();
    return filtered.filter((item) => item.endsAt !== undefined && (dateFilter === "upcoming" ? Date.parse(item.endsAt) >= now : Date.parse(item.endsAt) < now));
  }, [initialCampaigns, query, status, dateFilter]);
  const pageWindow = paginate(visible, pageFromState(state));

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("view")) {
      const stored = normalizeListingView(window.localStorage.getItem(preferenceKey));
      if (stored !== DEFAULT_LISTING_VIEW) update({ view: stored }, "replace");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseView(next: ListingView) {
    window.localStorage.setItem(preferenceKey, next);
    update({ view: next });
  }

  return <>
    <header className="campaigns-page-header">
      <div><h1>Campaigns</h1><p>Content grouped around one clear goal</p></div>
      <div className="campaigns-header-actions"><ListingViewToggle value={view} onChange={chooseView}/><Link href={brandId ? `/?brand=${encodeURIComponent(brandId)}&format=campaign` : "/?format=campaign"}><Plus aria-hidden="true"/>Create campaign</Link></div>
    </header>

    <section className="campaigns-toolbar" aria-label="Campaign filters">
      <label className="campaigns-search"><Search aria-hidden="true"/><input type="search" value={query} onChange={(event) => update({ q: event.target.value, page: "1" }, "replace")} placeholder="Search campaigns…" aria-label="Search campaigns"/></label>
      <div className="campaigns-status-tabs" role="group" aria-label="Campaign status">{statuses.map((item) => <button type="button" key={item.value} aria-pressed={status === item.value} onClick={() => update({ status: item.value, page: "1" })}>{item.label}</button>)}</div>
      <label className="campaigns-date-filter"><CalendarDays aria-hidden="true"/><select aria-label="Campaign date filter" value={dateFilter} onChange={(event) => update({ date: event.target.value, page: "1" })}><option value="all">All dates</option><option value="upcoming">Upcoming</option><option value="past">Past</option></select><ChevronDown aria-hidden="true"/></label>
    </section>

    <section id="campaign-list" aria-label="Campaigns">
      {visible.length ? view === "table" ? <CampaignTable items={pageWindow.items} brandId={brandId}/> : <CampaignGrid items={pageWindow.items} brandId={brandId}/> : <div className="content-empty"><Search aria-hidden="true"/><h2>{initialCampaigns.length ? "No campaigns match these filters" : "No campaigns yet"}</h2><p>{initialCampaigns.length ? "Clear the search or choose another status." : "Create a campaign from Home when you are ready."}</p>{initialCampaigns.length ? <button type="button" onClick={() => update({ q: "", status: "all", date: "all", page: "1" })}>Clear filters</button> : null}</div>}
    </section>

    <Pagination window={pageWindow} label="Campaign pages" noun="campaigns" onPage={(page) => update({ page: String(page) })}/>
  </>;
}

function CampaignTable({ items, brandId }: { items: CampaignItem[]; brandId?: string }) {
  return <div className="campaign-table" role="table" aria-label="Campaign library" data-testid="campaign-table-view">
    <div className="campaign-table-head" role="row"><span role="columnheader">Campaign</span><span role="columnheader">Objective</span><span role="columnheader">Progress</span><span role="columnheader">Scheduled dates</span><span role="columnheader">Status</span><span role="columnheader">Actions</span></div>
    <div role="rowgroup">{items.map((item) => <article className="campaign-table-row" role="row" key={item.id}>
      <CampaignIdentity item={item} role="cell"/>
      <p className="campaign-objective" role="cell">{item.objective}</p>
      <CampaignProgress item={item} role="cell"/>
      <div className="campaign-dates" role="cell"><CampaignDates item={item}/></div>
      <span className={`campaign-status campaign-status-${item.status}`} role="cell"><i/>{item.statusLabel}</span>
      <CampaignActions item={item} brandId={brandId} role="cell"/>
    </article>)}</div>
  </div>;
}

function CampaignGrid({ items, brandId }: { items: CampaignItem[]; brandId?: string }) {
  return <div className="campaign-grid" data-testid="campaign-grid-view">{items.map((item) => <article className="campaign-card" key={item.id}>
    <Link className="campaign-card-media" href={campaignHref(item.id, brandId)}><CampaignMedia item={item} alt={item.name}/><span className={`campaign-status campaign-status-${item.status}`}><i/>{item.statusLabel}</span></Link>
    <div className="campaign-card-body"><div><h2><Link href={campaignHref(item.id, brandId)}>{item.name}</Link></h2><p>{item.objective}</p></div><CampaignProgress item={item}/><CampaignBadges item={item}/><div className="campaign-card-dates"><CalendarDays/><CampaignDates item={item}/></div><CampaignActions item={item} brandId={brandId}/></div>
  </article>)}</div>;
}

function CampaignIdentity({ item, role }: { item: CampaignItem; role?: "cell" }) {
  return <div className="campaign-identity" role={role}><span className="campaign-thumb"><CampaignMedia item={item}/></span><div><strong>{item.name}</strong><CampaignBadges item={item}/></div></div>;
}

// The placeholder SVG is a wide 1200x800 graphic; object-fit: cover in a
// near-square thumb cropped it to a giant "Y" glyph. Show the same centred
// "Preview pending" fallback Content cards use instead.
function CampaignMedia({ item, alt = "" }: { item: CampaignItem; alt?: string }) {
  if (item.image.includes("kairo-media-placeholder")) {
    return <span className="content-media-fallback" role="img" aria-label={`Preview pending for ${item.name}`}><FileImage aria-hidden="true"/><span>Preview pending</span></span>;
  }
  return <img src={item.image} alt={alt}/>;
}

function CampaignBadges({ item }: { item: CampaignItem }) {
  const icons = { Post: FileImage, Reel: PlaySquare, Carousel: Grid2X2 };
  return <div className="campaign-badges">
    {item.formats.map((format) => { const Icon = icons[format]; return <span key={format}><Icon/>{format}</span>; })}
    {item.channels.map((channel) => <span key={channel} className={`campaign-channel ${channel.toLowerCase()}`}>{channel === "Instagram" ? <Instagram/> : channel === "LinkedIn" ? <Linkedin/> : null}{channel}</span>)}
  </div>;
}

function CampaignDates({ item }: { item: CampaignItem }) {
  if (!item.startsAt || !item.endsAt) return <div>No scheduled dates</div>;
  if (datePart(item.startsAt, true) === datePart(item.endsAt, true)) return <time dateTime={item.startsAt}>{datePart(item.startsAt, true)}</time>;
  return <><time dateTime={item.startsAt}>{datePart(item.startsAt, true)}</time><span>–</span><time dateTime={item.endsAt}>{datePart(item.endsAt, true)}</time></>;
}

function CampaignProgress({ item, role }: { item: CampaignItem; role?: "cell" }) {
  const percentage = Math.round((item.readyAssets / Math.max(1, item.totalAssets)) * 100);
  return <div className="campaign-progress" role={role}>
    {item.totalAssets ? <span style={{ "--campaign-progress": `${percentage}%` } as React.CSSProperties}><b>{item.readyAssets}/{item.totalAssets}</b></span> : null}
    <small>{campaignReadiness(item)}{item.plannedAssetCount !== undefined ? ` · ${item.plannedAssetCount} planned` : ""}</small>
  </div>;
}

function CampaignActions({ item, brandId, role }: { item: CampaignItem; brandId?: string; role?: "cell" }) {
  const href = campaignHref(item.id, brandId);
  return <div className="campaign-actions" role={role}><Link href={href}><Eye/>Open campaign</Link><details className="action-menu"><summary aria-label={`More actions for ${item.name}`} title="More actions"><MoreHorizontal/></summary><div role="menu"><Link href={href} role="menuitem">Open campaign</Link><button type="button" role="menuitem" onClick={() => void navigator.clipboard?.writeText(new URL(href, window.location.origin).toString())}>Copy link</button></div></details></div>;
}

function datePart(value: string, includeYear = false) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", ...(includeYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(value));
}
