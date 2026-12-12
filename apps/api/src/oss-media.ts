/**
 * OSS media helpers (Tier-1): Satori+Sharp post cards, Tesseract OCR menu
 * price extraction, and an OpenStreetMap Nominatim client.
 *
 * satori / sharp / tesseract.js are loaded with dynamic imports so this
 * module (and its pure parsers / element tree) can be imported and tested
 * without those heavy optional dependencies installed. Callers that render
 * or OCR must install them; tests inject fakes instead.
 */
import { createHash } from "node:crypto";

// ---------------------------------------------------------------------------
// 1. Satori + Sharp post card (1080x1350 JPEG)
// ---------------------------------------------------------------------------

export const POST_CARD_WIDTH = 1080;
export const POST_CARD_HEIGHT = 1350;

export interface PostCardFont {
  name: string;
  /** Raw font file bytes (TTF/OTF/WOFF). Required — Satori has no system fonts. */
  data: ArrayBuffer | Uint8Array;
  weight?: number;
  style?: "normal" | "italic";
}

export interface PostCardInput {
  brandName: string;
  headline: string;
  body?: string;
  cta?: string;
  eyebrow?: string;
  /** Hex colours; invalid values fall back to the defaults. */
  background?: string;
  foreground?: string;
  accent?: string;
  /** At least one font with non-empty data is required. */
  fonts: readonly PostCardFont[];
}

export interface SatoriElement {
  type: string;
  props: {
    style: Record<string, string | number>;
    children?: SatoriElement | SatoriElement[] | string;
  };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const colour = (value: string | undefined, fallback: string) =>
  value && HEX.test(value) ? value : fallback;

/** Collapse whitespace and hard-truncate so copy can never overflow the card. */
export function clampCopy(value: string | undefined, maxChars: number): string {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function el(
  style: Record<string, string | number>,
  children?: SatoriElement | SatoriElement[] | string,
): SatoriElement {
  // boxSizing on every node: padding must never push a box past the canvas.
  return { type: "div", props: { style: { boxSizing: "border-box", ...style }, children } };
}

const textBox = (style: Record<string, string | number>, text: string): SatoriElement =>
  el(
    {
      display: "flex",
      flexShrink: 1,
      minWidth: 0,
      maxWidth: "100%",
      overflow: "hidden",
      overflowWrap: "break-word",
      wordBreak: "break-word",
      ...style,
    },
    text,
  );

/**
 * Pure element tree for the post card. Exported separately from rendering so
 * layout/overflow invariants are unit-testable without Satori installed.
 */
export function buildPostCardElement(input: Omit<PostCardInput, "fonts"> & { fontFamily?: string }): SatoriElement {
  const bg = colour(input.background, "#faf7f2");
  const fg = colour(input.foreground, "#1c1a17");
  const accent = colour(input.accent, "#c2410c");
  const fontFamily = input.fontFamily?.trim() || "sans-serif";

  const brand = clampCopy(input.brandName, 48) || "Brand";
  const eyebrow = clampCopy(input.eyebrow, 48);
  const headline = clampCopy(input.headline, 110) || brand;
  const body = clampCopy(input.body, 260);
  const cta = clampCopy(input.cta, 64);
  // Shrink the headline as it grows instead of letting it spill.
  const headlineSize = headline.length <= 36 ? 96 : headline.length <= 70 ? 76 : 60;

  const children: SatoriElement[] = [
    el({ display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", width: "100%", minWidth: 0 }, [
      textBox({ fontSize: 34, fontWeight: 700, letterSpacing: 1, color: fg }, brand),
      ...(eyebrow
        ? [textBox({ fontSize: 26, fontWeight: 600, letterSpacing: 3, color: accent, textTransform: "uppercase" }, eyebrow)]
        : []),
    ]),
    el({ display: "flex", width: 120, height: 10, borderRadius: 5, backgroundColor: accent, flexShrink: 0 }),
    el({ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", width: "100%", minWidth: 0, overflow: "hidden" }, [
      textBox(
        { fontSize: headlineSize, fontWeight: 800, lineHeight: 1.08, color: fg, maxHeight: 560 },
        headline,
      ),
      ...(body
        ? [textBox({ fontSize: 40, lineHeight: 1.35, color: fg, opacity: 0.82, marginTop: 36, maxHeight: 330 }, body)]
        : []),
    ]),
    ...(cta
      ? [
          el(
            {
              display: "flex",
              alignSelf: "flex-start",
              maxWidth: "100%",
              overflow: "hidden",
              backgroundColor: accent,
              borderRadius: 999,
              paddingTop: 22,
              paddingBottom: 22,
              paddingLeft: 44,
              paddingRight: 44,
              flexShrink: 0,
            },
            textBox({ fontSize: 36, fontWeight: 700, color: "#ffffff" }, cta),
          ),
        ]
      : []),
  ];

  return el(
    {
      display: "flex",
      flexDirection: "column",
      width: POST_CARD_WIDTH,
      height: POST_CARD_HEIGHT,
      overflow: "hidden",
      backgroundColor: bg,
      color: fg,
      fontFamily,
      paddingTop: 84,
      paddingBottom: 84,
      paddingLeft: 84,
      paddingRight: 84,
      gap: 40,
    },
    children,
  );
}

export interface RenderedPostCard {
  bytes: Buffer;
  contentType: "image/jpeg";
  width: typeof POST_CARD_WIDTH;
  height: typeof POST_CARD_HEIGHT;
  sha256: string;
}

type SatoriFn = (
  element: SatoriElement,
  options: { width: number; height: number; fonts: { name: string; data: ArrayBuffer; weight?: number; style?: string }[] },
) => Promise<string>;
type SharpFn = (input: Buffer) => {
  resize: (w: number, h: number) => ReturnType<SharpFn>;
  flatten: (o: { background: string }) => ReturnType<SharpFn>;
  jpeg: (o: { quality: number }) => { toBuffer: () => Promise<Buffer> };
};

async function dynamicImport(specifier: string): Promise<Record<string, unknown>> {
  try {
    return (await import(specifier)) as Record<string, unknown>;
  } catch {
    throw new Error(`oss-media: optional dependency "${specifier}" is not installed`);
  }
}

const toArrayBuffer = (data: ArrayBuffer | Uint8Array): ArrayBuffer =>
  data instanceof ArrayBuffer
    ? data
    : (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);

/**
 * Render a 1080x1350 JPEG post card. A font buffer is required (Satori
 * cannot use system fonts); `deps` lets tests inject fake satori/sharp.
 */
export async function renderPostCardJpeg(
  input: PostCardInput,
  deps: { satori?: SatoriFn; sharp?: SharpFn } = {},
): Promise<RenderedPostCard> {
  const fonts = (input.fonts ?? []).filter((f) => f?.name?.trim() && f.data && f.data.byteLength > 0);
  if (fonts.length === 0) {
    throw new Error("oss-media: renderPostCardJpeg requires at least one font with a non-empty data buffer");
  }
  const load = async <T>(name: string): Promise<T> => {
    const mod = await dynamicImport(name);
    return (mod.default ?? mod) as T;
  };
  const satori = deps.satori ?? (await load<SatoriFn>("satori"));
  const sharp = deps.sharp ?? (await load<SharpFn>("sharp"));

  const element = buildPostCardElement({ ...input, fontFamily: fonts[0]!.name });
  const svg = await satori(element, {
    width: POST_CARD_WIDTH,
    height: POST_CARD_HEIGHT,
    fonts: fonts.map((f) => ({
      name: f.name,
      data: toArrayBuffer(f.data),
      weight: f.weight ?? 400,
      style: f.style ?? "normal",
    })),
  });
  const bytes = await sharp(Buffer.from(svg))
    .resize(POST_CARD_WIDTH, POST_CARD_HEIGHT)
    .flatten({ background: colour(input.background, "#faf7f2") })
    .jpeg({ quality: 90 })
    .toBuffer();
  return {
    bytes,
    contentType: "image/jpeg",
    width: POST_CARD_WIDTH,
    height: POST_CARD_HEIGHT,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

// ---------------------------------------------------------------------------
// 2. Tesseract OCR wrapper + menu price line parser
// ---------------------------------------------------------------------------

export interface OcrResult {
  text: string;
  confidence?: number;
}

/** Injected recognizer for tests; production default dynamically loads tesseract.js. */
export type OcrRecognizer = (
  image: Uint8Array | string,
  lang: string,
) => Promise<OcrResult | string>;

async function tesseractRecognize(image: Uint8Array | string, lang: string): Promise<OcrResult> {
  const mod = await dynamicImport("tesseract.js");
  const api = (mod.default ?? mod) as {
    createWorker?: (lang: string) => Promise<{
      recognize: (img: unknown) => Promise<{ data: { text: string; confidence?: number } }>;
      terminate: () => Promise<void>;
    }>;
    recognize?: (img: unknown, lang: string) => Promise<{ data: { text: string; confidence?: number } }>;
  };
  const input = typeof image === "string" ? image : Buffer.from(image);
  if (api.createWorker) {
    const worker = await api.createWorker(lang);
    try {
      const { data } = await worker.recognize(input);
      return { text: data.text ?? "", confidence: data.confidence };
    } finally {
      await worker.terminate().catch(() => undefined);
    }
  }
  if (api.recognize) {
    const { data } = await api.recognize(input, lang);
    return { text: data.text ?? "", confidence: data.confidence };
  }
  throw new Error("oss-media: tesseract.js exposes neither createWorker nor recognize");
}

export async function recognizeText(
  image: Uint8Array | string,
  options: { lang?: string; recognizer?: OcrRecognizer } = {},
): Promise<OcrResult> {
  const lang = options.lang?.trim() || "eng";
  const result = options.recognizer
    ? await options.recognizer(image, lang)
    : await tesseractRecognize(image, lang);
  return typeof result === "string" ? { text: result } : { text: result.text ?? "", confidence: result.confidence };
}

export interface PriceProvenance {
  /** Where the price was seen, e.g. "instagram", "bolt", "in-store-menu". Required. */
  channel: string;
  /** When it was observed: ISO date or datetime. Required — a price without
   *  channel + date is not evidence and is rejected. */
  observedAt: string;
  source?: string;
}

export interface MenuPriceItem {
  name: string;
  amount: number;
  amountMinor: number;
  currency: string;
  priceText: string;
  rawLine: string;
  channel: string;
  observedAt: string;
  source?: string;
}

function requireProvenance(provenance: PriceProvenance): Required<Omit<PriceProvenance, "source">> & { source?: string } {
  const channel = provenance?.channel?.trim();
  if (!channel) throw new Error("oss-media: menu prices require provenance.channel");
  const raw = provenance?.observedAt?.trim();
  const parsed = raw ? new Date(raw) : new Date(Number.NaN);
  if (!raw || Number.isNaN(parsed.getTime())) {
    throw new Error("oss-media: menu prices require a valid provenance.observedAt date");
  }
  // Date-only input stays date-only; datetimes normalise to ISO.
  const observedAt = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : parsed.toISOString();
  return { channel, observedAt, source: provenance.source?.trim() || undefined };
}

const SYMBOL_CURRENCY: Record<string, string> = { "€": "EUR", $: "USD", "£": "GBP" };
// €11.99 | € 10 | 11,99 € | EUR 10.50 | 10.50 EUR  (amount: 1.234,56 / 1,234.56 / 11,99 / 10)
const AMOUNT = String.raw`\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?`;
const PRICE_RE = new RegExp(
  String.raw`(?:(?<sym1>[€$£])\s*(?<amt1>${AMOUNT})|(?<code1>EUR|USD|GBP)\s*(?<amt2>${AMOUNT})|(?<amt3>${AMOUNT})\s*(?<sym2>[€$£])|(?<amt4>${AMOUNT})\s*(?<code2>EUR|USD|GBP))`,
  "gi",
);
const NON_ITEM = /^(total|subtotal|sub-total|vat|tax|service charge|delivery( fee)?|grand total)\b/i;

function parseAmount(raw: string): number | null {
  let s = raw.replace(/\s/g, "");
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Last separator is the decimal point, the other groups thousands.
    const decimal = lastDot > lastComma ? "." : ",";
    s = s.split(decimal === "." ? "," : ".").join("").replace(decimal, ".");
  } else if (lastComma >= 0) {
    s = /,\d{2}$/.test(s) ? s.replace(",", ".") : s.split(",").join("");
  } else if (lastDot >= 0 && !/\.\d{2}$/.test(s)) {
    s = s.split(".").join("");
  }
  const value = Number(s);
  return Number.isFinite(value) && value > 0 ? value : null;
}

const cleanName = (raw: string) =>
  raw
    .replace(/[.…·•\-–—_]{2,}/g, " ") // dotted leaders / rules
    .replace(/^[\s\-–—•·*#>]+|[\s\-–—•·:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Parse menu price lines from OCR (or any) text. Only lines with an explicit
 * currency are accepted; the last price on a line wins (menu convention).
 * Every item carries the channel/date provenance it was observed under, so
 * e.g. an Instagram price is never silently reused as a delivery-app price.
 */
export function parseMenuPriceLines(text: string, provenance: PriceProvenance): MenuPriceItem[] {
  const prov = requireProvenance(provenance);
  const items: MenuPriceItem[] = [];
  for (const rawLine of (text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const matches = [...line.matchAll(PRICE_RE)];
    const match = matches.at(-1);
    if (!match?.groups) continue;
    const g = match.groups;
    const amountRaw = g.amt1 ?? g.amt2 ?? g.amt3 ?? g.amt4 ?? "";
    const currency = g.sym1 || g.sym2 ? SYMBOL_CURRENCY[(g.sym1 ?? g.sym2)!]! : (g.code1 ?? g.code2)!.toUpperCase();
    const amount = parseAmount(amountRaw);
    const name = cleanName(line.slice(0, match.index));
    if (amount === null || name.replace(/[^A-Za-zÀ-ÿ]/g, "").length < 2 || NON_ITEM.test(name)) continue;
    items.push({
      name,
      amount,
      amountMinor: Math.round(amount * 100),
      currency,
      priceText: match[0].trim(),
      rawLine: line,
      channel: prov.channel,
      observedAt: prov.observedAt,
      ...(prov.source ? { source: prov.source } : {}),
    });
  }
  return items;
}

/** OCR an image (injected recognizer in tests) and parse its menu prices. */
export async function extractMenuPrices(
  image: Uint8Array | string,
  provenance: PriceProvenance,
  options: { lang?: string; recognizer?: OcrRecognizer } = {},
): Promise<{ items: MenuPriceItem[]; ocr: OcrResult }> {
  requireProvenance(provenance); // fail before spending OCR work
  const ocr = await recognizeText(image, options);
  return { items: parseMenuPriceLines(ocr.text, provenance), ocr };
}

// ---------------------------------------------------------------------------
// 3. OpenStreetMap Nominatim client (1 req/s, cached, attributed)
// ---------------------------------------------------------------------------

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors";
export const OSM_ATTRIBUTION_URL = "https://www.openstreetmap.org/copyright";
/** Nominatim usage policy: absolute maximum 1 request per second. */
export const NOMINATIM_MIN_INTERVAL_MS = 1000;

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export interface OsmPlace {
  osmType?: string;
  osmId?: number;
  displayName: string;
  lat: number;
  lon: number;
  /** Nominatim `class` (jsonv2 `category`) and `type`, e.g. amenity/restaurant. */
  category?: string;
  type?: string;
  address?: Record<string, string>;
  /** True when an expectedCategory was given and this place is not of it. */
  categoryMismatch: boolean;
  expectedCategory?: string;
}

export interface OsmSearchResult {
  query: string;
  places: OsmPlace[];
  attribution: typeof OSM_ATTRIBUTION;
  attributionUrl: typeof OSM_ATTRIBUTION_URL;
  cached: boolean;
  fetchedAt: string;
}

// Expected category -> accepted Nominatim class/type values.
const CATEGORY_SYNONYMS: Record<string, string[]> = {
  restaurant: ["restaurant", "fast_food", "food_court", "cafe"],
  cafe: ["cafe", "coffee_shop", "restaurant"],
  bar: ["bar", "pub", "biergarten"],
  hotel: ["hotel", "hostel", "guest_house", "motel", "apartment"],
  shop: ["shop", "retail", "supermarket", "convenience", "mall", "department_store"],
  salon: ["hairdresser", "beauty", "salon"],
  clinic: ["clinic", "doctors", "dentist", "hospital", "pharmacy"],
  gym: ["fitness_centre", "gym", "sports_centre"],
};

const normaliseCategory = (v: string) => v.trim().toLowerCase().replace(/[\s-]+/g, "_");

export function isCategoryMismatch(
  place: { category?: string; type?: string },
  expectedCategory?: string,
): boolean {
  if (!expectedCategory?.trim()) return false;
  const expected = normaliseCategory(expectedCategory);
  const accepted = new Set([expected, ...(CATEGORY_SYNONYMS[expected] ?? [])]);
  const actual = [place.category, place.type].filter(Boolean).map((v) => normaliseCategory(v!));
  return !actual.some((v) => accepted.has(v));
}

interface NominatimRow {
  osm_type?: string;
  osm_id?: number;
  display_name?: string;
  lat?: string;
  lon?: string;
  class?: string;
  category?: string;
  type?: string;
  address?: Record<string, string>;
}

export class OsmNominatimClient {
  readonly #fetch: FetchLike;
  readonly #userAgent: string;
  readonly #baseUrl: string;
  readonly #minIntervalMs: number;
  readonly #cacheTtlMs: number;
  readonly #now: () => number;
  readonly #sleep: (ms: number) => Promise<void>;
  readonly #cache = new Map<string, { expiresAt: number; result: OsmSearchResult }>();
  readonly #inflight = new Map<string, Promise<OsmSearchResult>>();
  #queue: Promise<unknown> = Promise.resolve();
  #lastRequestAt = Number.NEGATIVE_INFINITY;

  constructor(options: {
    /** Injected fetch (tests must not hit the real Nominatim). */
    fetch: FetchLike;
    /** Required by the Nominatim usage policy; identify the app + contact. */
    userAgent: string;
    baseUrl?: string;
    /** Defaults to the policy maximum of 1 req/s; values below are clamped up. */
    minIntervalMs?: number;
    cacheTtlMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  }) {
    if (typeof options?.fetch !== "function") throw new Error("oss-media: OsmNominatimClient requires an injected fetch");
    if (!options.userAgent?.trim()) throw new Error("oss-media: OsmNominatimClient requires a userAgent (Nominatim policy)");
    this.#fetch = options.fetch;
    this.#userAgent = options.userAgent.trim();
    this.#baseUrl = (options.baseUrl ?? "https://nominatim.openstreetmap.org").replace(/\/$/, "");
    this.#minIntervalMs = Math.max(NOMINATIM_MIN_INTERVAL_MS, options.minIntervalMs ?? NOMINATIM_MIN_INTERVAL_MS);
    this.#cacheTtlMs = options.cacheTtlMs ?? 24 * 60 * 60 * 1000;
    this.#now = options.now ?? Date.now;
    this.#sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async search(
    query: string,
    options: { expectedCategory?: string; limit?: number; countryCodes?: string; language?: string } = {},
  ): Promise<OsmSearchResult> {
    const q = query?.trim();
    if (!q) throw new Error("oss-media: Nominatim search requires a non-empty query");
    const limit = Math.min(10, Math.max(1, Math.trunc(options.limit ?? 5)));
    const key = JSON.stringify([q.toLowerCase(), options.expectedCategory ?? "", limit, options.countryCodes ?? "", options.language ?? ""]);

    const hit = this.#cache.get(key);
    if (hit && hit.expiresAt > this.#now()) {
      return { ...structuredClone(hit.result), cached: true };
    }
    const pending = this.#inflight.get(key);
    if (pending) return structuredClone(await pending);

    const run = this.#enqueue(async () => {
      const params = new URLSearchParams({ q, format: "jsonv2", addressdetails: "1", limit: String(limit) });
      if (options.countryCodes) params.set("countrycodes", options.countryCodes);
      const response = await this.#fetch(`${this.#baseUrl}/search?${params}`, {
        headers: {
          "User-Agent": this.#userAgent,
          Accept: "application/json",
          ...(options.language ? { "Accept-Language": options.language } : {}),
        },
      });
      if (!response.ok) throw new Error(`oss-media: Nominatim search failed with HTTP ${response.status}`);
      const rows = (await response.json()) as NominatimRow[];
      if (!Array.isArray(rows)) throw new Error("oss-media: Nominatim returned a non-array response");
      const places: OsmPlace[] = rows.flatMap((row) => {
        const lat = Number(row.lat);
        const lon = Number(row.lon);
        if (!row.display_name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
        const category = row.category ?? row.class;
        return [
          {
            osmType: row.osm_type,
            osmId: row.osm_id,
            displayName: row.display_name,
            lat,
            lon,
            category,
            type: row.type,
            address: row.address,
            categoryMismatch: isCategoryMismatch({ category, type: row.type }, options.expectedCategory),
            ...(options.expectedCategory ? { expectedCategory: options.expectedCategory } : {}),
          },
        ];
      });
      const result: OsmSearchResult = {
        query: q,
        places,
        attribution: OSM_ATTRIBUTION,
        attributionUrl: OSM_ATTRIBUTION_URL,
        cached: false,
        fetchedAt: new Date(this.#now()).toISOString(),
      };
      this.#cache.set(key, { expiresAt: this.#now() + this.#cacheTtlMs, result: structuredClone(result) });
      return result;
    });
    this.#inflight.set(key, run);
    try {
      return structuredClone(await run);
    } finally {
      this.#inflight.delete(key);
    }
  }

  /** Serialise network calls and enforce the minimum interval between them. */
  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(async () => {
      const wait = this.#lastRequestAt + this.#minIntervalMs - this.#now();
      if (wait > 0) await this.#sleep(wait);
      this.#lastRequestAt = this.#now();
      return task();
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }
}
