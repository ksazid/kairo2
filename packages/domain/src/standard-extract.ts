/**
 * Standard-extract contract (2026-12-17 decision).
 *
 * Every average website reliably carries only a small standard set:
 * name, location/contact, service/product headings, social links,
 * logo/colours, real photos and explicit prices. Those may be extracted
 * and bulk-confirmed when clean. Everything interpretive — sector,
 * category, audience, offer framing, objective, tone — is an inference
 * suggestion the owner confirms or corrects with one tap, during
 * onboarding or later from Ask/Today. Inferred interpretive fields are
 * never auto-confirmed and never count as learned fact; Hunter runs
 * only after the owner taps sector + audience + offer.
 */
export const STANDARD_EXTRACT_FIELD_KEYS = new Set([
  "identity.geography",
  "identity.language",
  "identity.products-services",
  "identity.products",
  "identity.offerings",
  // Explicit prices only; the clean gate still requires
  // currency + channel + observed date before bulk-confirm.
  "identity.offers",
]);

export const OWNER_TAP_FIELD_KEYS = new Set([
  "identity.sector",
  "identity.sector-pack-id",
  "identity.category",
  "identity.subsector",
  "identity.description",
  "audience.primary",
  "goals.objectives",
  "voice.tone",
]);

export function isStandardExtractField(fieldKey: string): boolean {
  return STANDARD_EXTRACT_FIELD_KEYS.has(fieldKey);
}

export function isOwnerTapField(fieldKey: string): boolean {
  return OWNER_TAP_FIELD_KEYS.has(fieldKey);
}

export interface StandardFieldLike {
  fieldKey: string;
  value: string;
  state: string;
}

/** Owner taps still required before Hunter: sector, audience, offer. */
export function ownerTapsRequiredBeforeHunter(
  fields: readonly StandardFieldLike[],
): string[] {
  const placeholder = /\b(?:not known yet|to be confirmed|not yet confirmed|primary audience to be confirmed)\b/i;
  const confirmed = (keys: string[]) =>
    fields.some((f) => keys.includes(f.fieldKey) && f.state === "confirmed" && f.value.trim() && !placeholder.test(f.value));
  const required: string[] = [];
  if (!confirmed(["identity.sector-pack-id"])) required.push("sector");
  if (!confirmed(["audience.primary"])) required.push("audience");
  if (!confirmed(["identity.products-services", "identity.offers"])) required.push("offer");
  return required;
}
