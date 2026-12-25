import {
  SECTOR_ROUTING_DIM,
  SECTOR_ROUTING_PROTOTYPE_IDS,
  SECTOR_ROUTING_PROTOTYPE_SCALES,
  SECTOR_ROUTING_PROTOTYPE_VECTORS_B64,
  SECTOR_ROUTING_TOKEN_SCALES,
  SECTOR_ROUTING_TOKEN_VECTORS_B64,
  SECTOR_ROUTING_VOCAB,
} from "./sector-routing-vectors";

/**
 * Embedding sector routing (Model2Vec potion-base-8M, bounded subset).
 *
 * Suggestion only: this never confirms a sector. Deterministic regex
 * classification in brand-sector.ts stays primary; this runs only as a
 * fallback when that is missing or conflicting, and the owner still
 * confirms. "generic" is never suggested (General is an explicit owner
 * choice) but its prototype competes as a baseline: a specialist must
 * beat both the runner-up specialist and the generic-business prototype
 * by the margin, which keeps ambiguous retail/boutique wording and
 * unsupported grocery-style text from producing a guess.
 *
 * Calibration (held-out paraphrases, 4 per specialist sector + 6
 * no-match, simulated on the exact quantized bundle): argmax 55/56,
 * at threshold 0.30 / margin 0.03 suggested-correct 54/56,
 * wrong-suggest 0, abstained 2, no-match false-suggest 1/6
 * (car rental -> motorcycles, an adjacent unsupported sector).
 */
export type SectorRoutingPackId = (typeof SECTOR_ROUTING_PROTOTYPE_IDS)[number];

export const SECTOR_ROUTING_SCORE_THRESHOLD = 0.3;
export const SECTOR_ROUTING_MARGIN_THRESHOLD = 0.03;
/** Short ambiguous labels ("Property", "Beauty products") never guess. */
export const SECTOR_ROUTING_MIN_DISTINCT_TOKENS = 4;
const MAX_TOKENS = 256;

export interface SectorRoutingSuggestion {
  /** Suggested specialist pack, or null when no suggestion clears the gates. */
  sectorPackId: Exclude<SectorRoutingPackId, "generic"> | null;
  /** Cosine of the best specialist prototype (0 when nothing matched). */
  score: number;
  /** Best specialist minus max(runner-up specialist, generic baseline). */
  margin: number;
  runnerUp: { sectorPackId: SectorRoutingPackId; score: number } | null;
  matchedTokenCount: number;
  distinctTokenCount: number;
}

interface DecodedBundle {
  tokenIndex: Map<string, number>;
  tokenVectors: Int8Array;
  /** Unit-normalized dequantized prototype vectors, row per prototype id. */
  prototypes: Float32Array;
}

let bundle: DecodedBundle | undefined;

function decodeBase64Int8(chunks: readonly string[]): Int8Array {
  const base64 = chunks.join("");
  if (typeof atob === "function") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Int8Array(bytes.buffer);
  }
  const buffer = Buffer.from(base64, "base64");
  return new Int8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

function loadBundle(): DecodedBundle {
  if (bundle) return bundle;
  const tokenIndex = new Map(SECTOR_ROUTING_VOCAB.map((token, index) => [token, index]));
  const tokenVectors = decodeBase64Int8(SECTOR_ROUTING_TOKEN_VECTORS_B64);
  const prototypeVectors = decodeBase64Int8(SECTOR_ROUTING_PROTOTYPE_VECTORS_B64);
  const prototypes = new Float32Array(SECTOR_ROUTING_PROTOTYPE_IDS.length * SECTOR_ROUTING_DIM);
  for (let row = 0; row < SECTOR_ROUTING_PROTOTYPE_IDS.length; row += 1) {
    const scale = SECTOR_ROUTING_PROTOTYPE_SCALES[row] ?? 1;
    let norm = 0;
    for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) {
      const value = (prototypeVectors[row * SECTOR_ROUTING_DIM + col] ?? 0) * scale;
      prototypes[row * SECTOR_ROUTING_DIM + col] = value;
      norm += value * value;
    }
    const inverse = norm > 0 ? 1 / Math.sqrt(norm) : 0;
    for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) {
      prototypes[row * SECTOR_ROUTING_DIM + col] = (prototypes[row * SECTOR_ROUTING_DIM + col] ?? 0) * inverse;
    }
  }
  bundle = { tokenIndex, tokenVectors, prototypes };
  return bundle;
}

/**
 * Lowercase, strip accents, split to words, then per word: whole word if
 * in the bounded vocab, else a light plural stem, else greedy WordPiece
 * with ## continuations if every piece is in vocab. Unknown words drop.
 */
export function tokenizeSectorRoutingText(text: string): string[] {
  const { tokenIndex } = loadBundle();
  const words = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];
  const tokens: string[] = [];
  for (const word of words) {
    if (tokens.length >= MAX_TOKENS) break;
    if (tokenIndex.has(word)) {
      tokens.push(word);
      continue;
    }
    const stems = [
      ...(word.endsWith("s") ? [word.slice(0, -1)] : []),
      ...(word.endsWith("es") ? [word.slice(0, -2)] : []),
      ...(word.endsWith("ies") ? [`${word.slice(0, -3)}y`] : []),
    ];
    const stem = stems.find((candidate) => tokenIndex.has(candidate));
    if (stem) {
      tokens.push(stem);
      continue;
    }
    const pieces = wordPiece(word, tokenIndex);
    if (pieces) tokens.push(...pieces);
  }
  return tokens.slice(0, MAX_TOKENS);
}

function wordPiece(word: string, tokenIndex: Map<string, number>): string[] | null {
  const pieces: string[] = [];
  let start = 0;
  while (start < word.length) {
    let end = word.length;
    let piece: string | undefined;
    while (start < end) {
      const candidate = start === 0 ? word.slice(start, end) : `##${word.slice(start, end)}`;
      if (tokenIndex.has(candidate)) {
        piece = candidate;
        break;
      }
      end -= 1;
    }
    if (!piece) return null;
    pieces.push(piece);
    start = end;
  }
  return pieces;
}

export function suggestSectorPackFromText(
  text: string,
  options: { scoreThreshold?: number; marginThreshold?: number } = {},
): SectorRoutingSuggestion {
  const scoreThreshold = options.scoreThreshold ?? SECTOR_ROUTING_SCORE_THRESHOLD;
  const marginThreshold = options.marginThreshold ?? SECTOR_ROUTING_MARGIN_THRESHOLD;
  const { tokenIndex, tokenVectors, prototypes } = loadBundle();
  const tokens = tokenizeSectorRoutingText(text);
  const distinctTokenCount = new Set(tokens).size;
  const empty: SectorRoutingSuggestion = {
    sectorPackId: null, score: 0, margin: 0, runnerUp: null,
    matchedTokenCount: tokens.length, distinctTokenCount,
  };
  if (!tokens.length) return empty;

  // Mean-pool known token vectors (sum; cosine is scale-invariant).
  // Raw model norms carry zipf weighting, so stopwords barely move it.
  const pooled = new Float32Array(SECTOR_ROUTING_DIM);
  for (const token of tokens) {
    const row = tokenIndex.get(token);
    if (row === undefined) continue;
    const scale = SECTOR_ROUTING_TOKEN_SCALES[row] ?? 1;
    const offset = row * SECTOR_ROUTING_DIM;
    for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) {
      pooled[col] = (pooled[col] ?? 0) + (tokenVectors[offset + col] ?? 0) * scale;
    }
  }
  let norm = 0;
  for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) norm += (pooled[col] ?? 0) ** 2;
  if (norm === 0) return empty;
  const inverseNorm = 1 / Math.sqrt(norm);

  const scores = SECTOR_ROUTING_PROTOTYPE_IDS.map((sectorPackId, row) => {
    let dot = 0;
    const offset = row * SECTOR_ROUTING_DIM;
    for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) {
      dot += (pooled[col] ?? 0) * inverseNorm * (prototypes[offset + col] ?? 0);
    }
    return { sectorPackId, score: dot };
  });
  const specialists = scores
    .filter((entry) => entry.sectorPackId !== "generic")
    .sort((a, b) => b.score - a.score);
  const generic = scores.find((entry) => entry.sectorPackId === "generic");
  const best = specialists[0];
  if (!best) return empty;
  const runnerUp = [specialists[1], generic]
    .filter((entry): entry is { sectorPackId: SectorRoutingPackId; score: number } => entry !== undefined)
    .sort((a, b) => b.score - a.score)[0] ?? null;
  const margin = best.score - (runnerUp?.score ?? 0);
  const clears = best.score >= scoreThreshold
    && margin >= marginThreshold
    && distinctTokenCount >= SECTOR_ROUTING_MIN_DISTINCT_TOKENS;
  return {
    sectorPackId: clears ? (best.sectorPackId as Exclude<SectorRoutingPackId, "generic">) : null,
    score: best.score,
    margin,
    runnerUp,
    matchedTokenCount: tokens.length,
    distinctTokenCount,
  };
}

/**
 * Model2Vec mean-pooled cosine similarity between two texts, using the
 * same bounded potion-base-8M bundle as sector routing. Ranking signal
 * only: never evidence, never truth, never a confirmation. Returns 0
 * when either side has no known tokens.
 */
export function model2vecSimilarity(a: string, b: string): number {
  const left = embedModel2VecText(a);
  const right = embedModel2VecText(b);
  if (!left || !right) return 0;
  let dot = 0;
  for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) dot += (left[col] ?? 0) * (right[col] ?? 0);
  return Math.max(-1, Math.min(1, dot));
}

/** Mean-pooled unit embedding from the bounded bundle, or null
 *  when no token is known. Exported for the Solution 1+2 semantic
 *  evidence classifier (flag default OFF); ranking/routing signal
 *  only, never evidence or confirmation. */
export function embedModel2VecText(text: string): Float32Array | null {
  const { tokenIndex, tokenVectors } = loadBundle();
  const tokens = tokenizeSectorRoutingText(text);
  if (!tokens.length) return null;
  const pooled = new Float32Array(SECTOR_ROUTING_DIM);
  for (const token of tokens) {
    const row = tokenIndex.get(token);
    if (row === undefined) continue;
    const scale = SECTOR_ROUTING_TOKEN_SCALES[row] ?? 1;
    const offset = row * SECTOR_ROUTING_DIM;
    for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) {
      pooled[col] = (pooled[col] ?? 0) + (tokenVectors[offset + col] ?? 0) * scale;
    }
  }
  let norm = 0;
  for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) norm += (pooled[col] ?? 0) ** 2;
  if (norm === 0) return null;
  const inverse = 1 / Math.sqrt(norm);
  for (let col = 0; col < SECTOR_ROUTING_DIM; col += 1) pooled[col] = (pooled[col] ?? 0) * inverse;
  return pooled;
}
