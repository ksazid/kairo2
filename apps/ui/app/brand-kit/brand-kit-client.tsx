"use client";

import { BookOpen, ChevronRight, CircleAlert, Pencil, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { BRAND_KIT_SECTIONS, BRAND_PALETTE_ERROR, BRAND_PALETTE_FIELD, normalizeBrandPalette, projectBrandKit, type BrandKitField, type BrandKitSection } from "../../lib/brand-kit";
import type { BrandBrainRuntimeData } from "../../lib/brand-brain-runtime";
import ui from "../settings/settings-system.module.css";
import styles from "./brand-kit.module.css";

type View = "overview" | BrandKitSection;
const tabs: ReadonlyArray<{id: View; label: string}> = [{ id: "overview", label: "Overview" }, ...BRAND_KIT_SECTIONS];

export function BrandKitClient({ brandId, brandName, activation }: { brandId?: string; brandName: string; activation?: BrandBrainRuntimeData }) {
  const [view, setView] = useState<View>("overview");
  const [data, setData] = useState(activation);
  // Keep the version from when editing started; refreshing or changing tabs cannot silently change it.
  const [edit, setEdit] = useState<BrandKitField>();
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const fields = projectBrandKit(data);
  const paletteError = edit?.fieldKey === BRAND_PALETTE_FIELD && draft.trim() && !normalizeBrandPalette(draft) ? BRAND_PALETTE_ERROR : undefined;
  const firstSuggestion = fields.find(field => field.status === "Needs review");

  function switchView(next: View) {
    if (edit || saving) return;
    setView(next);
    setNotice(undefined);
  }
  function startEdit(field: BrandKitField) {
    setNotice(undefined);
    setEdit(field);
    setDraft(field.value);
  }
  async function save() {
    if (!edit || !brandId || !data || !draft.trim() || paletteError || saving) return;
    setSaving(true);
    setNotice(undefined);
    try {
      const response = await fetch("/api/brain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "edit-field", brandId, fieldKey: edit.fieldKey, section: edit.section, value: edit.fieldKey === BRAND_PALETTE_FIELD ? normalizeBrandPalette(draft) : draft.trim(), expectedVersion: edit.version ?? 0 }),
      });
      const result = await response.json() as BrandBrainRuntimeData & { error?: string };
      if (!response.ok || !Array.isArray(result.brain)) throw new Error(result.error ?? "Kairo could not confirm the change. Reload to check the saved value.");
      setData(result);
      setNotice({ text: `${edit.label} saved to your brand details.` });
      setEdit(undefined);
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Kairo could not save this field.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return <section id="brand-kit" className={ui.page} aria-label="Brand Kit">
    {(!brandId || !data) ? <p className={ui.runtimeNotice} role="status"><CircleAlert aria-hidden="true"/>{brandId ? "Kairo could not load your brand details. Reload before editing." : "Choose a Brand to open its kit."}</p> : <>
      <nav className={ui.tabs} aria-label="Brand Kit sections">{tabs.map(tab =>
        <button key={tab.id} type="button" aria-current={view === tab.id ? "page" : undefined} data-current={view === tab.id} className={styles.tab} disabled={Boolean(edit)} onClick={() => switchView(tab.id)}>{tab.label}</button>
      )}</nav>
      {notice ? <p className={ui.runtimeNotice} role={notice.error ? "alert" : "status"}>{notice.text}</p> : null}
      {view === "overview" ? <div className={ui.workspacePanel}>
        <section className={`${ui.summaryBand} ${styles.summary}`}>
          <span><BookOpen aria-hidden="true"/></span>
          <div><small>Brand guidelines</small><h2>{brandName}</h2><p>Review brand details from onboarding and fill in the missing details.</p></div>
          {firstSuggestion ? <button className={ui.primaryButton} onClick={() => { switchView(firstSuggestion.group); startEdit(firstSuggestion); }} type="button">Review suggestions</button> : null}
        </section>
        <div className={ui.twoColumns}>
          <section className={ui.formPanel}><header><h2>Brand guidelines</h2><p>Keep your brand information in one place.</p></header>
            {BRAND_KIT_SECTIONS.map(section => <div key={section.id} className={ui.actionRow}>
              <BookOpen aria-hidden="true"/><span><strong>{section.label}</strong><small>{section.detail}</small></span>
              <button onClick={() => switchView(section.id)} type="button" aria-label={`Open ${section.label}`}>Open<ChevronRight aria-hidden="true"/></button>
            </div>)}
          </section>
          <section className={ui.formPanel}><header><h2>Saved brand guidance</h2><p>Confirmed guidance saved for this brand.</p></header>
            {["audience.primary", "voice.tone", "identity.language", "content.visual-direction"].map(key => {
              const field = fields.find(item => item.fieldKey === key)!;
              return <div key={key} className={ui.actionRow}><ShieldCheck aria-hidden="true"/><span><strong>{field.label}</strong><small>{field.status === "Confirmed" ? field.value : "Not confirmed"}</small></span></div>;
            })}
            <footer className={styles.panelNote}>Changes don’t edit existing posts. Brand voice & facts still shows sources and readiness.</footer>
          </section>
        </div>
      </div> : <div className={ui.stackPanel}><section className={ui.formPanel} aria-label={tabs.find(tab => tab.id === view)?.label}>
        <header><h2>{tabs.find(tab => tab.id === view)?.label}</h2><p>{BRAND_KIT_SECTIONS.find(section => section.id === view)?.detail}.</p></header>
        {fields.filter(field => field.group === view).map(field => <div key={field.fieldKey} className={`${ui.editableRow} ${styles.field}`}>
          <BookOpen aria-hidden="true"/>
          <span><strong>{field.label}</strong>{field.help ? <small>{field.help}</small> : null}
            {edit?.fieldKey === field.fieldKey ? <textarea aria-label={field.label} aria-invalid={Boolean(paletteError)} aria-describedby={paletteError ? "brand-kit-palette-error" : undefined} autoFocus required value={draft} maxLength={10_000} disabled={saving} onChange={event => setDraft(event.currentTarget.value)}/> : <small className={styles.value}>{field.value || "Not set"}</small>}
          </span>
          {edit?.fieldKey === field.fieldKey ? <div>
            {paletteError ? <small id="brand-kit-palette-error">{paletteError}</small> : null}
            <button type="button" disabled={saving || !draft.trim() || Boolean(paletteError)} onClick={() => void save()}>{saving ? "Saving…" : "Save and confirm"}</button>
            <button type="button" disabled={saving} onClick={() => { setEdit(undefined); setNotice(undefined); }}>Cancel</button>
          </div> : <div><small>{field.status}</small><button className={ui.textButton} type="button" aria-label={`${field.value ? "Edit" : "Add"} ${field.label}`} disabled={Boolean(edit)} onClick={() => startEdit(field)}><Pencil aria-hidden="true"/>{field.value ? "Edit" : "Add"}</button></div>}
        </div>)}
      </section></div>}
    </>}
  </section>;
}
