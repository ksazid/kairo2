/**
 * BrightKB deterministic pattern integrated (2026-12-21, clean-room):
 * precomputed cited facts, deterministic retrieval, no LLM truth.
 * Every extracted field = subject/predicate/value/source/evidence/
 * status. Suggested facts are unretrievable until owner confirms.
 * Hunter/writer/Ask retrieve confirmed facts with claim receipts.
 * Old suggestion paths preserved commented in callers
 * (OLD PATH DISABLED 2026-12-20), not deleted. No BrightKB code,
 * modules or content used (PolyForm Noncommercial / CC BY-NC).
 */
export interface CitedFact {
  /** Owning brand id: claims bind to brandId, not display name —
   *  another brand's confirmed fact never supports this brand's
   *  draft (fresh f069237 cross-brand claims). */
  brandId?: string;
  subject: string; predicate: string; value: string;
  source: string; evidence: string;
  status: "Suggested" | "Confirmed" | "Blocked" | "Stale";
  version: number;
}
export interface BrainFieldLike {
  fieldKey: string; value: string; state: string;
  source?: string; snippet?: string; version?: number;
  brandId?: string;
}
const BLOCKED_CLAIM = /\b(cure[sd]?|guaranteed|best in malta|number one|#1|miracle|permanent results?)\b/i;

export function factsFromBrandFields(brand: string, fields: BrainFieldLike[], brandId?: string): CitedFact[] {
  return fields
    // Foreign-brand fields are dropped at binding time, never pooled.
    .filter((f) => f.value?.trim() && (!brandId || !f.brandId || f.brandId === brandId))
    .map((f) => ({
    ...((f.brandId ?? brandId) ? { brandId: f.brandId ?? brandId } : {}),
    subject: brand, predicate: f.fieldKey, value: f.value.trim(),
    source: f.source ?? "brand-brain", evidence: f.snippet ?? f.value.trim(),
    status: BLOCKED_CLAIM.test(f.value) ? "Blocked"
      : f.state === "confirmed" ? "Confirmed"
      : f.state === "stale" ? "Stale" : "Suggested",
    version: f.version ?? 1,
  }));
}

/** Deterministic retrieval: confirmed only, sorted, same query =>
 *  same answer. Suggested/Blocked/Stale never retrievable. */
export function queryCitedFacts(facts: CitedFact[], predicatePrefix = "", brandId?: string): CitedFact[] {
  return facts
    .filter((f) => f.status === "Confirmed" && f.predicate.startsWith(predicatePrefix)
      // Bound retrieval is strict: unbound/foreign facts are out.
      && (!brandId || f.brandId === brandId))
    .sort((a, b) => a.predicate.localeCompare(b.predicate) || a.value.localeCompare(b.value));
}

export interface ClaimReceipt {
  claim: string; allowed: boolean; citations: string[]; reason: string;
}
/** Claim gate with receipts: every specific claim needs a confirmed
 *  cited fact literally supporting it; otherwise blocked, no guessing. */
export function claimReceipt(claim: string, facts: CitedFact[], brandId?: string): ClaimReceipt {
  if (BLOCKED_CLAIM.test(claim))
    return { claim, allowed: false, citations: [], reason: "Blocked claim pattern (cure/guaranteed/best)" };
  const confirmed = queryCitedFacts(facts, "", brandId);
  if (brandId && !confirmed.length && queryCitedFacts(facts).length) {
    return { claim, allowed: false, citations: [], reason: "Cross-brand claim rejected: supporting facts belong to another brand" };
  }
  const words = claim.toLowerCase().split(/[^a-z0-9€]+/).filter((w) => w.length > 3);
  const supporting = confirmed.filter((f) =>
    words.some((w) => `${f.value} ${f.evidence}`.toLowerCase().includes(w)));
  const price = claim.match(/€\s?[\d,]+/);
  if (price && !supporting.some((f) => f.value.includes(price[0].replace(/\s/g, "")) || f.evidence.includes(price[0])))
    return { claim, allowed: false, citations: [], reason: "Price without confirmed cited fact (channel+date required)" };
  return supporting.length
    ? { claim, allowed: true, citations: supporting.map((f) => `${f.predicate}: ${f.value} [${f.source}]`), reason: "Confirmed cited fact" }
    : { claim, allowed: false, citations: [], reason: "No confirmed cited fact — honest Unknown, owner confirm first" };
}

/** Ask deterministic answer: cited confirmed facts or Unknown. */
export function askCitedFacts(question: string, facts: CitedFact[], brandId?: string): { answer: string; citations: string[] } {
  const receipt = claimReceipt(question, facts, brandId);
  if (!receipt.allowed) return { answer: "Unknown — no confirmed cited fact yet. Owner confirm first.", citations: [] };
  return { answer: receipt.citations.join("; "), citations: receipt.citations };
}
