import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import type { PublicBrandReference, PublicBrandReferenceReader } from "@kairo/domain/brand-brain-bootstrap";
import { isNavActionItem } from "@kairo/domain/brand-field-cleanup";
import { isLogoLikeMedia, isUsableMediaUrl } from "@kairo/domain/extraction-quality-gate";
import { extractAddressFromText, extractHtmlPage, truncateAtWordBoundary } from "./oss-extraction";
import { isBotShell, locationFromDomain } from "@kairo/domain/final-fix";
import { blockedAlternatePaths, diagnoseBlocked, robotsAllowedPaths, salvageStructuredEvidence } from "@kairo/domain/blocked-crawler";
import { defuddleShadow, detectLanguageVote, findLocalitiesSync, stripJunkSegments, validateOffers } from "./oss-clean-fields";
/* ADR-001 evidence-first (flag default OFF): structural blocks +
   discarded service-subpage recovery. Flag OFF = 13951e3 parity:
   no blocks captured, enrichment filters unchanged. */
import { evidenceFirstConfigFromEnv } from "@kairo/domain/semantic-evidence-config";

export type PublicBrandReferenceFailureKind =
  | "unsafe-target"
  | "unavailable"
  | "timeout"
  | "too-large"
  | "unsupported-content"
  | "invalid-response"
  | "blocked-site";

export class PublicBrandReferenceError extends Error {
  readonly code = "public_brand_reference_error";
  constructor(readonly kind: PublicBrandReferenceFailureKind, message: string) {
    super(message);
    this.name = "PublicBrandReferenceError";
  }
}

export interface ResolvedAddress { address: string; family: 4 | 6 }
export interface PublicBrandReferenceTransportRequest {
  url: URL;
  address: string;
  family: 4 | 6;
  timeoutMs: number;
  maxBytes: number;
  headers?: Record<string, string>;
}
export interface PublicBrandReferenceTransportResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: Buffer | string;
  truncated?: boolean;
}

type ResolveHost = (hostname: string) => Promise<ResolvedAddress[]>;
type Transport = (request: PublicBrandReferenceTransportRequest) => Promise<PublicBrandReferenceTransportResponse>;

export interface PublicBrandReferenceHttpReaderOptions {
  resolveHost?: ResolveHost;
  transport?: Transport;
  now?: () => Date;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  includePublicPageMetadata?: boolean;
  /** ADR-001 override for tests/operators; default env flag OFF. */
  evidenceFirstEnabled?: boolean;
}

const MAX_EXCERPT = 12_000;
// Excerpt/title/summary caps cut at word boundaries (fresh7457r2:
// .slice(0, MAX_EXCERPT) left mid-word fragments stored as facts).
// OLD PATH DISABLED: raw .slice() on excerpt text.
const MAX_PDF_INFLATED_STREAM = 1_000_000;

export class PublicBrandReferenceHttpReader implements PublicBrandReferenceReader {
  private readonly resolveHost: ResolveHost;
  private readonly transport: Transport;
  private readonly now: () => Date;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly maxRedirects: number;
  private readonly includePublicPageMetadata: boolean;
  private readonly evidenceFirstOverride?: boolean;
  private readonly robotsCache = new Map<string, {
    expiresAt: number;
    allowed: Promise<((path: string) => boolean) | null>;
  }>();

  constructor(options: PublicBrandReferenceHttpReaderOptions = {}) {
    this.resolveHost = options.resolveHost ?? resolvePublicHost;
    this.transport = options.transport ?? nodeTransport;
    this.now = options.now ?? (() => new Date());
    this.timeoutMs = boundedInteger(options.timeoutMs ?? 7_000, 500, 20_000, "timeoutMs");
    this.maxBytes = boundedInteger(options.maxBytes ?? 2_000_000, 8_000, 5_000_000, "maxBytes");
    this.includePublicPageMetadata = options.includePublicPageMetadata === true;
    this.evidenceFirstOverride = options.evidenceFirstEnabled;
    this.maxRedirects = boundedInteger(options.maxRedirects ?? 2, 0, 5, "maxRedirects");
  }

  private evidenceFirst(): boolean {
    return this.evidenceFirstOverride ?? evidenceFirstConfigFromEnv().enabled;
  }

  async read(input: string): Promise<PublicBrandReference> {
    const startedAt = Date.now();
    try {
      const ref = await this.readUrl(normalizeUrl(input), 0);
      // Thin JS shell (Flutter/SPA): homepage excerpt is not brand
      // evidence. Try robots-allowed alternates and merge; keep the
      // shell only if nothing better reads.
      if (ref.excerpt.trim().length < 120 && !ref.summary) {
        const alt = await this.readAlternate(input).catch(() => undefined);
        if (alt && alt.excerpt.length > ref.excerpt.length) return alt;
      }
      // Subpage price/media enrichment (gaps3): a readable homepage
      // alone often has no price and one og image; pricing/menu/
      // treatments/listings/gallery live on same-host subpages.
      // OLD PATH DISABLED: homepage-only extraction, subpages only
      // when blocked/thin — price/media stayed Unknown/sample.
      return await this.enrichSubpages(input, ref).catch(() => ref);
    } catch (error) {
      /* OLD PATH DISABLED 2026-12-20 — single-fetch then manual dead
         end preserved recoverable, do not delete:
      if (error instanceof PublicBrandReferenceError && (error.kind === "timeout" || error.kind === "unavailable")) {
        return this.readUrl(normalizeUrl(input), 0);
      }
      throw error;
      */
      if (error instanceof PublicBrandReferenceError
        && ["timeout", "unavailable", "blocked-site"].includes(error.kind)) {
        const alt = await this.readAlternate(input).catch(() => undefined);
        if (alt) return alt;
        /* No full re-read after a slow failure (permanent regression
           timeout stack): retry only a fast transient failure.
           OLD PATH DISABLED: unconditional 400ms + full re-read. */
        if (error.kind === "unavailable" && Date.now() - startedAt < 3_000) {
          await new Promise((r) => setTimeout(r, 400));
          return this.readUrl(normalizeUrl(input), 0);
        }
      }
      throw error;
    }
  }

  /** Alternate evidence: robots-allowed sitemap-discovered + default
   *  same-host paths, merged (contact/about/services/pricing), each
   *  labelled Suggested. Unreadable robots (challenge) => no
   *  alternate crawling guessed-allowed. Challenge never bypassed. */
  private async readAlternate(input: string): Promise<PublicBrandReference | undefined> {
    const base = normalizeUrl(input);
    const allowed = await this.robotsAllowed(base);
    if (!allowed) return undefined;
    let sitemapUrls: string[] = [];
    if (allowed("/sitemap.xml")) {
      try {
        const sm = await this.readUrl(new URL("/sitemap.xml", base), 0);
        sitemapUrls = [...sm.excerpt.matchAll(/https?:\/\/[^\s<]+/g)].map((m) => m[0]);
      } catch { /* sitemap optional */ }
    }
    /* Parallel alternate attempts, partial return (timeout stack fix).
       OLD PATH DISABLED: sequential attempts stacking 7s each. */
    const alternatePaths = blockedAlternatePaths(input, sitemapUrls)
      .filter((path) => { try { return allowed(new URL(path).pathname); } catch { return false; } })
      .slice(0, 8);
    const alternateSettled = await Promise.allSettled(alternatePaths.map((path) => this.readUrl(new URL(path), 0)));
    const usable = alternateSettled.flatMap((result) =>
      result.status === "fulfilled" && !isBotShell(result.value.excerpt)
        && result.value.excerpt.trim().length >= 120 ? [result.value] : []).slice(0, 3);
    if (!usable.length) return undefined;
    const loc = locationFromDomain(input);
    // Merge typed extraction too (offers/images/products), not just
    // excerpt text. OLD PATH DISABLED: first alternate's extraction
    // only, pricing/gallery subpage offers/photos dropped.
    const mergedRef = mergeReferenceExtraction(usable[0]!, usable.slice(1));
    return { ...mergedRef, excerpt: truncateAtWordBoundary(`Suggested alternate evidence (homepage blocked/thin; owner must confirm). ${loc ? `Location: ${loc}. ` : ""}${mergedRef.excerpt}`, MAX_EXCERPT) };
  }

  /** Bounded same-host subpage enrichment for price/media: only
   *  when the homepage lacks offers or has <2 real images, only
   *  homepage-linked pricing/menu/treatments/listings/gallery
   *  paths (plus bounded defaults when no such link exists),
   *  robots-allowed, max 3 usable / 5 attempts. Each subpage offer
   *  keeps channel+date; listing prices stay isolated downstream;
   *  real og/hero/gallery media merges before sample/placeholder. */
  private async enrichSubpages(input: string, ref: PublicBrandReference): Promise<PublicBrandReference> {
    // Thin shells already went through alternate crawling above;
    // enrichment is for readable homepages missing price/media.
    if (ref.excerpt.trim().length < 120) return ref;
    const images = ref.extraction?.images ?? [];
    // Targeted: enrich only missing services/photos evidence.
    // Missing price never triggers a pricing crawl — owner is asked.
    const hasServices = (ref.extraction?.products?.length ?? 0) > 0
      || /\b(?:services|treatments|rooms|menu|dining)\b/i.test(ref.excerpt);
    /* ADR-001 P1 (flag ON): a generic "services" word on the
       homepage no longer discards linked service subpages — the
       unknown services live there. Enrichment still stops when
       the homepage already carries >=3 structural service blocks
       and >=2 images. OLD PATH (flag OFF) preserved above. */
    const structuralServices = (ref.extraction?.evidenceBlocks ?? [])
      .filter((b) => ["service-card", "menu-item", "structured"].includes(b.blockType)).length;
    if (this.evidenceFirst()
      ? structuralServices >= 3 && images.length >= 2
      : hasServices && images.length >= 2) return ref;
    const base = normalizeUrl(input);
    const paths = subpageEnrichmentPaths(input, ref.links ?? [], {
      evidenceFirst: this.evidenceFirst(),
    });
    // Blind defaults only from the homepage root; a deep page with
    // no linked price/media subpage costs no extra fetches.
    const linked = (ref.links ?? []).some((link) => {
      try { return new URL(link, base).origin === base.origin
        && (this.evidenceFirst()
          ? /\/(menu|treatments?|services?|our-services|gallery|rooms?|spa|wellness|experiences?|dining|book|booking)/i
          : /\/(menu|treatments?|services?|gallery|rooms?)/i)
          .test(new URL(link, base).pathname); }
      catch { return false; }
    });
    if (!paths.length || (!linked && base.pathname !== "/")) return ref;
    const allowed = await this.robotsAllowed(base);
    if (!allowed) return ref;
    /* Parallel subpage enrichment, partial return (timeout stack fix).
       OLD PATH DISABLED: sequential subpage reads stacking 7s each. */
    const enrichPaths = paths.filter((path) => {
      try { const pathname = new URL(path).pathname; return pathname !== base.pathname && allowed(pathname); }
      catch { return false; }
    }).slice(0, 5);
    const enrichSettled = await Promise.allSettled(enrichPaths.map((path) => this.readUrl(new URL(path), 0)));
    const usable = enrichSettled.flatMap((result) => {
      if (result.status !== "fulfilled") return [];
      const sub = result.value;
      if (isBotShell(sub.excerpt)) return [];
      /* ADR-001 P1 (flag ON): a service subpage with structural
         service/menu/heading blocks is usable evidence even with
         no price and no image — that filter discarded exactly
         the unknown-service pages. Merchandise-only subpages
         stay excluded here; downstream verifier Ask/Rejects
         merchandise blocks that ride along. */
      if (this.evidenceFirst()) {
        const blocks = sub.extraction?.evidenceBlocks ?? [];
        const serviceBlocks = blocks.filter((b) =>
          ["service-card", "menu-item", "structured", "heading", "booking"].includes(b.blockType));
        return serviceBlocks.length || sub.extraction?.offers?.length
          || sub.extraction?.images?.length ? [sub] : [];
      }
      if (sub.excerpt.trim().length < 80) return [];
      // Keep only subpages that add price/media evidence.
      return sub.extraction?.offers?.length || sub.extraction?.images?.length
        || /(?:€|EUR|£|GBP)\s?[\d]/.test(sub.excerpt) ? [sub] : [];
    }).slice(0, 3);
    return usable.length ? mergeReferenceExtraction(ref, usable) : ref;
  }

  /** robots.txt gate: an HTML shell / challenge page served for
   *  /robots.txt is unreadable robots (null) — alternate/subpage
   *  crawling is never guessed-allowed from a homepage body. */
  private async robotsAllowed(base: URL): Promise<((path: string) => boolean) | null> {
    // One robots fetch per origin per 10 minutes: alternate and
    // subpage enrichment in the same read share the gate instead
    // of refetching /robots.txt (PR #393 CI call-count failure).
    const nowMs = this.now().getTime();
    const cached = this.robotsCache.get(base.origin);
    if (cached && cached.expiresAt > nowMs) return cached.allowed;
    const allowed = (async (): Promise<((path: string) => boolean) | null> => {
      try {
        const robots = await this.readUrl(new URL("/robots.txt", base), 0);
        if (!/user-agent|disallow|allow|sitemap/i.test(robots.excerpt)) return null;
        return robotsAllowedPaths(robots.excerpt);
      } catch (error) {
        // No robots.txt (404/unavailable) = no restrictions; a blocked
        // robots fetch is unreadable and never guessed-allowed.
        return error instanceof PublicBrandReferenceError && error.kind === "unavailable"
          ? () => true : null;
      }
    })();
    if (this.robotsCache.size >= 100) this.robotsCache.clear();
    this.robotsCache.set(base.origin, { expiresAt: nowMs + 10 * 60_000, allowed });
    return allowed;
  }

  private async readUrl(url: URL, redirects: number): Promise<PublicBrandReference> {
    const target = await resolveSafeTarget(url, this.resolveHost);
    let response: PublicBrandReferenceTransportResponse;
    try {
      response = await this.transport({
        url,
        address: target.address,
        family: target.family,
        timeoutMs: this.timeoutMs,
        maxBytes: this.maxBytes,
        headers: { "accept-language": "en-GB,en;q=0.8", "accept-encoding": "gzip, deflate, br" },
      });
    } catch (error) {
      if (error instanceof PublicBrandReferenceError) throw error;
      throw new PublicBrandReferenceError("unavailable", "Public Brand reference could not be fetched");
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location) throw new PublicBrandReferenceError("invalid-response", "Public Brand reference redirect has no location");
      if (redirects >= this.maxRedirects) throw new PublicBrandReferenceError("invalid-response", "Public Brand reference exceeded the redirect limit");
      const next = normalizeUrl(new URL(location, url).toString());
      return this.readUrl(next, redirects + 1);
    }
    if (response.status < 200 || response.status >= 300) {
      // 401/403/429 = blocked (challenge/rate), 503 transient.
      // Never bypass; alternate robots-allowed paths may still read.
      const kind = [401, 403, 429].includes(response.status) ? "blocked-site" : "unavailable";
      throw new PublicBrandReferenceError(kind, `Public Brand reference returned ${response.status}`);
    }

    const rawBody = decodeResponseBody(asBuffer(response.body), response.headers["content-encoding"], this.maxBytes, response.truncated);
    const contentType = mediaType(response.headers["content-type"]);
    const pdf = contentType === "application/pdf" || looksLikePdf(rawBody);
    const oversized = rawBody.length > this.maxBytes;
    const mayTruncate = isTruncatableTextContentType(contentType) && !pdf;
    if ((oversized || response.truncated) && !mayTruncate) {
      throw new PublicBrandReferenceError("too-large", "Public Brand reference exceeded the response limit");
    }
    const body = oversized ? rawBody.subarray(0, this.maxBytes) : rawBody;

    if (pdf) {
      if (!looksLikePdf(body)) throw new PublicBrandReferenceError("invalid-response", "Public Brand PDF response did not contain a PDF document");
      const context = extractPdfContext(body);
      return {
        url: url.toString(),
        ...(context.title ? { title: context.title } : {}),
        excerpt: context.excerpt,
        retrievedAt: this.now().toISOString(),
        contentType: "application/pdf",
        sizeBytes: body.length,
      };
    }

    if (contentType && contentType !== "text/html" && contentType !== "application/xhtml+xml" && !contentType.startsWith("text/") && contentType !== "application/json" && !contentType.endsWith("+json")) {
      throw new PublicBrandReferenceError("unsupported-content", "Public Brand reference content type is not supported");
    }

    const text = body.toString("utf8");
    assertUsableDecodedText(text);
    // Bot-challenge interstitials (SiteGround sgcaptcha, Cloudflare,
    // reload-loop shells — Magri Cycles / Fapi Motors) are not brand
    // content. Fail honestly as blocked; never bypass the challenge.
    if (isBotChallengePage(text)) {
      throw new PublicBrandReferenceError("blocked-site",
        "This website blocked automated reading (bot check). Add your details manually or paste a page Kairo can open — Kairo will not bypass the site's protection.");
    }
    const context = contentType === "application/json" || contentType.endsWith("+json")
      ? extractJsonContext(text)
      : contentType && contentType.startsWith("text/") && contentType !== "text/html"
        ? { excerpt: truncateAtWordBoundary(normalizeWhitespace(text), MAX_EXCERPT) }
        : await extractHtmlContext(text, url, this.now().toISOString(), this.evidenceFirst());
    const publicPageMetadata = this.includePublicPageMetadata && (!contentType || contentType === "text/html" || contentType === "application/xhtml+xml")
      ? readOpenGraphMetadata(text) : undefined;
    const links = "links" in context && Array.isArray(context.links) ? context.links as string[] : undefined;
    const extraction = "extraction" in context ? context.extraction as PublicBrandReference["extraction"] : undefined;
    if (!context.excerpt) throw new PublicBrandReferenceError("invalid-response", "Public Brand reference contained no usable text");

    return {
      url: url.toString(),
      ...(context.title ? { title: context.title } : {}),
      ...(context.summary ? { summary: context.summary } : {}),
      excerpt: context.excerpt,
      retrievedAt: this.now().toISOString(),
      ...(links?.length ? { links } : {}),
      ...(extraction ? { extraction } : {}),
      ...(publicPageMetadata ? { publicPageMetadata } : {}),
    };
  }
}

async function resolveSafeTarget(url: URL, resolver: ResolveHost): Promise<ResolvedAddress> {
  const hostname = stripBrackets(url.hostname).toLowerCase();
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new PublicBrandReferenceError("unsafe-target", "Public Brand reference must use a public host");
  }

  const literalFamily = isIP(hostname);
  if (literalFamily) {
    if (!isPublicAddress(hostname, literalFamily as 4 | 6)) throw new PublicBrandReferenceError("unsafe-target", "Public Brand reference resolved to a non-public address");
    return { address: hostname, family: literalFamily as 4 | 6 };
  }

  let addresses: ResolvedAddress[];
  try { addresses = await resolver(hostname); }
  catch { throw new PublicBrandReferenceError("unavailable", "Public Brand reference hostname could not be resolved"); }
  if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address, entry.family))) {
    throw new PublicBrandReferenceError("unsafe-target", "Public Brand reference resolved to a non-public address");
  }
  return addresses[0]!;
}

async function resolvePublicHost(hostname: string): Promise<ResolvedAddress[]> {
  const entries = await lookup(hostname, { all: true, verbatim: true });
  return entries
    .filter((entry): entry is typeof entry & { family: 4 | 6 } => entry.family === 4 || entry.family === 6)
    .map((entry) => ({ address: entry.address, family: entry.family }));
}

function nodeTransport(request: PublicBrandReferenceTransportRequest): Promise<PublicBrandReferenceTransportResponse> {
  return new Promise((resolve, reject) => {
    const client = request.url.protocol === "https:" ? https : http;
    const headers = {
      accept: "text/html, application/xhtml+xml, application/pdf, application/json, text/plain;q=0.9, text/*;q=0.8",
      "user-agent": "KairoBrandReference/2.0 (+https://phanira.com; brand-owner onboarding)",
      host: request.url.host,
      ...request.headers,
    };
    const options: https.RequestOptions = {
      protocol: request.url.protocol,
      hostname: request.address,
      family: request.family,
      port: request.url.port || undefined,
      path: `${request.url.pathname}${request.url.search}`,
      method: "GET",
      headers,
      ...(request.url.protocol === "https:" ? { servername: request.url.hostname } : {}),
    };
    const outgoing = client.request(options, (incoming) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let settled = false;
      const responseHeaders = Object.fromEntries(Object.entries(incoming.headers).map(([key, value]) => [key.toLowerCase(), Array.isArray(value) ? value[0] : value]));
      const contentEncoding = responseHeaders["content-encoding"]?.trim().toLowerCase();
      const truncatableText = isTruncatableTextContentType(mediaType(responseHeaders["content-type"]))
        && (!contentEncoding || contentEncoding === "identity");
      const resolveResponse = (truncated = false) => {
        if (settled) return;
        settled = true;
        resolve({
          status: incoming.statusCode ?? 0,
          headers: responseHeaders,
          body: Buffer.concat(chunks),
          ...(truncated ? { truncated: true } : {}),
        });
      };
      incoming.on("data", (chunk: Buffer | string) => {
        if (settled) return;
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remaining = request.maxBytes - size;
        if (buffer.length > remaining) {
          if (!truncatableText) {
            settled = true;
            const error = new PublicBrandReferenceError("too-large", "Public Brand reference exceeded the response limit");
            incoming.destroy(error);
            reject(error);
            return;
          }
          if (remaining > 0) chunks.push(buffer.subarray(0, remaining));
          size = request.maxBytes;
          resolveResponse(true);
          incoming.destroy();
          return;
        }
        size += buffer.length;
        chunks.push(buffer);
      });
      incoming.on("end", () => resolveResponse(false));
      incoming.on("error", (error) => { if (!settled) reject(error); });
    });
    outgoing.setTimeout(request.timeoutMs, () => outgoing.destroy(new PublicBrandReferenceError("timeout", "Public Brand reference timed out")));
    outgoing.on("error", reject);
    outgoing.end();
  });
}

function decodeResponseBody(body: Buffer, header: string | undefined, maxBytes: number, truncated = false): Buffer {
  const encodings = (header ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value && value !== "identity");
  if (!encodings.length) return body;
  if (truncated) throw new PublicBrandReferenceError("too-large", "Compressed public Brand reference was truncated");
  if (encodings.length > 2) throw new PublicBrandReferenceError("unsupported-content", "Public Brand reference used too many content encodings");

  let decoded = body;
  try {
    for (const encoding of [...encodings].reverse()) {
      if (encoding === "gzip" || encoding === "x-gzip") decoded = gunzipSync(decoded, { maxOutputLength: maxBytes + 1 });
      else if (encoding === "deflate") decoded = inflateSync(decoded, { maxOutputLength: maxBytes + 1 });
      else if (encoding === "br") decoded = brotliDecompressSync(decoded, { maxOutputLength: maxBytes + 1 });
      else throw new PublicBrandReferenceError("unsupported-content", `Public Brand reference used unsupported content encoding: ${encoding}`);
      if (decoded.length > maxBytes) throw new PublicBrandReferenceError("too-large", "Decoded public Brand reference exceeded the response limit");
    }
  } catch (error) {
    if (error instanceof PublicBrandReferenceError) throw error;
    throw new PublicBrandReferenceError("invalid-response", "Public Brand reference compression could not be decoded safely");
  }
  return decoded;
}

function assertUsableDecodedText(value: string): void {
  const replacementCount = (value.match(/\uFFFD/g) ?? []).length;
  const binaryControlCount = (value.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g) ?? []).length;
  const limit = Math.max(2, Math.floor(value.length * 0.005));
  if (replacementCount > limit || binaryControlCount > limit) {
    throw new PublicBrandReferenceError("invalid-response", "Public Brand reference did not decode to usable text");
  }
}

function normalizeUrl(input: string): URL {
  let url: URL;
  try { url = new URL(input.trim()); }
  catch { throw new PublicBrandReferenceError("unsafe-target", "Public Brand reference must be a valid HTTP(S) URL"); }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
    throw new PublicBrandReferenceError("unsafe-target", "Public Brand reference must be a credential-free HTTP(S) URL");
  }
  return url;
}

function isPublicAddress(address: string, family: 4 | 6): boolean {
  if (family === 4) {
    const parts = address.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
    const [a = 0, b = 0] = parts;
    return !(
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const normalized = stripBrackets(address).toLowerCase();
  if (normalized === "::" || normalized === "::1") return false;
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) return false;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return false;
  if (normalized.startsWith("ff")) return false;
  if (normalized.startsWith("::ffff:")) {
    const embedded = normalized.slice("::ffff:".length);
    return isIP(embedded) === 4 && isPublicAddress(embedded, 4);
  }
  return isIP(normalized) === 6;
}

function readOpenGraphMetadata(html: string): NonNullable<PublicBrandReference["publicPageMetadata"]> | undefined {
  const url = metaValue(html, "property", "og:url")?.slice(0, 2048);
  const ogTitle = metaValue(html, "property", "og:title");
  const title = ogTitle ? truncateAtWordBoundary(ogTitle, 300) : undefined;
  const ogDescription = metaValue(html, "property", "og:description");
  const description = ogDescription ? truncateAtWordBoundary(ogDescription, 1000) : undefined;
  return url || title || description ? { ...(url ? { url } : {}), ...(title ? { title } : {}), ...(description ? { description } : {}) } : undefined;
}

async function extractHtmlContext(html: string, pageUrl: URL, retrievedAt: string, evidenceFirst = false): Promise<{ title?: string; summary?: string; excerpt: string; links?: string[]; extraction?: PublicBrandReference["extraction"] }> {
  // Tier-1 OSS: Cheerio + meta/JSON-LD/microdata. Blocked/parked pages are
  // unknown evidence, never generic high-confidence brand facts.
  try {
    const page = extractHtmlPage(html, pageUrl.toString(), {
      includeEvidenceBlocks: evidenceFirst,
    });
    if (page.health.state === "blocked" || page.health.state === "parked") {
      // Salvage literal structured/OG evidence (title/meta/JSON-LD
      // name/address) as Suggested instead of discarding a rich page
      // a marker misclassified. Challenge shells salvage nothing.
      const salvaged = page.health.state === "blocked" ? salvageStructuredEvidence(html) : undefined;
      if (salvaged) return { ...(page.title ? { title: page.title } : {}),
        excerpt: truncateAtWordBoundary(`Suggested structured evidence (page flagged ${page.health.reasons.join(",")}; owner must confirm). ${salvaged}`, MAX_EXCERPT) };
      throw new PublicBrandReferenceError("blocked-site", `Public Brand reference is ${page.health.state}: ${page.health.reasons.join("; ") || "owner-supplied facts required"}`);
    }
    const extraction = buildExtraction(page, pageUrl, retrievedAt);
    // OSS ensemble writes fields, not shadow: franc+cld3 language vote
    // fills a missing language; Defuddle text only rescues a thin page
    // (price-retention gated, junk-stripped) and never replaces prices.
    let ensembleText = page.text;
    if (!extraction?.language) {
      const voted = await detectLanguageVote(page.text);
      if (voted && extraction) extraction.language = voted;
    }
    if (page.text.trim().length < 200) {
      const shadow = await defuddleShadow(html, pageUrl.toString(), page.text, page.prices.length);
      if (shadow.usableAsFallback && shadow.text) ensembleText = shadow.text;
    }
    const structured = page.structured.entities.map((e) => [e.type, e.name, e.description, e.address].filter(Boolean).join(": ")).join(". ");
    // Structured evidence lines ride in the excerpt as well as the typed
    // extraction field: downstream normalized documents keep only text, and
    // the domain deep extractor parses these quote-derived lines back out.
    const excerpt = truncateAtWordBoundary(joinUnique([
      page.title, page.description,
      extraction?.categories?.length ? `Categories: ${extraction.categories.join(", ")}.` : undefined,
      extraction?.products?.length ? `Products: ${extraction.products.map((product) => product.name).join("; ")}.` : undefined,
      page.headings.length ? `Headings: ${page.headings.slice(0, 20).map((h) => h.text).join("; ")}.` : undefined,
      extraction?.location ? `Location: ${extraction.location}.` : undefined,
      extraction?.language ? `Language: ${extraction.language}.` : undefined,
      ...(extraction?.offers ?? []).map((offer) =>
        `Offer: ${offer.name ? `${offer.name} — ` : ""}${offer.currency} ${offer.amount.toFixed(2)} (${offer.channel} · ${offer.observedAt.slice(0, 10)}).`),
      extraction?.images?.length ? `Brand photos: ${extraction.images.map((image) => image.url).join(" ")}` : undefined,
      structured || undefined,
      page.socialLinks.length ? `Social: ${page.socialLinks.map((x) => cleanUrl(x.url)).join(", ")}` : undefined,
      stripJunkSegments(ensembleText !== page.text ? ensembleText : cleanOssText(html, page.text)),
    ]), MAX_EXCERPT).replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
    if (excerpt) return { ...(page.title ? { title: page.title } : {}), ...(page.description ? { summary: page.description } : {}), excerpt, links: page.links.map((l) => cleanUrl(l.url)).slice(0, 100), ...(extraction ? { extraction } : {}) };
  } catch (error) {
    if (error instanceof PublicBrandReferenceError) throw error;
    // fall through to regex extractor
  }
  const titleRaw = firstNonEmpty([
    metaValue(html, "property", "og:title"),
    metaValue(html, "name", "twitter:title"),
    decodeEntities(firstMatch(html, /<title\b[^>]*>([\s\S]*?)<\/title>/i)),
  ]);
  const title = titleRaw ? truncateAtWordBoundary(titleRaw, 300) : undefined;
  const summaryRaw = firstNonEmpty([
    metaValue(html, "name", "description"),
    metaValue(html, "property", "og:description"),
    metaValue(html, "name", "twitter:description"),
  ]);
  const summary = summaryRaw ? truncateAtWordBoundary(summaryRaw, 1_000) : undefined;
  const structured = extractStructuredDataContext(html);
  // Location rung: footer/contact address before boilerplate stripping.
  const footerHtml = [...html.matchAll(/<footer\b[^>]*>([\s\S]*?)<\/footer>/gi)].map((m) => m[1] ?? "").join(" ");
  const addressTagHtml = [...html.matchAll(/<address\b[^>]*>([\s\S]*?)<\/address>/gi)].map((m) => m[1] ?? "").join(" ");
  const fallbackAddress = extractAddressFromText(decodeEntities(`${addressTagHtml} ${footerHtml}`.replace(/<[^>]+>/g, " ")))
    ?? (structured ? extractAddressFromText(structured) : undefined);
  const withoutNoise = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, " ")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, " ")
    .replace(/<(?:div|section|ul|form)\b[^>]*(?:class|id)\s*=\s*["'][^"']*(?:testimonial|review|shop|product|cart|checkout|nav|menu|breadcrumb|cookie)[^"']*["'][^>]*>[\s\S]*?<\/(?:div|section|ul|form)>/gi, " ")
    .replace(/<(?:script|style|noscript|svg|template|nav|header|footer|aside)\b[^>]*>[\s\S]*$/gi, " ");
  const body = firstMatch(withoutNoise, /<main\b[^>]*>([\s\S]*?)<\/main>/i)
    || firstMatch(withoutNoise, /<body\b[^>]*>([\s\S]*?)<\/body>/i)
    || withoutNoise;
  const visible = normalizeWhitespace(removeKnownFallbackBoilerplate(cleanVisibleHtmlText(decodeEntities(body.replace(/<[^>]+>/g, " ")))));
  const excerpt = truncateAtWordBoundary(joinUnique([title, summary, fallbackAddress ? `Location: ${fallbackAddress}.` : undefined, structured, visible]), MAX_EXCERPT);
  const links = extractSameDomainLinks(html, pageUrl);
  return { ...(title ? { title } : {}), ...(summary ? { summary } : {}), excerpt, ...(links.length ? { links } : {}) };
}

type OssPage = ReturnType<typeof extractHtmlPage>;

/** Wire Cheerio/JSON-LD extraction into typed Brand-facts evidence. */
function buildExtraction(page: OssPage, pageUrl: URL, retrievedAt: string): PublicBrandReference["extraction"] {
  const channel = sourceChannel(pageUrl);
  const productEntities = [...page.structured.products, ...page.structured.menuItems];
  const products = productEntities.flatMap((entity) => entity.name && !isNavActionItem(stripOfferNamePrefix(entity.name)) && stripOfferNamePrefix(entity.name)
    && !/\(\s*0\s*\)/.test(entity.name) && !/^(?:niet|geen)\b/i.test(entity.name.trim())
    && !/(?:…|\.\.\.)\s*$/.test(entity.name.trim()) ? [{
    name: stripOfferNamePrefix(entity.name),
    ...(entity.category ?? entity.section ? { category: entity.category ?? entity.section } : {}),
    ...(entity.description ? { description: entity.description } : {}),
    url: cleanUrl(entity.url ?? pageUrl.toString()),
  }] : []).slice(0, 30);
  const offers = page.prices.flatMap((price) => {
    if (!/^[A-Z]{3}$/.test(price.currency)) return [];
    const match = productEntities.find((entity) => entity.name && price.context.toLowerCase().includes(entity.name.toLowerCase()));
    const contextName = (match?.name ? stripOfferNamePrefix(match.name) || undefined : undefined)
      ?? deriveOfferNameFromContext(price.context);
    return [{
      ...(contextName ? { name: contextName } : {}),
      amount: price.amount,
      currency: price.currency,
      url: cleanUrl(match?.url ?? pageUrl.toString()),
      channel,
      observedAt: retrievedAt,
    }];
  }).slice(0, 30);
  // JSON-LD address from any entity type (Restaurant, Dentist,
  // Aquarium…), then footer/contact address captured before stripping.
  const structuredAddress = page.structured.entities.find((entity) => entity.address)?.address
    ?? page.addressText;
  // Wink gazetteer localities write location only when structured data has
  // no address (a structured address in another country always wins) and
  // Malta itself is evidenced (.mt host or Malta/Gozo in text) — a passing
  // "Rabat"/"Victoria" elsewhere must not become Malta.
  const localities = findLocalitiesSync(`${page.text} ${page.footerText ?? ""} ${page.addressText ?? ""}`);
  const maltaEvidence = /\.mt$/i.test(pageUrl.hostname) || /\b(?:Malta|Gozo)\b/i.test(page.text);
  const location = structuredAddress
    ?? (!maltaEvidence ? undefined
      : localities.length >= 4 ? `Malta (multiple locations: ${localities.slice(0, 4).join(", ")})`
      : localities.length ? `${localities[0]}, Malta` : undefined);
  // A Malta brand declaring en-US is English (Malta), not US English.
  const language = page.language && maltaEvidence && localities.length && /^en(?:-|$)/i.test(page.language)
    ? "en-MT" : page.language;
  // Real brand images flow to media; sample stock is fallback only.
  // Hero (og:image) first, logo/icon/sprite/pixel excluded.
  // OLD PATH DISABLED 2026-12-21: page.images extracted then dropped.
  const imageCandidates = [
    ...(page.heroImage ? [{ url: page.heroImage }] : []),
    ...page.images,
  ];
  const seenImageUrls = new Set<string>();
  const images = imageCandidates.flatMap((image) => {
    const url = cleanUrl(image.url);
    if (!url || seenImageUrls.has(url) || !isUsableMediaUrl(url) || isLogoLikeMedia(url, "alt" in image ? image.alt ?? "" : "", page.siteName ?? page.title ?? "")) return [];
    seenImageUrls.add(url);
    return [{ url, ...("alt" in image && image.alt ? { alt: image.alt } : {}) }];
  }).slice(0, 12);
  const extraction: NonNullable<PublicBrandReference["extraction"]> = {
    ...(language ? { language } : {}),
    ...(location ? { location } : {}),
    ...(page.categories.length ? { categories: page.categories } : {}),
    ...(products.length ? { products } : {}),
    ...(validateOffers(offers).length ? { offers: validateOffers(offers) } : {}),
    ...(images.length ? { images } : {}),
    ...(page.evidenceBlocks?.length ? { evidenceBlocks: page.evidenceBlocks } : {}),
  };
  return Object.keys(extraction).length ? extraction : undefined;
}

function sourceChannel(pageUrl: URL): string {
  const host = pageUrl.hostname.toLowerCase().replace(/^www\./, "");
  if (host.includes("instagram.")) return "instagram";
  if (host.includes("facebook.")) return "facebook";
  if (host.includes("bolt.")) return "bolt";
  if (host.includes("wolt.")) return "wolt";
  return "website";
}

/** Bounded same-host subpage plan for price/media enrichment:
 *  homepage-linked pricing/menu/treatments/listings/gallery paths
 *  first (evidence-led), bounded defaults only when the homepage
 *  links none. Same-host only, deduped, max 6 candidates. */
export function subpageEnrichmentPaths(
  homepageUrl: string, links: string[] = [],
  options: { evidenceFirst?: boolean } = {},
): string[] {
  let base: URL;
  try { base = new URL(homepageUrl); } catch { return []; }
  /* ADR-001 P1 (flag ON): service-detail paths the old regex
     discarded (/our-services, /spa/japanese-head-spa,
     /treatments/x.html, /book/...) are recovery candidates.
     Shop/cart/policy paths are never enrichment candidates.
     Flag OFF keeps the exact 13951e3 pattern. */
  const wanted = options.evidenceFirst
    ? /\/(treatments?|services?|our-services|gallery|photos|rooms?|menus?|spa|wellness|experiences?|dining|book|booking)(\/[\w-]+)*(?:\.html?)?$/i
    : /\/(treatments?|services?|gallery|photos|rooms?|menu|menus)([\w/-]*)$/i; // targeted: no pricing/listings crawl, owner confirms price
  const rank = (path: string) => /treatments?|services?|spa|wellness/.test(path) ? 0
    : /gallery|photos/.test(path) ? 1
    : /rooms?|experiences?/.test(path) ? 2
    : /menu|dining/.test(path) ? 3 : 4;
  const linked = links.flatMap((link) => {
    try {
      const url = new URL(link, base);
      return url.origin === base.origin && url.pathname !== base.pathname && wanted.test(url.pathname)
        ? [cleanUrl(url.toString())] : [];
    } catch { return []; }
  }).sort((a, b) => rank(new URL(a).pathname) - rank(new URL(b).pathname));
  const defaults = (options.evidenceFirst
    ? ["/services", "/treatments", "/our-services", "/gallery", "/rooms", "/menu"]
    : ["/services", "/treatments", "/gallery", "/rooms", "/menu"])
    .map((path) => new URL(path, base).toString());
  return [...new Set(linked.length ? linked : defaults)].slice(0, 6);
}

/** Merge subpage/alternate extraction into the homepage reference:
 *  typed offers (channel+date, listing isolation downstream),
 *  products, categories and real og/hero/gallery images deduped;
 *  subpage offer/photo lines ride at the front of the excerpt so
 *  the excerpt cap can never truncate the price evidence away. */
export function mergeReferenceExtraction(
  primary: PublicBrandReference, extras: PublicBrandReference[],
): PublicBrandReference {
  if (!extras.length) return primary;
  const all = [primary, ...extras];
  const dedupe = <T,>(items: T[], key: (item: T) => string) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const k = key(item).toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k); return true;
    });
  };
  const offers = dedupe(all.flatMap((r) => r.extraction?.offers ?? []),
    (o) => `${o.name ?? ""}|${o.amount}|${o.currency}|${o.url ?? ""}`).slice(0, 30);
  const products = dedupe(all.flatMap((r) => r.extraction?.products ?? []),
    (p) => p.name).slice(0, 30);
  const categories = dedupe(all.flatMap((r) => r.extraction?.categories ?? []), (c) => c).slice(0, 40);
  const imageRank = (url: string) => /hero|og[-_]?image|banner|cover/i.test(url) ? 0
    : /gallery|photos?|images?|uploads?/i.test(url) ? 1 : 2;
  const images = dedupe(all.flatMap((r) => r.extraction?.images ?? []), (i) => i.url)
    .filter((i) => isUsableMediaUrl(i.url) && !isLogoLikeMedia(i.url, i.alt ?? "", primary.publicPageMetadata?.title ?? primary.title ?? ""))
    .sort((a, b) => imageRank(a.url) - imageRank(b.url)).slice(0, 12);
  /* ADR-001: structural blocks merge with source/position refs
     (present only flag ON, so OFF merge is byte-identical). */
  const evidenceBlocks = dedupe(
    all.flatMap((r) => r.extraction?.evidenceBlocks ?? []),
    (b) => `${b.sourceUrl}|${b.position}|${b.title ?? ""}|${b.text.slice(0, 80)}`,
  ).slice(0, 80);
  const extraction = {
    ...(primary.extraction ?? {}),
    ...(categories.length ? { categories } : {}),
    ...(products.length ? { products } : {}),
    ...(offers.length ? { offers } : {}),
    ...(images.length ? { images } : {}),
    ...(evidenceBlocks.length ? { evidenceBlocks } : {}),
  };
  const offerLines = extras.flatMap((r) => (r.extraction?.offers ?? []).map((offer) =>
    `Offer: ${offer.name ? `${offer.name} — ` : ""}${offer.currency} ${offer.amount.toFixed(2)} (${offer.channel} · ${offer.observedAt.slice(0, 10)}).`));
  const photoLine = images.length ? `Brand photos: ${images.map((i) => i.url).join(" ")}` : undefined;
  const subExcerpts = extras.map((r) =>
    `Subpage evidence (${r.url}; owner must confirm): ${truncateAtWordBoundary(r.excerpt, 2_500)}`);
  /* ADR-001: recovered service-block lines ride at the FRONT of
     the excerpt so the cap can never truncate the subpage service
     away (the discarded-subpage failure). Blocks exist only
     flag ON. */
  const serviceLines = extras.flatMap((r) =>
    (r.extraction?.evidenceBlocks ?? [])
      .filter((b) => ["service-card", "menu-item", "structured", "heading"].includes(b.blockType) && b.title)
      .slice(0, 6)
      .map((b) => `Service evidence (${b.sourceUrl}): ${b.title} — ${truncateAtWordBoundary(b.text, 220)}`));
  const excerpt = truncateAtWordBoundary(joinUnique([
    ...serviceLines, ...offerLines, photoLine, primary.excerpt, ...subExcerpts,
  ]), MAX_EXCERPT);
  return {
    ...primary, excerpt,
    links: dedupe(all.flatMap((r) => r.links ?? []), (l) => l).slice(0, 100),
    ...(Object.keys(extraction).length ? { extraction } : {}),
  };
}

/** Clean URL: no hash, no tracking parameters. */
export function cleanUrl(value: string): string {
  try {
    const url = new URL(value);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$|dclid$|msclkid$|mc_|igshid$|_ga$|_gl$|ref_src$|spm$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return value;
  }
}

function cleanOssText(html: string, fallback: string): string {
  const main = firstMatch(html, /<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const raw = main ? decodeEntities(main.replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")) : fallback;
  return normalizeWhitespace(cleanVisibleHtmlText(removeKnownFallbackBoilerplate(raw).replace(/([a-z])([A-Z])/g, "$1 $2")));
}
function cleanVisibleHtmlText(value: string): string {
  return value
    // React/Next flight payloads and other AST/JSON leaks ("type", "root",
    // "children", props...) are not brand copy and must not reach fields.
    .replace(/\{[^}]{0,2000}?"(?:type|children|props|className)"[^}]{0,2000}?\}/g, " ")
    .replace(/"(?:type|root|children|props|className|key|ref)"\s*:\s*(?:"[^"]*"|\[[^\]]*\]|\{[^}]*\}|[\w.]+)/g, " ")
    .replace(/\b(?:__next_f|__NEXT_DATA__|self\.__next_f)\b[^\s]*/g, " ")
    // Some storefronts interpolate carousel class selectors into visible text when
    // their markup is malformed (for example: `li.swiper-slide-active]:z-1'>`).
    .replace(/\b(?:[a-z][\w-]*\.)+[\w:[\]#>.'"=-]+/gi, " ")
    .replace(/(?:^|\s)[\w-]+\s*\{[^}]{0,240}\}/g, " ")
    .replace(/\s+/g, " ");
}

function removeKnownFallbackBoilerplate(value: string): string {
  return value.replace(
    /Notice:\s*This page displays a fallback because interactive scripts did not run\.\s*Possible causes include disabled JavaScript or failure to load scripts or stylesheets\.?/gi,
    " ",
  );
}

function extractSameDomainLinks(html: string, pageUrl: URL): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
    const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!href) continue;
    try {
      const candidate = new URL(href, pageUrl);
      candidate.hash = "";
      if (!["http:", "https:"].includes(candidate.protocol) || candidate.hostname.toLowerCase() !== pageUrl.hostname.toLowerCase()) continue;
      if (candidate.username || candidate.password || /\.(?:zip|exe|dmg|jpg|jpeg|png|gif|webp|mp4|mp3)$/i.test(candidate.pathname)) continue;
      const normalized = cleanUrl(candidate.toString());
      if (!seen.has(normalized) && normalized !== pageUrl.toString()) { seen.add(normalized); result.push(normalized); }
      if (result.length >= 100) break;
    } catch { /* malformed links are ignored */ }
  }
  return result;
}

function metaValue(html: string, attributeName: "name" | "property", target: string): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    if (attribute(tag, attributeName)?.toLowerCase() !== target) continue;
    const content = attribute(tag, "content");
    if (content) return normalizeWhitespace(decodeEntities(content));
  }
  return undefined;
}

function extractStructuredDataContext(html: string): string | undefined {
  const values: string[] = [];
  const scripts = html.matchAll(/<script\b[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of scripts) {
    try {
      const parsed = JSON.parse(decodeEntities(match[1] ?? ""));
      collectStructuredStrings(parsed, values, 0);
    } catch {
      // Malformed structured data is ignored; visible page content can still be used.
    }
    if (values.join(" ").length >= 4_000) break;
  }
  const normalized = truncateAtWordBoundary(joinUnique(values), 4_000);
  return normalized || undefined;
}

const STRUCTURED_KEYS = new Set(["name", "headline", "description", "slogan", "keywords", "articleBody", "text", "about", "@type", "streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry", "servesCuisine"]);
function collectStructuredStrings(value: unknown, result: string[], depth: number): void {
  if (depth > 6 || result.join(" ").length >= 4_000 || value === null) return;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 40)) collectStructuredStrings(item, result, depth + 1);
    return;
  }
  if (typeof value !== "object") return;
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (STRUCTURED_KEYS.has(key) && typeof nested === "string") {
      const text = normalizeWhitespace(nested);
      if (text) result.push(text);
    } else if (typeof nested === "object") {
      collectStructuredStrings(nested, result, depth + 1);
    }
  }
}

function extractJsonContext(text: string): { title?: string; summary?: string; excerpt: string } {
  try {
    const parsed = JSON.parse(text);
    const strings: string[] = [];
    collectJsonStrings(parsed, strings, 0);
    const excerpt = truncateAtWordBoundary(joinUnique(strings), MAX_EXCERPT);
    if (!excerpt) throw new Error("empty");
    const record = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : undefined;
    const title = record && typeof record.name === "string" ? truncateAtWordBoundary(normalizeWhitespace(record.name), 300) : undefined;
    const summary = record && typeof record.description === "string" ? truncateAtWordBoundary(normalizeWhitespace(record.description), 1_000) : undefined;
    return { ...(title ? { title } : {}), ...(summary ? { summary } : {}), excerpt };
  } catch {
    throw new PublicBrandReferenceError("invalid-response", "Public Brand JSON contained no usable text");
  }
}

function collectJsonStrings(value: unknown, result: string[], depth: number): void {
  if (depth > 7 || result.join(" ").length >= MAX_EXCERPT || value === null) return;
  if (typeof value === "string") {
    const text = normalizeWhitespace(value);
    if (text && !/^https?:\/\//i.test(text)) result.push(text);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 80)) collectJsonStrings(item, result, depth + 1);
    return;
  }
  if (typeof value === "object") {
    for (const nested of Object.values(value as Record<string, unknown>).slice(0, 100)) collectJsonStrings(nested, result, depth + 1);
  }
}

function extractPdfContext(body: Buffer): { title?: string; excerpt: string } {
  const source = body.toString("latin1");
  if (/\/Encrypt\b/.test(source)) throw new PublicBrandReferenceError("unsupported-content", "Encrypted public Brand PDFs are not supported");

  const titleToken = source.match(/\/Title\s*(\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]+>)/)?.[1];
  const title = titleToken ? truncateAtWordBoundary(normalizeWhitespace(decodePdfToken(titleToken)), 300) || undefined : undefined;
  const fragments: string[] = [];
  collectPdfTextBlocks(source, fragments);

  const streamPattern = /stream(?:\r\n|\n|\r)([\s\S]*?)(?:\r\n|\n|\r)endstream/g;
  for (const match of source.matchAll(streamPattern)) {
    if (fragments.join(" ").length >= MAX_EXCERPT) break;
    const index = match.index ?? 0;
    const header = source.slice(Math.max(0, index - 1_200), index);
    const dictionaryStart = header.lastIndexOf("<<");
    const dictionary = dictionaryStart >= 0 ? header.slice(dictionaryStart) : header;
    const raw = Buffer.from(match[1] ?? "", "latin1");
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        const inflated = inflateSync(raw, { maxOutputLength: MAX_PDF_INFLATED_STREAM });
        collectPdfTextBlocks(inflated.toString("latin1"), fragments);
      } catch {
        // Unsupported/corrupt compressed streams are skipped; other text streams may still be usable.
      }
    } else if (!/\/Filter\b/.test(dictionary)) {
      collectPdfTextBlocks(raw.toString("latin1"), fragments);
    }
  }

  const excerpt = truncateAtWordBoundary(joinUnique([title, ...fragments]), MAX_EXCERPT);
  if (!isUsablePdfText(excerpt)) {
    throw new PublicBrandReferenceError("invalid-response", "Public Brand PDF contained no safely extractable text");
  }
  return { ...(title ? { title } : {}), excerpt };
}

function collectPdfTextBlocks(content: string, output: string[]): void {
  for (const match of content.matchAll(/BT\b([\s\S]*?)\bET/g)) {
    const block = match[1] ?? "";
    for (const token of pdfStringTokens(block)) {
      const text = normalizeWhitespace(decodePdfToken(token));
      if (text && /[\p{L}\p{N}]/u.test(text)) output.push(text);
      if (output.join(" ").length >= MAX_EXCERPT) return;
    }
  }
}

function pdfStringTokens(block: string): string[] {
  const tokens: string[] = [];
  for (let index = 0; index < block.length; index += 1) {
    const char = block[index];
    if (char === "(") {
      let depth = 1;
      let cursor = index + 1;
      let escaped = false;
      while (cursor < block.length && depth > 0) {
        const next = block[cursor]!;
        if (escaped) escaped = false;
        else if (next === "\\") escaped = true;
        else if (next === "(") depth += 1;
        else if (next === ")") depth -= 1;
        cursor += 1;
      }
      if (depth === 0) {
        tokens.push(block.slice(index, cursor));
        index = cursor - 1;
      }
    } else if (char === "<" && block[index + 1] !== "<") {
      const end = block.indexOf(">", index + 1);
      if (end > index) {
        const token = block.slice(index, end + 1);
        if (/^<[0-9a-fA-F\s]+>$/.test(token)) tokens.push(token);
        index = end;
      }
    }
  }
  return tokens;
}

function decodePdfToken(token: string): string {
  if (token.startsWith("<")) {
    let hex = token.slice(1, -1).replace(/\s+/g, "");
    if (hex.length % 2) hex += "0";
    return decodePdfBytes(Buffer.from(hex, "hex"));
  }
  const value = token.slice(1, -1);
  const bytes: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!;
    if (char !== "\\") {
      bytes.push(char.charCodeAt(0) & 0xff);
      continue;
    }
    const next = value[++index];
    if (next === undefined) break;
    if (/[0-7]/.test(next)) {
      let octal = next;
      for (let count = 0; count < 2 && index + 1 < value.length && /[0-7]/.test(value[index + 1]!); count += 1) octal += value[++index]!;
      bytes.push(Number.parseInt(octal, 8) & 0xff);
      continue;
    }
    if (next === "n") bytes.push(10);
    else if (next === "r") bytes.push(13);
    else if (next === "t") bytes.push(9);
    else if (next === "b") bytes.push(8);
    else if (next === "f") bytes.push(12);
    else if (next === "\r" || next === "\n") {
      if (next === "\r" && value[index + 1] === "\n") index += 1;
    } else bytes.push(next.charCodeAt(0) & 0xff);
  }
  return decodePdfBytes(Buffer.from(bytes));
}

function decodePdfBytes(bytes: Buffer): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let result = "";
    for (let index = 2; index + 1 < bytes.length; index += 2) result += String.fromCharCode((bytes[index]! << 8) | bytes[index + 1]!);
    return result;
  }
  return bytes.toString("latin1").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, " ");
}

function isUsablePdfText(value: string): boolean {
  const lettersAndNumbers = value.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  return lettersAndNumbers >= 8;
}

function looksLikePdf(body: Buffer): boolean {
  return body.subarray(0, Math.min(body.length, 1_024)).includes(Buffer.from("%PDF-"));
}

function mediaType(value: string | undefined): string {
  return (value ?? "").split(";", 1)[0]!.trim().toLowerCase();
}

function isTruncatableTextContentType(contentType: string): boolean {
  return contentType === "text/html" || contentType === "application/xhtml+xml" || contentType.startsWith("text/");
}

function asBuffer(value: Buffer | string): Buffer { return Buffer.isBuffer(value) ? value : Buffer.from(value, "utf8"); }

function attribute(tag: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = tag.match(new RegExp(`\\b${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function firstNonEmpty(values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const normalized = value ? normalizeWhitespace(value) : "";
    if (normalized) return normalized;
  }
  return undefined;
}

function joinUnique(values: Array<string | undefined>): string {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const normalized = value ? normalizeWhitespace(value) : "";
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return normalizeWhitespace(result.join(" "));
}

function firstMatch(value: string, pattern: RegExp): string { return value.match(pattern)?.[1] ?? ""; }
function normalizeWhitespace(value: string): string { return value.replace(/\s+/g, " ").trim(); }
function stripBrackets(value: string): string { return value.replace(/^\[|\]$/g, ""); }
function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&(?:lsquo|rsquo);/gi, "'")
    .replace(/&(?:ldquo|rdquo);/gi, '"')
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&hellip;/gi, "…")
    .replace(/&euro;/gi, "€")
    .replace(/&pound;/gi, "£")
    .replace(/&copy;/gi, "©")
    .replace(/&reg;/gi, "®")
    .replace(/&trade;/gi, "™")
    .replace(/&middot;/gi, "·")
    .replace(/&bull;/gi, "•")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
}
function boundedInteger(value: number, min: number, max: number, field: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${field} is out of bounds`);
  return value;
}

/** Review-widget / merchandising prefixes are not part of a product name. */
function stripOfferNamePrefix(value: string): string {
  let text = value.replace(/\s+/g, " ").trim().replace(/^[\s:·|–—-]+/, "");
  for (let i = 0; i < 4; i += 1) {
    const next = text
      .replace(/^(?:[A-Z][\p{L}'-]+(?:\s+[A-Z]\.)?\s+)?verified\s+(?:buyer|review|purchase|customer)\b[\s:·|–—-]*/iu, "")
      .replace(/^(?:customer\s+review|review(?:ed)?\s+by\s+[A-Z][\p{L}'-]+)\b[\s:·|–—-]*/iu, "")
      .replace(/^(?:new\s+in|new\s+arrivals?|just\s+landed|bestsellers?|best\s+sellers?|back\s+in\s+stock|sale|shop(?:\s+now|\s+all)?|discover|explore)\b[\s:·|–—-]*/i, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

/** Nearest capitalised product name before a price; generic labels rejected. */
export function deriveOfferNameFromContext(context: string): string | undefined {
  if (/\(\s*0\s*\)/.test(context) || /\bNIET\b/.test(context)) return undefined;
  const beforePrice = context.split(/(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?\d/i)[0] ?? "";
  if (/^\s*(?:niet|geen)\b/i.test(beforePrice) || /(?:…|\.\.\.)\s*$/.test(beforePrice.trim())) return undefined;
  const candidates = [...beforePrice.matchAll(/\b((?:The\s+)?[A-Z][\p{L}'-]+(?:\s+(?:[A-Z][\p{L}'-]+|in|of|&)){1,5})\b/gu)]
    .map((m) => stripOfferNamePrefix(m[1]!.trim()).replace(/^(?:Bags?|Products?|Items?|Collections?)\s+/i, "").trim())
    .filter((name) => name.split(" ").length >= 2 && !isNavActionItem(name)
      && !/^(?:Bags?|Products?|Items?|Collections?|New In|Shop|Bestsellers?|Verified Buyer)$/i.test(name)
      && !/\bverified\s+(?:buyer|review|purchase)\b/i.test(name));
  const named = candidates.at(-1);
  if (named) return named;
  const trimmed = stripOfferNamePrefix(beforePrice);
  return trimmed && trimmed.length <= 60 && !isNavActionItem(trimmed) && !/^(?:bags?|products?|items?|collections?)$/i.test(trimmed)
    && !/\b(?:shop|sale|delivery|returns?|verified\s+(?:buyer|review|purchase))\b/i.test(trimmed) ? trimmed : undefined;
}

export function isBotChallengePage(html: string): boolean {
  const head = html.slice(0, 20000);
  // SiteGround captcha script ships on ordinary WordPress pages that
  // serve full content (Ta' Kris): only a challenge when no real
  // main/body content is present. Never bypass a real challenge.
  const visibleText = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const hasContent = /<main[\s>]/i.test(html) || visibleText.length > 1200;
  if (hasContent) return false;
  if (/sgcaptcha|\/\.well-known\/sgcaptcha/i.test(head)) return true;
  if (/cdn-cgi\/challenge-platform|attention required! \| cloudflare|just a moment\.\.\.|verify you are human|checking your browser/i.test(head)
    && !/<main[\s>]/i.test(head)) return true;
  // Reload-loop shell: tiny script page that reloads itself, no main content.
  return /window\.location\.reload\s*\(\s*\)/.test(head) && !/<main[\s>]/i.test(head)
    && head.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").trim().length < 400;
}
