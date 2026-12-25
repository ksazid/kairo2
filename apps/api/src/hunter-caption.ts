/** Deterministic caption polish + provider-unavailable fallback for Hunter drafts.
 * Truth gate: deterministic fallback uses the cleaned Hunter title only, plus a
 * generic CTA and stock attribution. Audience/offer/premise text is never
 * spliced in, so garbled offer fragments cannot leak into the caption.
 * No prices, proof, results or offers invented. */
import { deglueBrandName, normalizeTownName } from "@kairo/domain/extraction-quality-gate";
import { stripTestShaLabel } from "@kairo/domain/brand-brain-wiring";
import { sanitizeStockAttribution } from "@kairo/domain/media-source";
export interface HunterCaptionInput { title: string; audience?: string; cta?: string; attribution?: string; locality?: string; sector?: string; brandName?: string; offer?: string;
  /** Other brands' names: a caption mentioning one is cross-brand
   *  leakage and rebuilds deterministically (fresh f069237). */
  foreignBrandNames?: string[] }

const BRIEF_LABEL = /^(creative brief|concept brief|format|visual direction|audience|objective|angle|framing|reason|premise|source|input|supporting claims?|hook direction|channel|topic|evidence|reference|via|according to)\s*:/i;
// Offer/premise splice fragments seen in provider captions, e.g.
// "Dental check-ups... what Our clinic is only... full equipped, need to know".
const BRIEF_ECHO = /\b(?:creative brief|concept brief|visual direction|hook direction|supporting claims?)\b|^\s*(?:turn|create|write|draft|build|make|produce|develop)\b[^.\n]{0,80}\b(?:post|carousel|reel|signal|premise|brief|content)\b|\b(?:the hunter signal|this premise|the premise|target audience|call to action)\s*:/im;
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

const TOPICS: Array<[RegExp,string]> = [
 [/dental|teeth|implant|whitening|hygiene|check-?up/i,"Your next dental check-up, explained simply"],
 [/hair|salon|colour|color|blow/i,"Fresh hair, styled your way"],
 [/spa|massage|facial|aesthetic|skin/i,"Time to relax and recharge"],
 [/hotel|stay|room|suite|breakfast|pool/i,"A stay worth slowing down for"],
 [/restaurant|menu|dining|chef|food|cafe|coffee|brunch/i,"Good food, made to be shared"],
 [/property|home|apartment|letting|rental|estate/i,"Finding a home that fits your life"],
 [/gym|fitness|pilates|yoga|training/i,"Stronger, one session at a time"],
];
/** Sector-locked phrase: confirmed sector decides, title only picks
 * the sub-flavour inside that sector. A competitor/evidence title
 * can never become caption or artwork headline. */
export function captionTopic(input: HunterCaptionInput): string {
  const sector = (input.sector ?? "").toLowerCase()
    .replace("salons-spas-fitness","salons-spas").replace("restaurants-cafes","hospitality")
    .replace("dental-aesthetics","clinics");
  const title = input.title.toLowerCase();
  if (/clinic|dental|healthcare|medical|aesthetic/.test(sector)) {
    const sub = `${input.brandName ?? ""} ${input.offer ?? ""}`.toLowerCase();
    if (/\bdoctor\b|\bgp\b|general pract|family doctor/.test(sub)) return "Your GP appointment, explained simply";
    if (/aesthetic|skin|facial|laser|botox|filler/.test(sub)) return "Skin care, explained simply";
    if (/physio|rehab/.test(sub)) return "Your recovery, step by step";
    if (/dental|dentist|implant|teeth|whitening/.test(sub)) return "Your next dental check-up, explained simply";
    if (/aesthetic|skin|facial|laser|botox|filler/.test(title)) return "Skin care, explained simply";
    if (/physio|rehab/.test(title)) return "Your recovery, step by step";
    if (/whitening|smile care/.test(title)) return "Teeth whitening and smile care, explained simply";
    if (/implant/.test(title)) return "Dental implants, explained simply";
    if (/hygiene|check-?up|first visit/.test(title)) return "Your next dental check-up, explained simply";
    if (/dental|dentist|teeth/.test(title)) return "Your next dental check-up, explained simply";
    if (/preventive|health check|screening/.test(title)) return "Preventive health checks, explained simply";
    return "Your clinic appointment, explained simply";
  }
  if (/hotel|experience|tour/.test(sector)) {
    if (/weekend break/.test(title)) return "A weekend break worth slowing down for";
    if (/guest questions|check-?in|check-?out|parking/.test(title)) return "Your stay questions, answered simply";
    if (/pool|breakfast|slower stay|rooms/.test(title)) return "A stay worth slowing down for";
    return "A stay worth slowing down for";
  }
  if (/hospitality|restaurant|cafe|café|dining|bistro|bakery/.test(sector)) {
    if (/coffee|cafe|café|brunch|bakery/.test(title)) return "Coffee and fresh bakes, made to be shared";
    if (/seasonal menu|menu highlights|dishes to try/.test(title)) return "Seasonal dishes, made to be shared";
    if (/chef/.test(title)) return "Chef's picks, made to be shared";
    if (/table for|family lunch|booking/.test(title)) return "A table worth sharing";
    return "Good food, made to be shared";
  }
  if (/real-estate|real estate|property/.test(sector)) {
    if (/renting|landlord|tenant|moving-?in/.test(title)) return "Renting in Malta, made simpler";
    if (/selling|valuation/.test(title)) return "Selling your home, made simpler";
    if (/neighbourhood|neighborhood/.test(title)) return "Neighbourhood living, made simpler";
    if (/buying|viewing/.test(title)) return "Buying a home, made simpler";
    return "Finding a home that fits your life";
  }
  if (/fitness|gym|pilates|yoga/.test(sector)) {
    if (/pilates|yoga|mobility/.test(title)) return "Move better, one session at a time";
    if (/beginner|first week|starter/.test(title)) return "Your first week, made simpler";
    return "Stronger, one session at a time";
  }
  if (/salon|spa|barber|beauty/.test(sector)) {
    if (/spa|massage|facial|self-care/.test(title)) return "Time to relax and recharge";
    if (/nail|manicure|pedicure/.test(title)) return "Nails, cared for your way";
    if (/barber|beard|fresh cut/.test(title)) return "A fresh cut, styled your way";
    if (/colour|color|consultation/.test(title)) return "Hair colour, planned your way";
    if (/aftercare|at home/.test(title)) return "Hair aftercare, made simple";
    return "Fresh hair, styled your way";
  }
  const signal = `${input.brandName ?? ""} ${input.offer ?? ""}`.toLowerCase();
  if (/salon|barber|hair|nails|spa/.test(signal)) return /spa|massage|facial/.test(signal) ? "Time to relax and recharge" : "Fresh hair, styled your way";
  if (/hotel|resort|guest ?house/.test(signal)) return "A stay worth slowing down for";
  if (/restaurant|cafe|bistro|bakery/.test(signal)) return "Good food, made to be shared";
  if (/real estate|property|letting/.test(signal)) return "Finding a home that fits your life";
  if (/dental|clinic|aesthetic/.test(signal)) return "Your clinic appointment, explained simply";
  if (/gym|fitness|pilates|yoga/.test(signal)) return "Stronger, one session at a time";
  return TOPICS.find(([re]) => re.test(title))?.[1] ?? "A closer look at what we do";
}
/** Artwork headline: deterministic sector phrase, never source title. */
export function deterministicHunterHeadline(input: HunterCaptionInput): string {
  // Sector phrase only, no audience wording, word-boundary clamp so
  // artwork never truncates mid-word / overlaps the CTA pill.
  let headline = captionTopic(input)
    .replace(/\bfor\s+(?:local\s+)?(?:clients?|customers?|guests?|patients?|diners?|travellers?|buyers?|tenants?)\b.*$/i, "")
    .trim();
  if (headline.length > 42) headline = headline.slice(0, 42).replace(/\s+\S*$/, "").replace(/[,;:]$/, "").trim();
  return headline;
}
export function deterministicHunterCaption(input: HunterCaptionInput): string {
  const title = sentence(captionTopic(input));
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
    if (hook) { kept.push(sentence(captionTopic({ ...input, title: hook[1]! }))); continue; }
    const cta = line.match(/^cta\s*:\s*(.+)$/i);
    if (cta) { kept.push(sentence(clean(cta[1]!))); continue; }
    if (BRIEF_LABEL.test(line)) continue;
    if (/^(draft generation pending\.?|creative brief:?)$/i.test(line)) continue;
    if (/https?:\/\//i.test(line) || /^according to\b/i.test(line)) continue;
    kept.push(line.replace(/^#{1,6}\s+/, "").replace(/\*\*([^*]+)\*\*/g, "$1"));
  }
  const body = stripTestShaLabel(deglueBrandName(kept.join("\n"))).replace(/\n{3,}/g, "\n\n").trim();
  const foreignLeak = (input.foreignBrandNames ?? []).some((name) => {
    const foreign = clean(name);
    return foreign.length >= 3 && foreign.toLowerCase() !== clean(input.brandName ?? "").toLowerCase()
      && body.toLowerCase().includes(foreign.toLowerCase());
  });
  // Brief echo, too thin, or garbled offer splice: rebuild from clean title only.
  const titleWords = cleanHunterTitle(input.title).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  const bodyLower = body.toLowerCase();
  const overlap = titleWords.length ? titleWords.filter((w) => bodyLower.includes(w)).length / titleWords.length : 0;
  const brandWords = new Set((input.brandName ?? "").toLowerCase().split(/[^a-z0-9]+/));
  const properLeak = (cleanHunterTitle(input.title).match(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})+\b/g) ?? [])
    .some((phrase) => !brandWords.has(phrase.split(" ")[0]!.toLowerCase()) && body.includes(phrase));
  const topicPhrase = captionTopic(input).toLowerCase();
  const topicWords = topicPhrase.split(/[^a-z]+/).filter((w) => w.length > 3 && !["your","explained","simply","worth","slowing","shared","fits","life"].includes(w));
  const topicAligned = !topicWords.length || topicWords.some((w) => bodyLower.includes(w));
  const crossTopic = TOPICS.some(([re, phrase]) => phrase.toLowerCase() !== topicPhrase && re.test(bodyLower) && !re.test(topicPhrase));
  if (foreignLeak || body.length < 40 || BRIEF_ECHO.test(body) || GARBLE.test(body) || /(?:…|\.\.\.)/.test(body) || overlap >= 0.6 || properLeak || !topicAligned || crossTopic) {
    return deterministicHunterCaption({ ...input, attribution });
  }
  return withAttribution(withLocality(body, input.locality), attribution);
}

/** Confirmed locality only (truth-gated by caller): drafts mention
 * where the brand is. Never invents or repeats a locality in copy. */
function withLocality(body: string, locality?: string): string {
  const place = normalizeTownName(clean(locality ?? "")).replace(/\.$/, "");
  const head = place.split(",")[0]!.trim().toLowerCase();
  if (!place || (head && body.toLowerCase().includes(head))) return body;
  return `${body.trim()}\n\n📍 ${place}`;
}

export function isPendingOrBriefContent(content: string): boolean {
  const body = content.trim();
  return !body || /^draft generation pending\.?$/i.test(body) || BRIEF_ECHO.test(body) || /^creative brief\s*:/i.test(body);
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
  // Stock attribution heads -> Licensed stock (loop30 B).
  return cleanAttr
    ? `${body.trim()}\n\nSample imagery · ${sanitizeStockAttribution(cleanAttr)}`
    : body.trim();
}
function clean(value: string): string {
  // Every caption/headline/CTA input passes the TEST-label strip,
  // name de-glue and encoding repair (fresh f069237).
  // OLD PATH DISABLED 2026-12-22: whitespace cleanup only.
  return deglueBrandName(stripTestShaLabel(value)).replace(/\s+/g, " ").replace(/\.{3,}$/, "").trim();
}
function sentence(value: string): string {
  const v = clean(value);
  return /[.!?]$/.test(v) ? v : `${v}.`;
}
