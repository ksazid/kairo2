/** Light Solution 1+2 config/types: no classifier/vector imports. */
export const SEMANTIC_EVIDENCE_THRESHOLD = 0.6;

export interface SemanticEvidenceConfig { enabled: boolean; threshold: number }

export function semanticEvidenceConfigFromEnv(
  env: Record<string, string | undefined> =
    typeof process !== "undefined" ? process.env : {},
): SemanticEvidenceConfig {
  return {
    enabled: /^(?:true|1)$/i.test(env.KAIRO_SEMANTIC_EVIDENCE_ENABLED?.trim() ?? ""),
    threshold: SEMANTIC_EVIDENCE_THRESHOLD,
  };
}

/** ADR-001 evidence-first flag (default OFF = 13951e3 parity).
 *  Separate from the semantic classifier flag: when ON, the
 *  evidence/relationship verifier is admission authority and the
 *  classifier is never consulted for admission. */
export interface EvidenceFirstConfig { enabled: boolean }

export function evidenceFirstConfigFromEnv(
  env: Record<string, string | undefined> =
    typeof process !== "undefined" ? process.env : {},
): EvidenceFirstConfig {
  return {
    enabled: /^(?:true|1)$/i.test(env.KAIRO_EVIDENCE_FIRST_ENABLED?.trim() ?? ""),
  };
}

export type SemanticSector =
  | "clinics" | "hotels" | "restaurants" | "real-estate"
  | "salons-spas-fitness" | "animal" | "unknown";

export function semanticSectorFromPack(pack: string | undefined): SemanticSector {
  switch ((pack ?? "").trim().toLowerCase()) {
    case "clinics": return "clinics";
    case "hotels": case "hotels-experiences": case "hospitality-hotel":
      return "hotels";
    case "restaurants": case "hospitality": return "restaurants";
    case "real-estate": return "real-estate";
    case "salons-spas-fitness": case "salons-spas":
    case "fitness-coaching": case "salons": return "salons-spas-fitness";
    case "animal": case "animal-clinic": case "pets": return "animal";
    default: return "unknown";
  }
}

export type SemanticDisposition =
  | "suggested-service" | "residual" | "owner-approve"
  | "animal-suggested-residual" | "public-exact" | "scrub" | "blocked";

/** Route shape consumed by residual wiring without importing the
 *  classifier/vector bundle into browser code. Server callers
 *  compute routes and inject them. */
export interface SemanticRouteLike {
  disposition: SemanticDisposition;
  predicted: string;
  confidence: number;
  routeClass: string;
  reason: string;
  ownerQuestion: boolean;
  questionKey?: string;
}

export interface SemanticSentenceRoute {
  sentence: string;
  route: SemanticRouteLike;
}

export function semanticSentences(text: string, max = 40): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8)
    .slice(0, max);
}
