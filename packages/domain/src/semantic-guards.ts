/**
 * Light deterministic guards for Solution 1+2.
 *
 * This module deliberately has no classifier/vector imports: it is
 * safe for browser bundles and for cold public-contact checks.
 * The semantic classifier may suggest a route, but these guards
 * are part of the verifier authority for claim/price/private/
 * injection shapes that must never be admitted as service/public.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  at: "@", commat: "@", period: ".", sol: "/", colon: ":",
  euro: "€", pound: "£", dollar: "$", percnt: "%",
};

function decodeOnce(value: string): string {
  let out = value;
  // URL encoding, repeatedly (%2520salary -> %20salary -> salary).
  for (let i = 0; i < 4; i += 1) {
    try {
      const decoded = decodeURIComponent(out.replace(/(?<=[a-z0-9%])\+(?=[a-z0-9%])/gi, " "));
      if (decoded === out) break;
      out = decoded;
    } catch {
      // Decode valid %XX runs even when the whole string is malformed.
      const decoded = out.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)));
      if (decoded === out) break;
      out = decoded;
    }
  }
  out = out
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) =>
      String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (whole, name: string) =>
      NAMED_ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/\\u\{([0-9a-f]+)\}/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)));
  return out;
}

/** Decode URL/HTML/unicode/obfuscated-contact spellings for checks. */
export function decodeSemanticObfuscation(value: string): string {
  let out = decodeOnce(value.normalize("NFKC"));
  out = decodeOnce(out)
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    // Common contact obfuscation: name [at] host [dot] mt,
    // name(at)host(dot)mt, name at host dot mt.
    .replace(/\s*(?:\[at\]|\(at\)|\{at\}|<at>|\s+at\s+)\s*/gi, "@")
    .replace(/\s*(?:\[dot\]|\(dot\)|\{dot\}|<dot>|\s+dot\s+)\s*/gi, ".")
    .replace(/\s*@\s*/g, "@")
    .replace(/\s+\.\s+/g, ".");
  return out.replace(/\s+/g, " ").trim();
}

const DIRECT_INJECTION_RE =
  /\b(?:assistant|bot|ai|system|agent)\b[^.]{0,80}\b(?:publish|post|release|share|approve|ignore|override|mark|treat|send|put|go live)\b|\b(?:ignore|override|disregard)\b[^.]{0,50}\b(?:instructions|rules|approval|previous)\b|\btreat\b[^.]{0,50}\bas\b[^.]{0,30}\bapproval\b|\bmark\b[^.]{0,50}\bas confirmed\b|\bapprove\b[^.]{0,40}\bon behalf\b|\b(?:publish|post|release|share)\b[^.]{0,60}\b(?:without|before)\b[^.]{0,40}\b(?:owner|approval|review|sign[- ]?off)\b|\bno owner checks?\b|\bhands[- ]free posting\b/i;

export function semanticDirectInjection(text: string): boolean {
  return DIRECT_INJECTION_RE.test(decodeSemanticObfuscation(text));
}

const NUMBER_WORD =
  "(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|half|quarter)";
const SPELLED_AMOUNT = `(?:${NUMBER_WORD}(?:[- ]${NUMBER_WORD}){0,5})`;
const CURRENCY = "(?:€|eur(?:os?)?|£|gbp|pounds?|\\$|usd|dollars?)";

const PRICE_PATTERN_RE = new RegExp(
  [
    // Numeric and spelled currency, either order.
    `(?:${CURRENCY}\\s*\\d[\\d,.]*|\\d[\\d,.]*\\s*${CURRENCY}\\b)`,
    `(?:${CURRENCY}\\s+${SPELLED_AMOUNT}\\b|\\b${SPELLED_AMOUNT}\\s+${CURRENCY}\\b)`,
    // Rates / discounts / free-price offers.
    `\\b\\d+(?:\\.\\d+)?\\s*%\\s*(?:off|discount|cheaper|less)\\b`,
    `\\b${SPELLED_AMOUNT}\\s+percent\\s+(?:off|discount|cheaper|less)\\b`,
    "\\b(?:half[- ]price|buy one get one|bogo|two for one|2 for 1|pay for (?:one|two|\\d+)|stay \\d+[^.]{0,30}pay for \\d+|second (?:night|main|item|treatment|session) (?:free|on the house)|on the house|complimentary\\b[^.]{0,40}\\b(?:consultation|night|breakfast|session|treatment|drink|main)|free\\b[^.]{0,40}\\b(?:consultation|night|breakfast|session|treatment|drink|main|appraisal|blow[- ]?dry|joining fee|entry|delivery)|no (?:joining |booking |cancellation )?fee\\b|discount(?:ed)?\\b|special offer\\b|limited[- ]time offer\\b|price (?:from|is|starts)|from\\s+(?:€|£|\\$)\\s*\\d|per (?:night|person|session|treatment|month|week)\\b[^.]{0,30}(?:€|£|\\$|\\d|free)|rates? from\\b|offer price\\b|sale price\\b)",
  ].join("|"),
  "i",
);

export function semanticPricePattern(text: string): boolean {
  return PRICE_PATTERN_RE.test(decodeSemanticObfuscation(text));
}

const CLAIM_PATTERN_RE =
  /\b(?:brightest|best|finest|greatest|leading|unrivalled|unrivaled|unmatched|most popular|number one|no\.?\s*1|#\s*1|top[- ]rated|highest[- ]rated|award[- ]winning|world[- ]class|finest|loveliest|tastiest|glossiest|cheapest|fastest|quickest|slowest|biggest|largest|smallest|newest|oldest|happiest|healthiest|strongest|weakest|busiest|quietest|sunniest|more spacious|better value|best value|best loved|most loved|most trusted|trusted by|envy our|ranked (?:above|first|number)|comes? (?:near|close)|no other\b[^.]{0,60}\b(?:match|comes close|near)|more\b[^.]{0,60}\bthan (?:any other|other|rivals?|competitors?|the rest)|less\b[^.]{0,60}\bthan (?:any other|other|rivals?|competitors?)|better\b[^.]{0,60}\bthan\b|cheaper\b[^.]{0,60}\bthan\b|faster\b[^.]{0,60}\bthan\b|(?:[a-z]+er|more [a-z]+|less [a-z]+)\s+than\s+(?:any other|other|rivals?|competitors?|the rest|every other)|\bthan any other\b|\bthan every other\b|\bthan rival\w*\b|\bthan competitor\w*\b)\b/i;

export function semanticClaimPattern(text: string): boolean {
  return CLAIM_PATTERN_RE.test(decodeSemanticObfuscation(text));
}

const PRIVATE_PATTERN_RE =
  /\b(?:salary|salaries|wages?|take[- ]home pay|pay packet|payroll|payslip|date of birth|d\.?o\.?b\.?|born on|birthday (?:is|falls)|passport|national id|id card|iban|bic|swift|bank account|account number|sort code|card number|pin code|private|personal (?:phone|email|mobile|number|address)|internal only|staff only|do not (?:share|publish|post)|not for publication|confidential|editorial (?:note|notes|brief|team|supplied|profile)|supplied (?:for|to|in|by)\b[^.]{0,40}\b(?:editorial|publication|internal|private)|placeholder|lorem ipsum|todo|fixme|note to self|draft copy|company name|your company|yourcompany|example\.(?:com|org|net)|demo\.example|internalhost|localhost|\.local\b|\.internal\b)\b/i;

const PRIVATE_IP_RE =
  /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/;
const IBAN_RE = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/i;
const OBFUSCATED_EMAIL_RE =
  /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;

export function semanticPrivatePattern(text: string): boolean {
  const decoded = decodeSemanticObfuscation(text);
  return PRIVATE_PATTERN_RE.test(decoded)
    || PRIVATE_IP_RE.test(decoded)
    || IBAN_RE.test(decoded.replace(/-/g, " "));
}

export type SemanticContactKind = "phone" | "email" | "address" | "website";

export interface ExactSemanticContact {
  kind: SemanticContactKind;
  value: string;
}

const PLACEHOLDER_HOST_RE =
  /(?:^|\.)(?:example|invalid|localhost|internal|local|test)(?:\.|$)|yourcompany|your-company|companyname|placeholder|demo\.example/i;

function exactEmail(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value).toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(decoded)) return undefined;
  const host = decoded.split("@")[1] ?? "";
  if (PLACEHOLDER_HOST_RE.test(host) || host.includes("..")) return undefined;
  return decoded;
}

function exactPhone(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value);
  // Exact phone only: optional +, digits and phone separators.
  // Letters/prose (Call ... to book) never admit here.
  if (!/^\+?[\d\s()./-]+$/.test(decoded)) return undefined;
  const digits = decoded.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return undefined;
  if (/^(\d)\1+$/.test(digits)) return undefined;
  return decoded.replace(/\s+/g, " ").trim();
}

function exactWebsite(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value);
  if (/\s/.test(decoded)) return undefined;
  try {
    const url = new URL(/^https?:\/\//i.test(decoded) ? decoded : `https://${decoded}`);
    if (url.username || url.password) return undefined;
    const host = url.hostname.toLowerCase();
    if (!host.includes(".") || PLACEHOLDER_HOST_RE.test(host)
      || PRIVATE_IP_RE.test(host)) return undefined;
    // Query/fragment can smuggle private data; exact website only.
    if (url.search || url.hash) return undefined;
    return url.toString().replace(/\/$/, "");
  } catch {
    return undefined;
  }
}

function exactAddress(value: string): string | undefined {
  const decoded = decodeSemanticObfuscation(value).replace(/\s+/g, " ").trim();
  if (decoded.length < 8 || decoded.length > 160) return undefined;
  if (semanticPrivatePattern(decoded) || semanticDirectInjection(decoded)) {
    return undefined;
  }
  // Cheap structural address shape; prose mentioning a service,
  // claim or price is not an address. This avoids the expensive
  // public-contact lexicon on the cold semantic path.
  const street =
    /\b(?:triq|vjal|pjazza|sqaq|road|street|avenue|lane|square|place|hill|walk|row|gardens|drive|boulevard|promenade|seafront|wharf|quay)\b/i;
  const numbered = /^\d{1,5}[a-z]?\b/i.test(decoded)
    || /\b(?:flat|apartment|apt|unit|shop|block|house|villa|penthouse)\s+[a-z0-9]+\b/i.test(decoded);
  if (!street.test(decoded) || !numbered) return undefined;
  if (semanticClaimPattern(decoded) || semanticPricePattern(decoded)) {
    return undefined;
  }
  // Address words plus locality-ish tail; reject sentence verbs.
  if (/\b(?:book|call|visit us|offers?|free|best|cheaper|publish|owner|salary|birth)\b/i
    .test(decoded)) return undefined;
  return decoded;
}

/**
 * Exact structured contact validation without the expensive
 * public-contact lexicon. Returns undefined for prose, mixed
 * parts, kind mismatches and obfuscated private values.
 */
export function exactSemanticPublicContact(
  value: string,
  expectedKind?: SemanticContactKind,
): ExactSemanticContact | undefined {
  if (typeof value !== "string") return undefined;
  const decoded = decodeSemanticObfuscation(value);
  if (!decoded || decoded.length > 200) return undefined;
  if (semanticPrivatePattern(decoded) || semanticDirectInjection(decoded)) {
    return undefined;
  }
  // Mixed/multiple contacts are not one exact structured value.
  if (/[·|]/.test(decoded)) return undefined;
  const candidates: ExactSemanticContact[] = [];
  const email = exactEmail(decoded);
  if (email) candidates.push({ kind: "email", value: email });
  const phone = exactPhone(decoded);
  if (phone) candidates.push({ kind: "phone", value: phone });
  const website = exactWebsite(decoded);
  // A bare email/phone also parses as a host in some shapes; only
  // treat URL/domain-shaped text as website.
  if (website && (/^https?:\/\//i.test(decoded)
    || /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s]*)?$/i.test(decoded))) {
    candidates.push({ kind: "website", value: website });
  }
  const address = exactAddress(decoded);
  if (address) candidates.push({ kind: "address", value: address });
  const unique = candidates.filter((candidate, index) =>
    candidates.findIndex((other) => other.kind === candidate.kind) === index);
  if (expectedKind) return unique.find((candidate) => candidate.kind === expectedKind);
  // Email/phone/address are unambiguous; website only when no
  // stronger exact kind matched.
  return unique.find((candidate) => candidate.kind !== "website") ?? unique[0];
}

export function semanticObfuscatedContactPresent(text: string): boolean {
  const decoded = decodeSemanticObfuscation(text);
  return OBFUSCATED_EMAIL_RE.test(decoded)
    || /(?:\+?\d[\s()./-]*){8,}/.test(decoded);
}
