import { parsePriceProvenance } from "./price-provenance";
import { isFragmentServicePhrase, isGenericServicePhrase, isTemplateServicePhrase } from "./straight-path";
import {
  extractTown, geographyFromTown, itemFromValue, sanitizeAudienceValue,
  type FactSlot, type TypedFact,
} from "./typed-fact";
import { classifyPublicContact } from "./public-contact";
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
  /** Typed fact binding: slot/item/value/provenance/confirmedBy. */
  typedFact?: TypedFact;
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
  ["offerPrice", "What is the current price/offer? Confirm or update it.", 3],
  ["ctaContact", "How should people book/contact you?", 5],
  ["tone", "Which tone sounds like you?", 7],
];
export const SECTOR_TEMPLATES: Record<string, { label: string; extra: Array<[string, string, number]>; blocked: RegExp }> = {
  clinics: { label: "Clinics, dental & aesthetics", extra: [
    ["specialties", "Which treatments do you want more bookings for?", 2],
    ["consultation", "First consultation: free or paid? Confirm or update the price.", 3],
    ["branch", "Which clinic/branch should posts promote?", 1],
  ], blocked: /cure|guaranteed|best|leading|before.?after/i },
  "hotels-experiences": { label: "Hotels & experiences", extra: [
    ["roomTypes", "Which room/experience should we push?", 2],
    ["amenity", "What do guests love most here?", 2],
    ["stayOffer", "Current stay offer? Confirm or update price and dates.", 3],
  ], blocked: /star|award|steps from|best|top-rated/i },
  hospitality: { label: "Restaurants & cafés", extra: [
    ["cuisine", "What are you known for?", 2],
    ["services", "Lunch, dinner, or both?", 2],
    ["setMenuPrice", "Set menu price per person? Confirm or update it.", 3],
  ], blocked: /michelin|guide|best|award/i },
  "real-estate": { label: "Real estate", extra: [
    ["focus", "Sales, lettings, or both?", 2],
    ["areas", "Which areas do you cover?", 2],
    ["listings", "May posts feature your live listings?", 5],
  ], blocked: /sold|let agreed|best|leading/i },
  "salons-spas": { label: "Salons, spas & fitness", extra: [
    ["treatments", "Which treatments should we fill first?", 2],
    ["treatmentOffer", "Treatment offer? Confirm or update price and end date.", 3],
    ["bookingMode", "Walk-ins, appointments, or both?", 5],
  ], blocked: /guaranteed|results|best|leading/i },
  "fitness-coaching": { label: "Salons, spas & fitness", extra: [
    ["treatments", "Which classes/sessions should we fill first?", 2],
    ["treatmentOffer", "Current offer? Confirm or update price and end date.", 3],
    ["bookingMode", "Walk-ins, appointments, or both?", 5],
  ], blocked: /guaranteed|results|best|leading/i },
};
/* Generic = absence of an exact canonical service term for
   the loaded pack (fix-loop5 A.1): a service slot — heroOffer
   and every sector service slot — closes / enters Hunter
   facts ONLY with a canonical term present, brand prefix
   stripped. Any other phrase stays residual/open, confirmed
   or suggested. OLD PATH DISABLED: generic-head token lists,
   fresh idiom variants ("oodles of choice") closed heroOffer
   and entered Hunter facts. */
const SERVICE_SLOTS = new Set([
  "specialties", "treatments", "heroOffer", "cuisine", "amenity",
  "roomTypes", "focus", "services",
]);
const isGenericServiceSlotValue = (
  value: string, pack: string, brandName = "",
) => isGenericServicePhrase(value, pack, brandName);
/* Residue parity (fix-loop8 A.2): a fragment service value —
   canonical term plus residue in any clause, capitalised/
   alphanumeric included — never closes a service slot or
   enters Hunter facts, confirmed or suggested. Same whole-
   value gate as domain/UI/cited facts. */
const isFragmentServiceSlotValue = (
  value: string, pack: string, brandName = "",
) => isFragmentServicePhrase(value, pack, brandName);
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
      if (SERVICE_SLOTS.has(key)
        && (isGenericServiceSlotValue(String(conf), input.sector,
          input.confirmed?.name ?? "")
          || isFragmentServiceSlotValue(String(conf), input.sector,
            input.confirmed?.name ?? "")))
        // Umbrella template tap stays Suggested (sector-level);
        // any other no-canonical phrase is Unknown/residual.
        return isTemplateServicePhrase(String(conf), input.confirmed?.name ?? "")
          ? { ...base, status: "Suggested", value: conf, reason: "Template label is a fallback, never a Confirmed service" }
          : { ...base, reason: "No exact canonical service term for the sector — service question stays open" };
      return { ...base, status: "Confirmed", value: conf };
    }
    const sug = input.suggested?.[key];
    if (!sug?.value) return base;
    if (SERVICE_SLOTS.has(key)
      && (isGenericServiceSlotValue(sug.value, input.sector,
        input.confirmed?.name ?? "")
        || isFragmentServiceSlotValue(sug.value, input.sector,
          input.confirmed?.name ?? "")))
      return { ...base, reason: "No exact canonical service term for the sector — no suggestion" };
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
  // Typed binding + audience/town sanitization on every slot.
  // OLD PATH DISABLED: loose slot strings; a website quote could
  // be the audience and a town could collapse to the country.
  for (const slot of slots) {
    if (slot.key === "audience" && slot.value && !sanitizeAudienceValue(slot.value)) {
      slot.status = slot.status === "Confirmed" ? slot.status : "Unknown";
      if (slot.status !== "Confirmed") {
        slot.reason = "Website quote/sentence is evidence, not an audience segment";
        slot.value = undefined;
      }
    }
    if (slot.key === "location" && slot.value && slot.status === "Suggested") {
      const town = extractTown(slot.value);
      if (town) slot.value = geographyFromTown(town, /malta/i.test(slot.value) ? "MT" : "");
    }
    if (slot.value) {
      const factSlot = (slot.key === "heroOffer" ? "heroOffer"
        : slot.key === "location" ? "location"
        : PRICE_SLOTS.has(slot.key) ? "offerPrice"
        : slot.key) as FactSlot;
      slot.typedFact = {
        slot: factSlot,
        item: itemFromValue(slot.value),
        value: slot.value,
        provenance: {
          source: slot.receipt?.source ?? (slot.status === "Confirmed" ? "owner" : "inference"),
          evidence: slot.receipt?.evidence ?? slot.reason ?? "",
          ...(slot.receipt?.date ? { date: slot.receipt.date } : {}),
          ...(slot.key === "location" && extractTown(slot.value) ? { town: extractTown(slot.value) } : {}),
        },
        confirmedBy: slot.status === "Confirmed" ? "owner" : null,
        state: slot.status === "Confirmed" ? "Confirmed" : "Suggested",
      };
    }
  }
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
      // Loop24 Slice E: website contact literal Suggests
      // only when clean public shape; private/IBAN/
      // placeholder/malformed scrape contact stays Unknown.
      ...(input.scrape.contact
        && classifyPublicContact(input.scrape.contact, "website").ok
        ? { ctaContact: { value: input.scrape.contact, receipt: receipt("tel:/mailto: contact literal in evidence") } } : {}),
    },
  });
}

/**
 * Contract-first architecture (Sazid 2026-12-22): build the sector
 * Brand Brain contract FIRST, then look only for relevant info on
 * the website + Google location. Missing inference is Suggested
 * with reason/receipt; owner confirms; Hunter uses Confirmed only.
 */
export type ContractSource = "website" | "google" | "owner" | "inference";
export interface SectorContractSlot {
  key: string; question: string; rank: number;
  requirement: "required" | "optional";
  sourcePriority: ContractSource[];
  fetchField: string;
}
export interface SectorContract {
  sector: string; label: string;
  required: SectorContractSlot[]; optional: SectorContractSlot[];
  blockedClaims: string;
  fetchOnly: string[]; ownerQuestions: string[];
  inferencePolicy: "suggested-with-reason-receipt-owner-confirm";
  hunterPolicy: "confirmed-only";
}
const OPTIONAL_SLOTS = new Set(["name", "tone", "branch", "amenity", "listings", "bookingMode", "areas"]);
const SOURCE_PRIORITY: Record<string, ContractSource[]> = {
  name: ["website", "google", "owner"],
  sector: ["website", "google", "inference", "owner"],
  location: ["google", "website", "owner"],
  branch: ["google", "website", "owner"],
  audience: ["inference", "owner"],
  heroOffer: ["owner", "website", "inference"],
  specialties: ["website", "owner", "inference"],
  cuisine: ["website", "owner", "inference"],
  roomTypes: ["website", "owner"],
  focus: ["website", "google", "owner"],
  treatments: ["website", "owner", "inference"],
  services: ["website", "owner"],
  offerPrice: ["owner", "website"],
  consultation: ["owner", "website"],
  stayOffer: ["owner", "website"],
  setMenuPrice: ["owner", "website"],
  treatmentOffer: ["owner", "website"],
  ctaContact: ["owner", "website", "google"],
  tone: ["inference", "owner"],
  amenity: ["website", "google", "owner"],
  areas: ["website", "google", "owner"],
  listings: ["owner", "website"],
  bookingMode: ["owner", "google", "website"],
};
const FETCH_FIELD: Record<string, string> = {
  name: "website:identity|google:name", sector: "website:identity|google:category",
  location: "google:address|website:contact", branch: "google:address",
  audience: "inference:audience", heroOffer: "owner:mainPush|website:services",
  specialties: "website:services", cuisine: "website:services",
  roomTypes: "website:services|website:photos", focus: "website:services|google:category",
  treatments: "website:services", services: "website:services",
  offerPrice: "owner:priceOffer", consultation: "owner:priceOffer",
  stayOffer: "owner:priceOffer", setMenuPrice: "owner:priceOffer",
  treatmentOffer: "owner:priceOffer", ctaContact: "owner:cta|website:contact|google:phone",
  tone: "inference:tone", amenity: "website:services|google:ratingEvidence",
  areas: "website:contact|google:address", listings: "owner:listings",
  bookingMode: "owner:cta|google:hours",
};
export function sectorContract(sector: string): SectorContract | null {
  const tpl = SECTOR_TEMPLATES[sector];
  if (!tpl) return null;
  const slots = [...COMMON, ...tpl.extra].map(([key, question, rank]): SectorContractSlot => ({
    key, question, rank,
    requirement: OPTIONAL_SLOTS.has(key) ? "optional" : "required",
    sourcePriority: SOURCE_PRIORITY[key] ?? ["website", "owner", "inference"],
    fetchField: FETCH_FIELD[key] ?? `website:${key}`,
  }));
  return {
    sector, label: tpl.label,
    required: slots.filter((s) => s.requirement === "required"),
    optional: slots.filter((s) => s.requirement === "optional"),
    blockedClaims: tpl.blocked.source,
    fetchOnly: [...new Set(slots.flatMap((s) => s.fetchField.split("|")))],
    ownerQuestions: slots.filter((s) => s.sourcePriority[0] === "owner").map((s) => s.question),
    inferencePolicy: "suggested-with-reason-receipt-owner-confirm",
    hunterPolicy: "confirmed-only",
  };
}
/** Fetch plan from the contract: only contract fields, in source
 *  priority order; known/confirmed slots are never refetched. */
export function planContractFetch(sector: string, knownSlots: string[] = [], blocked = false) {
  const contract = sectorContract(sector);
  if (!contract) return { fetch: [] as string[], skip: [] as string[], ownerQuestions: [] as string[], inference: [] as string[] };
  const known = new Set(knownSlots);
  const fetch = new Set<string>(), skip = new Set<string>(["website:pricing-pages", "website:listings-pages"]);
  const ownerQuestions: string[] = [], inference: string[] = [];
  for (const slot of [...contract.required, ...contract.optional]) {
    if (known.has(slot.key)) { skip.add(slot.fetchField); continue; }
    if (slot.sourcePriority[0] === "owner") ownerQuestions.push(slot.question);
    else if (slot.sourcePriority[0] === "inference") inference.push(slot.key);
    else for (const f of slot.fetchField.split("|"))
      if (blocked && f.startsWith("website:") && !/identity|services|photos|contact|socials/.test(f)) skip.add(f);
      else fetch.add(f);
  }
  return { fetch: [...fetch], skip: [...skip], ownerQuestions, inference };
}
