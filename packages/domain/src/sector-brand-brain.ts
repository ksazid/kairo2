import { parsePriceProvenance } from "./price-provenance";
/**
 * Sector Brand Brain templates (2026-12-21, Sazid approved; shadow
 * 8/8 first in ~/workspace/sector-brand-brain-shadow). Deterministic
 * slots per demo sector, no guessing: evidence only Suggests with a
 * receipt, only owner tap/answer Confirms, Unknown stays Unknown,
 * Hunter/drafts cite Confirmed slots only. Design unchanged; old
 * residual path preserved commented in callers, not deleted.
 */

export type SlotStatus = "Confirmed" | "Suggested" | "Unknown" | "Not applicable" | "Blocked claim";
export interface SlotReceipt { source: string; evidence: string; date: string }
export interface SuggestedSlot { value: string; receipt?: SlotReceipt; channel?: string }
export interface SectorBrandBrainInput {
  sector: string; suggested?: Record<string, SuggestedSlot>;
  confirmed?: Record<string, string>; notApplicable?: string[]; locations?: string[];
}
export interface BrandBrainSlot {
  key: string; question: string; rank: number; status: SlotStatus;
  value?: string; receipt?: SlotReceipt; reason?: string; branchOptions?: string[];
}
export interface SectorBrandBrain {
  sector: string; template: string | null; slots: BrandBrainSlot[];
  residual: Array<{ slot: string; question: string; branchOptions?: string[] }>;
  score: string; scorePct: number; hunterFacts: Record<string, string>; autoConfirmed: string[];
}

const COMMON: Array<[string, string, number]> = [
  ["name", "Is this your business name?", 6],
  ["sector", "Which sector are you in?", 0],
  ["location", "Which town are you in?", 1],
  ["audience", "Who are your customers?", 4],
  ["heroOffer", "What should we promote first?", 2],
  ["offerPrice", "What does it cost, and where is that price shown?", 3],
  ["ctaContact", "How should people book/contact you?", 5],
  ["tone", "Which tone sounds like you?", 7],
];
export const SECTOR_TEMPLATES: Record<string, { label: string; extra: Array<[string, string, number]>; blocked: RegExp }> = {
  clinics: { label: "Clinics, dental & aesthetics", extra: [
    ["specialties", "Which treatments do you want more bookings for?", 2],
    ["consultation", "Is the first consultation free or paid — how much?", 3],
    ["branch", "Which clinic/branch should posts promote?", 1],
  ], blocked: /cure|guaranteed|best|leading|before.?after/i },
  "hotels-experiences": { label: "Hotels & experiences", extra: [
    ["roomTypes", "Which room/experience should we push?", 2],
    ["amenity", "What do guests love most here?", 2],
    ["stayOffer", "Any current stay offer with dates?", 3],
  ], blocked: /star|award|steps from|best|top-rated/i },
  hospitality: { label: "Restaurants & cafés", extra: [
    ["cuisine", "What are you known for?", 2],
    ["services", "Lunch, dinner, or both?", 2],
    ["setMenuPrice", "Set menu price per person, if you want it in posts?", 3],
  ], blocked: /michelin|guide|best|award/i },
  "real-estate": { label: "Real estate", extra: [
    ["focus", "Sales, lettings, or both?", 2],
    ["areas", "Which areas do you cover?", 2],
    ["listings", "May posts feature your live listings?", 5],
  ], blocked: /sold|let agreed|best|leading/i },
  "salons-spas": { label: "Salons, spas & fitness", extra: [
    ["treatments", "Which treatments should we fill first?", 2],
    ["treatmentOffer", "Any treatment offer with a price and end date?", 3],
    ["bookingMode", "Walk-ins, appointments, or both?", 5],
  ], blocked: /guaranteed|results|best|leading/i },
  "fitness-coaching": { label: "Salons, spas & fitness", extra: [
    ["treatments", "Which classes/sessions should we fill first?", 2],
    ["treatmentOffer", "Any offer with a price and end date?", 3],
    ["bookingMode", "Walk-ins, appointments, or both?", 5],
  ], blocked: /guaranteed|results|best|leading/i },
};
const GENERIC_SERVICE = /^(treatments?|dining|stays?|services?|hotel stays|dental treatments|hair and beauty treatments|property sales)$/i;
const PRICE_SLOTS = new Set(["offerPrice", "setMenuPrice", "consultation", "stayOffer", "treatmentOffer"]);

/**
 * input: { sector, suggested: {slot:{value,receipt:{source,evidence,date},channel?}},
 *          confirmed: {slot:value}, notApplicable: [slot], locations: [..] }
 * Owner taps (sector/audience/heroOffer) arrive in `confirmed`.
 */
export function evaluateSectorBrandBrain(input: SectorBrandBrainInput): SectorBrandBrain {
  const tpl = SECTOR_TEMPLATES[input.sector];
  if (!tpl) return { sector: input.sector, template: null, slots: [], residual: [], score: "0/0", scorePct: 0, hunterFacts: {}, autoConfirmed: [] };
  const required = [...COMMON, ...tpl.extra].map(([key, question, rank]) => ({ key, question, rank }));
  const multi = (input.locations ?? []).length > 1;
  const slots: BrandBrainSlot[] = required.map(({ key, question, rank }) => {
    const base: BrandBrainSlot = { key, question, rank, status: "Unknown" };
    if ((input.notApplicable ?? []).includes(key)) return { ...base, status: "Not applicable" };
    if (key === "location" && multi && !input.confirmed?.location)
      return { ...base, value: "Malta", question: `Which branch should posts promote — ${input.locations!.join(" or ")}?`, branchOptions: input.locations! };
    const conf = input.confirmed?.[key];
    if (conf) {
      if ((key === "specialties" || key === "treatments") && GENERIC_SERVICE.test(String(conf).trim()))
        return { ...base, status: "Suggested", value: conf, reason: "Generic sector word is a fallback label, never a Confirmed service" };
      return { ...base, status: "Confirmed", value: conf };
    }
    const sug = input.suggested?.[key];
    if (!sug?.value) return base;
    if (!sug.receipt?.source || !sug.receipt?.evidence || !sug.receipt?.date)
      return { ...base, reason: "No literal evidence receipt — no suggestion" };
    // Channel may ride inside the value provenance (either format);
    // receipt date alone never invents a channel.
    // OLD PATH DISABLED: sug.channel field only, deep-format values
    // were Blocked claim and residual options came back empty.
    const provChannel = sug.channel ?? parsePriceProvenance(sug.value)?.channel;
    if (PRICE_SLOTS.has(key) && !(provChannel && sug.receipt.date))
      return { ...base, status: "Blocked claim", value: sug.value, receipt: sug.receipt, reason: "Price without channel+date" };
    // Café/brunch/bakery needs literal café evidence in the receipt;
    // a Maltese/fine-dining restaurant with none never gets it first.
    // OLD PATH DISABLED 2026-12-21: blocked only over fine-dining words.
    if (input.sector === "hospitality" && key === "cuisine" && /caf[eé]|brunch|bakery/i.test(sug.value)
        && !/caf[eé]|brunch|bakery|coffee|pastry|pastries|croissant/i.test(sug.receipt.evidence))
      return { ...base, status: "Blocked claim", value: sug.value, receipt: sug.receipt, reason: "Café/brunch/bakery without café evidence" };
    if (tpl.blocked.test(sug.value) && !/review|award|guide/i.test(sug.receipt.source))
      return { ...base, status: "Blocked claim", value: sug.value, receipt: sug.receipt, reason: "Proof/superlative claim without review evidence" };
    return { ...base, status: "Suggested", value: sug.value, receipt: sug.receipt };
  });
  const applicable = slots.filter((s) => s.status !== "Not applicable");
  const confirmedCount = applicable.filter((s) => s.status === "Confirmed").length;
  const residual = slots
    .filter((s) => s.status === "Unknown" || s.status === "Blocked claim")
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 3)
    .map((s) => ({ slot: s.key, question: s.question, ...(s.branchOptions ? { branchOptions: s.branchOptions } : {}) }));
  const hunterFacts = Object.fromEntries(slots.filter((s) => s.status === "Confirmed").map((s) => [s.key, s.value as string]));
  return {
    sector: input.sector, template: tpl.label, slots, residual,
    score: `${confirmedCount}/${applicable.length}`,
    scorePct: applicable.length ? Math.floor(100 * confirmedCount / applicable.length) : 0,
    hunterFacts, autoConfirmed: [],
  };
}

/** Adapter: straight-path scrape/suggestions + owner 3 taps ->
 *  sector Brand Brain. Suggested slots carry sourceUrl receipt;
 *  taps are the only Confirmed facts. Multi-locality evidence ->
 *  branch pick, never a guessed branch. */
export function sectorBrandBrainFromStraightPath(input: {
  pack: string; sourceUrl: string; observedDate: string;
  scrape: { name?: string; location?: string; contact?: string; prices: Array<{ amount: number; currency: string; channel: string; observedDate: string }> };
  suggestions: { services: string[]; location: { status: string; value: string } };
  taps: { sector: string; audience: string; offer: string; location?: string };
  locations?: string[];
}): SectorBrandBrain {
  const receipt = (evidence: string): SlotReceipt => ({ source: input.sourceUrl, evidence, date: input.observedDate });
  const serviceSlot = input.pack === "clinics" ? "specialties"
    : input.pack === "hospitality" ? "cuisine"
    : input.pack === "hotels-experiences" ? "amenity"
    : input.pack === "real-estate" ? "focus" : "treatments";
  const price = input.scrape.prices[0];
  return evaluateSectorBrandBrain({
    sector: input.pack,
    locations: input.locations,
    confirmed: {
      sector: input.taps.sector, audience: input.taps.audience, heroOffer: input.taps.offer,
      ...(input.taps.location ? { location: input.taps.location } : {}),
    },
    suggested: {
      ...(input.scrape.name ? { name: { value: input.scrape.name, receipt: receipt("Business name in structured/title evidence") } } : {}),
      ...(input.suggestions.location.status === "Suggested" && !input.taps.location
        ? { location: { value: input.suggestions.location.value, receipt: receipt("Structured/address locality evidence") } } : {}),
      ...(input.suggestions.services.length
        ? { [serviceSlot]: { value: input.suggestions.services.join(", "), receipt: receipt("Lexicon services literally in evidence") } } : {}),
      ...(price ? { offerPrice: { value: `${price.currency} ${price.amount}`, channel: price.channel,
        receipt: { source: input.sourceUrl, evidence: `Explicit price (${price.channel})`, date: price.observedDate } } } : {}),
      ...(input.scrape.contact ? { ctaContact: { value: input.scrape.contact, receipt: receipt("tel:/mailto: contact literal in evidence") } } : {}),
    },
  });
}
