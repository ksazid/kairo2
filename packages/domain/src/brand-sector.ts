import type { BrandBrainFieldDto } from "@kairo/contracts";
import { SECTOR_INTELLIGENCE_PACKS } from "./sector-packs";
import { isPlaceholderBrandValue } from "./brand-placeholder";

export const BRAND_SECTOR_FIELD_KEY = "identity.sector-pack-id";
export type CanonicalSectorPackId = keyof typeof SECTOR_INTELLIGENCE_PACKS;

export interface BrandSectorClassification {
  status: "ready" | "missing" | "needs-confirmation" | "conflicting";
  sectorPackId?: CanonicalSectorPackId;
  candidatePackIds: CanonicalSectorPackId[];
  evidenceFieldKeys: string[];
  sourceIds: string[];
  reason: string;
}

const SIGNAL_KEYS = new Set([
  "identity.category", "identity.sector", "identity.subsector", "identity.description",
  "identity.products-services", "identity.offers", "content.core-topics", "content.pillars",
  "content.preferred-topics", "content.authority-areas", "content.terminology",
]);
const SIGNALS: ReadonlyArray<readonly [CanonicalSectorPackId, RegExp]> = [
  ["ai-technology", /\b(?:artificial intelligence|ai|saas|developer (?:technology|tools?)|software (?:engineering|architecture))\b/i],
  ["umrah-religious-travel", /\b(?:umrah|hajj|pilgrimage|religious travel|makkah|madinah)\b/i],
  ["motorcycles", /\b(?:motorcycles?|motorcycling|motorbikes?|ktm|duke\s*(?:125|200|250|390|690|790|890|990|1290|1390))\b/i],
  ["ias-upsc-education", /\b(?:upsc|ias|civil services)\b/i],
  ["hospitality", /\b(?:restaurants?|hospitality|caf[eé]s?|dining|food service)\b/i],
  // Bare "retail", "boutique", "beauty", "coaching", "training", "property"
  // and "experiences" are too ambiguous to suggest a sector on their own.
  ["fashion-retail", /\b(?:fashion|clothing|apparel|garments?|footwear|streetwear|womenswear|menswear|kidswear|(?:fashion|clothing) boutique|satchels?|handbags?|leather (?:bags?|goods)|tote bags?|crossbody(?: bags?)?|clutch(?:es| bags?)?|dresses|resort wear|ready[- ]to[- ]wear|handmade (?:craft|glassware|pottery|ceramics|jewellery|jewelry)|hand-blown glass|blown glass|glassware|pottery|ceramics|artisan (?:craft|retail|goods)|craft (?:producer|retailer|shop|store)|retail\s*\/\s*craft)\b/i],
  ["clinics", /\b(?:hospitals?|private hospital|clinics?|dental|dentists?|medical cent(?:er|re)|health cent(?:er|re)|healthcare|physiotherap\w*|dermatolog\w*|orthodont\w*|chiropract\w*|podiatr\w*|opticians?|veterinary|general practice)\b/i],
  ["real-estate", /\b(?:real estate|estate agents?|estate agency|realtors?|letting agents?|property (?:sales|lettings?|rentals?|management|agency|agents?)|(?:houses?|apartments?) for (?:sale|rent))\b/i],
  ["salons-spas", /\b(?:salons?|spas?|barbershops?|barbers?|beauty (?:treatments?|therapy|studio)|massage (?:therapy|studio|spa)|day spa)\b/i],
  ["hotels-experiences", /\b(?:hotels?|resorts?(?!\s+wear)|guest ?houses?|accommodation|tour operators?|guided tours?|visitor (?:attractions?|experiences?)|holiday (?:rentals?|apartments?)|bed and breakfast)\b/i],
  ["fitness-coaching", /\b(?:gyms?|fitness|personal trainers?|personal training|strength (?:training|coaching)|yoga (?:studio|classes|instructor)|pilates|crossfit|bootcamps?|(?:nutrition|health) coaching)\b/i],
  ["home-services", /\b(?:plumbers?|plumbing|electricians?|electrical services?|handyman|home (?:services?|renovations?|repairs?|cleaning)|cleaning services?|house cleaning|hvac|air conditioning (?:installation|repair|services?)|pest control|locksmiths?|painters? and decorators?|gardening services?|landscaping)\b/i],
  ["education", /\b(?:education|educational|schools?|colleges?|universit(?:y|ies)|tutoring|tutors?|language school|online learning|e-?learning|training (?:institute|centre|center|academy)|vocational training|academ(?:y|ies)|kindergarten|nursery school|(?:exam|test) preparation)\b/i],
];
/**
 * A specialist pack absorbs its parent: "IAS / UPSC Education" is not also
 * generic education, and a hotel describing its hospitality/restaurant offer
 * is not also a restaurant Brand. Other overlaps stay conflicting so the
 * owner, not a regex, decides the primary sector.
 */
const ABSORBED_BY: ReadonlyArray<readonly [CanonicalSectorPackId, CanonicalSectorPackId]> = [
  ["ias-upsc-education", "education"],
  ["hotels-experiences", "hospitality"],
];

export function isCanonicalSectorPackId(value: string): value is CanonicalSectorPackId {
  return Object.hasOwn(SECTOR_INTELLIGENCE_PACKS, value);
}

/** Pure projection: a suggestion never silently becomes an owner-confirmed decision. */
export function resolveBrandSectorClassification(fields: readonly BrandBrainFieldDto[], activeSourceIds?: readonly string[]): BrandSectorClassification {
  const activeSources = activeSourceIds ? new Set(activeSourceIds) : undefined;
  const active = newestFields(fields).filter((field) => field.state !== "stale")
    .map((field) => activeSources && field.state !== "confirmed" ? { ...field, sourceIds: field.sourceIds.filter((id) => activeSources.has(id)) } : field);
  const signals = active.filter((field) => SIGNAL_KEYS.has(field.fieldKey) && !isPlaceholderBrandValue(field.value)
    && (field.state === "confirmed" || field.sourceIds.length > 0));
  const rawMatches = signals.flatMap((field) => SIGNALS.filter(([, pattern]) => pattern.test(field.value)).map(([id]) => ({ id, field })));
  const matchedIds = new Set(rawMatches.map((match) => match.id));
  const absorbed = new Set(ABSORBED_BY.filter(([specialist]) => matchedIds.has(specialist)).map(([, parent]) => parent));
  const matches = rawMatches.filter((match) => !absorbed.has(match.id));
  const candidatePackIds = [...new Set(matches.map((match) => match.id))].sort();
  const evidenceFieldKeys = [...new Set(matches.map((match) => match.field.fieldKey))].sort();
  const sourceIds = [...new Set(matches.flatMap((match) => match.field.sourceIds))].sort();
  const base = { candidatePackIds, evidenceFieldKeys, sourceIds };
  const stored = active.find((field) => field.fieldKey === BRAND_SECTOR_FIELD_KEY && field.section === "identity");
  const selected = stored && isCanonicalSectorPackId(stored.value) ? stored.value : undefined;

  // Only owner-confirmed fields can conflict. Inferred secondary signals
  // (e.g. "handmade" suggesting fashion-retail on a restaurant Brand) must
  // never deadlock an owner-confirmed sector, and multiple inferred
  // candidates with no selection are a confirmation prompt, not a conflict.
  const confirmedRaw = rawMatches.filter((match) => match.field.state === "confirmed");
  const confirmedMatchedIds = new Set(confirmedRaw.map((match) => match.id));
  const confirmedAbsorbed = new Set(ABSORBED_BY.filter(([specialist]) => confirmedMatchedIds.has(specialist)).map(([, parent]) => parent));
  const confirmedCandidateIds = [...new Set(confirmedRaw.filter((match) => !confirmedAbsorbed.has(match.id)).map((match) => match.id))].sort();
  const ownerConfirmed = Boolean(selected && stored?.state === "confirmed");
  const competingConfirmed = ownerConfirmed
    ? confirmedCandidateIds.filter((id) => id !== selected)
    : confirmedCandidateIds.length > 1 ? confirmedCandidateIds : [];
  if (competingConfirmed.length) {
    return { ...base, status: "conflicting", reason: "Confirmed Brand fields point to a different sector. Correct Category, Products & services or Content focus, or confirm the sector that matches them." };
  }
  if (selected && stored) {
    if (stored.state === "confirmed") {
      // Owner decision wins over inferred/ambiguous secondary signals
      // (handmade, "bike", …); only confirmed competing fields conflict.
      return { ...base, status: "ready", sectorPackId: selected, reason: "Owner-confirmed Brand sector." };
    }
    // An inferred ID must still be supported by the current classification evidence.
    if (candidatePackIds.length === 1 && candidatePackIds[0] === selected && stored.sourceIds.some((id) => sourceIds.includes(id))) {
      return { ...base, status: "ready", sectorPackId: selected, reason: "Brand sector is backed by current Brand evidence." };
    }
  }
  return {
    ...base,
    status: candidatePackIds.length ? "needs-confirmation" : "missing",
    reason: candidatePackIds.length > 1
      ? "More than one sector fits the suggested Brand details. Confirm the primary sector before running Hunter."
      : candidatePackIds.length
        ? "Confirm the suggested Brand sector before running Hunter."
        : "Choose a Brand sector in Brand DNA before running Hunter. Use General only when no specialist sector applies.",
  };
}

function newestFields(fields: readonly BrandBrainFieldDto[]): BrandBrainFieldDto[] {
  const newest = new Map<string, BrandBrainFieldDto>();
  for (const field of fields) {
    const previous = newest.get(field.fieldKey);
    if (!previous || field.version > previous.version || (field.version === previous.version && field.updatedAt > previous.updatedAt)) newest.set(field.fieldKey, field);
  }
  return [...newest.values()];
}
