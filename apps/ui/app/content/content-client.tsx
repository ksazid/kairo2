"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  Facebook,
  FileImage,
  Grid2X2,
  Instagram,
  Linkedin,
  MoreHorizontal,
  Play,
  PlaySquare,
  Plus,
  Search,
} from "lucide-react";
import { truncateDisplayText } from "../../lib/ai-presentation";
import { contentBucketFor, contentBuckets, contentPreviewHref, filterContent, type ContentBucket, type ContentFormat, type ContentItem } from "../../lib/content";
import { DEFAULT_LISTING_VIEW, normalizeListingView, type ListingView } from "../../lib/listing-view";
import { oneOf, pageFromState, paginate } from "../../lib/list-state";
import { ListingViewToggle } from "../listing-view-toggle";
import { Pagination, useUrlListState } from "../list-controls";
import { TemplatePicker } from "../value-first-panels";
import type { StudioInitial } from "../template-studio";

const listingPreferenceKey = "kairo:list-view";
const formats: Array<{ value: "all" | ContentFormat; label: string; Icon: typeof Grid2X2 }> = [
  { value: "all", label: "All formats", Icon: Grid2X2 },
  { value: "image", label: "Post", Icon: FileImage },
  { value: "reel", label: "Reel", Icon: PlaySquare },
  { value: "carousel", label: "Carousel", Icon: Grid2X2 },
];

const listDefaults = { q: "", bucket: "all", format: "all", view: DEFAULT_LISTING_VIEW, page: "1" };

export function ContentClient({ initialItems, brandId, brandName, loadErrors, initialSearch = "", createFormat, studioInitial, dnaFields }: { initialItems: ContentItem[]; brandId?: string; brandName?: string; loadErrors?: string[]; initialSearch?: string; createFormat?: string; studioInitial?: StudioInitial; dnaFields?: Array<{ fieldKey: string; value: string; state: string }> }) {
  const [state, update] = useUrlListState(listDefaults, initialSearch);
  const query = state.q ?? "";
  const bucket = oneOf(state.bucket, ["all", ...contentBuckets.map((item) => item.value)], "all");
  const format = oneOf(state.format, ["all", "image", "reel", "carousel"], "all");
  const view = normalizeListingView(state.view);
  const visible = useMemo(() => filterContent(initialItems, { query, status: "all", format, bucket }), [bucket, format, initialItems, query]);
  const pageWindow = paginate(visible, pageFromState(state));
  const bucketCounts = useMemo(() => {
    const counts = new Map<ContentBucket, number>();
    for (const item of initialItems) counts.set(contentBucketFor(item.status), (counts.get(contentBucketFor(item.status)) ?? 0) + 1);
    return counts;
  }, [initialItems]);

  // A stored view preference applies only when the shared link has no view.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("view")) {
      const stored = normalizeListingView(window.localStorage.getItem(listingPreferenceKey));
      if (stored !== DEFAULT_LISTING_VIEW) update({ view: stored }, "replace");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseView(next: ListingView) {
    window.localStorage.setItem(listingPreferenceKey, next);
    update({ view: next });
  }

  function clearFilters() {
    update({ q: "", bucket: "all", format: "all", page: "1" });
  }

  return <>
    <header className="content-page-header">
      <div><h1>Posts</h1><p>What needs you, what is ready, and what is live</p></div>
      <div className="content-header-actions">
        <ListingViewToggle value={view} onChange={chooseView}/>
        <Link href={brandId ? `/?brand=${encodeURIComponent(brandId)}` : "/"}><Plus aria-hidden="true"/>Create content</Link>
      </div>
    </header>

    <section className="k-card" aria-label="Create post"><h2>Create</h2><p>One standard editor for Post, Reel and Carousel — template suggestions are inside each post.</p><div className="flow-b-actions">{[["image","Create Post"],["reel","Create Reel"],["carousel","Create Carousel"]].map(([v,l])=><Link key={v} className={createFormat===v?"k-btn":"k-btn-secondary"} href={`/content?${brandId?`brand=${encodeURIComponent(brandId)}&`:""}create=${v}`}>{l}</Link>)}</div>{createFormat ? <TemplatePicker key={`${brandId ?? "no-brand"}:${studioInitial?.templateId ?? ""}:${studioInitial?.headline ?? ""}`} brandId={brandId} brandName={brandName} initial={studioInitial} dnaFields={dnaFields}/> : null}</section>
    {loadErrors?.length ? <section className="content-load-error" role="alert"><h2>Couldn’t load {loadErrors.join(", ")}</h2><p>Your content is safe — this is not an empty account. Some items or statuses below may be missing or out of date.</p><button type="button" onClick={() => window.location.reload()}>Retry</button></section> : null}

    <section className="content-toolbar" aria-label="Content filters">
      <label className="content-search"><Search aria-hidden="true"/><input type="search" value={query} onChange={(event) => update({ q: event.target.value, page: "1" }, "replace")} placeholder="Search content…" aria-label="Search Content"/></label>
      <div className="content-status-tabs" role="group" aria-label="Content status"><button type="button" aria-pressed={bucket === "all"} onClick={() => update({ bucket: "all", page: "1" })}>All · {initialItems.length}</button>{contentBuckets.map((item) => <button key={item.value} type="button" aria-pressed={bucket === item.value} onClick={() => update({ bucket: item.value, page: "1" })}>{item.label} · {bucketCounts.get(item.value) ?? 0}</button>)}</div>
      <div className="content-format-tabs" role="group" aria-label="Content format">{formats.map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={format === value} onClick={() => update({ format: value, page: "1" })}><Icon aria-hidden="true"/>{label}</button>)}</div>
    </section>

    <section id="content-list" aria-label="Content items">
      {visible.length ? view === "table" ? <ContentTable items={pageWindow.items} brandId={brandId}/> : <ContentGrid items={pageWindow.items} brandId={brandId}/> : <div className="content-empty"><Search aria-hidden="true"/><h2>{loadErrors?.length ? "We couldn’t load your content" : initialItems.length ? "No content matches these filters" : "No content yet"}</h2><p>{loadErrors?.length ? "Retry above — your content is safe and this does not mean the account is empty." : initialItems.length ? "Clear a filter or try a broader search." : "Create content from Home or develop a real idea."}</p>{initialItems.length ? <button type="button" onClick={clearFilters}>Clear filters</button> : null}</div>}
    </section>

    <Pagination window={pageWindow} label="Content pages" noun="content items" onPage={(page) => update({ page: String(page) })}/>

    {!createFormat ? <TemplatePicker key={brandId ?? "no-brand"} brandId={brandId} brandName={brandName} initial={studioInitial} dnaFields={dnaFields}/> : null}
  </>;
}

function ContentTable({ items, brandId }: { items: ContentItem[]; brandId?: string }) {
  return <div className="content-table" role="table" aria-label="Content library" data-testid="content-table-view">
    <div className="content-table-head" role="row"><span role="columnheader">Content</span><span role="columnheader">Campaign</span><span role="columnheader">Last updated</span><span role="columnheader">Actions</span></div>
    <div role="rowgroup">{items.map((item) => <article className="content-table-row" role="row" key={item.id}>
      <ContentIdentity item={item} role="cell"/>
      <div className="content-campaign-cell" role="cell"><strong>{item.campaignName}</strong><span className={`content-status status-${item.status}`}><i/>{item.statusLabel}</span></div>
      <div className="content-updated-cell" role="cell"><time dateTime={item.updatedAt}>{formatDate(item.updatedAt)}</time><span>{formatTime(item.updatedAt)}</span></div>
      <ContentActions item={item} brandId={brandId} role="cell"/>
    </article>)}</div>
  </div>;
}

function ContentGrid({ items, brandId }: { items: ContentItem[]; brandId?: string }) {
  return <div className="content-grid" data-testid="content-grid-view">{items.map((item) => <article className="content-grid-card" key={item.id}>
    <Link className="content-grid-media" href={contentPreviewHref(item, brandId)}><ContentMedia item={item}/><MediaMarker item={item}/></Link>
    <div className="content-grid-body"><span className={`content-status status-${item.status}`}><i/>{item.statusLabel}</span><h2><Link href={contentPreviewHref(item, brandId)}>{item.title}</Link></h2><p>{captionFirstLine(item.caption)}</p><p className="content-grid-campaign"><span>{item.campaignName}</span> · <span className="content-version-account">v{item.currentVersion}{item.destinationAccount ? ` · ${item.destinationAccount}` : ""}</span>{item.possibleDuplicate ? <> · <span className="content-version-account">Possible duplicate</span></> : null}</p><div className="content-grid-meta"><FormatBadge item={item}/><ChannelBadge item={item}/><MediaSourceBadge item={item}/><time dateTime={item.updatedAt}>{formatDate(item.updatedAt)}</time></div><ContentActions item={item} brandId={brandId}/></div>
  </article>)}</div>;
}

function ContentIdentity({ item, role }: { item: ContentItem; role?: "cell" }) {
  return <div className="content-identity" role={role}><div className="content-thumb"><ContentMedia item={item}/><MediaMarker item={item}/></div><div><strong>{item.title}</strong><span className="content-fingerprint">{captionFirstLine(item.caption)}</span><span><FormatBadge item={item}/><ChannelBadge item={item}/><MediaSourceBadge item={item}/><small className="content-version-account">v{item.currentVersion}{item.destinationAccount ? ` · ${item.destinationAccount}` : ""}</small>{item.possibleDuplicate ? <small className="content-duplicate">Possible duplicate</small> : null}</span></div></div>;
}

function ContentMedia({ item }: { item: ContentItem }) {
  const [failed, setFailed] = useState(false);
  const [framePainted, setFramePainted] = useState(false);
  // A video that never paints a frame (stalled/expired URL) must not sit as
  // a solid black card: fall back to the intentional pending state.
  useEffect(() => {
    if (item.mediaKind !== "video" || framePainted || failed) return;
    const timer = window.setTimeout(() => setFailed(true), 8000);
    return () => window.clearTimeout(timer);
  }, [failed, framePainted, item.mediaKind]);
  // Reel previews are video URLs: rendering them in <img> showed broken-image
  // alt text. Carousel cards use the rendered first-slide thumbnail when one
  // exists; only a genuinely missing or failed/expired preview gets the
  // intentional fallback instead of a cropped placeholder or broken alt.
  if (failed || item.image.includes("kairo-media-placeholder")) {
    const Icon = item.format === "reel" ? PlaySquare : item.format === "carousel" ? Grid2X2 : FileImage;
    return <span className="content-media-fallback" role="img" aria-label={`Preview pending for ${item.title}`}><Icon aria-hidden="true"/><span>Preview pending</span></span>;
  }
  if (item.mediaKind === "video") {
    // preload="metadata" alone paints the first frame, which is often black
    // (fade-in/intro). Seek into the video on metadata (25%, at least 1s,
    // at most 5s) so a representative frame paints, and overlay a play
    // affordance so the card never reads as a
    // blank black box even before the frame arrives. No autoplay.
    return <span className="content-video-preview">
      <video
        src={item.image}
        preload="metadata"
        muted
        playsInline
        aria-label={item.title}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          if (Number.isFinite(video.duration) && video.duration > 0.2) {
            video.currentTime = Math.min(Math.max(video.duration * 0.25, 1), 5, video.duration - 0.05);
          }
        }}
        onSeeked={() => setFramePainted(true)}
        onLoadedData={(event) => { if (event.currentTarget.readyState >= 2 && event.currentTarget.currentTime > 0) setFramePainted(true); }}
        onError={() => setFailed(true)}
      />
      <span className="content-video-play" aria-hidden="true"><Play/></span>
    </span>;
  }
  // Blank-pending (Slice 4): a labelled loading placeholder sits
  // behind the image until it paints — never a white blank card.
  // OLD PATH DISABLED: bare <img> over white while loading.
  return <span className="content-media-pending">
    <span className="content-media-fallback" role="img" aria-label={`Loading preview for ${item.title}`}><FileImage aria-hidden="true"/><span>Loading preview…</span></span>
    <img src={item.image} alt="" loading="lazy" onError={() => setFailed(true)}/>
  </span>;
}

function captionFirstLine(caption: string) {
  const line = caption.split("\n").find((part) => part.trim())?.trim() ?? "";
  return truncateDisplayText(line, 90);
}

function MediaMarker({ item }: { item: ContentItem }) {
  if (item.format === "reel") return <span className="media-marker reel"><Play aria-hidden="true"/>{item.duration ?? "0:28"}</span>;
  if (item.format === "carousel") return <span className="media-marker"><Grid2X2 aria-hidden="true"/>{item.cardCount ?? item.media.length}</span>;
  return <span className="media-marker"><FileImage aria-hidden="true"/></span>;
}

/** Media provenance label parity (Slice 2): same persisted
 *  mediaSource label as setup/draft preview/publish dialog.
 *  OLD PATH DISABLED: grid rendered no stock label at all. */
function MediaSourceBadge({ item }: { item: ContentItem }) {
  if (!item.mediaLabel) return null;
  return <span className="content-format-badge media-source-label" data-media-source={item.mediaSource} title={item.mediaLabel}>{item.mediaLabel}</span>;
}

function FormatBadge({ item }: { item: ContentItem }) {
  const Icon = item.format === "image" ? FileImage : item.format === "reel" ? PlaySquare : Grid2X2;
  return <span className="content-format-badge"><Icon aria-hidden="true"/>{item.formatLabel}</span>;
}

function ChannelBadge({ item }: { item: ContentItem }) {
  const Icon = item.channel === "Facebook" ? Facebook : item.channel === "LinkedIn" ? Linkedin : Instagram;
  return <span className={`content-channel-badge channel-${item.channel.toLowerCase()}`}><Icon aria-hidden="true"/>{item.channel}</span>;
}

function ContentActions({ item, brandId, role }: { item: ContentItem; brandId?: string; role?: "cell" }) {
  const href = contentPreviewHref(item, brandId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function keepThisOne() {
    if (!brandId || !item.duplicateIds?.length || busy) return;
    if (!window.confirm(`Keep this copy of “${item.title}” and archive ${item.duplicateIds.length} possible duplicate${item.duplicateIds.length === 1 ? "" : "s"}? Approved or publishing copies are kept and reported. Nothing is deleted.`)) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/content/duplicates", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ brandId, keepAssetId: item.id, archiveAssetIds: item.duplicateIds, confirmed: true }) });
      const body = await response.json().catch(() => null) as { archivedAssetIds?: string[]; skipped?: Array<{ reason: string }>; error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "Kairo could not archive the duplicates.");
      if (body?.skipped?.length) { setNotice(`Archived ${body.archivedAssetIds?.length ?? 0}; kept ${body.skipped.length}: ${body.skipped[0]!.reason} Refresh to see the updated list.`); setBusy(false); return; }
      window.location.reload();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Kairo could not archive the duplicates."); setBusy(false); }
  }
  async function archiveThis() {
    if (!brandId || busy) return;
    if (!window.confirm(`Archive “${item.title}”? It will be hidden from Posts. Nothing is published or permanently deleted, and approved or publishing copies cannot be archived.`)) return;
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/content/archive", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ brandId, assetId: item.id, confirmed: true }) });
      const body = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(body?.error ?? "Kairo could not archive this draft.");
      window.location.reload();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Kairo could not archive this draft."); setBusy(false); }
  }
  const archivable = brandId && !["published", "scheduled", "publishing"].includes(item.status);
  return <div className="content-actions" role={role}><Link href={href}><Eye aria-hidden="true"/>Open preview</Link>
    {item.possibleDuplicate && brandId ? <button type="button" disabled={busy} onClick={() => void keepThisOne()}>{busy ? "Archiving…" : "Keep this one"}</button> : null}
    {archivable ? <button type="button" disabled={busy} onClick={() => void archiveThis()}>{busy ? "Archiving…" : "Archive draft"}</button> : null}
    {notice ? <span role="status">{notice}</span> : null}
    <details className="action-menu"><summary aria-label={`More actions for ${item.title}`} title="More actions"><MoreHorizontal aria-hidden="true"/></summary><div role="menu"><Link href={href} role="menuitem">Open preview</Link><button type="button" role="menuitem" onClick={() => void navigator.clipboard?.writeText(new URL(href, window.location.origin).toString())}>Copy link</button></div></details></div>;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric",  }).format(new Date(value));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit",  }).format(new Date(value));
}
