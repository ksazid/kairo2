"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, Ref } from "react";
import { EMPTY_REEL_PLAN, normalizeReelPlan, reelPlanIssues, type ReelPlan } from "@kairo/domain/reel-plan";
import { ReelPlanPanel } from "./reel-plan-panel";

type Format = "image" | "carousel" | "reel";
type Draft = { title: string; caption: string; intent: string; audience: string; cta: string; format: Format };
type Source = { campaignId: string; campaignName: string; claimId: string; text: string; links: { title: string; url: string }[] };
const sourceKey = (source: Source) => JSON.stringify([source.campaignId, source.claimId]);
const blank: Draft = { title: "", caption: "", intent: "", audience: "", cta: "", format: "image" };

export function ManualDraftComposer({ brandId, initial = {}, label = "Write a draft without AI", requireSource = false, openerRef, initialOpen = false }: { brandId: string; initial?: Partial<Draft>; label?: string; requireSource?: boolean; openerRef?: Ref<HTMLButtonElement>; initialOpen?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(initialOpen);
  const [draft, setDraft] = useState({ ...blank, ...initial });
  const [reelPlan, setReelPlan] = useState<ReelPlan>(EMPTY_REEL_PLAN);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [sourceState, setSourceState] = useState<"loading" | "ready" | "error">("loading");
  const [sourceAttempt, setSourceAttempt] = useState(0);
  const [selection, setSelection] = useState("");
  const source = sourceState === "ready" ? sources.find(item => sourceKey(item) === selection) : undefined;
  // Unsaved-work protection for every editable field, not just the caption:
  // persist text fields on this device, restore them, and warn on leave.
  // Artwork files cannot be restored by browsers, so say so when chosen.
  const draftKey = `kairo:manual-draft:${brandId}:${label}`;
  const [restored, setRestored] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify({ ...blank, ...initial }) || Boolean(selection) || JSON.stringify(reelPlan) !== JSON.stringify(EMPTY_REEL_PLAN);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(draftKey);
      if (saved) { const parsed = JSON.parse(saved) as { draft?: Draft; selection?: string; reelPlan?: ReelPlan };
        if (parsed.draft && (parsed.draft.title || parsed.draft.caption)) { setDraft({ ...blank, ...parsed.draft }); setSelection(parsed.selection ?? ""); if (parsed.reelPlan) setReelPlan(normalizeReelPlan(parsed.reelPlan)); setRestored(true); } }
    } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => {
    try { if (dirty) window.localStorage.setItem(draftKey, JSON.stringify({ draft, selection, reelPlan })); else window.localStorage.removeItem(draftKey); } catch { /* ignore */ }
  }, [draft, selection, reelPlan, dirty, draftKey]);
  useEffect(() => {
    if (!dirty && !files.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, files.length]);
  useEffect(() => {
    if (!open || draft.format !== "carousel") return;
    const controller = new AbortController();
    setSourceState("loading");
    fetch(`/api/content/manual-draft?brandId=${encodeURIComponent(brandId)}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const body: { sources: Source[] } = await response.json();
        if (!controller.signal.aborted) {
          setSources(body.sources);
          setSelection(value => body.sources.some(item => sourceKey(item) === value) ? value : "");
          setSourceState("ready");
        }
      }).catch(() => { if (!controller.signal.aborted) setSourceState("error"); });
    return () => controller.abort();
  }, [open, draft.format, brandId, sourceAttempt]);
  const pending = useRef(false);
  const uploaded = useRef(new Map<File, string>());
  const request = useRef<{ key: string; signature: string } | null>(null);
  const text = (key: keyof Omit<Draft, "format">, value: string) => setDraft(previous => ({ ...previous, [key]: value }));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || (draft.format === "carousel" && (sourceState === "loading" || (requireSource && !source)))) return;
    if (!draft.title.trim() || !draft.caption.trim()) { setError("Enter a title and caption."); return; }
    if (draft.format === "carousel" && source && draft.caption.trim().length > 2200) {
      setError("Enter an Instagram caption of up to 2,200 characters."); return;
    }
    const evidence = draft.format === "carousel" && source ? { sourceCampaignId: source.campaignId, claimId: source.claimId } : {};
    if (draft.format === "reel") {
      const blocker = reelPlanIssues(reelPlan).find((issue) => issue.severity === "blocker");
      if (blocker) { setError(blocker.message); return; }
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const mediaAssetIds: string[] = [];
      for (const [index, file] of files.entries()) {
        setProgress(`Uploading artwork ${index + 1} of ${files.length}…`);
        let mediaId = uploaded.current.get(file);
        if (!mediaId) {
          mediaId = await upload(brandId, file);
          uploaded.current.set(file, mediaId);
        }
        mediaAssetIds.push(mediaId);
      }
      const signature = JSON.stringify([brandId, draft, mediaAssetIds, evidence, draft.format === "reel" ? reelPlan : null]);
      if (request.current && request.current.signature !== signature) {
        throw new Error("The earlier save was not confirmed. Restore those details and retry to avoid creating a second draft.");
      }
      request.current ??= { key: crypto.randomUUID(), signature };
      setProgress("Saving your draft without AI…");
      const response = await fetch("/api/content/manual-draft", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...draft, caption: draft.format === "reel" && JSON.stringify(reelPlan) !== JSON.stringify(EMPTY_REEL_PLAN) ? JSON.stringify({ caption: draft.caption.trim(), reelPlan: normalizeReelPlan(reelPlan) }) : draft.caption, ...evidence, brandId, mediaAssetIds, requestId: request.current.key }),
      });
      const body = await response.json().catch(() => null) as { destination?: string; error?: string } | null;
      if (!response.ok || !body?.destination?.startsWith("/content/")) {
        if (response.status < 500 && response.status !== 409) request.current = null;
        throw new Error(body?.error || "The save could not be confirmed. Retry to check the same draft.");
      }
      try { window.localStorage.removeItem(draftKey); } catch { /* ignore */ }
      window.location.assign(body.destination);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The draft could not be saved.");
      setProgress("");
      setBusy(false);
      pending.current = false;
    }
  }

  return <section className="manual-draft-composer" aria-label={label}>
    <button ref={openerRef} className={openerRef ? "editorial-toggle review-focus-target" : "editorial-toggle"} type="button" aria-expanded={open} aria-controls={id} disabled={busy} onClick={() => {
      if (!open && !draft.title && !draft.caption) setDraft({ ...blank, ...initial });
      setOpen(!open);
    }}>{open ? "Hide draft form" : label}</button>
    {open ? <form id={id} onSubmit={save} className="editorial-brief">
      <p>Save your own caption and artwork. Nothing is scheduled or published.</p>
      {dirty ? <p role="status">Unsaved changes — kept on this device{restored ? " (restored from your last visit)" : ""}. Save draft to keep them{files.length ? "; chosen artwork files must be re-chosen after a refresh" : ""}.</p> : null}
      <fieldset disabled={busy || Boolean(error && request.current)}>
        <legend>Draft details</legend>
        <label>Draft title<input required maxLength={240} value={draft.title} onChange={event => text("title", event.target.value)}/></label>
        <div><label htmlFor={`${id}-caption`}>Caption</label><textarea id={`${id}-caption`} required rows={5} maxLength={20_000} value={draft.caption} onChange={event => text("caption", event.target.value)}/></div>
        <div><label htmlFor={`${id}-format`}>Format</label><select id={`${id}-format`} disabled={requireSource} value={draft.format} onChange={event => { setFiles([]); setSelection(""); setDraft(previous => ({ ...previous, format: event.target.value as Format })); }}>
          <option value="image">Instagram image</option><option value="carousel">Instagram carousel</option><option value="reel">Instagram Reel</option>
        </select></div>
        {draft.format === "carousel" ? <fieldset>
          <legend>Carousel evidence</legend>
          <p>Choose an existing claim that supports your caption. {requireSource ? "Your original caption stays unchanged." : "Without one you can save the caption, but you won’t be able to start slides."}</p>
          {sourceState === "loading" ? <p role="status">Loading campaign evidence…</p> : null}
          {sourceState === "error" ? <><p role="alert">Kairo could not load campaign evidence.</p><button type="button" onClick={() => setSourceAttempt(value => value + 1)}>Retry evidence</button></> : null}
          {sourceState === "ready" && !sources.length ? <p>No current claims are available. Create a sourced campaign from a researched idea first.</p> : null}
          {sourceState === "ready" && sources.length ? <div><label htmlFor={`${id}-claim`}>Supporting claim</label><select id={`${id}-claim`} value={selection} onChange={event => setSelection(event.target.value)}>
            <option value="">{requireSource ? "Choose a claim" : "None (save caption only)"}</option>
            {sources.map(item => <option key={sourceKey(item)} value={sourceKey(item)}>{item.campaignName}: {item.text}</option>)}
          </select></div> : null}
          {sourceState === "ready" && source ? <><p>This draft will be added to {source.campaignName} and use its goal.</p>
            <ul>{source.links.map((link, index) => <li key={index}><a href={link.url} target="_blank" rel="noreferrer">{link.title || "Open source"}</a></li>)}</ul></> : null}
        </fieldset> : null}
        {!source ? <label>Editorial intent (optional)<textarea rows={2} maxLength={1000} value={draft.intent} onChange={event => text("intent", event.target.value)}/></label> : null}
        <label>Audience (optional)<input maxLength={500} value={draft.audience} onChange={event => text("audience", event.target.value)}/></label>
        <label>Call to action (optional)<input maxLength={500} value={draft.cta} onChange={event => text("cta", event.target.value)}/></label>
        <label>{draft.format === "reel" ? "Footage — finished MP4 (optional, you can attach later)" : "Artwork (optional)"}<input key={draft.format} type="file" multiple={draft.format === "carousel"} accept={draft.format === "reel" ? "video/mp4" : "image/jpeg,image/png,image/webp"} onChange={event => {
          const picked = Array.from(event.target.files ?? []);
          if (picked.length > 10) { event.target.value = ""; setFiles([]); setError("Choose up to 10 images."); return; }
          setFiles(picked); setError("");
        }}/></label>
        {files.length ? <p>{files.map(file => file.name).join(", ")}</p> : null}
        {draft.format === "reel" ? <ReelPlanPanel plan={reelPlan} onChange={setReelPlan} caption={draft.caption} disabled={busy} /> : null}
      </fieldset>
      <button type="submit" className="editorial-toggle" disabled={busy || (draft.format === "carousel" && (sourceState === "loading" || (requireSource && !source)))}>{busy ? "Saving…" : error && request.current ? "Check or retry the same save" : draft.format === "carousel" && !source && !requireSource ? "Save caption only" : "Save draft"}</button>
      {progress ? <p role="status">{progress}</p> : null}
      {error ? <p className="viral-error" role="alert">{error}</p> : null}
    </form> : null}
  </section>;
}

async function upload(brandId: string, file: File) {
  const headers = { "content-type": "application/json" };
  const started = await fetch("/api/content/media", { method: "POST", headers, body: JSON.stringify({
    action: "beginUpload", brandId, name: file.name, sizeBytes: file.size, mimeType: file.type,
  }) });
  const data = await started.json().catch(() => null) as { error?: string; mediaAssetId?: string; uploadUrl?: string; headers?: Record<string, string> } | null;
  if (!started.ok || !data?.uploadUrl || !data.mediaAssetId) throw new Error(data?.error ?? "Artwork upload could not start.");
  const put = await fetch(data.uploadUrl, { method: "PUT", headers: data.headers ?? { "content-type": file.type }, body: file });
  if (!put.ok) throw new Error("Artwork could not upload. Your caption is still here.");
  const completed = await fetch("/api/content/media", { method: "POST", headers, body: JSON.stringify({ action: "completeUpload", brandId, mediaAssetId: data.mediaAssetId }) });
  if (!completed.ok) throw new Error("Artwork could not be verified. Your caption is still here.");
  return data.mediaAssetId;
}
