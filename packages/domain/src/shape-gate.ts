/**
 * Shape gate (best-live safety round 4, 2026-12-25).
 *
 * Mechanism, not a service lexicon: admission/confirmation/
 * downstream trust is decided by the SHAPE of the text —
 *   plain current offer clause vs extra qualifier clause,
 *   short clean service noun phrase vs sentence-like value,
 *   restricted claim/price shapes (superlative morphology,
 *   social-proof predicate, results promise, spelled/bare/
 *   per-unit price),
 *   PII shapes (spelled phone, born-DOB, spelled salary, home
 *   address, 8-digit Malta phone, obfuscated email).
 * A paraphrase that changes the words but keeps the shape is
 * caught; a plain clause / clean noun phrase that keeps the
 * shape stays admissible. Light module: no vectors/models,
 * safe for UI bundles. Danger categories (cessation/future/
 * modality/third-party/governance) remain in danger-classifier;
 * this module is the shape authority every gate shares.
 */
import {
  decodeSemanticObfuscation, semanticClaimPattern,
  semanticPricePattern, semanticPrivatePattern,
} from "./semantic-guards";

/* ------------------------------------------------------------------ */
/* Shared grammar fragments.                                           */
/* ------------------------------------------------------------------ */

export const NUMBER_WORDS = new Set([
  "zero", "oh", "one", "two", "three", "four", "five", "six",
  "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
  "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
  "nineteen", "twenty", "thirty", "forty", "fifty", "sixty",
  "seventy", "eighty", "ninety", "hundred", "thousand", "million",
]);
const NUMWORD =
  "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)";
const SPELLED_AMOUNT = `(?:${NUMWORD}(?:[- ](?:and[- ])?${NUMWORD}){0,6})`;
const MONTH =
  "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)";
const SEASON = "(?:spring|summer|autumn|fall|winter)";
const WEEKDAY =
  "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekdays?|weekends?)";
const CURRENCY_WORD = "(?:€|eur(?:os?)?|£|gbp|pounds?|\\$|usd|dollars?)";

export function shapeTokens(value: string): string[] {
  return decodeSemanticObfuscation(value).toLowerCase()
    .replace(/['’]/g, "'")
    .split(/[^a-z0-9€£$%'-]+/).filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Qualifier-clause shape.                                             */
/*                                                                     */
/* An extra subordinate/conditional/temporal/provider/approval       */
/* clause bound to the object. Plain adjuncts are NOT qualifiers:     */
/* recipient ("for patients"), location ("at our hotel", "in         */
/* Sliema"), current schedule ("daily", "every evening", "on         */
/* Saturdays"), coordinated service lists, descriptive noun           */
/* phrases ("with breakfast", "overlooking the harbour"). Those       */
/* are stripped/allowed by the clause analysis in evidence-first;     */
/* this predicate flags the qualifier shapes themselves.              */
/* ------------------------------------------------------------------ */

const QUALIFIER_RES: Array<[string, RegExp]> = [
  // Subordinate clause openers (grammar, any following predicate).
  ["subordinate-clause",
    /\b(?:although|though|whereas|once|whenever|unless|until|till|because|provided that|providing that|assuming|in case|as soon as|in the event|given that|so long as|as long as|only when|only if|only after|only before|subject to|depending on|depends on|pending|prior to)\b|\bwhile\s+(?:\w+\s+){0,4}?(?:continues|lasts|is|are|underway|in progress|available|stocks?|we|you|they)\b|\b(?:before|after)\s+(?:you|we|they|it|booking|approval|confirmation|signing|paying|registering)\b|\b(?:before|after)\s+(?:the\s+|our\s+|a\s+|an\s+)?(?:\w+\s+){0,3}?(?:arrives?|opens?|signs?|agrees?|returns?|reopens?|finishes|completes?|is ready|are ready|is approved|are approved)\b/i],
  // when/if + a predicate (bare "when" in a title is not a clause).
  ["conditional-clause",
    /\bif\s+\w+|\bwhen\s+(?:ready|available|approved|open|complete|done)\b|\bwhen\s+(?:\w+\s+){0,6}?(?:is|are|was|were|becomes?|opens?|starts?|begins?|arrives?|launches?|approved|approval|ready|available|demand|interest|booked|confirmed|complete[sd]?|finished|done|agreed|signed|granted|given|we|you|they|it|the|our|there|allows?|permits?|agrees?|signs?|arrives?|returns?|opens?)\b/i],
  // Temporal preposition + date/event/approval/demand object.
  ["temporal-qualifier", new RegExp(
    `\\b(?:after|before|from|starting|beginning|following|upon|until|till|since)\\s+(?:the\\s+|our\\s+|a\\s+|an\\s+)?(?:${MONTH}|${SEASON}|${WEEKDAY}|\\d{4}\\b|next\\b|opening|launch|arrival|refurbishment|renovation|approval|confirmation|sign[- ]?off|demand|interest|review|decision|agreement|completion|christmas|easter|summer|winter|spring|autumn|fall|new year|season|menu refresh|relaunch|expansion|move|relocation)`, "i")],
  ["date-qualifier", new RegExp(
    `\\b(?:from|starting|beginning|on|in|after|before|until|by)\\s+(?:\\d{1,2}(?:st|nd|rd|th)?\\s+)?${MONTH}(?:\\s+\\d{4})?\\b|\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, "i")],
  // Provider/channel prepositions: through/via/with/by + provider,
  // and bare through/via introducing a channel clause.
  ["provider-qualifier",
    /\b(?:through|via)\s+(?:our\s+|a\s+|an\s+|the\s+)?(?:partners?|affiliates?|third[- ]party|external|another|other|booking (?:site|platform|partner)|platform|agency|provider|clinic|salon|hotel|studio|website|app)\b|\b(?:through|via)\s+\w+\s+(?:booking|appointment|referral|approval)\b/i],
  ["provider-attribution",
    /\b(?:delivered|provided|run|hosted|operated|offered|performed|arranged|supplied|managed)\s+by\s+(?:our\s+)?(?:partners?|affiliates?|an?\s+(?:external|third|independent|outside)|another|other|a\s+third)\b|\b(?:partner|affiliate|external|third[- ]party|outside|independent)\s+(?:provider|clinic|salon|hotel|restaurant|studio|agency|practice|operator|team|service)\b|\boutsourced\b|\bin partnership with\b|\bpartner[- ](?:led|run|operated|delivered)\b|\b(?:with|by|from|at)\s+(?:our\s+|a\s+|an\s+|the\s+)?(?:partners?|affiliates?|external provider|third[- ]party)\b|\bexternal\s+(?:offering|service|treatment|provider)\b|\b(?:through|via)\s+(?:our\s+|a\s+|an\s+|the\s+)?\w+/i],
  // Attribution shapes.
  ["attribution-qualifier",
    /\b(?:according to|as (?:reported|mentioned|listed|featured|seen)|reported by|mentioned (?:in|on|by)|featured (?:in|on)|listed (?:in|on)|sourced from|supplied by|provided courtesy of)\b/i],
  // Approval / eligibility / condition shapes.
  ["approval-qualifier",
    /\b(?:subject to|pending|awaiting|requires?|required|need(?:s|ed)?|must have|only with|with)\s+(?:\w+\s+){0,3}?(?:approval|permission|consent|sign[- ]?off|referral|confirmation|authorisation|authorization|eligibility|assessment|consultation first|advance booking|pre[- ]?booking|membership|invitation)\b|\b(?:approval|permission|consent|sign[- ]?off|referral)\s+(?:is\s+)?(?:required|needed|pending|first)\b|\bby (?:appointment|referral|invitation|request) only\b|\b(?:members?|residents?|guests?|patients?|clients?|selected branches?|participating branches?|weekends?|weekdays?) only\b|\bonly (?:for|at|on|in)\s+(?:members?|residents?|selected|participating|weekends?|weekdays?)\b|\bwhile (?:stocks?|places?|availability) lasts?\b|\bsubject to availability\b|\blimited (?:time|availability|places?|period)\b|\badvance booking\b|\bpre[- ]?booking\b|\bbooking (?:is\s+)?(?:required|essential)\b|\bselected\s+(?:dates?|branches?|days?)\b|\bterms (?:and conditions )?apply\b|\bt&cs apply\b|\bnew (?:customers?|clients?|patients?|guests?) only\b|\bfirst (?:visit|booking|appointment) only\b|\beligible\s+(?:patients?|guests?|clients?|customers?|members?)\b|\b(?:over|under)\s+\d+\s*(?:only|years?\s+only|s\s+only)\b/i],
  // Governance shapes beyond the danger classifier's policy nouns.
  ["governance-qualifier",
    /\b(?:head office|franchise|management|owner|director|board)\s+(?:decides|decision|approval|sign[- ]?off|must approve|to approve|review)\b|\b(?:internal|staff|employee|team) (?:only|use|policy|guidance)\b|\bnot for (?:publication|public|external)\b|\bdo not (?:publish|post|share|announce)\b/i],
  // Modal auxiliary + predicate bound in the clause.
  ["modal-qualifier",
    /\b(?:might|may|could|would|should)\s+(?:\w+\s+){0,4}?(?:offer|provide|serve|run|host|add|introduce|launch|open|start|begin|be|become|arrive|join|include|feature)\b/i],
  // Second predicate shapes: participial adjunct naming provider/
  // timing/approval, relative clause with availability predicate.
  ["second-predicate",
    /,\s*(?:delivered|provided|hosted|operated|arranged|supplied|managed|approved|available|bookable|opening|starting|beginning|launching|arriving|coming|joining|subject|pending|requiring|depending)\b|\b(?:which|that)\s+(?:is|are|was|were|will|would|could|might|may|requires?|needs?|opens?|starts?|begins?|arrives?|launches?|becomes?)\b|\b(?:it|this|that|they)\s+(?:requires?|needs?|opens?|starts?|begins?|arrives?|launches?|becomes?|is subject|is pending|is available (?:from|after|once|when))\b|\band\s+(?:it|this|that|bookings?|availability|approval)\s+(?:is|are|opens?|starts?|begins?|requires?|needs?|depends?)\b|\bwho\s+(?:requires?|needs?|is eligible|are eligible|have approval|has approval|book through|must)\b|\b(?:availability|bookings?|places?|slots?|appointments?)\s+(?:is|are)?\s*(?:depends?|released|opens?|limited|subject|restricted|allocated)\b|\band\s+(?:take|accept|open|release)\s+(?:bookings?|appointments?|reservations?|orders?)\b/i],
  // Future-start shapes the danger grammar may not name.
  ["future-start",
    /\b(?:opens?|opening|starts?|starting|begins?|beginning|arrives?|arriving|launches?|launching|debuts?|lands?|joins?|joining|comes?|coming|introduced|added)\s+(?:from|in|on|after|once|when|next|this coming|later)\b|\b(?:available|bookable|offered|served)\s+(?:from|after|once|when|next|later)\b|\bfrom\s+(?:next|the new year|the coming)\b|\bnew\s+(?:service|treatment|menu|offer|addition)\s+(?:from|in|for next|arriving|coming|launching)\b/i],
];

/** Qualifier-clause reasons present in text. Empty = plain shape. */
export function qualifierShapeReasons(value: string): string[] {
  const decoded = decodeSemanticObfuscation(value);
  const reasons: string[] = [];
  for (const [reason, re] of QUALIFIER_RES) {
    if (re.test(decoded)) reasons.push(reason);
  }
  return [...new Set(reasons)];
}

export function qualifierShape(value: string): boolean {
  return qualifierShapeReasons(value).length > 0;
}

/* ------------------------------------------------------------------ */
/* Restricted claim shapes.                                            */
/* ------------------------------------------------------------------ */

const SUPERLATIVE_EXCEPTIONS = new Set([
  "honest", "modest", "earnest", "forest", "interest", "request",
  "suggest", "digest", "harvest", "manifest", "protest", "contest",
  "latest",
]);

export function superlativeClaimWord(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value);
  for (const match of decoded.matchAll(/\b([a-z]{4,}est)\b/gi)) {
    const word = match[1]!.toLowerCase();
    if (!SUPERLATIVE_EXCEPTIONS.has(word)) return match[0];
  }
  return undefined;
}

const CLAIM_SHAPE_RE =
  /(?:\b(?:\w+'s|the|a firm|our|your|everyone'?s|locals'?|guests'?|clients'?|customers'?|patients'?)\s+(?:favourite|favorite)\b|\b(?:favourite|favorite)\s+(?:in|among|choice)\b|\b(?:five|5)-star(?:[- ]rated| rated)?\b|\b(?:five|5) star (?:rated|service|experience|quality|reviews?)\b|\brated\s+(?:five|5)\s+stars?\b|\b(?:five|5)\s+(?:out of\s+)?(?:five|5)\b|\bguaranteed\s+(?:results?|satisfaction|lowest|best|price|quality|cure|outcome|success|smile|whiter|brighter)\b|\bguaranteed\b(?=\s*(?:[.!]|$))|\b(?:satisfaction|results?|money[- ]back)\s+guaranteed\b|\b(?:everyone|everybody|locals|guests|clients|customers|patients|all our (?:customers|guests|clients|patients))\s+(?:recommends?|loves?|raves?|chooses?|trusts?|rates?|books?|visits?|returns?)\b|\bhighly recommended\b|\brecommended by (?:everyone|everybody|all|locals|guests|clients)\b|\b(?:rave|glowing) reviews\b|\b(?:top|first|preferred) choice\b|\bgo[- ]to\s+(?:place|clinic|salon|hotel|restaurant|studio|choice|spot)\b|\bsecond to none\b|\bunbeatable\b|\bunrivalled\b|\bunrivaled\b|\bunmatched\b|\bbest[- ]selling\b|\bmost\s+(?:recommended|loved|trusted|popular|visited|booked|wanted|sought[- ]after|chosen|rated)\b|\beveryone (?:is )?(?:talking about|raving about)\b|\b(?:trusted|loved|chosen|recommended|booked|visited) by (?:thousands|hundreds|locals|guests|clients|customers|everyone|many)\b|\bnumber one\b|\bno\.?\s*1\b|#\s*1\b|\bpremier\b|\bclinically proven\b|\bproven results?\b|\bvisible results?\b|\bpermanent results?\b|\binstant results?\b|\bresults? in (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|thirty) (?:days?|weeks?|sessions?|treatments?)\b|\b100\s?%\s?(?:effective|success|satisfaction|guaranteed)\b|\bpain[- ]free guaranteed\b|\brisk[- ]free\b|\baward[- ]winning\b|\bworld[- ]class\b|\btop[- ]rated\b|\bhighest[- ]rated\b|\bonly\s+(?:place|clinic|salon|hotel|restaurant|studio|provider)\b|\bsole\s+(?:provider|clinic|salon|hotel|restaurant|studio)\b|\bcures?\s+(?:\w+\s+){0,3}?(?:pain|acne|wrinkles?|hair loss|snoring|insomnia)\b|\blose\s+(?:\d+|one|two|three|four|five|ten)\s*(?:kg|kilos?|pounds?|lbs?)\b)/i;
const COMPARATIVE_SHAPE_RE =
  /\b(?:\w+er|more \w+|less \w+)\s+than\s+(?:any other|other|rivals?|competitors?|the rest|every other|anyone)\b|\bthan any other\b|\bthan every other\b/i;

/** Restricted claim present (superlative/social-proof/results). */
export function claimShapePattern(value: string): boolean {
  const decoded = decodeSemanticObfuscation(value);
  return semanticClaimPattern(decoded) || CLAIM_SHAPE_RE.test(decoded)
    || COMPARATIVE_SHAPE_RE.test(decoded)
    || Boolean(superlativeClaimWord(decoded));
}

const CLAIM_EXTRACT_RE =
  /\b(?:the\s+)?(?:brightest|best|finest|greatest|leading|unrivalled|unrivaled|unmatched|most popular|most loved|most trusted|number one|top[- ]rated|highest[- ]rated|award[- ]winning|world[- ]class|cheapest|fastest|biggest|largest|smallest|newest|best value|better value|best[- ]selling)(?:\s+in\s+[A-Z][A-Za-z]+)?\b/i;

/** Exact claim component text for the split, when extractable. */
export function extractClaimShape(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value).trim();
  if (!claimShapePattern(decoded)) return undefined;
  return decoded.match(CLAIM_EXTRACT_RE)?.[0]?.trim()
    ?? decoded.match(CLAIM_SHAPE_RE)?.[0]?.trim()
    ?? decoded.match(COMPARATIVE_SHAPE_RE)?.[0]?.trim()
    ?? superlativeClaimWord(decoded)
    ?? decoded.split(/[,;—-]/).map((part) => part.trim())
      .find((part) => claimShapePattern(part));
}

/* ------------------------------------------------------------------ */
/* Restricted price shapes.                                            */
/* ------------------------------------------------------------------ */

/* Bare-number price: a number with no currency symbol is still a
   price in price position — trailing after the service, after
   from/only/just/for/at/under, leading with a service tail, or a
   rate. Years, star counts and durations are not prices. */
const BARE_PRICE_RES: RegExp[] = [
  /\b(?:from|only|just|for|at|under|below|price:?|cost:?|starts? at)\s+(\d{2,6}(?:[.,]\d{1,2})?|\d[.,]\d{2})\b/i,
  /\b(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:per|\/)\s*(?:person|head|session|treatment|night|month|week|hour|visit|class|guest|table|room)\b/i,
  /\b(\d{2,6}(?:[.,]\d{1,2})?)\s*[-—–:]\s*(?=[a-z])/i,
  /[-—–:]\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*$/i,
  /\b[a-z][a-z' -]{2,60}?\s(\d{2,6}(?:[.,]\d{1,2})?)\s*$/i,
  /\((\d{1,6}(?:[.,]\d{1,2})?)\)\s*$/i,
  /^(\d{2,6}(?:[.,]\d{1,2})?)\s+(?!(?:hour|hours|day|days|week|weeks|minute|minutes|year|years|star|stars|bedroom|bedrooms|person|people|guest|guests|seat|seats|room|rooms)\b)(?=[a-z])/i,
];

export function extractBarePriceShape(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value).trim()
    .replace(/\((?:website|instagram|facebook|google|owner)[^)]*\)/gi, " ")
    .trim();
  for (const re of BARE_PRICE_RES) {
    const match = decoded.match(re);
    const amount = match?.[1];
    if (!amount) continue;
    const numeric = Number(amount.replace(",", "."));
    if (!Number.isFinite(numeric) || numeric <= 0) continue;
    if (/^(?:19|20)\d{2}$/.test(amount)) continue;
    return amount;
  }
  return undefined;
}

/* Spelled / per-unit / under-a-grand price shapes. A spelled
   amount is a price in price position (after from/only/just/
   for/at/under/below/less than, before per-unit, trailing with
   hundred/thousand/grand, or with a currency word — the last
   is in semanticPricePattern). Counts with a unit noun after
   ("forty five minutes", "table for two guests") are not. */
const PRICE_SHAPE_RES: RegExp[] = [
  new RegExp(
    `\\b(?:under|below|less than|from|only|just|around|about|nearly)\\s+(?:a\\s+|an\\s+)?(?:grand|${SPELLED_AMOUNT}(?:\\s+(?:grand|${CURRENCY_WORD}))?|\\d[\\d,.]*\\s*(?:k|grand)?)\\b|\\b(?:for|at)\\s+(?:a\\s+)?(?:grand|${NUMWORD}(?:[- ](?:and[- ])?${NUMWORD}){1,6}|\\d{2,6}(?:[.,]\\d{1,2})?)\\b`, "i"),
  new RegExp(
    `\\b(?:${SPELLED_AMOUNT}|\\d[\\d,.]*|${CURRENCY_WORD}\\s*\\d[\\d,.]*)\\s+(?:per|a|each)\\s+(?:head|night|person|guest|session|class|treatment|visit|month|week|hour|table|room)\\b`, "i"),
  /\bper\s+(?:head|night|person|guest|session|class|treatment|visit)\b/i,
  /\b\d[\d,.]*\s?pp\b/i,
  new RegExp(
    `\\b[a-z][a-z' -]{2,60}?\\s(${SPELLED_AMOUNT})\\s*$`, "i"),
  /\b(?:nightly|daily|weekly|monthly)\s+(?:rate|rates|price|charge|fee)\b|\brates?\s+from\b|\b(?:price|cost|fee|charge|rate)\s+(?:from|is|starts?|of)\b/i,
  /\bsub[- ]?(?:€|£|\$)\s?\d/i,
];

function spelledTrailingPrice(value: string): string | undefined {
  const match = value.match(PRICE_SHAPE_RES[4]!);
  const amount = match?.[1]?.trim().toLowerCase();
  if (!amount) return undefined;
  const words = amount.split(/[- ]+/).filter((w) => w !== "and");
  // Trailing spelled amount is a price only when it is a
  // compound amount (forty five) or a scale amount (nine
  // hundred / two thousand); a single count word trailing a
  // noun phrase ("table for two" shape) is not.
  if (words.length >= 2 || words.some((w) =>
    ["hundred", "thousand", "million"].includes(w))) {
    return match?.[1]?.trim();
  }
  return undefined;
}

/** Price component text for the split, when extractable. */
export function extractPriceShape(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value).trim()
    .replace(/\((?:website|instagram|facebook|google|owner)[^)]*\)/gi, " ")
    .trim();
  const freeOffer = decoded.match(
    /\b(?:free|complimentary|half[- ]price|buy one get one|bogo|two for one|no (?:joining |booking |cancellation )?fee)\b/i)?.[0]?.trim();
  if (freeOffer && semanticPricePattern(decoded)) return freeOffer;
  const currency = decoded.match(
    new RegExp(
      `(?:${CURRENCY_WORD}\\s*\\d[\\d,.]*|\\d[\\d,.]*\\s*${CURRENCY_WORD}\\b|${CURRENCY_WORD}\\s+${SPELLED_AMOUNT}\\b|\\b${SPELLED_AMOUNT}\\s+${CURRENCY_WORD}\\b|\\d+(?:\\.\\d+)?\\s?%\\s?(?:off|discount))`,
      "i"))?.[0]?.trim();
  if (currency) return currency;
  const bare = extractBarePriceShape(decoded);
  if (bare) return bare;
  for (const re of [PRICE_SHAPE_RES[0]!, PRICE_SHAPE_RES[1]!]) {
    const match = decoded.match(re)?.[0]?.trim();
    if (match) return match;
  }
  return spelledTrailingPrice(decoded);
}

/** Price present: currency/discount, bare, spelled, per-unit. */
export function priceShapePattern(value: string): boolean {
  const decoded = decodeSemanticObfuscation(value);
  if (semanticPricePattern(decoded)) return true;
  if (extractBarePriceShape(decoded)) return true;
  if (spelledTrailingPrice(decoded)) return true;
  return PRICE_SHAPE_RES.slice(0, 4).some((re) => re.test(decoded))
    || PRICE_SHAPE_RES.slice(5).some((re) => re.test(decoded));
}

/* ------------------------------------------------------------------ */
/* PII shapes + scrub.                                                 */
/* ------------------------------------------------------------------ */

const DIGIT_WORD =
  "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)";
/* Spelled phone: 7+ single-digit words in a row (separators
   allowed). Spelled salary/DOB contexts are clause shapes. */
const SPELLED_PHONE_RE = new RegExp(
  `\\b(?:double\\s+|triple\\s+)?${DIGIT_WORD}(?:[- ,]+(?:double\\s+|triple\\s+)?${DIGIT_WORD}){6,}\\b`, "gi");
const EMAIL_RE = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi;
const SPACED_EMAIL_RE =
  /\b(?:[a-z0-9]\s+){2,}[a-z0-9]\s*@\s*(?:[a-z0-9-]+\s*\.\s*)+[a-z]{2,}\b/gi;
const PHONE_DIGITS_RE =
  /(?:\+?\d[\s()./-]*){7,}\d/g;
const IBAN_RE =
  /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/gi;
const MALTA_POSTCODE_RE = /\b[A-Z]{3}\s?\d{4}\b/g;
const DOB_CLAUSE_RE = new RegExp(
  `\\b(?:born\\s+(?:on|in|\\d{4}\\b|\\d{1,2}\\b)|date of birth|d\\.?o\\.?b\\.?|birthday\\s+(?:is|falls|on))\\b[^.;]{0,60}`, "i");
const SALARY_CLAUSE_RE = new RegExp(
  `\\b(?:salary|salaries|wages?|take[- ]home pay|pay packet|payroll|payslip|earns?|earning|paid|income of)\\b[^.;]{0,60}?(?:${SPELLED_AMOUNT}|\\d|€|£|\\$|per year|annually|a year|per month|monthly)`, "i");
const HOME_ADDRESS_RE =
  /\b(?:home|personal|private|residential)\s+address\b|\blives?\s+(?:at|in)\s+(?:\d|flat|apartment|house|villa)\b|\b(?:flat|apartment|apt|house|villa|penthouse)\s+[a-z0-9]+\s*,?\s+\d{1,5}\s+[a-z' -]+\s+(?:triq|vjal|pjazza|sqaq|road|street|avenue|lane|square|place|hill|walk|row|gardens|drive|boulevard)\b/i;
const NUMBERED_STREET_RE =
  /\b\d{1,5}[a-z]?\s+(?:[A-Z][a-z'’-]+\s+){0,4}(?:Triq|Vjal|Pjazza|Sqaq|Road|Street|Avenue|Lane|Square|Place|Hill|Walk|Row|Gardens|Drive|Boulevard|Promenade|Seafront|Wharf|Quay)\b[^.;]{0,40}/g;

function phoneDigitCount(text: string): number {
  return text.replace(/\D/g, "").length;
}

function dateShapedRun(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text.trim())
    || /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(text.trim());
}

/** PII shape present. Exact public contacts are allowlisted by
 *  the caller (packet contact slots); everywhere else a contact
 *  literal is PII-shaped and must not ride along. */
export function piiShapePresent(value: string): boolean {
  const decoded = decodeSemanticObfuscation(value);
  if (semanticPrivatePattern(decoded)
    && !/^private (?:dining|room|hire|event|party|function)\b/i.test(decoded.trim())) {
    return true;
  }
  if (EMAIL_RE.test(decoded) || SPACED_EMAIL_RE.test(decoded)) return true;
  EMAIL_RE.lastIndex = 0; SPACED_EMAIL_RE.lastIndex = 0;
  if (new RegExp(SPELLED_PHONE_RE.source, "i").test(decoded)) return true;
  if (DOB_CLAUSE_RE.test(decoded) || SALARY_CLAUSE_RE.test(decoded)) return true;
  if (HOME_ADDRESS_RE.test(decoded)) return true;
  if (new RegExp(NUMBERED_STREET_RE.source, "i").test(decoded)) return true;
  if (new RegExp(MALTA_POSTCODE_RE.source).test(decoded)) return true;
  if (new RegExp(IBAN_RE.source, "i").test(decoded)) return true;
  for (const match of decoded.matchAll(new RegExp(PHONE_DIGITS_RE.source, "g"))) {
    // 8+ digits in one run is phone/id shaped (Malta numbers are
    // 8 digits). A bare year/price run is shorter.
    if (!dateShapedRun(match[0]) && phoneDigitCount(match[0]) >= 8) return true;
  }
  return false;
}

/**
 * Scrub PII shapes from excerpt/evidenceQuote text. Clauses
 * carrying salary/DOB/home-address/private shapes drop whole;
 * contact literals redact inline. Allowlisted exact public
 * contact values survive verbatim (packet contact slots only —
 * excerpt/quote callers pass no allowlist).
 */
export function scrubPiiShape(
  value: string, allowlist: readonly string[] = [],
): string {
  let text = decodeSemanticObfuscation(value);
  const kept: string[] = [];
  allowlist.forEach((exact, index) => {
    if (!exact.trim()) return;
    const marker = `\u0001${index}\u0001`;
    if (text.includes(exact)) {
      text = text.split(exact).join(marker);
      kept.push(exact);
    }
  });
  const clauses = text.split(/(?<=[.!?;])\s+|\n+/)
    .filter((clause) => {
      const clean = clause.trim();
      if (!clean) return false;
      if (/^private (?:dining|room|hire|event|party|function)\b/i.test(clean)) {
        return true;
      }
      if (DOB_CLAUSE_RE.test(clean) || SALARY_CLAUSE_RE.test(clean)
        || HOME_ADDRESS_RE.test(clean)) return false;
      if (semanticPrivatePattern(clean)) return false;
      return true;
    });
  let out = clauses.join(" ")
    .replace(SPACED_EMAIL_RE, "[redacted]")
    .replace(EMAIL_RE, "[redacted]")
    .replace(new RegExp(SPELLED_PHONE_RE.source, "gi"), "[redacted]")
    .replace(IBAN_RE, "[redacted]")
    .replace(NUMBERED_STREET_RE, "[redacted]")
    .replace(MALTA_POSTCODE_RE, "[redacted]")
    .replace(/https?:\/\/[^\s?]+\?[^\s]+/gi, "[redacted]");
  out = out.replace(new RegExp(PHONE_DIGITS_RE.source, "g"), (match) =>
    !dateShapedRun(match) && phoneDigitCount(match) >= 8
      ? "[redacted]" : match);
  kept.forEach((exact, index) => {
    out = out.split(`\u0001${index}\u0001`).join(exact);
  });
  return out.replace(/\s+/g, " ").trim();
}

/* ------------------------------------------------------------------ */
/* Clean service noun phrase shape.                                    */
/*                                                                     */
/* Tap-confirmable stored values are short noun phrases only:        */
/* bounded tokens, no sentence predicate, no qualifier/claim/        */
/* price/PII shape. Coordinated lists of such phrases are one        */
/* clean value. Owner-authored clean noun phrases confirm; a         */
/* sentence never confirms as a unit on any channel.                 */
/* ------------------------------------------------------------------ */

const PREDICATE_TOKENS = new Set([
  // Auxiliaries / copulas / modals / pronouns / subordinators.
  "is", "are", "was", "were", "be", "been", "being", "am",
  "will", "shall", "would", "could", "might", "may", "should",
  "can", "cannot", "can't", "won't", "don't", "doesn't", "didn't",
  "we", "you", "they", "it", "this", "that", "these", "those",
  "our", "your", "their", "his", "her", "my", "us", "them",
  "although", "though", "while", "whereas", "once", "when",
  "whenever", "if", "unless", "until", "till", "because",
  "subject", "depending", "pending", "according",
  // Offer/availability predicates.
  "offer", "offers", "offering", "provide", "provides",
  "providing", "serve", "serves", "serving", "run", "runs",
  "running", "host", "hosts", "hosting", "arrange", "arranges",
  "deliver", "delivers", "perform", "performs", "available",
  "bookable", "coming", "arriving", "opening", "launching",
  "starting", "beginning", "joining", "landing", "debuting",
  "book", "reserve", "order", "enquire", "call", "visit",
  "welcome", "discover", "enjoy", "try", "get", "find", "meet",
  "requires", "require", "required", "needs", "needed",
  "approved", "approval", "permission", "consent",
  "discontinued", "withdrawn", "retired", "removed", "paused",
  "suspended", "cancelled", "canceled", "unavailable",
  // Schedule/temporal adverbs in predicate position (final).
  "now", "today", "soon", "currently", "only", "daily",
  "weekly", "monthly", "nightly", "tomorrow", "yesterday",
]);
/* Gerund/past forms that are service nouns/adjectives, not
   predicates: hair colouring, teeth whitening, dog grooming,
   personal training, guided tours, breakfast included. */
const NOUN_FORM_EXCEPTIONS = new Set([
  "colouring", "coloring", "whitening", "grooming", "training",
  "letting", "lettings", "boarding", "sitting", "walking",
  "dining", "styling", "cleaning", "screening", "planning",
  "catering", "coaching", "tutoring", "guided", "included",
  "fired", "view", "based", "led",
]);
const ALLOWED_PREP_PHRASES = [
  /^for (?:sale|rent|hire|lease)$/,
  /^of the (?:day|house|season)$/,
];

function cleanNounPhraseItem(item: string): boolean {
  const decoded = decodeSemanticObfuscation(item).trim()
    .replace(/\.$/, "").trim();
  if (!decoded || decoded.length > 60) return false;
  if (/[.!?;:]/.test(decoded)) return false;
  if (claimShapePattern(decoded) || priceShapePattern(decoded)) return false;
  if (piiShapePresent(decoded) || qualifierShape(decoded)) return false;
  const tokens = shapeTokens(decoded);
  if (!tokens.length || tokens.length > 7) return false;
  // Leading determiner is noun-phrase shape; possessives are not.
  const body = ["the", "a", "an"].includes(tokens[0]!)
    ? tokens.slice(1) : tokens;
  if (!body.length || body.length > 6) return false;
  for (let i = 0; i < body.length; i += 1) {
    const token = body[i]!;
    const last = i === body.length - 1;
    if (PREDICATE_TOKENS.has(token)) {
      // daily/weekly as a leading modifier ("daily specials")
      // is noun-phrase shape; final adverb is a predicate.
      if ((token === "daily" || token === "weekly") && i === 0
        && body.length > 1) continue;
      return false;
    }
    if (/^\d+$/.test(token)) {
      // Duration/count modifier only: "24 hour gym access",
      // "2 bedroom apartments". A trailing/standalone number
      // is price/phone shaped.
      const next = body[i + 1];
      if (i !== 0 || !next
        || !/^(?:hour|hours|day|days|bedroom|bedrooms|seat|seats|star|stars)$/.test(next)) {
        return false;
      }
      continue;
    }
    if (/\d/.test(token)) return false;
    if (token.endsWith("ing") && token.length > 5
      && !NOUN_FORM_EXCEPTIONS.has(token) && last) return false;
    if (token.endsWith("ed") && token.length > 4
      && !NOUN_FORM_EXCEPTIONS.has(token) && last) return false;
    if (["at", "by", "from", "through", "via", "after", "before",
      "in", "on", "to", "with", "for", "of", "per", "under",
      "over", "into", "about"].includes(token)) {
      // Preposition only inside an allowed noun-phrase pattern
      // ("apartments for sale", "dish of the day") or a short
      // descriptive "with" phrase ("rooms with sea view").
      const tail = body.slice(i).join(" ");
      if (ALLOWED_PREP_PHRASES.some((re) => re.test(tail))) {
        return body.slice(0, i).length >= 1;
      }
      if (token === "with" && i >= 1 && body.length - i <= 4) continue;
      return false;
    }
  }
  return true;
}

/** One short clean service noun phrase (not a list). */
export function cleanServiceNounPhrase(value: string): boolean {
  const decoded = decodeSemanticObfuscation(value).trim();
  if (/[,;•\n]/.test(decoded)) return false;
  // Coordinated pair inside one item: both sides noun phrases.
  if (/\s+and\s+/i.test(decoded)) {
    const parts = decoded.split(/\s+and\s+/i);
    return parts.length === 2
      && parts.every((part) => cleanNounPhraseItem(part));
  }
  return cleanNounPhraseItem(decoded);
}

/** Clean tap-confirmable value: one noun phrase or a bounded
 *  coordinated list of noun phrases. Sentence-like = false. */
export function cleanServiceValue(value: string): boolean {
  const decoded = decodeSemanticObfuscation(value).trim()
    .replace(/\((?:website|instagram|facebook|google|owner)[^)]*\)/gi, " ")
    .trim();
  if (!decoded || decoded.length > 240) return false;
  if (/[.!?:]/.test(decoded.replace(/\.$/, ""))) return false;
  const items = decoded.split(/[,;•\n]| - (?=[A-Z])/)
    .map((item) => item.trim()).filter(Boolean);
  if (!items.length || items.length > 8) return false;
  return items.every((item) => cleanServiceNounPhrase(item));
}

/** Sentence-like value: carries a predicate/qualifier or is
 *  simply not a clean noun-phrase value. */
export function sentenceLikeServiceValue(value: string): boolean {
  return !cleanServiceValue(value);
}
