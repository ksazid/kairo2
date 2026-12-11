"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageNumbers, parseListState, serializeListState, type ListUrlState, type PageWindow } from "../lib/list-state";

/**
 * URL-persisted list filters. Initial state comes from the server-rendered
 * query string so shared links open filtered; changes write back with the
 * History API (push for discrete choices, replace for typing) and
 * back/forward re-syncs through popstate. Unrelated params (brand) survive.
 */
export function useUrlListState(defaults: ListUrlState, initialSearch = "") {
  const [state, setState] = useState<ListUrlState>(() => parseListState(initialSearch, defaults));
  const defaultsRef = useRef(defaults);
  defaultsRef.current = defaults;
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const sync = () => setState(parseListState(window.location.search, defaultsRef.current));
    // If the server did not pass the query (client navigation), adopt the URL.
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const update = useCallback((patch: ListUrlState, mode: "push" | "replace" = "push") => {
    const next = { ...stateRef.current, ...patch };
    // No-op writes must not touch history: Next syncs native history writes
    // with the router, and a redundant write can race a refresh and restore
    // stale server props over fresher client state.
    if (Object.keys(next).every((key) => next[key] === stateRef.current[key])) return;
    stateRef.current = next;
    const url = `${window.location.pathname}${serializeListState(window.location.search, next, defaultsRef.current)}${window.location.hash}`;
    if (mode === "push") window.history.pushState(window.history.state, "", url);
    else window.history.replaceState(window.history.state, "", url);
    setState(next);
  }, []);

  return [state, update] as const;
}

/** Accessible pagination in the Ideas control standard (48px, 10px radius). */
export function Pagination<T>({ window: pageWindow, label, noun, onPage }: {
  window: PageWindow<T>;
  label: string;
  noun: string;
  onPage: (page: number) => void;
}) {
  const { page, pageCount, total, from, to } = pageWindow;
  if (total === 0) return <footer className="content-pagination"><span>0 {noun}</span></footer>;
  return <footer className="content-pagination">
    <span aria-live="polite">Showing {from}–{to} of {total} {noun}</span>
    {pageCount > 1 ? <nav aria-label={label}>
      <button type="button" disabled={page <= 1} aria-label="Previous page" onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden="true"/></button>
      {pageNumbers(page, pageCount).map((value, index) => value === "gap"
        ? <span key={`gap-${index}`} className="pagination-gap" aria-hidden="true">…</span>
        : <button key={value} type="button" className={value === page ? "active" : ""} aria-current={value === page ? "page" : undefined} aria-label={`Page ${value}`} onClick={() => onPage(value)}>{value}</button>)}
      <button type="button" disabled={page >= pageCount} aria-label="Next page" onClick={() => onPage(page + 1)}><ChevronRight aria-hidden="true"/></button>
    </nav> : null}
  </footer>;
}
