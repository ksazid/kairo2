/**
 * Extraction quality gate (2026-12-20, run4 + live Kairo comparison).
 *
 * Root cause it fixes: the readiness/score formula counted completeness,
 * but junk fields (nav/shop/testimonial scraping, locality-list locations,
 * wrong-city audiences, cross-sector category contamination) were stored
 * as ordinary inferred/confirmed facts, so scores overstated truth.
 *
 * Rules, generic across the 5 demo sectors (clinics/dental/aesthetics,
 * hotels/experiences, restaurants/cafés, real estate, salons/spas/fitness):
 * - Services are services: nav, CTA, shop-product, price and testimonial
 *   fragments never survive as products-services/offers.
 * - Location is one address/locality or Unknown. Locality lists and
 *   multi-city contradictions are rejected, never guessed.
 * - Audience city must match confirmed geography, else generic.
 * - Sector/category consistency: education/university signals cannot
 *   coexist with a demo-sector business (Bernards real estate ≠ university).
 * - A field is quality-Confirmed only after passing this gate with source
 *   evidence; garbled fields do not count in readiness/evidence scores.
 * - Brand name evidence must come from the homepage, not a subpage
 *   (Hotel Juliani ≠ "Zest & Café Juliani" from /dining/).
 * - Social links canonicalise to profile URLs only.
 * - Photos: prefer distinct real photos; label reuse honestly.
 */

import { hasProvenancedPrice, normalizePriceProvenance } from "./price-provenance";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"',
  lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', ndash: "–", mdash: "—",
  hellip: "…", euro: "€", pound: "£", copy: "©", reg: "®", trade: "™",
  deg: "°", middot: "·", bull: "•", eacute: "é", egrave: "è", agrave: "à",
  ccedil: "ç", ntilde: "ñ", ouml: "ö", uuml: "ü", auml: "ä",
  // Maltese letters (fresh f069237 town encoding): &Gdot; is Ġ,
  // &gdot; is ġ — case matters, so exact-key lookup runs first.
  Gdot: "Ġ", gdot: "ġ", Hstrok: "Ħ", hstrok: "ħ",
  Cdot: "Ċ", cdot: "ċ", Zdot: "Ż", zdot: "ż",
};

export function decodeHtmlEntities(value: string): string {
  // Double-encoded entities ("&amp;#288;", "&amp;Gdot;") decode in
  // two passes; a single pass left "&Gdot;" in town names.
  // OLD PATH DISABLED 2026-12-22: one pass, lowercased entity keys
  // (Maltese &Gdot;/&gdot; collapsed, town mojibake persisted).
  let text = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decodeHtmlEntitiesOnce(text);
    if (next === text) break;
    text = next;
  }
  return text;
}
function decodeHtmlEntitiesOnce(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (NAMED_ENTITIES[entity]) return NAMED_ENTITIES[entity]!;
    const key = entity.toLowerCase();
    if (key.startsWith("#x")) {
      const code = Number.parseInt(key.slice(2), 16);
      return validCodePoint(code) ? String.fromCodePoint(code) : "";
    }
    if (key.startsWith("#")) {
      const code = Number.parseInt(key.slice(1), 10);
      return validCodePoint(code) ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[key] ?? match;
  });
}

function validCodePoint(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff);
}

export function normalizeFieldText(value: string): string {
  // Encoding repair first (percent/mojibake/entity), then NFKC.
  // OLD PATH DISABLED 2026-12-22: entity decode only.
  return repairTextEncoding(value).normalize("NFKC").replace(/\s+/g, " ").trim();
}
/** Repair text encoding without touching layout: percent-encoded
 *  UTF-8 ("San %C4%A0wann", "Ta%27 Xbiex"), HTML entities (incl.
 *  double-encoded and Maltese &Gdot;), and UTF-8-as-Latin1 mojibake
 *  ("San Ä wann" for San Ġwann, "GÅ¼ira" for Gżira, "MellieÄ§a").
 *  Fresh f069237 town defect. OLD PATH DISABLED 2026-12-22:
 *  normalizeFieldText decoded entities only, so percent/mojibake
 *  towns persisted into display, residual answers and captions. */
export function repairTextEncoding(value: string): string {
  let text = decodeHtmlEntities(value);
  // Percent-encoded runs: decode only well-formed %XX sequences so a
  // literal "50% off" is never mangled.
  if (/%[0-9a-f]{2}/i.test(text)) {
    text = text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
      try { return decodeURIComponent(run); } catch { return run; }
    });
    text = decodeHtmlEntities(text);
  }
  // Mojibake: UTF-8 bytes reinterpreted as Latin-1/Windows-1252.
  // Only attempted when the tell-tale lead chars appear, and only
  // kept when the repair removes them (never corrupts clean text).
  if (/[ÃÄÅâ]/.test(text)) {
    const repaired = text.replace(/[ÃÄÅâ][\u0080-\u00bf\u20ac\u201c\u201d\u2018\u2019\u2013\u2014\u2026\u00a0-\u00ff]?/g, (chunk) => {
      const bytes = [...chunk].map((ch) => {
        const code = ch.codePointAt(0)!;
        const cp1252: Record<number, number> = { 0x20ac: 0x80, 0x201c: 0x93, 0x201d: 0x94, 0x2018: 0x91, 0x2019: 0x92, 0x2013: 0x96, 0x2014: 0x97, 0x2026: 0x85 };
        return cp1252[code] ?? (code <= 0xff ? code : -1);
      });
      if (bytes.some((b) => b < 0)) return chunk;
      try {
        const decoded = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
        return decoded;
      } catch { return chunk; }
    });
    if (!/[ÃÄÅ]/.test(repaired) || repaired.length < text.length) text = repaired;
  }
  return text.replace(/\uFFFD/g, "").normalize("NFC");
}

export function normalizeFieldTextEncoded(value: string): string {
  return repairTextEncoding(value).normalize("NFKC").replace(/\s+/g, " ").trim();
}

/* ------------------------------------------------------------------ */
/* Brand-name de-gluing (fresh f069237)                                */
/* ------------------------------------------------------------------ */

/** Generic descriptor words that extraction glues onto a brand name
 *  when HTML spans join without a space ("GeorgeHotel",
 *  "ExcelHomes", "HotelGeorge", "georgehotel"). A camel boundary
 *  beside one of these is a missing space, never a stylised name —
 *  unlike "ForteDent"/"GiltHealth", which stay verbatim. */
const NAME_DESCRIPTOR = /^(?:hotel|hotels|resort|suites?|restaurant|cafe|café|bakery|bistro|dental|dentist|clinic|medical|aesthetics?|salon|spa|barbers?|fitness|gym|homes?|properties|property|realty|estates?|warehouse|living|malta|gozo|gastrotheque|kitchen|dining|wellness|beauty|hair|nails|lettings|rentals?|agency|group|studios?|centre|center)$/i;
const NAME_PREFIX_WORD = /^(?:the|hotel|restaurant|dental|clinic|salon|spa|cafe|café)$/i;

function deglueToken(rawToken: string): string {
  const punct = rawToken.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
  const token = punct?.[2] ?? rawToken;
  if (!token) return rawToken;
  const deglued = deglueTokenCore(token);
  return `${punct?.[1] ?? ""}${deglued}${punct?.[3] ?? ""}`;
}
function deglueTokenCore(token: string): string {
  // Split on camel boundaries, then re-join with spaces only where a
  // descriptor/prefix word proves the boundary was a lost space.
  const parts = token
    .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1\u0001$2")
    .replace(/([A-ZÀ-Þ]+)([A-ZÀ-Þ][a-zà-ÿ])/g, "$1\u0001$2")
    .split("\u0001").filter(Boolean);
  if (parts.length > 1) {
    let out = parts[0]!;
    for (let i = 1; i < parts.length; i += 1) {
      const prev = parts[i - 1]!;
      const part = parts[i]!;
      const boundary = NAME_DESCRIPTOR.test(part) || NAME_DESCRIPTOR.test(prev)
        || NAME_PREFIX_WORD.test(prev)
        || (i === parts.length - 1 && NAME_DESCRIPTOR.test(part));
      out += boundary ? ` ${part}` : part;
    }
    return out;
  }
  // All-lowercase glued token ending in a descriptor: "georgehotel".
  // The token itself being a descriptor ("warehouse") stays whole.
  const lower = token.toLowerCase();
  if (/^[a-zà-ÿ]{7,}$/.test(lower) && !NAME_DESCRIPTOR.test(lower)) {
    for (const suffix of ["restaurant", "warehouse", "properties", "gastrotheque", "aesthetics", "fitness", "dental", "clinic", "hotel", "salon", "bakery", "bistro", "resort", "suites", "homes", "malta", "cafe", "spa", "gym"]) {
      if (lower.endsWith(suffix) && lower.length - suffix.length >= 3) {
        const head = token.slice(0, token.length - suffix.length);
        const tail = token.slice(token.length - suffix.length);
        return `${head} ${tail[0]!.toUpperCase()}${tail.slice(1)}`;
      }
    }
  }
  return token;
}

/** Brand name with extraction-glued words separated. Applied at
 *  extraction, write gate, display and caption layers so a glued
 *  stored name can never reach copy even before re-extraction. */
export function deglueBrandName(value: string): string {
  // Whitespace (incl. caption paragraph breaks) preserved exactly.
  return repairTextEncoding(value)
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? part : deglueToken(part)))
    .join("");
}

/** A name token that is still glued garble after de-gluing (very
 *  long, multiple camel humps, no descriptor boundary) is not a
 *  confirmable suggestion — owner types the name instead. */
export function isGluedNameGarble(value: string): boolean {
  const text = deglueBrandName(value);
  return text.split(/\s+/).some((token) => {
    const humps = (token.match(/[a-zà-ÿ][A-ZÀ-Þ]/g) ?? []).length;
    return token.length > 20 && humps >= 2;
  });
}

/* ------------------------------------------------------------------ */
/* Token garble: concatenated phrase words + truncated tails           */
/* (fresh 7457f5b r2: claims carried "BlackNovember" and a phrase     */
/* ending in the cut-off token "proces"). One definition shared by    */
/* claims cleanup, admission, readiness and shadow-core.              */
/* OLD PATH DISABLED 2026-12-23: each claims surface checked its own  */
/* truncated/junk subset, so a camel-glued month and a mid-word tail  */
/* passed every surface that did not happen to list that shape.       */
/* ------------------------------------------------------------------ */

/** Temporal words that are phrase words, never half of a brand name:
 *  glued to another common word ("BlackNovember", "SummerSale")
 *  they are a lost space, deterministically repairable by splitting. */
const TEMPORAL_WORD = new Set((
  "january february march april may june july august september october november december "
  + "spring summer autumn fall winter monday tuesday wednesday thursday friday saturday sunday "
  + "christmas easter halloween valentine valentines"
).split(" "));
const COLOUR_WORD = new Set((
  "black white red blue green golden gold silver pink purple orange yellow grey gray brown"
).split(" "));
/** Sector descriptor words that are phrase words, never half of a
 *  brand name on their own: glued to another common word
 *  ("HealthClub", "PersonalTraining", "AsianFusion" — proof
 *  8311d8a LivingWell garble) they are a lost space. Brand-name
 *  suffixes (hotel/clinic/salon/spa/homes/estates/living/well)
 *  are deliberately absent: deglueBrandName owns those, and a
 *  concatenated brand ("LivingWell", "GozoEstates") is not garble.
 *  OLD PATH DISABLED 2026-12-23: temporal/colour halves only, so
 *  descriptor-glued copy saved verbatim. */
const DESCRIPTOR_WORD = new Set((
  "club clubs training classes swimming fusion cuisine dentistry cosmetic "
  + "centre center centres centers studio studios gallery galleries tours tour "
  + "diving veterinary membership memberships rehabilitation physiotherapy "
  + "orthodontics whitening implants removal laser canal root"
).split(" "));
/** Common English / sector vocabulary. A camel token whose halves
 *  are all in here AND carry a temporal/colour half is phrase
 *  garble; a token that IS in here is a complete word, never a
 *  truncated tail. Legit concatenated brand names survive because
 *  at least one half is not common vocabulary ("ForteDent",
 *  "GozoEstates") or the token carries a digit ("Yes2Health"). */
const COMMON_WORD = new Set((
  // temporal / colour / event
  "january february march april may june july august september october november december "
  + "spring summer autumn fall winter monday tuesday wednesday thursday friday saturday sunday "
  + "christmas easter halloween valentine valentines black white red blue green golden gold "
  + "silver pink purple orange yellow grey gray brown sale sales offer offers special specials "
  + "weekend week weeks month months season seasonal escape getaway break breaks holiday holidays "
  + "stay stays night nights day days daily weekly monthly annual morning evening sunset sunrise "
  + "market hour hours minute minutes year years today tomorrow limited exclusive discount discounts "
  + "savings save deal deals package packages voucher vouchers gift gifts gifting card cards free "
  + "new fresh now book booking bookings reservation reservations available including includes include "
  // hospitality / food
  + "hotel hotels resort resorts suite suites room rooms guest guests visitor visitors tourist tourists "
  + "restaurant restaurants cafe cafes bakery bakeries bistro bistros kitchen dining dinner lunch "
  + "breakfast brunch menu menus coffee wine wines food taste tastes tasting flavour flavours flavor "
  + "traditional maltese rabbit beach pool spa garden gardens terrace rooftop sea view views island "
  + "islands village harbour harbor luxury boutique family families couple couples local locals "
  + "traveller travellers traveler travelers diner diners shopper shoppers resident residents "
  + "neighbour neighbours neighbor neighbors retreat discover explore enjoy visit visits visiting "
  + "welcome open opening close closed across throughout within malta gozo "
  // clinics / salons / fitness
  + "dental clinic clinics health wellness fitness gym class classes membership consultation "
  + "consultations whitening implant implants orthodontics cleaning check checks checkup manual manuals appointment appointments "
  + "treatment treatments massage facial facials hair beauty skin body mind smile smiles care caring "
  + "aesthetics aesthetic manicure pedicure waxing barber barbers salon salons coaching training "
  + "workout workouts pilates yoga physiotherapy specialist specialists professional professionals "
  + "patient patients client clients customer customers member members student students child children "
  + "women men people business businesses team teams founder founders leader leaders "
  // real estate / retail / craft
  + "home homes property properties lettings rentals rental buyer buyers seller sellers landlord "
  + "landlords tenant tenants apartment apartments penthouse penthouses villa villas maisonette "
  + "townhouse farmhouse valuation valuations viewing viewings estate estates agency agencies "
  + "craft crafted glass stone stones wood wooden leather satchel satchels handbag handbags "
  + "collection collections meadow mini tote crossbody clutch wallet wallets purse purses scarf "
  + "scarves dress dresses clothing fashion jewellery jewelry pottery ceramics vase vases tumbler "
  + "tumblers candleholder candleholders lighting shop shops store stores range ranges "
  // claim / quality vocabulary (complete forms; truncated prefixes
  // of these are the garble signal, e.g. "proces" -> "process")
  + "process processes procedure procedures experience experiences service services quality expert "
  + "experts trusted leading original best first only guaranteed guarantee guarantees result results "
  + "permanent miracle cure cures number since founded established heritage run owned independent "
  + "award awards winning rated review reviews star stars value values price prices "
  + "accommodation facilities amenities location locations destination destinations journey journeys "
  + "moment moments memory memories story stories tradition traditions passion passionate "
  + "handmade handcrafted designed made built created "
  // Generic sector descriptors (proof 8311d8a): title-case descriptor
  // phrases ("Real Estate", "Health Club", "Asian Fusion",
  // "Cosmetic Dentistry", "Wellness Centre") are vocabulary, never
  // a foreign proper name. Descriptors only — no brand names here;
  // own/Places identity travels via the allowlist instead.
  // OLD PATH DISABLED 2026-12-23: descriptor gaps read as foreign
  // names and blocked Places-matched brands at draft save.
  + "real club clubs asian fusion cuisine cuisines sushi thai indian chinese japanese "
  + "cosmetic cosmetics dentistry swimming centre center centres centers studio studios "
  + "gallery galleries tours tour diving veterinary eye nail bar bars fine living well "
  + "letting loan loans personal group groups train trains dine relax enjoy memberships "
  + "rehabilitation laser removal canal root general intensive private set seafood platter "
  + "platters sharing board boards pan medical boat boats travel art plan plans "
  + "deluxe superior executive standard dim sum rolls roll noodle noodles dumpling dumplings "
  + "ramen wok celebrate unwind indulge savour savor recharge reconnect bowl bowls "
  // Complete everyday words that are prefixes of longer vocabulary
  // ("person" -> "personal") are words, never truncated garble.
  + "person table tables friend friends place places thing things time times world life "
  + "love heart soul spirit energy strength balance focus adventure adventures dream dreams "
  + "dish dishes plate plates bottle bottles chef chefs aroma guide guides start starts "
  + "first three picks swipeable useful practical insight clear choice choices welcome"
).split(" "));
/** Maltese words are vocabulary, not garble ("ftira", "Ggantija"). */
const MALTESE_WORD = new Set((
  "ftira pastizzi kinnie ggantija gzira mellieha birkirkara valletta sliema mdina rabat mosta "
  + "naxxar attard balzan lija swieqi pembroke msida hamrun paola fgura zabbar zejtun qawra "
  + "bugibba marsaskala marsaxlokk burmarrad tarxien siggiewi dingli xlendi marsalforn comino "
  + "victoria gwann xbiex qali nenu kris familja"
).split(" "));

const bareToken = (token: string): string =>
  token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** Shared vocabulary check for proper-name gating: a title-case
 *  token that is ordinary English/sector vocabulary ("Meadow",
 *  "Collection", "November") is not a foreign proper name. */
export function isCommonVocabularyWord(token: string): boolean {
  const lower = bareToken(token).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return COMMON_WORD.has(lower) || MALTESE_WORD.has(lower);
}

/** Camel humps of a token ("BlackNovember" -> ["Black","November"]). */
function camelParts(token: string): string[] {
  return token
    .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1\u0001$2")
    .replace(/([A-ZÀ-Þ]+)([A-ZÀ-Þ][a-zà-ÿ])/g, "$1\u0001$2")
    .split("\u0001").filter(Boolean);
}

/** Own-identity exemption for the garble gate: a token that is
 *  (part of) the brand's own / Places display name is a name, not
 *  garble, however concatenated it looks ("LivingWell" on
 *  LivingWell). Compared squashed, so glued/spaced variants match.
 *  OLD PATH DISABLED 2026-12-23: garble judged identity-blind, so
 *  widening descriptor garble would have split own brand names. */
function isOwnIdentityToken(token: string, identity?: readonly string[]): boolean {
  if (!identity?.length) return false;
  const squash = (text: string) => text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
  const key = squash(bareToken(token));
  if (!key) return false;
  return identity.some((name) => {
    if (squash(name) === key) return true;
    // Token is one word of the identity name, or the glued join of
    // consecutive identity words ("LivingWell" in
    // "LivingWell Health & Fitness Club" / "Living Well Health Club").
    const words = name.split(/[^A-Za-zÀ-ÿ0-9]+/).map(squash).filter(Boolean);
    if (words.includes(key)) return true;
    for (let i = 0; i < words.length; i += 1) {
      let joined = "";
      for (let j = i; j < words.length && joined.length < key.length; j += 1) {
        joined += words[j];
        if (joined === key) return true;
      }
    }
    return false;
  });
}

/** Deterministic split of a concatenated phrase token, or undefined
 *  when the token is not that shape. Camel form needs every half
 *  to be common vocabulary with a temporal/colour/descriptor half;
 *  lowercase form needs a long temporal/descriptor word glued to a
 *  common word. Own-identity tokens never split. */
export function splitGarbleToken(
  token: string, identity?: readonly string[],
): string[] | undefined {
  const bare = bareToken(token);
  if (!bare || /\d/.test(bare)) return undefined; // Yes2Health is a brand
  if (isOwnIdentityToken(bare, identity)) return undefined;
  const lower = bare.toLowerCase();
  if (COMMON_WORD.has(lower) || MALTESE_WORD.has(lower)) return undefined;
  const parts = camelParts(bare);
  if (parts.length >= 2) {
    const halves = parts.map((part) => part.toLowerCase());
    const phraseLike = halves.every((half) => COMMON_WORD.has(half))
      && halves.some((half) => TEMPORAL_WORD.has(half) || COLOUR_WORD.has(half)
        || DESCRIPTOR_WORD.has(half));
    return phraseLike ? parts : undefined;
  }
  // Lowercase concatenation ("blacknovember" / "healthclub" after a
  // claims list was lowercased): long temporal/descriptor word +
  // common remainder, whole token long enough to not be a word.
  if (lower.length >= 9) {
    for (const word of [...TEMPORAL_WORD, ...DESCRIPTOR_WORD]) {
      if (word.length < 4) continue;
      if (lower.startsWith(word) && lower.length - word.length >= 4
        && COMMON_WORD.has(lower.slice(word.length)))
        return [bare.slice(0, word.length), bare.slice(word.length)];
      if (lower.endsWith(word) && lower.length - word.length >= 4
        && COMMON_WORD.has(lower.slice(0, -word.length)))
        return [bare.slice(0, -word.length), bare.slice(-word.length)];
    }
  }
  return undefined;
}

/** A token cut off mid-word: a strict prefix of a common word,
 *  missing 1-3 letters, and not itself a complete word
 *  ("proces", "experienc", "whiteni", "consultati"). Complete
 *  vocabulary, Maltese words and digit-bearing brand tokens pass. */
export function isTruncatedToken(token: string): boolean {
  const bare = bareToken(token);
  if (!/^[A-Za-zÀ-ÿ]{5,}$/.test(bare)) return false;
  const lower = bare.toLowerCase();
  if (COMMON_WORD.has(lower) || MALTESE_WORD.has(lower)) return false;
  if (camelParts(bare).length >= 2) return false; // brand-shaped, judged above
  for (const word of COMMON_WORD) {
    if (word.length > lower.length && word.length - lower.length <= 3
      && word.startsWith(lower)) return true;
  }
  return false;
}

/** One garbled token: concatenated phrase words or a truncated
 *  mid-word fragment. Maltese words and legit concatenated brand
 *  names ("ForteDent", "Yes2Health", "GozoEstates") pass; a token
 *  that is the brand's own / Places name (identity) always passes. */
export function isGarbleToken(token: string, identity?: readonly string[]): boolean {
  if (isOwnIdentityToken(token, identity)) return false;
  return splitGarbleToken(token, identity) !== undefined || isTruncatedToken(token);
}

/** Repair one token when the repair is deterministic (split a
 *  concatenated phrase token); truncated tokens are not guessable
 *  and return unchanged so callers drop the phrase instead. */
export function repairGarbleToken(token: string, identity?: readonly string[]): string {
  const parts = splitGarbleToken(token, identity);
  if (!parts) return token;
  const lead = token.match(/^[^\p{L}\p{N}]*/u)?.[0] ?? "";
  const tail = token.match(/[^\p{L}\p{N}]*$/u)?.[0] ?? "";
  return `${lead}${parts.join(" ")}${tail}`;
}

/** Repair every concatenated phrase token in a value
 *  ("BlackNovember sale" -> "Black November sale",
 *  "HealthClub" -> "Health Club"; own name untouched). */
export function repairGarbleText(value: string, identity?: readonly string[]): string {
  return value.split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? part : repairGarbleToken(part, identity)))
    .join("");
}
export const repairGarblePhrase = repairGarbleText;

export function hasGarbleToken(value: string, identity?: readonly string[]): boolean {
  return value.split(/\s+/).some((token) => isGarbleToken(token, identity));
}

/** Claims phrase ending in a cut-off token ("…maker proces"):
 *  the final word is a truncated prefix, so the phrase was cut
 *  mid-word and must drop, never render as a boundary claim. */
export function isTruncatedFinalToken(value: string): boolean {
  const tokens = value.replace(/\([^)]*\)\s*$/, "").trim()
    .split(/[\s,;:]+/).filter(Boolean);
  const last = tokens.at(-1);
  return last !== undefined && isTruncatedToken(last);
}

/** The shared claims-garble set: concatenated token anywhere, or
 *  a truncated final token. Every claims surface uses this. */
export function isGarbleClaimPhrase(value: string, identity?: readonly string[]): boolean {
  return hasGarbleToken(value, identity) || isTruncatedFinalToken(value);
}

/* ------------------------------------------------------------------ */
/* Offer = nav / tagline junk (fresh f069237)                          */
/* ------------------------------------------------------------------ */

// Chrome words only: sector nouns (rooms/dining/spa/restaurant)
// are legitimate offer words, never nav by themselves.
const NAV_WORD = /^(?:home|about|contact|gallery|blog|news|faq|faqs|login|register|book|reserve|reservations?|team|reviews?|testimonials?|careers|privacy|terms|search|cart|checkout|shop|location|directions|hours|events|weddings|meetings)$/i;

const MENU_LABEL = /^(?:home|about|contact|gallery|blog|news|faq|faqs|login|register|book|reserve|reservations?|team|reviews?|testimonials?|careers|privacy|terms|search|cart|checkout|shop|location|locations|directions|hours|events|weddings|meetings|menu|menus|services|treatments?|prices?|pricing|classes|membership|timetable|offers?|packages?|gift|vouchers?|facilities|amenities|doctors?|dentists?|specialists?|branches|enquire|enquiry|now|us)$/i;
/** Menu/nav list embedded anywhere in a value (fresh 1df7f11:
 *  positioning carried "… Treatments Prices Gallery Contact Book
 *  Now" — nav ratio diluted by the sentence around it, so the
 *  whole-value ratio check passed). A run of 4+ consecutive menu
 *  labels, or 3+ separator-joined labels, is a nav dump wherever
 *  it sits. Ordinary prose breaks the run ("treatments and
 *  classes", "rooms, dining and spa" — sector nouns excluded). */
export function isNavMenuGarble(value: string): boolean {
  const text = normalizeFieldTextEncoded(value);
  if (!text) return false;
  const words = text.replace(/[,;|·•/]+/g, " ").split(/\s+/).filter(Boolean);
  // Pure nav list, no sentence around it ("Home About Contact").
  if (words.length >= 3 && words.every((w) => MENU_LABEL.test(w.replace(/[^A-Za-zÀ-ÿ'-]/g, ""))))
    return true;
  const tokens = text.split(/(\s+|[,;|·•/]+)/).filter(Boolean);
  let run = 0; let separators = 0; let pendingSeparator = false;
  for (const token of tokens) {
    if (/^[\s,;|·•/]+$/.test(token)) {
      if (/[,;|·•/]/.test(token)) pendingSeparator = true;
      continue;
    }
    const word = token.replace(/[^A-Za-zÀ-ÿ'-]/g, "");
    if (word && MENU_LABEL.test(word)) {
      if (run > 0 && pendingSeparator) separators += 1;
      run += 1;
      if (run >= 4 || (run >= 3 && separators >= 2)) return true;
    } else { run = 0; separators = 0; }
    pendingSeparator = false;
  }
  return false;
}

/** Navigation dump or marketing tagline accepted as an offer.
 *  Nav: 3+ nav words with no concrete service noun phrase.
 *  Tagline: imperative/slogan copy ("Discover…", "Where…",
 *  "Your home away from home", "More than a stay", exclamation
 *  slogans, "Welcome to…") — copy, never a sellable offer. */
export function isTaglineOrNavJunk(value: string): boolean {
  const text = normalizeFieldTextEncoded(value);
  if (!text) return true;
  const words = text.replace(/[,;|·•/]+/g, " ").split(/\s+/).filter(Boolean);
  const navCount = words.filter((w) => NAV_WORD.test(w.replace(/[^A-Za-zÀ-ÿ'-]/g, ""))).length;
  if (words.length >= 3 && navCount >= 3 && navCount / words.length >= 0.6) return true;
  // Embedded menu list (fresh 1df7f11 positioning nav garble).
  // OLD PATH DISABLED: whole-value nav ratio only — a nav tail on
  // a real sentence diluted below 0.6 and admitted.
  if (isNavMenuGarble(text)) return true;
  if (/^(?:home|about(?: us)?|contact(?: us)?|menu|gallery|blog|faq|book now|reserve|offers?|rooms?|dining|facilities|services|team|reviews?)(?:\s*[,;|·•/]\s*(?:home|about(?: us)?|contact(?: us)?|menu|gallery|blog|faq|book now|reserve|offers?|rooms?|dining|facilities|services|team|reviews?)){2,}$/i.test(text)) return true;
  if (isSloganHeading(text)) return true;
  if (/^(?:welcome to|discover|experience|explore|escape to|step into|indulge in|treat yourself|book your|reserve your|plan your|start your|begin your|enjoy|where\b|more than\b|your home away from home|home away from home|a home away|the art of|the heart of|in the heart of|at the heart of|feel at home|stay with us|dine with us|join us|visit us|come and|let us|we invite you|proudly|since \d{4}\b.*\b(?:family|tradition|passion)\b)/i.test(text)) return true;
  if (/!$/.test(text) && words.length >= 3) return true;
  if (/\b(?:away from home|reimagined|unwind|sanctuary|oasis of|haven of|hidden gem|best[- ]kept secret|unforgettable (?:stay|experience|moments?)|memorable (?:stay|experience)|warm welcome|family[- ]run since|passion for (?:food|hospitality)|crafted with (?:love|passion)|made with love)\b/i.test(text)
    && !/\b(?:implants?|orthodontics|haircut|colouring|lettings|valuation|set menu|consultation|membership|classes?|treatments?)\b/i.test(text)) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Town canonicalisation + media URL validation                        */
/* ------------------------------------------------------------------ */

const TOWN_CANONICAL: Record<string, string> = {
  "san gwann": "San Gwann", "gzira": "Gzira", "mellieha": "Mellieha",
  "hamrun": "Hamrun", "zejtun": "Zejtun", "zabbar": "Zabbar",
  "st julians": "St Julian's",
  "st pauls bay": "St Paul's Bay", "ta xbiex": "Ta' Xbiex",
  "birzebbuga": "Birzebbuga", "siggiewi": "Siggiewi",
};
export function townKeyOf(value: string): string {
  return repairTextEncoding(value).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘']/g, "").replace(/[^a-z ]+/g, " ")
    .replace(/\bst\.?\b/g, "st").replace(/\bsaint\b/g, "st")
    .replace(/\s+/g, " ").trim();
}
/** Town/geography display: encoding repaired, known Malta towns
 *  canonicalised ("San %C4%A0wann, Malta" -> "San Gwann, Malta",
 *  "Ta&#39; Xbiex" -> "Ta' Xbiex"), unknown towns keep their
 *  correctly decoded UTF-8. */
export function normalizeTownName(value: string): string {
  const text = normalizeFieldTextEncoded(value).replace(/[’‘]/g, "'");
  return text.split(",").map((segment) => {
    const trimmed = segment.trim();
    return TOWN_CANONICAL[townKeyOf(trimmed)] ?? trimmed;
  }).filter(Boolean).join(", ");
}

/** A brand/stock photo URL that can actually render as a photo:
 *  http(s), not a logo/icon/sprite/pixel/favicon/placeholder, not
 *  an SVG or 1x1 tracker, no whitespace/data/blob scheme. Broken
 *  shape never becomes "Your photo" (fresh f069237); reachability
 *  is checked server-side before persisting, and the UI falls back
 *  to labelled stock on image error. */
/* Admission rule (QA 37129be fix loop): a draft photo needs photo
 * evidence — descriptive content words in filename/alt, photographic
 * dimensions, or a neutral filename with no mark signal. Explicit
 * mark tokens (word-boundary), brand-only filenames (incl. version/
 * place suffixes), chrome context and transparent-shape names block.
 * Descriptive content words save a brand-named file (brand-dish.jpg
 * is a photo; brand-v2.png is a mark). Ambiguous marks fall back to
 * labelled stock downstream — honest, never "Your photo".
 * Residual: an opaque crest saved as hero.jpg with no mark signal in
 * URL/alt/context is indistinguishable here; fetch-time alpha/entropy
 * check in template-media is the second line. */
const LOGO_MARK_WORDS = new Set([
  "logo", "brandmark", "wordmark", "emblem", "monogram",
  "favicon", "watermark", "badge", "branding", "sprite", "mstile",
  "placeholder", "spacer", "beacon", "tracking", "icon",
]);
/** Soft mark signals (re-QA 5ba19f7): sponsor/partner/mark/crest
 *  name a mark, but also real scenes (partner gym interior, crest
 *  suite). They block unless strong photo evidence overrides:
 *  >=2 distinct content words, or a specific content word with
 *  photographic dimensions. sponsor-mark.png / crest.png block;
 *  partners/gym-interior.jpg and crest-suite-interior.jpg pass. */
const SOFT_MARK_WORDS = new Set([
  "sponsor", "sponsored", "partner", "mark", "crest",
  "affiliate", "banner", "advert", "advertisement", "promo",
  "promotion",
]);
/** Token forms are derived, never hand-listed per QA round
 *  (256f861: singular mark listed, plural marks/ dir leaked).
 *  Every hard/soft token matches singular + plural (marks, logos,
 *  badges, crests, sponsors, affiliates, banners, identities)
 *  in stem, alt and directory segments alike. */
const singularMarkWord = (w: string): string =>
  w.endsWith("ies") && w.length > 4 ? `${w.slice(0, -3)}y`
    : w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1)
    : w;
const matchesMarkWord = (w: string, set: ReadonlySet<string>): boolean =>
  set.has(w) || set.has(singularMarkWord(w));
/** Directory-only soft signals beyond the soft token list:
 *  identity/ and press-kit/ hold marks AND real photos, so photo
 *  evidence overrides (press-kit/pool-terrace.jpg passes). */
const SOFT_DIR_WORDS = new Set(["identity"]);
const SOFT_DIR_SEGMENTS = new Set([
  "press-kit", "presskit", "media-kit", "mediakit", "brand-kit",
]);
/** Generic venue words: alone after a brand-led stem they do not
 *  prove a photograph (4strength-gym-studio.png is a mark file);
 *  a specific subject (brand-dish.jpg) does. */
const GENERIC_CONTENT_WORDS = new Set([
  "studio", "gallery", "photo", "photos", "shop", "store", "clinic",
  "salon", "spa", "gym", "restaurant", "cafe", "bar", "home",
]);
const LOGO_MARK_PHRASES = /brand[-_ ]?mark|word[-_ ]?mark|site[-_ ]?(?:icon|branding)|apple[-_ ]?touch|android[-_ ]?chrome|social[-_ ]?(?:share|media|icons?)|no[-_ ]?image|default[-_ ]?image/i;
/** Content nouns that prove a photograph subject. */
const PHOTO_CONTENT_WORDS = new Set([
  "dish", "dishes", "food", "menu", "dining", "restaurant", "cafe",
  "kitchen", "chef", "plate", "cocktail", "coffee", "breakfast",
  "lunch", "dinner", "brunch", "dessert", "pizza", "pasta", "sushi",
  "burger", "salad", "seafood", "wine", "bar", "terrace", "harbour",
  "harbor", "view", "views", "sunset", "beach", "pool", "spa",
  "room", "rooms", "suite", "lobby", "interior", "exterior",
  "garden", "balcony", "reception", "treatment", "clinic", "dental",
  "salon", "hair", "nails", "massage", "facial", "gym", "training",
  "workout", "fitness", "class", "classes", "members", "member",
  "coach", "coaching", "yoga", "pilates", "property", "apartment",
  "villa", "house", "home", "living", "bedroom", "bathroom",
  "gallery", "photo", "photos", "photography", "team", "staff",
  "people", "guests", "guest", "customers", "patient", "patients",
  "smile", "wedding", "event", "events", "crowd", "audience",
  "boat", "sea", "coast",
  "street", "city", "town", "floor", "office", "equipment", "weights",
  "treadmill", "studio", "shop", "store", "product", "products",
]);
const VERSION_PLACE_WORDS = new Set([
  "v", "ver", "version", "final", "new", "copy", "main", "primary",
  "secondary", "light", "dark", "white", "black", "colour", "color",
  "malta", "gozo", "valletta", "sliema", "gzira", "birkirkara",
  "mosta", "qawra", "bugibba", "mellieha", "rabat", "mdina", "fgura",
  "paola", "hamrun", "naxxar", "swieqi", "pembroke", "xbiex",
  "marsaxlokk", "birzebbuga", "marsaskala", "zabbar", "st", "saint",
  "san", "julians", "pauls", "gwann", "venera", "lucija", "lawrenz",
  "img", "image", "asset", "file", "upload", "uploads", "media",
  "hero", "banner", "cover", "header", "footer", "og", "social",
  "share", "thumb", "thumbnail", "small", "large", "full", "web",
  "site", "brand", "official",
]);
const mediaWords = (text: string): string[] =>
  text.toLowerCase()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .flatMap((w) => {
      // Glued brand+version (gymv2) and size tokens split apart.
      const m = w.match(/^([a-z]+?)(v\d+|\d{2,4}x\d{2,4})$/);
      return m ? [m[1]!, m[2]!] : [w];
    });
const hasPhotoContent = (words: readonly string[]): boolean =>
  words.some((w) => PHOTO_CONTENT_WORDS.has(w));
const isVersionPlaceWord = (w: string): boolean =>
  VERSION_PLACE_WORDS.has(w) || /^v\d+$/.test(w) || /^\d+$/.test(w)
  || /^\d{2,4}x\d{2,4}$/.test(w);

export function isLogoLikeMedia(
  value: string, alt = "", brandName = "",
  opts: { admission?: boolean } = {},
): boolean {
  const altWords = mediaWords(alt ?? "");
  // Explicit mark words in alt/class/id marker block (word-boundary:
  // "iconic harbour view" is a photo, "site-branding" is a mark).
  if (altWords.some((w) => matchesMarkWord(w, LOGO_MARK_WORDS))) return true;
  if (LOGO_MARK_PHRASES.test(alt ?? "")) return true;
  let parsed: URL;
  try { parsed = new URL((value ?? "").trim()); }
  catch {
    // Relative src (extraction pre-resolve): judge the path itself
    // so /partners/sponsor-mark.png cannot slip the gate.
    const raw = (value ?? "").trim();
    if (!raw.includes("/") || /\s/.test(raw)) return false;
    try { parsed = new URL(raw, "https://placeholder.invalid"); } catch { return false; }
  }
  let path: string;
  try { path = decodeURIComponent(parsed.pathname).toLowerCase(); } catch { return true; }
  if (LOGO_MARK_PHRASES.test(path)) return true;
  const segments = path.split("/").filter(Boolean);
  const file = segments.pop() ?? "";
  const ext = file.match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  const stemWords = mediaWords(file.replace(/\.[a-z0-9]+$/i, ""));
  const dirWords = segments.flatMap((seg) => mediaWords(seg));
  if (stemWords.some((w) => matchesMarkWord(w, LOGO_MARK_WORDS))) return true;
  // Any hard mark token as a directory segment (logos/, badges/,
  // icons/, emblems/ — plural derived) is a mark asset folder.
  if (dirWords.some((w) => matchesMarkWord(w, LOGO_MARK_WORDS))) return true;
  if (/(?:^|[-_.])1x1(?:[-_.]|$)|blank\./.test(path)) return true;

  const brandWords = mediaWords(brandName ?? "").filter((w) => !isVersionPlaceWord(w));
  const brandJoined = brandWords.join("");
  const stemJoined = stemWords.join("");
  const altJoined = altWords.join("");
  // Content words that are part of the brand name itself (Gym in
  // 4Strength Gym) are identity, not photo evidence.
  const stemContentWords = stemWords.filter((w) => !brandWords.includes(w) && PHOTO_CONTENT_WORDS.has(w));
  const altContentWords = altWords.filter((w) => !brandWords.includes(w) && PHOTO_CONTENT_WORDS.has(w));
  // Directory subject is photo evidence too (/food/rabbit.jpg,
  // /gallery/pool.jpg): the folder names the scene even when the
  // stem is a single subject noun outside the content list.
  const dirContentWords = dirWords.filter((w) => !brandWords.includes(w) && PHOTO_CONTENT_WORDS.has(w));
  const stemContent = stemContentWords.length > 0;
  const altContent = altContentWords.length > 0;
  const distinctContent = new Set([...stemContentWords, ...altContentWords, ...dirContentWords]);
  const specificContent = [...distinctContent].filter((w) => !GENERIC_CONTENT_WORDS.has(w));
  const dimToken = path.match(/[-_](\d{2,4})x(\d{2,4})(?=[-_.]|$)/);
  const queryW = Number(parsed.searchParams.get("w") ?? parsed.searchParams.get("width"));
  const photographicDims = (dimToken !== null
      && Math.max(Number(dimToken[1]), Number(dimToken[2])) >= 800
      && Math.min(Number(dimToken[1]), Number(dimToken[2])) >= 400)
    || queryW >= 800;
  // Descriptive alt (>=3 words incl. a content noun, brand words
  // credited: "Partner gym interior" for 4Strength Gym) is photo
  // evidence even when the scene noun is also a brand word
  // (256f861 false-block). Name-only / mark alt never qualifies.
  const ALT_STOP_WORDS = new Set([
    "welcome", "to", "our", "the", "a", "an", "of", "at", "in", "on",
    "for", "with", "and", "visit", "discover", "home", "page",
    "website", "site", "image", "picture",
  ]);
  const descriptiveAltWords = altWords.filter((w) =>
    !ALT_STOP_WORDS.has(w) && !stemWords.includes(w)
    && !brandWords.includes(w) && !isVersionPlaceWord(w)
    && !matchesMarkWord(w, LOGO_MARK_WORDS)
    && !matchesMarkWord(w, SOFT_MARK_WORDS));
  const descriptiveAlt = altWords.length >= 3
    && (altWords.some((w) => PHOTO_CONTENT_WORDS.has(w))
      || descriptiveAltWords.length >= 2);
  // Strong photo evidence overrides soft mark signals only; hard
  // mark words above already returned.
  const strongPhotoEvidence = distinctContent.size >= 2
    || (specificContent.length >= 1 && photographicDims)
    || descriptiveAlt;
  const softStemAlt = stemWords.some((w) => matchesMarkWord(w, SOFT_MARK_WORDS))
    || altWords.some((w) => matchesMarkWord(w, SOFT_MARK_WORDS));
  const softDirOnly = !softStemAlt
    && (dirWords.some((w) => matchesMarkWord(w, SOFT_MARK_WORDS)
        || matchesMarkWord(w, SOFT_DIR_WORDS))
      || segments.some((seg) => SOFT_DIR_SEGMENTS.has(seg)));
  if (softStemAlt && !strongPhotoEvidence) return true;
  // Directory-only signal is weaker (partners/ gallery): one
  // specific subject suffices, since rank/decode paths see no alt.
  // partners/acme.png and partners/studio.jpg still block.
  if (softDirOnly && specificContent.length === 0 && distinctContent.size < 2) return true;
  // Brand-led stem + a single generic venue word is not photo
  // evidence (4strength-gym-studio.png): require descriptive alt,
  // photographic dimensions, or a specific subject (brand-dish).
  if (brandJoined.length >= 4
    && (stemJoined.startsWith(brandJoined) || stemJoined.endsWith(brandJoined))
    && distinctContent.size === 1
    && GENERIC_CONTENT_WORDS.has([...distinctContent][0]!)
    && altContentWords.length === 0
    && !photographicDims) return true;
  // Brand-only filename: stem is the brand plus only version/place/
  // shape suffixes (4strength-gym-v2, 4strength-gym-malta). A
  // descriptive alt with real content nouns saves it (brand-exact
  // filename, photo of the dining room); generic alt does not.
  if (brandJoined.length >= 4 && !stemContent) {
    const rest = stemWords.filter((w) => !brandWords.includes(w));
    const stemIsBrandOnly = stemJoined === brandJoined
      || (stemJoined.startsWith(brandJoined) || stemJoined.endsWith(brandJoined))
        && rest.every(isVersionPlaceWord);
    if (stemIsBrandOnly && !altContent) return true;
  }
  // Alt exactly the brand + no photo evidence in filename: a mark
  // (header logo alt). Descriptive filename saves the real photo.
  if (brandJoined.length >= 4 && altJoined === brandJoined
    && (!stemContent
      || (distinctContent.size === 1
        && GENERIC_CONTENT_WORDS.has([...distinctContent][0]!)
        && !photographicDims))) return true;
  // Transparent-shape names: hero/banner/cover PNG with no content
  // words is a mark shape, never draft artwork (hero.png decode leak).
  if (ext === "png" && !stemContent
    && stemWords.every((w) => isVersionPlaceWord(w))) return true;
  // Admission inversion (256f861, stop lexicon-chasing): media
  // with NO photo evidence does not enter draft artwork, whatever
  // the mark is called. Stem is a single non-content word
  // (zephyr.png alt "Zephyr", nova.jpg, hash names) or
  // proper-name-only (acme-corp.png alt "Acme Corp"),
  // no specific content word, no descriptive alt, no photographic
  // dimensions -> labelled stock fallback downstream. This catches
  // future unknown mark names without a token list. Real photos
  // prove themselves: specific content word (pool.jpg, alt
  // "Mountain view"), descriptive alt (hero.jpg alt "Pool terrace
  // at sunset"), or dimensions (gallery-800x600, ?w=1080 stock).
  // Counted false-blocks: single-word/hash/camera filenames with
  // no alt or dims fall to labelled stock — honest, never a logo
  // shown as "Your photo". Multiword unknown compounds without
  // alt (mountain-lake.jpg, zephyr-labs.jpg) still pass: residual.
  const evidenceDims = photographicDims
    || (dimToken !== null
      && Math.max(Number(dimToken[1]), Number(dimToken[2])) >= 400
      && Math.min(Number(dimToken[1]), Number(dimToken[2])) >= 250)
    || queryW >= 640;
  // Two distinct content words incl. generic venue words also
  // prove a scene (gallery/clinic.jpg, gallery/shop.jpg —
  // permanent-regression fixtures); a single generic word does
  // not (studio.jpg alt "Our studio"). Hero/cover photographic
  // role in jpg/webp is real-media context (hero.webp fixture);
  // hero.png stays blocked above as transparent-shape. Trusted
  // stock hosts are photo evidence (legacy decode salvage).
  const photoEvidence = specificContent.length >= 1
    || distinctContent.size >= 2
    || descriptiveAlt || evidenceDims
    || (ext !== "png" && ext !== "svg"
      && [...stemWords, ...dirWords].some((w) => w === "hero" || w === "cover"))
    || /(?:^|\.)(?:unsplash\.com|pexels\.com)$/i.test(parsed.hostname);
  if (!photoEvidence && opts.admission !== false) {
    const remainingStem = stemWords.filter((w) => !isVersionPlaceWord(w));
    const nameOnlyAlt = altWords.length > 0 && !descriptiveAlt
      && altWords.every((w) => stemWords.includes(w)
        || brandWords.includes(w) || isVersionPlaceWord(w));
    if (remainingStem.length <= 1 || nameOnlyAlt) return true;
  }
  // Dimension tokens baked into filenames (WP-style -300x300):
  // small thumbs block; photographic sizes pass even square PNG
  // when the stem proves a subject (dish-800x800.png).
  const dims = path.match(/[-_](\d{2,4})x(\d{2,4})(?=[-_.]|$)/);
  if (dims) {
    const [w, h] = [Number(dims[1]), Number(dims[2])];
    if (Math.max(w, h) < 400) return true;
    if (w === h && w <= 800 && ext === "png" && !stemContent && !altContent) return true;
  }
  return false;
}
export function isUsableMediaUrl(value: string): boolean {
  const url = (value ?? "").trim();
  if (!url || /\s/.test(url)) return false;
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  // Shape/mark check only, no admission inversion: this call has
  // no alt, and descriptive alt is photo evidence (hero.jpg alt
  // "Pool terrace at sunset"). Admission runs in isLogoLikeMedia
  // at every consumer, with alt where available, empty at
  // rank/decode — usable is not admitted.
  if (isLogoLikeMedia(url, "", "", { admission: false })) return false;
  if (/\.svg(?:$|\?)/i.test(parsed.pathname)) return false;
  // Inspect URL-encoded paths and image proxy parameters as well.
  let asset: string;
  try { asset = decodeURIComponent(parsed.pathname + parsed.search).toLowerCase(); }
  catch { return false; }
  // Separator-boundary social/mark tokens: instagrammable-dish.jpg
  // is a photo; instagram-logo / share_watermark are marks.
  if (/(?:^|[\W_])(?:facebook|instagram|twitter|linkedin|whatsapp|tiktok|pinterest|placeholder|favicon|sprite|watermark)(?:[\W_]|\d|$)/.test(asset)
    || /(?:^|[\W_])(?:fb|ig|insta)(?:[\W_]|\d|$)/.test(asset)
    || /(?:^|\.)(?:facebook|instagram)\.com$/i.test(parsed.hostname)) return false;
  const w = Number(parsed.searchParams.get("w") ?? parsed.searchParams.get("width"));
  const h = Number(parsed.searchParams.get("h") ?? parsed.searchParams.get("height"));
  // Only true thumbs/marks block: a w=380 proxy photo is usable
  // draft artwork; stock URLs request w>=1080 and are unaffected.
  if ((w > 0 && w < 200) || (h > 0 && h < 150)) return false;
  return true;
}

/** Sentence-case an offer/service phrase for embedding mid-title:
 *  "Personal Training" -> "personal training" (fresh 9ce0d50
 *  garble: first-char-only lowercasing shipped "personal
 *  Training"). Acronyms (HIIT/PRP/IV), mixed-case brands
 *  (4Strength), Malta towns, treatment proper nouns (Botox) and
 *  caller-supplied proper nouns keep casing; all-caps common
 *  words lowercase (YOGA CLASSES -> yoga classes).
 *  OLD PATH DISABLED: product[0].toLowerCase() + slice(1). */
const PROPER_NOUN_WORDS = new Set([
  "malta", "gozo", "valletta", "sliema", "gzira", "birkirkara", "mosta",
  "qawra", "bugibba", "mellieha", "rabat", "mdina", "marsaxlokk",
  "birzebbuga", "marsaskala", "zabbar", "fgura", "paola", "hamrun",
  "naxxar", "swieqi", "pembroke", "san", "saint", "st", "ta'", "ta",
  "xbiex", "julian's", "paul's", "gwann", "lawrenz", "venera", "lucija",
  // Treatment / product proper nouns (QA 37129be: Botox -> botox).
  "botox", "dysport", "juvederm", "restylane", "profhilo", "hydrafacial",
  "ipl", "prp", "iv", "hiit",
]);
const ACRONYM_WORDS = new Set([
  "hiit", "prp", "iv", "ipl", "led", "rf", "ems", "pt", "vip",
  "bbq", "dj", "uk", "eu", "usa", "dna", "faq",
]);
/** Common sector/service words (derived from the demo-sector
 *  service lexicon + venue nouns): never proper nouns, even when
 *  they appear inside the brand name. Fresh 525030c: brand
 *  "Hair C Beauty" polluted the keep-set, shipping the title
 *  "Your guide to Hair and Beauty treatments". A brand word that
 *  is a common sector word lowercases mid-phrase; distinctive
 *  brand words (Aura, Duke, 4Strength) still keep casing. */
const COMMON_SECTOR_WORDS = new Set([
  "hair", "beauty", "dental", "dentist", "clinic", "clinics", "hotel",
  "hotels", "restaurant", "restaurants", "cafe", "salon", "salons",
  "spa", "fitness", "gym", "training", "treatments", "treatment",
  "services", "service", "aesthetic", "aesthetics", "medical",
  "healthcare", "health", "wellness", "barber", "barbering", "nails",
  "nail", "massage", "facial", "facials", "skin", "laser", "implants",
  "implant", "orthodontics", "physiotherapy", "rehabilitation",
  "rooms", "room", "suites", "suite", "stay", "stays", "accommodation",
  "breakfast", "dining", "kitchen", "menu", "menus", "coffee",
  "brunch", "lunch", "dinner", "cocktails", "property", "properties",
  "estate", "sales", "lettings", "rentals", "rental", "valuations",
  "management", "classes", "class", "coaching", "membership",
  "personal", "yoga", "pilates", "grooming", "styling", "colour",
  "color", "extensions", "manicure", "pedicure", "waxing", "guests",
  "guest", "clients", "client", "patients", "patient", "diners",
  "customers", "members", "boutique", "resort", "studio", "centre",
  "center", "house", "home", "kitchen", "bar", "shop", "store",
  "care", "therapy", "therapies", "consultation", "consultations",
]);
export function sentenceCasePhrase(phrase: string, properNouns: readonly string[] = []): string {
  const keep = new Set<string>(PROPER_NOUN_WORDS);
  for (const noun of properNouns)
    for (const word of String(noun ?? "").toLowerCase().split(/[^a-z0-9']+/))
      if (word && !COMMON_SECTOR_WORDS.has(word)
        && !["in", "at", "the", "a", "an", "of", "for", "and"].includes(word)) keep.add(word);
  return String(phrase ?? "").split(/(\s+)/).map((token) => {
    if (!token.trim()) return token;
    const bare = token.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, "");
    if (!bare) return token;
    const lower = bare.toLowerCase();
    if (ACRONYM_WORDS.has(lower)) return token.replace(bare, bare.toUpperCase());
    if (keep.has(lower)) {
      // Restore canonical capitalisation (ta' -> Ta', botox -> Botox)
      // unless the source already carries mixed-case branding.
      if (/[a-z][A-Z]|\d[A-Z]|[A-Z]\d/.test(bare)) return token;
      return token.replace(bare, bare[0]!.toUpperCase() + bare.slice(1).toLowerCase());
    }
    if (/[a-z][A-Z]|\d[A-Z]|[A-Z]\d/.test(bare)) return token; // mixed-case brand
    return token.replace(bare, lower);
  }).join("");
}


/* ------------------------------------------------------------------ */
/* Services / offers                                                   */
/* ------------------------------------------------------------------ */

const NAV_CTA_JUNK = [
  /^(?:home|about(?: us)?|contact(?: us)?|menu|menus|our menu|gallery|blog|news|faq|faqs|login|sign in|sign up|register|book now|book a consultation|reserve|reservations?|saved properties|register your property|next|previous|read more|learn more|view all|see all|room details|stay with us|facilities|dining|rooms|suites|offers|special offers|gift vouchers?|careers|privacy(?: policy)?|terms(?: and conditions)?|cookie policy|search|cart|checkout|my account|wishlist|shop|shop now|add to cart|quick view|our diary|testimonials?|reviews?|what (?:our )?(?:clients|patients|guests|customers) say|team|our team|meet the team|service[-\s]?bell)$/i,
  /\b(?:book now|add to cart|saved properties|register your property|next\s*»|«\s*previous)/i,
  /[?!]$/,
  /\b(?:definitive guide|myths debunked|best name in|exclusive to|view our|now open|find us at|booking requests|welcome you)\b/i,
  /^(?:welcome to|our story|latest news|news|blog|request an appointment|book an appointment|frequently asked questions|faqs?|contact us|location|property search|featured properties|popular searches|exclusive to|view our|our signature services|signature services|meet our|find us|now open|reservations?|daily specials|our daily specials)$/i,
  /\b(?:latest news|request an appointment|frequently asked questions|property search|featured properties|popular searches)\b/i,
];

const PRICE_OR_PRODUCT = [
  /(?:€|£|\$|eur|gbp|usd)\s?\d/i,
  /\b\d+(?:[.,]\d+)?\s?(?:ml|g|kg|oz|fl oz)\b/i,
  /\b(?:shampoo|conditioner|moisture|keratin|serum|hair oil|styling cream|product range)\b/i,
];

/** Cross-sector contamination tokens: never a demo-sector service. */
const CONTAMINATION = /\b(?:jewellery|jewelry|apartments?|kitchen panels?|scratches|university|enrolments?|enrollments?|students? and learners?|campus)\b/i;

/** Review/testimonial snippets are proof, never an offer/service. */
export function isReviewSnippet(value: string): boolean {
  const text = normalizeFieldText(value);
  return /\b\d(?:\.\d)?\s*(?:\/\s*(?:5|10)|stars?|★)\b/i.test(text)
    || /^(?:…|\.\.\.)/.test(text)
    || /\b(?:blood on|tiny|crowded|dirty|rude staff|worst|terrible|awful|disappointing|never again|would not recommend|not recommend)\b/i.test(text)
    || /\b(?:guest|visitor|customer) reviews?\b/i.test(text);
}

/** Abstract slogan/headline fragments are not services/offers
 * (George: "Space to Unwind", "More Than a Stay", "An Icon, Reimagined"). */
export const SLOGAN_JUNK = /^(?:space to unwind|spaces?|more than a stay|enquire about your stay|one room,? many moments|an icon(?:,? reimagined)?|.*\breimagined\b.*|moments?|escape|retreat into .*|discover .*|experience .*)$/i
  ;
/** Abstract headline language with no concrete service noun. */
export function isSloganHeading(value: string): boolean {
  const text = normalizeFieldText(value);
  if (SLOGAN_JUNK.test(text)) return true;
  if (/^(?:rest|one room|lighting|where business feels personal|at the heart of .*)$/i.test(text)) return true;
  if (/\b(?:suites?|rooms?|spa|pool|dining|restaurant|breakfast|implants?|orthodontics|haircut|colouring|coloring|lettings|sales|valuation|cuisine|menu)\b/i.test(text)) return false;
  return false || /^(?:rest|one room|lighting|where business feels personal|at the heart of .*)$/i.test(text)
    || /\b(?:inspire|sanctuary|lobby|linger|refined|gather around|by design|moments?|unwind|reimagined|designed to|warm by|places to|icon|feels personal|heart of malta)\b/i.test(text);
}

const GENERIC_ONLY = /^(?:dental clinic|clinic|hotel|restaurant|salon|real estate|services|products|experiences|products or services|business|company)$/i;

export interface CleanedServiceList {
  services: string[];
  rejected: string[];
  /** True when nothing clean survived: caller must store Unknown, not junk. */
  unknown: boolean;
}


/** Price/offer garble (fresh 7ddd4ce fitness): scraped heading splices
 *  ("TO WHAT ONE SEEKS — EUR 50… TH — EUR 290") persisted into copy.
 *  Signals: mostly ALL-CAPS words, truncated 1-2 letter tail before a
 *  price, multiple prices spliced with fragments, entity garble.
 *  A clean priced offer ("Group classes — EUR 50 (website · date)")
 *  never trips this. OLD PATH DISABLED: provenanced price bypassed
 *  every quality check in cleanServiceList. */
const PRICE_TOKEN = /(EUR|€|GBP|£|USD|\$|AED|INR|₹)\s?\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s?(EUR|€|GBP|£|USD|\$|AED|INR|₹)(?![A-Za-z])/gi;
const CURRENCY_OF: Record<string, string> = { EUR: "EUR", "€": "EUR", GBP: "GBP", "£": "GBP", USD: "USD", $: "USD", AED: "AED", INR: "INR", "₹": "INR" };
/** Distinct currencies in a value (EUR 1,200 / GBP 1,000 => 2). */
export function currenciesIn(value: string): string[] {
  const found = new Set<string>();
  for (const m of normalizeFieldText(value).matchAll(PRICE_TOKEN)) found.add(CURRENCY_OF[(m[1] ?? m[2])!]!);
  return [...found];
}
export function isPriceGarble(value: string): boolean {
  const text = normalizeFieldText(value);
  if (!text) return true;
  if (/&[a-z]+;|�/.test(value)) return true;
  const prices = text.match(PRICE_TOKEN) ?? [];
  /* Fresh 35013b5 hotel: "Suite stay — EUR 1,200 / GBP 1,000 per
     night" passed every gate (segment had 3+ words, caps ratio low)
     and reached captions. A multi-currency fragment is a currency-
     converter splice, never a bound offer. OLD PATH DISABLED
     2026-12-22: multi-price fragment check only. */
  if (currenciesIn(text).length >= 2) return true;
  /* Extra batch (Floriana/Vivaldi/Avenue/Regent/Challenger):
     price/offer garble still reached captions. Escapes were
     clause-level: a garble clause diluted by clean caption words
     (caps ratio / fragment checks ran on the WHOLE caption),
     same-currency price-list splices, discount caps splices with
     no price token, and ellipsis truncation without a price.
     OLD PATH DISABLED 2026-12-22: whole-text checks only,
     ellipsis checked only when a price was present. */
  if (/(?:\.\.\.|…)/.test(text)) return true;
  // Discount urgency splice in ANY case (recurrence 2026-12-23:
  // lowercase "50% off today only book now" escaped the caps-only
  // check and reached captions). "book now" alone stays a legit
  // CTA; today-only/limited-time/hurry/don't-miss urgency with a
  // % off is the splice. OLD PATH DISABLED: caps urgency only.
  if (/\d+\s*%\s*off\b/i.test(text)
    && (/\b(?:today only|limited time|hurry|don'?t miss)\b/i.test(text)
      || /\b(?:TODAY ONLY|BOOK NOW|LIMITED TIME|HURRY|DON'?T MISS)\b/.test(text)
      || text.split(/\s+/).filter((w) => /^[A-Z]{3,}$/.test(w.replace(/[^A-Z]/g, ""))).length >= 3))
    return true;
  // Same-currency price-list splice in one clause: 2+ price tokens
  // that are not one range ("EUR 25/45" is one token; "EUR 25-45"
  // / "EUR 25 - EUR 45" is a range). A caption clause carries at
  // most one bound price; a list belongs in Brand Brain, not copy.
  if (prices.length >= 2) {
    const withoutRange = text.replace(
      /(?:EUR|€|GBP|£|USD|\$)\s?\d[\d,]*(?:\.\d{2})?\s*[-–]\s*(?:(?:EUR|€|GBP|£|USD|\$)\s?)?\d[\d,]*(?:\.\d{2})?/gi, " ");
    if ((withoutRange.match(PRICE_TOKEN) ?? []).length >= 2
      && !/;\s*[^;]*(?:EUR|€|GBP|£|USD|\$)\s?\d/.test(text)) return true;
    // A pure range is one bound price, not a fragment splice:
    // later multi-price fragment checks must not re-trip on it.
    if ((withoutRange.match(PRICE_TOKEN) ?? []).length === 0) {
      const wordsOnly = text.replace(/\([^)]*\)/g, " ").split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
      const capsOnly = wordsOnly.filter((w) => w.length >= 2 && w === w.toUpperCase()
        && !/^(?:EUR|GBP|USD)$/.test(w.replace(/[^A-Z]/g, "")));
      return wordsOnly.length >= 3 && capsOnly.length / wordsOnly.length >= 0.6;
    }
  }
  // Price with no item binding: bare price, or generic generated
  // item ("Website price — EUR 65") is not an offer phrase.
  if (prices.length) {
    const item = text.replace(/\([^)]*\)/g, " ").replace(PRICE_TOKEN, " ")
      .replace(/[\d/.,—–\-:;]+/g, " ").replace(/\s+/g, " ").trim();
    if (!item || /^(?:website price|price|offer|from|per night|per person|only|now)$/i.test(item)) return true;
    // Truncated tail after the price / before provenance:
    // "… EUR 65 consultati (website · date)", "… EUR 1200 INCL".
    const tail = text.replace(/\([^)]*\)\s*$/, "").trim();
    if (/(?:EUR|€|GBP|£|USD|\$)\s?\d[\d,]*(?:\.\d{2})?\s+[A-Za-z][A-Za-z'-]*\s*$/.test(tail)
      && !/\b(?:per night|per person|per session|per class|per month|per year|per week|per day|each|total|night|person|session|class|month|year|week|day)\s*$/i.test(tail)) return true;
    if (/\b(?:and|or|the|to|for|with|per|from|incl|including)\s*$/i.test(tail)) return true;
    if (/[—–\-/]\s*$/.test(tail) || /(?:\.\.\.|…)/.test(text)) return true;
  }
  const words = text.replace(/\([^)]*\)/g, " ").split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  const caps = words.filter((w) => w.length >= 2 && w === w.toUpperCase() && !/^(?:EUR|GBP|USD)$/.test(w.replace(/[^A-Z]/g, "")));
  if (words.length >= 3 && caps.length / words.length >= 0.6) return true;
  // ALL-CAPS heading splice carrying a price (fresh 35013b5 clinic:
  // "FREE CONSULTATION BOOK YOUR SMILE CHECK TODAY — EUR 65"):
  // 3+ consecutive caps words, or majority caps, with a price.
  if (prices.length && caps.length >= 3) {
    const capsRun = text.replace(/\([^)]*\)/g, " ").split(/\s+/)
      .reduce((run, w) => {
        const isCaps = /^[A-Z][A-Z'&-]{2,}$/.test(w.replace(/[^A-Za-z'&-]/g, ""))
          && !/^(?:EUR|GBP|USD)$/.test(w.replace(/[^A-Z]/g, ""));
        return isCaps ? { cur: run.cur + 1, max: Math.max(run.max, run.cur + 1) } : { cur: 0, max: run.max };
      }, { cur: 0, max: 0 }).max;
    if (capsRun >= 3 || caps.length / Math.max(1, words.length) >= 0.5) return true;
  }
  // Truncated fragment immediately before a price: "… TH — EUR 290"
  if (/\b[A-Z]{1,2}\s*[—–-]\s*(?:EUR|€|GBP|£|USD|\$)\s?\d/.test(text)) return true;
  // Two+ prices where any price segment is a fragment, not an item name
  if (prices.length >= 2) {
    const segments = text.split(/[—–;]/).map((x) => x.trim()).filter(Boolean);
    const fragment = segments.some((seg) => {
      const clean = seg.replace(/(?:EUR|€|GBP|£|USD|\$)\s?\d[\d,]*(?:\.\d{2})?/g, "").replace(/\([^)]*\)/g, "").trim();
      return clean.length > 0 && clean.split(/\s+/).length <= 2 && (clean === clean.toUpperCase() || clean.length <= 2) && !/^(?:set menu|menu|consultation|membership|classes?|room|suite|stay|treatment|session|pass|plan)$/i.test(clean);
    });
    if (fragment) return true;
  }
  return false;
}

/** Currency a geography's prices are expected in (Malta/Eurozone
 *  EUR, UK GBP, UAE AED, India INR, USA USD). Malta town names
 *  count even without the country word. Undefined = unknown, so
 *  no currency is foreign by itself. */
const EXPECTED_CURRENCY: Array<[RegExp, string]> = [
  [/\b(malta|valletta|sliema|st\.? julian'?s?|gozo|gzira|mellieha|marsaskala|bugibba|qawra|mosta|naxxar|attard|balzan|lija|birgu|mdina|rabat|paola|fleur|germany|france|italy|spain|ireland|netherlands|eurozone)\b/i, "EUR"],
  [/\b(united kingdom|uk|england|scotland|wales|london)\b/i, "GBP"],
  [/\b(uae|dubai|abu dhabi|emirates)\b/i, "AED"],
  [/\b(india|mumbai|delhi|bengaluru|pune)\b/i, "INR"],
  [/\b(usa|united states|new york|california)\b/i, "USD"],
];
export function expectedCurrencyForGeography(geography?: string): string | undefined {
  if (!geography) return undefined;
  return EXPECTED_CURRENCY.find(([re]) => re.test(geography))?.[1];
}

const PRICE_FRAGMENT = String.raw`(?:EUR|€|GBP|£|USD|\$|AED|INR|₹)\s?\d(?:[\d,]*\d)?(?:\.\d{2})?(?:\s*\/\s*\d(?:[\d,]*\d)?(?:\.\d{2})?)?|\d(?:[\d,]*\d)?(?:\.\d{2})?\s?(?:EUR|GBP|USD|AED|INR)(?![A-Za-z])`;
/** Generation-time price suppression (fresh 1df7f11): generated
 *  draft copy carried USD/EUR converter fragments even though the
 *  extracted fields were gated — composition spliced a foreign
 *  price from one field beside a legit price from another, and
 *  admission then blocked drafts 2-3 while draft 1 (different
 *  composition) saved. Suppress at composition, uniformly for
 *  every draft: foreign-currency fragments (vs the geography's
 *  expected currency) and multi-currency splices are removed
 *  with their clause glue ("— GBP 22 per person", "/ USD 27"),
 *  while a bound expected-currency price ("Set menu — EUR 25",
 *  "EUR 25/45") passes untouched. With no expected currency, a
 *  single-currency price stays and a multi-currency splice loses
 *  every price fragment (no way to tell which is real).
 *  OLD PATH DISABLED: per-field suppression only — the composed
 *  caption was never checked as a whole. */
export function suppressPriceFragments(
  value: string, expectedCurrency?: string | null,
): string {
  let text = normalizeFieldText(value);
  const currencies = currenciesIn(text);
  if (!currencies.length) return text;
  // null = no price belongs here at all (brand/audience/geography
  // fragments): every price fragment is foreign.
  const keep = expectedCurrency === null ? "__none__"
    : expectedCurrency ?? (currencies.length === 1 ? currencies[0] : undefined);
  const tokenRe = new RegExp(PRICE_FRAGMENT, "gi");
  const isForeign = (token: string) => {
    const currency = currenciesIn(token)[0];
    return currency !== undefined && currency !== keep;
  };
  if (![...text.matchAll(tokenRe)].some((m) => isForeign(m[0]))) return text;
  // Clause forms first, so no dangling "— per person" survives:
  // "item — GBP 22 per person", "EUR 25 / USD 27 per person"
  // (per-phrase belongs to the kept price in the slash form).
  text = text.replace(
    new RegExp(String.raw`\s*[/|]\s*(?:${PRICE_FRAGMENT})`, "gi"),
    (match) => (isForeign(match) ? "" : match));
  text = text.replace(
    new RegExp(String.raw`\s*[—–-]\s*(?:${PRICE_FRAGMENT})(?:\s+per\s+\w+)?`, "gi"),
    (match) => (isForeign(match) ? "" : match));
  text = text.replace(
    new RegExp(String.raw`\b(?:from|only|just|at)\s+(?:${PRICE_FRAGMENT})(?:\s+per\s+\w+)?`, "gi"),
    (match) => (isForeign(match) ? "" : match));
  // Bare foreign token anywhere else ("implants USD 900 today").
  text = text.replace(
    new RegExp(String.raw`\s*(?:${PRICE_FRAGMENT})(?:\s+per\s+\w+)?`, "gi"),
    (match) => (isForeign(match) ? "" : match));
  return text
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;])\s*([,.;:])/g, "$2")
    .replace(/\s*[—–/-]\s*([.;:!?]|$)/g, "$1")
    .replace(/^\s*[—–/,-]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Clause-level garble (extra batch captions): split copy into
 *  SENTENCE clauses and test EACH clause, so one garble clause
 *  cannot hide inside a clean caption. Recurrence 2026-12-23:
 *  semicolon price-list splices ("Implants EUR 800; crowns
 *  EUR 400") escaped because clauses split on ";" (each segment
 *  single-priced and clean) and isPriceGarble exempts semicolon
 *  lists — that exemption is for stored Brand Brain offer lists,
 *  never caption copy, where one sentence carries at most one
 *  bound price. Ellipsis truncation also escaped when the
 *  terminal-punctuation strip ate the "..." signal itself.
 *  OLD PATH DISABLED: sentence/semicolon clause split +
 *  /[.!?]+$/ strip. */
const stripTerminalPunct = (clause: string): string =>
  /(?:\.\.\.|…)\.?$/.test(clause) ? clause : clause.replace(/[.!?]$/, "");
/** 2+ price tokens in one sentence that are not one bound range. */
function isMultiPriceSplice(clause: string): boolean {
  if ((clause.match(PRICE_TOKEN) ?? []).length < 2) return false;
  // One bound range ("EUR 25 - EUR 45") is one price, not a list;
  // anything priced beyond that single range is a splice.
  const withoutOneRange = clause.replace(
    /(?:EUR|€|GBP|£|USD|\$)\s?\d[\d,]*(?:\.\d{2})?\s*[-–]\s*(?:(?:EUR|€|GBP|£|USD|\$)\s?)?\d[\d,]*(?:\.\d{2})?/i, " ");
  return (withoutOneRange.match(PRICE_TOKEN) ?? []).length >= 1;
}
const clauseIsGarble = (clause: string): boolean => {
  const bare = stripTerminalPunct(clause.trim());
  // A garble semicolon segment diluted by a clean segment in the
  // same sentence ("Whitening — EUR 997 whiteni; Book today")
  // is still garble; clean segments are rescued in suppression.
  return isPriceGarble(bare) || isMultiPriceSplice(bare)
    || bare.split(/;\s+/).some((seg) => isPriceGarble(seg.trim()));
};
const sentenceClauses = (value: string): string[] =>
  value.split(/(?<=[.!?])\s+|\n+/).map((c) => c.trim()).filter(Boolean);
export function garbleClauses(value: string): string[] {
  return sentenceClauses(value).filter(clauseIsGarble);
}
export function hasGarbleClause(value: string): boolean {
  return garbleClauses(value).length > 0;
}
/** Suppress garble clauses from generated copy, keeping clean
 *  clauses verbatim. A garble clause first loses every price
 *  fragment; if the remainder is clean meaningful copy it stays
 *  price-free, otherwise the clause drops entirely. Clean copy
 *  returns unchanged. OLD PATH DISABLED 2026-12-22: foreign-
 *  currency suppression only — same-currency garble clauses rode
 *  into captions and admission admitted them diluted. */
export function suppressGarbleClauses(
  value: string, expectedCurrency?: string | null,
): string {
  const clauses = sentenceClauses(value);
  if (!clauses.some(clauseIsGarble)) return value;
  const kept: string[] = [];
  for (const clause of clauses) {
    const bare = stripTerminalPunct(clause);
    if (!clauseIsGarble(clause)) { kept.push(clause); continue; }
    // Clean semicolon segments beside a garble segment survive
    // ("Book today; FREE CONSULTATION … — EUR 65" keeps "Book
    // today"), but only when a segment actually dropped and at
    // most one priced segment remains — a semicolon price LIST
    // (every segment priced, none garble alone) falls through to
    // price-stripping below, never kept as a list.
    const segments = bare.split(/;\s+/).map((s) => s.trim()).filter(Boolean);
    if (segments.length > 1) {
      const cleanSegs = segments.filter((s) => !clauseIsGarble(s));
      const pricedClean = cleanSegs
        .filter((s) => (s.match(PRICE_TOKEN) ?? []).length > 0);
      if (cleanSegs.length && cleanSegs.length < segments.length
        && pricedClean.length <= 1) {
        kept.push(/[.!?]$/.test(clause)
          ? `${cleanSegs.join("; ")}.` : cleanSegs.join("; "));
        continue;
      }
    }
    // Keep a price-stripped remainder ONLY when the garble was a
    // price-list/foreign splice (>=2 prices): a single garble
    // clause (truncated tail, caps splice, bare price) drops
    // whole — its remainder is the garble ("…consultati",
    // "Website price"), never clean copy.
    const priceCount = (bare.match(PRICE_TOKEN) ?? []).length;
    const stripped = priceCount >= 2 ? suppressPriceFragments(
      suppressPriceFragments(bare, expectedCurrency ?? undefined), null)
      .replace(/\([^)]*\)/g, " ").replace(/\s*[—–/-]\s*$/, "").replace(/\s{2,}/g, " ").trim() : "";
    const words = stripped.split(/\s+/).filter((w) => /[A-Za-z]{2,}/.test(w));
    if (stripped && words.length >= 3 && !isPriceGarble(stripped)
      && !/^(?:website price|price|offer)$/i.test(stripped))
      kept.push(/[.!?]$/.test(clause) ? `${stripped}.` : stripped);
    // else: clause drops — garble never reaches the caption.
  }
  return kept.join(" ").replace(/\s{2,}/g, " ").trim();
}

export function cleanServiceList(value: string): CleanedServiceList {
  const decoded = normalizeFieldText(value);
  /* Priced offer with channel+date provenance (either format) is one
     legitimate offer, never split into service+price fragments.
     OLD PATH DISABLED 2026-12-21 (permanent regression): price token
     stripped, provenance parenthesis removed, priced offer destroyed
     by the write gate. Unprovenanced prices still clean as before. */
  if (isPriceGarble(decoded)) return { services: [], rejected: [decoded], unknown: true };
  // Offer = nav/tagline junk (fresh f069237): a navigation dump or
  // slogan accepted whole as the offer. OLD PATH DISABLED
  // 2026-12-22: nav words filtered per-part only, taglines kept.
  if (isTaglineOrNavJunk(decoded) && !hasProvenancedPrice(decoded)) {
    // A list with a concrete service part is cleaned per-part
    // (George slogans + "Spa & Rooftop Pool" keeps the pool).
    const parts = decoded.split(/[,;]/).map((part) => part.trim()).filter(Boolean);
    const concrete = parts.some((part) => !isTaglineOrNavJunk(part) && !isSloganHeading(part)
      && !NAV_CTA_JUNK.some((pattern) => pattern.test(part)));
    if (!concrete) return { services: [], rejected: [decoded], unknown: true };
  }
  if (hasProvenancedPrice(decoded) && !isReviewSnippet(decoded)) {
    return { services: [normalizePriceProvenance(decoded)], rejected: [], unknown: false };
  }
  // Sentence-style offering ("Food, dining, menu and restaurant services
  // for customers and guests") is prose, not a scraped list: keep whole
  // unless it carries price/product/contamination junk.
  if (isReviewSnippet(decoded)) return { services: [], rejected: [decoded], unknown: true };
  if (decoded.length > 40 && (decoded.match(/,/g) ?? []).length <= 2 && /\bfor\b/i.test(decoded)
    && !PRICE_OR_PRODUCT.some((pattern) => pattern.test(decoded))
    && !CONTAMINATION.test(decoded)) {
    return { services: [decoded], rejected: [], unknown: false };
  }
  const parts = decoded
    .replace(/\([^)]*(?:\d{4}-\d{2}-\d{2}|source|accessed|retrieved)[^)]*\)/gi, " ")
    .split(/[,;•·|/]+|\s+-\s+/)
    .map((part) => part.replace(/^[-–—\s]+|[-–—\s.]+$/g, "").trim())
    .filter(Boolean);
  const services: string[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  const navTokens = parts.filter((part) => /^(?:rooms|suites|dining|facilities|menu|menus|gallery|offers)$/i.test(part)).length;
  for (const rawPart of parts) {
    // Offers legitimately carry a price: strip the price token, keep the
    // service name. A part that is only a price/product size drops out.
    const part = rawPart
      .replace(/(?:€|£|\$|eur|gbp|usd)\s?\d+(?:[.,]\d+)?/gi, " ")
      .replace(/\bfrom\s*$/i, "")
      .replace(/\s+/g, " ").replace(/^[-–—\s]+|[-–—\s.]+$/g, "").trim();
    if (!part) { rejected.push(rawPart); continue; }
    const key = part.toLowerCase();
    if (seen.has(key)) { rejected.push(part); continue; }
    seen.add(key);
    if (
      part.length < 3 || part.length > 80
      || GENERIC_ONLY.test(part)
      || /^\d{4}-\d{2}-\d{2}\)?$/.test(part)
      || (navTokens >= 3 && /^(?:rooms|suites|dining|facilities|menu|menus|gallery|offers)$/i.test(part))
      || NAV_CTA_JUNK.some((pattern) => pattern.test(part) && !(navTokens < 3 && /^(?:rooms|suites|dining)$/i.test(part)) && !(/^(?:news|blog)$/i.test(part) && parts.length >= 4))
      || PRICE_OR_PRODUCT.some((pattern) => pattern.test(part))
      || CONTAMINATION.test(part)
      || isSloganHeading(part)
      || isTaglineOrNavJunk(part)
      || isReviewSnippet(part)
      || /^(?:eur|usd|gbp)\s?\d/i.test(part)
      || /\b(?:hairdryer|service[-\s]?bell)\b/i.test(part)
    ) {
      rejected.push(part);
      continue;
    }
    services.push(part);
  }
  return { services, rejected, unknown: services.length === 0 };
}

/** Garble score for a stored field value: 0 clean … 1 fully garbled. */
export function fieldGarbleRatio(fieldKey: string, value: string): number {
  const text = normalizeFieldText(value);
  if (!text) return 1;
  if (fieldKey === "identity.products-services" || fieldKey === "identity.offers") {
    const { services, rejected } = cleanServiceList(text);
    const total = services.length + rejected.length;
    return total ? rejected.length / total : 1;
  }
  if (fieldKey === "identity.geography") return validateGeography(text).ok ? 0 : 1;
  if (CONTAMINATION.test(text) && !/\b(?:university|education|school|college)\b/i.test(text.split(CONTAMINATION)[0] ?? "")) {
    // Contamination token present in a non-education field value.
    if (fieldKey !== "identity.category" || !/^(?:university|education)/i.test(text)) return 0.8;
  }
  if (/&[a-z]+;/i.test(value)) return 0.6;
  return 0;
}

export function isQualityField(fieldKey: string, value: string): boolean {
  return fieldGarbleRatio(fieldKey, value) < 0.5;
}

/* ------------------------------------------------------------------ */
/* Geography / audience                                                */
/* ------------------------------------------------------------------ */

const MALTA_LOCALITIES = [
  "valletta", "sliema", "st julians", "st. julians", "saint julians", "san gwann",
  "mellieha", "tarxien", "tigne point", "tas sellum", "xbiex", "ta xbiex",
  "birgu", "mdina", "rabat", "mosta", "naxxar", "attard", "balzan", "lija",
  "swieqi", "pembroke", "msida", "gzira", "hamrun", "marsaskala", "marsaxlokk",
  "zabbar", "zejtun", "qormi", "birkirkara", "santa venera", "fleur de lys",
  "gozo", "victoria", "xlendi", "marsalforn", "comino", "bugibba", "qawra",
  "st pauls bay", "st. paul's bay", "birzebbuga", "dingli", "siggiewi",
];

export function localitiesIn(value: string): string[] {
  // Apostrophe variants must match the locality list: owner-typed
  // "St Julian's" / curly "St Julian’s" is the listed "st julians"
  // (gaps2 root cause: no match collapsed the town to "Malta").
  // OLD PATH DISABLED 2026-12-21: raw text vs apostrophe-less list.
  // Diacritic-insensitive too: "San Ġwann"/"Gżira"/"Mellieħa" match
  // the ASCII locality list (fresh f069237 town encoding).
  const text = ` ${normalizeFieldText(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/'/g, "").replace(/[^a-z0-9. ]+/g, " ")} `;
  const found: string[] = [];
  for (const rawLocality of MALTA_LOCALITIES) {
    const locality = rawLocality.replace(/'/g, "");
    if (text.includes(` ${locality} `) || text.includes(` ${locality},`)) {
      const canonical = locality.replace(/^st\.? /, "st ").replace(/^saint /, "st ");
      if (!found.includes(canonical)) found.push(canonical);
    }
  }
  return found;
}

export interface GeographyVerdict {
  ok: boolean;
  reason?: "locality-list" | "multi-city" | "empty";
  localities: string[];
}

/**
 * One address or one locality (plus country) is usable. A list of
 * localities with no street/postcode, or two contradictory cities,
 * is Unknown — never a guessed city.
 */
export function validateGeography(value: string): GeographyVerdict {
  const text = normalizeFieldText(value);
  if (!text) return { ok: false, reason: "empty", localities: [] };
  const localities = localitiesIn(text);
  // Multi-site/service-area geography is honest geography, not a guessed
  // single city: "Malta and Gozo", "Malta (multiple locations: …)".
  if (/^malta(?:\s+and\s+gozo)?$/i.test(text) || /^malta\s*\(multiple locations:/i.test(text)) {
    return { ok: true, localities };
  }
  const hasStreetOrPostcode = /\b(?:street|road|triq|avenue|lane|square|place|hill|bay road)\b/i.test(text)
    || /\b[A-Z]{3}\s?\d{4}\b/.test(text)
    || /^\d+\s/.test(text);
  if (localities.length >= 3 && !hasStreetOrPostcode) {
    return { ok: false, reason: "locality-list", localities };
  }
  // "Valletta and St Julians" / "San Gwann and Valletta": two cities, no
  // single address anchor → contradictory, owner must confirm.
  if (localities.length >= 2 && !hasStreetOrPostcode) {
    return { ok: false, reason: "multi-city", localities };
  }
  return { ok: true, localities };
}

/**
 * Audience city must be grounded in geography. Wrong-city audience
 * (Hotel Juliani → "Guests in Valletta") is genericised, not kept.
 * Education audience for a demo-sector business is rejected outright.
 */
export function reconcileAudience(
  audience: string,
  geography: string | undefined,
  sectorEvidence: string,
): { audience?: string; rejected?: string } {
  const text = normalizeFieldText(audience);
  if (!text) return { rejected: audience };
  const demoSector = /\b(?:dental|clinic|hotel|restaurant|real estate|salon|spa|fitness|property|lettings|residential sales)\b/i.test(sectorEvidence);
  if (demoSector && /\b(?:students?|learners?|enrolments?|enrollments?|university| campus)\b/i.test(text)) {
    return { rejected: text };
  }
  const audienceCities = localitiesIn(text);
  if (audienceCities.length) {
    const geoCities = geography && validateGeography(geography).ok ? localitiesIn(geography) : [];
    if (!audienceCities.some((city) => geoCities.includes(city))) {
      const generic = text
        .replace(/\b(?:in|to|from|near)\s+[A-Z][A-Za-z.' ]+?(?=$|[,.;])/g, "nearby")
        .replace(/\s+/g, " ")
        .trim();
      return { audience: generic || text.replace(/\b(?:in|to|from)\s+.+$/i, "nearby") };
    }
  }
  return { audience: text };
}

/* ------------------------------------------------------------------ */
/* Sector / category consistency                                       */
/* ------------------------------------------------------------------ */

const DEMO_SECTOR_SIGNALS: Array<[string, RegExp]> = [
  ["clinics", /\b(?:dental|dentists?|clinics?|healthcare|aesthetics?|implants?|invisalign|physiotherapy)\b/i],
  ["hotels", /\b(?:hotels?|resorts?|suites?|guest rooms?|accommodation)\b/i],
  ["restaurants", /\b(?:restaurants?|caf[eé]s?|dining|cuisine|menu)\b/i],
  ["real-estate", /\b(?:real estate|residential sales|lettings|property sales|estate agents?)\b/i],
  ["salons", /\b(?:salons?|spas?|beauty|hair styling|manicure|fitness|gym)\b/i],
];

const EDUCATION_SIGNAL = /\b(?:university|college|school|students?|learners?|enrolments?|enrollments?|campus|education)\b/i;

export interface SectorConsistency {
  consistent: boolean;
  demoSectors: string[];
  educationContamination: boolean;
  reason?: string;
}

export function checkSectorCategoryConsistency(fields: Readonly<Record<string, string>>): SectorConsistency {
  const category = fields["identity.category"] ?? "";
  const sectorText = [fields["identity.sector"], fields["identity.subsector"], fields["identity.products-services"], fields["identity.offers"], fields["identity.description"]]
    .filter(Boolean).join(" ");
  const demoSectors = DEMO_SECTOR_SIGNALS.filter(([, pattern]) => pattern.test(sectorText)).map(([id]) => id);
  const educationContamination = demoSectors.length > 0
    && (EDUCATION_SIGNAL.test(category) || EDUCATION_SIGNAL.test(fields["audience.primary"] ?? ""));
  if (educationContamination) {
    return {
      consistent: false,
      demoSectors,
      educationContamination: true,
      reason: `Category/audience education signals conflict with ${demoSectors.join(", ")} business evidence.`,
    };
  }
  return { consistent: true, demoSectors, educationContamination: false };
}

/* ------------------------------------------------------------------ */
/* Cross-sector template isolation                                     */
/* ------------------------------------------------------------------ */

const TEMPLATE_SECTORS: Array<[string, RegExp]> = [
  ["education", /\b(?:education|educational|university|college|learning-led|students?|teachers?|learners?|enrolments?|enrollments?|campus|course outcomes)\b/i],
  ["fashion", /\b(?:fashion label|fragile pieces|car(?:e|ing) for the material|avoiding marks|garments?|handbags?|leather goods)\b/i],
  ["hotels", /\b(?:boutique hotel|hotel guests?|guest stays|roof ?top pool)\b/i],
  ["clinics", /\b(?:dental implants?|patients? and families|orthodontics)\b/i],
];

/**
 * A field carrying another sector's template language (clinic →
 * "university / students and teachers", hotel/salon → fashion
 * "fragile pieces") is leakage, not a suggestion — unless the field's
 * own evidence quote contains that language.
 */
export function crossSectorTemplateLeak(
  value: string,
  sectorEvidence: string,
  evidenceQuote?: string,
): string | undefined {
  const demo = DEMO_SECTOR_SIGNALS.filter(([, pattern]) => pattern.test(sectorEvidence)).map(([id]) => id);
  if (!demo.length) return undefined;
  for (const [sector, pattern] of TEMPLATE_SECTORS) {
    if (demo.includes(sector)) continue;
    if (!pattern.test(value)) continue;
    if (evidenceQuote && pattern.test(evidenceQuote)) continue;
    return sector;
  }
  return undefined;
}

/** Wrong-city locality in visual/positioning copy (George in
 * St Julian's, visual "local Valletta scenes") is genericised to
 * "local" — never kept as a suggested fact. Correct locality stays. */
export function reconcileLocalityMentions(value: string, geography: string | undefined): string {
  const geoCities = geography && validateGeography(geography).ok ? localitiesIn(geography) : [];
  let text = normalizeFieldText(value);
  for (const locality of MALTA_LOCALITIES) {
    const canonical = locality.replace(/^st\.? /, "st ").replace(/^saint /, "st ");
    if (geoCities.includes(canonical)) continue;
    const pattern = new RegExp(`\\b${locality.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    if (pattern.test(text)) {
      text = text.replace(pattern, "local").replace(/\blocal local\b/gi, "local");
    }
  }
  return text.replace(/\s+/g, " ").trim();
}

/* ------------------------------------------------------------------ */
/* Name homepage-only, social canonical, photos                        */
/* ------------------------------------------------------------------ */

export function isHomepageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.pathname === "/" || parsed.pathname === "";
  } catch {
    return false;
  }
}

/** Name evidence from a subpage is Suggested only, never Confirmed. */
export function nameEvidenceConfirmed(sourceUrl: string | undefined): boolean {
  return Boolean(sourceUrl && isHomepageUrl(sourceUrl));
}

const SOCIAL_HOSTS = new Map([
  ["facebook.com", "facebook.com"], ["www.facebook.com", "facebook.com"], ["m.facebook.com", "facebook.com"],
  ["instagram.com", "instagram.com"], ["www.instagram.com", "instagram.com"],
  ["linkedin.com", "linkedin.com"], ["www.linkedin.com", "linkedin.com"],
  ["x.com", "x.com"], ["www.x.com", "x.com"], ["twitter.com", "x.com"], ["www.twitter.com", "x.com"],
  ["tiktok.com", "tiktok.com"], ["www.tiktok.com", "tiktok.com"],
  ["youtube.com", "youtube.com"], ["www.youtube.com", "youtube.com"],
]);

/** Profile URLs only; reviews/reels/posts/explore links are dropped. */
export function canonicalSocialUrl(raw: string): string | undefined {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return undefined; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  const host = SOCIAL_HOSTS.get(url.hostname.toLowerCase());
  if (!host) return undefined;
  const segments = url.pathname.split("/").filter(Boolean);
  if (!segments.length) return undefined;
  const first = segments[0]!.toLowerCase();
  if (["explore", "reel", "reels", "p", "posts", "watch", "sharer", "share", "login", "pg"].includes(first)) return undefined;
  if (segments.some((segment) => /^(?:reviews?|posts?|reels?|photos?|videos?)$/i.test(segment))) {
    // Keep the profile part before the junk segment, e.g. /Brand/reviews.
    const cut = segments.findIndex((segment) => /^(?:reviews?|posts?|reels?|photos?|videos?)$/i.test(segment));
    if (cut <= 0) return undefined;
    segments.length = cut;
  }
  const profile = host === "linkedin.com" && segments[0] === "company"
    ? segments.slice(0, 2).join("/")
    : segments[0];
  return `https://${host}/${profile}`;
}

export function canonicalSocialUrls(values: readonly string[]): string[] {
  return [...new Set(values.map(canonicalSocialUrl).filter((value): value is string => Boolean(value)))];
}

export interface PhotoSelection {
  photos: string[];
  distinctCount: number;
  /** Honest label when fewer distinct photos than slots. */
  reuseLabel?: string;
}

export function selectDistinctPhotos(photos: readonly string[], slots = 3): PhotoSelection {
  const distinct = [...new Set(photos.filter((photo) => Boolean(photo)
    && !/logo|icon|sprite|pixel|favicon|placeholder/i.test(photo)))];
  const selected: string[] = [];
  for (let index = 0; index < slots && distinct.length; index += 1) {
    selected.push(distinct[index % distinct.length]!);
  }
  return {
    photos: selected,
    distinctCount: distinct.length,
    ...(distinct.length && distinct.length < slots
      ? { reuseLabel: `${distinct.length} real photo${distinct.length === 1 ? "" : "s"} reused across ${slots} drafts` }
      : {}),
  };
}

/* Shadow-core concatenation gate: address+phone+hours+nav scraped
   together is never an offer/service (David/Adelphi/Tartarun). */
const CONCAT_SIGNALS: RegExp[] = [
  /\b\d{1,4}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+(?:Street|Road|Avenue|Triq|Sqaq|Alley|Lane)\b/, // street address
  /(?:\+\d{3}[\s-]?\d{4}[\s-]?\d{4}|\b\d{4}\s?\d{4}\b)/, // phone
  /\b(?:closed on|open(?:ing)? hours?|lunch only|dinner only|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i, // hours
  /\bheadings?:/i,
  /\b(?:services offered|where to find us|contact info|choose a room|stay at|dine here|get directions|find us|visit us)\b/i, // nav/CTA headings
  /\b(?:home|about us|gallery|reviews|blog|faq|menu|book now|contact us)\b.*\b(?:home|about us|gallery|reviews|blog|faq|menu|book now|contact us)\b/i, // nav dump
];

/** Offer/services value that is really address+phone+hours+nav scraped
 *  together (David Muscat / Adelphi / Tartarun fresh-proof junk). */
export function isConcatenatedJunk(value: string): boolean {
  const text = normalizeFieldText(value);
  if (!text) return true;
  const signals = CONCAT_SIGNALS.filter((p) => p.test(text)).length;
  if (signals >= 2) return true;
  const parts = text.split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 5 && signals >= 1) return true;
  if (parts.length >= 4 && parts.some((p) => /^(?:home|about|contact|menu|gallery|reviews|services|location|rooms?)$/i.test(p))) return true;
  return false;
}

