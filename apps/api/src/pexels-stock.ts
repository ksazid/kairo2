import { straightMediaAllowed } from "@kairo/domain/straight-path";
/**
 * Phase 1 image supply: Pexels first (free key, no card).
 * Env: KAIRO_PEXELS_API_KEY. Missing key = adapter disabled, honest
 * fallback to owner/AI-labelled/placeholder — never a silent fake.
 * Every chosen asset carries a licence record. Stock/AI imagery can
 * never imply a patient, result, premises or staff of the brand:
 * assets are labelled "Sample imagery" until an owner photo replaces
 * them, and before/after-style assets are rejected outright.
 */
/* OLD PATH DISABLED: "salons-spas-fitness" combined sector — its
   query order (hair, spa, gym) filled a fitness brand's pool with
   hair-salon stock and a salon pool could reach the gym query.
   Split into salons-spas / fitness-coaching; combined id kept only
   so legacy callers still typecheck. */
export type DemoSector = "clinics" | "hotels" | "restaurants" | "real-estate" | "salons-spas" | "fitness-coaching" | "salons-spas-fitness";
export const SECTOR_STOCK_QUERIES: Record<DemoSector, string[]> = {
  clinics: ["woman smiling dental clinic", "dentist consultation patient smile", "dental clinic interior bright", "aesthetic facial treatment spa"],
  hotels: ["hotel pool mediterranean", "hotel room sea view", "hotel breakfast terrace"],
  restaurants: ["restaurant table food plating", "cafe coffee pastry", "chef plating dish"],
  "real-estate": ["modern apartment interior light", "mediterranean house exterior", "living room sea view"],
  "salons-spas": ["hair salon styling", "spa massage treatment", "beauty salon treatment"],
  "fitness-coaching": ["gym training woman", "fitness class training", "pilates yoga studio class"],
  "salons-spas-fitness": ["hair salon styling", "spa massage treatment", "gym training woman"],
};
export interface StockAsset {
  provider: "pexels"; providerId: number; url: string; pageUrl: string;
  photographer: string; alt: string; width: number; height: number;
  licence: "Pexels License (free commercial use, attribution tracked)";
  label: "Sample imagery · Licensed stock"; query: string; sector: DemoSector;
}
export interface PexelsConfig { apiKey: string }
export function pexelsConfigFromEnv(env: Record<string, string | undefined> = process.env): PexelsConfig | null {
  const apiKey = env.KAIRO_PEXELS_API_KEY?.trim();
  return apiKey ? { apiKey } : null;
}
type FetchImpl = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const REJECT_ALT = /before\s*(and|&|\/)?\s*after|weight loss result|transformation result/i;
/** Sector-locked sample media (shadow-core): dental never on restaurant/salon. */
/* OLD PATH DISABLED 2026-12-20 — reason: shadow straight path.
   Forbidden-only alt lock preserved recoverable, do not delete.
const ALT_SECTOR_OLD_DISABLED: Record<DemoSector, RegExp> = {
  clinics: /restaurant|chef plating|hotel pool|hair salon|gym|apartment interior|office|desk|laptop/i,
  hotels: /dental|dentist|hair salon|chef plating|gym training/i,
  restaurants: /dental|dentist|clinic|hair salon|hotel room|gym|spa massage/i,
  "real-estate": /dental|dentist|restaurant table|hair salon|gym|spa massage/i,
  "salons-spas-fitness": /dental|dentist|clinic|restaurant|chef|hotel pool|apartment/i,
};
*/
const SECTOR_PACK: Record<DemoSector,string> = { clinics:"clinics", hotels:"hotels-experiences", restaurants:"hospitality", "real-estate":"real-estate", "salons-spas":"salons-spas", "fitness-coaching":"fitness-coaching", "salons-spas-fitness":"salons-spas" };
export function parsePexelsPhotos(json: unknown, sector: DemoSector, query: string): StockAsset[] {
  const photos = (json as { photos?: unknown[] })?.photos ?? [];
  const out: StockAsset[] = [];
  for (const raw of photos) {
    const p = raw as Record<string, unknown>;
    const src = (p.src ?? {}) as Record<string, unknown>;
    const url = typeof src.portrait === "string" ? src.portrait : typeof src.large2x === "string" ? src.large2x : "";
    const alt = typeof p.alt === "string" ? p.alt : "";
    if (!url || typeof p.id !== "number" || REJECT_ALT.test(alt) || !straightMediaAllowed(SECTOR_PACK[sector], alt)) continue; // straight path: positive alt lock, unknown alt rejected
    out.push({
      provider: "pexels", providerId: p.id, url,
      pageUrl: typeof p.url === "string" ? p.url : "",
      photographer: typeof p.photographer === "string" ? p.photographer : "Unknown",
      alt, width: Number(p.width) || 0, height: Number(p.height) || 0,
      licence: "Pexels License (free commercial use, attribution tracked)",
      label: "Sample imagery · Licensed stock", query, sector,
    });
  }
  return out;
}
/** Distinct heroes for a brand week: never repeat an asset in one set. */
export function pickDistinctStock(assets: StockAsset[], count: number, usedIds: ReadonlySet<number> = new Set()): StockAsset[] {
  const seen = new Set(usedIds); const out: StockAsset[] = [];
  for (const a of assets) {
    if (seen.has(a.providerId)) continue;
    seen.add(a.providerId); out.push(a);
    if (out.length >= count) break;
  }
  return out;
}
export async function searchSectorStock(
  sector: DemoSector, count: number,
  config: PexelsConfig | null = pexelsConfigFromEnv(),
  fetchImpl: FetchImpl = fetch as never,
  queries?: string[],
): Promise<{ assets: StockAsset[]; disabled?: string }> {
  if (!config) return { assets: [], disabled: "KAIRO_PEXELS_API_KEY not set — stock supply disabled, use owner photo or labelled AI sample" };
  const assets: StockAsset[] = [];
  // Overall deadline (fresh 7ddd4ce save 67s): sequential queries were
  // unbounded. OLD PATH DISABLED: no signal, no deadline.
  const deadline = Date.now() + 4_000;
  for (const query of (queries?.length ? queries : SECTOR_STOCK_QUERIES[sector])) {
    if (Date.now() >= deadline) break;
    if (assets.length >= count) break;
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=10&orientation=portrait`;
    const res = await fetchImpl(url, { headers: { Authorization: config.apiKey }, signal: AbortSignal.timeout(Math.max(250, deadline - Date.now())) });
    if (!res.ok) throw new Error(`Pexels search failed (${res.status}) for "${query}"`);
    assets.push(...pickDistinctStock(parsePexelsPhotos(await res.json(), sector, query), count - assets.length, new Set(assets.map((a) => a.providerId))));
  }
  return { assets: assets.slice(0, count) };
}
/** Fixture shaped like the real Pexels API, for tests/shadow without a key. */
export const PEXELS_FIXTURE = {
  photos: [
    { id: 101, width: 1200, height: 1600, url: "https://www.pexels.com/photo/101/", photographer: "Fixture Photographer", alt: "Woman smiling at dental clinic", src: { portrait: "https://images.pexels.com/photos/101/portrait.jpg", large2x: "https://images.pexels.com/photos/101/large.jpg" } },
    { id: 102, width: 1200, height: 1600, url: "https://www.pexels.com/photo/102/", photographer: "Fixture Photographer", alt: "Before and after teeth transformation result", src: { portrait: "https://images.pexels.com/photos/102/portrait.jpg" } },
    { id: 101, width: 1200, height: 1600, url: "https://www.pexels.com/photo/101/", photographer: "Fixture Photographer", alt: "Woman smiling at dental clinic duplicate", src: { portrait: "https://images.pexels.com/photos/101/portrait.jpg" } },
  ],
};
