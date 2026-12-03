/** An optional brief on an original idea. Encoded in existing creation input to
 * preserve it through queued jobs without a new storage model. */
export type EditorialBrief = { theme: string; audience: string; useCase: string; callToAction: string };
const fields = [
  ["theme", "Theme", 100],
  ["audience", "Audience", 180],
  ["useCase", "Reader task", 300],
  ["callToAction", "Call to action", 160],
] as const;
const marker = "Editorial brief:";

export function normalizeEditorialBrief(value: unknown): EditorialBrief {
  if (!value || typeof value !== "object") throw new Error("Provide an editorial brief.");
  const brief = {} as EditorialBrief;
  for (const [key, label, max] of fields) {
    const raw = (value as Record<string, unknown>)[key];
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text || text.length > max || /[\r\n]/.test(text)) throw new Error(`${label} must be 1–${max} characters on one line.`);
    brief[key] = text;
  }
  return brief;
}

export function formatEditorialBrief(value: EditorialBrief): string {
  const brief = normalizeEditorialBrief(value);
  return [marker, ...fields.map(([key, label]) => `${label}: ${brief[key]}`)].join("\n");
}

export function readEditorialBrief(creationInput: string | undefined): { topic: string; brief: EditorialBrief } | undefined {
  const [topic, gap, header, ...lines] = (creationInput ?? "").split("\n");
  if (!topic?.trim() || gap !== "" || header !== marker || lines.length < fields.length) return undefined;
  const raw: Partial<EditorialBrief> = {};
  for (const [index, [key, label]] of fields.entries()) {
    const prefix = `${label}: `;
    if (!lines[index]?.startsWith(prefix)) return undefined;
    raw[key] = lines[index]!.slice(prefix.length);
  }
  try { return { topic: topic.trim(), brief: normalizeEditorialBrief(raw) }; }
  catch { return undefined; }
}
