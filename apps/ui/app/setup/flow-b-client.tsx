"use client";
import Link from "next/link";
import { useState } from "react";
import { Check } from "lucide-react";
import { flowBBlockedReason, flowBSteps, type FlowBField } from "../../lib/flow-b";
import { stableReviewFields } from "../../lib/brand-to-100";
// OLD PATH DISABLED 2026-12-21 (specificity wiring): unnamed residual
// count from onboardingResidualFields. Preserved, not deleted:
// import { onboardingResidualFields } from "../../lib/brand-to-100";
import { ValueFirstPanel } from "../value-first-panels";
import { confirmedStepMatches, contactReceiptFromFields, residualQueue, residualSkippedValue, type YesRightStep } from "../../lib/value-first";
import { INSTAGRAM_PROFESSIONAL_GUIDANCE, type InstagramConnectionStatus } from "../../lib/instagram-connection-status";

/** Flow B shell: one job per step, existing engines underneath.
 * Brand-keyed wrapper (fresh7457r2): fields/notice state is
 * per-brand; a brandId change remounts the inner client even if a
 * call site forgets key={brandId}. OLD PATH DISABLED: single
 * component, useState(initial) survived brand switches. */
export function FlowBClient(props: Parameters<typeof FlowBClientInner>[0]) {
  return <FlowBClientInner key={props.brandId ?? "no-brand"} {...props}/>;
}
function FlowBClientInner({ brandId, brandName, fields: initial, instagram, draftPlan }: {
  brandId?: string; brandName?: string; instagram?: InstagramConnectionStatus;
  draftPlan?: { ready: boolean; residuals: Array<{ slot: string; question: string }>; queuedResidualCount: number; drafts: Array<{ angle: string; headline: string }> };
  fields: Array<FlowBField & { section: string; version?: number }>;
}) {
  const [fields, setFields] = useState(initial);
  const [notice, setNotice] = useState("");
  const steps = flowBSteps({ brandId, fields });
  const reason = flowBBlockedReason({ brandId, fields });
  const brand = brandId ? `?brand=${encodeURIComponent(brandId)}` : "";

  async function confirmAll() {
    const clean = stableReviewFields(fields);
    if (!brandId || !clean.length) return;
    try {
      const res = await fetch("/api/brain", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "confirm-fields", brandId, fields: clean.map((f) => ({ fieldKey: f.fieldKey, section: f.section, value: f.value, ...(f.version ? { expectedVersion: f.version } : {}) })) }) });
      const body = await res.json().catch(() => null) as { brain?: typeof fields; error?: string } | null;
      if (!res.ok) throw new Error(body?.error ?? "Could not confirm. Try again.");
      if (body?.brain) setFields(body.brain);
      setNotice("Confirmed. Your first week is below.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Could not confirm. Try again."); }
  }

  /** Confirm exactly the field the owner said Yes to (explicit owner
   *  confirmation, not bulk clean-confirm which silently excluded junk
   *  audience/offer values and left the gate stale after Yes). */
  async function confirmStep(step: YesRightStep): Promise<boolean> {
    if (!brandId) return false;
    const res = await fetch("/api/brain", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "edit-field", brandId, fieldKey: step.fieldKey, section: step.section, value: step.value, ...(step.version ? { expectedVersion: step.version } : {}), ...(step.confirmationChannel ? { confirmationChannel: step.confirmationChannel } : {}), ...(step.explicitApproval ? { explicitApproval: true } : {}) }) });
    const body = await res.json().catch(() => null) as { brain?: typeof fields; error?: string } | null;
    if (!res.ok) throw new Error(body?.error ?? "Could not confirm. Try again.");
    if (!body?.brain?.some(row => row.fieldKey === step.fieldKey && row.state === "confirmed" && confirmedStepMatches(row.value, step.value))) {
      throw new Error("This answer still needs review. Refresh to see the saved value.");
    }
    setFields(body.brain);
    setNotice(`${step.label} confirmed.`);
    return true;
  }

  return <div className="flow-b">
    <header>
      <h1>{brandName ? `Set up ${brandName}` : "Set up your brand"}</h1>
      <p>Link first, Instagram optional. See 3 posts for your week before publishing — nothing publishes without your approval.</p>
    </header>
    <ol className="k-stepper" aria-label="Guided setup">
      {steps.map((s, i) => <li key={s.id} className={`is-${s.state}`}>
        <Link href={s.href} aria-current={s.state === "current" ? "step" : undefined}>
          <b aria-hidden="true">{s.state === "done" ? <Check size={14}/> : i + 1}</b>
          <span><strong>{s.label}</strong><small>{s.hint}</small></span>
        </Link>
      </li>)}
    </ol>
    {notice ? <p role="status">{notice}</p> : null}
    {!brandId ? <section className="k-card">
      <h2>Step 1 — link, and Instagram if you like</h2>
      <p>Paste your website link and Kairo learns your Brand DNA from it. Or connect Instagram first: Kairo analyses your recent authorised posts plus your highest-viewed and most-liked posts — voice, pillars, formats and best performers. No scraping, ever.</p>
      <p>Prefer not to connect? The website route works on its own; connecting is required later only to publish.</p>
      <div className="flow-b-actions"><Link className="k-btn" href="/brands/new">Add your brand link</Link><Link className="k-btn-secondary" href="/brands/new?connect=instagram">Connect Instagram (optional)</Link></div>
    </section> : <>
      <section className="k-card" aria-label="Confirm and first week">
        <h2>Steps 2–3 — review your facts, see your first week</h2>
        <p>Template suggestion sits inside each post. Use “Change design” on a post to open Template Studio.</p>
        <ValueFirstPanel key={brandId ?? "no-brand"} brandId={brandId} brandName={brandName} fields={fields} draftPlan={draftPlan}
          cleanCount={stableReviewFields(fields).length} onConfirmAll={confirmAll} onConfirmStep={confirmStep}
          onResidualSkip={(slot)=>setFields((prev)=>{
            // Canonical alias-expanded union (fresh 5abb322): a price
            // skip under one pack name must also cover the same
            // question under another pack, locally and after reload.
            // OLD PATH DISABLED: literal slot appended to first row.
            const value=residualSkippedValue(prev,slot);
            return [...prev.filter((f)=>f.fieldKey!=="content.residual-skipped"),
              {fieldKey:"content.residual-skipped",section:"content-strategy",value,state:"confirmed"} as typeof prev[number]];
          })}/>
        {reason ? <p className="flow-b-reason" role="note">{reason}</p> : null}
        {/* Residual queue (Slice 3): every unanswered slot named
            with honest taps label; answering in the panel confirms
            the field and regenerates drafts with the specifics. */}
        {/* Setup receipts always carry the persisted-field contact
            receipt (found/suggested/skipped/unknown, fresh 9133129
            0/5). OLD PATH DISABLED: receipts note only when residual
            questions remained, confirmed fields only, contact absent. */}
        <p role="note">{(()=>{const q=residualQueue(fields,{brandName});return q.openCount?`Straight path — ${q.tapsLabel}. Still to confirm: ${q.open.map((x)=>x.question).join(" ")} `:"";})()}Receipts: {[...fields.filter((f) => f.state === "confirmed").slice(0, 4).map((f) => `${f.fieldKey}: ${f.value}`), contactReceiptFromFields(fields).receipt].join(" · ")}</p>
      </section>
      <section className="k-card" aria-label="Connect last">
        <h2>Step 4 — connect only to publish</h2>
        <p>Your drafts are safe without connecting. If you connected Instagram earlier, Kairo already used your recent and best-performing authorised posts for Brand DNA; connect now only if you want Kairo to publish approved posts.</p>
        {instagram ? <p role="status"><strong>Instagram: {instagram.label}.</strong></p> : null}
        {instagram?.warning ? <p role="alert">{instagram.warning}</p> : null}
        <p><small>{INSTAGRAM_PROFESSIONAL_GUIDANCE}</small></p>
        <div className="flow-b-actions">
          <a className="k-btn" href={`/channels/instagram/start?brand=${encodeURIComponent(brandId)}&returnTo=${encodeURIComponent(`/setup?brand=${brandId}`)}`}>Connect Instagram</a>
          <Link className="k-btn-secondary" href={`/${brand}`}>Skip — open This week</Link>
          <Link className="k-btn-secondary" href={`/brand${brand}`}>All brand facts</Link>
        </div>
      </section>
    </>}
  </div>;
}
