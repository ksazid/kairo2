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
 */
import { straightSectorPack } from "./straight-path";

export interface PlaceCandidate {
  placeId: string; name: string; category: string;
  address: string; locality?: string; country: string; // ISO 3166-1 alpha-2
  website?: string; phone?: string;
  hours?: string[]; rating?: number; ratingCount?: number; photoCount?: number;
}
export interface PlacesQuery { text: string; brandName: string; domain?: string; country?: string; phone?: string }
export interface ScoredPlace { place: PlaceCandidate; score: number; reasons: string[]; rejected?: string }
export interface PlacesProposal {
  section: string; fieldKey: string; value: string; sourceIds: string[];
  evidence: "inferred"; evidenceQuote: string; confidence: "medium";
}
export type PlacesFallbackStatus = "disabled" | "no-match" | "branch-pick" | "suggested" | "cap-exceeded";
export interface PlacesFallbackResult {
  status: PlacesFallbackStatus;
  mode: "disabled" | "mock-shadow" | "live";
  query: string;
  attribution: string;
  candidates: ScoredPlace[];
  /** Owner-pick options when status==="branch-pick". */
  branchOptions: Array<{ placeId: string; name: string; address: string; locality?: string; category: string; score: number }>;
  proposals: PlacesProposal[];
  autoConfirmed: [];
  manualContinues: true;
  cacheHit: boolean;
}
export interface PlacesProvider {
  readonly mode: "mock-shadow" | "live";
  search(query: PlacesQuery): Promise<PlaceCandidate[]>;
}
export interface PlacesConfig {
  enabled: boolean; mode: "disabled" | "mock-shadow" | "live";
  cacheTtlMs: number; dailyCap: number;
}
const DAY_MS = 86_400_000;
export function resolvePlacesConfig(env: Record<string, string | undefined>): PlacesConfig {
  const enabled = env.PLACES_FALLBACK_ENABLED === "true";
  const ttlHours = Number(env.PLACES_FALLBACK_CACHE_TTL_HOURS ?? 24);
  const cap = Number(env.PLACES_FALLBACK_DAILY_CAP ?? 50);
  return {
    enabled,
    // No key => mock/shadow only. A key alone never enables: the
    // kill switch (PLACES_FALLBACK_ENABLED) must also be true.
    mode: !enabled ? "disabled" : env.GOOGLE_PLACES_API_KEY ? "live" : "mock-shadow",
    cacheTtlMs: Math.min(Math.max(Number.isFinite(ttlHours) ? ttlHours : 24, 0), 24 * 30) * 3_600_000,
    dailyCap: Math.max(Number.isFinite(cap) ? Math.floor(cap) : 50, 0),
  };
}
export const placesAttribution = (mode: PlacesConfig["mode"]) =>
  mode === "live" ? "Source: Google Places — owner must confirm before use."
    : "Source: Google Places mock/shadow fixture (not live data) — owner must confirm before use.";

/** Country hint from ccTLD only (never a Malta default): .mt/.com.mt
 *  => MT, .co.uk => GB; generic TLDs stay unknown. */
export function countryFromDomain(domain = ""): string | undefined {
  const host = domain.toLowerCase().replace(/^www\./, "");
  if (/\.(?:com\.|org\.|net\.)?mt$/.test(host)) return "MT";
  if (/\.co\.uk$|\.uk$/.test(host)) return "GB";
  const cc = host.match(/\.([a-z]{2})$/)?.[1];
  return cc && !["com", "net", "org"].includes(cc) ? cc.toUpperCase() : undefined;
}
export function buildPlacesQuery(brandName: string, websiteUrl = "", country?: string, phone?: string): PlacesQuery {
  let domain: string | undefined;
  try { domain = new URL(websiteUrl).hostname.replace(/^www\./, ""); } catch { /* name only */ }
  const cc = country ?? (domain ? countryFromDomain(domain) : undefined);
  return {
    text: [brandName, domain, cc === "MT" ? "Malta" : cc].filter(Boolean).join(" "),
    brandName, ...(domain ? { domain } : {}), ...(cc ? { country: cc } : {}),
    ...(phone ? { phone } : {}),
  };
}

const norm = (s = "") => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();
const digits = (s = "") => s.replace(/\D/g, "").replace(/^00/, "");
const hostOf = (url = "") => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

/** Match score /100: domain 40, phone 25, name 20, category 10,
 *  address/country 5. Hard reject: country mismatch when the query
 *  country is known (UK same-name must never fill a Malta brand),
 *  or a different registrable domain with no phone/name rescue. */
export function scorePlace(query: PlacesQuery, place: PlaceCandidate): ScoredPlace {
  const reasons: string[] = [];
  if (query.country && place.country && query.country !== place.country)
    return { place, score: 0, reasons, rejected: `country ${place.country} != ${query.country}` };
  let score = 0;
  const placeHost = hostOf(place.website);
  if (query.domain && placeHost && query.domain === placeHost) { score += 40; reasons.push("domain exact +40"); }
  else if (query.domain && placeHost) reasons.push("domain differs +0");
  if (query.phone && place.phone && digits(query.phone) === digits(place.phone)) { score += 25; reasons.push("phone exact +25"); }
  const qName = norm(query.brandName), pName = norm(place.name);
  if (qName && pName === qName) { score += 20; reasons.push("name exact +20"); }
  else if (qName && (pName.includes(qName) || qName.includes(pName))) { score += 14; reasons.push("name contained +14"); }
  else {
    const shared = qName.split(" ").filter((t) => t.length > 2 && pName.split(" ").includes(t));
    if (shared.length) { score += Math.min(10, shared.length * 5); reasons.push(`name tokens ${shared.join(",")} +${Math.min(10, shared.length * 5)}`); }
  }
  const identityPack = straightSectorPack(`${query.brandName} ${query.domain ?? ""}`, "");
  const categoryPack = straightSectorPack(`${place.category} ${place.name}`, "");
  if (categoryPack !== "generic" && (identityPack === "generic" || identityPack === categoryPack)) {
    score += 10; reasons.push(`category ${place.category} +10`);
  } else if (categoryPack !== "generic") reasons.push(`category sector ${categoryPack} conflicts +0`);
  if (place.address && place.locality) { score += 5; reasons.push("address+locality +5"); }
  else if (place.address) { score += 3; reasons.push("address +3"); }
  return { place, score, reasons };
}
export const PLACES_ACCEPT_SCORE = 50;

const PACK_LABEL: Record<string, string> = {
  clinics: "Clinics, dental & aesthetics", "hotels-experiences": "Hotels & experiences",
  hospitality: "Restaurants & cafés", "real-estate": "Real estate",
  "salons-spas": "Salons, spas & barbers", "fitness-coaching": "Fitness & wellness",
};
/** Suggested cited proposals for one accepted (or owner-picked)
 *  place. Citation carries placeId, match score and attribution;
 *  sourceIds stays [] — no fake knowledge-source provenance. */
export function placesProposals(place: PlaceCandidate, score: number, mode: PlacesConfig["mode"]): PlacesProposal[] {
  const quote = `Google Places ${mode === "live" ? "" : "mock/shadow "}listing ${place.placeId}: "${place.name}", ${place.category}, ${place.address} (match ${score}/100). ${placesAttribution(mode)}`;
  const mk = (section: string, fieldKey: string, value: string): PlacesProposal =>
    ({ section, fieldKey, value, sourceIds: [], evidence: "inferred", evidenceQuote: quote.slice(0, 320), confidence: "medium" });
  const pack = straightSectorPack(`${place.category} ${place.name}`, "");
  const geography = [place.locality, place.country === "MT" ? "Malta" : place.country].filter(Boolean).join(", ");
  return [
    ...(pack !== "generic" ? [mk("identity", "identity.sector", PACK_LABEL[pack]!)] : []),
    mk("identity", "identity.category", place.category),
    ...(geography ? [mk("identity", "identity.geography", geography)] : []),
    mk("identity", "identity.description", `${place.name} — ${place.category}${place.locality ? ` in ${place.locality}` : ""}`),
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
  calls = 0;
  constructor(private readonly catalog: PlaceCandidate[] = MOCK_PLACES_CATALOG) {}
  async search(query: PlacesQuery): Promise<PlaceCandidate[]> {
    this.calls += 1; // fixture lookup only — no network, no spend
    const qTokens = new Set(norm(`${query.brandName} ${query.domain ?? ""}`).split(" ").filter((t) => t.length > 2));
    return this.catalog.filter((p) => {
      if (query.domain && hostOf(p.website) === query.domain) return true;
      return norm(p.name).split(" ").some((t) => qTokens.has(t));
    });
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
        "x-goog-fieldmask": "places.id,places.displayName,places.primaryTypeDisplayName,places.formattedAddress,places.addressComponents,places.websiteUri,places.nationalPhoneNumber,places.regularOpeningHours.weekdayDescriptions,places.rating,places.userRatingCount,places.photos",
      },
      body: JSON.stringify({ textQuery: query.text, pageSize: 5,
        ...(query.country ? { regionCode: query.country } : {}) }),
    });
    if (!res.ok) throw new Error(`Google Places lookup failed (${res.status})`);
    const data = await res.json() as { places?: Array<Record<string, any>> };
    return (data.places ?? []).map((p) => {
      const comp = (type: string) => (p.addressComponents ?? [])
        .find((c: any) => (c.types ?? []).includes(type))?.shortText as string | undefined;
      return {
        placeId: String(p.id ?? ""), name: String(p.displayName?.text ?? ""),
        category: String(p.primaryTypeDisplayName?.text ?? "Local business"),
        address: String(p.formattedAddress ?? ""), locality: comp("locality"),
        country: comp("country") ?? "", website: p.websiteUri, phone: p.nationalPhoneNumber,
        hours: p.regularOpeningHours?.weekdayDescriptions, rating: p.rating,
        ratingCount: p.userRatingCount, photoCount: Array.isArray(p.photos) ? p.photos.length : undefined,
      };
    }).filter((p) => p.placeId && p.name);
  }
}

export class PlacesFallbackService {
  private readonly cache = new Map<string, { at: number; result: PlacesFallbackResult }>();
  private day = ""; private spentToday = 0;
  constructor(private readonly config: PlacesConfig,
    private readonly provider?: PlacesProvider,
    private readonly now: () => number = Date.now) {}
  get mode() { return this.config.mode; }

  async lookup(input: { brandName: string; websiteUrl?: string; country?: string; phone?: string }): Promise<PlacesFallbackResult> {
    const query = buildPlacesQuery(input.brandName, input.websiteUrl ?? "", input.country, input.phone);
    const base = { mode: this.config.mode, query: query.text, attribution: placesAttribution(this.config.mode),
      candidates: [] as ScoredPlace[], branchOptions: [] as PlacesFallbackResult["branchOptions"],
      proposals: [] as PlacesProposal[], autoConfirmed: [] as [], manualContinues: true as const, cacheHit: false };
    if (!this.config.enabled || !this.provider) return { ...base, status: "disabled" };
    const key = norm(query.text);
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < this.config.cacheTtlMs)
      return { ...hit.result, cacheHit: true };
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) { this.day = today; this.spentToday = 0; }
    if (this.spentToday >= this.config.dailyCap) return { ...base, status: "cap-exceeded" };
    this.spentToday += 1; // one provider call = one cost unit, capped pre-call
    let found: PlaceCandidate[] = [];
    try { found = await this.provider.search(query); } catch { found = []; }
    const candidates = found.map((p) => scorePlace(query, p))
      .sort((a, b) => b.score - a.score);
    const accepted = candidates.filter((c) => !c.rejected && c.score >= PLACES_ACCEPT_SCORE);
    let result: PlacesFallbackResult;
    if (!accepted.length) result = { ...base, status: "no-match", candidates };
    else if (accepted.length > 1 && accepted[0]!.score - accepted[1]!.score < 15) {
      // Branches of one brand (ProDent San Gwann/Siggiewi): owner
      // picks; nothing is suggested for a branch not yet chosen.
      result = { ...base, status: "branch-pick", candidates,
        branchOptions: accepted.map((c) => ({ placeId: c.place.placeId, name: c.place.name,
          address: c.place.address, locality: c.place.locality, category: c.place.category, score: c.score })) };
    } else {
      const top = accepted[0]!;
      result = { ...base, status: "suggested", candidates,
        proposals: placesProposals(top.place, top.score, this.config.mode) };
    }
    if (this.config.cacheTtlMs > 0) this.cache.set(key, { at: this.now(), result });
    return result;
  }
  /** Owner branch pick -> Suggested cited proposals for that branch. */
  proposalsForPick(result: PlacesFallbackResult, placeId: string): PlacesProposal[] {
    const hit = result.candidates.find((c) => c.place.placeId === placeId && !c.rejected);
    return hit ? placesProposals(hit.place, hit.score, this.config.mode) : [];
  }
}
/** Env factory: disabled by default; mock/shadow without a key;
 *  live only enabled+key. This is the only construction site. */
export function placesFallbackFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: typeof fetch,
): PlacesFallbackService {
  const config = resolvePlacesConfig(env);
  const provider = config.mode === "live"
    ? new GooglePlacesProvider(env.GOOGLE_PLACES_API_KEY!, fetchFn)
    : config.mode === "mock-shadow" ? new MockPlacesProvider() : undefined;
  return new PlacesFallbackService(config, provider);
}
export { DAY_MS as PLACES_DAY_MS };
