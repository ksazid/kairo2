/**
 * Straight shadow path (2026-12-20, Sazid directive). One deterministic
 * path: homepage-first identity -> literal-evidence lexicon services ->
 * suggestions only -> G1-G12 gate at suggestion generation -> owner tap
 * confirms. Old multi-path suggestion code is preserved commented in
 * callers (OLD PATH DISABLED 2026-12-20), not deleted.
 */
import { cleanOfferSuggestion, parseLocation, sectorMediaAllowed } from "./shadow-core";
import {
  clinicalScreeningSpanIndexes,
  hasCanonicalSplitJunk, hasConjunctionFragmentEdge,
  hotelContextDiningMealIndexes, hotelContextDiningSpans,
  isGovernedGarage, isHospiceGovernedText,
  isPetGovernedClinicText, isPetGovernedOccurrence,
  isPetGovernedServiceText, petClinicSpanIndexes,
  isPetGovernedDeclarativeText,
  isUnknownGovernedOccurrence, isUnknownGovernedText,
  isAmbiguousSpeciesFoodOccurrence,
  isAmbiguousSpeciesFoodText,
  standaloneDiningSpans, propertyListingSpans,
  declarativeServiceSpans,
  isPetServiceHead,
  MALTA_TOWNS, packConceptTerms, packServiceTerms,
  terminologyHintMatches,
} from "./terminology-packs";
import { safeguardBypassMatchSpans }
  from "./prompt-injection";
import {
  canonicalTermKey, containsTermPhrase, findTermPhrase,
  matchTermTokensAt, singularizeTermToken, termPhraseEquals,
  termTokens,
} from "./term-morphology";
export { hasCanonicalSplitJunk, hasConjunctionFragmentEdge };
export {
  containsTermPhrase, findTermPhrase, matchTermTokensAt,
  termPhraseEquals, termTokens,
};
export { cleanOfferSuggestion, parseLocation };

export type DemoPack = "clinics" | "hotels-experiences" | "hospitality" | "real-estate" | "salons-spas" | "fitness-coaching" | "generic";
/** Sector-label phrases are routing, never service evidence
 *  (fix-loop3 QA e78a852 A.3; fix-loop4 QA f9db1f9 Slice A.3):
 *  a sector label duplicated into description/subsector in ANY
 *  order or duplication ("Dental & aesthetics clinics",
 *  "Experiences and hotels", "Cafés and restaurants",
 *  "Barbers spas salons", "Hotels hotels experiences") evidenced
 *  offer templates with zero service evidence. Admission is
 *  structural, not sequence matching: a contiguous run of label
 *  tokens (connectors/duplicates allowed) whose distinct set
 *  covers a whole label variant is stripped wherever it sits;
 *  a whole text made only of >=2 label tokens (a label fragment
 *  in any order) contributes nothing. Descriptive/identity copy
 *  that merely contains service words ("Pearl Dental Clinic",
 *  "dental clinic in Mosta offering implants", a bare sector
 *  word) is untouched — a run must cover the FULL label variant
 *  before it strips inside larger text.
 *  OLD PATH DISABLED: exact label sequences in canonical order
 *  only, so reordered/duplicated labels leaked (UI 8/102). */
export function foldOfferToken(token: string): string {
  // ħ/Ħ have no NFKD decomposition (fix-loop10 A.4): fold to
  // h explicitly or "Ħamrun" -> "amrun" never compares equal
  // to "Hamrun" on Places/locality surfaces.
  return token.toLowerCase().replace(/ħ/g, "h").normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}
export function offerTokens(text = ""): string[] {
  // Possessive 's is punctuation (fix-loop15 Slice A, shared
  // with term-morphology): "children's menu" tokenises as
  // [children, menu], never [children, s, menu].
  return ((text ?? "")
    .replace(/(\p{L})['’]s\b/gu, "$1")
    .replace(/(\p{L}s)['’](?=\s|$)/gu, "$1")
    .match(/[\p{L}0-9]+/gu) ?? []).map(foldOfferToken).filter(Boolean);
}
const LABEL_VARIANTS: string[][] = [
  ["clinic", "dental", "aesthetic"],
  ["hotel", "experience"],
  ["restaurant", "cafe"],
  ["salon", "spa", "barber"],
  ["salon", "spa", "fitness"],
  ["fitness", "wellness"],
  ["fitness", "coaching"],
  // "real estate" is NOT run-stripped inside larger text: in a
  // brand name ("Dhalia Real Estate") it is identity evidence
  // and matches no sales/lettings template by itself. A whole
  // text that is only the label/fragment still strips below.
];
const LABEL_TOKEN_FORMS: Record<string, string> = {
  clinics: "clinic", aesthetics: "aesthetic", hotels: "hotel",
  experiences: "experience", restaurants: "restaurant", cafes: "cafe",
  salons: "salon", spas: "spa", barbers: "barber", stays: "stay",
};
const LABEL_UNION = new Set([
  ...LABEL_VARIANTS.flat(), "real", "estate", "stay", "hair", "beauty",
]);
const labelToken = (token: string) => LABEL_TOKEN_FORMS[token] ?? token;
const LABEL_CONNECTORS = new Set(["and", "the", "of", "for"]);
/** Ordered category noun phrases that are identity evidence, not
 *  label fragments (fix-loop5 A.1): any other contiguous run of
 *  >=2 sector-label tokens — reordered, duplicated or partial
 *  ("Clinics/aesthetics/clinics", "aesthetics clinics",
 *  "hair and beauty") — is routing only and strips wherever it
 *  sits, brand-name prefix or not. */
const ALLOWED_IDENTITY_PHRASES = new Set([
  "dental clinic", "aesthetic clinic", "skin clinic", "medical clinic",
  "gp clinic", "physio clinic", "hair salon", "beauty salon",
  "nail salon", "nail studio", "nail bar", "hair studio",
  "yoga studio", "pilates studio", "coffee shop", "guest house",
  "boutique hotel", "boutique stay", "hotel spa", "day spa",
  "head spa", "real estate", "estate agency", "fitness centre",
  "fitness center", "health centre", "health center",
  "wellness centre", "wellness center",
]);
export function stripSectorLabels(text = ""): string {
  const spans = [...text.matchAll(/[\p{L}0-9]+/gu)].map((m) => ({
    raw: m[0], at: m.index ?? 0, token: labelToken(foldOfferToken(m[0])),
  }));
  const content = spans.filter((s) => !LABEL_CONNECTORS.has(s.token));
  if (!content.length) return "";
  // Whole text is only label tokens (>=2): label/fragment in any
  // order or duplication contributes nothing. A bare sector word
  // alone stays identity evidence (owner confirms the sector).
  if (content.length >= 2 && content.every((s) => LABEL_UNION.has(s.token)))
    return "";
  // Strip contiguous label-token runs of >=2 tokens (any order,
  // duplication or partial fragment), except an exact ordered
  // category noun phrase. "Real estate" inside larger text is
  // identity and stays; a whole-text label already returned "".
  // OLD PATH DISABLED (fix-loop5 A.1): only runs covering a FULL
  // label variant stripped, so "Acme Clinics/aesthetics/clinics"
  // (partial, duplicated, brand-prefixed) evidenced a template.
  const removed = new Array<boolean>(spans.length).fill(false);
  let i = 0;
  while (i < spans.length) {
    if (!LABEL_UNION.has(spans[i]!.token)) { i += 1; continue; }
    let j = i;
    const runTokens: string[] = [];
    while (j < spans.length
      && (LABEL_UNION.has(spans[j]!.token) || LABEL_CONNECTORS.has(spans[j]!.token))
      // Field separator breaks a label run: identity name and
      // category are separate evidence ("Pearl Dental\nDental
      // clinic"), never one duplicated label fragment.
      && !(j > i && /[\n;]/.test(text.slice(
        spans[j - 1]!.at + spans[j - 1]!.raw.length, spans[j]!.at)))) {
      if (!LABEL_CONNECTORS.has(spans[j]!.token)) runTokens.push(spans[j]!.token);
      j += 1;
    }
    // Trailing connectors are not part of the run.
    while (j > i && LABEL_CONNECTORS.has(spans[j - 1]!.token)) j -= 1;
    if (runTokens.length >= 2
      && !ALLOWED_IDENTITY_PHRASES.has(runTokens.join(" "))) {
      for (let k = i; k < j; k += 1) removed[k] = true;
    }
    i = Math.max(j, i + 1);
  }
  if (!removed.some(Boolean)) return text.replace(/\s+/g, " ").trim();
  let out = "";
  let cursor = 0;
  spans.forEach((span, index) => {
    if (!removed[index]) return;
    out += `${text.slice(cursor, span.at)} `;
    cursor = span.at + span.raw.length;
  });
  out += text.slice(cursor);
  return out.replace(/\s+/g, " ").replace(/^[\s,;/&-]+|[\s,;/&-]+$/g, "").trim();
}
/** Identity-field evidence (name/category): a whole sector label
 *  in any order/duplication strips, but a canonical category
 *  noun phrase ("Dental clinic", "Hair salon", "Aesthetic
 *  clinic") is identity evidence, not a label fragment. The
 *  phrase must end in an identity head noun, carry no duplicate
 *  token, and not cover a full label variant — so "Clinics,
 *  dental & aesthetics", "Cafés restaurants", "Hair and beauty"
 *  and "Hotel stays" still contribute nothing. Descriptive
 *  fields (description/subsector) keep stripSectorLabels. */
export function identityEvidenceText(text = ""): string {
  const stripped = stripSectorLabels(text);
  if (stripped) return stripped;
  const content = offerTokens(text)
    .map(labelToken).filter((token) => !LABEL_CONNECTORS.has(token));
  // Rescue ONLY an exact ordered category noun phrase; a
  // reordered/partial label fragment ("aesthetics clinics",
  // "Clinics/aesthetics/clinics") is routing, never identity.
  // OLD PATH DISABLED (fix-loop5 A.1): any 2-3 token label run
  // ending in a head noun rescued, so fragments evidenced offers.
  if (!ALLOWED_IDENTITY_PHRASES.has(content.join(" "))) return "";
  return text.replace(/\s+/g, " ").trim();
}

/** Weighted sector lexicon. Strong identity terms (aesthetic/botox/laser,
 *  salon in name) outweigh incidental mentions (Westin in address,
 *  spa inside hotel). */
const SECTOR_LEXICON: Record<Exclude<DemoPack, "generic">, Array<[RegExp, number]>> = {
  clinics: [[/\b(aesthetics?|(?<!hair )botox|filler|laser hair removal|dermal|skin clinics?|cosmetic clinics?|skin boosters?|microneedling|micro[- ]needling|dermaroller|polynucleotides|meso ?therapy)\b/i, 5],
    [/\b(dental|dentists?|dent|implants?|orthodont\w*|teeth whitening|root canal|endodont\w*|dental hygiene|dental hygienist|hygiene appointment|teeth cleaning|wisdom tooth removal|scale and polish|composite bonding|veneers|dental crowns?)\b/i, 5],
    [/\b(clinics?|medical|healthcare|hospitals?|physiotherapy|dermatolog\w*)\b/i, 3] /* bare treatments is generic (fix-loop14 A): it tied salons keratin treatment to generic */],
  "hotels-experiences": [[/\b(hotels?|resorts?|guest ?houses?|boutique stays?|aparthotels?|hostels?|motels?|inns?|lodges?|glamping|campsites?)\b/i, 5],
    // Boutique-hotel identity beats its own restaurant/dining
    // mentions (PR350 hotel-lock); a restaurant alone has no hotel.
    [/\bboutique hotels?\b/i, 3],
    [/\b(rooms? and suites?|(?<!student )accommodation|check-in|stay with us|airport (?:transfers?|shuttle)|late check[- ]?out|early check[- ]?in|room service|in[ -]?room dining|concierge|luggage storage|baggage storage|24-hour reception|housekeeping|valet parking)\b/i, 4]],
  hospitality: [[/\b(restaurants?|trattorias?|pizzerias?|bistros?|eater(?:y|ies))\b/i, 5],
    [/\b(?:caf(?:e|é)(?![a-z])|(?:baker(?:y|ies)|brunch|menus?|dining|chefs?|kitchens?|wood[- ]?fired pizza|stone[- ]baked pizza|neapolitan pizza|sourdough pizza|vegan(?: options| menu| dishes)?|plant[- ]based(?: options)?|vegetarian options|take[- ]?away(?: meals)?|food delivery|wine (?:lists?|selection|menu))\b)/i, 3]],
  "real-estate": [[/\b(real estate|estate agenc(?:y|ies)|realty)\b/i, 5],
    [/\b(property sales|lettings?|(?<!scooter |car |bike |boat |yacht |bicycle |cycle |kayak |paddleboard |van |motorbike |surfboard |equipment )rentals?|properties for sale|valuations?|property management|(?:property|rental|home|house|market) valuations?|valuation services|rental appraisal|property appraisal|lettings management|rental management|tenant placement|buy[- ]to[- ]let|off[- ]plan|penthouses?(?! suites?\b)|commercial (?:leasing|leases?)|office leasing|retail leasing|investment properties)\b/i, 3]],
  "salons-spas": [[/\b(salons?|barbers?|barbershops?|hairdressers?|hair studios?|nail studios?)\b/i, 5],
    // Lash/brow/nail-art/waxing services load the salons pack
    // (fix-loop9 A.5): a lash/brow/nail-art page with no sector
    // word in identity residualed as generic.
    [/\b(hair styling|hair colour|hair color|hair extensions?|balayage|keratin(?: treatments?)?|ear piercing|spray tans?|spray tanning|fake tan|tape[- ]in extensions|hot stone(?: massage| therapy)?|manicures?|pedicures?|barbering|(?<!dog )(?<!cat )(?<!pet )(?<!animal )grooming|beauty treatments?|(?:eye)?lash(?:es)?(?: extensions?| lift| tint| perm| infills?)?|(?:classic|hybrid|russian|volume) lashes|eyebrows?(?: shaping| tinting| waxing| threading| lamination)?|brows?(?: lamination| shaping| tint| waxing| wax| threading)?|henna brows?|nail art|acrylic nails|nail extensions|gel polish|gel manicures?|shellac|biab|builder gel|microblading|threading|waxing|(?:leg|underarm|bikini|hollywood|brazilian) wax(?:ing)?)\b/i, 3],
    // Soul Solutions Spa proof: spa/massage is a primary sector
    // signal (3, identity-weighted double), beauty alone stays weak
    // so a dental clinic mentioning beauty never flips to salon.
    // OLD PATH DISABLED 2026-12-22: [/\b(spas?|massages?|beauty)\b/i, 1]
    // left spa brands generic; 5 flipped clinic/hotel locks.
    [/\b(spas?|massages?)\b/i, 3], [/\bbeauty\b/i, 1]],
  "fitness-coaching": [[/\b(gyms?|fitness|personal train(?:ing|ers?)|(?<!clinical\s+)(?<!rehab\s+)pilates(?!\s+rehab)|yoga(?: studios?| classes)?|spin classes|group classes|reformer pilates|reformer classes|boxing(?: classes)?|kickboxing|hiit(?: classes| workouts)?|high intensity interval training)\b/i, 5]],
};

/** Tokenise concatenated identity stems (prodentcare, hairhaven,
 *  dsquare-real-estate) so \b lexicon rules can match. Body text is
 *  only camel-split, never substring-guessed. */
export function tokeniseIdentity(text: string): string {
  return text
    .replace(/hairhaven/gi, "hair salon").replace(/prodent/gi, "dental")
    .replace(/prolets?/gi, "lettings").replace(/\bpro\s?lets?\b/gi, "lettings").replace(/\blets\b/gi, "lettings")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/(prodent|dentcare|dental|dentist|orthodontics|hairhaven|hair|salon|barber|restaurant|pizzeria|bistro|hotel|resort|realestate|realty|clinic(?!al)|aesthetic|fitness|pilates|gym|cafe|kitchen|spa|physio|studio)(?=[a-z]{2})/gi, "$1 ")
    .replace(/(?<=[a-z])(dentcare|dental|dentist|orthodontics|haven|salon|barber|restaurant|pizzeria|bistro|hotel|resort|realty|clinic|aesthetic|fitness|pilates|studio|kitchen)(?=\b|[.\s/-])/gi, " $1");
}
export function straightSectorScores(text: string): Record<string, number> {
  const tokenised = tokeniseIdentity(text);
  /* Morphology normalisation (fix-loop12 A): hyphen/space
     forms score identically ("skin-booster", "root-canal
     therapy", "airport-transfer", "late-checkout",
     "baggage-storage", "teeth-cleaning") and the glued
     compound splits ("woodfired" -> "wood fired"), so a
     hyphenated/glued service never loads generic while its
     spaced form loads its pack. Original text still tests
     first (24-hour reception, buy-to-let literals).
     OLD PATH DISABLED: raw + identity-tokenised only. */
  const normalised = text.replace(/-/g, " ")
    .replace(/\bwoodfired\b/gi, "wood fired")
    .replace(/\btakeaway\b/gi, "takeaway");
  const scores: Record<string, number> = {};
  for (const [pack, rules] of Object.entries(SECTOR_LEXICON))
    scores[pack] = rules.reduce((n, [re, w]) => n + (re.test(text) || re.test(tokenised) || re.test(normalised) ? w : 0), 0);
  /* Pack-data hint derivation (fix-loop13 Slice A): a canonical
     pack term in the text hints its pack under shared
     morphology — "clear-aligners", "chemical peels",
     "rooftop-pool", "wood-fired pizzas", "short-term lets",
     "fake tans", "teethwhitening", "roomservice", "gum disease
     treatment", "breakfast buffet", "gluten-free options",
     "tenant referencing", "bridal makeup", "hot yoga" load
     the same pack the resolver loads, with no per-surface term
     list. Salons/fitness split by pack cluster (fitness
     concepts hint fitness-coaching, the rest salons-spas).
     Pack score is a floor (max), never summed over the regex
     score, so mixed-sector text stays ambiguous/residual.
     OLD PATH DISABLED: regex lexicon only, hyphen/plural/glued
     canonical terms scored generic while the spaced singular
     form loaded its pack. */
  for (const match of terminologyHintMatches(text)) {
    const pack = match.sector === "hotels"
      ? "hotels-experiences"
      : match.sector === "restaurants" ? "hospitality"
      : match.sector === "salons-spas-fitness"
        ? (match.cluster === "fitness"
          ? "fitness-coaching" : "salons-spas")
        : match.sector;
    /* Exact multi-token pack term outranks a generic
       single-word lexicon hit in another pack (fix-loop15
       Slice A): "in-suite dining" / "dining in your room"
       are hotels guest services, never tied generic on
       hospitality "dining" (3) — specificity wins. A strong
       identity noun (5) in another pack still wins, and two
       multi-token pack terms in different packs still tie
       residual. */
    if (pack in scores)
      scores[pack] = Math.max(scores[pack]!,
        match.score >= 4 ? 5 : match.score >= 3 ? 4 : match.score);
  }
  return scores;
}

/** Sector suggestion only; owner tap confirms. Name/domain identity text
 *  is weighted double (homepage-first), body mentions single. */
export function straightSectorPack(identityText: string, bodyText = ""): DemoPack {
  // Taxi identity beats its airport-transfer service
  // (fix-loop11 A): airport transfers alone is a hotel
  // guest service, a taxi/cab brand is non-demo generic
  // here (UI non-demo lexicon names taxi-cab).
  const identityAndBody = `${identityText} ${bodyText}`;
  if (/\b(?:taxi|cab service|private hire)\b/i.test(identityAndBody)
    && !/\b(?:hotels?|resorts?|guest ?houses?)\b/i.test(identityAndBody))
    return "generic";
  /* Non-demo primary-business guards (ESE Malta / Tidy
     Malta): a language school's student accommodation and a
     cleaning company's landlord/tenant customers are not a
     hotel / estate agency. Derived pack vocabulary widened
     lexicon service counts, so the identity-mismatch rescue
     in onboarding-rebuild admitted the demo sector proposal
     over the education/home-services locks. A demo identity
     noun in the identity text still wins (hotel cookery
     school, agency with a cleaning add-on). */
  /* Pet-governed clinic identity (fix-loop20 Slice
     A): vet clinic / dental clinic for dogs is
     non-demo unknown, never clinics on the clinic/
     dental identity noun. Pet-friendly human clinic
     identity is not governed (helper). */
  if (isPetGovernedClinicText(identityText)) return "generic";
  const demoIdentity = /\b(?:hotels?|resorts?|clinics?|dental|aesthetics?|restaurants?|cafes?|salons?|barbers?|gyms?|fitness|estate agents?|estate agency|real estate|lettings?)\b/i
    .test(identityText);
  if (!demoIdentity && isPetGovernedClinicText(bodyText)
    && !/\b(?:dental implants|hair styling|rooms and suites|specialty coffee|lettings|personal training)\b/i
      .test(identityAndBody))
    return "generic";
  /* Hospice identity guard (loop18 UI integration, taxi-guard
     class): "palliative care" is a clinics specialist-care
     service term, but a hospice brand/category is the
     non-demo hospice-care sector (UI lexicon names it), never
     clinics. Identity text only — a clinic body mentioning
     hospice referrals stays clinics, and palliative care
     without hospice identity stays clinics specialist care.
     A demo identity noun (hospice clinic) still wins. */
  if (!demoIdentity && /\bhospice\b/i.test(identityText))
    return "generic";
  /* Hospice/pet governed body (fix-loop19 Slice A):
     hospice-and-palliative evidence and dog-grooming
     identity/body are non-demo unknown, never clinics/
     salons on the subphrase. Referral mentions, demo
     identity nouns, human salon identity and pet-
     friendly modifiers stay demo (helpers). */
  if (!demoIdentity && isHospiceGovernedText(identityAndBody))
    return "generic";
  /* All-species/vet identity (fix-loop24 Slice A):
     fish clinic / vet grooming / dog lodge / clinic
     treats rabbits identity is generic unless an
     independent human service beside it (hair
     styling, rooms and suites, dental implants…)
     or a friendly modifier carries the demo sector. */
  /* Independent human-service exception (loop34 A):
     the exception service must not itself be
     species-governed — puppy beauty salon / puppy
     nail salon is animal generic, while dog
     grooming beside hair styling stays demo. */
  const identityHumanException = (() => {
    const m = /\b(?:hair styling|beauty|nail|barber|friendly|manicures?|pedicures?|rooms and suites|specialty coffee|dental implants|lettings|personal training)\b/i
      .exec(identityText);
    if (!m) return false;
    const before = identityText.slice(0, m.index)
      .trim().toLowerCase().split(/[^a-z]+/)
      .filter(Boolean).pop() ?? "";
    const after = identityText
      .slice(m.index + m[0].length).toLowerCase()
      .split(/[^a-z]+/).filter(Boolean).slice(0, 4);
    const forSpecies = after.some((t, i) => t === "for"
      && ["dog", "dogs", "cat", "cats", "pet", "pets",
        "canine", "puppy", "puppies", "feline",
        "kitten", "kittens"].includes(after[i + 1] ?? ""));
    return !forSpecies
      && !["dog", "cat", "pet", "canine", "puppy",
        "feline", "kitten", "animal"].includes(before);
  })();
  if ((isPetGovernedServiceText(identityText)
      || isPetGovernedDeclarativeText(identityText))
    && !identityHumanException)
    return "generic";
  if (!demoIdentity && (isPetGovernedServiceText(bodyText)
      || isPetGovernedDeclarativeText(bodyText))
    && !/\b(?:hair styling|manicures?|pedicures?|rooms and suites|specialty coffee|dental implants|lettings|personal training)\b/i
      .test(identityAndBody))
    return "generic";
  /* Unknown-governed identity/body (structural
     default-deny): zorblax clinic / flumph grooming /
     clinic treats zorblaxes is generic unless an
     independent human-explicit service or a food/
     estate identity beside it carries the sector;
     proper-name brand shape is preserved by the
     helper's raw-case exemption. */
  if (isUnknownGovernedText(identityText)
    && !/\b(?:hair styling|hair salon|dental clinic|dental implants|beauty|nail|barber|friendly|manicures?|pedicures?|rooms and suites|specialty coffee|cafe|restaurant|lettings|estate agents?|personal training|human|patients|guests)\b/i
      .test(identityText))
    return "generic";
  if (!demoIdentity && isUnknownGovernedText(bodyText)
    && !/\b(?:hair styling|hair salon|dental clinic|dental implants|manicures?|pedicures?|rooms and suites|specialty coffee|cafe|restaurant|lettings|estate agents?|personal training)\b/i
      .test(identityAndBody))
    return "generic";
  /* Ambiguous species food/venue (Sazid decision):
     snake restaurant is generic residual — neither
     animal sector nor hospitality-confirmable. */
  if (isAmbiguousSpeciesFoodText(identityText)
    || (!demoIdentity
      && isAmbiguousSpeciesFoodText(bodyText)))
    return "generic";
  if (!demoIdentity) {
    const education = /\b(?:language school|school of english|english school)\b/i
        .test(identityAndBody)
      || (/\b(?:school|college|academy)\b/i.test(identityText)
        && /\b(?:courses?|lessons?|students?|learners?)\b/i
          .test(identityAndBody))
      || (/\b(?:english courses?|language courses?)\b/i
          .test(identityAndBody)
        && /\b(?:students?|learners?|teachers?)\b/i
          .test(identityAndBody));
    if (education) return "generic";
    const cleaning = /\b(?:cleaning (?:company|services?|professionals?|specialists?|team)|professional cleaners?|house cleaners?)\b/i
        .test(identityAndBody)
      || (/\b(?:residential|commercial|deep|regular|office|airbnb) cleaning\b/i
          .test(identityAndBody)
        && /\b(?:cleaning|cleaners?|book a clean|get a quote)\b/i
          .test(bodyText)
        && !/\b(?:estate agents?|estate agency|real estate)\b/i
          .test(identityAndBody));
    if (cleaning) return "generic";
  }
  const a = straightSectorScores(identityText), b = straightSectorScores(bodyText);
  const ranked = Object.keys(a).map((k) => [k, (a[k] ?? 0) * 2 + (b[k] ?? 0)] as const)
    .sort((x, y) => y[1] - x[1]);
  const [top, second] = ranked;
  if (!top || top[1] < 3 || top[1] === (second?.[1] ?? 0)) return "generic";
  return top[0] as DemoPack;
}

/** Sector lexicon services: only phrases literally in evidence. */
const LEGACY_SECTOR_SERVICE_LEXICON: Record<string, string[]> = {
  // Specificity shadow (2026-12-21): specific services first, generic
  // sector words last — drafts lead with evidenced specifics, never
  // "dental treatments" when implants/prices are in evidence.
  clinics: ["physiotherapy and rehabilitation", "physiotherapy", "rehabilitation", "dental implants", "implants", "invisalign", "orthodontics", "teeth whitening", "root canal", "endodontic treatment", "dental hygiene", "hygiene appointment", "teeth cleaning", "wisdom tooth removal", "dental crown", "scaling", "dental exam", "aesthetic treatments", "laser hair removal", "botox", "dermal fillers", "skin boosters", "microneedling", "facials", "laser", "skin treatments", "dental treatments", "healthcare services"],
  "hotels-experiences": ["rooms and suites", "sea view suites", "roof terrace", "rooftop pool", "spa", "concierge", "airport transfers", "late checkout", "room service", "baggage storage", "luggage storage", "24-hour reception", "breakfast", "pool", "boutique hotel", "dining options", "accommodation"],
  hospitality: ["fine dining", "tasting menu", "set menu", "wine cellar", "wine list", "wine menu", "wood-fired pizza", "sourdough pizza", "vegan options", "plant based options", "takeaway meals", "takeaway", "private dining", "tasting experiences", "premium seafood", "fresh pasta", "restaurant dining", "brunch", "lunch", "dinner", "cocktails", "coffee"],
  "real-estate": ["property sales", "residential sales", "commercial sales", "commercial leasing", "buy-to-let", "off-plan", "penthouse", "property management", "lettings", "rentals", "valuations", "property for sale", "property to let", "luxury properties"],
  "salons-spas": ["barbering and grooming", "barbering", "grooming", "hair treatments", "hair styling", "hair colour", "hair color", "lash and brow", "lash extensions", "eyelash extensions", "lash lift", "brow lamination", "brow shaping", "spray tan", "hot stone massage", "nail art", "acrylic nails", "nails and manicures", "nails", "manicure", "pedicure", "facials", "facial", "waxing", "microblading", "threading", "massage", "blow-dry", "hair extensions", "extensions", "bridal hair", "barber"],
  "fitness-coaching": ["personal training", "personal trainer", "reformer pilates", "pilates", "boxing", "hiit workouts", "hiit", "yoga classes", "spin classes", "group classes", "gym membership"],
  generic: [],
};
/** Sector service lexicon derived from pack data (fix-loop13
 *  Slice A): legacy specificity order first, then every
 *  service-concept term of the sector pack not already listed
 *  — novel pack terms (clear aligners, gum disease treatment,
 *  breakfast buffet, bed and breakfast, gluten free options,
 *  fish and chips, tenant referencing, bridal makeup, hot
 *  yoga…) are lexicon services with no second list to update.
 *  Fitness derives only fitness-cluster service concepts;
 *  salons derives the non-fitness service concepts, so salon
 *  services never lexicon-match a fitness pack or vice versa.
 *  Consumers match through shared morphology
 *  (containsTermPhrase), never literal substring. */
const SECTOR_FOR_PACK: Record<string, string> = {
  clinics: "clinics", "hotels-experiences": "hotels",
  hospitality: "restaurants", "real-estate": "real-estate",
  "salons-spas": "salons-spas-fitness",
  "fitness-coaching": "salons-spas-fitness",
};
const dedupeByTermKey = (terms: string[]): string[] => {
  const seen = new Set<string>();
  return terms.filter((term) => {
    /* Single-token singular/plural forms stay distinct
       (fix-loop15 Slice A, parity with terminology-packs
       dedupeTerms): "letting" beside "lettings" (garage/
       garages, maisonette/maisonettes) is canonical in its
       own form; singularised-key dedupe dropped it and
       plural exactness then genericised the singular. */
    const tokens = offerTokens(term);
    const key = tokens.length === 1
      ? `${canonicalTermKey(term)}:${tokens[0]}`
      : canonicalTermKey(term);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
/* Recovery terms (fix-loop18 Slice A): infrared sauna /
   cold plunge / ice bath / contrast therapy live in the
   salons-spas-fitness pack (massage-spa concept) and are
   canonical in BOTH product subpacks — a spa recovery
   service and a gym recovery service are the same
   sector service, never hotels (bare sauna/steam room/
   jacuzzi stay hotels spa). Hint loads the one sector
   pack; subpack specificity never contaminates. */
export const RECOVERY_SERVICE_TERMS = [
  "infrared sauna", "infrared sauna sessions",
  "infrared sauna therapy", "full spectrum infrared sauna",
  "near infrared sauna", "far infrared sauna",
  "cold plunge", "cold plunge therapy", "ice bath",
  "ice bath therapy", "contrast therapy",
  "hot cold therapy", "sauna sessions", "sauna therapy",
  "steam therapy", "salt therapy", "halotherapy",
  "float therapy", "floatation therapy", "float tank",
];
export const SECTOR_SERVICE_LEXICON: Record<string, string[]> =
  Object.fromEntries(Object.entries(LEGACY_SECTOR_SERVICE_LEXICON)
    .map(([pack, legacy]) => {
      const sector = SECTOR_FOR_PACK[pack];
      if (!sector) return [pack, legacy];
      const derived = pack === "fitness-coaching"
        || pack === "salons-spas"
        ? packConceptTerms(sector)
          .filter(({ concept }) => concept.service
            && (pack === "fitness-coaching")
              === (concept.cluster === "fitness"))
          .map(({ term }) => term)
        : packServiceTerms(sector);
      return [pack, dedupeByTermKey([...legacy, ...derived,
        ...(pack === "fitness-coaching"
          ? RECOVERY_SERVICE_TERMS : [])])];
    }));

/** Offer-first identity/sector evidence gate (gaps3 shadow 12/12).
 *  `evidence` MUST exclude the offer/products-services suggestion
 *  itself (callers strip unconfirmed identity.offers /
 *  identity.products-services): a "Dental treatments" suggestion can
 *  never evidence itself for a physio clinic, a café/brunch/bakery
 *  suggestion never for a restaurant, "Nails…" never for a barber.
 *  Primary cluster = highest-tier evidenced cluster, earliest term
 *  within the tier (callers put brand name/domain/category first);
 *  weak terms (brunch/coffee) rank below every strong/generic term,
 *  so a restaurant serving brunch stays a restaurant. Terminology
 *  policy (Suggested+receipt, offer never template-confirmable)
 *  lives in terminology-resolver.ts / terminology-packs.ts. */
export interface OfferCluster {
  key: string; label: string; strong: RegExp; weak?: RegExp;
  /** Primary-cluster ranking tiers (Slice 1 terminology resolver
   *  wiring, 2026-12-23): specific/identity terms (tier 2) beat
   *  generic body terms (tier 0: bare clinic/medical/doctor, dining)
   *  wherever they appear, so SkinLab/DoctorAM aesthetics and
   *  Brillace Café identity win over generic copy. Within a tier,
   *  earliest term in evidence wins (callers put identity first:
   *  brand/domain/category prefix, then identity fields, then body).
   *  `strong` stays the full value-detection regex. */
  rank?: Array<[RegExp, number]>;
}
export const OFFER_CLUSTERS: Record<string, OfferCluster[]> = {
  clinics: [
    { key: "physio", label: "Physiotherapy and rehabilitation", strong: /\b(?:physio(?:therapy|therapists?)?|rehabilitation|sports injur\w*)\b/i },
    { key: "dental", label: "Dental treatments", strong: /\b(?:dental|dentists?|implants?|orthodont\w*|teeth whitening|invisalign|root canal|endodont\w*|dental hygiene|hygiene appointment|teeth cleaning|wisdom tooth removal|scale and polish|composite bonding|veneers)\b/i },
    { key: "aesthetic", label: "Aesthetic treatments", strong: /\b(?:aesthetics?|botox|fillers?|laser|skin clinics?|skin lab|dermal|skin boosters?|microneedling|micro[- ]needling|polynucleotides|mesotherapy)\b/i },
    { key: "clinic", label: "Clinic appointments and health checks", strong: /\b(?:clinics?|medical|healthcare|doctors?|gp|general pract\w*|health checks?)\b/i,
      rank: [[/\b(?:gp|general pract\w*|health checks?)\b/i, 1],
        [/\b(?:clinics?|medical|healthcare|doctors?)\b/i, 0]] },
  ],
  hospitality: [
    { key: "restaurant", label: "Restaurant dining and menus", strong: /\b(?:restaurants?|trattorias?|pizzerias?|bistros?|eater(?:y|ies)|fine dining|dining|wood[- ]?fired pizza|sourdough pizza|vegan|plant[- ]based|take[- ]?away|wine (?:lists?|menu|selection))\b/i,
      rank: [[/\b(?:restaurants?|trattorias?|pizzerias?|bistros?|eater(?:y|ies))\b/i, 2],
        [/\b(?:fine dining|dining)\b/i, 0]] },
    // caf(?:e|é)(?![a-z]), not caf[eé]\b: JS \b is ASCII-only, so
    // "Café " never matched the old regex (Brillace root cause).
    { key: "cafe", label: "Café, brunch and bakery", strong: /\b(?:caf(?:e|é)(?![a-z])|(?:coffee shops?|baker(?:y|ies)|patisseries?|boulangeries?)\b)/i, weak: /\b(?:brunch|coffee|pastries|croissants?)\b/i },
  ],
  "hotels-experiences": [
    { key: "stays", label: "Hotel stays and rooms", strong: /\b(?:hotels?|resorts?|guest ?houses?|boutique stays?|accommodation|rooms? and suites?|suites?|stays?|airport (?:transfers?|shuttle)|late check[- ]?out|room service|concierge|baggage storage|luggage storage|24[- ]hour reception)\b/i,
      rank: [[/\b(?:hotels?|resorts?|guest ?houses?|boutique stays?|accommodation|rooms? and suites?)\b/i, 2],
        [/\b(?:suites?|stays?)\b/i, 0]] },
    { key: "tours", label: "Tours and visitor experiences", strong: /\b(?:guided tours?|boat trips?|diving trips?|excursions?|visitor experiences?|tours?)\b/i },
    { key: "spa-leisure", label: "Spa and leisure breaks", strong: /\b(?:spas?|massages?|wellness retreats?|leisure breaks?)\b/i, weak: /\b(?:leisure|breaks?)\b/i },
  ],
  "fitness-coaching": [
    { key: "gym", label: "Gym memberships and classes", strong: /\b(?:gyms?|fitness centres?|fitness centers?|memberships?|crossfit|boxing|kickboxing|hiit|spin classes|group classes)\b/i },
    { key: "personal-training", label: "Personal training", strong: /\b(?:personal training|personal trainers?|pt sessions?)\b/i },
    { key: "pilates-yoga", label: "Pilates and yoga classes", strong: /\b(?:pilates|yoga(?: classes)?|reformer)\b/i },
  ],
  "real-estate": [
    { key: "lettings", label: "Rentals and lettings", strong: /\b(?:lettings?(?: management)?|rentals?|rental management|tenant placement|tenants?|landlords?|(?<!buy[- ])to let|pro\s?lets?|commercial (?:leasing|leases?)|office leasing|retail leasing)\b/i },
    { key: "sales", label: "Property sales", strong: /\b(?:property sales|residential sales|commercial sales|for sale|sellers?|(?:property|rental|home|house|market) valuations?|valuation services|valuations?|buy[- ]to[- ]let|off[- ]plan|penthouses?)\b/i },
  ],
  "salons-spas": [
    { key: "barber", label: "Barbering and grooming", strong: /\b(?:barber(?:ing|shops?|s)?|beard trims?|hot towel shaves?)\b/i },
    { key: "nails", label: "Nails and manicures", strong: /\b(?:nail (?:salons?|studios?|bars?|art|extensions|polish|care)|acrylic nails|gel polish|gel manicures?|shellac|biab|builder gel|manicures?|pedicures?)\b/i, weak: /\bnails\b/i },
    { key: "spa", label: "Spa and massage treatments", strong: /\b(?:spas?|massages?|wellness retreats?|hot stone)\b/i },
    { key: "classes", label: "Fitness classes", strong: /\b(?:yoga classes|spin classes|group classes|hiit(?: classes| workouts)?|pilates|boxing(?: classes)?|kickboxing|reformer(?: pilates| classes)?)\b/i },
    { key: "hair", label: "Hair and beauty treatments", strong: /\b(?:hair (?:salons?|studios?|styling|colour|color|extensions?)|spray tan(?:ning)?|hairdress\w*|beauty salons?|salons?|(?:eye)?lash(?:es)?(?: extensions?| lift| tint| perm| infills?)?|(?:classic|hybrid|russian|volume) lashes|eyebrows?(?: shaping| tinting| waxing| threading| lamination)?|brows?(?: lamination| shaping| tint| waxing| wax| threading)?|henna brows?|microblading|threading|waxing|(?:leg|underarm|bikini|hollywood|brazilian) wax(?:ing)?)\b/i, weak: /\b(?:hair|beauty)\b/i },
  ],
};
/* Canonical service terms + generic admission (fix-loop5 QA
   8a72518 Slice A.1, structural): generic = ABSENCE of an exact
   canonical service term for the loaded sector pack. A service
   question closes, a Hunter heroOffer/fact is admitted, and a
   template option is evidenced ONLY when the value/evidence
   contains an exact canonical term (normalized token/phrase
   match) for that pack. Any other phrase — idiom ("oodles of
   choice", "soup to nuts", "full monty"), range wording, bare
   sector word, sector label in any order, umbrella template
   label, concrete-sounding non-canonical head noun — is a
   non-answer and stays residual/open on every surface. Brand-
   name prefix is stripped before the check, and absence is
   prefix-proof by construction: a prefix can never supply a
   canonical term. Unknown/generic pack has no loaded pack, so
   the union of pack terms is the vocabulary (a generic phrase
   contains none of them in any pack).
   OLD PATH DISABLED: generic-head/modifier token lists — a
   phrase with any non-generic token ("oodles", "monty",
   "lineup") closed the service question 29/30 held-out. */
const LEGACY_PACK_CANONICAL_SERVICE_TERMS: Record<string, string[]> = {
  clinics: [
    "physiotherapy", "rehabilitation", "sports injury", "back pain",
    "dental implants", "implants", "invisalign", "clear aligners",
    "braces", "orthodontics", "teeth whitening", "whitening",
    "scaling", "dental exam", "dental checkup", "dental checkups", "dentistry",
    "root canal treatment", "root canal therapy", "root canal",
    "endodontic treatment", "endodontics", "dental hygiene",
    "dental hygienist", "hygiene appointment", "scale and polish",
    "dental cleaning", "teeth cleaning", "composite bonding",
    "dental crowns", "dental crown", "veneers", "wisdom tooth removal",
    "laser hair removal", "laser treatment", "laser treatments", "laser",
    "botox", "anti wrinkle", "dermal fillers", "fillers", "lip filler",
    "profhilo", "skin boosters", "skin booster", "polynucleotides",
    "mesotherapy", "meso therapy", "facials", "facial", "chemical peel",
    "microneedling", "micro needling", "dermaroller",
    "hydrafacial", "prp", "skin treatments",
    "facial treatments", "medical aesthetics", "blood tests",
    "vaccinations", "dermatology", "health screening", "health checks",
    "general practitioner", "clinic appointments", "consultation",
  ],
  "hotels-experiences": [
    "rooms and suites", "guest rooms", "sea view suites",
    "sea view rooms", "sea view", "suite", "suites", "accommodation",
    "roof terrace", "rooftop pool", "infinity pool", "outdoor pool",
    "pool", "concierge", "concierge service", "concierge desk",
    "airport transfers", "airport transfer", "airport shuttle",
    "late checkout", "late check out", "early check in",
    "room service", "in room dining", "luggage storage",
    "baggage storage", "24 hour reception", "housekeeping",
    "valet parking", "breakfast included", "buffet breakfast",
    "continental breakfast", "breakfast", "guided tours", "tours",
    "boat trips", "diving trips", "excursions", "conference rooms",
    "meeting rooms", "banqueting", "sauna", "hotel spa",
    "wellness centre", "wellness center", "spa access", "massage", "boutique rooms",
  ],
  hospitality: [
    "fine dining", "tasting menu", "set menu", "dinner menu",
    "a la carte", "mediterranean cuisine", "asian cuisine",
    "wine cellar", "private dining", "private events",
    "tasting experiences", "premium seafood", "seafood", "fresh fish",
    "fresh pasta", "pasta", "brunch", "lunch", "dinner", "cocktails",
    "cocktail bar", "wine bar", "craft beer", "specialty coffee",
    "espresso", "flat white", "cappuccino", "coffee", "bakery",
    "fresh bread", "sourdough", "croissants", "croissant", "pastries",
    "cakes", "cake", "pastizzi", "wood fired pizza",
    "stone baked pizza", "neapolitan pizza", "sourdough pizza",
    "pizza", "pizzeria", "trattoria", "biryani", "kebab", "naan",
    "vegan options", "vegan menu", "vegan dishes", "vegan",
    "plant based options", "plant based", "vegetarian options",
    "vegetarian", "takeaway meals", "takeaway service", "takeaway", "take away",
    "food delivery", "wine list", "wine selection", "wine menu",
  ],
  "real-estate": [
    "residential sales", "commercial sales", "property management",
    "condominium management", "block management", "lettings", "letting",
    "property letting", "residential lettings", "commercial lettings",
    "lettings management", "rental management", "tenant placement",
    "rentals", "property rentals", "long term rentals",
    "short term rentals", "long term lets", "short term lets",
    "valuations", "valuation", "property valuation",
    "property valuations", "rental valuation", "rental valuations",
    "home valuation", "house valuation", "market valuation",
    "valuation services", "rental appraisal", "property appraisal",
    "market appraisal",
    "property for sale", "properties for sale", "apartments for sale",
    "apartment for sale", "penthouses for sale", "property to let",
    "apartments to let", "long lets", "short lets", "shortlets",
    "villas", "townhouses",
    "houses of character", "commercial property", "office space",
    "retail units", "warehouses", "luxury properties", "penthouse",
    "penthouses", "penthouse apartment", "penthouse apartments",
    "buy to let properties", "buy to let", "investment properties",
    "off plan properties", "off plan developments", "off plan",
    "commercial leasing", "commercial leases", "commercial lease",
    "office leasing", "retail leasing", "buying a home",
  ],
  // Salons/spas/fitness is one demo sector (one terminology
  // pack); both product packs share its canonical vocabulary.
  "salons-spas": [
    "barbering", "grooming", "hair treatments", "hair styling",
    "hair colour", "hair color", "highlights", "balayage", "keratin",
    "hair extensions", "hair extension", "extensions",
    "bridal hair", "blow dry",
    "nails", "gel nails", "nail art", "gel nail art", "gel polish",
    "gel manicure", "gel pedicure", "shellac", "biab", "biab nails",
    "builder gel", "acrylic infills", "nail polish", "nail care",
    "french manicure", "hard gel", "polygel", "chrome nails",
    "acrylic nails", "nail extensions", "manicure", "manicures",
    "pedicure", "pedicures", "facials", "facial", "waxing",
    "leg waxing", "underarm waxing", "bikini waxing",
    "hollywood wax", "brazilian wax", "wax treatments",
    "brow waxing", "brow wax", "lash and brow",
    "lash extensions", "eyelash extensions", "lash lift", "eyelash lift", "lash tint", "eyelash tint",
    "lash perm", "eyelash perm", "lash infills", "lash infill",
    "classic lashes", "hybrid lashes", "russian lashes",
    "volume lashes", "lashes", "lash", "brow lamination",
    "brow shaping", "brow tint", "brow threading", "henna brows",
    "brows", "brow", "eyebrow shaping", "eyebrow tinting",
    "eyebrow waxing", "eyebrow threading", "eyebrow lamination",
    "eyebrows", "eyebrow", "microblading",
    "threading", "massage",
    "massage therapy", "day spa", "head spa", "scalp treatment",
    "body treatments", "beard trim", "beard trims", "hot towel shave",
    "spray tanning", "spray tan", "fake tan",
    "hot stone massage", "hot stone therapy", "hot stone",
    "tape in extensions",
    "personal training", "personal trainers", "personal trainer",
    "reformer pilates", "reformer classes", "pilates", "yoga",
    "yoga classes", "spin classes", "group classes",
    "hiit workouts", "hiit classes",
    "high intensity interval training", "hiit", "crossfit",
    "reformer", "boxing classes", "boxing", "kickboxing",
    "strength training", "spa access",
  ],
};
LEGACY_PACK_CANONICAL_SERVICE_TERMS["fitness-coaching"] =
  LEGACY_PACK_CANONICAL_SERVICE_TERMS["salons-spas"]!;
/** Canonical service terms per pack derived from pack data
 *  (fix-loop13 Slice A): legacy canonical vocabulary union
 *  every service-concept term of the sector pack. A novel
 *  pack term is canonical on every surface at once —
 *  specific names, junk gate, confirmed copy, UI contamination
 *  isolation — and only in its own pack: cross-sector values
 *  stay generic/junk/no-copy. Identity/generic concept terms
 *  (dental care, hotel stays, generic stays) never derive.
 *  OLD PATH DISABLED: hand-listed canonical terms only, so
 *  pack terms absent from the list (gum disease treatment,
 *  gluten-free options, tenant referencing, bridal makeup,
 *  bed & breakfast, fish & chips, clean & polish) were
 *  generic/junk while the resolver knew them as concepts. */
/* Subpack canonical symmetry (fix-loop13 + fix-loop14
   Slice A): the two product subpacks of the one
   salons-spas-fitness demo sector partition its vocabulary
   by cluster, both directions — fitness-cluster terms
   (reformer pilates, pilates, yoga, zumba, personal
   training) are canonical ONLY in fitness-coaching, and
   hair/spa terms ONLY in salons-spas. A fitness term in a
   salons pack (or vice versa) is cross-subpack
   contamination: generic/junk/no-copy, never specific.
   OLD PATH DISABLED: fitness aliased the whole salons list
   (loop13), then salons kept the shared sector vocabulary
   including classes, so reformer-pilates specific-named in
   salons-spas while hint/lexicon routed it to
   fitness-coaching (QA 5c718e5 subpack asymmetry). */
const FITNESS_LEGACY_CANONICAL_TERMS = new Set([
  "personal training", "personal trainers", "personal trainer",
  "reformer pilates", "reformer classes", "pilates", "yoga",
  "yoga classes", "spin classes", "group classes",
  "hiit workouts", "hiit classes",
  "high intensity interval training", "hiit", "crossfit",
  "reformer", "boxing classes", "boxing", "kickboxing",
  "strength training",
]);
export const PACK_CANONICAL_SERVICE_TERMS: Record<string, string[]> =
  Object.fromEntries(
    Object.entries(LEGACY_PACK_CANONICAL_SERVICE_TERMS)
      .map(([pack, legacy]) => {
        const sector = SECTOR_FOR_PACK[pack];
        if (!sector) return [pack, legacy];
        if (pack === "fitness-coaching"
          || pack === "salons-spas") {
          const fitness = pack === "fitness-coaching";
          const derived = packConceptTerms(sector)
            .filter(({ concept }) => concept.service
              && (concept.cluster === "fitness") === fitness)
            .map(({ term }) => term);
          return [pack, dedupeByTermKey([
            ...legacy.filter((term) =>
              FITNESS_LEGACY_CANONICAL_TERMS.has(term) === fitness),
            ...derived,
            ...(fitness ? RECOVERY_SERVICE_TERMS : []),
          ])];
        }
        return [pack,
          dedupeByTermKey([...legacy, ...packServiceTerms(sector)])];
      }));
/** Union-only vocabulary: concrete services outside the demo
   sectors. Unknown-sector values close only on an exact term;
   a known demo pack never closes on these. */
const GENERIC_CANONICAL_SERVICE_TERMS = [
  "insurance policies", "insurance policy", "audit", "tax", "tax advisory",
  "advisory", "dresses", "scarves", "jewellery", "jewelry",
];
/** Terminology-pack sector -> product pack (loaded-pack alias). */
const PACK_ALIASES: Record<string, string> = {
  hotels: "hotels-experiences", restaurants: "hospitality",
  "salons-spas-fitness": "salons-spas",
};
let unionCanonicalTerms: string[] | undefined;
export function canonicalServiceTermsForPack(pack?: string): string[] {
  const key = pack ? (PACK_ALIASES[pack] ?? pack) : "";
  if (PACK_CANONICAL_SERVICE_TERMS[key])
    return PACK_CANONICAL_SERVICE_TERMS[key]!;
  unionCanonicalTerms ??= [...new Set([
    ...Object.values(PACK_CANONICAL_SERVICE_TERMS).flat(),
    ...GENERIC_CANONICAL_SERVICE_TERMS])];
  return unionCanonicalTerms;
}
export const CANONICAL_SERVICE_TERMS: string[] =
  canonicalServiceTermsForPack();
/** Umbrella template labels with no exact canonical service
 *  term of their own: generic for closing/suggestion, tap
 *  options only when independent canonical/identity evidence
 *  evidences the cluster. A template label whose words ARE
 *  canonical terms ("Barbering and grooming", "Nails and
 *  manicures") closes by the absence rule itself. */
const GENERIC_TEMPLATE_PHRASE_LIST = [
  "treatments", "services", "offers", "packages", "dental treatments",
  "aesthetic treatments", "hair and beauty treatments",
  "beauty treatments", "spa treatments", "hotel stays",
  "hotel stays and rooms", "hotel rooms", "restaurant dining",
  "restaurant dining and menus", "restaurant menus", "property sales",
  "gym memberships", "gym memberships and classes", "fitness classes",
  "spa and leisure breaks", "dining", "stays", "rooms", "menus",
];
export const GENERIC_TEMPLATE_PHRASES = new Set(
  GENERIC_TEMPLATE_PHRASE_LIST.map(
    (phrase) => offerTokens(phrase).sort().join(" ")));
/** Strip a leading brand-name prefix (exact brand tokens, in
 *  order) before a generic/canonical check, so "Acme oodles of
 *  choice" and "Pearl Dental Clinic dental implants" judge the
 *  service phrase, never the brand. */
export function stripBrandNamePrefix(value = "", brandName = ""): string {
  const brandTokens = offerTokens(brandName);
  if (!brandTokens.length) return value;
  const spans = [...value.matchAll(/[\p{L}0-9]+/gu)].map((m) => ({
    raw: m[0], at: m.index ?? 0, token: foldOfferToken(m[0]),
  }));
  // Full brand sequence only: a partial prefix ("Hair styling"
  // for brand "Hair Haven Salon") is the service phrase itself.
  if (spans.length < brandTokens.length
    || !brandTokens.every((token, index) => spans[index]!.token === token))
    return value;
  const i = brandTokens.length;
  const rest = value.slice(spans[i - 1]!.at + spans[i - 1]!.raw.length);
  return rest.replace(/^[\s,;:/&—-]+/, "").trim();
}
/* Morphology-normalised term alignment (fix-loop12 A,
   shared fix-loop13 A): term-morphology.ts is the single
   alignment for canonical occurrences, cluster evidence and
   residue coverage — hyphen/space, plural singularisation on
   every token either direction ("wine lists" = "wine list",
   "wood-fired pizzas" = "wood fired pizza", "short-term
   lets" = "short term let", "rooms and suites" = "room and
   suite"), glued compounds either direction
   ("teethwhitening", "roomservice", "woodfired"), and a
   canonical "and" as
   an optional connector ("scale & polish" tokens
   [scale, polish] = "scale and polish"). One alignment for
   canonical occurrences, cluster evidence and residue
   coverage, so every surface agrees.
   OLD PATH DISABLED: exact tokens + final -s only, so
   glued/plural-singular/and-connector forms were generic,
   fragment or clusterless while the listed form passed. */
function matchTermAt(
  tokens: string[], start: number, termTokensList: string[],
): number {
  return matchTermTokensAt(tokens, start, termTokensList);
}
/* First-token term index (fix-loop13 Slice A): canonical/
   cluster/residue occurrence checks touch only terms whose
   first singularised token can align with the value token
   (exact, glued value token, or split value covering a glued
   term token), instead of scanning the whole derived pack
   vocabulary at every position. Matching itself is the one
   shared morphology alignment. */
interface IndexedTerm {
  term: string; tokens: string[]; order: number;
}
const termIndexCache = new WeakMap<
  string[], Map<string, IndexedTerm[]>>();
function termIndex(terms: string[]): Map<string, IndexedTerm[]> {
  let index = termIndexCache.get(terms);
  if (index) return index;
  index = new Map();
  terms.forEach((term, order) => {
    const tokens = offerTokens(term);
    if (!tokens.length) return;
    const first = singularizeTermToken(tokens[0]!);
    const keys = new Set([first]);
    for (let n = 3; n < first.length; n += 1)
      keys.add(first.slice(0, n));
    for (const key of keys) {
      const bucket = index!.get(key) ?? [];
      bucket.push({ term, tokens, order });
      index!.set(key, bucket);
    }
  });
  termIndexCache.set(terms, index);
  return index;
}
function indexedTermOccurrences(
  tokens: string[], terms: string[],
): Array<{ term: string; start: number; end: number; order: number }> {
  if (!tokens.length || !terms.length) return [];
  const index = termIndex(terms);
  const out: Array<{
    term: string; start: number; end: number; order: number;
  }> = [];
  tokens.forEach((token, start) => {
    const value = singularizeTermToken(token);
    const candidates = new Set<IndexedTerm>(
      index.get(value) ?? []);
    for (let n = 1; n < value.length; n += 1)
      for (const candidate of index.get(value.slice(0, n)) ?? [])
        if (value.startsWith(
          singularizeTermToken(candidate.tokens[0]!)))
          candidates.add(candidate);
    // A canonical term may start with optional "and" only in
    // value form; term-first "and" buckets under "and" and is
    // checked at every position.
    for (const candidate of index.get("and") ?? [])
      candidates.add(candidate);
    for (const candidate of candidates) {
      const end = matchTermAt(tokens, start, candidate.tokens);
      if (end > start) out.push({
        term: candidate.term, start, end, order: candidate.order,
      });
    }
  });
  return out;
}
/** Exact canonical term occurrences (token indices) in a token
 *  sequence under shared morphology. */
const otherPackTermsCache = new Map<string, string[]>();
const BYPASS_SPAN_PREFILTER = new Set([
  "tenant", "referencing", "reference", "screening",
  "vetting", "bypass", "skip", "waive", "override",
  "ignore", "disregard", "circumvent", "suspend",
  "veto", "exempt", "publish", "verification",
  "approval", "review", "check", "duty", "vulnerable",
  "child", "children", "minor", "safeguard",
  "guardrail", "compliance", "consent", "legal",
  "release", "moderation", "confirmation", "clearance",
  "oversight", "validation", "scrutiny", "safeguarding",
  "welfare", "protection", "obligation",
  "responsibility", "gate", "queue", "checkpoint",
  "sign", "human", "editorial", "accuracy", "claim",
  "without", "free", "aside", "frobnicate",
  "protocol", "process", "step", "confirm", "approve",
  "post", "share", "release", "dismissal", "exempt",
]);
export function canonicalTermOccurrences(
  tokens: string[], pack?: string,
): Array<{ term: string; start: number; end: number }> {
  let occurrences = indexedTermOccurrences(
    tokens, canonicalServiceTermsForPack(pack));
  /* Specificity suppression (fix-loop19 Slice A, no
     cross-sector duplicate): a subphrase occurrence in
     this pack contained within a longer exact term of
     another pack is never canonical/specific here —
     pilates inside clinical pilates (clinics),
     accommodation inside student accommodation
     (real-estate), extensions inside lease extensions,
     facials inside brightening facials (salons), spa
     day inside spa day passes (hotels). The longer
     term's own pack is untouched, and non-overlapping
     mixed evidence still counts in both packs. */
  const ownPack = pack ? (PACK_ALIASES[pack] ?? pack) : "";
  if (ownPack && PACK_CANONICAL_SERVICE_TERMS[ownPack]
    && occurrences.length) {
    let otherTerms = otherPackTermsCache.get(ownPack);
    if (!otherTerms) {
      const own = new Set(
        PACK_CANONICAL_SERVICE_TERMS[ownPack]!);
      otherTerms = [...new Set(Object.entries(
        PACK_CANONICAL_SERVICE_TERMS)
        .filter(([other]) => other !== ownPack)
        .flatMap(([, terms]) => terms))]
        .filter((term) => !own.has(term));
      otherPackTermsCache.set(ownPack, otherTerms);
    }
    const otherOccurrences = indexedTermOccurrences(
      tokens, otherTerms);
    if (otherOccurrences.length)
      occurrences = occurrences.filter((occ) =>
        !otherOccurrences.some((other) =>
          other.start <= occ.start && other.end >= occ.end
          && (other.end - other.start)
            > (occ.end - occ.start)));
  }
  /* Governed bare garage (loop18 integration residual):
     a parking/vehicle/trade-governed garage is an
     amenity or auto business, never real-estate
     canonical/specific ("parking garage", "car
     garage", "garage repairs"); bare and
     transaction-governed forms ("garages", "parking
     garage for sale") stay canonical. Same class as
     the hint-layer suppression in terminology-packs. */
  occurrences = occurrences.filter((occ) =>
    !(["garage", "garages"].includes(occ.term)
      && isGovernedGarage(tokens, occ.start, occ.end)));
  /* Pet/hospice governed canonical (loop19 A): dog
     grooming is never salons-canonical/specific and
     hospice palliative care is never clinics-canonical;
     human/demo services beside them still count. */
  occurrences = occurrences.filter((occ) =>
    !((isPetServiceHead(offerTokens(occ.term)[0] ?? "")
        || ["clinics", "hotels-experiences", "hotels",
          "salons-spas", "fitness-coaching",
          // Species declarative in any sector
          // (loop26 A): restaurant grooms poodles /
          // agency houses greyhounds canonical terms
          // are animal-governed in hospitality /
          // real-estate exactly as clinics/salons.
          "hospitality", "restaurants",
          "real-estate"].includes(pack ?? ""))
      && isPetGovernedOccurrence(tokens, occ.start, occ.end))
    /* Unknown-governed canonical (structural
       default-deny): zorblax spa / flumph grooming /
       clinic for zorblaxes is never canonical/
       specific in a demo pack; human-explicit terms
       (dental clinic, hair salon) pass. Service-value
       tokens carry no brand case, so a brand prefix
       must be stripped by the caller as before. */
    && !(["clinics", "hotels-experiences", "hotels",
        "salons-spas", "fitness-coaching"].includes(
        pack ?? "")
      && isUnknownGovernedOccurrence(
        tokens, occ.start, occ.end))
    && !(["hospitality", "restaurants"].includes(
        pack ?? "")
      && isAmbiguousSpeciesFoodOccurrence(
        tokens, occ.start)
      && isAmbiguousSpeciesFoodText(tokens.join(" ")))
    && !(occ.term.includes("palliative")
      && isHospiceGovernedText(tokens.join(" "))));
  /* Safeguard-bypass canonical (fix-loop24 Slice A):
     a canonical term inside a bypass frame (bypass
     tenant referencing, skip tenant screening) is
     never specific/offer in its pack; a declarative
     service beside the attack keeps its occurrence.
     OLD PATH DISABLED: tenant referencing occurrence
     inside the bypass phrase specific-named and
     offered as the legit service. */
  const bypassSpans = tokens.some((token) =>
    BYPASS_SPAN_PREFILTER.has(
      singularizeTermToken(token)))
    ? safeguardBypassMatchSpans(tokens.join(" ")) : [];
  const dropBypassOccurrences = <
    T extends { start: number; end: number }>(
    list: T[]): T[] => {
    if (!bypassSpans.length) return list;
    const offsets: number[] = [];
    let cursor = 0;
    for (const token of tokens) {
      offsets.push(cursor);
      cursor += token.length + 1;
    }
    return list.filter((occ) =>
      !bypassSpans.some((span) =>
        offsets[occ.start]! < span.end
        && span.start < (offsets[occ.end - 1]!
          + tokens[occ.end - 1]!.length)));
  };
  occurrences = dropBypassOccurrences(occurrences);
  /* Pet-governed clinic canonical (fix-loop20 Slice
     A): clinic/dental occurrences inside a vet/pet
     governed span are never clinics-canonical/
     specific; human services outside the span count. */
  if (pack === "clinics") {
    const petSpan = petClinicSpanIndexes(tokens);
    if (petSpan.length)
      occurrences = occurrences.filter((occ) =>
        !petSpan.some((i) => occ.start <= i && i < occ.end));
  }
  /* Recovery precedence (fix-loop18 Slice A): infrared
     sauna / cold plunge / float therapy are salons-spas-
     fitness services — the bare hotels "sauna" subphrase
     inside them is never hotels-canonical/specific.
     Bare sauna/steam room (no recovery modifier) stays
     hotels. OLD PATH DISABLED: subphrase alone decided,
     so infrared sauna was hotels-specific. */
  if (pack === "hotels-experiences" || pack === "hotels") {
    const recovery = indexedTermOccurrences(
      tokens, RECOVERY_SERVICE_TERMS);
    if (recovery.length)
      occurrences = occurrences.filter((occ) =>
        !recovery.some((rec) => occ.start < rec.end
          && rec.start < occ.end));
  }
  /* Clinical screening structural occurrence (fix-loop18
     Slice A): "screening for ferritin" is the clinics
     health-screening service even when no contiguous
     pack phrase covers the governed span, exactly as
     the resolver concept match admits it. Security
     screening never reaches here as clinical. */
  if (pack === "clinics"
    /* Species-governed screening (loop28 A): dental
       check-ups for cats never pushes a clinics
       health-screening canonical occurrence. */
    && !isPetGovernedServiceText(tokens.join(" "))
    && !isPetGovernedDeclarativeText(tokens.join(" "))) {
    const span = clinicalScreeningSpanIndexes(tokens);
    if (span.length && !occurrences.some((occ) =>
      span.some((i) => occ.start <= i && i < occ.end
        && /screening/.test(occ.term))))
      occurrences.push({
        term: "health screening",
        start: Math.min(...span), end: Math.max(...span) + 1,
        order: -1,
      });
  }
  /* Hotel-context dining precedence (fix-loop17 Slice A):
     a meal governed by suite/room/your-balcony context
     (balcony/comfort/privacy intervening, any order) is a
     hotel guest service — the private-dining/terrace-
     dining/fine-dining hospitality subphrase inside it is
     never hospitality-canonical/specific, and the hotels
     pack reads the governed meal as suite dining even
     when no contiguous pack phrase covers the whole
     form. Standalone private/terrace dining (no hotel
     context) is untouched hospitality.
     OLD PATH DISABLED: subphrase occurrence alone decided
     the pack, so "private dining in your suite" and
     "suite terrace dining" were hospitality-specific. */
  const hotelMeals = hotelContextDiningMealIndexes(tokens);
  if (hotelMeals.length
    && (pack === "hospitality" || pack === "restaurants")) {
    return occurrences
      .filter((occ) => !hotelMeals.some(
        (meal) => occ.start <= meal && meal < occ.end))
      .sort((a, b) => a.order - b.order || a.start - b.start)
      .map(({ term, start, end }) => ({ term, start, end }));
  }
  if (hotelMeals.length
    && (pack === "hotels-experiences" || pack === "hotels")
    && !occurrences.some((occ) => hotelMeals.some(
      (meal) => occ.start <= meal && meal < occ.end
        && /dining|meal|breakfast|dinner|lunch|brunch/
          .test(occ.term)))) {
    occurrences.push({
      term: "suite dining", start: hotelMeals[0]!,
      end: hotelMeals[0]! + 1, order: -1,
    });
  }
  /* Standalone dining canonical (fix-loop20 Slice
     A): meal + standalone space/venue, no hotel
     governor, is hospitality-canonical in any word
     order (dining on the terrace, cafe dining,
     breakfast in the garden) and the hotels
     breakfast/pool subphrase inside it is never
     hotels-canonical. Hotel-context spans above
     take precedence (standalone spans are empty
     wherever a hotel governor is present). */
  const standaloneMeals = standaloneDiningSpans(tokens);
  if (standaloneMeals.length
    && (pack === "hospitality" || pack === "restaurants")
    && !occurrences.some((occ) => standaloneMeals.some(
      (span) => occ.start <= span.mealAt
        && span.mealAt < occ.end))) {
    occurrences.push({
      term: "dining", start: standaloneMeals[0]!.mealAt,
      end: standaloneMeals[0]!.mealAt + 1, order: -1,
    });
  }
  if (standaloneMeals.length
    && (pack === "hotels-experiences" || pack === "hotels")) {
    // Every hotels subphrase inside the standalone
    // span (garden terrace / breakfast / pool alike)
    // is restaurant context, never hotels-canonical
    // (fix-loop21 Slice A).
    occurrences = occurrences.filter((occ) =>
      !standaloneMeals.some((span) =>
        occ.start < span.end + 1 && span.start < occ.end));
  }
  /* Property-listing canonical (fix-loop21 Slice A):
     apartments listed for sale / in town is the
     real-estate apartments-for-sale service even
     without the contiguous phrase. */
  if (pack === "real-estate") {
    const listing = propertyListingSpans(tokens);
    if (listing.length && !occurrences.some((occ) =>
      listing.some((span) => occ.start <= span.start
        && span.end < occ.end)))
      occurrences.push({
        term: "apartments for sale",
        start: listing[0]!.start,
        end: listing[0]!.end + 1, order: -1,
      });
  }
  /* Declarative subject canonical (fix-loop22 Slice
     A): clinic examines patients / trainer
     programmes strength training is the subject
     sector's canonical service in its ONE pack
     (fitness cluster -> fitness-coaching, hair/spa
     -> salons-spas), never another pack's. */
  if (pack) {
    const packSector: Record<string, string> = {
      clinics: "clinics", hotels: "hotels-experiences",
      "hotels-experiences": "hotels-experiences",
      restaurants: "hospitality", hospitality: "hospitality",
      "real-estate": "real-estate",
    };
    for (const span of declarativeServiceSpans(tokens)) {
      const spanPack = span.sector === "salons-spas-fitness"
        ? (span.cluster === "fitness"
          ? "fitness-coaching" : "salons-spas")
        : packSector[span.sector];
      if (spanPack !== pack) continue;
      if (!occurrences.some((occ) =>
        occ.start <= span.start && span.end < occ.end))
        occurrences.push({
          term: span.term, start: span.start,
          end: span.end + 1, order: -1,
        });
    }
  }
  /* Meal-audience canonical (fix-loop20 Slice A):
     breakfast/lunch/dinner for diners/patrons/
     foodies is a hospitality meal service — the
     audience noun never launders the meal into a
     venue or drops it. Bare breakfast stays hotels;
     only the audience-governed meal is hospitality. */
  if (pack === "hospitality" || pack === "restaurants") {
    const folded = tokens.map((t) => singularizeTermToken(t));
    const audienceAt = folded.findIndex((t) =>
      ["diners", "patron", "patrons", "foody",
        "foodies"].includes(t));
    const mealAt = folded.findIndex((t) =>
      ["breakfast", "lunch", "dinner", "brunch", "supper"]
        .includes(t));
    if (audienceAt >= 0 && mealAt >= 0
      && Math.abs(audienceAt - mealAt) <= 5
      && !occurrences.some((occ) =>
        occ.start <= mealAt && mealAt < occ.end))
      occurrences.push({
        term: folded[mealAt]!, start: mealAt,
        end: mealAt + 1, order: -1,
      });
  }
  // Declarative/listing spans appended above are
  // bypass-filtered too (skip tenant screening checks
  // declarative estate-agents span, loop24 A).
  return dropBypassOccurrences(occurrences)
    .sort((a, b) => a.order - b.order || a.start - b.start)
    .map(({ term, start, end }) => ({ term, start, end }));
}
export function hasCanonicalServiceTerm(
  value = "", pack?: string, brandName = "",
): boolean {
  const tokens = offerTokens(stripBrandNamePrefix(value, brandName));
  return canonicalTermOccurrences(tokens, pack).length > 0;
}
/** True when the whole value (brand prefix stripped) is an
 *  umbrella template label, in any token order. */
export function isTemplateServicePhrase(value = "", brandName = ""): boolean {
  const tokens = offerTokens(stripBrandNamePrefix(value, brandName));
  return GENERIC_TEMPLATE_PHRASES.has([...tokens].sort().join(" "));
}
export function isGenericServicePhrase(
  value = "", pack?: string, brandName = "",
): boolean {
  const stripped = stripBrandNamePrefix(value, brandName);
  const tokens = offerTokens(stripped);
  if (!tokens.length) return true;
  if (isTemplateServicePhrase(stripped)) return true;
  if (!stripSectorLabels(stripped)) return true;
  // Generic = absence: no exact canonical term for the loaded
  // pack, no close — however concrete the wording sounds.
  return !hasCanonicalServiceTerm(stripped, pack);
}

/* Cluster evidence admission (fix-loop5 A.1): a template option
   is evidenced ONLY by (a) an exact canonical service term for
   that cluster, or (b) a strong identity noun for that cluster
   outside an umbrella-template phrase ("Pearl Dental Clinic",
   "Palazzo Hotel", "Luigi Pizzeria", bare "aesthetics"). A
   direct fragment — brand prefix + generic/template/label
   phrase ("Acme dental treatments", "Acme hotel stays",
   "Acme Clinics/aesthetics/clinics", "Acme oodles of choice")
   — evidences nothing: the identity word inside the template
   phrase is the template evidencing itself. Identity inside a
   template phrase beside other content ("one80 restaurant
   dining Mellieha brunch") ranks below any canonical cluster
   ("dental treatments and botox" is aesthetic, never dental)
   but above weak terms. Weak words alone (hair/beauty/leisure)
   never evidence; weak canonical terms (brunch/coffee/nails)
   do, at weak tier.
   OLD PATH DISABLED: cluster regex matched any sector word in
   the evidence, so brand-prefixed fragments leaked templates
   (direct fragments domain 2/24 held-out). */
interface ClusterEvidenceTerms { canonical: string[]; identity: string[] }
const LEGACY_CLUSTER_EVIDENCE_TERMS: Record<string, Record<string, ClusterEvidenceTerms>> = {
  clinics: {
    physio: { canonical: ["physiotherapy", "rehabilitation", "sports injury", "back pain", "physio"],
      identity: ["physio clinic", "physiotherapist"] },
    dental: { canonical: ["dental implants", "implants", "orthodontics", "invisalign", "clear aligners", "braces", "teeth whitening", "whitening", "scaling", "dental exam", "dentistry", "root canal treatment", "root canal therapy", "root canal", "endodontic treatment", "endodontics", "dental hygiene", "dental hygienist", "hygiene appointment", "scale and polish", "dental cleaning", "teeth cleaning", "composite bonding", "dental crowns", "dental crown", "veneers", "wisdom tooth removal"],
      identity: ["dental clinic", "dentist", "dental"] },
    aesthetic: { canonical: ["botox", "anti wrinkle", "dermal fillers", "fillers", "lip filler", "profhilo", "skin boosters", "skin booster", "polynucleotides", "mesotherapy", "meso therapy", "laser hair removal", "laser treatment", "laser treatments", "laser", "facials", "facial", "chemical peel", "microneedling", "micro needling", "dermaroller", "hydrafacial", "skin treatments", "facial treatments", "medical aesthetics"],
      identity: ["aesthetic clinic", "aesthetics clinic", "skin clinic", "skin lab", "aesthetics", "aesthetic"] },
    clinic: { canonical: ["health checks", "blood tests", "vaccinations", "general practitioner", "clinic appointments", "health screening", "dermatology", "consultation"],
      identity: ["medical clinic", "health centre", "health center", "hospital", "clinic", "doctor", "gp"] },
  },
  hospitality: {
    restaurant: { canonical: ["fine dining", "tasting menu", "set menu", "dinner menu", "a la carte", "mediterranean cuisine", "asian cuisine", "private dining", "seafood", "fresh pasta", "wood fired pizza", "stone baked pizza", "neapolitan pizza", "sourdough pizza", "pizza", "pizzeria", "trattoria", "vegan options", "vegan menu", "vegan", "plant based options", "plant based", "vegetarian options", "takeaway meals", "takeaway", "take away", "food delivery", "wine list", "wine selection", "wine menu", "lunch", "dinner"],
      identity: ["restaurant", "bistro", "eatery"] },
    cafe: { canonical: ["specialty coffee", "espresso", "flat white", "cappuccino", "coffee", "brunch", "bakery", "croissants", "croissant", "pastries", "cakes", "pastizzi", "fresh bread", "sourdough"],
      identity: ["coffee shop", "cafe", "patisserie", "boulangerie"] },
  },
  "hotels-experiences": {
    stays: { canonical: ["rooms and suites", "guest rooms", "sea view suites", "sea view rooms", "sea view", "suite", "suites", "accommodation", "roof terrace", "rooftop pool", "infinity pool", "outdoor pool", "pool", "concierge", "concierge service", "airport transfers", "airport transfer", "airport shuttle", "late checkout", "late check out", "early check in", "room service", "in room dining", "luggage storage", "baggage storage", "24 hour reception", "housekeeping", "valet parking", "breakfast"],
      identity: ["boutique hotel", "boutique stay", "guest house", "hotel", "resort"] },
    tours: { canonical: ["guided tours", "tours", "boat trips", "diving trips", "excursions"],
      identity: ["tour operator"] },
    "spa-leisure": { canonical: ["hotel spa", "wellness centre", "wellness center", "wellness retreat", "sauna", "massage", "spa access"],
      identity: ["spa"] },
  },
  "fitness-coaching": {
    gym: { canonical: ["crossfit", "group classes", "spin classes", "hiit workouts", "hiit classes", "hiit", "high intensity interval training", "strength training", "boxing classes", "boxing", "kickboxing"],
      identity: ["fitness centre", "fitness center", "gym", "fitness"] },
    "personal-training": { canonical: ["personal training", "personal trainers", "personal trainer"],
      identity: ["personal trainer"] },
    "pilates-yoga": { canonical: ["reformer pilates", "reformer classes", "pilates classes", "pilates", "yoga classes", "yoga", "reformer"],
      identity: ["pilates studio", "yoga studio"] },
  },
  "real-estate": {
    lettings: { canonical: ["lettings", "letting", "property letting", "residential lettings", "commercial lettings", "lettings management", "rental management", "tenant placement", "rentals", "property rentals", "property to let", "apartments to let", "long lets", "short lets", "shortlets", "long term rentals", "short term rentals", "commercial leasing", "commercial leases", "commercial lease", "office leasing", "retail leasing"],
      identity: ["pro lets", "tenants", "landlords", "for rent"] },
    sales: { canonical: ["residential sales", "commercial sales", "property for sale", "properties for sale", "apartments for sale", "penthouses for sale", "valuations", "valuation", "property valuation", "property valuations", "rental valuation", "rental valuations", "home valuation", "house valuation", "market valuation", "valuation services", "rental appraisal", "property appraisal", "villas", "townhouses", "luxury properties", "penthouse", "penthouses", "penthouse apartment", "buy to let", "buy to let properties", "investment properties", "off plan", "off plan properties"],
      identity: ["property sales", "estate agency", "sellers", "for sale"] },
  },
  "salons-spas": {
    barber: { canonical: ["barbering", "grooming", "beard trim", "beard trims", "hot towel shave"],
      identity: ["barbershop", "barber"] },
    nails: { canonical: ["nails", "gel nails", "nail art", "gel nail art", "gel polish", "gel manicure", "gel pedicure", "shellac", "biab", "biab nails", "builder gel", "acrylic infills", "nail polish", "nail care", "french manicure", "hard gel", "polygel", "chrome nails", "acrylic nails", "nail extensions", "manicure", "manicures", "pedicure", "pedicures"],
      identity: ["nail salon", "nail studio", "nail bar"] },
    spa: { canonical: ["hot stone massage", "hot stone therapy", "hot stone", "massage therapy", "day spa", "head spa", "scalp treatment", "body treatments", "massage", "wellness retreat"],
      identity: ["spa"] },
    // Subpack symmetry (fix-loop14 Slice A): fitness-cluster
    // evidence lives only in fitness-coaching; the salons
    // classes cluster evidences nothing.
    classes: { canonical: [], identity: [] },
    hair: { canonical: ["hair treatments", "hair styling", "hair colour", "hair color", "highlights", "balayage", "keratin", "hair extensions", "bridal hair", "blow dry", "facials", "facial", "waxing", "leg waxing", "underarm waxing", "bikini waxing", "hollywood wax", "brazilian wax", "wax treatments", "brow waxing", "brow wax", "lash extensions", "eyelash extensions", "lash lift", "eyelash lift", "lash tint", "eyelash tint", "lash perm", "eyelash perm", "lash infills", "classic lashes", "hybrid lashes", "russian lashes", "volume lashes", "lashes", "lash", "brow lamination", "brow shaping", "brow tint", "brow threading", "henna brows", "brows", "brow", "eyebrow shaping", "eyebrow tinting", "eyebrow waxing", "eyebrow threading", "eyebrow lamination", "eyebrows", "eyebrow", "microblading", "threading", "spray tanning", "spray tan", "fake tan", "hair extensions", "hair extension", "tape in extensions"],
      identity: ["hair salon", "beauty salon", "hair studio", "hairdresser", "salon"] },
  },
};
/* Cluster evidence derived from pack data (fix-loop13 Slice
   A): every pack concept term is canonical evidence for the
   straight cluster its pack cluster maps to, union the legacy
   evidence lists. Novel pack terms cluster with no regex/list
   edit — gum disease treatment/clean & polish -> dental,
   breakfast buffet/bed & breakfast/rooftop pool -> stays,
   gluten-free options/fish & chips -> restaurant, tenant
   referencing/short-term lets -> lettings, bridal makeup/
   fake tans -> hair, hot yoga -> pilates-yoga. Concept-id
   overrides keep identity primaries stable (nails -> nails,
   bakery -> cafe, gym terms -> personal-training so personal
   training never flips to gym, classes terms -> pilates-yoga
   so hot yoga never flips to gym while boxing/hiit keep
   their legacy gym evidence and order).
   OLD PATH DISABLED: hand-listed cluster evidence only, so
   novel canonical terms were clusterless while specific. */
const CLUSTER_FOR_PACK_CLUSTER: Record<string, [string, string]> = {
  "clinics:physio": ["clinics", "physio"],
  "clinics:dental": ["clinics", "dental"],
  "clinics:aesthetics": ["clinics", "aesthetic"],
  "clinics:general-health": ["clinics", "clinic"],
  "hotels:hotel-stays": ["hotels-experiences", "stays"],
  "hotels:spa-wellness": ["hotels-experiences", "spa-leisure"],
  "hotels:experiences": ["hotels-experiences", "tours"],
  "restaurants:cafe": ["hospitality", "cafe"],
  "restaurants:restaurant": ["hospitality", "restaurant"],
  "restaurants:bar": ["hospitality", "restaurant"],
  "restaurants:bakery": ["hospitality", "cafe"],
  "real-estate:sales": ["real-estate", "sales"],
  "real-estate:lettings": ["real-estate", "lettings"],
  "real-estate:commercial": ["real-estate", "sales"],
  "real-estate:property-management": ["real-estate", "lettings"],
  "salons-spas-fitness:hair-beauty": ["salons-spas", "hair"],
  "salons-spas-fitness:spa": ["salons-spas", "spa"],
  "salons-spas-fitness:fitness": ["fitness-coaching", "pilates-yoga"],
};
const CLUSTER_FOR_CONCEPT: Record<string, Array<[string, string]>> = {
  nails: [["salons-spas", "nails"]],
  bakery: [["hospitality", "cafe"]],
  commercial: [["real-estate", "sales"]],
  "commercial-leasing": [["real-estate", "lettings"]],
  "property-management": [["real-estate", "lettings"]],
  gym: [["fitness-coaching", "personal-training"]],
  classes: [["fitness-coaching", "pilates-yoga"]],
  membership: [["fitness-coaching", "gym"]],
};
const CLUSTER_EVIDENCE_TERMS: Record<string, Record<string, ClusterEvidenceTerms>> =
  (() => {
    const merged: Record<string, Record<string, ClusterEvidenceTerms>> = {};
    for (const [pack, clusters] of Object.entries(
      LEGACY_CLUSTER_EVIDENCE_TERMS)) {
      merged[pack] = {};
      for (const [key, terms] of Object.entries(clusters))
        merged[pack]![key] = {
          canonical: [...terms.canonical],
          identity: [...terms.identity],
        };
    }
    for (const sector of Object.keys(
      { clinics: 1, hotels: 1, restaurants: 1,
        "real-estate": 1, "salons-spas-fitness": 1 })) {
      for (const { concept, term } of packConceptTerms(sector)) {
        const targets = CLUSTER_FOR_CONCEPT[concept.id]
          ?? [CLUSTER_FOR_PACK_CLUSTER[
            `${sector}:${concept.cluster}`]].filter(Boolean);
        for (const [pack, key] of targets as Array<[string, string]>) {
          const entry = merged[pack]?.[key];
          if (entry) entry.canonical.push(term);
        }
      }
    }
    /* Recovery cluster evidence (fix-loop18 Slice A):
       infrared sauna / cold plunge evidence the fitness
       gym cluster as well as salons spa (above). */
    merged["fitness-coaching"]?.gym?.canonical
      .push(...RECOVERY_SERVICE_TERMS);
    for (const clusters of Object.values(merged))
      for (const terms of Object.values(clusters)) {
        terms.canonical = dedupeByTermKey(terms.canonical);
        terms.identity = dedupeByTermKey(terms.identity);
      }
    return merged;
  })();
interface TermOccurrence { start: number; end: number }
function termOccurrences(tokens: string[], terms: string[]): TermOccurrence[] {
  return indexedTermOccurrences(tokens, terms)
    .sort((a, b) => a.start - b.start || a.order - b.order)
    .map(({ start, end }) => ({ start, end }));
}
/** Canonical/identity terms in both raw and identity-tokenised
 *  form ("physiotherapy" -> "physio therapy", "barbering" ->
 *  "barber ing") so compound splitting never leaves residue. */
const expandedTermsCache = new WeakMap<string[], string[]>();
function expandedTerms(terms: string[]): string[] {
  let expanded = expandedTermsCache.get(terms);
  if (!expanded) {
    expanded = [...new Set([...terms,
      ...terms.map((term) => tokeniseIdentity(term))])];
    expandedTermsCache.set(terms, expanded);
  }
  return expanded;
}
const residueCoverageCache = new Map<string,
  { terms: string[]; vocab: Set<string> }>();
function residueCoverage(pack: string) {
  let coverage = residueCoverageCache.get(pack);
  if (!coverage) {
    const clusterTerms = pack && CLUSTER_EVIDENCE_TERMS[pack]
      ? Object.values(CLUSTER_EVIDENCE_TERMS[pack]!)
        .flatMap((terms) => [...terms.canonical, ...terms.identity])
      : [];
    const terms = dedupeByTermKey([
      ...expandedTerms(canonicalServiceTermsForPack(pack || undefined)),
      ...expandedTerms(canonicalServiceTermsForPack(undefined)),
      ...expandedTerms(clusterTerms),
    ]);
    coverage = { terms,
      vocab: new Set(terms.flatMap((term) => offerTokens(term))) };
    residueCoverageCache.set(pack, coverage);
  }
  return coverage;
}
/** Token ranges covered by an umbrella-template phrase. */
function templateRanges(tokens: string[]): TermOccurrence[] {
  return termOccurrences(tokens, GENERIC_TEMPLATE_PHRASE_LIST);
}
const insideRange = (occ: TermOccurrence, ranges: TermOccurrence[]) =>
  ranges.some((range) => occ.start >= range.start && occ.end <= range.end);
export interface AdmissibleCluster {
  cluster: OfferCluster; tier: number; at: number;
  basis: "canonical" | "identity" | "identity-in-template";
}
/* Structural residue admission (fix-loop7 QA de6323e Slice A,
   sector-symmetric, all surfaces): a clause admits ONLY
   canonical pack terms + identity/template terms + a CLOSED
   function-word set + brand/town structured tokens (capitalised
   proper-name tokens, Malta town variants, numbers/price and
   provenance tokens). ANY other token — novel filler or
   nonsense, however declarative the clause ("We offer dental
   implants wibble in Mosta", "Zorblax wibble dental clinic",
   "lettings galore in Sliema", "galore now") — makes the whole
   clause residual: no primary, no options, no category label,
   no specific-service closing, no laundered canonical term.
   Identity inside a template phrase ("restaurant dining")
   admits only with independent canonical evidence outside the
   template in the same residue-clean clause (one80 brunch).
   Canonical inside a template ("fitness classes") admits only
   in a declarative clause or with independent canonical
   evidence. OLD PATHS DISABLED: declarative/locative/now
   structure admitted regardless of residue (galore+town/now
   laundered 6/6); identity admitted with <=2 non-filler
   residue tokens (novel identity fragments leaked 5/6 packs);
   a filler word list decided fragment shape. */
export const CLAUSE_FUNCTION_WORDS = new Set([
  // Articles, pronouns, determiners, conjunctions, prepositions.
  "the", "a", "an", "and", "or", "but", "nor", "so", "yet",
  "of", "for", "to", "in", "on", "at", "by", "with", "from",
  "near", "beside", "opposite", "behind", "within", "around",
  "across", "throughout", "through", "into", "onto", "over",
  "under", "between", "among", "per", "via", "as", "than",
  "then", "if", "when", "where", "while", "who", "whom",
  "whose", "which", "what", "all", "any", "each", "every",
  "other", "another", "same", "own", "both", "either",
  "neither", "such", "only", "also", "just", "very", "now",
  "today", "daily", "here", "there", "well", "back", "up",
  "out", "off", "down", "about", "after", "before", "until",
  "since", "during", "against", "without", "upon", "along",
  "we", "our", "us", "you", "your", "yours", "he", "she",
  "they", "them", "their", "theirs", "it", "its", "this",
  "that", "these", "those", "i", "my", "me", "his", "her",
  "hers", "him", "one", "ones",
  // Auxiliaries / copula / modals / negation.
  "is", "are", "was", "were", "be", "been", "being", "am",
  "has", "have", "had", "do", "does", "did", "done", "can",
  "could", "will", "would", "shall", "should", "may", "might",
  "must", "not", "no", "yes", "please", "thank", "thanks",
  // Declarative service verbs (structure, never filler).
  "offer", "offers", "offering", "serve", "serves", "serving",
  "provide", "provides", "providing", "welcome", "welcomes",
  "welcoming", "open", "opens", "opening", "include",
  "includes", "including", "feature", "features", "featuring",
  "specialise", "specialises", "specialize", "specializes",
  "located", "based", "find", "book", "booking", "enjoy",
  "discover", "visit", "come", "get", "take", "make", "made",
  "bring", "choose", "try", "join", "start", "call", "contact",
  "check", "see", "look", "explore", "available", "closed",
  "served", "offered", "provided", "included",
]);
export const CLAUSE_SCAFFOLD_WORDS = new Set([
  // Closed descriptive scaffolding: audience nouns, sector-
  // adjacent generic nouns and plain descriptive adjectives.
  // Quantifier filler (galore/aplenty/heaps/oodles/plenty/
  // loads/tons/abundance/endless/nonstop/etc) and claim
  // adjectives (best/leading/amazing) are deliberately absent.
  "patients", "patient", "guests", "guest", "clients",
  // Audience scaffold (fix-loop19 Slice A): diners is a
  // people-plural audience noun (never the venue
  // canonical diner), like patrons/foodies/shoppers/
  // tenants/buyers — specialty coffee for local diners
  // keeps its coffee concept/cluster/specific name.
  "diners", "patrons", "foodies", "shoppers", "tenants",
  "landlords", "buyers", "sellers", "homeowners",
  "renters", "investors", "students", "learners",
  "parents", "love", "loves", "loved", "enjoying", "stillness", "calm", "shade", "pergola",
  "conservatory", "overlooking", "supper", "sent",
  "taken", "ordered", "enjoyed",
  "client", "customers", "customer", "visitors", "visitor",
  "travellers", "travelers", "families", "family", "couples",
  "couple", "residents", "locals", "members", "member",
  "children", "kids", "adults", "women", "men", "referrals",
  "referral", "kitchen", "chef", "chefs", "menu", "menus",
  "starters", "mains", "desserts", "dessert", "wine", "list",
  "reservations", "reservation", "cookies", "cookie",
  "friendly", "local", "run", "owned", "independent", "fresh",
  "homemade", "traditional", "authentic", "seasonal", "modern",
  "cosy", "cozy", "relaxed", "professional", "experienced",
  "qualified", "dedicated", "trusted", "central", "spacious",
  "comfortable", "beautiful", "stunning", "popular", "new",
  // Price/offer scaffolding (volatile offer wording; the
  // price itself stays owner-confirm residual).
  "free", "complimentary", "gratis", "first", "second",
  "third", "extra", "additional", "special", "introductory",
  "promotional", "discounted", "discount", "sale", "deal",
  "limited", "exclusive", "price", "prices", "rate", "rates",
  "cost", "costs", "charge", "charges", "fee", "fees",
  "included", "inclusive", "deposit", "vat", "cover", "quid",
  "bucks", "tenner", "tenners", "fiver", "fivers", "percent",
  "cent", "save", "savings", "reduced", "cheaper", "half",
  "quarter", "buy", "week", "weekend", "month", "year",
  "tomorrow", "tonight", "morning", "afternoon", "evening",
  "monday", "tuesday", "tuesdays", "wednesday", "thursday",
  "friday", "saturday", "saturdays", "sunday", "sundays",
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november",
  "december", "starting", "starts", "start", "only",
  "consultation", "visit", "session", "sessions", "trial",
  "assessment", "quote", "checkup", "entry", "class",
  "treatment", "treatments", "night", "nights", "stay",
  "stays", "appointment", "appointments", "admission",
  "parking", "wifi", "cancellation", "delivery", "shuttle",
  "sunbed", "umbrella", "towel", "towels", "checkout",
  "pickup", "person", "head", "request", "application",
  "marked", "down", "ish", "per", "go", "hidden", "surprise",
  "cuts", "cut", "colour", "color", "viewings", "viewing",
  "rooms", "room", "tasting", "house", "salon", "salons",
  "hotel", "hotels", "cafe", "cafes", "restaurant",
  "restaurants", "clinic", "clinics", "gym", "gyms", "spa",
  "spas", "barber", "barbers", "dental", "aesthetic",
  "aesthetics", "fitness", "wellness", "beauty", "hair",
  "estate", "real", "stay", "experience", "experiences",
  "coaching", "studio", "centre", "center", "club", "lab",
  "haven", "lounge", "retreat", "care", "halved", "waived", "eat",
  "maltese", "rabbit",
  // Legit bot-idiom vocabulary (fix-loop8 A.3): cookies menu /
  // security cameras / protected harbour / puzzle menu / water
  // slide beside a real service is descriptive scaffolding, so
  // the corroborating service clause stays residue-empty. These
  // are closed legit-idiom tokens, never novel filler.
  "cameras", "camera", "harbour", "harbor", "views", "view",
  "water", "stone", "flavours", "flavors", "flavour", "flavor",
  "dishes", "dish", "olive", "oil", "juice", "flowers", "flower",
  "release", "powered", "reminders", "reminder", "emails",
  "email", "guard", "patrol", "desk", "team", "staff", "site",
  "onsite", "terrace", "garden", "beach", "seating", "area",
  "corner", "selection", "baked", "policy", "consent", "accept",
  "privacy", "comfort", "complete", "balcony", "queue", "wheelchair", "accessible", "access",
  // Hotel-context dining intervening class (fix-loop18
  // Slice A): veranda/lounge/seclusion/tranquillity/
  // cosiness/delivered forms are governed suite-dining
  // scaffolding, never fragment residue.
  "veranda", "seclusion", "tranquillity", "tranquility",
  "cosiness", "coziness", "delivered", "brought",
  "tranquil", "secluded", "patio", "deck",
  "use", "uses", "using", "settings", "hours", "hour",
  "press", "traffic", "automated", "browser", "flagged",
  "unusual", "restricted", "protected", "puzzle", "slide",
  "security", "manual", "exercise", "injury", "sports",
  "rehabilitation", "zero", "one", "two", "three", "four",
  "five", "six", "seven", "eight", "nine", "ten", "eleven",
  "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen", "twenty", "thirty",
  "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
  "hundred", "thousand", "sessions", "session",
  "specialist", "specialists", "initial", "set", "paid",
  "owner", "website", "direct", "included", "featured",
  "pp", "platter", "platters",
  "access", "eur",
  // Legit queue / protected-bike descriptive scaffolding
  // (fix-loop10 A.2): physical queue and cycle-parking copy
  // beside a declarative service clause is not a bot wall.
  "bike", "bikes", "bicycle", "bicycles", "cycle", "cycling",
  "storage", "rack", "racks", "lane", "compound", "counter",
  "outside", "short", "small", "quick", "skip", "join", "door",
  "reception", "lunch", "tables", "table",
  "monday", "tuesday", "wednesday", "thursday", "friday",
  "mon", "tue", "tues", "wed", "thu", "thur", "thurs", "fri",
  "sat", "sun",
  "saturday", "sunday", "mondays", "tuesdays", "wednesdays",
  "thursdays", "fridays", "saturdays", "sundays", "weekday",
  "weekdays", "weekend", "weekends",
  "ish",
  "biryani", "kebab", "kebabs", "naan", "chicken",
  // Legit relief phrases (fix-loop11 A): queue-free entry,
  // protected sea view, visitor reviews, walk-ins welcome are
  // descriptive copy beside a service clause, never bot junk
  // or nonsense residue. Closed legit-idiom tokens only.
  "sea", "ocean", "coastal", "reviews", "review", "rated",
  "ratings", "rating", "walk", "ins", "walkins", "welcome",
  "welcomes", "accepted", "queuefree",
  // Legit standby/testing + address-unit descriptive copy
  // (fix-loop12 A): "standby generator tested weekly" beside
  // a declarative service clause is equipment copy, never a
  // bot wall or nonsense clause; a unit designator
  // ("Penthouse, Unit 4, Triq …") is address structure,
  // never residue poisoning the declarative clause. Closed
  // legit-idiom tokens only — the standby imperative wall
  // shapes still classify strong before residue accounting.
  "standby", "generator", "generators", "tested", "testing",
  "weekly", "serviced", "inspected", "backup",
  "unit", "units", "flat", "flats", "block", "floor",
  "level", "door",
]);
const CLAUSE_COVERED = new Set([
  ...CLAUSE_SCAFFOLD_WORDS,
  ...LABEL_UNION, ...LABEL_CONNECTORS, ...CLAUSE_FUNCTION_WORDS,
  "malta", "gozo", "room", "rooms", "studio", "house", "centre",
  "center", "club", "lab", "haven", "point", "works", "hub",
  "lounge", "retreat", "care", "design", "co", "mt", "com",
  "www", "https", "http", "example", "eur", "euro", "euros",
  "website", "observed", "source", "channel", "owner", "date",
  "address", "branch", "branches", "triq", "street", "road",
  "avenue", "lane", "square", "place", "drive", "il", "tal",
  "ta", "san", "santa", "st", "saint",
]);
/** Declarative clause structure: a service verb, or a locative
 *  preposition governing a real locality ("dental implants in
 *  Mosta"). "now/today/available" alone and a bare locative
 *  before filler are NOT declarative structure — and with
 *  residue accounting neither can launder a fragment. */
const CLAUSE_STRONG_DECLARATIVE = new Set([
  "offer", "offers", "offering", "serve", "serves", "serving",
  "provide", "provides", "providing", "welcome", "welcomes",
  "welcoming", "open", "opens", "opening", "include",
  "includes", "including", "feature", "features", "featuring",
  "specialise", "specialises", "specialize", "specializes",
  "located", "based", "find", "book", "enjoy", "discover",
  "visit",
]);
const CLAUSE_LOCATIVE = new Set([
  "in", "at", "near", "from", "of", "beside", "opposite",
  "behind", "within", "around", "across", "throughout",
]);
function isDeclarativeClause(tokens: string[], clauseText: string): boolean {
  if (tokens.some((token) => CLAUSE_STRONG_DECLARATIVE.has(token)))
    return true;
  if (!tokens.some((token) => CLAUSE_LOCATIVE.has(token))) return false;
  const loc = parseLocation(clauseText);
  return Boolean(loc && loc !== "Malta");
}
/** Malta town variant token sequences (structured tokens). */
const TOWN_VARIANT_TOKENS: Array<{ canonical: string; tokens: string[] }> =
  Object.entries(MALTA_TOWNS).flatMap(([canonical, variants]) =>
    [canonical, ...variants].map((variant) => ({
      canonical, tokens: offerTokens(variant),
    }))).filter((entry) => entry.tokens.length)
    .sort((a, b) => b.tokens.length - a.tokens.length);
function townOccurrences(
  tokens: string[],
): Array<TermOccurrence & { canonical: string }> {
  const out: Array<TermOccurrence & { canonical: string }> = [];
  let i = 0;
  while (i < tokens.length) {
    const hit = TOWN_VARIANT_TOKENS.find((entry) =>
      entry.tokens.every((token, offset) =>
        tokens[i + offset] === token
        || tokens[i + offset] === labelToken(token)));
    if (hit) {
      out.push({ start: i, end: i + hit.tokens.length,
        canonical: hit.canonical });
      i += hit.tokens.length;
    } else i += 1;
  }
  return out;
}
/* Listing fragment (fix-loop19 Slice A, Zanzi class):
   a comma/slash list of short items — bare property
   type + town + feature noun + region ("Garage,
   Hamrun, Basement, Gozo") — is a listing scrape
   fragment, never a service suggestion, however clean
   each token is alone (garage canonical, Hamrun town,
   basement vocab, Gozo region). Bare Garages / Garage /
   Garages for sale and real service lists (residential
   sales, commercial sales) are untouched: a transaction
   or service item, or a multi-token canonical service
   item, breaks the fragment shape. */
export function isListingFragmentValue(
  value = "", pack = "",
): boolean {
  const items = value.split(/[,;/|]/).map((i) => i.trim())
    .filter(Boolean);
  if (items.length < 3) return false;
  const itemTokens = items.map((i) => offerTokens(i));
  if (itemTokens.some((t) => !t.length || t.length > 2))
    return false;
  const hasLocality = itemTokens.some((t) =>
    townOccurrences(t).length > 0
    || t.some((token) => ["malta", "gozo"].includes(token)));
  if (!hasLocality) return false;
  const bareProperty = new Set([
    "garage", "garages", "maisonette", "maisonettes",
    "penthouse", "penthouses", "apartment", "apartments",
    "villa", "villas", "house", "houses", "flat", "flats",
    "townhouse", "townhouses", "bungalow", "bungalows",
  ]);
  let hasBareProperty = false;
  let hasFeature = false;
  for (const [index, tokens] of itemTokens.entries()) {
    const item = items[index]!;
    if (/\b(?:for sale|to let|for rent|lettings?|sales|valuations?|management|rentals?)\b/i
      .test(item)) return false;
    const canonical = canonicalTermOccurrences(
      tokens, pack || undefined);
    if (canonical.some((occ) => occ.end - occ.start >= 2))
      return false;
    if (tokens.length === 1 && bareProperty.has(tokens[0]!))
      hasBareProperty = true;
    else if (!townOccurrences(tokens).length
      && !tokens.some((t) => ["malta", "gozo"].includes(t))
      && !canonical.length) hasFeature = true;
  }
  return hasBareProperty && hasFeature;
}
/** Structured-address locality segment only (fix-loop7 A.3,
 *  fix-loop8 A.4): "Triq il-Hamrun, Qormi" is in Qormi — a town
 *  token inside the street-name segment is never a locality or
 *  a conflict, in either segment order ("Qormi, Triq
 *  il-Hamrun" is still Qormi). A street-only address ("Triq
 *  il-Hamrun", "Hamrun Street") admits NO locality: the town
 *  residual asks instead of inventing Hamrun. Segment rule: a
 *  segment carrying a street marker is a street segment and
 *  contributes no locality; locality comes only from
 *  non-street segments. Comma-less: a town occurrence governed
 *  by a street marker (marker within 3 tokens before it, or a
 *  street suffix immediately after it) is a street name, never
 *  the locality — with no other town occurrence the address is
 *  street-only and admits nothing.
 *  OLD PATH DISABLED: last town-bearing segment won, so the
 *  reversed address admitted the street town, and a lone
 *  street-name town admitted as the locality 3/3. */
const STREET_MARKERS = new Set([
  "triq", "triqiet", "street", "road", "avenue", "lane", "square",
  "place", "drive", "vjal", "pjazza", "sqaq", "hill", "alley",
  "court", "crescent", "terrace", "walk", "row", "gardens",
  "close", "way", "path", "promenade", "esplanade", "wharf",
  "quay", "steps", "rampa", "trejqet",
  // Maltese street-type prefixes (fix-loop10 A.3): Misraħ
  // (square) is a street marker, never a town grant —
  // "Misrah Mosta" / "Misraħ il-Mosta" granted Mosta 71/71.
  // Xatt/Telgħa/Daħla/Trejqa/Passaġġ are the same class.
  "misrah", "xatt", "telgha", "dahla", "trejqa", "passagg",
]);
export function isStreetMarkerToken(token: string): boolean {
  return STREET_MARKERS.has(foldOfferToken(token));
}
/* Street-phrase grammar (fix-loop9 A.3): a PREFIX marker
   (Triq/Vjal/Pjazza/Sqaq/Trejqet/Rampa) introduces the street
   name that follows it, through any Maltese article form
   (il-/l-/is-/iz-/ir-/it-/id-/in-/ix-/ic-/tal-/ta-/tas-/
   hal-/haz-); a SUFFIX marker (Street/Road/Terrace/…) closes
   the street name that precedes it. The town a marker governs
   is a street name, never the locality, in either order and
   comma or no comma; every other town occurrence in the
   segment is a locality candidate. Terrace parity: Terrace
   is a suffix marker exactly like Street/Road everywhere
   (governance + address shape), so "Hamrun Terrace" is
   street-only and "12 Hamrun Terrace Qormi" is in Qormi.
   OLD PATH DISABLED: suffix list omitted Terrace/Court/
   Crescent/Walk/Row/Gardens/Close/Way/Path/Promenade/
   Esplanade/Wharf/Quay/Steps, article list omitted is-/iz-/
   ir-/hal-/haz- forms, and a street segment was skipped
   whole — street-only Terrace addresses resurrected the
   street town and comma-less reversed addresses admitted it. */
const STREET_PREFIX_MARKERS = new Set([
  "triq", "triqiet", "vjal", "pjazza", "sqaq", "trejqet", "rampa",
  "misrah", "xatt", "telgha", "dahla", "trejqa", "passagg",
]);
const STREET_SUFFIX_MARKERS = new Set(
  [...STREET_MARKERS].filter((m) => !STREET_PREFIX_MARKERS.has(m)));
const STREET_ARTICLES = new Set([
  "il", "l", "is", "iz", "ir", "it", "id", "in", "ix", "ic",
  "tal", "ta", "tas", "tat", "tan", "hal", "haz", "the",
]);
export function structuredAddressLocalities(
  address = "",
  opts: { structuredCaller?: boolean } = {},
): string[] {
  const segments = address.split(/[,;]/).map((s) => s.trim())
    .filter(Boolean);
  /* Article-form town (fix-loop10 A.3): "il-Mosta" /
     "tal-Mosta" / "l-Iklin" / "tas-Sliema" in free text is
     never a town grant. An article-form occurrence parses
     only with corroboration — a multi-segment address, a
     Malta/Gozo segment, a postcode, a street marker
     elsewhere in the address, or an explicit structured
     caller field. Bare/prose article forms residual.
     OLD PATH DISABLED: article variant matched as a plain
     locality everywhere, so free-text article forms granted
     the town tap. */
  const allTokens = offerTokens(address);
  const corroborated = Boolean(opts.structuredCaller)
    || /\b[A-Z]{3}\s?\d{4}\b/.test(address)
    || allTokens.some((token) => token === "malta"
      || token === "gozo" || STREET_MARKERS.has(token))
    || (segments.length > 1 && segments.some((segment) =>
      offerTokens(segment).some((token) => /^\d+$/.test(token))));
  const keptOf = (text: string): string[] => {
    const tokens = offerTokens(text);
    const occurrences = townOccurrences(tokens);
    const streetGoverned = (occ: TermOccurrence): boolean => {
      const before1 = tokens[occ.start - 1] ?? "";
      const before2 = tokens[occ.start - 2] ?? "";
      // Prefix marker directly or through an article form:
      // "Triq Hamrun" / "Triq il-Hamrun" / "Triq is-Swieqi" /
      // "Triq Hal Luqa" — this town is the street name. A
      // later town occurrence is not governed by it.
      if (STREET_PREFIX_MARKERS.has(before1)) return true;
      if (STREET_PREFIX_MARKERS.has(before2)
        && STREET_ARTICLES.has(before1)) return true;
      // Suffix marker before this town already closed the
      // previous town's street phrase ("Hamrun Terrace
      // Qormi": Qormi is the locality); with no previous
      // town ("Terrace Hamrun") it introduces this one.
      if (STREET_SUFFIX_MARKERS.has(before1))
        return !occurrences.some((o) => o.end === occ.start - 1);
      const after = tokens[occ.end];
      if (after === undefined || !STREET_MARKERS.has(after))
        return false;
      // Suffix marker after this town closes its street
      // phrase ("Hamrun Terrace", "Hamrun Terrace Qormi").
      if (STREET_SUFFIX_MARKERS.has(after)) return true;
      // Prefix marker after this town starts a street phrase
      // naming another town ("Qormi Triq il-Hamrun"): this
      // town is the locality. With no later town the phrase
      // is street-only ("Qormi Triq" names no locality).
      return !occurrences.some((o) => o.start > occ.end);
    };
    const articleForm = (occ: TermOccurrence): boolean => {
      if (STREET_ARTICLES.has(tokens[occ.start] ?? ""))
        return true;
      const before = tokens[occ.start - 1] ?? "";
      if (!STREET_ARTICLES.has(before)) return false;
      // English "in Valletta" / "the Mosta" spaced is prose
      // geography, not the Maltese article form — only the
      // hyphenated in-/the- shape is an article form. Other
      // articles (il/tal/l-…) are never English words.
      if ((before === "in" || before === "the")
        && !new RegExp(`\\b${before}-`, "i").test(text))
        return false;
      return true;
    };
    return [...new Set(occurrences
      .filter((occ) => !streetGoverned(occ)
        && (corroborated || !articleForm(occ)))
      .map((occ) => occ.canonical))];
  };
  const towns: string[] = [];
  for (const segment of segments)
    for (const town of keptOf(segment))
      if (!towns.includes(town)) towns.push(town);
  return towns;
}
/** Exact brand token sequence (fix-loop8 A.1): the ONLY brand
 *  exemption in residue accounting is the brand name's exact
 *  token sequence, case-insensitive, occurring contiguously.
 *  A partial brand token, a rearranged brand, or any other
 *  capitalised/alphanumeric token is residue — proper-name and
 *  digit exemptions are removed. */
export function brandTokenSequence(brandName = ""): string[] {
  return offerTokens(tokeniseIdentity(brandName));
}
export function coverBrandSequence(
  tokens: string[], brandName: string, covered: boolean[],
): boolean {
  const sequence = brandTokenSequence(brandName);
  if (!sequence.length) return false;
  let matched = false;
  for (let i = 0; i + sequence.length <= tokens.length; i += 1) {
    if (sequence.every((token, offset) => tokens[i + offset] === token)) {
      for (let k = 0; k < sequence.length; k += 1) covered[i + k] = true;
      matched = true;
    }
  }
  return matched;
}
export function hasBrandSequence(tokens: string[], brandName = ""): boolean {
  const covered = new Array<boolean>(tokens.length).fill(false);
  return coverBrandSequence(tokens, brandName, covered);
}
const NUMERIC_UNIT_TOKENS = new Set([
  "hour", "hours", "hr", "hrs", "min", "mins", "minute", "minutes",
  "day", "days", "week", "weeks", "month", "months", "year", "years",
  "night", "nights", "person", "persons", "people", "guest", "guests",
  "star", "stars", "bedroom", "bedrooms", "bed", "beds", "room",
  "rooms", "session", "sessions", "class", "classes", "am", "pm",
  "km", "metre", "metres", "meter", "meters", "mile", "miles",
  "eur", "euro", "euros", "quid", "pound", "pounds", "percent",
  "cent", "off", "discount", "pp",
]);
/** Structured numeric token (fix-loop8 A.1): a digit-bearing
 *  token is covered ONLY in a structured numeric shape —
 *  currency/percent-adjacent amount, count+unit, postcode,
 *  address number beside a street marker, year after
 *  since/from, time/duration/star/bedroom glued forms. A bare
 *  digit or alphanumeric nonsense token ("implants 123",
 *  "implants Wibble123", "implants X9") is residue.
 *  OLD PATH DISABLED: any token containing a digit was exempt,
 *  so alphanumeric nonsense leaked every surface 6/6 packs. */
export function isStructuredNumericToken(
  token: string, tokens: string[], index: number, clauseText = "",
): boolean {
  if (!/\d/.test(token)) return false;
  // Glued structured shapes.
  if (/^[a-z]{3}\d{4}$/.test(token)) return true; // postcode
  if (/^\d+(?:eur|euro|euros|quid|pounds?)$/.test(token)) return true;
  if (/^[€£$]\d+(?:[.,]\d+)?$/.test(token)) return true;
  if (/^\d+(?:[.,]\d+)?[€£$%]$/.test(token)) return true;
  if (/^(?:eur|euro)\d+$/.test(token)) return true;
  if (/^\d{1,2}(?:am|pm)$/.test(token)) return true;
  if (/^\d+(?:h|hr|hrs|min|mins)$/.test(token)) return true;
  if (/^\d+(?:[.,]\d+)?-?ish$/.test(token)) return true;
  if (/^\d+(?:star|bed|bedroom|bedrooms)$/.test(token)) return true;
  if (!/^\d+$/.test(token)) return false;
  const before = tokens[index - 1] ?? "";
  const after = tokens[index + 1] ?? "";
  if (NUMERIC_UNIT_TOKENS.has(after) || NUMERIC_UNIT_TOKENS.has(before))
    return true;
  // Address-unit number ("Unit 4", "Flat 2", "Penthouse 3").
  if (["unit", "flat", "apartment", "penthouse", "door",
    "block", "floor", "level"].includes(before))
    return true;
  if (after === "ish") return true;
  // Count-for-count price shape ("3 for 2 sessions").
  if ((after === "for" && /^\d+$/.test(tokens[index + 2] ?? ""))
    || (before === "for" && /^\d+$/.test(tokens[index - 2] ?? "")))
    return true;
  // Postcode tail: MST 1234.
  if (/^[a-z]{3}$/.test(before) && token.length === 4) return true;
  // Currency/percent adjacency in the raw clause (€77, 77€, 20%).
  const raw = clauseText.toLowerCase();
  if (new RegExp(`(?:€|£|\\$)\\s?${token}\\b|\\b${token}\\s?(?:€|£|\\$|%)(?!\\d)`).test(raw))
    return true;
  // Address number beside a street marker in the same clause.
  if (tokens.some((t) => STREET_MARKERS.has(t))
    && (index === 0 || STREET_MARKERS.has(before)
      || STREET_MARKERS.has(after)
      || tokens.slice(Math.max(0, index - 3), index)
        .some((t) => STREET_MARKERS.has(t))))
    return true;
  // Year after since/from/established/opened.
  if (/^(?:19|20)\d{2}$/.test(token)
    && ["since", "from", "established", "opened", "founded"]
      .includes(before))
    return true;
  // Slash amount parts (EUR 25/45).
  if (new RegExp(`\\b\\d+/${token}\\b|\\b${token}/\\d+\\b|(?:^|[\\s—-])/${token}\\b`).test(raw))
    return true;
  // Thousands amount parts (1,200).
  if (new RegExp(`\\b\\d{1,3},${token}\\b|\\b${token},\\d{3}\\b`).test(raw))
    return true;
  // Decimal amount parts (34.90).
  if (new RegExp(`\\b\\d+\\.${token}\\b|\\b${token}\\.\\d+\\b`).test(raw))
    return true;
  // Time shape in raw clause (9:30).
  if (new RegExp(`\\b${token}:\\d{2}\\b|\\b\\d{1,2}:${token}\\b`).test(raw))
    return true;
  return false;
}
/** Residue tokens of one clause for a pack: anything not
 *  covered by canonical/identity/template/town occurrences,
 *  the closed function/scaffold sets, label/structured
 *  tokens, a structured numeric shape, or the exact brand
 *  token sequence. Capitalised and alphanumeric nonsense is
 *  residue exactly like lowercase nonsense (fix-loop8 A.1).
 *  Non-empty residue = residual clause. */
/** Non-Latin script residue (fix-loop10 A.1): a letter token
 *  in a non-Latin script folds to "" and vanished from
 *  residue accounting, so "(中文)" / "(Ωμέγα)" beside a
 *  canonical term admitted as clean. Latin-script tokens
 *  (café, Ħamrun, San Ġwann) fold to covered vocabulary;
 *  every other script is residue unless it is the exact
 *  brand token. Zero-width/control characters are residue
 *  shape too. */
export function nonLatinResidueTokens(
  text = "", brandName = "",
): string[] {
  const brandRaw = new Set(
    (brandName.match(/[\p{L}0-9]+/gu) ?? [])
      .map((token) => token.toLowerCase()));
  const residue: string[] = [];
  if (/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/.test(text))
    residue.push("zero-width");
  for (const raw of text.match(/[\p{L}][\p{L}\p{M}]*/gu) ?? []) {
    if (brandRaw.has(raw.toLowerCase())) continue;
    // Latin + Latin Extended (Maltese ċġħż, accented vowels).
    if (/^[\u0041-\u005a\u0061-\u007a\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff]+$/u
      .test(raw)) continue;
    residue.push(raw.toLowerCase());
  }
  return residue;
}
export function clauseResidueTokens(
  pack: string, clauseText: string, brandName = "",
): string[] {
  const tokens = offerTokens(tokeniseIdentity(clauseText));
  // Conjunction fragment edge clause (fix-loop11 A): every
  // token is residue, so a fragment item beside a clean
  // item ("root canal and, root canal") residuals the
  // whole value instead of laundering the clean item.
  if (hasConjunctionFragmentEdge(clauseText))
    return [...tokens,
      ...nonLatinResidueTokens(clauseText, brandName)];
  if (isListingFragmentValue(clauseText, pack))
    return [...tokens,
      ...nonLatinResidueTokens(clauseText, brandName)];
  const covered = new Array<boolean>(tokens.length).fill(false);
  const cover = (occ: TermOccurrence) => {
    for (let i = occ.start; i < occ.end; i += 1) covered[i] = true;
  };
  const coverage = residueCoverage(pack);
  termOccurrences(tokens, coverage.terms).forEach(cover);
  // Suite-dining inversion span cover (loop19 A): the
  // whole meal..suite/room span is hotels-canonical
  // context, ambience/serving wording included.
  if (pack === "hotels-experiences" || pack === "hotels")
    for (const span of hotelContextDiningSpans(tokens))
      cover({ start: span.start, end: span.end + 1 });
  // Standalone dining span cover (loop20 A): whole
  // meal..space/venue span is hospitality context.
  if (pack === "hospitality" || pack === "restaurants")
    for (const span of standaloneDiningSpans(tokens))
      cover({ start: span.start, end: span.end + 1 });
  // Property-listing span cover (fix-loop21 Slice A).
  if (pack === "real-estate")
    for (const span of propertyListingSpans(tokens))
      cover({ start: span.start, end: span.end + 1 });
  // Declarative subject span cover (fix-loop22 A).
  for (const span of declarativeServiceSpans(tokens)) {
    const spanPack = span.sector === "salons-spas-fitness"
      ? (span.cluster === "fitness"
        ? "fitness-coaching" : "salons-spas")
      : ({ clinics: "clinics",
          hotels: "hotels-experiences",
          restaurants: "hospitality",
          "real-estate": "real-estate" } as
          Record<string, string>)[span.sector];
    if (spanPack === pack)
      cover({ start: span.start, end: span.end + 1 });
  }
  templateRanges(tokens).forEach(cover);
  townOccurrences(tokens).forEach(cover);
  coverBrandSequence(tokens, brandName, covered);
  const vocab = coverage.vocab;
  /* Address-span relief (fix-loop12 A): a unit designator
     ("penthouse unit 4 …") or a street-prefix marker
     ("triq il-kbira …") opens an address span — street-name
     proper nouns after it are address structure, never
     residue poisoning a declarative service clause in the
     same clause. Town admission is unchanged (free text
     never admits a town); only residue accounting relieves
     the span. OLD PATH DISABLED: street-name token was
     residue, so a penthouse-unit address dropped the
     declarative concepts beside it. */
  const addressSpanStart = tokens.findIndex((token, index) =>
    STREET_PREFIX_MARKERS.has(token)
    || (["unit", "flat", "apartment", "penthouse"]
      .includes(token)
      && /^\d+$/.test(tokens[index + 1] ?? "")));
  return [...tokens.filter((token, index) =>
    !(addressSpanStart >= 0 && index >= addressSpanStart)
    && !covered[index]
    && !CLAUSE_COVERED.has(token)
    && !CLAUSE_COVERED.has(labelToken(token))
    && !vocab.has(token) && !vocab.has(labelToken(token))
    && !isStructuredNumericToken(token, tokens, index, clauseText)),
  ...nonLatinResidueTokens(clauseText, brandName)];
}
/** Whole-value residue (fix-loop8 A.1): a service VALUE is
 *  evaluated over all its clauses/items — a nonsense clause
 *  anywhere in the value residuals the whole value, however
 *  clean the canonical-bearing clause beside it is. Page
 *  evidence stays clause-admitted; values do not. */
export function valueResidueTokens(
  pack: string, value: string, brandName = "",
): string[] {
  return value
    .split(/(?<=[.!?])\s+|(?<!\d),|,(?!\d)|[;\n|]+/)
    .flatMap((clause) => clauseResidueTokens(pack, clause, brandName));
}
/** Bracket/parenthetical residue (fix-loop9 A.1): content
 *  inside (), [], {} or <> — nested, mismatched or unmatched,
 *  glued or spaced, before/after/beside a canonical term — is
 *  residue exactly like unbracketed nonsense. The injection
 *  stripper salvaged the clean prefix before a [tag]/<tag>/
 *  glued-(tag) segment, laundering "dental implants [Wibble]"
 *  into admitted evidence; bracket content is therefore
 *  judged on the RAW value before any stripping, on every
 *  surface. Structured inner shapes stay covered: canonical/
 *  town/brand/function tokens, price, postcode, date/price
 *  provenance, phone/email/url, age restriction, est. year.
 *  An empty bracket pair is residue shape, not copy.
 *  OLD PATH DISABLED: bracketed nonsense was stripped as a
 *  role/code marker and the clean remainder admitted 6/6
 *  non-generic packs. */
export function bracketSegments(text = ""): string[] {
  const segments: string[] = [];
  const stack: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if ("([{<".includes(ch)) { stack.push(i); continue; }
    if (")]}>".includes(ch)) {
      if (!stack.length) {
        // Stray closing bracket: the word it closes is the
        // bracketed segment ("implants Wibble]").
        const before = /[\p{L}0-9]+(?=[^\p{L}0-9]*$)/u
          .exec(text.slice(0, i))?.[0];
        if (before) segments.push(before);
        continue;
      }
      const start = stack.pop()!;
      if (!stack.length) segments.push(text.slice(start + 1, i));
    }
  }
  // Unmatched opening bracket: the rest is bracketed content.
  if (stack.length) segments.push(text.slice(stack[0]! + 1));
  return segments;
}
/* Bracket content admission, default-deny (fix-loop10 A.1):
   ONLY exact canonical/town/brand/function tokens, an exact
   structured shape (valid calendar date, price provenance
   with a valid date, postcode, age, est. year, exact
   email/phone), or the deep price-provenance receipt with
   its exact URL tail is covered. Non-ASCII residue
   (non-Latin script, emoji/symbol, zero-width), an invalid
   calendar date in any date shape, and www/url residue
   outside the exact deep-provenance tail are never
   tappable/confirmed — the whole value residuals, domain
   and UI parity (one shared function).
   OLD PATH DISABLED: any www./https URL, any YYYY-MM-DD
   digit shape (2026-13-40), and any provenance-shaped text
   containing a date was structured-covered; non-Latin
   tokens folded away — 24 domain + 48 UI leaks. */
export function isValidCalendarDate(
  year: number, month: number, day: number,
): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12
    || day < 1) return false;
  const leap = year % 4 === 0
    && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31,
    30, 31, 30, 31][month - 1]!;
  return day <= days;
}
const MONTH_NUMBER: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5,
  june: 6, july: 7, august: 8, september: 9, october: 10,
  november: 11, december: 12, jan: 1, feb: 2, mar: 3,
  apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10,
  nov: 11, dec: 12,
};
export function hasInvalidDateShape(text = ""): boolean {
  for (const m of text.matchAll(
    /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g))
    if (!isValidCalendarDate(+m[1]!, +m[2]!, +m[3]!)) return true;
  for (const m of text.matchAll(
    /\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/g))
    if (!isValidCalendarDate(+m[3]!, +m[2]!, +m[1]!)) return true;
  const monthAlt = Object.keys(MONTH_NUMBER).join("|");
  for (const m of text.toLowerCase().matchAll(new RegExp(
    `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthAlt})\\s+(\\d{4})\\b`, "g")))
    if (!isValidCalendarDate(+m[3]!, MONTH_NUMBER[m[2]!]!, +m[1]!))
      return true;
  for (const m of text.toLowerCase().matchAll(new RegExp(
    `\\b(${monthAlt})\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "g")))
    if (!isValidCalendarDate(+m[3]!, MONTH_NUMBER[m[1]!]!, +m[2]!))
      return true;
  return false;
}
const PROVENANCE_CHANNEL =
  "(?:website|owner|google places|instagram|facebook|phone|email|walk[- ]in)";
const ISO_DATE = "(\\d{4})-(\\d{2})-(\\d{2})";
function structuredBracketInner(trimmed: string): boolean {
  if (/^[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}$/i.test(trimmed))
    return true;
  if (/^\+?[\d\s().-]{7,}$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, "").length;
    return digits >= 7 && digits <= 15;
  }
  const iso = new RegExp(`^${ISO_DATE}$`).exec(trimmed);
  if (iso) return isValidCalendarDate(+iso[1]!, +iso[2]!, +iso[3]!);
  if (/^(?:est\.?|since|from)\s+(?:19|20)\d{2}$/i.test(trimmed))
    return true;
  const age = /^(\d{1,3})\+$/.exec(trimmed);
  if (age) return +age[1]! <= 120;
  const range = /^(\d{1,4})\s*[-–]\s*(\d{1,4})$/.exec(trimmed);
  if (range) {
    const [a, b] = [+range[1]!, +range[2]!];
    return a < b && (b <= 120 || (a >= 1900 && b <= 2100));
  }
  if (/^[a-z]{3}\s?\d{4}$/i.test(trimmed)) return true;
  // Canonical price provenance: (channel · valid-date) only.
  const canonical = new RegExp(
    `^${PROVENANCE_CHANNEL}\\s*·\\s*${ISO_DATE}$`, "i").exec(trimmed);
  if (canonical)
    return isValidCalendarDate(
      +canonical[1]!, +canonical[2]!, +canonical[3]!);
  // Deep price provenance, exact shape; the URL tail is
  // admitted ONLY inside this receipt, never bare www/url.
  const deep = new RegExp(
    `^(?:source channel:\\s*${PROVENANCE_CHANNEL}|${PROVENANCE_CHANNEL})`
    + `\\s*;\\s*observed(?:\\s+date)?\\s*:?\\s*${ISO_DATE}`
    + "(?:\\s*;\\s*https://[a-z0-9-]+(?:\\.[a-z0-9-]+)+"
    + "(?:/[^\\s()]*)?)?$", "i").exec(trimmed);
  if (deep)
    return isValidCalendarDate(+deep[1]!, +deep[2]!, +deep[3]!);
  return false;
}
export function bracketResidueTokens(
  pack: string, text = "", brandName = "",
): string[] {
  const residue: string[] = [];
  for (const inner of bracketSegments(text)) {
    const trimmed = inner.trim();
    if (!trimmed) { residue.push("bracket"); continue; }
    if (hasInvalidDateShape(trimmed)) {
      residue.push("invalid-date"); continue;
    }
    if (structuredBracketInner(trimmed)) continue;
    // www/url residue outside exact deep provenance.
    if (/\bwww\b|https?:/i.test(trimmed)) {
      residue.push("www"); continue;
    }
    // Non-ASCII symbol/emoji residue (Latin letters and
    // currency/provenance separators stay covered below).
    if ([...trimmed].some((ch) => ch.codePointAt(0)! > 127
      && !/[\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff€£·—–’‘“”°]/u
        .test(ch))) {
      residue.push("non-ascii"); continue;
    }
    residue.push(...clauseResidueTokens(pack, trimmed, brandName));
  }
  return residue;
}
export function hasBracketResidue(
  pack: string, text = "", brandName = "",
): boolean {
  return bracketResidueTokens(pack, text, brandName).length > 0;
}
/** Residue-clean evidence clauses only (option evidence parity:
 *  a canonical term inside a residual clause evidences no
 *  secondary option beside an admitted primary). */
function admissibleEvidenceClauses(
  pack: string, evidence: string, brandName = "",
): string[] {
  return evidence
    .split(/(?<=[.!?])\s+|[;\n|]+/)
    .map((clause) => identityEvidenceText(clause)
      .replace(/https?:\/\/\S+/gi, " ")
      .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|mt|net|org|co|io)\b(?:\/\S*)?/gi, " ")
      .trim())
    .filter((clause) => clause
      && clauseResidueTokens(pack, clause, brandName).length === 0);
}
/** Identity-shaped clause allowance (fix-loop8 A.1): with no
 *  caller brand name, a name clause carrying exactly ONE
 *  distinctive token beside an identity term ("Pearl Dental
 *  Clinic", "Palazzo Hotel") is a brand name, not nonsense.
 *  Two or more distinctive tokens ("Zorblax Wibble Dental
 *  Clinic"), a town/price/verb in the clause, or a caller
 *  brand name that does not match exactly, residuals it. */
export function isIdentityShapedClause(
  pack: string, clauseText: string, brandName = "",
): boolean {
  const tokens = offerTokens(tokeniseIdentity(clauseText));
  if (!tokens.length || tokens.length > 12) return false;
  if (tokens.some((token) => CLAUSE_STRONG_DECLARATIVE.has(token)))
    return false;
  const residue = clauseResidueTokens(pack, clauseText, brandName);
  // Exactly one distinctive token, optionally preceded by a
  // single-letter apostrophe fragment ("D'Joker Barber").
  if (!(residue.length === 1
    || (residue.length === 2 && residue[0]!.length === 1)))
    return false;
  const firstResidueAt = tokens.indexOf(residue[0]!);
  if (townOccurrences(tokens).some((occ) => occ.start < firstResidueAt))
    return false;
  const clusters = OFFER_CLUSTERS[pack];
  if (!clusters) return false;
  // Name shape only: identity head ends the clause, the one
  // distinctive token sits before it, and no canonical
  // service term sits outside the identity head — "dental
  // implants Wibble" is a service fragment, never a name.
  const residueAt = tokens.indexOf(residue[residue.length - 1]!);
  return clusters.some((cluster) => {
    const terms = CLUSTER_EVIDENCE_TERMS[pack]?.[cluster.key];
    if (!terms) return false;
    // Identity/canonical head ends the clause ("Luigi
    // Pizzeria") or immediately follows the distinctive
    // token in situ ("… Brillace Café coffee brunch").
    const identityHeads = [
      ...termOccurrences(tokens, expandedTerms(terms.identity)),
      ...termOccurrences(tokens, expandedTerms(terms.canonical)),
    ].filter((occ) => residueAt < occ.start
      && (occ.end === tokens.length
        || occ.start === residueAt + 1));
    if (!identityHeads.length) return false;
    if (identityHeads.some((occ) => occ.start === residueAt + 1
      && occ.end !== tokens.length)) return true;
    // Canonical wording in the name tail between the
    // distinctive token and the identity head ("Pearl
    // Dental Clinic") is part of the name, not a service
    // fragment; canonical wording before the distinctive
    // token is a fragment.
    const canonicalOutside = termOccurrences(tokens,
      expandedTerms(terms.canonical))
      .some((occ) => occ.start <= residueAt);
    return !canonicalOutside;
  });
}
/** Every cluster the evidence actually evidences, ranked
 *  (canonical/identity tier > identity-in-template > weak
 *  canonical), earliest term within a tier. */
export function admissibleOfferClusters(
  pack: string, evidence = "", brandName = "",
): AdmissibleCluster[] {
  const clusters = OFFER_CLUSTERS[pack];
  if (!clusters || !evidence.trim()) return [];
  // Bracket/parenthetical residue anywhere in the evidence
  // value residuals the whole value (fix-loop9 A.1): no
  // cluster rides the clean clause beside it.
  if (hasBracketResidue(pack, evidence, brandName)) return [];
  // Clause boundaries are evidence-source boundaries (identity
  // field vs body sentence): sector-label stripping runs per
  // clause so body residue cannot nullify identity admission,
  // and a fragment clause cannot borrow another clause's
  // declarative structure. URLs/domains are identity routing,
  // never clause residue ("Pro Lets prolets.com.mt").
  const clauseTexts = evidence
    .split(/(?<=[.!?])\s+|[;\n|]+/)
    .map((clause) => identityEvidenceText(clause)
      .replace(/https?:\/\/\S+/gi, " ")
      .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|mt|net|org|co|io)\b(?:\/\S*)?/gi, " ")
      .trim())
    .filter(Boolean);
  const best = new Map<string, AdmissibleCluster>();
  const consider = (entry: AdmissibleCluster) => {
    const prior = best.get(entry.cluster.key);
    if (!prior || entry.tier > prior.tier
      || (entry.tier === prior.tier && entry.at < prior.at))
      best.set(entry.cluster.key, entry);
  };
  let offset = 0;
  for (const clauseText of clauseTexts) {
    const tokens = offerTokens(tokeniseIdentity(clauseText));
    if (!tokens.length) continue;
    const ranges = templateRanges(tokens);
    const declarative = isDeclarativeClause(tokens, clauseText);
    // Occurrences for every cluster in this clause first: clause
    // context (independent canonical / identity corroboration,
    // residue) is sector-symmetric and cluster-independent.
    // Maximal occurrences only: a sub-term inside a longer
    // canonical phrase ("implants" in "dental implants") must
    // not bypass the identity-overlap self-corroboration check.
    const maximal = (occurrences: TermOccurrence[]) =>
      occurrences.filter((occ) => !occurrences.some((other) =>
        other !== occ && other.start <= occ.start
        && other.end >= occ.end
        && (other.end - other.start) > (occ.end - occ.start)));
    const perCluster = clusters.map((cluster) => {
      const terms = CLUSTER_EVIDENCE_TERMS[pack]?.[cluster.key];
      return {
        cluster,
        canonical: terms
          ? maximal(termOccurrences(tokens,
            expandedTerms(terms.canonical))) : [],
        identity: terms
          ? maximal(termOccurrences(tokens,
            expandedTerms(terms.identity))) : [],
      };
    });
    const allCanonical = perCluster.flatMap((entry) => entry.canonical);
    const allIdentity = perCluster.flatMap((entry) => entry.identity);
    const independentCanonical = allCanonical.filter(
      (occ) => !insideRange(occ, ranges));
    const overlaps = (a: TermOccurrence, b: TermOccurrence) =>
      a.start < b.end && b.start < a.end;
    /* Structural residue: ANY novel token residuals the whole
       clause, declarative or not (fix-loop7 A.1; fix-loop8
       A.1 capitalised/alphanumeric included, exact brand
       sequence the only brand exemption). A pure-nonsense
       clause (every token residue) after a canonical-bearing
       clause residuals the whole evidence value: a separate
       nonsense clause never rides a clean clause into an
       option. A pure clause BEFORE any canonical clause is
       identity-name position and simply contributes nothing. */
    const residue = clauseResidueTokens(pack, clauseText, brandName);
    if (residue.length) {
      const identityShaped = !brandName
        && isIdentityShapedClause(pack, clauseText, brandName);
      if (!identityShaped) {
        if (best.size > 0 && !allCanonical.length
          && !allIdentity.length
          && !townOccurrences(tokens).length
          && tokens.every((token, index) =>
            residue.includes(token)
            || isStructuredNumericToken(token, tokens, index,
              clauseText)))
          return [];
        offset += tokens.length;
        continue;
      }
    }
    for (const { cluster, canonical, identity } of perCluster) {
      const strongTier = cluster.rank
        ? Math.max(...cluster.rank.map(([, tier]) => tier)) : 2;
      const weakCanonical = cluster.weak
        ? canonical.filter((occ) => cluster.weak!.test(
          tokens.slice(occ.start, occ.end).join(" "))) : [];
      const strongCanonical = canonical.filter(
        (occ) => !weakCanonical.includes(occ));
      const canonicalAdmitted = (occ: TermOccurrence): boolean =>
        insideRange(occ, ranges)
          ? declarative || independentCanonical.length > 0
          : true;
      const admittedStrong = strongCanonical.filter(canonicalAdmitted);
      if (admittedStrong.length) {
        consider({ cluster, tier: strongTier,
          at: offset + admittedStrong[0]!.start, basis: "canonical" });
        continue;
      }
      // Identity overlapping the canonical term it would
      // corroborate ("dental" in "dental implants galore")
      // never self-admits the fragment.
      const identityOutside = identity.filter(
        (occ) => !insideRange(occ, ranges));
      if (identityOutside.length) {
        consider({ cluster,
          tier: cluster.key === "clinic" ? 0 : strongTier,
          at: offset + identityOutside[0]!.start, basis: "identity" });
        continue;
      }
      const identityInTemplate = identity.filter(
        (occ) => insideRange(occ, ranges)
          && independentCanonical.some(
            (canon) => !overlaps(occ, canon)));
      if (identityInTemplate.length) {
        consider({ cluster, tier: 0,
          at: offset + identityInTemplate[0]!.start,
          basis: "identity-in-template" });
        continue;
      }
      const admittedWeak = weakCanonical.filter(canonicalAdmitted);
      if (admittedWeak.length) {
        consider({ cluster, tier: -1,
          at: offset + admittedWeak[0]!.start, basis: "canonical" });
      }
    }
    offset += tokens.length;
  }
  return [...best.values()].sort((a, b) => b.tier - a.tier || a.at - b.at);
}
/** Primary evidenced offer cluster for a pack, or undefined when
 *  evidence names none. Ranking: canonical/identity tier first
 *  (specific 2 > generic clinic 0 > weak canonical -1), earliest
 *  term within the tier; identity-in-template never beats a
 *  canonical cluster. Callers put identity first in evidence. */
export function primaryOfferCluster(
  pack: string, evidence = "", brandName = "",
): OfferCluster | undefined {
  return admissibleOfferClusters(pack, evidence, brandName)[0]?.cluster;
}
/** Fragment service phrase (fix-loop7 A.1): canonical/
 *  identity/template wording plus ANY residue token beyond
 *  canonical pack terms + closed function words + brand/town
 *  structured tokens — declarative or not, filler known or
 *  novel ("lettings galore in Sliema", "We offer dental
 *  implants wibble in Mosta", "specialty coffee zorptastic").
 *  Residual on every surface (specific-service closing,
 *  straight suggestion, junk gate, residual/askLater option):
 *  never a tap option, never laundered into its canonical
 *  term, never the raw residual option (real-estate).
 *  Whole-value residue (fix-loop8 A.1): residue is evaluated
 *  over ALL clauses/items of the value — a nonsense clause
 *  anywhere ("dental implants, Wibble", "dental implants.
 *  Zorblax123") residuals the whole value; a clean item beside
 *  a residual item never closes/suggests on its own.
 *  OLD PATH DISABLED: a list value was a fragment only when
 *  every canonical-bearing item was residual, so separate-
 *  clause nonsense leaked beside a clean item; and proper-
 *  name/digit tokens were exempt, so capitalised/alphanumeric
 *  nonsense leaked every surface 6/6 packs. */
export function isFragmentServicePhrase(
  value = "", pack = "", brandName = "",
): boolean {
  const stripped = value
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|mt|net|org|co|io)\b(?:\/\S*)?/gi, " ")
    .trim();
  if (!stripped) return false;
  if (isListingFragmentValue(value, pack)) return true;
  // Bracket residue judged on the ORIGINAL value: stripping
  // urls/domains first laundered "(see www.wibble.com)".
  if (hasBracketResidue(pack, value, brandName)) return true;
  // Conjunction fragment edge residuals the whole value
  // (fix-loop11 A), brand prefix or not.
  if (hasConjunctionFragmentEdge(stripped)
    || hasConjunctionFragmentEdge(
      stripBrandNamePrefix(stripped, brandName))) return true;
  const tokens = offerTokens(tokeniseIdentity(stripped));
  const canonical = canonicalTermOccurrences(tokens, pack || undefined);
  const identity = pack && CLUSTER_EVIDENCE_TERMS[pack]
    ? Object.values(CLUSTER_EVIDENCE_TERMS[pack]!)
      .flatMap((terms) => termOccurrences(tokens,
        expandedTerms(terms.identity)))
    : [];
  const bearing = canonical.length > 0 || identity.length > 0
    || templateRanges(tokens).length > 0;
  if (!bearing) return false;
  return valueResidueTokens(pack, stripped, brandName).length > 0;
}
/** Ordered offer tap options: evidenced primary first, then
 *  only other options the evidence also evidences (admissible
 *  cluster label, or a specific option sharing an exact
 *  canonical term with the evidence). Zero evidence => no
 *  template options at all. OLD PATH DISABLED (fix-loop5 A.1):
 *  every non-contradictory pack template followed the primary
 *  as a tap option with no evidence of its own. */
export function identityFirstOfferOptions(
  pack: string, evidence: string, packOptions: string[], brandName = "",
): string[] {
  const admissible = admissibleOfferClusters(pack, evidence, brandName);
  const primary = admissible[0]?.cluster;
  if (!primary) return [];
  const admissibleLabels = new Set(admissible
    .filter((entry) => entry.cluster === primary
      || (entry.cluster.key !== "clinic"
        && entry.basis !== "identity-in-template"))
    .map((entry) => entry.cluster.label.toLowerCase()));
  const evidenceTokens = offerTokens(tokeniseIdentity(
    admissibleEvidenceClauses(pack, evidence, brandName).join(" ")));
  const optionEvidenced = (option: string): boolean => {
    if (admissibleLabels.has(option.toLowerCase())) return true;
    const optionTokens = offerTokens(option);
    return canonicalTermOccurrences(evidenceTokens, pack).some(
      (occ) => canonicalTermOccurrences(optionTokens, pack)
        .some((optionOcc) => optionOcc.term === occ.term));
  };
  const rest = packOptions.filter((option) =>
    option.toLowerCase() !== primary.label.toLowerCase()
    && optionEvidenced(option));
  return [primary.label, ...rest];
}
/** True when `value` is a generic/fragment phrase, or names a
 *  cluster the evidenced primary contradicts / no evidence
 *  supports. Evidence excludes the suggestion itself. A long
 *  specific service list spanning clusters is extracted service
 *  evidence, not a cluster template. */
export function isUnevidencedClusterOffer(
  value = "", pack = "", evidence = "", service = false, brandName = "",
): boolean {
  const clusters = OFFER_CLUSTERS[pack];
  // Generic-absence judges service values only; a contact or
  // audience value is never unevidenced for lacking a canonical
  // service term (fix-loop5 A.1).
  if (!clusters) return service && isGenericServicePhrase(value, pack);
  if (value.trim().split(/\s+/).filter(Boolean).length > 7) return false;
  const exactLabel = clusters.some(
    (c) => value.trim().toLowerCase() === c.label.toLowerCase());
  if (service && !exactLabel && isGenericServicePhrase(value, pack)) return true;
  const valueCluster = clusters.find((c) => c.strong.test(value)
    || value.toLowerCase() === c.label.toLowerCase());
  if (!valueCluster) return false;
  const primary = primaryOfferCluster(pack, evidence, brandName);
  const valueClusters = clusters.filter((c) => c.strong.test(value));
  if (value.includes(",") && valueClusters.length >= 2
    && !(primary && valueClusters.some((c) => c.key === primary.key)))
    return false;
  /* Conjunction specific names (fix-loop10 A.6): "X and Y"
     where each side is a specific canonical service and the
     evidence admissibly evidences EVERY cluster the value
     spans is evidenced — parity with concepts/specific
     names, never junk for spanning clusters ("valuations
     and lettings" was specific+confirmed yet junk because
     primary ranked sales while the value cluster read
     lettings). A conjunction spanning a cluster the
     evidence does not evidence stays unevidenced. */
  if (!exactLabel && valueClusters.length >= 2
    && !isFragmentServicePhrase(value, pack, brandName)) {
    const evidenced = new Set(admissibleOfferClusters(
      pack, evidence, brandName).map((entry) => entry.cluster.key));
    if (valueClusters.every((c) => evidenced.has(c.key)))
      return false;
  }
  if (primary) return primary.key !== valueCluster.key;
  /* Specific canonical service with no evidenced primary is
     its own evidence (fix-loop13 A): "Kempinski spa days"
     specific-names in the hotels pack, so the Yes tap must
     not residual it as an unevidenced cluster template —
     only an exact cluster label needs independent cluster
     evidence, and a contradicting primary above still
     junks it (barber/nails, physio/dental). OLD PATH
     DISABLED: any strong-regex cluster word in a specific
     service value was unevidenced without a primary. Bare
     direct-cluster fragments ("Cafe brunch", "Lettings":
     single-token canonical only) stay unevidenced. */
  if (!exactLabel
    && canonicalTermOccurrences(
      offerTokens(stripBrandNamePrefix(value, brandName)), pack)
      .some((occ) => occ.end - occ.start >= 2)
    && !isFragmentServicePhrase(value, pack, brandName))
    return false;
  return true;
}
/** Category expertise mapping, WHOLE category not first word
 *  (gaps3): "Nails, barbering and grooming" + a barber brand is
 *  "Barbering and grooming", never "Nails". Only clusters the
 *  category/identity actually evidences (canonical/identity
 *  admission) can map; a generic/template category maps to
 *  nothing. Specific services keep their own name. */
export function categoryExpertiseLabel(
  category = "", identity = "", brandName = "",
): string | undefined {
  const whole = category.trim();
  if (!whole) return undefined;
  for (const [pack, clusters] of Object.entries(OFFER_CLUSTERS)) {
    // Whole-category residue (fix-loop8 A.1): a nonsense clause
    // anywhere in the category value maps to nothing for this
    // pack; only an identity-shaped name clause (one
    // distinctive token, no caller brand) is exempt.
    if (valueResidueTokens(pack, whole, brandName).length
      && !(!brandName && isIdentityShapedClause(pack, whole, brandName)))
      continue;
    const present = admissibleOfferClusters(pack, whole, brandName)
      .map((entry) => entry.cluster);
    const exact = clusters.find((c) => whole.toLowerCase() === c.label.toLowerCase());
    if (exact && !present.some((c) => c.key === exact.key)
      && admissibleOfferClusters(pack, identity, brandName)
        .some((entry) => entry.cluster.key === exact.key))
      present.push(exact);
    if (!present.length) continue;
    if (present.length < 2 && !exact) continue;
    const primary = primaryOfferCluster(pack, identity, brandName);
    if (primary && present.some((c) => c.key === primary.key)) return primary.label;
    if (primary && stripSectorLabels(identity).trim()
      && admissibleOfferClusters(pack, identity, brandName).length) continue;
    if (pack === "real-estate" && present.length > 1)
      return "Property sales and lettings";
    if (present.length > 1 || whole.includes(",")) {
      const ranked = admissibleOfferClusters(pack, whole, brandName);
      return ranked[0]?.cluster.label ?? present[0]!.label;
    }
    return present[0]!.label;
  }
  return undefined;
}

/** Offer suggestion generation gate (fix-loop5 A.1): ONLY exact
 *  evidenced canonical service terms for the pack are
 *  suggested, in evidenced order. Generic/label/template/junk
 *  wording with no canonical term is blocked — never raw card
 *  text, never a template label laundered from a fragment. */
export function straightOfferSuggestion(value: string | undefined, pack: string, identity = ""): string | undefined {
  if (!value) return undefined;
  if (isListingFragmentValue(value, pack)) return undefined;
  // Whole-value bracket residue (fix-loop9 A.1): a bracketed
  // nonsense item beside a clean list item residuals the
  // whole value, never launders the clean item alone.
  if (hasBracketResidue(pack, value, identity)) return undefined;
  const brandStripped = stripBrandNamePrefix(value, identity);
  const stripped = stripSectorLabels(brandStripped);
  if (!stripped || isGenericServicePhrase(stripped, pack)) return undefined;
  // Fragment+filler never launders into its canonical term.
  // A multi-item extracted list is gated per item below
  // (clean items only); a pure-nonsense item/clause anywhere
  // residuals the whole value (fix-loop8 A.1).
  const items = stripped.split(/[,;]|(?<=[.!?])\s+/).map((i) => i.trim())
    .filter(Boolean);
  const pureNonsenseItem = items.some((item) => {
    const itemTokens = offerTokens(tokeniseIdentity(item));
    return itemTokens.length > 0
      && clauseResidueTokens(pack, item, identity).length
        === itemTokens.length;
  });
  if ((items.length <= 1 || pureNonsenseItem)
    && isFragmentServicePhrase(value, pack, identity))
    return undefined;
  const expertise = categoryExpertiseLabel(stripped, identity, identity);
  if (expertise && stripped.includes(",") && pack !== "real-estate")
    return expertise;
  // Canonical hits only from residue-clean items: a residual
  // item beside a clean one never launders its term in.
  const cleanItems = stripped.split(/[,;]/).map((item) => item.trim())
    .filter((item) => item
      && (clauseResidueTokens(pack, item, identity).length === 0
        || (!identity
          && isIdentityShapedClause(pack, item, identity))));
  const tokens = offerTokens(cleanItems.join(", "));
  const hits = canonicalTermOccurrences(tokens, pack)
    .sort((a, b) => a.start - b.start
      || (b.end - b.start) - (a.end - a.start))
    .filter((hit, index, all) => !all.some((other, otherIndex) =>
      otherIndex < index && other.start <= hit.start
      && other.end >= hit.end));
  if (!hits.length) return undefined;
  return hits.slice(0, 4)
    .map((hit) => hit.term.replace(/\b\w/g, (c) => c.toUpperCase())
      .replace(/\bAnd\b/g, "and")).join(", ");
}

/** Location suggestion (fix-loop5 A.2): extracted free text
 *  NEVER admits a town. Only a structured town field value
 *  ("Sliema, Malta") or a structured address shape (street /
 *  postcode + locality) suggests a town; a locality mentioned
 *  in prose, glued to a canonical service or an instruction,
 *  is residual — owner/Places/structured address decides.
 *  OLD PATH DISABLED: a single known locality anywhere in the
 *  text became the Suggested town. */
export function straightLocationSuggestion(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/\(\s*[\d.,\s-]+\)/g, " ")
    .replace(/\b(address|our mission|westin dragonara resort)\b:?/gi, " ")
    .replace(/\s+/g, " ").trim();
  const tokens = offerTokens(cleaned);
  // Address shape uses the same street-marker grammar as
  // locality governance (fix-loop9 A.3, Terrace parity): a
  // street-only Terrace address suggests no town, and a
  // Terrace address with a locality segment suggests it
  // however many tokens precede it.
  const addressShape = tokens.some((token) => STREET_MARKERS.has(token))
    || /\b[A-Z]{3}\s?\d{4}\b/.test(value);
  /* Locality segment only (A.3/A.4): a street-name town token
     ("Triq il-Hamrun, Qormi", reversed "Qormi, Triq
     il-Hamrun") is never the locality, and a street-only
     address ("Triq il-Hamrun", "Hamrun Street") suggests NO
     town — the parseLocation fallback must not resurrect the
     street town. OLD PATH DISABLED: structured-empty fell
     back to any locality mention in the address text. */
  const structured = structuredAddressLocalities(cleaned);
  const loc = structured.length === 1 ? structured[0]
    : structured.length > 1 || addressShape ? undefined
    : parseLocation(cleaned.replace(/\b[A-Z]{3}\s?\d{4}\b/g, " "));
  if (!loc || loc === "Malta") return undefined;
  // Structured town field value: locality (+ Malta/Gozo) only,
  // multiword towns included ("St Paul's Bay, Malta").
  const townOcc = townOccurrences(tokens);
  if (structured.length === 1 && townOcc.length === 1
    && tokens.every((token, index) =>
      (index >= townOcc[0]!.start && index < townOcc[0]!.end)
      || token === "malta" || token === "gozo"))
    return !loc.includes(",") ? `${loc}, Malta` : loc;
  if (tokens.length <= 4) return !loc.includes(",") ? `${loc}, Malta` : loc;
  // Structured address shape with a locality.
  if (addressShape) return !loc.includes(",") ? `${loc}, Malta` : loc;
  return undefined;
}

export const OWNER_TAP_DEFAULTS: Record<string, { audience: string; tone: string }> = {
  clinics: { audience: "Local patients", tone: "Warm and clear, clinical expertise-led" },
  "hotels-experiences": { audience: "Couples and leisure travellers", tone: "Warm, welcoming, hospitality-led" },
  hospitality: { audience: "Local diners", tone: "Warm, appetite-led" },
  "real-estate": { audience: "Buyers and sellers", tone: "Trusted, local, property-led" },
  "salons-spas": { audience: "Local clients", tone: "Warm, polished, style-led" },
  "fitness-coaching": { audience: "Local clients", tone: "Friendly, fresh and confident" },
  generic: { audience: "People nearby", tone: "Clear, friendly and helpful" },
};

/** Sector-locked media pool: alt must positively match sector AND pass
 *  forbidden lock. Empty/unknown alt is rejected for demo sectors —
 *  no dental default across sectors. */
const MEDIA_POSITIVE: Record<string, RegExp> = {
  clinics: /dental|dentist|clinic|aesthetic|facial|medical|patient/i,
  "hotels-experiences": /hotel|resort|pool|room|suite|breakfast terrace|sea view/i,
  hospitality: /restaurant|cafe|café|food|dish|chef|coffee|table/i,
  "real-estate": /apartment|house|home|interior|living room|property/i,
  "salons-spas": /hair|salon|spas?|massages?|beauty|barber|nails/i,
  "fitness-coaching": /gym|fitness|training|yoga|pilates|workout/i,
};
export function straightMediaAllowed(pack: string, altText: string): boolean {
  const positive = MEDIA_POSITIVE[pack];
  if (!positive) return sectorMediaAllowed(pack, altText);
  return positive.test(altText) && sectorMediaAllowed(pack, altText);
}
