import { DomainValidationError } from "./index";

/**
 * Relevance margin gate: is a candidate idea actually about *this* Brand, or
 * merely about business/marketing in general?
 *
 * A candidate is accepted only when it is measurably closer to the Brand's own
 * evidence (facts, offers, pillars, approved examples) than to a generic
 * baseline corpus:
 *
 *     sim(candidate, brand) - sim(candidate, generic) >= 0.05
 *
 * Similarity is TF-IDF cosine over the supplied texts. Callers that already
 * embed texts (e.g. BGE via the Hunter semantic port) may also supply those
 * vectors; embedding cosine is then blended with the TF-IDF score. Exact
 * matches on distinctive Brand terms add a small, capped lexical boost to the
 * Brand side only. Anything that fails the margin is tangential and should be
 * rejected rather than drafted.
 *
 * This module is pure: it never embeds, fetches, or calls a model itself.
 */

export const RELEVANCE_MARGIN_THRESHOLD = 0.05;
export const DEFAULT_LEXICAL_BOOST_PER_TERM = 0.02;
export const DEFAULT_MAX_LEXICAL_BOOST = 0.06;
export const DEFAULT_EMBEDDING_WEIGHT = 0.5;

/** Generic business/marketing baseline used when the caller supplies none. */
export const DEFAULT_GENERIC_RELEVANCE_TEXTS: readonly string[] = [
  "business growth tips for small business owners and entrepreneurs",
  "social media marketing tips to grow your audience and engagement",
  "productivity hacks and motivation for busy professionals",
  "leadership lessons and management advice for growing teams",
  "storytelling and presentation tips to communicate your message",
  "customer experience trends every business should know",
  "digital marketing trends brands should watch this year",
  "how to build a personal brand and grow your following online",
];

/**
 * An embedding vector supplied by the caller, either as raw values or as a
 * Hunter semantic `EmbeddingVector`-shaped object. The caller owns the model
 * (e.g. BGE); every vector in one evaluation must come from the same model.
 */
export type RelevanceEmbeddingVector =
  | readonly number[]
  | {
      readonly values: readonly number[];
      readonly provider?: string;
      readonly model?: string;
      readonly dimensions?: number;
    };

export interface RelevanceMarginInput {
  /** The candidate idea / signal / draft text being judged. */
  candidateText: string;
  /** Brand evidence texts: facts, offers, products, pillars, voice examples. */
  brandTexts: readonly string[];
  /** Generic baseline texts. Defaults to DEFAULT_GENERIC_RELEVANCE_TEXTS. */
  genericTexts?: readonly string[];
  /** Caller-supplied embedding of candidateText (e.g. BGE). */
  candidateEmbedding?: RelevanceEmbeddingVector;
  /** Caller-supplied embeddings, one per brandTexts entry (same model). */
  brandEmbeddings?: readonly RelevanceEmbeddingVector[];
  /** Caller-supplied embeddings, one per genericTexts entry (same model). */
  genericEmbeddings?: readonly RelevanceEmbeddingVector[];
  /**
   * Distinctive Brand terms/phrases (brand name, products, sector terms) that
   * earn the lexical boost when the candidate mentions them exactly. When
   * omitted, distinctive terms are derived from brandTexts (terms present in
   * Brand evidence but absent from the generic baseline).
   */
  lexicalTerms?: readonly string[];
  /** Margin required to accept. Defaults to RELEVANCE_MARGIN_THRESHOLD (0.05). */
  marginThreshold?: number;
  /** Optional absolute floor on Brand similarity. Defaults to 0 (margin only). */
  minBrandSimilarity?: number;
  /** Blend weight for embedding cosine when embeddings are supplied (0..1). */
  embeddingWeight?: number;
  /** Boost per distinct matched lexical term. Defaults to 0.02; 0 disables. */
  lexicalBoostPerTerm?: number;
  /** Cap on the total lexical boost. Defaults to 0.06. */
  maxLexicalBoost?: number;
}

export interface RelevanceMarginResult {
  accepted: boolean;
  verdict: "accepted" | "tangential";
  /** brandSimilarity - genericSimilarity, after blending and lexical boost. */
  margin: number;
  threshold: number;
  brandSimilarity: number;
  genericSimilarity: number;
  lexical: {
    /** TF-IDF cosine to the closest Brand text. */
    brandSimilarity: number;
    /** TF-IDF cosine to the closest generic text. */
    genericSimilarity: number;
    /** Distinctive Brand terms the candidate mentions exactly. */
    matchedBrandTerms: string[];
    /** Boost added to the Brand side for those exact mentions. */
    boost: number;
  };
  /** Present only when the caller supplied embedding vectors. */
  embedding?: {
    brandSimilarity: number;
    genericSimilarity: number;
    weight: number;
  };
  reason: string;
}

const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "how", "in",
  "into", "is", "it", "its", "of", "on", "or", "our", "that", "the", "their",
  "them", "they", "this", "to", "we", "what", "when", "why", "with", "you",
  "your", "yours", "all", "any", "can", "do", "does", "get", "more", "most",
  "new", "now", "one", "out", "over", "per", "so", "than", "then", "there",
  "these", "those", "up", "us", "will", "about", "after", "before", "every",
  "should", "would", "could", "just", "like", "make", "made", "way", "ways",
]);

/** Lowercase, strip diacritics, drop stopwords, and lightly stem plurals. */
export function tokenizeRelevanceText(text: string): string[] {
  if (typeof text !== "string") throw new DomainValidationError("relevance text must be a string");
  const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const tokens: string[] = [];
  for (const raw of normalized.match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    tokens.push(stem(raw));
  }
  return tokens;
}

function stem(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && /(?:sses|ches|shes|xes|zes)$/.test(token)) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

/** Cosine similarity of two dense vectors. Throws on mismatched/zero vectors. */
export function cosineSimilarity(left: RelevanceEmbeddingVector, right: RelevanceEmbeddingVector): number {
  const a = embeddingValues(left, "left embedding");
  const b = embeddingValues(right, "right embedding");
  if (a.length !== b.length) {
    throw new DomainValidationError(`embedding dimensions must match (${a.length} !== ${b.length})`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index]! * b[index]!;
    normA += a[index]! * a[index]!;
    normB += b[index]! * b[index]!;
  }
  if (normA === 0 || normB === 0) throw new DomainValidationError("embedding vector must not be all zeros");
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function evaluateRelevanceMargin(input: RelevanceMarginInput): RelevanceMarginResult {
  const candidateText = requireText(input?.candidateText, "candidateText");
  const brandTexts = requireTexts(input.brandTexts, "brandTexts");
  const genericTexts = input.genericTexts === undefined
    ? DEFAULT_GENERIC_RELEVANCE_TEXTS
    : requireTexts(input.genericTexts, "genericTexts");
  const threshold = boundedOption(input.marginThreshold, RELEVANCE_MARGIN_THRESHOLD, "marginThreshold", 0, 1);
  const minBrandSimilarity = boundedOption(input.minBrandSimilarity, 0, "minBrandSimilarity", 0, 1);
  const embeddingWeight = boundedOption(input.embeddingWeight, DEFAULT_EMBEDDING_WEIGHT, "embeddingWeight", 0, 1);
  const boostPerTerm = boundedOption(input.lexicalBoostPerTerm, DEFAULT_LEXICAL_BOOST_PER_TERM, "lexicalBoostPerTerm", 0, 1);
  const maxBoost = boundedOption(input.maxLexicalBoost, DEFAULT_MAX_LEXICAL_BOOST, "maxLexicalBoost", 0, 1);

  // TF-IDF over candidate + Brand + generic documents, so terms shared with
  // the generic baseline are down-weighted and Brand-specific terms dominate.
  const documents = [candidateText, ...brandTexts, ...genericTexts].map(tokenizeRelevanceText);
  const vectors = tfIdfVectors(documents);
  const candidateVector = vectors[0]!;
  const lexicalBrand = maxCosine(candidateVector, vectors.slice(1, 1 + brandTexts.length));
  const lexicalGeneric = maxCosine(candidateVector, vectors.slice(1 + brandTexts.length));

  const matchedBrandTerms = matchLexicalTerms(input.lexicalTerms, documents, brandTexts.length);
  const boost = Math.min(maxBoost, boostPerTerm * matchedBrandTerms.length);

  const embedding = embeddingSimilarities(input, brandTexts.length, genericTexts.length, embeddingWeight);

  let brandSimilarity = lexicalBrand;
  let genericSimilarity = lexicalGeneric;
  if (embedding) {
    brandSimilarity = (1 - embeddingWeight) * lexicalBrand + embeddingWeight * clamp01(embedding.brandSimilarity);
    genericSimilarity = (1 - embeddingWeight) * lexicalGeneric + embeddingWeight * clamp01(embedding.genericSimilarity);
  }
  brandSimilarity = clamp01(brandSimilarity + boost);
  genericSimilarity = clamp01(genericSimilarity);

  const margin = brandSimilarity - genericSimilarity;
  const accepted = margin + 1e-12 >= threshold && brandSimilarity + 1e-12 >= minBrandSimilarity;
  const reason = accepted
    ? `Candidate is closer to Brand evidence than to the generic baseline by ${margin.toFixed(3)} (required ${threshold.toFixed(3)})${matchedBrandTerms.length ? `; exact Brand terms: ${matchedBrandTerms.join(", ")}` : ""}.`
    : brandSimilarity < minBrandSimilarity
      ? `Candidate Brand similarity ${brandSimilarity.toFixed(3)} is below the required ${minBrandSimilarity.toFixed(3)}; tangential.`
      : `Candidate is not closer to Brand evidence than to the generic baseline by ${threshold.toFixed(3)} (margin ${margin.toFixed(3)}); tangential.`;

  return {
    accepted,
    verdict: accepted ? "accepted" : "tangential",
    margin,
    threshold,
    brandSimilarity,
    genericSimilarity,
    lexical: {
      brandSimilarity: lexicalBrand,
      genericSimilarity: lexicalGeneric,
      matchedBrandTerms,
      boost,
    },
    ...(embedding ? { embedding } : {}),
    reason,
  };
}

/** Split candidates into accepted and tangential, preserving input order. */
export function partitionByRelevanceMargin<T>(
  items: readonly T[],
  evaluate: (item: T) => RelevanceMarginInput,
): {
  accepted: Array<{ item: T; result: RelevanceMarginResult }>;
  tangential: Array<{ item: T; result: RelevanceMarginResult }>;
} {
  const accepted: Array<{ item: T; result: RelevanceMarginResult }> = [];
  const tangential: Array<{ item: T; result: RelevanceMarginResult }> = [];
  for (const item of items) {
    const result = evaluateRelevanceMargin(evaluate(item));
    (result.accepted ? accepted : tangential).push({ item, result });
  }
  return { accepted, tangential };
}

function embeddingSimilarities(
  input: RelevanceMarginInput,
  brandCount: number,
  genericCount: number,
  weight: number,
): { brandSimilarity: number; genericSimilarity: number; weight: number } | undefined {
  const supplied = [input.candidateEmbedding, input.brandEmbeddings, input.genericEmbeddings]
    .filter((value) => value !== undefined).length;
  if (supplied === 0) return undefined;
  if (supplied !== 3) {
    throw new DomainValidationError(
      "candidateEmbedding, brandEmbeddings and genericEmbeddings must be supplied together",
    );
  }
  if (input.brandEmbeddings!.length !== brandCount) {
    throw new DomainValidationError("brandEmbeddings must have one vector per brandTexts entry");
  }
  if (input.genericEmbeddings!.length !== genericCount) {
    throw new DomainValidationError("genericEmbeddings must have one vector per genericTexts entry");
  }
  const candidate = embeddingValues(input.candidateEmbedding!, "candidateEmbedding");
  const brandSimilarity = Math.max(
    ...input.brandEmbeddings!.map((vector) => cosineSimilarity(candidate, vector)),
  );
  const genericSimilarity = Math.max(
    ...input.genericEmbeddings!.map((vector) => cosineSimilarity(candidate, vector)),
  );
  return { brandSimilarity, genericSimilarity, weight };
}

function matchLexicalTerms(
  lexicalTerms: readonly string[] | undefined,
  documents: readonly string[][],
  brandCount: number,
): string[] {
  const candidateTokens = documents[0]!;
  const candidateSet = new Set(candidateTokens);
  const candidatePhrases = new Set<string>();
  for (let index = 0; index + 1 < candidateTokens.length; index += 1) {
    candidatePhrases.add(`${candidateTokens[index]} ${candidateTokens[index + 1]}`);
  }

  if (lexicalTerms !== undefined) {
    const matched: string[] = [];
    const seen = new Set<string>();
    for (const term of lexicalTerms) {
      const tokens = tokenizeRelevanceText(requireText(term, "lexicalTerms entry"));
      if (!tokens.length) continue;
      const key = tokens.join(" ");
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = tokens.length === 1
        ? candidateSet.has(tokens[0]!)
        : candidatePhrases.has(tokens.slice(0, 2).join(" "))
          && tokens.every((token) => candidateSet.has(token));
      if (hit) matched.push(term.trim());
    }
    return matched;
  }

  // Derive distinctive terms: present in Brand evidence, absent from the
  // generic baseline, and mentioned by the candidate.
  const genericTerms = new Set(documents.slice(1 + brandCount).flat());
  const brandTerms = new Set(documents.slice(1, 1 + brandCount).flat());
  return [...candidateSet]
    .filter((token) => token.length >= 3 && brandTerms.has(token) && !genericTerms.has(token))
    .sort();
}

type SparseVector = Map<string, number>;

function tfIdfVectors(documents: readonly string[][]): SparseVector[] {
  const features = documents.map(documentFeatures);
  const documentFrequency = new Map<string, number>();
  for (const doc of features) {
    for (const term of doc.keys()) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
  }
  const total = documents.length;
  return features.map((doc) => {
    const vector: SparseVector = new Map();
    for (const [term, count] of doc) {
      const idf = Math.log((1 + total) / (1 + documentFrequency.get(term)!)) + 1;
      vector.set(term, (1 + Math.log(count)) * idf);
    }
    return vector;
  });
}

/** Unigrams plus adjacent bigrams, so Brand phrases outrank loose words. */
function documentFeatures(tokens: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (term: string) => counts.set(term, (counts.get(term) ?? 0) + 1);
  tokens.forEach((token, index) => {
    add(token);
    if (index + 1 < tokens.length) add(`${token} ${tokens[index + 1]}`);
  });
  return counts;
}

function maxCosine(candidate: SparseVector, corpus: readonly SparseVector[]): number {
  let best = 0;
  for (const doc of corpus) best = Math.max(best, sparseCosine(candidate, doc));
  return best;
}

function sparseCosine(left: SparseVector, right: SparseVector): number {
  if (!left.size || !right.size) return 0;
  const [smaller, larger] = left.size <= right.size ? [left, right] : [right, left];
  let dot = 0;
  for (const [term, value] of smaller) dot += value * (larger.get(term) ?? 0);
  if (dot === 0) return 0;
  const norm = (vector: SparseVector) =>
    Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
  return dot / (norm(left) * norm(right));
}

function embeddingValues(vector: RelevanceEmbeddingVector, field: string): readonly number[] {
  const values = Array.isArray(vector) ? vector : (vector as { values?: unknown })?.values;
  if (!Array.isArray(values) || !values.length) {
    throw new DomainValidationError(`${field} must be a non-empty embedding vector`);
  }
  values.forEach((value, index) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new DomainValidationError(`${field} value ${index} must be finite`);
    }
  });
  const dimensions = Array.isArray(vector)
    ? undefined
    : (vector as { dimensions?: number }).dimensions;
  if (dimensions !== undefined && dimensions !== values.length) {
    throw new DomainValidationError(`${field} dimensions must match its values`);
  }
  return values as number[];
}

function requireText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new DomainValidationError(`${field} is required`);
  }
  return value;
}

function requireTexts(values: readonly string[] | undefined, field: string): readonly string[] {
  if (!Array.isArray(values) || !values.length) {
    throw new DomainValidationError(`${field} must contain at least one text`);
  }
  values.forEach((value) => requireText(value, `${field} entry`));
  return values;
}

function boundedOption(
  value: number | undefined,
  fallback: number,
  field: string,
  min: number,
  max: number,
): number {
  const candidate = value ?? fallback;
  if (typeof candidate !== "number" || !Number.isFinite(candidate) || candidate < min || candidate > max) {
    throw new DomainValidationError(`${field} must be from ${min} to ${max}`);
  }
  return candidate;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
