/** Stored in existing queued creation input and copied to the Idea; no separate
 * mutable settings can broaden a private campaign's original brief. */
export type EditorialRestrictions = {
  omitDates?: boolean;
  omitAnnouncements?: boolean;
  excludedTerms?: string[];
};
export type EditorialBrief = { theme: string; audience: string; useCase: string; callToAction: string; restrictions?: EditorialRestrictions };
export type EditorialDraftScope = { topic: string; brief: EditorialBrief; direction?: string; source?: string };

const fields = [
  ["theme", "Theme", 100],
  ["audience", "Audience", 180],
  ["useCase", "Reader task", 300],
  ["callToAction", "Call to action", 160],
] as const;
const marker = "Editorial brief:";
const restrictionsPrefix = "Restrictions: ";

export function normalizeEditorialBrief(value: unknown): EditorialBrief {
  if (!value || typeof value !== "object") throw new Error("Provide an editorial brief.");
  const brief = {} as EditorialBrief;
  for (const [key, label, max] of fields) {
    const raw = (value as Record<string, unknown>)[key];
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text || text.length > max || /[\r\n]/.test(text)) throw new Error(`${label} must be 1–${max} characters on one line.`);
    brief[key] = text;
  }
  const restrictions = normalizeRestrictions((value as Record<string, unknown>).restrictions);
  return restrictions ? { ...brief, restrictions } : brief;
}

function normalizeRestrictions(raw: unknown): EditorialRestrictions | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Provide valid editorial restrictions.");
  const obj = raw as Record<string, unknown>;
  if (Object.keys(obj).some((key) => !["omitDates", "omitAnnouncements", "excludedTerms"].includes(key))) throw new Error("An editorial restriction is not supported.");
  const { omitDates, omitAnnouncements, excludedTerms } = obj;
  if ((omitDates !== undefined && typeof omitDates !== "boolean") || (omitAnnouncements !== undefined && typeof omitAnnouncements !== "boolean")) {
    throw new Error("Editorial restriction switches must be true or false.");
  }
  if (excludedTerms !== undefined && (!Array.isArray(excludedTerms) || excludedTerms.length > 12 ||
    excludedTerms.some((term) => typeof term !== "string" || term.trim().length < 2 || term.length > 80 || /[\r\n]/.test(term) || !/[\p{L}\p{N}]/u.test(term)))) {
    throw new Error("Enter up to 12 exclusions, each 2–80 characters.");
  }
  const terms = Array.from(new Map((Array.isArray(excludedTerms) ? excludedTerms : []).map((term: string) => [term.trim().normalize("NFKC").toLowerCase(), term.trim()])).values());
  return omitDates || omitAnnouncements || terms.length ? {
    ...(omitDates ? { omitDates: true } : {}),
    ...(omitAnnouncements ? { omitAnnouncements: true } : {}),
    ...(terms.length ? { excludedTerms: terms } : {}),
  } : undefined;
}

export function formatEditorialBrief(value: EditorialBrief): string {
  const brief = normalizeEditorialBrief(value);
  return [marker, ...fields.map(([key, label]) => `${label}: ${brief[key]}`),
    ...(brief.restrictions ? [restrictionsPrefix + JSON.stringify(brief.restrictions)] : [])].join("\n");
}

export function readEditorialBrief(creationInput: string | undefined): EditorialDraftScope | undefined {
  const [topic, gap, header, ...lines] = (creationInput ?? "").replace(/\r\n/g, "\n").split("\n");
  if (!topic?.trim() || gap !== "" || header !== marker || lines.length < fields.length) return undefined;
  const raw: Record<string, unknown> = {};
  for (const [index, [key, label]] of fields.entries()) {
    const prefix = `${label}: `;
    if (!lines[index]?.startsWith(prefix)) return undefined;
    raw[key] = lines[index]!.slice(prefix.length);
  }
  const extra = lines.slice(fields.length);
  if (extra[0]?.startsWith(restrictionsPrefix)) {
    try { raw.restrictions = JSON.parse(extra.shift()!.slice(restrictionsPrefix.length)); }
    catch { throw new Error("The stored editorial restrictions are malformed."); }
  }
  const direction = extra.join("\n").trim();
  const brief = normalizeEditorialBrief(raw);
  const legacy = legacyEditorialRestrictions(direction);
  const restrictions = normalizeRestrictions({ ...legacy, ...brief.restrictions });
  return { topic: topic.trim(), brief: { ...brief, ...(restrictions ? { restrictions } : {}) }, ...(direction ? { direction } : {}) };
}

/** Matches the exact Goal/Inputs envelope emitted by original-idea creation. */
export function readEditorialBriefFromPremise(premise: string): EditorialDraftScope | undefined {
  const normalized = premise.replace(/\r\n/g, "\n");
  const prefix = /^(?:Create useful Brand content|Build a coordinated campaign)\n\nInput: /.exec(normalized);
  if (!prefix) return undefined;
  const input = normalized.slice(prefix[0].length);
  const marker = /\n\nSource: (https?:\/\/[^\s]+)\s*$/u.exec(input);
  const editorial = readEditorialBrief(marker ? input.slice(0, marker.index) : input);
  if (!editorial || !marker?.[1]) return editorial;
  try {
    const source = new URL(marker[1]);
    return !source.username && !source.password ? { ...editorial, source: marker[1] } : editorial;
  } catch { return editorial; }
}

function legacyEditorialRestrictions(direction: string): EditorialRestrictions {
  const restricted = direction.split(/[.!?;\n]+/).flatMap((sentence) => {
    const cue = /\b(?:no|(?:do not|don['’]t)\s+(?:include|mention|reference|use)|avoid|omit|exclude|skip)\b\s*/i.exec(sentence);
    return cue ? [sentence.slice(cue.index + cue[0].length)] : [];
  }).join(" ");
  return {
    ...( /\b(?:dates?|months?|dated (?:release|announcements?)|timestamps?)\b/i.test(restricted) ? { omitDates: true } : {} ),
    ...( /\b(?:announcements?|releases?|launches?|shipping news|new features?)\b/i.test(restricted) ? { omitAnnouncements: true } : {} ),
  };
}
