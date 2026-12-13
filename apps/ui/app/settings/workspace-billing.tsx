"use client";

import { useEffect, useMemo, useState } from "react";
import {
  QUOTA_LABELS, SANDBOX_PLANS, checkQuota, planById, usageMeters,
  type PlanId, type QuotaKey, type Usage,
} from "@kairo/domain/billing-roi";
import styles from "./settings-system.module.css";
import billing from "./workspace-billing.module.css";

type BillingView = {
  mode: "off" | "sandbox"; status: "unavailable" | "none" | "pending" | "active" | "past_due" | "canceled";
  paidThrough: string | null; testEntitlement: boolean; checkoutAvailable: boolean;
  portalAvailable: boolean; cancelAtPeriodEnd: boolean;
};
const descriptions = {
  unavailable: "Not available", none: "No test subscription", pending: "Awaiting provider confirmation",
  active: "Active", past_due: "Payment needs attention", canceled: "Canceled",
} as const;

/**
 * Plan & billing (sandbox). Shows Pilot/Growth/SaaS plans, quotas and usage
 * meters as a preview: prices are indicative, no card is collected here, and
 * picking a plan below changes nothing on the account. The only checkout is
 * the existing Stripe test-mode flow for enabled test workspaces.
 */
export function WorkspaceBilling({ workspaceId, owner, brandCount = 0 }: { workspaceId: string | undefined; owner: boolean; brandCount?: number }) {
  const [view,setView] = useState<BillingView>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [version,setVersion] = useState(0);
  const [previewPlanId,setPreviewPlanId] = useState<PlanId>("pilot");
  // Seed Brands from the real active count (duplicates/test Brands included)
  // so usage never claims 0 of 1 while the workspace holds dozens.
  const [usage,setUsage] = useState<Usage>({ brands: brandCount });
  useEffect(() => { setUsage(current => ({ ...current, brands: brandCount })); }, [brandCount]);
  useEffect(() => {
    if (!workspaceId || !owner) return;
    const c = new AbortController();
    fetch("/api/settings/workspace?action=billing&workspaceId="+encodeURIComponent(workspaceId),{signal:c.signal,cache:"no-store"})
      .then(async response => {
        if (!response.ok) throw new Error();
        const body = await response.json() as BillingView;
        if (body.mode !== "off" && body.mode !== "sandbox") throw new Error();
        if (!c.signal.aborted) { setView(body); setError(""); }
      }).catch(() => { if (!c.signal.aborted) setError("Could not check billing. Try again."); });
    return () => c.abort();
  },[workspaceId,owner,version]);
  async function open(action:"checkout"|"portal") {
    if (busy || !workspaceId || !owner || view?.mode !== "sandbox") return;
    setError(""); setBusy(true);
    try {
      const response = await fetch("/api/settings/workspace",{method:"POST",
        headers:{"content-type":"application/json"},body:JSON.stringify({action:"billing-"+action,workspaceId})});
      const result = await response.json() as {url?:string;error?:string};
      if (!response.ok || !result.url) throw new Error(result.error ?? "Could not open test billing.");
      const destination = new URL(result.url);
      if (destination.protocol !== "https:" || destination.hostname !== (action === "checkout" ? "checkout.stripe.com" : "billing.stripe.com") ||
          destination.username || destination.password || destination.port) throw new Error("Unexpected billing link.");
      window.location.assign(destination.href);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open test billing.");
      setBusy(false);
    }
  }
  const previewPlan = planById(previewPlanId);
  const meters = useMemo(() => usageMeters(previewPlan, usage), [previewPlan, usage]);
  return <section className={styles.formPanel}>
    <header><h2>Plan &amp; billing</h2><p>{!owner ? "Only workspace owners can manage billing. Plans below are a sandbox preview." : view?.mode === "sandbox"
      ? "Test mode only. No real charges or paid Kairo access."
      : view?.mode === "off"
        ? "Test billing is not enabled for this workspace. Kairo is not collecting payments."
        : error ? "Billing status is unavailable." : "Checking billing status…"}</p></header>
    <p className={billing.sandboxNote}>
      Sandbox preview — prices are indicative pilot pricing, no card is collected, and selecting a plan
      here does not change your account or unlock anything. Real billing is not live.
    </p>
    <div className={billing.plans} role="group" aria-label="Sandbox plans">
      {SANDBOX_PLANS.map(plan => <button key={plan.id} type="button" className={billing.planCard}
        data-selected={plan.id === previewPlanId} aria-pressed={plan.id === previewPlanId}
        onClick={() => setPreviewPlanId(plan.id)}>
        <span className={billing.previewTag}>{plan.id === previewPlanId ? "Previewing quotas" : "Preview quotas"}</span>
        <h3>{plan.name}<span>€{plan.indicativeMonthlyEur}/mo*</span></h3>
        <p>{plan.summary}</p>
        <ul>{(Object.keys(QUOTA_LABELS) as QuotaKey[]).map(key =>
          <li key={key}><span>{QUOTA_LABELS[key]}</span><strong>{plan.quotas[key].toLocaleString("en")}</strong></li>)}</ul>
      </button>)}
    </div>
    <div className={billing.usage}>
      <h3>Usage on {previewPlan.name} (preview)</h3>
      <p>Brands starts from your actual {brandCount} active Brand{brandCount === 1 ? "" : "s"} in this
        workspace (duplicate and test Brands included — archive them under Brands below to bring the
        count down). Other numbers are typed by you. This is a local preview only — Kairo does not
        enforce these quotas or store these numbers yet.</p>
      {meters.map(meter => {
        const decision = checkQuota(previewPlan, usage, meter.key);
        return <div key={meter.key} className={billing.meter}>
          <label htmlFor={`usage-${meter.key}`}>{meter.label}
            <small>{meter.used.toLocaleString("en")} of {meter.limit.toLocaleString("en")} · {meter.remaining.toLocaleString("en")} left</small>
          </label>
          <input id={`usage-${meter.key}`} type="number" min={0} inputMode="numeric"
            value={usage[meter.key] ?? 0} aria-label={`${meter.label} used`}
            onChange={event => setUsage(current => ({ ...current, [meter.key]: Number(event.target.value) }))} />
          <div className={billing.bar} data-status={meter.status} role="progressbar"
            aria-label={meter.label} aria-valuemin={0} aria-valuemax={meter.limit} aria-valuenow={Math.min(meter.used, meter.limit)}>
            <i style={{ width: `${Math.min(100, meter.percentUsed)}%` }} />
          </div>
          {meter.status !== "ok" ? <span className={billing.meterNote} data-status={meter.status} role="status">
            {meter.status === "over"
              ? `Over quota — ${decision.reason}`
              : `${meter.percentUsed}% used. ${decision.allowed ? "One more still fits." : decision.reason}`}
          </span> : null}
        </div>;
      })}
    </div>
    {view?.mode === "sandbox" && owner ? <>
      <div className={styles.planRow}>
        <span><small>Test plan</small><strong>Pilot sandbox</strong></span>
        <span><small>Subscription</small><strong>{descriptions[view.status]}</strong></span>
      </div>
      <p className={billing.sandboxNote}>{view.testEntitlement ? "Test entitlement active." : "No active test entitlement."}
        {view.paidThrough ? ` Coverage through ${new Intl.DateTimeFormat("en",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(view.paidThrough))} (UTC).` : ""}
        {view.cancelAtPeriodEnd ? " Set to cancel at the end of the billing period." : ""}</p>
      <div className={billing.actions}>
        {view.checkoutAvailable ? <button className={styles.outlineButton} type="button" disabled={busy} onClick={() => void open("checkout")}>
          {view.status === "pending" ? "Resume test checkout" : "Start test checkout"}</button> : null}
        {view.portalAvailable ? <button className={styles.outlineButton} type="button" disabled={busy} onClick={() => void open("portal")}>Manage test subscription</button> : null}
      </div>
    </> : null}
    {owner && (error || view?.status === "pending") ? <div className={billing.actions}>
      <button className={styles.outlineButton} type="button" disabled={busy} onClick={() => setVersion(v=>v+1)}>Refresh billing status</button></div> : null}
    {error ? <p role="alert" className={billing.sandboxNote}>{error}</p> : null}
    <p className={billing.sandboxNote}>* Indicative sandbox pricing in EUR, before any taxes or terms.
      Confirm final pricing before real billing is enabled.</p>
  </section>;
}
