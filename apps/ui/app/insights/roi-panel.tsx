"use client";

import { useEffect, useMemo, useState } from "react";
import { buildRoiReport, roiReportCsv, type RoiInput } from "@kairo/domain/billing-roi";
import styles from "./roi-panel.module.css";

/**
 * ROI report v1: enquiries, leads and spend are owner-counted (Kairo cannot
 * attribute an enquiry to a post automatically); approval and publish counts
 * are seeded from recorded content and stay editable. Nothing is sent
 * anywhere — inputs persist only in this browser, export is a local CSV.
 */
export function RoiPanel({ brandName, seeded }: {
  brandName?: string;
  seeded: { draftsReviewed: number; draftsApproved: number; publishAttempts: number; publishSucceeded: number };
}) {
  const storageKey = `kairo-roi:${brandName ?? "brand"}`;
  const [input, setInput] = useState<RoiInput>({
    periodLabel: "Last 30 days", enquiries: 0, leads: 0, spendEur: 0, ...seeded,
  });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<RoiInput>;
        // Recorded counts only grow: a stale saved 0 (from before any
        // review was recorded) must not mask the seeded real counts.
        const recorded = (key: keyof typeof seeded) =>
          Math.max(Number(parsed[key]) || 0, seeded[key]);
        setInput(current => ({ ...current, ...parsed,
          draftsReviewed: recorded("draftsReviewed"),
          draftsApproved: recorded("draftsApproved"),
          publishAttempts: recorded("publishAttempts"),
          publishSucceeded: recorded("publishSucceeded"),
        }));
      }
    } catch { /* private mode / corrupt value: keep seeded defaults */ }
    setLoaded(true);
    // Load once per brand; seeded counts must not overwrite owner edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  useEffect(() => {
    if (!loaded) return;
    try { window.localStorage.setItem(storageKey, JSON.stringify(input)); } catch { /* ignore */ }
  }, [input, loaded, storageKey]);

  const report = useMemo(() => buildRoiReport(input), [input]);
  const set = (key: keyof RoiInput) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setInput(current => ({ ...current, [key]: key === "periodLabel" ? event.target.value : Number(event.target.value) }));
  const downloadCsv = () => {
    const blob = new Blob([roiReportCsv(report)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "kairo-roi-report.csv"; anchor.click();
    URL.revokeObjectURL(url);
  };
  const pct = (value: number | null) => value === null ? "n/a" : `${Math.round(value * 100)}%`;
  const eur = (value: number | null) => value === null ? "n/a" : `€${value.toFixed(2)}`;

  const fields: Array<{ key: keyof RoiInput; label: string; hint: string; step?: string }> = [
    { key: "enquiries", label: "Enquiries", hint: "DMs, calls, WhatsApp, walk-ins you counted" },
    { key: "leads", label: "Leads", hint: "Enquiries with buying intent" },
    { key: "spendEur", label: "Spend (€)", hint: "Plan + any ad spend in the period", step: "0.01" },
    { key: "draftsReviewed", label: "Drafts reviewed", hint: "Seeded from your content; editable" },
    { key: "draftsApproved", label: "Drafts approved", hint: "Seeded from your content; editable" },
    { key: "publishAttempts", label: "Publish attempts", hint: "Seeded from recorded publishes; editable" },
    { key: "publishSucceeded", label: "Published successfully", hint: "Seeded from recorded publishes; editable" },
  ];

  return <section className={styles.panel} aria-label="ROI report">
    <header>
      <h2>ROI report{brandName ? ` · ${brandName}` : ""}</h2>
      <p>What social brought in, in enquiries and leads — not just reach. Enquiries, leads and spend
        are counted by you; Kairo does not attribute them to posts automatically, so treat this as
        your own ledger, not a promise.</p>
    </header>
    <div className={styles.inputs}>
      <label>Period
        <input value={input.periodLabel} onChange={set("periodLabel")} placeholder="e.g. December 2026" />
        <small>Label for this report and its CSV</small>
      </label>
      {fields.map(field => <label key={field.key}>{field.label}
        <input type="number" min={0} step={field.step ?? "1"} inputMode="decimal"
          value={input[field.key] as number} onChange={set(field.key)} />
        <small>{field.hint}</small>
      </label>)}
    </div>
    <dl className={styles.metrics}>
      <div><dt>Cost per lead</dt><dd>{eur(report.costPerLeadEur)}<small>{report.leads} leads · €{report.spendEur.toFixed(2)} spend</small></dd></div>
      <div><dt>Cost per enquiry</dt><dd>{eur(report.costPerEnquiryEur)}<small>{report.enquiries} enquiries</small></dd></div>
      <div><dt>Enquiry → lead</dt><dd>{pct(report.enquiryToLeadRate)}<small>share with buying intent</small></dd></div>
      <div><dt>Approval rate</dt><dd>{pct(report.approvalRate)}<small>drafts you approved</small></dd></div>
      <div><dt>Publish success</dt><dd>{pct(report.publishSuccessRate)}<small>{report.publishedPosts} posts live</small></dd></div>
      <div><dt>Leads / published post</dt><dd>{report.leadsPerPublishedPost ?? "n/a"}<small>manual counts, not attribution</small></dd></div>
    </dl>
    <p className={styles.verdict} role="status">{report.verdict}</p>
    {report.warnings.map(warning => <p key={warning} className={styles.warning} role="alert">{warning}</p>)}
    <div className={styles.actions}>
      <button type="button" onClick={downloadCsv}>Download CSV</button>
      <button type="button" className={styles.secondary}
        onClick={() => setInput({ periodLabel: "Last 30 days", enquiries: 0, leads: 0, spendEur: 0, ...seeded })}>
        Reset to recorded counts
      </button>
    </div>
  </section>;
}
