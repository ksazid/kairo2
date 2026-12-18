import type { DiscoveryEvidence } from "@kairo/agent-contracts";
import { model2vecSimilarity } from "@kairo/domain/sector-routing";

/**
 * OSS Hunter hybrid ranking: BM25 lexical relevance + Model2Vec
 * semantic similarity (bounded potion-base-8M bundle, ranking only —
 * never evidence, never truth). Deterministic, no network, no spend.
 * Strict Malta+sector+offer gating still decides what may supplement
 * the evergreen base; this only orders candidates.
 */

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "your", "you",
  "our", "are", "was", "were", "has", "have", "will", "can", "all",
  "more", "new", "get", "how", "what", "when", "where", "who", "why",
]);

export function hybridTokens(text: string): string[] {
  return (text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

/** Classic BM25 (k1=1.2, b=0.75) of each document against the query. */
export function bm25Scores(query: string, documents: readonly string[]): number[] {
  const queryTerms = [...new Set(hybridTokens(query))];
  if (!queryTerms.length || !documents.length) return documents.map(() => 0);
  const docTokens = documents.map((doc) => hybridTokens(doc));
  const avgLength = docTokens.reduce((sum, tokens) => sum + tokens.length, 0) / Math.max(1, docTokens.length);
  const documentFrequency = new Map<string, number>();
  for (const tokens of docTokens) {
    for (const term of new Set(tokens)) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }
  const k1 = 1.2;
  const b = 0.75;
  return docTokens.map((tokens) => {
    const frequencies = new Map<string, number>();
    for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
    let score = 0;
    for (const term of queryTerms) {
      const tf = frequencies.get(term) ?? 0;
      if (!tf) continue;
      const df = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (documents.length - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (tokens.length / Math.max(1, avgLength)))));
    }
    return score;
  });
}

export interface HybridRankedEvidence {
  item: DiscoveryEvidence;
  bm25: number;
  semantic: number;
  score: number;
}

/**
 * Order evidence by 0.6 * normalized BM25 + 0.4 * clipped Model2Vec
 * cosine. Ties break by sourceUrl so ordering is deterministic.
 */
export function rankEvidenceHybrid(
  query: string,
  items: readonly DiscoveryEvidence[],
): HybridRankedEvidence[] {
  const documents = items.map((item) => `${item.title} ${item.summary ?? ""}`);
  const lexical = bm25Scores(query, documents);
  const maxLexical = Math.max(0, ...lexical);
  return items
    .map((item, index) => {
      const bm25 = maxLexical > 0 ? (lexical[index] ?? 0) / maxLexical : 0;
      const semantic = Math.max(0, model2vecSimilarity(query, documents[index] ?? ""));
      return { item, bm25, semantic, score: 0.6 * bm25 + 0.4 * semantic };
    })
    .sort((a, b) => b.score - a.score || a.item.sourceUrl.localeCompare(b.item.sourceUrl));
}
