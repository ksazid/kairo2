/**
 * Stable first Hunter run gate.
 *
 * Onboarding must not block on weak optional fields. Sector, category and
 * offer evidence are required; audience, tone, location and objective are
 * optional inference suggestions the owner confirms with one tap (during
 * onboarding, or later from Ask/Today). Hunter may run once at least 4 of
 * the 7 canonical fields are usable AND no field is wrong-as-fact.
 * Suggestions are never counted as learned fact.
 */
export const HUNTER_CANONICAL_FIELDS = [
  "sector", "category", "audience", "offer", "tone", "location", "objective",
] as const;
export type HunterCanonicalField = typeof HUNTER_CANONICAL_FIELDS[number];
export type HunterFieldStatus = "confirmed" | "source-backed" | "suggestion" | "unknown" | "wrong";

export interface HunterFieldInput {
  field: HunterCanonicalField;
  value?: string;
  status: HunterFieldStatus;
}

export interface AskLaterQuestion {
  field: HunterCanonicalField;
  question: string;
  /** Inference suggestions only — owner tap confirms exact wording. */
  options: string[];
  optional: true;
  surfaces: Array<"onboarding" | "ask" | "today">;
}

export interface FirstHunterGate {
  ready: boolean;
  usableCount: number;
  totalFields: 7;
  wrongCount: number;
  missingRequired: HunterCanonicalField[];
  askLater: AskLaterQuestion[];
  reason: string;
}

const REQUIRED: HunterCanonicalField[] = ["sector", "category", "offer"];
const OPTIONAL: HunterCanonicalField[] = ["audience", "tone", "location", "objective"];

const QUESTIONS: Record<string, { question: string; options: string[] }> = {
  audience: { question: "Who is this mainly for?", options: ["People nearby", "Visitors to the area", "Families"] },
  tone: { question: "How should posts sound?", options: ["Warm and welcoming", "Expert and clear", "Playful and lively"] },
  location: { question: "Where are you based?", options: ["Local area only", "Across Malta", "Online / everywhere"] },
  objective: { question: "What should posts mainly drive?", options: ["Bookings and enquiries", "Visits and footfall", "Online orders"] },
  offer: { question: "What do you mainly offer?", options: ["Services people book", "Products people buy", "Experiences people join"] },
};

export function evaluateFirstHunterGate(fields: readonly HunterFieldInput[]): FirstHunterGate {
  const byField = new Map(fields.map((f) => [f.field, f]));
  const usable = HUNTER_CANONICAL_FIELDS.filter((field) => {
    const input = byField.get(field);
    return input && (input.status === "confirmed" || input.status === "source-backed") && Boolean(input.value?.trim());
  });
  const wrong = HUNTER_CANONICAL_FIELDS.filter((field) => byField.get(field)?.status === "wrong");
  const missingRequired = REQUIRED.filter((field) => !usable.includes(field));
  const askLater: AskLaterQuestion[] = [...OPTIONAL, ...missingRequired.filter((f) => f === "offer")]
    .filter((field) => !usable.includes(field))
    .map((field) => ({
      field,
      question: QUESTIONS[field]!.question,
      options: [...QUESTIONS[field]!.options],
      optional: true as const,
      surfaces: ["onboarding", "ask", "today"] as AskLaterQuestion["surfaces"],
    }));
  const ready = usable.length >= 4 && wrong.length === 0 && missingRequired.length === 0;
  return {
    ready,
    usableCount: usable.length,
    totalFields: 7,
    wrongCount: wrong.length,
    missingRequired,
    askLater,
    reason: ready
      ? `First Hunter run ready: ${usable.length}/7 usable, wrong 0. Optional fields can be confirmed later.`
      : wrong.length
        ? `Blocked: ${wrong.length} wrong-as-fact field(s) (${wrong.join(", ")}). Fix or mark unknown before Hunter.`
        : missingRequired.length
          ? `Blocked: required ${missingRequired.join(", ")} missing. Optional fields never block.`
          : `Blocked: ${usable.length}/7 usable, need 4/7.`,
  };
}

/** Benchmark scoring: correct / safe-unknown / wrong per canonical field. */
export interface BenchmarkBrandResult {
  brand: string;
  correct: number;
  safeUnknown: number;
  wrong: number;
  hunterReady: boolean;
}
export function scoreBenchmark(
  brands: ReadonlyArray<{ brand: string; fields: readonly HunterFieldInput[] }>,
): { brands: BenchmarkBrandResult[]; correct: number; safeUnknown: number; wrong: number; total: number; hunterReady: number } {
  const results = brands.map(({ brand, fields }) => {
    const gate = evaluateFirstHunterGate(fields);
    return {
      brand,
      correct: fields.filter((f) => f.status === "confirmed" || f.status === "source-backed").length,
      safeUnknown: fields.filter((f) => f.status === "unknown" || f.status === "suggestion").length,
      wrong: fields.filter((f) => f.status === "wrong").length,
      hunterReady: gate.ready,
    };
  });
  return {
    brands: results,
    correct: results.reduce((n, r) => n + r.correct, 0),
    safeUnknown: results.reduce((n, r) => n + r.safeUnknown, 0),
    wrong: results.reduce((n, r) => n + r.wrong, 0),
    total: results.length * 7,
    hunterReady: results.filter((r) => r.hunterReady).length,
  };
}
