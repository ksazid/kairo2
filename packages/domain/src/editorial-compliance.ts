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
