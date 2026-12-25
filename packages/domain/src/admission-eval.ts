/**
 * Pre-save admission eval (fresh f069237 follow-up).
 *
 * Root cause class: junk reached Confirmed/saved state because each
 * layer cleaned one surface; no single gate scored a value before
 * it was saved as Brand Brain fact or draft copy. This eval runs
 * at the Brand Brain write gate AND the draft save gate, per slot:
 * garble / name / town / media / price / claims (+ offer /
 * audience / sector). Each slot scores 0-100 with reason codes;
 * verdict admit / repair / ask-owner / block.
 *
 * - repair: only deterministic safe fixes (name spacing, TEST
 *   strip, town mojibake/percent/entity decode, broken media ->
 *   labelled stock fallback).
 * - ask-owner: ambiguous / low-score; never auto-confirmed.
 * - block: junk; never saved as Confirmed — downgraded to
 *   Suggested/Unknown with the reason in the receipt.
 * Suggested never auto-confirms; admission never confirms either:
 * it only decides whether a value may be saved, and as what.
 */
import {
  cleanServiceList, currenciesIn, deglueBrandName, evaluateClaimText, expectedCurrencyForGeography,
  isClaimFieldKey,
  hasGarbleToken, isConcatenatedJunk, hasGarbleClause, isGarbleClaimPhrase,
  isGluedNameGarble, isPriceGarble, isTruncatedFinalToken,
  isLogoLikeMedia, isTaglineOrNavJunk, isUsableMediaUrl, normalizeFieldText, normalizeTownName,
  repairGarbleText, suppressGarbleClauses, suppressPriceFragments,
  validateGeography,
} from "./extraction-quality-gate";
export { expectedCurrencyForGeography };
import {
  crossBrandName, isJunkClaimPhrase, isTruncatedClaim,
  repairForeignNameCopy, stripSampleCredits,
} from "./brand-field-cleanup";
export {
  crossBrandName, dropForeignNameSegments, foreignProperName,
  isTrueCompetitorClaim, repairForeignNameCopy, stripSampleCredits,
  type CrossBrandNameOptions, type ForeignRepairResult,
} from "./brand-field-cleanup";
import { hasTestShaLabel, isBlockedClaimCopy, stripTestShaLabel } from "./brand-brain-wiring";
import { hasProvenancedPrice } from "./price-provenance";
import { clauseResidueTokens, isFragmentServicePhrase, isGenericServicePhrase, isTemplateServicePhrase, offerTokens } from "./straight-path";
import { sanitizeAudienceValue, slotForFieldKey } from "./typed-fact";

export type AdmissionVerdict = "admit" | "repair" | "ask-owner" | "block";
export interface SlotAdmission {
  slot: string;
  fieldKey: string;
  score: number;
  verdict: AdmissionVerdict;
  reasons: string[];
  /** Deterministic safe repair, present only on verdict=repair. */
  repairedValue?: string;
  /** Media repair: broken photo replaced by labelled stock. */
  mediaFallback?: "labelled-stock";
}
export interface AdmissionEval {
  score: number;
  verdict: AdmissionVerdict;
  slots: SlotAdmission[];
  receipt: string;
}
export interface AdmissionField {
  fieldKey: string;
  value: string;
  state?: string;
  brandId?: string;
}

/* OLD PATH DISABLED: local BLOCKED_CLAIM copy also penalised
   boundaries.claims-to-avoid — the warning list whose whole job
   is naming those claims — so evidenced claims were dropped at
   the write gate while garbled claim text sailed through.
   One definition now: isBlockedClaimCopy (brand-brain-wiring). */
const PRICE_TOKEN = /(?:EUR|€|GBP|£|USD|\$)\s?\d/;
const KNOWN_PACKS = new Set([
  "clinics", "hotels-experiences", "hospitality", "real-estate", "salons-spas",
  "fitness-coaching", "generic",
]);

function verdictFor(score: number, repairable: boolean): AdmissionVerdict {
  if (score >= 85) return repairable ? "repair" : "admit";
  if (score >= 40) return repairable ? "repair" : "ask-owner";
  return "block";
}

/* OLD PATH DISABLED (fresh 1df7f11): local EXPECTED_CURRENCY copy
   here, while generation had its own narrower Malta/UK check —
   the two disagreed on which fragments were foreign. One
   definition now in extraction-quality-gate, re-exported above. */
/** Optional identity context for the foreign proper-name gate.
 *  All optional for backward compatibility: without brandName or
 *  confirmedText the gate cannot judge ownership and stays off,
 *  exactly as before (apps callers unchanged until they pass it). */
export interface AdmissionIdentityContext {
  brandName?: string;
  confirmedText?: string;
  domainToken?: string;
  /** Own/Places identity names (identityNameAllowlist, proof
   *  8311d8a): display-name variants of this brand are never
   *  foreign and never garble. Server-derived, no brand list. */
  allowlist?: readonly string[];
}
function evaluateField(
  field: AdmissionField, brandId?: string,
  context: { geography?: string; sectorPack?: string } & AdmissionIdentityContext = {},
): SlotAdmission {
  const slot = slotForFieldKey(field.fieldKey);
  const raw = field.value ?? "";
  const reasons: string[] = [];
  let score = 100;
  let repaired: string | undefined;
  let mediaFallback: SlotAdmission["mediaFallback"];
  // Own/Places identity names: never foreign, never garble
  // (proof 8311d8a — "LivingWell" is a name, "HealthClub" garble).
  const identityNames = [
    ...(context.brandName ? [context.brandName] : []),
    ...(context.allowlist ?? []),
  ];

  // Cross-brand binding is absolute: foreign facts never admit.
  if (brandId && field.brandId && field.brandId !== brandId) {
    return { slot, fieldKey: field.fieldKey, score: 0, verdict: "block", reasons: ["cross-brand"] };
  }
  if (!raw.trim()) {
    return { slot, fieldKey: field.fieldKey, score: 0, verdict: "block", reasons: ["empty"] };
  }
  // TEST/workspace label: deterministic strip repair.
  let value = raw;
  if (hasTestShaLabel(raw) || /\bTEST\b\s+[0-9a-f]{7,40}\b/.test(raw)) {
    value = stripTestShaLabel(raw);
    reasons.push("test-label");
    score -= 15;
    repaired = value;
    if (!value) score = 0;
  }
  // Encoding garble in any slot.
  const normalized = normalizeFieldText(value);
  if (/�|&[a-z]+;|%[0-9a-f]{2}/i.test(raw) && normalized !== value) {
    reasons.push("encoding");
    score -= 10;
    repaired = normalized;
    value = normalized;
  }

  /* Price-garble repair (fresh 632279a Zeris 1/3): generated copy
     with a converter splice blocked at save even though the clean
     remainder is deterministic — suppress foreign/garble fragments
     and save the repaired copy with receipt, never block the owner
     for Kairo's own composition. Unrepairable garble still blocks.
     OLD PATH DISABLED: price-garble = block -70/-85, 2 of 3 drafts
     unsaved. */
  const expectedCurrencyEarly = expectedCurrencyForGeography(context.geography);
  const priceRepair = (v: string): string | undefined => {
    // Draft copy only: Brand Brain field admission still blocks /
    // ask-owner on garble (never silently rewrite a fact).
    if (!/^content\.(headline|caption)$/.test(field.fieldKey)) return undefined;
    // Foreign fragments first; if the garble is same-currency
    // splice, drop every price fragment — copy without a price
    // beats an unsaved draft.
    // Clause-level first (extra batch): one garble clause diluted
    // by clean caption words escaped the whole-text check and
    // saved verbatim. Suppress that clause, keep clean copy.
    // OLD PATH DISABLED: whole-caption isPriceGarble only.
    let clean = suppressGarbleClauses(
      suppressPriceFragments(v, expectedCurrencyEarly ?? undefined),
      expectedCurrencyEarly ?? undefined);
    if ((!clean || clean === v || isPriceGarble(clean) || hasGarbleClause(clean))
      && (isPriceGarble(v) || hasGarbleClause(v)))
      clean = suppressGarbleClauses(suppressPriceFragments(v, null), null);
    return clean && clean !== v && !isPriceGarble(clean) && !hasGarbleClause(clean)
      && !(expectedCurrencyEarly && currenciesIn(clean).some((c) => c !== expectedCurrencyEarly))
      ? clean : undefined;
  };
  switch (slot) {
    case "name": {
      const deglued = deglueBrandName(value).trim();
      if (deglued !== value.trim()) {
        reasons.push("name-glued");
        score -= 20;
        repaired = deglued;
        value = deglued;
      }
      if (isGluedNameGarble(value)) { reasons.push("name-garble"); score -= 70; repaired = undefined; }
      if (value.trim().split(/\s+/).length > 6) { reasons.push("name-too-long"); score -= 40; }
      break;
    }
    case "location": {
      const town = normalizeTownName(value);
      if (town !== value.trim()) {
        reasons.push("town-encoding");
        score -= 15;
        repaired = town;
        value = town;
      }
      const geo = validateGeography(value);
      if (!geo.ok) { reasons.push(`town-${geo.reason ?? "invalid"}`); score -= 65; repaired = undefined; }
      else if (/^malta$/i.test(value.trim())) { reasons.push("town-missing"); score -= 45; }
      break;
    }
    case "heroOffer": {
      /* Generic-absence admission (fix-loop5 A.1): a service
         value with no exact canonical term for the pack asks
         the owner, never saves as a Confirmed service fact.
         Owner-tapped umbrella template label admits as the
         sector-level tap it is. */
      if (isGenericServicePhrase(value, context.sectorPack, context.brandName ?? "")
        && !isTemplateServicePhrase(value, context.brandName ?? "")) {
        reasons.push("offer-generic-no-canonical-service"); score -= 60;
      }
      // Residue parity (fix-loop8 A.2): fragment heroOffer
      // value never saves as a Confirmed service fact. A
      // multi-item list repairs per item below (clean items
      // survive); a pure-nonsense item residuals the whole.
      const offerItems = value.split(/[,;]|(?<=[.!?])\s+/)
        .map((item) => item.trim()).filter(Boolean);
      const cleanedEarly = cleanServiceList(value);
      const pureNonsenseItem = offerItems.some((item) => {
        if (cleanedEarly.services.some(
          (service) => service.toLowerCase() === item.toLowerCase()))
          return false;
        const itemTokens = offerTokens(item);
        return itemTokens.length > 0
          && clauseResidueTokens(context.sectorPack ?? "", item,
            context.brandName ?? "").length === itemTokens.length;
      });
      if ((offerItems.length <= 1 || pureNonsenseItem)
        && isFragmentServicePhrase(value, context.sectorPack ?? "",
          context.brandName ?? "")) {
        reasons.push("offer-fragment-residue"); score -= 60;
      }
      if (isTaglineOrNavJunk(value)) { reasons.push("offer-tagline-nav"); score -= 80; }
      const cleaned = cleanServiceList(value);
      if (cleaned.unknown) { reasons.push("offer-junk"); score -= 70; }
      else if (cleaned.rejected.length) {
        reasons.push("offer-partial-junk");
        score -= 25;
        repaired = cleaned.services.join(", ");
      }
      break;
    }
    case "offerPrice": {
      if (isPriceGarble(value)) {
        const clean = priceRepair(value);
        reasons.push("price-garble");
        if (clean) { score -= 30; repaired = clean; value = clean; }
        else score -= 85;
      }
      else if (isTaglineOrNavJunk(value)) { reasons.push("offer-tagline-nav"); score -= 80; }
      else if (PRICE_TOKEN.test(value) && !hasProvenancedPrice(value)) {
        reasons.push("price-no-provenance");
        score -= 50;
      }
      break;
    }
    case "audience": {
      // Foreign repair first (a879): "Couples visiting Ta' Cenc"
      // is a segment once the foreign clause suppresses.
      const audFix = (context.brandName || context.allowlist?.length)
        ? repairForeignNameCopy(value, context.brandName, context.domainToken,
            { allowlist: context.allowlist ?? [] }) : undefined;
      const audValue = audFix?.value ?? value;
      if (!sanitizeAudienceValue(audValue)) { reasons.push("audience-not-segment"); score -= 70; }
      break;
    }
    case "sector": {
      const pack = value.trim().toLowerCase();
      if (field.fieldKey === "identity.sector-pack-id" && !KNOWN_PACKS.has(pack)) {
        // Non-demo packs are legitimate routing, just unproven here.
        reasons.push("sector-non-demo");
        score -= 20;
      }
      break;
    }
    case "media": {
      const urls = value.split(/\s+/).filter(Boolean);
      const usable = urls.filter((url) => isUsableMediaUrl(url) && !isLogoLikeMedia(url, "", context.brandName ?? ""));
      if (!usable.length) {
        reasons.push("media-broken");
        score -= 55;
        // Deterministic safe repair: labelled sector stock fills,
        // never a broken image labelled "Your photo".
        mediaFallback = "labelled-stock";
        repaired = "";
      } else if (usable.length < urls.length) {
        reasons.push("media-partial-broken");
        score -= 20;
        repaired = usable.join(" ");
      }
      break;
    }
    default: {
      const deglued = deglueBrandName(value);
      if (deglued !== value) { reasons.push("name-glued"); score -= 15; repaired = deglued; value = deglued; }
      // Warning-list fields (claims-to-avoid / prohibited wording)
      // NAME blocked claims; that is their job, not a claim being
      // made. Garble in them still blocks: a concatenated claim
      // list is junk, never a stored boundary.
      const warningList = /^boundaries\.|^voice\.prohibited-wording/.test(field.fieldKey);
      if (warningList) {
        /* Shared claims set (fresh 7457f5b r2): truncated final
           token ("…proces"), junk claim phrase and concatenated
           garble ("BlackNovember") judged identically here, in
           cleanup, readiness and shadow-core. A concatenated
           token is deterministically repairable by splitting;
           a truncated/junk phrase blocks.
           OLD PATH DISABLED 2026-12-23: concatenated-junk/glued
           checks only — "proces" tail and "BlackNovember" admitted. */
        const claimPhrases = (text: string) => text
          .replace(/^verify before repeating:\s*/i, "")
          .split(";").map((phrase) => phrase.trim()).filter(Boolean);
        const phraseJunk = (phrase: string) =>
          isTruncatedClaim(phrase) || isJunkClaimPhrase(phrase)
          || isGarbleClaimPhrase(phrase, identityNames);
        const repairedClaims = repairGarbleText(value, identityNames);
        if (claimPhrases(value).some(phraseJunk)
          || isConcatenatedJunk(value) || isGluedNameGarble(value)) {
          if (repairedClaims !== value
            && !claimPhrases(repairedClaims).some(phraseJunk)
            && !isConcatenatedJunk(repairedClaims)
            && !isGluedNameGarble(repairedClaims)) {
            reasons.push("claims-garble-repaired");
            score -= 15; repaired = repairedClaims; value = repairedClaims;
          } else {
            reasons.push("claims-garble"); score -= 80; repaired = undefined;
          }
        }
        if (isPriceGarble(value)) {
          const clean = priceRepair(value);
          reasons.push("price-garble");
          if (clean) { score -= 30; repaired = clean; value = clean; }
          else { score -= 70; repaired = undefined; }
        }
      } else if (isBlockedClaimCopy(value)) { reasons.push("claim-blocked"); score -= 90; }
      if (((PRICE_TOKEN.test(value) && isPriceGarble(value))
        || (/^content\.(headline|caption)$/.test(field.fieldKey) && hasGarbleClause(value)))
        && !reasons.includes("price-garble")) {
        const clean = priceRepair(value);
        reasons.push("price-garble");
        if (clean) { score -= 30; repaired = clean; value = clean; }
        else score -= 70;
      }
      break;
    }
  }
  /* Foreign proper-name gate (fresh 7457f5b r2): with identity
     context supplied, a capitalised multiword/apostrophe name
     that is not the brand/domain/geography/confirmed/locality
     ("Ta' Cenc" in a Kempinski headline/caption/CTA, products,
     offers, audience, geography or claims) blocks the save.
     Without brandName/confirmedText it stays off (backward
     compatible for existing apps callers).
     OLD PATH DISABLED 2026-12-23: admission had no proper-name
     check at all; contaminated drafts saved clean. */
  /* Repair-first (proof a879): sample credits strip and foreign
     clauses/tokens suppress; only a true competitor claim (or
     nothing meaningful surviving) blocks the whole draft/field.
     OLD PATH DISABLED 2026-12-23: any foreign token = -90 block,
     3/15 saved. */
  const creditClean = stripSampleCredits(value);
  if (creditClean !== value) {
    reasons.push("sample-credit-stripped"); score -= 10;
    repaired = creditClean; value = creditClean;
  }
  if ((context.brandName || context.confirmedText || context.allowlist?.length)
    && /^(?:content\.(?:headline|caption)|identity\.(?:contact|products-services|offers|geography)|audience\.|boundaries\.claims-to-avoid)/.test(field.fieldKey)) {
    const gateOpts = {
      // A geography value never allowlists itself.
      ...(context.geography && field.fieldKey !== "identity.geography"
        ? { geography: context.geography } : {}),
      ...(context.confirmedText ? { confirmedText: context.confirmedText } : {}),
      ...(context.allowlist?.length ? { allowlist: context.allowlist } : {}),
    };
    if (crossBrandName(value, context.brandName, context.domainToken, gateOpts)) {
      const fix = repairForeignNameCopy(value, context.brandName, context.domainToken, gateOpts);
      if (fix.competitorClaim) {
        reasons.push("foreign-competitor-claim"); score -= 90; repaired = undefined;
      } else if (fix.value && field.fieldKey !== "identity.geography") {
        reasons.push("foreign-brand-repaired"); score -= 20;
        repaired = fix.value; value = fix.value;
      } else {
        reasons.push("foreign-brand-name"); score -= 90; repaired = undefined;
      }
    }
  }
  /* Draft-copy token garble (r2 + proof 8311d8a LivingWell):
     "BlackNovember"/"HealthClub" in a headline/caption/CTA
     repairs by splitting; a truncated token anywhere ("…proces",
     mid-caption "trainin" offer garble) blocks — copy cut
     mid-word never saves. Own/Places name tokens exempt.
     OLD PATH DISABLED 2026-12-23: truncated FINAL token only,
     unrepairable mid-copy garble saved verbatim. */
  if (/^(?:content\.(?:headline|caption)|identity\.contact)$/.test(field.fieldKey)
    && !reasons.includes("foreign-brand-name")
    && !reasons.includes("foreign-competitor-claim")) {
    // Terminal punctuation = completed sentence ("...owner's
    // manual."), not mid-word slicing; claims gate stays strict.
    if (isTruncatedFinalToken(value) && !/[.!?…]["'”’)]?\s*$/.test(value.trim())) {
      reasons.push("truncated-copy"); score -= 80; repaired = undefined;
    } else if (hasGarbleToken(value, identityNames)) {
      const garbleRepaired = repairGarbleText(value, identityNames);
      if (garbleRepaired !== value && !hasGarbleToken(garbleRepaired, identityNames)) {
        reasons.push("garble-repaired");
        score -= 15; repaired = garbleRepaired; value = garbleRepaired;
      } else if (garbleRepaired === value || hasGarbleToken(garbleRepaired, identityNames)) {
        // Unrepairable garble (truncated token): block, never save.
        // A completed sentence ending in a prefix-word ("manual.")
        // is owner copy: hasGarbleToken already exempts vocabulary,
        // and the final-token check above handled punctuation.
        reasons.push("garble-copy"); score -= 80; repaired = undefined;
      }
    }
  }
  // GBP junk (fresh 5d3e78): a clean foreign-currency price for a
  // known-country brand is converter junk until owner confirms.
  // OLD PATH DISABLED: fields evaluated independently, geography in
  // the same batch never cross-checked, GBP admitted 100/100 Malta.
  const expectedCurrency = expectedCurrencyForGeography(context.geography);
  if (expectedCurrency && currenciesIn(value).some((c) => c !== expectedCurrency)
    && !reasons.includes("price-garble")) {
    const clean = priceRepair(value);
    reasons.push("currency-country-mismatch");
    if (clean) { score -= 30; repaired = clean; value = clean; }
    else { score -= 45; repaired = undefined; }
  }
  // Salon positioning = hotel (fresh 5d3e78): positioning naming a
  // different demo sector than the pack never admits silently.
  if (context.sectorPack === "salons-spas" && /description|value-proposition|positioning/.test(field.fieldKey)
    && /\b(?:is a (?:boutique )?hotel|hotel guests|guest stays|welcoming guests)\b/i.test(value)) {
    reasons.push("sector-positioning-mismatch"); score -= 70; repaired = undefined;
  }
  // Claim admission parity (Slice 4): description/positioning/
  // motivation fields pass the same garble/truncation/superlative/
  // casing gate as offers (evaluateClaimText). Rejected claims
  // block to a Suggested residual; casing/split repairs apply.
  // Category carries the superlative/garble half (a label may be
  // lowercase and short). claims-to-avoid stays exempt (warning
  // list above). OLD PATH DISABLED 2026-12-23: nav-dump + narrow
  // blocked-claim list only — "leading … clinic in malta",
  // "best coffee in malta | gzira & st", "fpistachio croisant"
  // and lowercase truncated claims admitted 100/100 as Brand fact.
  if (isClaimFieldKey(field.fieldKey) || field.fieldKey === "identity.category") {
    const claim = evaluateClaimText(value, {
      fieldKey: field.fieldKey, identity: identityNames,
    });
    const claimReasons = field.fieldKey === "identity.category"
      ? claim.reasons.filter((r) => r === "claim-superlative" || r === "claim-garble")
      : claim.reasons;
    if (claim.verdict === "reject" && claimReasons.length) {
      for (const reason of claimReasons)
        if (!reasons.includes(reason)) reasons.push(reason);
      // Legacy reason alias (fresh 1df7f11 receipts/tests).
      if (claimReasons.includes("claim-nav-junk")
        && !reasons.includes("positioning-nav-junk"))
        reasons.push("positioning-nav-junk");
      score -= 85; repaired = undefined;
    } else if (claim.verdict === "repair" && claim.value
      && field.fieldKey !== "identity.category"
      && !reasons.some((r) => r.startsWith("claim-"))) {
      for (const reason of claim.reasons)
        if (!reasons.includes(reason)) reasons.push(reason);
      score -= 15; repaired = claim.value; value = claim.value;
    }
  }
  score = Math.max(0, Math.min(100, score));
  const repairable = repaired !== undefined && score >= 40;
  const verdict = verdictFor(score, repairable);
  return {
    slot, fieldKey: field.fieldKey, score, verdict, reasons,
    ...(verdict === "repair" && repaired !== undefined ? { repairedValue: repaired } : {}),
    ...(mediaFallback && verdict === "repair" ? { mediaFallback } : {}),
  };
}

/** Evaluate a set of fields/draft slots before saving. Overall
 *  verdict is the worst slot verdict (block > ask-owner > repair
 *  > admit); overall score is the minimum slot score. */
export function evaluateAdmission(
  fields: readonly AdmissionField[],
  opts: { brandId?: string; geography?: string; sectorPack?: string }
    & AdmissionIdentityContext = {},
): AdmissionEval {
  const geography = opts.geography
    ?? fields.find((f) => /geography|location/.test(f.fieldKey))?.value;
  const sectorPack = opts.sectorPack
    ?? fields.find((f) => f.fieldKey === "identity.sector-pack-id")?.value;
  const slots = fields.map((field) => evaluateField(field, opts.brandId, {
    geography, sectorPack,
    ...(opts.brandName ? { brandName: opts.brandName } : {}),
    ...(opts.confirmedText ? { confirmedText: opts.confirmedText } : {}),
    ...(opts.domainToken ? { domainToken: opts.domainToken } : {}),
    ...(opts.allowlist?.length ? { allowlist: opts.allowlist } : {}),
  }));
  const rank: Record<AdmissionVerdict, number> = { admit: 0, repair: 1, "ask-owner": 2, block: 3 };
  const verdict = slots.reduce<AdmissionVerdict>(
    (worst, slot) => (rank[slot.verdict] > rank[worst] ? slot.verdict : worst), "admit");
  const score = slots.length ? Math.min(...slots.map((slot) => slot.score)) : 0;
  const receipt = slots
    .map((slot) => `admission ${slot.slot} ${slot.score}/100 ${slot.verdict}${slot.reasons.length ? ` (${slot.reasons.join(",")})` : ""}`)
    .join(" · ")
    .slice(0, 320);
  return { score, verdict, slots, receipt };
}

/** Admission for one Brand Brain field save. Pass brandName /
 *  confirmedText / domainToken to enable the foreign-name gate. */
export function evaluateFieldAdmission(
  fieldKey: string, value: string,
  opts: { brandId?: string; fieldBrandId?: string; geography?: string; sectorPack?: string }
    & AdmissionIdentityContext = {},
): SlotAdmission {
  return evaluateAdmission(
    [{ fieldKey, value, ...(opts.fieldBrandId ? { brandId: opts.fieldBrandId } : {}) }],
    opts,
  ).slots[0]!;
}

/** Admission for a draft save (title/caption/CTA as copy slots).
 *  Pass brandName (and confirmedText/geography/domainToken when
 *  known) so a foreign proper name in headline/caption/CTA
 *  blocks; omitting them keeps the previous behaviour exactly. */
export function evaluateDraftAdmission(
  draft: { title?: string; caption?: string; cta?: string },
  opts: { brandId?: string; geography?: string; sectorPack?: string }
    & AdmissionIdentityContext = {},
): AdmissionEval {
  const fields: AdmissionField[] = [];
  if (draft.title) fields.push({ fieldKey: "content.headline", value: draft.title });
  if (draft.caption) fields.push({ fieldKey: "content.caption", value: draft.caption });
  if (draft.cta) fields.push({ fieldKey: "identity.contact", value: draft.cta });
  // Caption copy: TEST/glue/encoding are repairs, blocked claims
  // and price garble block; ordinary owner copy admits.
  return evaluateAdmission(fields, opts);
}
