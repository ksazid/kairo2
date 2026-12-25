/**
 * Solution 1 structured media provenance (light: no classifier/
 * vectors, safe for UI). Caption never decides. An unknown
 * hyphenated role actor beside an owner/brand/AI claim is stock,
 * never Your photo / AI image, and the stock publish prompt is
 * never suppressed for that stock decision.
 */
import {
  mediaSourceLabel, resolveMediaSource,
  type MediaRecordLike, type MediaSource,
} from "./media-source";

export const SEMANTIC_PUBLISH_MEDIA_PROMPT = [
  "Add your photo", "Generate AI", "Publish stock",
] as const;

const ROLE_HEAD =
  "(?:planner|organiser|organizer|negotiator|manager|chef|therapist|stylist|trainer|nurse|sommelier|coordinator|consultant|agent|broker|host|concierge|receptionist|photographer|videographer|designer|marketer|assistant|director|specialist|practitioner|technician|instructor|coach|barber|aesthetician|esthetician|dentist|doctor|surgeon|physiotherapist|housekeeper|supervisor|representative|ambassador|influencer|creator|partner|vendor|supplier|contractor|freelancer|operator|attendant|server|waiter|waitress|bartender|barista|baker|florist|decorator|stager|valuer|surveyor|architect|engineer|developer|editor|writer|producer|presenter|model|actor|actress)";
const HYPHEN_ROLE = `[a-z]+(?:-[a-z]+)*-?${ROLE_HEAD}`;
const UNKNOWN_HYPHEN_ROLE_RE = new RegExp(
  [
    // wedding-planner-uploaded-by-owner / -replaced-by-owner /
    // -generated-by-ai / -brand-asset
    `\\b${HYPHEN_ROLE}-(?:uploaded|replaced|generated|created|photographed|shot|provided|supplied)-by-(?:owner|brand|ai)\\b`,
    `\\b${HYPHEN_ROLE}-brand-asset\\b`,
    // owner-replaced-by-wedding-planner / ai-generated-by-...
    `\\b(?:owner|brand|ai)-(?:uploaded|replaced|generated|created|photographed|shot|provided|supplied)-by-${HYPHEN_ROLE}\\b`,
    // wedding-planner-uploaded / owner-swapped-by-wedding-planner
    `\\b${HYPHEN_ROLE}-(?:uploaded|replaced|generated|created|photographed|shot)\\b`,
    `\\b(?:owner|brand|ai)-swapped-by-${HYPHEN_ROLE}\\b`,
    // Spaced/camel-ish actor claims in attribution text.
    `\\b[a-z]+[ -]${ROLE_HEAD}\\s+(?:uploaded|replaced|generated|created|photographed)\\b[^.]{0,30}\\b(?:owner|brand|ai)\\b`,
  ].join("|"),
  "i",
);

function provenanceStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    out.push(value);
    // CamelCase compounds: weddingPlannerUploadedByOwner.
    out.push(value.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase());
    return;
  }
  if (value && typeof value === "object") {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      provenanceStrings(entry, out);
    }
  }
}

export function semanticUnknownHyphenRoleActor(input: {
  refs?: readonly MediaRecordLike[];
  mediaSource?: unknown;
  mediaAttribution?: unknown;
}): boolean {
  const strings: string[] = [];
  provenanceStrings(input.mediaSource, strings);
  provenanceStrings(input.mediaAttribution, strings);
  for (const ref of input.refs ?? []) provenanceStrings(ref, strings);
  return strings.some((value) =>
    UNKNOWN_HYPHEN_ROLE_RE.test(value.replace(/_/g, "-")));
}

/* Receipt-only provenance (Phase 2): exact receipt source enum
   mirroring migration 0068. Any compound/brand-infix/unknown
   source string is unknown -> stock, structurally. Names,
   captions and attribution prose never create a receipt. */
const RECEIPT_SOURCES = new Set([
  "ai", "ai-generated", "generated-by-ai", "ai-image", "ai-photo",
  "artificial-intelligence", "gen-ai", "generative-ai", "generated",
  "uploaded", "owner", "owner-upload", "user-upload", "user",
  "manual-upload", "brand-asset", "brand", "brand-photo", "website",
  "site", "stock", "licensed-stock", "sample", "unsplash", "pexels",
  "template", "composite", "none",
]);
export function semanticUnknownReceipt(input: {
  refs?: readonly MediaRecordLike[];
  mediaSource?: unknown;
}): boolean {
  const claim = typeof input.mediaSource === "string"
    ? input.mediaSource.trim().toLowerCase().replace(/[\s_]+/g, "-")
    : undefined;
  if (claim && !["owner", "brand", "stock", "ai", "none"].includes(claim)) {
    return true;
  }
  for (const ref of input.refs ?? []) {
    const raw = ref.source ?? ref.mediaSource ?? ref.sourceType
      ?? ref.generatedBy ?? ref.origin;
    if (typeof raw !== "string" || !raw.trim()) continue;
    const normalized = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
    if (!RECEIPT_SOURCES.has(normalized)) return true;
  }
  return false;
}

export function semanticMediaDecision(input: {
  explicitUpload?: boolean;
  explicitGenerate?: boolean;
  refs?: readonly MediaRecordLike[];
  mediaSource?: unknown;
  mediaAttribution?: unknown;
  hasMedia?: boolean;
  /** Accepted and ignored by contract: caption never decides. */
  caption?: string;
}): {
  mediaSource: MediaSource | undefined;
  label: string | undefined;
  publishPrompt: readonly string[] | null;
  /** Provenance receipt: why this label, caption never decides. */
  provenanceReceipt: string;
} {
  void input.caption;
  // Unknown hyphen-role actor overrides every owner/brand/AI
  // claim, including a caller boolean riding on those refs.
  if (semanticUnknownHyphenRoleActor(input)
    || semanticUnknownReceipt(input)) {
    return {
      mediaSource: "stock",
      label: mediaSourceLabel({ mediaSource: "stock" }),
      publishPrompt: SEMANTIC_PUBLISH_MEDIA_PROMPT,
      provenanceReceipt: "unknown-receipt:stock",
    };
  }
  if (input.explicitUpload) {
    return { mediaSource: "owner", label: "Your photo", publishPrompt: null,
      provenanceReceipt: "explicit-upload:owner" };
  }
  if (input.explicitGenerate) {
    return { mediaSource: "ai", label: "AI image", publishPrompt: null,
      provenanceReceipt: "explicit-generate:ai" };
  }
  const info = resolveMediaSource({
    ...(input.refs !== undefined ? { refs: input.refs } : {}),
    ...(input.mediaSource !== undefined ? { mediaSource: input.mediaSource } : {}),
    ...(input.mediaAttribution !== undefined
      ? { mediaAttribution: input.mediaAttribution } : {}),
    hasMedia: input.hasMedia ?? (input.refs ? input.refs.length > 0 : undefined),
  });
  if (info.mediaSource === "none") {
    return { mediaSource: "none", label: undefined, publishPrompt: null,
      provenanceReceipt: "no-media:none" };
  }
  const mediaSource = info.mediaSource ?? "stock";
  return {
    mediaSource,
    label: mediaSourceLabel({ mediaSource }),
    publishPrompt: mediaSource === "stock" ? SEMANTIC_PUBLISH_MEDIA_PROMPT : null,
    provenanceReceipt: `structured-provenance:${mediaSource}`,
  };
}
