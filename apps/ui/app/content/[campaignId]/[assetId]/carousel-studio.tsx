"use client";

import { useEffect, useState } from "react";

type Slide = { id: string; headline: string; body: string; renderedUrl?: string; qualityFindings?: Array<{ message: string; severity: string }> };
type Review = { id: string; templateId?: string; assetVersion: number; renderVersionId: string; status: string; slides: Slide[]; qualitySummary: { errors: number; warnings: number; advisories: number } };
type Delivery = { slides: Array<{ publicUrl?: string }> };

export function CarouselStudio({ brandId, campaignId, assetId, onImages }: { brandId: string; campaignId: string; assetId: string; onImages?: (images: string[]) => void }) {
  const [review, setReview] = useState<Review | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { headline: string; body: string }>>({});
  const [newSlide, setNewSlide] = useState({ headline: "", body: "" });
  const [templateId, setTemplateId] = useState<"kairo-brand" | "kairo-editorial-v1">("kairo-brand");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadState, setLoadState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const scope = { brandId, campaignId, assetId };

  async function call(action?: string, fields: Record<string, unknown> = {}) {
    const response = await fetch(`/api/content/carousel${action ? "" : `?${new URLSearchParams(scope)}`}`, action ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...scope, action, ...fields }) } : { cache: "no-store" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "Carousel request failed.");
    return result;
  }
  function accept(next: Review) { setReview(next); setDrafts(Object.fromEntries(next.slides.map(slide => [slide.id, { headline: slide.headline, body: slide.body }]))); }
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/content/carousel?${new URLSearchParams({ brandId, campaignId, assetId })}`,
          { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;
        if (response.status === 404) { setLoadState("empty"); return; }
        if (!response.ok) throw new Error("Carousel request failed");
        const next = await response.json() as Review;
        if (controller.signal.aborted) return;
        accept(next);
        const urls = next.slides.map(slide => slide.renderedUrl ?? "");
        const complete = urls.length && urls.every(Boolean) ? urls : [];
        setImages(complete);
        onImages?.(complete);
        setLoadState("ready");
      } catch {
        if (!controller.signal.aborted) setLoadState("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [brandId, campaignId, assetId, loadAttempt, onImages]);
  async function run(action: string, fields: Record<string, unknown> = {}) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await call(action, fields);
      if (action === "delivery") { const urls = (result as Delivery).slides.map(slide => slide.publicUrl ?? ""); setImages(urls); onImages?.(urls); }
      else if (action === "render") { const fresh = await call(); accept(fresh); const delivery = await call("delivery", { projectId: fresh.id, versionId: fresh.renderVersionId }) as Delivery; const urls = delivery.slides.map(slide => slide.publicUrl ?? ""); setImages(urls); onImages?.(urls); }
      else if (action === "approve") { accept(await call()); setNotice("Rendered slides approved and locked. Run the content readiness review below."); }
      else {
        const previous = review;
        accept(result);
        if (action === "edit" && previous) {
          // A per-slide save must not overwrite edits to other slides.
          setDrafts(Object.fromEntries((result as Review).slides.map(slide => {
            const original = previous.slides.find(candidate => candidate.id === slide.id);
            const draft = drafts[slide.id];
            const preserve = slide.id !== fields.slideId && draft && original &&
              (draft.headline !== original.headline || draft.body !== original.body);
            return [slide.id, preserve ? draft : { headline: slide.headline, body: slide.body }];
          })));
        }
        if (action === "add-slide") setNewSlide({ headline: "", body: "" });
        setImages([]); onImages?.([]);
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Carousel request failed."); }
    finally { setBusy(false); }
  }
  const hasPendingEdits = review?.slides.some(slide => {
    const draft = drafts[slide.id];
    return draft && (draft.headline !== slide.headline || draft.body !== slide.body);
  }) ?? false;
  const hasNewSlide = Boolean(newSlide.headline.trim() || newSlide.body.trim());
  return <section className="content-review-findings" aria-label="Carousel Studio">
    <h2>Carousel Studio</h2>
    <p>Build and inspect every production slide before publishing. Slides render at 1080 × 1350.</p>
    {!review ? loadState === "loading" ? <p role="status">Loading Carousel Studio…</p>
      : loadState === "error" ? <><p role="alert">Kairo could not load Carousel Studio. The existing slides have not been changed.</p><button type="button" onClick={() => { setLoadState("loading"); setLoadAttempt(value => value + 1); }}>Reload Carousel Studio</button></>
       : loadState === "empty" ? <fieldset disabled={busy}>
        <legend>Carousel template</legend>
        <label style={{ display: "block" }}><input type="radio" name="carousel-template" checked={templateId === "kairo-brand"} onChange={() => setTemplateId("kairo-brand")} /> Classic (default)</label>
        <label style={{ display: "block" }}><input type="radio" name="carousel-template" checked={templateId === "kairo-editorial-v1"} onChange={() => setTemplateId("kairo-editorial-v1")} /> Editorial Cards</label>
        <p>Editorial Cards uses larger type and numbered layouts in your Brand colors. It is for text-led slides and applies when there is no prior slide set.</p>
        <button type="button" onClick={() => void run("bootstrap", templateId === "kairo-brand" ? {} : { templateId })}>Start carousel slides</button>
      </fieldset> : null
      : <>
      <p>Template: {review.templateId === "kairo-editorial-v1" ? "Editorial Cards" : "Classic"}</p>
      <p role="status">{review.status} · {review.slides.length} slides · {review.qualitySummary.errors} blocking errors</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 16 }}>
        {review.slides.map((slide, index) => <div key={slide.id} style={{ border: "1px solid #343a52", padding: 16, borderRadius: 12 }}>
          <h3>Slide {index + 1}</h3>
          {images[index] ? <img src={images[index]} alt={`Rendered slide ${index + 1}`} style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "contain" }}/> : null}
          {review.status !== "approved" ? <><label>Headline<input disabled={busy} aria-label={`Slide ${index + 1} headline`} value={drafts[slide.id]?.headline ?? slide.headline} onChange={event => setDrafts(current => ({ ...current, [slide.id]: { ...current[slide.id], headline: event.target.value, body: current[slide.id]?.body ?? slide.body } }))}/></label><label>Body<textarea disabled={busy} aria-label={`Slide ${index + 1} body`} value={drafts[slide.id]?.body ?? slide.body} onChange={event => setDrafts(current => ({ ...current, [slide.id]: { headline: current[slide.id]?.headline ?? slide.headline, body: event.target.value } }))}/></label><button type="button" disabled={busy || (drafts[slide.id]?.headline === slide.headline && drafts[slide.id]?.body === slide.body)} onClick={() => void run("edit", { slideId: slide.id, expectedAssetVersion: review.assetVersion, ...drafts[slide.id] })}>Save slide {index + 1}</button></> : null}
          {slide.qualityFindings?.map((finding, i) => <p key={i}>{finding.severity}: {finding.message}</p>)}
        </div>)}
      </div>
      {review.status !== "approved" && review.slides.length < 10 ? <fieldset disabled={busy}>
        <legend>Add a slide before the final call to action</legend>
        <label>New slide headline<input value={newSlide.headline} maxLength={240} onChange={event => setNewSlide(current => ({ ...current, headline: event.target.value }))}/></label>
        <label>New slide body<textarea value={newSlide.body} maxLength={2000} onChange={event => setNewSlide(current => ({ ...current, body: event.target.value }))}/></label>
        <button type="button" disabled={hasPendingEdits || !newSlide.headline.trim() || !newSlide.body.trim()} onClick={() => void run("add-slide", { expectedAssetVersion: review.assetVersion, ...newSlide })}>Add slide</button>
        {hasPendingEdits ? <p>Save the edits above before adding a slide.</p> : null}
      </fieldset> : null}
      {review.status !== "approved" ? <div style={{ display: "flex", gap: 12, marginTop: 16 }}><button type="button" disabled={busy || hasPendingEdits || hasNewSlide} onClick={() => void run("render", { projectId: review.id, expectedAssetVersion: review.assetVersion })}>Render slides</button><button type="button" disabled={busy || hasPendingEdits || hasNewSlide || !review.renderVersionId || review.qualitySummary.errors > 0 || images.length !== review.slides.length} onClick={() => void run("approve", { expectedAssetVersion: review.assetVersion, renderVersionId: review.renderVersionId })}>Approve rendered slides</button></div> : null}
      {review.renderVersionId && images.length === 0 ? <button type="button" disabled={busy} onClick={() => void run("delivery", { projectId: review.id, versionId: review.renderVersionId })}>View rendered slides</button> : null}
    </>}
    {notice ? <p role="status">{notice}</p> : null}{error ? <p role="alert">{error}</p> : null}
  </section>;
}
