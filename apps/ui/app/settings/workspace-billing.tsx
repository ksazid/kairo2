"use client";

import { useEffect, useState } from "react";
import styles from "./settings-system.module.css";

type BillingView = {
  mode: "off" | "sandbox"; status: "unavailable" | "none" | "pending" | "active" | "past_due" | "canceled";
  paidThrough: string | null; testEntitlement: boolean; checkoutAvailable: boolean;
  portalAvailable: boolean; cancelAtPeriodEnd: boolean;
};
const descriptions = {
  unavailable: "Not available", none: "No test subscription", pending: "Awaiting provider confirmation",
  active: "Active", past_due: "Payment needs attention", canceled: "Canceled",
} as const;

export function WorkspaceBilling({ workspaceId, owner }: { workspaceId: string | undefined; owner: boolean }) {
  const [view,setView] = useState<BillingView>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [version,setVersion] = useState(0);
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
  return <section className={styles.formPanel}>
    <header><h2>Plan &amp; billing</h2><p>{!owner ? "Only workspace owners can manage billing." : view?.mode === "sandbox"
      ? "Test mode only. No real charges or paid Kairo access." : view?.mode === "off"
        ? "Test billing is not enabled for this workspace. Kairo is not collecting payments."
        : error ? "Billing status is unavailable." : "Checking billing status…"}</p></header>
    {view?.mode === "sandbox" && owner ? <>
      <div className={styles.planRow}>
        <span><small>Test plan</small><strong>Pilot sandbox</strong></span>
        <span><small>Subscription</small><strong>{descriptions[view.status]}</strong></span>
      </div>
      <p>{view.testEntitlement ? "Test entitlement active." : "No active test entitlement."}
        {view.paidThrough ? ` Coverage through ${new Intl.DateTimeFormat("en",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(view.paidThrough))} (UTC).` : ""}
        {view.cancelAtPeriodEnd ? " Set to cancel at the end of the billing period." : ""}</p>
      {view.checkoutAvailable ? <button className={styles.outlineButton} type="button" disabled={busy} onClick={() => void open("checkout")}>
        {view.status === "pending" ? "Resume test checkout" : "Start test checkout"}</button> : null}
      {view.portalAvailable ? <button className={styles.outlineButton} type="button" disabled={busy} onClick={() => void open("portal")}>Manage test subscription</button> : null}
    </> : null}
    {owner && (error || view?.status === "pending") ? <button className={styles.outlineButton} type="button" disabled={busy} onClick={() => setVersion(v=>v+1)}>Refresh billing status</button> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}
