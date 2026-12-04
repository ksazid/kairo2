"use client";

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";

type Format = "image" | "carousel" | "reel";
type Draft = { title: string; caption: string; intent: string; audience: string; cta: string; format: Format };
const blank: Draft = { title: "", caption: "", intent: "", audience: "", cta: "", format: "image" };

export function ManualDraftComposer({ brandId, initial = {} }: { brandId: string; initial?: Partial<Draft> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(blank);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const pending = useRef(false);
  const uploaded = useRef(new Map<File, string>());
  const request = useRef<{ key: string; signature: string } | null>(null);
  const text = (key: keyof Omit<Draft, "format">, value: string) => setDraft(previous => ({ ...previous, [key]: value }));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (!draft.title.trim() || !draft.caption.trim()) { setError("Enter a title and caption."); return; }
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
      const signature = JSON.stringify([brandId, draft, mediaAssetIds]);
      if (request.current && request.current.signature !== signature) {
        throw new Error("The earlier save was not confirmed. Restore those details and retry to avoid creating a second draft.");
      }
      request.current ??= { key: crypto.randomUUID(), signature };
      setProgress("Saving your draft without AI…");
      const response = await fetch("/api/content/manual-draft", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...draft, brandId, mediaAssetIds, requestId: request.current.key }),
      });
      const body = await response.json().catch(() => null) as { destination?: string; error?: string } | null;
      if (!response.ok || !body?.destination?.startsWith("/content/")) {
        if (response.status < 500 && response.status !== 409) request.current = null;
        throw new Error(body?.error || "The save could not be confirmed. Retry to check the same draft.");
      }
      window.location.assign(body.destination);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The draft could not be saved.");
      setProgress("");
      setBusy(false);
      pending.current = false;
    }
  }

  return <section className="manual-draft-composer" aria-label="Write a draft without AI">
    <button className="editorial-toggle" type="button" aria-expanded={open} aria-controls={id} disabled={busy} onClick={() => {
      if (!open && !draft.title && !draft.caption) setDraft({ ...blank, ...initial });
      setOpen(!open);
    }}>{open ? "Hide draft form" : "Write a draft without AI"}</button>
    {open ? <form id={id} onSubmit={save} className="editorial-brief">
      <p>Save your own caption and artwork. Nothing is scheduled or published.</p>
      <fieldset disabled={busy || Boolean(error && request.current)}>
        <legend>Draft details</legend>
        <label>Draft title<input required maxLength={240} value={draft.title} onChange={event => text("title", event.target.value)}/></label>
        <div><label htmlFor={`${id}-caption`}>Caption</label><textarea id={`${id}-caption`} required rows={5} maxLength={20_000} value={draft.caption} onChange={event => text("caption", event.target.value)}/></div>
        <label>Format<select value={draft.format} onChange={event => { setFiles([]); setDraft(previous => ({ ...previous, format: event.target.value as Format })); }}>
          <option value="image">Instagram image</option><option value="carousel">Instagram carousel</option><option value="reel">Instagram Reel</option>
        </select></label>
        <label>Editorial intent (optional)<textarea rows={2} maxLength={1000} value={draft.intent} onChange={event => text("intent", event.target.value)}/></label>
        <label>Audience (optional)<input maxLength={500} value={draft.audience} onChange={event => text("audience", event.target.value)}/></label>
        <label>Call to action (optional)<input maxLength={500} value={draft.cta} onChange={event => text("cta", event.target.value)}/></label>
        <label>Artwork (optional)<input key={draft.format} type="file" multiple={draft.format === "carousel"} accept={draft.format === "reel" ? "video/mp4" : "image/jpeg,image/png,image/webp"} onChange={event => {
          const picked = Array.from(event.target.files ?? []);
          if (picked.length > 10) { event.target.value = ""; setFiles([]); setError("Choose up to 10 images."); return; }
          setFiles(picked); setError("");
        }}/></label>
        {files.length ? <p>{files.map(file => file.name).join(", ")}</p> : null}
      </fieldset>
      <button type="submit" className="editorial-toggle" disabled={busy}>{busy ? "Saving…" : error && request.current ? "Check or retry the same save" : "Save draft"}</button>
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
