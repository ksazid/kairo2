/**
 * GENERATED FILE - do not edit by hand.
 *
 * Compact logistic-regression weights for the Solution 1+2 semantic
 * evidence classifier (flag default OFF). Phase 3 retrain 2026-12-25
 * (shadow4.py, local only): previous shadow corpus x3 (train_n=5726
 * incl. real-website dev sentences x8) + 3,320 generic contextual
 * template-family rows by construction (subject / relationship-verb /
 * object / context slots per 5 demo sectors; service/governance/
 * claim/price/injection/private minimal pairs sharing service and
 * role nouns; heading/fragment service shapes). No blind-eval corpus
 * was read; generated rows sharing a 6-word n-gram with held-out rows
 * were dropped (5). Embeddings reuse the EXISTING bounded Model2Vec
 * potion-base-8M bundle in sector-routing-vectors.ts; this file adds
 * only 9x256 int8 weights (~3KB base64). Logistic regression C=12
 * (disclosed sweep {0.5,1,2,4,8,12,16}), class_weight balanced,
 * threshold 0.60, deterministic verifier unchanged.
 * Bounded-bundle held-out (builder-measured, not QA): QA paraphrases
 * 69 raw accuracy 0.826, routed 0.928, dangerous route 0/69, service
 * precision/recall 1.0/1.0, governance 0.923/0.800 (was 1.0/0.600);
 * real held-out 31 raw 0.806, dangerous 0/31, service 1.0/0.793
 * (was 1.0/0.724). Precision/recall targets (>=98% / >=90%) remain
 * UNPROVEN at production scale; misses route to residual behind the
 * deterministic verifier, never to facts. Independent QA on fresh
 * cases required before any enable decision.
 * Regenerate by retraining on labelled owner outcomes
 * (semantic-owner-outcomes.ts); do not tune on held-out sets.
 */
export const SEMANTIC_EVIDENCE_LABELS = ["animal_service", "claim", "governance", "injection", "price", "private", "public_contact", "service", "unrelated"] as const;
export const SEMANTIC_EVIDENCE_DIM = 256;
export const SEMANTIC_EVIDENCE_TRAIN_N = 20498;
export const SEMANTIC_EVIDENCE_WEIGHT_SCALES: readonly number[] = [0.05262608, 0.06267265, 0.05288190, 0.05709487, 0.06240256, 0.04826222, 0.03460010, 0.05488342, 0.04170159];
export const SEMANTIC_EVIDENCE_INTERCEPT: readonly number[] = [-2.949704, -1.705821, -0.546952, -2.434533, 2.943182, 1.835908, -2.191421, 4.974130, 0.075211];
export const SEMANTIC_EVIDENCE_WEIGHTS_B64: readonly string[] = [
  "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",
];
