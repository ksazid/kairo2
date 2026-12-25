/**
 * Shadow layers (2026-12-20): fetch/ask/render layers serve shadow
 * core, never override it. Structured-data-first evidence, blocked
 * fallback, lexicon-only offer, identity-weighted category, clean
 * location, sector media pool. Old paths preserved commented in
 * callers (OLD PATH DISABLED 2026-12-20), not deleted.
 */
import { containsTermPhrase, findTermPhrase, OWNER_TAP_DEFAULTS, primaryOfferCluster, SECTOR_SERVICE_LEXICON, straightLocationSuggestion, straightMediaAllowed, straightSectorPack, type DemoPack } from "./straight-path";

const clean = (s = "") => String(s).replace(/<[^>]*>/g, " ")
  .replace(/&amp;|&#0?38;/g, "&").replace(/&nbsp;|&#160;/g, " ")
  .replace(/&#0?39;|&apos;|&rsquo;/g, "'").replace(/&quot;/g, '"')
  .replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim();
const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return m ? clean(m[1] ?? m[2] ?? "") : "";
};

/** Trafilatura/extruct-style cleaning, zero deps: drop script/style/
 *  nav/header/aside/form boilerplate, keep main text. Cleaning only —
 *  truth is decided by lexicon/gate, never by cleaned text alone. */
export function cleanEvidenceText(html = ""): string {
  return clean(html
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(nav|header|aside|form|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " "));
}

export interface StructuredEvidence {
  title: string; description: string; siteName: string;
  jsonLdTypes: string[]; orgName: string; address: string;
  telephone: string; footerText: string; contactText: string;
  serviceUrls: string[]; identityText: string; bodyText: string;
}

/** Structured-data-first: JSON-LD, OpenGraph, title/meta, footer,
 *  contact links, sitemap service URLs — before body headings. */
export function parseStructuredEvidence(html = "", url = "", sitemapUrls: string[] = []): StructuredEvidence {
  const meta: Record<string, string> = {};
  for (const m of html.matchAll(/<meta[^>]+>/gi)) {
    const k = attr(m[0], "property") || attr(m[0], "name");
    if (k) meta[k.toLowerCase()] = attr(m[0], "content");
  }
  const title = clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const ld: Array<Record<string, unknown>> = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (x: unknown): void => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object") { ld.push(x as Record<string, unknown>); walk((x as Record<string, unknown>)["@graph"]); }
      };
      walk(JSON.parse(m[1]!));
    } catch { /* malformed JSON-LD is ignored, never guessed */ }
  }
  const org = ld.find((x) => /LocalBusiness|Organization|Restaurant|Hotel|Dentist|Medical|RealEstate|HealthAndBeauty|HairSalon/i.test(String(x["@type"] || ""))) || {};
  const addr = (org.address && typeof org.address === "object") ? org.address as Record<string, unknown> : {};
  const address = clean([addr.streetAddress, addr.addressLocality, addr.postalCode,
    typeof addr.addressCountry === "string" ? addr.addressCountry : ""].filter(Boolean).join(", "))
    || (typeof org.address === "string" ? clean(org.address) : "");
  const footerText = clean((html.match(/<footer[\s\S]*?<\/footer>/i) || [])[0] || "");
  const contactText = clean([...html.matchAll(/href=["'](?:tel:|mailto:)([^"']+)["']/gi)].map((m) => m[1]).join(" "));
  const serviceUrls = sitemapUrls.filter((u) =>
    /\/(services?|treatments?|menu|rooms?|suites?|properties|dining|salon|hair|dental|clinic)[\w/-]*$/i.test(u)).slice(0, 12);
  const bodyText = cleanEvidenceText(html);
  const identityText = clean([title, meta["og:title"], meta["og:site_name"], org.name,
    (ld.map((x) => String(x["@type"] || "")).join(" ")), url].filter(Boolean).join(" "));
  return {
    title, description: clean(meta.description || meta["og:description"] || ""),
    siteName: meta["og:site_name"] || "", jsonLdTypes: ld.map((x) => String(x["@type"] || "")).filter(Boolean),
    orgName: clean(String(org.name || "")), address,
    telephone: clean(String(org.telephone || "")), footerText, contactText,
    serviceUrls, identityText, bodyText,
  };
}

/** Offer = top evidenced lexicon service only. Collections, listings,
 *  headings, generic "Treatments", food junk (curries on a dental
 *  page) never become offer. No lexicon hit => undefined (owner tap). */
const OFFER_REJECT = /\b(collections?|gifting|garage|basement|curries|curry|treatments|services|properties available|rooms?|spa|headings?|our collection|glimpse|art of)\b/i;
export function topLexiconOffer(evidence: string, pack: string): string | undefined {
  // Lexicon match under shared morphology (fix-loop13 A):
  // hyphen/plural/glued evidence evidences the canonical pack
  // term. OLD PATH DISABLED: literal substring.
  const hits = (SECTOR_SERVICE_LEXICON[pack] ?? [])
    .filter((p) => containsTermPhrase(evidence, p)
      && !OFFER_REJECT.test(p));
  if (!hits.length) return undefined;
  // Identity-first (gaps3): earliest evidenced phrase leads, so a
  // physio/barber/restaurant identity is never beaten by lexicon
  // order. OLD PATH DISABLED: multi-word/lexicon order decided.
  // hits.sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length);
  hits.sort((a, b) => (findTermPhrase(evidence, a)?.start ?? 0)
    - (findTermPhrase(evidence, b)?.start ?? 0)
    || b.length - a.length);
  return hits[0]!.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bAnd\b/g, "and");
}

/** Identity-weighted category: dental/aesthetic identity can never be
 *  Education/salon/hotel from incidental body words. */
export function straightCategorySuggestion(identityText: string, bodyText = ""): string {
  const pack = straightSectorPack(identityText, bodyText);
  const id = `${identityText} ${bodyText}`.toLowerCase();
  // Identity cluster first (gaps3): physio clinic is never a dental
  // clinic, café-primary is never a restaurant, barber never hair.
  // OLD PATH DISABLED: dental/restaurant/hair defaults for the pack.
  if (pack === "clinics") {
    const c = primaryOfferCluster(pack, `${identityText}\n${bodyText}`);
    return c?.key === "physio" ? "Physiotherapy clinic"
      : c?.key === "dental" ? "Dental clinic"
      : c?.key === "aesthetic" ? "Aesthetic clinic" : "Clinic";
  }
  if (pack === "hotels-experiences") return "Hotel";
  if (pack === "hospitality")
    return primaryOfferCluster(pack, `${identityText}\n${bodyText}`)?.key === "cafe" ? "Café" : "Restaurant";
  if (pack === "real-estate") return "Real estate agency";
  if (pack === "salons-spas") {
    const c = primaryOfferCluster(pack, `${identityText}\n${bodyText}`);
    return c?.key === "barber" ? "Barbershop"
      : c?.key === "nails" ? "Nail salon"
      : c?.key === "spa" ? "Spa" : "Hair and beauty salon";
  }
  if (pack === "fitness-coaching") return "Fitness studio";
  return /\b(school|college|university|tuition|academy|courses?)\b/i.test(id) ? "Education" : "General business";
}

/** Location from structured address/footer/postcode. Multi-location
 *  collapses to country; never a guessed city. */
export function locationFromStructured(ev: Pick<StructuredEvidence, "address" | "footerText" | "bodyText">): string | undefined {
  for (const raw of [ev.address, ev.footerText, ev.bodyText]) {
    if (!raw) continue;
    if (/\b(offices|branches|multiple locations|across malta)\b/i.test(raw)
      && (raw.match(/\b(valletta|sliema|birkirkara|mosta|naxxar|attard|swieqi|msida|gzira|floriana|st julian)/gi) || []).length >= 4)
      return "Malta";
    const loc = straightLocationSuggestion(raw);
    if (loc) return loc;
  }
  return undefined;
}

/** Blocked fallback: domain/title/snippet Suggested only + owner taps.
 *  Drafts usable after 3 taps, labelled manual, nothing auto-confirmed,
 *  never 0% dead end. */
export function blockedFallbackSuggestion(brandName: string, websiteUrl = "", snippet = "") {
  const identity = `${brandName} ${websiteUrl}\n${snippet}`;
  const pack: DemoPack = straightSectorPack(identity, snippet);
  const defaults = OWNER_TAP_DEFAULTS[pack]!;
  // No pack-default template (fix-loop5 A.1): a template offer
  // is suggested ONLY when canonical/identity cluster evidence
  // evidences it; otherwise the owner types the offer.
  // OLD PATH DISABLED: pack-default offer by sector alone.
  // Blocked identity still gates the offer first tap: physio clinic
  // gets physiotherapy, café gets café, barber gets barbering —
  // Suggested only, owner tap confirms, never auto-confirmed.
  const clusterOffer = primaryOfferCluster(pack, identity, brandName)?.label;
  return {
    blocked: true as const, label: "manual" as const,
    sectorSuggestion: pack, categorySuggestion: straightCategorySuggestion(identity, snippet),
    audienceSuggestion: defaults.audience, toneSuggestion: defaults.tone,
    offerSuggestion: clusterOffer ?? "", // "" => owner types offer
    locationSuggestion: straightLocationSuggestion(identity),
    usableAfterOwnerTaps: 3, autoConfirmed: [] as string[],
    status: "Suggested" as const,
  };
}

/** Curated sector media pool queries + positive alt lock. Placeholder
 *  is labelled only when no sector match exists — never wrong sector. */
export const SECTOR_MEDIA_POOL: Record<string, string[]> = {
  clinics: ["woman smiling dental clinic", "dentist consultation patient", "aesthetic facial treatment clinic"],
  "hotels-experiences": ["hotel pool mediterranean", "hotel room sea view", "hotel breakfast terrace"],
  hospitality: ["restaurant table plated food", "cafe coffee pastry", "chef plating dish"],
  "real-estate": ["modern apartment interior", "mediterranean house exterior", "living room sea view"],
  "salons-spas": ["hair salon styling", "spa massage treatment", "barber haircut salon"],
  "fitness-coaching": ["gym training workout", "pilates studio class", "yoga studio practice"],
};
export function pickSectorMedia<T extends { alt?: string }>(candidates: T[], pack: string) {
  const match = candidates.find((c) => straightMediaAllowed(pack, c.alt || ""));
  return match
    ? { media: match, placeholder: false as const, label: "Sample imagery · Licensed stock" }
    : { media: null, placeholder: true as const, label: "Sample — add your photo" };
}
