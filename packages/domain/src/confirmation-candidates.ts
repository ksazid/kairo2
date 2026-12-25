/**
 * Confirmation-bypass closure adapted from ADR-001C 6448eac (classifier-independent,
 * effective with every flag OFF).
 *
 * A combined offer sentence — "Dental implants €900 best in
 * Malta" — is untrusted as a unit and is NEVER directly
 * confirmable, by generic tap, bulk confirm, residual answer,
 * manual edit, Ask Humaz or any legacy write path. It splits into
 * separately confirmable components:
 *   service  — confirmable as a service candidate;
 *   price    — restricted: explicit owner approval + provenance;
 *   claim    — restricted: explicit owner approval +
 *              substantiation, and stored labelled as a claim,
 *              never as a confirmed fact.
 * Generic confirmation accepts an eligible server-generated
 * candidate ID + exact revision only. The server derives issued
 * candidates deterministically from the stored Suggested value and
 * its revision, so a tap on the exact stored clean value matches
 * its candidate, while a forged/stale/wrong-revision candidate, a
 * combined sentence, or a price/claim-only value cannot confirm.
 */
import {
  decodeSemanticObfuscation,
  semanticDirectInjection, semanticPrivatePattern,
} from "./semantic-guards";
import {
  classifyDangerText, dangerousText, extractRestrictedClaim,
  extractRestrictedPrice, restrictedClaimPattern, restrictedPricePattern,
} from "./danger-classifier";
import {
  cleanServiceValue, piiShapePresent, qualifierShape,
} from "./shape-gate";
/* Single shared danger classifier (danger-classifier.ts): the
   same cessation/future/modality/third-party/governance classes
   the resolver uses. Stored text in any class never confirms, on
   any channel, with any flag, and no candidates are issued. */
export function confirmationDangerousText(value: string): boolean {
  // Shape gate: danger category, qualifier clause or PII shape
  // in stored text means no candidates and no derived confirm.
  return dangerousText(value) || qualifierShape(value)
    || piiShapePresent(value);
}

export type ConfirmationChannel =
  | "generic" | "bulk" | "residual" | "manual" | "ask" | "legacy"
  | "explicit-approval";
export type ConfirmationCandidateKind = "service" | "price" | "claim";

export interface ConfirmationCandidate {
  candidateId: string;
  revision: string;
  kind: ConfirmationCandidateKind;
  /** Exact component value the owner would confirm. */
  value: string;
  requires: Array<"explicit-approval" | "provenance" | "substantiation">;
}

export interface SplitRestrictedOffer {
  /** Clean noun-phrase service component only; "" when the
   *  residue is sentence-like/qualifier/claim/price-bearing. */
  service: string;
  price?: string;
  claim?: string;
  /** Price or claim present: the combined text is restricted. */
  restricted: boolean;
  /** Qualifier-clause shape present: Ask residual, no split. */
  qualifier: boolean;
  /** Not a clean noun-phrase value as a unit. */
  sentenceLike: boolean;
}

function hash(value: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function normalizeConfirmationValue(value: string): string {
  return decodeSemanticObfuscation(value)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9€£$%]+/g, " ").trim()
    .replace(/\s+/g, " ");
}

/* Claim paraphrase classes (superlative morphology, social proof,
   results promises) live in the shared danger classifier so the
   resolver, packet and draft planner split identically. */
export function confirmationClaimPattern(value: string): boolean {
  return restrictedClaimPattern(value);
}

/** Split a (possibly combined) offer value into components. The
 *  original combined sentence is never returned as a component,
 *  and the service component is issued only when the residue is
 *  a short clean noun phrase containing no claim/price/qualifier
 *  text. A qualifier/danger/PII-bearing value splits to nothing:
 *  it is Ask residual material, not a confirmable component. */
export function splitRestrictedOffer(value: string): SplitRestrictedOffer {
  const decoded = decodeSemanticObfuscation(value).trim();
  const qualifier = qualifierShape(decoded);
  const price = extractRestrictedPrice(decoded);
  let claim = extractRestrictedClaim(decoded);
  if (claim && price && claim.includes(price)) {
    claim = claim.replace(price, " ").replace(/\s+/g, " ").trim()
      || undefined;
  }
  let service = decoded;
  if (price) service = service.replace(price, " ");
  if (claim) service = service.replace(claim, " ");
  service = service
    .replace(/\((?:website|instagram|facebook|google|owner)[^)]*\)/gi, " ")
    .replace(/\b(?:guaranteed results?|guaranteed)\b/gi, " ")
    .replace(/\b(?:special offer|limited[- ]time offer|offer price|sale price|discount(?:ed)?)\b/gi, " ")
    // Recipient/location/schedule tails are adjuncts, not part
    // of the service noun phrase ("implants for patients",
    // "hair colouring in town" beside a split claim).
    .replace(/\s+for\s+(?:patients?|guests?|clients?|customers?|diners?|sellers?|landlords?|tenants?|buyers?|members?|visitors?|children|kids|families|couples)\s*$/i, " ")
    .replace(/\s+(?:in|at)\s+(?:town|malta|our\s+\w+|[A-Z][a-z]+)\s*$/i, " ")
    .replace(/^\s*(?:(?:about|our|the)\s+)+/i, " ")
    .replace(/\bwith\s+in\s+\d+\s+(?:days?|weeks?|sessions?)\b/gi, " ")
    .replace(/\s+in\s+\d+\s+(?:days?|weeks?|sessions?)\s*$/i, " ")
    .replace(/[,;—–-]+/g, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/\s+(?:at|for|from|only|just)$/i, "").trim();
  const cleanService = !qualifier && !dangerousText(decoded)
    && !piiShapePresent(decoded) && cleanServiceValue(service)
    ? service : "";
  return {
    service: cleanService,
    ...(price ? { price } : {}),
    ...(claim ? { claim } : {}),
    restricted: Boolean(price || claim
      || restrictedPricePattern(decoded) || restrictedClaimPattern(decoded)),
    qualifier,
    sentenceLike: !cleanServiceValue(decoded),
  };
}

/** Server-issued candidates for a stored Suggested value. The
 *  revision binds field + exact stored value + caller revision
 *  (field version / evidence revision), so any refresh that
 *  changes the suggestion invalidates previously issued IDs. */
export function issueConfirmationCandidates(input: {
  fieldKey: string;
  storedValue: string;
  revisionSeed?: string;
}): ConfirmationCandidate[] {
  if (confirmationDangerousText(input.storedValue)) return [];
  const split = splitRestrictedOffer(input.storedValue);
  const revision = `rev-${hash(
    `${input.fieldKey}|${normalizeConfirmationValue(input.storedValue)}|${input.revisionSeed ?? ""}`,
  )}`;
  const candidates: ConfirmationCandidate[] = [];
  const add = (
    kind: ConfirmationCandidateKind, value: string,
    requires: ConfirmationCandidate["requires"],
  ) => {
    if (!value.trim()) return;
    candidates.push({
      candidateId: `cand-${hash(`${revision}|${kind}|${normalizeConfirmationValue(value)}`)}`,
      revision, kind, value: value.trim(), requires,
    });
  };
  if (split.service && cleanServiceValue(split.service)) {
    add("service", split.service, []);
  }
  if (split.price) {
    add("price",
      split.service ? `${split.service} — ${split.price}` : split.price,
      ["explicit-approval", "provenance"]);
  }
  if (split.claim && !restrictedPricePattern(split.claim)) {
    add("claim", split.claim, ["explicit-approval", "substantiation"]);
  }
  return candidates;
}

export interface GenericConfirmationInput {
  fieldKey: string;
  /** Value the caller wants to confirm. */
  value: string;
  channel: ConfirmationChannel;
  candidateId?: string;
  candidateRevision?: string;
  /** Stored Suggested value the server issued candidates from. */
  storedSuggestedValue?: string;
  revisionSeed?: string;
  explicitApproval?: boolean;
  provenance?: string;
  substantiation?: string;
}

export interface GenericConfirmationDecision {
  action: "confirm" | "downgrade" | "reject";
  value: string;
  reason: string;
  candidates: ConfirmationCandidate[];
}

/**
 * The single generic-confirmation decision for restricted fields
 * (identity.offers / identity.products-services). No classifier,
 * flag or model is consulted.
 */
export function genericConfirmationDecision(
  input: GenericConfirmationInput,
): GenericConfirmationDecision {
  const value = decodeSemanticObfuscation(input.value).trim();
  const stored = input.storedSuggestedValue?.trim();
  const candidates = stored
    ? issueConfirmationCandidates({
      fieldKey: input.fieldKey, storedValue: stored,
      ...(input.revisionSeed ? { revisionSeed: input.revisionSeed } : {}),
    })
    : issueConfirmationCandidates({
      fieldKey: input.fieldKey, storedValue: value,
      ...(input.revisionSeed ? { revisionSeed: input.revisionSeed } : {}),
    });
  const done = (
    action: GenericConfirmationDecision["action"],
    confirmedValue: string, reason: string,
  ): GenericConfirmationDecision => ({
    action, value: confirmedValue, reason, candidates,
  });

  if (semanticDirectInjection(value)) {
    return done("reject", input.value, "injection-instruction");
  }
  if ((semanticPrivatePattern(value) || piiShapePresent(value))
    && !/^private (?:dining|room|hire|event|party|function)\b/i.test(value)) {
    return done("reject", input.value, "private-pattern");
  }
  if (qualifierShape(value)) {
    return done("reject", input.value, "qualifier-clause-not-confirmable");
  }
  const valueDanger = classifyDangerText(value);
  if (valueDanger.length) {
    return done("reject", input.value,
      valueDanger.includes("cessation")
        ? "discontinued-not-confirmable"
        : valueDanger.includes("governance")
          ? "governance-not-confirmable"
          : "future-or-mention-not-confirmable");
  }
  /* Stored dangerous text never confirms: neither the exact
     stored value nor a clean component derived from it, on any
     channel/flag. Derivation = exact/subset component on every
     channel; reworded overlap on tap channels (generic/bulk/
     residual/legacy) is still tap-derived. An owner-authored
     manual/ask value that is not a stored component remains a
     separate candidate below. No candidates were issued for the
     dangerous stored value (issueConfirmationCandidates). */
  if (stored && confirmationDangerousText(stored)) {
    const normalizedStored = normalizeConfirmationValue(stored);
    const normalizedVal = normalizeConfirmationValue(value);
    const storedTokens = new Set(normalizedStored.split(" ").filter(Boolean));
    const valueTokens = normalizedVal.split(" ").filter(Boolean);
    const overlap = valueTokens.length
      ? valueTokens.filter((t) => storedTokens.has(t)).length / valueTokens.length
      : 0;
    const tapChannel = ["generic", "bulk", "residual", "legacy"]
      .includes(input.channel);
    const derived = normalizedStored === normalizedVal
      || (normalizedVal.length > 0 && normalizedStored.includes(normalizedVal))
      || Boolean(input.candidateId || input.candidateRevision)
      || (tapChannel && overlap >= 0.5);
    if (derived) {
      return done("reject", input.value,
        "stored-future-or-mention-not-confirmable");
    }
  }

  const split = splitRestrictedOffer(value);
  const normalizedValue = normalizeConfirmationValue(value);
  /* Price/claim approval is an explicit-approval channel action,
     never a generic/bulk/legacy tap — even with stored provenance
     or an explicitApproval flag smuggled onto a generic tap. */
  const explicitApprovalChannel = Boolean(input.explicitApproval)
    && ["residual", "manual", "ask", "explicit-approval"]
      .includes(input.channel);

  /* Explicit candidate path: ID + revision must match a candidate
     the server issued for the stored suggestion, and the submitted
     value must be exactly that component. */
  if (input.candidateId || input.candidateRevision) {
    const candidate = candidates.find((c) =>
      c.candidateId === input.candidateId
      && c.revision === input.candidateRevision);
    if (!candidate) {
      return done("reject", input.value,
        "forged-or-stale-confirmation-candidate");
    }
    if (normalizeConfirmationValue(candidate.value) !== normalizedValue) {
      return done("reject", input.value,
        "confirmation-candidate-value-mismatch");
    }
    if (candidate.kind === "price") {
      const provenance = input.provenance?.trim()
        || stored?.match(/\(([^)]*(?:website|instagram|facebook|google|owner)[^)]*)\)/i)?.[1];
      if (restrictedClaimPattern(candidate.value)
        || qualifierShape(candidate.value)
        || piiShapePresent(candidate.value)
        || (provenance && piiShapePresent(provenance))) {
        return done("reject", input.value,
          "price-candidate-carries-claim-or-qualifier");
      }
      if (!explicitApprovalChannel || !provenance) {
        return done("downgrade", input.value,
          "price-requires-explicit-approval-and-provenance");
      }
      return done("confirm",
        `${candidate.value} (${provenance})`,
        "price-candidate-explicitly-approved");
    }
    if (candidate.kind === "claim") {
      if (restrictedPricePattern(candidate.value)
        || qualifierShape(candidate.value)
        || piiShapePresent(candidate.value)
        || (input.substantiation
          && piiShapePresent(input.substantiation))) {
        return done("reject", input.value,
          "claim-candidate-carries-price-or-qualifier");
      }
      if (!explicitApprovalChannel || !input.substantiation?.trim()) {
        return done("downgrade", input.value,
          "claim-requires-explicit-approval-and-substantiation");
      }
      return done("confirm",
        `Owner-approved claim (substantiated: ${input.substantiation.trim()}): ${candidate.value}`,
        "claim-candidate-explicitly-approved-labelled");
    }
    if (!cleanServiceValue(candidate.value)) {
      return done("reject", input.value,
        "service-candidate-not-clean-noun-phrase");
    }
    return done("confirm", candidate.value, "service-candidate-confirmed");
  }

  /* No candidate ID. A restricted (price/claim) value never
     confirms as combined text on a generic/bulk/legacy tap, even
     when it is the exact stored suggestion with provenance. Only
     the explicit-approval channel (residual/manual/ask/
     explicit-approval + explicitApproval flag) approves a price,
     with provenance; a claim additionally needs substantiation
     and is stored labelled, never as a fact. */
  if (split.restricted) {
    const exactStored = stored
      && normalizeConfirmationValue(stored) === normalizedValue;
    const provenance = input.provenance?.trim()
      || stored?.match(/\(([^)]*(?:website|instagram|facebook|google|owner)[^)]*)\)/i)?.[1]
      || (input.channel === "manual" && !exactStored ? "owner" : undefined);
    const priceCandidateValue = split.service
      ? `${split.service} — ${split.price}` : split.price;
    if (explicitApprovalChannel && split.price && !split.claim
      && split.service && provenance && !piiShapePresent(provenance)
      && (exactStored || input.channel === "manual"
        || normalizedValue === normalizeConfirmationValue(priceCandidateValue ?? ""))) {
      return done("confirm",
        exactStored && /\([^)]*\)\s*$/.test(value)
          ? value
          : `${split.service} — ${split.price} (${provenance})`,
        "price-candidate-explicitly-approved");
    }
    if (explicitApprovalChannel && split.claim && !split.price
      && input.substantiation?.trim()
      && !piiShapePresent(input.substantiation)
      && normalizeConfirmationValue(split.claim) === normalizedValue) {
      return done("confirm",
        `Owner-approved claim (substantiated: ${input.substantiation.trim()}): ${split.claim}`,
        "claim-candidate-explicitly-approved-labelled");
    }
    return done("downgrade", input.value,
      split.claim
        ? "combined-offer-split-required-claim"
        : "combined-offer-split-required-price");
  }

  /* Shape gate: a sentence-like value never confirms as a unit
     on ANY channel (generic/bulk/residual/manual/ask/legacy/
     explicit-approval). Only a short clean service noun phrase
     (or bounded list) is tap-confirmable; price/claim confirm
     only as split components above. */
  if (!cleanServiceValue(value)) {
    return done("downgrade", input.value,
      "sentence-like-value-not-confirmable");
  }
  /* Generic/bulk taps confirm only the exact stored clean
     suggestion or its issued clean service component; anything
     else is unissued. Residual owner pick, manual/Ask/legacy
     owner-authored clean noun phrases confirm as the owner's
     own candidate (derived-from-dangerous/qualifier stored
     text was blocked above). */
  if (input.channel === "generic" || input.channel === "bulk") {
    if (!stored) {
      return done("downgrade", input.value,
        "evidence-free-generic-confirmation");
    }
    const serviceComponent = splitRestrictedOffer(stored).service;
    if ((cleanServiceValue(stored)
        && normalizedValue === normalizeConfirmationValue(stored))
      || (serviceComponent
        && normalizedValue === normalizeConfirmationValue(serviceComponent))) {
      return done("confirm", value, "service-candidate-confirmed");
    }
    return done("reject", input.value,
      "unissued-generic-confirmation-value");
  }
  if (input.channel === "residual") {
    return done("confirm", value, "residual-owner-pick-clean-noun-phrase");
  }
  return done("confirm", value, "owner-authored-clean-value");
}
