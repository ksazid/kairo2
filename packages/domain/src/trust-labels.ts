/**
 * Trust labels for values Kairo shows or uses.
 *
 * Conservative by design — a value is only as trusted as its weakest
 * evidence:
 * - "verified": read from a connected source AND a sync/capture time is
 *   known. Without both, it is never verified.
 * - "owner-declared": the owner confirmed or supplied it. Trusted as the
 *   owner's word, not independently checked.
 * - "ai-inferred": suggested/inferred by AI or of unknown origin. Context
 *   only until the owner confirms it.
 * - "blocked": an inferred price, proof or discount claim. These must
 *   never be presented as fact; the truth gate wins over any label here.
 */

export type TrustLabel = "verified" | "owner-declared" | "ai-inferred" | "blocked";

export type TrustClaimKind = "price" | "proof" | "discount" | "metric" | "fact" | "other";

export type TrustInput = {
  /** What the value claims. Price/proof/discount are blocked when inferred. */
  kind?: TrustClaimKind | string;
  /** Existing state vocabulary: confirmed, suggested, inferred, review, stale… */
  state?: string;
  /** Existing origin vocabulary: user-confirmed, source-backed, ai-inferred, unknown. */
  origin?: string;
  /** Connected source evidence. Both fields are required for "verified". */
  source?: { connected?: boolean; syncedAt?: string | null; capturedAt?: string | null };
};

export const TRUST_LABEL_META: Record<TrustLabel, { label: string; description: string }> = {
  verified: { label: "Verified", description: "From a connected source, with a known sync time." },
  "owner-declared": { label: "Owner-declared", description: "Confirmed or supplied by the owner; not independently checked." },
  "ai-inferred": { label: "AI-inferred", description: "Suggested by AI or unknown origin; confirm before relying on it." },
  blocked: { label: "Blocked", description: "Inferred price, proof or discount — never shown as fact." },
};

const BLOCKED_KINDS = new Set(["price", "proof", "discount"]);
const INFERRED = new Set(["suggested", "inferred", "ai-inferred", "review", "needs-review", "unknown", "stale", "sample", "preview"]);
const OWNER = new Set(["confirmed", "owner-declared", "user-confirmed", "owner", "declared"]);

function norm(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function hasSync(source: TrustInput["source"]): boolean {
  const at = source?.syncedAt ?? source?.capturedAt;
  return typeof at === "string" && at.trim().length > 0 && Number.isFinite(Date.parse(at));
}

export function classifyTrustLabel(input: TrustInput): TrustLabel {
  const kind = norm(input.kind) || "other";
  const state = norm(input.state);
  const origin = norm(input.origin);
  const inferred = INFERRED.has(state) || INFERRED.has(origin);
  const ownerDeclared = OWNER.has(state) || OWNER.has(origin);

  // Inferred price/proof/discount is blocked outright — even a connected
  // source does not rescue a value the AI itself inferred.
  if (inferred && BLOCKED_KINDS.has(kind)) return "blocked";

  // Verified requires a connected source plus a known sync/capture time,
  // and the value must not be merely inferred.
  if (!inferred && input.source?.connected === true && hasSync(input.source)) return "verified";

  if (ownerDeclared && !inferred) return "owner-declared";

  // Source-backed but unconfirmed, sample/preview, or unknown origin:
  // conservatively AI-inferred until the owner confirms it.
  return "ai-inferred";
}

const SENSITIVE_FIELD = /price|pricing|offer|discount|proof|review|rating|testimonial|salary|fee|cost/i;

/** Derive a chip for a Brand Brain field from its existing state/origin. */
export function trustLabelForBrandField(field: {
  fieldKey?: string;
  key?: string;
  state?: string;
  origin?: string;
}): TrustLabel {
  const key = field.fieldKey ?? field.key ?? "";
  const kind: TrustClaimKind = /discount/i.test(key)
    ? "discount"
    : /proof|review|rating|testimonial/i.test(key)
      ? "proof"
      : SENSITIVE_FIELD.test(key)
        ? "price"
        : "fact";
  return classifyTrustLabel({ kind, state: field.state, origin: field.origin });
}

/** Derive a chip for a metric: verified only for live, synced source data. */
export function trustLabelForMetric(metric: {
  sample?: boolean;
  connected?: boolean;
  syncedAt?: string | null;
  capturedAt?: string | null;
}): TrustLabel {
  if (metric.sample) return "ai-inferred";
  return classifyTrustLabel({
    kind: "metric",
    source: { connected: metric.connected, syncedAt: metric.syncedAt, capturedAt: metric.capturedAt },
  });
}
