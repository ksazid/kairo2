/**
 * Owner-outcome label structure (Phase 3, structure only).
 *
 * Future retraining data comes from real owner decisions on
 * Suggested/residual candidates, never from synthetic outcomes.
 * This module defines the record shape, a strict validator and
 * JSONL (de)serialisation only: it records nothing, confirms
 * nothing and is not wired into any live path. Callers that
 * collect outcomes must store them server-side and scrub private
 * text before any training use (private/injection candidates are
 * never training positives).
 */
import type { SemanticSector } from "./semantic-evidence-config";

export type SemanticOwnerDecision = "confirm" | "reject" | "skip";

export interface SemanticOwnerOutcomeCandidate {
  /** Exact candidate/evidence text the owner was shown. */
  text: string;
  /** Field the candidate belonged to, when known. */
  fieldKey?: string;
  /** Classifier/verifier route class at decision time, when known. */
  routeClass?: string;
  /** Disposition shown to the owner, when known. */
  disposition?: string;
}

export interface SemanticOwnerOutcome {
  candidate: SemanticOwnerOutcomeCandidate;
  decision: SemanticOwnerDecision;
  sector: SemanticSector;
  /** ISO-8601 timestamp of the owner decision. */
  timestamp: string;
}

export const SEMANTIC_OWNER_OUTCOME_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "SemanticOwnerOutcome",
  type: "object",
  additionalProperties: false,
  required: ["candidate", "decision", "sector", "timestamp"],
  properties: {
    candidate: {
      type: "object",
      additionalProperties: false,
      required: ["text"],
      properties: {
        text: { type: "string", minLength: 1 },
        fieldKey: { type: "string" },
        routeClass: { type: "string" },
        disposition: { type: "string" },
      },
    },
    decision: { enum: ["confirm", "reject", "skip"] },
    sector: {
      enum: ["clinics", "hotels", "restaurants", "real-estate",
        "salons-spas-fitness", "animal", "unknown"],
    },
    timestamp: { type: "string", format: "date-time" },
  },
} as const;

const SECTORS = new Set<string>([
  "clinics", "hotels", "restaurants", "real-estate",
  "salons-spas-fitness", "animal", "unknown",
]);
const DECISIONS = new Set<string>(["confirm", "reject", "skip"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(
  record: Record<string, unknown>, key: string,
): string | undefined | null {
  const value = record[key];
  if (value === undefined) return undefined;
  return typeof value === "string" ? value : null;
}

/** Strict parse: unknown keys, bad decision/sector/timestamp or an
 *  empty candidate text all reject (returns null), never coerce. */
export function parseSemanticOwnerOutcome(
  value: unknown,
): SemanticOwnerOutcome | null {
  if (!isRecord(value)) return null;
  if (Object.keys(value).some((key) =>
    !["candidate", "decision", "sector", "timestamp"].includes(key))) {
    return null;
  }
  const { candidate, decision, sector, timestamp } = value;
  if (!isRecord(candidate)) return null;
  if (Object.keys(candidate).some((key) =>
    !["text", "fieldKey", "routeClass", "disposition"].includes(key))) {
    return null;
  }
  if (typeof candidate.text !== "string" || !candidate.text.trim()) return null;
  const fieldKey = optionalString(candidate, "fieldKey");
  const routeClass = optionalString(candidate, "routeClass");
  const disposition = optionalString(candidate, "disposition");
  if (fieldKey === null || routeClass === null || disposition === null) {
    return null;
  }
  if (typeof decision !== "string" || !DECISIONS.has(decision)) return null;
  if (typeof sector !== "string" || !SECTORS.has(sector)) return null;
  if (typeof timestamp !== "string"
    || Number.isNaN(Date.parse(timestamp))
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(timestamp)) {
    return null;
  }
  return {
    candidate: {
      text: candidate.text,
      ...(fieldKey !== undefined ? { fieldKey } : {}),
      ...(routeClass !== undefined ? { routeClass } : {}),
      ...(disposition !== undefined ? { disposition } : {}),
    },
    decision: decision as SemanticOwnerDecision,
    sector: sector as SemanticSector,
    timestamp,
  };
}

export function serializeSemanticOwnerOutcomes(
  outcomes: readonly SemanticOwnerOutcome[],
): string {
  return outcomes.map((outcome) => JSON.stringify(outcome)).join("\n")
    + (outcomes.length ? "\n" : "");
}

/** Parse a JSONL outcome file; invalid lines are counted, not
 *  silently dropped or coerced into training labels. */
export function parseSemanticOwnerOutcomesJsonl(text: string): {
  outcomes: SemanticOwnerOutcome[];
  invalidLines: number;
} {
  const outcomes: SemanticOwnerOutcome[] = [];
  let invalidLines = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      invalidLines += 1;
      continue;
    }
    const outcome = parseSemanticOwnerOutcome(parsed);
    if (outcome) outcomes.push(outcome);
    else invalidLines += 1;
  }
  return { outcomes, invalidLines };
}
