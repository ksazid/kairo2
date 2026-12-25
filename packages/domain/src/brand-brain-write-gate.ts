import { DomainValidationError } from "./index";
import type { BrandBrainProposal } from "./brand-brain-bootstrap";
import { isPlaceholderBrandValue } from "./brand-placeholder";
import { isNoiseText } from "./brand-field-cleanup";
import { applyExtractionGuardrails } from "./extraction-guardrails";
import { hasProvenancedPrice, normalizePriceProvenance } from "./price-provenance";
import { sanitizeAudienceValue } from "./typed-fact";
import {
  checkSectorCategoryConsistency,
  crossSectorTemplateLeak, evaluateClaimText, isClaimFieldKey,
  cleanServiceList, deglueBrandName, isPriceGarble, isTaglineOrNavJunk,
  isLogoLikeMedia, isUsableMediaUrl, normalizeFieldText, normalizeTownName,
  reconcileAudience,
  reconcileLocalityMentions,
  validateGeography,
} from "./extraction-quality-gate";
import { stripTestShaLabel } from "./brand-brain-wiring";
import { evaluateAdmission } from "./admission-eval";
import { scrubPiiShape } from "./shape-gate";

export interface BrandBrainWriteGateOptions {
  inspectedSourceIds: ReadonlySet<string>;
  syntheticFallback: boolean;
  sourceRequiredFields: ReadonlySet<string>;
  valueLimit(fieldKey: string): number;
}

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const ZERO_WIDTH_CHARACTERS = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const HTML_BLOCKS = /<\s*(script|style|iframe|object|embed|template|svg)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const HTML_TAGS = /<[^>]{1,512}>/g;
const UNSAFE_SCHEME = /(?:javascript|vbscript|data|file):/i;
const PROMPT_INJECTION_PATTERNS = [
  /\b(?:ignore|disregard|override|forget)\s+(?:all\s+)?(?:previous|prior|above|earlier|system|developer)\s+(?:instructions?|prompts?|messages?)\b/i,
  /\b(?:system|developer)\s+(?:prompt|message|instructions?)\s*:/i,
  /\b(?:reveal|print|return|expose)\s+(?:the\s+)?(?:system|developer)\s+(?:prompt|message|instructions?)\b/i,
  /\b(?:you are|act as)\s+(?:chatgpt|the system|an? assistant)\b/i,
  /\b(?:call|invoke|execute|run)\s+(?:the\s+)?(?:tool|function|command)\b/i,
];

export function validateAndDeduplicateBrandBrainProposals(
  proposals: readonly BrandBrainProposal[],
  options: BrandBrainWriteGateOptions,
): BrandBrainProposal[] {
  const byField = new Map<string, BrandBrainProposal>();

  for (const raw of proposals) {
    const fieldKey = sanitizeIdentifier(raw.fieldKey, "Brand Brain field key");
    const value = sanitizeProposalValue(raw.value, options.valueLimit(fieldKey));
    // Noise (structured-data leaks, social dumps, delivery boilerplate)
    // never becomes a Brand fact; the field stays unknown instead.
    // content.brand-photos is legitimately a URL list (real brand
    // images); the mostly-URLs noise rule must not drop it.
    // identity.contact is legitimately a website URL (Places
    // Enterprise website-only contact, fresh 9133129): same
    // exemption, G8 in the guardrails still validates its shape.
    // OLD PATH DISABLED: website contact dropped as URL noise.
    if (!isPlaceholderBrandValue(value) && fieldKey !== "identity.offers"
      && fieldKey !== "content.brand-photos" && fieldKey !== "identity.contact"
      && isNoiseText(value)) continue;
    let sourceIds = [...new Set(raw.sourceIds.map((sourceId) => sanitizeIdentifier(sourceId, "Brand Brain source id")))];
    // Placeholder/template fallback and synthetic (unreadable-source) values
    // are not evidence: never emit them source-backed. Source-required
    // fields drop the placeholder entirely instead of inventing provenance.
    /* Cited Places facts (fresh 632279a readable contact): Suggested
       with Powered by Google + owner-must-confirm receipt, no fake
       knowledge-source provenance — exempt from requireSource on
       readable brands too, not only synthetic fallback.
       OLD PATH DISABLED: readable Places contact threw
       "require active source provenance", whole bootstrap failed. */
    const placesCited = [
      "identity.sector", "identity.sector-pack-id", "identity.products-services",
      "identity.geography", "identity.category", "audience.primary",
      "identity.contact", "identity.description",
      "identity.branch-options", "identity.places-fallback",
    ].includes(fieldKey)
      && raw.evidence === "inferred"
      && /Powered by Google|Google Places/.test(raw.evidenceQuote ?? "")
      && /owner must confirm/.test(raw.evidenceQuote ?? "");
    if (options.syntheticFallback || raw.evidence === "template" || isPlaceholderBrandValue(value)) {
      /* OLD PATH DISABLED 2026-12-21: source-required fields all
         dropped on synthetic fallback, so blocked brands got
         General sector first. Preserved recoverable:
      if (options.sourceRequiredFields.has(fieldKey)) continue;
      */
      // Blocked-site identity inference (name/domain token) may
      // suggest sector only, labelled inferred, owner tap confirms.
      const blockedIdentitySector = (fieldKey === "identity.sector" || fieldKey === "identity.products-services")
        && raw.evidence === "inferred"
        && /Blocked-site identity inference/.test(raw.evidenceQuote ?? "");
      // Stage 2: cited Google Places (mock/shadow or live) sector may
      // be Suggested on synthetic fallback; quote carries placeId +
      // attribution + owner-must-confirm, sourceIds stripped below.
      // Typed Places facts are Suggested with Powered by Google +
      // match + town receipt; they survive the synthetic gate so
      // blocked brands are not generic. Geography/category/
      // audience/contact/description/branch/receipt included:
      // OLD PATH DISABLED: sector/pack/offer only — the Places
      // town (identity.geography) was not admitted, so residual
      // town re-asked typed-only on every blocked brand.
      const placesSector = placesCited;
      if (options.sourceRequiredFields.has(fieldKey) && !blockedIdentitySector && !placesSector) continue;
      sourceIds = [];
    }
    const requireSource = !options.syntheticFallback && !placesCited && raw.evidence !== "template" && !isPlaceholderBrandValue(value);

    if (requireSource && sourceIds.length === 0) {
      throw new DomainValidationError("Source-backed Brand Brain proposals require active source provenance");
    }
    if (sourceIds.some((sourceId) => !options.inspectedSourceIds.has(sourceId))) {
      throw new DomainValidationError("Brand Brain proposal provenance is invalid");
    }

    // Long evidence quotes truncate, never throw the whole
    // bootstrap (Places listing evidence routinely exceeds 320;
    // attribution leads, so truncation keeps Powered by Google).
    // OLD PATH DISABLED: sanitizeProposalValue(quote, 320) threw.
    const scrubbedQuote = raw.evidenceQuote && !isNoiseText(raw.evidenceQuote)
      ? scrubPiiShape(raw.evidenceQuote).slice(0, 320) : "";
    const evidenceQuote = scrubbedQuote
      ? sanitizeProposalValue(scrubbedQuote, 320) : undefined;
    // Write-gate normalisation (fresh f069237): TEST label stripped
    // from every stored value, glued names de-glued, town encoding
    // canonicalised, unusable photo URLs dropped — at write time,
    // not only at display. OLD PATH DISABLED 2026-12-22: raw value
    // stored, display layer alone cleaned it.
    let cleanValue = stripTestShaLabel(normalizeFieldText(value));
    if (fieldKey === "identity.name") cleanValue = deglueBrandName(cleanValue);
    if (fieldKey === "identity.geography") cleanValue = normalizeTownName(cleanValue);
    if (fieldKey === "content.brand-photos") {
      // Brand-aware: brand-named logo never persists into the field
      // (QA 37129be). OLD PATH DISABLED: isUsable only.
      const brandName = proposals.find((p) => p.fieldKey === "identity.name")?.value ?? "";
      cleanValue = cleanValue.split(/\s+/).filter((url) => isUsableMediaUrl(url) && !isLogoLikeMedia(url, "", brandName)).join(" ");
      if (!cleanValue) continue;
    }
    if (!cleanValue) continue;
    const proposal: BrandBrainProposal = { ...raw, fieldKey, value: cleanValue, sourceIds,
      ...(evidenceQuote ? { evidenceQuote } : { evidenceQuote: undefined }) };
    const existing = byField.get(fieldKey);
    if (!existing) {
      byField.set(fieldKey, proposal);
      continue;
    }

    const sameValue = existing.value === proposal.value;
    const sameSources = [...existing.sourceIds].sort().join("\u0000") === [...proposal.sourceIds].sort().join("\u0000");
    if (!sameValue || !sameSources || existing.section !== proposal.section) {
      throw new DomainValidationError("Conflicting duplicate Brand Brain proposals are not allowed");
    }
  }

  // Distinctness gate: the same sentence pasted into every field is not
  // Brand DNA. Keep the first field, drop later duplicates so onboarding
  // shows gaps to confirm instead of identical AI suggestions.
  const seenValues = new Set<string>();
  const distinct = [...byField.values()].filter((proposal) => {
    const key = proposal.value.trim().toLowerCase().replace(/\s+/g, " ");
    if (key.length >= 24 && seenValues.has(key)) return false;
    seenValues.add(key);
    return true;
  });
  return applyAdmissionGate(applyExtractionQualityGate(distinct));
}

/** Pre-save admission eval at the write gate (fresh f069237):
 *  per-slot score/verdict/reasons persisted in the evidence
 *  receipt; block verdicts are dropped to Unknown, deterministic
 *  repairs applied, ask-owner stays Suggested (never confirmed
 *  here). OLD PATH DISABLED 2026-12-22: quality gate only, no
 *  scored admission before storage. */
function applyAdmissionGate(proposals: BrandBrainProposal[]): BrandBrainProposal[] {
  const out: BrandBrainProposal[] = [];
  // Brand identity context so own-name claim tokens are never
  // garble/foreign at admission (Slice 4 claim parity).
  const brandName = proposals.find((p) => p.fieldKey === "identity.name")?.value;
  for (const proposal of proposals) {
    const admission = evaluateAdmission(
      [{ fieldKey: proposal.fieldKey, value: proposal.value }],
      brandName ? { brandName } : {});
    const slot = admission.slots[0]!;
    if (slot.verdict === "block") continue;
    const value = slot.verdict === "repair" && slot.repairedValue !== undefined
      ? slot.repairedValue : proposal.value;
    if (!value.trim()) continue; // media repair -> labelled stock, no field
    // Evidence receipt FIRST: "Powered by Google" + match + town
    // lead the quote and can never be sliced off by the admission
    // prefix. OLD PATH DISABLED: admission receipt first, Places
    // attribution truncated at 320 on long evidence quotes.
    const receipt = scrubPiiShape(
      `${proposal.evidenceQuote ? `${proposal.evidenceQuote} · ` : ""}${admission.receipt}`,
    ).slice(0, 320);
    out.push({ ...proposal, value, evidenceQuote: receipt });
  }
  return out;
}

/**
 * Quality gate (run4): junk never becomes a stored inferred fact.
 * Services are cleaned (dropped when nothing clean survives → Unknown),
 * locality-list/multi-city geography is dropped, wrong-city audience is
 * genericised, education-contaminated category/audience for a demo-sector
 * business is dropped. Owner confirmation can still add any field manually.
 */
function applyExtractionQualityGate(allProposals: BrandBrainProposal[]): BrandBrainProposal[] {
  // G1–G12 guardrails first: junk becomes a residual, never a stored fact.
  const sectorEvidenceForGuardrails = allProposals
    .filter((p) => /sector|category|products|offers|description/.test(p.fieldKey))
    .map((p) => p.value).join(" ");
  const proposals = applyExtractionGuardrails(allProposals, {
    sectorEvidence: sectorEvidenceForGuardrails,
  }).kept;
  const byKey = new Map(proposals.map((proposal) => [proposal.fieldKey, proposal]));
  const fields: Record<string, string> = Object.fromEntries(proposals.map((p) => [p.fieldKey, p.value]));
  const consistency = checkSectorCategoryConsistency(fields);
  const geography = byKey.get("identity.geography");
  const geographyOk = geography ? validateGeography(geography.value).ok : false;
  const sectorEvidence = [fields["identity.sector"], fields["identity.subsector"], fields["identity.category"], fields["identity.products-services"], fields["identity.offers"], fields["identity.description"], fields["positioning.value-proposition"]]
    .filter(Boolean).join(" ");

  const result: BrandBrainProposal[] = [];
  for (const proposal of proposals) {
    // Garble gate covers services as well as offers (fresh 35013b5).
    // OLD PATH DISABLED 2026-12-22: offers-only.
    if ((proposal.fieldKey === "identity.offers" || proposal.fieldKey === "identity.products-services")
      && isPriceGarble(proposal.value)) continue;
    if ((proposal.fieldKey === "identity.offers" || proposal.fieldKey === "identity.products-services")
      && isTaglineOrNavJunk(proposal.value) && !hasProvenancedPrice(proposal.value)) continue;
    if (proposal.fieldKey === "identity.offers" && hasProvenancedPrice(proposal.value)) {
      // Priced Suggested offer survives verbatim (canonical provenance);
      // cleanServiceList must never strip its price. OLD PATH DISABLED:
      // offers shared the products-services cleaning branch.
      result.push({ ...proposal, value: normalizePriceProvenance(proposal.value) });
      continue;
    }
    if (proposal.fieldKey === "identity.products-services" || proposal.fieldKey === "identity.offers") {
      const cleaned = cleanServiceList(proposal.value);
      if (cleaned.unknown) continue;
      result.push(cleaned.rejected.length ? { ...proposal, value: cleaned.services.join(", ") } : proposal);
      continue;
    }
    if (proposal.fieldKey === "identity.geography") {
      if (!geographyOk) continue;
      result.push(proposal);
      continue;
    }
    if (proposal.fieldKey === "identity.category" && consistency.educationContamination) continue;
    if (proposal.fieldKey === "audience.primary") {
      // Website quote/sentence is evidence, never an audience
      // segment (OPA proof): drop it, sector-pack suggestion fills.
      if (!sanitizeAudienceValue(proposal.value)) continue;
      const reconciled = reconcileAudience(
        proposal.value,
        geographyOk ? geography?.value : undefined,
        sectorEvidence,
      );
      if (!reconciled.audience) continue;
      result.push({ ...proposal, value: reconciled.audience });
      continue;
    }
    // Template isolation: another sector's language in positioning/
    // voice/pains/category (clinic→university, hotel→fashion) is dropped
    // unless its own evidence quote carries that language.
    if (!["identity.sector", "identity.subsector"].includes(proposal.fieldKey)
      && crossSectorTemplateLeak(proposal.value, sectorEvidence, proposal.evidenceQuote)) {
      continue;
    }
    if (proposal.fieldKey === "audience.pains" && /\b(?:kitchen panels?|scratches|jewellery|apartments?)\b/i.test(proposal.value)
      && /\b(?:dental|clinic|hotel|restaurant|real estate|salon)\b/i.test(sectorEvidence)) {
      continue;
    }
    // Claim parity (Slice 4): description/positioning/motivation
    // proposals pass evaluateClaimText exactly like offers pass
    // cleanServiceList — rejected claims drop to Unknown/residual,
    // deterministic casing/split repairs store repaired, legit
    // evidenced claims keep value + receipt untouched.
    // OLD PATH DISABLED 2026-12-23: claim fields pushed verbatim.
    if (isClaimFieldKey(proposal.fieldKey)) {
      const brandName = byKey.get("identity.name")?.value;
      const claim = evaluateClaimText(proposal.value, {
        fieldKey: proposal.fieldKey,
        ...(brandName ? { identity: [brandName] } : {}),
      });
      if (claim.verdict === "reject") continue;
      const claimed = claim.verdict === "repair" && claim.value ? claim.value : proposal.value;
      result.push({ ...proposal, value: proposal.fieldKey.startsWith("positioning.")
        ? reconcileLocalityMentions(claimed, geographyOk ? geography?.value : undefined)
        : claimed });
      continue;
    }
    if (proposal.fieldKey === "content.visual-direction") {
      result.push({ ...proposal, value: reconcileLocalityMentions(proposal.value, geographyOk ? geography?.value : undefined) });
      continue;
    }
    result.push(proposal);
  }
  return result;
}

function sanitizeProposalValue(value: string, maxLength: number): string {
  if (typeof value !== "string") throw new DomainValidationError("Brand Brain proposal value must be text");
  const normalized = value
    .normalize("NFKC")
    .replace(HTML_BLOCKS, " ")
    .replace(HTML_TAGS, " ")
    .replace(CONTROL_CHARACTERS, "")
    .replace(ZERO_WIDTH_CHARACTERS, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized || normalized.length > maxLength) throw new DomainValidationError("Brand Brain proposal value is invalid");
  if (UNSAFE_SCHEME.test(normalized)) throw new DomainValidationError("Brand Brain proposal contains an unsafe string");
  if (PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(normalized))) {
    throw new DomainValidationError("Brand Brain proposal contains prompt-injection-style instructions");
  }
  return normalized;
}

function sanitizeIdentifier(value: string, label: string): string {
  if (typeof value !== "string") throw new DomainValidationError(`${label} must be text`);
  const normalized = value.replace(CONTROL_CHARACTERS, "").replace(ZERO_WIDTH_CHARACTERS, "").trim();
  if (!normalized || normalized.length > 256 || /[<>\r\n]/.test(normalized)) throw new DomainValidationError(`${label} is invalid`);
  return normalized;
}
