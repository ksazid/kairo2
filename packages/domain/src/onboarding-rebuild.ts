/**
 * Onboarding straight-path REBUILD (2026-12-21, Sazid: no patches).
 * Single path, replacing layered suggestion generation as the default:
 *   scrape standard only -> infer Suggested -> owner 3 taps ->
 *   cited facts (store) -> deterministic retrieval -> specific drafts.
 * Old paths preserved commented in callers (OLD PATH DISABLED
 * 2026-12-20), not deleted. Nothing auto-confirms; inference is
 * Suggested with reason; prices need channel+date; tone sector-locked.
 */
import { isBotShell, parseOfferPrices, straightAudienceSuggestion, type ParsedPrice } from "./final-fix";
import { categoryExpertiseLabel, containsTermPhrase, findTermPhrase, OWNER_TAP_DEFAULTS, SECTOR_SERVICE_LEXICON, straightLocationSuggestion, straightMediaAllowed, straightSectorPack, type DemoPack } from "./straight-path";
import { claimReceipt, queryCitedFacts, type CitedFact } from "./cited-facts";
import { sectorBrandBrainFromStraightPath } from "./sector-brand-brain";
import { formatPriceProvenance, hasProvenancedPrice, priceContext, pricedOfferCompatible } from "./price-provenance";
import { rankMediaUrls, sanitizeAudienceValue } from "./typed-fact";
import { isLogoLikeMedia, isPriceGarble, isUsableMediaUrl, sentenceCasePhrase } from "./extraction-quality-gate";

export interface StandardScrape {
  name?: string; location?: string; address?: string; contact?: string;
  socials: string[]; logo?: string; colours: string[];
  photos: Array<{ url: string; alt: string }>;
  serviceHeadings: string[]; prices: ParsedPrice[];
  blocked: boolean; evidenceText: string; sourceUrl: string;
}
const strip = (h: string) => h.replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const meta = (h: string, key: string) =>
  h.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)`, "i"))?.[1]
  ?? h.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, "i"))?.[1];

/** 1. Scrape standard only. Structured/OG/headings/contact/socials/
 *  photos/prices. Bot-shell => blocked honest, zero invented fields. */
export function scrapeStandard(html: string, sourceUrl: string, observedDate: string, status = 200): StandardScrape {
  const blocked = isBotShell(html, status);
  const text = blocked ? "" : strip(html);
  const ld = [...html.matchAll(/"addressLocality"\s*:\s*"([^"]+)"/g)].map((m) => m[1]!);
  const street = html.match(/"streetAddress"\s*:\s*"([^"]+)"/)?.[1];
  const name = blocked ? undefined
    : (meta(html, "og:site_name") ?? html.match(/"name"\s*:\s*"([^"]{2,60})"/)?.[1]
      ?? strip(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").split(/[|–—-]/)[0]?.trim()) || undefined;
  const headings = blocked ? [] : [...html.matchAll(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi)]
    .map((m) => strip(m[1]!)).filter((v) => v.length > 2 && v.length < 80);
  // Real brand images only: og:image + <img> (src/data-src/srcset,
  // alt either side), resolved absolute, logo/icon/sprite/pixel out.
  // OLD PATH DISABLED 2026-12-21: og:image kept even when a logo,
  // relative URLs unresolved, alt-before-src and lazy images missed.
  const resolvePhoto = (raw: string | undefined): string | undefined => {
    if (!raw || /logo|icon|sprite|pixel|favicon/i.test(raw)) return undefined;
    try {
      const url = new URL(raw, sourceUrl);
      return ["http:", "https:"].includes(url.protocol) ? url.toString() : undefined;
    } catch { return undefined; }
  };
  const photoCandidates = blocked ? [] : [
    { url: meta(html, "og:image"), alt: meta(html, "og:image:alt") ?? name ?? "" },
    ...[...html.matchAll(/<img\b[^>]*>/gi)].map((m) => {
      const tag = m[0];
      const attr = (key: string) => tag.match(new RegExp(`${key}=["']([^"']+)["']`, "i"))?.[1];
      return {
        url: attr("src") ?? attr("data-src") ?? attr("srcset")?.split(",")[0]?.trim().split(/\s+/)[0],
        alt: attr("alt") ?? "",
      };
    }),
  ];
  const seenPhotos = new Set<string>();
  const photos = photoCandidates.flatMap((p) => {
    const url = resolvePhoto(p.url);
    if (!url || seenPhotos.has(url)) return [];
    seenPhotos.add(url);
    return [{ url, alt: p.alt }];
  }).slice(0, 12);
  return {
    name, blocked, sourceUrl, evidenceText: text,
    location: blocked ? undefined : (ld[0] ? `${ld[0]}, Malta` : straightLocationSuggestion(text)),
    address: street, contact: html.match(/href=["']tel:([^"']+)/i)?.[1] ?? html.match(/href=["']mailto:([^"']+)/i)?.[1],
    socials: [...new Set([...html.matchAll(/href=["'](https?:\/\/(?:www\.)?(?:instagram|facebook)\.com\/[^"']+)/gi)].map((m) => m[1]!))],
    logo: meta(html, "og:image") && /logo/i.test(meta(html, "og:image")!) ? meta(html, "og:image") : undefined,
    colours: [meta(html, "theme-color")].filter(Boolean) as string[],
    photos, serviceHeadings: headings,
    prices: blocked ? [] : parseOfferPrices(text, "website", observedDate).filter((p) => !p.listing),
  };
}

export interface Suggestion { field: string; value: string; status: "Suggested" | "Unknown"; reason: string; evidence: string }
export interface OnboardingSuggestions {
  pack: DemoPack; sector: Suggestion; audience: Suggestion; offer: Suggestion;
  tone: Suggestion; location: Suggestion; services: string[];
}
/** 2. Infer missing as Suggested only, sector-locked tone (fitness
 *  never hospitality), offer lexicon-literal or Unknown. */
export function inferSuggestions(scrape: StandardScrape, brandName = ""): OnboardingSuggestions {
  const identity = `${brandName} ${scrape.name ?? ""} ${scrape.sourceUrl}`;
  const pack = straightSectorPack(identity, scrape.evidenceText);
  // Identity-first service order (gaps3): brand identity leads the
  // evidence, earliest evidenced service first — lexicon order
  // (dental/nails before physio/barber) never decides the offer.
  // OLD PATH DISABLED: services in SECTOR_SERVICE_LEXICON order.
  // Lexicon match under shared morphology (fix-loop13 A):
  // hyphen/plural/glued evidence evidences the canonical pack
  // term, ordered by its evidenced position. OLD PATH
  // DISABLED: literal substring on lowercased evidence.
  const identityEvidence = `${identity} ${scrape.evidenceText}`;
  const services = (SECTOR_SERVICE_LEXICON[pack] ?? [])
    .filter((p) => containsTermPhrase(scrape.evidenceText, p))
    .filter((p, i, all) => !all.some((q, j) => j !== i
      && containsTermPhrase(q, p) && q.length > p.length))
    .sort((a, b) => (findTermPhrase(identityEvidence, a)?.start ?? 0)
      - (findTermPhrase(identityEvidence, b)?.start ?? 0)
      || b.length - a.length);
  const headingServices = scrape.serviceHeadings.filter((h) =>
    (SECTOR_SERVICE_LEXICON[pack] ?? [])
      .some((p) => containsTermPhrase(h, p)));
  const offerValue = services.length
    ? services.slice(0, 3).map((p) => p.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bAnd\b/g, "and")).join(", ")
    : headingServices[0];
  const sug = (field: string, value: string | undefined, reason: string): Suggestion =>
    value ? { field, value, status: "Suggested", reason, evidence: scrape.sourceUrl }
      : { field, value: "Unknown", status: "Unknown", reason, evidence: scrape.sourceUrl };
  return {
    pack, services,
    sector: sug("sector", pack === "generic" ? undefined : pack, `Sector lexicon on name/domain/headings (${pack})`),
    audience: sug("audience", pack==="fitness-coaching"||pack==="salons-spas" ? OWNER_TAP_DEFAULTS[pack]?.audience : straightAudienceSuggestion(pack, scrape.evidenceText), `Sector-locked audience default for ${pack}`),
    offer: sug("offer", offerValue, services.length ? "Lexicon service literally in evidence" : "No evidenced service — Unknown, owner types offer"),
    tone: sug("tone", OWNER_TAP_DEFAULTS[pack]?.tone, `Sector-locked tone for ${pack}, never cross-sector`),
    location: sug("location", scrape.location, scrape.location ? "Structured/address evidence, owner confirms" : "No location evidence — Unknown"),
  };
}

/** 3. Cited-fact store abstraction. Postgres in prod (SQL below),
 *  in-memory local. Suggested unretrievable until owner confirms. */
export interface CitedFactStore {
  put(facts: CitedFact[]): Promise<void>;
  all(subject: string): Promise<CitedFact[]>;
}
export class InMemoryCitedFactStore implements CitedFactStore {
  private rows: CitedFact[] = [];
  async put(facts: CitedFact[]) {
    for (const f of facts) {
      this.rows = this.rows.filter((r) => !(r.subject === f.subject && r.predicate === f.predicate && r.status === f.status));
      this.rows.push(f);
    }
  }
  async all(subject: string) { return this.rows.filter((r) => r.subject === subject); }
}
export const CITED_FACTS_SQL = `
CREATE TABLE IF NOT EXISTS cited_facts (
  subject text NOT NULL, predicate text NOT NULL, value text NOT NULL,
  source text NOT NULL, evidence text NOT NULL,
  status text NOT NULL CHECK (status IN ('Suggested','Confirmed','Blocked','Stale')),
  version int NOT NULL DEFAULT 1, confirmed_by text, confirmed_at timestamptz,
  PRIMARY KEY (subject, predicate, status));
-- Retrieval (Hunter/writer/Ask): SELECT * FROM cited_facts
--  WHERE subject=$1 AND status='Confirmed' ORDER BY predicate, value;`;

/** Owner 3 taps create Confirmed cited facts server-side. */
export async function confirmOwnerTaps(
  store: CitedFactStore, brand: string,
  taps: { sector: string; audience: string; offer: string; location?: string },
  sourceUrl: string,
): Promise<CitedFact[]> {
  const facts: CitedFact[] = ([
    ["sector", taps.sector], ["audience", taps.audience], ["offer", taps.offer],
    ...(taps.location ? [["location", taps.location] as const] : []),
  ] as Array<[string, string]>).map(([predicate, value]) => ({
    subject: brand, predicate, value, source: `owner-tap:${sourceUrl}`,
    evidence: `Owner confirmed ${predicate} in onboarding 3 taps`, status: "Confirmed" as const, version: 1,
  }));
  await store.put(facts);
  return facts;
}

/** Residual manual max 3: only location/contact/price if missing.
 *  Deep fields are optional-later, never counted manual (no 17). */
export function residualQuestions(scrape: StandardScrape, s: OnboardingSuggestions): string[] {
  const q: string[] = [];
  if (s.location.status === "Unknown") q.push("location");
  if (!scrape.contact) q.push("contact");
  if (!scrape.prices.length) q.push("price (optional, channel+date)");
  return q.slice(0, 3);
}

/** Real-media rank: hero/og/gallery before generic uploads. */
export function mediaRank(url: string): number {
  return /hero|og[-_]?image|banner|cover/i.test(url) ? 0
    : /gallery|photos?|images?|uploads?/i.test(url) ? 1 : 2;
}

/** 6. Media: real photo first, sector-matched stock, placeholder
 *  labelled last resort only. */
export function pickOnboardingMedia(
  pack: string, real: Array<{ url: string; alt: string }>,
  stock: Array<{ url: string; alt: string; attribution?: string }>,
  brandName = "",
): { kind: "real" | "stock" | "placeholder"; url?: string; label: string } {
  // Real media before sample/placeholder (gaps3): og/hero/gallery
  // real photos first, logo/icon/sprite/pixel never a post photo.
  // OLD PATH DISABLED: first non-logo real image in list order.
  const r = [...real]
    .filter((p) => p.url && isUsableMediaUrl(p.url) && !isLogoLikeMedia(p.url, p.alt, brandName))
    .sort((a, b) => mediaRank(a.url) - mediaRank(b.url))[0];
  if (r) return { kind: "real", url: r.url, label: "Your photo" };
  const s = stock.find((p) => straightMediaAllowed(pack, p.alt));
  // Stock attribution is always exactly Licensed stock
  // (loop31 B): a supplied credit/claim tail never shows.
  if (s) return { kind: "stock", url: s.url, label: "Sample imagery · Licensed stock" };
  return { kind: "placeholder", label: "Add your photo (placeholder)" };
}

const SECTOR_CTA: Record<string, string> = {
  clinics: "Book an appointment", "hotels-experiences": "Check availability",
  hospitality: "Book a table", "real-estate": "Book a viewing",
  "salons-spas": "Book an appointment", "fitness-coaching": "Start training",
  generic: "Message us",
};
/** 7. Specific drafts from confirmed facts only. No generic
 *  placeholder copy, sector-correct CTA, receipts attached. */
export function specificDrafts(brand: string, facts: CitedFact[], mediaLabel: string) {
  const confirmed = queryCitedFacts(facts);
  const get = (p: string) => confirmed.find((f) => f.predicate === p)?.value;
  const sector = get("sector") ?? "generic", offer = get("offer"), audience = get("audience"), location = get("location"), price = get("price");
  if (!offer) return [];
  const cta = SECTOR_CTA[sector] ?? SECTOR_CTA.generic!;
  const where = location ? ` in ${location.replace(/, Malta$/, "")}` : "";
  const mk = (headline: string, caption: string) => ({
    headline, caption, cta, mediaLabel,
    receipts: [claimReceipt(offer, facts), ...(location ? [claimReceipt(location, facts)] : [])],
  });
  return [
    mk(`${offer}${where} at ${brand}`,
      `${offer} at ${brand}${where}${price ? ` from ${price}` : ""}.${audience ? ` For ${sentenceCasePhrase(audience, [brand, location ?? ""])}.` : ""} ${cta}.`),
    // Whole-category expertise (gaps3): "Nails, barbering and
    // grooming" for a barber brand leads with barbering, not "Nails".
    // OLD PATH DISABLED: offer.split(",")[0] first-word headline.
    mk(`New to ${brand}? Start with ${categoryExpertiseLabel(offer, brand, brand) ?? offer.split(",")[0]}`,
      `Start with ${sentenceCasePhrase(categoryExpertiseLabel(offer, brand, brand) ?? offer.split(",")[0]!, [brand, location ?? ""])} at ${brand}${where} — confirmed by the owner, no invented claims. ${cta}.`),
    mk(`Your guide to ${sentenceCasePhrase(categoryExpertiseLabel(offer, brand, brand) ?? offer.split(",")[0]!, [brand, location ?? ""])}${where}`,
      `A save-worthy guide from ${brand}: ${offer}. ${cta}.`),
  ];
}

/** End-to-end straight path (local proof surface). */
export async function runOnboardingStraightPath(input: {
  html: string; url: string; brand: string; observedDate: string;
  stock?: Array<{ url: string; alt: string; attribution?: string }>;
  store?: CitedFactStore;
}) {
  const scrape = scrapeStandard(input.html, input.url, input.observedDate);
  const suggestions = inferSuggestions(scrape, input.brand);
  const store = input.store ?? new InMemoryCitedFactStore();
  // Suggested facts stored but unretrievable until taps confirm.
  await store.put([suggestions.sector, suggestions.audience, suggestions.offer, suggestions.location]
    .filter((s) => s.status === "Suggested")
    .map((s) => ({ subject: input.brand, predicate: s.field, value: s.value, source: s.evidence, evidence: s.reason, status: "Suggested" as const, version: 1 })));
  const beforeTaps = queryCitedFacts(await store.all(input.brand));
  const taps = {
    sector: suggestions.pack,
    audience: suggestions.audience.value,
    offer: suggestions.offer.status === "Suggested" ? suggestions.offer.value : "Owner typed offer",
    ...(suggestions.location.status === "Suggested" ? { location: suggestions.location.value } : {}),
  };
  await confirmOwnerTaps(store, input.brand, taps, input.url);
  const facts = await store.all(input.brand);
  const media = pickOnboardingMedia(suggestions.pack, scrape.photos, input.stock ?? [], input.brand);
  return {
    scrape, suggestions,
    // OLD PATH preserved: residualQuestions() kept for compatibility;
    // sector Brand Brain residual (max 3, ranked, exact slot) is the
    // question surface from 2026-12-21. Nothing auto-confirms.
    residual: residualQuestions(scrape, suggestions),
    brandBrain: sectorBrandBrainFromStraightPath({
      pack: suggestions.pack, sourceUrl: input.url, observedDate: input.observedDate,
      scrape, suggestions, taps,
    }),
    retrievedBeforeTaps: beforeTaps.length,
    confirmed: queryCitedFacts(facts),
    receiptsVisible: queryCitedFacts(facts).map((f) => `${f.predicate}: ${f.value} [${f.source}]`),
    media, drafts: specificDrafts(input.brand, facts, media.label),
    offerPrices: scrape.prices.length ? "evidenced" : "Unknown (not Blocked)",
  };
}

/** Live wiring (2026-12-21): straight-path suggestions as Brand Brain
 *  proposals for bootstrap. Authoritative for sector/audience/offer/
 *  tone/location/services; Suggested/inferred only, owner tap confirms.
 *  References are reader excerpts (text), rebuilt into minimal HTML so
 *  scrapeStandard stays the single scrape path. */
export interface StraightPathProposal {
  section: string; fieldKey: string; value: string; sourceIds: string[];
  evidence: "inferred"; evidenceQuote: string; confidence: "medium";
}
const PACK_LABEL: Record<string, string> = {
  clinics: "Clinics, dental & aesthetics", "hotels-experiences": "Hotels & experiences",
  hospitality: "Restaurants & cafés", "real-estate": "Real estate",
  "salons-spas": "Salons, spas & barbers", "fitness-coaching": "Fitness & wellness",
};
export function straightPathProposals(
  references: Array<{ url: string; title?: string; excerpt: string; sourceId: string;
    extraction?: { images?: Array<{ url: string; alt?: string }>;
      offers?: Array<{ name?: string; amount: number; currency: string; url?: string; channel: string; observedAt: string }> } }>,
  brandName: string, observedDate: string,
): StraightPathProposal[] {
  const real = references.filter((r) => r.sourceId && r.sourceId !== "synthetic-fallback");
  if (!real.length) return [];
  const html = real.map((r) =>
    `<title>${r.title ?? brandName}</title><p>${r.excerpt}</p>`).join("\n");
  const rawScrape = scrapeStandard(html, real[0]!.url, observedDate);
  /* Typed extraction rescues a thin excerpt: evidenced offers/images
     are real evidence even when visible text is short.
     OLD PATH DISABLED: blocked/thin excerpt returned [] and typed
     price/photos were lost. True bot shells have no typed extraction. */
  const hasTyped = real.some((r) => r.extraction?.offers?.length || r.extraction?.images?.length);
  if (rawScrape.blocked && !hasTyped) return [];
  const scrape = rawScrape.blocked ? {
    ...rawScrape, blocked: false,
    evidenceText: real.map((r) => `${r.excerpt} ${(r.extraction?.offers ?? []).map((o) => o.name ?? "").join(" ")}`).join(" "),
    prices: [],
  } : rawScrape;
  const s = inferSuggestions(scrape, brandName);
  /* Identity-tokenless brands (Apex, Century 21: name/domain carry no
     sector token) must not lose evidenced price/photos.
     OLD PATH DISABLED 2026-12-21 (permanent regression):
     if (straightSectorPack(`${brandName} ${real[0]!.url}`, "") !== s.pack) return [];
     Now: identity naming a DIFFERENT demo sector still blocks sector
     inference (fashion "beauty" never overrides), but price/photo
     proposals survive; identity naming NO sector with >=2 evidenced
     lexicon services allows the full straight path (Suggested only). */
  const identityPack = straightSectorPack(`${brandName} ${real[0]!.url}`, "");
  const identityMismatch = identityPack !== s.pack
    && !(identityPack === "generic" && s.pack !== "generic" && s.services.length >= 2);
  const sourceIds = real.map((r) => r.sourceId);
  const out: StraightPathProposal[] = [];
  const add = (section: string, fieldKey: string, sug: Suggestion) => {
    if (sug.status === "Suggested") out.push({
      section, fieldKey, value: sug.value, sourceIds,
      evidence: "inferred", evidenceQuote: sug.reason, confidence: "medium",
    });
  };
  if (!identityMismatch && s.pack !== "generic") out.push({
    section: "identity", fieldKey: "identity.sector", value: PACK_LABEL[s.pack]!,
    sourceIds, evidence: "inferred", evidenceQuote: s.sector.reason, confidence: "medium",
  });
  if (!identityMismatch) add("audience", "audience.primary", s.audience);
  // Specificity: evidenced price rides the offer with channel+date
  // provenance (never a bare number); listing prices already excluded
  // in scrapeStandard. No price evidence => offer only, price Unknown.
  // Typed subpage extraction offers first (gaps3): pricing/menu/
  // treatments/listings pages carry name+amount+channel+date.
  // Listing prices isolated, never a Suggested offer price.
  // OLD PATH DISABLED: excerpt-text price only, typed offers dropped.
  const typedCandidates = real.flatMap((r) => r.extraction?.offers ?? [])
    .filter((o) => o.amount > 0 && o.amount < 20000 && o.channel && o.observedAt
      && !/\b(?:penthouse|apartment|villa|maisonette|listing|for sale|bedroom)\b/i.test(`${o.name ?? ""} ${o.url ?? ""}`)
      // Item binding + garble gate at extraction (fresh 35013b5):
      // nameless / multi-currency / caps-splice names never become
      // a priced offer. OLD PATH DISABLED 2026-12-22: "Website
      // price" fallback name, name text ungated.
      && Boolean(o.name?.trim())
      && !isPriceGarble(`${o.name} — ${o.currency} ${o.amount.toFixed(2)}`));
  // Context-matched price first (hotel stay price beats set-menu
  // price); a dining price keeps its own name, never inherits rooms.
  const typedOffer = typedCandidates.find((o) =>
      pricedOfferCompatible(`${o.name ?? ""} ${o.url ?? ""}`, s.offer.status === "Suggested" ? s.offer.value : "", s.pack)
      && priceContext(`${o.name ?? ""} ${o.url ?? ""}`) !== "unknown")
    ?? typedCandidates.find((o) => o.name)
    ?? typedCandidates[0];
  const priceItem = (p: (typeof scrape.prices)[number]) =>
    // Identity offer suggestion wins when the bound price is
    // compatible with it (Rebekah fine dining + set-menu price);
    // otherwise the literally bound item name (Dental exam €30).
    (s.offer.status === "Suggested" && p.name
      && pricedOfferCompatible(p.name, s.offer.value, s.pack)
      && priceContext(s.offer.value) !== "unknown" ? s.offer.value
    : p.name
    ?? (s.offer.status === "Suggested" && pricedOfferCompatible(s.offer.value, s.offer.value, s.pack)
      && priceContext(s.offer.value) !== "unknown" ? s.offer.value : ""));
  const price = scrape.prices.find((p) => {
    const item = priceItem(p);
    return Boolean(item.trim()) && !isPriceGarble(`${item} — ${p.currency} ${p.amount.toFixed(2)}`);
  });
  if (typedOffer) out.push({
    section: "identity", fieldKey: "identity.offers",
    value: `${typedOffer.name ?? "Website price"} — ${typedOffer.currency} ${typedOffer.amount.toFixed(2)} ${formatPriceProvenance(typedOffer.channel, typedOffer.observedAt)}`,
    sourceIds, evidence: "inferred",
    evidenceQuote: `Explicit price in evidence (${typedOffer.channel} · ${typedOffer.observedAt.slice(0, 10)}${typedOffer.url ? `; ${typedOffer.url}` : ""})`,
    confidence: "medium",
  });
  else if (price) out.push({
    section: "identity", fieldKey: "identity.offers",
    // Real explicit price flows even when no lexicon offer matched;
    // provenance channel+date always rides with it.
    // OLD PATH DISABLED 2026-12-21: price dropped unless offer Suggested.
    value: `${priceItem(price)} — ${price.currency} ${price.amount.toFixed(2)} ${formatPriceProvenance(price.channel, price.observedDate)}`,
    sourceIds, evidence: "inferred",
    evidenceQuote: `Explicit price in evidence (${price.channel} · ${price.observedDate})`,
    confidence: "medium",
  }); else if (!identityMismatch) add("identity", "identity.offers", s.offer);
  // Real brand photos flow to media (sample stock is fallback only):
  // typed extraction images, else "Brand photos:" URLs in excerpt.
  const brandPhotos = [...new Set([
    // Alt-aware: alt naming a logo or exactly the brand is a mark,
    // even when the filename carries no logo token (4Strength).
    ...real.flatMap((r) => (r.extraction?.images ?? [])
      .filter((i) => !isLogoLikeMedia(i.url, i.alt ?? "", brandName)).map((i) => i.url)),
    ...real.flatMap((r) => [...r.excerpt.matchAll(/Brand photos:\s*([^\n]+)/gi)]
      .flatMap((m) => m[1]!.match(/https?:\/\/[^\s"']+/g) ?? [])),
  ])].filter((url) => isUsableMediaUrl(url) && !isLogoLikeMedia(url, "", brandName));
  // Media binds to sector+item: cross-sector subjects (clinic pool/
  // person) are excluded, relevant real photos first (Medina proof).
  // OLD PATH DISABLED: og/hero/gallery rank only, subject ignored.
  const brandPhotosRanked = rankMediaUrls(brandPhotos, {
    pack: s.pack, item: s.offer.status === "Suggested" ? s.offer.value : "", brandName,
  }).slice(0, 6);
  if (brandPhotosRanked.length) out.push({
    section: "content-strategy", fieldKey: "content.brand-photos",
    value: brandPhotosRanked.join("\n"), sourceIds, evidence: "inferred",
    evidenceQuote: "Real brand images extracted from the brand website (not logo/icon)",
    confidence: "medium",
  });
  if (!identityMismatch) {
    add("voice", "voice.tone", s.tone);
    add("identity", "identity.geography", s.location);
  }
  if (!identityMismatch && s.services.length) out.push({
    section: "identity", fieldKey: "identity.products-services",
    value: s.services.map((v) => v.replace(/\b\w/g, (c) => c.toUpperCase())).join(", "),
    sourceIds, evidence: "inferred",
    evidenceQuote: "Lexicon services literally in evidence", confidence: "medium",
  });
  return out;
}
/** Straight-path fields win over generator/fallback proposals.
 *  OLD PATH DISABLED 2026-12-20: layered proposals kept for deep
 *  fields only, never sector/audience/offer/tone/location/services. */
export function mergeStraightPathProposals<T extends { fieldKey: string }>(
  proposals: T[], straight: T[],
): T[] {
  if (!straight.length) return proposals;
  const authoritative = new Set(straight.map((p) => p.fieldKey));
  // Priced offer with channel+date evidence beats lexicon offer.
  const priced = proposals.find((p) => p.fieldKey === "identity.offers"
    && hasProvenancedPrice((p as { value?: string }).value ?? ""));
  // Richer layered audience/offer specifics beat generic straight
  // defaults; straight fills missing/junk only for those two fields.
  const junk = /hospitality|guest stays|receive exclusive|our journal|join (?:our|the) team|cookie|newsletter/i;
  /* Specificity wrong-offer / tone gates (2026-12-21 shadow):
     - voice.tone is sector-locked: straight tone always wins, a
       longer food-led tone never overrides hospitality (Excelsior).
       OLD PATH DISABLED: "voice.tone" was in the richer-override list.
     - identity.offers richer override rejected when it contradicts
       evidenced specific services (café/brunch/bakery over fine
       dining/tasting/fresh pasta — Rebekah's wrong first offer). */
  const straightOffer = (straight.find((p) => p.fieldKey === "identity.offers") as { value?: string } | undefined)?.value ?? "";
  const wrongOffer = (v: string) =>
    /caf[eé]|brunch|bakery/i.test(v) && /fine dining|tasting|fresh pasta|set menu|wine cellar/i.test(straightOffer)
    || /food-led|chef-led|culinary/i.test(v) && /hospitality-led/i.test((straight.find((p) => p.fieldKey === "voice.tone") as { value?: string } | undefined)?.value ?? "");
  // A priced straight offer (channel+date) is never overridden by a
  // longer unpriced layered offer — the real price would be lost.
  const straightPriced = hasProvenancedPrice(straightOffer);
  const richer = new Set(proposals.filter((p) =>
    !(straightPriced && p.fieldKey === "identity.offers" && p !== priced)
    && ["audience.primary", "identity.offers", "identity.geography", "identity.products-services",
     // Generic straight tone (non-demo pack) may be enriched; demo
     // sector-locked tone (-led) may not.
     ...(/-led/i.test((straight.find((q) => q.fieldKey === "voice.tone") as { value?: string } | undefined)?.value ?? "") ? [] : ["voice.tone"])].includes(p.fieldKey)
    && !wrongOffer((p as { value?: string }).value ?? "")
    // Longer is not richer for audience: a website quote/sentence
    // never overrides the sector-pack/Places audience (OPA proof).
    // OLD PATH DISABLED: audience length > 25 won by length alone.
    && (p.fieldKey !== "audience.primary" || Boolean(sanitizeAudienceValue((p as { value?: string }).value ?? "")))
    && ((p as { value?: string }).value ?? "").length > (p.fieldKey === "voice.tone" ? 15 : p.fieldKey === "identity.geography" ? 6 : 25)
    && !junk.test((p as { value?: string }).value ?? "")).map((p) => p.fieldKey));
  const kept = proposals.filter((p) => !authoritative.has(p.fieldKey) || p === priced || richer.has(p.fieldKey));
  return [...kept, ...straight.filter((p) => !(priced && p.fieldKey === "identity.offers") && !richer.has(p.fieldKey))];
}
