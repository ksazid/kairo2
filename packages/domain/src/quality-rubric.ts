/**
 * Visible content-quality rubric (saleable backlog §7.2).
 *
 * Seven dimensions, 0–2 each. Ship bar: total ≥ 11/14, Truth = 2, Hook ≥ 1.
 *
 * Honesty rule: a dimension is only scored when deterministic data in hand
 * can actually check it. Otherwise the score is `null` and the basis is
 * "needs-human-qa" — Kairo never invents a number it cannot support.
 * Truth and Voice therefore stay unscored until a readiness review has run
 * (or, in the free eval, until cited claims / voice evidence are supplied).
 * The rubric advises; it never blocks approval by itself. Approval gating
 * stays with the readiness review.
 */

export type QualityDimensionKey =
  | "truth" | "specificity" | "hook" | "native" | "voice" | "usefulness" | "cleanliness";

export type QualityDimension = {
  key: QualityDimensionKey;
  label: string;
  /** 0–2 when checked, null when the data in hand cannot judge it. */
  score: 0 | 1 | 2 | null;
  basis: "checked" | "needs-human-qa";
  /** Plain en-GB reason for the score, or why it is not scored yet. */
  reason: string;
  /** One concrete next fix when the score is below 2. */
  fix?: string;
};

export type QualityFinding = { code?: string; severity?: string; message: string };

export type QualityRubricInput = {
  caption: string;
  /** post | image | reel | video | carousel (any case). */
  format: string;
  channel: string;
  title?: string;
  audience?: string;
  objective?: string;
  cta?: string;
  /** Production media is attached (not a placeholder / text concept). */
  hasMedia?: boolean;
  slideCount?: number;
  altText?: string;
  reviewStatus?: "review" | "revision-required" | "passed" | "archived" | null;
  findings?: readonly QualityFinding[];
  /** Claims recorded for the reviewed version; undefined = not reviewed yet. */
  editorialClaimCount?: number;
  /** Confirmed tone/vocabulary/examples exist for this brand. */
  hasVoiceEvidence?: boolean;
};

export type QualityRubric = {
  dimensions: QualityDimension[];
  /** Sum of checked dimensions only. */
  total: number;
  /** 2 × number of checked dimensions. */
  maxChecked: number;
  checkedCount: number;
  shipBar: { minTotal: 11; maxTotal: 14; truthMustBe: 2; hookAtLeast: 1 };
  /** True only when every dimension is checked and the bar is met. */
  meetsShipBar: boolean;
  verdict: "meets-ship-bar" | "close" | "not-ready" | "needs-checks";
  verdictLabel: string;
  /** Questions to ask instead of inventing a fact. */
  missingFactQuestions: string[];
};

export const SHIP_BAR = { minTotal: 11, maxTotal: 14, truthMustBe: 2, hookAtLeast: 1 } as const;

const PLACEHOLDER_VALUE = /^(?:not specified|none|no cta|n\/a|na|tbd|learn more|general audience|everyone)$/i;
const GENERIC_PHRASES = [
  "great content", "amazing", "awesome", "quality service", "best service",
  "check us out", "check it out", "don't miss out", "do not miss out",
  "exciting news", "we are thrilled", "thrilled to announce", "game-changer",
  "game changer", "synergy", "leverage", "world-class", "one-stop shop",
  "your one stop", "something for everyone", "follow for more",
];
const HOOK_PATTERNS: Array<[RegExp, string]> = [
  [/\?\s*$/, "a question"],
  [/^\s*(?:stop|never|don't|do not|avoid|quit)\b/i, "a clear warning"],
  [/\b(?:mistake|mistakes|wrong|myth|truth about|nobody tells|no one tells)\b/i, "a mistake or myth"],
  [/^\s*(?:how|why|what|when|which)\b/i, "a how/why opener"],
  [/\b\d+\s+(?:ways|steps|tips|mistakes|things|checks|reasons|minutes|seconds)\b/i, "a numbered promise"],
  [/\bbefore you\b/i, "a before-you moment"],
  [/\bvs\.?\b|\bversus\b/i, "a comparison"],
];
const WEAK_OPENERS = /^\s*(?:welcome|introducing|hello|hi everyone|hey everyone|good (?:morning|afternoon|evening)|we (?:are|were) (?:excited|thrilled|pleased)|in today'?s (?:post|video)|check (?:us|this) out)\b/i;
const CTA_VERBS = /\b(?:save|share|comment|follow|book|call|message|dm|send|tap|click|visit|order|buy|try|tell us|let us know|tag|download|sign up|join|check|watch|swipe|reply)\b/i;
const CHANNEL_LIMITS: Record<string, number> = { instagram: 2_200, linkedin: 3_000, facebook: 5_000 };
const US_SPELLINGS: Array<[RegExp, string]> = [
  [/\borganize[ds]?\b/i, "organise"], [/\bmaximize[ds]?\b/i, "maximise"],
  [/\bfavorite\b/i, "favourite"], [/\bcenter\b/i, "centre"],
  [/\bprogram(?!me)\b/i, "programme (unless it is software)"],
];

function firstLine(caption: string): string {
  return caption.trim().split(/\n/)[0]?.trim() ?? "";
}
function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}
function meaningful(value?: string): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim();
  return text && !PLACEHOLDER_VALUE.test(text) ? text : undefined;
}
function findingMatches(findings: readonly QualityFinding[], pattern: RegExp): QualityFinding[] {
  return findings.filter((f) => pattern.test(`${f.code ?? ""} ${f.message}`));
}
function isBlocking(f: QualityFinding): boolean {
  return Boolean(f.severity) && f.severity !== "advisory";
}

function truthDimension(input: QualityRubricInput, findings: readonly QualityFinding[]): QualityDimension {
  const base = { key: "truth" as const, label: "Truth" };
  const truthFindings = findingMatches(findings,
    /stale-evidence|unsupported|truth|claim|invented|prohibited|superlative|numeric|social proof|testimonial|scarcity/i);
  // Stale / unsupported / invented claims block however the finding was
  // labelled; an "advisory" severity must not soften them into a pass.
  if (truthFindings.some((f) => isBlocking(f)
      || /stale-evidence|unsupported|invented|prohibited/i.test(`${f.code ?? ""} ${f.message}`))) {
    return { ...base, score: 0, basis: "checked",
      reason: "The readiness review found a claim it could not support.",
      fix: "Remove the unsupported claim, or add evidence for it, then check readiness again." };
  }
  if (truthFindings.length) {
    return { ...base, score: 1, basis: "checked",
      reason: "Some numbers or strong claims still need evidence.",
      fix: "Check each flagged number or claim against a source you can show." };
  }
  if (input.reviewStatus === "passed") {
    return { ...base, score: 2, basis: "checked",
      reason: input.editorialClaimCount
        ? `Readiness passed with ${input.editorialClaimCount} recorded claim${input.editorialClaimCount === 1 ? "" : "s"} and no unsupported claims.`
        : "Readiness passed and no unsupported claims were found." };
  }
  // Recorded claims alone do not prove every sentence is supported: an
  // invented or stale claim may simply not be recorded. Only a passed
  // readiness review for this exact version earns Truth 2.
  return { ...base, score: null, basis: "needs-human-qa",
    reason: "Not checked yet — run Check readiness so claims are tested against evidence.",
    fix: "Run Check readiness before approving; never publish a price, offer or result Kairo cannot source." };
}

function specificityDimension(input: QualityRubricInput): QualityDimension {
  const base = { key: "specificity" as const, label: "Specificity" };
  const caption = input.caption;
  const signals: string[] = [];
  if (/\d/.test(caption)) signals.push("a number, time or price");
  const audience = meaningful(input.audience);
  if (audience && words(audience).some((w) => w.length > 3 && caption.toLowerCase().includes(w))) {
    signals.push("the named audience");
  }
  // A capitalised place/name mid-sentence, or a quoted phrase, reads concrete.
  if (/(?<=[.!?]\s|\n|^)[^.!?\n]*\s[A-Z][a-z]{2,}\b/.test(caption) || /[“"][^”"]{3,}[”"]/.test(caption)) {
    signals.push("a named place, person or example");
  }
  if (/\b(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|evening|weekend|near|in [A-Z])\b/.test(caption)) {
    signals.push("a time or place");
  }
  const generic = GENERIC_PHRASES.filter((p) => caption.toLowerCase().includes(p));
  if (caption.trim().length < 40) {
    return { ...base, score: 0, basis: "checked", reason: "Too short to say anything specific.",
      fix: "Name who it helps, the problem, and one concrete detail or example." };
  }
  if (signals.length >= 2 && generic.length === 0) {
    return { ...base, score: 2, basis: "checked", reason: `Concrete: it includes ${signals.slice(0, 2).join(" and ")}.` };
  }
  if (signals.length >= 1 && generic.length <= 1) {
    return { ...base, score: 1, basis: "checked", reason: `Partly concrete (${signals[0]}), but it could name more.`,
      fix: "Add one real detail: a place, a price you may publish, a time, or a short example." };
  }
  return { ...base, score: 0, basis: "checked",
    reason: generic.length ? `It leans on generic wording (“${generic[0]}”) instead of facts.` : "Nothing concrete is named yet.",
    fix: "Swap generic praise for one named audience, problem, place or example." };
}

function hookDimension(input: QualityRubricInput): QualityDimension {
  const base = { key: "hook" as const, label: "Hook" };
  const line = firstLine(input.caption) || (input.title ?? "").trim();
  if (!line) {
    return { ...base, score: 0, basis: "checked", reason: "There is no opening line yet.",
      fix: "Open with the problem, a mistake, or a question your audience already asks." };
  }
  const matched = HOOK_PATTERNS.find(([pattern]) => pattern.test(line));
  const weak = WEAK_OPENERS.test(line);
  if (matched && !weak && line.length <= 110) {
    return { ...base, score: 2, basis: "checked", reason: `The first line earns attention with ${matched[1]}.` };
  }
  if (!weak && line.length <= 90 && words(line).length >= 4) {
    return { ...base, score: 1, basis: "checked", reason: "The first line is clear, but it does not yet create curiosity.",
      fix: "Try a question, a common mistake, or a numbered promise in the first line." };
  }
  return { ...base, score: 0, basis: "checked",
    reason: weak ? "The opening is a greeting or announcement, not a reason to stop scrolling."
      : "The first line is too long to work as a hook.",
    fix: "Put the benefit, mistake or question first; move greetings and context below it." };
}

function nativeDimension(input: QualityRubricInput): QualityDimension {
  const base = { key: "native" as const, label: "Native format" };
  const format = input.format.trim().toLowerCase();
  const channel = input.channel.trim().toLowerCase();
  const problems: string[] = [];
  const minor: string[] = [];
  const limit = CHANNEL_LIMITS[channel];
  if (limit && input.caption.length > limit) problems.push(`the caption is over the ${channel} limit`);
  const hashtags = input.caption.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  if (channel === "instagram" && hashtags.length > 30) problems.push("more than 30 hashtags");
  if (channel === "instagram" && /https?:\/\/\S+/i.test(input.caption)) minor.push("a link in the caption, which Instagram does not make clickable");
  if (hashtags.length > 10) minor.push("hashtag stuffing");
  if ((format === "reel" || format === "video") && input.hasMedia === false) problems.push("no video attached yet");
  if (format === "carousel" && input.slideCount !== undefined && input.slideCount < 2) problems.push("fewer than two slides");
  if ((format === "post" || format === "image") && input.hasMedia === false) problems.push("no image attached yet");
  if ((format === "post" || format === "image") && input.hasMedia && !input.altText?.trim()) minor.push("no alt text for the image");
  if (problems.length) {
    return { ...base, score: 0, basis: "checked", reason: `Not native-ready: ${problems.join("; ")}.`,
      fix: format === "reel" || format === "video"
        ? "Attach the video, add captions and a cover frame with the hook on it."
        : format === "carousel"
          ? "Give slide 1 the hook, one idea per slide, and a final call to action."
          : "Attach a real image (portrait 4:5 suits Instagram) and add alt text." };
  }
  if (minor.length) {
    return { ...base, score: 1, basis: "checked", reason: `Mostly native, apart from ${minor.join("; ")}.`,
      fix: "Fix the small format issues so the post looks made for the platform, not pasted into it." };
  }
  return { ...base, score: 2, basis: "checked",
    reason: format === "carousel" ? "Carousel shape, caption length and hashtags fit the channel."
      : format === "reel" || format === "video" ? "Video is attached and the caption fits the channel."
        : "Media, caption length and hashtags fit the channel." };
}

function voiceDimension(input: QualityRubricInput, findings: readonly QualityFinding[]): QualityDimension {
  const base = { key: "voice" as const, label: "Voice" };
  const voiceFindings = findingMatches(findings, /brand[- ]?(?:fit|voice)|voice|off[- ]brand|prohibited/i);
  if (voiceFindings.some(isBlocking)) {
    return { ...base, score: 0, basis: "checked", reason: "The review flagged wording that is off-brand or prohibited.",
      fix: "Rewrite in the words the owner actually uses; remove prohibited wording." };
  }
  if (voiceFindings.length) {
    return { ...base, score: 1, basis: "checked", reason: "The review raised a voice suggestion to consider.",
      fix: "Read it aloud: would the owner say this sentence to a customer?" };
  }
  if (input.reviewStatus === "passed") {
    // A passed review with confirmed voice evidence judged tone; without
    // that evidence it only proves nothing off-brand was flagged.
    return input.hasVoiceEvidence
      ? { ...base, score: 2, basis: "checked",
          reason: "Readiness passed against your confirmed voice evidence. The owner still gives the final say." }
      : { ...base, score: 1, basis: "checked",
          reason: "Readiness found no voice issue, but tone was not checked against approved examples.",
          fix: "Read it aloud as the owner, and add approved examples in Brand facts." };
  }
  if (input.hasVoiceEvidence) {
    return { ...base, score: 1, basis: "checked",
      reason: "No prohibited wording, but tone can only be judged against your approved examples by a person.",
      fix: "Compare the first line with an approved example before approving." };
  }
  return { ...base, score: null, basis: "needs-human-qa",
    reason: "No confirmed voice examples to check against yet, so Kairo will not guess.",
    fix: "Add two or three approved example posts in Brand facts, then read this aloud as the owner." };
}

function usefulnessDimension(input: QualityRubricInput): QualityDimension {
  const base = { key: "usefulness" as const, label: "Usefulness" };
  const caption = input.caption;
  const cta = meaningful(input.cta);
  const ctaInCaption = Boolean(cta && words(cta).filter((w) => w.length > 2)
    .some((w) => caption.toLowerCase().includes(w))) || CTA_VERBS.test(caption.split(/\n/).slice(-2).join("\n"));
  const usefulShape = /\b(?:checklist|steps?|how to|tips?|guide|mistakes?|before you|save this)\b/i.test(caption)
    || (caption.match(/(?:^|\n)\s*(?:\d+[.)]|[-•])\s/g) ?? []).length >= 2
    || caption.includes("?");
  if (ctaInCaption && usefulShape) {
    return { ...base, score: 2, basis: "checked", reason: "One clear job: it helps, and it tells the reader what to do next." };
  }
  if (ctaInCaption || usefulShape) {
    return { ...base, score: 1, basis: "checked",
      reason: ctaInCaption ? "There is a call to action, but the helpful part is thin."
        : "It is helpful, but the reader is not told what to do next.",
      fix: ctaInCaption ? "Add one save-worthy detail: a step, a check, or an example."
        : "End with one action: save, comment, book, message, or visit." };
  }
  return { ...base, score: 0, basis: "checked", reason: "No clear help and no next step for the reader.",
    fix: "Give the post one job — teach, prove, or invite — and end with that action." };
}

function cleanlinessDimension(input: QualityRubricInput): QualityDimension {
  const base = { key: "cleanliness" as const, label: "Cleanliness" };
  const caption = input.caption;
  const hard = /\b(?:lorem ipsum|tbd|placeholder|insert (?:text|name|price)|\[.*?\])\b/i.test(caption)
    || /(?:^|\n)#{1,6}\s|\*\*|claim-\d/i.test(caption);
  if (hard) {
    return { ...base, score: 0, basis: "checked", reason: "Placeholder or internal formatting is still in the copy.",
      fix: "Remove placeholders, Markdown and internal IDs before anyone sees this." };
  }
  const minor: string[] = [];
  if (/\b[A-Z]{4,}\b/.test(caption.replace(/#\S+/g, ""))) minor.push("shouting in capitals");
  if ((caption.match(/!/g) ?? []).length > 2) minor.push("too many exclamation marks");
  if (/ {2,}/.test(caption) || /\s+[,.!?]/.test(caption)) minor.push("spacing slips");
  const us = US_SPELLINGS.find(([pattern]) => pattern.test(caption));
  if (us) minor.push(`US spelling (use “${us[1]}” in en-GB)`);
  if (minor.length) {
    return { ...base, score: 1, basis: "checked", reason: `Nearly clean, apart from ${minor.join("; ")}.`,
      fix: "Tidy the small slips; clean copy is part of trust." };
  }
  return { ...base, score: 2, basis: "checked", reason: "No placeholders, formatting leaks or obvious slips." };
}

function missingFactQuestions(input: QualityRubricInput, dimensions: QualityDimension[]): string[] {
  const questions: string[] = [];
  const byKey = Object.fromEntries(dimensions.map((d) => [d.key, d])) as Record<QualityDimensionKey, QualityDimension>;
  if (!meaningful(input.audience)) questions.push("Who exactly is this for — which customer, in which place?");
  if (!meaningful(input.cta)) questions.push("What should the reader do next: save, comment, book, message or visit?");
  if (byKey.truth.score === 1 || byKey.truth.score === 0) {
    questions.push("What evidence supports the flagged number or claim — or should we remove it?");
  }
  if (/\b(?:book|buy|sale|offer|price|convert|lead|enquir)/i.test(input.objective ?? "")
      && !/(?:£|\$|₹|\d)/.test(input.caption)) {
    questions.push("What starting price or offer may we publish, and until when?");
  }
  if (byKey.specificity.score === 0) {
    questions.push("What real example, place, result or customer moment can we name (with permission)?");
  }
  if (byKey.voice.score === null) {
    questions.push("Would the owner say the first line aloud to a customer, word for word?");
  }
  if (input.hasMedia === false) {
    questions.push("Which real photo or clip of the business can we use instead of a placeholder?");
  }
  return [...new Set(questions)].slice(0, 4);
}

export function scoreQualityRubric(input: QualityRubricInput): QualityRubric {
  const findings = input.findings ?? [];
  const dimensions = [
    truthDimension(input, findings),
    specificityDimension(input),
    hookDimension(input),
    nativeDimension(input),
    voiceDimension(input, findings),
    usefulnessDimension(input),
    cleanlinessDimension(input),
  ];
  const checked = dimensions.filter((d) => d.score !== null);
  const total = checked.reduce((sum, d) => sum + (d.score ?? 0), 0);
  const truth = dimensions[0]!.score;
  const hook = dimensions[2]!.score;
  const meetsShipBar = checked.length === 7 && total >= SHIP_BAR.minTotal
    && truth === SHIP_BAR.truthMustBe && (hook ?? 0) >= SHIP_BAR.hookAtLeast;
  const verdict: QualityRubric["verdict"] = meetsShipBar ? "meets-ship-bar"
    : checked.length < 7 ? "needs-checks"
      : total >= 9 && truth === 2 ? "close" : "not-ready";
  // Readiness (the approval gate) and this advisory quality bar are
  // different things: never say "not ready" about a draft whose readiness
  // review passed, or the two panels contradict each other.
  const verdictLabel = meetsShipBar
    ? `Meets the ship bar (${total}/14, Truth 2, Hook ${hook}). A person still approves it.`
    : input.reviewStatus === "passed" && truth === 2
      ? `Readiness passed — this version can be approved. Quality is ${total}/14, below the 11/14 ship bar, so the fixes below are optional improvements, not approval blockers.`
      : verdict === "needs-checks"
        ? `${total}/${checked.length * 2} on checked items. ${7 - checked.length} item${7 - checked.length === 1 ? "" : "s"} still need${7 - checked.length === 1 ? "s" : ""} a check before this can meet the ship bar (11/14, Truth 2, Hook at least 1).`
        : verdict === "close"
          ? `${total}/14 — close to the quality ship bar. Fix the lowest items to reach 11/14 with Truth 2 and Hook at least 1.`
          : `${total}/14 — below the quality ship bar (11/14, Truth 2, Hook at least 1). Readiness review decides approval.`;
  return {
    dimensions, total, maxChecked: checked.length * 2, checkedCount: checked.length,
    shipBar: { ...SHIP_BAR }, meetsShipBar, verdict, verdictLabel,
    missingFactQuestions: missingFactQuestions(input, dimensions),
  };
}

/** Hook and structure guidance by format. Plain en-GB, no hype. */
export const FORMAT_HOOK_GUIDANCE: Record<string, { label: string; hooks: string[]; structure: string; avoid: string }> = {
  post: {
    label: "Post",
    hooks: ["“Most [audience] get [thing] wrong before [moment].”",
      "“Before you [action], check [one detail].”",
      "“[Place] on a [day]: [specific, true detail].”"],
    structure: "Hook line, one helpful point with a real example, one call to action, then hashtags.",
    avoid: "Greetings, announcements and generic praise in the first line.",
  },
  reel: {
    label: "Reel",
    hooks: ["Show the result or problem in the first two seconds, with the hook as on-screen text.",
      "“Stop doing [common mistake] — do this instead.”",
      "“Watch what happens when [specific action].”"],
    structure: "Hook frame, one idea per clip, burned-in captions, cover frame with the hook, call to action at the end.",
    avoid: "Silent or generic stock-looking video, and claims the footage does not show.",
  },
  carousel: {
    label: "Carousel",
    hooks: ["Slide 1: “3 [mistakes/checks] before you [action]” — with a reason to swipe.",
      "Slide 1: the myth; slide 2 onwards: the truth, one point per slide.",
      "Slide 1: a checklist title the reader will want to save."],
    structure: "Hook slide, one idea per slide, proof or example, final slide with one call to action.",
    avoid: "Walls of text, repeating the caption on every slide, and no swipe reason.",
  },
};

/** Niche template packs (backlog §7.5): hook formulas, structure, banned claims. */
export type NicheTemplate = {
  id: string; label: string; hooks: string[]; structure: string; cta: string; avoid: string;
};
export const NICHE_TEMPLATES: NicheTemplate[] = [
  { id: "general", label: "General local business",
    hooks: ["“Before you [action], check [detail].”", "“The mistake we see every week in [place].”", "“What [price/time] actually includes.”"],
    structure: "Hook, one helpful point, real example, one call to action.",
    cta: "Save this, or message us with your question.",
    avoid: "Invented prices, testimonials or results." },
  { id: "clinic", label: "Clinic",
    hooks: ["“Myth or fact: [common belief]?”", "“3 signs it is time to get [symptom] checked.”", "“What actually happens at a first [appointment].”"],
    structure: "Myth or checklist, plain explanation, when to seek care, booking step.",
    cta: "Message us to book, or save this for later.",
    avoid: "Medical promises, cure claims, before/after guarantees." },
  { id: "salon", label: "Salon",
    hooks: ["“This [style] took [true time] — here is why.”", "“Before you book [treatment], know this.”", "“[Stylist]’s one tip for [hair/skin problem].”"],
    structure: "Before/after or tip, honest price-menu clarity, how to book.",
    cta: "Tap to book, or save this look for your visit.",
    avoid: "Filtered results presented as real, offers without expiry rules." },
  { id: "restaurant", label: "Restaurant / café",
    hooks: ["“[Dish] comes off the [oven/grill] at [time].”", "“How our [dish] is made, in 20 seconds.”", "“Lunch in [place] for [true price] — what you get.”"],
    structure: "Dish close-up, process or proof, location and booking step.",
    cta: "Book a table, or save this for your next visit.",
    avoid: "Stock food photos passed off as your dishes, invented reviews." },
  { id: "real-estate", label: "Real estate",
    hooks: ["“[Price] in [area] — what it really buys.”", "“The mistake buyers make on a first viewing.”", "“60-second tour: [one honest highlight, one honest limit].”"],
    structure: "Price/location clarity first, tour or mistake, site-visit step.",
    cta: "Message us to arrange a viewing.",
    avoid: "Hidden charges, guaranteed returns, photos that mislead on size." },
  { id: "coaching", label: "Coaching / education",
    hooks: ["“The mistake costing [students] marks in [topic].”", "“A 3-step framework for [result], without the fluff.”", "“Free [resource]: what is inside, honestly.”"],
    structure: "Mistake or framework, worked example, free resource or webinar step.",
    cta: "Comment for the free resource, or save this framework.",
    avoid: "Invented ranks, results or testimonials." },
  { id: "d2c", label: "D2C / product",
    hooks: ["“Watch [product] solve [specific problem].”", "“[Product] vs [usual alternative], honestly.”", "“The objection we hear most — answered.”"],
    structure: "Problem demo, comparison or proof, offer with real terms.",
    cta: "Tap to shop, or save this comparison.",
    avoid: "Fake scarcity, invented social proof, unproven health claims." },
  { id: "local-service", label: "Local service",
    hooks: ["“This job in [area] took [true time]. Here is the before and after.”", "“3 checks before you hire a [trade].”", "“What [starting price] includes — and what it does not.”"],
    structure: "Real job proof, trust signals, area served, WhatsApp step.",
    cta: "Message us on WhatsApp for a quote.",
    avoid: "Other firms’ photos, guaranteed prices before inspection." },
  { id: "creator", label: "Creator / rider",
    hooks: ["“Most riders miss this before every ride.”", "“Gear check: the one thing I never skip.”", "“Route note: [place] at [time] is worth it — here is why.”"],
    structure: "Rider tip or mistake, concrete check, community question.",
    cta: "Save this for your next ride, and tell us your route.",
    avoid: "Unsafe advice, invented specs, copied trend audio without a licence." },
];

/**
 * Acceptance metrics (backlog §7.8) as instrumentation definitions.
 * These name what to measure and how; wiring them to stored events is a
 * separate step and is not claimed here.
 */
export const ACCEPTANCE_METRICS = [
  { id: "approval-ready-rate", label: "Drafts approval-ready or light-edit only",
    target: "≥70% over a rolling 4 weeks", source: "editor/owner rating per draft (ready / light edit / heavy edit / reject)",
    event: "content.quality_rated", properties: ["brandId", "assetId", "format", "rating", "rubricTotal", "meetsShipBar"] },
  { id: "truth-voice-reject-rate", label: "Rejected for truth, voice or generic quality",
    target: "<10% over a rolling 4 weeks", source: "reject reason tags",
    event: "content.quality_rated", properties: ["brandId", "assetId", "rating", "reasonTags"] },
  { id: "invented-claims-published", label: "Invented claims published",
    target: "0, always", source: "post-publish audit against cited claims",
    event: "content.invented_claim_found", properties: ["brandId", "assetId", "claimText"] },
  { id: "median-approval-time", label: "Median client approval time",
    target: "<24 hours", source: "draft-ready timestamp to approval timestamp",
    event: "content.approved", properties: ["brandId", "assetId", "hoursToApprove"] },
  { id: "qa-minutes-per-week", label: "Human QA time per client per week",
    target: "≤30 minutes after the onboarding month", source: "editor time log per brand",
    event: "content.qa_time_logged", properties: ["brandId", "minutes", "week"] },
  { id: "rubric-ship-bar-rate", label: "Drafts meeting the rubric ship bar before approval",
    target: "track trend; investigate below 50%", source: "rubric snapshot at approval",
    event: "content.rubric_snapshot", properties: ["brandId", "assetId", "format", "total", "truth", "hook", "meetsShipBar", "checkedCount"] },
] as const;

export type AcceptanceRecord = {
  rating?: "ready" | "light-edit" | "heavy-edit" | "reject";
  reasonTags?: readonly string[];
  hoursToApprove?: number;
  inventedClaimPublished?: boolean;
};

/** Pure summary over rated drafts; the pilot scorecard, honestly labelled. */
export function summariseAcceptance(records: readonly AcceptanceRecord[]) {
  const rated = records.filter((r) => r.rating);
  const ready = rated.filter((r) => r.rating === "ready" || r.rating === "light-edit").length;
  const qualityRejects = rated.filter((r) => r.rating === "reject"
    && (r.reasonTags ?? []).some((t) => /truth|voice|generic/i.test(t))).length;
  const hours = records.map((r) => r.hoursToApprove).filter((h): h is number => typeof h === "number")
    .sort((a, b) => a - b);
  const median = hours.length
    ? (hours.length % 2 ? hours[(hours.length - 1) / 2]! : (hours[hours.length / 2 - 1]! + hours[hours.length / 2]!) / 2)
    : null;
  return {
    ratedDrafts: rated.length,
    approvalReadyRate: rated.length ? ready / rated.length : null,
    qualityRejectRate: rated.length ? qualityRejects / rated.length : null,
    inventedClaimsPublished: records.filter((r) => r.inventedClaimPublished).length,
    medianHoursToApprove: median,
    meetsPilotBar: rated.length > 0
      && ready / rated.length >= 0.7
      && qualityRejects / rated.length < 0.1
      && !records.some((r) => r.inventedClaimPublished),
  };
}
