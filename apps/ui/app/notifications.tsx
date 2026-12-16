"use client";

import Link from "next/link";
import type { PublishingActivityItem } from "../lib/publishing-activity";
import { Bell, Inbox, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function Notifications({ brandId }: { brandId?: string }) {
  const [open, setOpen] = useState(false);
  // Client-only toggle: disabled until hydration so an early click on the
  // server-rendered bell is not silently lost.
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => { setClientReady(true); }, []);
  const root = useRef<HTMLDivElement>(null);
  const [preferencesRevision,setPreferencesRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setPreferencesRevision(value => value + 1);
    window.addEventListener("kairo-alert-preferences-changed",refresh);
    return () => window.removeEventListener("kairo-alert-preferences-changed",refresh);
  },[]);
  const [updates, setUpdates] = useState<{ activity?: PublishingActivityItem[]; unavailable?: boolean }>();

  useEffect(() => {
    if (!open || !brandId) return;
    const controller = new AbortController();
    setUpdates(undefined);
    void fetch(`/api/publishing/activity?brand=${encodeURIComponent(brandId)}`, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Publishing updates unavailable");
        const result = await response.json() as { activity: PublishingActivityItem[] };
        if (!controller.signal.aborted) setUpdates(result);
      })
      .catch(() => { if (!controller.signal.aborted) setUpdates({ unavailable: true }); });
    return () => controller.abort();
  }, [open, brandId, preferencesRevision]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return <div className="notifications" ref={root}>
    <button className="bell" type="button" disabled={!clientReady} aria-label="Notifications" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setUpdates(undefined); setOpen(value => !value); }}>
      <Bell aria-hidden="true"/>
    </button>
    {open ? <section className="notifications-panel" role="dialog" aria-label="Notifications">
      <header><div><strong>Notifications</strong><small>Updates for this Brand</small></div><button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}><X aria-hidden="true"/></button></header>
      {brandId && !updates ? <p role="status">Loading publishing activity…</p>
        : updates?.unavailable ? <p role="status">Publishing updates are unavailable. Open Content to check a post.</p>
        : updates?.activity?.length ? updates.activity.map(item => <article key={item.key}>
          <div><strong><Link href={item.href} onClick={() => setOpen(false)}>{item.title}</Link></strong><p>{item.label}</p></div>
        </article>)
        : <article><Inbox aria-hidden="true"/><div><strong>No publishing updates</strong><p>{brandId ? "No current publishing requests for this Brand." : "Choose a Brand to view its publishing activity."}</p></div></article>}
    </section> : null}
  </div>;
}
