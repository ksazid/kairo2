/**
 * Specificity wiring (2026-12-21, shadow 25/25 first in
 * ~/workspace/specificity-wiring-shadow). Live consumer for sector
 * Brand Brain: slots map onto live Brand fields with receipts,
 * residual questions are NAMED (max 3) in the existing setup panel,
 * answering confirms geography/offers/services so freePosts drafts
 * regenerate with location/service/price. Suggested never enters
 * drafts before owner answer; nothing auto-confirms. Old unnamed
 * residual count path preserved commented in callers, not deleted.
 */
import { evaluateSectorBrandBrain, type SectorBrandBrain } from "./sector-brand-brain";

export interface WiringField {
  fieldKey: string; value: string; state: string; section?: string; version?: number;
}

/** Slot -> live field. Hero/service slots share products-services;
 *  price slots share offers (channel+date provenance in the value). */
export const SLOT_FIELD_MAP: Record<string, { fieldKey: string; section: string }> = {
  name: { fieldKey: "identity.name", section: "identity" },
  sector: { fieldKey: "identity.sector-pack-id", section: "identity" },
  location: { fieldKey: "identity.geography", section: "identity" },
  audience: { fieldKey: "audience.primary", section: "audience" },
  heroOffer: { fieldKey: "identity.products-services", section: "identity" },
  specialties: { fieldKey: "identity.products-services", section: "identity" },
  cuisine: { fieldKey: "identity.products-services", section: "identity" },
  amenity: { fieldKey: "identity.products-services", section: "identity" },
  roomTypes: { fieldKey: "identity.products-services", section: "identity" },
  services: { fieldKey: "identity.products-services", section: "identity" },
  focus: { fieldKey: "identity.products-services", section: "identity" },
  treatments: { fieldKey: "identity.products-services", section: "identity" },
  offerPrice: { fieldKey: "identity.offers", section: "identity" },
  setMenuPrice: { fieldKey: "identity.offers", section: "identity" },
  consultation: { fieldKey: "identity.offers", section: "identity" },
  stayOffer: { fieldKey: "identity.offers", section: "identity" },
  treatmentOffer: { fieldKey: "identity.offers", section: "identity" },
  ctaContact: { fieldKey: "identity.contact", section: "identity" },
  tone: { fieldKey: "voice.tone", section: "voice" },
};
const SERVICE_SLOT: Record<string, string> = {
  clinics: "specialties", hospitality: "cuisine",
  "hotels-experiences": "amenity", "real-estate": "focus",
  "salons-spas": "treatments", "fitness-coaching": "treatments",
};
const PRICE_SLOT: Record<string, string> = {
  clinics: "consultation", hospitality: "setMenuPrice",
  "hotels-experiences": "stayOffer", "real-estate": "offerPrice",
  "salons-spas": "treatmentOffer", "fitness-coaching": "treatmentOffer",
};

/** Proof/workspace test labels never reach customer copy:
 *  "TEST Clinic — 69f6ff9 The Dental Practice" -> "The Dental Practice". */
export function displayBrandName(name = ""): string {
  const cleaned = name
    .replace(/^TEST\b.*?—\s*[0-9a-f]{6,}\s+/i, "")
    .replace(/^TEST\s+(?:Clinic|Hotel|Restaurant|Real Estate|Salon|Fitness)\s*—\s*/i, "")
    .replace(/^TEST\s+/i, "").trim();
  return cleaned || name;
}

const live = (fields: readonly WiringField[], fieldKey: string) =>
  fields.find((f) => f.fieldKey === fieldKey && f.state !== "stale" && f.value?.trim());

/** Sector Brand Brain evaluated from live fields: confirmed taps are
 *  Confirmed slots; suggested fields carry a suggested-field receipt
 *  (literal value, observed date) and stay Suggested until answered. */
export function brandBrainFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
): SectorBrandBrain {
  const confirmed: Record<string, string> = {};
  const suggested: Record<string, { value: string; receipt: { source: string; evidence: string; date: string }; channel?: string }> = {};
  for (const [slot, { fieldKey }] of Object.entries(SLOT_FIELD_MAP)) {
    const f = live(fields, fieldKey);
    if (!f) continue;
    if (f.state === "confirmed") confirmed[slot] ??= f.value;
    else if (!suggested[slot]) {
      const channel = f.value.match(/\((\w[\w -]*)\s*·\s*\d{4}-\d{2}-\d{2}\)/)?.[1];
      suggested[slot] = {
        value: f.value,
        receipt: { source: `suggested-field:${fieldKey}`, evidence: f.value, date: observedDate },
        ...(channel ? { channel } : {}),
      };
    }
  }
  if (pack && !confirmed.sector) confirmed.sector = pack;
  return evaluateSectorBrandBrain({ sector: pack, confirmed, suggested });
}

export interface ResidualQuestion {
  slot: string; fieldKey: string; section: string; question: string;
  /** Tap option when evidence suggested a value; empty = typed answer. */
  options: string[]; receipt?: string; version?: number;
}

/** Named residual questions, max 3, ranked location -> price ->
 *  service. A Suggested geography/offers value is offered for owner
 *  confirmation (that tap is what lets it into drafts); Unknown
 *  slots ask the sector question for a typed answer. Confirmed
 *  slots are never re-asked. */
export function residualQuestionsFromFields(
  fields: readonly WiringField[], pack: string, observedDate: string,
): ResidualQuestion[] {
  const brain = brandBrainFromFields(fields, pack, observedDate);
  const bySlot = new Map(brain.slots.map((s) => [s.key, s]));
  const out: ResidualQuestion[] = [];
  const slots = ["location", PRICE_SLOT[pack] ?? "offerPrice",
    ...(SERVICE_SLOT[pack] ? [SERVICE_SLOT[pack]!] : [])];
  for (const slot of slots) {
    const mapped = SLOT_FIELD_MAP[slot];
    const brainSlot = bySlot.get(slot);
    if (!mapped || !brainSlot || brainSlot.status === "Confirmed"
      || brainSlot.status === "Not applicable") continue;
    const f = live(fields, mapped.fieldKey);
    if (f?.state === "confirmed") continue;
    const suggested = brainSlot.status === "Suggested" && brainSlot.value
      ? brainSlot.value : undefined;
    out.push({
      slot, fieldKey: mapped.fieldKey, section: mapped.section,
      question: brainSlot.question,
      options: suggested ? [suggested] : [],
      ...(suggested && brainSlot.receipt
        ? { receipt: `${mapped.fieldKey} [${brainSlot.receipt.source} · ${brainSlot.receipt.date}]` }
        : {}),
      ...(f?.version ? { version: f.version } : {}),
    });
  }
  return out.slice(0, 3);
}

/** Answering a residual question confirms exactly that live field;
 *  freePosts then regenerates with confirmed geography/offers. */
export function applyResidualAnswer<T extends WiringField>(
  fields: readonly T[], question: ResidualQuestion, value: string,
): T[] {
  const rest = fields.filter((f) => f.fieldKey !== question.fieldKey);
  return [...rest, {
    fieldKey: question.fieldKey, section: question.section,
    value: value.trim(), state: "confirmed",
  } as T];
}
