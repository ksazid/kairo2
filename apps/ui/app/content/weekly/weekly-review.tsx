"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Image as ImageIcon, Instagram, RefreshCw } from "lucide-react";
import styles from "./weekly-review.module.css";

type Status = "planned" | "preparing-caption" | "needs-attention" | "caption-ready" | "rendering-slides" | "slides-need-attention" | "media-ready";
type Slide = { position: number; headline: string; imageUrl: string };
type Item = {
  opportunityId: string; title: string; brandFitReason: string; state: Status;
  campaignId?: string; assetId?: string; caption?: string; reason?: string; slides?: Slide[];
  evidence?: Array<{ title: string; url: string }>; canRetry?: boolean; canRender?: boolean; contentVersionId?: string;
};
type Week = { weekOf: string; timeZone: string; channelAccountId: string; degradedSourceCount: number; items: Item[] };
const labels: Record<Status,string> = {
  planned: "Planned", "preparing-caption": "Preparing copy", "needs-attention": "Needs attention",
  "caption-ready": "Slides not ready", "rendering-slides": "Rendering slides", "slides-need-attention": "Slides need attention",
  "media-ready": "Ready to review",
};

export function WeeklyReview({ brandId, week, fixture, accountNames }: {
  brandId?: string; week?: string; fixture: boolean; accountNames: Record<string, string>;
}) {
  const [data, setData] = useState<Week | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const request = brandId && week ? new URLSearchParams({ brand: brandId, week }).toString() : "";
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    async function read() {
      try {
        const response = await fetch(`/api/content/weekly?${request}`, { cache: "no-store", signal: controller.signal });
        const payload = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(payload.error ?? "Couldn’t load the weekly review.");
        setData(payload); setError("");
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Couldn’t load the weekly review.");
      }
    }
    void read();
    return () => controller.abort();
  }, [request, refresh]);

  const busy = data?.items.some(item => item.state === "preparing-caption" || item.state === "rendering-slides") ?? false;
  useEffect(() => {
    if (!busy || refresh >= 30 || error || pending) return;
    const timer = window.setTimeout(() => setRefresh(value => value + 1), 5_000);
    return () => window.clearTimeout(timer);
  }, [busy, refresh, error, pending]);

  async function retry(id: string, version?: string) {
    if (pending) return;
    setPending(id); setError("");
    try {
      const result = await fetch(`/api/content/weekly?${request}&item=${encodeURIComponent(id)}${version ? `&version=${encodeURIComponent(version)}` : ""}`, { method: "POST" });
      if (!result.ok) throw new Error("Couldn’t retry this item. Your other drafts haven’t changed.");
      setRefresh(value => value + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Couldn’t retry this item."); }
    finally { setPending(null); }
  }

  return <section className={styles.page} aria-labelledby="weekly-title">
    <Link href={brandId ? `/content?brand=${encodeURIComponent(brandId)}` : "/content"} className={styles.back}>‹ Back to Content</Link>
    <div className={styles.eyebrow}><Instagram size={16} aria-hidden="true"/> INSTAGRAM · WEEKLY REVIEW</div>
    <h1 id="weekly-title">Review your week</h1>
    <p className={styles.intro}>Check the captions, slides and sources together. Nothing here is approved or scheduled.</p>
    {fixture ? <p className={styles.fixture}>Test preview · No live posts</p> : null}
    {error ? <div role="alert" className={styles.notice}>{error} <button type="button" onClick={() => setRefresh(value => value + 1)}>Refresh plan</button></div> : null}
    {!request ? <p className={styles.notice}>Open a saved plan to review a week of content.</p> : !data && !error ? <p role="status">Loading your weekly plan…</p> : null}
    {data && brandId ? <>
      <div className={styles.overview}>
        <span><CalendarDays size={18} aria-hidden="true"/><strong>Week of {dateLabel(data.weekOf)}</strong></span>
        <span><Instagram size={18} aria-hidden="true"/>{accountNames[data.channelAccountId] ?? "Saved Instagram account"}</span>
        <span role="status">{data.items.filter(item => item.state === "media-ready").length} of {data.items.length} ready to review</span>
      </div>
      {data.degradedSourceCount > 0 ? <p className={styles.notice}>Some sources couldn’t be read. Only supported items are shown.</p> : null}
      <ol className={styles.list} aria-label="Weekly drafts">{data.items.map((item, index) => <li key={item.opportunityId} className={styles.card}>
        <div className={styles.cardHeader}>
          <div><p className={styles.slot}>CAROUSEL {index + 1}</p><h2>{item.title}</h2></div>
          <span className={item.state === "media-ready" ? styles.ready : styles.badge}>
            {item.state === "media-ready" ? <CheckCircle2 size={15} aria-hidden="true"/> : null}{labels[item.state] ?? "Checking"}
          </span>
        </div>
        <p className={styles.fit}>{item.brandFitReason}</p>
        <p className={styles.proposed}>Proposed: {slotLabel(data.weekOf, index)} at 18:00 ({data.timeZone}). Not scheduled.</p>
        <div className={styles.details}>
          <div>
            {item.caption ? <><h3>Caption</h3><p className={styles.caption}>{item.caption}</p></> : null}
            {item.evidence?.length ? <><h3>Sources</h3><ul className={styles.sources}>
              {item.evidence.filter(source => safeLink(source.url, false, true)).map(source => <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
              </li>)}
            </ul></> : null}
            {item.reason ? <p className={styles.reason}>{item.reason}</p> : !item.caption ? <p className={styles.reason}>A complete caption and slides will appear here before this item is ready.</p> : null}
          </div>
          <div>
            <h3>Slides</h3>
            {item.slides?.length ? <div className={styles.slides}>{item.slides.filter(slide => safeLink(slide.imageUrl, fixture)).map(slide =>
              <a key={slide.position} href={slide.imageUrl} target="_blank" rel="noreferrer" aria-label={`Open slide ${slide.position + 1}: ${slide.headline}`}>
                <img src={slide.imageUrl} alt={slide.headline} width="1080" height="1350" referrerPolicy="no-referrer"/>
                <span>Slide {slide.position + 1}</span>
              </a>
            )}</div> : <p className={styles.empty}><ImageIcon size={20} aria-hidden="true"/>No completed slides yet</p>}
          </div>
        </div>
        <div className={styles.actions}>
          {item.campaignId && item.assetId ? <Link className={styles.action} href={`/content/${encodeURIComponent(item.campaignId)}/${encodeURIComponent(item.assetId)}?brand=${encodeURIComponent(brandId)}`}>Open draft editor</Link> : null}
          {item.canRetry ? <button className={styles.action} type="button" disabled={pending !== null} onClick={() => void retry(item.opportunityId)}><RefreshCw size={15} aria-hidden="true"/>{pending === item.opportunityId ? "Retrying…" : "Retry this item"}</button> : null}
          {item.state === "slides-need-attention" && item.canRender && item.contentVersionId ? <button className={styles.action} type="button" disabled={pending !== null} onClick={() => void retry(item.opportunityId, item.contentVersionId)}><RefreshCw size={15} aria-hidden="true"/>{pending === item.opportunityId ? "Retrying…" : "Retry slides"}</button> : null}
        </div>
      </li>)}</ol>
    </> : null}
  </section>;
}

function safeLink(value: string, fixture: boolean, source = false) {
  if (fixture && value.startsWith("/e2e-weekly/")) return true;
  try { const url = new URL(value); return (url.protocol === "https:" || source && url.protocol === "http:") && !url.username && !url.password; }
  catch { return false; }
}
function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
function slotLabel(week: string, index: number) {
  const date = new Date(`${week}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + (index === 0 ? 1 : 3));
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}
