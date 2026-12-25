"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { DiscoveryReadinessNotice } from "../../components/discovery-readiness-notice";
import { ProcessingSpark } from "../../components/kairo-spark";
import { describeDiscoveryReadiness } from "../../lib/discovery-readiness";
import { useEffect, useRef, useState } from "react";
import type { SourceAnalysisResult } from "../../lib/brand-brain-api";
import {
  ArrowRight,
  BookOpenCheck,
  Brain,
  BriefcaseBusiness,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileText,
  Globe2,
  Instagram,
  Linkedin,
  Lightbulb,
  ListChecks,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  Target,
  TrendingUp,
  UserRound,
  UsersRound,
  X,
  Youtube,
} from "lucide-react";
import {
  reviewCount,
  updateBrandField,
  type BrandBrainField,
  type DiscoveryTopic,
} from "../../lib/brand-brain";
import {
  projectRuntimeFields,
  projectRuntimeLearnings,
  projectRuntimeSources,
  projectBrandSource,
  projectRuntimeTopics,
  BRAND_SECTOR_OPTIONS,
  brandSectorLabel,
  type BrandBrainRuntimeData,
  type BrandLearningUi,
  type BrandSourceUi,
} from "../../lib/brand-brain-runtime";
import { GapChecklist, GuidedFlowStrip } from "../../components/guided-flow";
import { stableReviewFields, onboardingResidualFields } from "../../lib/brand-to-100";
// OLD PATH DISABLED 2026-12-20: missingDeepFields full 17-manual list
// kept in brand-to-100 for improve-later; live panel uses residual max 3.
import { BrandGroundingPanel } from "./brand-grounding-panel";
import { isSocialProfileUrl, PUBLIC_SOCIAL_REFRESH_GUIDANCE, type InstagramAnalysisSummary } from "../../lib/instagram-refresh";
import type { InstagramConnectionStatus } from "../../lib/instagram-connection-status";
import { BrandLearningLoader } from "../../components/brand-learning-loader";
import { ValueFirstPanel } from "../value-first-panels";
import { confirmedStepMatches } from "../../lib/value-first";
import type { YesRightStep } from "../../lib/value-first";
import { cardDisplayText } from "../../lib/ai-presentation";
import { TrustChip, TrustLegend } from "../trust-chip";
import { trustLabelForBrandField } from "@kairo/domain/trust-labels";

type TabId = "overview" | "dna" | "discovery" | "sources" | "learning";

const tabs: Array<{ id: TabId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "dna", label: "Brand details" },
  { id: "discovery", label: "Search topics" },
  { id: "sources", label: "Brand sources" },
  { id: "learning", label: "Learning" },
];

const NO_EXCLUDED_TOPICS = "No excluded topics";

export function BrandBrainClient({ brandId, brandName, activation, initialTab = "overview", openSector = false, sectorReview = false, sourceRecovery, onboardingSources = false, recoveringSource = false , instagram, instagramAnalysis }: { instagram?: InstagramConnectionStatus; instagramAnalysis?: InstagramAnalysisSummary | null; brandId?: string; brandName?: string; activation?: BrandBrainRuntimeData; initialTab?: "overview" | "dna" | "sources"; openSector?: boolean; sectorReview?: boolean; sourceRecovery?: string; onboardingSources?: boolean; recoveringSource?: boolean }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [runtime, setRuntime] = useState<BrandBrainRuntimeData | undefined>(activation);
  const [fields, setFields] = useState<BrandBrainField[]>(() => projectRuntimeFields(activation));
  const [topics, setTopics] = useState<DiscoveryTopic[]>(() => projectRuntimeTopics(activation));
  const [sources, setSources] = useState<BrandSourceUi[]>(() => projectRuntimeSources(activation));
  const [learnings, setLearnings] = useState<BrandLearningUi[]>(() => projectRuntimeLearnings(activation));
  const [editingField, setEditingField] = useState<string | null>(openSector ? "sector" : null);
  const [fieldDraft, setFieldDraft] = useState(() => openSector ? editableValue(fields.find((field) => field.key === "sector")?.value) : "");
  const [sectorSaved, setSectorSaved] = useState(false);
  const [sectorError, setSectorError] = useState("");
  const [notice, setNotice] = useState(activation ? "Brand voice and facts loaded." : "");
  const [saving, setSaving] = useState(false);
  const [placesFallback, setPlacesFallback] = useState<SourceAnalysisResult["placesFallback"]>(undefined);
  const pending = reviewCount(fields);

  const readinessState = describeDiscoveryReadiness({ authenticated: true, brandId, activation: runtime, pathname: "/brand" });

  function applyRuntime(next: BrandBrainRuntimeData, refreshShell = true) {
    if (refreshShell && describeDiscoveryReadiness({ authenticated: true, brandId, activation: next, pathname: "/brand" }).label !== readinessState.label) router.refresh();
    setRuntime(next);
    setFields(projectRuntimeFields(next));
    setTopics(projectRuntimeTopics(next));
    setSources(projectRuntimeSources(next));
    setLearnings(projectRuntimeLearnings(next));
  }

  function chooseTab(tab: TabId) {
    setActiveTab(tab);
    setNotice(`${tabs.find((item) => item.id === tab)?.label ?? "Brand voice & facts"} opened.`);
  }

  const fieldDraftKey = brandId ? `kairo:brand-field-draft:${brandId}` : undefined;
  const fieldDirty = Boolean(editingField) && fieldDraft !== editableValue(fields.find((field) => field.key === editingField)?.value);
  useEffect(() => {
    if (!fieldDraftKey || !editingField) return;
    try { if (fieldDirty) window.localStorage.setItem(fieldDraftKey, JSON.stringify({ key: editingField, value: fieldDraft }));
      else window.localStorage.removeItem(fieldDraftKey); } catch { /* storage unavailable */ }
  }, [fieldDraft, editingField, fieldDirty, fieldDraftKey]);
  useEffect(() => {
    if (!fieldDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [fieldDirty]);
  function startFieldEdit(field: BrandBrainField) {
    setEditingField(field.key);
    let restored = "";
    try { const saved = fieldDraftKey ? window.localStorage.getItem(fieldDraftKey) : null;
      const parsed = saved ? JSON.parse(saved) as { key?: string; value?: string } : null;
      if (parsed?.key === field.key && typeof parsed.value === "string") restored = parsed.value; } catch { /* ignore */ }
    setFieldDraft(restored || editableValue(field.value));
    if (restored) setNotice(`Unsaved ${field.label} edit restored from this device.`);
    if (field.key === "sector") setSectorError("");
  }

  function cancelFieldEdit() {
    try { if (fieldDraftKey) window.localStorage.removeItem(fieldDraftKey); } catch { /* ignore */ }
    setEditingField(null);
    setFieldDraft("");
    setSectorError("");
  }

  async function saveField(field: BrandBrainField) {
    if (!brandId || !fieldDraft.trim()) {
      setNotice(!brandId ? "Choose a Brand before editing brand details." : `${field.label} cannot be empty.`);
      return;
    }
    setSaving(true);
    if (field.key === "sector") setSectorError("");
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "edit-field", brandId, fieldKey: field.fieldKey, section: field.section, value: fieldDraft, ...(field.version || (field.key === "sector" && sectorReview) ? { expectedVersion: field.version ?? 0 } : {}) }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not save this field.");
      applyRuntime(body);
      try { if (fieldDraftKey) window.localStorage.removeItem(fieldDraftKey); } catch { /* ignore */ }
      setEditingField(null);
      setFieldDraft("");
      if (field.key === "sector" && sectorReview) setSectorSaved(body.sectorClassification?.status === "ready");
      setNotice(body.sectorClassification && body.sectorClassification.status !== "ready"
        ? `${field.label} saved. ${body.sectorClassification.reason}`
        : `${field.label} confirmed. Brand details and the search plan were recalculated.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Kairo could not save this field.";
      if (field.key === "sector") setSectorError(message);
      else setNotice(message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmNoBoundaries(field: BrandBrainField) {
    if (!brandId || field.key !== "boundaries") {
      setNotice(!brandId ? "Choose a Brand before confirming Brand boundaries." : "Only Brand boundaries can be confirmed as none.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "edit-field",
          brandId,
          fieldKey: "boundaries.excluded-topics",
          section: "boundaries",
          value: NO_EXCLUDED_TOPICS,
          ...(() => { const excluded = runtime?.brain.find((item) => item.fieldKey === "boundaries.excluded-topics" && item.state !== "stale"); return excluded?.version ? { expectedVersion: excluded.version } : {}; })(),
        }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not confirm Brand boundaries.");
      applyRuntime(body);
      try { if (fieldDraftKey) window.localStorage.removeItem(fieldDraftKey); } catch { /* ignore */ }
      setEditingField(null);
      setFieldDraft("");
      setNotice("No excluded topics confirmed. Readiness was recalculated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not confirm Brand boundaries.");
    } finally {
      setSaving(false);
    }
  }

  const cleanToConfirm = stableReviewFields(runtime?.brain ?? []);
  const missingDeep = onboardingResidualFields(runtime?.brain ?? []);

  async function confirmAllClean() {
    if (!brandId || !cleanToConfirm.length) return;
    setSaving(true);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "confirm-fields", brandId, fields: cleanToConfirm.map((f) => ({ fieldKey: f.fieldKey, section: f.section, value: f.value, ...(f.version ? { expectedVersion: f.version } : {}) })) }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not confirm the clean suggestions.");
      applyRuntime(body);
      setNotice(`${cleanToConfirm.length} clean suggestion${cleanToConfirm.length === 1 ? "" : "s"} confirmed. ${missingDeep.length ? `Add the ${missingDeep.length} guided field${missingDeep.length === 1 ? "" : "s"} below to reach 100%.` : "Brand details are complete."}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not confirm the clean suggestions.");
    } finally { setSaving(false); }
  }

  /** Explicit Yes on one field: save that exact field as confirmed and
   *  refresh runtime, so readiness/gates never stay stale after Yes. */
  async function confirmStep(step: YesRightStep): Promise<boolean> {
    if (!brandId) return false;
    setSaving(true);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "edit-field", brandId, fieldKey: step.fieldKey, section: step.section, value: step.value, ...(step.version ? { expectedVersion: step.version } : {}), ...(step.confirmationChannel ? { confirmationChannel: step.confirmationChannel } : {}), ...(step.explicitApproval ? { explicitApproval: true } : {}) }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not confirm this field.");
      if (!body?.brain?.some(row => row.fieldKey === step.fieldKey && row.state === "confirmed" && confirmedStepMatches(row.value, step.value))) {
      throw new Error("This answer still needs review. Refresh to see the saved value.");
    }
      applyRuntime(body);
      setNotice(`${step.label} confirmed. Readiness was recalculated.`);
      return true;
    } finally { setSaving(false); }
  }

  async function saveGuided(fieldKey: string, section: string, value: string) {
    if (!brandId || !value.trim()) return;
    setSaving(true);
    try {
      const existing = runtime?.brain.find((item) => item.fieldKey === fieldKey && item.state !== "stale");
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "edit-field", brandId, fieldKey, section, value: value.trim(), ...(existing?.version ? { expectedVersion: existing.version } : {}) }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not save this field.");
      applyRuntime(body);
      setNotice("Saved and confirmed. Readiness was recalculated toward 100%.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not save this field.");
    } finally { setSaving(false); }
  }

  function updateSourceAnalysis(body: SourceAnalysisResult) {
    const recovered = recoveringSource && brandId && body.analysis === "analyzed";
    if (body.placesFallback) setPlacesFallback(body.placesFallback);
    if (body.runtime) applyRuntime(body.runtime, !recovered);
    if (recovered) {
      // The query describes the latest completed setup step, not the initial attempt.
      router.replace(`/brand?brand=${encodeURIComponent(brandId)}&section=sources&setup=created`, { scroll: false });
    }
  }

  async function addSource(url: string): Promise<string | undefined> {
    if (!brandId) return "Choose a Brand before adding a source.";
    setSaving(true);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "add-source", brandId, url }),
      });
      const body = await response.json() as SourceAnalysisResult & { error?: string };
      if (!response.ok || !body.source) return body.error ?? "Kairo could not confirm the source was saved. Check the list before trying again.";
      updateSourceAnalysis(body);
      if (!body.runtime?.sources.some(source => source.id === body.source?.id)) {
        const saved = projectBrandSource(body.source);
        setSources(current => current.some(source => source.id === saved.id) ? current : [...current, saved]);
      }
      const isSocialProfile = /instagram\.com|facebook\.com|linkedin\.com/i.test(url);
      setNotice(body.analysis === "analyzed"
        ? "Source saved and analyzed. Your confirmed brand details were kept."
        : isSocialProfile
          ? "Link saved, but public social pages often block analysis. It is not connected — connect via Meta in Settings, or paste your best captions as a source."
          : "Source saved, but Kairo could not analyze that page. Check the link or refresh the source later.");
    } catch {
      return "Kairo could not confirm the source was saved. Check the list before trying again.";
    } finally {
      setSaving(false);
    }
  }

  async function refreshSource(source: BrandSourceUi) {
    if (!brandId || source.status !== "active" || !source.sourceUrl || !["url", "website"].includes(source.type)) return;
    if (isSocialProfileUrl(source.sourceUrl)) { setNotice(PUBLIC_SOCIAL_REFRESH_GUIDANCE); return; }
    setSaving(true);
    setNotice(`Analyzing ${source.title}…`);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "refresh-source", brandId, sourceId: source.id }),
      });
      const body = await response.json() as SourceAnalysisResult & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not refresh this source.");
      updateSourceAnalysis(body);
      setNotice(body.analysis === "analyzed" ? `${source.title} analyzed. Your confirmed brand details were kept.`
        : `Kairo could not analyze ${source.title}. The saved source was not changed.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not refresh this source.");
    } finally {
      setSaving(false);
    }
  }

  async function setSourceStatus(source: BrandSourceUi) {
    if (!brandId || (source.status !== "active" && source.status !== "disabled")) return;
    const status = source.status === "active" ? "disabled" : "active";
    setSaving(true);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "set-source-status", brandId, sourceId: source.id, status }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not update this source.");
      applyRuntime(body);
      setNotice(`${source.title} ${status === "disabled" ? "paused" : "enabled"}. Review brand details and find new ideas to use the updated sources.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not update this source.");
    } finally {
      setSaving(false);
    }
  }

  async function editTopic(topic: DiscoveryTopic) {
    if (!brandId || !runtime?.discoveryPlan) {
      setNotice(!brandId ? "Choose a Brand before editing search topics." : "search plan is not available yet.");
      return;
    }
    const name = window.prompt("search topic", topic.name)?.trim();
    if (!name) return;
    const audience = window.prompt("Target audience", topic.audience)?.trim();
    if (!audience) return;
    const entitiesText = window.prompt("Search entities — separate with commas", topic.entities.join(", "))?.trim();
    if (!entitiesText) return;
    const entities = [...new Set(entitiesText.split(/[,\n;]+/).map((value) => value.trim()).filter(Boolean))].slice(0, 12);
    if (!entities.length) return;

    setSaving(true);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "edit-topic", brandId, topicId: topic.id, expectedRevision: runtime.discoveryPlan.revision, name, audience, entities }),
      });
      const body = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Kairo could not save this search topic.");
      applyRuntime(body);
      setNotice(`search topic saved in Plan revision ${body.discoveryPlan?.revision ?? runtime.discoveryPlan.revision + 1}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Kairo could not save this search topic.");
    } finally {
      setSaving(false);
    }
  }

  function reviewSuggestions() {
    setActiveTab("dna");
    const next = (runtime?.readiness.gaps.includes("sector") ? fields.find((field) => field.key === "sector") : undefined)
      ?? fields.find((field) => field.state !== "confirmed");
    if (next) startFieldEdit(next);
  }

  return <section id="brand-brain" className="brand-brain" aria-labelledby="brand-brain-title">
    <GuidedFlowStrip current={1} brandId={brandId}/>
    <header className="brand-brain-header">
      <div>
        <span><Brain aria-hidden="true"/>Brand voice & facts</span>
        <h1 id="brand-brain-title">Brand voice & facts</h1>
        <p>What Kairo knows about your brand, and what needs your confirmation</p>
      </div>
      <div className="brand-brain-header-actions">
        <button className="brand-secondary-button" type="button" onClick={reviewSuggestions} disabled={!pending || saving} aria-describedby={!pending && !saving ? "brand-review-disabled-reason" : undefined}>
          <ListChecks aria-hidden="true"/>Review {pending} suggestion{pending === 1 ? "" : "s"}
        </button>
        {/* Single Find ideas action: it lands on Ideas, where the search runs. */}
        <button className="brand-primary-button" type="button" onClick={() => router.push(`/discover${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}`)} disabled={saving || !readinessState.canRun || !brandId} aria-describedby={saving || !readinessState.canRun || !brandId ? "brand-find-ideas-disabled-reason" : undefined}>
          <Play aria-hidden="true" fill="currentColor"/>Find ideas
        </button>
        {!pending && !saving ? <p id="brand-review-disabled-reason" className="disabled-reason">All suggestions are confirmed.</p> : null}
        {saving || !readinessState.canRun || !brandId ? <p id="brand-find-ideas-disabled-reason" className="disabled-reason">{saving ? "Saving your brand details…" : !brandId ? "Choose a Brand before finding ideas." : readinessState.detail}</p> : null}
      </div>
    </header>

    <div className="brand-tab-list" role="tablist" aria-label="Brand voice and facts sections">
      {tabs.map((tab) => <button key={tab.id} id={`brand-tab-${tab.id}`} type="button" role="tab" aria-selected={activeTab === tab.id} aria-controls={`brand-panel-${tab.id}`} onClick={() => chooseTab(tab.id)}>
        {tab.label}{tab.id === "dna" && pending ? <span>{pending}</span> : null}
      </button>)}
    </div>

    <TrustLegend/>
    {activeTab !== "overview" ? <DiscoveryReadinessNotice readiness={activeTab === "dna" && !readinessState.action?.reload ? { ...readinessState, action: undefined } : readinessState}/> : null}
    {activeTab !== "sources" ? <p className="brand-sr-status" role="status" aria-live="polite">{notice}</p> : null}

    {activeTab === "overview" ? <OverviewPanel instagram={instagram} instagramAnalysis={instagramAnalysis} brandName={brandName} runtime={runtime} sources={sources} fields={fields} editingField={editingField} fieldDraft={fieldDraft} setFieldDraft={setFieldDraft} startFieldEdit={startFieldEdit} saveField={saveField} cancelEdit={() => setEditingField(null)} reviewSuggestions={reviewSuggestions} brandId={brandId} saving={saving} onOpenTab={chooseTab} cleanCount={cleanToConfirm.length} onConfirmAllClean={confirmAllClean} onConfirmStep={confirmStep} missingDeep={missingDeep} onSaveGuided={saveGuided} placesFallback={placesFallback}/> : null}
    {activeTab === "dna" ? <DnaPanel fields={fields} editingField={editingField} fieldDraft={fieldDraft} setFieldDraft={setFieldDraft} startFieldEdit={startFieldEdit} saveField={saveField} confirmNoBoundaries={confirmNoBoundaries} cancelEdit={cancelFieldEdit} saving={saving} sectorError={sectorError} sectorReview={sectorReview} sectorSaved={sectorSaved} discoverHref={sectorSaved && readinessState.canRun && brandId ? `/discover?brand=${encodeURIComponent(brandId)}` : undefined} cleanCount={cleanToConfirm.length} onConfirmAllClean={confirmAllClean}/> : null}
    {activeTab === "discovery" ? <DiscoveryPanel runtime={runtime} topics={topics} brandId={brandId} onEditTopic={editTopic} saving={saving}/> : null}
    {activeTab === "sources" ? <SourcesPanel runtime={runtime} sources={sources} onAddSource={addSource} onRefresh={refreshSource} onSetStatus={setSourceStatus} saving={saving} notice={notice} brandId={brandId} recoveryUrl={sourceRecovery} onboardingSources={onboardingSources}/> : null}
    {activeTab === "learning" ? <LearningPanel learnings={learnings} brandId={brandId}/> : null}
  </section>;
}

function OverviewPanel({ brandName, runtime, sources, fields, editingField, fieldDraft, setFieldDraft, startFieldEdit, saveField, cancelEdit, reviewSuggestions, brandId, saving, onOpenTab, cleanCount, onConfirmAllClean, onConfirmStep, missingDeep, onSaveGuided , instagram, instagramAnalysis, placesFallback }: { instagram?: InstagramConnectionStatus; instagramAnalysis?: InstagramAnalysisSummary | null;
  brandName?: string; runtime?: BrandBrainRuntimeData; sources: BrandSourceUi[]; fields: BrandBrainField[]; editingField: string | null; fieldDraft: string; setFieldDraft: (value: string) => void; startFieldEdit: (field: BrandBrainField) => void; saveField: (field: BrandBrainField) => void; cancelEdit: () => void; reviewSuggestions: () => void; brandId?: string; saving: boolean; onOpenTab: (tab: TabId) => void; cleanCount: number; onConfirmAllClean: () => void; onConfirmStep: (step: YesRightStep) => Promise<boolean>; missingDeep: ReturnType<typeof onboardingResidualFields>; onSaveGuided: (fieldKey: string, section: string, value: string) => void; placesFallback?: SourceAnalysisResult["placesFallback"];
}) {
  const audience = fields.find((field) => field.key === "audience")!;
  const content = fields.find((field) => field.key === "content")!;
  const gaps = new Set(runtime?.readiness.gaps ?? []);
  const readiness = [
    ["Business", !gaps.has("business"), BriefcaseBusiness],
    ["Brand sector", !gaps.has("sector"), SearchCheck],
    ["Offerings", !gaps.has("offerings"), BriefcaseBusiness],
    ["Audience", !gaps.has("audience") && audience.state !== "review", UsersRound],
    ["Positioning", !gaps.has("positioning"), Target],
    ["Topics", !gaps.has("topics"), Lightbulb],
    ["Boundaries", !gaps.has("boundaries"), ShieldCheck],
  ] as const;
  const confirmed = confirmationScore(runtime);
  const readinessState = describeDiscoveryReadiness({ authenticated: true, brandId, activation: runtime, pathname: "/brand" });
  const readinessTitle = readinessState.canRun ? "Ready to find ideas" : readinessState.state === "unavailable"
    ? "Kairo could not check readiness" : readinessState.state === "no-brand"
      ? "No brand selected" : "Confirm key Brand context before finding ideas";

  return <div id="brand-panel-overview" role="tabpanel" aria-labelledby="brand-tab-overview" className="brand-overview-panel">
    <div className="brand-readiness-card">
      <header><div><span><SearchCheck aria-hidden="true"/>Readiness</span><h2>{readinessTitle}</h2></div><span className="brand-ready-pill">{readinessState.canRun ? <CheckCircle2 aria-hidden="true"/> : <CircleAlert aria-hidden="true"/>}{readinessState.canRun ? "Ready" : "Cannot run"}</span></header>
      <DiscoveryReadinessNotice readiness={readinessState}/>
      {runtime && readinessState.state !== "unavailable" ? <><div className="brand-score-row">
        <div className="brand-score"><strong>{runtime?.readiness.brandIntelligenceScore ?? 0}%</strong><span>Brand details</span></div>
        <div className="brand-score-bars">
          <ScoreBar label="Source-backed or confirmed" value={runtime?.readiness.evidenceCoverage ?? 0}/>
          <ScoreBar label="Confirmed" value={confirmed}/>
          <div className="brand-run-times"><span><Clock3 aria-hidden="true"/><small>Last run</small><strong>{runtime?.discoveryRun ? formatTimestamp(runtime.discoveryRun.completedAt) : "Not run yet"}</strong></span><span><CalendarClock aria-hidden="true"/><small>Next run</small><strong>{runtime?.schedule ? formatTimestamp(runtime.schedule.nextRunAt) : "Not scheduled"}</strong></span></div>
        </div>
      </div>
      <div className="brand-readiness-list" aria-label="Readiness checklist">{readiness.map(([label, ready, Icon]) => <div key={label}><span><Icon aria-hidden="true"/>{label}</span><strong className={ready ? "is-ready" : "needs-review"}>{ready ? <Check aria-hidden="true"/> : <CircleAlert aria-hidden="true"/>}{ready ? "Ready" : "Needs confirmation"}</strong></div>)}</div>
      <GapChecklist gaps={[...(runtime?.readiness.gaps ?? []), ...(runtime?.readiness.generationGaps ?? [])]} brandId={brandId}/>
      <div className="brand-next-actions" aria-label="Next actions">
        <strong>Next actions</strong>
        <div>
          <button type="button" onClick={reviewSuggestions}>Confirm brand facts</button>
          <button type="button" onClick={() => onOpenTab("discovery")}>Edit search topics</button>
          <button type="button" onClick={() => onOpenTab("sources")}>Add a brand source</button>
          <Link href={`/discover${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}`}>Go to Ideas</Link>
        </div>
      </div>
      {runtime?.sectorClassification && runtime.sectorClassification.status !== "ready" ? <p role="status" title={runtime.sectorClassification.reason}>{cardDisplayText(runtime.sectorClassification.reason, 240)} <button className="brand-text-button" type="button" onClick={reviewSuggestions}>Review Brand sector</button></p> : null}
      <p role="status">{runtime?.readiness.generationReady
        ? "Ready to generate content: audience, voice tone, content pillars and preferred topics are in place (visual direction is also needed for carousels and Reels)."
        : `Ready to find ideas is not the same as ready to generate content. Still needed to generate: ${(runtime?.readiness.generationGaps?.length ? runtime.readiness.generationGaps : ["voice tone", "content pillars", "preferred topics"]).join(", ")}.`}</p>
      <p className="brand-readiness-truth"><ShieldCheck aria-hidden="true"/>This readiness score always comes from real Brand evidence. Sample previews in Ideas or Insights never increase readiness.</p></> : null}
    </div>

    {runtime && readinessState.state !== "unavailable" ? <><div className="brand-review-card">
      <header><div><span><ListChecks aria-hidden="true"/>Human review</span><h2>Needs your confirmation</h2><p>Confirm only the details that materially improve idea search.</p></div><b>{reviewCount(fields)}</b></header>
      {audience.state !== "confirmed" ? <FieldReviewRow field={audience} expanded={editingField === audience.key} draft={editingField === audience.key ? fieldDraft : audience.value} setDraft={setFieldDraft} onEdit={() => startFieldEdit(audience)} onSave={() => saveField(audience)} onCancel={cancelEdit} saving={saving}/> : null}
      {content.state !== "confirmed" ? <FieldReviewRow field={content} expanded={editingField === content.key} draft={editingField === content.key ? fieldDraft : content.value} setDraft={setFieldDraft} onEdit={() => startFieldEdit(content)} onSave={() => saveField(content)} onCancel={cancelEdit} saving={saving}/> : null}
      {reviewCount(fields) === 0 ? <div className="brand-review-complete"><CheckCircle2 aria-hidden="true"/><span><strong>Everything important is confirmed.</strong><small>Kairo can use this Brand context.</small></span></div> : null}
      <ValueFirstPanel key={brandId ?? "no-brand"} brandId={brandId} brandName={brandName} websiteUrl={sources.find(source=>["url","website"].includes(source.type)&&source.sourceUrl)?.sourceUrl} fields={runtime?.brain ?? []} placesFallback={placesFallback} draftPlan={runtime?.draftPlan} cleanCount={cleanCount} onConfirmAll={onConfirmAllClean} onConfirmStep={onConfirmStep}/><To100Panel cleanCount={cleanCount} onConfirmAllClean={onConfirmAllClean} missingDeep={missingDeep} onSaveGuided={onSaveGuided} saving={saving} score={runtime?.readiness.brandIntelligenceScore ?? 0} receipts={(runtime?.brain ?? []).filter((f) => f.state === "confirmed").slice(0, 6).map((f) => `${f.fieldKey}: ${f.value}`)}/>
      <button className="brand-text-button" type="button" onClick={reviewSuggestions}>Review all brand details <ArrowRight aria-hidden="true"/></button>
    </div>

    <BrandGroundingPanel instagram={instagram} instagramAnalysis={instagramAnalysis} brandId={brandId} onRefreshed={() => window.setTimeout(() => window.location.reload(), 1200)} brandName={brandName} runtime={runtime} sources={sources} onOpenTab={onOpenTab}/>

    <div className="brand-daily-strip">
      <div><span><TrendingUp aria-hidden="true"/></span><p><strong>{runtime?.discoveryRun ? "Latest search result" : "Kairo has not searched yet"}</strong><small>{runtime?.discoveryRun ? formatTimestamp(runtime.discoveryRun.completedAt) : "The first search will populate this section."}</small></p></div>
      <dl><div><dt>Useful ideas</dt><dd>{runtime?.discoveryRun?.valuableDiscoveries ?? "—"}</dd></div><div><dt>New topic clusters</dt><dd>{runtime?.discoveryRun?.newTopicClusters ?? "—"}</dd></div><div><dt>Weak signals filtered</dt><dd>{runtime?.discoveryRun?.weakSignalsFiltered ?? "—"}</dd></div></dl>
      <Link href={`/discover${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}`}>View ideas <ChevronRight aria-hidden="true"/></Link>
    </div></> : null}
  </div>;
}

function DnaPanel({ fields, editingField, fieldDraft, setFieldDraft, startFieldEdit, saveField, confirmNoBoundaries, cancelEdit, saving, sectorError, sectorReview, sectorSaved, discoverHref, cleanCount, onConfirmAllClean }: { fields: BrandBrainField[]; editingField: string | null; fieldDraft: string; setFieldDraft: (value: string) => void; startFieldEdit: (field: BrandBrainField) => void; saveField: (field: BrandBrainField) => void; confirmNoBoundaries: (field: BrandBrainField) => void; cancelEdit: () => void; saving: boolean; sectorError: string; sectorReview: boolean; sectorSaved: boolean; discoverHref?: string; cleanCount: number; onConfirmAllClean: () => void }) {
  return <div id="brand-panel-dna" role="tabpanel" aria-labelledby="brand-tab-dna" className={`brand-section-panel${sectorReview ? " is-sector-review" : ""}`}>
    <header className="brand-section-header"><div><span><Brain aria-hidden="true"/>Your brand details</span><h2>Brand details</h2><p>Click any value to correct or confirm what Kairo uses for recommendations and creation.</p></div>{cleanCount ? <button className="brand-primary-button" type="button" onClick={onConfirmAllClean} disabled={saving} aria-busy={saving}>{saving ? <ProcessingSpark/> : <Check aria-hidden="true"/>}Confirm all {cleanCount} clean</button> : null}<div className="brand-legend"><span><i className="confirmed"/>Confirmed</span><span><i className="suggested"/>AI suggested</span><span><i className="review"/>Needs review</span></div></header>
    <div className="brand-field-table" role="list"><div className="brand-field-head" aria-hidden="true"><span>Brand context</span><span>Evidence</span><span>Status</span><span>Edit</span></div>{fields.map((field) => <BrandFieldRow key={field.key} field={field} editing={editingField === field.key} draft={editingField === field.key ? fieldDraft : field.value} setDraft={setFieldDraft} onEdit={() => startFieldEdit(field)} onSave={() => saveField(field)} onConfirmNone={field.key === "boundaries" && field.state !== "confirmed" ? () => confirmNoBoundaries(field) : undefined} onCancel={cancelEdit} saving={saving} sectorError={field.key === "sector" ? sectorError : undefined} sectorReview={field.key === "sector" && sectorReview} sectorSaved={field.key === "sector" && sectorSaved} discoverHref={field.key === "sector" ? discoverHref : undefined}/>)}</div>
  </div>;
}

function To100Panel({ cleanCount, onConfirmAllClean, missingDeep, onSaveGuided, saving, score, receipts = [] }: { cleanCount: number; onConfirmAllClean: () => void; missingDeep: ReturnType<typeof onboardingResidualFields>; onSaveGuided: (fieldKey: string, section: string, value: string) => void; saving: boolean; score: number; receipts?: string[] }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (score >= 100 && !cleanCount && !missingDeep.length) return <div className="brand-review-complete"><CheckCircle2 aria-hidden="true"/><span><strong>100% — Brand details complete.</strong><small>Every deep field is present and confirmed.</small></span></div>;
  return <section className="brand-to100" aria-label="Improve later">
    {receipts.length ? <p role="note"><strong>Confirmed receipts:</strong> {receipts.join(" · ")}</p> : null}
    <header><strong>Improve later</strong><small>{score}% now. Optional, never blocking your posts. Confirm clean suggestions in 1 tap, then add what only you know — Kairo never invents examples, never-say words or competitors.</small></header>
    {cleanCount ? <button className="brand-primary-button" type="button" onClick={onConfirmAllClean} disabled={saving} aria-busy={saving}>{saving ? <ProcessingSpark/> : <Check aria-hidden="true"/>}Confirm all {cleanCount} clean suggestion{cleanCount === 1 ? "" : "s"}</button> : null}
    {missingDeep.map((deep) => <div key={deep.fieldKey} className="brand-to100-step">
      <label htmlFor={`to100-${deep.fieldKey}`}><strong>{deep.label}</strong><small>{deep.prompt}</small></label>
      <textarea id={`to100-${deep.fieldKey}`} rows={2} placeholder={deep.placeholder} value={drafts[deep.fieldKey] ?? ""} onChange={(event) => setDrafts((d) => ({ ...d, [deep.fieldKey]: event.target.value }))}/>
      <div className="brand-editor-actions"><button type="button" disabled={saving || !(drafts[deep.fieldKey] ?? "").trim()} onClick={() => onSaveGuided(deep.fieldKey, deep.section, drafts[deep.fieldKey] ?? "")}>Save &amp; confirm</button>
      {deep.fieldKey === "boundaries.excluded-topics" ? <button type="button" disabled={saving} onClick={() => onSaveGuided(deep.fieldKey, deep.section, "No excluded topics")}>Confirm none</button> : null}</div>
    </div>)}
  </section>;
}

function DiscoveryPanel({ runtime, topics, brandId, onEditTopic, saving }: { runtime?: BrandBrainRuntimeData; topics: DiscoveryTopic[]; brandId?: string; onEditTopic: (topic: DiscoveryTopic) => void; saving: boolean }) {
  const excluded = runtime?.discoveryPlan?.excludedTopics ?? [];
  return <div id="brand-panel-discovery" role="tabpanel" aria-labelledby="brand-tab-discovery" className="brand-discovery-panel">
    <section className="brand-search-plan">
      <header><div><span><SearchCheck aria-hidden="true"/>{runtime?.discoveryRun ? "Current search plan" : runtime?.discoveryPlan?.state === "customized" ? "Customized search plan" : "Initial search plan"}</span><h2>{runtime?.discoveryRun ? "What Kairo is searching" : "What Kairo will search when it starts looking for ideas"}</h2><p>Topics you edit stay as you set them until you change them again.</p></div><div><span><CalendarClock aria-hidden="true"/><small>Plan revision</small><strong>{runtime?.discoveryPlan ? `v${runtime.discoveryPlan.revision}` : "Not created"}</strong></span></div></header>
      <div className="brand-topic-list">{topics.length ? topics.map((topic, index) => <TopicRow key={topic.id} topic={topic} index={index + 1} onEdit={() => onEditTopic(topic)} saving={saving}/>) : <div className="brand-review-complete"><CircleAlert aria-hidden="true"/><span><strong>No search topics yet.</strong><small>Confirm Content focus or add another source to improve the initial plan.</small></span></div>}</div>
      <footer><ShieldCheck aria-hidden="true"/><span><strong>Excluded topics</strong><small>{excluded.length ? excluded.join(", ") : "No explicit exclusions discovered yet."}</small></span></footer>
    </section>
    <aside className="brand-discovery-rail">
      <section><span><Brain aria-hidden="true"/>Brand details</span><ScoreBar label="Overall completeness" value={runtime?.readiness.brandIntelligenceScore ?? 0}/><ScoreBar label="Source-backed or confirmed" value={runtime?.readiness.evidenceCoverage ?? 0}/><ScoreBar label="Confirmed" value={confirmationScore(runtime)}/></section>
      <section className="brand-discovery-status"><span><SearchCheck aria-hidden="true"/>Search status</span><strong>{runtime?.hunterReady ? "Ready" : "Not ready"}</strong><p>{runtime?.hunterReady ? "Kairo has enough brand context for the first search. Searches run when you ask from Ideas." : "Confirm the missing brand details before Kairo uses this plan."}</p></section>
      <section><span><TrendingUp aria-hidden="true"/>Previous run</span>{runtime?.discoveryRun ? <dl><div><dt>Useful ideas</dt><dd>{runtime.discoveryRun.valuableDiscoveries}</dd></div><div><dt>Weak signals filtered</dt><dd>{runtime.discoveryRun.weakSignalsFiltered}</dd></div></dl> : <p>No search has been recorded yet.</p>}<Link href={`/discover${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}`}>View ideas <ArrowRight aria-hidden="true"/></Link></section>
    </aside>
  </div>;
}

function SourcesPanel({ runtime, sources, onAddSource, onRefresh, onSetStatus, saving, notice, brandId, recoveryUrl, onboardingSources }: {
  runtime?: BrandBrainRuntimeData; sources: BrandSourceUi[]; onAddSource: (url: string) => Promise<string | undefined>;
  onRefresh: (source: BrandSourceUi) => Promise<void>; onSetStatus: (source: BrandSourceUi) => void; saving: boolean; notice: string; brandId?: string; recoveryUrl?: string; onboardingSources: boolean;
}) {
  const pendingRecovery = recoveryUrl && !sources.some(source => source.sourceUrl === recoveryUrl) ? recoveryUrl : undefined;
  const [adding, setAdding] = useState(Boolean(pendingRecovery));
  const [url, setUrl] = useState(pendingRecovery ?? "");
  const [error, setError] = useState("");
  // Which source-learning wait is running, so the loader never appears for
  // unrelated saves (pause/enable, field edits) that share `saving`.
  const [submitting, setSubmitting] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (adding) inputRef.current?.focus(); }, [adding]);

  function closeForm() {
    setAdding(false);
    setUrl(pendingRecovery ?? "");
    setError("");
    requestAnimationFrame(() => addButton.current?.focus());
  }

  return <div id="brand-panel-sources" role="tabpanel" aria-labelledby="brand-tab-sources" className={`brand-section-panel${onboardingSources ? " is-onboarding-sources" : ""}`}>
    <header className="brand-section-header"><div><span><Globe2 aria-hidden="true"/>Evidence</span><h2>Brand sources</h2><p>Manage where Kairo learns this Brand. Publishing destinations remain separate.</p></div><button ref={addButton} className="brand-primary-button" type="button" aria-expanded={adding} aria-controls="brand-add-source" onClick={() => adding ? closeForm() : setAdding(true)} disabled={saving || !brandId} aria-busy={submitting || refreshingId !== null}>{saving ? <ProcessingSpark/> : <Plus aria-hidden="true"/>}Add source</button></header>
    {adding ? <form id="brand-add-source" className="brand-inline-editor" onSubmit={async event => {
      event.preventDefault();
      if (saving) return;
      setError("");
      setSubmitting(true);
      try {
        const failure = await onAddSource(url.trim());
        if (failure) { setError(failure); inputRef.current?.focus(); return; }
        closeForm();
      } finally {
        setSubmitting(false);
      }
    }}>
      <label htmlFor="brand-source-url">Public website or profile URL</label>
      <input id="brand-source-url" ref={inputRef} type="url" required maxLength={2048} value={url}
        placeholder="https://example.com/about" aria-invalid={Boolean(error)} aria-describedby={error ? "brand-source-help brand-source-error" : "brand-source-help"}
        onChange={event => { setUrl(event.target.value); setError(""); }}/>
      <p id="brand-source-help">Use a public HTTP(S) page that opens without signing in. Manage connected accounts in <Link href={`/settings?tab=channels&brand=${encodeURIComponent(brandId ?? "")}`}>Channels &amp; Publishing</Link>.</p>
      {error ? <p id="brand-source-error" role="alert">{error}</p> : null}
      <div className="brand-editor-actions"><button type="submit" disabled={saving} aria-busy={submitting}>{saving ? <><ProcessingSpark/>Saving and analyzing…</> : "Save source"}</button><button type="button" onClick={closeForm} disabled={saving}>Cancel</button></div>
      <BrandLearningLoader active={submitting} />
    </form> : null}
    <p className="brand-source-note" role="status" aria-live="polite">{notice}</p>
    <BrandLearningLoader active={refreshingId !== null} />
    <div className="brand-source-summary"><div><strong>{sources.filter((source) => source.status === "active").length}</strong><span>Active sources</span></div><div><strong>{runtime?.readiness.evidenceCoverage ?? 0}%</strong><span>Source-backed or confirmed</span></div><div><strong>{runtime?.updatedAt ? formatTimestamp(runtime.updatedAt) : "—"}</strong><span>Brand details updated</span></div></div>
    <div className="brand-source-list">{sources.length ? sources.map(source => {
      const Icon = sourceIcon(source);
      const publicLink = Boolean(source.sourceUrl && ["url", "website"].includes(source.type));
      const socialLink = publicLink && isSocialProfileUrl(source.sourceUrl);
      return <article key={source.id} aria-label={source.title}><span className="brand-source-icon"><Icon aria-hidden="true"/></span>
        <div><small>{publicLink ? "Public link" : source.type}</small><strong>{source.title}</strong>
          {source.sourceUrl ? <p><a href={source.sourceUrl} target="_blank" rel="noopener noreferrer">{source.detail}</a></p> : <p>{source.detail}</p>}</div>
        <span className="brand-source-sync"><small>Source record updated</small><strong>{source.synced}</strong></span>
        <span className="brand-source-health">{source.status === "active" ? <CheckCircle2 aria-hidden="true"/> : null}{source.status === "disabled" ? "Paused" : source.status}</span>
        <div className="brand-source-actions">
          {socialLink ? <small>{PUBLIC_SOCIAL_REFRESH_GUIDANCE}</small> : publicLink && source.status === "active" ? <button type="button" disabled={saving} aria-busy={refreshingId === source.id} onClick={async () => { setRefreshingId(source.id); try { await onRefresh(source); } finally { setRefreshingId(null); } }} aria-label={`Refresh ${source.title}`}>{refreshingId === source.id ? <ProcessingSpark/> : <RefreshCw aria-hidden="true"/>}{refreshingId === source.id ? "Analyzing…" : "Refresh"}</button> : <small>{source.status === "disabled" ? "Enable to refresh" : "Refresh unavailable for this source"}</small>}
          {source.status === "active" || source.status === "disabled" ? <button type="button" disabled={saving} onClick={() => onSetStatus(source)} aria-label={`${source.status === "active" ? "Pause" : "Enable"} ${source.title}`}>{source.status === "active" ? "Pause" : "Enable"}</button> : null}
        </div></article>;
    }) : <div className="brand-review-complete"><CircleAlert aria-hidden="true"/><span><strong>No sources yet.</strong><small>Add a public website or profile to build brand details.</small></span></div>}</div>
    <p className="brand-source-note"><ShieldCheck aria-hidden="true"/>Private notes stay inside this Brand. Credentials and provider details are never exposed here.</p>
  </div>;
}

function LearningPanel({ learnings, brandId }: { learnings: BrandLearningUi[]; brandId?: string }) {
  return <div id="brand-panel-learning" role="tabpanel" aria-labelledby="brand-tab-learning" className="brand-section-panel">
    <header className="brand-section-header"><div><span><BookOpenCheck aria-hidden="true"/>Operational memory</span><h2>Learning</h2><p>What Kairo has learned from repeated, evidence-backed content performance and will use next time.</p></div><Link className="brand-secondary-button" href={`/insights${brandId ? `?brand=${encodeURIComponent(brandId)}` : ""}`}>Open Insights <ArrowRight aria-hidden="true"/></Link></header>
    <div className="brand-learning-guardrail"><ShieldCheck aria-hidden="true"/><span><strong>Your confirmed brand details stay in charge.</strong><small>Performance learning may adjust ranking and recommendations, but it never silently overwrites confirmed Brand facts.</small></span></div>
    {learnings.length ? <div className="brand-learning-list">{learnings.map((learning) => <article key={learning.id}><span><Lightbulb aria-hidden="true"/></span><div><strong>{learning.title}</strong><p>{learning.detail}</p><small>{learning.evidence}</small></div><div><small>How Kairo uses this</small><strong>{learning.effect}</strong></div><span className="brand-learning-accepted"><Check aria-hidden="true"/>Accepted</span></article>)}</div> : <div className="brand-review-complete"><BookOpenCheck aria-hidden="true"/><span><strong>No performance learning yet.</strong><small>Learning appears after content is published, performance metrics are collected, and an evidence-backed pattern is accepted. Insights remains the place to inspect the underlying analytics.</small></span></div>}
  </div>;
}

function FieldReviewRow({ field, expanded, draft, setDraft, onEdit, onSave, onCancel, saving }: { field: BrandBrainField; expanded: boolean; draft: string; setDraft: (value: string) => void; onEdit: () => void; onSave: () => void; onCancel: () => void; saving: boolean }) {
  return <section className={`brand-review-row ${expanded ? "is-expanded" : ""}`}><header><span><UserRound aria-hidden="true"/><span><strong>{field.label}</strong><small>{field.description}</small></span></span><StateLabel field={field}/>{expanded ? <ChevronDown aria-hidden="true"/> : <button type="button" onClick={onEdit} aria-label={`Edit ${field.label}`}><ChevronRight aria-hidden="true"/></button>}</header>{expanded ? <div className="brand-inline-editor"><label htmlFor={`overview-${field.key}`}>{field.description}</label><textarea id={`overview-${field.key}`} value={draft} onChange={(event) => setFieldDraftOrNoop(setDraft, event.target.value)} rows={3}/><div className="brand-evidence"><small>Evidence</small><span>{field.evidence.map((item) => <i key={item} title={item}>{cardDisplayText(item, 160)}</i>)}</span><p>{field.origin ? `${originLabel(field.origin)} · ${confidenceLabel(field.confidence)}` : "Evidence unavailable"}</p></div><div className="brand-editor-actions"><button type="button" onClick={onSave} disabled={saving}>{saving ? "Saving…" : "Save & confirm"}</button><button type="button" onClick={onCancel} disabled={saving}>Cancel</button></div></div> : <p title={field.value}>{cardDisplayText(field.value, 320)}</p>}</section>;
}

function editableValue(value?: string) {
  return value === "Not known yet" ? "" : value ?? "";
}

function BrandFieldRow({ field, editing, draft, setDraft, onEdit, onSave, onConfirmNone, onCancel, saving, sectorError, sectorReview, sectorSaved, discoverHref }: { field: BrandBrainField; editing: boolean; draft: string; setDraft: (value: string) => void; onEdit: () => void; onSave: () => void; onConfirmNone?: () => void; onCancel: () => void; saving: boolean; sectorError?: string; sectorReview?: boolean; sectorSaved?: boolean; discoverHref?: string }) {
  const selectorRef = useRef<HTMLSelectElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const discoverRef = useRef<HTMLAnchorElement>(null);
  const wasEditing = useRef(false);
  const sector = field.key === "sector";
  useEffect(() => {
    if (!sector) return;
    if (editing) selectorRef.current?.focus();
    else if (wasEditing.current) (discoverRef.current ?? editRef.current)?.focus();
    wasEditing.current = editing;
  }, [editing, sector]);

  return <div className={`brand-field-row ${editing ? "is-editing" : ""}`} role="listitem">
    <div className="brand-field-value">
      <span><strong>{field.label}</strong><small>{field.description}</small></span>
      {editing ? sector
        ? <select ref={selectorRef} aria-label="Edit Brand sector" value={draft} onChange={(event) => setDraft(event.target.value)}><option value="">Choose a sector</option>{BRAND_SECTOR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
        : <textarea aria-label={`Edit ${field.label}`} value={draft} onChange={(event) => setDraft(event.target.value)} rows={2}/>
        : <p title={sector ? brandSectorLabel(field.value) : field.value}>{cardDisplayText(sector ? brandSectorLabel(field.value) : field.value, 320)}</p>}
      {sectorError && editing ? <p role="alert">{sectorError}</p> : null}
      {sectorSaved && !editing ? <p>Sector confirmed.{discoverHref ? "" : " Review the remaining requirements before finding ideas."}</p> : null}
    </div>
    <div className="brand-field-evidence">{field.evidence.map((item) => <span key={item} title={item}>{cardDisplayText(item, 160)}</span>)}{field.origin ? <small>{originLabel(field.origin)} · {confidenceLabel(field.confidence)} confidence — confirm to use</small> : null}</div>
    <StateLabel field={field}/>
    <div className="brand-field-actions">{editing ? <>
      <button className="save" type="button" onClick={onSave} disabled={saving || (sector && !draft)}><Check aria-hidden="true"/>{saving ? "Saving…" : sectorReview ? "Confirm sector" : "Save"}</button>
      <button type="button" onClick={onCancel} disabled={saving}><X aria-hidden="true"/>Cancel</button>
    </> : <>
      {onConfirmNone ? <button className="save" type="button" onClick={onConfirmNone} disabled={saving}><Check aria-hidden="true"/>Confirm none</button> : null}
      {discoverHref ? <Link className="brand-text-button" ref={discoverRef} href={discoverHref}>Go to Ideas <ArrowRight aria-hidden="true"/></Link> : null}
      <button ref={editRef} type="button" onClick={onEdit} aria-label={`Edit ${field.label}`}><Pencil aria-hidden="true"/></button>
    </>}</div>
  </div>;
}

function TopicRow({ topic, index, onEdit, saving }: { topic: DiscoveryTopic; index: number; onEdit: () => void; saving: boolean }) {
  return <article><span className="brand-topic-number">{index}</span><div className="brand-topic-main"><small>Topic</small><strong>{topic.name}</strong></div><div><small>Priority</small><strong className={`brand-priority ${topic.priority.toLowerCase()}`}><i/>{topic.priority}</strong></div><div><small>Target audience</small><strong>{topic.audience}</strong></div><button className="brand-topic-edit" type="button" onClick={onEdit} disabled={saving} title="Edit persisted search plan topic" aria-label={`Edit ${topic.name}`}><Pencil aria-hidden="true"/></button><div className="brand-topic-details"><small>Key search entities</small><span>{topic.entities.map((entity) => <i key={entity}>{entity}</i>)}</span><small>Likely sources</small><span>{topic.sources.map((source) => <i key={source}>{source}</i>)}</span></div></article>;
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const normalized = Math.max(0, Math.min(100, Math.round(value)));
  return <div className="brand-score-bar"><span><small>{label}</small><strong>{normalized}%</strong></span><progress value={normalized} max={100} aria-label={`${label} ${normalized}%`}/></div>;
}

function StateLabel({ field }: { field: BrandBrainField }) {
  const label = field.state === "confirmed" ? "Confirmed" : field.state === "suggested" ? "AI suggested" : "Needs review";
  return <span className={`brand-field-state ${field.state}`}><i/>{label}<TrustChip label={trustLabelForBrandField(field)}/></span>;
}

function confirmationScore(runtime?: BrandBrainRuntimeData): number {
  const active = runtime?.brain.filter((field) => field.state !== "stale") ?? [];
  if (!active.length) return 0;
  return Math.round(active.filter((field) => field.state === "confirmed").length / active.length * 100);
}

function sourceIcon(source: BrandSourceUi) {
  const value = `${source.type} ${source.sourceUrl ?? ""}`.toLowerCase();
  if (value.includes("instagram")) return Instagram;
  if (value.includes("linkedin")) return Linkedin;
  if (value.includes("youtube")) return Youtube;
  if (value.includes("note") || value.includes("document") || value.includes("pasted")) return FileText;
  return Globe2;
}

function originLabel(origin: BrandBrainField["origin"]): string {
  return origin === "user-confirmed" ? "User confirmed" : origin === "source-backed" ? "Source backed" : origin === "ai-inferred" ? "AI inferred" : "Unknown origin";
}

function confidenceLabel(confidence: BrandBrainField["confidence"]): string {
  return confidence === "high" ? "High confidence" : confidence === "medium" ? "Medium confidence" : confidence === "low" ? "Low confidence" : "Confidence not established";
}

function setFieldDraftOrNoop(setDraft: (value: string) => void, value: string): void {
  setDraft(value);
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
