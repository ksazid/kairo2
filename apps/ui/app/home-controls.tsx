"use client";

import { BarChart3, Check, FileImage, LayoutGrid, Lightbulb, Link2, Megaphone, PlaySquare, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ManualDraftComposer } from "./content/manual-draft-composer";
import { ProcessingSpark } from "../components/kairo-spark";
import type { HomeLinkAnalysis } from "@kairo/contracts";
import type { EditorialBrief } from "../../../packages/contracts/src/editorial-brief";
import { creationFormatLabel, normalizeCreationFormat, type CreationFormat } from "../lib/home";

const formats = [
  { label: "Post", value: "image", Icon: FileImage },
  { label: "Reel", value: "reel", Icon: PlaySquare },
  { label: "Carousel", value: "carousel", Icon: LayoutGrid },
  { label: "Campaign", value: "campaign", Icon: Megaphone },
] as const;

const evidenceLabel = { "page-text": "Page text", "post-description": "Public post description", "video-description": "Public video description", "video-title": "Video title only" } as const;

type GenerationInput = {
  brandId?: string;
  format: CreationFormat;
  opportunityId?: string;
  title?: string;
  direction?: string;
  source?: string;
  supportingSource?: string;
  editorialBrief?: EditorialBrief;
  plannedAssetCount?: number;
};

export function HeroControls({ brandId, selectedFormat, insightTitle, insightUnavailable }: { brandId?: string; selectedFormat: CreationFormat; insightTitle?: string; insightUnavailable?: boolean }) {
  const router = useRouter();
  const [switchingFormat, startFormatSwitch] = useTransition();
  const [url, setUrl] = useState("");
  const [analysis, setAnalysis] = useState<{ brandId: string; url: string; result: HomeLinkAnalysis } | null>(null);
  const linkRequest = useRef<AbortController | null>(null);
  const linkResult = analysis?.brandId === brandId && analysis?.url === url.trim() ? analysis.result : null;
  const concept = linkResult?.status === "read" ? linkResult : null;
  useEffect(() => {
    setAnalysing(false);
    return () => { linkRequest.current?.abort(); linkRequest.current = null; };
  }, [brandId]);
  // Block input until React can retain the first keystroke (including on WebKit).
  const [clientReady, setClientReady] = useState(false);
  useEffect(() => { setClientReady(true); }, []);
  const [analysing, setAnalysing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [ownError, setOwnError] = useState("");
  const [ownProgress, setOwnProgress] = useState("");
  const [plannedAssets, setPlannedAssets] = useState("");
  const [ownTitle, setOwnTitle] = useState(insightTitle ?? "");
  const [ownDirection, setOwnDirection] = useState(insightTitle ? "Take a different angle on this topic and verify any claims with fresh evidence." : "");
  const [themeEnabled, setThemeEnabled] = useState(false);
  const [ownSource, setOwnSource] = useState("");
  const [supportingSource, setSupportingSource] = useState("");
  const [brief, setBrief] = useState<EditorialBrief>({ theme: "", audience: "", useCase: "", callToAction: "" });
  const [omitDates, setOmitDates] = useState(false);
  const [omitAnnouncements, setOmitAnnouncements] = useState(false);
  const [excludedTerms, setExcludedTerms] = useState("");
  const excluded = excludedTerms.split(",").map((term) => term.trim()).filter(Boolean);
  const validExclusions = excluded.length <= 12 && excluded.every((term) => term.length >= 2 && term.length <= 80 && /[\p{L}\p{N}]/u.test(term));

  const validPlan = selectedFormat !== "campaign" || !plannedAssets || (/^\d{1,3}$/.test(plannedAssets) && Number(plannedAssets) >= 1 && Number(plannedAssets) <= 100);
  const ownReady = validPlan && Boolean(ownTitle.trim()) && (themeEnabled
    ? [brief.theme, brief.audience, brief.useCase, brief.callToAction].every(value => value.trim()) && Boolean(ownSource.trim()) && validExclusions
    : Boolean(ownDirection.trim()));

  async function createOwnIdea() {
    if (!brandId) { window.location.assign("/auth/login"); return; }
    if (!ownReady || generating || switchingFormat) return;
    setGenerating(true);
    setOwnError("");
    setOwnProgress("Starting your creation…");
    try {
      // Use the committed URL selection, rather than a stale server prop at the click boundary.
      const currentFormat = normalizeCreationFormat(new URL(window.location.href).searchParams.get("format") ?? selectedFormat);
      await generateAndOpen({
        brandId, format: currentFormat, title: ownTitle.trim(), direction: ownDirection.trim(),
        ...(currentFormat === "campaign" && plannedAssets ? { plannedAssetCount: Number(plannedAssets) } : {}),
        ...(themeEnabled ? { editorialBrief: { ...brief,
          ...(omitDates || omitAnnouncements || excluded.length ? { restrictions: { omitDates, omitAnnouncements, excludedTerms: excluded } } : {})
        }, source: ownSource.trim(), ...(supportingSource.trim() ? { supportingSource: supportingSource.trim() } : {}) } : {}),
      }, setOwnProgress);
    } catch (caught) {
      setOwnProgress("");
      setOwnError(friendlyError(caught, "Kairo could not create this content."));
      setGenerating(false);
    }
  }

  function selectFormat(format: CreationFormat) {
    const next = new URL(window.location.href);
    next.searchParams.set("format", format);
    startFormatSwitch(() => router.replace(`${next.pathname}${next.search}`));
  }

  function changeLink(value: string) {
    linkRequest.current?.abort();
    linkRequest.current = null;
    setUrl(value);
    setAnalysis(null);
    setAnalysing(false);
    setError("");
  }

  async function analyse() {
    const submittedUrl = url.trim();
    if (!submittedUrl || analysing) return;
    if (!brandId) { window.location.assign("/auth/login"); return; }
    const controller = new AbortController();
    linkRequest.current?.abort();
    linkRequest.current = controller;
    setAnalysing(true);
    setAnalysis(null);
    setError("");
    try {
      const response = await fetch("/api/home/analyse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ brandId, url: submittedUrl }),
        signal: controller.signal,
      });
      const body = await response.json().catch(() => ({})) as HomeLinkAnalysis & { error?: string };
      if (!response.ok || (body.status !== "read" && body.status !== "unavailable")) {
        throw new Error(body.error ?? "Kairo could not analyse that link.");
      }
      if (!controller.signal.aborted) setAnalysis({ brandId, url: submittedUrl, result: body });
    } catch (caught) {
      if (!controller.signal.aborted) setError(friendlyError(caught, "Kairo could not analyse that link."));
    } finally {
      if (linkRequest.current === controller) {
        linkRequest.current = null;
        setAnalysing(false);
      }
    }
  }

  async function createFromConcept() {
    if (!brandId) {
      window.location.assign("/auth/login");
      return;
    }
    if (!concept || generating) return;
    setGenerating(true);
    setError("");
    try {
      await generateAndOpen({ brandId, format: concept.suggestion.format, source: concept.source.url, title: concept.suggestion.title }, () => undefined);
    } catch (caught) {
      setError(friendlyError(caught, "Kairo could not create this content."));
      setGenerating(false);
    }
  }

  return <>
    <div className="format-tabs" aria-label="Content format">
      {formats.map(({ label, value, Icon }) => value==="campaign" ? <button key={value} type="button" aria-pressed={selectedFormat === value} data-active={selectedFormat === value} onClick={() => selectFormat(value)}><Icon aria-hidden="true"/>{label}</button> : <a key={value} href={`/content?${brandId?`brand=${encodeURIComponent(brandId)}&`:""}create=${value}`} aria-label={`Create ${label} in Posts`}><Icon aria-hidden="true"/>{label}</a>)}
    </div>
    <section className="viral-strip">
      <div className="viral-copy"><Link2 aria-hidden="true"/><span><strong>Start from a link</strong><small>Kairo checks for readable public text. It doesn’t watch videos or inspect slides.</small></span></div>
      <div className="viral-input"><label className="k-field">Public link<input aria-label="Public content link" type="url" inputMode="url" disabled={!clientReady} value={url} onChange={event => changeLink(event.target.value)} maxLength={2000} placeholder="Paste a link…"/></label><button type="button" disabled={!clientReady || !url.trim() || analysing} onClick={() => { const value=url.trim(); let parsed; try { parsed=new URL(value); } catch { setError("Use a public http(s) link, for example https://example.com/post."); return; } if (parsed.protocol!=="http:"&&parsed.protocol!=="https:") { setError("Use a public http(s) link, for example https://example.com/post."); return; } if (/(^|\.)instagram\.com$/i.test(parsed.hostname) && !/^\/(p|reel|tv)\/[^/]+/.test(parsed.pathname)) { setError("Paste a direct Instagram post or video link, not a profile or home page."); return; } window.location.assign(`/content?${brandId?`brand=${encodeURIComponent(brandId)}&`:""}create=${selectedFormat==="campaign"?"image":selectedFormat}&link=${encodeURIComponent(value)}`); }}>Check link</button></div>
      {!url.trim() ? <p className="flow-b-reason">Paste a link to enable “Check link”.</p> : null}{error ? <p className="viral-error" role="alert">{error}</p> : null}
      {linkResult?.status === "unavailable" ? <p className="viral-error" role="status">{linkResult.message}</p> : null}
      {concept ? <div className="viral-concept" role="status"><span>
        <Check aria-hidden="true"/>
        <small>What Kairo read · {evidenceLabel[concept.evidence.kind]} · <a href={concept.source.url} target="_blank" rel="noopener noreferrer">{concept.source.label}</a></small>
        <p>{concept.evidence.excerpt}</p>
        <strong>{concept.suggestion.title}</strong>
        <em>{creationFormatLabel(concept.suggestion.format)} suggested · {concept.suggestion.reason}</em>
      </span><button type="button" disabled={generating} aria-busy={generating} onClick={() => void createFromConcept()}>{generating ? <ProcessingSpark/> : <Check aria-hidden="true"/>}{generating ? "Creating draft…" : "Create draft"}</button></div> : null}
    </section>
    <section id="create-your-idea" className="viral-strip editorial-creation" aria-label="Create your own idea">
      {insightUnavailable ? <small role="status">That insight no longer matches an available version. You can still start from your own idea.</small> : null}
      <div className="viral-copy"><Lightbulb aria-hidden="true"/><span><strong>Start from your idea</strong><small>Give Kairo a topic for a private draft, or write your own without AI.</small></span></div>
      <div className="viral-input editorial-main"><label className="k-field">Your idea<input aria-label="Idea title" disabled={!clientReady} value={ownTitle} maxLength={240} onChange={event => setOwnTitle(event.target.value)} placeholder="What should this post explain?"/></label><label className="k-field">Audience and limits<input aria-label="Idea direction" disabled={!clientReady} value={ownDirection} maxLength={1000} onChange={event => setOwnDirection(event.target.value)} placeholder={themeEnabled ? "Optional extra direction" : "Who it is for, and any limits"}/></label><button type="button" disabled={!clientReady || generating || (themeEnabled ? !ownReady : !ownTitle.trim())} aria-busy={generating} onClick={() => { if(themeEnabled || ownDirection.trim()) void createOwnIdea(); else window.location.assign(`/content?${brandId?`brand=${encodeURIComponent(brandId)}&`:""}create=${selectedFormat==="campaign"?"image":selectedFormat}&idea=${encodeURIComponent(ownTitle.trim())}`); }}>{generating ? <><ProcessingSpark/>Creating draft…</> : selectedFormat === "campaign" ? "Draft a campaign" : "Draft from idea"}</button></div>
      {!ownTitle.trim() ? <p className="flow-b-reason">Add your idea to enable “Draft from idea”.</p> : null}{selectedFormat === "campaign" ? <div className="viral-input"><label>Planned assets (optional) <input type="number" min={1} max={100} step={1} value={plannedAssets} onChange={event => setPlannedAssets(event.target.value)} /></label>{!validPlan ? <p role="status">Enter a whole number from 1 to 100.</p> : null}</div> : null}
      <button className="editorial-toggle" type="button" aria-expanded={themeEnabled} aria-controls="editorial-brief" onClick={() => setThemeEnabled(value => !value)}>{themeEnabled ? "Hide editorial brief" : "Add an Instagram editorial brief"}</button>
      {themeEnabled ? <fieldset id="editorial-brief" className="editorial-brief">
        <legend>Instagram editorial brief</legend>
        <div className="viral-input">
          <input aria-label="Series theme" maxLength={100} placeholder="Series theme" value={brief.theme} onChange={event => setBrief({ ...brief, theme: event.target.value })}/>
          <input aria-label="Who it's for" maxLength={180} placeholder="Who it's for" value={brief.audience} onChange={event => setBrief({ ...brief, audience: event.target.value })}/>
        </div>
        <div className="viral-input">
          <input aria-label="What the reader should be able to do" maxLength={300} placeholder="What should the reader be able to do?" value={brief.useCase} onChange={event => setBrief({ ...brief, useCase: event.target.value })}/>
          <input aria-label="Call to action" maxLength={160} placeholder="One call to action" value={brief.callToAction} onChange={event => setBrief({ ...brief, callToAction: event.target.value })}/>
        </div>
        <div className="viral-input">
          <label><input type="checkbox" checked={omitDates} onChange={event => setOmitDates(event.target.checked)}/> Exclude dates and time references</label>
          <label><input type="checkbox" checked={omitAnnouncements} onChange={event => setOmitAnnouncements(event.target.checked)}/> Exclude release and feature announcements</label>
        </div>
        {omitDates ? <small>Dates, clock times, durations, and relative timing are excluded.</small> : null}
        <div className="viral-input"><input aria-label="Exclude words or phrases" value={excludedTerms} maxLength={970} onChange={event => setExcludedTerms(event.target.value)} placeholder="Words to exclude, comma-separated"/></div>
        {!validExclusions ? <p role="status">Enter up to 12 exclusions, each 2–80 characters.</p> : null}
        <div className="viral-input">
          <input aria-label="Evidence link" type="url" inputMode="url" maxLength={2000} placeholder="Public evidence link" value={ownSource} onChange={event => setOwnSource(event.target.value)}/>
          <input aria-label="Second evidence link (optional)" type="url" inputMode="url" maxLength={2000} placeholder="Second evidence link (optional)" value={supportingSource} onChange={event => setSupportingSource(event.target.value)}/>
        </div>
        <small>Kairo checks for two relevant sources. Add a second link if you have one; otherwise Kairo looks for one.</small>
      </fieldset> : null}
      {brandId ? <ManualDraftComposer key={`draft:${brandId}`} brandId={brandId} label="Write my own" initial={{ title: ownTitle, intent: [brief.theme, brief.useCase, ownDirection, ownSource, omitDates && "No dates", omitAnnouncements && "No announcement language", excluded.length && `Exclude: ${excluded.join(", ")}`].filter(Boolean).join(" · ").slice(0,1000), audience: brief.audience, cta: brief.callToAction, format: selectedFormat === "campaign" ? "image" : selectedFormat }}/> : null}
      {brandId ? <ResumeCreation key={`resume:${brandId}`} brandId={brandId}/> : null}
      {ownProgress ? <p role="status">{ownProgress}</p> : null}
      {ownError ? <p className="viral-error" role="alert">{ownError}</p> : null}
    </section>
  </>;
}

export function CreateButton({ brandId, opportunityId, title, direction, format }: GenerationInput) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function create() {
    if (!brandId) {
      window.location.assign("/auth/login");
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("Starting your private draft…");
    try {
      await generateAndOpen({ brandId, opportunityId, title, direction, format }, setMessage);
    } catch (caught) {
      setError(friendlyError(caught, "Kairo could not create this content."));
      setBusy(false);
      setMessage("");
    }
  }

  return <div className="create-action"><button type="button" className="create-button" disabled={busy} onClick={() => void create()}><Sparkles aria-hidden="true"/>{busy ? "Creating draft…" : !brandId ? "Sign in to create" : format === "campaign" ? "Draft a campaign" : "Create draft"}</button>{brandId && !message && !error ? <span>Private until you publish.</span> : null}{message ? <span role="status">{message}</span> : null}{error ? <span className="create-error" role="alert">{error}</span> : null}</div>;
}

type SavedRequest = { requestId: string; signature: string; creationId?: string };
type Progress = { creationId?: string; status?: string; message?: string; destination?: string | null; error?: string };
const savedKey = (brandId: string) => `kairo:creation:${brandId}`;
function latestRequest(brandId: string): SavedRequest | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(savedKey(brandId)) ?? "null") as SavedRequest | null;
    return saved?.requestId ? saved : undefined;
  } catch { return undefined; }
}
function remember(brandId: string, item?: SavedRequest) {
  try {
    if (item) sessionStorage.setItem(savedKey(brandId), JSON.stringify(item));
    else sessionStorage.removeItem(savedKey(brandId));
    window.dispatchEvent(new Event("kairo-creation-changed"));
  } catch { /* Saving on the server does not depend on storage permissions. */ }
}

function ResumeCreation({ brandId }: { brandId: string }) {
  const [saved, setSaved] = useState<SavedRequest>();
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const sync = () => setSaved(latestRequest(brandId));
    sync();
    window.addEventListener("kairo-creation-changed", sync);
    return () => window.removeEventListener("kairo-creation-changed", sync);
  }, [brandId]);
  if (!saved) return null;
  return <div className="manual-draft-composer">
    <button className="editorial-toggle" type="button" disabled={busy} onClick={() => {
      setBusy(true);
      void checkCreation(brandId, saved).then(setProgress).catch(error => setProgress({ error: friendlyError(error, "Kairo could not check this creation.") })).finally(() => setBusy(false));
    }}>{busy ? "Checking…" : "Check latest AI creation"}</button>
    {progress?.error ? <p role="alert">{progress.error}</p> : null}
    {progress?.message ? <p role="status">{progress.message}</p> : null}
    {progress?.destination ? <a href={progress.destination}>{progress.status === "ready" ? "Open finished draft" : "Open saved draft and finish it manually"}</a> : null}
  </div>;
}

async function checkCreation(brandId: string, item: SavedRequest) {
  const lookup = item.creationId ? `creationId=${encodeURIComponent(item.creationId)}` : `requestId=${encodeURIComponent(item.requestId)}`;
  const response = await fetch(`/api/home/generate?brandId=${encodeURIComponent(brandId)}&${lookup}`, { cache: "no-store" });
  const result = await response.json().catch(() => ({})) as Progress;
  if (!response.ok) throw new Error(result.error ?? "Kairo could not read this creation.");
  return result;
}

async function generateAndOpen(input: GenerationInput & { brandId: string }, onProgress: (message: string) => void) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(input)));
  const signature = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  const existing = latestRequest(input.brandId);
  let item = existing?.signature === signature ? existing : { requestId: crypto.randomUUID(), signature };
  remember(input.brandId, item);
  if (!item.creationId) {
    const response = await fetch("/api/home/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...input, requestId: item.requestId }),
    });
    const started = await response.json().catch(() => ({})) as { creationId?: string; error?: string };
    if (!response.ok || !started.creationId) throw new Error(started.error ?? "Kairo could not start this creation.");
    item = { ...item, creationId: started.creationId };
    remember(input.brandId, item);
  }
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await delay(1100);
    const progress = await checkCreation(input.brandId, item);
    onProgress(progress.message ?? "Creating your content…");
    if (progress.status === "ready" && progress.destination) {
      if (input.opportunityId) {
        await fetch("/api/discover/feedback", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({brandId: input.brandId, opportunityId: input.opportunityId, action: "generated", surface: "content-generation"}),
        }).catch(() => undefined);
      }
      window.location.assign(progress.destination);
      return;
    }
    if (progress.status === "needs-attention") throw new Error(progress.message ?? "Kairo could not finish this creation.");
  }
  throw new Error("This creation is still pending. Use Check latest AI creation to see the same request.");
}

function friendlyError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  if (/^Explicit Research evidence is not sufficiently relevant:/i.test(message)) {
    return "An evidence link didn’t match this idea closely enough. Replace it with a page that directly covers your topic.";
  }
  if (/^Research has insufficient relevant evidence:/i.test(message)) {
    return "Kairo couldn’t find two relevant sources. Add or replace the second evidence link with a page that directly covers your topic.";
  }
  if (/\b429\b|rate.?limit|too many requests|provider returned/i.test(message)) {
    return "Kairo’s AI provider is temporarily busy. Please try again in a moment.";
  }
  return message.length > 180 ? fallback : message;
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function RecommendationFormatIcon() {
  return <PlaySquare aria-hidden="true"/>;
}

export function TrendIcon() {
  return <BarChart3 aria-hidden="true"/>;
}
