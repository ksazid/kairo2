/**
 * Ready example posts from confirmed Brand DNA (onboarding demo).
 *
 * Deterministic, free, no model call: templates fill only from confirmed
 * Brand Brain fields. Anything unconfirmed appears as a visible
 * [confirm: …] placeholder — examples never invent prices, offers,
 * testimonials or places. They show the owner what generation will
 * sound like once research is confirmed, before any draft is created.
 */

import { truncateAtWordBoundary } from "./brand-grounding";

type FieldLike = { fieldKey: string; value: string; state: string };

export type BrandExample = {
  format: "post" | "carousel" | "reel";
  title: string;
  hook: string;
  body: string[];
  caption: string;
  cta: string;
  /** Confirmed field keys this example actually used. */
  usedFields: string[];
  /** Placeholders still needing owner confirmation. */
  missing: string[];
};

const NEGATIVE_VALUE = /^(?:no|none|not|never)\b[^.]*\b(?:confirmed|offers?|prices?|publish|available|known)\b|do not publish|test only|to be confirmed|not yet confirmed/i;

function confirmed(fields: readonly FieldLike[], key: string): string | undefined {
  const field = fields.find((item) => item.fieldKey === key && item.state === "confirmed" && item.value.trim());
  const value = field ? truncateAtWordBoundary(field.value, 400) : undefined;
  // Owner instructions such as "No confirmed offers in this test; do not
  // publish prices" are guardrails, not copy. Never leak them into examples.
  if (!value || NEGATIVE_VALUE.test(value)) return undefined;
  return value;
}

function firstPhrase(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const phrase = value.split(/[;\n•·]/)[0]?.split(/,(?=\s)/)[0]?.trim()
    .replace(/^(?:collections?|categories|products?|services?)\s*:\s*/i, "");
  return phrase && phrase.length <= 120 ? phrase : truncateAtWordBoundary(value, 120);
}

export function brandExamplePosts(
  fields: readonly FieldLike[],
  brandName = "Your brand",
): BrandExample[] {
  const used = new Set<string>();
  const missing = new Set<string>();
  const get = (key: string, label: string) => {
    const value = confirmed(fields, key);
    if (value) { used.add(key); return value; }
    missing.add(label);
    return `[confirm: ${label}]`;
  };

  const audience = get("audience.primary", "primary audience");
  const offers = get("identity.offers", "offers & prices");
  const geography = get("identity.geography", "location & service area").replace(/\s*\([^)]*(?:not confirmed|test only|do not publish)[^)]*\)/gi, "").trim();
  const signature = firstPhrase(confirmed(fields, "voice.vocabulary"));
  if (signature) used.add("voice.vocabulary"); else missing.add("signature phrases");
  const pain = firstPhrase(confirmed(fields, "audience.pains"));
  if (pain) used.add("audience.pains"); else missing.add("customer pains");
  const terminology = firstPhrase(confirmed(fields, "content.terminology"))
    ?? firstPhrase(confirmed(fields, "identity.products-services"));
  if (terminology) used.add(confirmed(fields, "content.terminology") ? "content.terminology" : "identity.products-services");
  else missing.add("menu / product terminology");
  const language = confirmed(fields, "identity.language");
  if (language) used.add("identity.language"); else missing.add("language & dialect");
  const motivation = firstPhrase(confirmed(fields, "audience.motivations"));
  if (motivation) used.add("audience.motivations");

  const signOff = signature ?? brandName;
  const usedFields = [...used];
  const missingList = [...missing];

  return [
    {
      format: "post",
      title: "Post — offer, in your voice",
      hook: pain ? `Still dealing with ${pain.toLowerCase()}?` : `[confirm: customer pains] — name the problem first`,
      body: [
        `${terminology ?? "[confirm: menu / product terminology]"} at ${brandName}, made for ${audience.toLowerCase()}.`,
        `Current offer: ${offers}.`,
        `Find us: ${geography}.`,
      ],
      caption: `${pain ? `Still dealing with ${pain.toLowerCase()}? ` : ""}${offers} — for ${audience.toLowerCase()} in ${geography}. ${signOff}`,
      cta: "DM us to book / order — save this for later.",
      usedFields, missing: missingList,
    },
    {
      format: "carousel",
      title: "Carousel — pain → proof → offer",
      hook: pain ? `The ${pain.toLowerCase()} problem, solved in 4 slides` : "Slide 1: name the customer problem",
      body: [
        `Slide 1 — Hook: ${pain ?? "[confirm: customer pains]"}`,
        `Slide 2 — Why it happens, in plain ${language ?? "[confirm: language & dialect]"}.`,
        `Slide 3 — How ${brandName} does it: ${terminology ?? "[confirm: terminology]"}${motivation ? ` — customers say: ${motivation}` : ""}.`,
        `Slide 4 — Offer: ${offers}. ${geography}.`,
        `Slide 5 — CTA: DM / visit us. ${signOff}`,
      ],
      caption: `Swipe for the fix → ${offers}. Made for ${audience.toLowerCase()}. ${signOff}`,
      cta: "Save this carousel and DM us your question.",
      usedFields, missing: missingList,
    },
    {
      format: "reel",
      title: "Reel — hook, footage, cover",
      hook: pain ? `POV: ${pain.toLowerCase()} — watch this` : "First 2 seconds: show the problem",
      body: [
        `0–2s hook text: "${pain ?? "[confirm: customer pains]"}" over the finished ${terminology ?? "product"} shot.`,
        `2–10s: hands/process footage, captions in ${language ?? "[confirm: language & dialect]"}, signature phrase on screen: ${signature ?? "[confirm: signature phrases]"}.`,
        `10–15s end card: ${offers} · ${geography}.`,
        "Audio lane: original voiceover or manual-attach trend sound (never baked-in chart songs).",
        `Cover: ${terminology ?? "hero shot"} + 3–5 word title.`,
      ],
      caption: `${offers} — ${geography}. ${signOff}`,
      cta: "Comment / DM to book — follow for the next one.",
      usedFields, missing: missingList,
    },
  ];
}
