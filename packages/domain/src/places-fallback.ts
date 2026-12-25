/**
 * Stage 2 (2026-12-21): Google Places / GBP fallback for BLOCKED
 * onboarding only (synthetic fallback in brand-brain-bootstrap).
 * Env-gated: PLACES_FALLBACK_ENABLED=true is the kill switch inverse
 * (absent/false => disabled, zero lookups). GOOGLE_PLACES_API_KEY
 * absent => mock/shadow provider only, no network, no spend; the
 * live provider is constructed only when enabled AND a key is set.
 * Places evidence is Suggested cited evidence, never auto-confirmed:
 * autoConfirmed is always [], owner tap/pick confirms. Multiple
 * accepted branches => branch-pick, no proposals until owner picks.
 * No match / cap / disabled => manual onboarding continues unchanged.
 * Attribution travels with every result; cache TTL is capped at
 * 30 days (Places content caching limit), daily cost cap enforced
 * before any provider call. Old blocked-identity-only path is
 * preserved commented in the bootstrap caller, not deleted.
 *
 * Enterprise cost guard: hard cap 900/month (UTC) — under the
 * 1000/month free tier, persistent counter (old in-memory counter
 * reset on restart). NO daily cap (Sazid directive 2026-12-22,
 * night proof contact 0/5 at 32/32 day): the 32/day cap is
 * removed in code and the daily env vars are ignored, so no
 * Render env change is needed even if they are still set; the
 * monthly 900 guard alone bounds spend and fails closed.
 * OLD PATH DISABLED 2026-12-22: 900/month + 32/day hard caps,
 * env could only lower either.
 * Live Enterprise calls must first reserve against a shared
 * persistent counter (DB, injected by apps/api); no counter or a
 * counter error fails closed for Enterprise only — the Pro result
 * / manual onboarding still returns. Mock/shadow (no spend) uses
 * an in-memory counter so caps/receipts behave identically.
 */
import type { BrandBrainSection } from "@kairo/contracts";
import { primaryOfferCluster, straightSectorPack, type DemoPack } from "./straight-path";
import {
  AUDIENCE_BY_PACK, extractTown, geographyFromTown, typedFactReceipt,
  type TypedFact,
} from "./typed-fact";
import { GOOGLE_CATEGORY_OFFER } from "./targeted-field-contract";
import { classifyPublicContact } from "./public-contact";

export interface PlaceCandidate {
  placeId: string; name: string; category: string;
  address: string; locality?: string; country: string; // ISO 3166-1 alpha-2
  website?: string; phone?: string;
  hours?: string[]; rating?: number; ratingCount?: number; photoCount?: number;
}
export interface PlacesQuery { text: string; brandName: string; domain?: string; country?: string; phone?: string }
export interface ScoredPlace { place: PlaceCandidate; score: number; reasons: string[]; rejected?: string }
export interface PlacesProposal {
  section: BrandBrainSection; fieldKey: string; value: string; sourceIds: string[];
  evidence: "inferred"; evidenceQuote: string; confidence: "medium";
  /** Typed fact binding: slot/item/value/provenance/confirmedBy. */
  typedFact: TypedFact;
}
export type PlacesFallbackStatus = "disabled" | "no-match" | "branch-pick" | "suggested" | "cap-exceeded";
export interface PlacesFallbackResult {
  status: PlacesFallbackStatus;
  mode: "disabled" | "mock-shadow" | "live";
  query: string;
  attribution: string;
  candidates: ScoredPlace[];
  /** Owner-pick options when status==="branch-pick". */
  branchOptions: Array<{ placeId: string; name: string; address: string; locality?: string; town?: string; country?: string; category: string; score: number }>;
  proposals: PlacesProposal[];
  /** Top accepted match, surfaced end-to-end (was dropped). */
  matchScore?: number;
  /** Town only when the confidence gate allows proposing it;
   *  gated towns travel in townResidual candidates instead. */
  town?: string;
  /** Slice 3 confidence gate verdict for town/contact proposals. */
  confidenceGate?: PlacesConfidenceGate;
  /** Gated town as residual/branch-pick candidates (never a
   *  Suggested geography proposal): low score or website-town
   *  conflict. Owner pick/typed answer confirms. */
  townResidual?: { candidates: string[]; reason: PlacesConfidenceGate["reason"]; attribution: string };
  typedFacts: TypedFact[];
  autoConfirmed: [];
  manualContinues: true;
  cacheHit: boolean;
  /** Billing usage for THIS lookup (cache hit = 0 provider calls). */
  usage: PlacesUsage;
  placeId?: string;
  /** Matched listing display name (proof 8311d8a): persisted in
   *  the places receipt so the foreign-name gate can allowlist
   *  the brand's own Places variant after reload/confirmation.
   *  OLD PATH DISABLED 2026-12-23: name lived only inside
   *  proposal evidence quotes, dropped for readable brands. */
  placeName?: string;
}
export type PlacesEnterpriseReason = "identify-verify" | "contact-missing" | "not-needed"
  | "branch-pick-awaiting-owner" | "no-candidate" | "cap-exceeded" | "error"
  | "monthly-cap-exceeded" | "daily-cap-exceeded" | "counter-unavailable";
/** Enterprise usage receipt: shared month/day counts vs hard caps.
 *  Counts are null only when the counter could not be read (live
 *  Enterprise then fails closed; Pro/manual continues). */
export interface PlacesUsageReceipt {
  /** UTC month key YYYY-MM and day key YYYY-MM-DD. */
  month: string; date: string;
  enterpriseMonthCalls: number | null; enterpriseDayCalls: number | null;
  enterpriseMonthlyCap: number; /** null = no daily cap (removed). */ enterpriseDailyCap: number | null;
  enterpriseMonthRemaining: number | null; enterpriseDayRemaining: number | null;
  /** Why Enterprise did/did not run (or cache-hit/disabled). */
  reason: string;
  counter: "persistent" | "in-memory" | "unavailable";
}
export interface PlacesUsage {
  date: string; proCalls: number; enterpriseCalls: number;
  cacheHits: number; totalCalls: number;
  /** Why Enterprise pass did/did not run for this lookup. */
  enterpriseReason?: PlacesEnterpriseReason;
  receipt: PlacesUsageReceipt;
}
/** Shared Enterprise counter port. reserve() must atomically
 *  check month+day caps and increment (one reservation = one
 *  Enterprise call, counted before the call, never refunded on
 *  provider error — Google may still have billed the attempt). */
export interface PlacesEnterpriseCounter {
  readonly kind: "persistent" | "in-memory";
  reserve(input: { date: string; month: string; dailyCap: number | null; monthlyCap: number }):
    Promise<{ allowed: boolean; monthCalls: number; dayCalls: number;
      reason?: "monthly-cap-exceeded" | "daily-cap-exceeded" }>;
  snapshot(input: { date: string; month: string }):
    Promise<{ monthCalls: number; dayCalls: number }>;
}
/** In-memory counter for mock/shadow only (no spend). The backing
 *  map is injectable so tests can prove counts survive a new
 *  service instance ("restart") over the same store. Check +
 *  increment run synchronously, so concurrent reserves in one
 *  process cannot both take the last slot. */
export class InMemoryPlacesEnterpriseCounter implements PlacesEnterpriseCounter {
  readonly kind = "in-memory" as const;
  constructor(private readonly byDay: Map<string, number> = new Map()) {}
  private counts(date: string, month: string) {
    let monthCalls = 0;
    for (const [day, calls] of this.byDay) if (day.startsWith(`${month}-`)) monthCalls += calls;
    return { monthCalls, dayCalls: this.byDay.get(date) ?? 0 };
  }
  async reserve(input: { date: string; month: string; dailyCap: number | null; monthlyCap: number }) {
    const counts = this.counts(input.date, input.month);
    if (counts.monthCalls >= input.monthlyCap)
      return { allowed: false, ...counts, reason: "monthly-cap-exceeded" as const };
    // No daily cap: dailyCap null never blocks (monthly only).
    if (input.dailyCap != null && counts.dayCalls >= input.dailyCap)
      return { allowed: false, ...counts, reason: "daily-cap-exceeded" as const };
    this.byDay.set(input.date, counts.dayCalls + 1);
    return { allowed: true, monthCalls: counts.monthCalls + 1, dayCalls: counts.dayCalls + 1 };
  }
  async snapshot(input: { date: string; month: string }) {
    return this.counts(input.date, input.month);
  }
}
export interface PlacesProvider {
  readonly mode: "mock-shadow" | "live";
  /** Pass 1: Text Search Pro fields only (id/name/category/address). */
  search(query: PlacesQuery): Promise<PlaceCandidate[]>;
  /** Pass 2: Place Details Enterprise contact fields for one cached placeId. */
  contact?(placeId: string): Promise<Partial<PlaceCandidate> | undefined>;
}
export const PLACES_ENTERPRISE_MONTHLY_HARD_CAP = 900;
/** @deprecated Daily cap removed (Sazid 2026-12-22): kept as an
 *  export for compatibility, value is the monthly bound — a day
 *  can never exceed the month. Nothing enforces 32/day. */
export const PLACES_ENTERPRISE_DAILY_HARD_CAP = PLACES_ENTERPRISE_MONTHLY_HARD_CAP;
export interface PlacesConfig {
  enabled: boolean; mode: "disabled" | "mock-shadow" | "live";
  cacheTtlMs: number; dailyCap: number;
  /** Enterprise SKU guard (UTC): 900/month hard cap, env may only
   *  lower monthly. NO daily cap: enterpriseDailyCap is null and
   *  PLACES_ENTERPRISE_DAILY_CAP / PLACES_FALLBACK_DAILY_CAP env
   *  values are ignored, so a stale Render env cannot re-impose
   *  32/day. OLD PATH DISABLED: 32/day hard cap, env lower-only. */
  enterpriseDailyCap: number | null;
  enterpriseMonthlyCap: number;
}
const DAY_MS = 86_400_000;
export function resolvePlacesConfig(env: Record<string, string | undefined>): PlacesConfig {
  const enabled = env.PLACES_FALLBACK_ENABLED === "true";
  const ttlHours = Number(env.PLACES_FALLBACK_CACHE_TTL_HOURS ?? 24);
  // Daily env vars deliberately NOT read: no daily cap in code,
  // stale Render env (32/50) must not resurrect one.
  // Empty/whitespace env = unset (recurrence 2026-12-23: "" parsed
  // as 0 and silently disabled Enterprise contact, while garbage
  // defaulted to 900). Explicit "0" still binds as a kill switch.
  const monthlyEnv = env.PLACES_ENTERPRISE_MONTHLY_CAP?.trim();
  const enterpriseMonthlyCap = Number(monthlyEnv ? monthlyEnv : PLACES_ENTERPRISE_MONTHLY_HARD_CAP);
  return {
    enabled,
    // No key => mock/shadow only. A key alone never enables: the
    // kill switch (PLACES_FALLBACK_ENABLED) must also be true.
    mode: !enabled ? "disabled" : env.GOOGLE_PLACES_API_KEY ? "live" : "mock-shadow",
    cacheTtlMs: Math.min(Math.max(Number.isFinite(ttlHours) ? ttlHours : 24, 0), 24 * 30) * 3_600_000,
    dailyCap: Number.POSITIVE_INFINITY,
    enterpriseDailyCap: null,
    enterpriseMonthlyCap: Math.min(Math.max(Number.isFinite(enterpriseMonthlyCap) ? Math.floor(enterpriseMonthlyCap) : PLACES_ENTERPRISE_MONTHLY_HARD_CAP, 0), PLACES_ENTERPRISE_MONTHLY_HARD_CAP),
  };
}
/* OLD PATH DISABLED 2026-12-22: "Source: Google Places — owner
   must confirm" with no "Powered by Google" anywhere in the proof,
   and the UI label dropped attribution entirely. Google Places
   attribution must travel verbatim to every surface. */
export const placesAttribution = (mode: PlacesConfig["mode"]) =>
  mode === "live" ? "Powered by Google"
    : "Powered by Google (mock/shadow fixture, not live data)";

/** Country hint from ccTLD only (never a Malta default): .mt/.com.mt
 *  => MT, .co.uk => GB; generic TLDs stay unknown. */
export function countryFromDomain(domain = ""): string | undefined {
  const host = domain.toLowerCase().replace(/^www\./, "");
  if (/\.(?:com\.|org\.|net\.)?mt$/.test(host)) return "MT";
  if (/\.co\.uk$|\.uk$/.test(host)) return "GB";
  const cc = host.match(/\.([a-z]{2})$/)?.[1];
  return cc && !["com", "net", "org"].includes(cc) ? cc.toUpperCase() : undefined;
}
/** Proof/workspace labels never poison a Places query (fresh
 *  35013b5: "TEST Clinic — 35013b5 MySmile" searched verbatim and
 *  name scoring diluted below accept). OLD PATH DISABLED
 *  2026-12-22: raw brand.name as query + scoring name. */
export function cleanPlacesBrandName(brandName = ""): string {
  return brandName
    .replace(/\bTEST\b/gi, " ")
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi, " ")
    .replace(/^\s*(?:Clinic|Hotel|Restaurant|Real Estate|Salon|Fitness)\s*[-—–:]\s*/i, "")
    .replace(/\s*[-—–:]\s*$/, "").replace(/^\s*[-—–:]\s*/, "")
    .replace(/\s{2,}/g, " ").trim() || brandName.trim();
}
/** Domain-derived name tokens: mysmilemalta -> "mysmile malta",
 *  ownersbest -> "ownersbest", crossfit356 -> "crossfit 356". */
export function domainDerivedName(domain = ""): string {
  const label = domain.replace(/^www\./, "").split(".")[0] ?? "";
  return label
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2").replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .replace(/(malta|clinic|dental|hotel|restaurant|realestate|fitness|gym|salon|spa)$/i, " $1")
    .replace(/\s{2,}/g, " ").trim().toLowerCase();
}
export function buildPlacesQuery(brandName: string, websiteUrl = "", country?: string, phone?: string): PlacesQuery {
  let domain: string | undefined;
  try { domain = new URL(websiteUrl).hostname.replace(/^www\./, ""); } catch { /* name only */ }
  const cleanName = cleanPlacesBrandName(brandName);
  // Literal "Malta" in the brand/domain is country evidence
  // (behotelmalta.com, opamalta.com are .com, so ccTLD gave no
  // region and Places searched worldwide). Never a Malta default:
  // no token, no hint.
  const maltaToken = /malta/i.test(`${cleanName} ${domain ?? ""}`) ? "MT" : undefined;
  const cc = country ?? (domain ? countryFromDomain(domain) : undefined) ?? maltaToken;
  return {
    text: [cleanName, domain, cc === "MT" ? "Malta" : cc].filter(Boolean).join(" "),
    brandName: cleanName, ...(domain ? { domain } : {}), ...(cc ? { country: cc } : {}),
    ...(phone ? { phone } : {}),
  };
}
/** Query variants, Pro pass only, tried in order until an accepted
 *  or branch-pick candidate set: cleaned name, domain-derived name,
 *  cleaned name + sector token. Country/town hint rides every
 *  variant when evidenced (ccTLD / Malta token / caller country);
 *  never guessed. Billing: each variant is one Pro call under the
 *  existing daily cap; Enterprise still runs at most once. */
export function placesQueryVariants(brandName: string, websiteUrl = "", country?: string, phone?: string): PlacesQuery[] {
  const base = buildPlacesQuery(brandName, websiteUrl, country, phone);
  const hint = base.country === "MT" ? "Malta" : base.country;
  const variants: PlacesQuery[] = [base];
  const derived = base.domain ? domainDerivedName(base.domain) : "";
  if (derived && derived.replace(/\s/g, "") !== base.brandName.toLowerCase().replace(/\s/g, "")) {
    variants.push({ ...base, text: [derived, hint].filter(Boolean).join(" ") });
  }
  const sectorToken = `${base.brandName} ${base.domain ?? ""}`.toLowerCase();
  const sector = /dental|clinic|smile|medical/.test(sectorToken) ? "dental clinic"
    : /hotel|resort|palazzo/.test(sectorToken) ? "hotel"
    : /restaurant|cafe|bistro|trattoria/.test(sectorToken) ? "restaurant"
    : /real ?estate|property|owners/.test(sectorToken) ? "real estate agency"
    : /crossfit|fitness|gym/.test(sectorToken) ? "gym"
    : /salon|spa|beauty/.test(sectorToken) ? "salon" : undefined;
  if (sector) variants.push({ ...base, text: [base.brandName, sector, hint].filter(Boolean).join(" ") });
  const seen = new Set<string>();
  return variants.filter((v) => {
    const key = v.text.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 3);
}

const norm = (s = "") => s.toLowerCase().replace(/ħ/g, "h")
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();
const digits = (s = "") => s.replace(/\D/g, "").replace(/^00/, "");
const hostOf = (url = "") => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
/* Exact corroboration (QA c8bf970 Slice A.4): substring matching
   let lookalike hosts ("example.com.mt.evil.com" contains
   "example.com.mt") and longer numbers containing the phone
   digits corroborate a gated town/contact. Hosts compare by
   exact hostname (www stripped); phones by exact normalised
   number (country-code variants of the SAME number only).
   OLD PATH DISABLED: src.includes(host) / digits.includes. */
export function phoneKey(raw = ""): string {
  let d = raw.replace(/\D/g, "").replace(/^00/, "");
  if (d.startsWith("356") && d.length === 11) d = d.slice(3);
  return d;
}
function hostsInText(text: string): Set<string> {
  const hosts = new Set<string>();
  for (const token of text.split(/[\s,;|·]+/).filter(Boolean)) {
    const cleaned = token.replace(/^[("']+|[)"'.,]+$/g, "");
    const host = hostOf(cleaned.includes("://") ? cleaned : `https://${cleaned}`);
    if (host && host.includes(".")) hosts.add(host);
  }
  return hosts;
}
function phoneKeysInText(text: string): Set<string> {
  const keys = new Set<string>();
  for (const seq of text.match(/\+?\d[\d\s.-]{6,}\d/g) ?? []) {
    const key = phoneKey(seq);
    if (key.length >= 7) keys.add(key);
  }
  return keys;
}
export function exactHostCorroborated(placeWebsite: string | undefined, sources: string[]): boolean {
  const host = hostOf(placeWebsite ?? "");
  return Boolean(host) && sources.some((src) => hostsInText(src).has(host));
}
export function exactPhoneCorroborated(placePhone: string | undefined, sources: string[]): boolean {
  const key = phoneKey(placePhone ?? "");
  return key.length >= 7 && sources.some((src) => phoneKeysInText(src).has(key));
}

/** Places category -> demo pack. Explicit map first: a "Spa"
 *  category is salons-spas even though the generic sector lexicon
 *  weights a body spa mention weakly (Soul proof: category pack
 *  was generic, score capped ~29, live result read as no-match). */
export function packFromPlacesCategory(category = "", name = ""): DemoPack {
  const c = category.toLowerCase();
  if (/dental|dentist|medical|clinic|physio|skin care|aesthetic|hospital|doctor|health/.test(c)) return "clinics";
  if (/hotel|resort|lodging|guest house|hostel|bed and breakfast/.test(c)) return "hotels-experiences";
  if (/restaurant|cafe|café|bakery|bar|bistro|food|dining/.test(c)) return "hospitality";
  if (/real estate|property|letting|rental agency/.test(c)) return "real-estate";
  if (/gym|fitness|yoga|pilates/.test(c)) return "fitness-coaching";
  if (/spa|massage|beauty|hair|barber|nail|wellness|salon/.test(c)) return "salons-spas";
  return straightSectorPack(`${category} ${name}`, "");
}
export function townFromPlace(place: PlaceCandidate): string | undefined {
  return extractTown(place.address, place.locality);
}

/** Match score /100: domain 40, phone 25, name 30, category 15,
 *  country/town 10 (capped 100). Hard reject: country mismatch
 *  when the query country is known (UK same-name must never fill
 *  a Malta brand).
 *  OLD PATH DISABLED 2026-12-22: domain40+name20+category10+
 *  address5 capped a no-website listing at ~35 < accept 50, so a
 *  correct live Soul Solutions Spa listing read as no-match and
 *  the brand stayed generic. Suggested-only + owner confirm is
 *  the safety gate; strong name+category+country must accept. */
export function scorePlace(query: PlacesQuery, place: PlaceCandidate): ScoredPlace {
  const reasons: string[] = [];
  if (query.country && place.country && query.country !== place.country)
    return { place, score: 0, reasons, rejected: `country ${place.country} != ${query.country}` };
  let score = 0;
  const placeHost = hostOf(place.website);
  if (query.domain && placeHost && query.domain === placeHost) { score += 40; reasons.push("domain exact +40"); }
  else if (query.domain && placeHost) reasons.push("domain differs +0");
  if (query.phone && place.phone && phoneKey(query.phone) === phoneKey(place.phone)
    && phoneKey(place.phone).length >= 7) { score += 25; reasons.push("phone exact +25"); }
  const qName = norm(query.brandName), pName = norm(place.name);
  // Squashed compare: OwnersBest == "Owners Best", CrossFit356 ==
  // "CrossFit 356", MySmile in "My Smile Dental" (fresh 35013b5
  // no-match). OLD PATH DISABLED 2026-12-22: spaced compare only.
  const qSquash = qName.replace(/\s/g, ""), pSquash = pName.replace(/\s/g, "");
  if (qName && pName === qName) { score += 30; reasons.push("name exact +30"); }
  else if (qSquash && qSquash === pSquash) { score += 30; reasons.push("name squashed exact +30"); }
  else if (qName && (pName.includes(qName) || qName.includes(pName)
    || (qSquash.length >= 5 && (pSquash.includes(qSquash) || qSquash.includes(pSquash))))) {
    score += 24; reasons.push("name contained +24");
  }
  else {
    const qTokens = qName.split(" ").filter((t) => t.length > 2);
    const shared = qTokens.filter((t) => pName.split(" ").includes(t));
    if (shared.length) {
      const pts = Math.round(20 * shared.length / Math.max(1, qTokens.length));
      score += pts; reasons.push(`name tokens ${shared.join(",")} +${pts}`);
    }
  }
  const identityPack = straightSectorPack(`${query.brandName} ${query.domain ?? ""}`, "");
  const categoryPack = packFromPlacesCategory(place.category, place.name);
  if (categoryPack !== "generic" && (identityPack === "generic" || identityPack === categoryPack)) {
    score += 15; reasons.push(`category ${place.category} +15`);
  } else if (categoryPack !== "generic") reasons.push(`category sector ${categoryPack} conflicts +0`);
  const town = townFromPlace(place);
  if (query.country && place.country === query.country) { score += 5; reasons.push("country match +5"); }
  if (town) { score += 5; reasons.push(`town ${town} +5`); }
  else if (place.address) { score += 2; reasons.push("address +2"); }
  return { place, score: Math.min(100, score), reasons };
}
export const PLACES_ACCEPT_SCORE = 50;
/** Town/contact proposal threshold (Slice 3, Q&A audit Q6/Q19).
 *  Score parts: domain 40, phone 25, name ≤30, category 15,
 *  country/town ≤10. A 49–50 match (SkinLab 49, PIN 49, salon 50)
 *  is name+category+town from the listing's own self-description —
 *  one source, and score never validates town correctness (95/100
 *  Waterfront, wrong town). 80 requires two independent identity
 *  bindings (e.g. domain-exact 40 + strong name ≥24 + category/
 *  town, or phone 25 + name 30 + category 15 + country/town).
 *  Existing asserted town/contact fixtures score 80/88/95/100;
 *  gated fixtures score 49/50. Below 80, town/contact need
 *  corroboration (website locality/contact match, owner branch
 *  pick) or they become residual candidates only — never a
 *  Suggested geography/contact proposal, never confirmed.
 *  Sector/category/offer/audience Suggested proposals keep the
 *  50 accept gate: identity suggestion is owner-tap gated and a
 *  wrong sector is visible/correctable, a wrong town/contact
 *  silently enters posts. OLD PATH DISABLED 2026-12-23: accept
 *  50 proposed town+contact directly. */
export const PLACES_TOWN_CONTACT_SCORE = 80;
export interface PlacesCorroboration {
  /** Town evidenced on the brand website (address context). */
  websiteTown?: string;
  /** Contact literal evidenced on the website / already known. */
  websiteContact?: string;
  knownPhone?: string;
  /** Owner picked this branch: the pick itself corroborates. */
  ownerPicked?: boolean;
}
export interface PlacesConfidenceGate {
  townContactAllowed: boolean;
  reason: "high-score" | "corroborated" | "owner-picked" | "low-score" | "town-conflict";
  score: number; threshold: number;
  town?: string; websiteTown?: string;
  /** Residual candidates when gated: [websiteTown, placesTown]
   *  on conflict, [placesTown] on low score. */
  candidates: string[];
}
const townKey = (s = "") => norm(s).replace(/\bmalta\b/g, "").trim();
export function placesConfidenceGate(
  place: PlaceCandidate, score: number, corroboration: PlacesCorroboration = {},
): PlacesConfidenceGate {
  const town = townFromPlace(place);
  const websiteTown = corroboration.websiteTown?.trim() || undefined;
  const conflict = Boolean(town && websiteTown && townKey(town) !== townKey(websiteTown));
  const townCorroborated = Boolean(town && websiteTown && townKey(town) === townKey(websiteTown));
  const contactSources = [corroboration.websiteContact ?? "", corroboration.knownPhone ?? ""];
  const contactCorroborated = exactPhoneCorroborated(place.phone, contactSources)
    || exactHostCorroborated(place.website, contactSources);
  const base = { score, threshold: PLACES_TOWN_CONTACT_SCORE,
    ...(town ? { town } : {}), ...(websiteTown ? { websiteTown } : {}) };
  // Wrong-town conflict beats every score (95/100 wrong town):
  // town becomes residual candidates, contact is not proposed
  // from a listing whose locality contradicts the website.
  if (conflict) return { ...base, townContactAllowed: false, reason: "town-conflict",
    candidates: [websiteTown!, town!] };
  if (corroboration.ownerPicked) return { ...base, townContactAllowed: true,
    reason: "owner-picked", candidates: town ? [town] : [] };
  if (score >= PLACES_TOWN_CONTACT_SCORE) return { ...base, townContactAllowed: true,
    reason: "high-score", candidates: town ? [town] : [] };
  if (townCorroborated || contactCorroborated) return { ...base, townContactAllowed: true,
    reason: "corroborated", candidates: town ? [town] : [] };
  return { ...base, townContactAllowed: false, reason: "low-score",
    candidates: town ? [town] : [] };
}
/** Acceptance: score threshold OR strong typed binding — name
 *  exact/contained + category pack agrees + town/address present.
 *  Soul proof: 24+15+5=44 with no website/country hint on the
 *  listing still read no-match. Suggested + owner confirm gates. */
export function isAcceptedPlace(query: PlacesQuery, scored: ScoredPlace): boolean {
  if (scored.rejected) return false;
  if (scored.score >= PLACES_ACCEPT_SCORE) return true;
  const qName = norm(query.brandName), pName = norm(scored.place.name);
  const qSquash = qName.replace(/\s/g, ""), pSquash = pName.replace(/\s/g, "");
  const nameStrong = Boolean(qName && (pName === qName || pName.includes(qName) || qName.includes(pName)
    || (qSquash.length >= 5 && (pSquash.includes(qSquash) || qSquash.includes(pSquash)))));
  const identityPack = straightSectorPack(`${query.brandName} ${query.domain ?? ""}`, "");
  const categoryPack = packFromPlacesCategory(scored.place.category, scored.place.name);
  const categoryAgrees = categoryPack !== "generic"
    && (identityPack === "generic" || identityPack === categoryPack);
  return nameStrong && categoryAgrees && Boolean(townFromPlace(scored.place) || scored.place.address);
}

const PACK_LABEL: Record<string, string> = {
  clinics: "Clinics, dental & aesthetics", "hotels-experiences": "Hotels & experiences",
  hospitality: "Restaurants & cafés", "real-estate": "Real estate",
  "salons-spas": "Salons, spas & barbers", "fitness-coaching": "Fitness & wellness",
};
/** Suggested cited proposals for one accepted (or owner-picked)
 *  place. Every proposal is a typed fact (slot/item/value/
 *  provenance/confirmedBy=null); receipt leads with Powered by
 *  Google + match + town. Category also binds the contract
 *  offer/audience/sector-pack so a blocked brand is not generic
 *  while awaiting the owner taps. sourceIds stays [] — no fake
 *  knowledge-source provenance. Rating/hours are evidence in the
 *  receipt only, never copy claims. */
export function placesProposals(
  place: PlaceCandidate, score: number, mode: PlacesConfig["mode"],
  corroboration: PlacesCorroboration = {},
): PlacesProposal[] {
  const pack = packFromPlacesCategory(place.category, place.name);
  const gate = placesConfidenceGate(place, score, corroboration);
  // Gated town never rides geography/description/receipt town:
  // it is residual-candidate material only (townResidual /
  // branch-options), so reload cannot resurrect it as a tap
  // option framed as Suggested fact. Powered by Google stays.
  const town = gate.townContactAllowed ? townFromPlace(place) : undefined;
  // Country-only geography ("Malta") is not a town claim and the
  // country is query-evidenced; it may still propose Suggested
  // while the town itself stays residual. Town geography gates.
  const geography = gate.townContactAllowed
    ? geographyFromTown(town, place.country)
    : geographyFromTown(undefined, place.country);
  const attribution = placesAttribution(mode);
  /* Gated town redacted from the evidence receipt (QA A.4): the
     full address carried the gated town into every proposal's
     evidenceQuote at all scores, resurrecting it as a Suggested
     fact on reload. Town travels only as residual candidates
     (branch-options) until the gate allows it.
     OLD PATH DISABLED: address verbatim in the receipt. */
  const receiptAddress = gate.townContactAllowed ? place.address
    : `${place.country === "MT" ? "Malta" : place.country} (town gated — residual candidate only)`;
  const evidence = `Google Places listing ${place.placeId}: "${place.name}", ${place.category}, ${receiptAddress}`
    + `${place.rating ? `; rating evidence ${place.rating} (${place.ratingCount ?? 0} reviews, receipt only)` : ""}`
    + `${place.hours?.length ? `; hours evidence ${place.hours[0]}` : ""}`
    + `${place.photoCount ? `; ${place.photoCount} Google photos exist (not copied; owner/sample media used)` : ""}.`;
  const mk = (section: BrandBrainSection, fieldKey: string, slot: TypedFact["slot"], item: string, value: string): PlacesProposal => {
    const typedFact: TypedFact = {
      slot, item, value,
      provenance: {
        source: "google-places", evidence, attribution, matchScore: score,
        placeId: place.placeId, ...(town ? { town } : {}),
      },
      confirmedBy: null, state: "Suggested",
    };
    return {
      section, fieldKey, value, sourceIds: [], evidence: "inferred",
      evidenceQuote: typedFactReceipt(typedFact), confidence: "medium", typedFact,
    };
  };
  const categoryOffer = GOOGLE_CATEGORY_OFFER[place.category]
    ?? primaryOfferCluster(pack, `${place.category}\n${place.name}`, place.name)?.label;
  return [
    ...(pack !== "generic" ? [
      mk("identity", "identity.sector", "sector", place.name, PACK_LABEL[pack]!),
      mk("identity", "identity.sector-pack-id", "sector", place.name, pack),
    ] : []),
    mk("identity", "identity.category", "category", place.name, place.category),
    ...(geography ? [mk("identity", "identity.geography", "location", place.name, geography)] : []),
    ...(categoryOffer ? [mk("identity", "identity.products-services", "heroOffer", categoryOffer, categoryOffer)] : []),
    ...(pack !== "generic" && AUDIENCE_BY_PACK[pack]
      ? [mk("audience", "audience.primary", "audience", place.name, AUDIENCE_BY_PACK[pack]!)] : []),
    // Enterprise contact = phone and/or website as ONE Suggested
    // typed fact (owner tap confirms; never auto-confirmed) —
    // only past the confidence gate (Slice 3): a 49/50 match or
    // wrong-town listing proposes no contact; contact residual
    // asks typed instead. OLD PATH DISABLED (fresh 9133129):
    // phone only — a website-only Enterprise result surfaced no
    // contact at all, and the national-format phone was then
    // dropped by guardrail G8.
    // Loop24 Slice E: Places contact parts are public by
    // provenance only when clean — a malformed/placeholder
    // phone or website part is dropped, never Suggested.
    ...(() => {
      const parts = [place.phone, place.website]
        .filter(Boolean)
        .filter((part) => classifyPublicContact(
          part!, "google-places").ok);
      return gate.townContactAllowed && parts.length
        ? [mk("identity", "identity.contact", "ctaContact",
            place.name, parts.join(" · "))]
        : [];
    })(),
    mk("identity", "identity.description", "description", place.name,
      `${place.name} — ${place.category}${town ? ` in ${town}` : ""}`),
  ];
}

/** Golden mock catalog (labelled fixtures, NOT live GBP data):
 *  blocked proof brands + a UK same-name trap. Locality-level
 *  addresses only; no invented street/phone facts. */
export const MOCK_PLACES_CATALOG: PlaceCandidate[] = [
  { placeId: "mock-prodent-san-gwann", name: "ProDent Care", category: "Dental clinic", address: "San Gwann, Malta", locality: "San Gwann", country: "MT", website: "https://www.prodentcare.com.mt" },
  { placeId: "mock-prodent-siggiewi", name: "ProDent Care", category: "Dental clinic", address: "Siggiewi, Malta", locality: "Siggiewi", country: "MT", website: "https://www.prodentcare.com.mt" },
  { placeId: "mock-ta-frenc", name: "Ta' Frenc", category: "Restaurant", address: "Xaghra, Gozo, Malta", locality: "Xaghra", country: "MT", website: "https://www.tafrenc.mt" },
  { placeId: "mock-d-square", name: "D-Square Real Estate Malta", category: "Real estate agency", address: "Malta", locality: undefined, country: "MT", website: "https://www.dsquare.com.mt" },
  { placeId: "mock-hair-haven", name: "Hair Haven", category: "Hair salon", address: "Malta", locality: undefined, country: "MT", website: "https://hairhaven.mt" },
  { placeId: "mock-hair-haven-uk", name: "Hair Haven", category: "Hair salon", address: "London, United Kingdom", locality: "London", country: "GB", website: "https://hairhaven.example.co.uk" },
  { placeId: "mock-ursulino", name: "Ursulino Valletta", category: "Restaurant", address: "Valletta, Malta", locality: "Valletta", country: "MT", website: "https://www.ursulinovalletta.com" },
];
export class MockPlacesProvider implements PlacesProvider {
  readonly mode = "mock-shadow" as const;
  calls = 0; contactCalls = 0;
  constructor(private readonly catalog: PlaceCandidate[] = MOCK_PLACES_CATALOG) {}
  async search(query: PlacesQuery): Promise<PlaceCandidate[]> {
    this.calls += 1; // fixture lookup only — no network, no spend
    const qTokens = new Set(norm(`${query.brandName} ${query.domain ?? ""}`).split(" ").filter((t) => t.length > 2));
    // Pass 1 Pro only: strip Enterprise contact fields so tests
    // prove identification does not depend on them. Domain match
    // uses catalog truth internally (query domain is owner input).
    return this.catalog.filter((p) => {
      if (query.domain && hostOf(p.website) === query.domain) return true;
      return norm(p.name).split(" ").some((t) => qTokens.has(t));
    }).map(({ website, phone, hours, rating, ratingCount, photoCount, ...pro }) => pro);
  }
  async contact(placeId: string): Promise<Partial<PlaceCandidate> | undefined> {
    this.contactCalls += 1;
    const hit = this.catalog.find((p) => p.placeId === placeId);
    return hit ? { website: hit.website, phone: hit.phone, hours: hit.hours,
      rating: hit.rating, ratingCount: hit.ratingCount } : undefined;
  }
}
/** Live Places API (New) text search. Constructed ONLY when enabled
 *  + GOOGLE_PLACES_API_KEY present; fetch is injectable for tests.
 *  Never exercised in mock/shadow or without the kill switch on. */
export class GooglePlacesProvider implements PlacesProvider {
  readonly mode = "live" as const;
  constructor(private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch) {}
  async search(query: PlacesQuery): Promise<PlaceCandidate[]> {
    const res = await this.fetchFn("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "content-type": "application/json", "x-goog-api-key": this.apiKey,
        // Pass 1 Text Search Pro SKU only. OLD PATH DISABLED
        // 2026-12-22: Enterprise fields (website/phone/hours/
        // rating/photos) on every search burned the 1000/month
        // Enterprise free tier on identification alone.
        "x-goog-fieldmask": "places.id,places.displayName,places.primaryTypeDisplayName,places.formattedAddress,places.addressComponents",
      },
      body: JSON.stringify({ textQuery: query.text, pageSize: 5,
        ...(query.country ? { regionCode: query.country } : {}) }),
    });
    if (!res.ok) throw new Error(`Google Places lookup failed (${res.status})`);
    const data = await res.json() as { places?: Array<Record<string, any>> };
    return (data.places ?? []).map((p) => {
      const comp = (type: string) => {
        const hit = (p.addressComponents ?? [])
          .find((c: any) => (c.types ?? []).includes(type));
        // Country stays ISO shortText (MT); town uses longText.
        return (type === "country" ? hit?.shortText : hit?.longText ?? hit?.shortText) as string | undefined;
      };
      // Malta towns often arrive as postal_town / sublocality /
      // administrative areas, not locality (be.HOTEL: town collapsed
      // to "Malta"). OLD PATH DISABLED: comp("locality") only.
      const address = String(p.formattedAddress ?? "");
      const locality = comp("locality") ?? comp("postal_town")
        ?? comp("sublocality_level_1") ?? comp("sublocality")
        ?? comp("administrative_area_level_3") ?? comp("administrative_area_level_2")
        ?? extractTown(address);
      return {
        placeId: String(p.id ?? ""), name: String(p.displayName?.text ?? ""),
        category: String(p.primaryTypeDisplayName?.text ?? "Local business"),
        address, locality,
        country: comp("country") ?? "",
      };
    }).filter((p) => p.placeId && p.name);
  }
  /** Pass 2 Place Details Enterprise SKU, one cached placeId. */
  async contact(placeId: string): Promise<Partial<PlaceCandidate> | undefined> {
    const res = await this.fetchFn(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
        headers: { "x-goog-api-key": this.apiKey,
          "x-goog-fieldmask": "websiteUri,nationalPhoneNumber,regularOpeningHours.weekdayDescriptions,rating,userRatingCount" },
      });
    if (!res.ok) throw new Error(`Google Places contact lookup failed (${res.status})`);
    const p = await res.json() as Record<string, any>;
    return { website: p.websiteUri, phone: p.nationalPhoneNumber,
      hours: p.regularOpeningHours?.weekdayDescriptions, rating: p.rating,
      ratingCount: p.userRatingCount };
  }
}

export class PlacesFallbackService {
  private readonly cache = new Map<string, { at: number; result: PlacesFallbackResult }>();
  /** placeId -> Enterprise contact fields, fetched at most once. */
  private readonly contactCache = new Map<string, Partial<PlaceCandidate>>();
  /** In-flight dedupe: concurrent/retry lookups share one call. */
  private readonly inflight = new Map<string, Promise<PlacesFallbackResult>>();
  private day = ""; private spentToday = 0;
  private usageTotals = { proCalls: 0, enterpriseCalls: 0, cacheHits: 0 };
  /** Enterprise counter: injected persistent (DB) in live mode;
   *  in-memory default only for mock/shadow + disabled (no spend).
   *  Live without an injected counter => undefined => Enterprise
   *  fails closed (counter-unavailable), Pro/manual continues. */
  private readonly enterpriseCounter?: PlacesEnterpriseCounter;
  constructor(private readonly config: PlacesConfig,
    private readonly provider?: PlacesProvider,
    private readonly now: () => number = Date.now,
    enterpriseCounter?: PlacesEnterpriseCounter) {
    this.enterpriseCounter = enterpriseCounter
      ?? (config.mode === "live" ? undefined : new InMemoryPlacesEnterpriseCounter());
  }
  get mode() { return this.config.mode; }
  private receipt(date: string, counts: { monthCalls: number; dayCalls: number } | null,
    reason: string): PlacesUsageReceipt {
    return {
      month: date.slice(0, 7), date,
      enterpriseMonthCalls: counts?.monthCalls ?? null,
      enterpriseDayCalls: counts?.dayCalls ?? null,
      enterpriseMonthlyCap: this.config.enterpriseMonthlyCap,
      enterpriseDailyCap: this.config.enterpriseDailyCap,
      enterpriseMonthRemaining: counts
        ? Math.max(0, this.config.enterpriseMonthlyCap - counts.monthCalls) : null,
      enterpriseDayRemaining: counts && this.config.enterpriseDailyCap != null
        ? Math.max(0, this.config.enterpriseDailyCap - counts.dayCalls) : null,
      reason,
      counter: counts ? (this.enterpriseCounter?.kind ?? "unavailable") : "unavailable",
    };
  }
  /** Best-effort counts for the receipt; null when unreadable. */
  private async snapshot(date: string) {
    if (!this.enterpriseCounter) return null;
    try {
      return await this.enterpriseCounter.snapshot({ date, month: date.slice(0, 7) });
    } catch { return null; }
  }
  /** Cumulative usage counter (per process/day; Enterprise month/
   *  day counts in each result receipt come from the shared
   *  counter, not this process). */
  usage(): PlacesUsage {
    const date = this.day || new Date(this.now()).toISOString().slice(0, 10);
    return { date, proCalls: this.usageTotals.proCalls,
      enterpriseCalls: this.usageTotals.enterpriseCalls,
      cacheHits: this.usageTotals.cacheHits,
      totalCalls: this.usageTotals.proCalls + this.usageTotals.enterpriseCalls,
      receipt: this.receipt(date, null, "process-totals") };
  }
  private rollDay() {
    const today = new Date(this.now()).toISOString().slice(0, 10); // UTC day/month keys
    if (today !== this.day) { this.day = today; this.spentToday = 0;
      this.usageTotals = { proCalls: 0, enterpriseCalls: 0, cacheHits: 0 }; }
    return today;
  }

  async lookup(input: { brandName: string; websiteUrl?: string; country?: string; phone?: string;
    /** Contact (phone/website/hours) is a required contract slot. */
    needContact?: boolean; knownPhone?: string;
    /** Website-evidenced town/contact for the confidence gate. */
    websiteTown?: string; websiteContact?: string }): Promise<PlacesFallbackResult> {
    const query = buildPlacesQuery(input.brandName, input.websiteUrl ?? "", input.country, input.phone);
    const key = `${norm(query.text)}|${input.needContact ? "contact" : "identify"}`
      + `|${norm(input.websiteTown ?? "")}|${digits(input.knownPhone ?? input.phone ?? "")}`;
    const pending = this.inflight.get(key);
    if (pending) return pending; // no duplicate provider call on retry
    const run = this.lookupOnce(query, input, key);
    this.inflight.set(key, run);
    try { return await run; } finally { this.inflight.delete(key); }
  }

  private async lookupOnce(query: PlacesQuery,
    input: { brandName?: string; websiteUrl?: string; country?: string; phone?: string;
      needContact?: boolean; knownPhone?: string;
      websiteTown?: string; websiteContact?: string }, key: string): Promise<PlacesFallbackResult> {
    const today = this.rollDay();
    const usage: PlacesUsage = { date: today, proCalls: 0, enterpriseCalls: 0, cacheHits: 0, totalCalls: 0,
      receipt: this.receipt(today, null, "pending") };
    const base = { mode: this.config.mode, query: query.text, attribution: placesAttribution(this.config.mode),
      candidates: [] as ScoredPlace[], branchOptions: [] as PlacesFallbackResult["branchOptions"],
      proposals: [] as PlacesProposal[], typedFacts: [] as TypedFact[],
      autoConfirmed: [] as [], manualContinues: true as const, cacheHit: false, usage };
    if (!this.config.enabled || !this.provider) {
      // No lookup happened: counts stay null so the persisted
      // receipt value keeps its pre-counter shape when disabled.
      usage.receipt = this.receipt(today, null, "disabled");
      return { ...base, status: "disabled" };
    }
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < this.config.cacheTtlMs) {
      this.usageTotals.cacheHits += 1;
      return { ...hit.result, cacheHit: true,
        usage: { date: today, proCalls: 0, enterpriseCalls: 0, cacheHits: 1, totalCalls: 0,
          receipt: this.receipt(today, await this.snapshot(today), "cache-hit") } };
    }
    if (this.spentToday >= this.config.dailyCap) {
      usage.enterpriseReason = "cap-exceeded";
      usage.receipt = this.receipt(today, await this.snapshot(today), "cap-exceeded");
      return { ...base, status: "cap-exceeded" };
    }
    /* Pass 1: Text Search Pro identify, query variants in order
       (cleaned name -> domain-derived -> sector token) until an
       accepted set; each variant one Pro call (no daily cap),
       Enterprise below still at most once (900/month hard cap, no daily cap).
       OLD PATH DISABLED 2026-12-22: single raw-name query, no-match
       ended the lookup with town silently missing. */
    const variants = placesQueryVariants(input.brandName ?? query.brandName,
      input.websiteUrl ?? "", input.country, input.phone);
    let candidates: ScoredPlace[] = [];
    let accepted: ScoredPlace[] = [];
    for (const variant of variants) {
      if (this.spentToday >= this.config.dailyCap) break;
      this.spentToday += 1; usage.proCalls += 1; this.usageTotals.proCalls += 1;
      let found: PlaceCandidate[] = [];
      try { found = await this.provider.search(variant); } catch { found = []; }
      const scored = found.map((p) => scorePlace(query, p)).sort((a, b) => b.score - a.score);
      if (scored.length && (!candidates.length || (scored[0]?.score ?? 0) > (candidates[0]?.score ?? 0))) {
        candidates = scored;
      }
      accepted = candidates.filter((c) => isAcceptedPlace(query, c));
      if (accepted.length) break;
    }
    const branchPick = accepted.length > 1 && accepted[0]!.score - accepted[1]!.score < 15;
    // Pass 2 Enterprise ONLY when: identify failed but a candidate
    // exists to verify (website/phone rescore), or identified and
    // contact is needed + missing. Branch-pick waits for owner.
    const contactTarget = branchPick ? undefined
      : accepted.length === 1
        ? (input.needContact && !input.knownPhone && !accepted[0]!.place.phone ? accepted[0] : undefined)
        : candidates.find((c) => !c.rejected);
    usage.enterpriseReason = branchPick ? "branch-pick-awaiting-owner"
      : !candidates.length ? "no-candidate"
      : contactTarget ? (accepted.length === 1 ? "contact-missing" : "identify-verify")
      : "not-needed";
    if (contactTarget && this.provider.contact) {
      const cachedContact = this.contactCache.get(contactTarget.place.placeId);
      if (cachedContact) {
        Object.assign(contactTarget.place, cachedContact);
        usage.receipt = this.receipt(today, await this.snapshot(today), "contact-cache-hit");
      } else if (this.spentToday >= this.config.dailyCap) {
        // Overall daily cap: no Enterprise call, Pro result returns.
        usage.enterpriseReason = "cap-exceeded";
        usage.receipt = this.receipt(today, await this.snapshot(today), "cap-exceeded");
      } else {
        // Reserve against the shared persistent counter BEFORE the
        // Enterprise call. Cap hit / counter down / live without a
        // counter => no Enterprise call; Pro result + manual
        // continue unchanged (manualContinues, proposals below).
        let reservation: Awaited<ReturnType<PlacesEnterpriseCounter["reserve"]>> | undefined;
        try {
          reservation = await this.enterpriseCounter?.reserve({
            date: today, month: today.slice(0, 7),
            dailyCap: this.config.enterpriseDailyCap,
            monthlyCap: this.config.enterpriseMonthlyCap,
          });
        } catch { reservation = undefined; }
        if (!reservation) {
          usage.enterpriseReason = "counter-unavailable";
          usage.receipt = this.receipt(today, null, "counter-unavailable");
        } else if (!reservation.allowed) {
          usage.enterpriseReason = reservation.reason ?? "cap-exceeded";
          usage.receipt = this.receipt(today, reservation, usage.enterpriseReason);
        } else {
          this.spentToday += 1;
          usage.enterpriseCalls += 1; this.usageTotals.enterpriseCalls += 1;
          usage.receipt = this.receipt(today, reservation, usage.enterpriseReason ?? "contact-missing");
          try {
            const contact = await this.provider.contact(contactTarget.place.placeId);
            if (contact) {
              this.contactCache.set(contactTarget.place.placeId, contact);
              Object.assign(contactTarget.place, contact);
            }
          } catch {
            usage.enterpriseReason = "error"; /* reservation stands, no retry duplicate */
            usage.receipt = { ...usage.receipt, reason: "error" };
          }
        }
      }
      candidates = candidates.map((c) => scorePlace(query, c.place)).sort((a, b) => b.score - a.score);
      accepted = candidates.filter((c) => isAcceptedPlace(query, c));
    } else {
      // No Enterprise needed/possible: receipt still reports the
      // shared counts (null + counter-unavailable if unreadable;
      // Pro result is unaffected either way).
      const counts = await this.snapshot(today);
      usage.receipt = this.receipt(today, counts,
        counts ? (usage.enterpriseReason ?? "not-needed") : "counter-unavailable");
    }
    usage.totalCalls = usage.proCalls + usage.enterpriseCalls;
    let result: PlacesFallbackResult;
    if (!accepted.length) result = { ...base, status: "no-match", candidates, usage };
    else if (accepted.length > 1 && accepted[0]!.score - accepted[1]!.score < 15) {
      result = { ...base, status: "branch-pick", candidates, usage,
        matchScore: accepted[0]!.score, placeId: accepted[0]!.place.placeId,
        branchOptions: accepted.map((c) => ({ placeId: c.place.placeId, name: c.place.name,
          address: c.place.address, locality: c.place.locality, town: townFromPlace(c.place),
          country: c.place.country, category: c.place.category, score: c.score })) };
    } else {
      const top = accepted[0]!;
      const corroboration: PlacesCorroboration = {
        ...(input.websiteTown ? { websiteTown: input.websiteTown } : {}),
        ...(input.websiteContact ? { websiteContact: input.websiteContact } : {}),
        ...(input.knownPhone ?? input.phone
          ? { knownPhone: input.knownPhone ?? input.phone } : {}),
      };
      const gate = placesConfidenceGate(top.place, top.score, corroboration);
      const proposals = placesProposals(top.place, top.score, this.config.mode, corroboration);
      result = { ...base, status: "suggested", candidates, proposals, usage,
        typedFacts: proposals.map((x) => x.typedFact),
        matchScore: top.score,
        // Gated town is NOT result.town (bootstrap persists that
        // into the receipt + town tap option); it travels as
        // residual candidates with attribution instead.
        ...(gate.townContactAllowed && gate.town ? { town: gate.town } : {}),
        confidenceGate: gate,
        ...(!gate.townContactAllowed && gate.candidates.length
          ? { townResidual: { candidates: gate.candidates, reason: gate.reason,
              attribution: placesAttribution(this.config.mode) } } : {}),
        placeId: top.place.placeId,
        placeName: top.place.name };
    }
    if (this.config.cacheTtlMs > 0) this.cache.set(key, { at: this.now(), result });
    return result;
  }
  /** Owner branch pick -> Suggested cited proposals for that branch.
   *  Contact fields only if already cached for that placeId (no
   *  surprise Enterprise call on pick; contact asked/confirmed). */
  proposalsForPick(result: PlacesFallbackResult, placeId: string): PlacesProposal[] {
    const hit = result.candidates.find((c) => c.place.placeId === placeId && !c.rejected);
    if (!hit) return [];
    const contact = this.contactCache.get(placeId);
    // Owner branch pick corroborates town/contact for that branch.
    return placesProposals(contact ? { ...hit.place, ...contact } : hit.place,
      hit.score, this.config.mode, { ownerPicked: true });
  }
}
/** Env factory: disabled by default; mock/shadow without a key;
 *  live only enabled+key. This is the only construction site. */
export function placesFallbackFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: typeof fetch,
  enterpriseCounter?: PlacesEnterpriseCounter,
): PlacesFallbackService {
  const config = resolvePlacesConfig(env);
  const provider = config.mode === "live"
    ? new GooglePlacesProvider(env.GOOGLE_PLACES_API_KEY!, fetchFn)
    : config.mode === "mock-shadow" ? new MockPlacesProvider() : undefined;
  // Live callers must inject the persistent DB counter (apps/api);
  // without it Enterprise fails closed, Pro/manual still works.
  return new PlacesFallbackService(config, provider, Date.now, enterpriseCounter);
}
export { DAY_MS as PLACES_DAY_MS };
