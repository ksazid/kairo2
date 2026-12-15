import type { CriticFinding, CriticResult } from "./review";
import { isMarketingAdvisoryFinding, marketingGuardrailFindings } from "./marketing-frameworks";
import { truncateAtWordBoundary } from "./brand-grounding";

/**
 * Deterministic content-quality policy.
 *
 * The model critic judges wording; it must not invent structural blockers.
 * Brand-voice findings are only blocking when confirmed voice evidence was
 * actually supplied, CTA findings only when the brief requires a CTA, and
 * advisory-only reviews never block approval. Facts that can be checked in
 * code (prohibited wording, required CTA, channel limits, hashtag/link
 * rules, unsupported numeric/superlative claims) are checked here, not by
 * asking a model.
 */

export type BrandEvidenceField = {
  fieldKey: string;
  value: string;
  state: string;
}

export type ReviewEvidence = {
  objective?: string;
  topic?: string;
  audience?: string;
  intendedCta?: string;
  ctaRequired: boolean;
  hasVoiceEvidence: boolean;
  brandVoice: {
    tone?: string;
    vocabulary?: string;
    prohibitedWording: string[];
    approvedExamples: string[];
  };
  /** Confirmed brand facts a caption may rely on without a research claim. */
  approvedFacts: string[];
}

const PLACEHOLDER = /^(?:not specified|none|no cta|n\/a|na|tbd|learn more)$/i;
const FACT_KEYS = [
  "identity.description",
  "identity.offers",
  "identity.products",
  "identity.products-services",
  "identity.geography",
  "identity.language",
  "content.terminology",
  "positioning.value-proposition",
  "audience.primary",
];

function clean(value: string | undefined, max: number): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? truncateAtWordBoundary(text, max) : undefined;
}

function confirmed(fields: readonly BrandEvidenceField[], key: string): string | undefined {
  const field = fields.find((item) => item.fieldKey === key && item.state === "confirmed");
  return field ? clean(field.value, 4_000) : undefined;
}

/** Split a brand list field ("a, b; c" or one per line) into bounded phrases. */
export function parsePhraseList(value: string | undefined, maxPhrases = 24): string[] {
  if (!value) return [];
  const phrases = value
    .split(/[\n;,•·]+/)
    .map((phrase) => phrase.replace(/^[-*]\s*/, "").trim())
    .filter((phrase) => phrase.length >= 2 && phrase.length <= 80);
  return [...new Set(phrases.map((phrase) => phrase.toLowerCase()))]
    .slice(0, maxPhrases)
    .map((lower) => phrases.find((phrase) => phrase.toLowerCase() === lower)!);
}

/** Approved examples: at most five, each bounded, total bounded. */
export function approvedExamples(value: string | undefined): string[] {
  if (!value) return [];
  const parts = value
    .split(/\n\s*\n/)
    .flatMap((part) => (part.includes("\n") && part.length > 600 ? part.split("\n") : [part]))
    .map((part) => part.trim())
    .filter(Boolean);
  const examples: string[] = [];
  let total = 0;
  for (const part of parts) {
    if (examples.length >= 5 || total >= 2_500) break;
    const example = truncateAtWordBoundary(part, Math.min(600, 2_500 - total));
    examples.push(example);
    total += example.length;
  }
  return examples;
}

export function buildReviewEvidence(
  fields: readonly BrandEvidenceField[] | undefined,
  brief: { objective?: string; topic?: string; audience?: string; cta?: string },
): ReviewEvidence {
  const all = fields ?? [];
  const tone = confirmed(all, "voice.tone");
  const vocabulary = confirmed(all, "voice.vocabulary");
  const examples = approvedExamples(all.find((f) => f.fieldKey === "voice.examples" && f.state === "confirmed")?.value);
  const cta = clean(brief.cta, 500);
  const intendedCta = cta && !PLACEHOLDER.test(cta) ? cta : undefined;
  // An asset CTA field alone does not make a CTA mandatory: campaign assets
  // always carry one, often generic. It is required only when the objective
  // itself asks for an audience action.
  const objectiveRequiresCta = /\b(?:saves?|comments?|shares?|follows?|subscri\w+|bookings?|buy|purchase|sign ups?|downloads?|visits?|clicks?|regist\w+|convert|conversion|leads?|enquir\w+|inquir\w+|drive (?:traffic|sales|bookings|sign)|call to action|cta)\b/i
    .test(brief.objective ?? "");
  const audience = clean(brief.audience, 500);
  return {
    ...(clean(brief.objective, 1_000) ? { objective: clean(brief.objective, 1_000) } : {}),
    ...(clean(brief.topic, 500) ? { topic: clean(brief.topic, 500) } : {}),
    ...(audience && !PLACEHOLDER.test(audience) ? { audience } : {}),
    ...(intendedCta ? { intendedCta } : {}),
    ctaRequired: Boolean(intendedCta && objectiveRequiresCta),
    hasVoiceEvidence: Boolean(tone || vocabulary || examples.length),
    brandVoice: {
      ...(tone ? { tone: truncateAtWordBoundary(tone, 600) } : {}),
      ...(vocabulary ? { vocabulary: truncateAtWordBoundary(vocabulary, 600) } : {}),
      prohibitedWording: [
        ...parsePhraseList(confirmed(all, "voice.prohibited-wording")),
        ...parsePhraseList(confirmed(all, "boundaries.claims-to-avoid")),
      ].slice(0, 32),
      approvedExamples: examples,
    },
    approvedFacts: FACT_KEYS.flatMap((key) => {
      const value = confirmed(all, key);
      return value ? [truncateAtWordBoundary(value, 600)] : [];
    }),
  };
}

/**
 * Bounded brand context for drafting prompts: confirmed fields first,
 * voice/examples prioritised, hard character budget so a large Brand Brain
 * cannot crowd out the claims and brief.
 */
export function boundedBrandContext(
  fields: readonly BrandEvidenceField[] | undefined,
  budgetChars = 6_000,
): { fields: BrandEvidenceField[]; approvedExamples: string[] } {
  // Deep grounding fields (language, signature phrases, offers, place,
  // pains, terminology) outrank generic content fields so a bounded
  // prompt keeps what makes drafts sound like this business.
  const deepOrder = [
    "identity.language", "voice.vocabulary", "voice.prohibited-wording",
    "identity.offers", "identity.geography", "audience.pains",
    "audience.motivations", "content.terminology",
  ];
  const priority = (key: string) =>
    key === "voice.examples" ? 0
    : deepOrder.includes(key) ? 1 + deepOrder.indexOf(key) / 100
    : key.startsWith("voice.") ? 2
    : key.startsWith("boundaries.") ? 3
    : key.startsWith("identity.") || key.startsWith("positioning.") ? 4
    : key.startsWith("audience.") ? 5
    : 6;
  const usable = (fields ?? [])
    .filter((field) => field.state !== "stale" && field.value.trim())
    .sort((a, b) =>
      Number(b.state === "confirmed") - Number(a.state === "confirmed") ||
      priority(a.fieldKey) - priority(b.fieldKey));
  const selected: BrandEvidenceField[] = [];
  let used = 0;
  for (const field of usable) {
    if (used >= budgetChars) break;
    const value = truncateAtWordBoundary(field.value, Math.min(1_200, budgetChars - used));
    if (!value) continue;
    selected.push({ fieldKey: field.fieldKey, state: field.state, value });
    used += value.length;
  }
  const examplesField = (fields ?? []).find(
    (field) => field.fieldKey === "voice.examples" && field.state === "confirmed",
  );
  return { fields: selected, approvedExamples: approvedExamples(examplesField?.value) };
}

const CHANNEL_LIMITS: Record<string, number> = {
  instagram: 2_200,
  linkedin: 3_000,
  facebook: 5_000,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsPhrase(content: string, phrase: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(phrase)}(?![\\p{L}\\p{N}])`, "iu").test(content);
}

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "to", "for", "of", "in", "on", "your", "you",
  "this", "that", "with", "before", "after", "next", "full", "more",
]);

function ctaPresent(content: string, intendedCta: string): boolean {
  const normalized = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (normalized(content).includes(normalized(intendedCta))) return true;
  const tokens = [...new Set(normalized(intendedCta).split(" ").filter((token) => token.length > 2 && !STOP_WORDS.has(token)))];
  if (!tokens.length) return true;
  const present = tokens.filter((token) => containsPhrase(content, token));
  // The action verb plus most of the intended object counts as the same CTA
  // ("Save this checklist…" satisfied by "Save this for your next ride").
  return present.includes(tokens[0]!) && present.length / tokens.length >= 0.5;
}

export type DeterministicCheckInput = {
  channel: string;
  format: string;
  content: string;
  evidence: ReviewEvidence;
  /** Texts of supporting claims the version cites, for grounding checks. */
  supportingClaimTexts?: readonly string[];
}

export function deterministicContentFindings(input: DeterministicCheckInput): CriticFinding[] {
  const findings: CriticFinding[] = [];
  const content = input.content;
  const channel = input.channel.trim().toLowerCase();

  for (const phrase of input.evidence.brandVoice.prohibitedWording) {
    if (containsPhrase(content, phrase)) {
      findings.push({
        code: "prohibited-brand-language",
        severity: "revision",
        message: `Remove the prohibited wording “${phrase}” and save a new version.`,
      });
    }
  }

  if (input.evidence.ctaRequired && input.evidence.intendedCta && !ctaPresent(content, input.evidence.intendedCta)) {
    findings.push({
      code: "missing-required-cta",
      severity: "revision",
      message: `Add the intended call to action: “${input.evidence.intendedCta}”.`,
    });
  }

  const limit = CHANNEL_LIMITS[channel];
  if (limit && content.length > limit) {
    findings.push({
      code: "channel-copy-limit",
      severity: "revision",
      message: `Shorten the caption to ${limit} characters or fewer before approval.`,
    });
  }

  const hashtags = content.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  if (channel === "instagram" && hashtags.length > 30) {
    findings.push({
      code: "too-many-hashtags",
      severity: "revision",
      message: `Instagram allows at most 30 hashtags; this caption has ${hashtags.length}.`,
    });
  } else if (channel === "linkedin" && hashtags.length > 5) {
    findings.push({
      code: "hashtag-overuse",
      severity: "advisory",
      message: "Consider keeping LinkedIn hashtags to five or fewer.",
    });
  }

  if (channel === "instagram" && /https?:\/\/\S+/i.test(content)) {
    findings.push({
      code: "instagram-caption-link",
      severity: "advisory",
      message: "Links in Instagram captions are not clickable; point readers to the profile link instead.",
    });
  }

  // Grounding: numeric specifics and superlatives that appear nowhere in the
  // cited claims, approved brand facts, or the brief itself are flagged.
  // Advisory, because a human may know the source; the critic still judges.
  const groundingText = [
    ...(input.supportingClaimTexts ?? []),
    ...input.evidence.approvedFacts,
    input.evidence.topic ?? "",
    input.evidence.objective ?? "",
    input.evidence.intendedCta ?? "",
    ...input.evidence.brandVoice.approvedExamples,
  ].join("\n");
  const numbers = [...new Set(content.match(/\d+(?:[.,]\d+)?%?/g) ?? [])]
    .filter((number) => !groundingText.includes(number.replace(/%$/, "")));
  if (numbers.length) {
    findings.push({
      code: "unsupported-numeric-claim",
      severity: "advisory",
      message: `Check these numbers against your evidence before approving: ${numbers.slice(0, 6).join(", ")}.`,
    });
  }
  findings.push(...marketingGuardrailFindings(content, groundingText));
  const superlative = content.match(/\b(?:best|fastest|cheapest|guaranteed|number one|#1|100%)\b/i)?.[0];
  if (superlative && !containsPhrase(groundingText, superlative)) {
    findings.push({
      code: "unsupported-superlative",
      severity: "advisory",
      message: `“${superlative}” is a strong claim; keep it only if your evidence supports it.`,
    });
  }

  return findings;
}

const BRAND_VOICE_FINDING = /brand[- ]?(?:fit|voice)|voice evidence|off[- ]brand|brand identity/i;
const CTA_FINDING = /\bcta\b|call[- ]to[- ]action/i;
const AUDIENCE_FINDING = /audience[- ]?fit|target audience|audience (?:is )?(?:not|un)(?:specified|identified|clear)/i;
const STRUCTURE_FINDING = /headline|structure|heading|carousel|slide/i;

/**
 * Deterministic post-filter over model findings. A finding the user cannot
 * act on — because the evidence it needs was never supplied, or the format
 * does not need it — becomes advisory. Passing is then decided by whether
 * any revision finding remains, never by the model's own passed flag.
 */
export function normalizeCriticResult(
  result: CriticResult,
  context: { evidence: ReviewEvidence; channel: string; format: string; carousel?: boolean },
): CriticResult {
  const format = context.format.trim().toLowerCase();
  const singleCaption = !context.carousel &&
    ["image", "post", "static", "reel", "video", "text"].includes(format);
  const findings = result.findings.map((finding) => {
    if (finding.severity !== "revision") return finding;
    const text = `${finding.code} ${finding.message}`;
    const downgrade =
      isMarketingAdvisoryFinding(finding.code, finding.message) ||
      (!context.evidence.hasVoiceEvidence && BRAND_VOICE_FINDING.test(text)) ||
      (!context.evidence.ctaRequired && CTA_FINDING.test(text)) ||
      (!context.evidence.audience && AUDIENCE_FINDING.test(text)) ||
      (singleCaption && STRUCTURE_FINDING.test(text) && !/unsupported|truth|claim/i.test(text));
    return downgrade ? { ...finding, severity: "advisory" as const } : finding;
  });
  return {
    passed: !findings.some((finding) => finding.severity === "revision"),
    score: result.score,
    findings,
  };
}

/** Format-appropriate critic rubric; never the full carousel rubric by default. */
export function criticRubric(input: {
  channel: string;
  format: string;
  carousel?: boolean;
  evidence: ReviewEvidence;
}): string[] {
  const format = input.format.trim().toLowerCase();
  const rubric = ["truth-consistency"];
  if (input.evidence.hasVoiceEvidence) rubric.push("brand-fit");
  if (input.evidence.audience) rubric.push("audience-fit");
  rubric.push("clarity", "usefulness");
  if (input.carousel || format === "carousel") rubric.push("originality", "hook-quality", "structure");
  else if (format === "reel" || format === "video") rubric.push("hook-quality");
  else if (input.channel.trim().toLowerCase() === "linkedin") rubric.push("structure");
  if (input.evidence.ctaRequired) rubric.push("cta");
  // Marketing criteria are advisory: shareability/memorability feedback
  // names the next driver to improve and never blocks approval alone.
  if (["image", "post", "static", "reel", "video", "carousel"].includes(format) || input.carousel) {
    rubric.push("shareability", "memorability");
  }
  rubric.push("channel-fit");
  return rubric;
}
