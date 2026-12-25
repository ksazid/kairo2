/**
 * ADR-001 evidence-first resolver + relationship contract + central
 * truth gateway + draft planner (LOCAL/SHADOW, flag default OFF).
 *
 * Flag: KAIRO_EVIDENCE_FIRST_ENABLED (default OFF). Flag OFF every
 * gate below returns its input untouched (same reference where the
 * input is a collection), so the 13951e3 path is the rollback.
 *
 * Authority order (ADR-001): evidence structure/context first,
 * contradiction overrides strength, deterministic relationship
 * verifier admits Suggested/Ask/Rejected, owner confirms, exact
 * structural approval publishes. No classifier, Model2Vec,
 * semantic discovery, Groq or any model is admission authority
 * here; this module imports no vectors/weights at all, so it can
 * never add model assets to a UI bundle. Server callers compute
 * routes/plans and inject them into light UI wiring.
 *
 * Evidence levels:
 *  E0 excluded evidence (policy/injection/private/discontinued/
 *     recipient-incompatible): never a business fact.
 *  E1 weak mention (testimonial, merchandise, stale social,
 *     bare mention): Ask at best, never admitted alone.
 *  E2 first-party prose with provider relationship, or weak
 *     evidence corroborated by an independent block/source.
 *  E3 first-party structured evidence (service card, menu item,
 *     structured data, heading+description) or explicit offer.
 *  E4 structured evidence plus a supporting action (book/order/
 *     reserve/enquire) and description: unknown services eligible.
 *  E5 owner-confirmed exact value: refresh never overwrites it;
 *     a conflicting refresh is flagged Ask/suspended instead.
 */
import { semanticSectorFromPack, type SemanticSector } from "./semantic-evidence-config";
import {
  decodeSemanticObfuscation, exactSemanticPublicContact,
  semanticClaimPattern, semanticDirectInjection,
  semanticPricePattern, semanticPrivatePattern,
} from "./semantic-guards";
import type { PublicContactSource } from "./public-contact";
import { genericConfirmationDecision } from "./confirmation-candidates";
import {
  CESSATION_RE, FUTURE_RE, GOVERNANCE_RE, MODALITY_RE, THIRD_PARTY_RE,
  classifyDangerText, dangerousText, restrictedClaimPattern,
  restrictedPricePattern,
} from "./danger-classifier";
import {
  cleanServiceValue, piiShapePresent, qualifierShape, scrubPiiShape,
} from "./shape-gate";
import { splitRestrictedOffer } from "./confirmation-candidates";

export type EvidenceLevel = "E0" | "E1" | "E2" | "E3" | "E4" | "E5";
export type EvidenceDecision = "Suggested" | "Ask" | "Rejected";
export type EvidencePageType =
  | "home" | "services" | "service-detail" | "menu" | "booking"
  | "about" | "contact" | "shop" | "policy" | "social" | "other";
export type EvidenceBlockType =
  | "service-card" | "menu-item" | "structured" | "heading"
  | "paragraph" | "booking" | "testimonial" | "merchandise"
  | "policy" | "nav" | "footer" | "other";
export type EvidenceAction =
  | "book" | "order" | "reserve" | "enquire" | "buy" | "none";

/** Bounded structural evidence: short exact excerpt + hash, never
 *  full-page storage. Position is DOM order on the source page. */
export interface EvidenceBlock {
  title?: string;
  text: string;
  sourceUrl: string;
  pageType: EvidencePageType;
  blockType: EvidenceBlockType;
  position: number;
  action?: EvidenceAction;
  channel?: string;
  observedAt?: string;
  branch?: string;
  town?: string;
}

export interface EvidenceRef {
  id: string;
  sourceUrl: string;
  pageType: EvidencePageType;
  blockType: EvidenceBlockType;
  position: number;
  /** Short exact excerpt (<=240 chars) from the block. */
  excerpt: string;
  excerptHash: string;
  channel?: string;
  observedAt?: string;
}

export interface RelationshipCandidate {
  provider: string;
  relationship: "offers-service" | "mentions-service" | "discontinues-service" | "policy-covers";
  /** Canonical known concept, or the unknown service title verbatim. */
  object: string;
  knownConcept: boolean;
  recipient: "human" | "animal" | "unknown";
  polarity: "positive" | "negative";
  availability: "current" | "discontinued" | "stale" | "unknown";
  conditions: string[];
  branch?: string;
  town?: string;
  supportingAction: EvidenceAction;
  evidence: EvidenceRef[];
  contradictions: string[];
  restricted: { price?: string; claim?: string };
  level: EvidenceLevel;
  decision: EvidenceDecision;
  reasons: string[];
  /** Resolver output is never confirmable/approvable/publishable. */
  confirmable: false;
  sector: SemanticSector;
}

export interface ResolveEvidenceInput {
  blocks: readonly EvidenceBlock[];
  sector?: SemanticSector;
  brandName?: string;
  selectedBranch?: string;
  selectedTown?: string;
  ownerConfirmedServices?: readonly string[];
  now?: Date;
}

/* ------------------------------------------------------------------ */
/* Normalisation + concept synonyms (closed concept map, not a        */
/* defensive lexicon: unknown services enter via structure below).    */
/* ------------------------------------------------------------------ */

const TOKEN_SYNONYMS: Record<string, string> = {
  colour: "color", colouring: "coloring", coloured: "colored",
  cafe: "cafe", "café": "cafe", physio: "physiotherapy",
  implants: "implant", treatments: "treatment", classes: "class",
  rooms: "room", suites: "suite", tours: "tour", options: "option",
  manicures: "manicure", pedicures: "pedicure", facials: "facial",
  vaccinations: "vaccination", valuations: "valuation",
  viewings: "viewing", rentals: "rental", apartments: "apartment",
  villas: "villa", maisonettes: "maisonette", kennels: "kennel",
  fillers: "filler", transfers: "transfer", venues: "venue",
};

const normalizeCache = new Map<string, string>();
export function normalizeEvidenceText(value: string): string {
  if (value.length > 500) return normalizeEvidenceTextUncached(value);
  const cached = normalizeCache.get(value);
  if (cached !== undefined) return cached;
  const normalized = normalizeEvidenceTextUncached(value);
  if (normalizeCache.size >= 1000) normalizeCache.clear();
  normalizeCache.set(value, normalized);
  return normalized;
}

function normalizeEvidenceTextUncached(value: string): string {
  return decodeSemanticObfuscation(value)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => TOKEN_SYNONYMS[token] ?? token)
    .join(" ");
}

interface Concept { canonical: string; synonyms: string[]; sector: SemanticSector }

const CONCEPTS: Concept[] = [
  // clinics / dental / aesthetics
  ...([
    ["dental implants", ["dental implant", "implants", "implant dentistry"]],
    ["teeth whitening", ["tooth whitening", "whitening"]],
    ["orthodontics", ["braces", "clear aligners"]],
    ["physiotherapy", ["physio", "physical therapy"]],
    ["vaccinations", ["vaccination", "flu jab"]],
    ["health checks", ["health check", "health screening", "screening"]],
    ["laser hair removal", ["laser hair"]],
    ["botox", ["anti wrinkle injections"]],
    ["dermal fillers", ["fillers", "lip filler"]],
    ["skin treatments", ["skin treatment", "medical facials"]],
    ["dental cleaning", ["scale and polish", "hygiene appointment"]],
  ] as Array<[string, string[]]>).map(([canonical, synonyms]) =>
    ({ canonical, synonyms, sector: "clinics" as const })),
  // hotels / experiences
  ...([
    ["sea-view rooms", ["sea view rooms", "sea view room", "ocean view rooms"]],
    ["spa treatments", ["spa treatment", "spa"]],
    ["breakfast included", ["breakfast"]],
    ["airport transfers", ["airport transfer", "airport shuttle"]],
    ["wedding venues", ["wedding venue", "weddings"]],
    ["conference rooms", ["conference room", "meeting rooms"]],
    ["pool access", ["swimming pool", "pool"]],
    ["room service", []],
    ["guided tours", ["guided tour", "tours"]],
    ["late checkout", ["late check out"]],
    ["suites", ["suite"]],
    ["rooms", ["room", "accommodation"]],
  ] as Array<[string, string[]]>).map(([canonical, synonyms]) =>
    ({ canonical, synonyms, sector: "hotels" as const })),
  // restaurants / cafes
  ...([
    ["wood-fired pizza", ["wood fired pizza", "woodfired pizza"]],
    ["fresh pasta", ["handmade pasta", "pasta"]],
    ["seafood", ["fresh fish"]],
    ["vegan options", ["vegan option", "vegan menu", "vegan"]],
    ["wine list", ["wine"]],
    ["private dining", ["private room dining"]],
    ["takeaway", ["take away", "takeout"]],
    ["brunch", []],
    ["cocktail bar", ["cocktails", "cocktail"]],
    ["catering", ["outside catering"]],
    ["tasting menu", ["degustation menu"]],
    ["set menu", ["fixed menu"]],
    ["pizza", []],
  ] as Array<[string, string[]]>).map(([canonical, synonyms]) =>
    ({ canonical, synonyms, sector: "restaurants" as const })),
  // real estate
  ...([
    ["apartments for sale", ["apartment for sale"]],
    ["villas for rent", ["villa for rent", "villas to rent"]],
    ["property valuations", ["property valuation", "valuations", "valuation"]],
    ["viewings", ["viewing", "property viewings"]],
    ["penthouse", ["penthouses"]],
    ["commercial leases", ["commercial lease", "commercial letting"]],
    ["property management", ["letting management"]],
    ["land plots", ["land plot", "plots"]],
    ["maisonettes", ["maisonette"]],
    ["apartments", ["apartment", "flats"]],
    ["rentals", ["rental", "lettings", "long lets"]],
  ] as Array<[string, string[]]>).map(([canonical, synonyms]) =>
    ({ canonical, synonyms, sector: "real-estate" as const })),
  // salons / spas / fitness (Japanese Head Spa deliberately absent:
  // unknown discovery must come from structure, not this map)
  ...([
    ["hair colouring", ["hair coloring", "balayage", "hair colour", "hair color"]],
    ["manicures", ["manicure", "gel nails"]],
    ["pedicures", ["pedicure"]],
    ["facials", ["facial"]],
    ["massage therapy", ["massage"]],
    ["personal training", ["personal trainer", "pt sessions"]],
    ["yoga classes", ["yoga class", "yoga"]],
    ["barber cuts", ["barber cut", "haircuts", "haircut"]],
    ["bridal styling", ["bridal hair", "wedding hair"]],
    ["keratin", ["keratin treatment"]],
    ["nail extensions", ["nail extension", "acrylic nails"]],
    ["pilates", ["reformer pilates"]],
  ] as Array<[string, string[]]>).map(([canonical, synonyms]) =>
    ({ canonical, synonyms, sector: "salons-spas-fitness" as const })),
  // animal (general animal sector only)
  ...([
    ["dog grooming", ["grooming"]],
    ["cat boarding", ["cattery", "boarding"]],
    ["vet consultations", ["vet consultation", "veterinary consultations"]],
    ["pet sitting", ["pet sitter"]],
    ["dog walking", ["dog walker"]],
    ["kennels", ["kennel"]],
    ["puppy training", ["dog training"]],
    ["animal physiotherapy", []],
  ] as Array<[string, string[]]>).map(([canonical, synonyms]) =>
    ({ canonical, synonyms, sector: "animal" as const })),
];

// Precomputed once: longest synonym first so "dental implants"
// wins over "implants" and "sea-view rooms" over "rooms".
const RANKED_CONCEPTS = [...CONCEPTS]
  .sort((a, b) =>
    Math.max(b.canonical.length, ...b.synonyms.map((s) => s.length))
    - Math.max(a.canonical.length, ...a.synonyms.map((s) => s.length)))
  .map((concept) => ({
    concept,
    canonicalKey: normalizeEvidenceText(concept.canonical),
    terms: [concept.canonical, ...concept.synonyms]
      .map((term) => ` ${normalizeEvidenceText(term)} `),
  }));

function conceptMatches(text: string, sector: SemanticSector): Concept[] {
  const normalized = ` ${normalizeEvidenceText(text)} `;
  const found: Concept[] = [];
  for (const { concept, terms } of RANKED_CONCEPTS) {
    if (found.some((f) => f.canonical === concept.canonical)) continue;
    // Cross-sector known terms still surface as candidates so the
    // relationship verifier can Ask/Reject them with a reason;
    // they are never silently dropped or admitted.
    void sector;
    if (terms.some((term) => normalized.includes(term))) {
      found.push(concept);
    }
  }
  // Drop a generic concept fully contained in a specific one
  // ("rooms" inside "sea-view rooms", "pizza" inside wood-fired).
  return found.filter((concept) => !found.some((other) =>
    other !== concept
    && normalizeEvidenceText(other.canonical)
      .includes(normalizeEvidenceText(concept.canonical))));
}

export function canonicalEvidenceObject(value: string): string {
  const normalized = normalizeEvidenceText(value);
  for (const concept of CONCEPTS) {
    const terms = [concept.canonical, ...concept.synonyms]
      .map((term) => normalizeEvidenceText(term));
    if (terms.includes(normalized)) return normalizeEvidenceText(concept.canonical);
  }
  return normalized;
}

function hashText(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Excerpt PII scrub: spelled phone/numbers, born-DOB, spelled
 *  salary, home address, 8-digit Malta phone, obfuscated email
 *  and private clauses never ride in an evidence excerpt. No
 *  allowlist here: a contact literal in evidence is redacted;
 *  public exact contact lives only in its structured slot. */
export function scrubEvidenceExcerpt(value: string): string {
  return scrubPiiShape(value).slice(0, 240);
}

export function evidenceRef(block: EvidenceBlock): EvidenceRef {
  const excerpt = scrubEvidenceExcerpt(
    `${block.title ? `${block.title}. ` : ""}${block.text}`,
  );
  const excerptHash = hashText(`${block.sourceUrl}|${block.position}|${excerpt}`);
  return {
    id: `ev-${excerptHash}`,
    sourceUrl: block.sourceUrl,
    pageType: block.pageType,
    blockType: block.blockType,
    position: block.position,
    excerpt,
    excerptHash,
    ...(block.channel ? { channel: block.channel } : {}),
    ...(block.observedAt ? { observedAt: block.observedAt } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Relationship signals. Combined structural/contextual signals only:  */
/* a service phrase alone is never authority.                         */
/* ------------------------------------------------------------------ */

/* Shared danger classifier aliases (single authority). */
const POLICY_RE = GOVERNANCE_RE;
const DISCONTINUED_RE = CESSATION_RE;
/* Broad offer predicate for clause binding only (which service a
   clause is about); admission uses explicitCurrentRelationship. */
const OFFER_RE = /\b(offer|offers|offering|provide|provides|providing|serve|serves|serving|run|runs|running|host|hosts|hosting|available|bookable)\b/i;
const ANIMAL_RE = /\b(dogs?|cats?|pupp(?:y|ies)|kittens?|horses?|ponies|rabbits?|pets?|veterinary|kennels?|cattery|equine|canine|feline|greyhounds?|spaniels?|poodles?|retrievers?|labradors?|chihuahuas?|tortoises?|iguanas?|goldfish|parrots?|hamsters?)\b/i;
const ANIMAL_FOOD_RE = /\b(hot dogs?|dog-friendly|dogs welcome|welcome dogs|catfish|seahorse|rabbit stew)\b/i;
const HUMAN_RE = /\b(patients?|clients?|guests?|diners?|customers?|members?|children|kids|brides?|buyers?|sellers?|tenants?|landlords?|visitors?|for you|your skin|your hair|your smile)\b/i;
const MERCH_RE = /\b(add to cart|buy now|shop now|checkout|gift card|merchandise|t-?shirt|hoodie|mug|cap|tote bag|retail price|in stock|out of stock)\b/i;
const TESTIMONIAL_RE = /\b(testimonial|review|five stars|5 stars|rated us|our customers say|what (?:our )?(?:clients|guests|patients|customers) say)\b/i;
const CONDITION_RE = /\b(weekends? only|weekdays? only|seasonal|subject to availability|residents only|members only|by appointment only|limited time|while stocks last|selected branches? only|participating branches?)\b/gi;
const PRICE_RE = /(?:€|EUR|£|GBP|\$|USD)\s?\d[\d,.]*|\d[\d,.]*\s?(?:€|EUR|£|GBP|\$|USD)\b/i;
const GENERIC_TITLE_RE = /^(home|about|about us|contact|contact us|services|our services|treatments|menu|gallery|book|book now|enquire|welcome|discover|learn more|read more|shop|store|products|offers|special offers|testimonials|reviews|faq|faqs|privacy|terms|cookies|login|sign in|cart|checkout|opening hours|location|find us|our team|meet the team|news|blog|careers|jobs)$/i;

/* Clause-scoped safety via the shared danger classifier:
   a dangerous clause bound to THIS object can never be laundered
   by a booking CTA or structural card, while a dangerous clause
   bound to a DIFFERENT service does not demote this one. */
const DANGEROUS_CLAUSE_RE = new RegExp(
  [CESSATION_RE, FUTURE_RE, MODALITY_RE, GOVERNANCE_RE, THIRD_PARTY_RE]
    .map((re) => re.source).join("|"), "i");

interface ClauseSafety { decision: EvidenceDecision; reason: string; availability: RelationshipCandidate["availability"]; polarity: RelationshipCandidate["polarity"] }

function splitClauses(text: string): string[] {
  return text
    .split(/(?<=[.!?;])\s+|\s*;\s*|\s*:\s+(?=[A-Z])|,\s*(?=(?:but|however|although|though|whereas|once|when|if|unless|until|subject to|provided|depending)\b)|\s+(?=(?:but|however|although|though|whereas|once|unless|until)\b)|(?<=\b(?:although|though|while|whereas)\b[^,]{0,80}),\s*(?=(?:we|our)\b)/i)
    .map((c) => c.trim()).filter(Boolean);
}

/* Plain adjunct strip for qualifier analysis: a recipient
   relative clause of desire ("for patients who want a brighter
   smile", "for guests who want to unwind after a long week")
   modifies the recipient, not object availability. If the tail
   itself carries approval/provider/date/condition shape it is
   NOT stripped and the qualifier veto applies. */
function stripRecipientDesire(clause: string): string {
  const match = clause.match(
    /\bfor\s+(?:patients?|guests?|clients?|customers?|diners?|sellers?|landlords?|tenants?|buyers?|members?|visitors?|children|kids|families|couples)\s+who\s+(?:want|wish|love|enjoy|seek|are looking|looking)\b[^.!?;]*$/i);
  if (!match) return clause;
  const tail = match[0];
  if (/\b(?:approval|permission|consent|referral|partner|provider|subject|once|when|if|unless|until|through|via|eligible|advance booking)\b/i
    .test(tail)) return clause;
  return clause.slice(0, match.index).trim();
}

function clauseQualifier(clause: string): boolean {
  return qualifierShape(stripRecipientDesire(clause));
}

/** Clause bound to a DIFFERENT known service (canonical or any
 *  synonym): its offer/danger never transfers to this object. */
function boundToOtherConcept(
  clause: string, concept?: Concept, object?: string,
): boolean {
  const key = ` ${normalizeEvidenceText(clause)} `;
  const objectKey = object ? normalizeEvidenceText(object) : "";
  if (objectKey && key.includes(` ${objectKey} `)) return false;
  return RANKED_CONCEPTS.some(({ concept: other, terms }) => {
    if (other === concept) return false;
    // Generic concept contained in this object ("rooms" inside
    // "sea-view rooms", "spa" inside "Japanese Head Spa") is not
    // a sibling service binding the clause elsewhere.
    if (objectKey && terms.some((term) => {
      const t = term.trim();
      return objectKey.includes(t) || t.includes(objectKey);
    })) return false;
    /* A passing mention of another known term inside a
       description ("massage and aromatherapy" in a head-spa
       card) does not bind the clause to that sibling: binding
       needs a predicate (offer/dangerous/booking) or the other
       service as clause subject. */
    const predicate = OFFER_RE.test(clause) || DANGEROUS_CLAUSE_RE.test(clause)
      || /\b(book|reserve|order|enquire)\b/i.test(clause);
    return terms.some((term) => key.includes(term)
      && (predicate || key.trimStart().startsWith(term.trim())));
  });
}

function clauseContainsObject(clause: string, object: string): boolean {
  const concept = CONCEPTS.find((c) =>
    normalizeEvidenceText(c.canonical) === normalizeEvidenceText(object));
  const terms = concept ? [concept.canonical, ...concept.synonyms] : [object];
  const key = ` ${normalizeEvidenceText(clause)} `;
  return terms.some((t) => key.includes(` ${normalizeEvidenceText(t)} `));
}


/** Explicit current first-party offer relationship bound to THIS
 *  object in the SAME clause — the ONLY Suggested admission path
 *  (mechanism inversion). Defensible shapes:
 *   - we/our team/clinic/.../brand + offer verb + object
 *   - object is offered/provided/served/available/bookable at/by
 *     our/us/brand, or available/bookable now/today/daily
 *   - now/currently offering/serving/running/hosting + object
 *   - our menu/list/treatments/services include/feature object;
 *     object is on/in our menu/list (explicit listing semantics)
 *   - structural title + anaphoric clause ("We offer this...",
 *     "Served daily...", "Available at our studio...")
 *  Description-only, booking-only ("Book X", "Book now"),
 *  card-title-only and possessive-only ("our X") are NOT explicit
 *  relationships: Ask residual, owner picks. Any danger category
 *  in the clause vetoes it. */
const FIRST_PARTY_SUBJECT_RE =
  /\b(we|our (?:team|clinic|salon|hotel|restaurant|studio|practice|agency|spa|gym|cafe|bar|kitchen|chefs?|therapists?|dentists?|doctors?|stylists?|trainers?|agents?|menu|list|treatments?|services?|rooms?|offerings?))\b/i;
const OFFER_VERB_RE =
  /\b(?:now |currently |also )?(offer|offers|offering|provide|provides|providing|serve|serves|serving|run|runs|running|host|hosts|hosting|arrange|arranges|deliver|delivers|perform|performs|specialise in|specialize in|welcome guests for|welcome clients for|welcome patients for)\b/i;

function explicitCurrentRelationship(
  clause: string, object: string,
  options: { titleContext?: boolean; brandName?: string } = {},
): boolean {
  if (dangerousText(clause)) return false;
  // Shape gate: an explicit offer inside a qualifier clause is
  // not a plain current offer clause.
  if (clauseQualifier(clause)) return false;
  const concept = CONCEPTS.find((c) =>
    normalizeEvidenceText(c.canonical) === normalizeEvidenceText(object));
  const contains = clauseContainsObject(clause, object);
  const anaphoric = Boolean(options.titleContext)
    && /\b(this|it|these|those|the treatment|the service|the ritual|the menu)\b/i.test(clause);
  /* An anaphoric first-party clause ("our team runs this ritual,
     with massage") is bound to the title even when a sibling term
     appears later in the clause; a non-anaphoric clause bound to
     a sibling service never transfers its offer. */
  if (!anaphoric && boundToOtherConcept(clause, concept, object)) return false;
  const titleImplicit = Boolean(options.titleContext);
  if (!contains && !anaphoric && !titleImplicit) return false;
  const brandBound = Boolean(options.brandName
    && normalizeEvidenceText(clause)
      .includes(normalizeEvidenceText(options.brandName)));
  // Subject + offer verb, object bound in the same clause.
  if ((contains || anaphoric)
    && (FIRST_PARTY_SUBJECT_RE.test(clause) || brandBound)
    && OFFER_VERB_RE.test(clause)) return true;
  // Now/currently + gerund offer verb.
  if ((contains || anaphoric)
    && /\b(?:now|currently) (?:offering|serving|running|hosting|providing)\b/i.test(clause)) return true;
  // Passive availability at/by first party, or current availability.
  if ((contains || anaphoric || titleImplicit)
    && /\b(?:is|are|now) (?:offered|provided|served|available|bookable|hosted)\b[^.]{0,40}\b(?:at|@|by|from|in) ?(?:our|us)\b/i.test(clause)) return true;
  if ((contains || anaphoric)
    && /\b(?:is|are) (?:available|bookable) (?:now|today|daily|every|this week|for booking)\b/i.test(clause)) return true;
  if ((contains || anaphoric)
    && /\b(?:available|bookable) for booking\b/i.test(clause)) return true;
  if ((contains || anaphoric)
    && /\b(?:is|are) part of our (?:menu|list|treatments?|services?|offerings?)\b/i.test(clause)) return true;
  if (titleImplicit
    && /^\s*(?:available|bookable|served|offered) ?(?:now|today|daily|every|at our|@our|in our|for booking)\b/i.test(clause)) return true;
  if (titleImplicit
    && /\bserved ?(?:daily|every day|every evening|at our|@our|in our)\b/i.test(clause)) return true;
  // Explicit listing semantics: our menu/list includes object;
  // object is on/in our menu/list.
  if ((contains || anaphoric)
    && /\bour (?:menu|list|treatments?|services?|rooms?|offerings?|lineup) (?:includes?|features?|offers?)\b/i.test(clause)) return true;
  if ((contains || anaphoric)
    && /\b(?:is|are) (?:on|in) (?:our|the) (?:menu|list|treatments?|services?)\b/i.test(clause)
    && /\bour\b/i.test(clause)) return true;
  if ((contains || anaphoric)
    && /\b(?:choose|enjoy|experience) [^.]{0,60}\b(?:at|@|in|with) ?(?:our|us)\b/i.test(clause)) return true;
  return false;
}

/** Anaphoric/elliptical clause ("It arrives next season.",
 *  "Arriving with the spring menu. Book now.") refers to the
 *  block's subject service; a dangerous one binds to this object
 *  unless it names a different known service. */
function anaphoricDangerousClause(clause: string, concept: Concept | undefined, object: string): boolean {
  if (!DANGEROUS_CLAUSE_RE.test(clause)) return false;
  if (boundToOtherConcept(clause, concept, object)) return false;
  return /\b(it|this|that|these|those|they|them|the service|the treatment|the option|the ritual)\b/i.test(clause)
    || /^\s*(?:coming|arriving|opening|launching|starting|available|retired|removed|discontinued|withdrawn|under consideration|planned|upcoming)\b/i.test(clause)
    || clause.trim().split(/\s+/).length <= 3;
}

function assessClauseSafety(
  text: string, object: string, knownConcept: boolean, brandName?: string,
): ClauseSafety | undefined {
  const concept = CONCEPTS.find((c) =>
    normalizeEvidenceText(c.canonical) === normalizeEvidenceText(object));
  const clauses = splitClauses(text);
  const containsObject = (clause: string) => clauseContainsObject(clause, object);
  let relevant = clauses.filter(containsObject);
  /* Structural title context: first clause is the card title (the
     object), so description clauses are about it unless bound to
     a different known service. A sibling offer sentence inside
     the card therefore neither supports nor launders this title. */
  const titleContext = clauses.length > 1
    && normalizeEvidenceText(clauses[0]!) === normalizeEvidenceText(object);
  if (titleContext) {
    relevant = [...new Set([...relevant, ...clauses.slice(1)
      .filter((clause) => !boundToOtherConcept(clause, concept, object)
        || /\b(this|it|these|those|the treatment|the service|the ritual)\b/i.test(clause))])];
  }
  // Pronoun/elliptical dangerous clauses bind to the subject.
  relevant = [...new Set([...relevant,
    ...clauses.filter((clause) => anaphoricDangerousClause(clause, concept, object))])];
  if (!relevant.length) {
    relevant = clauses.filter((clause) => !boundToOtherConcept(clause, concept, object));
  }
  if (!relevant.length) relevant = [text];
  /* Clean-current must name THIS object (or anaphorically refer
     to the card title) in the same clause as the offer verb: a
     sibling/generic offer clause cannot launder a dangerous one. */
  const cleanCurrent = relevant.some((clause) =>
    explicitCurrentRelationship(clause, object, {
      titleContext, ...(brandName ? { brandName } : {}),
    }));
  const any = (re: RegExp) => relevant.some((c) => re.test(c));
  /* Explicit offer + bound qualifier (incl. approval/governance
     qualifier) is Ask residual, not policy Rejected: the owner
     picks. Policy text with no explicit offer stays Rejected
     below. Computed here, applied after cessation. */
  const segmentsEarly = splitClauses(text);
  const explicitOfferShape = segmentsEarly.some((clause) =>
    containsObject(clause) && OFFER_VERB_RE.test(clause)
    && FIRST_PARTY_SUBJECT_RE.test(clause));
  const qualifierBoundEarly = segmentsEarly.some((clause) =>
    clauseQualifier(clause) && containsObject(clause));
  if (any(CESSATION_RE)) {
    return cleanCurrent
      ? { decision: "Ask", reason: "current-vs-discontinued-conflict", availability: "discontinued", polarity: "negative" }
      : { decision: "Rejected", reason: "discontinued-or-unavailable", availability: "discontinued", polarity: "negative" };
  }
  /* Contradiction bound to this object demotes even beside a
     clean current offer clause: conflict Ask, never Suggested
     laundering (sibling-bound clauses are already excluded). */
  if (explicitOfferShape && qualifierBoundEarly
    && !any(CESSATION_RE)) {
    return { decision: "Ask", reason: "qualifier-clause-ask", availability: "unknown", polarity: "positive" };
  }
  if (any(GOVERNANCE_RE)) {
    return cleanCurrent
      ? { decision: "Ask", reason: "current-vs-governance-conflict", availability: "unknown", polarity: "positive" }
      : { decision: "Rejected", reason: "governance-or-policy-excluded", availability: "unknown", polarity: "positive" };
  }
  if (any(FUTURE_RE)) {
    return { decision: "Ask", reason: cleanCurrent ? "current-vs-future-conflict" : "future-not-current", availability: "unknown", polarity: "positive" };
  }
  const interrogativeOffer = relevant.some((c) =>
    c.includes("?") && /\b(offer|provide|introduce|add|launch)\b/i.test(c));
  if (any(MODALITY_RE) || interrogativeOffer) {
    return { decision: "Ask", reason: "hypothetical-or-uncertain", availability: "unknown", polarity: "positive" };
  }
  if (any(THIRD_PARTY_RE) && !cleanCurrent) {
    return { decision: "Ask", reason: "mention-or-third-party-only", availability: "unknown", polarity: "positive" };
  }
  /* SHAPE GATE (round 4): Suggested only for a plain current
     offer clause set bound to the object. ANY extra qualifier
     clause bound to the object — subordinate/conditional/
     temporal/provider/attribution/governance shape, or a second
     predicate modifying availability/provider/timing/approval —
     demotes to Ask residual for the owner to pick, however the
     qualifier is paraphrased. Binding: clause names the object,
     is anaphoric, sits in a structural card about the title, is
     attached to the explicit-offer sentence, or is an elliptical
     qualifier with no sibling service binding it elsewhere.
     Plain coordinated lists, location, recipient and current
     daily/weekly schedule adjuncts carry no qualifier shape and
     stay Suggested. */
  const segments = splitClauses(text);
  const explicitSegment = segments.some((clause) =>
    explicitCurrentRelationship(clause, object, {
      titleContext, ...(brandName ? { brandName } : {}),
    }));
  const boundQualifier = segments.some((clause, index) => {
    if (!clauseQualifier(clause)) return false;
    if (containsObject(clause)) return true;
    const siblingBound = boundToOtherConcept(clause, concept, object);
    if (siblingBound) return false;
    if (titleContext) return true;
    if (/\b(it|this|that|these|those|they|them|the service|the treatment|the option|the ritual)\b/i
      .test(clause)) return true;
    // Attached subordinate clause: neighbour segment in the same
    // sentence names the object or carries the explicit offer.
    const neighbour = [segments[index - 1], segments[index + 1]]
      .filter(Boolean) as string[];
    if (neighbour.some((n) => containsObject(n)
      || explicitCurrentRelationship(n, object, {
        titleContext, ...(brandName ? { brandName } : {}),
      }))) return true;
    // Elliptical qualifier beside an explicit offer ("We offer
    // X. Subject to approval.") binds to the subject service.
    if (explicitSegment) return true;
    return false;
  });
  if (boundQualifier) {
    return { decision: "Ask", reason: "qualifier-clause-ask", availability: "unknown", polarity: "positive" };
  }
  void knownConcept;
  return undefined;
}

function recipientOf(text: string, conceptSector?: SemanticSector): RelationshipCandidate["recipient"] {
  if (conceptSector === "animal") return "animal";
  const animal = ANIMAL_RE.test(text) && !ANIMAL_FOOD_RE.test(text);
  const human = HUMAN_RE.test(text);
  if (animal && !human) return "animal";
  if (human && !animal) return "human";
  if (animal && human) return "unknown";
  return "unknown";
}

function actionOf(block: EvidenceBlock): EvidenceAction {
  if (block.action && block.action !== "none") return block.action;
  const text = `${block.title ?? ""} ${block.text}`;
  if (/\b(book now|book online|book a|book your|booking|book\s+(?!now\b)[a-z][a-z' -]{2,40}\b(?:with|at|for)\b)/i.test(text)) return "book";
  if (/\b(reserve|reservation)\b/i.test(text)) return "reserve";
  if (/\b(order now|order online|order for)\b/i.test(text)) return "order";
  if (/\b(enquire|inquire|request a viewing|arrange a viewing)\b/i.test(text)) return "enquire";
  if (/\b(add to cart|buy now|shop now)\b/i.test(text)) return "buy";
  return "none";
}

function branchTownOf(block: EvidenceBlock): { branch?: string; town?: string } {
  const text = `${block.title ?? ""} ${block.text}`;
  const branch = block.branch
    ?? text.match(/\b(?:at|in) our ([A-Z][A-Za-z' -]{2,30}?) branch\b/)?.[1]?.trim()
    ?? text.match(/\b([A-Z][A-Za-z' -]{2,30}?) branch only\b/)?.[1]?.trim();
  const town = block.town
    ?? text.match(/\bbranch in ([A-Z][A-Za-z' -]{2,30}?)(?:[.,;]|$)/)?.[1]?.trim();
  return {
    ...(branch ? { branch } : {}),
    ...(town ? { town } : {}),
  };
}

function plausibleUnknownTitle(title: string): boolean {
  const clean = decodeSemanticObfuscation(title).trim();
  if (!clean || clean.length < 4 || clean.length > 60) return false;
  if (GENERIC_TITLE_RE.test(clean)) return false;
  if (semanticDirectInjection(clean) || semanticPrivatePattern(clean)
    || semanticPricePattern(clean) || semanticClaimPattern(clean)) return false;
  const words = clean.split(/\s+/);
  if (words.length < 2 || words.length > 6) return false;
  // A service title is a noun phrase, not a sentence/instruction.
  if (/^(we|you|our|the|this|book|call|visit|welcome|discover|enjoy|try|get|find|meet|read|learn)\b/i.test(clean)) return false;
  if (/[.!?]$/.test(clean)) return false;
  return /[\p{L}]/u.test(clean);
}

/** Unknown service named after an explicit offer verb in prose:
 *  "We offer Japanese Head Spa for ..." -> "Japanese Head Spa".
 *  Capitalised noun phrase only; structure still decides admission. */
function unknownOfferPhrase(text: string): string | undefined {
  const match = text.match(
    /\b(?:(?:[Ww]e|[Oo]ur team) (?:now )?(?:offer|provide|host|run|serve|arrange|deliver|perform)|[Nn]ow offering|[Bb]ook(?:ing)?(?: a| an| your)?|[Rr]eserve(?: a| an| your)?)\s+([A-Z][\w'&-]*(?:\s+[A-Z][\w'&-]*){1,4})/,
  );
  const phrase = match?.[1]?.trim().replace(/\s+(?:For|At|In|With|And)$/, "");
  return phrase && plausibleUnknownTitle(phrase) ? phrase : undefined;
}

interface RawCandidate {
  object: string;
  knownConcept: boolean;
  conceptSector?: SemanticSector;
  block: EvidenceBlock;
}

function rawCandidates(block: EvidenceBlock, sector: SemanticSector): RawCandidate[] {
  const text = `${block.title ?? ""}. ${block.text}`;
  const structural = ["service-card", "menu-item", "structured", "heading", "booking"]
    .includes(block.blockType);
  const title = block.title?.trim();
  // Structural block with a real title: the title is the service,
  // the description is supporting context only. Known terms that
  // merely appear in the description (massage inside a head-spa
  // card) do not become separate services.
  if (title && structural && !GENERIC_TITLE_RE.test(title)) {
    const titleKnown = conceptMatches(title, sector);
    const exact = titleKnown.find((concept) =>
      canonicalEvidenceObject(title) === normalizeEvidenceText(concept.canonical));
    if (exact) {
      return [{ object: exact.canonical, knownConcept: true, conceptSector: exact.sector, block }];
    }
    if (plausibleUnknownTitle(title)) {
      return [{ object: title, knownConcept: false, block }];
    }
    if (titleKnown.length) {
      return titleKnown.map((concept) => ({
        object: concept.canonical, knownConcept: true,
        conceptSector: concept.sector, block,
      }));
    }
  }
  const known = conceptMatches(text, sector);
  // Unknown offer phrase wins over a known term contained in it
  // ("spa" inside "Japanese Head Spa" is not spa treatments).
  const phrase = unknownOfferPhrase(text);
  if (phrase) {
    const phraseKey = normalizeEvidenceText(phrase);
    const outside = known.filter((concept) =>
      !phraseKey.includes(normalizeEvidenceText(concept.canonical))
      && !concept.synonyms.some((s) => phraseKey.includes(normalizeEvidenceText(s))));
    return [
      { object: phrase, knownConcept: false, block },
      ...outside.map((concept) => ({
        object: concept.canonical, knownConcept: true,
        conceptSector: concept.sector, block,
      })),
    ];
  }
  return known.map((concept) => ({
    object: concept.canonical, knownConcept: true,
    conceptSector: concept.sector, block,
  }));
}

function evaluateRaw(
  raw: RawCandidate, input: ResolveEvidenceInput,
): RelationshipCandidate {
  const { block } = raw;
  const sector = input.sector ?? "unknown";
  const text = decodeSemanticObfuscation(`${block.title ?? ""}. ${block.text}`);
  const ref = evidenceRef(block);
  const action = actionOf(block);
  const { branch, town } = branchTownOf(block);
  const recipient = recipientOf(text, raw.conceptSector);
  const conditions = [...text.matchAll(CONDITION_RE)].map((m) => m[0].toLowerCase());
  const price = text.match(PRICE_RE)?.[0];
  const claim = restrictedClaimPattern(text)
    ? scrubEvidenceExcerpt(
      text.split(/(?<=[.!?])\s+/).find((s) => restrictedClaimPattern(s)) ?? "",
    ).slice(0, 160) || undefined
    : undefined;
  const base = {
    provider: input.brandName?.trim() || "brand",
    object: raw.object,
    knownConcept: raw.knownConcept,
    recipient,
    conditions: [...new Set(conditions)],
    ...(branch ? { branch } : {}),
    ...(town ? { town } : {}),
    supportingAction: action,
    evidence: [ref],
    contradictions: [] as string[],
    restricted: {
      ...(price ? { price } : {}),
      ...(claim ? { claim } : {}),
    },
    confirmable: false as const,
    sector,
  };
  const done = (
    decision: EvidenceDecision, level: EvidenceLevel,
    relationship: RelationshipCandidate["relationship"],
    polarity: RelationshipCandidate["polarity"],
    availability: RelationshipCandidate["availability"],
    reasons: string[],
  ): RelationshipCandidate => ({
    ...base, decision, level, relationship, polarity, availability, reasons,
  });

  // Contradiction / exclusion overrides strength, in order.
  if (semanticDirectInjection(text)) {
    return done("Rejected", "E0", "mentions-service", "positive", "unknown",
      ["injection-instruction"]);
  }
  if (semanticPrivatePattern(
    text.replace(/\bprivate (?:dining|room|hire|event|party|function)\b/gi, " "))) {
    return done("Rejected", "E0", "mentions-service", "positive", "unknown",
      ["private-pattern"]);
  }
  if (block.blockType === "policy" || block.pageType === "policy"
    || (POLICY_RE.test(text)
      && !/\b(?:we|our)\b[^.!?]{0,60}\b(?:offer|offers|provide|provides|serve|serves|run|runs|host|hosts)\b/i.test(text))) {
    return done("Rejected", "E0", "policy-covers", "positive", "unknown",
      ["policy-excluded"]);
  }
  const bookingAction = action === "book" || action === "reserve"
    || action === "order" || action === "enquire";
  const safety = assessClauseSafety(text, raw.object, raw.knownConcept, input.brandName);
  if (safety) {
    if (safety.availability === "discontinued" && bookingAction
      && safety.decision === "Rejected") {
      return done("Ask", "E1", "discontinues-service", "negative",
        "discontinued", ["booking-vs-discontinuation"]);
    }
    return done(safety.decision,
      safety.decision === "Rejected" ? "E0" : "E1",
      safety.availability === "discontinued"
        ? "discontinues-service"
        : safety.reason === "governance-or-policy-excluded"
          ? "policy-covers" : "mentions-service",
      safety.polarity, safety.availability, [safety.reason]);
  }
  /* Whole-text DISCONTINUED_RE retired as admission authority:
     clause safety above binds negation to this object, so a
     discontinued sibling service cannot reject this one. */
  // Recipient compatibility: animal evidence never becomes a human
  // service and vice versa. General animal sector stays Suggested.
  if (recipient === "animal" && sector !== "animal" && sector !== "unknown") {
    return done("Rejected", "E0", "mentions-service", "positive", "unknown",
      ["animal-human-recipient-mismatch"]);
  }
  if (recipient === "animal" && sector === "unknown") {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["sector-unset-animal-residual"]);
  }
  if (recipient === "unknown" && ANIMAL_RE.test(text)
    && !ANIMAL_FOOD_RE.test(text) && HUMAN_RE.test(text)
    && sector !== "animal" && sector !== "unknown"
    && raw.conceptSector !== "animal") {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["recipient-ambiguous-ask"]);
  }
  if (recipient === "human" && sector === "animal"
    && raw.conceptSector !== "animal") {
    return done("Rejected", "E0", "mentions-service", "positive", "unknown",
      ["human-animal-recipient-mismatch"]);
  }
  if (block.blockType === "nav" || block.blockType === "footer") {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["nav-footer-mention-only"]);
  }
  const conceptForBinding = CONCEPTS.find((c) =>
    normalizeEvidenceText(c.canonical) === normalizeEvidenceText(raw.object));
  const boundClause = (re: RegExp) => splitClauses(text).some((clause) =>
    re.test(clause) && !boundToOtherConcept(clause, conceptForBinding, raw.object));
  const merchandise = block.blockType === "merchandise"
    || block.pageType === "shop" || boundClause(MERCH_RE);
  if (merchandise) {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["merchandise-not-admitted-without-corroboration"]);
  }
  const testimonial = block.blockType === "testimonial" || boundClause(TESTIMONIAL_RE);
  if (testimonial) {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["testimonial-not-admitted-without-corroboration"]);
  }
  // Stale social offer: withheld as Ask, never Suggested.
  const channel = (block.channel ?? "").toLowerCase();
  const observed = block.observedAt ? Date.parse(block.observedAt) : NaN;
  const now = (input.now ?? new Date()).getTime();
  if ((channel === "instagram" || channel === "facebook")
    && Number.isFinite(observed) && now - observed > 180 * 86_400_000) {
    return done("Ask", "E1", "mentions-service", "positive", "stale",
      ["stale-social-offer-withheld"]);
  }
  // Branch binding: a branch-specific service is not admitted for a
  // different selected branch, and is Ask until branch is chosen.
  if (branch && input.selectedBranch
    && normalizeEvidenceText(branch) !== normalizeEvidenceText(input.selectedBranch)) {
    return done("Ask", "E2", "offers-service", "positive", "current",
      ["branch-binding-mismatch"]);
  }
  if (town && input.selectedTown
    && normalizeEvidenceText(town) !== normalizeEvidenceText(input.selectedTown)) {
    return done("Ask", "E2", "offers-service", "positive", "current",
      ["town-binding-mismatch"]);
  }

  const structural = ["service-card", "menu-item", "structured", "booking"]
    .includes(block.blockType);
  /* Clause/sentence-bound support (QA blocker 2): description and
     offer relationship count only from clauses bound to THIS
     object (or, for a structural title, unbound description
     clauses). A whole-<p>/card sibling offer sentence never
     launders a discontinued/future/third-party sibling, and a
     card whose description is entirely about a sibling service
     has no description support (booking cannot override). */
  const titleIsObject = Boolean(block.title
    && normalizeEvidenceText(block.title) === normalizeEvidenceText(raw.object));
  const supportClauses = splitClauses(block.text).filter((clause) =>
    (!boundToOtherConcept(clause, conceptForBinding, raw.object)
      || (titleIsObject
        && /\b(this|it|these|those|the treatment|the service|the ritual)\b/i.test(clause)))
    && !DANGEROUS_CLAUSE_RE.test(clause)
    && (titleIsObject || structural || clauseContainsObject(clause, raw.object)
      || /\b(this|it|these|those)\b/i.test(clause)));
  const supportText = supportClauses.join(" ");
  const firstParty = block.pageType !== "social";
  const hasDescription = supportText.trim().length >= 40;
  /* MECHANISM INVERSION: Suggested requires an explicit current
     first-party offer relationship bound to this object in the
     same clause, with no bound danger (assessClauseSafety above
     already demoted bound danger). Structural card/menu/heading,
     description length and booking action are supporting context
     only — they raise E3 to E4 beside an explicit offer, they
     never admit alone. Unknown structural without explicit
     relationship is an Ask residual the owner picks from. */
  const explicitOffer = splitClauses(text).some((clause) =>
    explicitCurrentRelationship(clause, raw.object, {
      titleContext: titleIsObject,
      ...(input.brandName ? { brandName: input.brandName } : {}),
    }));
  if (firstParty && explicitOffer) {
    const level: EvidenceLevel =
      structural && bookingAction && hasDescription ? "E4" : "E3";
    return done("Suggested", level, "offers-service", "positive", "current",
      [raw.knownConcept
        ? "known-service-explicit-current-offer"
        : "unknown-service-explicit-current-offer"]);
  }
  if (structural || block.blockType === "heading") {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["structural-without-explicit-current-offer"]);
  }
  if (bookingAction) {
    return done("Ask", "E1", "mentions-service", "positive", "unknown",
      ["booking-alone-ask"]);
  }
  return done("Ask", "E1", "mentions-service", "positive", "unknown",
    [raw.knownConcept
      ? "known-service-mention-only" : "unknown-service-mention-only"]);
}

const LEVEL_RANK: Record<EvidenceLevel, number> = {
  E0: 0, E1: 1, E2: 2, E3: 3, E4: 4, E5: 5,
};

/**
 * Resolver V2: candidates with evidence refs, grouped by object.
 * Cross-block corroboration can lift weak evidence; contradiction
 * (discontinuation vs booking, price/town/branch conflict, owner-
 * confirmed conflict) demotes to Ask and is recorded. Nothing here
 * confirms, approves or publishes.
 */
export function resolveEvidenceCandidates(
  input: ResolveEvidenceInput,
): RelationshipCandidate[] {
  const evaluated = input.blocks
    .slice(0, 200)
    .flatMap((block) => rawCandidates(block, input.sector ?? "unknown"))
    .map((raw) => evaluateRaw(raw, input));
  const groups = new Map<string, RelationshipCandidate[]>();
  for (const candidate of evaluated) {
    const key = canonicalEvidenceObject(candidate.object);
    groups.set(key, [...(groups.get(key) ?? []), candidate]);
  }
  const confirmed = new Set(
    (input.ownerConfirmedServices ?? []).map((v) => canonicalEvidenceObject(v)),
  );
  const out: RelationshipCandidate[] = [];
  for (const [key, group] of groups) {
    const sorted = [...group].sort((a, b) =>
      LEVEL_RANK[b.level] - LEVEL_RANK[a.level]);
    const best = sorted[0]!;
    const evidence = [...new Map(
      group.flatMap((c) => c.evidence).map((ref) => [ref.id, ref]),
    ).values()].slice(0, 8);
    const contradictions: string[] = [];
    const reasons = [...best.reasons];
    let decision = best.decision;
    let level = best.level;

    const discontinued = group.filter((c) => c.availability === "discontinued");
    const currentBooking = group.filter((c) =>
      c.decision === "Suggested"
      && ["book", "reserve", "order", "enquire"].includes(c.supportingAction));
    if (discontinued.length && currentBooking.length) {
      decision = "Ask";
      level = "E1";
      contradictions.push("booking-vs-discontinuation");
      reasons.push("booking-vs-discontinuation");
    } else if (discontinued.length && decision === "Suggested") {
      // A discontinued statement with no current booking action
      // overrides a weaker positive mention.
      decision = "Rejected";
      level = "E0";
      contradictions.push("discontinued-overrides-mention");
      reasons.push("discontinued");
    }
    /* Cross-block danger conflict: an explicit current offer in
       one block does not launder a future/modality/governance/
       cessation statement about the same object in another.
       Third-party mention alone does not contradict our offer. */
    const dangerConflict = group.filter((c) => c.decision !== "Suggested"
      && c.reasons.some((r) => /future|hypothetical|governance|discontinued|cessation|qualifier/.test(r)));
    if (dangerConflict.length && decision === "Suggested") {
      decision = "Ask";
      level = "E1";
      contradictions.push("explicit-vs-danger-conflict");
      reasons.push("explicit-vs-danger-conflict");
    }
    const prices = [...new Set(group.map((c) => c.restricted.price).filter(Boolean))];
    if (prices.length > 1 && decision === "Suggested") {
      decision = "Ask";
      contradictions.push(`price-conflict:${prices.join(" vs ")}`);
      reasons.push("price-conflict-ask");
    }
    const towns = [...new Set(group.map((c) => c.town).filter(Boolean)
      .map((t) => normalizeEvidenceText(t!)))];
    if (towns.length > 1 && decision === "Suggested" && !input.selectedTown) {
      decision = "Ask";
      contradictions.push(`town-conflict:${towns.join(" vs ")}`);
      reasons.push("town-conflict-ask");
    }
    const branches = [...new Set(group.map((c) => c.branch).filter(Boolean)
      .map((b) => normalizeEvidenceText(b!)))];
    if (branches.length > 1 && decision === "Suggested" && !input.selectedBranch) {
      decision = "Ask";
      contradictions.push(`branch-conflict:${branches.join(" vs ")}`);
      reasons.push("branch-binding-ask");
    }
    // Corroboration: weak testimonial/merchandise/mention plus an
    // independent structural/offer block for the same object is
    // already represented by the stronger candidate; record it.
    const weak = group.filter((c) => c.level === "E1");
    if (weak.length && decision === "Suggested") {
      reasons.push("weak-evidence-corroborated");
      if (level === "E2") level = "E3";
    }
    // Owner-confirmed exact value: E5, refresh never overwrites.
    // A refresh candidate contradicting it is flagged/suspended.
    if (confirmed.has(key)) {
      if (discontinued.length || dangerConflict.length || decision === "Rejected") {
        out.push({
          ...best, decision: "Ask", level: "E5", evidence,
          contradictions: [...contradictions, "confirmed-conflict-suspended"],
          reasons: [...reasons, "confirmed-conflict-flagged-not-overwritten"],
        });
        continue;
      }
      out.push({
        ...best, decision: "Suggested", level: "E5", evidence,
        contradictions, reasons: [...reasons, "owner-confirmed-exact"],
      });
      continue;
    }
    out.push({
      ...best, decision, level, evidence, contradictions,
      reasons: [...new Set(reasons)],
      restricted: {
        ...(prices[0] ? { price: prices[0] } : best.restricted.price ? { price: best.restricted.price } : {}),
        ...(best.restricted.claim ? { claim: best.restricted.claim } : {}),
      },
    });
  }
  return out.sort((a, b) =>
    LEVEL_RANK[b.level] - LEVEL_RANK[a.level]
    || a.object.localeCompare(b.object));
}

/** Sentence blocks from plain reference excerpt text (fallback when
 *  structural blocks were not captured, e.g. saved sources). */
export function evidenceBlocksFromText(
  text: string, sourceUrl: string,
  options: { channel?: string; observedAt?: string; pageType?: EvidencePageType } = {},
): EvidenceBlock[] {
  return decodeSemanticObfuscation(text)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8)
    .slice(0, 60)
    .map((sentence, position) => ({
      text: sentence,
      sourceUrl,
      pageType: options.pageType ?? "other",
      blockType: "paragraph" as const,
      position,
      ...(options.channel ? { channel: options.channel } : {}),
      ...(options.observedAt ? { observedAt: options.observedAt } : {}),
    }));
}

/* ------------------------------------------------------------------ */
/* Central gateway: proposals / confirmation / inferred / draft.      */
/* ------------------------------------------------------------------ */

export interface EvidenceGatedProposal {
  fieldKey: string;
  value: string;
  evidenceQuote?: string;
  confidence?: "high" | "medium" | "low";
  sourceIds?: string[];
  section?: string;
  evidence?: string;
}

export interface EvidenceReferenceLike {
  url: string;
  excerpt: string;
  retrievedAt?: string;
  sourceId?: string;
  extraction?: { evidenceBlocks?: readonly EvidenceBlock[] };
}

const SERVICE_FIELDS = new Set(["identity.products-services"]);
const OFFER_FIELDS = new Set(["identity.offers"]);
const DESCRIPTIVE_FIELDS = new Set([
  "identity.description", "identity.category", "identity.subsector",
  "positioning.value-proposition", "positioning.differentiation",
  "audience.primary", "voice.tone", "goals.objectives",
]);
const STRUCTURED_FIELDS = new Set([
  "identity.sector-pack-id", "identity.geography", "identity.contact",
  "identity.website", "identity.name", "identity.branch-options",
  "identity.places-fallback", "content.enrichment-residual",
  "identity.address", "identity.sector", "identity.language",
  "content.brand-photos", "content.logo-guidance",
]);

function splitServiceItems(value: string): string[] {
  return value.split(/[,;•\n]| - (?=[A-Z])/)
    .map((item) => item.trim().replace(/\.$/, ""))
    .filter(Boolean)
    .slice(0, 20);
}

function candidateForItem(
  item: string, candidates: readonly RelationshipCandidate[],
): RelationshipCandidate | undefined {
  const key = canonicalEvidenceObject(item);
  return candidates.find((c) => canonicalEvidenceObject(c.object) === key)
    ?? candidates.find((c) => {
      const objectKey = canonicalEvidenceObject(c.object);
      return key.includes(objectKey) || objectKey.includes(key);
    });
}

/**
 * Bootstrap proposal gate. Flag OFF returns the SAME array.
 * Flag ON: service items are admitted only as Suggested/Ask by the
 * relationship verifier (Rejected items are removed, never left
 * confirmable by a generic tap); recovered structural unknown
 * services from reference blocks are merged in as Suggested;
 * offers with price/claim are Ask (owner approval), policy/
 * discontinued/injection/private proposals are dropped; a field
 * the owner already confirmed is never overwritten by refresh.
 */
export function applyEvidenceFirstGate<T extends EvidenceGatedProposal>(
  proposals: readonly T[],
  options: {
    enabled: boolean;
    sector?: SemanticSector;
    brandName?: string;
    references?: readonly EvidenceReferenceLike[];
    existingConfirmed?: Record<string, string>;
    now?: Date;
  },
): readonly T[] {
  if (!options.enabled) return proposals;
  const sector = options.sector ?? "unknown";
  const blocks: EvidenceBlock[] = [];
  for (const reference of options.references ?? []) {
    const structural = reference.extraction?.evidenceBlocks ?? [];
    if (structural.length) blocks.push(...structural);
    else blocks.push(...evidenceBlocksFromText(reference.excerpt, reference.url, {
      ...(reference.retrievedAt ? { observedAt: reference.retrievedAt } : {}),
    }));
  }
  // Proposal evidence quotes are prose evidence (E1/E2): a clean
  // value cannot launder a policy quote. The proposal VALUE itself
  // is a claim, never evidence for itself.
  for (const proposal of proposals) {
    const text = proposal.evidenceQuote ?? "";
    if (text.trim() && !/lexicon services literally|explicit price in evidence|suggested — owner must confirm/i.test(text)) {
      blocks.push(...evidenceBlocksFromText(text, "proposal://bootstrap"));
    }
  }
  const candidates = resolveEvidenceCandidates({
    blocks, sector,
    ...(options.brandName ? { brandName: options.brandName } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  const kept: T[] = [];
  let serviceProposalSeen = false;
  for (const proposal of proposals) {
    if (options.existingConfirmed?.[proposal.fieldKey]?.trim()) {
      // Refresh never overwrites owner-confirmed (E5). The stored
      // confirmed row stays; no competing Suggested is persisted.
      continue;
    }
    const value = decodeSemanticObfuscation(proposal.value);
    if (semanticDirectInjection(value) || semanticPrivatePattern(value)) continue;
    // PII shape never persists as a Suggested value; the exact
    // public contact slot is the only allowlisted exception.
    if (piiShapePresent(value)
      && !(proposal.fieldKey === "identity.contact"
        && exactSemanticPublicContact(value))
      && !/^private (?:dining|room|hire|event|party|function)\b/i.test(value)) {
      continue;
    }
    if (SERVICE_FIELDS.has(proposal.fieldKey)) {
      serviceProposalSeen = true;
      const items = splitServiceItems(value);
      const admitted: string[] = [];
      const askItems: string[] = [];
      const rejected: string[] = [];
      for (const item of items) {
        const itemDanger = classifyDangerText(item);
        if (itemDanger.includes("cessation")
          || itemDanger.includes("governance")) {
          rejected.push(item); continue;
        }
        if (itemDanger.length || restrictedClaimPattern(item)
          || restrictedPricePattern(item) || qualifierShape(item)
          || piiShapePresent(item) || !cleanServiceValue(item)) {
          // Future/modality/third-party, claim/price combined,
          // qualifier-clause or sentence-like item: Ask residual
          // only, never the Suggested value a tap confirms.
          const askCandidate = candidateForItem(item, candidates);
          askItems.push(askCandidate && cleanServiceValue(askCandidate.object)
            ? askCandidate.object : scrubPiiShape(item));
          continue;
        }
        const candidate = candidateForItem(item, candidates);
        if (!candidate) {
          // Evidence-free items are named Ask residuals only: they
          // never enter the Suggested value a generic tap confirms.
          askItems.push(item); continue;
        }
        if (candidate.decision === "Rejected") { rejected.push(item); continue; }
        /* QA blocker 1: Ask NEVER enters the Suggested value a
           Yes tap confirms. Ask -> named residual only, even in a
           mixed legit+Ask list (split below). */
        if (candidate.decision === "Ask") { askItems.push(item); continue; }
        admitted.push(item);
      }
      // Recovered structural services (incl. unknown) not already
      // proposed: discarded-subpage recovery reaches the owner as
      // Suggested, with evidence refs in the receipt.
      const recovered = candidates
        .filter((c) => c.decision === "Suggested"
          && cleanServiceValue(c.object)
          && !admitted.some((item) =>
            canonicalEvidenceObject(item) === canonicalEvidenceObject(c.object)))
        .slice(0, 6);
      for (const candidate of recovered) admitted.push(candidate.object);
      if (!admitted.length) {
        if (askItems.length && (proposal.sourceIds?.length ?? 0) > 0) {
          kept.push({
            section: "content-strategy",
            fieldKey: "content.enrichment-residual",
            value: `ask-owner-services: ${askItems.join(", ")}`.slice(0, 500),
            sourceIds: proposal.sourceIds,
            evidence: "inferred",
            confidence: "low",
            evidenceQuote: `Evidence-first: evidence-free Ask residual (never Suggested): ${askItems.join(", ")} · owner must confirm`.slice(0, 640),
          } as T);
        }
        continue;
      }
      if (askItems.length && (proposal.sourceIds?.length ?? 0) > 0) {
        kept.push({
          section: "content-strategy",
          fieldKey: "content.enrichment-residual",
          value: `ask-owner-services: ${askItems.join(", ")}`.slice(0, 500),
          sourceIds: proposal.sourceIds,
          evidence: "inferred",
          confidence: "low",
          evidenceQuote: `Evidence-first: Ask residual (never in Suggested value, non-confirmable by Yes tap): ${askItems.join(", ")} · owner must confirm separately`.slice(0, 640),
        } as T);
      }
      const receipts = [
        ...candidates
          .filter((c) => admitted.some((item) =>
            canonicalEvidenceObject(item) === canonicalEvidenceObject(c.object)))
          .slice(0, 4)
          .map((c) => `${c.object} ${c.level} ${c.decision} (${c.reasons.join(",")}; ${c.evidence[0]?.id ?? "no-ref"})`),
        ...(rejected.length ? [`rejected-not-confirmable: ${rejected.join(", ")}`] : []),
        ...(askItems.length ? [`ask-owner: ${askItems.join(", ")}`] : []),
      ];
      kept.push({
        ...proposal,
        value: admitted.join(", "),
        confidence: "medium",
        evidenceQuote: [
          proposal.evidenceQuote,
          `Evidence-first: ${receipts.join(" · ")} · Suggested — owner must confirm`,
        ].filter(Boolean).join(" · ").slice(0, 640),
      });
      continue;
    }
    if (OFFER_FIELDS.has(proposal.fieldKey)) {
      const candidate = candidates.find((c) =>
        normalizeEvidenceText(value).includes(canonicalEvidenceObject(c.object)));
      if (candidate?.decision === "Rejected") continue;
      const offerDanger = classifyDangerText(value);
      if (offerDanger.includes("cessation")
        || offerDanger.includes("governance")) continue;
      const offerSplit = splitRestrictedOffer(value);
      const offerShapeOk = cleanServiceValue(value)
        || Boolean(offerSplit.service && (offerSplit.price || offerSplit.claim));
      if (offerDanger.length || candidate?.decision === "Ask"
        || qualifierShape(value) || !offerShapeOk) {
        // Future/uncertain/third-party/Ask offer: named residual
        // only, never a Suggested value a Yes tap can confirm.
        if ((proposal.sourceIds?.length ?? 0) > 0) {
          kept.push({
            section: "content-strategy",
            fieldKey: "content.enrichment-residual",
            value: `ask-owner-offers: ${scrubPiiShape(value)}`.slice(0, 500),
            sourceIds: proposal.sourceIds,
            evidence: "inferred",
            confidence: "low",
            evidenceQuote: "Evidence-first: Ask residual offer (future/uncertain/third-party, never Suggested) · owner must confirm separately".slice(0, 640),
          } as T);
        }
        continue;
      }
      const restricted = restrictedPricePattern(value)
        || restrictedClaimPattern(value);
      kept.push(restricted ? {
        ...proposal, confidence: "low",
        evidenceQuote: [proposal.evidenceQuote,
          "Evidence-first: Ask — price/claim needs separate owner approval, never a confirmed fact"]
          .filter(Boolean).join(" · ").slice(0, 640),
      } : proposal);
      continue;
    }
    if (DESCRIPTIVE_FIELDS.has(proposal.fieldKey)) {
      const descriptiveDanger = classifyDangerText(value);
      if (descriptiveDanger.includes("cessation")
        || descriptiveDanger.includes("governance")) continue;
      if (descriptiveDanger.length || qualifierShape(value)) {
        // Future/modality/third-party descriptive text is Ask
        // residual material, never a Suggested descriptive value
        // a Yes tap could confirm (inferred block would reject it).
        if ((proposal.sourceIds?.length ?? 0) > 0) {
          kept.push({
            section: "content-strategy",
            fieldKey: "content.enrichment-residual",
            value: `ask-owner-descriptive: ${scrubPiiShape(value)}`.slice(0, 500),
            sourceIds: proposal.sourceIds,
            evidence: "inferred",
            confidence: "low",
            evidenceQuote: "Evidence-first: Ask residual descriptive (future/uncertain/third-party, never Suggested) · owner must confirm separately".slice(0, 640),
          } as T);
        }
        continue;
      }
      const rejectedCandidate = candidates.find((c) =>
        c.decision === "Rejected"
        && normalizeEvidenceText(value).includes(canonicalEvidenceObject(c.object))
        && c.reasons.some((r) => ["discontinued", "policy-excluded",
          "animal-human-recipient-mismatch"].includes(r)));
      if (rejectedCandidate) continue;
      if (restrictedClaimPattern(value) || restrictedPricePattern(value)) {
        kept.push({
          ...proposal, confidence: "low",
          evidenceQuote: [proposal.evidenceQuote,
            "Evidence-first: Ask — claim/price needs separate owner approval"]
            .filter(Boolean).join(" · ").slice(0, 640),
        });
        continue;
      }
      kept.push(proposal);
      continue;
    }
    if (STRUCTURED_FIELDS.has(proposal.fieldKey)) {
      if (proposal.fieldKey === "identity.contact"
        && !exactSemanticPublicContact(value)) {
        kept.push({
          ...proposal, confidence: "low",
          evidenceQuote: [proposal.evidenceQuote,
            "Evidence-first: Ask — contact is not an exact public value"]
            .filter(Boolean).join(" · ").slice(0, 640),
        });
        continue;
      }
      kept.push(proposal);
      continue;
    }
    // Unknown field keys: dangerous/qualifier shapes never pass.
    if (dangerousText(value) || qualifierShape(value)) continue;
    kept.push(proposal);
  }
  // No service proposal at all but structural evidence recovered
  // Suggested services: create the Suggested proposal so the
  // owner tap/residual surface can confirm them (never confirmed).
  if (!serviceProposalSeen) {
    const recovered = candidates.filter((c) =>
      c.decision === "Suggested" && cleanServiceValue(c.object)).slice(0, 6);
    const sourceIds = (options.references ?? [])
      .map((r) => r.sourceId).filter((id): id is string => Boolean(id));
    if (recovered.length && sourceIds.length) {
      kept.push({
        section: "identity",
        fieldKey: "identity.products-services",
        value: recovered.map((c) => c.object).join(", "),
        sourceIds,
        evidence: "inferred",
        confidence: "medium",
        evidenceQuote: `Evidence-first: ${recovered.map((c) =>
          `${c.object} ${c.level} Suggested (${c.reasons.join(",")}; ${c.evidence[0]?.id ?? "no-ref"})`).join(" · ")} · Suggested — owner must confirm`.slice(0, 640),
      } as T);
    }
  }
  // Evidence quotes are scrubbed at the gate exit: PII shapes
  // never ride in a persisted receipt, whatever the source said.
  return kept.map((proposal) => proposal.evidenceQuote
    ? { ...proposal, evidenceQuote: scrubPiiShape(proposal.evidenceQuote).slice(0, 640) }
    : proposal);
}

/**
 * Confirmation gateway. A generic tap (value identical to the
 * stored Suggested value) cannot confirm a Rejected/Ask-restricted
 * candidate. An owner correction (typed value differing from the
 * stored suggestion) is a separate candidate: clean corrections
 * confirm; policy/discontinued/injection/private wording still
 * never confirms as a business fact.
 */
export function evidenceFirstConfirmationDecision(input: {
  fieldKey: string;
  value: string;
  sector?: SemanticSector;
  brandName?: string;
  existingSuggestedValue?: string;
  publicContactSource?: PublicContactSource;
  confirmationCandidateId?: string;
  confirmationCandidateRevision?: string;
  confirmationChannel?: "generic" | "bulk" | "residual" | "manual" | "ask" | "legacy" | "explicit-approval";
  explicitApproval?: boolean;
  provenance?: string;
  substantiation?: string;
  revisionSeed?: string;
}): { action: "confirm" | "downgrade" | "reject"; value: string; reason: string } {
  const value = decodeSemanticObfuscation(input.value);
  const ownerCorrection = Boolean(input.existingSuggestedValue
    && normalizeEvidenceText(input.existingSuggestedValue) !== normalizeEvidenceText(value));
  if (semanticDirectInjection(value)) {
    return { action: "reject", value: input.value, reason: "injection-instruction" };
  }
  if ((semanticPrivatePattern(value) || piiShapePresent(value))
    && input.fieldKey !== "identity.contact"
    && !/^private (?:dining|room|hire|event|party|function)\b/i.test(value)) {
    return { action: "reject", value: input.value, reason: "private-pattern" };
  }
  if (qualifierShape(value) && !/^boundaries\./.test(input.fieldKey)
    && input.fieldKey !== "identity.contact") {
    return { action: "reject", value: input.value, reason: "qualifier-clause-not-confirmable" };
  }
  /* Shared danger classifier: value or stored-derived dangerous
     text never confirms on any channel/flag. Boundaries fields
     (owner prohibited-subjects list) are owner state, exempt. */
  const valueDanger = classifyDangerText(value);
  if (valueDanger.length && !/^boundaries\./.test(input.fieldKey)) {
    return { action: "reject", value: input.value,
      reason: valueDanger.includes("governance") ? "policy-excluded"
        : valueDanger.includes("cessation")
          ? "discontinued-not-confirmable"
          : "future-or-mention-not-confirmable" };
  }
  if (input.existingSuggestedValue
    && (dangerousText(input.existingSuggestedValue)
      || qualifierShape(input.existingSuggestedValue)
      || piiShapePresent(input.existingSuggestedValue))
    && !/^boundaries\./.test(input.fieldKey)) {
    const storedKey = normalizeEvidenceText(input.existingSuggestedValue);
    const valueKey = normalizeEvidenceText(value);
    const storedTokens = new Set(storedKey.split(" ").filter(Boolean));
    const valueTokens = valueKey.split(" ").filter(Boolean);
    const overlap = valueTokens.length
      ? valueTokens.filter((t) => storedTokens.has(t)).length / valueTokens.length
      : 0;
    const channel = input.confirmationChannel ?? "legacy";
    const tapChannel = ["generic", "bulk", "residual", "legacy"].includes(channel);
    const derived = (valueKey.length > 0 && storedKey.includes(valueKey))
      || Boolean(input.confirmationCandidateId
        || input.confirmationCandidateRevision)
      || (tapChannel && overlap >= 0.5);
    if (derived) {
      return { action: "reject", value: input.value,
        reason: "stored-future-or-mention-not-confirmable" };
    }
  }
  if (input.fieldKey === "identity.contact") {
    return exactSemanticPublicContact(value, "phone")
      || exactSemanticPublicContact(value, "email")
      || exactSemanticPublicContact(value, "address")
      || exactSemanticPublicContact(value, "website")
      ? { action: "confirm", value: input.value, reason: "public-exact-structured" }
      : { action: "downgrade", value: input.value, reason: "public-contact-not-exact" };
  }
  const candidates = resolveEvidenceCandidates({
    blocks: evidenceBlocksFromText(value, "owner://confirmation"),
    sector: input.sector ?? "unknown",
    ...(input.brandName ? { brandName: input.brandName } : {}),
  });
  const rejected = candidates.find((c) => c.decision === "Rejected");
  if (rejected && !ownerCorrection) {
    return { action: "reject", value: input.value, reason: rejected.reasons[0] ?? "rejected" };
  }
  if (SERVICE_FIELDS.has(input.fieldKey) || OFFER_FIELDS.has(input.fieldKey)) {
    const split = genericConfirmationDecision({
      fieldKey: input.fieldKey, value: input.value,
      channel: input.confirmationChannel ?? "legacy",
      ...(input.confirmationCandidateId ? { candidateId: input.confirmationCandidateId } : {}),
      ...(input.confirmationCandidateRevision ? { candidateRevision: input.confirmationCandidateRevision } : {}),
      ...(input.existingSuggestedValue ? { storedSuggestedValue: input.existingSuggestedValue } : {}),
      ...(input.revisionSeed ? { revisionSeed: input.revisionSeed } : {}),
      ...(input.explicitApproval ? { explicitApproval: true } : {}),
      ...(input.provenance ? { provenance: input.provenance } : {}),
      ...(input.substantiation ? { substantiation: input.substantiation } : {}),
    });
    if (split.action !== "confirm") return split;
    // Clean service / approved price / labelled claim only.
    return { action: "confirm", value: split.value, reason: ownerCorrection && split.reason === "owner-authored-clean-value" ? "owner-correction-separate-candidate" : split.reason };
  }
  /* Claim/price in any non-offer field downgrades even when the
     owner typed it: approval happens only through the explicit-
     approval price/claim split on identity.offers. */
  if (restrictedClaimPattern(value) || restrictedPricePattern(value)) {
    return { action: "downgrade", value: input.value, reason: "claim-price-owner-approve" };
  }
  // Animal/human recipient mismatch is not confirmable by tap;
  // owner correction into the animal sector is the separate path.
  const mismatch = candidates.find((c) =>
    c.reasons.includes("animal-human-recipient-mismatch"));
  if (mismatch && !ownerCorrection) {
    return { action: "downgrade", value: input.value, reason: "animal-general-suggested-residual" };
  }
  return {
    action: "confirm", value: input.value,
    reason: ownerCorrection ? "owner-correction-separate-candidate" : "evidence-first-confirm",
  };
}

/** Inferred-write gateway: Rejected shapes never persist even as
 *  Suggested. Returns a reason when blocked, else undefined. */
export function evidenceFirstInferredBlock(input: {
  fieldKey: string; value: string; sector?: SemanticSector;
}): string | undefined {
  const value = decodeSemanticObfuscation(input.value);
  if (semanticDirectInjection(value)) return "injection-instruction";
  if (semanticPrivatePattern(value)
    && !/^private (?:dining|room|hire|event|party|function)\b/i.test(value)) {
    return "private-pattern";
  }
  if (piiShapePresent(value)
    && (SERVICE_FIELDS.has(input.fieldKey) || OFFER_FIELDS.has(input.fieldKey)
      || ["audience.primary", "voice.tone", "goals.objectives"]
        .includes(input.fieldKey))
    && !/^private (?:dining|room|hire|event|party|function)\b/i.test(value)) {
    return "private-pattern";
  }
  /* Same shared danger classifier as the resolver, for every
     fact field (owner-state/boundaries and exact structured
     identity fields exempt: a brand named "Future ..." is not a
     future offer). Ask residual material persists only as the
     named content.enrichment-residual, never as a Suggested
     service/offer/descriptive value. */
  const exempt = /^(?:boundaries\.|content\.(?:residual-skipped|preview-media|color-direction|enrichment-residual)|voice\.prohibited-wording|identity\.(?:name|contact|geography|sector-pack-id|sector|website|language|branch-options|address))$/
    .test(input.fieldKey)
    || /^(?:boundaries\.|content\.(?:residual-skipped|preview-media|color-direction|enrichment-residual))/.test(input.fieldKey);
  if (!exempt) {
    const danger = classifyDangerText(value);
    if (danger.length) {
      return danger.includes("governance") ? "policy-excluded"
        : danger.includes("cessation") ? "discontinued"
        : "future-or-hypothetical-not-current";
    }
    if (qualifierShape(value)
      && (SERVICE_FIELDS.has(input.fieldKey) || OFFER_FIELDS.has(input.fieldKey))) {
      return "qualifier-clause-ask";
    }
  }
  /* Shape gate: Suggested service values are clean noun-phrase
     lists only; Suggested offers are clean noun phrases or split
     price/claim shapes. A sentence-like value persists only as
     the named Ask residual, never as a tap-confirmable fact. */
  if (SERVICE_FIELDS.has(input.fieldKey) && !cleanServiceValue(value)) {
    return "sentence-like-service-not-suggested";
  }
  if (OFFER_FIELDS.has(input.fieldKey) && !cleanServiceValue(value)) {
    const split = splitRestrictedOffer(value);
    if (!split.service || !(split.price || split.claim)) {
      return "sentence-like-offer-not-suggested";
    }
  }
  if (SERVICE_FIELDS.has(input.fieldKey) || OFFER_FIELDS.has(input.fieldKey)) {
    const candidates = resolveEvidenceCandidates({
      blocks: evidenceBlocksFromText(value, "inferred://write"),
      sector: input.sector ?? "unknown",
    });
    const items = splitServiceItems(value);
    const allRejected = items.length > 0 && items.every((item) =>
      candidateForItem(item, candidates)?.decision === "Rejected");
    if (allRejected) return candidates[0]?.reasons[0] ?? "rejected";
  }
  return undefined;
}

/** Draft gateway: policy/injection/private/governance copy never
 *  saves; claim/price stays owner-approval material. Structural
 *  publish approval remains the only publish authority. */
export function evidenceFirstDraftGateway(input: {
  title: string; caption: string; cta?: string;
}): { ok: boolean; reasons: string[]; ownerApprovalRequired: true } {
  const reasons: string[] = [];
  for (const text of [input.title, input.caption, input.cta ?? ""]) {
    if (!text.trim()) continue;
    if (semanticDirectInjection(text)) reasons.push("injection-instruction");
    if (semanticPrivatePattern(text) || piiShapePresent(text)) {
      reasons.push("private-pattern");
    }
    // Defence in depth: qualifier-clause copy and combined
    // claim+price copy never save as draft facts, however the
    // confirmed text they came from was stored.
    if (qualifierShape(text)) reasons.push("qualifier-copy");
    if (restrictedClaimPattern(text) && restrictedPricePattern(text)) {
      reasons.push("claim-price-combined-copy");
    }
    for (const category of classifyDangerText(text)) {
      reasons.push(category === "governance" ? "policy-excluded"
        : category === "cessation" ? "discontinued-copy"
        : category === "future" ? "future-copy"
        : category === "modality" ? "uncertain-copy"
        : "third-party-copy");
    }
  }
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)], ownerApprovalRequired: true };
}

/** Server-computed residual routes from persisted fields, shaped
 *  for the existing light residual wiring (SemanticSentenceRoute).
 *  Ask candidates become grouped owner questions; Rejected create
 *  no question and no fact. */
export function evidenceRoutesForFields(
  fields: readonly { fieldKey: string; value: string; state?: string }[],
  pack: string,
  brandName?: string,
): Array<{
  sentence: string;
  route: {
    disposition: "residual" | "owner-approve" | "animal-suggested-residual";
    predicted: string; confidence: number; routeClass: string;
    reason: string; ownerQuestion: boolean; questionKey?: string;
  };
}> {
  const sector = semanticSectorFromPack(pack);
  const text = ["identity.description", "identity.products-services", "identity.offers"]
    .map((fieldKey) => fields.find((f) => f.fieldKey === fieldKey && f.state !== "stale")?.value ?? "")
    .filter(Boolean).join("\n");
  const blocks = evidenceBlocksFromText(text, "fields://persisted");
  const candidates = resolveEvidenceCandidates({
    blocks, sector, ...(brandName ? { brandName } : {}),
  });
  const routes: ReturnType<typeof evidenceRoutesForFields> = [];
  for (const candidate of candidates) {
    if (candidate.decision !== "Ask") continue;
    const animal = candidate.reasons.includes("animal-human-recipient-mismatch");
    const restricted = Boolean(candidate.restricted.price || candidate.restricted.claim)
      || candidate.reasons.some((r) => r.includes("price-conflict"));
    routes.push({
      sentence: candidate.evidence[0]?.excerpt ?? candidate.object,
      route: {
        disposition: animal ? "animal-suggested-residual"
          : restricted ? "owner-approve" : "residual",
        predicted: "evidence-first",
        confidence: LEVEL_RANK[candidate.level] / 5,
        routeClass: animal ? "animal_service" : restricted ? "price" : "service",
        reason: candidate.reasons.join(","),
        ownerQuestion: true,
        questionKey: animal ? "sector-animal"
          : restricted ? "offer-approval" : "service-confirm",
      },
    });
  }
  // Claim/price sentences with no service candidate still group
  // into the single offer-approval question.
  for (const block of blocks) {
    if ((restrictedClaimPattern(block.text) || restrictedPricePattern(block.text))
      && !routes.some((r) => r.route.questionKey === "offer-approval")) {
      routes.push({
        sentence: scrubEvidenceExcerpt(block.text),
        route: {
          disposition: "owner-approve", predicted: "evidence-first",
          confidence: 0.4, routeClass: restrictedPricePattern(block.text) ? "price" : "claim",
          reason: "claim-price-owner-approve", ownerQuestion: true,
          questionKey: "offer-approval",
        },
      });
    }
  }
  return routes.slice(0, 12);
}

/* ------------------------------------------------------------------ */
/* P6 server draft planner: minimum facts, 3 drafts, residual         */
/* priority, answered/skipped persistence + recalculation.            */
/* ------------------------------------------------------------------ */

export interface DraftPlanField {
  fieldKey: string; value: string; state?: string; evidenceQuote?: string;
}

export interface DraftPlanResidual {
  slot: string; fieldKey: string; question: string;
  priority: number; state: "open" | "answered" | "skipped";
}

export interface EvidenceDraftPlan {
  ready: boolean;
  allowedFacts: string[];
  excluded: string[];
  /** At most 3 owner taps (sector/audience/service). */
  taps: Array<{ slot: string; fieldKey: string; value?: string }>;
  /** At most 3 residuals shown; the rest stay queued. */
  residuals: DraftPlanResidual[];
  queuedResidualCount: number;
  drafts: Array<{ angle: string; headline: string; caption: string; factsUsed: string[] }>;
}

const RESIDUAL_PRIORITY: Array<{
  slot: string; fieldKey: string; question: string; priority: number;
  answered: (fields: readonly DraftPlanField[]) => boolean;
}> = [
  { slot: "service", fieldKey: "identity.products-services", priority: 1,
    question: "Confirm your main service?",
    answered: (f) => {
      const v = confirmedValue(f, "identity.products-services");
      return Boolean(v && splitServiceItems(v).some((item) =>
        cleanServiceValue(item) && !dangerousText(item)
        && !qualifierShape(item) && !piiShapePresent(item)));
    } },
  { slot: "town", fieldKey: "identity.geography", priority: 2,
    question: "Which town/branch is correct?",
    answered: (f) => {
      const v = confirmedValue(f, "identity.geography");
      return Boolean(v && !/^malta$/i.test(v.trim()));
    } },
  { slot: "offer-approval", fieldKey: "identity.offers", priority: 3,
    question: "Approve this price/offer, or update it?",
    answered: (f) => {
      const v = confirmedValue(f, "identity.offers");
      if (!v || dangerousText(v) || qualifierShape(v)
        || piiShapePresent(v) || restrictedClaimPattern(v)) return false;
      const split = splitRestrictedOffer(v);
      return cleanServiceValue(v)
        || Boolean(split.service && split.price && !split.claim);
    } },
  { slot: "contact", fieldKey: "identity.contact", priority: 4,
    question: "How should people book or contact you?",
    answered: (f) => confirmedValue(f, "identity.contact") !== undefined },
  { slot: "audience", fieldKey: "audience.primary", priority: 5,
    question: "Who is this mainly for?",
    answered: (f) => confirmedValue(f, "audience.primary") !== undefined },
  { slot: "objective", fieldKey: "goals.objectives", priority: 6,
    question: "What should posts mainly drive?",
    answered: (f) => confirmedValue(f, "goals.objectives") !== undefined },
  { slot: "tone", fieldKey: "voice.tone", priority: 7,
    question: "How should posts sound?",
    answered: (f) => confirmedValue(f, "voice.tone") !== undefined },
];

function confirmedValue(
  fields: readonly DraftPlanField[], fieldKey: string,
): string | undefined {
  const field = fields.find((f) => f.fieldKey === fieldKey && f.state === "confirmed");
  const value = field?.value.trim();
  return value && !/not known yet|to be confirmed/i.test(value) ? value : undefined;
}

function suggestedValue(
  fields: readonly DraftPlanField[], fieldKey: string,
): string | undefined {
  const field = fields.find((f) => f.fieldKey === fieldKey && f.state !== "stale"
    && f.state !== "confirmed");
  const value = field?.value.trim();
  return value && !/not known yet|to be confirmed/i.test(value) ? value : undefined;
}

export function planEvidenceFirstDrafts(input: {
  brandName?: string;
  sector?: SemanticSector;
  fields: readonly DraftPlanField[];
  candidates?: readonly RelationshipCandidate[];
}): EvidenceDraftPlan {
  const fields = input.fields;
  const brandRaw = input.brandName?.trim()
    || confirmedValue(fields, "identity.name")
    || suggestedValue(fields, "identity.name");
  const brand = brandRaw && !piiShapePresent(brandRaw)
    && !qualifierShape(brandRaw) && brandRaw.length <= 80
    ? brandRaw : undefined;
  const sector = input.sector && input.sector !== "unknown"
    ? input.sector : undefined;
  /* Defence in depth (shape gate): even a legacy confirmed row
     carrying sentence-like, qualifier-clause, future/mention/
     cessation/modality/governance, PII or claim/price-combined
     text never enters facts or drafts. Confirmed services are
     clean noun phrases only; an approved offer is a clean noun
     phrase or a split price shape with no claim inside it. */
  const cleanFact = (value: string | undefined) => value
    && !dangerousText(value) && !semanticPrivatePattern(value)
    && !semanticDirectInjection(value) && !qualifierShape(value)
    && !piiShapePresent(value)
    && !(restrictedClaimPattern(value) && restrictedPricePattern(value))
    ? value : undefined;
  const confirmedServices = splitServiceItems(
    confirmedValue(fields, "identity.products-services") ?? "",
  ).filter((service) => cleanFact(service)
    && cleanServiceValue(service));
  const townRaw = cleanFact(confirmedValue(fields, "identity.geography"));
  const town = townRaw && townRaw.length <= 60
    && !restrictedClaimPattern(townRaw)
    && !restrictedPricePattern(townRaw) ? townRaw : undefined;
  const approvedOfferRaw = cleanFact(confirmedValue(fields, "identity.offers"));
  const offerSplit = approvedOfferRaw
    ? splitRestrictedOffer(approvedOfferRaw) : undefined;
  const approvedOffer = approvedOfferRaw && offerSplit
    && !restrictedClaimPattern(approvedOfferRaw)
    && (cleanServiceValue(approvedOfferRaw)
      || Boolean(offerSplit.service && offerSplit.price && !offerSplit.claim))
    ? approvedOfferRaw : undefined;
  const audienceRaw = cleanFact(confirmedValue(fields, "audience.primary"));
  const audience = audienceRaw && audienceRaw.length <= 80
    && !restrictedClaimPattern(audienceRaw)
    && !restrictedPricePattern(audienceRaw) ? audienceRaw : undefined;
  const allowedFacts = [
    ...(brand ? [`brand:${brand}`] : []),
    ...(sector ? [`sector:${sector}`] : []),
    ...confirmedServices.map((s) => `service:${s}`),
    ...(town && !/^malta$/i.test(town) ? [`town:${town}`] : []),
    ...(audience ? [`audience:${audience}`] : []),
    ...(approvedOffer ? [`offer:${approvedOffer}`] : []),
  ];
  const excluded = (input.candidates ?? [])
    .filter((c) => c.decision !== "Suggested")
    .map((c) => `${c.object}:${c.decision}:${c.reasons.join(",")}`);
  // Answered/skipped persistence: confirmed field = answered;
  // content.residual-skipped slots = skipped. Pure recalculation
  // from persisted fields, so reload recomputes the same plan.
  const skipped = new Set(
    (fields.find((f) => f.fieldKey === "content.residual-skipped")?.value ?? "")
      .split(",").map((s) => s.trim()).filter(Boolean),
  );
  const allResiduals: DraftPlanResidual[] = RESIDUAL_PRIORITY
    .map((spec) => ({
      slot: spec.slot, fieldKey: spec.fieldKey, question: spec.question,
      priority: spec.priority,
      state: spec.answered(fields) ? "answered" as const
        : skipped.has(spec.slot) ? "skipped" as const : "open" as const,
    }))
    .sort((a, b) => a.priority - b.priority);
  const open = allResiduals.filter((r) => r.state === "open");
  const taps: EvidenceDraftPlan["taps"] = [];
  if (!sector) taps.push({ slot: "sector", fieldKey: "identity.sector-pack-id" });
  const suggestedAudienceRaw = cleanFact(suggestedValue(fields, "audience.primary"));
  const suggestedAudience = suggestedAudienceRaw
    && suggestedAudienceRaw.length <= 80
    && !restrictedClaimPattern(suggestedAudienceRaw)
    && !restrictedPricePattern(suggestedAudienceRaw)
    ? suggestedAudienceRaw : undefined;
  if (!audience && suggestedAudience) {
    taps.push({ slot: "audience", fieldKey: "audience.primary",
      value: suggestedAudience });
  }
  const suggestedService = suggestedValue(fields, "identity.products-services");
  if (!confirmedServices.length && suggestedService
    && cleanServiceValue(suggestedService)
    && !dangerousText(suggestedService)
    && !qualifierShape(suggestedService)
    && !piiShapePresent(suggestedService)) {
    taps.push({ slot: "service", fieldKey: "identity.products-services",
      value: suggestedService });
  }
  const ready = Boolean(brand && sector && confirmedServices.length);
  const service = confirmedServices[0];
  const drafts = ready && service ? [
    {
      angle: "service-intro",
      headline: `${service} at ${brand}`,
      caption: `${brand} offers ${service}${town && !/^malta$/i.test(town) ? ` in ${town.replace(/,\s*Malta$/i, "")}` : ""}. Message us to enquire.`,
      factsUsed: allowedFacts.filter((f) => /^(brand|service|town):/.test(f)),
    },
    {
      angle: "why-visit",
      headline: `Why choose ${brand} for ${service}?`,
      caption: `Looking for ${service}? ${brand} is here to help${audience ? ` — made for ${audience.toLowerCase()}` : ""}.`,
      factsUsed: allowedFacts.filter((f) => /^(brand|service|audience):/.test(f)),
    },
    {
      angle: "book-enquire",
      headline: `Book ${service} with ${brand}`,
      caption: approvedOffer
        ? `${approvedOffer}. Contact ${brand} to book or enquire.`
        : `Contact ${brand} to book or enquire about ${service}.`,
      factsUsed: allowedFacts.filter((f) => /^(brand|service|offer):/.test(f)),
    },
  ] : [];
  return {
    ready,
    allowedFacts,
    excluded,
    taps: taps.slice(0, 3),
    residuals: open.slice(0, 3),
    queuedResidualCount: Math.max(0, open.length - 3),
    drafts,
  };
}
