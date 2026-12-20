/** Deterministic caption polish + provider-unavailable fallback for Hunter drafts.
 * Truth gate: only the Hunter title, confirmed audience/CTA supplied by caller,
 * and stock attribution are used. No prices, proof, results or offers invented. */
export interface HunterCaptionInput { title: string; audience?: string; cta?: string; attribution?: string }

const BRIEF_LABEL = /^(creative brief|concept brief|format|visual direction|audience|objective|angle|framing|reason|premise|source|input|supporting claims?|hook direction|channel|topic)\s*:/i;

export function deterministicHunterCaption(input: HunterCaptionInput): string {
  const title = sentence(clean(input.title) || "A note from our team");
  const cta = clean(input.cta ?? "");
  const closing = !cta || /^learn more$/i.test(cta)
    ? "Save this post, and message us if you have questions."
    : sentence(cta);
  return withAttribution(`${title}\n\n${closing}`, input.attribution);
}

export function polishHunterCaption(content: string, input: HunterCaptionInput): string {
  let attribution = input.attribution ?? "";
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];
  let briefMarkers = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { kept.push(""); continue; }
    const attr = line.match(/sample imagery\s*·\s*(photo by .+ on unsplash)/i);
    if (attr) { attribution = attribution || attr[1]!; continue; }
    if (/^sample imagery\b/i.test(line)) continue;
    const hook = line.match(/^hook\s*:\s*(.+)$/i);
    if (hook) { briefMarkers++; kept.push(sentence(clean(hook[1]!))); continue; }
    const cta = line.match(/^cta\s*:\s*(.+)$/i);
    if (cta) { briefMarkers++; kept.push(sentence(clean(cta[1]!))); continue; }
    if (BRIEF_LABEL.test(line)) { briefMarkers++; continue; }
    if (/^(draft generation pending\.?|creative brief:?)$/i.test(line)) { briefMarkers++; continue; }
    kept.push(line.replace(/^#{1,6}\s+/, "").replace(/\*\*([^*]+)\*\*/g, "$1"));
  }
  const body = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  // Brief echo or too thin to publish: rebuild deterministically.
  if (body.length < 40) {
    return deterministicHunterCaption({ ...input, attribution });
  }
  return withAttribution(body, attribution);
}

export function providerUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const d = error as Error & { providerCode?: string; status?: number; statusCode?: number; kind?: string; code?: string };
  if (d.providerCode === "model-unavailable" || d.providerCode === "quota-exhausted") return true;
  const status = d.status ?? d.statusCode;
  if (typeof status === "number" && [408, 429, 500, 502, 503, 504].includes(status)) return true;
  return ["TimeoutError", "AbortError"].includes(error.name)
    || /unavailable|not configured|no provider|rate[- ]limit|timed? ?out|overloaded/i.test(error.message);
}

function withAttribution(body: string, attribution?: string): string {
  const cleanAttr = clean(attribution ?? "");
  return cleanAttr ? `${body.trim()}\n\nSample imagery · ${cleanAttr}` : body.trim();
}
function clean(value: string): string {
  return value.replace(/\s+/g, " ").replace(/\.{3,}$/, "").trim();
}
function sentence(value: string): string {
  const v = clean(value);
  return /[.!?]$/.test(v) ? v : `${v}.`;
}
