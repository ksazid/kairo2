import { load } from "cheerio";
import { detectLanguageFranc, htmlToCleanText, isJunkSegment, parsePriceAmount, stripJunkSegments } from "./oss-clean-fields";
import { isNavActionItem } from "@kairo/domain/brand-field-cleanup";
import { isLogoLikeMedia, isUsableMediaUrl } from "@kairo/domain/extraction-quality-gate";
import type {
  EvidenceAction, EvidenceBlock, EvidenceBlockType, EvidencePageType,
} from "@kairo/domain/evidence-first";

/**
 * Tier-1 OSS extraction primitives for brand onboarding.
 *
 * Everything here is pure and network-free: callers fetch (honouring robots,
 * rate limits and timeouts) and pass HTML/XML/text in. Cheerio does the static
 * parse; Mozilla Readability + jsdom are dynamically imported and gated to
 * about/story pages only, so a missing optional dependency degrades to `null`
 * instead of breaking onboarding. Blocked (Cloudflare-style challenge),
 * parked-domain and thin/CSR-placeholder pages are classified explicitly so
 * callers can route to owner-supplied facts instead of trusting empty fields.
 */

export type OssPageHealthState = "ok" | "blocked" | "parked" | "thin";

export interface OssPageHealth {
  state: OssPageHealthState;
  isBlocked: boolean;
  isParked: boolean;
  isThin: boolean;
  /** Machine-readable signals, e.g. "http-403", "cloudflare-challenge". */
  reasons: string[];
  textLength: number;
  wordCount: number;
}

export interface OssLink {
  url: string;
  text: string;
  rel?: string;
  inNav: boolean;
}

export interface OssSocialLink {
  platform:
    | "instagram"
    | "facebook"
    | "x"
    | "tiktok"
    | "youtube"
    | "linkedin"
    | "pinterest"
    | "whatsapp";
  url: string;
  handle?: string;
}

export interface OssPrice {
  amount: number;
  /** ISO-ish code where known (EUR/USD/GBP), otherwise the symbol seen. */
  currency: string;
  raw: string;
  /** Surrounding text (or item name for structured prices), for provenance. */
  context: string;
  source: "text" | "json-ld" | "microdata";
}

export interface OssStructuredEntity {
  type: string;
  name?: string;
  description?: string;
  url?: string;
  image?: string;
  sku?: string;
  brand?: string;
  category?: string;
  /** Menu section name, for MenuItem entities. */
  section?: string;
  price?: number;
  currency?: string;
  availability?: string;
  sameAs: string[];
  address?: string;
  telephone?: string;
  openingHours: string[];
  priceRange?: string;
  servesCuisine: string[];
  ratingValue?: number;
  reviewCount?: number;
}

export interface OssMicrodataItem {
  type?: string;
  properties: Record<string, Array<string | OssMicrodataItem>>;
}

export interface OssPageExtraction {
  url: string;
  canonicalUrl?: string;
  title?: string;
  description?: string;
  siteName?: string;
  language?: string;
  heroImage?: string;
  /** All meta name/property/http-equiv values, keyed lower-case, first wins. */
  meta: Record<string, string>;
  openGraph: Record<string, string>;
  twitter: Record<string, string>;
  alternates: Array<{ hreflang: string; url: string }>;
  headings: Array<{ level: number; text: string }>;
  /** Body text with nav/header/footer/script boilerplate stripped. */
  text: string;
  /** Footer text captured before boilerplate stripping (address rung). */
  footerText: string;
  /** Street address from footer/contact/address block or JSON-LD. */
  addressText?: string;
  wordCount: number;
  /** Same-site links only (www-insensitive, subdomains included), deduped. */
  links: OssLink[];
  navLinks: OssLink[];
  /** Nav labels with generic utility entries (Home, Contact, Cart…) removed. */
  categories: string[];
  socialLinks: OssSocialLink[];
  images: Array<{ url: string; alt?: string }>;
  prices: OssPrice[];
  /** Parsed JSON-LD blocks, as authored. */
  jsonLd: unknown[];
  structured: {
    entities: OssStructuredEntity[];
    organizations: OssStructuredEntity[];
    products: OssStructuredEntity[];
    menuItems: OssStructuredEntity[];
    localBusinesses: OssStructuredEntity[];
    faqs: Array<{ question: string; answer: string }>;
  };
  microdata: OssMicrodataItem[];
  /** ADR-001 structural evidence blocks. Present only when the
   *  caller opts in (evidence-first flag ON); absent = parity. */
  evidenceBlocks?: EvidenceBlock[];
  health: OssPageHealth;
}

export interface ExtractHtmlPageOptions {
  /** ADR-001: capture bounded structural evidence blocks. */
  includeEvidenceBlocks?: boolean;
  brandName?: string;
  statusCode?: number;
  maxTextLength?: number;
  maxLinks?: number;
  maxImages?: number;
}

const DEFAULT_MAX_TEXT = 20_000;
const DEFAULT_MAX_LINKS = 200;
const DEFAULT_MAX_IMAGES = 50;

function cleanText(value: string | undefined | null): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

/** Word-boundary truncation (fresh7457r2: cap slices left
 * mid-word fragments — "proces", "Body treat" — that were stored
 * as field values and rendered as claims/copy). Backtrack to the
 * last whitespace when the cap cuts a word; a single token longer
 * than the cap (URL/hash) keeps the hard slice rather than
 * emptying the value. OLD PATH DISABLED: value.slice(0, max). */
export function truncateAtWordBoundary(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const cutsWord = /[\p{L}\p{N}]/u.test(value[max] ?? "") && /[\p{L}\p{N}]/u.test(cut.at(-1) ?? "");
  const boundary = cutsWord ? cut.lastIndexOf(" ") : -1;
  const kept = boundary > 0 ? cut.slice(0, boundary) : cut;
  return kept.replace(/[\s,;:·|–—-]+$/u, "").trimEnd();
}
function truncate(value: string, max: number): string {
  return truncateAtWordBoundary(value, max);
}
/** Inline-element text with spaces between elements (fresh7457r2:
 * <span>Black</span><span>November</span> glued to
 * "BlackNovember" via Cheerio .text()). Clone so the live DOM
 * body extraction is untouched. OLD PATH DISABLED: node.text(). */
function elementText(node: ReturnType<CheerioRoot>): string {
  const clone = node.clone();
  clone.find("br").replaceWith(" ");
  clone.find("*").append(" ");
  return cleanText(clone.text());
}

function resolveUrl(href: string | undefined, base: string): string | undefined {
  const raw = href?.trim();
  if (!raw || /^(?:javascript:|mailto:|tel:|data:|#)/i.test(raw)) return undefined;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    url.hash = "";
    return stripTrackingParams(url.toString());
  } catch {
    return undefined;
  }
}

function bareHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

function isSameSite(url: string, pageUrl: string): boolean {
  try {
    const host = bareHost(new URL(url).hostname);
    const pageHost = bareHost(new URL(pageUrl).hostname);
    return host === pageHost || host.endsWith(`.${pageHost}`) || pageHost.endsWith(`.${host}`);
  } catch {
    return false;
  }
}

function stripTrackingParams(url: string): string {
  try {
    const parsed = new URL(url);
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$|dclid$|msclkid$|mc_|igshid$|_ga$|_gl$|ref_src$|spm$)/i.test(key)) parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

/* ------------------------------------------------------------------ prices */

const SYMBOL_CURRENCY: Record<string, string> = { "€": "EUR", $: "USD", "£": "GBP" };

function parseAmount(raw: string): number | undefined {
  const viaOss = parsePriceAmount(raw);
  if (viaOss !== undefined && /,\d{2}$/.test(raw.trim())) return viaOss;
  let value = raw.replace(/[\s\u00a0]/g, "");
  if (/^\d{1,3}(?:\.\d{3})+,\d{2}$/.test(value)) value = value.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d{2}$/.test(value)) value = value.replace(",", ".");
  else if (/^\d{1,3}(?:,\d{3})+(?:\.\d{2})?$/.test(value)) value = value.replace(/,/g, "");
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}

const AMOUNT = String.raw`\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?`;
const PRICE_PATTERNS: Array<{ regex: RegExp; currencyFirst: boolean }> = [
  { regex: new RegExp(`([€$£])\\s?(${AMOUNT})`, "g"), currencyFirst: true },
  // No \b after the currency: €/$/£ are non-word chars, so \b never matches.
  { regex: new RegExp(`(${AMOUNT})\\s?(€|\\$|£|EUR|USD|GBP)(?![A-Za-z])`, "gi"), currencyFirst: false },
  { regex: new RegExp(`\\b(EUR|USD|GBP)\\s?(${AMOUNT})`, "gi"), currencyFirst: true },
];

/** Extract prices from plain text. A currency symbol/code must be adjacent. */
export function extractPricesFromText(text: string, source: OssPrice["source"] = "text"): OssPrice[] {
  const prices: OssPrice[] = [];
  const seen = new Set<string>();
  for (const { regex, currencyFirst } of PRICE_PATTERNS) {
    for (const match of text.matchAll(regex)) {
      const currencyRaw = (currencyFirst ? match[1] : match[2]) ?? "";
      const amountRaw = (currencyFirst ? match[2] : match[1]) ?? "";
      const amount = parseAmount(amountRaw);
      if (amount === undefined) continue;
      const currency = SYMBOL_CURRENCY[currencyRaw] ?? currencyRaw.toUpperCase();
      const start = match.index ?? 0;
      const context = cleanText(text.slice(Math.max(0, start - 60), start + match[0].length + 30));
      const key = `${amount}|${currency}|${context.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prices.push({ amount, currency, raw: cleanText(match[0]), context, source });
    }
  }
  return prices;
}

/* ------------------------------------------------------------------ social */

const SOCIAL_HOSTS: Array<{ platform: OssSocialLink["platform"]; hosts: string[] }> = [
  { platform: "instagram", hosts: ["instagram.com"] },
  { platform: "facebook", hosts: ["facebook.com", "fb.com"] },
  { platform: "x", hosts: ["x.com", "twitter.com"] },
  { platform: "tiktok", hosts: ["tiktok.com"] },
  { platform: "youtube", hosts: ["youtube.com", "youtu.be"] },
  { platform: "linkedin", hosts: ["linkedin.com"] },
  { platform: "pinterest", hosts: ["pinterest.com"] },
  { platform: "whatsapp", hosts: ["wa.me", "api.whatsapp.com", "chat.whatsapp.com"] },
];

const SOCIAL_NON_PROFILE_SEGMENTS = new Set([
  "p", "reel", "reels", "explore", "stories", "sharer", "share", "intent",
  "watch", "shorts", "pin", "login", "signup", "home", "search", "hashtag",
]);

/** Classify a URL as a social profile link, or return undefined (incl. share intents). */
export function detectSocialLink(rawUrl: string): OssSocialLink | undefined {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return undefined;
  }
  const host = bareHost(url.hostname);
  const match = SOCIAL_HOSTS.find(({ hosts }) =>
    hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`)),
  );
  if (!match) return undefined;
  const segments = url.pathname.split("/").filter(Boolean);
  const first = segments[0]?.toLowerCase();
  if (first && SOCIAL_NON_PROFILE_SEGMENTS.has(first)) return undefined;
  let handle: string | undefined;
  if (match.platform === "whatsapp") {
    handle = segments[0];
  } else if (match.platform === "linkedin") {
    handle = segments[1];
  } else if (first) {
    handle = segments[0]?.replace(/^@/, "");
  }
  url.hash = "";
  return { platform: match.platform, url: url.toString(), ...(handle ? { handle } : {}) };
}

/* ------------------------------------------------------------------ health */

const BLOCKED_MARKERS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /just a moment|one moment, please|please wait while your request is being verified/i, reason: "js-challenge" },
  { pattern: /checking your browser|verify you are (?:a )?human|are you a robot/i, reason: "bot-challenge" },
  { pattern: /attention required|access denied|request blocked/i, reason: "access-denied" },
  { pattern: /cf-challenge|challenge-platform|turnstile/i, reason: "cloudflare-challenge" },
  { pattern: /please enable javascript and cookies/i, reason: "bot-challenge" },
];

const PARKED_MARKERS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /domain (?:is )?parked|parked domain|parking page/i, reason: "parked-domain" },
  { pattern: /want a domain name like this/i, reason: "parked-domain" },
  { pattern: /(?:this )?domain (?:name )?(?:is )?for sale|buy this domain/i, reason: "domain-for-sale" },
  { pattern: /namecheap|sedo|godaddy|dan\.com|afternic/i, reason: "domain-marketplace" },
  { pattern: /future home of (?:something|this domain)/i, reason: "parked-domain" },
];

export interface PageHealthInput {
  title?: string;
  text?: string;
  /** Raw HTML, used only for challenge/marketplace marker detection. */
  html?: string;
  statusCode?: number;
}

/**
 * Classify a fetched page. Blocked beats parked beats thin. A 403/401/429 is
 * blocked even with a pretty body; marketplace names alone only count as
 * parked when the page is also thin, so a real site mentioning its registrar
 * in a footer is not misclassified.
 */
export function detectPageHealth(input: PageHealthInput): OssPageHealth {
  const text = cleanText(input.text);
  const haystack = `${input.title ?? ""}\n${text}\n${(input.html ?? "").slice(0, 20_000)}`;
  const reasons: string[] = [];
  const wordCount = text ? text.split(" ").length : 0;

  let isBlocked = false;
  if (input.statusCode !== undefined && [401, 403, 429].includes(input.statusCode)) {
    isBlocked = true;
    reasons.push(`http-${input.statusCode}`);
  }
  // Rich real content beats a vendor marker in a script/footer
  // (ProDent readable page mentioning cloudflare was discarded).
  const richContent = text.length > 1200;
  for (const marker of BLOCKED_MARKERS) {
    if (!richContent && marker.pattern.test(haystack)) {
      isBlocked = true;
      if (!reasons.includes(marker.reason)) reasons.push(marker.reason);
    }
  }

  const loadingCount = (text.match(/\bloading(?:\.\.\.|…)?\b/gi) ?? []).length;
  const isThin =
    text.length < 200 || wordCount < 30 || (loadingCount >= 2 && text.length < 600);
  if (text.length < 200 || wordCount < 30) reasons.push(`thin-text:${text.length}-chars`);
  if (loadingCount >= 2 && text.length < 600) reasons.push("loading-placeholder");

  let isParked = false;
  for (const marker of PARKED_MARKERS) {
    if (!marker.pattern.test(haystack)) continue;
    if (marker.reason === "domain-marketplace" && !isThin) continue;
    isParked = true;
    if (!reasons.includes(marker.reason)) reasons.push(marker.reason);
  }
  if (!cleanText(input.title) && isThin && isParked) reasons.push("empty-title");

  const state: OssPageHealthState = isBlocked
    ? "blocked"
    : isParked
      ? "parked"
      : isThin
        ? "thin"
        : "ok";
  return { state, isBlocked, isParked, isThin, reasons, textLength: text.length, wordCount };
}

/* -------------------------------------------------------------- structured */

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") return cleanText(value) || undefined;
  if (typeof value === "number") return String(value);
  return undefined;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((entry) => asStringArray(entry));
  const single = asString(value);
  return single ? [single] : [];
}

function namedValue(value: unknown): string | undefined {
  return asString(value) ?? asString(asRecord(value)?.name);
}

function addressValue(value: unknown): string | undefined {
  const direct = asString(value);
  if (direct) return direct;
  const record = asRecord(value);
  if (!record) return undefined;
  const parts = [
    "streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry",
  ].flatMap((key) => {
    const part = namedValue(record[key]);
    return part ? [part] : [];
  });
  return parts.length ? parts.join(", ") : undefined;
}

function imageValue(value: unknown, pageUrl: string): string | undefined {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = imageValue(entry, pageUrl);
      if (found) return found;
    }
    return undefined;
  }
  return resolveUrl(asString(value) ?? asString(asRecord(value)?.url), pageUrl);
}

const LOCAL_BUSINESS_HINTS = [
  "localbusiness", "restaurant", "store", "shop", "cafe", "bakery", "hotel",
  "lodging", "health", "clinic", "salon", "spa", "gym", "bar", "foodestablishment",
];

function toEntity(
  record: Record<string, unknown>,
  pageUrl: string,
  section?: string,
): OssStructuredEntity | undefined {
  const types = asStringArray(record["@type"]);
  const type = types[0];
  if (!type) return undefined;
  const offers = (Array.isArray(record.offers) ? record.offers : [record.offers])
    .map(asRecord)
    .find((offer) => offer && (offer.price !== undefined || offer.lowPrice !== undefined));
  const priceRaw = offers?.price ?? offers?.lowPrice ?? record.price;
  const price = typeof priceRaw === "number" ? priceRaw : parseAmount(asString(priceRaw) ?? "");
  const rating = asRecord(record.aggregateRating);
  const entity: OssStructuredEntity = {
    type,
    sameAs: asStringArray(record.sameAs).flatMap((entry) => {
      const resolved = resolveUrl(entry, pageUrl);
      return resolved ? [resolved] : [];
    }),
    openingHours: [
      ...asStringArray(record.openingHours),
      ...(Array.isArray(record.openingHoursSpecification)
        ? record.openingHoursSpecification
        : [record.openingHoursSpecification]
      ).flatMap((spec) => {
        const recordSpec = asRecord(spec);
        if (!recordSpec) return [];
        const days = asStringArray(recordSpec.dayOfWeek)
          .map((day) => day.split("/").pop() ?? day)
          .join(",");
        const opens = asString(recordSpec.opens);
        const closes = asString(recordSpec.closes);
        return opens && closes ? [`${days ? `${days} ` : ""}${opens}-${closes}`] : [];
      }),
    ],
    servesCuisine: asStringArray(record.servesCuisine),
  };
  const name = asString(record.name);
  if (name) entity.name = name;
  const description = asString(record.description);
  if (description) entity.description = truncate(description, 1_000);
  const url = resolveUrl(asString(record.url), pageUrl);
  if (url) entity.url = url;
  const image = imageValue(record.image ?? record.logo, pageUrl);
  if (image) entity.image = image;
  const sku = asString(record.sku ?? record.mpn);
  if (sku) entity.sku = sku;
  const brand = namedValue(record.brand);
  if (brand) entity.brand = brand;
  const category = namedValue(record.category);
  if (category) entity.category = category;
  if (section) entity.section = section;
  if (price !== undefined) entity.price = price;
  const currency = asString(offers?.priceCurrency ?? record.priceCurrency);
  if (currency) entity.currency = currency.toUpperCase();
  const availability = asString(offers?.availability)?.split("/").pop();
  if (availability) entity.availability = availability;
  const address = addressValue(record.address);
  if (address) entity.address = address;
  const telephone = asString(record.telephone);
  if (telephone) entity.telephone = telephone;
  const priceRange = asString(record.priceRange);
  if (priceRange) entity.priceRange = priceRange;
  const ratingValue = Number(rating?.ratingValue);
  if (Number.isFinite(ratingValue) && ratingValue > 0) entity.ratingValue = ratingValue;
  const reviewCount = Number(rating?.reviewCount ?? rating?.ratingCount);
  if (Number.isFinite(reviewCount) && reviewCount > 0) entity.reviewCount = reviewCount;
  return entity;
}

interface StructuredResult {
  entities: OssStructuredEntity[];
  faqs: Array<{ question: string; answer: string }>;
  breadcrumbNames: string[];
}

function collectStructured(jsonLd: unknown[], pageUrl: string): StructuredResult {
  const entities: OssStructuredEntity[] = [];
  const faqs: StructuredResult["faqs"] = [];
  const breadcrumbNames: string[] = [];
  const seen = new Set<object>();

  const walk = (node: unknown, section?: string): void => {
    if (Array.isArray(node)) {
      for (const entry of node) walk(entry, section);
      return;
    }
    const record = asRecord(node);
    if (!record || seen.has(record)) return;
    seen.add(record);
    const types = asStringArray(record["@type"]).map((type) => type.toLowerCase());
    const entity = toEntity(record, pageUrl, section);
    if (entity && (entity.name || entity.price !== undefined || types.includes("organization"))) {
      entities.push(entity);
    }
    if (types.includes("faqpage")) {
      for (const entry of Array.isArray(record.mainEntity) ? record.mainEntity : [record.mainEntity]) {
        const question = asRecord(entry);
        const answer = asString(asRecord(question?.acceptedAnswer)?.text);
        const name = asString(question?.name);
        if (name && answer) faqs.push({ question: name, answer: truncate(cleanText(answer.replace(/<[^>]+>/g, " ")), 1_000) });
      }
    }
    if (types.includes("breadcrumblist")) {
      for (const entry of Array.isArray(record.itemListElement) ? record.itemListElement : []) {
        const name = namedValue(asRecord(entry)?.item) ?? asString(asRecord(entry)?.name);
        if (name) breadcrumbNames.push(name);
      }
    }
    const childSection = types.includes("menusection") ? asString(record.name) ?? section : section;
    for (const value of Object.values(record)) walk(value, childSection);
  };

  for (const block of jsonLd) walk(block);
  return { entities, faqs, breadcrumbNames };
}

function parseJsonLdBlocks(rawBlocks: string[]): unknown[] {
  const blocks: unknown[] = [];
  for (const raw of rawBlocks) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      blocks.push(JSON.parse(trimmed) as unknown);
    } catch {
      // Some CMSs emit trailing commas / comments; one cheap repair attempt.
      try {
        blocks.push(JSON.parse(trimmed.replace(/,\s*([}\]])/g, "$1")) as unknown);
      } catch {
        /* unparseable block: skip, never throw on page content */
      }
    }
  }
  return blocks;
}

/* --------------------------------------------------------------- microdata */

type CheerioRoot = ReturnType<typeof load>;

function microdataValue($: CheerioRoot, element: unknown): string {
  const node = $(element as never);
  const tag = (node.prop("tagName") as string | undefined)?.toLowerCase();
  const value =
    node.attr("content") ??
    (tag === "a" || tag === "area" || tag === "link" ? node.attr("href") : undefined) ??
    (tag === "img" || tag === "source" ? node.attr("src") : undefined) ??
    (tag === "time" ? node.attr("datetime") : undefined) ??
    node.text();
  return cleanText(value);
}

function parseMicrodataItem($: CheerioRoot, element: unknown): OssMicrodataItem {
  const node = $(element as never);
  const item: OssMicrodataItem = { properties: {} };
  const type = node.attr("itemtype")?.trim().split(/\s+/)[0];
  if (type) item.type = type.split("/").pop() ?? type;
  node.find("[itemprop]").each((_, child) => {
    const childNode = $(child);
    // Only direct properties: those whose nearest itemscope ancestor is this item.
    if (childNode.parents("[itemscope]").first().get(0) !== node.get(0)) return;
    const names = (childNode.attr("itemprop") ?? "").trim().split(/\s+/).filter(Boolean);
    const value =
      childNode.attr("itemscope") !== undefined
        ? parseMicrodataItem($, child)
        : microdataValue($, child);
    if (typeof value === "string" && !value) return;
    for (const name of names) {
      (item.properties[name] ??= []).push(value);
    }
  });
  return item;
}

function collectMicrodata($: CheerioRoot): OssMicrodataItem[] {
  const items: OssMicrodataItem[] = [];
  $("[itemscope]").each((_, element) => {
    const node = $(element);
    if (node.parents("[itemscope]").length > 0 && node.attr("itemprop") !== undefined) return;
    if (node.parents("[itemscope]").length > 0) return;
    items.push(parseMicrodataItem($, element));
  });
  return items;
}

function microdataPrices(items: OssMicrodataItem[]): OssPrice[] {
  const prices: OssPrice[] = [];
  const visit = (item: OssMicrodataItem, itemName?: string): void => {
    const name = item.properties.name?.find((value) => typeof value === "string") as string | undefined;
    const priceValues = item.properties.price ?? [];
    const currency = item.properties.priceCurrency?.find(
      (value) => typeof value === "string",
    ) as string | undefined;
    for (const value of priceValues) {
      if (typeof value !== "string") continue;
      const amount = parseAmount(value.replace(/[^\d.,\s]/g, ""));
      if (amount === undefined) continue;
      prices.push({
        amount,
        currency: (currency ?? "").toUpperCase() || "UNKNOWN",
        raw: value,
        context: name ?? itemName ?? "",
        source: "microdata",
      });
    }
    for (const values of Object.values(item.properties)) {
      for (const value of values) {
        if (typeof value !== "string") visit(value, name ?? itemName);
      }
    }
  };
  for (const item of items) visit(item);
  return prices;
}

/* ------------------------------------------------------------ HTML extract */

const GENERIC_NAV_LABELS = new Set([
  "home", "contact", "contact us", "about", "about us", "login", "log in",
  "sign in", "sign up", "register", "account", "my account", "cart", "basket",
  "checkout", "search", "menu", "privacy", "privacy policy", "terms",
  "terms and conditions", "faq", "faqs", "blog", "news", "gallery", "skip to content",
  "order online", "order now", "reservations", "reservation", "book a table",
  "allergen information", "allergens", "find us", "locations", "location",
  "opening hours", "our team", "concept", "our process", "our story", "culture",
  "a la carte", "à la carte", "n/a", "brands", "brand", "pricing", "prices",
  "online booking", "booking", "book a treatment", "book an appointment",
  "patient education", "winter school programme", "school programme",
]);

/**
 * Street address from footer/contact text ("24 South Street, Valletta",
 * "214 Merchant Street, Valletta", "Triq it-Trunciera, Qawra SPB 1234").
 * Location rung: footer/contact/JSON-LD is read before declaring
 * location not captured (fresh-6: missing 5/6 despite footer addresses).
 */
export function extractAddressFromText(text: string): string | undefined {
  const clean = cleanText(text);
  if (!clean) return undefined;
  const street = clean.match(
    /\b\d{1,4}[A-Za-z]?\s+(?:[A-Z][\p{L}'-]+\s+){0,3}?(?:Street|Road|Avenue|Lane|Drive|Square|Place|Triq|Sqaq|Vjal)\b(?:\s+[A-Z][\p{L}'-]+){0,2}(?:,\s*[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,2})?(?:,?\s*[A-Z]{3}\s?\d{4})?/u,
  )?.[0];
  if (street) return street.replace(/\s+/g, " ").trim();
  // Named street without a house number, anchored by locality/postcode:
  // "Paceville Avenue, St Julian's STJ 3103, Malta" (The George footer).
  const namedStreet = clean.match(
    /\b[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,2}\s+(?:Street|Road|Avenue|Lane|Drive|Square|Place)\b,\s*[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,2}(?:,?\s+[A-Z]{3}\s?\d{2,4}(?:,?\s*Malta)?|,\s*Malta)/u,
  )?.[0];
  if (namedStreet) return namedStreet.replace(/\s+/g, " ").trim();
  const triq = clean.match(
    /\b(?:Triq|Sqaq|Vjal)\s+(?:[\p{L}'-]+\s+){0,3}[\p{L}'-]+(?:,\s*[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,2})?(?:,?\s*[A-Z]{3}\s?\d{4})?/u,
  )?.[0];
  if (triq) return triq.replace(/\s+/g, " ").trim();
  // Locality + Malta postcode / country (footer without street):
  // "Valletta VLT 1234", "St Julian's STJ 3103, Malta", "Sliema, Malta".
  const locality = clean.match(
    /\b(?:St\.?\s+)?[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,2}\s+[A-Z]{3}\s?\d{4}(?:,?\s*Malta)?\b|\b(?:St\.?\s+)?[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,2},\s*Malta\b/u,
  )?.[0];
  if (locality && !/^(?:Malta|Visit Malta|Discover Malta)/i.test(locality)) return locality.replace(/\s+/g, " ").trim();
  return undefined;
}

/** Parse one fetched HTML page into onboarding-ready structured fields. */
export function extractHtmlPage(
  html: string,
  pageUrl: string,
  options: ExtractHtmlPageOptions = {},
): OssPageExtraction {
  const maxText = Math.max(500, options.maxTextLength ?? DEFAULT_MAX_TEXT);
  const maxLinks = Math.max(1, options.maxLinks ?? DEFAULT_MAX_LINKS);
  const maxImages = Math.max(0, options.maxImages ?? DEFAULT_MAX_IMAGES);
  const $ = load(html);

  const meta: Record<string, string> = {};
  $("meta").each((_, element) => {
    const node = $(element);
    const key = (node.attr("property") ?? node.attr("name") ?? node.attr("http-equiv"))
      ?.trim()
      .toLowerCase();
    const content = cleanText(node.attr("content"));
    if (key && content && !(key in meta)) meta[key] = content;
  });
  const pickPrefixed = (prefix: string): Record<string, string> =>
    Object.fromEntries(
      Object.entries(meta)
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [key.slice(prefix.length), value]),
    );
  const openGraph = pickPrefixed("og:");
  const twitter = pickPrefixed("twitter:");

  const title = cleanText($("title").first().text()) || openGraph.title || undefined;
  const description = meta.description ?? openGraph.description ?? twitter.description;
  const canonicalUrl = resolveUrl($('link[rel="canonical"]').first().attr("href"), pageUrl);
  const alternates: OssPageExtraction["alternates"] = [];
  $('link[rel="alternate"][hreflang]').each((_, element) => {
    const node = $(element);
    const url = resolveUrl(node.attr("href"), pageUrl);
    const hreflang = node.attr("hreflang")?.trim();
    if (url && hreflang) alternates.push({ hreflang, url });
  });

  const headings: OssPageExtraction["headings"] = [];
  $("h1, h2, h3").each((_, element) => {
    if (headings.length >= 40) return;
    const node = $(element);
    if (node.parents("nav, header, footer").length > 0) return;
    const text = elementText(node);
    const level = Number((node.prop("tagName") as string | undefined)?.slice(1));
    if (text && level >= 1 && level <= 3 && !isJunkSegment(text)) headings.push({ level, text: truncate(text, 300) });
  });

  const linksByUrl = new Map<string, OssLink>();
  const navLinksByUrl = new Map<string, OssLink>();
  const socialByPlatform = new Map<string, OssSocialLink>();
  $("a[href]").each((_, element) => {
    const node = $(element);
    const resolved = resolveUrl(node.attr("href"), pageUrl);
    if (!resolved) return;
    const social = detectSocialLink(resolved);
    if (social && !socialByPlatform.has(social.platform)) {
      socialByPlatform.set(social.platform, social);
    }
    if (!isSameSite(resolved, pageUrl)) return;
    const url = stripTrackingParams(resolved);
    const text = truncate(
      elementText(node) || cleanText(node.attr("aria-label")) || cleanText(node.attr("title")),
      200,
    );
    const inNav = node.parents("nav, header, [role='navigation']").length > 0;
    const rel = node.attr("rel")?.trim() || undefined;
    const existing = linksByUrl.get(url);
    if (!existing) {
      linksByUrl.set(url, { url, text, ...(rel ? { rel } : {}), inNav });
    } else {
      if (text.length > existing.text.length) existing.text = text;
      existing.inNav = existing.inNav || inNav;
    }
    if (inNav && text && !navLinksByUrl.has(url)) {
      navLinksByUrl.set(url, { url, text, ...(rel ? { rel } : {}), inNav: true });
    }
  });
  const links = [...linksByUrl.values()].slice(0, maxLinks);
  const navLinks = [...navLinksByUrl.values()].slice(0, 60);

  const jsonLd = parseJsonLdBlocks(
    $('script[type="application/ld+json"]')
      .map((_, element) => $(element).text())
      .get(),
  );
  const { entities, faqs, breadcrumbNames } = collectStructured(jsonLd, pageUrl);
  const microdata = collectMicrodata($);

  for (const entity of entities) {
    for (const sameAs of entity.sameAs) {
      const social = detectSocialLink(sameAs);
      if (social && !socialByPlatform.has(social.platform)) {
        socialByPlatform.set(social.platform, social);
      }
    }
  }

  const categories: string[] = [];
  const seenCategories = new Set<string>();
  for (const label of [...navLinks.map((link) => link.text), ...breadcrumbNames]) {
    const key = label.toLowerCase();
    if (!label || label.length > 80 || GENERIC_NAV_LABELS.has(key) || isNavActionItem(label) || seenCategories.has(key) || isJunkSegment(label)
      || /\(\s*0\s*\)/.test(label) || /^(?:niet|geen)\b/i.test(label) || /(?:…|\.\.\.)\s*$/.test(label)) {
      continue;
    }
    seenCategories.add(key);
    categories.push(label);
    if (categories.length >= 40) break;
  }

  // Brand hint for logo gate: caller, else og site_name/title —
  // extraction must not run brand-blind (QA 37129be).
  const brandHint = options.brandName ?? openGraph.site_name
    ?? meta["application-name"]
    ?? ($("title").first().text().split(/[|\-–—:]/)[0]?.trim() || undefined);
  const images: OssPageExtraction["images"] = [];
  const seenImages = new Set<string>();
  $("img").each((_, element) => {
    if (images.length >= maxImages) return;
    const node = $(element);
    // Largest srcset candidate, not first-small (QA false-block).
    const srcsetBest = (node.attr("srcset") ?? "").split(",")
      .map((c) => c.trim().split(/\s+/))
      .sort((a, b) => (parseInt(b[1] ?? "0") || 0) - (parseInt(a[1] ?? "0") || 0))[0]?.[0];
    const url = resolveUrl(srcsetBest || node.attr("src") || node.attr("data-src"), pageUrl);
    if (!url || seenImages.has(url)) return;
    const alt = cleanText(node.attr("alt")) || undefined;
    // Logo context gate (fresh 9ce0d50, 4Strength): header/nav/
    // footer marks, logo class/id/alt, and small declared
    // dimensions are brand marks, never draft photos — even when
    // the filename carries no logo token. OLD PATH DISABLED:
    // every <img> collected, first one promoted to hero below.
    const marker = `${node.attr("class") ?? ""} ${node.attr("id") ?? ""} ${alt ?? ""}`;
    const inChrome = node.parents("header, nav, footer, [role='navigation'], [role='banner']").length > 0;
    const declaredW = Number(node.attr("width")) || 0;
    const declaredH = Number(node.attr("height")) || 0;
    const smallDeclared = (declaredW > 0 && declaredW <= 320 && declaredH > 0 && declaredH <= 320)
      || (declaredW > 0 && declaredW <= 160) || (declaredH > 0 && declaredH <= 120);
    // Header hero exception: large photographic header image passes;
    // small logo in header still blocks (QA blanket-chrome false-block).
    const headerHero = inChrome && declaredW >= 800 && declaredH >= 400;
    if ((inChrome && !headerHero) || smallDeclared || isLogoLikeMedia(url, marker, brandHint) || !isUsableMediaUrl(url)) return;
    seenImages.add(url);
    images.push({ url, ...(alt ? { alt: truncate(alt, 200) } : {}) });
  });

  // Location rung first: footer/contact/address blocks are stripped as
  // boilerplate below, but they carry the street address. Capture them
  // (and any JSON-LD address, incl. Dentist/Aquarium/Restaurant types)
  // before stripping.
  const footerText = truncate(cleanText($("footer").text()), 2_000);
  const contactText = truncate(cleanText(
    $("address, [itemprop='address'], [id*='contact' i], [class*='contact' i], [id*='address' i], [class*='address' i], [id*='location' i], [class*='location' i]").text(),
  ), 2_000);
  const structuredAddress = entities.find((entity) => entity.address)?.address;
  // Bot-block metadata rung: challenge pages still carry head metadata
  // (geo/contact locality, og title/description) — location must not
  // come back empty when the head names it. .mt domain = Malta evidence.
  const metaLocality = [meta["geo.placename"], meta["business:contact_data:locality"],
    meta["place:location:latitude"] ? undefined : undefined,
    meta["geo.region"]?.replace(/^MT-?/i, "")]
    .map((v) => v?.trim()).filter(Boolean)[0];
  const metaText = [title, description, openGraph.title, openGraph.description,
    meta["business:contact_data:street_address"], meta["business:contact_data:postal_code"]]
    .filter(Boolean).join(" ");
  let host = ""; try { host = new URL(pageUrl).hostname.toLowerCase(); } catch { /* keep empty */ }
  const addressText = structuredAddress
    ?? extractAddressFromText(contactText)
    ?? extractAddressFromText(footerText)
    ?? extractAddressFromText(metaText)
    ?? (metaLocality ? `${metaLocality}${/malta/i.test(metaLocality) ? "" : ", Malta"}` : undefined)
    ?? extractAddressFromText(cleanText($("body").text()))
    ?? (host.endsWith(".mt") ? "Malta" : undefined);

  // ADR-001 structural blocks are captured BEFORE boilerplate
  // stripping destroys card/menu/testimonial context. Opt-in only:
  // flag OFF never runs this and the extraction shape is unchanged.
  const evidenceBlocks = options.includeEvidenceBlocks
    ? extractEvidenceBlocks($, pageUrl, entities)
    : undefined;

  // Body text last: strip boilerplate, then force block boundaries to spaces
  // (Cheerio's .text() otherwise glues sibling blocks together).
  $(
    "script, style, noscript, svg, iframe, form, button, nav, header, footer, aside, select, input, textarea, [hidden], [aria-hidden='true']",
  ).remove();
  // Cookie-consent / recruitment / utility blocks are never brand facts,
  // wherever they sit in the DOM (Frank Salt Test8 dirty fields).
  $("[id], [class], [aria-label]").each((_, element) => {
    const node = $(element);
    const marker = `${node.attr("id") ?? ""} ${node.attr("class") ?? ""} ${node.attr("aria-label") ?? ""}`;
    if (/cookie|consent|gdpr|recruit|careers?|vacanc|join[-_ ]?(?:our[-_ ]?)?team|newsletter|subscribe/i.test(marker)) node.remove();
  });
  $("br").replaceWith(" ");
  $("p, div, li, h1, h2, h3, h4, h5, h6, tr, td, th, section, article, blockquote, figcaption").append(" ");
  const mainText = cleanText($("main, article, [role='main']").first().text());
  const bodyText = cleanText($("body").text());
  const ossText = htmlToCleanText($("body").html() ?? "");
  const bestText = [mainText.length >= 200 ? mainText : "", ossText, bodyText]
    .sort((a, b) => b.length - a.length)[0] ?? bodyText;
  const text = truncate(stripJunkSegments(bestText), maxText);

  const structuredPrices: OssPrice[] = entities.flatMap((entity) =>
    entity.price !== undefined && entity.name
      ? [{
          amount: entity.price,
          currency: entity.currency ?? "UNKNOWN",
          raw: `${entity.currency ?? ""} ${entity.price}`.trim(),
          context: entity.name ?? "",
          source: "json-ld" as const,
        }]
      : [],
  );
  const prices: OssPrice[] = [];
  const seenPrices = new Set<string>();
  for (const price of [...structuredPrices, ...microdataPrices(microdata), ...extractPricesFromText(text)]) {
    const key = `${price.amount}|${price.currency}|${price.context.toLowerCase()}`;
    if (seenPrices.has(key)) continue;
    seenPrices.add(key);
    prices.push(price);
    if (prices.length >= 200) break;
  }

  const byType = (predicate: (type: string) => boolean): OssStructuredEntity[] =>
    entities.filter((entity) => predicate(entity.type.toLowerCase()));
  const organizations = byType((type) =>
    ["organization", "corporation", "brand", "ngo"].includes(type),
  );
  const siteName =
    openGraph.site_name ?? meta["application-name"] ?? organizations[0]?.name ?? undefined;
  // og/twitter only: images[0] is usually the header logo, and
  // promoting it made the logo the hero/draft photo (4Strength).
  // OLD PATH DISABLED: ?? images[0]?.url fallback.
  const heroCandidate = resolveUrl(openGraph.image ?? twitter.image, pageUrl);
  const heroImage = heroCandidate && isUsableMediaUrl(heroCandidate) && !isLogoLikeMedia(heroCandidate, "", brandHint) ? heroCandidate : undefined;

  return {
    url: pageUrl,
    ...(canonicalUrl ? { canonicalUrl } : {}),
    ...(title ? { title: truncate(title, 300) } : {}),
    ...(description ? { description: truncate(description, 1_000) } : {}),
    ...(siteName ? { siteName } : {}),
    ...(() => {
      const declared = $("html").attr("lang")?.trim();
      const detected = declared ? undefined : detectLanguageFranc(text);
      const language = declared || detected;
      return language ? { language } : {};
    })(),
    ...(heroImage ? { heroImage } : {}),
    meta,
    openGraph,
    twitter,
    alternates,
    headings,
    text,
    footerText,
    ...(addressText ? { addressText } : {}),
    wordCount: text ? text.split(" ").length : 0,
    links,
    navLinks,
    categories,
    socialLinks: [...socialByPlatform.values()],
    images,
    prices,
    jsonLd,
    structured: {
      entities,
      organizations,
      products: byType((type) => type === "product"),
      menuItems: byType((type) => type === "menuitem"),
      localBusinesses: byType((type) =>
        LOCAL_BUSINESS_HINTS.some((hint) => type.includes(hint)),
      ),
      faqs,
    },
    microdata,
    ...(evidenceBlocks?.length ? { evidenceBlocks } : {}),
    health: detectPageHealth({
      title,
      text,
      html,
      ...(options.statusCode !== undefined ? { statusCode: options.statusCode } : {}),
    }),
  };
}

/* ------------------------------------------------ ADR-001 evidence blocks */

/** Page type from URL path only (structural context, not a fact). */
export function evidencePageType(pageUrl: string): EvidencePageType {
  let path = "/";
  try { path = new URL(pageUrl).pathname.toLowerCase(); } catch { /* keep home */ }
  if (path === "/" || path === "") return "home";
  if (/\/(shop|store|cart|checkout|products?)(?:\/|\.|$)/.test(path)) return "shop";
  if (/\/(privacy|terms|policy|policies|cookies?)(?:\/|\.|$)/.test(path)) return "policy";
  if (/\/(book|booking|reserve|reservations?|appointments?)(?:\/|\.|$)/.test(path)) return "booking";
  if (/\/menus?(?:\/|\.|$)/.test(path)) return "menu";
  if (/\/(contact|find-us|location)(?:\/|\.|$)/.test(path)) return "contact";
  if (/\/(about|our-story|story|team)(?:\/|\.|$)/.test(path)) return "about";
  if (/\/(services?|treatments?|spa|wellness|experiences?|dining|rooms?)\/[^/]+/.test(path)) return "service-detail";
  if (/\/(services?|treatments?|our-services|spa|wellness)(?:\/|\.|$)/.test(path)) return "services";
  return "other";
}

function evidenceAction(text: string): EvidenceAction {
  if (/\b(book now|book online|book a|book your|booking)\b/i.test(text)) return "book";
  if (/\b(reserve|reservation)\b/i.test(text)) return "reserve";
  if (/\b(order now|order online)\b/i.test(text)) return "order";
  if (/\b(enquire|inquire|request a viewing)\b/i.test(text)) return "enquire";
  if (/\b(add to cart|buy now|shop now)\b/i.test(text)) return "buy";
  return "none";
}

/**
 * Bounded structural evidence: service/menu cards, headings with
 * description, paragraphs, testimonial/merchandise/policy blocks
 * and structured entities. Short exact excerpts only (title <=80,
 * text <=400, max 60 blocks) with source URL, page/block type and
 * DOM position — never full-page storage. Admission is downstream
 * (domain evidence-first verifier); extraction only preserves
 * context that flat excerpt text used to discard.
 */
export function extractEvidenceBlocks(
  $: CheerioRoot, pageUrl: string,
  entities: readonly OssStructuredEntity[] = [],
): EvidenceBlock[] {
  const pageType = evidencePageType(pageUrl);
  const blocks: EvidenceBlock[] = [];
  const seen = new Set<string>();
  const push = (block: Omit<EvidenceBlock, "sourceUrl" | "pageType" | "position">) => {
    if (blocks.length >= 60) return;
    const title = block.title ? truncate(cleanText(block.title), 80) : undefined;
    const text = truncate(cleanText(block.text), 400);
    if (!text || text.length < 12) return;
    const key = `${block.blockType}|${(title ?? "").toLowerCase()}|${text.toLowerCase().slice(0, 120)}`;
    if (seen.has(key)) return;
    seen.add(key);
    blocks.push({
      ...(title ? { title } : {}),
      text, sourceUrl: pageUrl, pageType,
      blockType: block.blockType, position: blocks.length,
      ...(block.action && block.action !== "none" ? { action: block.action } : {}),
    });
  };
  const markerOf = (node: ReturnType<CheerioRoot>): string => {
    const own = `${node.attr("class") ?? ""} ${node.attr("id") ?? ""}`;
    const ancestors = node.parents("[class], [id]").slice(0, 3)
      .map((_, el) => `${$(el).attr("class") ?? ""} ${$(el).attr("id") ?? ""}`).get().join(" ");
    return `${own} ${ancestors}`;
  };
  const blockTypeFor = (marker: string, fallback: EvidenceBlockType): EvidenceBlockType => {
    if (pageType === "policy" || /policy|terms|privacy/i.test(marker)) return "policy";
    if (/testimonial|review|quote/i.test(marker)) return "testimonial";
    if (pageType === "shop" || /product|shop|store|cart|merchandise/i.test(marker)) return "merchandise";
    if (pageType === "menu" || /menu-item|menu_item|dish/i.test(marker)) return "menu-item";
    return fallback;
  };

  // Cards first (smallest matching container wins, so nested
  // wrappers do not duplicate the same service).
  const cardCandidates: Array<{ title: string; text: string; marker: string }> = [];
  $("article, li, [class*='card' i], [class*='service' i], [class*='treatment' i], [class*='menu-item' i], [class*='product' i], [class*='testimonial' i], [class*='review' i]")
    .each((_, element) => {
      const node = $(element);
      if (node.parents("nav, header, footer, [role='navigation']").length) return;
      const titleNode = node.find("h2, h3, h4, strong").first();
      const title = cleanText(titleNode.text());
      if (!title || title.length > 80) return;
      const full = elementText(node);
      if (full.length < 30 || full.length > 900) return;
      const text = cleanText(full.replace(title, "")).slice(0, 400);
      if (text.length < 20) return;
      cardCandidates.push({ title, text, marker: markerOf(node) });
    });
  cardCandidates
    .sort((a, b) => a.text.length - b.text.length)
    .forEach((card) => push({
      title: card.title, text: card.text,
      blockType: blockTypeFor(card.marker, "service-card"),
      action: evidenceAction(`${card.title} ${card.text}`),
    }));

  // Headings with a following description paragraph.
  $("h2, h3").each((_, element) => {
    const node = $(element);
    if (node.parents("nav, header, footer").length) return;
    const title = cleanText(node.text());
    if (!title || title.length > 80) return;
    if (blocks.some((b) => b.title?.toLowerCase() === title.toLowerCase())) return;
    const next = node.nextAll("p").first();
    const parentP = node.parent().find("p").first();
    const text = cleanText(next.length ? next.text() : parentP.text());
    if (text.length < 40) return;
    push({
      title, text, blockType: blockTypeFor(markerOf(node), "heading"),
      action: evidenceAction(`${title} ${text} ${cleanText(node.parent().find("a, button").text())}`),
    });
  });

  // Structured entities (JSON-LD products/menu items/services).
  for (const entity of entities.slice(0, 30)) {
    if (!entity.name || !entity.description) continue;
    push({
      title: entity.name, text: entity.description,
      blockType: /menuitem/i.test(entity.type) ? "menu-item"
        : /product/i.test(entity.type) && pageType === "shop" ? "merchandise"
        : "structured",
      action: evidenceAction(entity.description),
    });
  }

  // Paragraphs / blockquotes: prose context with block type, so
  // policy/testimonial prose is labelled, not flattened into facts.
  $("main p, article p, [role='main'] p, blockquote, main li, article li").each((_, element) => {
    const node = $(element);
    if (node.parents("nav, header, footer").length) return;
    const text = cleanText(node.text());
    if (text.length < 40 || text.length > 700) return;
    const marker = markerOf(node);
    const isQuote = (node.prop("tagName") as string | undefined)?.toLowerCase() === "blockquote";
    push({
      text,
      blockType: blockTypeFor(marker, isQuote ? "testimonial" : "paragraph"),
      action: evidenceAction(text),
    });
  });
  return blocks;
}

/* ----------------------------------------------------------------- sitemap */

export interface OssSitemapEntry {
  url: string;
  lastmod?: string;
  changefreq?: string;
  priority?: number;
}

export interface OssSitemap {
  kind: "urlset" | "sitemapindex" | "unknown";
  entries: OssSitemapEntry[];
  urls: string[];
  /** Child sitemap URLs, when this is a sitemap index. */
  sitemaps: string[];
}

/** Parse sitemap XML (urlset or index); plain one-URL-per-line text also works. */
export function parseSitemapXml(xml: string, baseUrl?: string): OssSitemap {
  const base = baseUrl ?? "https://example.invalid/";
  if (!xml.includes("<")) {
    const urls = [...new Set(
      xml.split(/\r?\n/).flatMap((line) => {
        const resolved = resolveUrl(line.trim(), base);
        return resolved ? [resolved] : [];
      }),
    )];
    return {
      kind: urls.length ? "urlset" : "unknown",
      entries: urls.map((url) => ({ url })),
      urls,
      sitemaps: [],
    };
  }
  const $ = load(xml, { xmlMode: true });
  const isIndex = $("sitemapindex").length > 0;
  const entries: OssSitemapEntry[] = [];
  const seen = new Set<string>();
  $(isIndex ? "sitemap" : "url").each((_, element) => {
    const node = $(element);
    const url = resolveUrl(cleanText(node.find("loc").first().text()), base);
    if (!url || seen.has(url)) return;
    seen.add(url);
    const entry: OssSitemapEntry = { url };
    const lastmod = cleanText(node.find("lastmod").first().text());
    if (lastmod) entry.lastmod = lastmod;
    const changefreq = cleanText(node.find("changefreq").first().text());
    if (changefreq) entry.changefreq = changefreq;
    const priority = Number(cleanText(node.find("priority").first().text()));
    if (Number.isFinite(priority)) entry.priority = priority;
    entries.push(entry);
  });
  return {
    kind: isIndex ? "sitemapindex" : entries.length || $("urlset").length ? "urlset" : "unknown",
    entries: isIndex ? [] : entries,
    urls: isIndex ? [] : entries.map((entry) => entry.url),
    sitemaps: isIndex ? entries.map((entry) => entry.url) : [],
  };
}

/* ------------------------------------------------------------------ robots */

export interface OssRobotsGroup {
  userAgents: string[];
  rules: Array<{ type: "allow" | "disallow"; path: string }>;
  crawlDelay?: number;
}

export interface OssRobots {
  groups: OssRobotsGroup[];
  sitemaps: string[];
}

export function parseRobotsTxt(text: string): OssRobots {
  const groups: OssRobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: OssRobotsGroup | undefined;
  let currentHasRules = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "sitemap") {
      if (value) sitemaps.push(value);
    } else if (field === "user-agent") {
      if (!current || currentHasRules) {
        current = { userAgents: [], rules: [] };
        groups.push(current);
        currentHasRules = false;
      }
      if (value) current.userAgents.push(value.toLowerCase());
    } else if (current && (field === "allow" || field === "disallow")) {
      current.rules.push({ type: field, path: value });
      currentHasRules = true;
    } else if (current && field === "crawl-delay") {
      const delay = Number(value);
      if (Number.isFinite(delay) && delay >= 0) current.crawlDelay = delay;
      currentHasRules = true;
    }
  }
  return { groups, sitemaps };
}

function robotsPatternMatches(pattern: string, path: string): boolean {
  if (!pattern) return false;
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    `^${body.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}${anchored ? "$" : ""}`,
  );
  return regex.test(path);
}

function applicableGroups(robots: OssRobots, userAgent: string): OssRobotsGroup[] {
  const token = userAgent.toLowerCase().split(/[\s/]/)[0] ?? "*";
  let bestSpecificity = -1;
  let selected: OssRobotsGroup[] = [];
  for (const group of robots.groups) {
    for (const agent of group.userAgents) {
      const matches =
        agent === "*" || (token !== "*" && (token.includes(agent) || agent.includes(token)));
      if (!matches) continue;
      const specificity = agent === "*" ? 0 : agent.length;
      if (specificity > bestSpecificity) {
        bestSpecificity = specificity;
        selected = [group];
      } else if (specificity === bestSpecificity && !selected.includes(group)) {
        selected.push(group);
      }
    }
  }
  return selected;
}

/**
 * Longest matching rule wins, Allow wins ties (RFC 9309). `urlOrPath` may be a
 * full URL or a path. Empty `Disallow:` allows everything.
 */
export function isRobotsAllowed(
  robots: string | OssRobots,
  urlOrPath: string,
  userAgent = "*",
): boolean {
  const parsed = typeof robots === "string" ? parseRobotsTxt(robots) : robots;
  let path = urlOrPath;
  try {
    const url = new URL(urlOrPath);
    path = `${url.pathname}${url.search}`;
  } catch {
    if (!path.startsWith("/")) path = `/${path}`;
  }
  let bestLength = -1;
  let allowed = true;
  for (const group of applicableGroups(parsed, userAgent)) {
    for (const rule of group.rules) {
      if (!rule.path || !robotsPatternMatches(rule.path, path)) continue;
      if (rule.path.length > bestLength || (rule.path.length === bestLength && rule.type === "allow")) {
        bestLength = rule.path.length;
        allowed = rule.type === "allow";
      }
    }
  }
  return allowed;
}

export function isPathDisallowed(
  robots: string | OssRobots,
  urlOrPath: string,
  userAgent = "*",
): boolean {
  return !isRobotsAllowed(robots, urlOrPath, userAgent);
}

export function robotsCrawlDelay(
  robots: string | OssRobots,
  userAgent = "*",
): number | undefined {
  const parsed = typeof robots === "string" ? parseRobotsTxt(robots) : robots;
  return applicableGroups(parsed, userAgent).find((group) => group.crawlDelay !== undefined)
    ?.crawlDelay;
}

/* -------------------------------------------------------------- readability */

const ABOUT_SEGMENTS = new Set([
  "about", "about-us", "aboutus", "our-story", "story", "heritage", "history",
  "our-history", "who-we-are", "the-brand", "our-brand", "about-the-brand",
  "meet-the-team", "our-team", "founder", "founders",
]);

/** True for about/story/heritage-style URLs — the only pages Readability runs on. */
export function isAboutOrStoryUrl(rawUrl: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    pathname = rawUrl;
  }
  return pathname
    .toLowerCase()
    .split("/")
    .filter(Boolean)
    .some((segment) => ABOUT_SEGMENTS.has(segment.replace(/\.(?:html?|php|aspx)$/, "")));
}

export interface OssReadableAbout {
  title?: string;
  text: string;
  excerpt?: string;
  byline?: string;
  siteName?: string;
  length: number;
}

export interface ExtractReadableAboutOptions {
  /** Run even when the URL is not about/story-shaped. Default false. */
  force?: boolean;
  minTextLength?: number;
  maxTextLength?: number;
}

/**
 * Readability extraction, gated to about/story pages (it mangles listings and
 * homepages). Dynamically imports jsdom + @mozilla/readability; returns null
 * when gated out, when the optional deps are unavailable, or when the result
 * is too short to trust — callers fall back to Cheerio text.
 */
export async function extractReadableAboutPage(
  html: string,
  pageUrl: string,
  options: ExtractReadableAboutOptions = {},
): Promise<OssReadableAbout | null> {
  if (!options.force && !isAboutOrStoryUrl(pageUrl)) return null;
  const minTextLength = options.minTextLength ?? 200;
  const maxTextLength = options.maxTextLength ?? DEFAULT_MAX_TEXT;
  try {
    const [{ JSDOM }, { Readability }] = await Promise.all([
      import("jsdom") as Promise<{
        JSDOM: new (
          html: string,
          options: { url: string },
        ) => { window: { document: unknown } };
      }>,
      import("@mozilla/readability") as Promise<{
        Readability: new (document: unknown) => {
          parse: () => {
            title?: string | null;
            textContent?: string | null;
            excerpt?: string | null;
            byline?: string | null;
            siteName?: string | null;
            length?: number | null;
          } | null;
        };
      }>,
    ]);
    // No runScripts/resources options: jsdom stays inert on untrusted HTML.
    const document = new JSDOM(html, { url: pageUrl }).window.document;
    const article = new Readability(document).parse();
    const text = truncate(cleanText(article?.textContent), maxTextLength);
    if (!article || text.length < minTextLength) return null;
    return {
      ...(cleanText(article.title) ? { title: cleanText(article.title) } : {}),
      text,
      ...(cleanText(article.excerpt) ? { excerpt: truncate(cleanText(article.excerpt), 500) } : {}),
      ...(cleanText(article.byline) ? { byline: cleanText(article.byline) } : {}),
      ...(cleanText(article.siteName) ? { siteName: cleanText(article.siteName) } : {}),
      length: text.length,
    };
  } catch {
    return null;
  }
}
