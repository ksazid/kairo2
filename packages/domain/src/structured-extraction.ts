/**
 * Structured validate-retry for untrusted LLM extraction output.
 *
 * Schema is not truth. This module only checks the *shape* of what a model
 * returned (canonical fields, each `{value, evidenceQuote, sourceUrl,
 * confidence}` or `null`; unknown keys, wrong types and oversized strings
 * are rejected), then runs every surviving field through the existing
 * deterministic evidence validator (`validateEvidenceCandidate`). A field is
 * confirmed only if the validator accepts it — nav chrome, hotel/education
 * leaks, truncated fragments and price/proof claims without channel+date
 * provenance stay rejected no matter how well-formed the JSON is.
 *
 * `null` / absent means honest unknown: it is not an error and must never
 * pressure the model into inventing a value on retry. Only malformed shape
 * or validator rejections are fed back to the generator, as structured
 * errors the caller can serialise into the next prompt.
 */

import {
  CANONICAL_FIELDS, validateEvidenceCandidate,
  type CanonicalField, type EvidenceCandidate, type RejectReason,
  type ValidatedField,
} from "./evidence-ladder";

export const MAX_STRUCTURED_EXTRACTION_CHARS = 65_536;
export const MAX_FIELD_VALUE_CHARS = 500;
export const MAX_EVIDENCE_QUOTE_CHARS = 1_000;
export const MAX_SOURCE_URL_CHARS = 2_048;

export interface StructuredFieldInput {
  value: string;
  evidenceQuote: string;
  sourceUrl: string;
  /** 0..1; the validator still routes <0.70 to unknown/question. */
  confidence: number;
}

export type StructuredExtractionInput = Partial<
  Record<CanonicalField, StructuredFieldInput | null>
>;

export type StructuredErrorCode =
  | "invalid-json" | "not-an-object" | "unknown-field" | "unknown-key"
  | "missing-key" | "wrong-type" | "oversized" | "confidence-out-of-range"
  | "validator-rejected" | "generator-error";

export interface StructuredExtractionError {
  /** Canonical field the error belongs to, or null for whole-payload errors. */
  field: CanonicalField | null;
  code: StructuredErrorCode;
  message: string;
  /** Deterministic validator reasons, present for `validator-rejected`. */
  reasons?: RejectReason[];
}

export interface StructuredExtractionResult {
  /** True only when there were no schema errors and no validator rejections. */
  ok: boolean;
  /** Fields the evidence validator confirmed. Rejected fields never appear. */
  fields: Partial<Record<CanonicalField, ValidatedField>>;
  /** Fields with no confirmed value — honest unknown, never guessed. */
  unknown: CanonicalField[];
  errors: StructuredExtractionError[];
}

export interface StructuredExtractionOptions {
  brandUrl?: string;
  sectorHint?: string;
  brandName?: string;
  /** Evidence tier the extraction came from. Owner/Instagram are not LLM tiers. */
  tier?: "homepage" | "service-about-faq" | "structured-data";
  /** Raw source text evidence quotes must appear in verbatim, when available. */
  sourceText?: string;
  now?: Date;
}

/**
 * JSON Schema for the extraction shape, for providers with structured
 * output. Passing this schema proves shape only; the evidence validator
 * remains the truth gate.
 */
const STRUCTURED_FIELD_SCHEMA = {
  anyOf: [
    { type: "null" },
    {
      type: "object",
      additionalProperties: false,
      required: ["value", "evidenceQuote", "sourceUrl", "confidence"],
      properties: {
        value: { type: "string", maxLength: MAX_FIELD_VALUE_CHARS },
        evidenceQuote: { type: "string", maxLength: MAX_EVIDENCE_QUOTE_CHARS },
        sourceUrl: { type: "string", maxLength: MAX_SOURCE_URL_CHARS },
        confidence: { type: "number", minimum: 0, maximum: 1 },
      },
    },
  ],
} as const;

export const STRUCTURED_EXTRACTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: Object.fromEntries(
    CANONICAL_FIELDS.map((field) => [field, STRUCTURED_FIELD_SCHEMA]),
  ) as Record<CanonicalField, typeof STRUCTURED_FIELD_SCHEMA>,
} as const;

const FIELD_KEYS = ["value", "evidenceQuote", "sourceUrl", "confidence"] as const;
const STRING_LIMITS = {
  value: MAX_FIELD_VALUE_CHARS,
  evidenceQuote: MAX_EVIDENCE_QUOTE_CHARS,
  sourceUrl: MAX_SOURCE_URL_CHARS,
} as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const norm = (value: string) => value.replace(/\s+/g, " ").trim();

function failure(
  errors: StructuredExtractionError[],
  fields: StructuredExtractionResult["fields"] = {},
): StructuredExtractionResult {
  return {
    ok: false,
    fields,
    unknown: CANONICAL_FIELDS.filter((field) => !fields[field]),
    errors,
  };
}

/**
 * Schema-validate one untrusted extraction payload (raw JSON string or an
 * already-parsed value), then run the evidence validator per field.
 */
export function validateStructuredExtraction(
  input: unknown,
  options: StructuredExtractionOptions = {},
): StructuredExtractionResult {
  let parsed: unknown = input;
  if (typeof input === "string") {
    if (input.length > MAX_STRUCTURED_EXTRACTION_CHARS) {
      return failure([{
        field: null, code: "oversized",
        message: `Extraction JSON is ${input.length} chars; limit is ${MAX_STRUCTURED_EXTRACTION_CHARS}.`,
      }]);
    }
    try {
      parsed = JSON.parse(input);
    } catch {
      return failure([{
        field: null, code: "invalid-json",
        message: "Extraction output is not valid JSON. Return only a JSON object with the canonical fields.",
      }]);
    }
  }
  if (!isPlainObject(parsed)) {
    return failure([{
      field: null, code: "not-an-object",
      message: `Extraction output must be a JSON object keyed by canonical field (${CANONICAL_FIELDS.join(", ")}).`,
    }]);
  }

  const errors: StructuredExtractionError[] = [];
  const fields: StructuredExtractionResult["fields"] = {};

  for (const key of Object.keys(parsed)) {
    if (!(CANONICAL_FIELDS as readonly string[]).includes(key)) {
      errors.push({
        field: null, code: "unknown-field",
        message: `Unknown field "${key}". Only canonical fields are allowed: ${CANONICAL_FIELDS.join(", ")}.`,
      });
    }
  }

  for (const field of CANONICAL_FIELDS) {
    const raw = parsed[field];
    if (raw === undefined || raw === null) continue; // honest unknown
    if (!isPlainObject(raw)) {
      errors.push({
        field, code: "wrong-type",
        message: `Field "${field}" must be null or an object {value, evidenceQuote, sourceUrl, confidence}.`,
      });
      continue;
    }

    const schemaErrors: StructuredExtractionError[] = [];
    for (const key of Object.keys(raw)) {
      if (!(FIELD_KEYS as readonly string[]).includes(key)) {
        schemaErrors.push({
          field, code: "unknown-key",
          message: `Field "${field}" has unknown key "${key}". Allowed keys: ${FIELD_KEYS.join(", ")}.`,
        });
      }
    }
    for (const key of FIELD_KEYS) {
      if (!(key in raw)) {
        schemaErrors.push({
          field, code: "missing-key",
          message: `Field "${field}" is missing "${key}". Use null for the whole field if it is unknown.`,
        });
      }
    }
    for (const key of ["value", "evidenceQuote", "sourceUrl"] as const) {
      if (!(key in raw)) continue;
      if (typeof raw[key] !== "string") {
        schemaErrors.push({
          field, code: "wrong-type",
          message: `Field "${field}.${key}" must be a string.`,
        });
      } else if ((raw[key] as string).length > STRING_LIMITS[key]) {
        schemaErrors.push({
          field, code: "oversized",
          message: `Field "${field}.${key}" is ${(raw[key] as string).length} chars; limit is ${STRING_LIMITS[key]}.`,
        });
      }
    }
    if ("confidence" in raw) {
      if (typeof raw.confidence !== "number" || !Number.isFinite(raw.confidence)) {
        schemaErrors.push({
          field, code: "wrong-type",
          message: `Field "${field}.confidence" must be a finite number between 0 and 1.`,
        });
      } else if (raw.confidence < 0 || raw.confidence > 1) {
        schemaErrors.push({
          field, code: "confidence-out-of-range",
          message: `Field "${field}.confidence" must be between 0 and 1, got ${raw.confidence}.`,
        });
      }
    }
    if (schemaErrors.length) {
      errors.push(...schemaErrors);
      continue; // never feed malformed shape to the truth validator
    }

    const candidate: EvidenceCandidate = {
      field,
      value: raw.value as string,
      evidenceQuote: raw.evidenceQuote as string,
      sourceUrl: raw.sourceUrl as string,
      confidence: raw.confidence as number,
      tier: options.tier ?? "homepage",
      ...(options.sectorHint ? { sectorHint: options.sectorHint } : {}),
      ...(options.brandName ? { brandName: options.brandName } : {}),
      ...(options.sourceText ? { sourceText: options.sourceText } : {}),
    };
    const reasons = validateEvidenceCandidate(candidate, {
      ...(options.brandUrl ? { brandUrl: options.brandUrl } : {}),
      ...(options.now ? { now: options.now } : {}),
    });
    if (reasons.length) {
      errors.push({
        field, code: "validator-rejected", reasons,
        message: `Field "${field}" value "${norm(candidate.value)}" was rejected by the evidence validator (${reasons.join(", ")}). `
          + "Fix it from verbatim source evidence or return null for this field; do not invent a replacement.",
      });
      continue;
    }
    fields[field] = {
      field,
      value: norm(candidate.value),
      evidenceQuote: norm(candidate.evidenceQuote ?? ""),
      sourceUrl: candidate.sourceUrl ?? "",
      tier: candidate.tier,
      confidence: candidate.confidence ?? 0,
    };
  }

  return {
    ok: errors.length === 0,
    fields,
    unknown: CANONICAL_FIELDS.filter((field) => !fields[field]),
    errors,
  };
}

export interface StructuredRetryContext {
  /** 1-based attempt number. */
  attempt: number;
  maxAttempts: number;
  /** Structured errors from the previous attempt; empty on the first. */
  errors: StructuredExtractionError[];
}

export type StructuredGenerator = (
  context: StructuredRetryContext,
) => Promise<string | unknown> | string | unknown;

export interface StructuredRetryResult extends StructuredExtractionResult {
  attempts: number;
}

/**
 * Generate -> schema-validate -> evidence-validate, feeding structured
 * errors back to the generator until the payload is clean or attempts run
 * out. On exhaustion `ok` is false and `errors` holds the last attempt's
 * errors; `fields` still contains only validator-confirmed fields, so a
 * rejected value can never slip through by retrying.
 */
export async function validateWithRetry(
  generate: StructuredGenerator,
  options: StructuredExtractionOptions & { maxAttempts?: number } = {},
): Promise<StructuredRetryResult> {
  const maxAttempts = options.maxAttempts ?? 3;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new RangeError(`maxAttempts must be an integer between 1 and 10, got ${maxAttempts}.`);
  }
  let previousErrors: StructuredExtractionError[] = [];
  let last: StructuredExtractionResult = failure([]);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const raw = await generate({ attempt, maxAttempts, errors: previousErrors });
      last = validateStructuredExtraction(raw, options);
    } catch (error) {
      last = failure([{
        field: null, code: "generator-error",
        message: error instanceof Error ? error.message : String(error),
      }]);
    }
    if (last.ok) return { ...last, attempts: attempt };
    previousErrors = last.errors;
  }
  return { ...last, attempts: maxAttempts };
}
