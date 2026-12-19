import type { CriticFinding } from "./review";

/**
 * Marketing-framework guidance, encoded in Kairo's own words.
 *
 * Principles adapted from well-known marketing frameworks (Contagious
 * STEPPS, Made to Stick SUCCESs, StoryBrand, Cialdini's influence
 * principles, Jobs to Be Done, Obviously Awesome positioning, and the
 * 1-Page Marketing Plan) as reviewed in ksazid/skills-wondel. Nothing is
 * copied or vendored from that repository; framework names are referenced
 * for attribution and clarity only.
 *
 * Guardrails: grounding always wins. Marketing scores are advisory and
 * never block approval on their own. Social proof, scarcity, authority,
 * testimonials and credentials may only be used when supplied evidence
 * supports them — never invented to make copy more persuasive.
 */

export type MarketingFormat = "post" | "carousel" | "reel" | "campaign" | "strategy";

export function marketingFormat(format: string | undefined): MarketingFormat {
  const value = (format ?? "").trim().toLowerCase();
  if (value === "carousel") return "carousel";
  if (value === "reel" || value === "video") return "reel";
  if (value === "campaign") return "campaign";
  if (value === "strategy") return "strategy";
  return "post";
}

const INFLUENCE_GUARDRAILS =
  "Influence guardrails: use reciprocity (give useful value first), commitment (one small next step), and liking (warm, human tone) freely. " +
  "Use social proof, authority, testimonials, credentials or scarcity ONLY when supplied claims or confirmed brand facts evidence them; " +
  "never invent popularity, ratings, customer counts, deadlines, limited stock, endorsements or qualifications. " +
  "If evidence is missing, omit the tactic rather than implying it.";

const SHAREABILITY_GUIDANCE =
  "Shareability (STEPPS): deliberately use one or two drivers that fit the evidence — social currency (sharing makes the reader look in-the-know), " +
  "a trigger (a routine moment that reminds them), genuine emotion, public visibility, practical value worth passing on, or a short story. " +
  "Do not mechanically force all six into one piece.";

/**
 * Framework chain: four advisory checks that make a piece earn its place —
 * why switch, who it is for and where leads go, whether it gets shared or
 * screenshotted, and whether the offer adds value at the same price.
 * Advisory only: the truth gate always wins, and no price, discount or
 * proof may be invented to satisfy a check.
 */
const FRAMEWORK_CHAIN_GUIDANCE =
  "Framework chain (advisory; the truth gate always wins): " +
  "(1) Why-switch positioning — say plainly why someone would switch from what they do today, using only evidenced differences; never disparage or invent competitor claims. " +
  "(2) Who and leads — name exactly who this is for and give one clear lead step (message, book, claim, visit) matched to that person. " +
  "(3) Share/screenshot — include one element worth sharing or screenshotting (a checklist, a before/after, a number worth keeping); ask for the share only where it fits naturally. " +
  "(4) Offer value at the same price — where a confirmed price exists, stack evidenced included value around that same price instead of discounting; " +
  "never invent a price, discount, bonus or proof point to make the offer look stronger, and omit the offer angle entirely when no confirmed price/offer exists.";

const MARKETING_TEAM_GUIDANCE =
  "Marketing team (advisory roles, owner approves): CMO sets goal/audience/lead step; Hunter supplies evidenced ideas; " +
  "Writer drafts from confirmed facts only; Designer uses huge hook, hero, 3 proof points, one loud CTA, one message per slide; " +
  "QA runs why-switch/who-leads/share-screenshot/offer-value checks and blocks invented price/proof/discount; " +
  "Analyst reports verified numbers only. No role may publish, approve, spend, or override the truth gate.";

const MEMORABILITY_GUIDANCE =
  "Memorability (SUCCESs): keep the core idea simple, open with something unexpected where honest, prefer concrete specifics over abstractions, " +
  "stay credible by tying claims to supplied evidence, speak to a real feeling, and use a brief story or example when it helps. " +
  "A hook the reader can repeat in one breath beats a clever one they cannot.";

export function marketingPromptGuidance(format: string | undefined): string {
  const kind = marketingFormat(format);
  const perFormat: Record<MarketingFormat, string> = {
    post: "For a single post, lead with the one idea worth saving or sharing and make the practical takeaway obvious.",
    carousel:
      "For a carousel, the cover hook earns the swipe, each slide carries one idea, and the final slide gives the single next step; " +
      "make the sequence worth saving as a reference.",
    reel:
      "For a Reel, earn attention in the first two seconds with a concrete hook, keep one idea per scene, and end on the single next step; " +
      "write on-screen text a viewer can read at a glance.",
    campaign:
      "For campaign copy, position the customer as the hero and the brand as the guide: name the external problem, how it feels, " +
      "a simple plan, one clear call to action, and what success looks like. Do not force this full arc onto a single ordinary post.",
    strategy:
      "Frame each angle around the job the audience is trying to get done, the circumstance they are in, and the progress they want; " +
      "where positioning evidence exists, note the alternatives they would otherwise choose and the unique value offered instead.",
  };
  return `${SHAREABILITY_GUIDANCE} ${MEMORABILITY_GUIDANCE} ${perFormat[kind]} ${FRAMEWORK_CHAIN_GUIDANCE} ${MARKETING_TEAM_GUIDANCE} ${INFLUENCE_GUARDRAILS}`;
}

/** Strategy/brief guidance: Jobs to Be Done + positioning + journey. */
export function strategyPromptGuidance(): string {
  return (
    "Jobs to Be Done: for each angle, make the audience's job, circumstance and desired progress explicit in the framing; " +
    "compete with the alternative they would actually hire instead, not only with similar brands. " +
    "Positioning (Obviously Awesome): where supplied evidence supports it, state the competitive alternatives, unique value, " +
    "best-fit customers and market category; if that evidence is missing, treat positioning as advisory and do not invent it. " +
    "Campaign journey (1-Page Marketing): place the angle on the prospect to lead to customer to fan journey and match the ask to that stage. " +
    "StoryBrand: the customer is the hero and the brand is the guide; name the problem levels and one clear next step for campaign-level copy. " +
    FRAMEWORK_CHAIN_GUIDANCE + " " + MARKETING_TEAM_GUIDANCE + " " +
    INFLUENCE_GUARDRAILS
  );
}

/** Reviewer guidance: marketing criteria are advisory, plainly worded. */
export function reviewerMarketingGuidance(format: string | undefined): string {
  const kind = marketingFormat(format);
  return (
    `Marketing review (${kind}): assess shareability (STEPPS drivers) and memorability (SUCCESs) as advisory suggestions only; ` +
    "weak shareability or memorability never blocks approval on its own. Name the single driver or quality that would help most next, " +
    "in plain consumer words (for example: 'Add one practical tip worth saving'). " +
    "Flag invented social proof, scarcity, testimonials, ratings or credentials as a truth problem requiring revision. " +
    INFLUENCE_GUARDRAILS
  );
}

export type MarketingDimension = {
  id: string;
  label: string;
  /** 0 absent, 1 present but weak, 2 strong and deliberate. */
  score: 0 | 1 | 2;
  nextStep: string;
};

export type MarketingScore = {
  shareability: { dimensions: MarketingDimension[]; raw: number; score: number };
  memorability: { dimensions: MarketingDimension[]; raw: number; score: number };
  /** 0-100 combined marketing score. Advisory only. */
  score: number;
  /** Plain-words next improvement, or undefined when already strong. */
  nextImprovement?: string;
};

function strength(content: string, strong: RegExp, weak: RegExp): 0 | 1 | 2 {
  if (strong.test(content)) return 2;
  if (weak.test(content)) return 1;
  return 0;
}

const STEPPS: Array<{
  id: string; label: string; strong: RegExp; weak: RegExp; nextStep: string;
}> = [
  {
    id: "social-currency", label: "Makes the sharer look in-the-know",
    strong: /\b(?:did you know|insider|secret|most (?:people|riders|owners) (?:miss|get wrong)|mistake)\b/i,
    weak: /\b(?:tip|trick|hack|lesson)\b/i,
    nextStep: "Add one insider detail that makes sharing it feel smart.",
  },
  {
    id: "triggers", label: "Tied to a routine moment",
    strong: /\b(?:before (?:your|every|each)|every (?:morning|ride|week|day)|next time|whenever|routine)\b/i,
    weak: /\b(?:before|after|when|morning|weekly|daily)\b/i,
    nextStep: "Tie it to a routine moment that will remind readers of it.",
  },
  {
    id: "emotion", label: "Fires a real feeling",
    strong: /\b(?:love|hate|frustrat\w+|proud|relief|worry|fear|joy|surpris\w+|annoy\w+)\b/i,
    weak: /!|\?/,
    nextStep: "Name the feeling the reader already has about this.",
  },
  {
    id: "public", label: "Easy to show or pass on publicly",
    strong: /\b(?:share (?:this|it)|tag (?:a|someone)|show (?:us|your)|post your|send this to)\b/i,
    weak: /\b(?:share|tag|show)\b/i,
    nextStep: "Give readers a visible way to pass it on or show their own version.",
  },
  {
    id: "practical-value", label: "Useful enough to pass along",
    strong: /\b(?:checklist|step[- ]by[- ]step|how to|save this|guide|template|exactly how)\b/i,
    weak: /\b(?:tips?|check|avoid|fix|use|try)\b/i,
    nextStep: "Add one practical tip worth saving or forwarding.",
  },
  {
    id: "stories", label: "Carried by a short story",
    strong: /\b(?:story|last (?:time|week|ride)|once|when i|we learned|happened)\b/i,
    weak: /\b(?:example|imagine|picture)\b/i,
    nextStep: "Wrap the point in a brief real example or story.",
  },
];

function firstLine(content: string): string {
  return content.split(/\n|(?<=[.!?])\s+/)[0]?.trim() ?? "";
}

export function scoreMarketing(content: string): MarketingScore {
  const text = content ?? "";
  const shareabilityDimensions: MarketingDimension[] = STEPPS.map((driver) => ({
    id: driver.id,
    label: driver.label,
    score: strength(text, driver.strong, driver.weak),
    nextStep: driver.nextStep,
  }));
  const hook = firstLine(text);
  const hookWords = hook.split(/\s+/).filter(Boolean).length;
  const memorabilityDimensions: MarketingDimension[] = [
    {
      id: "simple", label: "One simple core idea",
      score: hookWords > 0 && hookWords <= 12 ? 2 : hookWords <= 20 ? 1 : 0,
      nextStep: "Shorten the opening line to one idea a reader can repeat.",
    },
    {
      id: "unexpected", label: "Opens with a surprise or contrast",
      score: strength(text, /\b(?:myth|mistake|never|stop|instead|surpris\w+|wrong)\b/i, /\?/),
      nextStep: "Open with an honest contrast or common mistake.",
    },
    {
      id: "concrete", label: "Concrete, not abstract",
      score: strength(text, /\b(?:checklist|example|exactly|step|before|after)\b|\d/i, /\b(?:how|what|when)\b/i),
      nextStep: "Replace an abstraction with one concrete detail or example.",
    },
    {
      id: "credible", label: "Credible and evidence-tied",
      score: strength(text, /\b(?:check|tested|measured|source|evidence|because)\b/i, /\b(?:so|since)\b/i),
      nextStep: "Tie the main claim to the supplied evidence in plain words.",
    },
    {
      id: "emotional", label: "Speaks to a feeling",
      score: strength(text, /\b(?:you|your)\b[^.!?]*\b(?:love|worry|proud|relief|frustrat\w+|enjoy)\b/i, /\b(?:you|your)\b/i),
      nextStep: "Speak to what the reader feels, not only what they do.",
    },
    {
      id: "story", label: "Uses a story or example",
      score: strength(text, /\b(?:story|last (?:time|week|ride)|once|when i|happened)\b/i, /\b(?:example|imagine)\b/i),
      nextStep: "Add a brief example that carries the point.",
    },
  ];
  const summarise = (dimensions: MarketingDimension[]) => {
    const raw = dimensions.reduce((sum, dimension) => sum + dimension.score, 0);
    return { dimensions, raw, score: Math.round((raw / (dimensions.length * 2)) * 100) };
  };
  const shareability = summarise(shareabilityDimensions);
  const memorability = summarise(memorabilityDimensions);
  const weakest = [...shareabilityDimensions, ...memorabilityDimensions]
    .filter((dimension) => dimension.score === 0)
    .sort((a, b) => a.id.localeCompare(b.id))[0];
  return {
    shareability,
    memorability,
    score: Math.round((shareability.score + memorability.score) / 2),
    ...(weakest ? { nextImprovement: weakest.nextStep } : {}),
  };
}

const SOCIAL_PROOF = /\b(?:thousands?|millions?|hundreds?) of (?:customers|users|riders|people|clients)|\b\d[\d,]*\+?\s*(?:happy )?(?:customers|users|clients|reviews)\b|\b(?:5[- ]star|rated \d|best[- ]selling|most popular|everyone (?:loves|uses))\b/i;
const TESTIMONIAL = /["“][^"”]{8,}["”]\s*(?:—|-|,)\s*[A-Z][a-z]+|\bour customers say\b|\btestimonials?\b/i;
const SCARCITY = /\b(?:limited (?:time|stock|spots|offer)|only \d+ (?:left|spots|remaining)|hurry|act now|offer ends|last chance|selling fast)\b/i;
const AUTHORITY = /\b(?:award[- ]winning|certified|accredited|officially (?:endorsed|approved)|industry[- ]leading|trusted by)\b/i;

/**
 * Invented-persuasion guardrails. A proof/scarcity/authority claim is only
 * acceptable when the same claim appears in supplied grounding text
 * (cited claims, approved facts, brief). Otherwise it is a truth finding.
 */
export function marketingGuardrailFindings(content: string, groundingText: string): CriticFinding[] {
  const checks: Array<{ code: string; pattern: RegExp; message: string }> = [
    {
      code: "invented-social-proof", pattern: SOCIAL_PROOF,
      message: "Remove the popularity claim unless supplied evidence supports it; never invent customer numbers or ratings.",
    },
    {
      code: "invented-testimonial", pattern: TESTIMONIAL,
      message: "Remove the testimonial unless it comes from supplied evidence; never invent customer quotes.",
    },
    {
      code: "invented-scarcity", pattern: SCARCITY,
      message: "Remove the scarcity or deadline claim unless it is true and evidenced.",
    },
    {
      code: "invented-authority", pattern: AUTHORITY,
      message: "Remove the credential or endorsement claim unless supplied evidence supports it.",
    },
  ];
  const findings: CriticFinding[] = [];
  for (const check of checks) {
    const match = content.match(check.pattern)?.[0];
    if (match && !groundingText.toLowerCase().includes(match.toLowerCase())) {
      findings.push({ code: check.code, severity: "revision", message: check.message });
    }
  }
  return findings;
}

export type FrameworkChainCheck = {
  id: "why-switch" | "who-leads" | "share-screenshot" | "offer-value-same-price";
  label: string;
  /** 0 absent, 1 present but weak, 2 strong and deliberate. Advisory only. */
  score: 0 | 1 | 2;
  nextStep: string;
};

const WHY_SWITCH_STRONG = /\b(?:switch(?:ing)? (?:from|to)|instead of|rather than|unlike|stop (?:doing|using|paying)|tired of|fed up|why (?:switch|change)|the old way)\b/i;
const WHY_SWITCH_WEAK = /\b(?:instead|alternative|different|better way|upgrade)\b/i;
const WHO_STRONG = /\bfor (?:busy |new |first[- ]time |local )?(?:parents|riders|owners|clinics|hotels|restaurants|salons|teams|families|students|beginners|professionals|businesses|guests|customers|you if)\b|\bif you(?:'re| are)\b/i;
const LEAD_STEP = /\b(?:dm|message us|whatsapp|book|claim|sign up|join|visit|call|reply|tap|link in bio|get started|reserve)\b/i;
const SHARE_STRONG = /\b(?:screenshot|save this|share this|send this to|tag (?:a|someone)|forward this)\b/i;
const SHARE_WEAK = /\b(?:share|save|tag|send)\b/i;
const VALUE_STACK = /\b(?:included|also (?:get|includes)|comes with|free (?:check|consult|assessment|trial|guide)|bonus|at no extra (?:cost|charge)|same price)\b/i;
const PRICE_CLAIM = /(?:€|\$|£|rs\.?|₹)\s?\d|\b\d+(?:\.\d+)?\s?(?:eur|usd|gbp|% off|percent off)\b|\b\d+%\s*(?:off|discount)\b/i;

/**
 * Deterministic framework-chain checks. Advisory: a low score suggests an
 * improvement, it never blocks approval. The offer check is truth-gated —
 * a price/discount claim that grounding does not support scores 0 with a
 * removal step, however strong the value language around it.
 */
export function frameworkChainChecks(content: string, groundingText = ""): FrameworkChainCheck[] {
  const text = content ?? "";
  const who = WHO_STRONG.test(text);
  const lead = LEAD_STEP.test(text);
  const priceMatch = text.match(PRICE_CLAIM)?.[0];
  const priceGrounded = !priceMatch
    || groundingText.toLowerCase().includes(priceMatch.toLowerCase().replace(/\s+/g, " ").trim())
    || groundingText.toLowerCase().includes(priceMatch.toLowerCase());
  const valueStack = VALUE_STACK.test(text);
  return [
    {
      id: "why-switch", label: "Says why someone would switch",
      score: strength(text, WHY_SWITCH_STRONG, WHY_SWITCH_WEAK),
      nextStep: "Say plainly why someone would switch from what they do today, using only evidenced differences.",
    },
    {
      id: "who-leads", label: "Names who it is for and the lead step",
      score: who && lead ? 2 : who || lead ? 1 : 0,
      nextStep: who
        ? "Add one clear lead step (message, book, claim) for that person."
        : "Name exactly who this is for, then give them one clear lead step.",
    },
    {
      id: "share-screenshot", label: "Worth sharing or screenshotting",
      score: strength(text, SHARE_STRONG, SHARE_WEAK),
      nextStep: "Add one element worth sharing or screenshotting, like a checklist or a number worth keeping.",
    },
    {
      id: "offer-value-same-price", label: "Offer adds value at the same price",
      score: !priceGrounded ? 0 : valueStack ? 2 : priceMatch ? 1 : 0,
      nextStep: !priceGrounded
        ? "Remove the price or discount claim unless confirmed evidence supports it; never invent price or proof."
        : "Stack evidenced included value around the confirmed price instead of discounting — or omit the offer angle.",
    },
  ];
}

const MARKETING_ADVISORY = /stepps|shareab\w*|social currency|succes|memorab\w*|storybrand|positioning|jobs? to be done|one[- ]page marketing|marketing (?:score|framework|driver)|framework chain|why[- ]switch|share\/screenshot|offer value/i;

/** Marketing-framework findings are advisory unless they allege invention. */
export function isMarketingAdvisoryFinding(code: string, message: string): boolean {
  const text = `${code} ${message}`;
  if (/invented|unsupported|truth|fabricat/i.test(text)) return false;
  return MARKETING_ADVISORY.test(text);
}
