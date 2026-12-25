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
import { isPromptInjection } from "./prompt-injection";
import {
  canonicalPackTermSectors, canonicalPackTermTokenCount,
  isCanonicalPackServiceTermPhrase,
  hasCanonicalSplitJunk, hasConjunctionFragmentEdge,
  isCanonicalPackTermPhrase, MALTA_TOWNS,
} from "./terminology-packs";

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
  + "pistachio croissant croissants pastry pastries cake cakes bread sourdough sandwich sandwiches "
  + "pizza pasta burger burgers salad salads soup soups dessert desserts gelato chocolate vanilla "
  + "traditional maltese rabbit beach pool spa garden gardens terrace rooftop sea view views island "
  + "islands village harbour harbor luxury boutique family families couple couples local locals "
  + "traveller travellers traveler travelers diner diners shopper shoppers resident residents "
  + "neighbour neighbours neighbor neighbors retreat discover explore enjoy visit visits visiting "
  + "welcome open opening close closed across throughout within malta gozo "
  // clinics / salons / fitness
  + "dental clinic clinics health wellness fitness gym class classes membership consultation "
  + "consultations whitening implant implants orthodontics orthodontic keratin balayage cleaning check checks checkup manual manuals appointment appointments "
  + "treatment treatments massage facial facials hair beauty skin body mind smile smiles care caring "
  + "aesthetics aesthetic manicure manicures pedicure pedicures waxing threading lashes brows "
  + "colour color colouring coloring correction styling style styles massage massages gentle "
  + "barber barbers salon salons coaching training "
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
  + "first three picks swipeable useful practical insight clear choice choices welcome "
  // Function words are complete words, never truncated tails
  // ("with" is not "within" cut short — Slice 4 regression).
  // Media / outdoor / retail everyday words: "shows" (not "shops")
  // and "packs" (not "picks") are vocabulary, never near-miss garble.
  + "news music sport sports show shows film films radio podcast podcasts outdoor clothing "
  + "gear jacket jackets fleece pack packs boots shoes trainers camping hiking "
  + "with from your yours this that have will would more most much many some such than then "
  + "them they their there here when what which while about after before between through "
  + "into onto over under again once only also just like make made take know "
  // Correct spellings whose one-edit/transposed forms are scraped
  // typos ("recieve", "seperate", "occured", "accomodation" —
  // QA dbeeafe claims): without the correct word in vocabulary the
  // near-miss gate had no neighbour to measure against.
  + "receive received receiving separate separated occurred address addresses environment "
  + "management available appointment treatment service experience quality beautiful wonderful "
  + "professional accommodation restaurant guarantee guaranteed clinically proven pain free "
  + "chocolat waste outside stops clean kitchen zero hunger thirst boredom "
  + "market leader leaders award winner winners five "
  // Food/sport legit vocabulary (QA e78a852 false blocks): "salmon"
  // is one edit from "salon", so cured-salmon copy read as garble;
  // Premier League / leading-edge copy needs its words too.
  + "salmon cured capers lemon lemons sourdough citrus football league premier "
  + "weekend weekends shown brunch edge technology "
  // Activity vocabulary (QA 4e9ec08 guided-tours false block).
  + "guided walking walk walks sightseeing excursion excursions cycling cycle "
  + "kayaking kayak snorkelling snorkeling snorkel paddling paddle climbing "
  + "climb sailing sail fishing fish "
  // Professional nouns (QA de6323e B false block): "dentist" read
  // as truncated "dentistry", so "lead dentist" garble-rejected.
  // Sector professional titles are complete vocabulary.
  // OLD PATH DISABLED: dentistry/dental in vocab, dentist absent.
  + "dentist dentists hygienist hygienists orthodontist orthodontists "
  + "dermatologist therapist therapists practitioner practitioners consultant "
  + "consultants instructor instructors trainer trainers coach coaches teacher "
  + "teachers tutor tutors photographer photographers designer designers stylist "
  + "stylists beautician beauticians hairdresser hairdressers surgeon surgeons "
  + "physician physicians doctor doctors nurse nurses pharmacist pharmacists "
  + "optician opticians optometrist jeweller jewellers florist florists butcher "
  + "butchers grocer grocers baker bakers warm floor floors routine routines "
  + "exercises exercise stretches stretch journey journeys lead leads meet "
  + "baked baking pharmacy therapy surgery grocery meeting meetings hygiene "
  // Fresh-concept vocabulary (fix-loop11 A): sector terms are
  // complete words, never near-miss/truncated garble.
  + "microneedling boosters booster endodontics veneers polynucleotides "
  + "mesotherapy dermaroller concierge housekeeping vegan vegetarian "
  + "takeaway leasing spray tanning extensions reformer boxing kickboxing "
  + "hiit queue walkins checkout "
  // Finance vocabulary (QA 0835924 B risk-free rate
  // legit relief garble-rejected: rate read as
  // truncated rated, risk absent).
  + "risk risks rate rates return returns investment investments asset assets bond bonds finance financial explained"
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
  if (!/^[A-Za-zÀ-ÿ]{4,}$/.test(bare)) return false; // "gues" (guests) cut at 4
  const lower = bare.toLowerCase();
  if (COMMON_WORD.has(lower) || MALTESE_WORD.has(lower)) return false;
  if (lower.endsWith("s") && COMMON_WORD.has(lower.slice(0, -1))) return false;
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
/* Claim admission parity (Slice 4): description / positioning /       */
/* motivation claim fields get the SAME garble, truncation,           */
/* superlative and casing gate offer fields already had. A scraped    */
/* SEO title ("best coffee in malta | gzira & st"), a superlative     */
/* ("leading medical aesthetics clinic in malta"), a misspelled menu  */
/* fragment ("fpistachio croisant") or a lowercase truncated claim    */
/* is rejected to a Suggested residual — never displayed as fact.     */
/* Deterministic repairs only: concatenated-token split and casing.   */
/* OLD PATH DISABLED 2026-12-23: description/positioning checked      */
/* nav-dump + a narrow blocked-claim list only, so all four shapes    */
/* above admitted 100/100 and rendered on the Brand page as fact.     */
/* ------------------------------------------------------------------ */

/** Fields whose value is a claim about the brand (Brand page). */
export function isClaimFieldKey(fieldKey: string): boolean {
  return fieldKey === "identity.description"
    || fieldKey.startsWith("positioning.")
    || fieldKey === "audience.motivations";
}

/* Claim variants (QA c8bf970 B.5): leading in any position
   ("Malta's leading…", "a leading provider"), No.1 / Nº1 /
   number 1, award-winning, guarantee(s), 100% effective /
   clinically proven. False blocks fixed by exempting legit
   usage phrases before testing: "best enjoyed/served/before…"
   and "cured meats/ham/…" are food copy, not claims.
   OLD PATH DISABLED: narrow leading pattern + bare best/cure
   words — 17/23 held-out admitted, legit copy blocked. */
/* QA dbeeafe claims variants: "#1" at string start (the old \b
   before # never matched there), N°1 (degree sign, not º),
   number-one / award-winner / clinically-proven (hyphen forms),
   pain-free, five-star / 5-star and market leader all admitted.
   Separators are normalised first (unicode dashes, curly
   apostrophes) so hyphen/space variants share one pattern.
   False blocks preserved by exempting legit phrases first:
   cured meats (food), leading team / leading the team (verb),
   five-star anise (spice), room/unit #1 and room number one
   (addressing, not ranking). */
/* QA e78a852 claims: "1st choice", "top choice", star glyphs
   (★★★★★ / 5★ / ⭐⭐⭐⭐⭐) and "Leader in Malta" admitted;
   "cured salmon" variants, "Premier League" (sports shown live)
   and "leading edge" (technology idiom) false-blocked. Ranking
   shapes reject, legit idioms are stripped first: cured-food
   with adjectives/hyphens/reversed, Premier League, leading
   edge, 1st floor/visit/birthday/date, team-leader job titles.
   OLD PATH DISABLED: first-choice/#1/five-star word shapes only,
   premier/leading/cured matched bare with narrow exemptions. */
const SUPERLATIVE_CLAIM =
  /\b(?:best|finest|premier|top[- ](?:rated|ranked|choice|pick)|highest[- ]rated|most[- ]trusted|world[- ]class|unmatched|unrivalled|unrivaled|first[- ]choice|star[- ]rated|market[- ]lead(?:er|ers|ing)|industry[- ]lead(?:er|ers|ing)|award[- ](?:winning|winner|winners)|prize[- ](?:winning|winner))\b|(?:^|[^\w#])(?:#[- ]?1|n[°º][- ]?1|no\.?[- ]?1|number[- ](?:1|one))\b/i;
/* Five-star structural (QA 6dfffc7 B five-star relief
   vs ranking): five-star/5-star is a ranking claim
   only governing a business/rating/abstract-quality
   head (hotel/clinic/salon/restaurant/spa/gym/service/
   experience/rated/rating/reviews/dining/treatment/
   care/luxury/comfort/welcome/standard/accommodation/
   property/resort/venue/destination), as a predicate
   (is/rated five-star, five stars rating), or with a
   review superlative (most/more five-star reviews).
   Legit concrete heads never match: five-star anise/
   spice/flag/general/shape/shaped biscuits/ornament/
   hotel rooms/suites (room category, stripped below).
   OLD PATH DISABLED: bare five-star blocked every
   legit concrete use. */
const FIVE_STAR_CLAIM = new RegExp([
  /* QA bb66961 B five-star beach club missed: the
     ranking head may sit behind modifier words
     (beach/rooftop/country/city/wedding/private/
     members/health/golf/yacht/pool + club/bar/
     house/break/venue/clinic). Five-star governing
     a business/venue/quality head within a short
     modifier window blocks; legit concrete heads
     (anise/spice/flag/general/shape/hotel rooms)
     strip in LEGIT_CLAIM_PHRASES first. */
  String.raw`\b(?:five|5)[- ]stars?[- ]+(?:(?:beach|rooftop|country|city|wedding|private|members?|health|golf|yacht|pool|luxury|boutique|seaside|harbour|harbor|garden|terrace|spa|wellness|fitness|beauty|dental|medical|aesthetic|cosmetic|family|romantic|exclusive|premium|modern|traditional|historic|grand|royal|imperial|palace|castle|manor|villa|island|coastal|urban|central|local|independent|award|star)[- ]+){0,2}(?:hotel|clinic|salon|restaurant|cafe|café|spa|gym|bakery|studio|agency|practice|destination|venue|boutique|resort|retreat|guesthouse|hostel|inn|lodge|bar|bistro|eatery|pizzeria|gelateria|osteria|barber|barbershop|dentist|pharmacy|optician|brokerage|club|house|break|rated|rating|ratings|review|reviews|service|services|experience|quality|dining|treatment|treatments|care|luxury|comfort|welcome|hospitality|standard|standards|accommodation|property|stay|holiday|vacation|getaway|escape|wellness|beauty|hair|skin|dental|medical|fitness|food|cuisine|menu|breakfast|dinner|lunch|brunch|chef|kitchen|team|staff|location|views?|amenities|facilities)\b`,
  String.raw`\b(?:five|5)[- ]stars?[- ]+(?:beachclub|beach[- ]club|healthclub|countryclub|golfclub|yachtclub|poolclub)\b`,
  String.raw`\b(?:is|are|was|were|rated|rating|ranked|voted|awarded)\s+(?:a\s+)?(?:five|5)[- ]stars?\b`,
  String.raw`\b(?:five|5)\s+stars?\s+(?:rating|ratings|review|reviews|rated)\b`,
  String.raw`\b(?:most|more|highest|best|top)\s+(?:five|5)[- ]stars?\s+(?:reviews?|ratings?)\b`,
  String.raw`^\s*(?:five|5)[- ]stars?\s*$`,
].join("|"), "i");
/* Ordinal ranking: bare "1st" is a ranking claim unless a legit
   noun/date follows (stripped below); "ranked/voted first",
   "first in Malta", "Malta's first …", "2nd best/choice" too. */
const ORDINAL_CLAIM =
  /\b1st\b|\b[23](?:nd|rd)[- ](?:best|choice|place)\b|\b(?:ranked|rated|voted)[- ](?:1st|first|#[- ]?1)\b|\bfirst[- ](?:in|for)[- ](?:malta|gozo)\b|\b(?:malta|gozo)'s[- ](?:1st|first|leader|top|best)\b|\bfirst[- ]place\b/i;
/* Star-glyph rating: a run of glyphs, digit+glyph, or glyph +
   rating noun. A lone decorative ★ separator stays legit. */
const STAR_GLYPH_CLAIM =
  /(?:[★☆⭐✪✩✭✮✯✰🌟]️?\s*){2,}|\d\s*[★☆⭐✪✩✭✮✯✰🌟]|[★☆⭐✪✩✭✮✯✰🌟]️?\s*(?:rated|rating|hotel|dining|service|experience|quality)\b/i;
/* "Leader in Malta / for <field> / in <Town>": market-position
   claim. Job titles (team/course/tour leader) strip first.
   QA f9db1f9 B.3: lowercase town ("leader in sliema") admitted
   because the place pattern demanded capitalisation — scraped
   casing is not evidence. Town matching is case-insensitive
   against the locality list (plus towns the geography list
   omits, kept local so geography behaviour is unchanged). */
const LEADER_CLAIM =
  /\bleaders?[- ](?:in|for|of)[- ](?:malta|gozo|the[- ](?:market|industry|field|sector|town|village|city|area|region|locality|country|island)|our[- ](?:market|industry|field|sector|town|village|city|area|region|locality|country|island)|town|village|city|dental|medical|health[- ]?care|property|real[- ]estate|hospitality|fitness|beauty|hair|skin|aesthetic|tourism)\b/i;
const LEADER_PLACE_CLAIM =
  /\b[Ll]eaders?[- ](?:in|for)[- ](?:[A-Z][a-zà-ÿ]+(?:[- ][A-Z][a-zà-ÿ]+)?)\b/;
const CLAIM_EXTRA_TOWNS = [
  "paola", "fgura", "santa lucija", "kalkara", "senglea", "isla",
  "cospicua", "bormla", "vittoriosa", "xgħajra", "xghajra", "mqabba",
  "qrendi", "zurrieq", "safi", "kirkop", "luqa", "gudja", "ghaxaq",
  "marsa", "pieta", "pietà", "floriana", "ibrag", "madliena",
  "bahar ic-caghaq", "gharghur", "mgarr", "manikata", "xemxija",
  "salina", "burmarrad", "wardija", "zebbug", "iklin", "xaghra",
  "nadur", "qala", "ghajnsielem", "gharb", "san lawrenz", "kercem",
  "sannat", "munxar", "fontana", "xewkija", "bormla", "birzebbugia",
];
function hasLeaderTownClaim(cleaned: string): boolean {
  const text = ` ${cleaned.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/'/g, "")
    .replace(/-/g, " ")} `;
  for (const town of [...MALTA_LOCALITIES, ...CLAIM_EXTRA_TOWNS]) {
    const bare = town.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/'/g, "").replace(/\./g, "");
    if (new RegExp(`\\bleaders?\\s+(?:in|for)\\s+${bare.replace(/ /g, "\\s+")}\\b`)
      .test(text)) return true;
  }
  return false;
}
/* Structural superlative (QA f9db1f9 B.3): "most popular gym",
   "Malta's favourite cafe" admitted. "Most + ranking adjective"
   and scoped favourite (place possessive / local / everyone's /
   favourite + business noun / favourite in <place>) are ranking
   claims in any casing. Legit stays legit: "most treatments
   take…", "most of our clients", "our favourite dishes" (menu
   favourites, no scope/business noun) never match. */
const MOST_SUPERLATIVE_CLAIM =
  /\bmost[- ](?:popular|favourite|favorite|trusted|loved|recommended|visited|booked|chosen|preferred|renowned|celebrated|acclaimed|successful|experienced|qualified|affordable|reliable|respected|established|awarded)\b/i;
const FAVOURITE_CLAIM = new RegExp([
  String.raw`\b(?:malta|gozo|the[- ]island|the[- ]town|the[- ]village|the[- ]city|the[- ]area|the[- ]region|everyone|customer|customers|client|clients|local|locals|island|town|village|city|area|region)'s[- ](?:favourite|favorite)\b`,
  String.raw`\b(?:local|locals|everyone's|customer|customers|client|clients)[- ](?:favourite|favorite)\b`,
  String.raw`\b(?:favourite|favorite)[- ](?:cafe|café|restaurant|clinic|salon|gym|hotel|spa|bar|bakery|shop|store|destination|spot|place|dentist|pharmacy|butcher|grocer|florist|barber|studio|retreat|resort)\b`,
  String.raw`\b(?:favourite|favorite)[- ](?:in|for)[- ](?:malta|gozo|the[- ](?:town|village|city|area|region|island))\b`,
].join("|"), "i");
/* Ranking shape (QA 8a72518 Slice B.3): lexicon-only claims
   admitted "Top salon", "Leaders in aesthetics", "Most
   famous/iconic/beloved/sought-after/highly rated",
   "Favourite practice/pizzeria/eatery/optician/studio" and
   "Greatest bakery", while bare leading+word false-blocked
   "Leading tours/classes". Admission is now structural:
   ranking adjective/noun + sector noun (within a short
   modifier window, stopping at a preposition/verb) OR
   ranking marker + location/market/field scope blocks;
   "most + adjective" blocks with a sector noun/scope or a
   fame/rating adjective; superlative -est + sector noun
   blocks; leader(s) in/for/of + field/place/market blocks.
   Legit shapes never match: leading tours/classes (activity
   noun, no sector/scope), leading edge / cured salmon /
   Premier League / team/course leader / 1st floor/visit
   (stripped below), favourite dishes, most treatments/clients
   (quantifier, preposition stops the window), famous dishes
   at a restaurant, freshest fish, latest clinic news.
   OLD PATH DISABLED: favourite/most/leader phrase lists with
   a narrow business-noun set + bare leading+any-word. */
/* Sector-noun union (QA 4e9ec08 Slice B): synonyms across the
   five demo sectors — gelateria/osteria/barbershop/coffee
   house/health club leaked because the noun set was a partial
   lexicon. The union below is only the head-noun shortcut;
   the structural unknown-head + scope / possessive rules in
   hasRankingClaimShape block a ranking shape whose head noun
   is in NO list, so a novel synonym cannot leak by absence.
   OLD PATH DISABLED: partial noun list as the only gate. */
const SECTOR_NOUNS = new Set((
  "salon hotel clinic practice pizzeria eatery optician studio bakery cafe café "
  + "restaurant spa gym bar dentist pharmacy butcher grocer florist barber retreat "
  + "resort shop store destination spot place provider specialist centre center "
  + "agency firm company brand business venue kitchen bistro trattoria guesthouse "
  + "hostel motel tavern diner boutique academy school college nursery garage "
  + "caterer jeweller jeweler optometrist physiotherapist therapist practitioner "
  + "consultant solicitor accountant architect realtor agent broker developer "
  + "builder contractor plumber electrician painter decorator cleaner laundry "
  + "tailor cobbler locksmith vet veterinarian surgeon physician doctor nurse "
  + "instructor trainer coach teacher tutor photographer videographer designer "
  + "stylist colourist colorist manicurist esthetician aesthetician dermatologist "
  + "orthodontist hygienist podiatrist chiropractor osteopath nutritionist "
  + "psychologist counsellor counselor authority name choice pick expert "
  + "professional establishment institution organisation organization chef haunt light force voice "
  // Clinics / dental / aesthetics synonyms.
  + "hospital surgery polyclinic infirmary dispensary laboratory "
  + "beautician hairdresser "
  // Hotels / experiences synonyms (multiword heads reduce to
  // their head noun: coffee house -> house, health club -> club).
  + "inn lodge chalet pension agriturismo farmhouse villa apartment suite "
  + "accommodation operator attraction museum gallery theatre theater cinema "
  // Restaurants / cafés synonyms.
  + "gelateria osteria coffeehouse teahouse patisserie brasserie canteen deli "
  + "delicatessen fishmonger chocolatier brewery winery vineyard distillery "
  + "pub house club parlour parlor roastery bakehouse cookhouse steakhouse "
  // Real-estate synonyms.
  + "brokerage lettings rentals estate property properties homes "
  // Salons / spas / fitness synonyms. Service/activity words
  // (yoga, massage, therapy…) are NOT heads: "leading yoga
  // classes" is activity copy, and "top massage in Malta" is
  // caught by the unknown-head + scope rule instead.
  + "barbershop hammam sauna "
  // Generic trade / service heads.
  + "showroom emporium outlet market hall arcade complex"
).split(" "));
const RANKING_ADJECTIVES = new Set((
  "top greatest finest premier famous iconic beloved renowned celebrated "
  + "acclaimed cherished adored favourite favorite leading ultimate sought superior exceptional outstanding "
  + "legendary unrivalled unrivaled unmatched"
).split(" "));
const FAME_ADJECTIVES = new Set((
  "popular favourite favorite trusted loved recommended visited booked chosen "
  + "preferred renowned celebrated acclaimed successful experienced qualified "
  + "affordable reliable respected established awarded famous iconic beloved "
  + "sought rated reviewed regarded cherished adored desired coveted legendary "
  + "talked"
).split(" "));
const CLAIM_SCOPE_WORDS = new Set((
  "malta gozo island islands market industry sector field area region country town "
  + "village city locality dental medical aesthetic aesthetics orthodontic "
  + "orthodontics hospitality fitness beauty hair skin tourism property "
  + "healthcare wellness catering fashion jewellery jewelry optical veterinary "
  + "legal financial insurance marketing digital wedding events interior "
  + "architecture construction automotive marine travel leisure entertainment "
  + "education childcare cleaning security logistics retail dining culinary "
  + "nightlife accommodation lettings rentals locals customers clients patients "
  + "guests diners residents visitors shoppers travellers travelers"
).split(" "));
const CLAIM_FIELD_ADJACENT = new Set((
  "dental medical aesthetic aesthetics orthodontic hospitality fitness beauty "
  + "hair skin tourism property healthcare wellness catering optical veterinary "
  + "legal financial wedding interior automotive childcare"
).split(" "));
const CLAIM_WINDOW_STOP = new Set((
  "in on at for with and or is are was were be been from by to of as into "
  + "over under near beside behind the a an our your their its this that "
  + "these those across among throughout around nearby close"
).split(" "));
const EST_EXEMPT = new Set((
  "latest earliest soonest honest modest forest interest request suggest "
  + "digest harvest manifest protest contest arrest invest priest"
).split(" "));
const LEADER_ROLE_WORDS = new Set((
  "charge reception training team group course class tour walk project shift "
  + "pack band choir orchestra waiting development department session workshop "
  + "lesson hike ride trip expedition"
).split(" "));
/* Activity / content heads are not a business being ranked:
   "leading guided tours", "favourite dishes/specials",
   "iconic views" stay legit even beside a place scope.
   A ranking shape over any OTHER head noun + scope blocks,
   known sector noun or not (QA 4e9ec08: gelateria class). */
const CLAIM_ACTIVITY_HEADS = new Set((
  "tour tours class classes workshop workshops walk walks session sessions "
  + "lesson lessons course courses hike hikes trip trips excursion excursions "
  + "tasting tastings talk talks event events dish dishes special specials "
  + "view views tip tips recipe recipes menu menus cocktail cocktails "
  + "wine wines floor deck shelf port harbour harbor pairing pairings "
  // QA 72fe152 B legit relief: ultimate frisbee is a sport
  // name, iconic landmarks are content heads, not ranking.
  // QA 9270369 B: iconic landmarks NEARBY / ultimate
  // frisbee LEAGUE still over-blocked — the activity head
  // anywhere in the noun phrase (not only its last token)
  // makes it content, and nearby stops the sector window.
  + "frisbee landmark landmarks league leagues sport sports "
  + "sight sights attraction attractions museum museums church churches"
).split(" "));
/* Island scope preps (loop27 A): "brightest smiles
   on the island" scopes the superlative exactly as
   "in Malta" — on/of + island/place is a market
   scope, never a location adjunct over an activity
   head (iconic views on the island stays content
   via the activity-head relief). OLD PATH DISABLED:
   in/for/across/among/throughout only, so brightest
   smiles on the island / brightest smiles island
   admitted Confirmed cited (QA a7d4c23 claim). */
const CLAIM_SCOPE_PREPS = new Set([
  "in", "for", "across", "among", "throughout",
  "on", "of",
]);
/* Strong ranking adjectives take a "for <service>" scope
   ("Top for implants in Malta"); fame adjectives take a
   legit known-for complement ("famous for pastizzi"). */
const CLAIM_STRONG_RANKING = new Set((
  "top leading greatest favourite favorite premier ultimate finest superior"
).split(" "));
/* A verb inside the would-be noun phrase ends it: "most
   treatments take thirty minutes in our clinic" and
   "favourite specials change every weekend in Valletta"
   are clauses, not ranking noun phrases. */
const CLAIM_VERB_STOP = new Set((
  "take takes change changes include includes offer offers serve serves "
  + "meet meets run runs lead leads welcome welcomes cook cooks make makes "
  + "book books open opens close closes start starts finish finishes "
  + "begin begins end ends last lasts happen happens come comes go goes"
).split(" "));
function isSectorNoun(token: string): boolean {
  if (SECTOR_NOUNS.has(token)) return true;
  if (token.endsWith("ies") && SECTOR_NOUNS.has(`${token.slice(0, -3)}y`)) return true;
  if (token.endsWith("es") && SECTOR_NOUNS.has(token.slice(0, -2))) return true;
  return token.endsWith("s") && SECTOR_NOUNS.has(token.slice(0, -1));
}
function claimTownTokens(): Set<string> {
  const towns = new Set<string>();
  for (const town of [...MALTA_LOCALITIES, ...CLAIM_EXTRA_TOWNS]) {
    const bare = town.toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/['.]/g, "");
    for (const part of bare.split(/\s+/)) if (part.length >= 3) towns.add(part);
    towns.add(bare.replace(/\s+/g, " "));
  }
  return towns;
}
let claimTownTokenCache: Set<string> | undefined;
function claimTownTokenSet(): Set<string> {
  // Lazy: MALTA_LOCALITIES is declared later in this module.
  claimTownTokenCache ??= claimTownTokens();
  return claimTownTokenCache;
}
function sectorWithinWindow(tokens: string[], from: number): boolean {
  /* Modifier distance (QA 4e9ec08): "Top small family-run
     bakery" puts the head 4 tokens out; the old 3-token
     window leaked it. Six modifier tokens, still stopping
     at a preposition/determiner so a later clause's sector
     noun ("famous for pastizzi at our bakery") never counts.
     OLD PATH DISABLED: 3-token window. */
  for (let j = from; j < Math.min(tokens.length, from + 6); j++) {
    const token = tokens[j]!;
    if (isSectorNoun(token)) return true;
    if (CLAIM_WINDOW_STOP.has(token)) return false;
  }
  return false;
}
function scopeAfterPrep(tokens: string[], prepIndex: number): boolean {
  let j = prepIndex + 1;
  while (tokens[j] === "the" || tokens[j] === "our" || tokens[j] === "a"
    || tokens[j] === "an" || tokens[j] === "all") j++;
  const token = tokens[j] ?? "";
  if (CLAIM_SCOPE_WORDS.has(token) || claimTownTokenSet().has(token)) return true;
  if (token === "maltese"
    && ["market", "islands", "island"].includes(tokens[j + 1] ?? "")) return true;
  if (isSectorNoun(token)) return true;
  return claimTownTokenSet().has(`${token} ${tokens[j + 1] ?? ""}`);
}
/* Unknown-head ranking shape: ranking adjective + noun phrase
   (1-5 modifier/head tokens, no preposition) + scope prep +
   place/field/market scope. The head noun needs no lexicon
   entry — "Top <novel synonym> in Sliema" blocks by shape.
   Activity/content heads (guided tours, dishes, views) and
   a verb before the scope ("favourite specials change every
   weekend in Valletta" — scope prep is not right after the
   noun phrase) never match. */
function unknownHeadScopeClaim(tokens: string[], from: number): boolean {
  for (let j = from; j < Math.min(tokens.length, from + 5); j++) {
    const token = tokens[j]!;
    /* Bare scope tail (loop27 A): headline shape
       drops the preposition — "brightest smiles
       island", "sunniest terrace Malta", "whitest
       smiles Gozo" — a place/market scope noun
       directly after the head noun scopes the
       superlative/ranking exactly as the prep form.
       Activity/content heads stay exempt. */
    if (j > from
      && (["island", "islands", "malta", "gozo",
        "town", "village", "city", "area", "region",
        "market", "country"].includes(token)
        || claimTownTokenSet().has(token))
      && !CLAIM_ACTIVITY_HEADS.has(tokens[j - 1]!)
      && !tokens.slice(from, j).some((t) =>
        CLAIM_ACTIVITY_HEADS.has(t)
        || CLAIM_VERB_STOP.has(t)))
      return true;
    if (CLAIM_SCOPE_PREPS.has(token)) {
      if (j === from) return false;
      const head = tokens[j - 1]!;
      if (CLAIM_ACTIVITY_HEADS.has(head)) return false;
      // Sport/landmark head anywhere in the NP: ultimate
      // frisbee league in Attard, iconic landmarks tour in
      // Valletta — content, not a ranked business. (A view
      // modifier, top for sea-view stays, is not exempt.)
      if (tokens.slice(from, j).some((t) =>
        ["frisbee", "landmark", "landmarks", "league",
          "leagues", "sport", "sports"].includes(t)))
        return false;
      return scopeAfterPrep(tokens, j);
    }
    if (CLAIM_WINDOW_STOP.has(token) || CLAIM_VERB_STOP.has(token)) return false;
  }
  return false;
}
/* Town/place possessive scope: "Sliema's top gelateria",
   "St Julian's favourite…" — any Malta locality possessive
   (not only Malta/Gozo) scopes the ranking adjective. A
   person's possessive ("Chef's favourite specials") is not
   a place and never matches. */
function possessivePlaceScope(tokens: string[], index: number): boolean {
  if (index <= 0) return false;
  const prev = tokens[index - 1]!;
  if (!prev.endsWith("'s")) return false;
  const base = prev.slice(0, -2);
  if (["malta", "gozo", "island", "town", "city", "village", "everyone",
    "local", "customer", "customers", "client", "clients",
    "market", "nation", "country", "region", "area",
    "industry", "sector", "field", "people", "locals",
    "patients", "guests", "residents", "visitors",
    "diners", "shoppers", "families"].includes(base)) return true;
  if (claimTownTokenSet().has(base)) return true;
  return index >= 2
    && claimTownTokenSet().has(`${tokens[index - 2]} ${base}`);
}
/* Leader role noun phrase: "leader of our walking group",
   "leader of the Saturday tour group" — the NP head (last
   token before a preposition/end, within 5) is a role head.
   "Leader of Malta dentists" heads on a sector noun and
   stays a market claim. */
function leaderRolePhrase(tokens: string[], from: number): boolean {
  let j = from;
  while (tokens[j] === "the" || tokens[j] === "our" || tokens[j] === "a"
    || tokens[j] === "an" || tokens[j] === "your") j++;
  if (LEADER_ROLE_WORDS.has(tokens[j] ?? "")) return true;
  let head = "";
  for (let k = j; k < Math.min(tokens.length, j + 5); k++) {
    const token = tokens[k]!;
    if (CLAIM_WINDOW_STOP.has(token)) break;
    head = token;
    if (LEADER_ROLE_WORDS.has(token)) return true;
    if (isSectorNoun(token)) return false;
  }
  return LEADER_ROLE_WORDS.has(head);
}
/* People heads: "leading patients/clients/guests through…"
   is a verb phrase (guiding people), not a market ranking
   (QA de6323e B false block). Only "leading" takes this
   relief; "favourite patients in Malta" still scopes. */
const CLAIM_PEOPLE_HEADS = new Set((
  "patients clients customers guests students visitors diners residents "
  + "members shoppers travellers travelers children kids families couples locals"
).split(" "));
export function hasRankingClaimShape(cleaned: string): boolean {
  // Hyphenated ranking phrases keep their hyphen semantics:
  // "go-to salon" claims, "go to our salon" does not. The head
  // may be a ranking noun itself (QA de6323e B: "go-to choice/
  // pick/name" leaked — choice was a sector noun the regex list
  // omitted), or the scope prep may follow directly ("go-to
  // for implants in Malta").
  // OLD PATH DISABLED: go-to + short business-noun list only.
  /* Ranking-idiom class (QA ee2c703 B: 17/30 leaked): the
     idiom itself is the market ranking, whatever sector noun
     or scope follows, in hyphen/bare separator variants.
     go-to-choice / go to choice / bare go-to for|in, class
     of its own, peerless, head-and-shoulders above, obvious/
     preferred choice, the name everyone trusts, first port
     of call, gold standard, a cut above. Legit titles
     (lead/head instructor etc.) strip in LEGIT_CLAIM_PHRASES.
     OLD PATH DISABLED: go-to + space + short noun list only,
     so hyphen-joined and bare idioms admitted. */
  if (/\b(?:go-to|must-visit|bucket-list)[- ]+(?:\w+[- ]+){0,3}?(?:choice|pick|name|authority|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|destination|spot|place|bar|shop|store|resort|retreat|gelateria|osteria|barber|barbershop|coffeehouse|house|club|pizzeria|eatery|bistro|agency|practice|venue|boutique|guesthouse|hostel|inn|lodge|pub|deli|parlour|parlor|dentist|pharmacy|optician|brokerage)\b/i
    .test(cleaned)) return true;
  // Bare (unhyphenated) go-to idiom: ranking noun directly
  // follows ("go to choice for implants"); the verb phrase
  // "go to our salon" has a determiner and never matches.
  if (/\bgo\s+to\s+(?:choice|pick|name|destination|spot)\b/i
    .test(cleaned)) return true;
  /* Separator-normalised bare forms (QA 9f40ddd B: separator
     variants leaked 34/42): after separator normalisation
     go_to_choice / go/to/salon / must.visit.restaurant all
     arrive as space forms. The idiom head directly governs a
     ranking/sector noun with NO determiner/possessive, which
     is headline ranking shape; the verb phrase "go to our
     salon / go to the clinic for your appointment" carries a
     determiner and never matches. OLD PATH DISABLED: literal
     hyphen required, so every other separator admitted. */
  if (/\bgo\s+to\s+(?!(?:our|your|the|a|an|this|that|my|his|her|their|its)\b)(?:\w+\s+){0,2}?(?:choice|pick|name|authority|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|destination|spot|place|bar|shop|store|resort|retreat|gelateria|osteria|barber|barbershop|coffeehouse|house|club|pizzeria|eatery|bistro|agency|practice|venue|boutique|guesthouse|hostel|inn|lodge|pub|deli|parlour|parlor|dentist|pharmacy|optician|brokerage)\b/i
    .test(cleaned)) return true;
  if (/\b(?:must\s+visit|bucket\s+list)\s+(?:\w+\s+){0,2}?(?:choice|pick|name|authority|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|destination|spot|place|bar|shop|store|resort|retreat|gelateria|osteria|barber|barbershop|coffeehouse|house|club|pizzeria|eatery|bistro|agency|practice|venue|boutique|guesthouse|hostel|inn|lodge|pub|deli|parlour|parlor|dentist|pharmacy|optician|brokerage)\b/i
    .test(cleaned)) return true;
  if (/\b(?:go-to|must-visit|bucket-list|must\s+visit|bucket\s+list)(?:\s+(?:for|in|when|whenever)\b|\s*$|\s*[.!])/i
    .test(cleaned)) return true;
  /* Ranking-synonym shapes (QA 9f40ddd B fresh synonyms):
     first-call / of-choice / household name / trusted /
     benchmark / cream of / byword for are the same market-
     ranking shape as go-to/first-port, in any separator
     form ([- ] after normalisation). Each needs its ranking
     context -- sector/ranking head, scope, or fame idiom --
     so legit copy never matches: first call bell, wine of
     choice, household cleaning, trusted recipes, benchmark
     tasting menu, cream teas / cream of mushroom soup.
     OLD PATH DISABLED: synonym absent from every pattern. */
  if (/\bfirst[- ]call(?:[- ](?:for|in|when|whenever|of[- ]choice)\b|[- ](?:choice|pick|name|destination|spot|place|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|agency|practice|venue|boutique|dentist|pharmacy|optician|brokerage|gelateria|osteria|barber|barbershop|bistro|eatery|pizzeria|guesthouse|hostel|resort|retreat)\b)/i
    .test(cleaned)) return true;
  if (/\b(?:your|the|our|malta's|gozo's|locals'|everyone's)[- ]first[- ]call(?:[- ](?:for|in|when|whenever)\b|\s*$)/i
    .test(cleaned)) return true;
  if (/\b(?:choice|pick|name|authority|destination|spot|place|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|agency|practice|venue|boutique|dentist|pharmacy|optician|brokerage|gelateria|osteria|barber|barbershop|bistro|eatery|pizzeria|guesthouse|hostel|resort|retreat|provider|specialist|centre|center|firm|company|brand|business)[- ]of[- ]choice\b/i
    .test(cleaned)) return true;
  if (/\bof[- ]choice[- ](?:salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|agency|practice|destination|spot|place|venue|boutique|dentist|pharmacy|optician|brokerage|gelateria|osteria|barber|barbershop|bistro|eatery|pizzeria|guesthouse|hostel|resort|retreat)\b/i
    .test(cleaned)) return true;
  if (/\bof[- ]choice[- ]in[- ](?:malta|gozo|the[- ](?:town|village|city|area|region|island|market))\b/i
    .test(cleaned)) return true;
  if (/\bhousehold[- ](?:name|favourite|favorite|choice|pick)\b/i
    .test(cleaned)) return true;
  if (/\btrusted[- ](?:name|choice|pick|destination|spot|place|authority|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|agency|practice|venue|boutique|dentist|pharmacy|optician|brokerage|gelateria|osteria|barber|barbershop|bistro|eatery|pizzeria|guesthouse|hostel|resort|retreat|provider|specialist|centre|center)\b/i
    .test(cleaned)) return true;
  if (/\btrusted[- ]by[- ](?:locals|malta|gozo|everyone|everybody|customers|clients|patients|guests|thousands|families|residents|visitors|diners|shoppers)\b/i
    .test(cleaned)) return true;
  if (/\b(?:malta|gozo|locals|everyone|customers|clients|patients|guests)(?:'s|')?[- ]trusted\b/i
    .test(cleaned)) return true;
  if (/\btrusted[- ](?:in|for)[- ](?:malta|gozo)\b/i
    .test(cleaned)) return true;
  if (/\bbenchmark[- ](?:name|choice|pick|destination|spot|place|authority|salon|hotel|clinic|cafe|café|restaurant|spa|gym|bakery|studio|agency|practice|venue|boutique|dentist|pharmacy|optician|brokerage|gelateria|osteria|barber|barbershop|bistro|eatery|pizzeria|guesthouse|hostel|resort|retreat|provider|specialist|centre|center)\b/i
    .test(cleaned)) return true;
  if (/\bbenchmark[- ](?:for|in|of)[- ](?:malta|gozo|the|dental|medical|hospitality|fitness|beauty|hair|skin|property|healthcare|wellness|tourism|aesthetics|orthodontics|quality|excellence|service|care|standards?|lettings|rentals)\b/i
    .test(cleaned)) return true;
  if (/\b(?:sets?|setting|raised?|raising)[- ](?:the[- ])?benchmark\b/i
    .test(cleaned)) return true;
  if (/\b(?:the|a|our|malta's|gozo's)[- ]benchmark\b(?![- ](?:tasting|menu|wine|wines|dish|dishes|rate|rates|price|prices|test|tests|score|scores)\b)/i
    .test(cleaned)) return true;
  if (/\bcream[- ]of[- ]the[- ]crop\b/i.test(cleaned)) return true;
  if (/\bcream[- ]of[- ](?:malta|gozo|the[- ](?:island|town|city|village|area|region|market|industry|sector))\b/i
    .test(cleaned)) return true;
  if (/\bcream[- ]of[- ](?:\w+[- ])?(?:clinics|hotels|salons|restaurants|cafes|cafés|spas|gyms|bakeries|studios|agencies|practices|destinations|spots|places|dentists|pharmacies|opticians|brokerages|gelaterias|osterias|barbers|barbershops|bistros|eateries|pizzerias|guesthouses|hostels|resorts|retreats|boutiques|venues|providers|specialists|centres|centers|bars|shops|stores|clubs|houses)\b/i
    .test(cleaned)) return true;
  if (/\bbyword[- ](?:for|in)\b/i.test(cleaned)) return true;
  if (/\b(?:in[- ])?a[- ]class[- ](?:of[- ](?:its|their|his|her)[- ]own|by[- ](?:itself|themselves|himself|herself)|apart)\b|\bclass[- ]of[- ](?:its|their|his|her)[- ]own\b/i
    .test(cleaned)) return true;
  if (/\b(?:peerless(?:ly)?|unmatched|unrivalled|unrivaled|unequalled|unequaled|incomparable|without[- ](?:equal|peer|rival)|no[- ](?:equal|peer|rival)\b)/i
    .test(cleaned)) return true;
  if (/\bhead[- ]and[- ]shoulders\b(?:[- ]above)?/i.test(cleaned)) return true;
  if (/\b(?:obvious|preferred|natural|default|clear|first)[- ](?:choice|pick|destination|name|option)\b/i
    .test(cleaned)) return true;
  if (/\b(?:the[- ])?name[- ](?:everyone|everybody|malta|gozo|locals|clients|customers|patients|guests|you)[- ](?:trusts?|knows?|relies[- ]on)\b|\bname[- ]you[- ]can[- ]trust\b/i
    .test(cleaned)) return true;
  if (/\bfirst[- ]port(?:[- ]of[- ]call)?\b/i.test(cleaned)) return true;
  if (/\bgold[- ]standard\b/i.test(cleaned)) return true;
  if (/\b(?:a[- ])?cut[- ]above\b/i.test(cleaned)) return true;
  /* Forefront idiom (QA de6323e B leak): "at/in the forefront
     of <field>", "forefront clinic" is a market-position claim
     by shape. Physical forefront (queue/stage/building/room)
     is a location, not a ranking. */
  if (/\bforefront[- ](?:clinic|hotel|salon|restaurant|cafe|café|spa|gym|bakery|studio|agency|practice|destination|name|choice)\b/i
    .test(cleaned)) return true;
  if (/\b(?:at|in|on)[- ](?:the[- ])?forefront\b(?![- ]of[- ](?:the[- ])?(?:queue|stage|building|room|hall|garden|terrace|house|property|group|line)\b)/i
    .test(cleaned)) return true;
  if (/^\s*(?:the[- ])?forefront[- ]of\b/i.test(cleaned)) return true;
  /* Second-to-none idiom family (QA de6323e B leak): the
     comparison itself is the ranking, no sector noun needed. */
  if (/\bsecond[- ]to[- ](?:none|no[- ]one)\b|\b(?:none|no[- ]one|nothing)[- ]better\b|\bbeyond[- ]compare\b|\bin[- ]a[- ]league[- ]of[- ](?:its|their|his|her)[- ]own\b|\bnothing[- ]compares\b/i
    .test(cleaned)) return true;
  if (/\b(?:highly|well|top|best|highest)[- ](?:rated|reviewed|regarded|recommended)\b/i
    .test(cleaned)) return true;
  /* Ranking-synonym shapes (QA 75a6f1d B: synonym 67/74,
     barber/top-of-list/unbeatable/unparalleled/talk-of-town/
     name-on-lips leaked). Same market-ranking shape, any
     separator: top/head of the list|pile|heap, topping/tops
     the list|charts, list/chart-topper; unbeatable /
     unparalleled / unsurpassed comparison adjectives (bare,
     like peerless); talk/toast of the town|<place>,
     everyone's talking about, name on everyone's lips /
     on the lips of <people>. Legit never matches: top of
     the stairs/hill (no list noun), talk of the harbour
     tour (no town/place scope), lip balm/care (no lips-of
     fame shape). OLD PATH DISABLED: idiom absent from
     every pattern, barber absent from synonym head lists. */
  if (/\b(?:top|head)[- ]of[- ](?:the[- ])?(?:list|pile|heap|charts?|rankings?|table)\b/i
    .test(cleaned)) return true;
  if (/\b(?:topping|tops|topped|heading|heads|headed)[- ](?:the[- ])?(?:list|charts?|rankings?|table)\b/i
    .test(cleaned)) return true;
  if (/\b(?:list|chart)[- ]topper\b|\btop[- ]of[- ]list\b/i
    .test(cleaned)) return true;
  if (/\b(?:unbeatable|unparalleled|unparallelled|unsurpassed|unmatchable|unrivalled|unrivaled)\b/i
    .test(cleaned)) return true;
  if (/\b(?:talk|toast)[- ]of[- ](?:the[- ])?(?:town|city|village|island|malta|gozo|area|region)\b/i
    .test(cleaned)) return true;
  if (/\b(?:everyone|everybody|malta|gozo|locals)(?:'s)?[- ](?:is[- ]|are[- ])?talking[- ]about\b/i
    .test(cleaned)) return true;
  if (/\bname[- ]on[- ](?:everyone's|everybody's|the|locals'|malta's|gozo's)[- ]lips\b/i
    .test(cleaned)) return true;
  if (/\bon[- ](?:everyone's|everybody's)[- ]lips\b|\bon[- ]the[- ]lips[- ]of[- ](?:locals|everyone|everybody|malta|gozo|the[- ](?:town|island|city|village))\b/i
    .test(cleaned)) return true;
  if (/\b(?:much|well)[- ]talked[- ]about\b/i.test(cleaned)) return true;
  /* Comparative market claims (QA 72fe152 B leaks: better
     than any other clinic, no other hotel comes close).
     The comparison against the market IS the ranking:
     comparative + than any/every/all other, no other
     <noun> comes close/compares, nothing else comes
     close, better than the rest, ahead of every other,
     other <noun> cannot compete, leaves others behind.
     Legit comparatives never match: better sleep, closer
     to the beach than the harbour (no other-market
     object), larger than our standard room.
     OLD PATH DISABLED: superlative/idiom shapes only,
     comparative-vs-market admitted. */
  if (/\b(?:better|finer|greater|stronger|faster|friendlier|cheaper|smarter|kinder|warmer|more\s+\w+)\s+than\s+(?:any|every|all|the)\s+other\b/i
    .test(cleaned)) return true;
  if (/\b(?:superior|preferable)\s+to\s+(?:any|every|all|the)\s+other\b/i
    .test(cleaned)) return true;
  if (/\bno\s+other\s+(?:\w+\s+){0,2}?(?:comes\s+close|compares|can\s+compare|matches|rivals|beats|is\s+better)\b/i
    .test(cleaned)) return true;
  if (/\b(?:nothing|nobody|none|no\s+one|not\s+one)(?:\s+else)?\s+(?:comes\s+close|compares|can\s+compare)\b/i
    .test(cleaned)) return true;
  if (/\bno\s+(?:rival|competitor|competition)\s+(?:comes\s+close|compares|can\s+compare|matches)\b/i
    .test(cleaned)) return true;
  if (/\b(?:better|finer|greater|ahead\s+of|above)\s+(?:than\s+)?the\s+(?:rest|pack|competition|field)\b/i
    .test(cleaned)) return true;
  if (/\bahead\s+of\s+(?:every|all|any)\s+other\b/i.test(cleaned)) return true;
  if (/\bother\s+(?:\w+\s+){0,2}?(?:cannot|can\s+not|can't|cant)\s+(?:compete|keep\s+up|match|compare)\b/i
    .test(cleaned)) return true;
  if (/\bleaves?\s+(?:the\s+)?(?:others|other\s+\w+|competition|rivals)\s+behind\b/i
    .test(cleaned)) return true;
  if (/\b(?:unmatched|unrivalled|unrivaled|unsurpassed)\s+by\s+(?:any|every|all)\s+other\b/i
    .test(cleaned)) return true;
  /* Comparative families (QA 9270369 B claims blocked
     22/39, comparative families leak): comparative
     morphology against a market object, unlike/no-one-
     else/only shapes, out-verb and above/ahead-of-market
     shapes, no-comparison idioms. The market object is
     required — legit comparatives against a non-market
     object (better sleep, closer to the beach than the
     harbour, larger than our standard room, faster wifi
     than before) never match. OLD PATH DISABLED:
     better/finer + than any other spellings only. */
  if (/\b\w+(?:er|ier)\s+than\s+(?:any|every|all|the)\s+other\b/i
    .test(cleaned)) return true;
  if (/\b(?:more|most|better|finer|greater|higher|lower|cheaper|faster|stronger|friendlier|warmer|kinder|smarter|\w+(?:er|ier))\s+than\s+(?:the\s+rest|the\s+competition|the\s+pack|the\s+field|our\s+rivals|the\s+rivals|anyone\s+else|everyone\s+else|anybody\s+else|everybody\s+else|any\s+other|every\s+other|all\s+others?|the\s+others)\b/i
    .test(cleaned)) return true;
  if (/\bmore\s+\w+\s+than\s+(?:the\s+rest|the\s+competition|anyone\s+else|everyone\s+else|all\s+others?|the\s+others)\b/i
    .test(cleaned)) return true;
  if (/\bunlike\s+(?:any\s+other|every\s+other|other|the\s+rest|anywhere\s+else)\b/i
    .test(cleaned)) return true;
  if (/\b(?:no\s+one|nobody|no\s+other\s+\w+|not\s+one\s+other)\s+else\s+(?:offers?|does|has|provides?|gives?|matches|comes\s+close)\b/i
    .test(cleaned)) return true;
  if (/\bno\s+other\s+(?:\w+\s+){0,2}?(?:offers?|provides?|has|gives?|can\s+offer|will\s+offer)\b/i
    .test(cleaned)) return true;
  if (/\bthe\s+only\s+(?:\w+\s+){0,3}?(?:in\s+(?:malta|gozo|the\s+(?:town|village|city|area|region|island))|that\s+(?:offers?|has|provides?))\b/i
    .test(cleaned)) return true;
  if (/\b(?:first\s+and\s+only|one\s+and\s+only|only\s+place\s+in\s+(?:malta|gozo|town))\b/i
    .test(cleaned)) return true;
  if (/\b(?:outshines?|outperforms?|outclasses?|outdoes|surpasses|beats?|tops?|exceeds?)\s+(?:every\s+other|any\s+other|all\s+other|all\s+others|the\s+rest|the\s+competition|our\s+rivals|the\s+rivals|other\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:above|ahead\s+of)\s+(?:every\s+other|any\s+other|all\s+other|all\s+others|the\s+rest|the\s+competition|the\s+pack|the\s+field|our\s+rivals)\b/i
    .test(cleaned)) return true;
  if (/\b(?:stands?\s+(?:above|out\s+from)|head\s+above|a\s+league\s+above|leagues?\s+ahead|streets\s+ahead|miles\s+ahead)\b/i
    .test(cleaned)) return true;
  if (/\b(?:leading|front\s+of|head\s+of|top\s+of)\s+the\s+pack\b/i
    .test(cleaned)) return true;
  if (/\b(?:there'?s\s+|simply\s+|just\s+)?no\s+comparison\b|\bwithout\s+comparison\b|\blike\s+nowhere\s+else\b|\bnowhere\s+else\s+(?:in|offers?|has)\b/i
    .test(cleaned)) return true;
  if (/\b(?:the\s+rest|the\s+competition|others|our\s+rivals|the\s+rivals)\s+(?:can'?t|cannot|can\s+not|couldn'?t)\s+(?:match|compete|keep\s+up|compare|beat)\b/i
    .test(cleaned)) return true;
  if (/\bpreferred\s+over\s+(?:other|any\s+other|the\s+rest)\b|\bchosen\s+over\s+(?:other|any\s+other)\b|\bprefer\s+us\s+over\b/i
    .test(cleaned)) return true;
  if (/\bwhy\s+settle\s+for\s+(?:less|second\s+best)\b|\bdon'?t\s+settle\s+for\s+(?:less|second\s+best)\b|\bsecond\s+best\s+(?:in|for|clinic|hotel|salon|restaurant|spa|gym|choice)\b/i
    .test(cleaned)) return true;
  if (/\bsets?\s+us\s+apart\s+from\s+(?:other|the\s+rest|the\s+competition)\b|\bwhat\s+sets\s+us\s+apart\b/i
    .test(cleaned)) return true;
  if (/\brated\s+(?:above|higher\s+than)\s+(?:all\s+others?|every\s+other|any\s+other|the\s+rest)\b/i
    .test(cleaned)) return true;
  /* Comparative idiom + singular market (QA 5c718e5 B
     claims blocked 22/45): comparative against everyone/
     anybody/other <sector plural>, preferred/chosen/
     loved/trusted by <people>, people's/market's/nation's
     choice/favourite, pioneer/first-of-its-kind/only-one/
     unique-in-scope, best-kept-secret/hidden-gem/place-
     to-be, synonymous/standard-bearer/sets-the-standard/
     raising-the-bar, front-runner/leading-the-field,
     flagship <sector>, superior <abstract quality>,
     legendary status. The market object/scope is
     required -- legit comparatives (better sleep, larger
     than our standard room, unique flavours, superior
     rooms, legendary breakfast) never match.
     OLD PATH DISABLED: than-any-other / the-rest shapes
     only, singular market possessive absent. */
  if (/\b\w+(?:er|ier)\s+than\s+(?:everyone|everybody|anyone|anybody|all|others|the\s+others|other\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\bmore\s+\w+\s+than\s+(?:everyone|everybody|anyone|anybody|others|the\s+others|other\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:superior|preferable|preferred|chosen)\s+(?:to|over)\s+(?:others|the\s+others|other\s+\w+|everyone|anyone)\b/i
    .test(cleaned)) return true;
  if (/\b(?:preferred|chosen|loved|trusted|recommended|favoured|favored)\s+by\s+(?:locals|everyone|everybody|customers|clients|patients|guests|families|residents|visitors|diners|shoppers|thousands|malta|gozo|the\s+(?:town|village|city|island|market))\b/i
    .test(cleaned)) return true;
  if (/\b(?:people's|market's|nation's|country's|island's|town's|village's|city's|region's|area's|industry's|sector's|locals'|everyone's|customer's|customers'|client's|clients')\s+(?:choice|favourite|favorite|best|top|leading|finest|premier|number\s+one|no\.?\s*1)\b/i
    .test(cleaned)) return true;
  if (/\b(?:the\s+)?market\s+(?:favourite|favorite|choice|leader|leading|best|top)\b/i
    .test(cleaned)) return true;
  if (/\bpioneers?\s+(?:in|of|for)\s+(?:malta|gozo|the\s+(?:town|village|city|island|market|industry|field|sector)|dental|medical|aesthetic|hospitality|fitness|beauty|hair|skin|tourism|property|healthcare|wellness)\b/i
    .test(cleaned)) return true;
  if (/\bfirst\s+of\s+its\s+kind\b|\bonly\s+one\s+in\s+(?:malta|gozo|the\s+(?:town|village|city|area|region|island)|town)\b|\bunique\s+(?:in|to)\s+(?:malta|gozo|the\s+(?:town|village|city|area|region|island|market))\b/i
    .test(cleaned)) return true;
  if (/\bbest[-\s]kept\s+secret\b|\bhidden\s+gem\b|\b(?:the\s+)?place\s+to\s+be(?:\s+seen)?\b/i
    .test(cleaned)) return true;
  if (/\bsynonymous\s+with\b|\bstandard\s+bearer\b|\b(?:sets?|setting|raised?|raising|raises?)\s+(?:the\s+)?(?:standard|bar|benchmark)\b|\bbar\s+none\b|\bclass\s+apart\b|\bout\s+in\s+front\b|\bfront[-\s]?runner\b/i
    .test(cleaned)) return true;
  if (/\b(?:leading|top|head)\s+of\s+the\s+(?:field|market|industry|sector)\b|\bleading\s+the\s+(?:field|market|industry|sector)\b|\bpick\s+of\s+the\s+bunch\b|\bjewel\s+in\s+the\s+crown\b|\bcrown\s+jewel\b/i
    .test(cleaned)) return true;
  if (/\bflagship\s+(?:clinic|hotel|salon|restaurant|cafe|café|spa|gym|bakery|studio|agency|practice|destination|store|shop|resort|retreat|venue|boutique|dentist|pharmacy|optician|brokerage|barber|barbershop|bistro|eatery|pizzeria|gelateria|osteria|guesthouse|hostel|inn|lodge|pub|deli|parlour|parlor)\b/i
    .test(cleaned)) return true;
  if (/\bsuperior\s+(?:quality|service|care|experience|results|standards?|value|craftsmanship|hospitality)\b|\blegendary\s+(?:status|name|reputation|service|quality)\b/i
    .test(cleaned)) return true;
  /* Singular-market + review-superlative families
     (QA 03b9af0 B claims block 48/58: only/sole/
     exclusive/cheaper-than-any/highest reviews/
     superior leaks, legit 39/41 preserved): a singular
     market position (only/sole/exclusive governing a
     sector/provider/distributor head or a place scope),
     a comparative against any/every/all market object,
     a review/rating superlative, and superior over an
     abstract quality or against a market object block
     by shape. Legit never matches: our only location,
     only open on Sundays, sole trader/proprietor,
     exclusive menu/offer/hire/use, superior rooms/
     suites (room category), cheaper than eating out,
     larger than any other suite (internal head).
     OLD PATH DISABLED: the-only-in-place and
     than-any-other spellings only. */
  if (/\b(?:malta|gozo|the\s+(?:town|village|city|island|area|region)|town|village|city|island)(?:'s|s')\s+(?:only|sole|exclusive)\b/i
    .test(cleaned)) return true;
  if (/\bonly\s+(?:one\s+)?of\s+its\s+kind\b|\bthe\s+only\s+one\b|\bonly\s+(?:place|clinic|hotel|salon|restaurant|cafe|café|spa|gym|bakery|studio|agency|practice|provider|specialist|centre|center|destination|venue|boutique|resort|retreat|dentist|pharmacy|optician|brokerage|barber|barbershop|bistro|eatery|pizzeria|gelateria|osteria|guesthouse|hostel|inn|lodge|pub|deli|parlour|parlor|shop|store)\s+(?:in|on|across|throughout|for)\b/i
    .test(cleaned)) return true;
  if (/\b(?:the\s+)?only\s+(?:\w+\s+){1,3}?(?:in\s+(?:malta|gozo|town|the\s+(?:town|village|city|area|region|island))|on\s+the\s+island|across\s+(?:malta|gozo|the\s+island)|throughout\s+(?:malta|gozo))\b/i
    .test(cleaned)) return true;
  if (/\bsole\s+(?:provider|distributor|partner|agent|stockist|operator|supplier|retailer|importer|representative|clinic|hotel|salon|restaurant|cafe|café|spa|gym|bakery|studio|agency|practice|specialist|centre|center|destination|venue|boutique|resort|dentist|pharmacy|optician|brokerage|barber|shop|store)\b|\bthe\s+sole\s+\w+(?:\s+\w+)?\s+(?:in|on|across|throughout|for)\b/i
    .test(cleaned)) return true;
  if (/\bexclusive\s+(?:to|in)\s+(?:malta|gozo|the\s+(?:town|village|city|island|area|region)|town|us|our\s+\w+)\b|\bexclusively\s+(?:available|offered|found|here|at|in)\b|\bexclusive\s+(?:home\s+of|partner|distributor|stockist|agent|provider|supplier|retailer|rights|access\s+to)\b|\bthe\s+exclusive\s+(?:home|destination|venue|clinic|hotel|salon|restaurant|spa|gym|studio|agency|practice|provider|specialist|centre|center|boutique|resort|retreat)\b/i
    .test(cleaned)) return true;
  if (/\b\w+(?:er|ier)\s+than\s+(?:any|every|all)\s+(?:other\s+)?(?!(?:room|rooms|suite|suites|table|tables|dish|dishes|item|items|menu|menus|floor|floors|option|options)\b)\w+/i
    .test(cleaned)) return true;
  if (/\bmore\s+\w+\s+than\s+(?:any|every|all)\s+(?:other\s+)?(?!(?:room|rooms|suite|suites|table|tables|dish|dishes|item|items|menu|menus|floor|floors)\b)\w+/i
    .test(cleaned)) return true;
  if (/\b(?:cheaper|lower|better|faster|more\s+\w+)\s+than\s+(?:anyone|anybody|everyone|everybody|anywhere)\b|\blowest\s+(?:prices?|rates?)\s+(?:anywhere|in\s+(?:malta|gozo|town|the\s+\w+))\b|\bcheapest\s+(?:in|across|throughout)\s+(?:malta|gozo|town|the\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:highest|best|top|most|greatest|finest)\s+(?:rated\s+)?(?:reviews?|ratings?|review\s+score|rating\s+score|stars?)\b|\b(?:highest|best|top)[- ]rated\s+(?:reviews?|in\s+(?:malta|gozo|town|the\s+\w+))\b|\bmost\s+(?:five|5)[- ]star\s+reviews?\b|\bmore\s+(?:five|5)[- ]star\s+reviews?\s+than\b|\bmore\s+reviews?\s+than\s+(?:any|every|all|the\s+rest|other)\b|\breviews?\s+(?:higher|better)\s+than\s+(?:any|every|all|other)\b/i
    .test(cleaned)) return true;
  if (/\bsuperior\s+(?:treatment|treatments|outcomes?|technology|expertise|skills?|knowledge|attention|detail|finish|workmanship|design|comfort|luxury|privacy|location|views?|amenities|facilities|equipment|ingredients|materials|craft|artistry|precision|accuracy|safety|hygiene|cleanliness|ambience|atmosphere|setting|surroundings)\b/i
    .test(cleaned)) return true;
  if (/\bsuperior\s+(?:to|than)\s+(?:any|every|all|anyone|anybody|everyone|the\s+rest|the\s+competition|others?|other\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:beats?|tops?|outdoes|outshines?|outperforms?|surpasses|exceeds?)\s+(?:all|everyone|everybody|anyone|others|the\s+others)\b|\bahead\s+of\s+(?:everyone|everybody|all|the\s+field|the\s+market)\b|\babove\s+all\s+others?\b/i
    .test(cleaned)) return true;
  /* Competitor-tail comparative (loop28 A, realistic
     copy): more spacious/bigger than competitors is
     the QA escape; the family is any comparison
     against a competitor/rival/competition object,
     whatever morphology carries it — bare adjective
     + than competitors (spacious than competitors),
     superlative + than competitors (largest rooms
     than competitors), as/as and twice-as shapes,
     compared to/with rivals, out-verbs governing a
     bare competitor object (outshines competitors,
     beats competitors on space), competitor cannot
     match/compete, no competitor comes close in any
     order. Owner-approve labelled marketing claim,
     never Confirmed/Hunter fact, all sectors. Legit
     measurement/descriptive copy never matches:
     spacious rooms, bigger suites with sea views,
     rooms are 40 square metres, larger than our
     standard room — no competitor object.
     OLD PATH DISABLED: comparative morphology +
     than-any-other/the-rest tails and out-verbs +
     other/rest objects only, so competitor-object
     comparisons admitted Confirmed cited
     (QA 9eebc38 Slice A comparative). */
  /* Competing/rival modifier object + out-verb
     (loop29 A, realistic copy): "shorter waiting
     times than competing practices" and "suites
     outsize competitor suites" are the QA escapes;
     the competitor object class is competitors/
     competition/rivals AND competing/rival + sector
     noun (competing practices/clinics/hotels, rival
     salons), and the out-verb class is any out-
     prefixed superiority verb governing that object
     (outsize/outweigh/outpace/outmatch/outgrow/
     outlast/outnumber/outsell/dwarf/trump/
     overshadow/undercut), not a closed list. Legit
     never matches: waiting times are 10 minutes,
     suites sleep six, larger than our standard
     room, outside seating, outstanding service —
     no competitor object, no out-verb governing it.
     OLD PATH DISABLED: bare competitor noun object
     + closed out-verb list only, so competing-
     practices and outsize admitted Confirmed cited
     (QA de2c860 Slice A comparative). */
  if (/\bthan\s+(?:the\s+|our\s+|any\s+|every\s+|all\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:as|twice\s+as|double\s+the|half\s+the)\s+(?:\w+\s+){0,2}?as\s+(?:the\s+|our\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:compared\s+(?:to|with)|in\s+comparison\s+(?:to|with)|versus|vs\.?)\s+(?:the\s+|our\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:outshines?|outperforms?|outclasses?|outdoes|surpasses|beats?|tops?|exceeds?|outranks?|outstrips?|eclipses?|outsizes?|outweighs?|outpaces?|outmatch(?:es)?|outgrows?|outlasts?|outnumbers?|outsells?|outscores?|dwarfs?|trumps?|overshadows?|undercuts?)\s+(?:the\s+|our\s+|all\s+|every\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\bout(?!(?:side|doors?|standing|reach|look|come|put|fits?|fitted|line|lined|set|lets?|skirts?|wards?|right|break|burst|dated?|going|law|lay|liers?|live|lived|lives|lying|rage|rageous|spoken|takes?)\b)[a-z]{3,}(?:s|es)?\s+(?:the\s+|our\s+|all\s+|every\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b/i
    .test(cleaned)) return true;
  if (/\b(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\s+(?:can'?t|cannot|can\s+not|couldn'?t|don'?t|do\s+not)\s+(?:match|compete|keep\s+up|compare|beat|offer)\b/i
    .test(cleaned)) return true;
  if (/\bno\s+(?:competitor|rival|competition|competing\s+\w+)\s+(?:comes\s+close|compares|can\s+compare|matches|rivals|beats|offers?|has)\b/i
    .test(cleaned)) return true;
  if (/\b(?:better|bigger|larger|more\s+\w+|superior|ahead|above)\s+(?:than\s+|to\s+|of\s+)?(?:the\s+|our\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b/i
    .test(cleaned)) return true;
  const tokens = cleaned.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/-/g, " ")
    .replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter(Boolean)
    .map((token) => token.replace(/^'+|'+$/g, ""));
  /* Comparative claim, any tail (loop26 A, structural):
     an -er/-ier comparative (whiter, tastier, smoother,
     cosier, gentler, crispier, fresher, cleaner…) or
     more/less + adjective, with an optional intervening
     noun (whiter smiles than…, bigger suites than…,
     more spacious rooms than…), governing a than-tail
     is an owner-approve labelled marketing claim,
     never a Confirmed/Hunter fact, in every sector —
     rival/neighbouring/theirs/next-door/market tails
     and bare definite tails alike. Legit comparatives
     never match: measurement/time tails (larger than
     40 square metres, open later than 9pm, taller than
     two metres), self/standard reference (faster wifi
     than before, larger than our standard room, more
     space than studio, larger than any other suite),
     distance (closer than the harbour), activity
     gerund (cheaper than eating out), expected/usual
     tails. OLD PATH DISABLED: than-any-other/the-rest/
     everyone tails only, so every comparative against
     a rival/neighbouring/theirs/definite tail admitted
     Confirmed cited (QA 01e220e claims 7/7). */
  {
    const COMPARATIVE_EXEMPT = new Set([
      "other", "rather", "either", "neither", "another",
      "together", "whatever", "however", "whenever",
      "wherever", "whoever", "ever", "never", "over",
      "under", "after", "before", "water", "dinner",
      "summer", "winter", "member", "customer",
      "manager", "owner", "teacher", "mother", "father",
      "sister", "brother", "center", "centre",
      "computer", "printer", "shower", "mirror",
      "corner", "career", "butter", "sugar", "paper",
      "silver", "copper", "leather", "feather",
      "weather", "harbour", "harbor", "flavour",
      "flavor", "colour", "color", "neighbour",
      "neighbor", "senior", "junior", "interior",
      "exterior", "superior", "inferior", "prior",
      "major", "minor", "floor", "door",
    ]);
    const isComparative = (t: string) =>
      t === "better" || t === "worse"
      || (t.length >= 5 && t.endsWith("er")
        && !COMPARATIVE_EXEMPT.has(t)
        && !/(?:eer|oor|our)$/.test(t));
    const INTERNAL_HEADS = new Set([
      "room", "rooms", "suite", "suites", "table",
      "tables", "dish", "dishes", "item", "items",
      "menu", "menus", "floor", "floors", "option",
      "options",
    ]);
    const tailExempt = (tail: string[]): boolean => {
      const [first, second] = tail;
      if (!first) return true;
      if (/^\d/.test(first)) return true;
      if (["one", "two", "three", "four", "five", "six",
        "seven", "eight", "nine", "ten", "eleven",
        "twelve", "twenty", "thirty", "forty", "fifty",
        "sixty", "hundred"].includes(first)
        && ["hour", "hours", "minute", "minutes", "day",
          "days", "week", "weeks", "month", "months",
          "year", "years", "metre", "metres", "meter",
          "meters", "foot", "feet", "inch", "inches",
          "guest", "guests", "people", "person", "room",
          "rooms", "night", "nights", "pm", "am"]
          .includes(second ?? "")) return true;
      if (["before", "yesterday", "expected", "usual",
        "normal", "anticipated", "standard", "studio",
        "noon", "midnight", "dawn", "dusk"]
        .includes(first)) return true;
      if (first === "our") return true;
      if (first === "the" && ["standard", "studio",
        "regular", "usual", "previous", "former",
        "same"].includes(second ?? "")) return true;
      if (["eating", "staying", "cooking", "buying",
        "renting", "booking", "travelling", "traveling",
        "driving", "walking", "waiting", "queuing",
        "paying", "ordering", "dining", "sleeping",
        "working", "living", "shopping", "visiting",
        "trying", "doing", "going", "being", "having",
        "making", "taking", "getting", "sitting",
        "standing", "running", "swimming", "training",
        "exercising", "cleaning", "washing", "ironing",
        "commuting", "parking", "queueing"]
        .includes(first)) return true;
      if ((first === "any" || first === "every"
          || first === "all")
        && (INTERNAL_HEADS.has(second ?? "")
          || (second === "other"
            && INTERNAL_HEADS.has(tail[2] ?? ""))))
        return true;
      return false;
    };
    const tailCompetitor = (tail: string[]): boolean =>
      tail.some((t, k) =>
        ["other", "others", "rival", "rivals",
          "competitor", "competitors", "competition",
          "competing",
          "rest", "pack", "field", "theirs", "them",
          "everyone", "everybody", "anyone", "anybody",
          "anywhere", "everywhere", "else",
          "neighbouring", "neighboring", "neighbour",
          "neighbor", "market"].includes(t)
        || (t === "next" && tail[k + 1] === "door")
        || (t === "down" && tail[k + 1] === "the"
          && tail[k + 2] === "road")
        || (t === "across" && ["town", "street", "road"]
          .includes(tail[k + 1] ?? ""))
        || ((t === "any" || t === "every" || t === "all")
          && tail[k + 1]
          && !INTERNAL_HEADS.has(tail[k + 1]!)));
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] !== "than") continue;
      const tail = tokens.slice(i + 1, i + 8);
      if (tailExempt(tail)) continue;
      const direct = tokens[i - 1] ?? "";
      const intervening = tokens[i - 2] ?? "";
      const nounBetween = direct.length >= 3
        && !["the", "a", "an", "to", "of", "in", "for",
          "with", "and", "or", "is", "are", "was", "were"]
          .includes(direct);
      /* Two-noun comparative (loop29 A): "shorter
         waiting times than competing practices",
         "faster appointment times than rival clinics",
         "lower monthly fees than competing gyms" — the
         comparative governs a two-token noun phrase
         before than, not one intervening noun. Scan
         back three tokens; every token between the
         comparative and than must be noun-shaped (no
         function/verb stop), so legit "open later
         than 9pm / larger than our standard room"
         tail exemptions above still govern. */
      const comparative = isComparative(direct)
        ? direct
        : nounBetween && isComparative(intervening)
          ? intervening
          : nounBetween
            && intervening.length >= 3
            && !["the", "a", "an", "to", "of", "in",
              "for", "with", "and", "or", "is", "are",
              "was", "were"].includes(intervening)
            && isComparative(tokens[i - 3] ?? "")
            ? tokens[i - 3]! : "";
      if (comparative) {
        // Distance comparative against a place tail is
        // descriptive geography, never ranking.
        if (["closer", "nearer", "further", "farther"]
            .includes(comparative)
          && !tailCompetitor(tail)) continue;
        if (["later", "earlier"].includes(comparative)
          && !tailCompetitor(tail)) continue;
        return true;
      }
      // more/less + adjective (+ noun(s)) than tail.
      for (const back of [2, 3, 4]) {
        const marker = tokens[i - back] ?? "";
        if (marker !== "more" && marker !== "less")
          continue;
        const adjective = tokens[i - back + 1] ?? "";
        if (!adjective || adjective === "than") continue;
        const adjectiveShaped =
          /(?:ous|ful|less|ive|able|ible|ent|ant|ic|al|y)$/
            .test(adjective)
          || ["spacious", "comfortable", "luxurious",
            "generous", "delicious", "beautiful",
            "wonderful", "peaceful", "relaxing",
            "welcoming", "inviting", "charming",
            "elegant", "modern", "private", "quiet",
            "bright", "clean", "fresh", "gentle",
            "smooth", "cosy", "cozy", "tasty", "crisp",
            "white", "expensive", "crowded", "busy",
            "popular", "trusted", "loved", "known",
            "affordable", "reasonable", "competitive"]
            .includes(adjective);
        if (adjectiveShaped || tailCompetitor(tail))
          return true;
      }
    }
  }
  /* Structural idiom-head scan (QA 75a6f1d B): a ranking
     idiom prefix governing ANY sector noun (barber, or a
     novel synonym in SECTOR_NOUNS) blocks by shape, so a
     head missing from one regex list cannot leak. The
     determiner/verb stop keeps legit copy: "go to our
     salon", "first call bell", "trusted recipes",
     "benchmark tasting menu" never reach a sector noun. */
  const IDIOM_PREFIXES: string[][] = [
    ["go", "to"], ["must", "visit"], ["bucket", "list"],
    ["first", "call"], ["trusted"], ["benchmark"], ["forefront"],
  ];
  for (let i = 0; i < tokens.length; i++) {
    for (const prefix of IDIOM_PREFIXES) {
      if (!prefix.every((word, k) => tokens[i + k] === word)) continue;
      const from = i + prefix.length;
      for (let j = from; j < Math.min(tokens.length, from + 3); j++) {
        const token = tokens[j]!;
        if (isSectorNoun(token)) return true;
        if (CLAIM_WINDOW_STOP.has(token) || CLAIM_VERB_STOP.has(token)) break;
      }
    }
    // <sector noun> of choice / cream of <sector plural>.
    if (isSectorNoun(tokens[i]!) && tokens[i + 1] === "of"
      && tokens[i + 2] === "choice") return true;
    if (tokens[i] === "cream" && tokens[i + 1] === "of") {
      for (let j = i + 2; j < Math.min(tokens.length, i + 4); j++) {
        if (isSectorNoun(tokens[j]!)) return true;
        if (CLAIM_WINDOW_STOP.has(tokens[j]!)) break;
      }
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    /* Leading/lead/leads the way in/for/across/among <scope>:
       market-position idiom (QA 4e9ec08). "Leading the way to
       the harbour" (guide copy, prep "to") never matches. */
    if ((token === "leading" || token === "lead" || token === "leads")
      && tokens[i + 1] === "the" && tokens[i + 2] === "way") {
      const prep = tokens[i + 3];
      if (prep && CLAIM_SCOPE_PREPS.has(prep)
        && (scopeAfterPrep(tokens, i + 3)
          || CLAIM_FIELD_ADJACENT.has(tokens[i + 4] ?? "")
          || unknownHeadScopeClaim(tokens, i + 4))) return true;
      continue;
    }
    // Leader(s) in/for/of/across/among/throughout <field|place|
    // market|sector plural>: market position (QA 4e9ec08:
    // across/among leaked), unless a role NP follows (in
    // charge, of our walking group — job titles team/course
    // leader are stripped before this runs; guided-tour /
    // walking-group leaders pass).
    if (token === "leader" || token === "leaders") {
      const prep = tokens[i + 1];
      if (prep === "in" || prep === "for" || prep === "of"
        || prep === "across" || prep === "among" || prep === "throughout") {
        if (prep === "of" && leaderRolePhrase(tokens, i + 2)) {
          // role, not market rank
        } else if (prep === "among"
          && ["walkers", "hikers", "cyclists", "runners", "swimmers",
            "divers", "guides"].includes(tokens[i + 2] ?? "")) {
          // activity participants, not a market
        } else if (tokens[i + 2]) return true;
      }
      if (i > 0 && isSectorNoun(tokens[i - 1]!)) return true;
      continue;
    }
    // Most + adjective: fame/rating adjective, or any adjective
    // heading a sector noun / scope. Quantifier "most
    // treatments/clients/days" has neither and passes.
    if (token === "most") {
      let j = i + 1;
      if (tokens[j] === "highly" || tokens[j] === "well") j++;
      const adjective = tokens[j] ?? "";
      if (adjective === "in" && tokens[j + 1] === "demand") return true;
      // Possessive place scope + most + adjective
      // (loop25 A): "Naxxar's most spacious penthouse"
      // is the same owner-approve marketing claim as
      // the -est form below, whatever head noun follows
      // (activity/content heads exempt).
      if (possessivePlaceScope(tokens, i) && adjective
        && !CLAIM_ACTIVITY_HEADS.has(tokens[j + 1] ?? ""))
        return true;
      // Most + fame adjective over a content head is copy,
      // not ranking: most iconic landmarks nearby.
      if (CLAIM_ACTIVITY_HEADS.has(tokens[j + 1] ?? "")) continue;
      if (FAME_ADJECTIVES.has(adjective)) return true;
      if (adjective && !CLAIM_WINDOW_STOP.has(adjective)
        && sectorWithinWindow(tokens, j + 1)) return true;
      if (adjective && unknownHeadScopeClaim(tokens, j + 1)) return true;
      if (tokens[j + 1] && CLAIM_SCOPE_PREPS.has(tokens[j + 1]!)
        && scopeAfterPrep(tokens, j + 1)) return true;
      continue;
    }
    // Superlative morphology: largest/oldest/newest/greatest
    // + sector noun, or unknown head + scope. Temporal/
    // lexical -est words exempt; activity heads exempt.
    /* Location superlative relief (QA de6323e B false block):
       "highest floor suite…" — floor/deck/level is where the
       room is, not a ranking of the business, whatever sector
       noun follows. OLD PATH DISABLED: -est + any sector noun
       within window, floor counted only for "top". */
    /* Possessive superlative (loop25 A): a place/
       market possessive scoping an -est adjective is
       an owner-approve labelled marketing claim
       whatever head noun follows — Naxxar's whitest
       smile, Valletta's tastiest pasta, Marsaskala's
       freshest catch, Fgura's spaciousest penthouse,
       Zabbar's smoothest balayage. The head needs no
       sector-noun lexicon entry and no following
       scope prep; activity/content heads and temporal
       -est exemptions stay legit ("Sliema's favourite
       dishes" class, latest news, highest floor).
       Person possessives (chef's freshest catch) are
       menu copy and never match place scope.
       OLD PATH DISABLED: -est + sector noun or
       unknown-head + following scope only, so every
       possessive superlative over a service/food head
       admitted Confirmed cited (QA d72b24e claim 5). */
    if (token.length >= 6 && token.endsWith("est") && !EST_EXEMPT.has(token)
      && !["floor", "deck", "shelf", "level", "storey", "story"]
        .includes(tokens[i + 1] ?? "")
      && (sectorWithinWindow(tokens, i + 1)
        || unknownHeadScopeClaim(tokens, i + 1)
        // Scope-modifier form (loop27 A): brightest
        // island smiles / sunniest Malta terrace.
        || ((["island", "malta", "gozo"].includes(
              tokens[i + 1] ?? "")
            || claimTownTokenSet().has(tokens[i + 1] ?? ""))
          && tokens[i + 2]
          && !CLAIM_ACTIVITY_HEADS.has(tokens[i + 2]!))
        || (possessivePlaceScope(tokens, i)
          && tokens[i + 1]
          && !CLAIM_ACTIVITY_HEADS.has(tokens[i + 1]!))))
      return true;
    if ((token === "loved" || token === "known")
      && (tokens[i - 1] === "much" || tokens[i - 1] === "well")
      && (sectorWithinWindow(tokens, i + 1)
        || unknownHeadScopeClaim(tokens, i + 1))) return true;
    // Town-possessive ordinal: "Sliema's first gelateria".
    if (token === "first" && possessivePlaceScope(tokens, i)
      && !CLAIM_ACTIVITY_HEADS.has(tokens[i + 1] ?? "")) return true;
    if (!RANKING_ADJECTIVES.has(token)) continue;
    // Verb/activity relief (QA de6323e B): "leading patients
    // through treatment in our clinic" guides people; "leading/
    // top warm-up exercises in our gym" heads an activity.
    if (token === "leading" && CLAIM_PEOPLE_HEADS.has(tokens[i + 1] ?? ""))
      continue;
    if (tokens[i + 1] === "warm" && tokens[i + 2] === "up") continue;
    // "Top floor/deck/shelf" is a location, not a ranking.
    if (token === "top" && CLAIM_ACTIVITY_HEADS.has(tokens[i + 1] ?? "")
      && ["floor", "deck", "shelf"].includes(tokens[i + 1]!)) continue;
    const start = token === "sought" && tokens[i + 1] === "after" ? i + 2 : i + 1;
    // Ranking adjective directly over an activity/content
    // head is content copy (iconic landmarks nearby,
    // ultimate frisbee league), never a ranked business —
    // a sector noun later in the clause does not count.
    if (CLAIM_ACTIVITY_HEADS.has(tokens[start] ?? "")) continue;
    // Possessive place scope: "Sliema's top gelateria",
    // "Malta's iconic…" — town possessive scopes any head
    // except an activity/content head ("Sliema's favourite
    // dishes" stays menu copy).
    if (possessivePlaceScope(tokens, i)
      && !CLAIM_ACTIVITY_HEADS.has(tokens[start] ?? "")) return true;
    if (sectorWithinWindow(tokens, start)) return true;
    // Unknown head + scope: novel sector synonym by shape.
    if (unknownHeadScopeClaim(tokens, start)) return true;
    // Leading/top + field adjective ("leading medical care",
    // "top dental care") is the same ranking shape.
    if ((token === "leading" || token === "top")
      && CLAIM_FIELD_ADJACENT.has(tokens[start] ?? "")) return true;
    /* Scope shape "Top for implants in Malta" (QA 4e9ec08):
       strong ranking adjective + for + service NP + place/
       field scope, or for + field/service alone. Fame
       adjectives keep legit known-for ("famous for
       pastizzi in Mosta" passes). */
    if (CLAIM_STRONG_RANKING.has(token) && tokens[start] === "for") {
      if (unknownHeadScopeClaim(tokens, start + 1)) return true;
      const afterFor = tokens[start + 1] ?? "";
      if (CLAIM_FIELD_ADJACENT.has(afterFor)
        || CLAIM_SCOPE_WORDS.has(afterFor)) return true;
    }
    // Ranking marker + scope: immediate prep ("top in Malta",
    // "famous in Gozo", "leading across Malta", "favourite
    // among locals") or after a ranking noun ("leading name
    // in hospitality", "top choice in Malta").
    if (tokens[start] && CLAIM_SCOPE_PREPS.has(tokens[start]!)
      && scopeAfterPrep(tokens, start)) return true;
    if (tokens[start + 1] && CLAIM_SCOPE_PREPS.has(tokens[start + 1]!)
      && isSectorNoun(tokens[start] ?? "")
      && scopeAfterPrep(tokens, start + 1)) return true;
  }
  return false;
}
/* QA 61f4f08 B claims: instant results / risk-free
   leaked 28/30. Same unverifiable-outcome class:
   instant/immediate results/transformation, risk-
   free/zero-risk/no-risk outcome or trial claims.
   Legit relief strips in LEGIT_CLAIM_PHRASES below
   (instant coffee/booking, risk-free rate, test
   results) before this runs. */
/* Loop23 B claims fresh: quantified/timed outcome
   (results in minutes, lose 5kg in a week, visible
   in one session), absolute safety (completely safe,
   no side effects), permanence (never grows back,
   results last forever), overnight transformation
   and melt/detox/heal outcome verbs are the same
   unverifiable-outcome class. Legit relief strips
   below (pain au chocolat, guaranteed parking,
   number-one bus, zero waste). */
const CURE_CLAIM =
  /\b(?:cure[sd]?|guarantee[sd]?|guaranteed|miracle|permanent[- ](?:results?|hair[- ]removal|weight[- ]loss|solution)|instant[- ](?:results?|transformation|relief|effect|effects|improvement|success)|immediate[- ](?:results?|transformation|relief|effect|effects|improvement|success)|results?(?:[- ]visible)?[- ]instantly|visible[- ]instantly|instantly[- ]visible|improvement[- ]instantly|transformation[- ]instantly|risk[- ]free|zero[- ]risk|no[- ]risk|100\s?%\s?(?:effective|success|guaranteed|natural|safe)|100[- ]percent[- ](?:effective|success)|(?:clinically|scientifically|medically)[- ]proven|proven[- ]clinically|proven[- ]results?|pain[- ]free|zero[- ]pain|painless|results?\s+in\s+(?:minutes|one\s+session|a\s+day|days)|visible\s+in\s+(?:one\s+session|minutes|a\s+day)|one\s+session\s+is\s+all|lose\s+\d+(?:[.,]\d+)?\s*(?:kg|kilos?|pounds?|lbs?|stone)\s+in\s+(?:a\s+|one\s+|\d+\s+)?(?:week|month|day)s?|no\s+pain\s+at\s+all|completely\s+(?:safe|painless)|no\s+side[- ]effects?|side[- ]effect[- ]free|(?:eliminates?|erases?|removes?)\s+(?:wrinkles?|fine[- ]lines?|cellulite|fat|age[- ]spots?)|look\s+(?:\w+\s+)?years?\s+younger|reverse\s+(?:ageing|aging|age)|results?\s+last\s+forever|never\s+grows?\s+back|hair\s+never\s+returns?|fat\s+melts?|melt\s+fat|detoxif(?:y|ies|ying)|boosts?\s+immunity|heals?\s+(?:trauma|anxiety|depression|pain|acne)|pain\s+disappears?|relief\s+in\s+minutes|works?\s+(?:instantly|immediately)|effective\s+(?:instantly|immediately)|overnight\s+(?:results?|transformation|younger)|(?:results?|transformation|younger)\s+overnight|glass\s+skin\s+in\s+a\s+day|clear\s+skin\s+in\s+a\s+week)\b/i;
const LEGIT_CLAIM_PHRASES = new RegExp([
  /* QA 61f4f08 B legit relief beside instant/risk
     claims: instant food/booking/access mechanics,
     finance risk-free rate, literal test/exam
     results and risk assessment never block; an
     instant-results or risk-free claim elsewhere
     in the value still blocks. */
  String.raw`\binstant[-\s]+(?:coffee|tea|noodles?|soup|oats?|porridge|rice|booking|confirmation|access|download|downloads|messaging|message|messages|reply|replies|quote|quotes|estimate|estimates|availability|check[-\s]?in|payment|payments|transfer|transfers)\b`,
  String.raw`\brisk[-\s]free[-\s]+(?:rate|rates|return|returns|investment|investments|asset|assets|bond|bonds)\b`,
  String.raw`\b(?:test|exam|examination|lab|laboratory|blood|screening|survey|election|match|race|competition)[-\s]+results?\b`,
  /* Loop23 B legit relief: pastry, booking mechanics,
     transport numbering, cleanliness, idioms. */
  String.raw`\bpain[-\s]au[-\s](?:chocolat|raisin|levain)\b`,
  String.raw`\bguaranteed[-\s]+(?:parking|seat|seats|table|room|booking|reservation|entry|admission|space)\b`,
  String.raw`\b(?:number[-\s](?:1|one)|no\.?[-\s]?1|#[-\s]?1)[-\s]+(?:bus|route|platform|gate|door|table|room|seat|lane|stop)\b`,
  String.raw`\bclinically[-\s]+(?:clean|tidy)\b`,
  String.raw`\bcure[-\s]+for[-\s]+(?:hunger|thirst|boredom)\b`,
  String.raw`\bmiracle[-\s]+(?:mile|minute|minutes)\b`,
  String.raw`\bzero[-\s]+(?:waste|plastic|carbon|emissions|sugar|alcohol|proof)\b`,
  String.raw`\bresults?[-\s]+(?:are|is|were|was)[-\s]+(?:available|ready|published|online)\b`,
  String.raw`\b(?:risk|health|fire|safety)[-\s]+assessment\b`,
  String.raw`\bbest[-\s]+(?:enjoyed|served|before|kept(?![-\s]+secret)|eaten|shared|paired|consumed|used|stored|drunk|tasted|practices?)\b`,
  /* QA bb66961 B legit relief over-block: best
     wishes/regards/luck and number-one priority
     are courtesy/internal-priority idioms, never
     market ranking. Number-one choice/pick and
     best hotel/clinic carry no courtesy head and
     still block. */
  String.raw`\bbest[-\s]+(?:wishes|regards|luck|intentions?)\b`,
  String.raw`\ball[-\s]+the[-\s]+best\b`,
  String.raw`\bbest[-\s]+of[-\s]+luck\b`,
  String.raw`\b(?:number[-\s](?:1|one)|no\.?[-\s]?1|#[- ]?1|n[°º][-\s]?1)[-\s]+(?:priority|concern|goal|focus|aim|objective|consideration)\b`,
  // Sole trader/proprietor is a legal form; our only
  // location / only open <day> is factual, not singular
  // market position (QA 03b9af0 B legit relief).
  String.raw`\bsole[-\s]+(?:trader|proprietor|proprietorship)\b`,
  String.raw`\bour[-\s]+only[-\s]+(?:location|branch|shop|store|clinic|hotel|salon|restaurant|cafe|spa|gym|studio)\b`,
  String.raw`\bonly[-\s]+open[-\s]+(?:on[-\s]+)?(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|weekdays?|weekends?)\b`,
  String.raw`\bexclusive[-\s]+(?:menu|offer|deal|hire|use|area|zone|section|floor|wing|terrace|garden|pool|beach|parking)\b`,
  String.raw`\bsuperior[-\s]+(?:room|rooms|suite|suites|floor|deck|double|twin|king|queen)\b`,
  // Cured food: optional food adjectives, hyphen or reversed.
  String.raw`\bcured[-\s]+(?:(?:wild|norwegian|scottish|smoked|fresh|local|dry|salt|air|traditional|house)[-\s]+){0,2}(?:meats?|ham|salmon|fish|cheese|sausages?|pork|beef|charcuterie|cold cuts?|trout|tuna|duck|bacon|prosciutto|salami)\b`,
  String.raw`\b(?:salmon|ham|meats?|fish|trout|tuna|duck|bacon|prosciutto|salami)[,\s-]+cured\b`,
  String.raw`\b(?:five|5)[-\s]stars?[-\s](?:anise|spice|spices|flag|general|shape|shaped|ornament|decoration|cookie|biscuit|biscuits|cutter|badge|medal|pin|pattern|design|motif)\b`,
  String.raw`\b(?:five|5)[-\s]stars?\s+(?:on\s+the\s+flag|shaped)\b`,
  // QA 72fe152 B legit relief: five-star hotel ROOMS is a
  // room category; five-star hotel (business claim) and
  // five-star dining/rated still block below.
  String.raw`\b(?:five|5)[-\s]stars?[-\s]hotel[-\s](?:rooms|suites)\b`,
  String.raw`\b(?:five|5)[-\s]stars?[-\s](?:hotel\s+)?(?:rooms|suites)\b`,
  String.raw`\b(?:unit|room|table|door|apartment|flat|suite|shop|office|seat|gate)[-\s]+(?:#[-\s]?1|number[-\s](?:1|one)|no\.?[-\s]?1|№[-\s]?1)\b`,
  // "Leader in charge of reception" is a role, not market rank.
  String.raw`\bleaders?[-\s]+in[-\s]+charge\b`,
  // Sports competition + technology idiom, not ranking claims.
  String.raw`\bpremier[-\s](?:league|division|cup|championship)\b`,
  String.raw`\bleading[-\s]edge\b`,
  // Legit 1st: floor/visit/birthday/communion/aid/date/team.
  String.raw`\b1st[-\s]+(?:floor|storey|story|visit|appointment|session|consultation|treatment|birthday|communion|anniversary|aid|time|timer|team|division|league|street|avenue|road|of|january|february|march|april|may|june|july|august|september|october|november|december)\b`,
  String.raw`\b(?:january|february|march|april|may|june|july|august|september|october|november|december)[-\s]+1st\b`,
  // Job-title leaders, not market position.
  String.raw`\b(?:team|group|course|tour|walk|class|project|shift|lesson|hike|ride|trip|expedition|session|workshop|band|choir|orchestra)[-\s]leaders?\b`,
  // Activity/location relief (QA de6323e B): warm-up routine and
  // highest/top floor are not market rankings.
  String.raw`\b(?:leading|best|top|greatest|favourite|favorite)[-\s]+warm[-\s]up(?:[-\s]+(?:exercises?|routine|stretches|session|class))?\b`,
  String.raw`\b(?:highest|top)[-\s]+(?:floor|deck|shelf|level|storey|story)\b`,
  // Top-up / check-in / set-up are service mechanics, not rank.
  String.raw`\btop[-\s]up\b`,
  /* Legit sommelier/chef content (QA 9f40ddd B false block):
     a sommelier's/chef's choice, pick, selection or best
     wines/pairings is menu copy over content, not a ranking
     of the business. A ranking idiom elsewhere still blocks.
     OLD PATH DISABLED: bare best/first-choice patterns read
     menu content as a market claim. */
  String.raw`\b(?:sommelier|chef)(?:'s|s)?[-\s]+(?:choice|pick|picks|selection|favourite|favorite|best|top|recommended|recommendations?)(?:[-\s]+(?:wines?|wine[-\s]list|pairings?|dishes|specials|menus?|tastings?|selection))?\b`,
  // Ranking adjective over plural content heads (wines,
  // dishes, views...) is content copy; a sector noun after
  // the content head ("best wine bar") never strips.
  /* Loop24: best/finest/greatest + food/service noun
     is a superlative fact claim, never menu relief
     (best pizza/breakfast/dishes/wines block; residual
     for owner confirm). Favourite/top selection copy
     and sommelier/chef-attributed selection relieve. */
  String.raw`\b(?:top|favourite|favorite)[-\s]+(?:(?:local|seasonal|fresh|homemade|traditional|house|daily|weekly|signature)[-\s]+)?(?:wines|dishes|specials|recipes|pairings|menus|views|cocktails|desserts|starters|mains|tastings|flavours|flavors)(?![-\s]+(?:bar|restaurant|cafe|café|clinic|salon|hotel|spa|gym|bakery|studio|shop|store|destination|spot|place|venue|boutique|resort|retreat|pub|deli|bistro|eatery|pizzeria|gelateria|osteria|barber|barbershop|agency|practice|brokerage|pharmacy|optician|dentist)\b)`,
  /* Legit literal first port (QA 9f40ddd B false block):
     maritime structure only -- first port stop / on the
     cruise|ferry|route|itinerary, a cruise/ferry/ship's
     first port, first port is <town>. The ranking idiom
     "first port of call for implants / for visitors" has
     no maritime structure and still blocks; a harbour
     mention beside a ranking idiom never launders it.
     OLD PATH DISABLED: bare first-port blocked literal
     harbour/ferry copy. */
  String.raw`\bfirst[-\s]port(?:[-\s]of[-\s]call)?[-\s]+(?:stop[-\s]+)?(?:on|for|in|at)[-\s]+(?:the|our|a|an)[-\s]+(?:\w+[-\s]+){0,2}?(?:cruise|ferry|route|itinerary|voyage|sailing|crossing|harbour|harbor)\b`,
  String.raw`\b(?:cruise|ferry|ship|ships|boat|voyage|itinerary|route|sailing|crossing)(?:'s|s')?(?:[-\s]+\w+){0,4}?[-\s]+first[-\s]port(?:[-\s]of[-\s]call)?\b`,
  String.raw`\bfirst[-\s]port[-\s]+(?:stop|is|was)\b`,
  String.raw`\bfirst[-\s]port[-\s]+(?:on|along)[-\s]+(?:the[-\s]+)?(?:route|way|coast)\b`,
  /* Legit literal first port, wider maritime structure
     (QA 75a6f1d B legit 53/56): first port (of call) is/
     was <place> (never "is for <service>"), first port we
     visit/stop at, en route, of the voyage/cruise/route,
     after leaving/departing, in/at <place> harbour. The
     ranking idiom "first port of call for implants" has
     none of this structure and still blocks. */
  String.raw`\bfirst[-\s]port(?:[-\s]of[-\s]call)?[-\s]+(?:is|was)\b(?![-\s]+for\b)`,
  String.raw`\bfirst[-\s]port[-\s]+(?:we|you|they|the[-\s]+(?:ship|ferry|cruise|boat))[-\s]+(?:visit|stop|dock|call|reach|arrive)\b`,
  String.raw`\bfirst[-\s]port[-\s]+en[-\s]route\b`,
  String.raw`\bfirst[-\s]port[-\s]+of[-\s]+the[-\s]+(?:voyage|cruise|route|itinerary|journey|sailing|crossing)\b`,
  String.raw`\bfirst[-\s]port[-\s]+after[-\s]+(?:leaving|departing|sailing)\b`,
  String.raw`\bfirst[-\s]port(?:[-\s]of[-\s]call)?[-\s]+(?:in|at)[-\s]+\w+[-\s]+(?:harbour|harbor)\b`,
  // Sommelier/chef content, wider (QA 75a6f1d B): content
  // noun chosen/selected/recommended by a sommelier/chef,
  // sommelier-led/hosted tastings, resident/house titles.
  // "Best sommelier in Malta" (person ranked, no content
  // noun) never strips and still blocks.
  String.raw`\b(?:best|finest|top|favourite|favorite|greatest)[-\s]+(?:(?:local|seasonal|fresh|house|signature)[-\s]+)?(?:wines|dishes|pairings|menus|tastings|cocktails|desserts)[-\s]+(?:chosen|selected|picked|recommended|poured|curated)[-\s]+by[-\s]+(?:our[-\s]+|the[-\s]+)?(?:\w+[-\s]+)?(?:sommelier|chef)\b`,
  String.raw`\b(?:wines|wine[-\s]list|pairings|selection)[-\s]+by[-\s]+(?:our[-\s]+|the[-\s]+)?(?:\w+[-\s]+)?(?:sommelier|chef)\b`,
  String.raw`\b(?:sommelier|chef)[-\s]+(?:led|hosted)[-\s]+(?:tastings?|dinners?|evenings?|sessions?|classes)\b`,
  String.raw`\b(?:resident|house|wine)[-\s]+sommelier\b`,
  // Legit job titles (QA ee2c703 B: lead instructor false
  // block): lead/head/principal/senior/chief + role noun is
  // a person title, not a market ranking. A ranking idiom
  // elsewhere in the value still blocks.
  String.raw`\b(?:lead|head|principal|senior|chief|master)[-\s]+(?:instructor|trainer|coach|teacher|tutor|chef|dentist|hygienist|therapist|stylist|colourist|colorist|consultant|practitioner|surgeon|nurse|doctor|physiotherapist|osteopath|chiropractor|dermatologist|orthodontist|aesthetician|esthetician|beautician|hairdresser|barber|pharmacist|optician|agent|broker|receptionist|housekeeper|concierge|sommelier|barista|baker|butcher|florist|photographer|designer|guide|driver|cleaner|manager|supervisor)s?\b`,
  /* Legit item popularity / abstract experience relief
     (QA 5c718e5 B legit over-block: ultimate relaxation,
     most requested, most popular dish): most + popularity
     adjective over a menu/service ITEM head is item
     copy, not a market ranking of the business, whatever
     town scope follows; ultimate over an abstract
     experience noun likewise. Most popular clinic/choice
     and ultimate destination/hotel carry no item head
     and still block. OLD PATH DISABLED: bare most-
     popular regex + unknown-head scope over item heads. */
  String.raw`\bmost[-\s]+(?:requested|popular|loved|booked|chosen|ordered|wanted|searched|viewed|shared|liked|enjoyed|recommended)[-\s]+(?:(?:signature|house|local|seasonal|fresh|traditional|daily|weekly)[-\s]+)?(?:dish|dishes|treatment|treatments|service|services|item|items|product|products|pizza|pizzas|dessert|desserts|hairstyle|hairstyles|haircut|haircuts|massage|massages|facial|facials|therapy|therapies|ritual|rituals|special|specials|recipe|recipes|cocktail|cocktails|wine|wines|breakfast|lunch|dinner|brunch|class|classes|session|sessions|tour|tours|experience|experiences|package|packages|menu[-\s]item|starter|starters|main|mains|side|sides|salad|salads|soup|soups|sandwich|sandwiches|wrap|wraps|bowl|bowls|platter|platters|topping|toppings|flavour|flavours|flavor|flavors)\b`,
  String.raw`\bultimate[-\s]+(?:relaxation|comfort|indulgence|escape|serenity|tranquillity|tranquility|rejuvenation|pampering|bliss|privacy|convenience|flexibility|wellness|wellbeing|well-being)\b`,
  // Ranking adjective over singular content heads and
  // award/world-class over content: menu copy, not a
  // ranked business (sector noun after still blocks).
  String.raw`\b(?:celebrated|renowned|famous|acclaimed|beloved)[-\s]+(?:chef|sommelier|baker|artist|photographer|designer|stylist|therapist|barista|florist|butcher)\b`,
  String.raw`\b(?:favourite|favorite)[-\s]+(?:(?:local|seasonal|fresh|homemade|traditional|house|daily|weekly|signature)[-\s]+)?(?:dish|pizza|dessert|recipe|cocktail|wine|ingredient|ingredients|topping|toppings|breakfast|lunch|dinner|brunch|flavour|flavours|flavor|flavors|special|specials|menu|menus|views|view)(?![-\s]+(?:bar|restaurant|cafe|café|clinic|salon|hotel|spa|gym|bakery|studio|shop|store|destination|spot|place|venue|boutique|resort|retreat|pub|deli|bistro|eatery|pizzeria|gelateria|osteria|barber|barbershop|agency|practice|brokerage|pharmacy|optician|dentist)\b)`,
].join("|"), "gi");
/* Separator normalisation (QA 9f40ddd B: claims separator
   variants leaked 34/42). A separator is not semantics:
   go_to_choice / go/to/choice / go.to.choice / go·to·choice
   / go:to:choice / go|to|choice / go—to—choice / goToChoice
   are one ranking shape. Two canonical tracks, legit phrases
   stripped on each, claim if either blocks:
    - space track: every separator run (underscore, slash,
      dot, middle dot, colon, pipe, hyphen, zero-width, any
      punctuation) becomes one space, so \s patterns match;
    - hyphen track: non-space separators become one hyphen
      and spaces are preserved, so hyphen-idiom semantics
      (go-to salon claims, go to our salon does not) survive.
   CamelCase splits first (goToChoice, topRated). № is the
   same ranking shape as No.1 (QA f9db1f9 B.3).
   OLD PATH DISABLED: unicode dashes/curly apostrophes only,
   so underscore/slash/dot/colon variants admitted. */
function normalizeClaimTrack(value: string, mode: "space" | "hyphen"): string {
  const base = (value ?? "")
    .replace(/[‐-‒–—]/g, "-").replace(/[’‘]/g, "'")
    .replace(/№/g, "no.")
    .replace(/[\u200b\u200c\u200d\ufeff]/g, " ")
    .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
    .replace(/([A-ZÀ-Þ]+)([A-ZÀ-Þ][a-zà-ÿ])/g, "$1 $2");
  const allowed = mode === "space"
    ? /[^\p{L}\p{N}'#%★☆⭐✪✩✭✮✯✰🌟°º\uFE0F]+/gu
    : /[^\p{L}\p{N}\s\-'#%★☆⭐✪✩✭✮✯✰🌟°º\uFE0F]+/gu;
  const text = base.replace(allowed, mode === "space" ? " " : "-");
  return (mode === "hyphen" ? text.replace(/\s*-\s*/g, "-")
    .replace(/-{2,}/g, "-") : text)
    .replace(/\s+/g, " ").trim();
}
/* Glued ranking compounds (gotochoice, firstchoice,
   toprated, householdname, secondtonone, bestclinic): the
   separator is absent, not different. Checked on the
   legit-stripped space track compacted, so legit glued
   forms (teamleader, bestenjoyed, fivestaranise, literal
   first-port maritime) strip first and never match. */
const GLUED_CLAIM_COMPACT = new RegExp([
  String.raw`goto(?:choice|pick|name|destination|spot|place|salon|hotel|clinic|cafe|restaurant|spa|gym|bakery|studio|agency|practice|venue|boutique|dentist|pharmacy|optician|brokerage|barber)`,
  String.raw`(?:mustvisit|bucketlist)(?:choice|pick|name|destination|spot|place|salon|hotel|clinic|cafe|restaurant|spa|gym|bakery|studio|agency|practice|venue|boutique|dentist|pharmacy|optician|brokerage|barber)?`,
  String.raw`first(?:choice|callfor|callchoice|portofcallfor)`,
  String.raw`(?:clinic|hotel|salon|restaurant|cafe|spa|gym|bakery|studio|agency|practice|destination|name|place|spot|venue|boutique|dentist|pharmacy|optician|brokerage|barber)ofchoice`,
  String.raw`household(?:name|favourite|favorite|choice|pick)`,
  String.raw`(?:goldstandard|secondtonone|headandshoulders|classofitsown|leagueofitsown|cutabove|nameeveryonetrusts)`,
  String.raw`(?:obvious|preferred|natural|default|clear)(?:choice|pick|destination|name|option)`,
  String.raw`(?:toprated|topranked|topchoice|toppick|highestrated|worldclass|awardwinning|awardwinner|prizewinning|marketleader|marketleading|industryleader|industryleading)`,
  String.raw`(?:benchmarkfor|benchmarkin|bywordfor|creamofthecrop|creamofmalta|creamofgozo|mosttrusted|mostpopular|numberone)`,
  String.raw`(?:fivestar|5star)(?:hotel(?!rooms|suites)|clinic|salon|restaurant|cafe|spa|gym|bakery|studio|agency|practice|destination|venue|boutique|resort|retreat|beachclub|club|house|break|rated|rating|reviews?|service|experience|quality|dining|treatment|care|luxury|comfort|welcome|hospitality|accommodation|property)`,
  String.raw`(?:topofthelist|headofthelist|topofthepile|toppingthelist|unbeatable|unparalleled|unsurpassed|talkofthetown|toastofthetown|nameoneveryoneslips|oneveryoneslips|trustedbarber|benchmarkbarber|gotochoice|firstcallbarber)`,
  String.raw`(?:best|top|finest|premier|leading|favourite|favorite|greatest|ultimate|superior|exceptional|outstanding|legendary|iconic|famous|renowned|celebrated|acclaimed|beloved|cherished|adored|trusted|benchmark)(?:clinic|hotel|salon|restaurant|cafe|spa|gym|bakery|studio|agency|practice|destination|dentist|pharmacy|optician|brokerage|gelateria|osteria|barber|barbershop|bistro|eatery|pizzeria|guesthouse|hostel|resort|retreat|boutique|venue|provider|specialist|centre|center)`,
  /* Loop24 glued best+food/service + bestseller:
     bestpizza/bestbreakfast/bestseller block exactly
     as the spaced forms; bestwishes strips above. */
  String.raw`(?:best|finest|greatest)(?:pizza|pizzas|breakfast|brunch|lunch|dinner|coffee|burger|sushi|steak|seafood|pasta|dish|dishes|dessert|desserts|cocktail|wine|wines|menu|seller|sellers|selling|treatment|facial|massage|haircut|balayage|implants|whitening|penthouse|rooms|service|quality|price|value)`,
].join("|"), "i");
export function hasBlockedClaimPhrase(value: string): boolean {
  if (/(?:^|\s)#\s?1\b/.test(value ?? "")) return true;
  const tracks = (["space", "hyphen"] as const).map((mode) =>
    normalizeClaimTrack(value ?? "", mode)
      .replace(LEGIT_CLAIM_PHRASES, " "));
  if (tracks.some((cleaned) =>
    SUPERLATIVE_CLAIM.test(cleaned) || FIVE_STAR_CLAIM.test(cleaned)
    || hasRankingClaimShape(cleaned)
    || ORDINAL_CLAIM.test(cleaned) || STAR_GLYPH_CLAIM.test(cleaned)
    || LEADER_CLAIM.test(cleaned) || LEADER_PLACE_CLAIM.test(cleaned)
    || hasLeaderTownClaim(cleaned)
    || MOST_SUPERLATIVE_CLAIM.test(cleaned) || FAVOURITE_CLAIM.test(cleaned)
    || CURE_CLAIM.test(cleaned))) return true;
  const compact = tracks[0]!.toLowerCase().replace(/[^a-z0-9]/g, "")
    // Glued legit room category (fivestarhotelrooms) strips
    // like the spaced form; fivestarhotel still blocks.
    .replace(/fivestarhotel(?:rooms|suites)/g, " ")
    .replace(/5starhotel(?:rooms|suites)/g, " ")
    .replace(/numberone(?:priority|concern|goal|focus)/g, " ")
    .replace(/best(?:wishes|regards|luck)/g, " ");
  return GLUED_CLAIM_COMPACT.test(compact);
}

/** Adjacent transposition ("croisant" class / "recieve"). */
function isTransposition(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const diff = [...a].map((c, i) => (c !== b[i] ? i : -1)).filter((i) => i >= 0);
  return diff.length === 2 && diff[1] === diff[0]! + 1
    && a[diff[0]!] === b[diff[1]!] && a[diff[1]!] === b[diff[0]!];
}
/** Edit distance <= 1 (insert/delete/substitute), early exit. */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** A lowercase token one edit from common vocabulary is a scraped
 *  misspelling, not a word ("fpistachio", "croisant"). Guards keep
 *  legit forms: vocabulary itself, Maltese words, own-identity
 *  tokens, capitalised proper names, and suffix variants of a
 *  vocabulary word ("orthodontic" beside "orthodontics",
 *  "keratin"-class terms with no near neighbour) all pass. */
/** Scraped misspellings more than one edit from the correct word
 *  ("restaraunt", "accomodation" class) — no near neighbour for
 *  the edit-distance gate, so the typo shape itself is listed.
 *  One-edit typos ("recieve" -> receive) are caught generically
 *  now the correct spellings are in COMMON_WORD. */
const KNOWN_MISSPELLING = new Set((
  "recieve recieved recieving seperate seperated occured accomodation accomodations "
  + "restaraunt restaraunts adress enviroment goverment managment experiance servise "
  + "qualty beautifull wonderfull availible apointment apointments treatement treatements "
  + "whitning ortodontics ortodontic proffessional proffessionals guarentee guarenteed "
  + "clinialy clincally painfree awardwinning"
).split(" "));

export function isNearMissGarbleToken(token: string, identity?: readonly string[]): boolean {
  const bare = bareToken(token);
  if (KNOWN_MISSPELLING.has(bare.toLowerCase())
    && !isOwnIdentityToken(bare, identity)) return true;
  /* QA B.5: capitalised near-miss ("Fpistachio Croisant" title
     case) and short typos ("cofee", 5 letters) admitted.
     Capitalised tokens are judged at >=6 letters (proper names
     that are one edit from vocabulary are rare; identity/town
     guards still apply), lowercase at >=5. Transpositions count. */
  const isLower = /^[a-zà-ÿ]{5,}$/.test(bare);
  const isCapitalised = /^[A-ZÀ-Þ][a-zà-ÿ]{5,}$/.test(bare);
  if (!isLower && !isCapitalised) return false;
  const lower = bare.toLowerCase();
  if (COMMON_WORD.has(lower) || MALTESE_WORD.has(lower)) return false;
  if (lower.endsWith("s") && COMMON_WORD.has(lower.slice(0, -1))) return false;
  /* Morphological variant of a vocabulary stem is a word, not
     a near-miss typo (QA 4e9ec08: "guided tours" read as
     garble because guided is one edit from guides; walking/
     guiding/tastings-class activity forms likewise).
     OLD PATH DISABLED: only plural -s morphology exempt. */
  for (const suffix of ["ing", "ers", "est", "ness", "ed", "er", "ly", "d"]) {
    if (!lower.endsWith(suffix) || lower.length - suffix.length < 3) continue;
    const stem = lower.slice(0, -suffix.length);
    if (COMMON_WORD.has(stem) || COMMON_WORD.has(`${stem}e`)) return false;
    // Doubled-consonant stem ("swimming" -> swim).
    if (stem.length >= 4 && stem.at(-1) === stem.at(-2)
      && COMMON_WORD.has(stem.slice(0, -1))) return false;
  }
  if (isOwnIdentityToken(bare, identity)) return false;
  for (const word of COMMON_WORD) {
    if (word.length < 5 || Math.abs(word.length - lower.length) > 1) continue;
    // Suffix variant of a real word is morphology, not garble.
    if (word.startsWith(lower) || lower.startsWith(word)) continue;
    if (withinOneEdit(lower, word) || isTransposition(lower, word)) return true;
  }
  return false;
}

export interface ClaimAdmission {
  verdict: "admit" | "repair" | "reject";
  /** Present only on repair: the deterministic repaired value. */
  value?: string;
  reasons: string[];
  /** Superlative/ranking copy: owner-approve labelled
   *  marketing claim, Suggested/residual only, never a
   *  Confirmed/Hunter fact. Verdict stays reject for
   *  fact admission. */
  marketingClaim?: boolean;
  disposition?: "suggested-residual";
  label?: string;
}
export const MARKETING_CLAIM_LABEL =
  "Marketing claim — owner approval required";
/** Superlative/ranking detector minus hard cure/
 *  guaranteed claims (those stay Blocked, not merely
 *  owner-approvable marketing copy). */
export function isMarketingClaimPhrase(value: string): boolean {
  const v = value ?? "";
  return hasBlockedClaimPhrase(v)
    && !CURE_CLAIM.test(v.replace(LEGIT_CLAIM_PHRASES, " "));
}

/** Casing repair for an all-lowercase claim: sentence capitals,
 *  Malta/Gozo and known town names canonical, identity tokens as
 *  the brand spells them. Only ever applied to a claim that is
 *  otherwise clean — casing never rescues garble/superlative. */
function repairClaimCasing(value: string, identity?: readonly string[]): string {
  let text = value.replace(/\b(malta|gozo)\b/gi, (m) => m[0]!.toUpperCase() + m.slice(1).toLowerCase());
  for (const town of MALTA_LOCALITIES) {
    const mapped = normalizeTownName(town);
    const canonical = mapped && mapped.toLowerCase() !== town ? mapped
      : town.replace(/\b[a-z]/g, (c) => c.toUpperCase());
    text = text.replace(new RegExp(`\\b${town.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), canonical);
  }
  text = text.replace(/\bst\s+(julian|paul)/gi, (_m, name: string) =>
    `St ${name[0]!.toUpperCase()}${name.slice(1).toLowerCase()}`);
  for (const name of identity ?? []) {
    for (const word of name.split(/[^A-Za-zÀ-ÿ0-9']+/).filter((w) => w.length >= 3)) {
      text = text.replace(new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), word);
    }
  }
  return text.replace(/(^\s*[a-zà-ÿ])|([.!?]\s+[a-zà-ÿ])/g, (m) => m.toUpperCase());
}

/** One claim gate for every claim surface (write gate, admission,
 *  Brand page display, residual queue, draft evidence). */
export function evaluateClaimText(
  rawValue: string,
  opts: { fieldKey?: string; identity?: readonly string[] } = {},
): ClaimAdmission {
  const value = normalizeFieldText(rawValue ?? "");
  if (!value) return { verdict: "reject", reasons: ["claim-empty"] };
  const reasons: string[] = [];
  const tokens = value.split(/\s+/).filter(Boolean);
  if (hasBlockedClaimPhrase(value))
    reasons.push("claim-superlative");
  // Prompt injection in claim/evidence text: reject to residual,
  // never displayed/confirmed as fact (binding instruction).
  if (isPromptInjection(value)) reasons.push("claim-injection");
  // Scraped SEO/title fragment, not a claim sentence.
  if (value.includes("|")) reasons.push("claim-title-fragment");
  if (/(?:…|\.\.\.|[-–—])\s*$/.test(value)
    || /\b(?:&|and|the|in|at|with|for|of|to|st|a|an|our|your|we|is|are)\s*$/i.test(value)
    || /\s[a-zà-ÿ]\s*$/i.test(value) // cut to a single letter
    || isTruncatedFinalToken(value))
    reasons.push("claim-truncated");
  if (tokens.some((token) => isNearMissGarbleToken(token, opts.identity)))
    reasons.push("claim-garble");
  if (isNavMenuGarble(value)) reasons.push("claim-nav-junk");
  if (opts.fieldKey === "identity.description" && tokens.length < 3)
    reasons.push("claim-fragment");
  // Concatenated-token garble is the one deterministic split repair.
  let repaired = value;
  if (hasGarbleToken(value, opts.identity)) {
    const split = repairGarbleText(value, opts.identity);
    if (split !== value && !hasGarbleToken(split, opts.identity)) repaired = split;
    else reasons.push("claim-garble");
  }
  if (reasons.length) {
    const marketingClaim = isMarketingClaimPhrase(value)
      && !reasons.includes("claim-injection");
    return { verdict: "reject",
      reasons: [...new Set(reasons)],
      ...(marketingClaim ? {
        marketingClaim: true,
        disposition: "suggested-residual" as const,
        label: MARKETING_CLAIM_LABEL,
      } : {}) };
  }
  // All-lowercase claim copy is scraped casing, repaired — a claim
  // with any capital is left exactly as evidenced.
  if (!/[A-ZÀ-Þ]/.test(repaired) && tokens.length >= 3) {
    const cased = repairClaimCasing(repaired, opts.identity);
    if (cased !== repaired) return { verdict: "repair", value: cased, reasons: ["claim-casing"] };
  }
  if (repaired !== value)
    return { verdict: "repair", value: repaired, reasons: ["claim-garble-repaired"] };
  return { verdict: "admit", reasons: [] };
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
  // Conjunction fragment edge (fix-loop11 A): truncated list
  // fragment copy is junk on every surface, incl. confirmed
  // offer copy whose subject strip would launder a trailing
  // comma/conjunction into a clean phrase.
  if (hasConjunctionFragmentEdge(text)) return true;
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
  "paola": "Paola", "rahal gdid": "Paola",
  "san pawl il bahar": "St Paul's Bay", "bugibba": "St Paul's Bay",
  "birzebbuga": "Birzebbuga", "siggiewi": "Siggiewi",
};
export function townKeyOf(value: string): string {
  // ħ folds to h (fix-loop10 A.4): no NFD decomposition, so
  // "Ħamrun" keyed "amrun" and never matched "Hamrun".
  return repairTextEncoding(value).toLowerCase()
    .replace(/ħ/g, "h")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘']/g, "").replace(/[^a-z ]+/g, " ")
    .replace(/\bst\.?\b/g, "st").replace(/\bsaint\b/g, "st")
    .replace(/\s+/g, " ").trim();
}
/* Town display canonicalisation is DERIVED from MALTA_TOWNS
   (fix-loop9 A.3): every canonical town + variant, any casing
   or diacritic form, displays as the one canonical name
   ("paola"/"PAOLA"/"rahal gdid" -> "Paola", "mosta"/"MOSTA"
   -> "Mosta", "paola, malta" -> "Paola, Malta"); legacy ASCII
   display overrides above win where they exist. Unknown
   segments keep their correctly decoded UTF-8.
   OLD PATH DISABLED: 13-entry hand map — Paola country casing
   and every unlisted town kept raw casing, so queue/option/
   receipt surfaces disagreed on the same town. */
const TOWN_DISPLAY: Record<string, string> = (() => {
  const display: Record<string, string> = {
    malta: "Malta", gozo: "Gozo",
  };
  for (const [canonical, variants] of Object.entries(MALTA_TOWNS)) {
    const folded = canonical.normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/ħ/g, "h")
      .replace(/Ħ/g, "H");
    const name = TOWN_CANONICAL[townKeyOf(canonical)] ?? folded;
    for (const variant of [canonical, ...variants])
      display[townKeyOf(variant)] = name;
  }
  return display;
})();
/** Town/geography display: encoding repaired, known Malta towns
 *  canonicalised ("San %C4%A0wann, Malta" -> "San Gwann, Malta",
 *  "Ta&#39; Xbiex" -> "Ta' Xbiex"), unknown towns keep their
 *  correctly decoded UTF-8. */
export function normalizeTownName(value: string): string {
  const text = normalizeFieldTextEncoded(value).replace(/[’‘]/g, "'");
  return text.split(",").map((segment) => {
    const trimmed = segment.trim();
    return TOWN_DISPLAY[townKeyOf(trimmed)] ?? trimmed;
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
const CONTAMINATION = /\b(?:jewellery|jewelry|(?<!penthouse )apartments?(?!\s+(?:for sale|to let)\b)|kitchen panels?|scratches|university|enrolments?|enrollments?|students? and learners?|campus)\b/i;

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
  // Conjunction fragment edge (fix-loop11 A): a truncated
  // list fragment ("and dental implants", "dental implants
  // and", doubled conjunctions) is residual whole, never
  // cleaned into a service beside its fragment tail.
  if (hasConjunctionFragmentEdge(decoded))
    return { services: [], rejected: [decoded], unknown: true };
  /* Split-junk parity (fix-loop12 A): a two-part split
     with an exact pack service on one side and a lone
     nonsense token on the other ("spray tan and
     junkword", every separator, either order) is unknown
     whole. Longer extraction lists clean per-part below.
     OLD PATH DISABLED: two-part junk splits cleaned into
     both sides as services. */
  if (hasCanonicalSplitJunk(decoded, isCommonVocabularyWord))
    return { services: [], rejected: [decoded], unknown: true };
  /* Conjunction of canonical terms (fix-loop14 Slice A):
     "balayage and keratin" / "balayage & keratin" — every
     side an exact canonical pack term in ONE shared sector
     — cleans whole, both conjunction forms. A junk or
     cross-sector side never cleans (split-junk above /
     per-part rejection below). OLD PATH DISABLED: the whole
     conjunction hit the product-token heuristic ("keratin"
     shampoo) and rejected, while each side alone cleaned. */
  const conjunctionParts = decoded
    .split(/\s+(?:and|or)\s+|\s*&\s*/i)
    .map((part) => part.trim()).filter(Boolean);
  if (conjunctionParts.length >= 2
    && conjunctionParts.every((part) =>
      isCanonicalPackTermPhrase(part))) {
    const shared = conjunctionParts
      .map((part) => canonicalPackTermSectors(part))
      .reduce((acc, sectors) =>
        acc.filter((sector) => sectors.includes(sector)));
    if (shared.length)
      return { services: [decoded], rejected: [], unknown: false };
  }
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
    /* Exact pack service phrase (fix-loop12 A) is never
       garble/slogan/tagline junk: "plant based options",
       "dental crown", "takeaway meals", "hiit workouts",
       "woodfired pizza" clean as services under morphology
       normalisation. Hyphen/glued surface forms of a
       multi-token term ("apartment-for-sale",
       "penthouse-apartments", fix-loop14 Slice A) are the
       same canonical phrase — surface token count never
       rejects them into the contamination heuristic.
       OLD PATH DISABLED: near-miss/slogan heuristics
       rejected listed pack terms; spaced multi-word only,
       so hyphenated real-estate terms rejected. */
    if ((part.trim().split(/\s+/).length >= 2
      && isCanonicalPackTermPhrase(part))
      || canonicalPackTermTokenCount(part) >= 2
      || isCanonicalPackServiceTermPhrase(part)) {
      services.push(part);
      continue;
    }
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
      // Misspelled scraped fragment ("fpistachio croisant") is not
      // a service — same near-miss gate claim fields get (Slice 4).
      || part.split(/\s+/).some((token) => isNearMissGarbleToken(token))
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

/** Folded locality key: diacritic/apostrophe-insensitive,
 *  saint/st unified ("Saint Paul's Bay" = "st pauls bay"). */
function foldLocalityKey(value: string): string {
  return value.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/ħ/g, "h")
    .replace(/[’‘']/g, "").replace(/[^a-z0-9]+/g, " ")
    .replace(/\bsaint\b/g, "st").replace(/\s+/g, " ").trim();
}
/* Locality vocabulary is DERIVED from MALTA_TOWNS (fix-loop8
   A.4): every canonical town + variant, so Paola / Fgura /
   Floriana / Luqa / Saint Paul's Bay match everywhere the
   resolver's town list does — queue parity, not a hand list
   that silently omitted half the island. Legacy area names
   with no canonical town stay as their own keys.
   OLD PATH DISABLED: 44-entry hand list — Paola geography
   never matched its structured address, so the queue offered
   no town tap, and Saint Paul's Bay matched nothing. */
const LEGACY_LOCALITY_AREAS = [
  "tigne point", "tas sellum", "xbiex", "fleur de lys",
  "gozo", "xlendi", "marsalforn", "comino",
];
const LOCALITY_VARIANTS: Array<{ variant: string; key: string }> = [
  ...Object.entries(MALTA_TOWNS).flatMap(([canonical, variants]) => {
    const key = foldLocalityKey(canonical.replace(/\s*\(gozo\)$/i, ""));
    return [canonical, ...variants].map((variant) => ({
      variant: foldLocalityKey(variant), key,
    }));
  }),
  ...LEGACY_LOCALITY_AREAS.map((area) => ({
    variant: foldLocalityKey(area), key: foldLocalityKey(area),
  })),
].filter((entry) => entry.variant)
  .sort((a, b) => b.variant.length - a.variant.length);
const MALTA_LOCALITIES = [...new Set(
  LOCALITY_VARIANTS.map((entry) => entry.key))];

/* Structural locality parse (fix-loop9 A.3): localitiesIn
   applies the same street-phrase grammar as
   structuredAddressLocalities on every surface — a town
   governed by a street marker (Triq is-/iz-/ir-/il-/hal-/
   haz-… prefix through any Maltese article form, or a
   Street/Road/Terrace/… suffix) is a street name, never a
   locality, in either segment order, comma or no comma.
   Every other town occurrence is a locality. Casing and
   diacritics fold before matching (Paola parity).
   OLD PATH DISABLED: raw variant substring matching — a
   street-only address ("Triq is-Swieqi", "Paola Terrace")
   returned the street town as a locality on geography/
   audience/conflict surfaces, and adjacent towns shared a
   padding space and overlap-rejected each other. */
const LOCALITY_STREET_PREFIX = new Set([
  "triq", "triqiet", "vjal", "pjazza", "sqaq", "trejqet", "rampa",
  // Misraħ/Xatt/Telgħa/Daħla/Trejqa/Passaġġ street markers
  // (fix-loop10 A.3 parity with straight-path).
  "misrah", "xatt", "telgha", "dahla", "trejqa", "passagg",
]);
const LOCALITY_STREET_SUFFIX = new Set([
  "street", "road", "avenue", "lane", "square", "place",
  "drive", "hill", "alley", "court", "crescent", "terrace",
  "walk", "row", "gardens", "close", "way", "path",
  "promenade", "esplanade", "wharf", "quay", "steps",
]);
const LOCALITY_STREET_ARTICLES = new Set([
  "il", "l", "is", "iz", "ir", "it", "id", "in", "ix", "ic",
  "tal", "ta", "tas", "tat", "tan", "hal", "haz", "the",
]);
const LOCALITY_VARIANT_TOKENS = LOCALITY_VARIANTS
  .map((entry) => ({ tokens: entry.variant.split(" "), key: entry.key }))
  .sort((a, b) => b.tokens.length - a.tokens.length
    || b.tokens.join(" ").length - a.tokens.join(" ").length);
export function localitiesIn(
  value: string,
  opts: { structuredCaller?: boolean } = {},
): string[] {
  const found: string[] = [];
  // Article-form corroboration parity (fix-loop10 A.3):
  // bare/prose "il-Mosta" grants nothing; corroborated by
  // Malta/Gozo, postcode, street marker elsewhere, a
  // numbered segment, or an explicit structured caller.
  const segmentsAll = normalizeFieldText(value).split(/[,;]/)
    .map((s) => s.trim()).filter(Boolean);
  const allTokens = foldLocalityKey(value).split(" ").filter(Boolean);
  const corroborated = Boolean(opts.structuredCaller)
    || /\b[A-Z]{3}\s?\d{4}\b/.test(value)
    || allTokens.some((token) => token === "malta"
      || token === "gozo" || LOCALITY_STREET_PREFIX.has(token)
      || LOCALITY_STREET_SUFFIX.has(token))
    || (segmentsAll.length > 1 && segmentsAll.some((segment) =>
      foldLocalityKey(segment).split(" ")
        .some((token) => /^\d+$/.test(token))));
  for (const segment of normalizeFieldText(value).split(/[,;]/)) {
    const tokens = foldLocalityKey(segment).split(" ").filter(Boolean);
    if (!tokens.length) continue;
    const occurrences: Array<{ start: number; end: number; key: string }> = [];
    let i = 0;
    while (i < tokens.length) {
      const hit = LOCALITY_VARIANT_TOKENS.find((entry) =>
        entry.tokens.every((token, offset) =>
          tokens[i + offset] === token));
      if (hit) {
        occurrences.push({ start: i, end: i + hit.tokens.length, key: hit.key });
        i += hit.tokens.length;
      } else i += 1;
    }
    const streetGoverned = (occ: { start: number; end: number }): boolean => {
      const before1 = tokens[occ.start - 1] ?? "";
      const before2 = tokens[occ.start - 2] ?? "";
      if (LOCALITY_STREET_PREFIX.has(before1)) return true;
      if (LOCALITY_STREET_PREFIX.has(before2)
        && LOCALITY_STREET_ARTICLES.has(before1)) return true;
      if (LOCALITY_STREET_SUFFIX.has(before1))
        return !occurrences.some((o) => o.end === occ.start - 1);
      const after = tokens[occ.end];
      if (after === undefined) return false;
      if (LOCALITY_STREET_SUFFIX.has(after)) return true;
      if (LOCALITY_STREET_PREFIX.has(after))
        return !occurrences.some((o) => o.start > occ.end);
      return false;
    };
    for (const occ of occurrences) {
      const beforeArticle = tokens[occ.start - 1] ?? "";
      const articleForm = LOCALITY_STREET_ARTICLES.has(
        tokens[occ.start] ?? "")
        || (LOCALITY_STREET_ARTICLES.has(beforeArticle)
          && !((beforeArticle === "in" || beforeArticle === "the")
            && !new RegExp(`\\b${beforeArticle}-`, "i")
              .test(segment)));
      if (!streetGoverned(occ)
        && (corroborated || !articleForm)
        && !found.includes(occ.key))
        found.push(occ.key);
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
  const hasStreetOrPostcode = /\b(?:street|road|triq|triqiet|avenue|lane|square|place|hill|bay road|misra[ħh]|xatt|telg[ħh]a|da[ħh]la|trejqa|passa[ġg][ġg]|pjazza|vjal|sqaq|trejqet|rampa|terrace)\b/i.test(text)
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

