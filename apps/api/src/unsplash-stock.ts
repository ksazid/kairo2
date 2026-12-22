import { straightMediaAllowed } from "@kairo/domain/straight-path";
/**
 * Phase 1 image supply: Unsplash (free Demo app, 50 req/hour; Pexels
 * key issuance paused 2026-12-19). Env: KAIRO_UNSPLASH_ACCESS_KEY.
 * Missing key = adapter disabled, honest fallback — never a silent fake.
 * Unsplash API guidelines honoured:
 * - Auth: Authorization: Client-ID <access key> (server-side only).
 * - Hotlink: image URL is the original Unsplash CDN URL returned by
 *   the API, stored verbatim; photos are never re-hosted/copied.
 * - Attribution: photographer + Unsplash, with utm referral params,
 *   carried on every asset for caption/panel display.
 * - Download tracking: GET links.download_location when a photo is
 *   actually used (trackUnsplashDownload), not on search.
 * Stock imagery can never imply a patient, result, premises or staff
 * of the brand: assets are labelled "Sample imagery" until an owner
 * photo replaces them, and before/after-style assets are rejected.
 */
import { SECTOR_STOCK_QUERIES, type DemoSector } from "./pexels-stock";
export type { DemoSector };
export { SECTOR_STOCK_QUERIES };

export interface UnsplashStockAsset {
  provider: "unsplash"; providerId: string;
  /** Hotlinked original Unsplash CDN URL, verbatim from API. */
  url: string; pageUrl: string;
  photographer: string; photographerUrl: string;
  attribution: string; attributionUrl: string;
  downloadLocation: string;
  alt: string; width: number; height: number;
  licence: "Unsplash License (free commercial use, attribution + download tracking required)";
  label: "Sample imagery · Licensed stock"; query: string; sector: DemoSector;
}
export interface UnsplashConfig { accessKey: string }
export function unsplashConfigFromEnv(env: Record<string, string | undefined> = process.env): UnsplashConfig | null {
  const accessKey = env.KAIRO_UNSPLASH_ACCESS_KEY?.trim();
  return accessKey ? { accessKey } : null;
}
type FetchImpl = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
/** Save-all latency guard (gaps2): the 3 parallel draft renders used
 *  to repeat the same sequential stock search 3x with no timeout.
 *  Identical searches now share one in-flight request and a 10-minute
 *  cache; each query fetch is capped at 4s.
 *  OLD PATH DISABLED 2026-12-21: uncached, unbounded search per draft. */
export const STOCK_SEARCH_TIMEOUT_MS = 4_000;
const STOCK_CACHE_TTL_MS = 10 * 60_000;
const stockCache = new Map<string, { at: number; assets: UnsplashStockAsset[] }>();
const stockInFlight = new Map<string, Promise<{ assets: UnsplashStockAsset[]; disabled?: string }>>();
export function clearStockSearchCache(): void { stockCache.clear(); stockInFlight.clear(); }
const headers = (c: UnsplashConfig) => ({ Authorization: `Client-ID ${c.accessKey}`, "Accept-Version": "v1" });
const UTM = "utm_source=kairo&utm_medium=referral";
const withUtm = (u: string) => (u ? `${u}${u.includes("?") ? "&" : "?"}${UTM}` : u);

const REJECT_ALT = /before\s*(and|&|\/)?\s*after|weight loss result|transformation result/i;
/* OLD PATH DISABLED 2026-12-20 — reason: shadow straight path.
   Forbidden-only alt lock preserved recoverable, do not delete.
const ALT_SECTOR_OLD_DISABLED: Record<DemoSector, RegExp> = {
  clinics: /restaurant|chef plating|hotel pool|hair salon|gym|apartment interior|office|desk|laptop|meeting room|workspace|business people|conference/i,
  hotels: /dental|dentist|hair salon|chef plating|gym training/i,
  restaurants: /dental|dentist|clinic|hair salon|hotel room|gym|spa massage/i,
  "real-estate": /dental|dentist|restaurant table|hair salon|gym|spa massage/i,
  "salons-spas-fitness": /dental|dentist|restaurant|chef|hotel pool|apartment/i,
};
*/
/** Clinic subsector queries: GP/general never dental-first. */
export function clinicStockQueries(brandName:string,fields:Array<{fieldKey:string;value:string;state:string}>):string[]|undefined{
 const core=[brandName,...fields.filter(f=>f.state==="confirmed"&&/identity\.(category|subsector|products-services|offers)/.test(f.fieldKey)).map(f=>f.value)].join(" ");
 if(/dental|dentist|implant|teeth/i.test(core))return ["woman smiling dental clinic","dentist consultation patient smile","dental clinic interior bright"];
 if(/aesthetic|skin|laser|botox|filler/i.test(core))return ["aesthetic facial treatment clinic","skin treatment consultation","medical spa treatment room"];
 if(/physio|rehab/i.test(core))return ["physiotherapy treatment clinic","physical therapy exercise patient"];
 return ["doctor consultation patient clinic","general practitioner appointment","medical clinic consultation bright"];
}
const SECTOR_PACK: Record<DemoSector,string> = { clinics:"clinics", hotels:"hotels-experiences", restaurants:"hospitality", "real-estate":"real-estate", "salons-spas":"salons-spas", "fitness-coaching":"fitness-coaching", "salons-spas-fitness":"salons-spas" };
export function parseUnsplashPhotos(json: unknown, sector: DemoSector, query: string): UnsplashStockAsset[] {
  const results = (json as { results?: unknown[] })?.results ?? [];
  const out: UnsplashStockAsset[] = [];
  for (const raw of results) {
    const p = raw as Record<string, unknown>;
    const urls = (p.urls ?? {}) as Record<string, unknown>;
    const links = (p.links ?? {}) as Record<string, unknown>;
    const user = (p.user ?? {}) as Record<string, unknown>;
    const userLinks = (user.links ?? {}) as Record<string, unknown>;
    const url = typeof urls.regular === "string" ? urls.regular : typeof urls.full === "string" ? urls.full : "";
    const alt = typeof p.alt_description === "string" ? p.alt_description
      : typeof p.description === "string" ? p.description : "";
    if (!url || typeof p.id !== "string" || REJECT_ALT.test(alt) || !straightMediaAllowed(SECTOR_PACK[sector], alt)) continue; // straight path: positive alt lock, unknown alt rejected
    const photographer = typeof user.name === "string" && user.name ? user.name : "Unknown";
    out.push({
      provider: "unsplash", providerId: p.id, url,
      pageUrl: typeof links.html === "string" ? links.html : "",
      photographer,
      photographerUrl: withUtm(typeof userLinks.html === "string" ? userLinks.html : "https://unsplash.com"),
      attribution: `Photo by ${photographer} on Unsplash`,
      attributionUrl: withUtm("https://unsplash.com"),
      downloadLocation: typeof links.download_location === "string" ? links.download_location : "",
      alt, width: Number(p.width) || 0, height: Number(p.height) || 0,
      licence: "Unsplash License (free commercial use, attribution + download tracking required)",
      label: "Sample imagery · Licensed stock", query, sector,
    });
  }
  return out;
}
/** Distinct heroes for a brand week: never repeat an asset in one set. */
export function pickDistinctUnsplash(assets: UnsplashStockAsset[], count: number, usedIds: ReadonlySet<string> = new Set()): UnsplashStockAsset[] {
  const seen = new Set(usedIds); const out: UnsplashStockAsset[] = [];
  for (const a of assets) {
    if (seen.has(a.providerId)) continue;
    seen.add(a.providerId); out.push(a);
    if (out.length >= count) break;
  }
  return out;
}
export async function searchSectorUnsplash(
  sector: DemoSector, count: number,
  config: UnsplashConfig | null = unsplashConfigFromEnv(),
  fetchImpl: FetchImpl = fetch as never,
  queries?: string[],
): Promise<{ assets: UnsplashStockAsset[]; disabled?: string }> {
  if (!config) return { assets: [], disabled: "KAIRO_UNSPLASH_ACCESS_KEY not set — stock supply disabled, use owner photo or labelled AI sample" };
  const cacheKey = `${sector}:${count}:${(queries ?? []).join("|")}`;
  const cached = stockCache.get(cacheKey);
  if (cached && Date.now() - cached.at < STOCK_CACHE_TTL_MS) return { assets: cached.assets };
  const inFlight = stockInFlight.get(cacheKey);
  if (inFlight) return inFlight;
  const run = searchSectorUnsplashUncached(sector, count, config, fetchImpl, queries)
    .then((result) => {
      if (result.assets.length) stockCache.set(cacheKey, { at: Date.now(), assets: result.assets });
      return result;
    })
    .finally(() => { if (stockInFlight.get(cacheKey) === run) stockInFlight.delete(cacheKey); });
  stockInFlight.set(cacheKey, run);
  return run;
}
async function searchSectorUnsplashUncached(
  sector: DemoSector, count: number,
  config: UnsplashConfig,
  fetchImpl: FetchImpl,
  queries?: string[],
): Promise<{ assets: UnsplashStockAsset[]; disabled?: string }> {
  const assets: UnsplashStockAsset[] = [];
  // Overall deadline across queries (final proof clinic save 47s:
  // 3 sequential 4s query timeouts stacked per render). One slow
  // query must not multiply; placeholder/sample honesty beats hang.
  const deadline = Date.now() + STOCK_SEARCH_TIMEOUT_MS;
  for (const query of (queries?.length?queries:SECTOR_STOCK_QUERIES[sector] /* item-bound queries, all sectors; OLD: clinics only */)) {
    if (assets.length >= count) break;
    const remaining = deadline - Date.now();
    if (remaining <= 250) break;
    const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=10&orientation=portrait&content_filter=high`;
    const res = await fetchImpl(url, { headers: headers(config), signal: AbortSignal.timeout(remaining) });
    if (!res.ok) throw new Error(`Unsplash search failed (${res.status}) for "${query}"`);
    assets.push(...pickDistinctUnsplash(parseUnsplashPhotos(await res.json(), sector, query), count - assets.length, new Set(assets.map((a) => a.providerId))));
  }
  return { assets: assets.slice(0, count) };
}
/** Required by Unsplash guidelines when a photo is used in a post. */
export async function trackUnsplashDownload(
  asset: UnsplashStockAsset,
  config: UnsplashConfig | null = unsplashConfigFromEnv(),
  fetchImpl: FetchImpl = fetch as never,
): Promise<{ tracked: boolean; reason?: string }> {
  if (!config) return { tracked: false, reason: "KAIRO_UNSPLASH_ACCESS_KEY not set" };
  if (!asset.downloadLocation) return { tracked: false, reason: "asset has no download_location" };
  const res = await fetchImpl(asset.downloadLocation, { headers: headers(config), signal: AbortSignal.timeout(STOCK_SEARCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Unsplash download tracking failed (${res.status}) for ${asset.providerId}`);
  return { tracked: true };
}
/** Fixture shaped like the real Unsplash API, for tests/shadow without a key. */
export const UNSPLASH_FIXTURE = {
  results: [
    { id: "abc123", width: 1200, height: 1600, alt_description: "Woman smiling at dental clinic",
      urls: { regular: "https://images.unsplash.com/photo-abc?ixid=fixture&w=1080", full: "https://images.unsplash.com/photo-abc?ixid=fixture" },
      links: { html: "https://unsplash.com/photos/abc123", download_location: "https://api.unsplash.com/photos/abc123/download?ixid=fixture" },
      user: { name: "Fixture Photographer", links: { html: "https://unsplash.com/@fixture" } } },
    { id: "def456", width: 1200, height: 1600, alt_description: "Before and after teeth transformation result",
      urls: { regular: "https://images.unsplash.com/photo-def?ixid=fixture" },
      links: { html: "https://unsplash.com/photos/def456", download_location: "https://api.unsplash.com/photos/def456/download" },
      user: { name: "Fixture Photographer", links: { html: "https://unsplash.com/@fixture" } } },
    { id: "abc123", width: 1200, height: 1600, alt_description: "Woman smiling at dental clinic duplicate",
      urls: { regular: "https://images.unsplash.com/photo-abc?ixid=fixture&w=1080" },
      links: { html: "https://unsplash.com/photos/abc123", download_location: "https://api.unsplash.com/photos/abc123/download?ixid=fixture" },
      user: { name: "Fixture Photographer", links: { html: "https://unsplash.com/@fixture" } } },
  ],
};
