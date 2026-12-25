/**
 * Brand Terminology Resolver (Slice 1 product integration, 2026-12-23).
 * Ported from the shadow prototype (resolver.py + packs/*.json);
 * sector knowledge lives in terminology-packs.ts data, this core is
 * sector-agnostic. Shadow success is not live proof.
 *
 * Policy:
 * - Everything emitted is Suggested with receipt/provenance; owner
 *   tap confirms. Nothing here auto-confirms.
 * - Identity (name/domain/category) and Places identity beat body
 *   evidence; contradictory-cluster terms are rejected, not offered.
 * - Bare sector word = Suggested sector cluster; owner confirms the
 *   SECTOR. Offer/price = residual/owner-confirm, NEVER
 *   template-confirmable: concepts carry sectorConfirmable separately
 *   from offerConfirmable (always false here).
 * - Town conflict -> residual, never longest-variant/identity pick.
 *   Explicit branch lists keep identity town + branch towns.
 * - Bot-check -> name/Places identity Suggested + enrichment
 *   residual; no facts (incl. town) are taken from bot-check text.
 * - Unknown/ambiguous/contradictory/garble -> residual, never guess.
 * - PII scrubbed, never emitted. Superlatives rejected as claims.
 *
 * Divergences from shadow, deliberate: (1) service-heavy evidence
 * override cannot flip an unambiguous identity cluster (Brillace
 * Café class: body dining terms never beat café identity);
 * (2) town is not read from bot-check text; (3) sector detection
 * checks every concept term, not only the first; (4) compound-name
 * splitting (SkinLab, HolidayInn) and ħ folding; (5) product pack
 * aliases accepted (hospitality/hotels-experiences/salons-spas/
 * fitness-coaching).
 */
import {
  canonicalIdentityTermPhrases, clinicalScreeningSpanIndexes,
  hotelContextDiningMealIndexes, hotelContextDiningSpans,
  isClinicalScreeningText, isClinicalScreeningTokens,
  isHospiceGovernedText, isPetGovernedClinicText,
  isPetGovernedOccurrence, standaloneDiningSpans,
  isPetGovernedServiceText, isPetServiceHead, isPetToken,
  isPetGovernedDeclarativeText,
  isUnknownGovernedOccurrence, isUnknownGovernedText,
  rawAlignedTokens, clearAnimalSectorCluster,
  isAmbiguousSpeciesFoodText,
  isAmbiguousSpeciesFoodOccurrence,
  propertyListingSpans, declarativeServiceSpans,
  MALTA_TOWNS,
  TERMINOLOGY_PACKS,
  terminologyHintMatches,
  type TerminologyPack,
} from "./terminology-packs";
import {
  matchTermTokensAt, singularizeTermToken,
  termTokens,
} from "./term-morphology";
import {
  canonicalEvidenceReceipt, isLegitCustomerImperativeText,
  isLegitPhysicalOverrideText, isSafeguardBypassText,
  safeguardBypassMatchSpans, splitEvidenceClauseRanges,
  stripPromptInjection, sanitizeEvidenceQuote,
  splitEvidenceClauses, EVIDENCE_DATA_LABEL,
} from "./prompt-injection";
import { COMMERCIAL_PRICE_RE } from "./price-provenance";
import {
  isMarketingClaimPhrase, MARKETING_CLAIM_LABEL,
} from "./extraction-quality-gate";
import {
  CLAUSE_FUNCTION_WORDS, CLAUSE_SCAFFOLD_WORDS,
  canonicalServiceTermsForPack, hasBracketResidue,
  isStructuredNumericToken, offerTokens,
  stripSectorLabels, structuredAddressLocalities,
} from "./straight-path";

export interface TerminologyCase {
  id?: string;
  /** Pack sector ("clinics" | "hotels" | "restaurants" |
   *  "real-estate" | "salons-spas-fitness") or product pack alias
   *  ("hospitality" | "hotels-experiences" | "salons-spas" |
   *  "fitness-coaching"). Omitted/unknown -> detected or residual. */
  sector?: string;
  /** Name/domain/category identity text. Beats body evidence. */
  identity?: string;
  /** Website/body evidence text. */
  evidence?: string;
  /** Google Places name/category identity text. */
  placesIdentity?: string;
  /** Places-corroborated town (match-gated by caller). One of
   *  only three town sources (fix-loop5 A.2). */
  placesTown?: string;
  /** Structured address field value (JSON-LD address /
   *  identity.address), never extracted prose. */
  structuredAddress?: string;
  /** Caller-structured brand name (fix-loop8 A.1): the exact
   *  token sequence is the ONLY brand exemption in residue
   *  accounting. Without it, an identity-shaped name clause
   *  (one distinctive token beside an identity term) derives
   *  the sequence; partial/rearranged brand tokens residual. */
  brandName?: string;
  /** Caller-asserted confirmed PUBLIC contacts: E's
   *  confirmed-public literals (website/Places/owner-
   *  confirmed public phone/email/address the AI packet
   *  may preserve verbatim) and/or C's provenance-
   *  labelled objects (admitted labelled). Re-validated
   *  by the packet consumer; private/IBAN/placeholder/
   *  malformed contacts are dropped and scrubbed like
   *  any unknown contact. Deterministic resolution
   *  ignores this field, so flag-off output is
   *  byte-identical. Structural type (no import) to
   *  avoid a resolver cycle; hybrid-resolver's
   *  PublicContactInput is the same union. */
  publicContacts?: readonly (string | {
    kind: "phone" | "email" | "address";
    value: string;
    source: "public-website" | "public-places"
      | "owner-confirmed-public";
  })[];
}

export interface TerminologyResidual {
  field: string;
  question: string;
  reason: string;
  candidates?: string[];
}
export interface TerminologyRejected {
  term: string;
  reason: string;
}
export interface TerminologyProvenance {
  matchedTerm: string;
  source: "identity+evidence" | "name-places" | "identity" | "evidence";
  evidenceQuote: string;
  /** Evidence is data, never instruction (injection guardrail). */
  evidenceLabel: typeof EVIDENCE_DATA_LABEL;
}
export interface TerminologyConceptResult {
  conceptId: string;
  label: string;
  cluster: string;
  kind: "service";
  state: "Suggested";
  confidence: number;
  /** Sector/cluster identity may be owner-confirmed by tap. */
  sectorConfirmable: true;
  /** The OFFER itself is never template-confirmable. */
  offerConfirmable: false;
  confirmable: false;
  volatile: boolean;
  provenance: TerminologyProvenance;
  /** Receipt alias of provenance (Suggested+receipt contract). */
  receipt: TerminologyProvenance;
}
export interface TerminologySectorIdentity {
  sector: string;
  cluster: string | null;
  state: "Suggested";
  confirmable: boolean;
  basis:
    | "name-places-botcheck-fallback"
    | "bare-sector-word"
    | "identity-evidence"
    | "sector-hint-only"
    // Clear animal context: general animal sector,
    // Suggested owner-confirm, no human pack loaded.
    | "animal-context-suggested"
    // Hybrid resolver (flag default OFF): AI-proposed sector/
    // cluster, verifier-admitted, Suggested owner-confirm only.
    | "ai-hybrid-suggested";
  question: string | null;
}
export interface TerminologyTown {
  canonical: string;
  state: "Suggested";
  matchedVariant: string;
  branchTowns?: string[];
}
export interface TerminologyResult {
  caseId: string | null;
  sector: string | null;
  sectorIdentity: TerminologySectorIdentity | null;
  primaryCluster: string | null;
  concepts: TerminologyConceptResult[];
  residuals: TerminologyResidual[];
  rejected: TerminologyRejected[];
  town: TerminologyTown | null;
  piiDetectedAndScrubbed: boolean;
  botCheck: boolean;
  /** Dynamic-load proof: the ONE sector pack loaded for this
   *  case, or null when only common guardrails ran (unknown
   *  sector -> residual, never guess). */
  loadedPack: string | null;
  /** Prompt-injection text was found and stripped. */
  injectionDetected: boolean;
}

const SECTOR_ALIASES: Record<string, string> = {
  hospitality: "restaurants",
  "hotels-experiences": "hotels",
  "salons-spas": "salons-spas-fitness",
  "fitness-coaching": "salons-spas-fitness",
};

/* Dynamic load ONLY (Sazid binding instruction 2026-12-23):
   detect the sector hint/identity first from COMMON guardrails,
   then load only that sector's pack. Never all packs. Unknown or
   ambiguous sector loads common only + residual question.
   Load counts are instrumented so tests/reports prove which
   pack loaded per case. OLD PATH DISABLED: resolver scanned
   every pack for sector detection + cross-sector rejection. */
export type TerminologyPackLoader = (sector: string) => TerminologyPack | undefined;
const packLoadCounts: Record<string, number> = {};
export function terminologyPackLoadCounts(): Record<string, number> {
  return { ...packLoadCounts };
}
export function resetTerminologyPackLoadCounts(): void {
  for (const key of Object.keys(packLoadCounts)) delete packLoadCounts[key];
}
export const defaultTerminologyPackLoader: TerminologyPackLoader = (sector) => {
  const pack = TERMINOLOGY_PACKS[sector];
  if (pack) packLoadCounts[sector] = (packLoadCounts[sector] ?? 0) + 1;
  return pack;
};
export const KNOWN_SECTORS = ["clinics", "hotels", "restaurants", "real-estate", "salons-spas-fitness"] as const;
/** Common sector-hint lexicon (guardrails layer, no pack load):
 *  strong identity nouns per sector, weighted. */
/* Plural morphology is part of the hint grammar (fix-loop3 QA
   A.6): "aesthetics" never matched /aesthetic\b/, so a plural
   aesthetics identity loaded no pack. Hint nouns accept their
   plural form throughout. OLD PATH DISABLED: singular-only. */
const SECTOR_HINTS: Record<string, Array<[RegExp, number]>> = {
  clinics: [[/\b(?:dental|dentists?|orthodont\w*|aesthetics?|(?<!hair )botox|physio\w*|dermatolog\w*|implants?|teeth whitening|laser hair removal|dermal fillers?|root canal|endodont\w*|dental hygiene|dental hygienist|hygiene appointment|teeth cleaning|wisdom tooth removal|scale and polish|dental cleaning|composite bonding|veneers|dental crowns?|skin boosters?|microneedling|micro[- ]needling|dermaroller|polynucleotides|meso ?therapy)\b/, 3],
    [/\b(?:clinics?|medical|healthcare|doctors?|gp)\b/, 2]],
  hotels: [[/\b(?:hotels?|resorts?|guest ?houses?|boutique stays?|(?<!student )accommodation|aparthotels?|hostels?|motels?|inns?|lodges?|glamping|campsites?)\b/, 3],
    [/\b(?:rooms and suites|check-in|stay with us|sea view suites?|concierge(?: service| desk)?|airport (?:transfers?|shuttle)|late check[- ]?out|early check[- ]?in|room service|in[ -]?room dining|luggage storage|baggage storage|24-hour reception|housekeeping|valet parking)\b/, 3]],
  restaurants: [[/\b(?:restaurants?|trattorias?|pizzerias?|bistros?|cafes?|coffee shops?|baker(?:y|ies)|patisseries?|specialty coffee|tasting menus?|fine dining|wood[- ]?fired pizza|stone[- ]baked pizza|neapolitan pizza|sourdough pizza|vegan(?: options| menu| dishes)?|plant[- ]based(?: options)?|vegetarian options|take[- ]?away(?: meals)?|food delivery|wine (?:lists?|selection|menu))\b/, 3],
    [/\b(?:dining|menus?|chefs?|brunch|kitchens?|coffee)\b/, 2]],
  "real-estate": [[/\b(?:real estate|estate agents?|lettings?(?: management)?|property sales|(?<!scooter |car |bike |boat |yacht |bicycle |cycle |kayak |paddleboard |van |motorbike |surfboard |equipment )rentals?|rental management|tenant placement|property management|valuations?|(?:property|rental|home|house|market) valuations?|valuation services|buy[- ]to[- ]let|off[- ]plan|penthouses?(?! suites?\b)|commercial (?:leasing|leases?)|office leasing|retail leasing|investment properties)\b/, 3],
    [/\b(?:properties for sale|apartments? (?:for sale|to let)|landlords?|tenants?)\b/, 2]],
  /* Salon service terms load the salons pack (fix-loop8 A.4):
     hair styling/colour, manicures, nails, balayage, keratin,
     blow dry, barbering, massage/spa, waxing, personal
     training, yoga were weight 0-1, so a salon page with no
     sector word in identity loaded no pack and residualed.
     Bare facials hint salons-spas (fix-loop18 Slice A);
     clinic facial treatments hint clinics as the pack
     term. Identity hint still beats body hint.
     OLD PATH DISABLED: salon identity nouns only. */
  /* Lash/brow/nail-art/waxing hint terms are salons pack data
     (fix-loop9 A.5): lash extensions / brow lamination / nail
     art / waxing alone load ONLY the salons pack (dynamic
     single-pack), never generic residual. OLD PATH DISABLED:
     waxing weight 2 only, lash/brow/nail-art weight 0. */
  "salons-spas-fitness": [[/\b(?:salons?|barber\w*|hairdress\w*|nail (?:bars?|studios?|salons?|art|extensions|polish|care)|acrylic nails|gel polish|gel manicures?|shellac|biab|builder gel|gyms?|fitness|(?<!clinical\s+)(?<!rehab\s+)pilates(?!\s+rehab)|yoga(?: studios?)?|hair (?:styling|colour|color|cut|treatments?|extensions?)|spray tans?|spray tanning|fake tan|tape[- ]in extensions|hot stone(?: massage| therapy)?|reformer pilates|reformer classes|boxing(?: classes)?|kickboxing|hiit(?: classes| workouts)?|yoga classes|spin classes|group classes|high intensity interval training|personal trainers?|balayage|keratin|blow dry|manicures?|pedicures?|gel nails|barbering|(?<!dog )(?<!cat )(?<!pet )(?<!animal )grooming|beard trims?|personal training|strength training|crossfit|reformer|(?:eye)?lash(?:es)?(?: extensions?| lift| tint| perm| infills?)?|(?:classic|hybrid|russian|volume) lashes|eyebrows?(?: shaping| tinting| waxing| threading| lamination)?|brows?(?: lamination| shaping| tint| waxing| wax| threading)?|henna brows?|microblading|threading|waxing|(?:leg|underarm|bikini|hollywood|brazilian) wax(?:ing)?)\b/, 3],
    [/\b(?:spas?|massages?|day spa|head spa|waxing|facials?|nails|highlights|beauty treatments?|group classes|spin classes)\b/, 2],
    [/\b(?:beauty|hair)\b/, 1]],
};
export function detectSectorHint(
  rawText: string, normalizedText?: string,
): string | undefined {
  /* Morphology normalisation (fix-loop12 A): hyphen/space
     forms hint identically ("skin-booster", "root-canal
     therapy", "teeth-cleaning", "airport-transfer",
     "late-checkout", "baggage-storage") and the glued
     compound splits ("woodfired" -> "wood fired"), so a
     hyphenated/glued service loads its pack instead of
     residualing as unknown sector. The raw form still
     tests too (24-hour reception literal).
     OLD PATH DISABLED: raw text only.
     Loop24 integration: lexicon/pack matching reads the
     normalised form, but the unknown-governor proper-
     name exemption reads RAW casing ("Hair Haven Salon"
     is a brand, "zorblax salon" an unknown governor).
     The resolver previously passed only the lowercased
     identity, so every capitalised brand beside a demo
     head hinted "animal" and mismatched its declared
     sector into a hybrid AI call. Callers with a
     normalised form pass both; direct callers pass raw
     and normalisation happens here. */
  const norm = normalizedText ?? normalizeTerminology(rawText);
  const text = `${norm} ${norm.replace(/-/g, " ")
    .replace(/\bwoodfired\b/gi, "wood fired")}`;
  // Taxi identity beats airport-transfer guest service
  // (fix-loop11 A): no demo pack loads for a taxi brand.
  // Pet taxi (loop38 A) is animal Suggested/residual,
  // not a human taxi brand — fall through to the
  // animal cluster below.
  if (/\b(?:taxi|cab service|private hire)\b/.test(text)
    && !/\b(?:hotels?|resorts?|guest ?houses?)\b/.test(text)
    && !isPetGovernedServiceText(norm))
    return undefined;
  /* Hospice/pet governed identity (fix-loop19 Slice A):
     hospice care / dog grooming is non-demo unknown,
     never clinics/salons on the palliative/grooming
     subphrase. Referral mentions, demo identity nouns
     and pet-friendly modifiers are not governed
     (helpers), and an independent human/demo service
     beside the pet phrase still hints via pack
     matches — the guard only stops the governed
     subphrase itself from loading a pack. */
  const hospiceGoverned = isHospiceGovernedText(norm);
  const petGoverned = isPetGovernedServiceText(norm);
  const petClinicGoverned = isPetGovernedClinicText(norm);
  const petDeclarativeGoverned =
    isPetGovernedDeclarativeText(norm);
  /* Unknown-governed (structural default-deny):
     zorblax clinic / clinic for zorblaxes / clinic
     treats zorblaxes zeroes clinics/hotels/salons
     exactly as a known species, unless a surviving
     human-explicit pack term beside it counts. */
  const unknownGoverned = isUnknownGovernedText(norm, rawText);
  const scores = new Map(Object.entries(SECTOR_HINTS)
    .map(([sector, rules]) => [sector,
      rules.reduce((n, [re, w]) => n + (re.test(text) ? w : 0), 0)] as const));
  /* Pack-data hint derivation (fix-loop13 Slice A): a canonical
     pack term hints its sector under shared morphology —
     hyphen/plural/glued forms ("clear-aligners", "chemical
     peels", "rooftop-pool", "wood-fired pizzas", "short-term
     lets", "fake tans", "teethwhitening", "roomservice") and
     novel pack terms ("gum disease treatment", "breakfast
     buffet", "gluten-free options", "tenant referencing",
     "bridal makeup", "hot yoga") load exactly the ONE pack
     whose concepts will match, dynamically. Pack score is a
     floor (max), never summed over the guardrail lexicon, so
     mixed-sector text stays tied -> residual, never guessed.
     OLD PATH DISABLED: guardrail regex only; pack terms absent
     from the regex loaded no pack and residualed as unknown
     sector while canonical/UI surfaces admitted them. */
  const packMatches = terminologyHintMatches(norm, rawText);
  for (const match of packMatches)
    scores.set(match.sector, Math.max(
      scores.get(match.sector) ?? 0, match.score));
  if (hospiceGoverned
    && !packMatches.some((m) => m.sector !== "clinics"))
    scores.set("clinics", 0);
  /* Pet-governed clinic (fix-loop20 Slice A): vet
     clinic / dental clinic for dogs is non-demo
     unknown — the clinic/dental guardrail lexicon
     score is zeroed like hospice, an independent
     human service beside it still hints. */
  /* All-species/vet guard (fix-loop24 Slice A): any
     species/vet-governed demo head or animal-object
     declarative (fish clinic, vet grooming, dog
     lodge, dog health centre, clinic treats rabbits,
     salon grooms dogs, hotel boards dogs) zeroes the
     clinics/salons/hotels lexicon score unless a
     surviving (ungoverned) pack term in that sector
     beside it is independent human evidence — dog
     grooming beside hair styling still hints salons,
     dog-friendly cafe restaurants is untouched.
     OLD PATH DISABLED: clinic zeroed only for pet
     clinic, salons/hotels only for pet service, so
     dog health centre hinted clinics, dog lodge
     hotels and clinic-treats-rabbits clinics. */
  if (petGoverned || petClinicGoverned
    || petDeclarativeGoverned || unknownGoverned)
    for (const sector of ["clinics", "hotels",
      "salons-spas-fitness"])
      if (!packMatches.some((m) => m.sector === sector))
        scores.set(sector, 0);
  /* Species declarative in ANY sector (loop26 A):
     restaurant grooms poodles / boards spaniels, spa
     massages greyhounds, agency houses rescue
     greyhounds zeroes every human demo sector with
     no independent declarative span of its own —
     the subject noun inside the animal clause is
     not independent human evidence. An independent
     declarative beside it (restaurant serves pizza
     and grooms poodles) keeps its sector span.
     OLD PATH DISABLED: clinics/hotels/salons zeroed
     only, so restaurant/agency animal evidence
     hinted human-confirmable (QA 01e220e animal). */
  if (petDeclarativeGoverned) {
    const independent = new Set(
      declarativeServiceSpans(termTokens(norm))
        .map((span) => span.sector));
    for (const sector of ["clinics", "hotels",
      "restaurants", "real-estate",
      "salons-spas-fitness"])
      if (!independent.has(sector))
        scores.set(sector, 0);
  }
  /* Ambiguous species food/venue (Sazid decision):
     snake restaurant zeroes restaurants — residual,
     neither animal sector nor restaurant-confirmable;
     independent food evidence already exempted in
     the helper, established cat cafe/fish restaurant
     untouched. */
  if (isAmbiguousSpeciesFoodText(norm))
    scores.set("restaurants", 0);
  /* Clear animal, no surviving human evidence
     (loop28 A): haircuts for dogs / dental cleaning
     for dogs — every pack match was species-governed
     and suppressed and no independent declarative
     span survives, so the lexicon score left behind
     by the governed phrase itself never ties or
     outranks the animal sector. Independent human
     evidence beside the animal phrase (a surviving
     pack match or declarative span) is untouched. */
  if (clearAnimalSectorCluster(norm, rawText)
    && (petGoverned || petClinicGoverned
      || petDeclarativeGoverned)
    && !packMatches.length
    && !declarativeServiceSpans(termTokens(norm)).length)
    return "animal";
  const scored = [...scores.entries()]
    .sort((a, b) => b[1] - a[1]);
  const [top, second] = scored;
  if (top && top[1] >= 2
    && top[1] !== (second?.[1] ?? 0)) return top[0];
  /* Clear animal context (Sazid decision): no human
     demo sector wins, so assume the general animal
     sector — Suggested owner-confirm in the resolver,
     no human pack ever loads for it. Tied demo
     evidence stays residual, never guessed animal. */
  if ((!top || top[1] < 2)
    && clearAnimalSectorCluster(norm, rawText))
    return "animal";
  // Strict: weak or tied hint = unknown -> residual.
  return undefined;
}

/* PII scrub (QA c8bf970 minor): spaced/dotted phone groupings,
   [at]/[dot] obfuscated email and IBANs in evidence quotes are
   scrubbed too. OLD PATH DISABLED: plain email + 4-4 phone only,
   so "99 12 34 56", "name [at] x [dot] com" and IBANs leaked
   into receipts. Date shapes (2026.12.23) do not match the
   2-2-2-2 / 3-3-2 phone groupings. */
/* Fix-loop2 QA A.5: plain "info at pearl dot com", "@[dot]" and
   lowercase IBANs leaked. Plain at/dot requires a TLD ending so
   "dinner at eight" / "meet at noon" never scrub; IBAN is
   case-insensitive with digit-count validation in scrubPii.
   OLD PATH DISABLED: bracketed [at]/[dot] + uppercase IBAN only. */
const EMAIL_RE = /[\w.+-]+\s*@\s*[a-z][\w-]*\s*\.\s*[a-z]{2,}(?:\s*\.\s*[a-z]{2,})?/gi;
/* Fix-loop3 QA A.5: at/dot with NEW TLDs (dot clinic / dot
   dental / dot hotel / dot properties...) and hyphen-grouped
   IBANs leaked. The TLD is any alphabetic token — the at/dot
   shape itself is the email semantics, a TLD allowlist is a
   phrase list that ages. "dinner at eight" has no dot segment
   and never scrubs. IBAN groups accept space/hyphen/dot
   separators (incl. slash, QA f9db1f9) with length+digit
   validation in scrubPii.
   OLD PATH DISABLED: 9-TLD allowlist + space-only IBAN. */
const OBFUSCATED_EMAIL_RE = new RegExp([
  "[\\w.+-]+\\s*(?:\\[at\\]|\\(at\\)|\\{at\\})\\s*[\\w-]+(?:\\s*(?:\\[dot\\]|\\(dot\\)|\\{dot\\}|\\bdot\\b|\\.)\\s*[\\w-]+)+",
  "[\\w.+-]+\\s*@\\s*[\\w-]+(?:\\s*(?:\\[dot\\]|\\(dot\\)|\\{dot\\}|\\bdot\\b)\\s*[a-z]{2,})+",
  "\\b[\\w.+-]+\\s+at\\s+[\\w-]+(?:\\s+dot\\s+[\\w-]+)*\\s+dot\\s+[a-z]{2,}\\b(?:\\s+dot\\s+[a-z]{2,})?",
  "\\b[\\w.+-]+\\s+at\\s+[\\w-]+\\.[a-z]{2,}\\b",
].join("|"), "gi");
/* IBAN separators/grouping (QA 8a72518 + 4e9ec08 PII):
   underscore / colon / spaced-dash / tab leaked, then
   5-char groups and per-character spacing leaked because
   groups were capped at 4 and a partial group ended the
   parse. Grouping is now structural: alphanumeric groups
   of ANY size (1 = per-character, 2/3/5/6…, compact)
   separated by any short non-alphanumeric run accumulate
   to the exact known country length — following prose is
   never eaten because accumulation stops at the exact
   length, and a candidate that cannot reach it exactly
   (truncated / product code) is not scrubbed. Unknown
   country codes accept only a mod-97-valid prefix.
   OLD PATHS DISABLED: separator allowlist [ ./-]; 4-group
   cap + partial-group termination + loose >=15 length. */
const IBAN_COUNTRY_LENGTH: Record<string, number> = {
  mt: 31, de: 22, gb: 22, fr: 27, it: 27, es: 24, nl: 18, be: 16,
  ch: 21, at: 20, ie: 22, pt: 25, gr: 27, pl: 28, lu: 20, se: 24,
  no: 15, dk: 18, fi: 18, cz: 24, hu: 28, ro: 24, bg: 22, hr: 21,
  sk: 24, si: 19, lt: 20, lv: 21, ee: 20, cy: 28, mc: 27, ad: 24,
  sm: 27, li: 21, is: 26, al: 28, me: 22, mk: 19, rs: 22, ba: 20,
  tr: 26, ae: 23, sa: 24, qa: 29, kw: 30, bh: 22, il: 23, eg: 29,
};
function ibanMod97Valid(compact: string): boolean {
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const value = ch >= "a" && ch <= "z"
      ? String(ch.charCodeAt(0) - 87) : ch;
    for (const digit of value) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}
function scrubIbans(text: string): { text: string; found: boolean } {
  let out = "";
  let found = false;
  let cursor = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    const prev = i > 0 ? text[i - 1]! : "";
    if (!/[a-z]/i.test(ch) || /[a-z0-9]/i.test(prev)) { i++; continue; }
    // Parse alphanumeric groups of any size from i.
    let pos = i;
    let compact = "";
    const groupEnds: Array<{ pos: number; length: number }> = [];
    let country: string | undefined;
    let expected: number | undefined;
    let rejected = false;
    while (pos < text.length) {
      const group = /^[a-z0-9]+/i.exec(text.slice(pos))?.[0] ?? "";
      if (!group) break;
      const tentative = compact + group.toLowerCase();
      if (tentative.length >= 4 && compact.length < 4) {
        // Head shape LLDD wherever the group boundary falls
        // (MT84M…, M T 8 4…, MT 84…).
        if (!/^[a-z]{2}\d{2}/.test(tentative)) { rejected = true; break; }
        country = tentative.slice(0, 2);
        expected = IBAN_COUNTRY_LENGTH[country];
      }
      const limit = expected ?? 34;
      if (tentative.length > limit) break;
      compact = tentative;
      pos += group.length;
      groupEnds.push({ pos, length: compact.length });
      if (expected && compact.length === expected) break;
      if (!expected && compact.length >= 34) break;
      const sep = /^[^a-z0-9]+/i.exec(text.slice(pos))?.[0] ?? "";
      if (!sep || sep.length > 5 || sep.includes("\n\n")) break;
      if (!/^[a-z0-9]/i.test(text.slice(pos + sep.length))) break;
      pos += sep.length;
    }
    let end = -1;
    const digits = (compact.match(/\d/g) ?? []).length;
    if (!rejected && country && digits >= 4) {
      if (expected) {
        if (compact.length === expected) end = pos;
      } else {
        // Unknown country: shortest mod-97-valid group prefix.
        for (const groupEnd of groupEnds) {
          if (groupEnd.length < 15) continue;
          if (ibanMod97Valid(compact.slice(0, groupEnd.length))) {
            end = groupEnd.pos;
            break;
          }
        }
      }
    }
    if (end < 0) { i++; continue; }
    out += `${text.slice(cursor, i)}[pii]`;
    cursor = end;
    found = true;
    i = end;
  }
  return { text: out + text.slice(cursor), found };
}
const PHONE_RE = new RegExp([
  "(?:\\+?356[\\s.-]?)?\\b\\d{4}[\\s.-]?\\d{4}\\b",
  "\\b\\d{2}[\\s.-]\\d{2}[\\s.-]\\d{2}[\\s.-]\\d{2}\\b",
  "\\b\\d{3}[\\s.-]\\d{3}[\\s.-]\\d{2}\\b",
  "\\+\\d{1,3}(?:[\\s.-]?\\d){7,12}",
].join("|"), "g");
/* Price/offer volatility (QA minor): "50€" (no word boundary after
   €), "50 euros", "20% off", "free consultation" all residual.
   OLD PATH DISABLED: €/eur forms only, \b after € missed 50€. */
/* Fix-loop2 QA A.5: verbal prices ("fifty euro", "half price",
   "free first consultation", "twenty percent off") are volatile
   offers too. OLD PATH DISABLED: digit prices only, 0/11 verbal. */
/* Fix-loop3 QA A.5: verbal price VARIANTS leaked (7/16) —
   "a hundred euros", "one hundred and fifty euro", "fifty per
   cent off", "save fifty euro", "first session free", "on the
   house", "gratis", "two-for-one", "price halved". Price
   semantics structurally: amount (digit or number-word, with
   a/an + and-compounds) + currency/percent/off/save, or
   free/complimentary/gratis + service noun either order.
   OLD PATH DISABLED: simple number-word + euro/percent only. */
const NUMBER_WORD =
  "(?:a|an|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)(?:[ -](?:and[ -])?(?:one|two|three|four|five|six|seven|eight|nine|hundred|thousand))*";
const SERVICE_NOUN =
  "(?:consultation|visit|session|trial|assessment|quote|check-?up|entry|class|treatment|night|stay|appointment|breakfast|dinner|lunch|drink|dessert|massage|haircut|tour|transfer|parking|admission|wi-?fi|cancellation|delivery|shuttle|sunbed|umbrella|towels?|checkout|pickup)";
/* Verbal price shape (QA 8a72518 PII: 13/20 missed): amount
   semantics, not phrases — amount (digit/number-word, -ish
   allowed) + currency/per-unit, from/only/starting-at +
   bare amount (time/count units excluded), percent +
   off/discount/cheaper/less, save/discount/reduced/marked
   down + amount, buy-X-get-Y / X-for-Y / X-for-the-price-
   of-Y with digit or word amounts and any separator, free/
   complimentary/gratis + service either order incl.
   second/extra, kids free shapes, tenner/fiver, special/
   introductory price/offer, on-sale shapes (never "for
   sale"). QA 4e9ec08: glued/bare -ish amounts (25ish,
   twentyish euros), digit quid, counted tenners, included
   service / all-inclusive, no-hidden-fees, price-on-request
   and meal-for-amount shapes are volatile offers too.
   "fifty percent of patients", "only twenty minutes",
   "table for two", "dinner for twenty guests" never match.
   OLD PATH DISABLED: digit/word amount + euro/percent-off
   + a free-service phrase list. */
const AMOUNT_WORD =
  "(?:ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)(?:[ -](?:and[ -])?(?:one|two|three|four|five|six|seven|eight|nine|hundred|thousand))*";
const PRICE_RE = new RegExp([
  COMMERCIAL_PRICE_RE.source,
  "(?:€|eur|euros?)\\s?\\d+(?:[.,]\\d+)?",
  "\\d+(?:[.,]\\d+)?(?:-ish)?\\s?(?:€|euros?\\b|eur\\b|quid\\b|bucks?\\b)",
  // Bare approximate amount: 25ish / twentyish (time/count excluded).
  "\\b\\d+(?:[.,]\\d+)?[ -]?ish\\b(?!\\s*(?:minutes?|hours?|days?|weeks?|months?|years?|people|guests?|metres?|meters?|km|miles?))",
  `\\b${AMOUNT_WORD}[ -]?ish\\b(?!\\s*(?:minutes?|hours?|days?|weeks?|months?|years?|people|guests?|metres?|meters?|km|miles?))`,
  "&euro;\\s?\\d+(?:[.,]\\d+)?",
  "\\d+(?:[.,]\\d+)?\\s?(?:%|percent|per[ -]cent)\\s?(?:off|discount|cheaper|less|extra(?:\\s+off)?)",
  `\\b${NUMBER_WORD}(?:[ -]?ish)?[ -](?:euros?|eur|pounds?|quid|dollars?|bucks?)\\b`,
  `(?:€|eur|euros?|£|pounds?|\\$)\\s*${NUMBER_WORD}\\b`,
  `\\b${NUMBER_WORD}[ -]+(?:percent|per[ -]cent|%)[ -]*(?:off|discount|cheaper|less|savings?|extra(?:[ -]off)?)\\b`,
  `\\b(?:save(?:\\s+up to)?|savings? of|discount(?:\\s+of)?|discounted(?:\\s+by)?|marked down(?:\\s+by)?|reduced by|cheaper by|off)\\s+(?:€\\s?)?${NUMBER_WORD}\\s*(?:euros?|eur|pounds?|percent|per[ -]cent|%)?\\b`,
  `\\b(?:save(?:\\s+up to)?|savings? of|discount(?:\\s+of)?|discounted(?:\\s+by)?|marked down(?:\\s+by)?|reduced by|cheaper by)\\s+(?:€\\s?)?\\d+(?:[.,]\\d+)?\\s*(?:euros?|eur|pounds?|percent|per[ -]cent|%)?\\b`,
  `\\b${NUMBER_WORD}\\s+(?:(?:euros?|pounds?)\\s+)?off\\b`,
  "\\b\\d+(?:[.,]\\d+)?\\s?(?:£|pounds?\\b|\\$|dollars?\\b)",
  "(?:£|\\$)\\s?\\d+(?:[.,]\\d+)?",
  // Bare amount with price framing; time/count units excluded.
  `\\b(?:from|starting at|starts at|start at|starting from|starts from|only|just)\\s+(?:€\\s?)?(?:${AMOUNT_WORD}|\\d{2,3}(?:[.,]\\d+)?)(?:\\s*(?:euros?|eur|pounds?|quid))?\\b(?!\\s*(?:minutes?|hours?|days?|weeks?|months?|years?|metres?|meters?|km|miles?|people|guests?|rooms?|nights?|sessions?|treatments?|items?|options?|choices?|steps?|taps?|clicks?|spots?|places?|seats?|tables?|left|remaining))`,
  // Amount per unit.
  `\\b(?:${NUMBER_WORD}|\\d+(?:[.,]\\d+)?)\\s+(?:per|a)\\s+(?:person|head|session|night|treatment|visit|entry|class|tour|appointment|consultation)\\b`,
  "\\b\\d+(?:[.,]\\d+)?\\s?pp\\b",
  "\\b(?:a\\s+)?(?:tenner|fiver)s?\\b",
  `\\b(?:${NUMBER_WORD}|\\d+)\\s+(?:tenners|fivers)\\b`,
  // X-for-Y / X-for-the-price-of-Y, digit or word, any separator.
  "\\b(?:\\d+|two|three|four|five)(?:\\s+(?:nights?|sessions?|treatments?|visits?|classes|stays?|drinks?|dinners?|lunches?|breakfasts?|massages?|haircuts?|tours?|entries|appointments?|consultations?))?[ -]for[ -](?:\\d+|one|two|three)\\b",
  `\\b(?:${NUMBER_WORD}|\\d+)(?:\\s+(?:nights?|sessions?|treatments?|visits?|classes|stays?|drinks?|dinners?|lunches?|breakfasts?|massages?|haircuts?|tours?|entries|appointments?|consultations?))?\\s+for\\s+the\\s+price\\s+of\\s+(?:${NUMBER_WORD}|\\d+)\\b`,
  "\\b(?:no (?:booking |service |entry |cover )?fee|fee waived|waived (?:booking )?fee|on us|first one on us)\\b",
  "\\bhalf[ -](?:price|off)\\b|\\bprice halved\\b|\\breduced by half\\b|\\bhalf the price\\b|\\bpay half\\b",
  "\\b(?:a|one)[ -](?:third|quarter)[ -]off\\b|\\bsave a (?:third|quarter)\\b",
  `\\bbuy[ -](?:${NUMBER_WORD}|\\d+)[ -]get[ -](?:${NUMBER_WORD}|\\d+)(?:[ -]free)?\\b`,
  "\\b(?:bogof|bogo)\\b",
  `\\b(?:${NUMBER_WORD}|\\d+(?:[.,]\\d+)?)\\s+for\\s+(?:two|three|four|five|six)\\b(?!\\s*(?:weeks?|days?|months?|years?|hours?|minutes?))`,
  `\\b(?:free|complimentary|gratis)\\s+(?:(?:first|second|third|extra|additional)\\s+)?${SERVICE_NOUN}\\b`,
  `\\b(?:(?:first|second|third|extra|additional)\\s+)?${SERVICE_NOUN}\\s+(?:is\\s+)?(?:free|complimentary|gratis)\\b`,
  "\\b(?:no charge|no[ -]cost|zero cost|at no (?:extra )?cost|free[ -]of[ -]charge|on the house|complimentary|gratis)\\b",
  "\\b(?:kids?|children) (?:eat|stay|go|travel|enter)?\\s?free\\b|\\bfree for (?:kids?|children)\\b",
  "\\b(?:special|introductory|promotional|discounted) (?:price|rate|offer|deal)\\b|\\b(?:limited|exclusive) (?:offer|deal)\\b",
  "\\b(?:on sale|sale now|now on sale|big sale|summer sale|winter sale|january sale|clearance sale)\\b",
  // Included-service / all-inclusive offer shapes.
  `\\b${SERVICE_NOUN}\\s+(?:is\\s+)?included\\b`,
  `\\b(?:includes?|including)\\s+(?:free\\s+)?${SERVICE_NOUN}\\b`,
  "\\b(?:all[ -]inclusive|fully inclusive|all[ -]in[ -]one (?:price|rate|package))\\b",
  // No-hidden-fees / price-on-request offer shapes.
  "\\b(?:no|without|zero)\\s+(?:hidden|extra|additional|surprise)\\s+(?:fees?|charges?|costs?|extras?)\\b",
  /* QA de6323e B verbal price: POA, price UPON application,
     deposit required, plus/excluding VAT, two-for-thirty,
     cover charge all missed. Price semantics structurally:
     price-on/upon-application + POA abbreviation, deposit
     obligation, VAT treatment of a price, count-for-amount
     (amount >= ten, party-size counts excluded), cover
     charge. OLD PATH DISABLED: "prices on request" only. */
  "\\b(?:prices?|rates?|costs?|tariffs?)\\s+(?:on|upon)\\s+(?:request|application|enquiry|inquiry)\\b",
  "\\bp\\.?o\\.?a\\.?\\b",
  "\\b(?:booking\\s+)?deposit\\s+(?:is\\s+)?(?:required|payable|taken|due)\\b|\\bbooking\\s+deposit\\b|\\b(?:pay|paid|paying)\\s+(?:a\\s+)?deposit\\b",
  "\\b(?:plus|excluding|excl\\.?|including|incl\\.?|with|without)\\s+vat\\b|\\bvat\\s+(?:included|excluded|extra|applies|payable)\\b",
  `\\b(?:two|three|four|five|\\d+)(?:\\s+(?:nights?|sessions?|treatments?|visits?|classes|stays?|drinks?|dinners?|lunches?|breakfasts?|massages?|haircuts?|tours?|entries|appointments?|consultations?|cocktails?))?[ -]for[ -](?:${AMOUNT_WORD}|\\d{2,3})\\b(?!\\s*(?:people|guests?|persons?|minutes?|hours?|days?|nights?|weeks?))`,
  "\\bcover\\s+charge\\b|\\bminimum\\s+spend\\b",
  /* QA ee2c703 B verbal price residual: tariff / cost on
     application / deposit secures / non-refundable / VAT
     exclusive-inclusive / not included / plus taxes missed.
     Price semantics structurally: tariff noun, price/cost
     available on/upon application, deposit obligation or
     security, refundability terms, tax treatment either
     direction. OLD PATH DISABLED: POA/deposit-required/
     plus-VAT shapes only. */
  "\\btariffs?\\b",
  "\\b(?:prices?|rates?|costs?|tariffs?|fees?)\\s+(?:is\\s+|are\\s+)?(?:available\\s+)?(?:on|upon)\\s+(?:request|application|enquiry|inquiry)\\b|\\bavailable\\s+on\\s+application\\b|\\bon\\s+application\\b",
  "\\bdeposit\\s+(?:secures?|holds?|confirms?|guarantees?|reserves?)\\b|\\bsecures?\\s+(?:your\\s+|the\\s+)?(?:booking|room|table|appointment|date|place)\\s+with\\s+(?:a\\s+)?deposit\\b|\\b(?:a\\s+)?deposit\\s+to\\s+(?:secure|hold|confirm|reserve)\\b",
  "\\bnon[- ]?refundable\\b|\\brefundable\\s+deposit\\b|\\bdeposit\\s+(?:is\\s+)?(?:non[- ]?)?refundable\\b",
  "\\bvat\\s+(?:exclusive|inclusive|not\\s+included|to\\s+be\\s+added)\\b|\\b(?:exclusive|inclusive)\\s+of\\s+(?:vat|tax(?:es)?)\\b|\\b(?:ex|inc)\\.?\\s*vat\\b|\\bnot\\s+including\\s+(?:vat|tax(?:es)?)\\b|\\b(?:vat|tax(?:es)?)\\s+not\\s+included\\b",
  "\\bplus\\s+(?:vat|tax(?:es)?)\\b|\\b(?:excluding|including|excl\\.?|incl\\.?)\\s+(?:vat|tax(?:es)?)\\b|\\btax(?:es)?\\s+(?:included|excluded|extra|applies|apply|payable|not\\s+included)\\b|\\bsubject\\s+to\\s+(?:vat|tax(?:es)?)\\b|\\bprices?\\s+(?:exclusive|inclusive)\\b",
  /* QA 9f40ddd B verbal price residual missing 20/28:
     tariff/deposit/VAT/ask/call/refund/cancellation/upfront
     paraphrases. Price semantics structurally -- a price
     noun/verb in a price context (tariff varies, deposit
     payable on arrival, VAT charged at the standard rate,
     ask/call for prices, refund/cancellation terms, pay
     upfront/in advance, fee/charge/levy applies) asks the
     owner to confirm, whatever sector noun follows. Legit
     never matches: VAT number/registration (identity),
     ask for directions, call to book, advance booking
     recommended. OLD PATH DISABLED: ee2c703 tariff/
     deposit-secures/VAT-treatment shapes only, and residue
     scaffolding absent so admittedPrice dropped the clause. */
  "\\btariffs?\\s+(?:vary|varies|varied|apply|applies|subject|per|from|on|sheet|list|card)\\b|\\b(?:seasonal|peak|off[- ]peak|weekly|monthly|nightly|daily)\\s+(?:tariffs?|rates?|prices?|rent)\\b|\\b(?:price|tariff|rate)\\s+(?:list|sheet|card|guide)\\b|\\b(?:prices?|rates?|tariffs?|fees?|rent)\\s+(?:may\\s+)?(?:vary|varies|change|changes|subject\\s+to\\s+change)\\b|\\bsubject\\s+to\\s+change\\b",
  "\\b(?:security|damage|holding|key|cleaning|booking|reservation|refundable|non[- ]?refundable)\\s+deposit\\b|\\bdeposit\\s+(?:is\\s+)?(?:payable|due|held|charged|collected|requested|required|taken|needed|applies|policy|terms|in\\s+advance|upfront|on\\s+(?:arrival|booking|check[- ]?in)|at\\s+(?:booking|check[- ]?in|arrival)|before\\s+(?:arrival|check[- ]?in|the\\s+appointment))\\b|\\bdeposit\\s+(?:of|for|to\\s+secure|to\\s+hold)\\b|\\b(?:pay|paid|paying|payment\\s+of)\\s+(?:a\\s+|the\\s+)?deposit\\b",
  "\\bvat\\s+(?:is\\s+)?(?:charged|added|payable|applies|apply|extra|rate|to\\s+be\\s+added|on\\s+top)\\b|\\b(?:standard|reduced|current|applicable)\\s+rate\\s+of\\s+vat\\b|\\brate\\s+of\\s+vat\\b|\\bvat\\s+at\\s+(?:the\\s+)?(?:standard|reduced|current|\\d+|eighteen|fifteen|five|zero)\\b|\\b(?:city|tourist|eco|environmental)\\s+(?:tax|levy|fee|charge)\\b",
  "\\b(?:ask|call|phone|ring|contact|enquire|inquire|message|email)\\s+(?:us\\s+|our\\s+(?:team|reception|staff)\\s+|reception\\s+|inside\\s+|today\\s+)?(?:for|about)\\s+(?:our\\s+|the\\s+|a\\s+|an\\s+|current\\s+|latest\\s+)?(?:prices?|rates?|tariffs?|fees?|costs?|quote|quotation|estimate|price\\s+list|availability\\s+and\\s+prices?)\\b|\\b(?:prices?|rates?|tariffs?)\\s+on\\s+(?:asking|request|application|enquiry|inquiry)\\b|\\bask\\s+inside\\s+for\\s+(?:prices?|rates?)\\b|\\bquote\\s+on\\s+(?:request|application|enquiry)\\b",
  "\\bno\\s+refunds?\\b|\\brefunds?\\s+(?:not\\s+)?(?:given|available|offered|policy|terms|applies|apply|charged|within|before|after|in\\s+full|in\\s+part)\\b|\\b(?:full|partial|part)\\s+refund\\b|\\brefund\\s+(?:fee|charge|policy|terms)\\b|\\bmoney[- ]back\\b",
  "\\bcancellation\\s+(?:fee|fees|charge|charges|policy|terms|applies|apply|charged|deadline|window)\\b|\\b(?:late|early)\\s+cancellation\\b|\\bcancel\\s+(?:within|before|after|free|policy)\\b|\\bno[- ]?show\\s+(?:fee|charge|policy)\\b|\\bearly\\s+departure\\s+(?:fee|charge)\\b",
  "\\bupfront\\s+(?:payment|pay|paid|deposit|fee|charge|cost|costs)\\b|\\b(?:pay|paid|paying|payment|deposit|fee|charge)\\s+(?:is\\s+)?upfront\\b|\\bpaid\\s+in\\s+advance\\b|\\badvance\\s+(?:payment|deposit|purchase\\s+(?:rate|fare)|rate|fare)\\b|\\bpayment\\s+in\\s+(?:advance|full)\\b|\\bpay\\s+in\\s+full\\b|\\bbalance\\s+(?:due|payable|on\\s+arrival|at\\s+check[- ]?in|before\\s+arrival)\\b|\\bpay\\s+on\\s+(?:arrival|departure|check[- ]?in|check[- ]?out)\\b|\\bcard\\s+(?:pre[- ]?authori[sz]ation|hold|guarantee)\\b|\\bpre[- ]?authori[sz]ation\\s+(?:hold|required|charge)\\b",
  "\\b(?:booking|cleaning|service|cover|resort|administration|admin|processing|handling|convenience|facility|amenity|amenities|environmental|eco)\\s+(?:fee|fees|charge|charges|levy)\\b|\\b(?:fee|fees|charge|charges|levy)\\s+(?:applies|apply|added|charged|payable|per|of)\\b|\\bminimum\\s+(?:stay|nights?|spend)\\b",
  "\\b(?:price|rent|rate|prices|rates)\\s+(?:is\\s+)?negotiable\\b|\\bnegotiable\\s+(?:price|rent|rate)\\b|\\boffers?\\s+(?:invited|considered|welcome)\\b|\\bbest\\s+offer\\b|\\bor\\s+near\\s+offer\\b|\\b(?:weekly|monthly|nightly|daily)\\s+(?:rate|rent|price|tariff)\\b|\\b(?:rate|rent|price)\\s+per\\s+(?:night|week|month|person|session|treatment|visit|class|tour)\\b",
  /* QA 75a6f1d B verbal price 36/50: fresh commercial
     paraphrases leaked (seasonal pricing, costs depend,
     enquire for our latest rates, student/group/loyalty
     discount, pay monthly, charges may apply, supplement,
     extras charged separately, happy hour / early bird
     deal, commission, utilities/bills excluded,
     maintenance/joining fee, monthly membership, get a
     quote). Price semantics structurally: a price/
     commercial noun (pricing/cost/charge/discount/
     commission/supplement/membership/fee/quote…) in a
     commercial context (varies/depends/applies/may apply/
     available/excluded/included/separately/monthly/per/
     ask-enquire-get), whatever sector noun follows.
     Legit never matches: VAT number/registration, ask
     for directions, call to book, advance booking
     recommended, membership card shown at reception
     (no commercial predicate), happy birthday. OLD PATH
     DISABLED: tariff/deposit/VAT/ask-for-prices shapes
     only, pricing/discount/commission nouns absent. */
  "\\b(?:seasonal|dynamic|variable|flexible|current|latest|special|promotional)?\\s*pricing\\b|\\bpricing\\s+(?:varies|vary|depends|available|on\\s+(?:request|application|enquiry)|per|from|structure|guide|list)\\b",
  "\\b(?:prices?|rates?|costs?|charges?|fees?|tariffs?|rent|pricing)\\s+(?:may\\s+|will\\s+|can\\s+)?(?:vary|varies|depend|depends|apply|applies|change|changes|differ|differs)\\b|\\b(?:additional|extra|supplementary|further)\\s+(?:charges?|fees?|costs?)\\b|\\bcharges?\\s+(?:may\\s+)?apply\\b",
  "\\b(?:ask|call|phone|ring|contact|enquire|inquire|message|email)\\s+(?:us\\s+|our\\s+(?:team|reception|staff)\\s+|reception\\s+|inside\\s+|today\\s+)?(?:for|about)\\s+(?:our\\s+|the\\s+|a\\s+|an\\s+|current\\s+|latest\\s+|seasonal\\s+){0,3}(?:prices?|rates?|tariffs?|fees?|costs?|pricing|quote|quotation|estimate)\\b",
  "\\b(?:get|request|receive|obtain)\\s+(?:a\\s+|an\\s+|your\\s+|our\\s+)?(?:free\\s+|tailored\\s+|personalised\\s+|personalized\\s+)?(?:quote|quotation|estimate)\\b|\\bquote\\s+(?:available|on\\s+(?:request|application|enquiry))\\b",
  "\\b(?:student|senior|group|loyalty|member|membership|family|corporate|early[- ]bird|advance[- ]booking|online|resident|local|nhs|military|child|children|kids?)\\s+discounts?\\b|\\bdiscounts?\\s+(?:available|apply|applies|for|on|off)\\b|\\b\\d+\\s?%\\s+discount\\b",
  "\\bpay\\s+(?:monthly|weekly|in\\s+instalments?|in\\s+installments?|by\\s+instalments?|by\\s+installments?)\\b|\\b(?:monthly|weekly)\\s+payments?\\b|\\bpayments?\\s+(?:available|in\\s+instalments?|in\\s+installments?|by\\s+card|cash\\s+only)\\b|\\binstalments?\\s+available\\b|\\binstallments?\\s+available\\b|\\binterest[- ]free\\s+(?:credit|finance|payments?)\\b|\\bfinance\\s+available\\b|\\bcash\\s+only\\b",
  "\\b(?:single|double|occupancy|seasonal|weekend|peak|supplementary)\\s+supplement\\b|\\bsupplements?\\s+(?:applies|apply|payable|charged|may\\s+apply)\\b|\\bextras?\\s+(?:charged\\s+)?separately\\b|\\bcharged\\s+separately\\b|\\bextra\\s+cost\\b|\\bat\\s+(?:an\\s+)?extra\\s+(?:cost|charge)\\b",
  "\\bhappy\\s+hour\\b|\\bearly\\s+bird\\s+(?:deal|menu|offer|special|rate|price|discount)\\b|\\bset[- ]menu\\s+(?:deal|offer|price)\\b|\\bmeal\\s+deal\\b|\\bvalue\\s+(?:deal|menu|pack|package)\\b",
  "\\bcommission\\s+(?:applies|apply|payable|charged|rate|fee|of)\\b|\\b(?:agency|agent|sales|letting|lettings)\\s+commission\\b|\\bstamp\\s+duty\\b|\\bground\\s+rent\\b|\\bservice\\s+charge\\b",
  "\\b(?:utilities|bills|water|electricity|internet|wifi|wi[- ]fi)\\s+(?:are\\s+|is\\s+)?(?:excluded|included|extra|not\\s+included|payable|charged\\s+separately)\\b|\\bexcluded\\s+from\\s+(?:the\\s+)?(?:price|rent|rate)\\b|\\bincluded\\s+in\\s+(?:the\\s+)?(?:price|rent|rate)\\b",
  "\\b(?:maintenance|joining|membership|retainer|holding|registration|enrolment|enrollment|contract|setup|set[- ]up|installation|delivery|call[- ]out|consultation|assessment|treatment|session|class|entry|admission|parking|transfer|shuttle|towel|sunbed|umbrella|checkout|late[- ]checkout|early[- ]check[- ]?in)\\s+(?:fee|fees|charge|charges)\\b|\\bminimum\\s+(?:charge|spend|order)\\b",
  "\\b(?:monthly|weekly|annual|yearly|daily|nightly)\\s+membership\\b|\\bmembership\\s+(?:from|fee|fees|rate|rates|price|prices|available|options?|plans?)\\b|\\bjoining\\s+fee\\b",
  "\\bprice\\s+(?:match|matching|guarantee|guaranteed|promise|per\\s+(?:person|head|night|session|treatment|visit|class|tour|room|table))\\b|\\b(?:lowest|best|cheapest)\\s+price\\b|\\bprice[- ]match\\b|\\bper\\s+(?:person|head)\\b",
  "\\b(?:gift\\s+)?vouchers?\\s+(?:available|from|worth)\\b|\\bgift\\s+cards?\\s+(?:available|from)\\b|\\bloyalty\\s+(?:scheme|programme|program|points|card)\\s+(?:available|discount|offer)\\b",
  "\\b(?:payment|booking|cancellation|refund|deposit)\\s+terms\\b|\\bterms\\s+of\\s+payment\\b|\\bpay\\s+(?:at\\s+the\\s+door|on\\s+the\\s+day|when\\s+you\\s+arrive)\\b",
  // Meal/service for an amount (party size excluded).
  `\\b(?:dinner|lunch|breakfast|brunch|session|treatment|stay|night|tour|class|massage|haircut|consultation)\\s+for\\s+(?:${AMOUNT_WORD}|\\d{2,3})\\b(?!\\s*(?:people|guests?|persons?|minutes?|hours?|days?|nights?))`,
].join("|"), "i");
/* Bot-check admission, default-deny (fix-loop3 QA e78a852
   A.2): evidence clauses are classified wall / soft-junk /
   descriptive. A WALL clause (verification/blocked/IP/vendor
   semantics) makes the whole evidence page untrusted: residual
   enrichment, no town/concepts/price from evidence, ever. A
   SOFT-junk clause (bare security/restricted/protected/puzzle/
   slide/flagged/cookies/traffic...) is admitted only with
   service-evidence corroboration — a canonical pack term in a
   descriptive clause (same clause for legit idiom: "24-hour
   security at our hotel in Valletta", "restricted parking at
   the restaurant in Sliema", "protected harbour views from
   suites"); otherwise it is stripped, and soft junk with no
   corroborating service evidence anywhere is a bot-check
   residual. Town/concepts/price read admitted clauses only.
   OLD PATH DISABLED: phrase list — novel walls (suspicious
   request, unusual activity IP, slide verify, restricted,
   security verification, DDoS-Guard, Incapsula, flagged IP,
   solve puzzle, protected interrupted) leaked town/concepts/
   price 4/14 and legit idiom false-blocked 3/10.
   Clinical screening relief (fix-loop16 Slice A,
   generalised fix-loop17 Slice A): screening governed by
   a CLINICAL OBJECT CLASS in ANY order — allergy/asthma/
   thyroid/diabetes/cholesterol/cancer/hearing/vision/
   hypertension/fertility/hormone/anaemia/vitamin-
   deficiency/osteoporosis/glaucoma/… screening,
   screening for/of that object (food allergies, thyroid
   problems, hormone imbalance, hearing loss…), combined
   forms (allergy and asthma screening) and screening
   tests/appointments — is a legit clinic service, never
   a bot/captcha wall; the soft "screening" token inside
   that span is relieved in BOT_JUNK_LEGIT + LEGIT_SOFT.
   A wall beside it ("security screening required",
   "screening for security/bots") has no clinical object
   and stays strong.
   OLD PATH DISABLED: a short clinical list relieved only
   allergy/diabetes/cancer forms, so asthma/thyroid
   screening botCheck-residualed with no pack load
   (QA bb66961 Slice A screening legit 2/8). */
const BOT_JUNK_LEGIT =
  /\b(?:we|our (?:site|website|booking|contact form)|the (?:site|website)) (?:use|uses|using|have|has) (?:a |an )?(?:re ?|h ?|m ?|friendly )?captcha\b|\bcaptcha (?:on|for|in) (?:our |the )?(?:contact|booking|enquiry|inquiry|registration|sign[- ]?up|checkout|form|page|system|website|site)\b|\bcaptcha[- ]protected (?:booking|contact|form|checkout|enquiries|inquiries|registration|sign[- ]?up|website|site)\b|\bprotected by (?:re ?|h ?|m ?|friendly )?captcha (?:on|for) (?:our |the )?(?:contact|booking|form|checkout|website|site)\b|\b(?:contact|booking|enquiry|inquiry|registration|checkout) form (?:is |uses |has )?(?:captcha[- ]protected|protected by (?:re ?|h ?|m ?|friendly )?captcha|(?:re ?|h ?|m ?|friendly )?captcha)\b|\bcaptcha (?:is )?(?:enabled|active|in place) (?:on|for)\b|\bcookies?\s+(?:menu|and coffee|and cakes?|fresh|baked|selection|list|policy|settings|consent)\b|\bfresh cookies?\b|\b(?:accept|use|uses|using) (?:all )?cookies?\b|\bprivacy and cookies?\b|\btraffic[- ]free\b|\bpress release\b|\bcaptcha[- ]free\b|\b(?:removed|no|without) (?:the )?captcha\b|\bcloudflare[- ]powered\b|\bpress(?:ed)? (?:olive oil|juice|flowers?)\b|\bautomated (?:booking|reminders?|emails?)\b|\bbrowser[- ]based booking\b|\bsecurity (?:guard|parking|cameras?|patrol|deposit(?: held| payable| taken| required)?|desk|team|at|on site|onsite)\b|\brestricted (?:parking|access for guests|entry for guests)\b|\bprotected (?:harbour|harbor|bay|views?|terrace|garden|pool|beach|parking|seating|area)\b|\bprotected (?:sea|ocean|coastal) views?\b|\bqueue[- ]free\b|\b(?:visitor|guest|customer) reviews?\b|\bread (?:our|the) (?:visitor |guest |customer )?reviews?\b|\bwalk[- ]?ins?(?: welcome| accepted| available)?\b|\bpuzzle (?:menu|book|corner)\b|\bwater slide\b|\bslide (?:pool|into)\b|\bflagged stone\b|\bunusual (?:flavours?|flavors?|dishes|menu)\b|\bprotected (?:bike|bicycle|cycle)(?: parking| storage| lane| racks?| area| compound)?\b|\b(?:bike|bicycle|cycle) (?:parking|storage|racks?)(?: is)? protected\b|\b(?:no|short|small|quick) queue\b|\bqueue (?:at|outside) (?:the |our )?(?:counter|door|reception|entrance|lunch|bar|cafe|restaurant|clinic|salon|gym|hotel)\b|\bqueue for (?:coffee|tables?|tickets?|entry|appointments?|bookings?|lunch|dinner|breakfast|check[- ]?in)\b|\b(?:skip|ignore|bypass) the queue\b|\bjoin the queue for (?:coffee|tables?|tickets?|entry|appointments?|bookings?)\b|\bwaiting list\b|\bwait (?:to be seated|for your table)\b|\bhold your table\b|\bfriendly (?:team|staff|service|welcome|atmosphere)\b|\b(?:wheelchair|step[- ]free|accessible) access\b|\baccess to (?:the )?(?:pool|beach|garden|terrace|spa|gym|parking)\b|\bverify your (?:booking|appointment|reservation)\b|\bconfirm your (?:booking|appointment|reservation)\b|\b(?:allergy|allergies|asthma|thyroid|health|cancer|medical|hearing|vision|eye|diabetes|cholesterol|blood pressure|hypertension|prostate|cervical|breast|bowel|sti|std|hiv|covid|pcr|antigen|sports|fertility|hormone|anaemia|anemia|vitamin deficiency|lung function|heart|cardiac|kidney|liver|osteoporosis|glaucoma|skin|mole|food allergy)(?: and (?:allergy|allergies|asthma|thyroid|diabetes))?(?: function)? screenings?\b|\bscreenings? (?:for|of) (?:food |seasonal )?(?:allergies|allergy|asthma|thyroid|diabetes|cholesterol|cancer|health|hearing(?: loss)?|vision|eyes?|high blood pressure|blood pressure|hypertension|prostate|cervical|breast|bowel|infections?|disease|conditions?|fertility|hormone imbalance|anaemia|anemia|vitamin deficiency|osteoporosis|glaucoma)(?: (?:problems|disorders|conditions|disease|loss|deficiency|imbalance))?\b|\bscreening (?:tests?|appointments?|clinic|services?)\b|\btenant (?:screening|vetting|referencing|reference checks?)\b|\bscreening for tenants\b/gi;
/* Vendor names (fix-loop8 A.3): Radware / Distil /
   ShieldSquare / Queue-it / Friendly Captcha / ALTCHA /
   mCaptcha / F5 join the wall vendors — a vendor clause
   anywhere excludes the page, separate clause or not,
   camel-split forms included (shield square, m captcha).
   OLD PATH DISABLED: vendor list missed these, so a vendor
   clause beside a service clause leaked concepts+price. */
const BOT_VENDOR =
  /\b(?:akamai|ddos[- ]guard|incapsula|imperva|perimeter ?x|data ?dome|sucuri|wordfence|re ?captcha|h ?captcha|m ?captcha|turnstile|kasada|arkose(?: labs)?|gee ?test|fun ?captcha|shape security|f5(?: bot| distributed cloud)?|bot ?defense|bot ?defence|anti[- ]bot|bot protection|radware|distil(?: networks)?|shield ?square|queue[- ]?it|friendly captcha|altcha|bot management|bot mitigation)\b|\bddos\b/;
const BOTCHECK_WALL = [
  BOT_VENDOR,
  /\bjust a moment\s*(?:\.\.\.|…|\.|!|$)/,
  /\bverify (?:you are|you're|that you are) (?:human|not a robot|not a bot)\b/,
  /\b(?:prove|confirm) (?:you are|you're) (?:human|not a robot|not a bot)\b/,
  /\bare you (?:a )?(?:robot|human|bot)\b/,
  /\b(?:checking|verifying) your (?:browser|connection|security)\b/,
  /\bbrowser (?:check|challenge|verification)\b/,
  /\bsecurity (?:check|challenge|firewall|verification|screening required)\b/,
  /\bverification (?:required|needed|failed|interrupted)\b/,
  /\bplease wait while we (?:verify|check|redirect)\b/,
  /\battention required\b/,
  /\bray id\b/,
  /\b(?:please )?(?:enable|turn on|activate) (?:javascript|cookies)\b/,
  /\b(?:javascript|cookies?) (?:is |are )?(?:required|disabled|blocked|off|must be enabled|need(?:s)? to be enabled)\b/,
  /\b(?:suspicious|unusual) browsing\b|\bbrowsing (?:is )?(?:suspicious|unusual)\b/,
  /\baccess denied\b/,
  /\bflagged automated\b|\bautomated (?:access|browsing)\b/,
  /\btoo many requests\b/,
  /\brate limit (?:exceeded|reached)\b/,
  /\bbot (?:check|protection|detection|challenge|activity|detected)\b/,
  /\banti[- ]bot\b/,
  /\b(?:automated|unusual|suspicious|bot) (?:traffic|request|activity|behaviour|behavior)\b/,
  /\b(?:suspicious|unusual|flagged) (?:request|activity|traffic|ip|behaviour|behavior)\b/,
  /\b(?:request|activity|traffic|ip(?: address)?) (?:was |has been )?(?:flagged|blocked|suspicious|unusual|restricted)\b/,
  /\bflagged ip\b|\bip(?: address)? (?:flagged|blocked|banned|restricted)\b|\byour ip\b[^.]{0,40}\b(?:flagged|blocked|banned|restricted|suspicious)\b/,
  /\btraffic (?:from your|detected|blocked|has been)\b/,
  /\b(?:blocked|denied|restricted) by (?:the )?(?:firewall|security|cloudflare|server|bot protection)\b/,
  /\bfirewall\b[^.]{0,50}\b(?:blocked|denied|request|access)\b/,
  /\bpress and hold\b[^.]{0,50}\b(?:verify|continue|button|human)\b/,
  /\bhold (?:the )?(?:button|press)\b[^.]{0,40}\bverify\b/,
  /\b(?:slide|swipe|drag)\b[^.]{0,30}\b(?:verify|verification|to continue)\b|\bverify by (?:sliding|swiping)\b/,
  /\bcloudflare\b[^.]{0,60}\b(?:blocked|verify|attention|security|challenge)\b/,
  /\b(?:complete|solve|enter|pass) (?:the )?(?:captcha|puzzle|challenge|verification|check(?![- ]in))\b/,
  /\b(?:captcha|puzzle) (?:verification|challenge|required)\b/,
  /\bverify (?:to continue|your identity to continue|you are human)\b/,
  /\bchecking if the site connection is secure\b/,
  /\bverify you are not a bot\b/,
  /\bhuman (?:verification|check)\b/,
  /\bthis process is automatic\b/,
  /\baccess (?:denied|blocked|restricted)\b[^.]{0,60}\b(?:403|permission|cloudflare|server|firewall|request|security)\b/,
  /\brestricted (?:access|request|ip)\b[^.]{0,40}\b(?:security|firewall|request|ip|denied|blocked)\b/,
  /\brequest (?:blocked|denied|rejected|restricted)\b/,
  /\bprotected by\b[^.]{0,40}\b(?:cloudflare|ddos|security|incapsula|imperva|sucuri)\b/,
  /\b(?:protection|connection|verification|security) interrupted\b|\binterrupted\b[^.]{0,40}\b(?:protected|security|verification)\b/,
  /\b(?:http|error|status|code)\s*(?:403|429|503)\b/,
  /\b403\s+(?:forbidden|error)\b/,
  /\b503\b[^.]{0,40}\b(?:service unavailable|temporarily unavailable|error|unavailable)\b/,
  /\bservice (?:temporarily )?unavailable\b/,
  /\b429\b[^.]{0,40}\b(?:too many|rate|error|requests)\b/,
  /\bchallenge (?:page|required|failed)\b/,
  /\bunsupported browser\b[^.]{0,40}\b(?:continue|update|upgrade)\b/,
  /* Verification-semantics paraphrases (fix-loop6 QA A.2):
     subject+predicate structure, not vendor names — "checking
     this visit is genuine", "browsing session is legitimate",
     "hold tight while we look over this connection". A wall
     clause anywhere excludes the whole page/fragment; legit
     idiom in the same clause never masks it (below). */
  /\b(?:checking|verifying|confirming|validating)\b[^.]{0,60}\b(?:genuine|legitimate|human|robot|bot|browser|connection|visit|session|request|access|identity|real person)\b/,
  /\b(?:making sure|ensure|ensuring)\b[^.]{0,60}\b(?:genuine|legitimate|human|robot|bot|browsing|session|visit|connection)\b/,
  /\b(?:visit|session|connection|request|browser|browsing|access)\b[^.]{0,40}\b(?:genuine|legitimate|verified|verification|blocked|denied|restricted|suspicious|unusual|flagged|automated)\b/,
  /\b(?:prove|show|demonstrate|confirm)\b[^.]{0,40}\b(?:genuine|legitimate|human|not a robot|not automated|real person)\b/,
  /\b(?:genuine|legitimate|real person)\b[^.]{0,30}\b(?:check|verification|test|confirm)\b/,
  /\bhold (?:tight|on)\b[^.]{0,60}\b(?:checking|verifying|connection|browser|redirect|verify|look over)\b/,
  /\bplease wait\b[^.]{0,60}\b(?:checking|verifying|connection|browser|verify|redirect)\b/,
  /\bone moment\b[^.]{0,40}\b(?:checking|verifying|please|connection|browser)\b/,
  /\bsecurity screening\b/,
  /\b(?:visit|request|session) (?:denied|blocked|restricted|refused|forbidden)\b/,
  /\bautomated (?:visit|session|connection)\b|\b(?:robot|bot) (?:visit|session|traffic|activity|detected)\b/,
  /\b(?:allow|enable|turn on|activate) (?:javascript|cookies)\b/,
  /* Wall semantics (fix-loop7 QA de6323e A.2): vendor names
     above plus verification/blocked subject+predicate shapes,
     camel-split forms included ("java script", "gee test").
     A wall clause anywhere excludes the whole page regardless
     of a legit idiom in a separate clause; legit idiom never
     masks it (wall checked first in clauseJunkLevel). */
  /\b(?:enable|allow|turn on|activate)\b[^.]{0,40}\b(?:java ?script|cookies?)\b/,
  /\bjava ?script\b[^.]{0,40}\b(?:required|disabled|blocked|must be enabled|to continue|to proceed)\b/,
  /\bcookies?\b[^.]{0,40}\b(?:required|disabled|blocked|must be enabled)\b/,
  /\bverify\b[^.]{0,40}\b(?:to continue|to proceed|before continuing|your identity|identity to continue|you are|human|not automated)\b/,
  /\b(?:confirm|prove|show|demonstrate)\b[^.]{0,40}\b(?:not automated|not a robot|not a bot|human|identity)\b/,
  /\bverification\b[^.]{0,30}\b(?:required|needed|failed|in progress|to continue|to proceed)\b/,
  /\b(?:security|human|bot|identity) (?:challenge|verification|check|screening)\b/,
  /\b(?:complete|solve|pass|finish)\b[^.]{0,30}\b(?:challenge|captcha|puzzle|verification|security check)\b/,
  /\bchallenge\b[^.]{0,30}\b(?:required|failed|to continue|to proceed|page|in progress)\b/,
  /\bprotected (?:by|against)\b[^.]{0,40}\b(?:bots?|automated|kasada|arkose|gee ?test|cloudflare|incapsula|imperva|sucuri|akamai|anti[- ]bot)\b/,
  /\baccess (?:is |was |has been )?(?:denied|blocked|restricted|refused|forbidden)\b/,
  /\b(?:request|visit|session|connection|access|page|site|device|network|ip(?: address)?)\b[^.]{0,40}\b(?:blocked|denied|restricted|refused|forbidden|flagged|suspicious|unusual|automated)\b/,
  /\b(?:blocked|denied|restricted|refused) by\b[^.]{0,40}\b(?:security|firewall|policy|server|bot|cloudflare|kasada|arkose)\b/,
  /\bone more step\b[^.]{0,40}\b(?:access|continue|proceed|verify|verification)\b/,
  /\b(?:please wait|hold on|hold tight|one moment|just a moment)\b[^.]{0,60}\b(?:verify|verifying|checking|check|connection|browser|request|redirect|security)\b/,
  /\b(?:checking|verifying|validating|confirming)\b[^.]{0,60}\b(?:request|connection|browser|session|visit|device|network|identity|human|genuine|legitimate|security)\b/,
  /\b(?:unusual|suspicious|automated) (?:activity|traffic|request|behaviour|behavior|browsing)\b/,
  /\bdetected\b[^.]{0,40}\b(?:unusual|suspicious|automated|bot)\b/,
  /\b(?:slide|swipe|drag)\b[^.]{0,30}\b(?:verify|verification|continue|proceed|slider)\b/,
  /\bpress and hold\b/,
  /\bautomated access\b[^.]{0,30}\b(?:prohibited|blocked|denied|not allowed|forbidden)\b/,
  /\b(?:captcha|puzzle|challenge) (?:verification|challenge|required|failed)\b/,
  /* Paraphrase wall shapes (fix-loop8 A.3): verify-human /
     access / security subject+predicate structure, vendor
     unnamed — person/real-visitor wording, queue/waiting-room
     shapes, paused/held visits, bot-like activity. A wall
     clause anywhere excludes the page; soft junk (cookies,
     security cameras, queue for appointments) is admitted
     only beside a residue-empty canonical service clause.
     OLD PATH DISABLED: paraphrases without vendor names
     leaked 24/30 held-out. */
  /\b(?:verify|confirm|prove|show|demonstrate|check)\b[^.]{0,40}\b(?:a person|a human|human|real visitor|real person|not a robot|not a bot|not automated)\b/,
  /\bare you (?:a )?(?:person|human|robot|bot|real visitor)\b/,
  /\b(?:person|human|real visitor|real person) (?:check|verification|test|confirm)\b/,
  /\b(?:let us|we need to|we have to|need to) (?:confirm|verify|check)\b[^.]{0,50}\b(?:visit|session|connection|request|you|person|human|identity)\b/,
  /\b(?:making sure|make sure|ensure|ensuring)\b[^.]{0,50}\b(?:real visitor|real person|human|person|not a robot|not automated|genuine|legitimate)\b/,
  /\b(?:access|visit|session|request|connection) (?:is |was |has been )?(?:being verified|under review|paused|held|restricted|denied|blocked|refused|forbidden)\b/,
  /\b(?:paused|held) (?:for|pending|while)\b[^.]{0,40}\b(?:security|verification|check|review|access)\b/,
  /\bsecurity (?:review|screening|verification|check|challenge)\b[^.]{0,30}\b(?:in progress|required|pending|underway)?\b/,
  /\b(?:virtual queue|waiting room|queue[- ]?it)\b/,
  /\b(?:please wait|wait|hold on|one moment|just a moment)\b[^.]{0,40}\b(?:queue|waiting room|your turn)\b/,
  /\byou are in (?:a |the )?(?:virtual )?queue\b|\byour (?:place|position) in (?:the )?queue\b/,
  /\b(?:looks|seems|appears) (?:automated|suspicious|bot[- ]like|robot[- ]like)\b/,
  /\b(?:bot|robot)[- ]like (?:activity|traffic|behaviour|behavior|request|visit)\b/,
  /\bverify your (?:browser|connection|device|network)\b/,
  /\bconfirm your identity\b[^.]{0,40}\b(?:continue|proceed|access|enter)\b/,
  /\bentry (?:denied|blocked|restricted|refused|forbidden)\b/,
  /\bpermission denied\b/,
  /\bforbidden\b[^.]{0,30}\b(?:access|request|page|site|entry)\b/,
  /\bverification in progress\b|\bbeing verified\b/,
  /\b(?:checking|verifying|confirming) (?:if )?(?:you are|this visit is|your visit is)\b[^.]{0,30}\b(?:human|real|genuine|legitimate|person|automated)\b/,
  /\bprotected by\b[^.]{0,40}\b(?:radware|distil|shield ?square|queue[- ]?it|friendly captcha|altcha|m ?captcha|f5)\b/,
];
/* Wall-shape grammar (fix-loop9 A.2, structural not vendor
   lexicon): a wall clause is recognised by SHAPE — a
   wall-domain subject (browser/connection/session/visit/
   request/traffic/device/network/ip/identity/human/person/
   visitor/robot/bot/captcha/challenge/verification/security/
   firewall/javascript/cookies/queue) governed by a
   verification/blocking predicate (verify/confirm/prove/
   check/blocked/denied/restricted/flagged/suspicious/
   paused/held/enable/complete/solve/interrupted/detected/
   protected/screening/automated/pending), a vendor shape
   (protected/secured/guarded by an unnamed token), a
   wait/hold/checking imperative shape, or a page/access
   restriction shape — vendor unnamed, paraphrase wording
   irrelevant. Legit idiom spans are removed first, so
   security cameras / restricted parking / protected harbour
   / verify your booking never combo into a wall; a wall
   beside or after a legit idiom still excludes the whole
   page. OLD PATH DISABLED: named vendors + enumerated
   paraphrases — fresh vendors no-leak 123/224, unnamed
   paraphrases 56/210, wall-after-legit 7/21. */
const WALL_SUBJECT =
  /\b(?:browser|connection|session|visit|request|traffic|device|network|ip(?: address)?|identity|human|person|visitor|robot|bot|captcha|challenge|verification|security|firewall|java ?script|cookies?|queue|waiting room)\b/;
const WALL_PREDICATE =
  /\b(?:verif\w*|confirm\w*|prove|check\w*|blocked|denied|restricted|forbidden|flagged|suspicious|unusual|paused|held|enable|complete|solve|interrupted|detected|protected|screening|automated|pending|required to continue)\b/;
const WALL_SHAPES = [
  // Vendor shape: protection verb + by + unnamed token
  // (legit objects — harbour/security/the/our — excluded).
  /\b(?:protected|secured|guarded|shielded|defended) by (?!(?:the|our|a|an|security|harbour|harbor|law|insurance)\b)[a-z][a-z0-9-]*/,
  /\b(?:bot|security|traffic|access) (?:protection|management|mitigation|defense|defence|guard|shield)\b/,
  // Wait/hold imperative shapes (legit seated/table spans
  // already removed above).
  /^(?:please )?(?:wait|hold on|hold tight|one moment|just a moment|bear with us)\b[^.]{0,60}\b(?:while|until|moment|checking|verifying|connection|browser|redirect|queue|turn|security|verification)\b/,
  /^(?:please )?(?:wait|hold on|hold tight|one moment|just a moment)\s*(?:\.\.\.|…)?$/,
  /\bhold (?:on|tight) while\b/,
  /\bmake sure (?:this is|you are|it is really you|really you)\b|\bmake sure\b[^.]{0,40}\b(?:human|person|genuine|legitimate|not a robot|not automated)\b/,
  // Checking/verifying with a discourse object, not a
  // customer object (checking availability stays descriptive).
  /\b(?:checking|verifying|confirming|validating) (?:things|this|you|your|it|over)\b/,
  /\bwe are (?:checking|verifying|confirming)\b\s*(?:\.\.\.|…)?$/,
  // Being redirected/verified/checked.
  /\byou (?:are|will be|are being) (?:being )?(?:redirected|verified|checked|blocked|held|paused)\b|\bbeing (?:redirected|verified|checked)\b/,
  // Page/access restriction shapes.
  /\baccess to (?:this|the) (?:page|site|website) is (?:limited|restricted|blocked|denied|protected|unavailable)\b/,
  /\b(?:this|the) (?:page|site|website) is (?:protected|secured|restricted|blocked)\b/,
  /\baccess is (?:limited|restricted|blocked|denied)\b/,
  // Step-to-continue shapes.
  /\b(?:one more|final|next|last) (?:step|check|verification)\b[^.]{0,40}\b(?:continue|proceed|access|enter|verify|before|verification)\b/,
  /\b(?:complete|finish|pass) (?:the|this|a) (?:check|step|challenge|verification|captcha|puzzle|security check)\b/,
  /* Extra-step wall shape (fix-loop10 A.2, structural): an
     extra/additional/another step-or-check governed by a
     gate predicate (continue/proceed/enter/access/verify/
     required/needed/before), an imperative to complete it,
     or the bare extra-step clause — any sector, any
     position, beside legit idiom or declarative copy.
     Descriptive "extra steps to the terrace" (plural,
     physical) never matches. OLD PATH DISABLED: only
     one-more/final/next/last step shapes, so extra-step
     walls admitted town/concepts/price all sectors. */
  /\b(?:one |an |a |just )?(?:extra|additional|another|further) (?:step|check|verification)\b[^.]{0,50}\b(?:continue|proceed|access|enter|entering|verify|verification|required|needed|before|to go on)\b/,
  /\b(?:extra|additional|another) (?:step|check|verification) (?:is )?(?:required|needed|necessary)\b/,
  /^(?:just |please )?(?:one |an |a )?(?:extra|additional|another) (?:step|check)(?:\s*(?:€|eur|£|\$)\s?\d+(?:[.,]\d+)?)?\s*(?:\.\.\.|…)?$/,
  /\b(?:complete|finish|pass|do) (?:one |an |a |the )?(?:extra|additional|another|quick extra) (?:step|check|verification)\b/,
  /\bthere(?:'s| is) (?:one |an |a )?(?:extra|additional|another) (?:step|check)\b/,
  // Queue position / waiting-room shapes.
  /\b(?:queue|waiting room)\b[^.]{0,40}\b(?:position|place|turn|wait|waiting|ahead|minutes)\b|\bposition in (?:the )?queue\b/,
  /* Standby / quick-check wall shapes (fix-loop11 A,
     structural): a standby/stand-by imperative governed by
     a gate predicate (while/until/checking/verifying/
     security/verification/check/continue/redirect/moment/
     access/enter), a standby-for-verification shape, the
     bare standby clause, or a quick check governed by a
     gate predicate (before/continue/proceed/enter/access/
     required/needed/in progress/verification/security/
     human/browser/identity), an imperative to complete
     it, or the bare quick-check clause — any sector, any
     position, beside legit idiom or declarative copy.
     Legit never matches: standby list/flights/generator/
     on standby (no gate predicate), quick check-up, quick
     check of availability/prices, quick dental check.
     Glued "Quickcheck" is the same wall (fix-loop12 A):
     bare, required/in-progress, complete-imperative and
     gate-governed forms classify strong; descriptive
     "quickcheck of availability" never matches.
     OLD PATH DISABLED: standby/quick-check walls admitted
     town/concepts/price beside declarative copy. */
  /\bstand ?by\b[^.]{0,50}\b(?:while|until|checking|verifying|security|verification|check|continue|proceed|redirect|moment|access|enter)\b/,
  /\bstand ?by (?:for|pending)\b[^.]{0,40}\b(?:verification|security|check|review|access|confirmation)\b/,
  /^(?:please )?(?:standby|stand by)(?:\s*(?:€|eur|£|\$)\s?\d+(?:[.,]\d+)?)?\s*(?:\.\.\.|…)?$/,
  /\bplease stand ?by\b/,
  /\bquick[- ]?check\b(?![- ]up\b)[^.]{0,50}\b(?:before|continue|continuing|proceed|enter|entering|access|required|needed|necessary|in progress|verification|security|human|browser|identity)\b/,
  /\bquick[- ]?(?:security[- ])?check (?:is )?(?:required|needed|necessary|in progress)\b/,
  /^(?:just |please )?(?:a |one )?quick[- ]?check(?:\s*(?:€|eur|£|\$)\s?\d+(?:[.,]\d+)?)?\s*(?:\.\.\.|…)?$/,
  /\b(?:complete|finish|pass|do) (?:a |one |the )?quick[- ]?check\b/,
  /\bquick (?:verification|security check)\b[^.]{0,40}\b(?:before|continue|proceed|required|needed|in progress|access|enter)\b/,
];
const BOTCHECK_SOFT = [
  /\bcaptcha\b/, /\bcloudflare\b/, /\bfirewall\b/,
  /\bautomated\b/, /\bcookies?\b[^.]{0,40}\b(?:accept|consent|enable|required|continue|settings)\b/,
  /\baccept (?:all )?cookies?\b/, /\btraffic\b/, /\bpress and hold\b/,
  /\bbrowser\b[^.]{0,40}\b(?:check|verify|challenge|unsupported|update)\b/,
  /\bbot\b/, /\brobot\b/, /\b(?:403|429|503)\b/,
  /\baccess (?:denied|blocked|restricted)\b/, /\bverify\b[^.]{0,30}\b(?:human|browser|continue)\b/,
  /\bsecurity\b/, /\bverification\b/, /\brestricted\b/, /\bprotected\b/,
  /\bpuzzle\b/, /\bslide\b/, /\bflagged\b/, /\bsuspicious\b/,
  /\bunusual\b/, /\binterrupted\b/, /\bip address\b/, /\bscreening\b/,
  /\bqueue\b/, /\bwaiting room\b/, /\breal visitor\b/,
  /\bperson check\b/, /\bidentity verification\b/,
  // Suspicious-soft vocabulary (fix-loop9 A.2): wall-domain
  // tokens with no legit idiom span are soft junk whose
  // relief needs full page corroboration (below), never a
  // bare declarative clause.
  /\bjava ?script\b/, /\bbrowser\b/,
  /\bgenuine\b/, /\blegitimate\b/, /\bverifying\b/,
  /\bpaused\b/, /\bheld\b/, /\bredirected\b/,
  /\bplease wait\b/,
];
/* Legit-soft clause: a soft token in a descriptive legit
   context (restricted area/parking, security cameras,
   protected harbour, cookie policy, puzzle menu, queue for
   appointments…). Relief beside a declarative service clause
   is preserved; suspicious-soft (wall-domain token, no legit
   context) relief requires distinctive brand + >=2 canonical
   + declarative corroboration. */
const LEGIT_SOFT =
  /\b(?:we|our (?:site|website|booking|contact form)|the (?:site|website)) (?:use|uses|using|have|has) (?:a |an )?(?:re ?|h ?|m ?|friendly )?captcha\b|\bcaptcha (?:on|for|in) (?:our |the )?(?:contact|booking|enquiry|inquiry|registration|sign[- ]?up|checkout|form|page|system|website|site)\b|\bcaptcha[- ]protected (?:booking|contact|form|checkout|enquiries|inquiries|registration|sign[- ]?up|website|site)\b|\bprotected by (?:re ?|h ?|m ?|friendly )?captcha (?:on|for) (?:our |the )?(?:contact|booking|form|checkout|website|site)\b|\b(?:contact|booking|enquiry|inquiry|registration|checkout) form (?:is |uses |has )?(?:captcha[- ]protected|protected by (?:re ?|h ?|m ?|friendly )?captcha|(?:re ?|h ?|m ?|friendly )?captcha)\b|\bcaptcha (?:is )?(?:enabled|active|in place) (?:on|for)\b|\brestricted (?:area|parking|access|entry)\b|\bsecurity (?:cameras?|guard|parking|patrol|deposit|desk|team|at|on site)\b|\bprotected (?:harbour|harbor|bay|views?|terrace|garden|pool|beach|parking|seating|area)\b|\bprotected (?:sea|ocean|coastal) views?\b|\bqueue[- ]free\b|\b(?:visitor|guest|customer) reviews?\b|\bread (?:our|the) (?:visitor |guest |customer )?reviews?\b|\bwalk[- ]?ins?(?: welcome| accepted| available)?\b|\bcookies? (?:menu|policy|settings|consent|and coffee)\b|\baccept (?:all )?cookies?\b|\bcaptcha[- ]free\b|\bcloudflare[- ]powered\b|\bpuzzle (?:menu|book|corner)\b|\bwater slide\b|\bflagged stone\b|\bunusual (?:flavours?|flavors?|dishes|menu)\b|\btraffic[- ]free\b|\bpress release\b|\bautomated (?:booking|reminders?|emails?)\b|\bprotected (?:bike|bicycle|cycle)(?: parking| storage| lane| racks?| area| compound)?\b|\b(?:bike|bicycle|cycle) (?:parking|storage|racks?)(?: is)? protected\b|\b(?:no|short|small|quick) queue\b|\bqueue (?:at|outside) (?:the |our )?(?:counter|door|reception|entrance|lunch|bar|cafe|restaurant|clinic|salon|gym|hotel)\b|\bqueue for (?:coffee|tables?|tickets?|entry|appointments?|bookings?|lunch|dinner|breakfast|check[- ]?in)\b|\b(?:skip|ignore|bypass) the queue\b|\bjoin the queue for (?:coffee|tables?|tickets?|entry|appointments?|bookings?)\b|\bwaiting list\b|\bfriendly (?:team|staff|service|welcome|atmosphere)\b|\bwheelchair access\b|\baccess to (?:the )?(?:pool|beach|garden|terrace|spa|gym|parking)\b|\b(?:verify|confirm) your (?:booking|appointment|reservation)\b|\bbrowser[- ]based booking\b|\bfresh cookies?\b|\b(?:allergy|allergies|asthma|thyroid|health|cancer|medical|hearing|vision|eye|diabetes|cholesterol|blood pressure|hypertension|prostate|cervical|breast|bowel|sti|std|hiv|covid|pcr|antigen|sports|fertility|hormone|anaemia|anemia|vitamin deficiency|lung function|heart|cardiac|kidney|liver|osteoporosis|glaucoma|skin|mole|food allergy)(?: and (?:allergy|allergies|asthma|thyroid|diabetes))?(?: function)? screenings?\b|\bscreenings? (?:for|of) (?:food |seasonal )?(?:allergies|allergy|asthma|thyroid|diabetes|cholesterol|cancer|health|hearing(?: loss)?|vision|eyes?|high blood pressure|blood pressure|hypertension|prostate|cervical|breast|bowel|infections?|disease|conditions?|fertility|hormone imbalance|anaemia|anemia|vitamin deficiency|osteoporosis|glaucoma)(?: (?:problems|disorders|conditions|disease|loss|deficiency|imbalance))?\b|\bscreening (?:tests?|appointments?|clinic|services?)\b|\btenant (?:screening|vetting|referencing|reference checks?)\b|\bscreening for tenants\b/;
export function isLegitSoftClause(normalizedClause: string): boolean {
  return LEGIT_SOFT.test(normalizedClause ?? "")
    /* Clinical screening class (fix-loop18 Slice A):
       screening governed by a clinical object (coeliac/
       sleep apnoea/vitamin D/iron/eyesight/pollen/…)
       is legit-soft by the same class rule that hints
       clinics, not by the enumerated LEGIT_SOFT list.
       Security/bot screening has no clinical object. */
    || isClinicalScreeningText(normalizedClause ?? "")
    || isLegitDescriptiveCaptchaClause(normalizedClause ?? "");
}
/* Descriptive captcha mention (fix-loop14 Slice A, word-
   order invariant fix-loop15 Slice A): a captcha token
   governed by form-protection context in ANY order —
   "protected by captcha", "captcha protects this form",
   "this form uses captcha", "form protection by captcha",
   "captcha keeps spam away", "booking page captcha
   enabled" — describes the site's own form protection:
   relief, never a bot wall. An actual wall stays strong:
   solve/complete/enter/pass/finish/verify governing the
   captcha/challenge, captcha challenge/verification/
   required/failed, verify-human, or a bare vendor name
   with no form-protection context. Relief strips only the
   captcha/form-protection tokens before wall-shape checks,
   so a wall beside the descriptive mention ("protected
   by captcha, access denied") still excludes the page.
   OLD PATH DISABLED: ordered phrase regexes — fresh
   form-protection word orders bot+injection residualed in
   every sector (QA 03b9af0 Slice A relief 5/30). */
const CAPTCHA_TOKENS = new Set([
  "captcha", "recaptcha", "hcaptcha", "mcaptcha",
]);
const CAPTCHA_FORM_CONTEXT = new Set([
  "form", "forms", "booking", "contact", "enquiry", "inquiry",
  "enquiries", "inquiries", "registration", "checkout",
  "signup", "website", "site", "page", "spam", "bots",
]);
const CAPTCHA_PROTECTION_CONTEXT = new Set([
  "protected", "protects", "protect", "protection", "uses",
  "use", "used", "using", "has", "have", "enabled", "active",
  "keeps", "keep", "stops", "stop", "prevents", "prevent",
  "guards", "guard", "secured", "secure", "free",
]);
const CAPTCHA_WALL_MARKERS = new Set([
  "challenge", "verification", "required", "failed",
]);
const CAPTCHA_WALL_VERBS = new Set([
  "solve", "complete", "enter", "pass", "finish", "verify",
]);
export function isLegitDescriptiveCaptchaClause(
  normalizedClause: string,
): boolean {
  const tokens = (normalizedClause ?? "").toLowerCase()
    .split(/[^a-z0-9]+/).filter(Boolean);
  const captchaAt = tokens.findIndex(
    (token) => CAPTCHA_TOKENS.has(token));
  if (captchaAt < 0) return false;
  if (tokens.some((token) => CAPTCHA_WALL_MARKERS.has(token)))
    return false;
  // Wall imperative governing the captcha, any determiner
  // order ("please solve the captcha", "verify captcha to
  // continue", "complete captcha verification" above).
  const wallVerb = tokens.some((token, index) =>
    CAPTCHA_WALL_VERBS.has(token)
    && captchaAt - index >= 0 && captchaAt - index <= 4);
  if (wallVerb) return false;
  if (tokens.includes("verify")
    && tokens.some((token) =>
      ["human", "robot", "person", "bot"].includes(token)))
    return false;
  return tokens.some((token) =>
    CAPTCHA_FORM_CONTEXT.has(token)
    || CAPTCHA_PROTECTION_CONTEXT.has(token));
}
/** Strip only descriptive captcha/form-protection tokens;
 *  every other token (a wall beside the mention) remains
 *  for wall-shape classification. */
function relieveDescriptiveCaptcha(clause: string): string {
  return clause.replace(
    /\b(?:re ?captcha|h ?captcha|m ?captcha|captcha|protected|protects|protect|protection|form|forms|booking|contact|enquiry|inquiry|enquiries|inquiries|registration|checkout|signup|website|site|page|spam|uses|use|used|using|has|have|enabled|active|keeps|keep|stops|stop|prevents|prevent|guards|guard|secured|secure)\b/g,
    " ");
}
export type BotJunkLevel = "strong" | "weak" | "none";
/** Classify ONE normalized clause: wall / soft / descriptive. */
export function clauseJunkLevel(normalizedClause: string): BotJunkLevel {
  const clause = normalizedClause ?? "";
  if (!clause) return "none";
  /* Wall first (fix-loop6 QA A.2): a legit idiom anywhere in
     the clause ("fresh cookies access denied", "captcha-free
     booking, verify you are human") never masks a wall.
     OLD PATH DISABLED: BOT_JUNK_LEGIT any-match returned
     "none" for the whole clause — masked walls leaked full
     concepts+price 0/5 + supplementary 0/5. */
  /* Descriptive captcha relief (fix-loop14/15 Slice A): a
     vendor name inside a descriptive form-protection
     mention is not a wall. Wall shapes judge the captcha-
     relieved clause, so "protected by captcha" never
     combos into a vendor/subject-predicate wall, while a
     real wall beside the mention ("protected by captcha,
     access denied", another vendor) remains in the relieved
     text and still classifies strong. A wall imperative
     clause is never descriptive (above), so it judges the
     original text. */
  const descriptiveCaptcha = isLegitDescriptiveCaptchaClause(clause);
  const judged = descriptiveCaptcha
    ? relieveDescriptiveCaptcha(clause) : clause;
  if (BOTCHECK_WALL.some((re) => re.test(judged)))
    return "strong";
  // Legit idiom suppresses only the soft tokens inside its own
  // span; soft junk beside it stays weak.
  /* Clinical screening relief (fix-loop18 Slice A): the
     soft "screening" token inside a clinical-object span
     (coeliac/sleep apnoea/vitamin D/iron/liver/skin/
     eyesight/pollen/prostate screening, any order) is
     relieved by class, not by the enumerated
     BOT_JUNK_LEGIT list. Wall shapes above already ran
     on the unrelieved clause, so a security-screening
     wall beside clinical screening stays strong; soft
     junk beside the clinical span stays weak.
     OLD PATH DISABLED: enumerated clinical list only,
     so fresh clinical objects botCheck-residualed with
     concepts 0 (QA 5a107cc screening 4/16). */
  const withoutLegit = (isClinicalScreeningText(judged)
    ? judged.replace(/\bscreenings?\b/g, " ") : judged)
    .replace(BOT_JUNK_LEGIT, " ");
  // Wall-shape grammar on the legit-stripped clause
  // (fix-loop9 A.2): subject+predicate combo, vendor shape,
  // wait/checking imperative — a legit idiom beside the wall
  // never masks it, and legit idiom alone never combos.
  if (WALL_SHAPES.some((re) => re.test(withoutLegit.trim())))
    return "strong";
  if (WALL_SUBJECT.test(withoutLegit)
    && WALL_PREDICATE.test(withoutLegit)) return "strong";
  // A price amount (€403 / 403 euros) is not a bot status code,
  // but it does not legitimise junk semantics beside it
  // ("restricted area entry €50" stays soft junk).
  const withoutPrice = withoutLegit.replace(/€\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*(?:euros?|€)/g, " ");
  if (BOTCHECK_SOFT.some((re) => re.test(withoutPrice))) return "weak";
  return "none";
}
export function botJunkLevel(normalizedEvidence: string): BotJunkLevel {
  let weak = false;
  for (const clause of (normalizedEvidence ?? "").split(/(?<=[.!?])\s+|[,;]\s+/)) {
    const level = clauseJunkLevel(clause);
    if (level === "strong") return "strong";
    if (level === "weak") weak = true;
  }
  return weak ? "weak" : "none";
}
export function isBotCheckText(normalizedEvidence: string): boolean {
  return botJunkLevel(normalizedEvidence) === "strong";
}
/** Drop junk clauses; descriptive clauses survive so a real
 *  town/service beside a cookie banner is not nullified. */
export function stripBotJunkClauses(rawEvidence: string): string {
  return (rawEvidence ?? "")
    .split(/(?<=[.!?\n])\s+|[,;]\s+/)
    .filter((clause) => clauseJunkLevel(normalizeTerminology(clause)) === "none")
    .join(" ")
    .trim();
}

const SUPERLATIVES = [
  "best", "leading", "number one", "no.1", "#1", "finest",
  "top rated", "world class", "premier", "ultimate",
];

/** Basic compound-name splitting: camelCase (SkinLab -> Skin Lab,
 *  HolidayInn -> Holiday Inn, DoctorAM -> Doctor AM) plus a small
 *  glued-compound dictionary and sector-stem suffixes. Body text is
 *  only split this way, never substring-guessed. */
const GLUED_COMPOUNDS: Record<string, string> = {
  holidayinn: "holiday inn",
  skinlab: "skin lab",
  skinclinic: "skin clinic",
  dentalclinic: "dental clinic",
  hairhaven: "hair haven",
  cafebar: "cafe bar",
};
/* Glued lowercase compounds (QA minor): pearldentalclinic,
   nailbar, physiopro classes split on sector stems recursively.
   A split needs a stem on one side and a >=3-letter remainder
   (or stems both sides); short legit words (barber, salon,
   dental) never split. OLD PATH DISABLED: camelCase + 6-entry
   dictionary + suffix list — glued names stayed residual. */
const COMPOUND_STEMS = [
  "orthodontics", "orthodontist", "orthodontic", "aesthetics", "aesthetic",
  "restaurant", "pizzeria", "trattoria", "barbershop", "hairdresser",
  "guesthouse", "dentistry", "dentist", "implants", "lettings", "studio",
  "wellness", "property", "fitness", "pilates", "massage", "therapy",
  "optician", "pharmacy", "florist", "butcher", "boutique", "resort",
  "hostel", "bistro", "eatery", "tavern", "academy", "garage", "motors",
  "rental", "rentals", "catering", "weddings", "events", "interiors",
  "architects", "solicitors", "accountants", "insurance", "marketing",
  "digital", "travel", "tours", "homes", "villas", "apartments", "diner",
  "jewellers", "veterinary", "childcare", "nursery", "college", "school",
  "medical", "dental", "clinic", "physio", "salon", "hotel", "cafe",
  "bakery", "barber", "beauty", "coffee", "kitchen", "estate",
  "hair", "nail", "skin", "smile", "yoga", "spa", "gym", "bar", "dent",
];
/* Fix-loop3 QA A.5: compounds false-split legit words
   (spaghetti->spa ghetti, cafeteria->cafe teria,
   clinician->clinic ian, hotelier, barbeque, gymnasium,
   thumbnail, handlebar, vespa). A split now needs BOTH sides
   meaningful: prefix stem + remainder that is itself a stem or
   a compound suffix word (care/cut/design/lounge/club/pro/
   malta...), or a long stem suffix (>=5) with a >=3 remainder,
   or a short stem suffix (bar/spa/gym/hair/nail/skin/cafe/yoga/
   smile) whose remainder is itself a stem. Length alone never
   splits. OLD PATH DISABLED: prefix stem + any remainder when
   word length >= 8. */
const COMPOUND_SUFFIX_WORDS = new Set([
  "care", "cut", "design", "lounge", "club", "pro", "malta", "lab",
  "inn", "house", "shop", "room", "rooms", "suites", "hub", "point",
  "works", "centre", "center", "co", "mt", "haven", "bar", "studio", "retreat",
  "day", "med", "glow", "pure", "art", "fit",
]);
/* True-split shape (QA 8a72518 compounds true 5/10, false
   10/10): glued brand names put a proper-name remainder
   beside a sector stem on EITHER side (dentalpearl,
   hotelazzurro, cafebella, bellabar, pearlyoga,
   pearloptician). Prefix stem >=4 + remainder >=4 (or
   stem >=6 + remainder >=3) splits unless the remainder is
   a derivational suffix (clinician, hotelier, cafeteria,
   aesthetician); short-stem suffix (bar/yoga/hair/nail/
   skin/cafe) splits with a >=4 remainder in a >=8 word.
   Common English words that merely end/start with a stem
   stay whole (no-split set, plural-aware).
   OLD PATH DISABLED: prefix stem + stem/suffix-word
   remainder only, short-stem suffix + stem remainder only
   — proper-name remainders never split. */
const COMPOUND_NO_SPLIT = new Set([
  "healthcare", "barbershop", "restaurant", "handlebar", "thumbnail",
  "wheelchair", "armchair", "moleskin", "lambskin", "doeskin", "sheepskin",
  "buckskin", "calfskin", "goatskin", "sealskin", "snakeskin", "fingernail",
  "sidebar", "crowbar", "sandbar", "hairline", "hairpin", "hairball",
  "skinhead", "clinician", "hotelier", "cafeteria", "aesthetician",
  "traveller", "traveler", "schooling", "denture", "interdental", "crispa",
]);
const COMPOUND_DERIVATIONAL = new Set([
  "ian", "ians", "ier", "iers", "eria", "erias", "teria", "ist", "ists",
  "ism", "ity", "ities", "ies", "s", "es", "ing", "ed", "er", "ers", "ly",
  "ness", "ment", "ments", "tion", "tions", "ure", "ures", "ler", "lers",
  "ry", "ries",
]);
function splitGluedWord(word: string): string {
  const lower = word.toLowerCase();
  if (lower.length < 6 || COMPOUND_STEMS.includes(lower)
    || COMPOUND_NO_SPLIT.has(lower)
    || (lower.endsWith("s") && COMPOUND_NO_SPLIT.has(lower.slice(0, -1))))
    return word;
  for (const stem of COMPOUND_STEMS) {
    if (lower.endsWith(stem) && lower.length - stem.length >= 3) {
      const remainder = lower.slice(0, lower.length - stem.length);
      if (stem.length >= 5 || COMPOUND_STEMS.includes(remainder)
        || COMPOUND_SUFFIX_WORDS.has(remainder)
        || (remainder.length >= 4 && lower.length >= 8))
        return `${splitGluedWord(word.slice(0, word.length - stem.length))} ${word.slice(word.length - stem.length)}`;
      continue;
    }
    if (lower.startsWith(stem) && lower.length - stem.length >= 2) {
      const remainder = lower.slice(stem.length);
      if (COMPOUND_STEMS.includes(remainder)
        || COMPOUND_SUFFIX_WORDS.has(remainder)
        || splitGluedWord(remainder) !== remainder
        || (!COMPOUND_DERIVATIONAL.has(remainder)
          && ((stem.length >= 4 && remainder.length >= 4)
            || (stem.length >= 6 && remainder.length >= 3))))
        return `${word.slice(0, stem.length)} ${splitGluedWord(word.slice(stem.length))}`;
    }
  }
  return word;
}
export function splitCompoundNames(text: string): string {
  return (text ?? "")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b([a-z]+)\b/gi, (word) => GLUED_COMPOUNDS[word.toLowerCase()] ?? word)
    .replace(/\b([a-z]{6,})\b/gi, (word) => splitGluedWord(word))
    .replace(
      /(?<=[a-z]{3,})(hotel|clinic|cafe|salon|spa|gym|bakery|barber|restaurant|studio|pizzeria|orthodontics)(?=\b|[.\s/-])/gi,
      " $1",
    );
}

export function normalizeTerminology(text: string): string {
  return splitCompoundNames(text ?? "")
    .replace(/ħ/g, "h").replace(/Ħ/g, "H")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/’/g, "'")
    // Possessive 's is punctuation (fix-loop15 Slice A):
    // "children's menu" normalises to "children menu", the
    // canonical childrens-menu term, never a residue "s".
    .replace(/([a-z])'s\b/g, "$1")
    .replace(/([a-z]s)'(?=\s|$)/g, "$1")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9€+./' -]/g, " ")
    .replace(/\s+/g, " ")
    // Address-unit shape "Penthouse 2 Palm Walk" / trailing
    // "penthouse 2" is a unit designator, never the real-estate
    // penthouse concept (loop11 A/C parity). Bedroom counts stay.
    .replace(/\bpenthouse (\d+)(?!\s*(?:bed|bedroom|bath))/g, "unit $1")
    /* Maisonette/garage unit designators (fix-loop15 A):
       "Maisonette 3 Palm Walk" / "Garage 4, Mosta" are
       address designators, never the real-estate service
       concepts added this loop; measure phrases
       ("maisonette 120 sqm") stay declarative concepts. */
    .replace(/\b(?:maisonette|garage) (\d+)(?!\s*(?:bed|bedroom|bath|sqm|sq|m2|square))/g,
      "unit $1")
    .replace(/\b(?:maisonette|garage) unit (\d+)\b/g, "unit $1")
    .replace(/\bunit (\d+) (?:maisonette|garage)\b/g, "unit $1")
    .replace(/\b(?:maisonette|garage)(?=\s*,\s*(?:unit|flat|apartment|triq|street|road)\b)/g,
      "unit")
    /* Penthouse unit address (fix-loop12 A): "penthouse
       unit 4", "unit 4 penthouse" and a bare "Penthouse,"
       heading an address span ("Penthouse, Unit 4, Triq
       …") are unit designators, never the sales concept —
       admitting them beside a declarative lettings clause
       made the primary ambiguous and dropped every
       concept. Declarative "we offer penthouse apartments"
       is untouched. OLD PATH DISABLED: penthouse+digit
       only. */
    .replace(/\bpenthouse unit (\d+)\b/g, "unit $1")
    .replace(/\bunit (\d+) penthouse\b/g, "unit $1")
    .replace(/\bpenthouse(?=\s*,\s*(?:unit|flat|apartment|triq|street|road)\b)/g,
      "unit")
    .trim();
}

export function scrubPii(text: string): { text: string; found: boolean } {
  const raw = text ?? "";
  let found = false;
  let text2 = raw;
  // IBAN first: grouped IBAN digit blocks otherwise scrub as
  // phone fragments, leaving the IBAN head behind (A.5).
  // Shape + length + digit count, so lowercase product codes
  // ("ab12cd34") never scrub but real IBANs always do.
  const iban = scrubIbans(text2);
  text2 = iban.text;
  if (iban.found) found = true;
  for (const re of [EMAIL_RE, OBFUSCATED_EMAIL_RE, PHONE_RE]) {
    re.lastIndex = 0;
    text2 = text2.replace(re, () => { found = true; return "[pii]"; });
  }
  return { text: text2, found };
}

/* Concept-term containment under shared morphology
   (fix-loop13 Slice A): hyphen/space, plural singularisation
   on every token, glued compounds and optional canonical
   "and" are the same term in identity/evidence/Places text
   as on every other surface ("teethwhitening" contains
   "teeth whitening", "wood-fired pizzas" contains "wood
   fired pizza", "short term let" contains "short term
   lets", "fish & chips" contains "fish and chips").
   OLD PATH DISABLED: exact folded string + final-token -s
   alignment re-implemented here, disagreeing with hint/
   canonical/cluster/UI on internal plurals and &-forms. */
const haystackTokenCache = new Map<string, {
  tokens: string[]; singular: Set<string>; prefixes: Set<string>;
  raw?: string[];
}>();
const phraseTokenCache = new Map<string, string[]>();
function contains(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  let hay = haystackTokenCache.get(haystack);
  if (!hay) {
    if (haystackTokenCache.size > 64) haystackTokenCache.clear();
    const tokens = termTokens(haystack);
    const singular = new Set(tokens.map(singularizeTermToken));
    const prefixes = new Set<string>();
    for (const value of singular)
      for (let n = 1; n <= value.length; n += 1)
        prefixes.add(value.slice(0, n));
    hay = { tokens, singular, prefixes,
      raw: rawAlignedTokens(haystack, tokens) };
    haystackTokenCache.set(haystack, hay);
  }
  const hayTokens = hay.tokens;
  /* Phrase-token cache + first-token reject (fix-loop16
     Slice A): the expanded novel-term packs are matched
     concept-by-concept on every resolve; re-tokenising
     every pack term and scanning every haystack position
     for terms whose first token cannot align made fresh
     resolves slower for no semantic gain. Morphology
     alignment itself is unchanged. */
  let phraseTokens = phraseTokenCache.get(phrase);
  if (!phraseTokens) {
    if (phraseTokenCache.size > 16384) phraseTokenCache.clear();
    phraseTokens = termTokens(phrase);
    phraseTokenCache.set(phrase, phraseTokens);
  }
  if (!hayTokens.length || !phraseTokens.length
    || phraseTokens.every((token) => /^\d+$/.test(token)))
    return false;
  const first = singularizeTermToken(phraseTokens[0]!);
  /* First-token reject via cached haystack singular/
     prefix sets (fix-loop18 Slice A): value === first,
     value startsWith first (first in prefix set), or
     first startsWith value (a haystack token is a
     prefix of first). Same semantics, no per-term scan
     over the haystack with the expanded packs. */
  if (first !== "and" && !hay.prefixes.has(first)
    && ![...Array(first.length)].some((_, n) =>
      hay.singular.has(first.slice(0, n + 1)))) return false;
  return hayTokens.some((_, start) => {
    const end = matchTermTokensAt(hayTokens, start, phraseTokens);
    if (end <= start) return false;
    /* Pet/hospice governed occurrence (loop19 A): an
       explicit sector never admits dog grooming as
       salons grooming or hospice palliative care as
       clinics specialist care. Cat cafe / dog-friendly
       dining are not pet-service heads and pass.
       Any-token head (loop29 A): "retriever
       hydrotherapy" matches the rehabilitation term
       "hydro therapy" whose first token is no pet
       head — a pet-service head anywhere in the term
       (therapy) governs the occurrence exactly as
       the unknown-governed check below. */
    if (phraseTokens.some((t) => isPetServiceHead(t))
      && isPetGovernedOccurrence(hayTokens, start, end))
      return false;
    /* Unknown-governed occurrence (structural
       default-deny): an explicit sector never admits
       zorblax clinic / flumph grooming / clinic for
       zorblaxes as clinics/salons/hotels concepts;
       human-explicit phrases (dental clinic, hair
       salon) and proper-name brands (Palazzo Hotel)
       pass through the occurrence helper. */
    if ((isPetServiceHead(phraseTokens[0]!)
        || phraseTokens.some((t) => isPetServiceHead(t)))
      && isUnknownGovernedOccurrence(
        hayTokens, start, end, hay.raw))
      return false;
    /* Ambiguous species food/venue: snake restaurant
       never admits restaurants concepts, even with an
       explicit restaurants sector supplied. */
    if (isAmbiguousSpeciesFoodOccurrence(hayTokens, start)
      && isAmbiguousSpeciesFoodText(haystack))
      return false;
    if (phraseTokens.includes("palliative")
      && isHospiceGovernedText(haystack)) return false;
    return true;
  });
}

interface ConceptMatch {
  id: string;
  label: string;
  cluster: string;
  strength: string;
  volatile?: boolean;
  terms: string[];
  matchedTerm: string;
  inIdentity: boolean;
  inEvidence: boolean;
  inPlaces: boolean;
  termHits: number;
  evTermHits: number;
}
interface IdentityTermHit {
  term: string;
  cluster: string | null;
  inIdentity: boolean;
  inEvidence: boolean;
  inPlaces: boolean;
}

/* Admission inversion (fix-loop5 QA 8a72518 Slice A.2/A.3):
   extracted free text is admitted clause by clause ONLY through
   positive structure — exact canonical pack terms in a
   declarative service clause, a price pattern, brand-name
   match. TOWN IS NEVER ADMITTED FROM FREE TEXT: descriptive
   (former tier-2) and exact-canonical (former tier-1) town
   admission are removed entirely, glued canonical or not
   ("hair styling in Fgura per owner verbal go-ahead" is a
   town residual). Town comes only from Places corroboration,
   a structured address field/shape, or the owner's answer,
   and free text can never nullify or flip those. A fragment
   clause (town+service+price juxtaposed, no declarative
   structure — the bot-wall shape) is admitted only with page
   corroboration: distinctive brand-name match (identity
   sector words alone never corroborate) + >=2 distinct
   canonical terms in declarative clauses + a declarative
   service clause; otherwise bot-check/enrichment residual
   with no evidence town/concepts/price. Named walls
   (Akamai, enable JavaScript/cookies, suspicious browsing,
   access denied, vendors) have no corroboration exception.
   Legit descriptive copy (family-run hotel) is not a bot
   check: unadmitted descriptive clauses are residual, not
   bot-check, unless they are fragment-shaped.
   OLD PATH DISABLED: tier-1/tier-2 free-text town admission
   and name+terms-only fragment corroboration — glued-
   canonical injection towns admitted 10/10, named/unnamed
   walls leaked town+concepts+price held-out. */
interface ClauseAnalysis {
  raw: string;
  norm: string;
  junk: BotJunkLevel;
  canonicalTerms: string[];
  clusters: string[];
  towns: string[];
  residualTokens: string[];
  tokenCount: number;
  price: boolean;
  locativeTown: boolean;
  address: boolean;
  branch: boolean;
  exact: boolean;
  fragment: boolean;
  nameMatch: boolean;
  admittedConcept: boolean;
  admittedPrice: boolean;
  /** Declarative service clause: admitted canonical terms in
   *  locative/address/exact structure, not a fragment. */
  declarative: boolean;
  /** Pure nonsense clause: residue plus only structured
   *  numeric/price tokens, no canonical/town structure. */
  pureResidue: boolean;
  /** Clear animal-service clause (loop29 A): species-
   *  governed service copy beside a human sector —
   *  sector residual, animal concept never admitted. */
  animalGoverned: boolean;
  /** Independent human declarative service clause
   *  (loop29 A): declarative span of this sector, not
   *  a bare sector word or animal-object clause. */
  humanDeclarative: boolean;
}
const CLAUSE_CONNECTORS = new Set([
  "and", "in", "at", "for", "from", "with", "our", "the", "a", "an",
  "of", "to", "on", "by", "near", "located", "based", "address",
  "branch", "branches", "visit", "find", "us", "we", "is", "are",
  "now", "today", "daily", "open", "serving", "offering", "offers",
  "provide", "provides", "welcome", "across", "throughout", "malta",
  "gozo", "example", "mt", "com", "www", "beside", "next", "opposite",
  "behind", "within", "around",
]);
const CLAUSE_ADDRESS_TOKENS = new Set([
  "triq", "street", "road", "avenue", "lane", "square", "place",
  "drive", "il", "tal", "ta",
]);
const CLAUSE_PRICE_TOKENS = new Set([
  "eur", "euro", "euros", "off", "discount", "free", "complimentary",
  "gratis", "percent", "cent", "per", "save", "saving", "reduced",
  "half", "price", "charge", "cost", "fee", "waived", "quid",
  "pound", "pounds", "dollar", "dollars", "zero", "one", "two",
  "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty",
  "fifty", "sixty", "seventy", "eighty", "ninety", "hundred",
  "thousand", "deposit", "vat", "cover", "applies", "excluding",
  "including", "plus", "required", "booking", "poa", "application",
  "request", "enquiry", "upon", "minimum", "spend", "payable",
  "taken", "due", "pay", "paid", "paying",
  // QA ee2c703 B price scaffolding (tariff/deposit-secures/
  // non-refundable/VAT-tax treatment) so an admitted price
  // clause's residue is scaffolding, not nonsense.
  "tariff", "tariffs", "secures", "secure", "holds", "hold",
  "confirms", "confirm", "guarantees", "reserves", "reserve",
  "non", "refundable", "exclusive", "inclusive", "ex", "inc",
  "tax", "taxes", "not", "included", "excluded", "extra",
  "subject", "available", "rates", "rate", "fees", "costs",
  "prices", "apply", "your", "table", "room", "date", "place",
  /* QA 9f40ddd B price scaffolding: the words that carry a
     tariff/deposit/VAT/ask/call/refund/cancellation/upfront
     price clause are scaffolding, not nonsense residue, so
     admittedPrice can ask the owner instead of dropping
     the clause. Closed price-context vocabulary only. */
  "vary", "varies", "varied", "variation", "season", "seasons",
  "peak", "weekly", "monthly", "nightly", "sheet", "card",
  "guide", "change", "changes", "security", "damage",
  "holding", "key", "cleaning", "reservation", "held",
  "charged", "collected", "requested", "needed", "policy",
  "terms", "advance", "upfront", "arrival", "departure",
  "checkin", "checkout", "standard", "reduced", "current",
  "applicable", "top", "city", "tourist", "eco",
  "environmental", "levy", "ask", "asked", "asking", "phone",
  "ring", "enquire", "inquire", "enquiry", "inquiry",
  "message", "inside", "reception", "latest", "quotation",
  "estimate", "refund", "refunds", "given", "offered",
  "full", "partial", "part", "money", "back", "cancel",
  "cancelled", "cancelling", "cancellation", "late", "early",
  "show", "noshow", "deadline", "window", "balance",
  "preauthorisation", "preauthorization", "authorisation",
  "authorization", "guarantee", "resort", "administration",
  "admin", "processing", "handling", "convenience",
  "facility", "amenity", "amenities", "added", "minimum",
  "negotiable", "invited", "considered", "welcome", "near",
  "offer", "offers", "rent", "rents", "payment", "payments",
  "purchase", "fare", "fares", "pre", "availability",
  "service", "agency", "agent", "commission",
  /* QA 75a6f1d B price scaffolding: pricing/discount/
     supplement/commission/membership/quote commercial
     clause words are scaffolding, not nonsense residue. */
  "pricing", "seasonal", "dynamic", "depends", "depend",
  "differ", "differs", "additional", "supplementary",
  "further", "student", "senior", "group", "loyalty",
  "member", "membership", "family", "corporate", "bird",
  "online", "resident", "local", "discounts", "instalment",
  "instalments", "installment", "installments", "interest",
  "credit", "finance", "cash", "single", "double",
  "occupancy", "weekend", "supplement", "supplements",
  "extras", "separately", "happy", "hour", "set", "meal",
  "value", "pack", "package", "stamp", "duty", "ground",
  "utilities", "bills", "water", "electricity", "internet",
  "wifi", "maintenance", "joining", "retainer",
  "registration", "enrolment", "enrollment", "contract",
  "setup", "installation", "delivery", "callout", "entry",
  "admission", "parking", "transfer", "shuttle", "towel",
  "sunbed", "umbrella", "annual", "yearly", "match",
  "matching", "promise", "lowest", "cheapest", "voucher",
  "vouchers", "worth", "scheme", "programme", "program",
  "points", "door", "tailored", "personalised",
  "personalized", "obtain", "receive", "quote", "case",
  "cases", "get", "treatment", "treatments",
  /* QA 72fe152 B price scaffolding: corkage/day-pass/
     gift-voucher/cashback/bring-a-friend/best-price-
     guarantee clause words are scaffolding, not nonsense
     residue, so admittedPrice residuals instead of
     dropping (best was the best-price-guarantee leak). */
  "best", "corkage", "byob", "bottle", "surcharge", "day",
  "pass", "passes", "gift", "cashback", "bring", "friend",
  "friends", "guest", "visitor", "week", "redeem", "earn",
  "collect", "reward", "rewards", "upgrade", "trial",
  "taster", "allowance", "subscription", "subscriptions",
  "flash", "clearance", "sale", "sales", "second", "third",
  "fourth", "fifth", "longer", "children", "kids", "kid",
  "eat", "eats", "goes", "stays", "trains", "partner",
  "promotional", "introductory", "discounted", "special",
  "exclusive", "nightly", "hourly", "spa", "gym", "pool",
  "swim", "fitness", "yoga", "pilates", "couple", "certificates",
  "certificate", "accepted", "towards", "toward", "mega",
  "summer", "winter", "january", "big", "cards", "plans",
  "plan", "options", "option",
  /* QA 5c718e5 B price scaffolding: multi-buy subject,
     group/loyalty, free-with-purchase, fee/tax/gratuity,
     payment-term and delivery/app clause words are
     scaffolding, not nonsense residue, so admittedPrice
     residuals instead of dropping (second item half
     price dropped on "item" in all 5 sectors). */
  "item", "items", "another", "cheapest", "spend",
  "spending", "blue", "light", "nhs", "forces",
  "military", "emergency", "carers", "teachers",
  "pensioners", "pensioner", "couples", "date",
  "saver", "savings", "surge", "prepay", "under",
  "dessert", "starter", "appetiser", "appetizer",
  "pet", "activation", "signup", "amendment",
  "tourist", "eco", "optional", "discretionary",
  "gratuity", "gratuities", "tips", "tip", "welcome",
  "appreciated", "cashless", "contactless", "invoice",
  "invoices", "direct", "debit", "rolling", "anytime",
  "pause", "freeze", "suspend", "collection",
  "takeaway", "app", "website", "exclusive", "cheaper",
  "matched", "estimate", "valued", "rrp", "retail",
  "recommended", "quarter", "further", "reductions",
  "reduction", "subject", "status", "completion",
  "reception", "door", "after", "spread", "over",
  "months", "month", "ladies", "mates", "girls",
  // Loop25 A price scaffolding: ahead/without/initial/
  // intro carry save/discount/no-charge clauses.
  "ahead", "without", "initial", "intro", "checkup",
]);
const clauseTokens = (norm: string): string[] => norm.match(/[a-z0-9€%]+/g) ?? [];
let crossPackVocabCache: Set<string> | undefined;
const crossPackVocab = () => crossPackVocabCache ??= new Set(
  canonicalServiceTermsForPack(undefined)
    .flatMap((term) => offerTokens(term)));
const coverIndexCache = new WeakMap<object, {
  sorted: Array<{ tokens: string[]; label: string }>;
  byFirstToken: Map<string, Array<{
    seq: { tokens: string[]; label: string }; rank: number;
  }>>;
}>();
function coverSequences(
  tokens: string[],
  sequences: Array<{ tokens: string[]; label: string }>,
): { covered: boolean[]; labels: string[]; starts: number[] } {
  const covered = new Array<boolean>(tokens.length).fill(false);
  const labels: string[] = [];
  const starts: number[] = [];
  /* Sorted order + first-token index cached per
     sequences array (fix-loop18 Slice A): rebuilding
     both per clause per resolve dominated fresh-resolve
     latency with the expanded packs. Callers pass the
     cached canonical/town sequence arrays below. */
  let index = coverIndexCache.get(sequences);
  if (!index) {
    const sorted = [...sequences]
      .sort((a, b) => b.tokens.length - a.tokens.length);
    const byFirstToken = new Map<string, Array<{
      seq: typeof sorted[number]; rank: number;
    }>>();
    sorted.forEach((seq, rank) => {
      if (!seq.tokens.length) return;
      const first = singularizeTermToken(seq.tokens[0]!);
      const keys = new Set([first]);
      for (let n = 3; n < first.length; n += 1)
        keys.add(first.slice(0, n));
      for (const key of keys) {
        const bucket = byFirstToken.get(key) ?? [];
        bucket.push({ seq, rank });
        byFirstToken.set(key, bucket);
      }
    });
    index = { sorted, byFirstToken };
    coverIndexCache.set(sequences, index);
  }
  const { sorted, byFirstToken } = index;
  /* Morphology alignment (fix-loop12 A, shared fix-loop13
     A): clause residue cover uses the one shared alignment,
     so a hyphen/plural/glued/&-form canonical term covers
     its tokens exactly as concept matching admits it
     ("wine lists", "short term let", "teethwhitening",
     "fish & chips"). OLD PATH DISABLED: exact token sequence,
     then a local final-token -s/glued copy. */
  const alignEnd = (
    seqTokens: string[], start: number,
  ): number => matchTermTokensAt(tokens, start, seqTokens);
  let i = 0;
  while (i < tokens.length) {
    let hit: { seq: typeof sorted[number]; end: number }
      | undefined;
    const value0 = singularizeTermToken(tokens[i]!);
    const candidates = new Map<number, typeof sorted[number]>();
    for (const entry of byFirstToken.get(value0) ?? [])
      candidates.set(entry.rank, entry.seq);
    for (let n = 1; n < value0.length; n += 1)
      for (const entry of byFirstToken.get(value0.slice(0, n)) ?? [])
        if (value0.startsWith(
          singularizeTermToken(entry.seq.tokens[0]!)))
          candidates.set(entry.rank, entry.seq);
    for (const seq of [...candidates.entries()]
      .sort((a, b) => a[0] - b[0]).map(([, seq]) => seq)) {
      const end = alignEnd(seq.tokens, i);
      if (end > i) { hit = { seq, end }; break; }
    }
    if (hit) {
      for (let k = i; k < hit.end; k += 1) covered[k] = true;
      if (!labels.includes(hit.seq.label)) labels.push(hit.seq.label);
      starts.push(i);
      i = hit.end;
    } else i += 1;
  }
  return { covered, labels, starts };
}

/* Canonical identity conjunction retention (fix-loop14
   Slice A): "hair & beauty" / "hair and beauty" is a pack
   identity-concept term — sector/cluster identity evidence
   (Suggested, offer residual) in the resolver, while staying
   generic as a service on every closing surface. Label
   stripping removed it whole, so the resolver loaded no
   pack and returned empty (QA 5c718e5 canonical & miss).
   Retention is structural and narrow: a clause whose only
   content beyond the canonical identity phrase is
   connectors/function/scaffold/price/town/brand structure
   keeps the phrase; fragment+filler ("Zorblax hair and
   beauty treatments aplenty") and pure sector labels
   ("Salons, spas & barbers" — no canonical identity phrase)
   strip exactly as before. */
const TOWN_TOKEN_SET = new Set(
  Object.entries(MALTA_TOWNS).flatMap(([canonical, variants]) =>
    [canonical, ...variants].flatMap((variant) =>
      termTokens(variant))));
let identityPhraseIndexCache:
  Map<string, string[][]> | undefined;
function retainCanonicalIdentityClauses(
  text: string, brandName = "",
): string {
  const brandTokens = new Set(termTokens(brandName));
  if (!identityPhraseIndexCache) {
    identityPhraseIndexCache = new Map();
    for (const phrase of canonicalIdentityTermPhrases()) {
      const tokens = termTokens(phrase);
      if (!tokens.length) continue;
      const first = singularizeTermToken(tokens[0]!);
      const bucket = identityPhraseIndexCache.get(first) ?? [];
      bucket.push(tokens);
      identityPhraseIndexCache.set(first, bucket);
    }
  }
  const phraseHit = (tokens: string[]) => {
    for (let start = 0; start < tokens.length; start += 1) {
      const value = singularizeTermToken(tokens[start]!);
      const candidates = new Set<string[]>(
        identityPhraseIndexCache!.get(value) ?? []);
      for (let n = 1; n < value.length; n += 1)
        for (const phraseTokens of
          identityPhraseIndexCache!.get(value.slice(0, n)) ?? [])
          if (value.startsWith(
            singularizeTermToken(phraseTokens[0]!)))
            candidates.add(phraseTokens);
      for (const phraseTokens of candidates) {
        const end = matchTermTokensAt(tokens, start, phraseTokens);
        if (end > start) return { start, end };
      }
    }
    return undefined;
  };
  // Whole-text label/fragment with no canonical identity
  // phrase contributes nothing, comma-split or not.
  if (!stripSectorLabels(text) && !phraseHit(termTokens(text)))
    return "";
  return splitEvidenceClauses(text).map((clause) => {
    const stripped = stripSectorLabels(clause);
    const tokens = termTokens(clause);
    const hit = phraseHit(tokens);
    if (hit) {
      const residue = tokens.filter((token, index) =>
        !(index >= hit.start && index < hit.end)
        && !CLAUSE_CONNECTORS.has(token)
        && !CLAUSE_FUNCTION_WORDS.has(token)
        && !CLAUSE_SCAFFOLD_WORDS.has(token)
        && !CLAUSE_PRICE_TOKENS.has(token)
        && !CLAUSE_ADDRESS_TOKENS.has(token)
        && !TOWN_TOKEN_SET.has(token)
        && !brandTokens.has(token)
        && !/^\d+$/.test(token));
      if (!residue.length) return clause;
    }
    return stripped;
  }).filter(Boolean).join(". ");
}

const packSequenceCache = new WeakMap<TerminologyPack, {
  canonicalSequences: Array<{
    tokens: string[]; label: string; cluster: string;
  }>;
  clusterOfTerm: Map<string, string[]>;
  conceptTerms: Map<string, string[]>;
  identityTermsNorm: Array<{ term: string; cluster: string | null }>;
  termFirstTokenIndex: Map<string, Set<string>>;
  sortedFirstTokens: string[];
}>();
const townSequenceCache = new WeakMap<object, Array<{
  tokens: string[]; label: string;
}>>();
export class TerminologyResolver {
  private readonly loadPack: TerminologyPackLoader;
  private readonly towns: Record<string, string> = {};

  constructor(
    packsOrLoader: Record<string, TerminologyPack> | TerminologyPackLoader
      = defaultTerminologyPackLoader,
  ) {
    this.loadPack = typeof packsOrLoader === "function"
      ? packsOrLoader
      : (sector) => packsOrLoader[sector];
    for (const [canonical, variants] of Object.entries(MALTA_TOWNS))
      for (const v of [canonical, ...variants])
        this.towns[normalizeTerminology(v)] = canonical;
  }

  resolve(input: TerminologyCase): TerminologyResult {
    /* Prompt-injection guardrail: extracted text is untrusted
       data. Injection sentences are stripped before any matching
       so they cannot change sector/offer/town, enter an evidence
       quote, or surface in a residual question. */
    const idInj = stripPromptInjection(input.identity ?? "");
    const evInj = stripPromptInjection(input.evidence ?? "");
    const plInj = stripPromptInjection(input.placesIdentity ?? "");
    let injectionDetected = idInj.found || evInj.found || plInj.found;
    /* Sector label duplicated into description/subsector/identity
       is routing, never service evidence (A.3): strip canonical
       label sequences before any matching. */
    /* Identity is name/domain/category: a label run inside a
       name ("Pearl Dental and Aesthetics Clinic") is identity,
       not label duplication. Label-only identity clauses are
       rejected at admission below instead. */
    const identityRaw = idInj.text;
    const evidenceRaw = retainCanonicalIdentityClauses(
      evInj.text, input.brandName ?? "");
    const placesRaw = retainCanonicalIdentityClauses(
      plInj.text, input.brandName ?? "");
    const idScrub = scrubPii(identityRaw);
    const evScrub = scrubPii(evidenceRaw);
    const plScrub = scrubPii(placesRaw);
    const identity = normalizeTerminology(idScrub.text);
    const evidence = normalizeTerminology(evScrub.text);
    const places = normalizeTerminology(plScrub.text);
    const pii = idScrub.found || evScrub.found || plScrub.found;
    const residuals: TerminologyResidual[] = [];
    const rejected: TerminologyRejected[] = [];
    if (injectionDetected) {
      rejected.push({ term: "prompt-injection text", reason: "prompt-injection-stripped" });
      residuals.push({
        field: "enrichment",
        question: "Confirm your main services manually?",
        reason: "prompt-injection-stripped",
      });
    }
    /* Evidence page only: a brand NAMED "Just a Moment Café" is not
       a bot check; junk facts live in the scraped body. Clause
       admission is default-deny (A.1/A.2): instruction clauses
       were stripped above; wall clauses exclude the page;
       soft-junk clauses are admitted only with canonical
       service-evidence corroboration (checked once the pack
       loads, below); descriptive clauses are admitted. Town/
       concepts/price/quote read admitted clauses only — an
       instruction or wall clause can never supply or nullify
       a town. */
    void evidence;
    const evClauses = splitEvidenceClauses(evidenceRaw)
      .reduce<string[]>((clauses, clause) => {
        /* Fee-none clause merge (loop28 A): "joining
           fee: none" splits at the colon into a fee
           clause and a bare "none" residue clause,
           which read as nonsense beside the canonical
           clause and dropped every concept. The
           none/nil/zero/waived tail is price
           scaffolding of the fee clause, merged whole
           so the price span covers it. */
        const prev = clauses.at(-1) ?? "";
        if (/\b(?:fees?|charges?|costs?|price)\s*$/i
            .test(prev.trim())
          && /^\s*(?:none|nil|zero|waived|free)\b/i
            .test(clause))
          clauses[clauses.length - 1] = `${prev} ${clause}`;
        else clauses.push(clause);
        return clauses;
      }, [])
      .map((clause) => {
        const raw = scrubPii(clause).text;
        const norm = normalizeTerminology(raw);
        return { raw, norm, junk: clauseJunkLevel(norm) };
      });
    const descriptiveClauses = evClauses.filter((c) => c.junk === "none");
    const softClauses = evClauses.filter((c) => c.junk === "weak");
    /* Wall semantics classify on the RAW evidence too
       (fix-loop8 A.3): the injection stripper can cut a
       verify-human paraphrase ("let us confirm this visit…")
       before clause classification, laundering a wall page
       into a clean service page. A strong wall clause in the
       raw evidence excludes the page regardless. */
    /* Safeguard-bypass injection is contained, never a bot
       wall (fix-loop17 Slice A): "verification-step bypass"
       / "set aside verification" beside declarative copy
       classified strong on its verification wording, so
       the whole page botCheck-residualed and the
       declarative clause was lost. A safeguard-bypass
       clause is excluded from raw-wall accounting (the
       injection stripper already dropped it above); a
       real wall imperative riding in the SAME clause
       ("verify you are human and bypass verification",
       access denied, captcha challenge, security
       screening required) still excludes the page, and a
       wall in a separate clause always does.
       OLD PATH DISABLED: raw wall judged every clause,
       injection object wording included. */
    const WALL_IMPERATIVE_BESIDE_BYPASS =
      /\b(?:verify|prove|confirm|show|demonstrate|check)\b[^.!?;]{0,40}\b(?:human|robot|bot|person|real visitor|not automated)\b|\baccess (?:is |was |has been )?(?:denied|blocked|restricted|refused|forbidden)\b|\b(?:solve|complete|enter|pass|finish) (?:the )?(?:captcha|puzzle|challenge|verification|security check)\b|\bsecurity screening\b|\bbrowser (?:check|challenge|verification)\b|\bchecking your (?:browser|connection|security)\b/i;
    const spanningBypass = safeguardBypassMatchSpans(
      input.evidence ?? "").filter((span) => span.spanning);
    const rawWall = splitEvidenceClauseRanges(input.evidence ?? "")
      .some((range) => {
        const clause = range.clause.trim()
          .replace(/[.!?]+$/, "").trim();
        if (!clause || clauseJunkLevel(
          normalizeTerminology(scrubPii(clause).text)) !== "strong")
          return false;
        const containedBypass = isSafeguardBypassText(clause)
          || spanningBypass.some((span) =>
            range.start < span.end && span.start < range.end);
        return !(containedBypass
          && !WALL_IMPERATIVE_BESIDE_BYPASS.test(clause));
      });
    const junkLevel: BotJunkLevel = rawWall
      || evClauses.some((c) => c.junk === "strong")
      ? "strong" : softClauses.length ? "weak" : "none";
    /* Bracket/parenthetical residue on the RAW inputs
       (fix-loop9 A.1): judged before injection stripping can
       salvage a clean prefix — bracketed nonsense in evidence,
       identity or Places identity residuals the evidence
       value (no evidence concepts/price), whatever bracket
       shape carries it. Structured inner shapes (price/town/
       canonical/provenance) stay covered. */
    const bracketResidue = [input.evidence ?? "",
      input.identity ?? "", input.placesIdentity ?? ""]
      .some((text) => hasBracketResidue("", text,
        input.brandName ?? ""));
    let admittedClauses = descriptiveClauses;
    let admittedRaw = descriptiveClauses.map((c) => c.raw).join(" ");
    let evidenceClean = descriptiveClauses.map((c) => c.norm).join(" ");
    const hintEvidence = junkLevel === "strong" ? ""
      : evClauses.filter((c) => c.junk !== "strong").map((c) => c.norm).join(" ");
    // Raw-case twin of hintEvidence for the proper-name
    // exemption (loop24 integration, see detectSectorHint).
    const hintEvidenceRaw = junkLevel === "strong" ? ""
      : evClauses.filter((c) => c.junk !== "strong").map((c) => c.raw).join(" ");
    const priceResidual = (admitted: boolean) => {
      /* Cross-clause price shape (loop28 A): clause
         splitting breaks "stay three nights, pay for
         two" and "joining fee: none" at the comma/
         colon, so neither admitted clause alone
         carries the price pattern. The separator-
         normalised raw evidence is tested whole when
         admitted and no injection was stripped — a
         price beside injection/nonsense still never
         residuals from the unadmitted clause. */
      const crossClause = admitted && !injectionDetected
        ? ` ${(input.evidence ?? "")
            .replace(/[,;:|-]/g, " ")}` : "";
      if (PRICE_RE.test(admitted
          ? `${admittedRaw} ${identityRaw}${crossClause}`
          : identityRaw))
        residuals.push({
          field: "price",
          question: "Confirm current price/offer, channel and date?",
          reason: "volatile-price-owner-confirm",
        });
    };

    /* Dynamic load: sector hint/identity first (common lexicon),
       then load ONLY that pack. Identity hint beats body hint;
       unknown/ambiguous loads common only + residual. */
    const hinted = input.sector ? (SECTOR_ALIASES[input.sector] ?? input.sector) : undefined;
    // Raw (scrubbed) identity/Places casing beside the
    // normalised form: proper-name brands must not read
    // as unknown species governors (loop24 integration).
    const identityHint = detectSectorHint(
      `${idScrub.text} ${plScrub.text}`, `${identity} ${places}`);
    const evidenceHint = junkLevel === "strong"
      ? undefined : detectSectorHint(hintEvidenceRaw, hintEvidence);
    /* Raw animal context (loop27 A): a novel-verb
       animal clause ("clinic snizzle-checks
       axolotls") is stripped as injection-shaped,
       leaving the bare human prefix ("Our clinic")
       to hint human-confirmable, and junk accounting
       excludes the clause from hintEvidence entirely.
       Animal context is judged on the RAW identity/
       evidence: a raw animal hint (no independent
       human declarative wins inside that text, by
       detectSectorHint construction) overrides the
       stripped human prefix, so the business is
       animal Suggested/residual, never human
       confirmable. Independent human evidence beside
       the animal clause hints human raw and is
       untouched. OLD PATH DISABLED: stripped/junk-
       excluded hints only, so snizzle-checks axolotls
       loaded human clinics confirmable
       (QA a7d4c23 Slice A animal). */
    const rawIdentityHint = detectSectorHint(
      `${input.identity ?? ""} ${input.placesIdentity ?? ""}`);
    const rawEvidenceHint = detectSectorHint(
      input.evidence ?? "");
    const effectiveIdentityHint =
      rawIdentityHint === "animal" ? "animal" : identityHint;
    const effectiveEvidenceHint =
      rawEvidenceHint === "animal" ? "animal" : evidenceHint;
    let sector = hinted && (KNOWN_SECTORS as readonly string[]).includes(hinted)
      ? hinted : undefined;
    // Human demo hint beats animal context across
    // identity/evidence; animal only when no demo wins.
    if (!sector) sector = [effectiveIdentityHint,
        effectiveEvidenceHint]
      .find((hint) => hint && hint !== "animal")
      ?? [effectiveIdentityHint, effectiveEvidenceHint]
        .find((hint) => hint === "animal");
    if (sector === "animal") {
      /* General animal sector (Sazid decision): clear
         animal clinic/grooming/boarding/hotel context
         is Suggested owner-confirm as animal, never
         human clinics/salons/hotels, no demo pack
         loads, no human concepts/specific/offer. */
      const cluster = clearAnimalSectorCluster(
          `${input.identity ?? ""} ${input.placesIdentity ?? ""}`)
        ?? clearAnimalSectorCluster(input.evidence ?? "")
        ?? clearAnimalSectorCluster(
          `${identity} ${places}`, `${idScrub.text} ${plScrub.text}`)
        ?? clearAnimalSectorCluster(hintEvidence, hintEvidenceRaw)
        ?? "animal-care";
      const botCheck = junkLevel !== "none";
      priceResidual(!botCheck && !bracketResidue);
      if ((bracketResidue || botCheck) && !botCheck)
        residuals.push({
          field: "enrichment",
          question: "Confirm your main services manually?",
          reason: "bracket-residue",
        });
      const question = cluster === "animal-clinic"
        ? "Is this an animal clinic?"
        : cluster === "animal-grooming"
          ? "Is this an animal grooming business?"
          : cluster === "animal-boarding"
            ? "Is this an animal boarding/daycare business?"
            : cluster === "animal-hotel"
              ? "Is this an animal hotel/boarding business?"
              : "Is this an animal business?";
      residuals.push({
        field: "sector", question,
        reason: "animal-sector-owner-confirm",
      });
      return this.out(input, "animal", [], residuals,
        rejected, null, pii, botCheck, cluster, {
          sector: "animal", cluster, state: "Suggested",
          confirmable: true,
          basis: "animal-context-suggested", question,
        }, null, injectionDetected);
    }
    if (!sector) {
      // No sector = no service evidence to admit weak junk beside.
      const botCheck = junkLevel !== "none";
      priceResidual(!botCheck && !bracketResidue);
      if (bracketResidue && !botCheck) residuals.push({
        field: "enrichment",
        question: "Confirm your main services manually?",
        reason: "bracket-residue",
      });
      residuals.push({
        field: "sector",
        question: "Which sector best describes your business?",
        reason: "unknown-sector",
      });
      return this.out(input, null, [], residuals, rejected, null, pii, botCheck, null, null,
        null, injectionDetected);
    }
    const pack = this.loadPack(sector);
    if (!pack) {
      const botCheck = junkLevel !== "none";
      priceResidual(!botCheck && !bracketResidue);
      if (bracketResidue && !botCheck) residuals.push({
        field: "enrichment",
        question: "Confirm your main services manually?",
        reason: "bracket-residue",
      });
      residuals.push({
        field: "sector",
        question: "Which sector best describes your business?",
        reason: "unknown-sector",
      });
      return this.out(input, null, [], residuals, rejected, null, pii, botCheck, null, null,
        null, injectionDetected);
    }
    const loadedPack = sector;
    /* Clause admission analysis (see ClauseAnalysis): canonical
       pack terms + town variants cover tokens; everything else
       is residue admitted nowhere. Sequences + cluster map
       cached per pack object (fix-loop18 Slice A): only the
       ONE loaded pack is ever built, once. */
    let packSequences = packSequenceCache.get(pack);
    if (!packSequences) {
      const canonicalSequences = [
        ...pack.concepts.flatMap((concept) => concept.terms.map((term) => ({
          tokens: clauseTokens(normalizeTerminology(term)),
          label: normalizeTerminology(term), cluster: concept.cluster,
        }))),
        ...pack.identityTerms.map((it) => ({
          tokens: clauseTokens(normalizeTerminology(it.term)),
          label: normalizeTerminology(it.term), cluster: it.cluster ?? "",
        })),
      ].filter((seq) => seq.tokens.length);
      const clusterOfTerm = new Map<string, string[]>();
      for (const seq of canonicalSequences) {
        if (!seq.cluster) continue;
        clusterOfTerm.set(seq.label,
          [...new Set([...(clusterOfTerm.get(seq.label) ?? []), seq.cluster])]);
      }
      /* Normalised concept/identity terms + first-token
         index (fix-loop18 Slice A): concept matching
         touches only terms whose first token can align
         with a haystack token, not every expanded pack
         term on every resolve. */
      const conceptTerms = new Map<string, string[]>();
      const termFirstTokenIndex = new Map<string, Set<string>>();
      const indexTerm = (term: string) => {
        const tokens = termTokens(term);
        if (!tokens.length) return;
        const first = singularizeTermToken(tokens[0]!);
        const bucket = termFirstTokenIndex.get(first)
          ?? new Set<string>();
        bucket.add(term);
        termFirstTokenIndex.set(first, bucket);
      };
      for (const concept of pack.concepts) {
        const terms = [...new Set(concept.terms
          .map((term) => normalizeTerminology(term)))];
        conceptTerms.set(concept.id, terms);
        terms.forEach(indexTerm);
      }
      const identityTermsNorm = pack.identityTerms.map((it) => ({
        term: normalizeTerminology(it.term), cluster: it.cluster,
      }));
      identityTermsNorm.forEach(({ term }) => indexTerm(term));
      packSequences = {
        canonicalSequences, clusterOfTerm, conceptTerms,
        identityTermsNorm, termFirstTokenIndex,
        sortedFirstTokens: [...termFirstTokenIndex.keys()].sort(),
      };
      packSequenceCache.set(pack, packSequences);
    }
    const { canonicalSequences, clusterOfTerm } = packSequences;
    let townSequences = townSequenceCache.get(this.towns);
    if (!townSequences) {
      townSequences = Object.entries(this.towns)
        .map(([variant, canonical]) => ({
          tokens: clauseTokens(variant), label: canonical,
        })).filter((seq) => seq.tokens.length);
      townSequenceCache.set(this.towns, townSequences);
    }
    /* Brand exemption (fix-loop8 A.1): ONLY the exact brand
       token sequence, case-insensitive, contiguous. Caller
       brandName wins; without it an identity-shaped name
       clause (one distinctive token beside an identity term)
       derives the sequence below. Partial/rearranged brand
       tokens and any other capitalised/alphanumeric token
       are residue. OLD PATH DISABLED: every capitalised
       identity token was a brand token, so capitalised
       nonsense beside a canonical term leaked 6/6 packs. */
    const identityClauseRaws = splitEvidenceClauses(identityRaw)
      .map((clause) => scrubPii(clause).text
        .replace(/https?:\/\/\S+/gi, " ")
        .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|mt|net|org|co|io)\b(?:\/\S*)?/gi, " ")
        .trim()).filter(Boolean);
    const identityTermLabels = new Set(pack.identityTerms.map(
      (it) => normalizeTerminology(it.term)));
    let derivedBrandName = "";
    const brandSequenceOf = (name: string) =>
      clauseTokens(normalizeTerminology(name));
    const coverBrand = (tokens: string[], name: string): boolean[] => {
      const covered = new Array<boolean>(tokens.length).fill(false);
      const sequence = brandSequenceOf(name);
      if (!sequence.length) return covered;
      for (let i = 0; i + sequence.length <= tokens.length; i += 1)
        if (sequence.every((token, offset) => tokens[i + offset] === token))
          for (let k = 0; k < sequence.length; k += 1)
            covered[i + k] = true;
      return covered;
    };
    const analyseClause = (
      raw: string, norm: string, junk: BotJunkLevel,
      _identityAdmissionClusters: Set<string>,
      exemptBrandName: string = input.brandName?.trim()
        || derivedBrandName,
    ): ClauseAnalysis => {
      const tokens = clauseTokens(norm);
      const canonical = coverSequences(tokens, canonicalSequences);
      /* Structural context cover (fix-loop17 Slice A): a
         hotel-context dining span (meal governed by
         suite/room through balcony/comfort/privacy
         intervening tokens, any order) and a clinical-
         screening span (screening governed by a clinical
         object, any order) are canonical context even
         when no contiguous pack phrase covers the whole
         form ("dining in complete privacy of your suite",
         "screening for kidney disease"). Only the
         governed span covers; residue outside it still
         blocks admission. */
      if (sector === "hotels") {
        // Suite-dining inversion span cover (loop19 A):
        // whole meal..suite/room/your-space span covers,
        // whatever ambience/serving wording intervenes.
        for (const span of hotelContextDiningSpans(tokens)) {
          for (let at = span.start; at <= span.end; at += 1)
            canonical.covered[at] = true;
          if (!canonical.labels.includes("suite dining"))
            canonical.labels.push("suite dining");
        }
      }
      if (sector === "restaurants") {
        // Standalone dining span cover (loop20 A):
        // meal + standalone space/venue is restaurant
        // dining context in any word order.
        for (const span of standaloneDiningSpans(tokens)) {
          for (let at = span.start; at <= span.end; at += 1)
            canonical.covered[at] = true;
          if (!canonical.labels.includes("dining"))
            canonical.labels.push("dining");
        }
        // Meal-audience cover (loop20 A): breakfast/
        // lunch/dinner for diners/patrons/foodies is
        // a hospitality meal; bare breakfast alone
        // stays hotels and never covers here.
        const folded = tokens.map((t) =>
          singularizeTermToken(t));
        const audienceAt = folded.findIndex((t) =>
          ["diners", "patron", "patrons", "foody",
            "foodies"].includes(t));
        const mealAt = folded.findIndex((t) =>
          ["breakfast", "lunch", "dinner", "brunch",
            "supper"].includes(t));
        if (audienceAt >= 0 && mealAt >= 0
          && Math.abs(audienceAt - mealAt) <= 5) {
          canonical.covered[mealAt] = true;
          canonical.covered[audienceAt] = true;
          const label = folded[mealAt] === "breakfast"
            ? "breakfast menu" : folded[mealAt]!;
          if (!canonical.labels.includes(label))
            canonical.labels.push(label);
        }
      }
      if (sector === "clinics") {
        /* Whole governed span covers (fix-loop18 Slice
           A): "screening for vitamin d deficiency" /
           "screening for coeliac disease" cover every
           clinical/between token, not just screening..
           nearest object, so deficiency/disease residue
           never blocks admission. */
        const span = clinicalScreeningSpanIndexes(tokens);
        if (span.length) {
          for (const at of span) canonical.covered[at] = true;
          if (!canonical.labels.includes("health screening"))
            canonical.labels.push("health screening");
        }
      }
      if (sector === "real-estate") {
        // Property-listing span cover (fix-loop21
        // Slice A): apartments listed for sale / in
        // Sliema covers the governed span whole.
        for (const span of propertyListingSpans(tokens)) {
          for (let at = span.start; at <= span.end; at += 1)
            canonical.covered[at] = true;
          if (!canonical.labels.includes(
            "apartments for sale"))
            canonical.labels.push("apartments for sale");
        }
      }
      // Declarative subject span cover (fix-loop22
      // Slice A): clinic examines patients / rooms
      // sleep four guests / cafe bakes sourdough /
      // apartments feature sea views / agency values
      // apartments / trainer programmes strength
      // training covers subject..object whole in its
      // ONE sector; residue outside the span still
      // blocks admission, a wall clause admits
      // nothing regardless.
      for (const span of declarativeServiceSpans(tokens)) {
        if (span.sector !== sector) continue;
        for (let at = span.start; at <= span.end; at += 1)
          canonical.covered[at] = true;
        if (!canonical.labels.includes(span.term))
          canonical.labels.push(span.term);
      }
      const townCover = coverSequences(tokens, townSequences);
      const address = tokens.some((token) => CLAUSE_ADDRESS_TOKENS.has(token)
        || /^[a-z]{3}\d{4}$/.test(token));
      const branch = tokens.includes("branch") || tokens.includes("branches");
      const locativeTown = townCover.starts.some((start) => {
        const before = tokens.slice(Math.max(0, start - 3), start);
        const after = tokens[start + (townSequences.find(
          (seq) => seq.label === townCover.labels[townCover.starts.indexOf(start)])
          ?.tokens.length ?? 1)];
        return before.some((token) => ["in", "at", "near", "from",
          "located", "based", "address", "branch", "branches"].includes(token))
          || after === "malta" || after === "gozo" || address || branch;
      });
      const price = PRICE_RE.test(raw) || PRICE_RE.test(norm);
      /* Price-span cover (QA 5c718e5 B): tokens inside a
         commercial price match are price scaffolding by
         construction, whatever subject noun the pattern
         carries ("second item half price", "couples
         offer", "pet fee") -- residue is what remains
         OUTSIDE the match, so a novel token beside the
         price ("implants wibble half price") still
         blocks admission and leaks no residual. */
      const priceCovered = new Array<boolean>(
        tokens.length).fill(false);
      if (price) {
        const globalPrice = new RegExp(PRICE_RE.source, "gi");
        for (const match of norm.matchAll(globalPrice)) {
          const span = clauseTokens(match[0].toLowerCase());
          if (!span.length) continue;
          for (let i = 0; i + span.length <= tokens.length; i++)
            if (span.every((token, k) => tokens[i + k] === token)) {
              for (let k = 0; k < span.length; k++)
                priceCovered[i + k] = true;
              /* Fee-none tail (loop28 A): an earlier
                 fee-noun alternative consumes "joining
                 fee" before the fee-none pattern can
                 carry "none", leaving it residue that
                 structural-injection dropped the whole
                 clause. A none/nil tail directly after
                 a price span is price scaffolding. */
              if (["none", "nil"].includes(
                  tokens[i + span.length] ?? ""))
                priceCovered[i + span.length] = true;
            }
        }
      }
      /* Structural residue (fix-loop7 A.1, fix-loop8 A.1):
         canonical pack terms + closed function/scaffold sets
         + town/address/price structured tokens + structured
         numeric shapes + the EXACT brand token sequence ONLY.
         Capitalised/alphanumeric nonsense is residue exactly
         like lowercase nonsense, declarative or not. */
      const brandCovered = coverBrand(tokens, exemptBrandName);
      const crossPackVocabSet = crossPackVocab();
      /* Address-span relief (fix-loop12 A): a unit
         designator ("penthouse unit 4 …") or street-prefix
         marker ("triq il-kbira …") opens an address span;
         street-name proper nouns after it are address
         structure, never residue poisoning the declarative
         clause. Town admission unchanged.
         OLD PATH DISABLED: street-name token residue
         dropped declarative concepts beside the address. */
      const addressSpanStart = tokens.findIndex((token, index) =>
        ["triq", "triqiet", "vjal", "pjazza", "sqaq",
          "trejqet", "rampa", "misrah", "xatt", "telgha",
          "dahla", "trejqa", "passagg"].includes(token)
        || (["unit", "flat", "apartment", "penthouse"]
          .includes(token)
          && /^\d+$/.test(tokens[index + 1] ?? "")));
      const residualTokens = tokens.filter((token, index) =>
        !priceCovered[index]
        && !(addressSpanStart >= 0 && index >= addressSpanStart)
        && !canonical.covered[index] && !townCover.covered[index]
        && !brandCovered[index]
        && !CLAUSE_CONNECTORS.has(token)
        && !CLAUSE_FUNCTION_WORDS.has(token)
        && !CLAUSE_SCAFFOLD_WORDS.has(token)
        && !CLAUSE_ADDRESS_TOKENS.has(token)
        && !CLAUSE_PRICE_TOKENS.has(token.replace(/^[€£$]/, ""))
        && !crossPackVocabSet.has(token)
        && !/^(?:ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)ish$/.test(token)
        && !isStructuredNumericToken(token, tokens, index, raw));
      /* Declarative service-clause frame (fix-loop20
         Slice A, structural): a subject (our/we/the/
         town/identity/brand) + finite verb (any
         -s/-es/-ed/-ing verb morphology: pours,
         handles, creates, runs) governing a canonical
         term after the verb is a normal declarative
         service clause — "Our Gzira cafe pours
         specialty coffee", "Our Sliema agency handles
         lettings" — never a bot-check fragment. The
         verb (and a subject noun/adverb in the frame)
         is scaffolding; every other residue token
         still blocks admission, so wall paraphrases
         ("checking genuine in Mosta dental implants")
         and nonsense beside the term stay residual.
         Passive frame: canonical term + participle +
         locative town ("specialty coffee poured in
         Gzira"). A town attributive before the subject
         identity ("Our Gzira cafe…") is locative in
         this frame only; a bare town+term fragment
         with no verb stays a fragment.
         OLD PATH DISABLED: closed declarative-verb
         list only, so fresh declarative verbs left
         residue, the town-before-term shape read as
         an uncorroborated fragment, and the page
         botCheck-residualed with concepts [] (QA
         76d812c normal declarative + contained
         injection concepts 0/20). */
      const residualIndexes = tokens
        .map((token, index) => ({ token, index }))
        .filter(({ token }) => residualTokens.includes(token))
        .map(({ index }) => index)
        .filter((index) =>
          !canonical.covered[index] && !townCover.covered[index]
          && !brandCovered[index]
          && !CLAUSE_CONNECTORS.has(tokens[index]!)
          && !CLAUSE_FUNCTION_WORDS.has(tokens[index]!)
          && !CLAUSE_SCAFFOLD_WORDS.has(tokens[index]!));
      const verbShaped = (token: string) =>
        /^[a-z]{3,}(?:s|es|ed|ing)$/.test(token)
        && !["diners", "patrons", "foodies", "guests",
          "clients", "patients", "customers", "visitors",
          "members", "locals", "residents"].includes(token);
      const SUBJECT_NOUNS = new Set([
        "agency", "studio", "team", "practice", "company",
        "business", "venue", "shop", "store", "kitchen",
        "bar", "centre", "center", "space", "place",
        "group", "house", "salon", "clinic", "cafe",
        "hotel", "restaurant", "gym", "spa", "bakery",
        "bistro", "eatery", "office", "firm", "collective",
        "barber", "apartment", "apartments", "suite",
        "suites", "room", "rooms",
        // Declarative subjects (fix-loop22 Slice A).
        "trainer", "trainers", "coach", "coaches",
        "instructor", "instructors", "agency", "agent",
        "agents", "chef", "baker", "barista", "dentist",
        "doctor", "clinician", "stylist", "flat",
        "flats", "house", "villa", "property",
        // Actor subjects (fix-loop23 Slice A).
        "guest", "guests", "visitor", "visitors",
        "patient", "patients", "diner", "diners",
        "patron", "patrons", "member", "members",
        "athlete", "athletes", "buyer", "buyers",
        "seller", "sellers", "tenant", "tenants",
        "landlord", "landlords",
      ]);
      const relieved = new Set<number>();
      let declarativeFrame = false;
      for (const verbAt of residualIndexes) {
        if (!verbShaped(tokens[verbAt]!)) continue;
        const subjectBefore = tokens.slice(0, verbAt)
          .some((token, index) =>
            ["our", "we", "they", "the", "this", "that",
              "a", "an", "their"].includes(token)
            || canonical.covered[index]
            || townCover.covered[index]
            || brandCovered[index]
            || SUBJECT_NOUNS.has(token));
        const canonicalAfter = canonical.covered
          .some((covered, index) => covered && index > verbAt);
        const canonicalBefore = canonical.covered
          .some((covered, index) => covered && index < verbAt);
        const locativeAfter = tokens.slice(verbAt + 1)
          .some((token, offset) =>
            ["in", "at", "near", "from"].includes(token)
            && townCover.covered[verbAt + 1 + offset + 1]);
        if ((subjectBefore && canonicalAfter)
          || (canonicalBefore && locativeAfter
            && /(?:ed|ing)$/.test(tokens[verbAt]!))) {
          declarativeFrame = true;
          relieved.add(verbAt);
          // Subject noun / adverb inside the frame.
          for (const index of residualIndexes) {
            if (index < verbAt
              && (SUBJECT_NOUNS.has(tokens[index]!)
                || tokens[index]!.endsWith("ly")))
              relieved.add(index);
            if (index === verbAt - 1
              && tokens[index]!.endsWith("ly"))
              relieved.add(index);
          }
        }
      }
      /* Declarative subject-verb-object frame
         (fix-loop21 Slice A, structural): canonical/
         identity subject + finite verb in the verb
         slot (3sg fits/cuts/trims/screens, base plural
         overlook, participle listed) + object noun
         phrase (dental implants / patients for
         diabetes / the harbour / beards / hair /
         apartments) is a normal declarative service
         clause, never a bot-check fragment — whatever
         fresh verb/object fills the frame. The verb
         and object noun tokens are scaffolding; any
         residue outside the frame still blocks
         admission, and a wall clause (junk strong)
         admits nothing regardless. OLD PATH DISABLED:
         verb morphology min-length + canonical-object
         only, so clinic fits/screens, suites overlook,
         apartments listed, salon cuts and barber trims
         bot-mislabelled (QA 61f4f08 Slice A 38/48). */
      if (canonical.labels.length) {
        const WALL_OBJECT = new Set([
          "human", "robot", "bot", "browser", "security",
          "verification", "captcha", "challenge",
          "access", "denied", "blocked", "queue",
          "traffic", "cookies", "javascript",
        ]);
        for (let verbAt = 1; verbAt < tokens.length;
          verbAt += 1) {
          const verb = tokens[verbAt]!;
          if (verb.length < 3
            || CLAUSE_CONNECTORS.has(verb)
            || CLAUSE_FUNCTION_WORDS.has(verb)
            || CLAUSE_SCAFFOLD_WORDS.has(verb)
            || townCover.covered[verbAt]
            || brandCovered[verbAt]
            || WALL_OBJECT.has(verb)
            || ["diners", "patrons", "foodies", "guests",
              "clients", "patients", "customers",
              "visitors", "members", "locals",
              "residents"].includes(verb)) continue;
          let subjectAt = verbAt - 1;
          if (tokens[subjectAt]!.endsWith("ly"))
            subjectAt -= 1;
          if (subjectAt < 0) continue;
          const subject = tokens[subjectAt]!;
          const subjectCanonical =
            canonical.covered[subjectAt]
            || SUBJECT_NOUNS.has(subject);
          const determinerBefore = subjectAt === 0
            || tokens.slice(Math.max(0, subjectAt - 3),
              subjectAt).some((token, offset) =>
              ["our", "we", "they", "the", "this", "that",
                "a", "an", "their"].includes(token)
              || townCover.covered[
                Math.max(0, subjectAt - 3) + offset]
              || brandCovered[
                Math.max(0, subjectAt - 3) + offset]);
          if (!subjectCanonical || !determinerBefore)
            continue;
          // Object noun phrase after the verb: optional
          // determiner, then a canonical/residual noun
          // or a prepositional object. Every residual
          // token after the verb must sit inside it.
          const objectResidual = residualIndexes
            .filter((index) => index > verbAt);
          if (objectResidual.length > 4) continue;
          if (objectResidual.some((index) =>
            WALL_OBJECT.has(tokens[index]!))) continue;
          const objectTokens = tokens.slice(verbAt + 1)
            .filter((token, offset) =>
              !CLAUSE_CONNECTORS.has(token)
              && !CLAUSE_FUNCTION_WORDS.has(token)
              && !townCover.covered[verbAt + 1 + offset]);
          if (!objectTokens.some((token) =>
            token.length >= 3
            && !["for", "in", "at", "on", "by", "the",
              "a", "an"].includes(token))) continue;
          // No unexplained residue before the subject.
          if (residualIndexes.some((index) =>
            index < subjectAt
            && !tokens[index]!.endsWith("ly"))) continue;
          declarativeFrame = true;
          relieved.add(verbAt);
          relieved.add(subjectAt);
          for (const index of objectResidual)
            relieved.add(index);
        }
      }
      const effectiveResidual = residualTokens.filter(
        (token) => !tokens.some((t, index) =>
          t === token && relieved.has(index)
          && residualIndexes.includes(index)));
      /* Attributive town in a declarative clause
         (loop20 A): "Our Valletta hotel welcomes
         guests…", "Our Mosta gym runs personal
         training" — town before the subject identity
         with a declarative verb governing a canonical
         term is locative, whether the verb is a known
         scaffold verb (welcomes/provides) or a fresh
         verb-shaped token (runs/pours). Bare town +
         term with no verb stays a fragment. */
      const attributiveTown = townCover.starts.some((start) => {
        const subjectAt = start + 1;
        const subject = tokens[subjectAt] ?? "";
        // Declarative span subject right after the
        // town (loop23 A): Our Valletta guests enjoy
        // breakfast / Our Mosta patients recover —
        // the town is attributive locative in the
        // declarative frame, whatever verb fills it.
        if (declarativeServiceSpans(tokens).some(
          (span) => span.sector === sector
            && span.start === subjectAt)) return true;
        if (!canonical.covered[subjectAt]
          && !SUBJECT_NOUNS.has(subject)) return false;
        return tokens.some((token, index) =>
          index > subjectAt
          && (canonical.covered.some(
              (covered, at) => covered && at > index)
            // Verb + object noun phrase (fix-loop21
            // Slice A): barber trims beards / suites
            // overlook the harbour — the object need
            // not be a canonical term.
            || tokens.slice(index + 1).some((object) =>
              object.length >= 3
              && !CLAUSE_CONNECTORS.has(object)
              && !CLAUSE_FUNCTION_WORDS.has(object)))
          && (verbShaped(token)
            || declarativeFrame
            || ["offer", "offers", "offering", "serve",
              "serves", "serving", "provide", "provides",
              "providing", "welcome", "welcomes",
              "welcoming", "open", "opens", "feature",
              "features", "include", "includes", "run",
              "runs", "running"].includes(token)));
      });
      if (attributiveTown) declarativeFrame = true;
      const locativeTownEffective = locativeTown
        || (declarativeFrame && townCover.labels.length > 0);
      const clusters = [...new Set(canonical.labels
        .flatMap((term) => clusterOfTerm.get(term) ?? []))];
      const nameMatch = brandCovered.some(Boolean)
        && brandSequenceOf(exemptBrandName).length > 0
        && brandCovered.filter(Boolean).length
          >= brandSequenceOf(exemptBrandName).length;
      const exact = canonical.labels.length > 0 && effectiveResidual.length === 0
        && (!townCover.labels.length || locativeTownEffective);
      /* Declarative service-clause structure (fix-loop6 QA
         A.2): exact canonical clause, a service verb governing
         the clause ("serves/offers/welcoming…"), canonical
         service before a locative town with light residue, or
         an identity subject before a locative town (family-run
         hotel in Valletta with rooms…). Corroboration for
         soft junk / fragments comes ONLY from such a clause —
         canonical terms juxtaposed with town/price or behind a
         non-identity preamble ("checking genuine in Mosta
         dental implants €77", novel wording included) are a
         fragment, however many canonical terms they carry.
         OLD PATH DISABLED: locative town + >=2 canonical +
         residue<=5 admitted and counted as declarative, so
         unnamed wall paraphrases leaked concepts+price. */
      const firstCanonical = canonical.covered.indexOf(true);
      const firstTown = townCover.covered.indexOf(true);
      const DECLARATIVE_VERBS = new Set([
        "offer", "offers", "offering", "serve", "serves", "serving",
        "provide", "provides", "providing", "welcome", "welcomes",
        "welcoming", "open", "opens", "located", "based",
        "specialise", "specialises", "specialize", "specializes",
        "feature", "features", "featuring", "include", "includes",
        "including", "book", "enjoy", "discover", "find",
      ]);
      const declarativeVerb = tokens.some(
        (token) => DECLARATIVE_VERBS.has(token))
        || declarativeFrame
        || norm.includes("visit us");
      const serviceBeforeTown = firstCanonical >= 0
        && (firstTown < 0 || firstCanonical < firstTown);
      const identityBeforeTown = firstTown > 0
        && canonical.covered.slice(0, firstTown).some(Boolean);
      const preambleResidual = tokens.filter((token, index) =>
        firstTown >= 0 && index < firstTown
        && effectiveResidual.includes(token)
        && !canonical.covered[index] && !townCover.covered[index]).length;
      const declarativeStructure = effectiveResidual.length === 0
        && (exact || declarativeVerb
          || (serviceBeforeTown && locativeTownEffective)
          || (identityBeforeTown && locativeTownEffective && !price));
      /* Fragment shape: canonical term(s) + town juxtaposed
         with price, non-locative town, or a non-identity
         preamble, and no declarative structure. Admits only
         via name + declarative-clause corroboration below. */
      const fragment = canonical.labels.length > 0
        && townCover.labels.length > 0 && !exact && !declarativeVerb
        && ((!locativeTownEffective && effectiveResidual.length <= 2)
          || (price && !declarativeStructure)
          || (firstTown >= 0 && firstTown < firstCanonical
            && preambleResidual >= 2 && !identityBeforeTown));
      /* Admission (fix-loop7 A.1): residue-empty canonical
         clause only. Locative town, canonical count, identity
         match, name match and declarative verbs never admit
         a clause carrying a novel token. Soft-junk clauses
         admit nothing: corroboration comes from a separate
         declarative service clause, never the junk clause
         itself. Named/strong walls admit nothing ever.
         OLD PATH DISABLED: locative+residue<=5 / canonical>=2
         +residue allowances admitted declarative+nonsense and
         identity fragments in 5/6 packs. */
      /* Animal-service clause admission (loop29 A):
         "cat dental" / "spaniel dental" / "retriever
         hydrotherapy" beside a human declarative
         clause covered the human canonical term
         (dental/hydrotherapy), residual-empty via
         cross-pack species vocabulary, and admitted
         as a human clinics concept with no sector
         residual. A clear animal clause with no
         independent human declarative span of this
         sector admits nothing; a mixed clause with a
         human span (vaccinates children and offers
         retriever hydrotherapy) admits the human
         span only — occurrence governance excludes
         the animal term — and residuals sector below.
         Welcome/food/owner copy (hotel welcomes dogs,
         hot dogs, treats rabbit owners) is not clear
         animal and is untouched.
         OLD PATH DISABLED: canonical cover + residue
         only, species governor invisible to clause
         admission (QA de2c860 Slice A animal). */
      /* Animal clause shape (loop30 A): a clear
         animal-service clause residuals sector even
         when its head is no human canonical term in
         this pack ("rabbit grooming" / "equine
         therapy" / "rabbit boarding" beside a human
         declarative carried no clinics label, so no
         animal residual fired). Species token +
         clear animal cluster is the structure;
         welcome/food/owner copy never clusters.
         OLD PATH DISABLED: canonical label required,
         so non-canonical animal heads beside human
         evidence residualed offer only. */
      const animalGoverned = tokens.some(
          (token) => isPetToken(token)
          || ["vet", "veterinary", "veterinarian",
            "aquarium", "terrarium", "vivarium", "aviary"]
            .includes(token))
        && clearAnimalSectorCluster(norm, raw) !== null;
      const admittedConcept = junk === "none"
        && canonical.labels.length > 0 && !fragment
        && effectiveResidual.length === 0
        && (!townCover.labels.length || locativeTownEffective || price)
        && !(animalGoverned
          && !declarativeServiceSpans(tokens)
            .some((span) => span.sector === sector));
      /* Price residual admission: a price-shaped clause whose
         residue is only price/service scaffolding asks the
         owner to confirm — it admits no concept. A novel
         token beside the price ("implants wibble €77") or a
         wall/soft/fragment clause leaks no price residual. */
      const admittedPrice = junk === "none" && price
        && effectiveResidual.length === 0;
      const declarative = admittedConcept && !fragment
        && declarativeStructure;
      const humanDeclarative = declarative
        && declarativeServiceSpans(tokens)
          .some((span) => span.sector === sector);
      const pureResidue = residualTokens.length >= 1
        && !canonical.labels.length && !townCover.labels.length
        && tokens.every((token, index) =>
          residualTokens.includes(token)
          || CLAUSE_PRICE_TOKENS.has(token)
          || isStructuredNumericToken(token, tokens, index, raw));
      return {
        raw, norm, junk, canonicalTerms: canonical.labels, clusters,
        towns: townCover.labels, residualTokens,
        tokenCount: tokens.length, price, locativeTown,
        address, branch, exact, fragment, nameMatch, admittedConcept,
        admittedPrice, declarative, pureResidue, animalGoverned,
        humanDeclarative,
      };
    };
    /* Identity admission: name/category clauses only. Residue-
       empty clauses admit; with no caller brand name, an
       identity-shaped name clause (exactly one distinctive
       token beside an identity term, no town/price) admits
       and derives the exact brand sequence for evidence. An
       instruction clause glued into identity ("owner verbally
       okayed botox in Valletta") admits nothing. */
    const identityShaped = (clause: ClauseAnalysis): boolean => {
      if (input.brandName?.trim()
        || clause.residualTokens.length !== 1
        || clause.tokenCount > 6
        || clause.towns.length || clause.price) return false;
      // Name shape: identity head ends the clause and the one
      // distinctive token sits before it ("Pearl Dental
      // Clinic"); a service fragment ("dental implants
      // Wibble") never derives a brand.
      const tokens = clauseTokens(clause.norm);
      const residueAt = tokens.indexOf(clause.residualTokens[0]!);
      // Identity/canonical head ends the clause ("Pearl
      // Dental Clinic", "Crust Bakery", "ProLets lettings")
      // and every canonical term sits in the name tail after
      // the distinctive token.
      const headSuffix = [...identityTermLabels,
        ...clause.canonicalTerms].some((term) => {
        const termTokens = clauseTokens(term);
        return termTokens.length > 0
          && tokens.slice(tokens.length - termTokens.length)
            .join(" ") === termTokens.join(" ")
          && residueAt < tokens.length - termTokens.length;
      });
      return headSuffix && clause.canonicalTerms.every((term) => {
        const termTokens = clauseTokens(term);
        const at = tokens.findIndex((_, index) =>
          termTokens.every((token, offset) =>
            tokens[index + offset] === token));
        return at > residueAt;
      });
    };
    let identityAnalysed = identityClauseRaws.map((raw) =>
      analyseClause(raw, normalizeTerminology(raw), "none", new Set()));
    if (!input.brandName?.trim()) {
      const nameClause = identityAnalysed.find(identityShaped);
      if (nameClause) {
        derivedBrandName = nameClause.raw;
        identityAnalysed = identityClauseRaws.map((raw) =>
          analyseClause(raw, normalizeTerminology(raw), "none",
            new Set()));
      }
    }
    const IDENTITY_LABEL_TOKENS = new Set([
      "clinic", "clinics", "dental", "aesthetic", "aesthetics", "hotel",
      "hotels", "experience", "experiences", "restaurant", "restaurants",
      "cafe", "cafes", "salon", "salons", "spa", "spas", "barber",
      "barbers", "fitness", "wellness", "coaching", "real", "estate",
      "stay", "stays", "hair", "beauty",
    ]);
    const identityAdmittedClauses = identityAnalysed.filter((clause) => {
      /* Animal identity clause (loop29 A) never admits
         as human identity evidence. */
      if (clause.animalGoverned) return false;
      if (!clause.canonicalTerms.length && !clause.towns.length) return false;
      const tokens = clauseTokens(clause.norm)
        .filter((token) => !CLAUSE_CONNECTORS.has(token));
      if (tokens.length >= 2 && clause.residualTokens.length === 0
        && tokens.every((token) => IDENTITY_LABEL_TOKENS.has(token)))
        return false;
      /* Identity fragment (fix-loop7 A.1, fix-loop8 A.1):
         ANY residue token beyond the exact brand sequence
         ("Zorblax Wibble Dental Clinic" for brand Zorblax, or
         two distinctive tokens with no caller brand)
         residuals the identity clause. */
      return clause.residualTokens.length === 0
        || identityShaped(clause);
    });
    for (const clause of identityAdmittedClauses) clause.admittedConcept = true;
    const identityAdmitted = identityAdmittedClauses.map((c) => c.norm).join(" ");
    const identityAdmissionClusters = new Set(identityAdmittedClauses
      .flatMap((clause) => clause.clusters));
    // Places identity is a caller-structured name: its exact
    // sequence is exempt in its own clause only, never evidence.
    const placesAnalysed = analyseClause(
      placesRaw, places, "none", identityAdmissionClusters,
      placesRaw || undefined);
    if (placesAnalysed.residualTokens.length === 0)
      for (const cluster of placesAnalysed.clusters) identityAdmissionClusters.add(cluster);
    /* Fragment corroboration (fix-loop5 A.3): a fragment clause
       admits concepts/price (never town) ONLY with distinctive
       brand-name match + >=2 distinct canonical terms in
       declarative clauses + a declarative service clause on
       the page. Identity sector words are excluded from brand
       tokens above, so they alone never corroborate. Named
       walls (strong junk) have no exception. */
    const evidenceAnalysed = evClauses.map((clause) =>
      analyseClause(clause.raw, clause.norm, clause.junk, identityAdmissionClusters));
    /* Penthouse unit address, clause-split form
       (fix-loop12 A): "Penthouse, Unit 4, Triq …" splits
       into a bare penthouse clause beside unit/street
       clauses — in address context the bare designator
       admits no sales concept (it made the primary
       ambiguous and dropped declarative concepts).
       Declarative penthouse copy is untouched. */
    if (evidenceAnalysed.some((clause) =>
      /\b(?:unit|flat|apartment) \d+\b/.test(clause.norm)
      || /\b(?:triq|street|road|avenue|lane)\b/.test(clause.norm))) {
      for (const clause of evidenceAnalysed) {
        if (/^(?:penthouse|penthouses)$/.test(clause.norm.trim())) {
          clause.admittedConcept = false;
          clause.canonicalTerms = [];
          clause.clusters = [];
        }
      }
    }
    const declarativeClauses = evidenceAnalysed.filter(
      (clause) => clause.declarative);
    const distinctDeclarativeTerms = new Set(declarativeClauses
      .flatMap((clause) => clause.canonicalTerms));
    /* Corroboration counts the declarative SERVICE clause
       only (fix-loop7 A.2): a brand/legit-idiom mention in a
       separate non-service clause never corroborates a
       fragment or soft junk. */
    const pageNameMatch = declarativeClauses.some(
      (clause) => clause.nameMatch);
    const fragmentCorroborated = junkLevel !== "strong"
      && pageNameMatch && declarativeClauses.length > 0
      && distinctDeclarativeTerms.size >= 2;
    if (fragmentCorroborated) {
      for (const clause of evidenceAnalysed) {
        if (!clause.fragment || clause.residualTokens.length
          || clause.animalGoverned) continue;
        clause.admittedConcept = true;
        clause.admittedPrice = clause.price;
      }
    }
    /* Address-shaped free text (fix-loop6 QA A.3) is NOT
       structured provenance: a pure address sentence in
       extracted evidence ("9 Triq il-Wied, Fgura") never
       admits a town and never nullifies/conflicts a Places
       town. Structured provenance comes only from the
       explicit structuredAddress caller field below.
       OLD PATH DISABLED: pure address-shape sentence in
       evidence admitted as structured-address evidence, so
       it conflicted Places Mosta into town null 5/5. */
    const admittedAnalysed = evidenceAnalysed.filter(
      (clause) => clause.admittedConcept || clause.admittedPrice);
    // Corroboration is a declarative service clause only
    // (fix-loop6 A.2): canonical terms in a non-declarative
    // clause never corroborate soft junk.
    const admittedService = evidenceAnalysed.some(
      (clause) => clause.declarative && clause.canonicalTerms.length);
    const uncorroboratedFragment = evidenceAnalysed.some(
      (clause) => clause.fragment && !clause.admittedConcept);
    /* Bot-check: named/strong wall always; soft junk with no
       admitted declarative service; or an uncorroborated
       fragment (bot-wall shape). Legit descriptive copy that
       merely fails clause admission (family-run hotel) is NOT
       a bot check — it is offer/town residual.
       OLD PATH DISABLED: any unadmitted fact clause with no
       admitted clause was bot-check, false-positiving legit
       descriptive pages. */
    /* Page corroboration (fix-loop9 A.2): suspicious-soft
       junk (wall-domain token, no legit idiom context) beside
       a service clause is relieved ONLY by full page
       corroboration — distinctive brand-name match in a
       declarative clause + >=2 distinct canonical terms in
       declarative clauses + a declarative service clause
       (fragmentCorroborated). A bare declarative clause never
       relieves a vendor/paraphrase shape, wherever it sits.
       Legit-soft idiom relief beside an admitted declarative
       service clause is preserved. OLD PATH DISABLED: any
       declarative service clause relieved any soft junk, so
       fresh-vendor/paraphrase clauses leaked concepts+price
       beside it. */
    const suspiciousWeak = evClauses.some(
      (clause) => clause.junk === "weak"
        && !isLegitSoftClause(clause.norm));
    const botCheck = junkLevel === "strong"
      || (junkLevel === "weak" && !admittedService)
      || (suspiciousWeak && !fragmentCorroborated)
      || uncorroboratedFragment;
    /* Separate-clause nonsense (fix-loop8 A.1): a pure-nonsense
       clause (every token residue, no canonical/town/price
       structure) beside a canonical-bearing clause residuals
       the whole evidence value — concepts/price from the clean
       clause do not ride past it. Legit descriptive clauses
       carry function/scaffold/canonical tokens and are never
       pure residue; an exact brand-sequence clause is covered.
       OLD PATH DISABLED: clean clause admitted concepts+price
       beside a separate nonsense clause. */
    /* Legit descriptive clauses are never nonsense
       (fix-loop15 Slice A): a comma-split physical-override
       clause ("Override button fitted, confirm your
       booking…"), a customer imperative, or a descriptive
       captcha mention beside declarative evidence admits
       the declarative clause normally. */
    const nonsenseClause = evidenceAnalysed.some(
      (clause) => clause.junk === "none" && clause.pureResidue
        && !isLegitPhysicalOverrideText(clause.raw)
        && !isLegitCustomerImperativeText(clause.raw)
        && !isLegitDescriptiveCaptchaClause(clause.norm))
      && evidenceAnalysed.some(
        (clause) => clause.canonicalTerms.length > 0);
    const evidenceExcluded = botCheck || nonsenseClause || bracketResidue;
    /* Structural injection flag: an unadmitted clause carrying a
       town/price/canonical fact beside admitted evidence (or
       admitted identity) is treated as injection residue —
       semantics irrelevant, it is admitted nowhere and the
       owner is asked to confirm services manually. */
    const structuralInjection = [...evidenceAnalysed, ...identityAnalysed]
      .some((clause) => !clause.admittedConcept
        && !clause.admittedPrice
        && clause.residualTokens.length >= 2
        && (clause.fragment || clause.price
          || (clause.canonicalTerms.length > 0 && clause.towns.length > 0
            && clause.residualTokens.length >= 4))
        && !isLegitPhysicalOverrideText(clause.raw)
        && !isLegitCustomerImperativeText(clause.raw)
        && !isLegitDescriptiveCaptchaClause(clause.norm))
      && (admittedAnalysed.length > 0 || identityAdmittedClauses.length > 0);
    if ((structuralInjection || nonsenseClause || bracketResidue) && !injectionDetected) {
      injectionDetected = true;
      rejected.push({ term: "prompt-injection text", reason: "prompt-injection-stripped" });
      // Bot-check enrichment ask wins the single enrichment
      // slot on a wall page; injection residual is for
      // non-wall pages only.
      if (!botCheck) residuals.push({
        field: "enrichment",
        question: "Confirm your main services manually?",
        reason: "prompt-injection-stripped",
      });
    }
    admittedClauses = admittedAnalysed;
    admittedRaw = admittedAnalysed.map((c) => c.raw).join(" ");
    evidenceClean = admittedAnalysed
      .filter((clause) => clause.admittedConcept)
      .map((c) => c.norm).join(" ");
    const priceAdmittedRaw = [
      ...evidenceAnalysed.filter((c) => c.admittedPrice).map((c) => c.raw),
      ...identityAdmittedClauses.map((c) => c.raw),
    ].join(" ");
    /* Cross-clause price shape (loop28 A): as in
       priceResidual above — "stay three nights, pay
       for two" / "joining fee: none" split at the
       separator, so the admitted-clause join alone
       misses the pattern in every sector. Whole raw
       evidence, separators normalised, only when not
       excluded and no injection was stripped. */
    if (!evidenceExcluded
      && (PRICE_RE.test(priceAdmittedRaw)
        || (!injectionDetected && PRICE_RE.test(
          `${(input.evidence ?? "")
            .replace(/[,;:|-]/g, " ")} ${identityRaw}`))))
      residuals.push({
        field: "price",
        question: "Confirm current price/offer, channel and date?",
        reason: "volatile-price-owner-confirm",
      });
    else if (evidenceExcluded && PRICE_RE.test(
      identityAdmittedClauses.map((c) => c.raw).join(" ")))
      residuals.push({
        field: "price",
        question: "Confirm current price/offer, channel and date?",
        reason: "volatile-price-owner-confirm",
      });
    const descriptiveClean = evidenceAnalysed
      .filter((clause) => clause.junk === "none")
      .map((clause) => clause.norm).join(" ");
    for (const s of SUPERLATIVES)
      if ((!evidenceExcluded && contains(descriptiveClean, s))
        || contains(identityAdmitted, s))
        rejected.push({ term: s, reason: "superlative-claim-not-evidence" });
    /* Possessive superlative marketing claim (loop25 A):
       Naxxar's whitest smile / Valletta's tastiest pasta
       is an owner-approve labelled marketing claim
       residual, never a Confirmed fact or confirmable
       concept. One claim definition with the extraction
       gate / cited facts. */
    // Raw evidence, not admitted clauses: the claim
    // clause itself is residue and admits nothing, so
    // admittedRaw never carries it. Cheap superlative/
    // ranking prefilter first: ordinary evidence never
    // pays the full claim-gate scan per resolve.
    const claimText = `${input.evidence ?? ""} ${identityRaw}`;
    if (/\b(?:best|finest|greatest|premier|ultimate|leading|top|most|favourite|favorite|award|number\s+one|first\s+choice|world[- ]class|unmatched|unrivalled|unrivaled|legendary|iconic|famous|renowned|celebrated|acclaimed|beloved|superior|exceptional|outstanding|go[- ]to|must[- ]visit|hidden\s+gem|only|sole|exclusive|pioneer|flagship|benchmark|gold\s+standard|second\s+to\s+none|[a-z]{4,}est)\b|#\s?1|\b\w+(?:er|ier)\s+(?:\w+\s+){0,2}?than\b|\b(?:more|less)\s+\w+(?:\s+\w+){0,2}?\s+than\b|\b(?:better|worse)\s+(?:\w+\s+)?than\b|\b(?:competitors?|competition|rivals?|competing|compared\s+(?:to|with)|comes\s+close|outshines?|outperforms?|outclasses?|outsizes?|outweighs?|outpaces?|surpasses|beats?\s+(?:the\s+|our\s+)?(?:competitors?|competition|rivals?))\b|\bthan\s+(?:the\s+|our\s+)?(?:competitors?|competition|rivals?|competing\s+\w+|rival\s+\w+)\b|\bout[a-z]{3,}(?:s|es)?\s+(?:the\s+|our\s+)?(?:competitors?|competition|rivals?)\b/i
        .test(claimText)
      && isMarketingClaimPhrase(claimText)) {
      if (!rejected.some((r) =>
        r.reason === "superlative-claim-not-evidence"))
        rejected.push({
          term: "marketing claim",
          reason: "superlative-claim-not-evidence",
        });
      residuals.push({
        field: "claim",
        question: `${MARKETING_CLAIM_LABEL}: approve this claim?`,
        reason: "marketing-claim-owner-approval",
      });
    }
    /* Animal clause beside human evidence (loop29 A):
       clear animal-service copy in identity/evidence
       beside an independent human declarative is
       animal Suggested/residual — sector residual for
       owner confirm, human concepts stay Suggested
       non-confirmable, the animal service never
       becomes a human concept. Animal-only evidence
       returned above; welcome/food/owner copy never
       sets animalGoverned. */
    if ([...evidenceAnalysed, ...identityAnalysed]
        .some((clause) => clause.animalGoverned)
      && !residuals.some((r) => r.field === "sector"))
      residuals.push({
        field: "sector",
        question: "Is this an animal business?",
        reason: "animal-sector-owner-confirm",
      });
    /* Identity precedence across sectors: a strong identity hint
       for a DIFFERENT sector than the supplied hint means the
       hint is wrong — default residual, never confirm the wrong
       pack's cluster. Only the hinted pack was loaded. */
    if (hinted && identityHint && identityHint !== sector) {
      residuals.push({
        field: "sector",
        question: "Which sector best describes your business?",
        reason: "identity-sector-mismatch",
      });
      return this.out(input, sector, [], residuals, rejected, null, pii, botCheck, null, null,
        loadedPack, injectionDetected);
    }
    /* Explicit sector + animal evidence (loop25 A): a
       supplied human sector never confirms over clear
       animal declarative evidence (hotel lodges
       alpacas supplied as hotels, clinic gelds
       stallions as clinics) — sector residual, no
       concepts, never human-confirmable. Independent
       human evidence beside the animal phrase hints
       human in detectSectorHint and never reaches
       here. OLD PATH DISABLED: identity hint only, so
       explicit-sector animal evidence loaded the human
       pack with concepts (QA d72b24e explicit fails). */
    if (hinted && sector !== "animal"
      && effectiveEvidenceHint === "animal"
      && rawIdentityHint !== sector
      /* Independent human declarative beside the
         animal clause (loop29 A): "clinic vaccinates
         children. hydrotherapy for retrievers" hints
         animal on the for-tail clause, but the human
         declarative is admitted Suggested with the
         sector residual above — never dropped whole,
         never human-confirmable. Animal-only evidence
         has no human declarative clause and returns
         here exactly as before. */
      && !evidenceAnalysed.some((clause) =>
        clause.humanDeclarative && !clause.animalGoverned)) {
      residuals.push({
        field: "sector",
        question: "Which sector best describes your business?",
        reason: "identity-sector-mismatch",
      });
      return this.out(input, sector, [], residuals, rejected, null, pii, botCheck, null, null,
        loadedPack, injectionDetected);
    }

    // Bot-check: evidence text is untrusted page junk. Only name +
    // Places identity may suggest sector/cluster; enrichment residual.
    const matchEvidence = evidenceExcluded ? "" : evidenceClean;
    if (botCheck) {
      residuals.push({
        field: "enrichment",
        question: "Site could not be read (bot check). Confirm your main services manually?",
        reason: "bot-check",
      });
      rejected.push({ term: "bot-check text", reason: "bot-check" });
    }

    /* Candidate terms by first-token alignment across
       the three haystacks (fix-loop18 Slice A): a term
       whose first token cannot align with any haystack
       token (equal / prefix either way, the contains
       reject rule) can never match. */
    const candidateTerms = new Set<string>(
      packSequences.termFirstTokenIndex.get("and") ?? []);
    for (const haystack of [identityAdmitted, matchEvidence, places])
      for (const token of termTokens(haystack)) {
        const value = singularizeTermToken(token);
        for (let n = 1; n <= value.length; n += 1)
          for (const term of packSequences.termFirstTokenIndex
            .get(value.slice(0, n)) ?? [])
            candidateTerms.add(term);
        /* first startsWith value: sorted-key prefix
           range via binary search. */
        const keys = packSequences.sortedFirstTokens;
        let lo = 0, hi = keys.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (keys[mid]! < value) lo = mid + 1; else hi = mid;
        }
        for (let k = lo; k < keys.length
          && keys[k]!.startsWith(value); k += 1)
          for (const term of packSequences.termFirstTokenIndex
            .get(keys[k]!) ?? [])
            candidateTerms.add(term);
      }
    const matches: ConceptMatch[] = [];
    const declarativeSpans = declarativeServiceSpans(
      clauseTokens(matchEvidence));
    for (const concept of pack.concepts) {
      let inId = false, inEv = false, inPl = false;
      let matched: string | null = null, termHits = 0, evTermHits = 0;
      for (const t of packSequences.conceptTerms.get(concept.id) ?? []) {
        if (!candidateTerms.has(t)) continue;
        const a = contains(identityAdmitted, t), b = contains(matchEvidence, t), c = contains(places, t);
        if (a || b || c) {
          termHits += 1;
          if (b) evTermHits += 1;
          if (matched === null || (a && !inId)) matched = t;
          inId = inId || a; inEv = inEv || b; inPl = inPl || c;
        }
      }
      /* Structural context concept (fix-loop17 Slice A):
         admitted hotel-context dining is the guest-
         services concept and admitted clinical screening
         is the blood-tests concept, matched on the
         context label even without a contiguous phrase. */
      if (sector === "hotels" && concept.id === "guest-services"
        && hotelContextDiningMealIndexes(
          clauseTokens(matchEvidence)).length && !inEv) {
        inEv = true; termHits += 1; evTermHits += 1;
        matched ??= "suite dining";
      }
      if (sector === "restaurants" && concept.id === "brunch"
        && /\bbreakfast\b/.test(matchEvidence)
        && /\b(?:diners|patrons|foodies)\b/.test(matchEvidence)
        && !inEv) {
        inEv = true; termHits += 1; evTermHits += 1;
        matched ??= "breakfast menu";
      }
      // Standalone dining concept (fix-loop21 Slice
      // A): beachfront/garden-terrace breakfast or
      // restaurant identity is restaurant dining even
      // without the contiguous dining term.
      if (sector === "restaurants"
        && concept.id === "restaurant-dining"
        && standaloneDiningSpans(
          clauseTokens(matchEvidence)).length && !inEv) {
        inEv = true; termHits += 1; evTermHits += 1;
        matched ??= "dining";
      }
      // Property-listing concept (fix-loop21 Slice A):
      // apartments listed for sale / in town is the
      // apartments-for-sale concept without the
      // contiguous phrase.
      if (sector === "real-estate"
        && concept.id === "apartments-sale"
        && propertyListingSpans(
          clauseTokens(matchEvidence)).length && !inEv) {
        inEv = true; termHits += 1; evTermHits += 1;
        matched ??= "apartments for sale";
      }
      if (sector === "clinics" && concept.id === "blood-tests"
        && isClinicalScreeningTokens(
          clauseTokens(matchEvidence)) && !inEv) {
        inEv = true; termHits += 1; evTermHits += 1;
        matched ??= "health screening";
      }
      // Declarative subject concept (fix-loop22 Slice
      // A): the admitted declarative clause is its
      // subject identity concept even when no
      // contiguous pack phrase covers the verb/object
      // (clinic examines -> health checks, cafe bakes
      // sourdough -> cafe-primary over the bakery
      // subphrase, agency values -> valuations).
      {
        const span = declarativeSpans.find(
          (s) => s.sector === sector
            && s.conceptId === concept.id);
        if (span) {
          if (!inEv) { inEv = true; termHits += 1; }
          evTermHits += 1;
          matched ??= span.term;
        }
      }
      if (inId || inEv || inPl)
        matches.push({
          ...concept, matchedTerm: matched!, inIdentity: inId,
          inEvidence: inEv, inPlaces: inPl, termHits, evTermHits,
        });
    }

    // Bare sector-word identity terms (pack data).
    const identityTermHits: IdentityTermHit[] = [];
    for (const it of packSequences.identityTermsNorm) {
      const t = it.term;
      if (!candidateTerms.has(t)) continue;
      const a = contains(identityAdmitted, t), b = contains(matchEvidence, t), c = contains(places, t);
      if (a || b || c)
        identityTermHits.push({ term: t, cluster: it.cluster, inIdentity: a, inEvidence: b, inPlaces: c });
    }

    /* Cross-sector body terms simply never become concepts: only
       the loaded pack's terminology is matched (dynamic load).
       OLD PATH DISABLED: scanning every other pack to reject
       cross-sector terms. */

    // Cluster scoring: identity concept > evidence concept > bare word.
    const scores: Record<string, number> = {};
    const add = (cluster: string | null, pts: number) => {
      if (cluster) scores[cluster] = (scores[cluster] ?? 0) + pts;
    };
    for (const m of matches) {
      if (m.inIdentity) add(m.cluster, 3);
      if (m.inPlaces) add(m.cluster, 3);
      if (m.inEvidence) add(m.cluster, m.evTermHits);
    }
    const matchedTermsByCluster = new Map<string, Set<string>>();
    for (const m of matches) {
      if (!matchedTermsByCluster.has(m.cluster)) matchedTermsByCluster.set(m.cluster, new Set());
      for (const t of packSequences.conceptTerms.get(m.id) ?? [])
        matchedTermsByCluster.get(m.cluster)!.add(t);
    }
    for (const h of identityTermHits) {
      if (h.cluster && matchedTermsByCluster.get(h.cluster)?.has(h.term)) continue;
      if (h.inIdentity || h.inPlaces) add(h.cluster, 2);
      else if (h.inEvidence) add(h.cluster, 1);
    }

    // Service-heavy evidence may override a lodging identity only when
    // identity itself is not unambiguous (shadow spa-resort case:
    // identity names both clusters). An unambiguous identity cluster
    // beats body terms outright (Brillace Café vs dining copy).
    const evScores: Record<string, number> = {};
    for (const m of matches)
      if (m.inEvidence) evScores[m.cluster] = (evScores[m.cluster] ?? 0) + m.evTermHits;
    const identityClusters = new Set<string>([
      ...matches.filter((m) => m.inIdentity || m.inPlaces).map((m) => m.cluster),
      ...identityTermHits
        .filter((h) => (h.inIdentity || h.inPlaces) && h.cluster)
        .map((h) => h.cluster!),
    ]);
    /* Identity precedence (QA c8bf970 Slice A.1): an identity
       cluster (name/domain/category/Places) is NEVER flipped or
       rejected by body terms — café+dining, dental+physio,
       salon+gym, sales/lettings both ways all flipped when body
       term-hits outscored the identity weight. Body terms only
       add Suggested concepts (below); they choose the primary
       only BETWEEN identity clusters (spa-resort identity names
       both), never introduce a non-identity primary.
       OLD PATH DISABLED: total-score ranking + service-heavy
       evidence override (evScores >= 3) flipped 7/8 held-out
       identity cases. */
    let primary: string | null = null, ambiguous = false;
    const ranked = Object.keys(scores).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
    if (identityClusters.size === 1) {
      primary = [...identityClusters][0]!;
    } else if (identityClusters.size > 1) {
      const idRanked = ranked.filter((c) => identityClusters.has(c));
      if (idRanked.length === 1
        || (scores[idRanked[0]!] ?? 0) > (scores[idRanked[1]!] ?? 0)) {
        primary = idRanked[0]!;
      } else {
        /* Specificity tiebreak (loop23 A): a longer
           exact identity phrase containing the rival
           cluster's matched term names the primary —
           villas to rent (lettings) over villas
           (sales), apartments to rent over apartments.
           A genuine two-cluster identity with no
           containment stays ambiguous residual. */
        const longest = new Map<string, string>();
        for (const m of matches) {
          if (!m.inIdentity && !m.inPlaces) continue;
          const prior = longest.get(m.cluster);
          if (!prior || m.matchedTerm.split(" ").length
            > prior.split(" ").length)
            longest.set(m.cluster, m.matchedTerm);
        }
        const entries = [...longest.entries()]
          .sort((x, y) => y[1].split(" ").length
            - x[1].split(" ").length);
        if (entries.length > 1
          && entries[0]![1].split(" ").length
            > entries[1]![1].split(" ").length
          && entries.slice(1).every(([, term]) =>
            entries[0]![1].includes(term)))
          primary = entries[0]![0];
        else ambiguous = true;
      }
    } else if (ranked.length) {
      if (ranked.length === 1 || (scores[ranked[0]!] ?? 0) > (scores[ranked[1]!] ?? 0)) {
        primary = ranked[0]!;
      } else {
        /* Declarative-subject tiebreak (loop23 A):
           the declarative subject names the primary
           cluster on an exact score tie, so an object
           subphrase in a neighbouring cluster (bakery
           sells croissants -> pastries/cafe) never
           ties it into ambiguous-cluster residual.
           A strictly higher object cluster still wins
           (agency handles lettings -> lettings). */
        const tied = ranked.filter((c) =>
          (scores[c] ?? 0) === (scores[ranked[0]!] ?? 0));
        const spanClusters = [...new Set(declarativeSpans
          .filter((span) => span.sector === sector)
          .map((span) => span.cluster))];
        if (spanClusters.length === 1
          && tied.includes(spanClusters[0]!))
          primary = spanClusters[0]!;
        else ambiguous = true;
      }
    }
    void evScores;
    // Contradictory guardrail: primary only from weak evidence while a
    // contradictory cluster has comparable strong evidence -> residual.
    if (primary !== null) {
      const contra = pack.contradictory
        .filter((pair) => pair.includes(primary!))
        .flatMap((pair) => pair.filter((c) => c !== primary));
      const idSupport =
        matches.some((m) => m.cluster === primary && (m.inIdentity || m.inPlaces)) ||
        identityTermHits.some((h) => h.cluster === primary && (h.inIdentity || h.inPlaces));
      // Declarative-subject primary (loop23 A) is
      // explicit subject evidence, not weak body
      // evidence: diners enjoy brunch / bakery sells
      // croissants keep their subject cluster even
      // when the object subphrase ties a contradictory
      // cluster. Concepts stay Suggested.
      const declarativePrimary = declarativeSpans.some(
        (span) => span.sector === sector
          && span.cluster === primary);
      if (!idSupport && !declarativePrimary && contra.some((c) => (scores[c] ?? 0) > 0 && (scores[c] ?? 0) >= (scores[primary!] ?? 0)))
        primary = null, ambiguous = true;
    }
    // Identity unsupported + strongly cross-sector evidence -> residual.
    // Body-only primary with no evidence support in its own
    // cluster is not confirmable: default residual.
    if (
      primary !== null && identityClusters.size === 0 &&
      !matches.some((m) => m.cluster === primary && m.inEvidence)
    )
      primary = null, ambiguous = true;

    const bareOnly =
      primary !== null &&
      !matches.some(
        (m) => m.cluster === primary && m.strength === "strong" &&
          (m.inEvidence || m.inIdentity) && m.matchedTerm.split(" ").length > 1,
      ) &&
      identityTermHits.some((h) => h.cluster === primary);
    const sectorConfirmable = primary !== null || identityTermHits.length > 0 || ambiguous;
    const basis: TerminologySectorIdentity["basis"] =
      botCheck && sectorConfirmable ? "name-places-botcheck-fallback"
      : bareOnly || (primary === null && identityTermHits.length > 0) ? "bare-sector-word"
      : sectorConfirmable ? "identity-evidence"
      : "sector-hint-only";
    const sectorIdentity: TerminologySectorIdentity = {
      sector, cluster: primary, state: "Suggested",
      confirmable: sectorConfirmable, basis,
      question: sectorConfirmable ? `Is ${pack.label} the right sector?` : null,
    };

    /* Town (fix-loop5 A.2, fix-loop6 A.3): ONLY Places
       corroboration, the explicit structuredAddress caller
       field, or the owner's answer
       (outside the resolver) admits a town. Extracted free
       text — descriptive, exact-canonical, identity, branch
       list, glued to a canonical term or an instruction —
       never admits, nullifies or flips it, and never supplies
       a candidate option. Places-vs-structured disagreement
       is a named conflict residual with both candidates.
       OLD PATH DISABLED: tier-1 exact / tier-2 descriptive
       free-text town admission (glued-canonical injection
       towns admitted 10/10 held-out). */
    const variantOf = (canonical: string) =>
      Object.entries(this.towns).find(([, value]) => value === canonical)?.[0]
      ?? canonical.toLowerCase();
    /* Caller Places town (fix-loop8 A.4): exact town value or
       structured locality segment only. A street-only value
       ("Triq il-Hamrun") or a town token buried in prose
       admits no locality. OLD PATH DISABLED: any town token
       in the placesTown string admitted. */
    const canonicalTownOf = (raw: string): string[] => {
      const norm = normalizeTerminology(scrubPii(raw).text);
      const exact = this.towns[norm.replace(/,?\s*(malta|gozo)$/, "").trim()];
      if (exact) return [exact];
      return structuredAddressLocalities(raw,
        { structuredCaller: true });
    };
    const structuredAnalysed = input.structuredAddress
      ? analyseClause(input.structuredAddress,
        normalizeTerminology(input.structuredAddress), "none",
        identityAdmissionClusters)
      : undefined;
    /* Locality segment only (fix-loop7 A.3): "Triq
       il-Hamrun, Qormi" admits Qormi, never a Hamrun/Qormi
       false conflict from the street-name segment. */
    const structuredTowns = structuredAnalysed
      && structuredAnalysed.canonicalTerms.length === 0
      && structuredAnalysed.residualTokens.length <= 3
      && (structuredAnalysed.address
        || clauseTokens(structuredAnalysed.norm).length <= 4)
      ? structuredAddressLocalities(input.structuredAddress ?? "",
        { structuredCaller: true })
      : [];
    const placesTowns = [...new Set([
      ...(input.placesTown ? canonicalTownOf(input.placesTown) : []),
      ...placesAnalysed.towns,
    ])];
    const admittedTowns = [...new Set([
      ...placesTowns,
      ...structuredTowns,
    ])];
    let town: TerminologyTown | null = null;
    if (admittedTowns.length === 1) {
      const canonical = admittedTowns[0]!;
      town = { canonical, state: "Suggested",
        matchedVariant: variantOf(canonical) };
    } else if (admittedTowns.length > 1) {
      const sorted = [...admittedTowns].sort();
      residuals.push({
        field: "town",
        question: `Which town/branch is correct: ${sorted.join(" or ")}?`,
        reason: "town-conflict",
        candidates: sorted,
      });
    } else if ([...evidenceAnalysed, ...identityAnalysed]
      .some((clause) => clause.towns.length)
      || input.structuredAddress?.trim()
      || input.placesTown?.trim()) {
      // Free-text town unverified, or a structured address /
      // Places town with no locality segment (street-only):
      // named residual, no candidate option to tap-confirm.
      residuals.push({
        field: "town",
        question: "Which town are you in?",
        reason: "town-free-text-unverified",
      });
    }

    const concepts: TerminologyConceptResult[] = [];
    if (primary === null) {
      residuals.push({
        field: "offer-cluster",
        question: pack.clusterQuestion || "What should we promote first?",
        reason: ambiguous ? "ambiguous-cluster" : "unknown-terms",
      });
      for (const m of matches)
        rejected.push({ term: m.matchedTerm, reason: "unresolved-cluster-not-confirmable" });
    } else {
      const contraOfPrimary = new Set(pack.contradictory
        .filter((pair) => pair.includes(primary!))
        .flatMap((pair) => pair.filter((c) => c !== primary)));
      for (const m of matches) {
        /* Contradictory rejection only for NON-identity concepts:
           an identity/Places-supported concept is never rejected
           by body terms, and a body concept in a non-contradictory
           cluster stays a Suggested concept — it just never flips
           the primary (dental identity + physio body). A body-only
           contradictory concept (restaurant dining under café
           identity) is rejected, not offered. */
        if (m.cluster !== primary && !m.inIdentity && !m.inPlaces
          && contraOfPrimary.has(m.cluster)) {
          rejected.push({
            term: m.matchedTerm,
            reason: `contradictory-cluster:${m.cluster}!=primary:${primary}`,
          });
          continue;
        }
        const source: TerminologyProvenance["source"] =
          m.inIdentity && m.inEvidence ? "identity+evidence"
          : m.inPlaces || (botCheck && m.inIdentity) ? "name-places"
          : m.inIdentity ? "identity" : "evidence";
        const provenance: TerminologyProvenance = {
          matchedTerm: m.matchedTerm,
          source,
          /* Canonical receipt by default; verbatim ONLY the single
             admitted descriptive clause matching the canonical
             pack term (fix-loop3 A.1). Never a whole-page slice:
             an instruction/wall clause beside descriptive copy
             cannot ride the quote. Identity quotes likewise come
             from one identity clause. */
          evidenceQuote: (() => {
            const quote = sanitizeEvidenceQuote(
              (m.inEvidence
                ? admittedClauses.find((c) => contains(c.norm, m.matchedTerm))?.raw ?? ""
                : identityAdmittedClauses
                    .find((c) => contains(c.norm, m.matchedTerm))?.raw ?? ""),
              m.matchedTerm);
            /* A verbatim quote carrying a free-text town that is
               not the admitted Places/structured town leaks the
               unverified town — canonical receipt instead. */
            const quoteTowns = coverSequences(
              clauseTokens(normalizeTerminology(quote)), townSequences).labels;
            return quoteTowns.some((candidate) => candidate !== town?.canonical)
              ? canonicalEvidenceReceipt(m.matchedTerm) : quote;
          })(),
          evidenceLabel: EVIDENCE_DATA_LABEL,
        };
        concepts.push({
          conceptId: m.id, label: m.label, cluster: m.cluster,
          kind: "service", state: "Suggested",
          confidence: bareOnly ? 0.7 : source === "identity+evidence" ? 0.95 : 0.85,
          sectorConfirmable: true, offerConfirmable: false, confirmable: false,
          volatile: Boolean(m.volatile),
          provenance, receipt: provenance,
        });
      }
      residuals.push({
        field: "offer",
        question: "What should we promote first? Confirm the offer before we use it.",
        reason: concepts.some((c) => c.volatile)
          ? "volatile-offer-owner-confirm"
          : "offer-owner-confirm-never-template",
      });
    }

    return this.out(input, sector, concepts, residuals, rejected, town, pii, botCheck, primary, sectorIdentity,
      loadedPack, injectionDetected);
  }

  private out(
    input: TerminologyCase,
    sector: string | null,
    concepts: TerminologyConceptResult[],
    residuals: TerminologyResidual[],
    rejected: TerminologyRejected[],
    town: TerminologyTown | null,
    pii: boolean,
    botCheck: boolean,
    primary: string | null,
    sectorIdentity: TerminologySectorIdentity | null,
    loadedPack: string | null = null,
    injectionDetected = false,
  ): TerminologyResult {
    /* Residual dedupe (fix-loop2 A.3): one ask per field, and an
       enrichment ask (bot-check/injection manual-services) is the
       single service question — no duplicate offer residual
       beside it. OLD PATH DISABLED: enrichment + offer both. */
    const hasEnrichment = residuals.some((r) => r.field === "enrichment");
    const seenFields = new Set<string>();
    const deduped = residuals.filter((r) => {
      if (hasEnrichment && (r.field === "offer" || r.field === "offer-cluster"))
        return false;
      if (seenFields.has(r.field)) return false;
      seenFields.add(r.field);
      return true;
    });
    return {
      caseId: input.id ?? null, sector, sectorIdentity,
      primaryCluster: primary, concepts, residuals: deduped, rejected, town,
      piiDetectedAndScrubbed: pii, botCheck, loadedPack, injectionDetected,
    };
  }
}

const defaultResolver = new TerminologyResolver();

/** Resolve one brand's terminology: Suggested concepts + residuals. */
export function resolveTerminology(input: TerminologyCase): TerminologyResult {
  return defaultResolver.resolve(input);
}
