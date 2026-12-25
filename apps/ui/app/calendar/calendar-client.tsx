"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Facebook,
  FileImage,
  Grid2X2,
  Instagram,
  Linkedin,
  List,
  MoreHorizontal,
  Pencil,
  PlaySquare,
  Plus,
  Save,
  Megaphone,
  Trash2,
  X,
} from "lucide-react";
import {
  calendarCanCancel,
  calendarCanSchedule,
  calendarPublishingActivity,
  calendarScheduledAt,
  dateKey,
  filterCalendarItems,
  itemsForDay,
  monthDays,
  normalizeCalendarView,
  rangeLabel,
  shiftAnchor,
  weekDays,
  type CalendarChannel,
  type CalendarItem,
  type CalendarView,
} from "../../lib/calendar";
import type { PublishCommandView } from "../../lib/api";
import { contentPreviewHref, contentStatusLabels } from "../../lib/content";
import { isImmediateCommand, publishingState } from "../../lib/publishing-state";

import { BestTimeChips } from "../value-first-panels";
import { browserPublishingZone, fromWallTime, initialPublishingZones, isFutureWallSlot, nextFutureWallSlot, normalizePublishingZone, publishingTimeError, publishingZones, readPublishingZone, writePublishingZone, zonedCalendarDate, zonedWallTime } from "../../lib/publishing-time";

const preferenceKey = "kairo:calendar-view";
const hourRows = Array.from({ length: 24 }, (_, index) => index);
const viewOptions: Array<{ value: CalendarView; label: string; Icon: typeof CalendarDays }> = [
  { value: "month", label: "Month", Icon: CalendarDays },
  { value: "week", label: "Week", Icon: Grid2X2 },
  { value: "list", label: "List", Icon: List },
];

type DrawerState = { itemId?: string; date: string; time: string; open: boolean };

export function CalendarClient({ initialItems, brandId, initialNow }: { initialItems: CalendarItem[]; brandId?: string; initialNow: string }) {
  const router = useRouter();
  const writing = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState(initialItems);
  const [view, setView] = useState<CalendarView>("week");
  const [anchor, setAnchor] = useState(() => zonedCalendarDate(initialNow, "UTC"));
  const [zone, setZone] = useState("UTC");
  const [zoneSource, setZoneSource] = useState<"loading" | "browser" | "selected">("loading");
  const [today, setToday] = useState(() => zonedCalendarDate(initialNow, "UTC"));
  // Server and browser ICU lists differ, so start from a deterministic
  // starter list (selector stays enabled) and expand to the browser
  // catalog after hydration.
  const zones = useMemo(() => zoneSource === "loading" ? initialPublishingZones : publishingZones(zone), [zone, zoneSource]);
  const zonePicked = useRef(false);
  const timeControlsReady = zoneSource !== "loading" && !pending;
  const [channel, setChannel] = useState<CalendarChannel>("all");
  const [campaign, setCampaign] = useState("all");
  const [drawer, setDrawer] = useState<DrawerState>({ date: "", time: "10:00", open: false });
  const [notice, setNotice] = useState("");
  const visible = useMemo(() => filterCalendarItems(items, channel, campaign), [campaign, channel, items]);
  const campaigns = useMemo(() => Array.from(new Map(items.map((item) => [item.campaignId, item.campaignName])).entries()), [items]);
  const selected = drawer.itemId ? items.find((item) => item.id === drawer.itemId) : undefined;
  const unscheduled = visible.filter((item) => !item.scheduledAt && !calendarPublishingActivity(item));
  const publishingActivity = visible.filter(calendarPublishingActivity);

  useEffect(() => {
    try { setView(normalizeCalendarView(window.localStorage.getItem(preferenceKey))); } catch { /* storage disabled */ }
    if (zonePicked.current) return; // user already chose before hydration finished
    const preference = readPublishingZone(brandId);
    const date = zonedCalendarDate(new Date(), preference.zone);
    setZone(preference.zone);
    setZoneSource(preference.selected ? "selected" : "browser");
    setAnchor(date);
    setToday(date);
    setDrawer({ date: "", time: "10:00", open: false });
  }, [brandId]);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(zonedCalendarDate(new Date(), zone)), 30_000);
    return () => window.clearInterval(timer);
  }, [zone]);
  useEffect(() => setItems(initialItems), [initialItems]);

  function chooseView(next: CalendarView) {
    setView(next);
    try { window.localStorage.setItem(preferenceKey, next); } catch { /* storage disabled */ }
  }

  function chooseZone(value: string) {
    if (writing.current) return;
    zonePicked.current = true;
    const picked = normalizePublishingZone(value);
    const next = picked ?? browserPublishingZone();
    writePublishingZone(brandId, picked);
    setZone(next);
    setZoneSource(picked ? "selected" : "browser");
    const date = zonedCalendarDate(new Date(), next);
    setToday(date);
    if (dateKey(anchor) === dateKey(today)) setAnchor(date);
    setDrawer(current => ({ ...current, open: false }));
    setError("");
  }

  function goToday() {
    const date = zonedCalendarDate(new Date(), zone);
    setAnchor(date);
    setToday(date);
  }

  function openItem(item: CalendarItem) {
    if (zoneSource === "loading" || writing.current) return;
    setError("");
    const local = item.scheduledAt ? zonedWallTime(item.scheduledAt, zone) : undefined;
    const fallback = nextFutureWallSlot(zone);
    setDrawer({ itemId: item.id, date: local?.slice(0, 10) ?? fallback.date, time: local?.slice(11) ?? fallback.time, open: true });
    setNotice("");
  }

  function openSlot(date?: Date, time?: string) {
    if (!timeControlsReady || writing.current) return;
    setError("");
    // Never open the dialog on a past slot (e.g. "Schedule content" at
    // 10:00 after 10:00, or a past day): move to the next future slot.
    const requested = date ? { date: dateKey(date), time: time ?? "10:00" } : undefined;
    const slot = requested && isFutureWallSlot(requested.date, requested.time, zone)
      ? requested : nextFutureWallSlot(zone);
    setDrawer({ date: slot.date, time: slot.time, open: true });
    setNotice(requested && slot !== requested ? "That time has passed, so Kairo picked the next future slot. You can change it." : "");
  }

  async function mutateSchedule(item: CalendarItem, action: "schedule" | "reschedule" | "cancel", scheduledFor?: string) {
    if (!brandId || writing.current) return;
    writing.current = true;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const currentCommand = item.publishCommand;
      const response = await fetch("/api/calendar/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "schedule"
          ? { brandId, action, campaignId: item.campaignId, assetId: item.id, expectedVersion: item.currentVersion, scheduledFor }
          : { brandId, action, commandId: currentCommand?.id, expectedStatus: currentCommand?.status, expectedScheduledFor: currentCommand?.scheduledFor, scheduledFor }),
      });
      const result = await response.json().catch(() => null) as { command?: PublishCommandView; error?: string; message?: string } | null;
      const command = result?.command;
      if (!response.ok || !command?.id || command.assetId !== item.id || command.versionId !== item.versionId || command.status !== (action === "cancel" ? "cancelled" : "scheduled")) {
        throw new Error(result?.error ?? "Kairo could not confirm the schedule. Refresh Calendar before trying again.");
      }
      const status = publishingState(command)!;
      setItems(current => current.map(value => value.id === item.id && value.versionId === command.versionId ? {
        ...value, publishCommand: command, scheduledAt: calendarScheduledAt(command),
        status, statusLabel: contentStatusLabels[status],
      } : value));
      if (action !== "cancel") setAnchor(zonedCalendarDate(command.scheduledFor, zone));
      setDrawer(current => ({ ...current, open: false }));
      setNotice(result?.message ?? "Calendar updated.");
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The schedule was not saved.");
    } finally {
      writing.current = false;
      setPending(false);
    }
  }

  function saveSchedule() {
    if (zoneSource === "loading" || !selected || !calendarCanSchedule(selected)) return;
    const result = fromWallTime(`${drawer.date}T${drawer.time}`, zone);
    const problem = publishingTimeError(result);
    if (problem || result.status !== "ok") {
      setError(problem ?? "Choose a future date and time.");
      return;
    }
    void mutateSchedule(selected, selected.publishCommand ? "reschedule" : "schedule", result.iso);
  }

  function unscheduleItem() {
    if (selected && calendarCanCancel(selected)) void mutateSchedule(selected, "cancel");
  }

  function dropOn(date: Date, time = "10:00", itemId?: string) {
    if (!timeControlsReady || writing.current || !itemId) return;
    const item = items.find(value => value.id === itemId);
    if (!calendarCanSchedule(item)) return;
    const slot = isFutureWallSlot(dateKey(date), time, zone) ? { date: dateKey(date), time } : nextFutureWallSlot(zone);
    setNotice(slot.date === dateKey(date) && slot.time === time ? "" : "That time has passed, so Kairo picked the next future slot. You can change it.");
    setError("");
    setDrawer({ itemId, date: slot.date, time: slot.time, open: true });
  }

  return <>
    <header className="calendar-page-header">
      <div><h1>Calendar</h1><p>Schedule approved content to a connected account</p></div>
      <button className="calendar-primary" type="button" disabled={zoneSource === "loading" || pending || !brandId} onClick={() => openSlot()}><Plus aria-hidden="true"/>Schedule content</button>
    </header>

    <section className="calendar-toolbar" aria-label="Calendar controls">
      <div className="calendar-date-controls">
        {view === "list" ? <strong>All scheduled dates</strong> : <>
          <button type="button" aria-label="Previous period" onClick={() => setAnchor((current) => shiftAnchor(current, view, -1))}><ChevronLeft aria-hidden="true"/></button>
          <button type="button" aria-label="Next period" onClick={() => setAnchor((current) => shiftAnchor(current, view, 1))}><ChevronRight aria-hidden="true"/></button>
          <button className="calendar-today" type="button" onClick={goToday}>Today</button>
          <strong>{rangeLabel(anchor, view)}</strong>
        </>}
      </div>
      <div className="calendar-view-tabs" role="group" aria-label="Calendar view">{viewOptions.map(({ value, label, Icon }) => <button key={value} type="button" aria-pressed={view === value} onClick={() => chooseView(value)}><Icon aria-hidden="true"/>{label}</button>)}</div>
      <div className="calendar-filters">
        <div className="calendar-channel-filter" role="group" aria-label="Channel filter">
          <button type="button" aria-pressed={channel === "Instagram"} onClick={() => setChannel(channel === "Instagram" ? "all" : "Instagram")} title="Instagram"><Instagram aria-hidden="true"/></button>
          <button type="button" aria-pressed={channel === "LinkedIn"} onClick={() => setChannel(channel === "LinkedIn" ? "all" : "LinkedIn")} title="LinkedIn"><Linkedin aria-hidden="true"/></button>
          <button type="button" aria-pressed={channel === "Facebook"} onClick={() => setChannel(channel === "Facebook" ? "all" : "Facebook")} title="Facebook"><Facebook aria-hidden="true"/></button>
          <button type="button" aria-pressed={channel === "all"} onClick={() => setChannel("all")}>All</button>
        </div>
        <label className="calendar-select"><span className="sr-only">Publishing time zone</span><select aria-label="Publishing time zone" value={zoneSource === "selected" ? zone : ""} disabled={pending} onChange={event => chooseZone(event.target.value)}><option value="">{zoneSource === "loading" ? "Browser time zone" : `Browser time zone (${zone})`}</option>{zones.map(value => <option key={value} value={value}>{value}</option>)}</select><ChevronDown aria-hidden="true"/></label>
        <label className="calendar-select"><span className="sr-only">Campaign</span><select value={campaign} onChange={(event) => setCampaign(event.target.value)}><option value="all">All campaigns</option>{campaigns.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><ChevronDown aria-hidden="true"/></label>
      </div>
    </section>

    {notice ? <div className="calendar-notice" role="status">{notice}</div> : null}

    <section id="calendar-board" className="calendar-layout">
      <div className="calendar-surface">
        {view === "week" ? <WeekView ready={timeControlsReady} anchor={anchor} today={today} zone={zone} items={visible} onOpen={openItem} onOpenSlot={openSlot} onDrop={dropOn}/> : null}
        {view === "month" ? <MonthView ready={timeControlsReady} anchor={anchor} today={today} zone={zone} items={visible} onOpen={openItem} onOpenSlot={openSlot} onDrop={dropOn}/> : null}
        {view === "list" ? <ListView ready={timeControlsReady} zone={zone} items={visible} onOpen={openItem}/> : null}
      </div>
      <aside className="calendar-unscheduled">
        <header><div><h2>Unscheduled</h2><p>Open a draft to check approval and destination.</p></div><span>{unscheduled.length}</span></header>
        <div>{unscheduled.length ? unscheduled.map((item) => <button key={item.id} type="button" disabled={!timeControlsReady} draggable={timeControlsReady && calendarCanSchedule(item)} onDragStart={(event) => event.dataTransfer.setData("text/calendar-item", item.id)} onClick={() => openItem(item)}><img src={item.image} alt=""/><span><small><ChannelIcon item={item}/>{item.channel}</small><strong>{item.title}</strong><em>{item.formatLabel} · {item.statusLabel}</em><MediaLabel item={item}/></span><MoreHorizontal aria-hidden="true"/></button>) : <p className="calendar-empty-rail">No unscheduled content for these filters.</p>}</div>
        <Link href={brandId ? `/content?brand=${encodeURIComponent(brandId)}` : "/content"}>View all drafts <ChevronRight aria-hidden="true"/></Link>
        {publishingActivity.length ? <section className="calendar-publishing-activity" aria-label="Publishing activity">
          <h2>Publishing activity</h2>
          {publishingActivity.map(item => <button key={item.id} type="button" disabled={!timeControlsReady} onClick={() => openItem(item)}>
            <img src={item.image} alt=""/><span><strong>{item.title}</strong><em>{item.statusLabel}</em><MediaLabel item={item}/></span>
          </button>)}
        </section> : null}
      </aside>
    </section>

    {drawer.open ? <CalendarDrawer zone={zone} item={selected} drawer={drawer} brandId={brandId} error={error} pending={pending} onChange={setDrawer} onClose={() => { if (!writing.current) setDrawer((current) => ({ ...current, open: false })); }} onSave={saveSchedule} onUnschedule={unscheduleItem} onChooseDraft={(id) => { setError(""); setDrawer((current) => ({ ...current, itemId: id })); }} drafts={items.filter((item) => !item.scheduledAt && !calendarPublishingActivity(item) && calendarCanSchedule(item))}/> : null}
  </>;
}

/** Compact media provenance label (QA dbeeafe Slice B visual):
 *  visible in week/month/list/drawer at desktop AND mobile — never
 *  display:none, never ballooning the card. Long attribution
 *  truncates with ellipsis; full label rides title + aria. Renders
 *  whatever mediaLabel carries (Your photo / Sample imagery · … /
 *  AI image) generically. OLD PATH DISABLED: label folded into the
 *  format/status <em> (hidden on mobile week, absent month/list/
 *  drawer, long attribution ballooned the week block). */
function MediaLabel({ item }: { item: CalendarItem }) {
  if (!item.mediaLabel) return null;
  return <span className="media-source-label" data-media-source={item.mediaSource}
    title={item.mediaLabel}>{item.mediaLabel}</span>;
}

function WeekView({ ready, anchor, today, zone, items, onOpen, onOpenSlot, onDrop }: { ready: boolean; anchor: Date; today: Date; zone: string; items: CalendarItem[]; onOpen: (item: CalendarItem) => void; onOpenSlot: (date: Date, time?: string) => void; onDrop: (date: Date, time: string, itemId?: string) => void }) {
  const days = weekDays(anchor);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 8 * 64; }, []);
  return <div className="calendar-week" data-testid="calendar-week-view">
    <div className="calendar-week-header"><span/><>{days.map((day) => <strong key={dateKey(day)} className={dateKey(day) === dateKey(today) ? "today" : ""}><small>{new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(day)}</small>{day.getUTCDate()}</strong>)}</></div>
    <div className="calendar-week-body" ref={scroll}>
      <div className="calendar-time-axis">{hourRows.map((hour) => <time key={hour}>{formatHour(hour)}</time>)}</div>
      {days.map((day) => <div className="calendar-day-column" key={dateKey(day)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
        event.preventDefault();
        // Locate the visible hour under the pointer, even if a scheduled card
        // overlays it or the scrolling grid has moved since drag start.
        const slot = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-calendar-hour]")).find(button => {
          const rect = button.getBoundingClientRect();
          return event.clientY >= rect.top && event.clientY < rect.bottom;
        });
        if (slot?.dataset.calendarHour) onDrop(day, slot.dataset.calendarHour, event.dataTransfer.getData("text/calendar-item"));
      }}>
        {hourRows.map((hour) => {
          const time = `${String(hour).padStart(2, "0")}:00`;
          const past = !isFutureWallSlot(dateKey(day), time, zone);
          return <button key={hour} type="button" data-calendar-hour={time} disabled={!ready || past} aria-label={past ? `${formatHour(hour)} on ${dateKey(day)} has passed` : `Schedule at ${formatHour(hour)} on ${dateKey(day)}`} onClick={() => onOpenSlot(day, time)}/>;
        })}
        {itemsForDay(items, day, zone).map((item) => <CalendarBlock key={item.id} ready={ready} zone={zone} item={item} onOpen={onOpen}/>) }
      </div>)}
    </div>
  </div>;
}

function MonthView({ ready, anchor, today, zone, items, onOpen, onOpenSlot, onDrop }: { ready: boolean; anchor: Date; today: Date; zone: string; items: CalendarItem[]; onOpen: (item: CalendarItem) => void; onOpenSlot: (date: Date) => void; onDrop: (date: Date, time: string, itemId?: string) => void }) {
  const days = monthDays(anchor);
  return <div className="calendar-month" data-testid="calendar-month-view">
    <div className="calendar-month-labels">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => <span key={label}>{label}</span>)}</div>
    <div className="calendar-month-grid">{days.map((day) => {
      const dayItems = itemsForDay(items, day, zone);
      return <article key={dateKey(day)} className={`${day.getUTCMonth() === anchor.getUTCMonth() ? "" : "outside"} ${dateKey(day) === dateKey(today) ? "today" : ""}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => onDrop(day, "10:00", event.dataTransfer.getData("text/calendar-item"))}>
        <button className="calendar-month-day" type="button" disabled={!ready || dateKey(day) < dateKey(today)} aria-label={dateKey(day) < dateKey(today) ? `${dateKey(day)} has passed` : `Schedule on ${dateKey(day)}`} onClick={() => onOpenSlot(day)}>{day.getUTCDate()}</button>
        <div>{dayItems.slice(0, 3).map((item) => <button key={item.id} type="button" disabled={!ready} draggable={ready && calendarCanSchedule(item)} onDragStart={(event) => event.dataTransfer.setData("text/calendar-item", item.id)} onClick={() => onOpen(item)}><i className={`channel-dot ${item.channel.toLowerCase()}`}/><span className="calendar-month-time">{item.scheduledAt ? zonedWallTime(item.scheduledAt, zone).slice(11) : ""}</span><span className="calendar-month-title">{item.title} · {item.statusLabel}</span><MediaLabel item={item}/></button>)}</div>
        {dayItems.length > 3 ? <small>+{dayItems.length - 3} more</small> : null}
      </article>;
    })}</div>
  </div>;
}

function ListView({ ready, items, zone, onOpen }: { ready: boolean; zone: string; items: CalendarItem[]; onOpen: (item: CalendarItem) => void }) {
  const scheduled = items.filter((item) => item.scheduledAt).sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
  return <div className="calendar-list" data-testid="calendar-list-view"><div className="calendar-list-head"><span>Content</span><span>Channel</span><span>Campaign</span><span>Scheduled ({zone})</span><span>Action</span></div>{scheduled.map((item) => <article key={item.id}><div><img src={item.image} alt=""/><span><strong>{item.title}</strong><small><FormatIcon item={item}/>{item.formatLabel} · {item.statusLabel}</small><MediaLabel item={item}/></span></div><span><ChannelIcon item={item}/>{item.channel}</span><span>{item.campaignName}</span><time dateTime={item.scheduledAt ?? undefined}><strong>{formatLongDate(item.scheduledAt!, zone)}</strong><small>{formatTime(item.scheduledAt!, zone)}</small></time><button type="button" disabled={!ready} onClick={() => onOpen(item)}>Open</button></article>)}</div>;
}

function CalendarBlock({ ready, item, zone, onOpen }: { ready: boolean; item: CalendarItem; zone: string; onOpen: (item: CalendarItem) => void }) {
  const wall = zonedWallTime(item.scheduledAt!, zone);
  const top = Number(wall.slice(11, 13)) * 64 + Math.round(Number(wall.slice(14)) / 60 * 64) + 7;
  return <button className={`calendar-block channel-${item.channel.toLowerCase()}`} style={{ top }} type="button" disabled={!ready} draggable={ready && calendarCanSchedule(item)} onDragStart={(event) => event.dataTransfer.setData("text/calendar-item", item.id)} onClick={() => onOpen(item)}><img src={item.image} alt=""/><span><small><ChannelIcon item={item}/>{formatTime(item.scheduledAt!, zone)}</small><strong>{item.title}</strong><em>{item.formatLabel} · {item.statusLabel}</em><MediaLabel item={item}/></span></button>;
}

function CalendarDrawer({ item, zone, drawer, brandId, error, pending, onChange, onClose, onSave, onUnschedule, onChooseDraft, drafts }: { item?: CalendarItem; zone: string; drawer: DrawerState; brandId?: string; error: string; pending: boolean; onChange: (value: DrawerState) => void; onClose: () => void; onSave: () => void; onUnschedule: () => void; onChooseDraft: (id: string) => void; drafts: CalendarItem[] }) {
  const dialog = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <div className="calendar-drawer-layer" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
    <aside ref={dialog} className="calendar-drawer" role="dialog" aria-modal="true" aria-labelledby="calendar-drawer-title" tabIndex={-1} onKeyDown={event => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
      if (event.key !== "Tab" || !dialog.current) return;
      const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]"))
        .filter(element => element.tabIndex >= 0 && element.getClientRects().length);
      const first = focusable[0];
      const last = focusable.at(-1);
      const active = document.activeElement;
      if (!first || !last || active === dialog.current || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }}>
      <header><div><small>{item ? "CONTENT QUICK PREVIEW" : "SCHEDULE CONTENT"}</small><h2 id="calendar-drawer-title">{item?.title ?? "Choose content to schedule"}</h2></div><button ref={closeButton} type="button" onClick={onClose} aria-label="Close" disabled={pending}><X aria-hidden="true"/></button></header>
      {item ? <>
        <div className="calendar-drawer-media"><img src={item.image} alt={item.title}/><div className="calendar-drawer-media-labels"><span><FormatIcon item={item}/>{item.formatLabel}</span><MediaLabel item={item}/></div></div>
        <div className="calendar-drawer-meta"><span><ChannelIcon item={item}/><strong>{item.channel}</strong></span><span><Megaphone aria-hidden="true"/><strong>{item.campaignName}</strong></span></div>
        <section><h3>Publishing status</h3><p>{item.statusLabel}</p>
          {item.publishCommand && !item.scheduledAt && !isImmediateCommand(item.publishCommand) && Number.isFinite(Date.parse(item.publishCommand.scheduledFor)) ?
            <p>Original scheduled time: {formatLongDate(item.publishCommand.scheduledFor, zone)} at {formatTime(item.publishCommand.scheduledFor, zone)} ({zone})</p> : null}
        </section>
        <section><h3>Caption</h3><p>{item.caption}</p></section>
      </> : <section className="calendar-draft-picker"><h3>Approved, unscheduled content</h3>{drafts.length ? drafts.map((draft) => <button type="button" key={draft.id} onClick={() => { closeButton.current?.focus(); onChooseDraft(draft.id); }}><img src={draft.image} alt=""/><span><strong>{draft.title}</strong><small>{draft.channel} · {draft.formatLabel}</small><MediaLabel item={draft}/></span><ChevronRight aria-hidden="true"/></button>) : <p>No approved unscheduled content yet. Approve a draft in Content first — unapproved drafts cannot be scheduled.</p>}</section>}
      {!item || calendarCanSchedule(item) ? <BestTimeChips onPick={(time)=>onChange({...drawer,time})}/> : null}<section className="calendar-schedule-fields"><h3>{item?.scheduledAt ? "Reschedule" : "Schedule"} ({zone})</h3><div><label>Date<input type="date" min={zonedWallTime(new Date(), zone).slice(0, 10)} value={drawer.date} disabled={pending || (!!item && !calendarCanSchedule(item))} onChange={(event) => onChange({ ...drawer, date: event.target.value })}/></label><label>Time<input type="time" value={drawer.time} disabled={pending || (!!item && !calendarCanSchedule(item))} onChange={(event) => onChange({ ...drawer, time: event.target.value })}/></label></div></section>
      {item?.publishDestination ? <p>Approved destination: {item.publishDestination}</p> : null}
      {item && !calendarCanSchedule(item) ? <p>{item.scheduleIssue ?? "This publishing request can no longer be moved."}</p> : null}
      {error ? <p className="calendar-drawer-notice" role="alert">{error}</p> : null}
      <footer>{calendarCanCancel(item) ? <button className="calendar-danger" type="button" disabled={pending} onClick={onUnschedule}><Trash2 aria-hidden="true"/>Unschedule</button> : <span/>}<div>{item ? <><Link href={`${contentPreviewHref(item, brandId)}#caption-editor`}><Pencil aria-hidden="true"/>Edit</Link><Link href={contentPreviewHref(item, brandId)}>Open full preview</Link></> : null}<button className="calendar-save" type="button" onClick={onSave} disabled={pending || !brandId || !calendarCanSchedule(item)}><Save aria-hidden="true"/>{pending ? "Updating schedule…" : "Save schedule"}</button></div></footer>
    </aside>
  </div>;
}

function ChannelIcon({ item }: { item: CalendarItem }) {
  const Icon = item.channel === "LinkedIn" ? Linkedin : item.channel === "Facebook" ? Facebook : Instagram;
  return <Icon aria-hidden="true"/>;
}

function FormatIcon({ item }: { item: CalendarItem }) {
  const Icon = item.format === "carousel" ? Grid2X2 : item.format === "reel" ? PlaySquare : FileImage;
  return <Icon aria-hidden="true"/>;
}

function formatHour(hour: number) { return new Intl.DateTimeFormat("en", { hour: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1, hour))); }
function formatTime(value: string, zone: string) { return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", timeZone: zone, timeZoneName: "shortOffset" }).format(new Date(value)); }
function formatLongDate(value: string, zone: string) { return new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: zone }).format(new Date(value)); }
