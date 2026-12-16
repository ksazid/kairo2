"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Crosshair,
  FileCheck2,
  Grid2X2,
  Instagram,
  MessageSquareText,
  MousePointer2,
  Play,
  PlaySquare,
  Rocket,
  Save,
  Users,
} from "lucide-react";
import { campaignReadiness, type CampaignAsset as CampaignAssetItem, type CampaignChannel, type CampaignItem } from "../../../lib/campaigns";
import { contentPreviewHref, type ContentItem } from "../../../lib/content";
import { CampaignNewDraft } from "./campaign-new-draft";

export function CampaignPreviewClient({ campaign, initialSaved, brandId, authenticated, campaignsHref }: { campaign: CampaignItem; initialSaved?: boolean; brandId?: string; authenticated: boolean; campaignsHref: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [channel, setChannel] = useState<CampaignChannel | "All">("All");
  const [notice, setNotice] = useState("");
  // These actions are client-only; keep them disabled until hydration so a
  // click on the server-rendered page cannot be silently lost (same
  // pattern as the content editor's editorReady gate).
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => { setClientReady(true); }, []);
  const scheduledAssets = campaign.assets.filter((asset) => asset.scheduledAt && (channel === "All" || asset.destination === channel));

  async function toggleBookmark() {
    if (!brandId || typeof saved !== "boolean" || savingBookmark) return;
    setSavingBookmark(true);
    setNotice("");
    try {
      const response = await fetch("/api/campaigns/bookmark", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brandId, campaignId: campaign.id, saved: !saved }),
      });
      const result = await response.json() as { saved?: boolean; error?: string };
      if (!response.ok || result.saved !== !saved) throw new Error(result.error ?? "Kairo could not update this bookmark.");
      setSaved(result.saved);
      setNotice(result.saved ? "Campaign saved." : "Campaign removed from saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not update this bookmark.");
    } finally {
      setSavingBookmark(false);
    }
  }

  function openCampaignContent(action: "continue" | "schedule" | "publish") {
    const asset = campaign.assets.find((entry) => entry.publishCommand?.status !== "published") ?? campaign.assets[0];
    if (!asset) {
      setNotice("Add content before continuing this campaign.");
      return;
    }
    if (!authenticated) {
      setNotice("Choose an asset to continue in the v2 content workspace.");
      return;
    }
    router.push(contentPreviewHref(asset, brandId));
    if (action !== "continue") setNotice(`${action === "schedule" ? "Scheduling" : "Publishing"} is available after this asset passes review and is approved.`);
  }

  function schedule() {
    openCampaignContent("schedule");
  }

  function publish() {
    openCampaignContent("publish");
  }

  return <>
    <Link className="campaign-preview-back" href={campaignsHref}><ArrowLeft aria-hidden="true"/>Back to Campaigns</Link>
    <header className="campaign-preview-header">
      <div><span className={`campaign-preview-state state-${campaign.status}`}>{campaign.statusLabel}</span><h1>{campaign.name}</h1><p><Crosshair aria-hidden="true"/>{campaign.previewObjective}</p>
        <div><span className="campaign-preview-readiness">{campaign.totalAssets ? <b style={{ "--campaign-progress": `${Math.round((campaign.readyAssets / campaign.totalAssets) * 100)}%` } as React.CSSProperties}/> : null}{campaignReadiness(campaign)}</span>
        {campaign.plannedAssetCount !== undefined ? <span>{campaign.plannedAssetCount} planned</span> : null}</div>
      </div>
      <aside><button className="campaign-continue" type="button" disabled={!clientReady} onClick={() => openCampaignContent("continue")}><Rocket/>Continue campaign</button><button type="button" aria-pressed={saved} disabled={!clientReady || savingBookmark || typeof saved !== "boolean"} onClick={() => void toggleBookmark()}>{saved ? <Save aria-hidden="true"/> : <Bookmark aria-hidden="true"/>}{savingBookmark ? "Updating…" : saved === undefined ? "Saving unavailable" : saved ? "Saved" : "Save"}</button></aside>
    </header>

    {notice ? <p className="campaign-notice" role="status">{notice}</p> : null}

    <div className="campaign-preview-top">
      <section className="campaign-overview" id="campaign-overview">
        <header><h2>Campaign overview</h2><CircleHelp aria-label="Campaign overview information"/></header>
        <dl>
          <OverviewRow Icon={Crosshair} label="Objective" value={campaign.previewObjective}/>
          <OverviewRow Icon={Users} label="Audience" value={campaign.audience}/>
          <OverviewRow Icon={MessageSquareText} label="Shared message" value={campaign.message}/>
          <OverviewRow Icon={MousePointer2} label="Call to action" value={campaign.cta}/>
        </dl>
        <div className="campaign-quality"><header><h3>Publishing progress</h3></header>
          <p>{campaign.publishedAssets} of {campaign.totalAssets} current assets published.</p>
          {campaign.plannedAssetCount !== undefined && campaign.plannedAssetCount > campaign.totalAssets
            ? <p>{campaign.plannedAssetCount - campaign.totalAssets} planned assets not yet created.</p> : null}
        </div>
      </section>

      <section className="campaign-content-set" id="campaign-content-set">
        <header><div><h2>Content set</h2><p>Coordinated assets for this campaign</p></div><span>{campaign.totalAssets} {campaign.totalAssets === 1 ? "asset" : "assets"}</span></header>
        <div>{campaign.assets.map((asset) => <CampaignAsset key={asset.id} item={asset} brandId={brandId}/>)}</div>
        {authenticated && brandId ? <CampaignNewDraft brandId={brandId} campaignId={campaign.id} audience={campaign.audience}/> : null}
      </section>
    </div>

    <section className="campaign-schedule" aria-label="Scheduled campaign assets">
      <header><nav aria-label="Campaign channel">
        {(["All", ...campaign.channels] as const).map((destination) => <button key={destination} type="button" disabled={!clientReady} aria-pressed={channel === destination} onClick={() => setChannel(destination)}>{destination}</button>)}
      </nav><Link href={brandId ? `/calendar?brand=${encodeURIComponent(brandId)}` : "/calendar"}><CalendarDays/>View Calendar</Link></header>
      {scheduledAssets.length ? <div className="campaign-timeline">{scheduledAssets.map((asset) => <div className="campaign-timeline-item" key={asset.id}>
        <time dateTime={asset.scheduledAt}>{formatDate(asset.scheduledAt!)}</time>
        <Link href={contentPreviewHref(asset, brandId)}><FormatIcon item={asset}/><span><strong>{asset.title}</strong><small>{asset.destination}</small></span></Link>
      </div>)}</div> : <p>No scheduled assets{channel === "All" ? "." : ` for ${channel}.`}</p>}
    </section>

    <section className="campaign-publish-actions" aria-label="Campaign publishing actions">
      <button type="button" disabled={!clientReady} onClick={() => router.push("#campaign-content-set")}><FileCheck2/><span><strong>Review all</strong><small>Review assets and details</small></span></button>
      <button type="button" disabled={!clientReady} onClick={schedule}><CalendarDays/><span><strong>Schedule assets</strong><small>Review and schedule each approved asset</small></span></button>
      <button className="publish" type="button" disabled={!clientReady} onClick={publish}><Rocket/><span><strong>Publish assets</strong><small>Open each asset's publishing workflow</small></span></button>
    </section>
  </>;
}

function OverviewRow({ Icon, label, value }: { Icon: typeof Crosshair; label: string; value: string }) {
  return <div><dt><span><Icon aria-hidden="true"/></span>{label}</dt><dd>{value}</dd></div>;
}

function CampaignAsset({ item, brandId }: { item: CampaignAssetItem; brandId?: string }) {
  return <article><div className="campaign-asset-image"><img src={item.image} alt=""/>{item.format === "reel" ? <span><Play/></span> : null}</div><FormatIcon item={item}/><div><strong>{item.title}</strong><small>{item.formatLabel} · {item.destination}</small><em className={`asset-state asset-${item.ready ? "published" : item.status}`}><i/>{item.readinessLabel}</em>{item.previouslyPublished ? <small>Earlier version published</small> : null}</div><Link href={contentPreviewHref(item, brandId)}>Open</Link><ChevronRight/></article>;
}

function FormatIcon({ item }: { item: ContentItem }) {
  const Icon = item.format === "carousel" ? Grid2X2 : item.format === "reel" ? PlaySquare : Instagram;
  return <span className="campaign-format-icon"><Icon aria-hidden="true"/></span>;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" }).format(new Date(value));
}
