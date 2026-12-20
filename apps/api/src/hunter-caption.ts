/** Deterministic caption polish + provider-unavailable fallback for Hunter drafts.
 * Truth gate: deterministic fallback uses the cleaned Hunter title only, plus a
 * generic CTA and stock attribution. Audience/offer/premise text is never
 * spliced in, so garbled offer fragments cannot leak into the caption.
 * No prices, proof, results or offers invented. */
export interface HunterCaptionInput { title: string; audience?: string; cta?: string; attribution?: string; locality?: string }

const BRIEF_LABEL = /^(creative brief|concept brief|format|visual direction|audience|objective|angle|framing|reason|premise|source|input|supporting claims?|hook direction|channel|topic)\s*:/i;
// Offer/premise splice fragments seen in provider captions, e.g.
// "Dental check-ups... what Our clinic is only... full equipped, need to know".
const GARBLE = /\b(?:WebSite|WebPage|LocalBusiness|schema\.org)\b|\bfull equipped\b|\bis only\s*(?:…|\.\.\.)|\bwhat\s+(?:Our|We|In order)\b|\bin order to obtain\b|\bexcellent results\b|,\s*need to know\b|\bneed to know\.?\s*$/i;

export function cleanHunterTitle(value: string): string {
  let title = clean(value).replace(/\s*[|\u2013-]\s*(?:WebSite|WebPage|Organization|LocalBusiness)\b.*$/i,"").replace(/\b(?:WebSite|WebPage|Organization|LocalBusiness|schema\.org)\b/gi," ")
    .replace(/^#{1,6}\s+/, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^(?:hook|title|caption)\s*:\s*/i, "")
    .replace(/^["“]|["”]$/g, "");
  // Ellipsis splice: keep the clean head, drop the spliced tail.
  const head = title.split(/\s*(?:…|\.\.\.)\s*/)[0] ?? "";
  if (head.split(/\s+/).filter(Boolean).length >= 2) title = head;
  // Mid-sentence capitalised offer splice: "...first visit Our clinic is..."
  title = title.replace(/(?<=[a-z])\s+(?:Our|We)\s+(?:clinic|team|practice|salon|hotel|restaurant)\b.*$/i, "");
  // Website-copy splice after "what": "...in Malta: what In order to obtain
  // such excellent results, on…" — keep only the clean head before ": what".
  title = title.replace(/:\s*what\s+(?:In order|Our|We)\b.*$/i, "")
    .replace(/\s+in order to obtain\b.*$/i, "")
    .replace(/[,;:]?\s*(?:such\s+)?excellent results\b.*$/i, "");
  // Source-section suffix from Hunter evidence titles: "... | Research".
  title = title.replace(/\s*[|\u2013-]\s*(?:research|blog|news|articles?|guides?|insights?|resources?)\s*$/i, "");
  // Garbled trailing clauses.
  title = title
    .replace(/[,;:]\s*(?:full|fully) equipped\b.*$/i, "")
    .replace(/\b(?:full|fully) equipped\b.*$/i, "")
    .replace(/[,;:]?\s*need to know\b.*$/i, "")
    .replace(/\s+(?:and|or|with|for|to|in|on|at|the|a|an|is|are|only)$/i, "")
    .replace(/[,;:]+$/, "")
    .trim();
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length > 12) title = words.slice(0, 12).join(" ").replace(/[,;:]+$/, "");
  return title ? title[0]!.toUpperCase() + title.slice(1) : "";
}

export function deterministicHunterCaption(input: HunterCaptionInput): string {
  const title = sentence(cleanHunterTitle(input.title) || "A note from our team");
  const cta = clean(input.cta ?? "");
  const closing = !cta || /^learn more$/i.test(cta) || GARBLE.test(cta)
    ? "Save this post, and message us if you have questions."
    : sentence(cta);
  return withAttribution(withLocality(`${title}\n\n${closing}`, input.locality), input.attribution);
}

export function polishHunterCaption(content: string, input: HunterCaptionInput): string {
  let attribution = input.attribution ?? "";
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { kept.push(""); continue; }
    const attr = line.match(/sample imagery\s*·\s*(photo by .+ on unsplash)/i);
    if (attr) { attribution = attribution || attr[1]!; continue; }
    if (/^sample imagery\b/i.test(line)) continue;
    const hook = line.match(/^hook\s*:\s*(.+)$/i);
    if (hook) { kept.push(sentence(cleanHunterTitle(hook[1]!))); continue; }
    const cta = line.match(/^cta\s*:\s*(.+)$/i);
    if (cta) { kept.push(sentence(clean(cta[1]!))); continue; }
    if (BRIEF_LABEL.test(line)) continue;
    if (/^(draft generation pending\.?|creative brief:?)$/i.test(line)) continue;
    kept.push(line.replace(/^#{1,6}\s+/, "").replace(/\*\*([^*]+)\*\*/g, "$1"));
  }
  const body = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  // Brief echo, too thin, or garbled offer splice: rebuild from clean title only.
  if (body.length < 40 || GARBLE.test(body) || /(?:…|\.\.\.)/.test(body)) {
    return deterministicHunterCaption({ ...input, attribution });
  }
  return withAttribution(withLocality(body, input.locality), attribution);
}

/** Confirmed locality only (truth-gated by caller): drafts mention
 * where the brand is. Never invents or repeats a locality in copy. */
function withLocality(body: string, locality?: string): string {
  const place = clean(locality ?? "").replace(/\.$/, "");
  const head = place.split(",")[0]!.trim().toLowerCase();
  if (!place || (head && body.toLowerCase().includes(head))) return body;
  return `${body.trim()}\n\n📍 ${place}`;
}

export function providerUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const d = error as Error & { providerCode?: string; status?: number; statusCode?: number; kind?: string; code?: string };
  if (d.providerCode === "model-unavailable" || d.providerCode === "quota-exhausted") return true;
  const status = d.status ?? d.statusCode;
  if (typeof status === "number" && [408, 429, 500, 502, 503, 504].includes(status)) return true;
  return ["TimeoutError", "AbortError"].includes(error.name)
    || /unavailable|not configured|no provider|rate[- ]limit|timed? ?out|overloaded/i.test(error.message);
}

function withAttribution(body: string, attribution?: string): string {
  const cleanAttr = clean(attribution ?? "");
  return cleanAttr ? `${body.trim()}\n\nSample imagery · ${cleanAttr}` : body.trim();
}
function clean(value: string): string {
  return value.replace(/\s+/g, " ").replace(/\.{3,}$/, "").trim();
}
function sentence(value: string): string {
  const v = clean(value);
  return /[.!?]$/.test(v) ? v : `${v}.`;
}
