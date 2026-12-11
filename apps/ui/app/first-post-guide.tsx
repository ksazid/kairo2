"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { firstPostDismissedKey, firstPostProgress, type FirstPostStep } from "../lib/onboarding";

/**
 * Guided, skippable, resumable first-post checklist. Completion comes from
 * real workspace state (passed in); dismissal is remembered per brand and
 * the guide can be reopened any time with ?setup=1 on Home.
 */
export function FirstPostGuide({ brandId, steps, force = false }: { brandId: string; steps: FirstPostStep[]; force?: boolean }) {
  const [dismissed, setDismissed] = useState(!force);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setDismissed(!force && window.localStorage.getItem(firstPostDismissedKey(brandId)) === "1");
    } catch { setDismissed(!force); }
    setReady(true);
  }, [brandId, force]);

  if (!ready || dismissed) return null;
  const progress = firstPostProgress(steps);

  function skip() {
    try { window.localStorage.setItem(firstPostDismissedKey(brandId), "1"); } catch { /* still hide for this visit */ }
    setDismissed(true);
  }

  return <section className="first-post-guide" aria-labelledby="first-post-title">
    <header>
      <div>
        <h2 id="first-post-title">Your first post, in about five minutes</h2>
        <p>Five short steps. Nothing is published without your approval, and you can leave and pick up where you left off.</p>
      </div>
      <button type="button" className="first-post-skip" onClick={skip}><X aria-hidden="true"/>Skip for now</button>
    </header>
    <div className="first-post-progress" role="progressbar" aria-label="First post progress" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
      <span style={{ width: `${(progress.done / progress.total) * 100}%` }}/>
    </div>
    <p className="first-post-count">{progress.done} of {progress.total} done{progress.next ? <> · Next: <strong>{progress.next.title}</strong></> : null}</p>
    <ol className="first-post-steps">
      {steps.map((step, index) => <li key={step.id} className={step.done ? "is-done" : progress.next?.id === step.id ? "is-next" : ""}>
        <span className="first-post-marker" aria-hidden="true">{step.done ? <Check/> : index + 1}</span>
        <div>
          <strong>{step.title}{step.done ? <span className="sr-only"> (done)</span> : null}</strong>
          <p>{step.detail}</p>
        </div>
        <Link href={step.href}>{step.action}</Link>
      </li>)}
    </ol>
  </section>;
}
