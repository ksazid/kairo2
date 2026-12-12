"use client";

import { useMemo, useState } from "react";
import {
  FORMAT_HOOK_GUIDANCE, NICHE_TEMPLATES, scoreQualityRubric,
  type QualityFinding,
} from "@kairo/domain/quality-rubric";

export type QualityRubricPanelProps = {
  caption: string;
  format: string;
  channel: string;
  title?: string;
  audience?: string;
  objective?: string;
  cta?: string;
  hasMedia: boolean;
  slideCount?: number;
  altText?: string;
  reviewStatus?: "review" | "revision-required" | "passed" | "archived" | null;
  findings?: readonly QualityFinding[];
  editorialClaimCount?: number;
};

/**
 * Visible quality bar for a draft (backlog §7.2). Deterministic checks only:
 * dimensions Kairo cannot judge from the data in hand say "Needs human QA"
 * instead of showing an invented score. Advisory — approval stays gated by
 * the readiness review, not by this panel.
 */
export function QualityRubricPanel(props: QualityRubricPanelProps) {
  const [nicheId, setNicheId] = useState("general");
  const rubric = useMemo(() => scoreQualityRubric(props), [props]);
  const formatKey = props.format === "image" ? "post" : props.format;
  const guidance = FORMAT_HOOK_GUIDANCE[formatKey] ?? FORMAT_HOOK_GUIDANCE.post!;
  const niche = NICHE_TEMPLATES.find((template) => template.id === nicheId) ?? NICHE_TEMPLATES[0]!;

  return (
    <section className="quality-rubric" aria-labelledby="quality-rubric-heading">
      <div className="quality-rubric-head">
        <h2 id="quality-rubric-heading">Content quality</h2>
        <span className={`quality-rubric-total verdict-${rubric.verdict}`}>
          {rubric.checkedCount === 7 ? `${rubric.total}/14` : `${rubric.total}/${rubric.maxChecked} checked`}
        </span>
      </div>
      <p className="quality-rubric-verdict">{rubric.verdictLabel}</p>
      <ul className="quality-rubric-list">
        {rubric.dimensions.map((dimension) => (
          <li key={dimension.key} className="quality-rubric-row">
            <div className="quality-rubric-row-head">
              <strong>{dimension.label}</strong>
              {dimension.score === null
                ? <span className="quality-score needs-qa">Needs human QA</span>
                : <span className={`quality-score score-${dimension.score}`}
                    aria-label={`${dimension.label}: ${dimension.score} out of 2`}>
                    <span aria-hidden="true" className="quality-dots">
                      <i className={dimension.score >= 1 ? "on" : ""} />
                      <i className={dimension.score >= 2 ? "on" : ""} />
                    </span>
                    {dimension.score}/2
                  </span>}
            </div>
            <p>{dimension.reason}</p>
            {dimension.fix ? <p className="quality-rubric-fix">{dimension.fix}</p> : null}
          </li>
        ))}
      </ul>
      <p className="quality-rubric-note">
        Checked items are scored from the caption, media and readiness review.
        Anything Kairo cannot judge says “Needs human QA” — no invented scores.
      </p>
      {rubric.missingFactQuestions.length ? (
        <div className="quality-rubric-questions">
          <h3>Ask, don’t invent</h3>
          <ul>{rubric.missingFactQuestions.map((question) => <li key={question}>{question}</li>)}</ul>
        </div>
      ) : null}
      <details className="quality-rubric-guidance">
        <summary>Hook ideas for this {guidance.label.toLowerCase()}</summary>
        <ul>{guidance.hooks.map((hook) => <li key={hook}>{hook}</li>)}</ul>
        <p><strong>Shape:</strong> {guidance.structure}</p>
        <p><strong>Avoid:</strong> {guidance.avoid}</p>
        <label className="quality-rubric-niche">
          Template pack
          <select aria-label="Niche template pack" value={nicheId}
            onChange={(event) => setNicheId(event.target.value)}>
            {NICHE_TEMPLATES.map((template) => (
              <option key={template.id} value={template.id}>{template.label}</option>
            ))}
          </select>
        </label>
        <ul>{niche.hooks.map((hook) => <li key={hook}>{hook}</li>)}</ul>
        <p><strong>Shape:</strong> {niche.structure}</p>
        <p><strong>Call to action:</strong> {niche.cta}</p>
        <p><strong>Never claim:</strong> {niche.avoid}</p>
      </details>
    </section>
  );
}
