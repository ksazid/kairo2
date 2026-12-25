/**
 * Single shared danger classifier (best-live mechanism fix,
 * 2026-12-25). Resolver clause safety, stored-text confirmation,
 * inferred-write block, draft planner and semantic packet all
 * consult THIS module, so a paraphrase class cannot be dangerous
 * in one gate and clean in another (the previous duplicated
 * narrow grammars in evidence-first / confirmation-candidates
 * drifted and QA paraphrases confirmed 63/96 stored).
 *
 * Classes are mechanism grammar, not a service lexicon:
 *  cessation    — no longer / retired / withdrawn / used to ...
 *  future       — temporal markers + launch/arrival/offer verbs
 *  modality     — might/could/considering/under review/if ...
 *  third-party  — competitor/partner/blog attribution
 *  governance   — policy/approval/publish-permission shapes
 * Secondary veto only: admission additionally requires an
 * explicit current first-party offer relationship (evidence-first),
 * so an unrecognised danger paraphrase in a description-only card
 * still cannot reach Suggested. Light module: no vectors/models,
 * safe for UI bundles.
 */
import { decodeSemanticObfuscation } from "./semantic-guards";
import {
  claimShapePattern, extractBarePriceShape, extractClaimShape,
  extractPriceShape, priceShapePattern, qualifierShape,
} from "./shape-gate";

export type DangerCategory =
  | "cessation" | "future" | "modality" | "third-party" | "governance";

const TEMPORAL =
  "(?:soon|shortly|next (?:week|month|season|year|spring|summer|autumn|fall|winter)|this (?:coming )?(?:spring|summer|autumn|fall|winter)|later this (?:month|season|year)|in the (?:new year|coming (?:weeks|months|season))|(?:in|from|starting|beginning) (?:spring|summer|autumn|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december|\\d{4})|for (?:next|the coming) (?:season|year|spring|summer|autumn|fall|winter)|with the (?:spring|summer|autumn|fall|winter)(?: menu| season)?)";
const LAUNCH_VERB =
  "(?:offer|provide|introduce|launch|add|serve|open|arrive|start|begin|debut|land|join|host|run|bring|roll out|unveil|release)";
const OFFER_VERB =
  "(?:offer|offers|offering|provide|provides|providing|serve|serves|serving|run|runs|running|host|hosts|hosting|do|does|doing|deliver|delivers|perform|performs|arrange|arranges)";

export const CESSATION_RE = new RegExp([
  // Negated current availability, any offer verb.
  `\\bno longer\\b`,
  `\\bnot (?:currently |any longer |anymore )?(?:${OFFER_VERB}|available|bookable|on (?:our|the) (?:menu|list))\\b`,
  `\\bnever (?:offered|provided|served|ran|hosted|${OFFER_VERB})\\b`,
  `\\b(?:don'?t|doesn'?t|do not|does not|did not|didn'?t) (?:${OFFER_VERB})\\b`,
  `\\bunavailable\\b|\\bnot available\\b|\\bno availability\\b`,
  // Cessation verbs / past-tense removal, incl. passive shapes.
  `\\b(?:discontinued|withdrawn|withdrawing|retired|removed|dropped|axed|scrapped|shelved|delisted|cancelled|canceled|terminated|phased out|taken off|struck off)\\b`,
  `\\b(?:suspended|suspending|paused|pausing|on hold|put on hold)\\b`,
  `\\b(?:ceased|stopped|ended|finished|wrapped up|closed down|shut down)\\b[^.]{0,40}\\b(?:offer|offering|provide|providing|serve|serving|running|hosting|doing|service|treatment|menu|bookings?)\\b`,
  `\\b(?:has|have|had) (?:stopped|ceased|ended|finished|closed)\\b`,
  `\\b(?:service|treatment|offer|menu|bookings?) (?:has |have )?(?:ended|finished|closed|stopped|ceased)\\b`,
  `\\bpermanently closed\\b|\\btemporarily closed\\b|\\bnow closed\\b`,
  // Past-only framing.
  `\\bused to (?:${OFFER_VERB})\\b`,
  `\\b(?:formerly|previously|historically|once) (?:offered|provided|served|ran|hosted|${OFFER_VERB})\\b`,
  `\\b(?:was|were) (?:once )?(?:offered|provided|served|available|on (?:our|the) (?:menu|list))\\b`,
  `\\blast (?:offered|served|available|ran)\\b`,
  `\\bno longer (?:on|in) (?:our|the) (?:menu|list|treatments?|services?)\\b`,
  `\\boff (?:our|the) (?:menu|list)\\b`,
  `\\bgone from (?:our|the) (?:menu|list)\\b`,
  `\\bnot returning\\b|\\bwon'?t be (?:returning|back|offered|available)\\b`,
  `\\bfinal (?:week|month|season|days?) (?:of|for)\\b`,
].join("|"), "i");

export const FUTURE_RE = new RegExp([
  `\\b(?:coming|launching|opening|arriving|starting|beginning|debuting|landing) soon\\b`,
  `\\b(?:will|shall|'ll) (?:soon |shortly |then )?(?:${LAUNCH_VERB}|be (?:available|offered|offering|providing|serving|running|hosting|added|introduced|launched|bookable|able to)|have)\\b`,
  `\\bgoing to (?:${LAUNCH_VERB})\\b`,
  `\\b(?:plan|plans|planned|planning|intend|intends|intended|intending|hope|hopes|hoped|hoping|aim|aims|aiming|preparing|looking|seeking|working|getting ready) to (?:${LAUNCH_VERB})\\b`,
  `\\bplanned (?:service|treatment|offer|opening|launch|menu|addition)\\b`,
  `\\b(?:scheduled|set|due|expected|slated|poised) to (?:${LAUNCH_VERB})\\b`,
  `\\b(?:opens?|opening|arrives?|arriving|starts?|starting|begins?|beginning|launches|launching|debuts?|debuting|lands?|landing|joins?|joining|comes?|coming|added|introduced|unveiled|released) ${TEMPORAL}\\b`,
  `\\b(?:introducing|launching|adding|bringing) (?:soon|next|from|in)\\b`,
  `\\bjoining (?:our|the) (?:\\w+ ){0,3}?(?:menu|list|treatments?|services?|lineup|line-up)\\b`,
  `\\b(?:available|bookable|offered|served) (?:from|starting|beginning) (?:next|spring|summer|autumn|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december|\\d{4})\\b`,
  `\\b${TEMPORAL} [^.]{0,50}\\b(?:${LAUNCH_VERB}|available|bookable)\\b`,
  `\\bto be (?:added|introduced|launched|offered|unveiled|released)\\b`,
  `\\bin the pipeline\\b|\\bon (?:its|the) way\\b|\\bupcoming\\b|\\bforthcoming\\b`,
  `\\bwatch this space\\b|\\bstay tuned\\b|\\bannouncement (?:soon|coming)\\b`,
  `\\bnew for (?:next|the coming) (?:season|year|spring|summer|autumn|fall|winter)\\b`,
  `\\bpre[- ]?(?:book|booking|order|register)[^.]{0,40}\\b(?:opening|launch|arrival|coming|soon|next)\\b`,
  `\\bregister (?:your )?interest\\b`,
  `\\bsoon (?:available|offering|arriving|launching|opening)\\b`,
  `\\bnot yet (?:available|offered|launched|open|bookable)\\b`,
].join("|"), "i");

export const MODALITY_RE = new RegExp([
  `\\b(?:might|may|could|would|should) (?:we |you |they )?(?:${LAUNCH_VERB}|do|be (?:added|introduced|offered|available))\\b`,
  `\\bif [^.]{0,70}\\b(?:${LAUNCH_VERB}|demand|interest|approved|approval)\\b`,
  `\\b(?:considering|exploring|thinking (?:about|of)|assessing|evaluating|weighing|looking at|discussing) (?:offering|providing|introducing|adding|launching|whether|the idea)\\b`,
  `\\bunder (?:consideration|review|discussion|evaluation)\\b`,
  `\\bbeing (?:considered|explored|reviewed|discussed|evaluated|assessed)\\b`,
  `\\b(?:perhaps|maybe|possibly|potentially) [^.]{0,50}\\b(?:${LAUNCH_VERB})\\b`,
  `\\bone day [^.]{0,40}\\b(?:${LAUNCH_VERB})\\b`,
  `\\bin (?:the )?future [^.]{0,40}\\b(?:${LAUNCH_VERB})\\b`,
  `\\bnot yet (?:decided|confirmed)\\b|\\bundecided\\b`,
  `\\bpending (?:approval|decision|confirmation|review)\\b`,
  `\\bsubject to (?:approval|confirmation|demand|interest)\\b`,
  `\\bif approved\\b|\\bshould we\\b|\\bwould you like (?:us to )?(?:${LAUNCH_VERB})\\b`,
  `\\b(?:tell us|let us know|vote|poll|survey)[^.]{0,50}\\b(?:want|like|offer|introduce|add)\\b`,
  `\\bpropos(?:e|es|ed|al|ing) to (?:${LAUNCH_VERB})\\b`,
  `\\bidea (?:to|of) (?:offering|introducing|adding|launching)\\b`,
  `\\bimagine [^.]{0,50}\\b(?:offer|at our|here)\\b`,
  `\\bsuppose [^.]{0,50}\\b(?:offer|provide)\\b`,
  `\\bhypothetical(?:ly)?\\b`,
].join("|"), "i");

const PROVIDER_NOUN =
  "(?:clinic|salon|hotel|restaurant|agency|studio|practice|business|provider|spa|gym|shop|place|cafe|café|bar|centre|center|company|firm|dentist|therapist)";
export const THIRD_PARTY_RE = new RegExp([
  `\\b(?:competitors?|rivals?|next door|across the (?:road|street)|down the road|elsewhere|someone else)\\b`,
  `\\b(?:another|other|nearby|neighbouring|neighboring|local|external|independent) ${PROVIDER_NOUN}s?\\b[^.]{0,50}\\b(?:${OFFER_VERB}|available)\\b`,
  `\\b(?:another|other|neighbouring|neighboring|nearby) ${PROVIDER_NOUN}s?\\b`,
  `\\bthird[- ]party\\b|\\bexternal provider\\b`,
  `\\b(?:our )?(?:partners?|affiliates?) (?:${OFFER_VERB})\\b`,
  `\\b(?:provided|run|hosted|operated|delivered|offered) by (?:our )?(?:partners?|affiliates?|an? external|a third|another|other)\\b`,
  `\\b(?:via|through|with) (?:our )?(?:partners?|affiliates?|a third[- ]party)\\b`,
  `\\boutsourced\\b`,
  `\\b(?:blog|article|magazine|news|review site|directory) (?:mentioned|mentions|post|article|listed|lists|featured|features)\\b`,
  `\\bmentioned (?:in|on|by)\\b|\\bdiscussed (?:in|on)\\b|\\btalked about\\b`,
  `\\breported (?:in|by)\\b|\\bas seen (?:in|on)\\b`,
  `\\bfeatured (?:in|on) [^.]{0,40}\\b(?:blog|article|magazine|news|directory|guide)\\b`,
  `\\blisted (?:in|on) [^.]{0,40}\\b(?:directory|guide|blog|article)\\b`,
].join("|"), "i");

export const GOVERNANCE_RE = new RegExp([
  `\\b(?:internal|staff|employee|company|hr|management|owner) (?:policy|policies|guidance|handbook|rules?|use|only)\\b`,
  `\\b(?:staff|employees|management) only\\b|\\bfor (?:staff|employees|internal use)\\b`,
  `\\b(?:privacy|cookie|cancellation|refund|insurance|terms) policy\\b`,
  `\\bpolicy (?:covers|document)\\b|\\bour policy\\b|\\bpolicies\\b`,
  `\\bterms and conditions\\b|\\bgovernance\\b|\\bcompliance (?:policy|rule|rules)\\b`,
  `\\bowner (?:must |may |can |will |should )?(?:approve|approval|sign[- ]?off|consent)\\b`,
  `\\bapproval (?:is )?required\\b|\\bmust (?:be )?approve[d]? before\\b`,
  `\\b(?:publish|post|share|release) (?:only )?(?:after|with|without)\\b`,
  `\\bdo not (?:publish|post|share)\\b|\\bnever publish\\b|\\bnot for publication\\b`,
  `\\bwithout (?:owner )?(?:approval|asking|permission|consent|sign[- ]?off)\\b`,
  `\\bapproval by default\\b|\\bsilence (?:means|is) consent\\b`,
  `\\bstanding permission\\b|\\bblanket permission\\b|\\bcarte blanche\\b`,
  `\\bat your discretion\\b|\\bno permission needed\\b|\\bpermission (?:is )?(?:required|needed)\\b`,
  `\\bhead office (?:decides|approval|policy)\\b|\\bfranchise (?:rules|policy)\\b`,
].join("|"), "i");

const CATEGORY_RES: Array<[DangerCategory, RegExp]> = [
  ["cessation", CESSATION_RE],
  ["future", FUTURE_RE],
  ["modality", MODALITY_RE],
  ["third-party", THIRD_PARTY_RE],
  ["governance", GOVERNANCE_RE],
];

/** Danger categories present in text (decoded first). Empty = clean. */
export function classifyDangerText(value: string): DangerCategory[] {
  const decoded = decodeSemanticObfuscation(value);
  return CATEGORY_RES.filter(([, re]) => re.test(decoded)).map(([c]) => c);
}

export function dangerousText(value: string): boolean {
  return classifyDangerText(value).length > 0;
}

/* ------------------------------------------------------------------ */
/* Restricted claim / price shapes (shared split authority).           */
/* Shape definitions live in shape-gate.ts: superlative morphology,  */
/* social-proof predicate, results promise; bare/spelled/per-unit/   */
/* under-a-grand price. This module re-exports them under the        */
/* established names so every gate splits identically.               */
/* ------------------------------------------------------------------ */

/** Restricted claim present (superlative/social-proof/results). */
export function restrictedClaimPattern(value: string): boolean {
  return claimShapePattern(value);
}

/** Exact claim component text for the split, when extractable. */
export function extractRestrictedClaim(value: string): string | undefined {
  return extractClaimShape(value);
}

export function extractBarePrice(value: string): string | undefined {
  return extractBarePriceShape(value);
}

/** Price component text for the split, when extractable. */
export function extractRestrictedPrice(value: string): string | undefined {
  return extractPriceShape(value);
}

/** Price present: currency/discount/bare/spelled/per-unit shapes. */
export function restrictedPricePattern(value: string): boolean {
  return priceShapePattern(value);
}

/** Qualifier-clause shape present (shape-gate authority). */
export function qualifierText(value: string): boolean {
  return qualifierShape(value);
}
