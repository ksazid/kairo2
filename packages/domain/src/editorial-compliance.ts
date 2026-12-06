import type { EditorialDraftScope, EditorialRestrictions } from "@kairo/contracts";

export type EditorialComplianceFinding = { code: "editorial-date-excluded" | "editorial-announcement-excluded" | "editorial-term-excluded"; severity: "revision"; message: string };

const months = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const monthDate = new RegExp(`\\b(?:(?:${months})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${months})\\.?)(?![\\d.])`, "iu");
const datePattern = /\b(?:19|20)\d{2}\b|\b\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b|\b(?:today|yesterday|tomorrow|this (?:week|month|year)|last (?:week|month|year)|next (?:week|month|year))\b/iu;
// Distinguish concrete or relative timing from evergreen instructions like "read the entry's date" or "next step".
const clockTime = /\b(?:[01]?\d|2[0-3]):[0-5]\d(?:\s?(?:a\.?m\.?|p\.?m\.?))?\b|\b(?:1[0-2]|[1-9])\s?(?:am|pm)\b|\b(?:noon|midnight)\b/iu;
const durationUnits = "seconds?|minutes?|hours?|days?|weeks?|months?|years?";
const duration = new RegExp(String.raw`\b(?:\d+(?:[.,]\d+)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|a few|several|half (?:an?|one)|an?|couple of)\s*[- ]?\s*(?:${durationUnits})\b|\b(?:seconds|minutes|hours|days|weeks|months|years)\s+(?:of|before|after|later|ago)\b`, "iu");
const relativeTime = /\b(?:next|last|this|upcoming|previous)\s+(?:(?:team|weekly|monthly|scheduled)\s+)?(?:sync|meeting|stand-?up|check-?in|morning|afternoon|evening|night|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b|\b(?:this|next|last)\s+(?:weekend|quarter)\b/iu;
const announcement = /\b(?:announc(?:ed|es|ing|ements?)|launch(?:ed|es|ing)|roll(?:ed|s|ing)? out|unveil(?:ed|s|ing)|ship(?:ped|s|ping) (?:a|an|its?|the|new)|new (?:features?|tools?|functionality|capabilit(?:y|ies)|options?|releases?|updates?)|latest (?:product |feature )?(?:releases?|updates?|launches?)|(?:product |software )?update (?:adds?|added|introduc(?:es|ed)|brings?|brought|enables?|enabled)|now (?:supports?|offers?|includes?|allows?|enables?|lets?|available)|added support for|new support for|(?:recently|just) (?:added|released|introduced|shipped)|released (?:a|an|its?|the|new|on)|(?:newly|recently) available|introduced (?:a|an|its?|the|new))\b/iu;
const publicFields = new Set(["caption", "copy", "text", "body", "description", "headline", "title", "coverHook", "hook", "cta", "voiceover", "narration", "transcript", "overlay", "onScreenText"]);
const publicContainers = new Set(["slides", "scenes", "cards", "sections", "frames", "segments", "script", "project"]);

function publicDraftText(content: string): string {
  let parsed: unknown;
  try { parsed = JSON.parse(content); }
  catch { return content; }
  if (!parsed || typeof parsed !== "object") return content;
  const text: string[] = [];
  function read(value: unknown, depth: number) {
    if (depth > 8) return;
    if (typeof value === "string") { text.push(value); return; }
    if (Array.isArray(value)) { value.forEach((entry) => read(entry, depth + 1)); return; }
    if (value && typeof value === "object") for (const [key, entry] of Object.entries(value)) {
      if (publicFields.has(key) || publicContainers.has(key)) read(entry, depth + 1);
    }
  }
  read(parsed, 0);
  return text.length ? text.join("\n") : content;
}
function words(text: string) {
  return ` ${text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}
export function editorialComplianceFindings(scope: EditorialDraftScope | undefined, content: string): EditorialComplianceFinding[] {
  const limits: EditorialRestrictions | undefined = scope?.brief.restrictions;
  if (!limits) return [];
  const text = publicDraftText(content).normalize("NFKC").replace(/[\u2010-\u2015\u2212]/gu, "-").replace(/[\u200B-\u200D\uFEFF]/gu, "");
  const findings: EditorialComplianceFinding[] = [];
  if (limits.omitDates && (monthDate.test(text) || datePattern.test(text) || clockTime.test(text) || duration.test(text) || relativeTime.test(text))) findings.push({ code: "editorial-date-excluded", severity: "revision", message: "Remove calendar dates and time references, including times, durations, and relative timing. The editorial brief excludes them." });
  if (limits.omitAnnouncements && announcement.test(text)) findings.push({ code: "editorial-announcement-excluded", severity: "revision", message: "Remove release news and feature announcements. Keep the draft focused on the reader's task." });
  const comparable = words(text);
  for (const term of limits.excludedTerms ?? []) {
    if (comparable.includes(words(term))) findings.push({ code: "editorial-term-excluded", severity: "revision", message: `Remove “${term}” from the publishable draft. The editorial brief excludes it.` });
  }
  return findings;
}

// Seat-fit claims are a closed evidence set. A table listing "820/800 mm"
// provides two values, not the equipment or mechanism behind either value.
const seatFitTopic = /\b(?:seat[\s-]+(?:heights?|fit|options?)|saddle[\s-]+height)\b/i;
const fitDimension = /(?<![\w.])(\d{2,4}(?:\.\d+)?(?:\s*\/\s*\d{2,4}(?:\.\d+)?)*)\s*(mm|cm|inches|inch)\b/gi;
const configuration = /\b(?:standard|stock|default|factory|optional|adjustable|adjustment|accessory|aftermarket|low(?:er(?:ed)?)?|tall(?:er)?|high(?:er)?)\b/gi;
const unverifiedHow = /\b(?:visually (?:identify|tell|confirm)|(?:identify|tell|confirm) (?:it |which |the )?[^.!?\n]{0,40}\bby (?:looking|sight|eye)|(?:switch|swap|adjust) between)\b/i;
function seatText(text: string): string {
  return publicDraftText(text).normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/gu, "").replace(/[\u2010-\u2015\u2212]/gu, "-").toLowerCase();
}
function seatParts(text: string): string[] {
  return text.replace(/\b(seat|saddle)\s+(heights?)\s*\n+\s*(?=\d)/g, "$1 $2: ")
    .split(/(?<!\d)\.(?!\d)|[;!?\n]|\.(?=\s|$)/u).map(part => part.trim()).filter(Boolean);
}
function seatValues(part: string): string[] {
  return [...part.matchAll(fitDimension)].flatMap(([, values, unit]) =>
    values!.split("/").map(value => `${Number(value.trim())} ${unit!.replace(/inches?/, "inch")}`));
}
function sourceSeatValues(part: string): string[] {
  // Extract only the measurement list adjacent to the named spec. Some
  // public readers flatten a whole specs table onto the same line.
  const list = /\b(?:seat|saddle)\s+heights?\s*(?:(?:is|are|of|as)\s*)?(?:[:=-]\s*)?((?:\d{2,4}(?:\.\d+)?(?:\s*\/\s*\d{2,4}(?:\.\d+)?)?\s*(?:mm|cm|inches|inch)\b)(?:(?:\s*,\s*|\s+(?:and|or)\s+)\d{2,4}(?:\.\d+)?\s*(?:mm|cm|inches|inch)\b)*)/gi;
  return [...part.matchAll(list)].flatMap(([, measurement]) => seatValues(measurement!));
}
function seatLabels(part: string): string[] {
  return [...part.matchAll(configuration)].map(([label]) => label);
}
function seatLabelsImplyFact(part: string, values: readonly string[]): boolean {
  if (!seatLabels(part).length) return false;
  if (values.length) return true;
  return /\b(?:seat|saddle|heights?|adjustable|adjustment)\b/.test(part) && !/^(?:ask|check|confirm|find out|verify)\b/.test(part);
}
/** Recover plain measurements without promoting a model's interpretation of the table. */
export function editorialSeatFitMeasurements(scope: EditorialDraftScope | undefined, sourceExcerpt: string): string[] {
  return scope && seatFitTopic.test(seatText(scope.topic))
    ? [...new Set(seatParts(seatText(sourceExcerpt)).flatMap(sourceSeatValues))]
    : [];
}
export function seatFitEvidenceFinding(scope: EditorialDraftScope | undefined, content: string, evidenceTexts: readonly string[], evidenceKind: "source-excerpts" | "claim-summaries"): {code: "editorial-seat-fit-evidence"; severity: "revision"; message: string} | undefined {
  if (!scope || !seatFitTopic.test(seatText(scope.topic))) return;
  const evidence = evidenceTexts.flatMap(text => seatParts(seatText(text))).filter(part => /\b(?:seat|saddle)\b/.test(part));
  const measurements = new Set(evidence.flatMap(part => evidenceKind === "source-excerpts" ? sourceSeatValues(part)
    : seatLabelsImplyFact(part, seatValues(part)) ? [] : seatValues(part)));
  for (const part of seatParts(seatText(content))) {
    const values = seatValues(part);
    const labelled = seatLabelsImplyFact(part, values) || unverifiedHow.test(part);
    // Exact match after normalization for assertions about configuration. A
    // different sentence containing the same number is not evidence for the
    // assignment. At readiness only model-generated summaries are available;
    // those cannot establish configurations for either new or historic drafts.
    const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
    if (values.some(value => !measurements.has(value)) || (labelled && (evidenceKind === "claim-summaries" || !evidence.some(source => normalize(source) === normalize(part))))) {
      return {code: "editorial-seat-fit-evidence", severity: "revision", message: "Kairo cannot verify one of the seat-height statements. Use only the listed measurements, without labeling them as standard or adjustable, and ask the dealer which seat is fitted."};
    }
  }
}
