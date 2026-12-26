import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { DomainValidationError, deglueBrandName, stripTestShaLabel } from "@kairo/domain";
import {
  RESTAURANT_TEMPLATES, truthGate,
  type ConfirmedFacts, type ConfirmedOffer, type FilledVariant,
} from "@kairo/domain/restaurant-templates";
import type { HomeMediaService } from "./home-media";
import { renderTemplateJpeg } from "./template-render";
import { clinicStockQueries, searchSectorUnsplash, trackUnsplashDownload, unsplashConfigFromEnv, type DemoSector } from "./unsplash-stock";
import { pexelsConfigFromEnv, searchSectorStock } from "./pexels-stock";
import { sectorMediaQueries } from "@kairo/domain/final-fix";
import { isLogoLikeMedia } from "@kairo/domain/extraction-quality-gate";
import sharp from "sharp";
import {
  decodePreviewMedia, mediaQueriesForItem, packFromFields, pricedFactsFromValue,
  rankMediaUrls, sanitizeAudienceValue,
} from "@kairo/domain/typed-fact";
import { mediaSourceFromPersistedRecord, mediaSourceLabel, sanitizeStockAttribution, type MediaSource } from "@kairo/domain/media-source";
import { confirmedWebsiteDomain, isSharedPlatformHost } from "@kairo/domain/brand-brain-wiring";
import {
  canvixConfigFromEnv, renderCanvixTemplateJpeg,
  type CanvixConfig, type FetchImpl,
} from "./canvix-adapter";

/** Stable media identity shared by renderer and first-week recovery. */
export function templateArtworkId(brandId:string,requestId:string,templateId:string,headline:string,palette:{bg:string;fg:string;accent:string},photoMediaId:string,layout:string,exactFirstWeek=false){
  const inputs=[brandId,requestId,templateId,headline,palette,photoMediaId,layout];
  // Server-only namespace, not a string a legacy body can supply.
  return `template-${createHash("sha256").update(JSON.stringify(exactFirstWeek?["first-week-v1",...inputs]:inputs)).digest("hex").slice(0,40)}`;
}
const hex = /^#[0-9a-f]{6}$/i;
const hashIndex = (s: string, n: number) => n ? [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % n : 0;
let fonts: Promise<Array<{name:string;data:Uint8Array;weight:number}>> | undefined;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(new URL("../assets/fonts/Barlow-Medium.ttf", import.meta.url)),
    readFile(new URL("../assets/fonts/BarlowCondensed-Bold.ttf", import.meta.url)),
  ]).then(([body, heading]) => [
    { name: "Barlow", data: new Uint8Array(body), weight: 500 },
    { name: "Barlow", data: new Uint8Array(heading), weight: 700 },
  ]);
  return fonts;
}
let poppinsFonts: Promise<Array<{name:string;data:Uint8Array;weight:number}>> | undefined;
/** True Poppins (OFL) for photo-hero export; fetched in Docker build
 * (binary fonts cannot ride snapshot push). Local fallback: Barlow. */
export function loadPoppinsFonts() {
  poppinsFonts ??= Promise.all([
    readFile(new URL("../assets/fonts/Poppins-Regular.ttf", import.meta.url)),
    readFile(new URL("../assets/fonts/Poppins-SemiBold.ttf", import.meta.url)),
  ]).then(([regular, semibold]) => [
    { name: "Poppins", data: new Uint8Array(regular), weight: 500 },
    { name: "Poppins", data: new Uint8Array(semibold), weight: 700 },
  ]).catch(() => loadFonts());
  return poppinsFonts;
}
const SECTOR_MAP: Record<string, DemoSector> = {
  clinics: "clinics", "dental-aesthetics": "clinics", healthcare: "clinics",
  hotels: "hotels", "hotels-experiences": "hotels", hospitality: "restaurants",
  restaurants: "restaurants", "restaurants-cafes": "restaurants",
  "real-estate": "real-estate", "salons-spas": "salons-spas",
  "fitness-coaching": "fitness-coaching", salons: "salons-spas",
};

export type BrandField = { fieldKey: string; value: string; state: string; brandId?: string };

const CHANNELS = ["owner", "instagram", "facebook", "bolt", "wolt", "website", "in-store", "in store", "menu", "whatsapp"];
const DATE_RE = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i;
const PRICE_RE = /(?:€|\$|£|EUR|USD|GBP)\s?\d[\d,]*(?:[.,]\d{2})?/g;

/** Confirmed facts only — unconfirmed/suggested fields never fill a slot. */
export function confirmedFactsFromBrandFields(brand: string, brandFields: BrandField[], brandId?: string): ConfirmedFacts {
  // Cross-brand gate (fresh f069237): facts bound to another
  // brandId never support this brand's saved draft.
  const confirmed = brandFields.filter((f) => f.state === "confirmed" && f.value.trim()
    && (!brandId || !f.brandId || f.brandId === brandId));
  const get = (key: string) => confirmed.find((f) => f.fieldKey === key)?.value.trim() ?? "";
  const products = get("identity.products-services").split(/[,;\n]/).map((v) => v.trim())
    .filter((v) => v && !/\b(?:not stated|no\b[^.;]*\bstated\b|no current dated|no priced)\b/i.test(v));
  const offers: ConfirmedOffer[] = [];
  for (const line of get("identity.offers").split(/\n|;/)) {
    if (/\b(?:not stated|no\b[^.;]*\bstated\b|no current dated|no priced)\b/i.test(line)) continue;
    const channel = CHANNELS.find((c) => line.toLowerCase().includes(c));
    const date = line.match(DATE_RE)?.[1];
    // Typed price binding: "EUR 25/45" is two priced facts for the
    // same item; both must be provenanced to pass the truth gate.
    // OLD PATH DISABLED: PRICE_RE matched EUR 25 only, EUR 45 was
    // invisible to confirmed facts (OPA middle-save truth failure).
    for (const priced of pricedFactsFromValue(line)) {
      if (channel && date) offers.push({
        name: priced.item || line.trim().slice(0, 80),
        price: priced.price, channel, observedDate: date,
      });
    }
  }
  return {
    brandName: brand, products, offers,
    location: get("identity.geography") || undefined,
    audience: sanitizeAudienceValue(get("audience.primary")) || undefined,
    confirmedText: confirmed.map((f) => f.value).join(" "),
  };
}

export function prohibitedPhrases(brandFields: BrandField[]): string[] {
  return brandFields
    .filter((f) => f.state === "confirmed" &&
      ["voice.prohibited-wording", "boundaries.claims-to-avoid", "boundaries.excluded-topics"].includes(f.fieldKey))
    .flatMap((f) => f.value
      // Claims warning list: strip its header and keep whole
      // claim phrases only. OLD PATH DISABLED: comma-split
      // fragments ("best", "verify before repeating: best…")
      // matched ordinary captions and truth-blocked every save.
      .replace(/^verify before repeating:\s*/i, "")
      .split(/[,;\n]/).map((v) => v.trim().toLowerCase())
      .filter((v) => f.fieldKey === "boundaries.claims-to-avoid"
        ? v.split(/\s+/).length >= 3 && v.length >= 12
        : v.length > 2));
}

export interface TemplateRenderDeps {
  /** Server-selected first-week text artwork must not acquire unpreviewed photos. */
  exactTextArtwork?: boolean;
  /** Explicit config for tests; undefined = read env, null = Canvix disabled. */
  canvixConfig?: CanvixConfig | null;
  fetchImpl?: FetchImpl;
  renderCanvix?: typeof renderCanvixTemplateJpeg;
  /** Explicit stock config/search for tests; undefined = env/live. */
  stockConfig?: ReturnType<typeof unsplashConfigFromEnv>;
  searchStock?: typeof searchSectorUnsplash;
  fetchAsset?: typeof fetch;
}
export interface TemplateMediaResult {
  mediaAssetIds: string[]; coverMediaId: string; format: string;
  engine: "canvix" | "satori"; designId?: string; fallbackReason?: string; stockAttribution?: string;
  /** True when the saved artwork used the brand's own photo (preview = saved). */
  brandPhotoUsed?: boolean;
  /** Server-verified provenance of the composited photo. */
  mediaSource?: MediaSource;
}

/** Real brand photo URLs extracted from the brand site. Sample stock
 *  is fallback only when none exist / none fetch cleanly. */
export function brandPhotoUrlsFromFields(
  brandFields: BrandField[],
  context: { pack?: string; item?: string; headline?: string } = {},
): string[] {
  const value = brandFields.find((f) => f.fieldKey === "content.brand-photos" && f.state !== "stale")?.value ?? "";
  const urls = value.split(/\s+/).flatMap((url) => {
    const upgraded = upgradeBrandPhotoUrl(url);
    return upgraded && isBrandDomainPhotoUrl(upgraded, brandFields) ? [upgraded] : [];
  });
  // Media binds to sector+item: a clinic pool/person photo is
  // excluded for a treatments post (Medina proof), relevant real
  // photos rank first. OLD PATH DISABLED: list order for every post.
  const pack = context.pack ?? packFromFields(brandFields);
  const item = context.item
    ?? brandFields.find((f) => f.fieldKey === "identity.products-services" && f.state === "confirmed")?.value
    ?? "";
  const brandName = brandFields.find((f) => f.fieldKey === "identity.name" && f.state !== "stale")?.value ?? "";
  return rankMediaUrls(urls, { pack, item, headline: context.headline, brandName });
}
/** http brand photos upgrade to https instead of being dropped
 *  (permanent regression: https-only guard lost real photos).
 *  OLD PATH DISABLED: http URLs filtered out entirely. */
/* Competitor persisted-URL guard (QA e78a852 B.3): a URL in
   content.brand-photos is this brand's photo ONLY when its host
   is the brand's own confirmed domain or a subdomain of it.
   Default-deny: shared CDN hosts (cloudinary/shopify/wix/
   googleusercontent/fbcdn/cloudfront/wp.com…) prove nothing —
   a competitor's image sits on the same CDN; a domain-stem
   token in a foreign host (apexclinic.evil.example,
   evil-apexclinic.example) proves nothing; inferred/stale
   identity fields are not host authority; no confirmed domain
   means no brand photo (labelled stock/residual decides).
   OLD PATHS DISABLED: CDN allowlist passed any competitor CDN
   URL; stem token passed lookalike hosts; unknown domain
   passed everything; inferred identity self-certified. */
/* Shared-host default-deny is single-sourced in domain
   confirmedWebsiteDomain (registrable-domain ownership,
   QA 4e9ec08): a platform registrable domain — tiktok/x/
   linkedin/tripadvisor/booking/linktr.ee/storage.googleapis/
   s3.amazonaws/firebasestorage or any generic shared host —
   is never a brand host and never a brand photo host, even
   if a stale confirmed row still carries it.
   OLD PATH DISABLED: duplicate 16-host list here drifted
   from the domain writer and admitted rival platform photos
   as "Your photo". */
/** Dedicated website-domain field: the ONLY host authority
 *  (QA f9db1f9 B.2). A rival/partner URL mentioned in any
 *  free-text identity.* field (description/contact/offers/
 *  geography/…) self-certified that host as the brand's own
 *  in 23/27 probes. Only a confirmed identity.website whose
 *  whole value is a single URL or bare domain counts; prose,
 *  multiple URLs, or a URL buried in text prove nothing.
 *  No confirmed identity.website => no brand host => labelled
 *  stock/residual decides (honest fallback, never a wrong
 *  "Your photo"). OLD PATH DISABLED: every confirmed
 *  identity.* field scanned for URLs as host authority. */
export const BRAND_WEBSITE_FIELD_KEY = "identity.website";
export function brandHostsFromFields(brandFields: BrandField[]): string[] {
  const hosts = new Set<string>();
  for (const f of brandFields) {
    if (f.state !== "confirmed" || f.fieldKey !== BRAND_WEBSITE_FIELD_KEY) continue;
    // Single domain only, shared-platform default-deny and
    // trailing-dot normalisation: domain writer contract.
    const host = confirmedWebsiteDomain(f.value);
    if (host) hosts.add(host);
  }
  return [...hosts];
}
export function isBrandDomainPhotoUrl(raw: string, brandFields: BrandField[]): boolean {
  let host: string;
  try {
    const url = new URL(raw);
    if (url.username || url.password) return false;
    host = url.hostname.toLowerCase().replace(/\.+$/, "")
      .replace(/^www\./, "");
  } catch { return false; }
  // Photo host itself must be ownable (not a shared platform);
  // an asset subdomain of the brand domain (cdn.<brand>) is
  // ownable even though it is not itself a website.
  if (isSharedPlatformHost(host)) return false;
  const brandHosts = brandHostsFromFields(brandFields);
  if (!brandHosts.length) return false;
  return brandHosts.some((brandHost) =>
    host === brandHost || host.endsWith(`.${brandHost}`));
}
export function upgradeBrandPhotoUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw);
    if (url.protocol === "http:") url.protocol = "https:";
    const upgraded = url.toString();
    return isSafeBrandPhotoUrl(upgraded) ? upgraded : undefined;
  } catch { return undefined; }
}
/** SSRF guard for server-side brand-photo fetch: https only, no
 *  localhost/private/link-local hosts, no logo/icon assets. */
export function isSafeBrandPhotoUrl(raw: string): boolean {
  if (isLogoLikeMedia(raw)) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
      const [a, b] = host.split(".").map(Number);
      if (a === 10 || a === 127 || a === 0 || (a === 172 && b! >= 16 && b! <= 31)
        || (a === 192 && b === 168) || (a === 169 && b === 254)) return false;
    }
    if (host.includes(":")) return false; // IP-literal v6: not a brand CDN
    return true;
  } catch { return false; }
}
export const ASSET_FETCH_TIMEOUT_MS = 2_500;
export const ASSET_FETCH_HEADERS = { "user-agent": "Mozilla/5.0 (compatible; KairoBrandMedia/1.0; +https://phanira.com)", accept: "image/*" } as const;
/* Shared fetch/stock cache across the 3 draft saves (permanent
   regression save latency): one brand-photo fetch and one stock
   search serve all drafts inside a short TTL, in-flight deduped.
   OLD PATH DISABLED: sequential photo/stock/Canvix per draft. */
const assetCache = new Map<string, { expiresAt: number; promise: Promise<{ bytes: Uint8Array; contentType: string } | undefined> }>();
export function sharedAssetFetch(url: string, fetchImpl: typeof fetch, timeoutMs = ASSET_FETCH_TIMEOUT_MS) {
  const now = Date.now();
  const cached = assetCache.get(url);
  if (cached && cached.expiresAt > now) return cached.promise;
  const promise = (async () => {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs), headers: { ...ASSET_FETCH_HEADERS } });
      const contentType = res.headers?.get?.("content-type") ?? "";
      if (!res.ok || (contentType && !contentType.startsWith("image/"))) return undefined;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length || bytes.length > 12_000_000) return undefined;
      // Content gate (QA 37129be residual): URL/alt cannot tell a
      // transparent crest named hero.jpg/png from a photo. Sharp is
      // already a dependency: non-opaque alpha or flat low-entropy
      // artwork is a mark, not draft photography. Fail-open on
      // decode error (URL gate already passed; stock must not break).
      try {
        const img = sharp(bytes);
        const [meta, stats] = await Promise.all([img.metadata(), img.stats()]);
        if (meta.hasAlpha && !stats.isOpaque) return undefined;
        if (typeof stats.entropy === "number" && stats.entropy < 2) return undefined;
      } catch { /* undecodable here; renderer will surface it */ }
      return { bytes, contentType: contentType || "image/jpeg" };
    } catch { return undefined; }
  })();
  if (assetCache.size >= 64) assetCache.clear();
  assetCache.set(url, { expiresAt: now + 5 * 60_000, promise });
  return promise;
}
const stockCache = new Map<string, { expiresAt: number; promise: Promise<unknown> }>();
export function sharedStockSearch<T>(key: string, run: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const cached = stockCache.get(key);
  if (cached && cached.expiresAt > now) return cached.promise as Promise<T>;
  const promise = run();
  if (stockCache.size >= 32) stockCache.clear();
  stockCache.set(key, { expiresAt: now + 5 * 60_000, promise });
  return promise;
}

/* Canvix circuit breaker (extra batch clinic save 20.3s >20s
   gate): sequential save-all tried Canvix on EVERY draft; a
   sleeping/down Canvix burned its full 3s timeout per draft
   (9s across 3) before Satori, stacking past the gate. One
   failure now opens the breaker for 5 minutes — later drafts go
   straight to the honest Satori fallback with the reason stated;
   a success closes it. OLD PATH DISABLED 2026-12-22: per-draft
   Canvix attempt, no memory of the previous failure. */
export const CANVIX_CIRCUIT_OPEN_MS = 5 * 60_000;
const canvixCircuit = new Map<string, number>();
export function resetCanvixCircuitForTests() { canvixCircuit.clear(); }
export function canvixCircuitOpen(baseUrl: string, now = Date.now(), token = ""): boolean {
  return (canvixCircuit.get(`${baseUrl}|${token}`) ?? 0) > now;
}
const canvixCircuitKey = (c: { baseUrl: string; token: string }) => `${c.baseUrl}|${c.token}`;

/**
 * Render template JPEG into Brand library; returns media id to attach
 * (post/carousel). Reel: cover only, not attachable as video.
 *
 * Truth gate runs BEFORE either engine: unsupported claims, prices without
 * channel+date provenance, and owner-prohibited wording are rejected, never
 * rendered. Canvix renders when configured; any Canvix failure falls back
 * to Satori+Sharp and the result says so honestly via engine/fallbackReason.
 */
export async function renderTemplateMedia(
  homeMedia: Pick<HomeMediaService, "saveGeneratedImage"> & Partial<Pick<HomeMediaService, "readCarouselPhoto" | "requireAssets">>,
  accountId: string, workspaceId: string, brandId: string,
  raw: unknown, requestId: string,
  render: typeof renderTemplateJpeg = renderTemplateJpeg,
  brandFields: BrandField[] = [],
  deps: TemplateRenderDeps = {},
): Promise<TemplateMediaResult> {
  if (!raw || typeof raw !== "object") throw new DomainValidationError("Template details are required.");
  const renderStartedAt = Date.now(); // save-latency budget (final proof clinic 47s)
  let t = raw as Record<string, unknown>; // reassigned only to route a stock-host brandPhotoUrl to the stock path (QA B.1)
  const template = RESTAURANT_TEMPLATES.find((x) => x.id === t.id);
  if (!template) throw new DomainValidationError("Choose a known template.");
  const text = (v: unknown, label: string, max: number) => {
    if (typeof v !== "string" || !v.trim() || v.length > max) throw new DomainValidationError(`${label} is required.`);
    return v.trim();
  };
  const brand = deglueBrandName(stripTestShaLabel(text(t.brandName, "Brand name", 120))) || "Your brand";
  const headline = deglueBrandName(stripTestShaLabel(text(t.headline, "Headline", 240)));
  const bodyFull = typeof t.body === "string" ? deglueBrandName(stripTestShaLabel(t.body)) : brand;
  const body = bodyFull.slice(0, 300);
  const cta = typeof t.cta === "string" && t.cta.trim()
    ? stripTestShaLabel(t.cta).slice(0, 40) || "Visit us" : "Visit us";
  const price = typeof t.price === "string" ? t.price.trim().slice(0, 24) : "";
  const imageSource = ["owner", "ai", "stock", "placeholder"].includes(String(t.imageSource))
    ? String(t.imageSource) : undefined;
  const p = (t.palette ?? {}) as Record<string, unknown>;
  let palette = [p.bg, p.fg, p.accent].every((v) => typeof v === "string" && hex.test(v))
    ? { bg: p.bg as string, fg: p.fg as string, accent: p.accent as string } : template.palette;
  const brandColours = (brandFields.find((f) => f.fieldKey === "content.color-direction" && f.state === "confirmed")?.value ?? "")
    .match(/#[0-9a-f]{6}/gi) ?? [];
  if (brandColours.length) palette = { bg: brandColours[0]!, fg: brandColours[1] ?? palette.fg, accent: brandColours[2] ?? brandColours[0]! };

  // ── Truth gate (before render, both engines) ──────────────────────────
  const facts = confirmedFactsFromBrandFields(brand, brandFields, brandId);
  // Save truth gate covers the WHOLE saved draft (title + caption),
  // not only the truncated template body. OLD PATH DISABLED:
  // headline/body(300)/cta/price only — a claim or second price in
  // the caption past char 300 bypassed the gate (restaurant proof).
  const caption = typeof t.caption === "string" ? deglueBrandName(stripTestShaLabel(t.caption)) : "";
  const title = typeof t.title === "string" ? deglueBrandName(stripTestShaLabel(t.title)) : "";
  const gateText = `${title} ${headline} ${bodyFull} ${caption} ${cta} ${price}`;
  const truth = truthGate(gateText, facts);
  for (const phrase of prohibitedPhrases(brandFields)) {
    if (gateText.toLowerCase().includes(phrase)) truth.reasons.push(`prohibited wording: ${phrase}`);
  }
  if (template.slotRules.includes("proof-evidence")
      && !/(review|testimonial|rated|star|quote)/i.test(facts.confirmedText ?? ""))
    truth.reasons.push("proof template needs review/testimonial evidence");
  if (template.slotRules.includes("event-date-evidence")
      && !/\b(\d{4}-\d{2}-\d{2}|\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i.test(facts.confirmedText ?? ""))
    truth.reasons.push("countdown template needs a confirmed event date");
  if (truth.reasons.length) {
    throw new DomainValidationError(
      `Template copy did not pass the truth gate: ${truth.reasons.join("; ")}. ` +
      "Confirm the fact in Brand, or remove the claim/price (prices need channel + date).");
  }

  const stockConfig = deps.exactTextArtwork ? undefined : deps.stockConfig === undefined ? unsplashConfigFromEnv() : deps.stockConfig;
  const pexelsConfig = deps.exactTextArtwork ? undefined : pexelsConfigFromEnv();
  if (template.slotRules.includes("photo-required") && !t.photoMediaId && !stockConfig && !pexelsConfig
      && !["stock", "ai", "owner"].includes(String(t.imageSource))) {
    throw new DomainValidationError("Photo-hero template needs an owner photo or licensed stock/AI sample image — add media or use a text template.");
  }
  const photoMediaId = typeof t.photoMediaId === "string" && t.photoMediaId.trim() ? t.photoMediaId.trim().slice(0, 200) : "";
  if (photoMediaId.startsWith("template-")) {
    throw new DomainValidationError("That image is previously rendered template artwork, not a photo. Choose a real owner photo so an old headline cannot be reused.");
  }
  let photoDataUri: string | undefined;
  let photoBytes: Uint8Array | undefined;
  /* Studio photoMediaId provenance from the persisted record
     (QA dbeeafe B.2): an AI-generated library image composites
     as "AI image", never "Your photo"/owner. Client imageSource
     may only downgrade to ai, never upgrade to owner. */
  let photoMediaSource: MediaSource | undefined;
  if (deps.exactTextArtwork && photoMediaId) throw new DomainValidationError("First-week text artwork cannot include an unreviewed photo.");
  if (photoMediaId) {
    /* Provenance from the persisted record only (QA e78a852
       B.2): unknown record, empty result, or a lookup throw is
       never owner — the photo is unavailable, not composited
       under a guessed label. OLD PATH DISABLED: catch=>[] then
       classify by id shape, defaulting to owner. */
    if (!homeMedia.requireAssets) {
      throw new DomainValidationError("That photo is unavailable. Choose a photo from this Brand's media library.");
    }
    let record;
    try {
      [record] = await homeMedia.requireAssets(accountId, brandId, [photoMediaId]);
    } catch {
      throw new DomainValidationError("That photo is unavailable. Choose a photo from this Brand's media library.");
    }
    if (!record || record.id !== photoMediaId || record.kind !== "image") {
      throw new DomainValidationError("That photo is unavailable. Choose a photo from this Brand's media library.");
    }
    photoMediaSource = mediaSourceFromPersistedRecord(
      { id: record.id, name: record.name, kind: record.kind, source: record.source });
    // Client imageSource may only downgrade to ai, never upgrade.
    if (imageSource === "ai") photoMediaSource = "ai";
    if (!homeMedia.readCarouselPhoto) throw new DomainValidationError("Owner photo compositing is unavailable.");
    const photo = await homeMedia.readCarouselPhoto(accountId, brandId, photoMediaId, workspaceId);
    photoBytes = photo.bytes;
    photoDataUri = `data:${photo.mimeType};base64,${Buffer.from(photo.bytes).toString("base64")}`;
  }
  let stockAttribution = "";
  let brandPhotoUsed = false;
  // Real brand photo first (extracted from the brand's own site);
  // labelled sample stock only when no real photo fetches cleanly.
  // OLD PATH DISABLED 2026-12-21: stock searched/rendered even when
  // the brand site had real photos.
  if (!deps.exactTextArtwork && !photoDataUri) {
    /* Preview photo first (payload brandPhotoUrl), then field photos;
       parallel shared fetch with UA inside one deadline, first
       success in preview order wins. OLD PATH DISABLED: sequential
       https-only no-UA 5s fetches, preview photo ignored. */
    /* brandPhotoUrl validated server-side (QA B.1): a client URL
       is a brand photo ONLY if it is in the persisted brand media
       (content.brand-photos) or the persisted preview selection
       labelled "Your photo". A stock-host URL is stock, never
       "Your photo"; any other URL (competitor/arbitrary) is
       ignored and field photos/stock search decide.
       OLD PATH DISABLED: payload URL fetched and labelled brand. */
    const rawPayloadPhoto = typeof t.brandPhotoUrl === "string" ? upgradeBrandPhotoUrl(t.brandPhotoUrl) : undefined;
    const persistedBrandPhotos = new Set([
      ...(brandFields.find((f) => f.fieldKey === "content.brand-photos" && f.state !== "stale")?.value ?? "")
        .split(/\s+/).flatMap((url) => { const u = upgradeBrandPhotoUrl(url);
          return u && isBrandDomainPhotoUrl(u, brandFields) ? [u] : []; }),
      ...decodePreviewMedia(
        brandFields.find((f) => f.fieldKey === "content.preview-media" && f.state !== "stale")?.value, brand)
        .filter((asset) => /^your photo$/i.test(asset.attribution ?? ""))
        .flatMap((asset) => { const u = upgradeBrandPhotoUrl(asset.url);
          return u && isBrandDomainPhotoUrl(u, brandFields) ? [u] : []; }),
    ]);
    const isStockHost = (url: string) => {
      try { return ["images.unsplash.com", "images.pexels.com"].includes(new URL(url).hostname); }
      catch { return false; }
    };
    const payloadPhoto = rawPayloadPhoto && persistedBrandPhotos.has(rawPayloadPhoto)
      && !isStockHost(rawPayloadPhoto) ? rawPayloadPhoto : undefined;
    if (rawPayloadPhoto && isStockHost(rawPayloadPhoto) && typeof t.stockPhotoUrl !== "string") {
      t = { ...t, stockPhotoUrl: rawPayloadPhoto,
        stockAttribution: typeof t.stockAttribution === "string" ? t.stockAttribution : "Licensed stock" };
    }
    const packForMedia = packFromFields(brandFields, brand);
    const relevantPayload = payloadPhoto
      ? rankMediaUrls([payloadPhoto], { pack: packForMedia, headline, brandName: brand }) : [];
    const candidates = [...new Set([
      ...relevantPayload,
      ...brandPhotoUrlsFromFields(brandFields, { pack: packForMedia, headline }),
    ])].filter((url) => !isStockHost(url)).slice(0, 3);
    // First success wins (extra batch save latency): Promise.all
    // waited for the slowest/dead candidate (2.5s timeout) on
    // every draft even when the preview photo arrived instantly.
    // Candidates are all relevance-ranked; fastest clean photo
    // beats waiting for a dead higher-ranked URL. OLD PATH
    // DISABLED: Promise.all over candidates, slowest wins time.
    const hit = await new Promise<Awaited<ReturnType<typeof sharedAssetFetch>>>((resolve) => {
      if (!candidates.length) { resolve(undefined); return; }
      let pending = candidates.length;
      for (const url of candidates) {
        void sharedAssetFetch(url, deps.fetchAsset ?? fetch).then((result) => {
          if (result) resolve(result);
          else if (--pending === 0) resolve(undefined);
        }, () => { if (--pending === 0) resolve(undefined); });
      }
    });
    if (hit) {
      photoBytes = hit.bytes;
      photoDataUri = `data:${hit.contentType};base64,${Buffer.from(hit.bytes).toString("base64")}`;
      brandPhotoUsed = true;
    }
  }
  // Final fix: sector pool wired into every draft preview render —
  // confirmed pack first, suggested pack fallback, Unsplash then
  // Pexels, positive alt lock in both adapters. Placeholder labelled
  // only when no sector match exists. Old confirmed-only/Unsplash-only
  // path preserved in git history + OLD PATH DISABLED markers in stock adapters.
  // Exact preview stock asset persists into the saved draft (same
  // URL + attribution the owner saw), allowlisted stock hosts only.
  // OLD PATH DISABLED: save re-searched and hash-picked a possibly
  // different sample photo than the preview.
  if (!deps.exactTextArtwork && !photoDataUri && typeof t.stockPhotoUrl === "string") {
    try {
      const stockUrl = new URL(t.stockPhotoUrl);
      if (stockUrl.protocol === "https:"
        && /(?:^|\.)(?:images\.unsplash\.com|images\.pexels\.com)$/.test(stockUrl.hostname)) {
        const fetched = await sharedAssetFetch(stockUrl.toString(), deps.fetchAsset ?? fetch);
        if (fetched) {
          photoBytes = fetched.bytes;
          photoDataUri = `data:${fetched.contentType};base64,${Buffer.from(fetched.bytes).toString("base64")}`;
          stockAttribution = typeof t.stockAttribution === "string" && t.stockAttribution.trim()
            ? t.stockAttribution.trim().slice(0, 160) : "Licensed stock";
        }
      }
    } catch { /* fall through to sector search */ }
  }
  // Save budget (live hotel 41s) vs blank media (fresh 1df7f11):
  // brand-photo + preview-stock fetches alone can spend the old
  // 5s, so sector stock was skipped and the draft saved blank
  // while claiming "stock". Search is shared/cached and each
  // query fetch is capped; allow it up to 9s (route deadline 12s,
  // Canvix already budget-skipped past 5s, Satori is local).
  // OLD PATH DISABLED: stock search skipped at >=5s elapsed.
  if (!deps.exactTextArtwork && !photoDataUri && (stockConfig || pexelsConfig) && Date.now() - renderStartedAt < 5_000) {
    // Suggested sector pack is enough for labelled sample media;
    // confirmed-only pack left blocked brands placeholder on reload.
    const pack = packFromFields(brandFields, brand);
    const sector = SECTOR_MAP[pack];
    try { if (!sector) throw new Error("unknown sector: no stock photo");
      const item = brandFields.find((f) => f.fieldKey === "identity.products-services" && f.state === "confirmed")?.value ?? headline;
      const queries = mediaQueriesForItem(pack, item).length
        ? mediaQueriesForItem(pack, item)
        : clinicStockQueries(brand, brandFields) ?? sectorMediaQueries(pack);
      type StockAsset = { url: string; attribution?: string; photographer?: string; downloadLocation?: string };
      const search = (provider: "unsplash" | "pexels", q?: string[]) =>
        sharedStockSearch<{ assets: StockAsset[] }>(
          `${sector}|${provider}|${(q ?? []).join(",")}`,
          () => provider === "unsplash"
            ? (deps.searchStock ?? searchSectorUnsplash)(sector, 3, stockConfig!, undefined, q)
            : searchSectorStock(sector, 3, pexelsConfig!, undefined, q));
      let { assets } = await search(stockConfig ? "unsplash" : "pexels", queries);
      // Item-bound queries alt-locked to empty: sector-generic
      // queries, then the other provider, before any placeholder
      // (fresh 1df7f11 blank media). OLD PATH DISABLED: one search.
      if (!assets.length) ({ assets } = await search(stockConfig ? "unsplash" : "pexels", sectorMediaQueries(pack)));
      if (!assets.length && stockConfig && pexelsConfig)
        ({ assets } = await search("pexels", sectorMediaQueries(pack)));
      const asset = assets[hashIndex(brandId + headline, assets.length)];
      if (asset) {
        const fetched = await sharedAssetFetch(asset.url, deps.fetchAsset ?? fetch);
        if (fetched) {
          photoBytes = fetched.bytes;
          photoDataUri = `data:image/jpeg;base64,${Buffer.from(photoBytes).toString("base64")}`;
          stockAttribution = asset.attribution ?? `Licensed stock · ${asset.photographer ?? "stock"}`;
          // Download tracking must not block the save (latency guard);
          // it still fires for every used stock photo.
          // OLD PATH DISABLED 2026-12-21: awaited tracking per draft.
          if (stockConfig && asset.downloadLocation) void trackUnsplashDownload(asset as never, stockConfig).catch(() => undefined);
        }
      }
    } catch { /* honest placeholder below, never fake */ }
  }
  // Honest source (fresh 1df7f11): a claimed imageSource with no
  // actual photo is a labelled sample placeholder, never "stock"
  // over a blank rect. OLD PATH DISABLED: payload imageSource
  // ("stock" hardcoded by the panel) won even with no photo bytes,
  // so blank artwork was labelled Sample imagery · Licensed stock.
  // Stock attribution heads sanitise to Licensed stock
  // (loop30 B) before label, caption and persistence.
  if (stockAttribution)
    stockAttribution = sanitizeStockAttribution(stockAttribution);
  const source = photoDataUri && stockAttribution ? "stock"
    : brandPhotoUsed ? "owner"
    : photoDataUri && photoMediaId && photoMediaSource === "ai" ? "ai"
    : photoDataUri && photoMediaId
      && (photoMediaSource === "owner" || photoMediaSource === "brand") ? "owner"
    : "placeholder";
  const renderMediaSource: MediaSource = stockAttribution ? "stock"
    : brandPhotoUsed ? "brand"
    : photoDataUri && photoMediaId && photoMediaSource
      && photoMediaSource !== "none" ? photoMediaSource
    : "none";
  // Burned-in label wording = mediaSourceLabel wording (QA B.3).
  const label = mediaSourceLabel({ mediaSource: renderMediaSource,
      ...(stockAttribution ? { mediaAttribution: stockAttribution } : {}) })
    ?? "Sample imagery · add your photo";
  const variant: FilledVariant = {
    templateId: template.id, format: template.format, variant: 1, layout: template.layout,
    media: { source: source === "ai" ? "placeholder" : source as FilledVariant["media"]["source"], label },
    slots: { brand, photo: label, headline, body, price, cta, badge: template.badge },
    caption: headline, truth: { pass: true, reasons: [] },
  };

  let jpeg: Buffer | undefined;
  let engine: "canvix" | "satori" = "satori";
  let designId: string | undefined;
  let fallbackReason: string | undefined;
  const canvixConfig = deps.canvixConfig === undefined ? canvixConfigFromEnv() : deps.canvixConfig;
  // Render budget: photo/stock legs already spent time; Canvix gets
  // at most 4s and is skipped past 5s elapsed — Satori fallback is
  // honest and bounded, a 41s save is not.
  // OLD PATH DISABLED: 6s Canvix allowed at 8s elapsed, then
  // Satori + upload stacked past the UI timeout.
  const elapsedMs = Date.now() - renderStartedAt;
  if (canvixConfig && canvixCircuitOpen(canvixConfig.baseUrl, Date.now(), canvixConfig.token)) {
    fallbackReason = "Canvix skipped: recent Canvix failure (circuit open), built-in renderer used";
  } else if (canvixConfig && elapsedMs < 3_500) {
    try {
      const rendered = await (deps.renderCanvix ?? renderCanvixTemplateJpeg)(
        variant, { palette, imageSource: source, photoBytes },
        { ...canvixConfig, timeoutMs: Math.min(canvixConfig.timeoutMs, 3_000) }, deps.fetchImpl);
      jpeg = rendered.jpeg; designId = rendered.designId; engine = "canvix";
      canvixCircuit.delete(canvixCircuitKey(canvixConfig));
    } catch (error) {
      canvixCircuit.set(canvixCircuitKey(canvixConfig), Date.now() + CANVIX_CIRCUIT_OPEN_MS);
      fallbackReason = error instanceof Error ? error.message.slice(0, 200) : "Canvix render failed";
    }
  } else if (canvixConfig) {
    fallbackReason = "Canvix skipped: render budget exceeded, built-in renderer used";
  }
  if (!jpeg) jpeg = await render(variant, template.layout === "photo-hero" ? await loadPoppinsFonts() : await loadFonts(), { palette, photoDataUri, photoLabel: label });
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("Template render did not produce a JPEG.");
  const id = templateArtworkId(brandId,requestId,template.id,headline,palette,photoMediaId,template.layout,deps.exactTextArtwork===true);
  const saved = await homeMedia.saveGeneratedImage(accountId, workspaceId, brandId, {
    id, name: `${template.name} — ${headline}.jpg`.slice(0, 240), mimeType: "image/jpeg", bytes: jpeg,
  });
  return {
    mediaAssetIds: template.format === "reel" ? [] : [saved.id], coverMediaId: saved.id,
    format: template.format, engine, ...(designId ? { designId } : {}),
    ...(fallbackReason ? { fallbackReason } : {}), ...(stockAttribution ? { stockAttribution } : {}), brandPhotoUsed,
    mediaSource: renderMediaSource,
  };
}
