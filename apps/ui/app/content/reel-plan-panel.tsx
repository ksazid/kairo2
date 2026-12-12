"use client";

import { useId, useMemo, useState } from "react";
import {
  CAPTION_SAFE_ZONE, captionPhrases, manualAttachPackage, REEL_AUDIO_LANES,
  REEL_CHECKLIST_ITEMS, REEL_DURATIONS, REEL_TEMPLATES, reelLane, reelLaneHealth,
  reelPlanIssues, reelTemplate, type ReelAuthMethod, type ReelPlan,
} from "@kairo/domain/reel-plan";

/**
 * Native Reel plan (backlog P0-1/P0-2): audio licence lane + connection
 * health, niche template shot list, editable on-screen captions, and the
 * hook/cover checklist. Saved beside the caption on the exact version, so
 * approval locks the licence record too. No trending data is invented and
 * no chart song is ever downloaded or baked in.
 */
export function ReelPlanPanel({ plan, onChange, caption, authMethod, disabled = false }: {
  plan: ReelPlan;
  onChange: (plan: ReelPlan) => void;
  caption: string;
  authMethod?: ReelAuthMethod;
  disabled?: boolean;
}) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  const lane = reelLane(plan.audioLane);
  const health = reelLaneHealth(plan, authMethod);
  const issues = useMemo(() => reelPlanIssues(plan, authMethod), [plan, authMethod]);
  const template = reelTemplate(plan.templateId);
  const phrases = useMemo(() => captionPhrases(plan.overlayCaptions), [plan.overlayCaptions]);
  const set = (patch: Partial<ReelPlan>) => onChange({ ...plan, ...patch });

  async function copyPackage() {
    try {
      await navigator.clipboard.writeText(manualAttachPackage(plan, caption));
      setCopied(true);
    } catch { setCopied(false); }
  }

  return (
    <section className="reel-plan" aria-labelledby={`${id}-heading`}>
      <div className="reel-plan-head">
        <h2 id={`${id}-heading`}>Native Reel plan</h2>
        <span className="reel-plan-chip">{lane.adsLabel}</span>
      </div>
      <p className="reel-plan-intro">
        Sound, captions and cover — planned before approval, saved with this
        version. Kairo never downloads or bakes in chart songs.
      </p>

      <fieldset className="reel-plan-lanes" disabled={disabled}>
        <legend>Audio lane — how this Reel gets its sound</legend>
        {REEL_AUDIO_LANES.map((option) => (
          <label key={option.id} className={`reel-lane${plan.audioLane === option.id ? " selected" : ""}`}>
            <input type="radio" name={`${id}-lane`} value={option.id}
              checked={plan.audioLane === option.id}
              onChange={() => set({ audioLane: option.id })} />
            <span className="reel-lane-body">
              <strong>{option.label}</strong>
              <small>{option.licence}</small>
              <small className="reel-lane-ads">{option.adsLabel}</small>
            </span>
          </label>
        ))}
      </fieldset>

      <p className={`reel-plan-health health-${health.state}`} role="status">{health.message}</p>
      <p className="reel-plan-instruction">{lane.instruction}</p>

      <fieldset className="reel-plan-fields" disabled={disabled}>
        <legend>Licence record for this version</legend>
        <label>
          {plan.audioLane === "original" ? "Original audio name"
            : plan.audioLane === "manual-trend-attach" ? "Exact Instagram audio name"
            : "Track title"}
          <input value={plan.trackTitle} maxLength={200}
            placeholder={plan.audioLane === "original" ? "e.g. Morning ride voiceover" : "Exact title as it appears in Instagram"}
            onChange={(event) => set({ trackTitle: event.target.value })} />
        </label>
        {plan.audioLane !== "original" ? (
          <label>Artist
            <input value={plan.trackArtist} maxLength={200}
              onChange={(event) => set({ trackArtist: event.target.value })} />
          </label>
        ) : null}
        {plan.audioLane === "meta-sound-collection" || plan.audioLane === "licensed-stock" ? (
          <label>{plan.audioLane === "licensed-stock" ? "Catalogue track ID" : "Meta audio ID (if known)"}
            <input value={plan.trackId} maxLength={200}
              onChange={(event) => set({ trackId: event.target.value })} />
          </label>
        ) : null}
        {plan.audioLane === "licensed-stock" ? (
          <label>Licence ID (required)
            <input value={plan.licenceId} maxLength={200} required
              placeholder="From your stock library receipt"
              onChange={(event) => set({ licenceId: event.target.value })} />
          </label>
        ) : null}
        {plan.audioLane === "manual-trend-attach" ? (
          <label>Instagram audio link (if you have it)
            <input value={plan.audioLink} maxLength={500} inputMode="url"
              placeholder="https://www.instagram.com/reels/audio/…"
              onChange={(event) => set({ audioLink: event.target.value })} />
          </label>
        ) : null}
        <div className="reel-plan-volumes">
          <label>Music volume <span>{plan.musicVolume}</span>
            <input type="range" min={0} max={100} value={plan.musicVolume}
              aria-label="Music volume"
              onChange={(event) => set({ musicVolume: Number(event.target.value) })} />
          </label>
          <label>Video / voice volume <span>{plan.videoVolume}</span>
            <input type="range" min={0} max={100} value={plan.videoVolume}
              aria-label="Video volume"
              onChange={(event) => set({ videoVolume: Number(event.target.value) })} />
          </label>
        </div>
      </fieldset>

      {plan.audioLane === "manual-trend-attach" ? (
        <div className="reel-plan-package">
          <h3>Manual-attach package</h3>
          <p>Copy this for whoever posts from the phone — under 2 minutes, exact audio, caption included.</p>
          <pre>{manualAttachPackage(plan, caption)}</pre>
          <button type="button" className="reel-plan-button" onClick={() => void copyPackage()}>
            {copied ? "Copied" : "Copy posting package"}
          </button>
        </div>
      ) : null}

      <fieldset className="reel-plan-fields" disabled={disabled}>
        <legend>Template, hook and captions</legend>
        <label>Template
          <select value={plan.templateId} aria-label="Reel template"
            onChange={(event) => set({ templateId: event.target.value as ReelPlan["templateId"] })}>
            <option value="">No template — free-form</option>
            {REEL_TEMPLATES.map((option) => (
              <option key={option.id} value={option.id}>{option.label} — {option.niches}</option>
            ))}
          </select>
        </label>
        <div className="reel-plan-durations" role="group" aria-label="Target length">
          {REEL_DURATIONS.map((seconds) => (
            <button key={seconds} type="button" disabled={disabled}
              aria-pressed={plan.durationSeconds === seconds}
              className={plan.durationSeconds === seconds ? "selected" : ""}
              onClick={() => set({ durationSeconds: seconds })}>{seconds}s</button>
          ))}
        </div>
        {template ? (
          <div className="reel-template">
            <p><strong>Hook:</strong> {template.hook}</p>
            <p><strong>Film these clips:</strong></p>
            <ol>{template.shotList.map((shot) => <li key={shot}>{shot}</li>)}</ol>
            <p><strong>Pacing:</strong> {template.pacing}</p>
            <p><strong>End card:</strong> {template.ctaEndCard}</p>
            <p><strong>Cover:</strong> {template.cover}</p>
            <p className="reel-template-upload">
              Upload the finished MP4 with the footage control on this page —
              real client footage beats AI video for trust.
            </p>
          </div>
        ) : null}
        <label>Hook text (first 2 seconds, on screen)
          <input value={plan.hookText} maxLength={120}
            placeholder="8 words or fewer, readable muted"
            onChange={(event) => set({ hookText: event.target.value })} />
        </label>
        <label>On-screen captions (editable)
          <textarea value={plan.overlayCaptions} maxLength={2000} rows={3}
            placeholder="Type what is said, or the words viewers must read muted. Kairo splits it into 3–5 word phrases."
            onChange={(event) => set({ overlayCaptions: event.target.value })} />
        </label>
        {phrases.length ? (
          <ul className="reel-caption-phrases" aria-label="Caption phrases">
            {phrases.map((phrase, index) => <li key={`${index}-${phrase}`}>{phrase}</li>)}
          </ul>
        ) : null}
        <p className="reel-plan-safezone">{CAPTION_SAFE_ZONE}</p>
      </fieldset>

      <fieldset className="reel-plan-checklist" disabled={disabled}>
        <legend>Hook &amp; cover checklist</legend>
        {REEL_CHECKLIST_ITEMS.map((item) => (
          <label key={item.key}>
            <input type="checkbox" checked={plan.checklist[item.key]}
              onChange={(event) => set({
                checklist: { ...plan.checklist, [item.key]: event.target.checked },
              })} />
            <span><strong>{item.label}</strong><small>{item.hint}</small></span>
          </label>
        ))}
      </fieldset>

      {issues.length ? (
        <ul className="reel-plan-issues" aria-label="Reel plan checks">
          {issues.map((issue, index) => (
            <li key={`${index}-${issue.message}`} className={`issue-${issue.severity}`}>
              <strong>{issue.severity === "blocker" ? "Fix before approval:" : "Suggestion:"}</strong> {issue.message}
            </li>
          ))}
        </ul>
      ) : (
        <p className="reel-plan-ready" role="status">Reel plan checks pass — lane, captions, hook and cover are recorded.</p>
      )}
    </section>
  );
}
