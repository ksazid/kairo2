"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Image as ImageIcon, Instagram, LockKeyhole, RefreshCw } from "lucide-react";
import styles from "./weekly-review.module.css";
import { TimezoneSelect } from "../../timezone-select";
import { weeklyLoopSummary } from "@kairo/domain/weekly-loop";

type Status = "planned" | "preparing-caption" | "needs-attention" | "caption-ready" | "rendering-slides" | "slides-need-attention" | "media-ready";
type Slide = { position: number; headline: string; imageUrl: string };
type Item = {
  opportunityId: string; title: string; brandFitReason: string; state: Status;
  campaignId?: string; assetId?: string; caption?: string; reason?: string; slides?: Slide[];
  evidence?: Array<{ title: string; url: string }>; canRetry?: boolean; canRender?: boolean; contentVersionId?: string;
};
type Brief = { id: string; stage: "queued" | "researching" | "preparing" | "review-ready" | "needs-attention"; note?: string };
type Week = { weekOf: string; timeZone: string; channelAccountId: string; degradedSourceCount: number; items: Item[] };
const labels: Record<Status,string> = {
  planned: "Planned", "preparing-caption": "Preparing copy", "needs-attention": "Needs attention",
  "caption-ready": "Slides not ready", "rendering-slides": "Rendering slides", "slides-need-attention": "Slides need attention",
  "media-ready": "Ready to review",
};

export function WeeklyReview({ brandId, week, fixture, accountNames, eligibleChannels, fixedTimeZone }: {
  brandId?: string; week?: string; fixedTimeZone?: string; fixture: boolean; accountNames: Record<string, string>;
  eligibleChannels: Array<{ id: string; name: string }>;
}) {
  const [data, setData] = useState<Week | null>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [hasRead, setHasRead] = useState(false);
  const [starting, setStarting] = useState(false);
  const [localDefault, setLocalDefault] = useState<{ week: string; zone: string } | null>(null);
  const [channel, setChannel] = useState(eligibleChannels.length === 1 ? eligibleChannels[0]!.id : "");
  const [zoneOverride, setZoneOverride] = useState<string | null>(null);
  useEffect(() => { setLocalDefault(nextLocalWeek()); }, []);
  const selectedWeek = week || localDefault?.week;
  const timeZone = fixedTimeZone ?? zoneOverride ?? localDefault?.zone ?? "";
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const request = brandId && selectedWeek ? new URLSearchParams({ brand: brandId, week: selectedWeek }).toString() : "";
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    async function read() {
      try {
        const [response, briefResponse] = await Promise.all([
          fetch(`/api/content/weekly?${request}`, { cache: "no-store", signal: controller.signal }),
          fetch(`/api/content/weekly/brief?${request}`, { cache: "no-store", signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        if (response.ok) setData(await response.json());
        else if (response.status !== 404) throw new Error("Couldn’t load the weekly review.");
        if (briefResponse.ok) setBrief(await briefResponse.json());
        else if (!response.ok) throw new Error("Couldn’t open the weekly brief.");
        if (!controller.signal.aborted) { setHasRead(true); setError(""); }
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Couldn’t load the weekly review.");
      }
    }
    void read();
    return () => controller.abort();
  }, [request, refresh]);

  const busy = [brief?.stage].some(stage => stage === "queued" || stage === "researching" || stage === "preparing") ||
    (data?.items.some(item => item.state === "preparing-caption" || item.state === "rendering-slides") ?? false);
  async function start() {
    if (!request || !channel || !timeZone.trim() || starting) return;
    setStarting(true); setError("");
    try {
      const response = await fetch(`/api/content/weekly/brief?${request}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ channelAccountId: channel, timeZone }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Couldn’t save your brief.");
      setBrief(payload); setRefresh(0);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Couldn’t save your brief.");
    } finally { setStarting(false); }
  }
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

  const title = data ? "Review your week" : brief?.stage === "needs-attention" ? "Your brief needs attention" :
    brief ? "Preparing your week" : "Prepare your Instagram week";
  const fixedDestination = fixedTimeZone && eligibleChannels.length === 1 ? eligibleChannels[0] : undefined;
  const readyCount = data?.items.filter(item => item.state === "media-ready").length ?? 0;
  return <section className={styles.page} aria-labelledby="weekly-title">
    <Link href={brandId ? `/content?brand=${encodeURIComponent(brandId)}` : "/content"} className={styles.back}>‹ Back to Content</Link>
    <div className={styles.eyebrow}><Instagram size={16} aria-hidden="true"/> INSTAGRAM · WEEKLY CONTENT</div>
    <h1 id="weekly-title">{title}</h1>
    <p className={styles.intro}>{data ? "Check each carousel’s slides, caption and sources. Edit only what needs changing." :
      "One request gets you up to two source-backed carousel drafts, ready to check in one place."}</p>
    {fixture ? <p className={styles.fixture}>Test preview · No live posts</p> : null}
    {error ? <div role="alert" className={styles.notice}>{error} <button type="button" onClick={() => setRefresh(value => value + 1)}>Refresh plan</button></div> : null}
    {!brandId ? <p className={styles.notice}>Choose a Brand to prepare next week’s content.</p> : !hasRead && !error ? <p role="status">Loading your weekly plan…</p> : null}
    {hasRead && !data && !brief && selectedWeek ? <div className={styles.notice}>
      <h2>Week of {dateLabel(selectedWeek)}</h2>
      {fixedDestination ? <ul className={styles.briefMeta} aria-label="Brief details">
        <li><Instagram size={16} aria-hidden="true"/>{fixedDestination.name}</li>
        <li><CalendarDays size={16} aria-hidden="true"/>{fixedTimeZone}</li>
      </ul> : null}
      <p className={styles.privacy}><LockKeyhole size={15} aria-hidden="true"/>Private drafts only. Nothing will be scheduled or published.</p>
      {eligibleChannels.length ? <form onSubmit={event => { event.preventDefault(); void start(); }} className={styles.form}>
        {!fixedDestination ? <>
        <label>Instagram account<select required value={channel} onChange={event => setChannel(event.target.value)}>
          {eligibleChannels.length !== 1 ? <option value="">Choose an account</option> : null}
          {eligibleChannels.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select></label>
        {fixedTimeZone ? <p>Time zone: {fixedTimeZone}</p> : <TimezoneSelect brandId={brandId} label="Time zone" value={timeZone || undefined} onChange={setZoneOverride}/>}
        </> : null}
        <button type="submit" className={styles.primary} disabled={!channel || !timeZone.trim() || starting}>
          {starting ? "Saving brief…" : "Prepare private drafts"}
        </button>
      </form> : <Link className={styles.action} href={`/settings?tab=channels&brand=${encodeURIComponent(brandId ?? "")}`}>Connect Instagram</Link>}
    </div> : null}
    {brief && brief.stage !== "review-ready" ? <p role="status" className={styles.notice}>
      {brief.stage === "needs-attention" ? brief.note ?? "This brief needs attention." :
        brief.stage === "preparing" ? "Preparing captions and slides. You can leave and return to this page." :
        "Looking for source-backed topics. You can leave and return to this page."}
      {refresh >= 30 && busy ? <button type="button" onClick={() => setRefresh(0)}>Refresh progress</button> : null}
    </p> : null}
    {data && brandId ? <>
      <div className={styles.overview}>
        <span><CalendarDays size={18} aria-hidden="true"/><strong>Week of {dateLabel(data.weekOf)}</strong></span>
        <span><Instagram size={18} aria-hidden="true"/>{accountNames[data.channelAccountId] ?? "Saved Instagram account"}</span>
        <span role="status" className={styles.summaryCount}>{readyCount} of {data.items.length} ready to review</span>
      </div>
      <p className={styles.queuePrivacy}><LockKeyhole size={15} aria-hidden="true"/>Private drafts. Suggested times are not scheduled.</p>
      {(() => { const loop = weeklyLoopSummary(data.items); return <div className={styles.loop} aria-label="Weekly loop">
        <ol className={styles.loopStages}>{loop.stages.map(stage => <li key={stage.id} data-state={stage.state}>
          <strong>{stage.label}</strong><span>{stage.detail}</span></li>)}</ol>
        <p className={styles.loopNext}><strong>Next:</strong> {loop.nextAction}</p>
      </div>; })()}
      {data.degradedSourceCount > 0 ? <p className={styles.notice}>Some sources couldn’t be read. Only supported items are shown.</p> : null}
      <ol className={styles.list} aria-label="Weekly drafts">{data.items.map((item, index) => <li key={item.opportunityId} className={styles.card}>
        <div className={styles.cardHeader}>
          <div><p className={styles.slot}>CAROUSEL {index + 1}</p><h2>{item.title}</h2></div>
          <span className={item.state === "media-ready" ? styles.ready : styles.badge}>
            {item.state === "media-ready" ? <CheckCircle2 size={15} aria-hidden="true"/> : null}{labels[item.state] ?? "Checking"}
          </span>
        </div>
        <p className={styles.fit}>{item.brandFitReason}</p>
        {item.state === "media-ready" ? <p className={styles.proposed}>Proposed: {slotLabel(data.weekOf, index)} at 18:00 ({data.timeZone}). Not scheduled.</p> : null}
        {item.reason ? <p className={styles.itemReason}>{item.reason}</p> : !item.caption ? <p className={styles.fit}>A complete caption and slides will appear here when ready.</p> : null}
        {item.caption || item.evidence?.length || item.slides?.length ? <div className={styles.details}>
          <div className={styles.postCopy}>
            {item.caption ? <><h3>Caption</h3><p className={styles.caption}>{item.caption}</p></> : null}
            {item.evidence?.length ? <><h3>Sources</h3><ul className={styles.sources}>
              {item.evidence.filter(source => safeLink(source.url, false, true)).map(source => <li key={source.url}>
                <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
              </li>)}
            </ul></> : null}
          </div>
          <div className={styles.artwork}>
            <h3>Carousel slides</h3>
            {item.slides?.length ? <div className={styles.slides}>{item.slides.filter(slide => safeLink(slide.imageUrl, fixture)).map(slide =>
              <a key={slide.position} href={slide.imageUrl} target="_blank" rel="noreferrer" aria-label={`Open slide ${slide.position + 1}: ${slide.headline}`}>
                <img src={slide.imageUrl} alt={slide.headline} width="1080" height="1350" referrerPolicy="no-referrer"/>
                <span>Slide {slide.position + 1}</span>
              </a>
            )}</div> : <p className={styles.empty}><ImageIcon size={20} aria-hidden="true"/>No completed slides yet</p>}
          </div>
        </div> : null}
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

function nextLocalWeek() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date());
  const read = (part: "year" | "month" | "day") => Number(parts.find(entry => entry.type === part)?.value);
  const localDate = new Date(Date.UTC(read("year"), read("month") - 1, read("day")));
  localDate.setUTCDate(localDate.getUTCDate() + ((8 - localDate.getUTCDay()) % 7 || 7));
  return { zone, week: localDate.toISOString().slice(0, 10) };
}
