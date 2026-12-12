/**
 * Deep brand grounding for onboarding (saleable backlog P0-3 + §7.4).
 *
 * Generation quality is capped by brand inputs. The basic gate
 * (audience, voice tone, pillars, topics) lets Kairo draft; the deep
 * fields below are what make drafts sound like this business in its own
 * language: dialect, signature phrases, never-say words, approved
 * examples, real offers/prices, service area, audience pains, menu /
 * product terminology and competitor watchlist.
 *
 * Research rules (free-first, legal):
 * - Instagram/Facebook only through official connect (OAuth). No
 *   scraping, no passwords, no third-party profile harvesting.
 * - Website/menu/reviews only from public pages the owner supplies, or
 *   text/files the owner pastes/uploads. Review themes come from
 *   owner-supplied exports, never scraped review sites.
 * - Everything research proposes stays "suggested" until the owner
 *   confirms it. Confirmed fields are the only facts generation may
 *   rely on without a research claim.
 */

export type ResearchSourceKindId =
  | "instagram-official"
  | "website"
  | "menu-price-list"
  | "reviews-owner-supplied"
  | "owner-examples";

export type ResearchSourceKind = {
  id: ResearchSourceKindId;
  label: string;
  /** The only legal/free route Kairo uses for this source. */
  route: string;
  yields: readonly string[];
  never: string;
};

export const RESEARCH_SOURCE_KINDS: readonly ResearchSourceKind[] = [
  {
    id: "instagram-official",
    label: "Instagram (official connect)",
    route: "Connect via Meta OAuth in Settings. Kairo reads your own profile and recent posts through the official API.",
    yields: ["voice.tone", "voice.vocabulary", "voice.examples", "content.pillars", "identity.language"],
    never: "Never your password, never scraping other accounts.",
  },
  {
    id: "website",
    label: "Website / public pages",
    route: "Paste your own public website, about or services URL. Kairo reads pages that open without signing in.",
    yields: ["identity.description", "identity.offers", "identity.geography", "positioning.value-proposition", "audience.primary"],
    never: "Never pages behind a login, never competitor sites copied as your facts.",
  },
  {
    id: "menu-price-list",
    label: "Menu / price list",
    route: "Paste the menu or price-list link, or paste the text. Prices become publishable only after you confirm them.",
    yields: ["identity.offers", "identity.products-services", "content.terminology"],
    never: "Never invented prices — unconfirmed menu items stay suggestions.",
  },
  {
    id: "reviews-owner-supplied",
    label: "Reviews you supply",
    route: "Paste or upload reviews you already have (Google export, screenshots transcribed, testimonial text with permission).",
    yields: ["audience.pains", "audience.motivations", "voice.vocabulary", "positioning.differentiation"],
    never: "Never scraped review sites, never fake or edited testimonials.",
  },
  {
    id: "owner-examples",
    label: "Your best posts & notes",
    route: "Paste 3–5 captions you love and any owner notes (FAQs, objections, seasonal dates).",
    yields: ["voice.examples", "voice.prohibited-wording", "content.terminology", "boundaries.claims-to-avoid"],
    never: "Examples teach style only — their facts are never copied into new drafts.",
  },
] as const;

export type DeepBrandField = {
  fieldKey: string;
  section: "identity" | "positioning" | "audience" | "voice" | "content-strategy" | "goals" | "boundaries";
  label: string;
  /** Why generation needs it, in owner language. */
  why: string;
  /** Question to ask instead of inventing it. */
  question: string;
  sources: readonly ResearchSourceKindId[];
  /** Instruction handed to the drafter when confirmed. */
  generationUse: string;
};

/** Deep fields beyond the basic generation gate, in grounding priority order. */
export const DEEP_BRAND_FIELDS: readonly DeepBrandField[] = [
  {
    fieldKey: "identity.language", section: "identity",
    label: "Language & dialect",
    why: "Drafts in the language your customers actually speak — including Hinglish or local dialect where that is how you post.",
    question: "Which language(s) and dialect should posts use? Any words you always keep in English/local language?",
    sources: ["instagram-official", "owner-examples"],
    generationUse: "Write in this language/dialect; keep listed terms untranslated.",
  },
  {
    fieldKey: "voice.vocabulary", section: "voice",
    label: "Signature phrases",
    why: "The phrases customers recognise as you, so drafts do not sound like every competitor.",
    question: "Which phrases, greetings or sign-offs do you always use?",
    sources: ["instagram-official", "reviews-owner-supplied", "owner-examples"],
    generationUse: "Use signature phrases naturally, at most once per draft; never force them.",
  },
  {
    fieldKey: "voice.prohibited-wording", section: "voice",
    label: "Never-say words",
    why: "Words and claims that would embarrass you or break rules in your niche.",
    question: "Which words, promises or topics must Kairo never use?",
    sources: ["owner-examples"],
    generationUse: "Never use these words or claims.",
  },
  {
    fieldKey: "voice.examples", section: "voice",
    label: "Approved examples",
    why: "Real captions that sound like you — the strongest voice signal Kairo can learn from.",
    question: "Paste 3–5 of your best past captions.",
    sources: ["instagram-official", "owner-examples"],
    generationUse: "Imitate rhythm and voice only; never copy their facts, offers or wording.",
  },
  {
    fieldKey: "identity.offers", section: "identity",
    label: "Offers & prices you may publish",
    why: "Specific offers beat generic promotion — and only confirmed prices may ever appear.",
    question: "What are your current offers/packages and starting prices we may publish?",
    sources: ["website", "menu-price-list"],
    generationUse: "Only these confirmed offers/prices may be stated; anything else needs a claim.",
  },
  {
    fieldKey: "identity.geography", section: "identity",
    label: "Location & service area",
    why: "Local relevance: neighbourhoods, delivery radius, landmarks customers search by.",
    question: "Where are you, and which areas do you serve?",
    sources: ["website", "instagram-official"],
    generationUse: "Ground local references in this area only; do not invent branches or coverage.",
  },
  {
    fieldKey: "audience.pains", section: "audience",
    label: "Customer pains & objections",
    why: "Hooks that name the real problem outperform feature lists.",
    question: "What do customers complain about, fear, or ask before buying?",
    sources: ["reviews-owner-supplied", "owner-examples"],
    generationUse: "Open from these pains where relevant; answer objections honestly.",
  },
  {
    fieldKey: "audience.motivations", section: "audience",
    label: "Why customers choose you",
    why: "Review themes and repeat reasons — proof language in customers' own words.",
    question: "What do happy customers say made them choose you?",
    sources: ["reviews-owner-supplied"],
    generationUse: "Reflect these motivations; never turn them into invented testimonials.",
  },
  {
    fieldKey: "content.terminology", section: "content-strategy",
    label: "Menu / product terminology",
    why: "Exact dish, treatment or product names — spelled your way, every time.",
    question: "List your menu/product names exactly as customers see them.",
    sources: ["menu-price-list", "website"],
    generationUse: "Use these exact names and spellings.",
  },
  {
    fieldKey: "content.competitors-watchlist", section: "content-strategy",
    label: "Competitors to watch",
    why: "Format and topic awareness without copying anyone's content or claims.",
    question: "Which 3–5 competitors should Kairo watch for formats and topics?",
    sources: ["owner-examples"],
    generationUse: "Awareness only: never copy competitor wording, offers or claims.",
  },
] as const;

/** Basic fields generation already hard-requires (see campaign-service gate). */
export const BASIC_GENERATION_FIELDS = [
  "audience.primary", "voice.tone", "content.pillars", "content.preferred-topics",
] as const;

export type GroundingFieldState = "confirmed" | "suggested" | "missing";

export type BrandGroundingReport = {
  tier: "blocked" | "basic" | "deepening" | "deep";
  tierLabel: string;
  /** 0–100 across basic + deep fields; confirmed counts full, suggested half. */
  depthScore: number;
  basic: Array<{ fieldKey: string; state: GroundingFieldState }>;
  deep: Array<{ field: DeepBrandField; state: GroundingFieldState }>;
  /** Questions for the highest-value missing deep fields (max 5). */
  missingQuestions: string[];
};

type FieldLike = { fieldKey: string; value: string; state: string };

function stateOf(fields: readonly FieldLike[], key: string): GroundingFieldState {
  const field = fields.find((item) => item.fieldKey === key && item.state !== "stale" && item.value.trim());
  if (!field) return "missing";
  return field.state === "confirmed" ? "confirmed" : "suggested";
}

export function brandGroundingReport(fields: readonly FieldLike[]): BrandGroundingReport {
  const basic = BASIC_GENERATION_FIELDS.map((fieldKey) => ({ fieldKey, state: stateOf(fields, fieldKey) }));
  const deep = DEEP_BRAND_FIELDS.map((field) => ({ field, state: stateOf(fields, field.fieldKey) }));
  const points = (state: GroundingFieldState) => state === "confirmed" ? 1 : state === "suggested" ? 0.5 : 0;
  const total = basic.length + deep.length;
  const depthScore = Math.round(
    ([...basic, ...deep].reduce((sum, item) => sum + points(item.state), 0) / total) * 100,
  );
  const basicReady = basic.every((item) => item.state !== "missing");
  const deepConfirmed = deep.filter((item) => item.state === "confirmed").length;
  const tier = !basicReady ? "blocked"
    : deepConfirmed >= 8 ? "deep"
    : deepConfirmed >= 3 ? "deepening"
    : "basic";
  return {
    tier,
    tierLabel: tier === "blocked" ? "Not ready to generate — basic brand facts missing"
      : tier === "deep" ? "Deep grounding — drafts can sound like you"
      : tier === "deepening" ? "Grounding deepening — confirm more to sharpen voice"
      : "Basic grounding — drafts will be correct but generic",
    depthScore,
    basic,
    deep,
    missingQuestions: deep
      .filter((item) => item.state !== "confirmed")
      .slice(0, 5)
      .map((item) => item.field.question),
  };
}

/**
 * Prioritised, labelled grounding pack for generation prompts.
 * Confirmed deep fields first with their instruction; suggested fields
 * are labelled as unconfirmed context, never as facts.
 */
export function generationGroundingPack(
  fields: readonly FieldLike[],
  budgetChars = 6_000,
): { lines: string[]; confirmedKeys: string[]; suggestedKeys: string[] } {
  const lines: string[] = [];
  const confirmedKeys: string[] = [];
  const suggestedKeys: string[] = [];
  let used = 0;
  for (const deepField of DEEP_BRAND_FIELDS) {
    const field = fields.find(
      (item) => item.fieldKey === deepField.fieldKey && item.state !== "stale" && item.value.trim(),
    );
    if (!field || used >= budgetChars) continue;
    const value = field.value.replace(/\s+/g, " ").trim().slice(0, Math.min(900, budgetChars - used));
    if (!value) continue;
    if (field.state === "confirmed") {
      lines.push(`${deepField.label}: ${value} (${deepField.generationUse})`);
      confirmedKeys.push(deepField.fieldKey);
    } else {
      lines.push(`${deepField.label} (unconfirmed suggestion — context only, not a fact): ${value}`);
      suggestedKeys.push(deepField.fieldKey);
    }
    used += value.length;
  }
  return { lines, confirmedKeys, suggestedKeys };
}
