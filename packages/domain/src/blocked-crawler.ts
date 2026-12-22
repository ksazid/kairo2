/**
 * Blocked-crawler fix (2026-12-21). Diagnosis + legitimate fallback
 * only: robots-allowed same-host alternates, structured/OG salvage,
 * identity (name/domain/path) sector inference labelled Suggested.
 * Never bypass a challenge, never scrape Google/Instagram; public
 * listing / authorised Instagram evidence enters owner-confirmed.
 * Old paths preserved commented in callers, not deleted.
 */
import { primaryOfferCluster, straightSectorPack, OWNER_TAP_DEFAULTS, type DemoPack } from "./straight-path";
import { straightAudienceSuggestion } from "./final-fix";

export type BlockedKind = "http-403" | "http-429" | "http-503" | "js-challenge"
  | "js-shell" | "timeout" | "dns" | "thin" | "readable" | "unknown";

const visibleText = (html: string) => html
  .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Diagnose why extraction failed; readable rich pages are never
 *  "blocked" just because a script mentions a challenge vendor. */
export function diagnoseBlocked(html = "", status = 200, errorKind = ""): BlockedKind {
  if (status === 403 || status === 401) return "http-403";
  if (status === 429) return "http-429";
  if (status === 503) return "http-503";
  if (/timeout/i.test(errorKind)) return "timeout";
  if (/dns|ENOTFOUND|hostname/i.test(errorKind)) return "dns";
  const visible = visibleText(html);
  const rich = visible.length > 1200;
  if (/one moment, please|please wait while your request is being verified|window\.location\.reload|sgcaptcha|cdn-cgi\/challenge|just a moment|verify you are human|checking your browser/i.test(html)
    && !rich) return "js-challenge";
  if (/flutter|__NEXT_DATA__|id=["'](?:root|app)["']/i.test(html) && visible.length < 400) return "js-shell";
  if (visible.length < 200) return "thin";
  return "readable";
}

/** robots.txt: paths allowed for * / KairoBrandReference. Unreadable
 *  robots (challenge shell) => null: caller must not guess-allow
 *  alternate crawling beyond the owner-supplied homepage. */
export function robotsAllowedPaths(robotsText: string, agent = "KairoBrandReference"): ((path: string) => boolean) | null {
  if (/one moment, please|<html/i.test(robotsText.slice(0, 500))) return null;
  const groups: Array<{ agents: string[]; disallow: string[]; allow: string[] }> = [];
  let current: (typeof groups)[number] | undefined;
  for (const raw of robotsText.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^(user-agent|disallow|allow)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, key, value] = [m[0], m[1]!.toLowerCase(), m[2]!.trim()];
    if (key === "user-agent") {
      if (!current || current.disallow.length || current.allow.length) {
        current = { agents: [], disallow: [], allow: [] }; groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && value) current[key === "disallow" ? "disallow" : "allow"].push(value);
  }
  const mine = groups.filter((g) => g.agents.includes(agent.toLowerCase()))
    .concat(groups.filter((g) => g.agents.includes("*")));
  const group = mine[0];
  if (!group) return () => true;
  const match = (rule: string, path: string) =>
    path.startsWith(rule.replace(/\*.*$/, "")) && rule !== "/";
  return (path: string) => {
    if (group.allow.some((r) => match(r, path))) return true;
    return !group.disallow.some((r) => r === "/" || match(r, path));
  };
}

/** Expanded alternate plan: sitemap-discovered + defaults incl.
 *  pricing/fees/treatments/rooms. Same-host only, robots-filtered
 *  by caller. */
export function blockedAlternatePaths(websiteUrl: string, sitemapUrls: string[] = []): string[] {
  let origin = "";
  try { origin = new URL(websiteUrl).origin; } catch { return []; }
  // Targeted field contract (2026-12-22): fetch relevant only —
  // services/photos/contact/location. Pricing/listings pages are
  // NOT crawled (prices go stale; owner confirms/updates). Menu
  // only as services evidence, ranked after services/gallery.
  // OLD PATH DISABLED 2026-12-22: gaps3 pricing-first crawl.
  const wanted = /\/(treatments?|services?|gallery|photos|rooms?|contact|about|location|find-us|book|visit|menu|menus)[\w/-]*$/i;
  const rank = (u: string) => {
    const p = (() => { try { return new URL(u).pathname; } catch { return u; } })();
    return /treatments?|services?/.test(p) ? 0
      : /gallery|photos/.test(p) ? 1
      : /contact|location|find-us|visit/.test(p) ? 2
      : /rooms?/.test(p) ? 3
      : /menu/.test(p) ? 4 : 5;
  };
  const fromSitemap = sitemapUrls.filter((u) => {
    try { return new URL(u).origin === origin && wanted.test(new URL(u).pathname); } catch { return false; }
  }).sort((a, b) => rank(a) - rank(b));
  const defaults = ["/services", "/treatments", "/gallery", "/contact", "/about", "/location", "/rooms", "/menu"]
    .map((p) => origin + p);
  return [...new Set([...fromSitemap.slice(0, 8), ...defaults])].slice(0, 12);
}

/** Structured/OG salvage from a page the health gate calls blocked:
 *  title, meta description, JSON-LD name/address/services/prices are
 *  literal evidence, labelled Suggested. Challenge shells salvage
 *  nothing (their meta is the challenge, not the brand). */
export function salvageStructuredEvidence(html: string): string | undefined {
  if (diagnoseBlocked(html) === "js-challenge") return undefined;
  const meta = (key: string) =>
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)`, "i"))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, "i"))?.[1];
  const title = visibleText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const ld = [...html.matchAll(/"(?:name|description|addressLocality|streetAddress|servesCuisine)"\s*:\s*"([^"]{2,160})"/g)]
    .map((m) => m[1]!);
  const parts = [title, meta("description"), meta("og:title"), meta("og:description"), ...ld]
    .filter((v): v is string => Boolean(v && v.trim().length > 2));
  const unique = [...new Set(parts.map((p) => p.replace(/\s+/g, " ").trim()))];
  const text = unique.join(". ");
  return text.length >= 40 ? text.slice(0, 4000) : undefined;
}

/** Sector from identity only (brand name + domain stem + URL path),
 *  for blocked brands. Concatenated stems tokenised: prodentcare ->
 *  clinics, hairhaven -> salons-spas. No token => generic honest. */
export function sectorFromIdentity(brandName: string, websiteUrl: string): DemoPack {
  let path = "";
  try { const u = new URL(websiteUrl); path = `${u.hostname} ${u.pathname}`; } catch { /* name only */ }
  return straightSectorPack(`${brandName} ${path}`, "");
}

export interface BlockedIdentityProposal {
  section: string; fieldKey: string; value: string; sourceIds: string[];
  evidence: "inferred"; evidenceQuote: string; confidence: "medium";
}
const PACK_LABEL: Record<string, string> = {
  clinics: "Clinics, dental & aesthetics", "hotels-experiences": "Hotels & experiences",
  hospitality: "Restaurants & cafés", "real-estate": "Real estate",
  "salons-spas": "Salons, spas & barbers", "fitness-coaching": "Fitness & wellness",
};
/** Blocked-brand proposals: sector/audience/tone Suggested from
 *  identity, offer left to owner pack (never invented). Quote makes
 *  provenance explicit so the write gate can allow sector. */
export function blockedIdentityProposals(brandName: string, websiteUrl: string): BlockedIdentityProposal[] {
  const pack = sectorFromIdentity(brandName, websiteUrl);
  if (pack === "generic") return [];
  const quote = `Blocked-site identity inference from brand name/domain (${pack}); website could not be read, owner must confirm. Connect authorised Instagram or add a public listing to enrich.`;
  const mk = (section: string, fieldKey: string, value: string): BlockedIdentityProposal =>
    ({ section, fieldKey, value, sourceIds: [], evidence: "inferred", evidenceQuote: quote, confidence: "medium" });
  const audience = pack === "fitness-coaching" || pack === "salons-spas"
    ? OWNER_TAP_DEFAULTS[pack]?.audience : straightAudienceSuggestion(pack, `${brandName} ${websiteUrl}`);
  // Identity cluster offer (final proof): The Barber Room blocked ->
  // "Barbering and grooming" Suggested, never generic hair treatments;
  // Pro Lets -> "Rentals and lettings", never sales. Suggested only.
  const clusterOffer = primaryOfferCluster(pack, `${brandName} ${websiteUrl}`)?.label
    // Contract tap 3 prefilled: pack offer Suggested for packs with
    // no identity cluster (be.HOTEL -> Hotel stays and rooms).
    // OLD PATH DISABLED: cluster-only, hotel/fitness offer Unknown.
    ?? ({ "hotels-experiences": "Hotel stays and rooms",
      "fitness-coaching": "Gym memberships and classes",
      "real-estate": "Property sales and lettings" } as Record<string, string>)[pack];
  return [
    mk("identity", "identity.sector", PACK_LABEL[pack]!),
    mk("identity", "identity.sector-pack-id", pack),
    ...(clusterOffer ? [mk("identity", "identity.products-services", clusterOffer)] : []),
    ...(audience ? [mk("audience", "audience.primary", audience)] : []),
    ...(OWNER_TAP_DEFAULTS[pack]?.tone ? [mk("voice", "voice.tone", OWNER_TAP_DEFAULTS[pack]!.tone)] : []),
  ];
}
