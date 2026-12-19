import { TRUST_LABEL_META, type TrustLabel } from "@kairo/domain/trust-labels";

/**
 * Minimal trust chip in the existing pill style. The label is derived
 * conservatively by @kairo/domain/trust-labels from existing data fields;
 * this component only renders it.
 */
export function TrustChip({ label }: { label: TrustLabel }) {
  const meta = TRUST_LABEL_META[label];
  return <span className={`trust-chip trust-chip-${label}`} title={meta.description}>{meta.label}</span>;
}

/** One legend row explaining every chip, shown once per page. */
export function TrustLegend() {
  return <p className="trust-legend" aria-label="Trust labels">
    {(Object.keys(TRUST_LABEL_META) as TrustLabel[]).map((label) =>
      <span key={label}><TrustChip label={label}/><small>{TRUST_LABEL_META[label].description}</small></span>)}
  </p>;
}
