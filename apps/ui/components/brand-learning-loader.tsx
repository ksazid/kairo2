"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { KairoSpark } from "./kairo-spark";

/**
 * Waiting state for the two moments Kairo reads a public link to learn a
 * brand: adding a brand during onboarding, and adding/refreshing a brand
 * source. The backend reports no intermediate stages, so the steps advance
 * on a timer and then hold on the final step until the request settles —
 * they describe the work in progress, not measured completion.
 */
export const BRAND_LEARNING_STEPS = ["Reading site", "Learning products", "Saving your brand facts"] as const;

export const BRAND_LEARNING_STEP_MS = 1600;

/** Step shown after `elapsedMs` of waiting; capped at the final step. */
export function brandLearningStepIndex(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.min(Math.floor(elapsedMs / BRAND_LEARNING_STEP_MS), BRAND_LEARNING_STEPS.length - 1);
}

export function BrandLearningLoader({ active, label = "Learning your brand", fullPage = false }: { active: boolean; label?: string; fullPage?: boolean }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!active) {
      setStep(0);
      return;
    }
    setStep(0);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const next = brandLearningStepIndex(Date.now() - startedAt);
      setStep(next);
      if (next >= BRAND_LEARNING_STEPS.length - 1) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;

  const current = BRAND_LEARNING_STEPS[step] ?? BRAND_LEARNING_STEPS[0];

  if (fullPage) {
    return (
      <div className="kairo-processing-page" role="status" aria-live="polite" aria-label={label}>
        <div className="kairo-processing-inner">
          <div className="kairo-intelligence-stage" aria-hidden="true">
            <KairoSpark size={96} className="kairo-intelligence-spark" />
            <span className="kairo-intelligence-word is-audience">Audience</span>
            <span className="kairo-intelligence-word is-offer">Offer</span>
            <span className="kairo-intelligence-word is-voice">Voice</span>
            <span className="kairo-intelligence-card is-post"><i /><b>Post</b></span>
            <span className="kairo-intelligence-card is-carousel"><i /><b>Carousel</b><em>•••</em></span>
            <span className="kairo-intelligence-card is-reel"><i>▶</i><b>Reel</b></span>
          </div>
          <h2>Building your brand profile</h2>
          <p>Reading your public website and preparing your first brand profile…</p>
          <div className="kairo-processing-chips" aria-hidden="true">
            <span><b>✓</b> Sector</span><span><b>✓</b> Products &amp; prices</span><span>Voice…</span>
          </div>
          <ol className="brand-learning-steps kairo-processing-steps">
            {BRAND_LEARNING_STEPS.map((name, index) => {
              const state = index < step ? "done" : index === step ? "active" : "todo";
              return (
                <li key={name} data-state={state} aria-current={state === "active" ? "step" : undefined}>
                  <span className="brand-learning-step-marker" aria-hidden="true">{state === "done" ? <Check /> : <i />}</span>
                  <span>{name}</span>
                </li>
              );
            })}
          </ol>
          <div className="brand-learning-progress kairo-processing-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={BRAND_LEARNING_STEPS.length} aria-valuenow={step + 1} aria-valuetext={`${current} — step ${step + 1} of ${BRAND_LEARNING_STEPS.length}`}>
            <i style={{ width: `${((step + 1) / BRAND_LEARNING_STEPS.length) * 100}%` }} aria-hidden="true" />
          </div>
          <p className="brand-learning-loader-note">Step {step + 1} of {BRAND_LEARNING_STEPS.length} · {current} — keep this tab open.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="brand-learning-loader">
      <div className="brand-learning-loader-head">
        <span className="brand-learning-spinner" aria-hidden="true" />
        <strong>{label}</strong>
        <span className="brand-learning-loader-count">Step {step + 1} of {BRAND_LEARNING_STEPS.length}</span>
      </div>
      <div
        className="brand-learning-progress"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={BRAND_LEARNING_STEPS.length}
        aria-valuenow={step + 1}
        aria-valuetext={`${current} — step ${step + 1} of ${BRAND_LEARNING_STEPS.length}`}
      >
        <i style={{ width: `${((step + 1) / BRAND_LEARNING_STEPS.length) * 100}%` }} aria-hidden="true" />
      </div>
      <ol className="brand-learning-steps">
        {BRAND_LEARNING_STEPS.map((name, index) => {
          const state = index < step ? "done" : index === step ? "active" : "todo";
          return (
            <li key={name} data-state={state} aria-current={state === "active" ? "step" : undefined}>
              <span className="brand-learning-step-marker" aria-hidden="true">
                {state === "done" ? <Check /> : <i />}
              </span>
              <span>{name}</span>
            </li>
          );
        })}
      </ol>
      <p className="brand-learning-loader-note">This can take a little while. Keep this tab open.</p>
    </div>
  );
}
