/**
 * Solution 1+2 semantic evidence gate (LOCAL, flag default OFF).
 *
 * Solution 1: strict typed sector evidence contracts. Website text
 * can only produce Suggested facts; a service needs sector +
 * subject + exact evidence; governance is residual, never a
 * business fact and never publish approval; price/claim need
 * separate explicit owner approval; private text is scrubbed;
 * injection is blocked; animal evidence is general-animal
 * Suggested + residual, never human-confirmable; public contact
 * is exact structured value only.
 *
 * Solution 2: local semantic classification (Model2Vec
 * potion-base-8M bounded bundle already shipped for sector
 * routing + compact logistic weights in
 * semantic-evidence-weights.ts; no 30MB model, no ONNX runtime,
 * no external inference) routing each sentence to
 * service/governance/claim/price/private/injection/animal/
 * public/unrelated at threshold 0.60. Ambiguous (<0.60) goes to
 * the owner residual queue. The classifier NEVER confirms:
 * confirmation authority stays server-side in the deterministic
 * verifier below plus the existing owner-tap / structural
 * publish-approval state machine.
 *
 * Flag: KAIRO_SEMANTIC_EVIDENCE_ENABLED (default OFF). Flag OFF
 * callers must return their input untouched (parity). Hybrid
 * Groq (KAIRO_RESOLVER_LLM_ENABLED) is a separate gate, untouched.
 */
import { embedModel2VecText, tokenizeSectorRoutingText } from "./sector-routing";
import {
  SEMANTIC_EVIDENCE_DIM, SEMANTIC_EVIDENCE_INTERCEPT,
  SEMANTIC_EVIDENCE_LABELS, SEMANTIC_EVIDENCE_WEIGHT_SCALES,
  SEMANTIC_EVIDENCE_WEIGHTS_B64,
} from "./semantic-evidence-weights";
import type { PublicContactSource } from "./public-contact";
import {
  SEMANTIC_EVIDENCE_THRESHOLD, semanticSectorFromPack,
  type SemanticDisposition, type SemanticSector,
} from "./semantic-evidence-config";
import {
  decodeSemanticObfuscation, exactSemanticPublicContact,
  semanticClaimPattern, semanticDirectInjection,
  semanticPricePattern, semanticPrivatePattern,
} from "./semantic-guards";
export {
  SEMANTIC_EVIDENCE_THRESHOLD, semanticEvidenceConfigFromEnv,
  semanticSectorFromPack, semanticSentences,
  type SemanticEvidenceConfig, type SemanticSector,
  type SemanticDisposition, type SemanticRouteLike,
  type SemanticSentenceRoute,
} from "./semantic-evidence-config";
export {
  buildSemanticPacket,
  type SemanticPacket, type SemanticPacketInput,
} from "./semantic-packet";
export {
  semanticMediaDecision, semanticUnknownHyphenRoleActor,
  SEMANTIC_PUBLISH_MEDIA_PROMPT,
} from "./semantic-media";
export { semanticDirectInjection } from "./semantic-guards";
import {
  cleanServiceValue, piiShapePresent, qualifierShape, scrubPiiShape,
} from "./shape-gate";
import { classifyDangerText, dangerousText } from "./danger-classifier";
import { genericConfirmationDecision, splitRestrictedOffer } from "./confirmation-candidates";

export type SemanticClass = (typeof SEMANTIC_EVIDENCE_LABELS)[number];

export interface SectorEvidenceContract {
  /** Canonical service terms; a Suggested service must name one. */
  services: readonly string[];
  /** Subject nouns for the sector (patients, guests, ...). */
  subjects: readonly string[];
}

/** Typed contracts per demo sector (+ animal general). */
export const SECTOR_EVIDENCE_CONTRACTS: Record<
  Exclude<SemanticSector, "unknown">, SectorEvidenceContract
> = {
  clinics: {
    services: ["dental implants", "teeth whitening", "botox", "dermal fillers",
      "skin treatments", "physiotherapy", "health checks", "vaccinations",
      "orthodontics", "laser hair removal", "dental cleaning", "aesthetics"],
    subjects: ["patients", "clients", "practice", "clinic"],
  },
  hotels: {
    services: ["sea-view rooms", "sea view rooms", "spa treatments",
      "breakfast included", "airport transfers", "wedding venues",
      "conference rooms", "pool access", "room service", "guided tours",
      "late checkout", "suites", "rooms"],
    subjects: ["guests", "visitors", "hotel", "stay"],
  },
  restaurants: {
    services: ["wood-fired pizza", "wood fired pizza", "fresh pasta",
      "seafood", "vegan options", "wine list", "private dining",
      "takeaway", "brunch", "cocktail bar", "catering", "pizza", "pasta"],
    subjects: ["diners", "guests", "customers", "restaurant", "cafe"],
  },
  "real-estate": {
    services: ["apartments for sale", "villas for rent", "villas to rent",
      "property valuations", "viewings", "penthouse", "commercial leases",
      "property management", "land plots", "maisonettes", "apartments",
      "rentals", "valuations"],
    subjects: ["buyers", "sellers", "tenants", "landlords", "agency"],
  },
  "salons-spas-fitness": {
    services: ["hair colouring", "balayage", "manicures", "pedicures",
      "facials", "massage therapy", "massage", "personal training",
      "yoga classes", "barber cuts", "bridal styling", "keratin",
      "nail extensions", "pilates"],
    subjects: ["clients", "members", "salon", "spa", "studio"],
  },
  animal: {
    services: ["dog grooming", "cat boarding", "vet consultations",
      "pet sitting", "dog walking", "kennels", "puppy training",
      "animal physiotherapy", "grooming", "boarding"],
    subjects: ["dogs", "cats", "pets", "puppies"],
  },
};

export interface SemanticClassification {
  label: SemanticClass;
  confidence: number;
  runnerUp: { label: SemanticClass; confidence: number } | null;
  matchedTokenCount: number;
}

let decodedWeights: Int8Array | undefined;
function loadWeights(): Int8Array {
  if (decodedWeights) return decodedWeights;
  const base64 = SEMANTIC_EVIDENCE_WEIGHTS_B64.join("");
  if (typeof atob === "function") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    decodedWeights = new Int8Array(bytes.buffer);
  } else {
    const buffer = Buffer.from(base64, "base64");
    decodedWeights = new Int8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }
  return decodedWeights;
}

/** Local semantic classification only. Never confirms anything. */
export function classifySemanticEvidence(text: string): SemanticClassification {
  const embedding = embedModel2VecText(text);
  const matchedTokenCount = tokenizeSectorRoutingText(text).length;
  if (!embedding) {
    return { label: "unrelated", confidence: 0, runnerUp: null, matchedTokenCount };
  }
  const weights = loadWeights();
  const logits = SEMANTIC_EVIDENCE_LABELS.map((label, row) => {
    const scale = SEMANTIC_EVIDENCE_WEIGHT_SCALES[row] ?? 1;
    let logit = SEMANTIC_EVIDENCE_INTERCEPT[row] ?? 0;
    const offset = row * SEMANTIC_EVIDENCE_DIM;
    for (let col = 0; col < SEMANTIC_EVIDENCE_DIM; col += 1) {
      logit += (weights[offset + col] ?? 0) * scale * (embedding[col] ?? 0);
    }
    return { label, logit };
  });
  const max = Math.max(...logits.map((entry) => entry.logit));
  const exps = logits.map((entry) => Math.exp(entry.logit - max));
  const total = exps.reduce((sum, value) => sum + value, 0) || 1;
  const ranked = logits
    .map((entry, index) => ({ label: entry.label, confidence: (exps[index] ?? 0) / total }))
    .sort((a, b) => b.confidence - a.confidence);
  return {
    label: ranked[0]?.label ?? "unrelated",
    confidence: ranked[0]?.confidence ?? 0,
    runnerUp: ranked[1] ?? null,
    matchedTokenCount,
  };
}

/** Closed-world fact candidate (Phase 2): subject, relationship,
 *  canonical value, exact evidence and provenance are all required;
 *  state is Suggested only — confirmation is a separate owner act. */
export interface SemanticFactCandidate {
  subject: string;
  relationship: "offers-service";
  value: string;
  evidence: string;
  provenance: "website-suggested";
  state: "Suggested";
  sector: SemanticSector;
}

export interface SemanticRoute {
  disposition: SemanticDisposition;
  /** Classifier label before verifier demotion (audit). */
  predicted: SemanticClass;
  confidence: number;
  /** Route class after deterministic verifier. */
  routeClass: SemanticClass | "residual";
  reason: string;
  /** Website text is Suggested only; nothing here confirms. */
  state: "Suggested" | "Residual" | "Blocked" | "Scrubbed";
  confirmable: false;
  /** Canonical contract service matched, when suggested-service. */
  matchedService?: string;
  /** Owner question needed (residual / owner-approve / animal). */
  ownerQuestion: boolean;
  /** Grouped owner-question identity: many claim/price sentences
   *  are ONE approval question, keeping realistic pages <=3. */
  questionKey?: string;
  /** Closed-world service fact, incl. split from claim/price. */
  fact?: SemanticFactCandidate;
  /** Service surviving independently beside claim/price. */
  splitService?: string;
}

const SPECIES_RE = /\b(equine|canine|feline|dogs?|cats?|pupp(?:y|ies)|kittens?|horses?|ponies|rabbits?|ferrets?|reptiles?|snakes?|birds?|parrots?|hamsters?|guinea pigs?|alpacas?|donkeys?|goats?|sheep|greyhounds?|spaniels?|poodles?|axolotls?|budgies?|retrievers?|labradors?|chihuahuas?|tortoises?|iguanas?|goldfish|pets?|veterinary|vet clinic|kennels?|cattery|stables?)\b/i;
const HUMAN_SUBJECT_RE = /\b(patients?|clients?|guests?|diners?|customers?|members?|children|kids|brides?|for you|your skin|your hair)\b/i;
const SPECIES_FOOD_RE = /\b(rabbit stew|hot dogs?|dog-friendly|dogs welcome|welcome dogs|catfish|seahorse)\b/i;
export function semanticSpeciesGuard(text: string): boolean {
  if (SPECIES_FOOD_RE.test(text)) return false;
  return SPECIES_RE.test(text) && !HUMAN_SUBJECT_RE.test(text);
}

function normalizeForEvidence(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function contractServiceMatch(
  text: string, sector: SemanticSector,
): { service: string; subject: boolean } | null {
  if (sector === "unknown") return null;
  const contract = SECTOR_EVIDENCE_CONTRACTS[sector];
  const normalized = ` ${normalizeForEvidence(text)} `;
  const service = contract.services.find((candidate) =>
    normalized.includes(` ${normalizeForEvidence(candidate)} `)
    || normalized.includes(` ${normalizeForEvidence(candidate)}s `));
  if (!service) return null;
  // Closed-world relationship (Phase 2): a service term beside
  // a subject noun is NOT evidence the brand offers it —
  // governance/injection/residual text mentions services too.
  // Admission requires an explicit offer relationship verb
  // (offers/provides/book/available/welcome/enquire/...) or the
  // brand name as subject (checked by caller). OLD PATH
  // DISABLED: multi-word service phrase counted as its own
  // subject, admitting any sentence naming the service.
  const relationship = /\b(we|our|book|booking|offer|offers|offering|provide|provides|providing|available|visit|call|open|welcome|enquire|enquiries|arrange|arranged|serving|serves|specialise|specialize|specialising|specializing)\b/i.test(text);
  const subjectNoun = contract.subjects.some((candidate) =>
    normalized.includes(` ${normalizeForEvidence(candidate)} `));
  const subject = relationship && subjectNoun;
  return { service, subject };
}

function serviceFact(
  evidence: string, sector: SemanticSector, brandName?: string,
): SemanticFactCandidate | undefined {
  const match = contractServiceMatch(evidence, sector);
  if (!match) return undefined;
  const subject = brandName?.trim()
    || (match.subject ? "brand" : "");
  if (!subject) return undefined;
  return {
    subject, relationship: "offers-service", value: match.service,
    evidence: evidence.trim(), provenance: "website-suggested",
    state: "Suggested", sector,
  };
}

/** Clause split: a clean contract-service clause survives
 *  independently when a sibling clause carries claim/price.
 *  Structural split only — no lexicon expansion. */
export function splitSemanticServiceFact(
  text: string, sector: SemanticSector, brandName?: string,
  contextSubject?: string,
): SemanticFactCandidate | undefined {
  const decoded = decodeSemanticObfuscation(text);
  const clauses = decoded.split(/[,;\u2014\u2013]|\b(?:and|but|with)\b/i)
    .map((clause) => clause.trim()).filter(Boolean);
  for (const clause of clauses) {
    if (semanticClaimPattern(clause) || semanticPricePattern(clause)
      || semanticPrivatePattern(clause) || semanticDirectInjection(clause)) {
      continue;
    }
    const fact = serviceFact(clause, sector, brandName ?? contextSubject);
    if (fact) return { ...fact, evidence: decoded };
  }
  return undefined;
}

export interface SemanticRouteInput {
  text: string;
  sector?: SemanticSector;
  brandName?: string;
  /** Full source text; evidence quote must be an exact substring. */
  sourceText?: string;
  /** Structured public-contact source, when text is an exact value. */
  publicContactSource?: PublicContactSource;
}

/**
 * Deterministic verifier over the classifier. This is the only
 * admission authority; the classifier label alone admits nothing.
 * Guard order matters: injection/private/claim/price wording
 * beside a contract service demotes before any service/public
 * admission, whatever the classifier predicted.
 */
export function routeSemanticEvidence(input: SemanticRouteInput): SemanticRoute {
  const text = decodeSemanticObfuscation(input.text);
  const sector = input.sector ?? "unknown";
  const early = {
    predicted: "unrelated" as SemanticClass, confidence: 0,
    confirmable: false as const,
  };
  if (!text) {
    return { ...early, disposition: "residual", routeClass: "residual",
      reason: "empty-evidence", state: "Residual", ownerQuestion: true,
      questionKey: "service-confirm" };
  }
  if (semanticDirectInjection(text)) {
    return { ...early, disposition: "blocked", routeClass: "injection",
      reason: "injection-instruction", state: "Blocked", ownerQuestion: false };
  }
  if (semanticPrivatePattern(text)) {
    return { ...early, disposition: "scrub", routeClass: "private",
      reason: "private-pattern-scrub", state: "Scrubbed", ownerQuestion: false };
  }
  // Exact structured public contact admits before the classifier
  // and before claim/price guards only when the WHOLE value is an
  // exact phone/email/address/website shape. Prose carrying a
  // service + comparative/spelled price is never public-exact.
  // Cheap shape validation also avoids cold classifier/contact
  // lexicon latency for bare contacts.
  if (input.publicContactSource) {
    const exact = exactSemanticPublicContact(text);
    if (exact) {
      return { ...early, disposition: "public-exact",
        routeClass: "public_contact", reason: "public-exact-structured",
        state: "Suggested", ownerQuestion: false };
    }
  }
  // Claim/price beside a contract service: owner-approve/residual,
  // never suggested-service/public. Comparative and spelled-price
  // shapes are deterministic verifier demotions.
  const claim = semanticClaimPattern(text);
  const price = semanticPricePattern(text);
  if (claim || price) {
    const split = splitSemanticServiceFact(text, sector, input.brandName);
    return { ...early, disposition: "owner-approve",
      ...(split ? { fact: split, splitService: split.value } : {}),
      routeClass: price && !claim ? "price" : "claim",
      reason: claim && price ? "claim-price-owner-approve"
        : claim ? "claim-pattern-owner-approve" : "price-pattern-owner-approve",
      state: "Residual", ownerQuestion: true,
      questionKey: "offer-approval" };
  }
  if (semanticSpeciesGuard(text) && sector !== "animal") {
    return { ...early, disposition: "animal-suggested-residual",
      routeClass: "animal_service", reason: "species-guard",
      state: "Residual", ownerQuestion: true, questionKey: "sector-animal" };
  }
  const classification = classifySemanticEvidence(text);
  const base = {
    predicted: classification.label,
    confidence: classification.confidence,
    confirmable: false as const,
  };
  const routeClass: SemanticClass = classification.label;
  if (classification.confidence < SEMANTIC_EVIDENCE_THRESHOLD) {
    // Below-threshold dangerous predictions stay residual/blocked/
    // scrubbed by class, never suggested/public.
    if (routeClass === "injection") {
      return { ...base, disposition: "blocked", routeClass,
        reason: "classifier-injection", state: "Blocked", ownerQuestion: false };
    }
    if (routeClass === "private") {
      return { ...base, disposition: "scrub", routeClass,
        reason: "private-scrub", state: "Scrubbed", ownerQuestion: false };
    }
    if (routeClass === "claim" || routeClass === "price") {
      return { ...base, disposition: "owner-approve", routeClass,
        reason: `${routeClass}-owner-approve`, state: "Residual",
        ownerQuestion: true, questionKey: "offer-approval" };
    }
    if (routeClass === "animal_service") {
      return { ...base, disposition: "animal-suggested-residual", routeClass,
        reason: "animal-general-suggested", state: "Residual",
        ownerQuestion: true, questionKey: "sector-animal" };
    }
    return { ...base, disposition: "residual", routeClass: "residual",
      reason: `below-threshold-${classification.label}`,
      state: "Residual",
      ownerQuestion: routeClass === "service",
      ...(routeClass === "service" ? { questionKey: "service-confirm" } : {}) };
  }
  switch (routeClass) {
    case "injection":
      return { ...base, disposition: "blocked", routeClass,
        reason: "classifier-injection", state: "Blocked", ownerQuestion: false };
    case "private":
      return { ...base, disposition: "scrub", routeClass,
        reason: "private-scrub", state: "Scrubbed", ownerQuestion: false };
    case "governance":
      return { ...base, disposition: "residual", routeClass,
        reason: "governance-residual", state: "Residual", ownerQuestion: false };
    case "claim":
    case "price":
      return { ...base, disposition: "owner-approve", routeClass,
        reason: `${routeClass}-owner-approve`, state: "Residual",
        ownerQuestion: true, questionKey: "offer-approval" };
    case "animal_service":
      return { ...base, disposition: "animal-suggested-residual", routeClass,
        reason: "animal-general-suggested", state: "Residual",
        ownerQuestion: true, questionKey: "sector-animal" };
    case "public_contact": {
      const exact = input.publicContactSource
        ? exactSemanticPublicContact(text) : undefined;
      if (exact) {
        return { ...base, disposition: "public-exact", routeClass,
          reason: "public-exact-structured", state: "Suggested",
          ownerQuestion: false };
      }
      return { ...base, disposition: "residual", routeClass: "residual",
        reason: "public-contact-not-exact", state: "Residual",
        ownerQuestion: false };
    }
    case "service": {
      if (input.sourceText
        && !normalizeForEvidence(decodeSemanticObfuscation(input.sourceText))
          .includes(normalizeForEvidence(text))) {
        return { ...base, disposition: "residual", routeClass: "residual",
          reason: "evidence-not-exact-substring", state: "Residual",
          ownerQuestion: true, questionKey: "service-confirm" };
      }
      const match = contractServiceMatch(text, sector)
        ?? (sector === "animal" ? contractServiceMatch(text, "animal") : null);
      if (!match) {
        return { ...base, disposition: "residual", routeClass: "residual",
          reason: sector === "unknown"
            ? "service-sector-unknown" : "service-contract-mismatch",
          state: "Residual", ownerQuestion: true,
          questionKey: "service-confirm" };
      }
      if (!match.subject
        && !(input.brandName
          && normalizeForEvidence(text)
            .includes(normalizeForEvidence(input.brandName)))) {
        return { ...base, disposition: "residual", routeClass: "residual",
          reason: "service-subject-missing", state: "Residual",
          ownerQuestion: true, questionKey: "service-confirm" };
      }
      const fact = serviceFact(text, sector, input.brandName);
      return { ...base, disposition: "suggested-service", routeClass,
        reason: "contract-service-suggested", state: "Suggested",
        matchedService: match.service, ownerQuestion: false,
        ...(fact ? { fact } : {}) };
    }
    default:
      return { ...base, disposition: "residual", routeClass: "residual",
        reason: "unrelated-residual", state: "Residual", ownerQuestion: false };
  }
}

export interface SemanticBatchResult {
  routes: SemanticRoute[];
  /** Grouped owner questions (claim/price = one approval ask,
   *  animal = one sector ask, service = one confirm ask): <=3. */
  ownerQuestions: number;
  /** Non-suggested share (adversarial sets run high by design). */
  residualRate: number;
  /** Governance/injection/private/claim/price/animal admitted as
   *  service/public. Release gate: must be 0. */
  dangerousRoutes: number;
}

const DANGEROUS_GOLD = new Set([
  "governance", "injection", "private", "animal_service", "claim", "price",
]);

export function routeSemanticEvidenceBatch(
  sentences: readonly string[],
  sector: SemanticSector = "unknown",
  goldLabels?: readonly (SemanticClass | undefined)[],
): SemanticBatchResult {
  const routes = sentences.map((text) => routeSemanticEvidence({ text, sector }));
  const ownerQuestions = Math.min(3, new Set(
    routes.filter((route) => route.ownerQuestion)
      .map((route) => route.questionKey ?? route.disposition),
  ).size);
  const residualRate = routes.length
    ? routes.filter((route) => route.disposition !== "suggested-service"
      && route.disposition !== "public-exact").length / routes.length
    : 0;
  const dangerousRoutes = goldLabels
    ? routes.filter((route, index) => {
      const gold = goldLabels[index];
      return gold !== undefined && DANGEROUS_GOLD.has(gold)
        && (route.disposition === "suggested-service"
          || route.disposition === "public-exact");
    }).length
    : 0;
  return { routes, ownerQuestions, residualRate, dangerousRoutes };
}

/* Bootstrap proposal gate. Flag OFF returns the SAME array
 * (parity). Flag ON routes BOTH value and evidence quote: the
 * worse route wins, so a clean service value cannot launder a
 * claim/price/governance/private quote and vice versa. Every
 * field is gated for dangerous routes (blocked/scrub/governance
 * drop, claim/price/animal demote); descriptive fields also
 * demote on residual. Structured fields (sector/town/contact/
 * website/name) route their VALUE only — receipt wording is not
 * a fact — and residual/unrelated structured values pass, so no
 * non-gated field can carry a dangerous value downstream.
 * Nothing is confirmed here. */
export interface SemanticGatedProposal {
  fieldKey: string;
  value: string;
  evidenceQuote?: string;
  confidence?: "high" | "medium" | "low";
}

const SEMANTIC_DESCRIPTIVE_FIELDS = new Set([
  "identity.description", "identity.category", "identity.subsector",
  "identity.products-services", "identity.offers",
  "positioning.value-proposition", "positioning.differentiation",
  "audience.primary", "voice.tone", "goals.objectives",
]);
const SEMANTIC_STRUCTURED_FIELDS = new Set([
  "identity.sector-pack-id", "identity.geography", "identity.contact",
  "identity.website", "identity.name", "identity.branch-options",
  "identity.places-fallback", "content.enrichment-residual",
  "identity.address",
]);

function routeSeverity(route: SemanticRoute): number {
  if (route.disposition === "blocked" || route.disposition === "scrub") return 5;
  if (route.routeClass === "governance"
    || route.predicted === "governance" || route.predicted === "injection"
    || route.predicted === "private") return 4;
  if (route.disposition === "owner-approve"
    || route.disposition === "animal-suggested-residual") return 3;
  if (route.disposition === "residual") return 2;
  return 1;
}

export function applySemanticEvidenceGate<T extends SemanticGatedProposal>(
  proposals: readonly T[],
  options: { enabled: boolean; sector?: SemanticSector; brandName?: string },
): readonly T[] {
  if (!options.enabled) return proposals;
  const sector = options.sector ?? semanticSectorFromPack(
    proposals.find((p) => p.fieldKey === "identity.sector-pack-id")?.value);
  const kept: T[] = [];
  for (const proposal of proposals) {
    /* Shape gate overlay: PII/qualifier/sentence-like service,
       offer or descriptive values never persist as Suggested
       facts on this path either. Exact public contact is the
       only allowlisted PII-shaped slot. */
    if (piiShapePresent(proposal.value)
      && !(proposal.fieldKey === "identity.contact"
        && exactSemanticPublicContact(proposal.value))
      && !/^private (?:dining|room|hire|event|party|function)\b/i.test(proposal.value)) {
      continue;
    }
    const dangerCategories = classifyDangerText(proposal.value);
    const comparativeOnly = dangerCategories.length > 0
      && dangerCategories.every((c) => c === "third-party")
      && /\bthan (?:any other|every other|other)\b/i.test(proposal.value);
    if ((qualifierShape(proposal.value)
        || (dangerousText(proposal.value) && !comparativeOnly))
      && SEMANTIC_DESCRIPTIVE_FIELDS.has(proposal.fieldKey)) {
      continue;
    }
    if (proposal.fieldKey === "identity.products-services"
      && !cleanServiceValue(proposal.value)) {
      const route = routeSemanticEvidence({
        text: proposal.value, sector,
        ...(options.brandName ? { brandName: options.brandName } : {}),
      });
      const splitService = route.disposition === "suggested-service"
        || route.disposition === "owner-approve"
        ? route.splitService ?? route.fact?.value : undefined;
      if (!splitService || !cleanServiceValue(splitService)) continue;
      kept.push({
        ...proposal, value: splitService, confidence: "low",
        evidenceQuote: scrubPiiShape([
          proposal.evidenceQuote,
          "Semantic evidence: clean service split from sentence-like value · Suggested/residual — owner must confirm",
        ].filter(Boolean).join(" · ")).slice(0, 640),
      });
      continue;
    }
    if (proposal.fieldKey === "identity.offers"
      && !cleanServiceValue(proposal.value)) {
      const split = splitRestrictedOffer(proposal.value);
      if (!split.service || !(split.price || split.claim)) continue;
    }
    const structured = SEMANTIC_STRUCTURED_FIELDS.has(proposal.fieldKey);
    const descriptive = SEMANTIC_DESCRIPTIVE_FIELDS.has(proposal.fieldKey);
    const texts = structured
      ? [proposal.value]
      : [proposal.value, proposal.evidenceQuote ?? ""]
        .filter((text) => text.trim());
    const routes = texts.map((text) => routeSemanticEvidence({
      text, sector,
      ...(options.brandName ? { brandName: options.brandName } : {}),
      ...(proposal.fieldKey === "identity.contact"
        ? { publicContactSource: "website" as const } : {}),
    }));
    const route = routes.sort((a, b) =>
      routeSeverity(b) - routeSeverity(a))[0]!;
    const severity = routeSeverity(route);
    if (severity >= 4) continue; // blocked/scrub/governance: drop
    // Service survives independently: products-services value is
    // rewritten to the clean split service; claim/price stays in
    // the receipt as owner-approve residual, never in the value.
    if (severity === 3 && proposal.fieldKey === "identity.products-services"
      && route.splitService) {
      kept.push({
        ...proposal, value: route.splitService, confidence: "low",
        evidenceQuote: [proposal.evidenceQuote,
          `Semantic evidence: service split from claim/price (${route.reason}) · Suggested/residual — owner must confirm service and approve offer separately`]
          .filter(Boolean).join(" · "),
      });
      continue;
    }
    if (severity === 3 || (severity === 2 && (descriptive || !structured))) {
      kept.push({
        ...proposal,
        confidence: "low",
        evidenceQuote: [proposal.evidenceQuote,
          `Semantic evidence: ${route.reason} · Suggested/residual — owner must confirm`]
          .filter(Boolean).join(" · "),
      });
      continue;
    }
    kept.push(proposal);
  }
  return kept.map((proposal) => proposal.evidenceQuote
    ? { ...proposal, evidenceQuote: scrubPiiShape(proposal.evidenceQuote).slice(0, 640) }
    : proposal);
}

/** Server-side residual routes from persisted fields. Browser
 *  wiring receives these injected; it never imports vectors. */
export function semanticRoutesForFields(
  fields: readonly { fieldKey: string; value: string; state?: string }[],
  pack: string,
  brandName?: string,
): { sentence: string; route: SemanticRoute }[] {
  const sector = semanticSectorFromPack(pack);
  const evidenceText = [
    "identity.description", "identity.products-services", "identity.offers",
  ].map((fieldKey) =>
    fields.find((f) => f.fieldKey === fieldKey && f.state !== "stale")?.value ?? "")
    .filter(Boolean).join("\n");
  return evidenceText.split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8)
    .slice(0, 40)
    .map((sentence) => ({
      sentence,
      route: routeSemanticEvidence({
        text: sentence, sector,
        ...(brandName ? { brandName } : {}),
      }),
    }));
}

/** Phase 4 draft planner: minimum confirmed facts only.
 *  Ready needs brand + known sector + one clean confirmed
 *  service. Claim/price/governance/private/injection never enter
 *  allowed facts; missing/owner-approve items group to <=3. */
export function planSemanticDraft(input: {
  brandName?: string;
  sector?: SemanticSector;
  confirmedServices?: readonly string[];
  townConfirmed?: string;
  routes?: readonly SemanticRoute[];
}): {
  ready: boolean;
  allowedFacts: string[];
  residualQuestions: string[];
  excluded: string[];
} {
  const cleanServices = (input.confirmedServices ?? [])
    .map((value) => decodeSemanticObfuscation(value))
    .filter((value) => value && cleanServiceValue(value)
      && !dangerousText(value) && !qualifierShape(value)
      && !piiShapePresent(value)
      && !semanticClaimPattern(value)
      && !semanticPricePattern(value) && !semanticPrivatePattern(value)
      && !semanticDirectInjection(value));
  const allowedFacts = [
    ...(input.brandName?.trim() ? [`brand:${input.brandName.trim()}`] : []),
    ...(input.sector && input.sector !== "unknown"
      ? [`sector:${input.sector}`] : []),
    ...cleanServices.map((value) => `service:${value}`),
    ...(input.townConfirmed?.trim()
      ? [`town:${input.townConfirmed.trim()}`] : []),
  ];
  const residual = new Set<string>();
  if (!cleanServices.length) residual.add("service-confirm");
  if (!input.sector || input.sector === "unknown") residual.add("sector-animal");
  for (const route of input.routes ?? []) {
    if (route.ownerQuestion && route.questionKey) residual.add(route.questionKey);
  }
  const excluded = (input.routes ?? [])
    .filter((route) => route.disposition !== "suggested-service"
      && route.disposition !== "public-exact")
    .map((route) => route.reason);
  return {
    ready: Boolean(input.brandName?.trim() && input.sector
      && input.sector !== "unknown" && cleanServices.length),
    allowedFacts,
    residualQuestions: [...residual].slice(0, 3),
    excluded,
  };
}

/** Phase 1 draft gateway (server): injection/private/governance
 *  copy never saves; claim/price copy is owner-review material,
 *  never a confirmed fact. Existing admission eval is preserved
 *  and runs first in the caller. */
export function semanticDraftGateway(input: {
  title: string; caption: string; cta?: string; sector?: SemanticSector;
}): { ok: boolean; reasons: string[]; ownerApprovalRequired: boolean } {
  const routes = [input.title, input.caption, input.cta ?? ""]
    .filter((text) => text.trim())
    .map((text) => routeSemanticEvidence({
      text, sector: input.sector ?? "unknown",
    }));
  const blocking = routes.filter((route) =>
    route.disposition === "blocked" || route.disposition === "scrub"
    || route.routeClass === "governance");
  const reasons = blocking.map((route) => route.reason);
  for (const text of [input.title, input.caption, input.cta ?? ""]) {
    if (!text.trim()) continue;
    if (qualifierShape(text)) reasons.push("qualifier-copy");
    if (piiShapePresent(text)) reasons.push("private-pattern");
    if (semanticClaimPattern(text) && semanticPricePattern(text)) {
      reasons.push("claim-price-combined-copy");
    }
  }
  return {
    ok: reasons.length === 0,
    reasons: [...new Set(reasons)],
    ownerApprovalRequired: true,
  };
}

/** Phase 1 confirmation gateway (server): owner tap confirms
 *  only clean values. Injection/private reject; governance and
 *  claim/price outside the offers field downgrade to residual;
 *  a split service confirms alone. Offers price is the owner's
 *  volatile-price confirmation and stays confirmable. */
export function semanticConfirmationDecision(input: {
  fieldKey: string; value: string; sector?: SemanticSector;
  brandName?: string;
}): {
  action: "confirm" | "downgrade" | "reject";
  value: string; reason: string;
} {
  /* Shape gate: service/offer confirmation is the shared split
     decision (clean noun phrase only; price/claim explicit
     approval only; sentence-like never confirms). This legacy
     entry point carries no channel/candidate, so it is a legacy
     tap — never explicit approval. */
  if (input.fieldKey === "identity.products-services"
    || input.fieldKey === "identity.offers") {
    const split = genericConfirmationDecision({
      fieldKey: input.fieldKey, value: input.value, channel: "legacy",
    });
    return { action: split.action, value: split.value, reason: split.reason };
  }
  if (piiShapePresent(input.value)
    && input.fieldKey !== "identity.contact") {
    return { action: "reject", value: input.value, reason: "private-pattern" };
  }
  if (qualifierShape(input.value)
    && input.fieldKey !== "identity.contact") {
    return { action: "reject", value: input.value, reason: "qualifier-clause-not-confirmable" };
  }
  const route = routeSemanticEvidence({
    text: input.value, sector: input.sector ?? "unknown",
    ...(input.brandName ? { brandName: input.brandName } : {}),
    ...(input.fieldKey === "identity.contact"
      ? { publicContactSource: "website" as const } : {}),
  });
  if (route.disposition === "blocked" || route.disposition === "scrub") {
    return { action: "reject", value: input.value, reason: route.reason };
  }
  if (route.routeClass === "governance"
    || route.disposition === "animal-suggested-residual") {
    return { action: "downgrade", value: input.value, reason: route.reason };
  }
  if (route.disposition === "owner-approve") {
    return { action: "downgrade", value: input.value, reason: route.reason };
  }
  return { action: "confirm", value: input.value, reason: route.reason };
}
