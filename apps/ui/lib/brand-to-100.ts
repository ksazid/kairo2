/**
 * Path to 100% Brand readiness.
 *
 * brandIntelligenceScore = gaps 50 + evidence 20 + confirmed 10 + deep 20,
 * so 100 needs: every deep field present, and every suggested field
 * owner-confirmed. Auto-learning alone cannot invent approved examples,
 * never-say words or competitors — those are guided owner inputs.
 */

export interface BrainFieldLike {
  fieldKey: string;
  section: string;
  value: string;
  state: string;
  version?: number;
}

const JUNK = /\b(?:join (?:our|the) team|join us|careers?|vacanc|hiring|cookie|consent|see all (?:properties|products|listings)|reviews?,\s*ratings?|centred on (?:email|phone|contact|login))\b|[\w.+-]+@[\w-]+\.[\w.]+|^#{1,6}\s|…$|\.\.\.$|^(?:e-?mail|phone|contact)\s*,|,\s*(?:e-?mail|phone|contact)\s*(?:,|$)|\(\s*0\s*\)|^(?:niet|geen)\b|\bNIET\b|https?:\/\/|www\.|\bprice observed\b|\bconfirm before\b/i;
const PLACEHOLDER = /^(?:not known yet|no evidence yet|unknown|n\/a|none|tbc|to be confirmed|placeholder|coming soon|general audience|target audience|your customers|everyone|anyone)$/i;
const JUNK_ITEM = /^(?:home|contact(?: us)?|about(?: us)?|menu|search|cart|bag|basket|account|log ?in|sign ?in|sign ?up|reviews?|ratings?|cookie.*|newsletter|subscribe.*|privacy.*|terms.*|checkout|wishlist|new in|sale|shop(?: all| now)?|niet|geen)$/i;

/** A suggestion safe for 1-tap confirm-all: real value, no junk markers. */
export function isCleanSuggestion(field: BrainFieldLike): boolean {
  const value = field.value?.trim() ?? "";
  if (field.state === "confirmed" || field.state === "stale") return false;
  // Sector is an explicit owner choice, never bulk-confirmed.
  if (field.fieldKey === "identity.sector-pack-id") return false;
  if (value.length < 3 || PLACEHOLDER.test(value) || JUNK.test(value)
    || /\bto be confirmed\b/i.test(value)) return false;
  // Truncated value (dangling conjunction/preposition) is not clean.
  if (/\b(?:and|or|the|of|to|with|for|en|met|van|voor|een|het|de)\s*$/i.test(value)) return false;
  // Any junk list item poisons the whole suggestion for bulk confirm.
  const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean);
  if (items.some((item) => JUNK_ITEM.test(item) || /\(\s*0\s*\)/.test(item)
    || /^(?:niet|geen)\b/i.test(item) || /(?:…|\.\.\.)\s*$/.test(item))) return false;
  // Offers are only clean with currency + channel + observed date.
  if (field.fieldKey === "identity.offers"
    && !/(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,].*\(\w[\w -]*\s*·\s*\d{4}-\d{2}-\d{2}\)/i.test(value)) return false;
  return true;
}

/** Latest clean unconfirmed field per fieldKey, ready to confirm in bulk. */
export function cleanConfirmableFields(fields: readonly BrainFieldLike[]): BrainFieldLike[] {
  const byKey = new Map<string, BrainFieldLike>();
  for (const field of fields) if (isCleanSuggestion(field)) byKey.set(field.fieldKey, field);
  return [...byKey.values()];
}

/** Deep fields that count toward the last 20% of readiness. */
export const DEEP_FIELDS: Array<{ fieldKey: string; section: string; label: string; prompt: string; placeholder: string }> = [
  { fieldKey: "identity.category", section: "identity", label: "Category", prompt: "What does your brand do, in one line?", placeholder: "e.g. Handmade glassware producer and retailer" },
  { fieldKey: "identity.products-services", section: "identity", label: "Products & services", prompt: "List your main products or services.", placeholder: "e.g. Vases, candleholders, custom commissions" },
  { fieldKey: "identity.offers", section: "identity", label: "Offers & prices", prompt: "Add one real offer with price, channel and date. Only confirmed offers publish.", placeholder: "e.g. Biryani — EUR 10.00 (instagram · 2026-12-03)" },
  { fieldKey: "identity.geography", section: "identity", label: "Location & service area", prompt: "Where are you, and who do you serve locally?", placeholder: "e.g. Birkirkara, Malta" },
  { fieldKey: "identity.language", section: "identity", label: "Language & dialect", prompt: "Which language should posts use?", placeholder: "e.g. English (Malta)" },
  { fieldKey: "audience.primary", section: "audience", label: "Primary audience", prompt: "Who is your primary customer?", placeholder: "e.g. Gift buyers and visitors to Malta" },
  { fieldKey: "audience.pains", section: "audience", label: "Customer pains", prompt: "What problems or objections do customers raise?", placeholder: "e.g. Dishes can be too spicy, even when milder is requested" },
  { fieldKey: "audience.motivations", section: "audience", label: "Why customers choose you", prompt: "Why do customers choose you, in their words?", placeholder: "e.g. Authentic flavour and friendly service" },
  { fieldKey: "positioning.value-proposition", section: "positioning", label: "Positioning", prompt: "Why are you meaningfully different?", placeholder: "e.g. Malta's original handmade glass, each piece unique" },
  { fieldKey: "voice.tone", section: "voice", label: "Voice", prompt: "How should your brand sound?", placeholder: "e.g. Warm, clear and craft-led" },
  { fieldKey: "voice.vocabulary", section: "voice", label: "Signature phrases", prompt: "Phrases customers recognise as you.", placeholder: "e.g. Handmade in Malta" },
  { fieldKey: "voice.prohibited-wording", section: "voice", label: "Never-say words", prompt: "Words and claims Kairo must never use.", placeholder: "e.g. cheap, mass-produced, guaranteed" },
  { fieldKey: "voice.examples", section: "voice", label: "Approved examples", prompt: "Paste 1–2 of your best past captions, for voice only.", placeholder: "Paste a caption you love…" },
  { fieldKey: "content.pillars", section: "content-strategy", label: "Content pillars", prompt: "What should you talk about every week?", placeholder: "e.g. Maker process, product stories, gift ideas" },
  { fieldKey: "content.visual-direction", section: "content-strategy", label: "Visual direction", prompt: "How should content look and feel?", placeholder: "e.g. Close-ups of materials and maker process" },
  { fieldKey: "content.terminology", section: "content-strategy", label: "Menu / product terminology", prompt: "Exact names, spelled your way.", placeholder: "e.g. biryani, nihari, karahi, naan" },
  { fieldKey: "content.competitors-watchlist", section: "content-strategy", label: "Competitors to watch", prompt: "Name competitors for format awareness, never copying.", placeholder: "e.g. Competitor A, Competitor B" },
  { fieldKey: "goals.objectives", section: "goals", label: "Primary objective", prompt: "What should content accomplish?", placeholder: "e.g. Fill tables and drive takeaway orders" },
  { fieldKey: "boundaries.excluded-topics", section: "boundaries", label: "Excluded topics", prompt: "Topics Kairo must avoid — or confirm none.", placeholder: "e.g. No excluded topics" },
  { fieldKey: "boundaries.claims-to-avoid", section: "boundaries", label: "Claims to verify", prompt: "Claims Kairo must verify before repeating.", placeholder: "e.g. Verify before repeating: first, leading, since 1968" },
];

/** Deep fields still missing or placeholder — the guided steps to 100. */
export function missingDeepFields(fields: readonly BrainFieldLike[]) {
  const present = new Set(fields
    .filter((f) => f.state !== "stale" && f.value?.trim() && !PLACEHOLDER.test(f.value.trim()) && !JUNK.test(f.value))
    .map((f) => f.fieldKey));
  return DEEP_FIELDS.filter((deep) => !present.has(deep.fieldKey));
}
