/**
 * Final fix (2026-12-21, last-chance): blocked extraction, media,
 * offer prices. Layers serve shadow core; old paths preserved
 * commented in callers (OLD PATH DISABLED 2026-12-20), not deleted.
 * Nothing here auto-confirms: alternate evidence is Suggested only.
 */
import { containsTermPhrase, SECTOR_SERVICE_LEXICON, straightLocationSuggestion } from "./straight-path";
import { topLexiconOffer } from "./shadow-layers";

/** Bot-shell detection: challenge/JS-shell/empty body is blocked,
 *  never brand content. Real content (>1200 visible chars) passes. */
export function isBotShell(html = "", status = 200): boolean {
  if ([401, 403, 429, 503].includes(status)) return true;
  const visible = html.replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ").trim();
  if (visible.length > 1200 && /<main[\s>]/i.test(html)) return false;
  return /sgcaptcha|cdn-cgi\/challenge|just a moment|verify you are human|checking your browser|attention required|enable javascript|window\.location\.reload/i.test(html)
    || visible.length < 120;
}

/** Alternate fetch plan within rules: robots-allowed same-host paths
 *  only — sitemap, contact/about/services/menu. Never bypass a
 *  challenge, never scrape Google/Instagram; public listing evidence
 *  enters only as labelled Suggested via owner/public page. */
export function alternateFetchPaths(websiteUrl: string, sitemapUrls: string[] = []): string[] {
  let origin = "";
  try { origin = new URL(websiteUrl).origin; } catch { return []; }
  const fromSitemap = sitemapUrls.filter((u) => {
    try { return new URL(u).origin === origin; } catch { return false; }
  }).filter((u) => /\/(contact|about|services?|treatments?|menu|rooms?|location|find-us)[\w/-]*$/i.test(u));
  const defaults = ["/robots.txt", "/sitemap.xml", "/contact", "/about", "/services", "/menu"]
    .map((p) => origin + p);
  return [...new Set([...fromSitemap.slice(0, 6), ...defaults])].slice(0, 10);
}

/** Location from domain/address evidence, Suggested only.
 *  stjuliansclinic.com -> St Julians, Malta; ionharbour -> undefined
 *  (never guess Valletta from name alone). */
const DOMAIN_LOCALITIES: Record<string, string> = {
  stjulians: "St Julians", sliema: "Sliema", valletta: "Valletta",
  birkirkara: "Birkirkara", qawra: "Qawra", mellieha: "Mellieha",
  gozo: "Gozo", malta: "Malta", mosta: "Mosta", naxxar: "Naxxar",
};
export function locationFromDomain(websiteUrl = ""): string | undefined {
  let host = "";
  try { host = new URL(websiteUrl).hostname.toLowerCase().replace(/^www\./, ""); } catch { return undefined; }
  const stem = host.split(".")[0] ?? "";
  for (const [key, loc] of Object.entries(DOMAIN_LOCALITIES))
    if (stem.includes(key)) return loc === "Malta" ? "Malta" : `${loc}, Malta`;
  return undefined; // generic .mt never invents location
}

export interface ParsedPrice {
  amount: number; currency: string; channel: string; observedDate: string;
  name?: string; listing: boolean;
}
/** Price parser: channel+date required, listing prices isolated
 *  (real-estate €365,000 house is never a publishable offer price;
 *  €365 truncation of 365000 rejected). */
export function parseOfferPrices(text: string, channel = "website", observedDate = ""): ParsedPrice[] {
  const out: ParsedPrice[] = [];
  const seen = new Set<string>();
  // Explicit €/EUR prices in either order, decimal comma or point:
  // "€65", "EUR 34.90", "€32,50", "65 EUR", "1,250.00 EUR".
  // OLD PATH DISABLED 2026-12-21: prefix-only, "€32,50" read as 3250.
  const re = /(€|EUR|£|GBP|\$|USD)\s?([\d][\d.,]*)|([\d][\d.,]*)\s?(€|EUR|£|GBP|\$|USD)\b/g;
  for (const m of text.matchAll(re)) {
    const symbol = m[1] ?? m[4]!;
    const rawAmount = (m[2] ?? m[3] ?? "").replace(/[.,]$/, "");
    const amount = Number(
      /^\d{1,3}(?:,\d{3})+(?:\.\d{2})?$/.test(rawAmount) ? rawAmount.replace(/,/g, "")
      : /^\d+,\d{2}$/.test(rawAmount) ? rawAmount.replace(",", ".")
      : rawAmount.replace(/,/g, ""));
    if (!amount || amount <= 0) continue;
    const ctx = text.slice(Math.max(0, (m.index ?? 0) - 90), (m.index ?? 0) + 90);
    /* Multi-currency converter splice (fresh 35013b5 hotel EUR
       1,200 / GBP 1,000): a second currency within 60 chars means
       neither price is a bound offer. OLD PATH DISABLED
       2026-12-22: both prices parsed, first rode into captions. */
    const near = text.slice(Math.max(0, (m.index ?? 0) - 60), (m.index ?? 0) + 60);
    const currencies = new Set([...near.matchAll(/(€|EUR|£|GBP|\$|USD)\s?\d/g)]
      .map((x) => x[1] === "€" ? "EUR" : x[1] === "£" ? "GBP" : x[1] === "$" ? "USD" : x[1]));
    if (currencies.size >= 2) continue;
    const listing = /\b(house|apartment|villa|penthouse|maisonette|garage|property for sale|bedroom|sqm|m²)\b/i.test(ctx)
      || amount >= 20000;
    // Truncation guard: €365 next to 365000 in same context is junk.
    if (amount < 1000 && new RegExp(`\\b${amount}000\\b`).test(ctx)) continue;
    const dedupeKey = `${symbol}:${amount}:${listing}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    /* Item binding: preceding clause names the priced item
       ("Dental exam €30" -> "Dental exam"). No clause item =>
       name undefined and downstream suppresses the bare price
       (never "Website price"). OLD PATH DISABLED 2026-12-22:
       name never parsed. */
    const before = text.slice(Math.max(0, (m.index ?? 0) - 90), m.index ?? 0);
    const clause = (before.split(/[.;\n]/).pop() ?? "")
      .split(/[,]/).pop() ?? "";
    const nameWords = clause.replace(/^(?:and|or|with|from|only|now)\s+/i, "")
      .replace(/[—–\-:]\s*$/, "").trim().split(/\s+/).filter(Boolean);
    const name = nameWords.length >= 1 && nameWords.length <= 6
      && nameWords.some((w) => /[A-Za-z]{3,}/.test(w))
      && !nameWords.some((w) => /^(?:EUR|GBP|USD|€|£|\$)$/.test(w))
      ? nameWords.join(" ").replace(/^[a-z]/, (c) => c.toUpperCase())
      : undefined;
    out.push({
      amount, currency: symbol === "€" ? "EUR" : symbol === "£" ? "GBP" : symbol === "$" ? "USD" : symbol,
      channel, observedDate, listing, ...(name ? { name } : {}),
    });
  }
  return out;
}

/** Offer & prices unblock: evidenced lexicon service, or explicit
 *  non-listing price with channel+date. Honest Blocked only when
 *  neither exists. */
export function offerPricesStatus(evidence: string, pack: string, channel = "website", observedDate = "") {
  // Specific lexicon service beats generic reject ("dental treatments"
  // is a service; bare "Treatments" is not).
  // Lexicon match under shared morphology (fix-loop13 A):
  // hyphen/plural/glued evidence ("clear-aligners",
  // "wood-fired pizzas", "teethwhitening") evidences the
  // canonical pack term. OLD PATH DISABLED: literal substring.
  const specific = (SECTOR_SERVICE_LEXICON[pack] ?? [])
    .filter((p) => p.includes(" ")
      && containsTermPhrase(evidence, p))
    .sort((a, b) => b.length - a.length)[0];
  const service = specific
    ? specific.replace(/\b\w/g, (c) => c.toUpperCase())
    : topLexiconOffer(evidence, pack);
  const prices = parseOfferPrices(evidence, channel, observedDate)
    .filter((p) => !p.listing && p.channel && p.observedDate);
  if (service || prices.length) return {
    status: "Suggested" as const, blocked: false,
    offer: service, prices,
    label: service ? `${service}${prices.length ? ` — ${prices[0]!.currency} ${prices[0]!.amount} (${channel} · ${observedDate})` : ""}` : undefined,
  };
  return { status: "Blocked" as const, blocked: true, offer: undefined, prices: [] as ParsedPrice[], label: undefined };
}

/** Chain contamination lock: brand-page locality wins; sister-brand
 *  localities/terms rejected (db San Antonio Qawra, never St Julian's/
 *  Mellieha sister hotels; JANUARY SALES/db SEABANK terminology junk). */
export function chainLockedLocation(brandName: string, pageUrl: string, evidence: string): string | undefined {
  const slug = (() => { try { return new URL(pageUrl).pathname.toLowerCase(); } catch { return ""; } })();
  const name = brandName.toLowerCase();
  const known: Array<[RegExp, string]> = [
    [/san[- ]antonio/, "Qawra, Malta"], [/seabank/, "Mellieha, Malta"],
    [/st[- ]julian/, "St Julians, Malta"], [/sliema/, "Sliema, Malta"],
    [/valletta/, "Valletta, Malta"], [/qawra/, "Qawra, Malta"],
  ];
  for (const [re, loc] of known) if (re.test(slug) || re.test(name)) return loc;
  const locs = [...new Set((evidence.match(/\b(Qawra|St Julian'?s|Mellieha|Sliema|Valletta|Birkirkara|Gozo)\b/gi) ?? [])
    .map((s) => s.toLowerCase()))];
  if (locs.length >= 3) return "Malta"; // chain list collapses, never guessed
  return straightLocationSuggestion(evidence);
}
export const SISTER_BRAND_JUNK = /\b(january sales|db seabank|seabank|sister hotel|our other hotels?|collections?|art of gifting)\b/i;
export function isJunkTerminology(value: string): boolean {
  return SISTER_BRAND_JUNK.test(value)
    || /^(home|contact( us)?|about( us)?|menu|gallery|price list|services|search|book now|reservations?|locations?|opening hours)$/i.test(value.trim());
}

/** Audience lock: large resort/family property never boutique-couples;
 *  scraped review sentence never audience. */
export function straightAudienceSuggestion(pack: string, evidence: string): string {
  const e = evidence.toLowerCase();
  if (pack === "hotels-experiences") {
    if (/\b(resort|all[- ]inclusive|family|kids|children|large|spa resort)\b/.test(e)) return "Families visiting Malta";
    if (/\b(boutique|palazzo|harbour house|luxury suites?)\b/.test(e)) return "Couples and leisure travellers";
    return "Couples and leisure travellers";
  }
  if (pack === "clinics") return /dental|dentist/.test(e) ? "Local dental patients" : "Local patients";
  if (pack === "hospitality") return "Local diners";
  if (pack === "real-estate") {
    const lettings = /\b(?:lettings?|rentals?|tenants?|landlords?|pro\s?lets?)\b/.test(e);
    const sales = /\b(?:property sales|residential sales|for sale|sellers?)\b/.test(e);
    if (lettings && !sales) return "Landlords and tenants";
    if (sales && !lettings) return "Buyers and sellers";
    return "Buyers, sellers, landlords and tenants";
  }
  if (pack === "salons-spas") return "Local clients";
  return "People nearby";
}
export function isScrapedAudienceJunk(value: string): boolean {
  // Scraped verb-phrases are not a people segment: "People cooking
  // for property…" / "locals cooking for baker demonstrations".
  return /only travelers|booked a stay|submit a review|review(s)? (say|from)/i.test(value)
    || /\b(?:cooking|baking) for\b/i.test(value)
    || /^people \w+ing for (?:property|sale|rent|baker)/i.test(value.trim());
}

/** Reduce 17 manual: evidenced standard fields auto-clean (still
 *  Suggested, owner confirm-all 1 tap); junk terminology/evidence
 *  rejected outright, never counted manual. */
export function classifySuggestion(fieldKey: string, value: string, evidence = ""): "clean" | "manual" | "junk" {
  const v = value.trim();
  if (!v || /^(not known yet|unknown|n\/a|none)$/i.test(v)) return "manual";
  if (isJunkTerminology(v) || isScrapedAudienceJunk(v)) return "junk";
  if (/centred on (medical|harbour|email|phone|contact|welcome)/i.test(v)) return "junk";
  if (/verify before repeating/i.test(v) && v.split(";").length > 3) return "manual";
  const literal = evidence.toLowerCase().includes(v.toLowerCase().slice(0, 40));
  if (literal && ["identity.products-services", "content.terminology", "identity.geography",
    "identity.category", "identity.language"].includes(fieldKey)) return "clean";
  return "manual";
}

/** Workspace unavailable: bounded retry with backoff, health-gated.
 *  Intermittent 502/unavailable never surfaces as dead end first try. */
export async function withWorkspaceRetry<T>(
  fn: () => Promise<T>, opts: { attempts?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      const msg = e instanceof Error ? e.message : String(e);
      if (!/unavailable|502|503|timeout|fetch failed|ECONNRESET/i.test(msg) || i === attempts - 1) throw e;
      await sleep((opts.delayMs ?? 400) * (i + 1));
    }
  }
  throw last;
}

/** Media match proof helper: every demo sector pool query must
 *  positively alt-match its sector (5/5), placeholder last resort. */
export function sectorMediaQueries(pack: string): string[] {
  const pool: Record<string, string[]> = {
    clinics: ["woman smiling dental clinic", "dentist consultation patient", "aesthetic facial treatment clinic"],
    "hotels-experiences": ["hotel pool mediterranean", "hotel room sea view", "hotel breakfast terrace"],
    hospitality: ["restaurant table plated food", "cafe coffee pastry", "chef plating dish"],
    "real-estate": ["modern apartment interior", "mediterranean house exterior", "living room sea view"],
    "salons-spas": ["hair salon styling", "spa massage treatment", "barber haircut salon"],
    // Fresh 1df7f11 (F45): fitness missing from this pool, so the
    // sector-stock fallback had no queries and media stayed blank.
    // OLD PATH DISABLED: five packs only.
    "fitness-coaching": ["gym training workout", "pilates studio class", "yoga studio practice"],
  };
  return pool[pack] ?? [];
}
export { SECTOR_SERVICE_LEXICON };
