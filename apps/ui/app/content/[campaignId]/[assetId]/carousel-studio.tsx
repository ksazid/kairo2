"use client";

import { useEffect, useState, type Ref } from "react";

export type CarouselReadiness = { version: number; status: "checking" | "needs-slides" | "needs-slide-approval" | "ready" | "unavailable" };

type EditorialSlides = { versionId: string; slides: readonly { headline: string; body: string }[] };
type Slide = { id: string; headline: string; body: string; imageAssetId?: string; renderedUrl?: string; qualityFindings?: Array<{ message: string; severity: string }> };
type Review = { id: string; contentVersionId?: string; templateId?: string; assetVersion: number; renderVersionId: string; status: string; privateImport?: boolean; importAvailable?: boolean; slides: Slide[]; qualitySummary: { errors: number; warnings: number; advisories: number } };
type Photo = { id: string; name: string; kind: string; privateMedia?: boolean };
type Delivery = { slides: Array<{ publicUrl?: string }> };

export function CarouselStudio({ brandId, campaignId, assetId, contentVersion, contentVersionId, headingRef, onImages, onReadiness, onEditorialSlides }: { brandId: string; campaignId: string; assetId: string; contentVersion: number; contentVersionId?: string; headingRef?: Ref<HTMLHeadingElement>; onImages?: (images: string[]) => void; onReadiness?: (result: CarouselReadiness) => void; onEditorialSlides?: (result: EditorialSlides | undefined) => void }) {
  const [review, setReview] = useState<Review | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { headline: string; body: string }>>({});
  const [newSlide, setNewSlide] = useState({ headline: "", body: "" });
  const [templateId, setTemplateId] = useState<"kairo-brand" | "kairo-editorial-v1">("kairo-brand");
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [photoSlide, setPhotoSlide] = useState("");
  const [photoChoice, setPhotoChoice] = useState("");
  const [photoLoad, setPhotoLoad] = useState<"idle" | "loading" | "error">("idle");
  const [originals, setOriginals] = useState<Record<string,File>>({});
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
        const urls = next.slides.map((slide, position) => next.privateImport
          ? `/api/content/carousel/import-preview?${new URLSearchParams({brandId,projectId:next.id,versionId:next.renderVersionId,position:String(position)})}`
          : slide.renderedUrl ?? "");
        const complete = urls.length && urls.every(Boolean) ? urls : [];
        setImages(complete);
        onImages?.(next.privateImport ? [] : complete);
        setLoadState("ready");
      } catch {
        if (!controller.signal.aborted) setLoadState("error");
      }
    }
    void load();
    return () => controller.abort();
  }, [brandId, campaignId, assetId, loadAttempt, onImages]);
  async function openPhotos(slide: Slide) {
    setPhotoSlide(slide.id);
    setPhotoChoice(slide.imageAssetId ?? "");
    setPhotoLoad("loading");
    try {
      const response = await fetch(`/api/content/media?${new URLSearchParams({ brandId, kind: "image" })}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Photos unavailable");
      const data = await response.json() as { assets: Photo[] };
      setPhotos(data.assets.filter(asset => asset.kind === "image" && asset.privateMedia === true));
      setPhotoLoad("idle");
    } catch { setPhotos(null); setPhotoLoad("error"); }
  }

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
        if (action === "photo") { setPhotoSlide(""); setPhotoChoice(""); }
        if (action === "add-slide") setNewSlide({ headline: "", body: "" });
        setImages([]); onImages?.([]);
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Carousel request failed."); }
    finally { setBusy(false); }
  }
  async function importOriginals() {
    if(!review?.importAvailable || busy) return;
    const files=review.slides.map(slide=>originals[slide.id]);
    if(!files.every((file): file is File=>Boolean(file && file.size>=1 && file.size<=2_000_000 && file.type==="image/jpeg")) ||
      files.reduce((total,file)=>total+file.size,0)>2_950_000){
      setError("Choose one original JPEG per slide, up to 2 MB each and 2.95 MB total."); return;
    }
    setBusy(true);setError("");setNotice("");
    try {
      const slides=await Promise.all(files.map(async (file,index)=>{
        const bytes=new Uint8Array(await file.arrayBuffer());
        let binary="";
        for(let i=0;i<bytes.length;i+=0x4000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x4000));
        return {slideId:review.slides[index]!.id,jpegBase64:btoa(binary)};
      }));
      const query=new URLSearchParams({brandId,projectId:review.id});
      const result=await fetch(`/api/content/carousel/import-preview?${query}`,{
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({slides}),
      });
      if(result.status!==201) throw new Error(result.status===401?"Sign in again before importing.":
        result.status===400||result.status===409||result.status===422?"Those files do not match the registered originals. Check their order and the current draft.":
        "Kairo could not verify the import. Reload Carousel Studio before trying again.");
      setOriginals({});setLoadAttempt(previous=>previous+1);
      setNotice("Original slides saved for private review. Nothing was approved or published.");
    } catch (caught) {
      setError(caught instanceof Error?caught.message:"Kairo could not verify the import.");
      setLoadAttempt(previous=>previous+1);
    } finally {setBusy(false)}
  }
  const slideStatus = review?.status;
  const slidesBelongToDraft = Boolean(contentVersionId && review?.contentVersionId === contentVersionId);
  useEffect(() => {
    onReadiness?.({ version: contentVersion, status: slideStatus === "approved" ? (slidesBelongToDraft ? "ready" : "unavailable")
      : slideStatus ? "needs-slide-approval" : loadState === "empty" ? "needs-slides"
      : loadState === "error" ? "unavailable" : "checking" });
  }, [contentVersion, loadState, onReadiness, slideStatus, slidesBelongToDraft]);
  useEffect(() => {
    if (!onEditorialSlides) return;
    if (loadState !== "ready" || !contentVersionId || !review || review.contentVersionId !== contentVersionId || review.privateImport) {
      onEditorialSlides(undefined);
      return;
    }
    onEditorialSlides({ versionId: contentVersionId, slides: review.slides.map(slide => {
      const copy = drafts[slide.id] ?? slide;
      return { headline: copy.headline, body: copy.body };
    }) });
  }, [contentVersionId, drafts, loadState, onEditorialSlides, review]);
  const hasPendingEdits = review?.slides.some(slide => {
    const draft = drafts[slide.id];
    return draft && (draft.headline !== slide.headline || draft.body !== slide.body);
  }) ?? false;
  const hasNewSlide = Boolean(newSlide.headline.trim() || newSlide.body.trim());
  return <section className="content-review-findings" aria-label="Carousel Studio">
    <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className={headingRef ? "review-focus-target" : undefined}>Carousel Studio</h2>
    <p>Build and inspect every production slide before publishing. Slides render at 1080 × 1350.</p>
    {!review ? loadState === "loading" ? <p role="status">Loading Carousel Studio…</p>
      : loadState === "error" ? <><p role="alert">Kairo could not load Carousel Studio. The existing slides have not been changed.</p><button type="button" onClick={() => { setLoadState("loading"); setLoadAttempt(value => value + 1); }}>Reload Carousel Studio</button></>
       : loadState === "empty" ? <fieldset disabled={busy}>
        <legend>Carousel template</legend>
        <label style={{ display: "block" }}><input type="radio" name="carousel-template" checked={templateId === "kairo-brand"} onChange={() => setTemplateId("kairo-brand")} /> Classic (default)</label>
        <label style={{ display: "block" }}><input type="radio" name="carousel-template" checked={templateId === "kairo-editorial-v1"} onChange={() => setTemplateId("kairo-editorial-v1")} /> Editorial Cards</label>
        <p>Editorial Cards uses larger type and numbered layouts in your Brand colors. Add an optional photo from your Brand media after starting. This template applies when there is no prior slide set.</p>
        <button type="button" onClick={() => void run("bootstrap", templateId === "kairo-brand" ? {} : { templateId })}>Start carousel slides</button>
      </fieldset> : null
      : <>
      <p>Template: {review.templateId === "kairo-editorial-v1" ? "Editorial Cards" : "Classic"}</p>
      {review.privateImport ? <p role="status">Private import · {review.slides.length} slides · Not ready to publish</p> : <p role="status">{review.status} · {review.slides.length} slides · {review.qualitySummary.errors} blocking errors</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 16 }}>
        {review.slides.map((slide, index) => <div key={slide.id} style={{ border: "1px solid #343a52", padding: 16, borderRadius: 12 }}>
          <h3>Slide {index + 1}</h3>
          {images[index] ? <img src={images[index]} alt={`Rendered slide ${index + 1}`} style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "contain" }}/> : null}
          {!review.privateImport && review.status !== "approved" ? <><label>Headline<input disabled={busy} aria-label={`Slide ${index + 1} headline`} value={drafts[slide.id]?.headline ?? slide.headline} onChange={event => setDrafts(current => ({ ...current, [slide.id]: { ...current[slide.id], headline: event.target.value, body: current[slide.id]?.body ?? slide.body } }))}/></label><label>Body<textarea disabled={busy} aria-label={`Slide ${index + 1} body`} value={drafts[slide.id]?.body ?? slide.body} onChange={event => setDrafts(current => ({ ...current, [slide.id]: { headline: current[slide.id]?.headline ?? slide.headline, body: event.target.value } }))}/></label><button type="button" disabled={busy || (drafts[slide.id]?.headline === slide.headline && drafts[slide.id]?.body === slide.body)} onClick={() => void run("edit", { slideId: slide.id, expectedAssetVersion: review.assetVersion, ...drafts[slide.id] })}>Save slide {index + 1}</button></> : null}
          {review.templateId === "kairo-editorial-v1" && slide.imageAssetId ? <p>Photo attached</p> : null}
          {review.templateId === "kairo-editorial-v1" && !review.privateImport && review.status !== "approved" ? <>
            <button type="button" disabled={busy || hasPendingEdits || photoLoad === "loading"} onClick={() => void openPhotos(slide)}>{slide.imageAssetId ? "Change" : "Choose"} photo for slide {index + 1}</button>
            {slide.imageAssetId ? <button type="button" disabled={busy || hasPendingEdits} onClick={() => void run("photo", { slideId: slide.id, imageAssetId: null, expectedAssetVersion: review.assetVersion })}>Remove photo from slide {index + 1}</button> : null}
            {photoSlide === slide.id ? <fieldset disabled={busy}>
              <legend>Brand photo for slide {index + 1}</legend>
              {photoLoad === "loading" ? <p role="status">Loading Brand photos…</p> : photoLoad === "error" ? <p role="alert">Could not load Brand photos. Choose photo to retry.</p> : !photos?.length ? <p>No photos in this Brand’s media library yet.</p> :
              <><label>Choose from Brand media<select value={photoChoice} onChange={(event) => setPhotoChoice(event.target.value)}><option value="">Select a photo</option>{photos.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <button type="button" disabled={hasPendingEdits || !photoChoice || photoChoice === slide.imageAssetId || !photos.some(item => item.id === photoChoice)} onClick={() => void run("photo", { slideId: slide.id, imageAssetId: photoChoice, expectedAssetVersion: review.assetVersion })}>Use photo for slide {index + 1}</button></>}
              <button type="button" onClick={() => setPhotoSlide("")}>Cancel photo selection</button>
            </fieldset> : null}
          </> : null}
          {slide.qualityFindings?.map((finding, i) => <p key={i}>{finding.severity}: {finding.message}</p>)}
        </div>)}
      </div>
      {review.importAvailable ? <fieldset style={{minWidth:0}} disabled={busy || hasPendingEdits || hasNewSlide}>
        <legend>Import registered originals</legend>
        <p>These slides stay private. Approval and publishing are separate.</p>
        {review.slides.map((slide,index)=><label key={slide.id} style={{display:"block"}}>
          Original JPEG for slide {index+1}<input type="file" accept="image/jpeg" style={{maxWidth:"100%"}} onChange={event=>{
            const file=event.target.files?.[0];
            setOriginals(previous=>{
              const next={...previous};
              if(file)next[slide.id]=file;else delete next[slide.id];
              return next;
            });
          }}/>
        </label>)}
        <button type="button" disabled={review.slides.some(slide=>!originals[slide.id])} onClick={()=>void importOriginals()}>
          Save originals for review
        </button>
      </fieldset> : null}
      {!review.privateImport && review.status !== "approved" && review.slides.length < 10 ? <fieldset disabled={busy}>
        <legend>Add a slide before the final call to action</legend>
        <label>New slide headline<input value={newSlide.headline} maxLength={240} onChange={event => setNewSlide(current => ({ ...current, headline: event.target.value }))}/></label>
        <label>New slide body<textarea value={newSlide.body} maxLength={2000} onChange={event => setNewSlide(current => ({ ...current, body: event.target.value }))}/></label>
        <button type="button" disabled={hasPendingEdits || !newSlide.headline.trim() || !newSlide.body.trim()} onClick={() => void run("add-slide", { expectedAssetVersion: review.assetVersion, ...newSlide })}>Add slide</button>
        {hasPendingEdits ? <p>Save the edits above before adding a slide.</p> : null}
      </fieldset> : null}
      {!review.privateImport && review.status !== "approved" ? <div style={{ display: "flex", gap: 12, marginTop: 16 }}><button type="button" disabled={busy || hasPendingEdits || hasNewSlide} onClick={() => void run("render", { projectId: review.id, expectedAssetVersion: review.assetVersion })}>Render slides</button><button type="button" disabled={busy || hasPendingEdits || hasNewSlide || !review.renderVersionId || review.qualitySummary.errors > 0 || images.length !== review.slides.length} onClick={() => void run("approve", { expectedAssetVersion: review.assetVersion, renderVersionId: review.renderVersionId })}>Approve rendered slides</button></div> : null}
      {!review.privateImport && review.renderVersionId && images.length === 0 ? <button type="button" disabled={busy} onClick={() => void run("delivery", { projectId: review.id, versionId: review.renderVersionId })}>View rendered slides</button> : null}
    </>}
    {notice ? <p role="status">{notice}</p> : null}{error ? <p role="alert">{error}</p> : null}
  </section>;
}
