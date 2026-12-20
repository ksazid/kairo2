import type { BrandBrainFieldDto } from "@kairo/contracts";
import { SECTOR_INTELLIGENCE_PACKS } from "./sector-packs";
import { isPlaceholderBrandValue } from "./brand-placeholder";
import { hasProfessionalServicesEvidence } from "./brand-field-cleanup";
import { suggestSectorPackFromText } from "./sector-routing";
import { checkSectorCategoryConsistency } from "./extraction-quality-gate";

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
  // Specialist public/finance bodies before generic banking/logistics:
  // a stock exchange is not a retail bank, a regulator is not a bank,
  // a transport authority is not freight, police is not generic NGO.
  ["planning-authority", /\b(?:planning authority|development applications?|planning permits?|development planning|planning policy)\b/i],
  ["central-bank", /\b(?:central bank|monetary policy|financial stability.*central|euro system|eurosystem)\b/i],
  ["hospice-care", /\b(?:hospice|palliative care|bereavement support|end[- ]of[- ]life care)\b/i],
  ["taxi-cab", /\b(?:taxi|cab service|private hire|airport transfers?|chauffeur)\b/i],
  ["science-research", /\b(?:science council|research council|research funding|innovation agency|research institute|scientific research)\b/i],
  ["government-public-service", /\b(?:government (?:agency|department|ministry|services?)|public service|civil service|local council|ministry of)\b/i],
  ["capital-markets", /\b(?:stock exchange|capital markets?|listed (?:companies|securities|bonds|equities)|securities exchange|bonds? and equities)\b/i],
  ["development-bank", /\b(?:development bank|promotional bank|sme (?:finance|financing) schemes?|guarantee schemes?|blended finance)\b/i],
  ["financial-regulation", /\b(?:financial (?:regulator|regulation|services authority)|regulator of financial|consumer protection.*financ|licensing and supervision)\b/i],
  ["public-safety", /\b(?:police (?:force|service)|community policing|crime prevention|public safety)\b/i],
  ["public-transport", /\b(?:transport authority|public transport|bus (?:services|routes|network)|road safety|maritime transport|aviation regulation)\b/i],
  ["ai-technology", /\b(?:artificial intelligence|ai|saas|developer (?:technology|tools?)|software (?:engineering|architecture))\b/i],
  ["umrah-religious-travel", /\b(?:umrah|hajj|pilgrimage|religious travel|makkah|madinah)\b/i],
  ["motorcycles", /\b(?:motorcycles?|motorcycling|motorbikes?|ktm|duke\s*(?:125|200|250|390|690|790|890|990|1290|1390))\b/i],
  ["ias-upsc-education", /\b(?:upsc|ias|civil services)\b/i],
  ["hospitality", /\b(?:winery|estate wines|vineyard|restaurants?|hospitality|caf[eé]s?|baker(?:y|ies)|bistros?|brasseries?|patisserie|pâtisserie|eater(?:y|ies)|dining|food service|afternoon tea|sunday roast|bistro menus?|seasonal menus?|traditional maltese dishes|ftira)\b/i],
  // Bare "retail", "boutique", "beauty", "coaching", "training", "property"
  // and "experiences" are too ambiguous to suggest a sector on their own.
  ["fashion-retail", /\b(?:fine jewellery|engagement rings|wedding bands|diamonds|gemstones|fashion|clothing|apparel|garments?|footwear|streetwear|womenswear|menswear|kidswear|(?:fashion|clothing) boutique|satchels?|handbags?|leather (?:bags?|goods)|tote bags?|crossbody(?: bags?)?|clutch(?:es| bags?)?|dresses|resort wear|ready[- ]to[- ]wear|handmade (?:craft|glassware|pottery|ceramics|jewellery|jewelry)|hand-blown glass|blown glass|glassware|pottery|ceramics|artisan (?:craft|retail|goods)|craft (?:producer|retailer|shop|store)|retail\s*\/\s*craft)\b/i],
  ["clinics", /\b(?:hospitals?|private hospital|clinics?|dental|dentists?|medical cent(?:er|re)|health cent(?:er|re)|healthcare|physiotherap\w*|dermatolog\w*|orthodont\w*|chiropract\w*|podiatr\w*|opticians?|veterinary|general practice|general practitioners?|family doctors?|doctors?|gp)\b/i],
  ["real-estate", /\b(?:real estate|estate agents?|estate agency|realtors?|letting agents?|property (?:sales|lettings?|rentals?|management|agency|agents?)|(?:houses?|apartments?) for (?:sale|rent))\b/i],
  ["salons-spas", /\b(?:salons?|spas?|barbershops?|barbers?|beauty (?:salon|treatments?|therapy|studio|clinic)|hair (?:salon|styling|colour|color)|blow[-\s]?dry|facials?|manicures?|pedicures?|waxing|aesthetic (?:clinic|treatments?)|nail (?:salon|bar|treatments?)|massage (?:therapy|studio|spa)|day spa)\b/i],
  ["hotels-experiences", /\b(?:boutique hotels?|hotels?|resorts?(?!\s+wear)|guest ?houses?|accommodation|suites?|guest ?rooms?|check[- ]?in|tour operators?|guided tours?|catamaran|boat (?:tour|trip|cruise)|visitor (?:attractions?|experiences?)|holiday (?:rentals?|apartments?)|bed and breakfast)\b/i],
  ["fitness-coaching", /\b(?:gyms?|fitness|pilates|yoga|personal trainers?|personal training|strength (?:training|coaching)|yoga (?:studio|classes|instructor)|pilates|crossfit|bootcamps?|(?:nutrition|health) coaching)\b/i],
  ["home-services", /\b(?:plumbers?|plumbing|electricians?|electrical services?|handyman|home (?:services?|renovations?|repairs?|cleaning)|cleaning services?|house cleaning|(?:residential|commercial|deep|move[- ]?(?:in|out)|airbnb|regular) cleaning|professional cleaning|hvac|air conditioning (?:installation|repair|services?)|pest control|locksmiths?|painters? and decorators?|gardening services?|landscaping)\b/i],
  ["education", /\b(?:education|educational|schools?|colleges?|universit(?:y|ies)|tutoring|tutors?|language school|online learning|e-?learning|training (?:institute|centre|center|academy)|vocational training|academ(?:y|ies)|kindergarten|nursery school|(?:exam|test) preparation)\b/i],
  ["banking-finance", /\b(?:banks?|banking|financial services|insurance|mortgages?|loans?|fintech|wealth management|savings accounts?|current accounts?|payments?)\b/i],
  ["construction-property", /\b(?:construction|property development|property developers?|building contractors?|civil engineering|property group|(?:property|housing|construction) developments?|building contractors?)\b/i],
  ["logistics-freight", /\b(?:logistics|freight|shipping|warehousing|courier|haulage|supply chain|trailers?|transport(?:ation)? (?:services|company|group)?)\b/i],
  // Strong firm labels / service phrases only: generic "consulting" or a
  // passing "tax" mention never suggests professional services alone.
  ["energy-utilities", /\b(?:electricity|energy (?:supply|provider|company)|utilities|water (?:supply|services corporation)|gas supply|power (?:station|grid|supply)|solar (?:energy|panels?)|renewable energy)\b/i],
  ["media-publishing", /\b(?:newspaper|news (?:site|portal|media|publisher)|publishing|publisher|magazine|broadcast(?:ing)?|radio station|tv station|journalism)\b/i],
  ["sports", /\b(?:football (?:club|association)|soccer|sports? (?:club|association|federation)|athletics|olympic|stadium)\b/i],
  ["telecom", /\b(?:telecom(?:munications)?|mobile (?:network|operator)|broadband|fibre broadband|internet (?:provider|service provider)|5g network)\b/i],
  ["ngo-charity", /\b(?:ngo|charit(?:y|ies)|non-?profit|charitable foundation|volunteering|fundraising|community organisation)\b/i],
  ["arts-culture", /\b(?:museum|art gallery|theat(?:re|er) (?:company|productions?|performances?)|heritage site|cultural (?:organisation|organization|centre|center)|performing arts|exhibition)\b/i],
  ["professional-services", /\b(?:professional services|audit,? tax|tax and advisory|audit and advisory|accounting firm|audit firm|law firm|legal services|chartered accountants?|audit services|tax services|advisory services|accounting services)\b/i],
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
  ["capital-markets", "banking-finance"],
  ["development-bank", "banking-finance"],
  ["financial-regulation", "banking-finance"],
  ["public-transport", "logistics-freight"],
  ["public-safety", "ngo-charity"],
  ["planning-authority", "construction-property"],
  ["central-bank", "banking-finance"],
  ["hospice-care", "clinics"],
  ["hospice-care", "ngo-charity"],
  ["taxi-cab", "logistics-freight"],
  ["science-research", "education"],
  ["government-public-service", "ngo-charity"],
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
  // Food signals outweigh generic craft/handmade wording: a craft bakery
  // & bistro whose category was scraped as "Handmade craft producer and
  // retailer" is hospitality, not fashion/craft retail (Manouche).
  // Concrete craft/fashion products (glassware, pottery, satchels…)
  // keep the ambiguity for the owner to resolve.
  if (matchedIds.has("hospitality") && matchedIds.has("fashion-retail")) {
    const signalText = signals.map((field) => field.value).join(" ");
    const concreteCraftOrFashion = /\b(?:glassware|hand-blown glass|blown glass|glassblowing|pottery|ceramics|satchels?|handbags?|leather (?:bags?|goods)|tote bags?|crossbody|clutch|dresses|womenswear|menswear|kidswear|resort wear|ready[- ]to[- ]wear|fashion|clothing|apparel|garments?|footwear|streetwear)\b/i.test(signalText);
    if (!concreteCraftOrFashion) absorbed.add("fashion-retail");
  }
  // Salon service cluster absorbs leakage sectors: fashion wording
  // (dresses/collections), the word clinic in "aesthetic clinic", or
  // dining pillars on a hair/beauty salon do not create a conflict
  // (Elena Salon sector was unknown). Concrete fashion products, real
  // medical signals or a real food venue keep the ambiguity.
  if (matchedIds.has("salons-spas")) {
    const signalText = signals.map((field) => field.value).join(" ");
    // Concrete services, not the bare "aesthetic clinic" label: an
    // aesthetic clinic + day spa with no service evidence is a genuine
    // clinics/salons overlap for the owner to decide.
    const salonServices = /\b(?:blow[-\s]?dry|facials?|manicures?|pedicures?|waxing|hair (?:salon|styling|colour|color)|beauty (?:salon|treatments?))\b/i.test(signalText);
    if (salonServices && matchedIds.has("fashion-retail")
      && !/\b(?:womenswear|menswear|resort wear|ready[- ]to[- ]wear|satchels?|handbags?|leather (?:bags?|goods)|glassware|pottery|ceramics)\b/i.test(signalText)) {
      absorbed.add("fashion-retail");
    }
    if (salonServices && matchedIds.has("clinics")
      && !/\b(?:hospitals?|dental|dentists?|doctors?|patients?|physiotherap\w*|medical cent(?:er|re))\b/i.test(signalText)) {
      absorbed.add("clinics");
    }
    if (salonServices && matchedIds.has("hospitality")
      && !/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine|ftira|afternoon tea|sunday roast)\b/i.test(signalText)) {
      absorbed.add("hospitality");
    }
  }
  // Fitness service cluster absorbs leakage sectors (retail material
  // copy, clinic/hospitality words) on a training studio; concrete
  // fashion products in category/products or a real food venue keep
  // the ambiguity for the owner (Move Better Studio).
  if (matchedIds.has("fitness-coaching")) {
    const signalText = signals.map((field) => field.value).join(" ");
    const fitnessServices = /\b(?:personal training|pilates|boxing|nutrition coaching|strength (?:training|coaching))\b/i.test(signalText);
    const coreText = signals.filter((f) => ["identity.category", "identity.products-services", "identity.sector"].includes(f.fieldKey))
      .map((f) => f.value).join(" ");
    if (fitnessServices && matchedIds.has("fashion-retail")
      && !/\b(?:womenswear|menswear|resort wear|dresses|satchels?|handbags?|clothing|fashion)\b/i.test(coreText)) {
      absorbed.add("fashion-retail");
    }
    if (fitnessServices && matchedIds.has("clinics")
      && !/\b(?:hospitals?|dental|dentists?|patients?|medical cent(?:er|re))\b/i.test(signalText)) {
      absorbed.add("clinics");
    }
    if (fitnessServices && matchedIds.has("hospitality")
      && !/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine|ftira)\b/i.test(coreText)) {
      absorbed.add("hospitality");
    }
  }
  // Education absorbs student-accommodation leakage: host families,
  // residence and hotel options for students do not make a language
  // school a hotel (ESE Malta). An explicit hotel core keeps ambiguity.
  if (matchedIds.has("education")) {
    const signalText = signals.map((field) => field.value).join(" ");
    const coreText = signals.filter((f) => ["identity.category", "identity.products-services", "identity.sector"].includes(f.fieldKey))
      .map((f) => f.value).join(" ");
    const schoolEvidence = /\b(?:language school|school of (?:english|languages?)|english school|schools?|colleges?|universit(?:y|ies))\b/i.test(signalText)
      && /\b(?:courses?|lessons?|students?|learners?|teachers?)\b/i.test(signalText);
    if (schoolEvidence) {
      if (matchedIds.has("hotels-experiences") && !/\b(?:boutique hotels?|guest ?houses?)\b/i.test(coreText)) absorbed.add("hotels-experiences");
      if (matchedIds.has("hospitality") && !/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine|ftira)\b/i.test(coreText)) absorbed.add("hospitality");
      if (matchedIds.has("real-estate") && !/\b(?:estate agency|estate agents?|real estate)\b/i.test(coreText)) absorbed.add("real-estate");
    }
  }
  // Hotel evidence absorbs fashion/hospitality leakage: "boutique",
  // collections/styling pillars or stray brunch on a boutique hotel
  // with suites/stay evidence do not create a conflict (Casa Ellul).
  // Concrete fashion products in core fields keep ambiguity.
  if (matchedIds.has("hotels-experiences")) {
    const signalText = signals.map((field) => field.value).join(" ");
    const hotelEvidence = /\b(?:boutique hotels?|hotels?|resorts?|guest ?houses?)\b/i.test(signalText)
      && /\b(?:suites?|guest ?rooms?|rooms?|check[- ]?in|guests?|stay|accommodation|spa|pool|breakfast|resorts?)\b/i.test(signalText);
    const coreText = signals.filter((f) => ["identity.category", "identity.products-services", "identity.sector"].includes(f.fieldKey))
      .map((f) => f.value).join(" ");
    if (hotelEvidence && matchedIds.has("fashion-retail")
      && !/\b(?:womenswear|menswear|resort wear|dresses|satchels?|handbags?|clothing)\b/i.test(coreText)) {
      absorbed.add("fashion-retail");
    }
    if (hotelEvidence && matchedIds.has("salons-spas")
      && !/\b(?:hair salon|beauty salon|barbershop|hair styling|manicures?|pedicures?)\b/i.test(signalText)) {
      absorbed.add("salons-spas");
    }
    if (hotelEvidence && matchedIds.has("hospitality")
      && !/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine|ftira)\b/i.test(coreText)) {
      absorbed.add("hospitality");
    }
  }
  // Estate-agency evidence absorbs hotel/fashion leakage from property
  // listings (hotel properties for sale); a boutique-hotel core keeps it.
  if (matchedIds.has("real-estate")) {
    const signalText = signals.map((field) => field.value).join(" ");
    const coreText = signals.filter((f) => ["identity.category", "identity.products-services", "identity.sector"].includes(f.fieldKey))
      .map((f) => f.value).join(" ");
    if (/\b(?:estate agency|estate agents?|real estate)\b/i.test(signalText)
      && /\b(?:properties for sale|property sales|lettings?|residential sales)\b/i.test(signalText)) {
      if (matchedIds.has("hotels-experiences") && !/\b(?:boutique hotels?|guest ?houses?)\b/i.test(coreText)) absorbed.add("hotels-experiences");
      if (matchedIds.has("fashion-retail") && !/\b(?:womenswear|menswear|dresses|clothing|fashion)\b/i.test(coreText)) absorbed.add("fashion-retail");
      if (matchedIds.has("hospitality") && !/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine)\b/i.test(coreText)) absorbed.add("hospitality");
    }
  }
  // Cleaning cluster absorbs property-adjacent leakage: landlords,
  // tenants, Airbnb hosts and "property management" in a cleaning
  // company's fields do not make it real estate or a hotel (Tidy
  // Malta). An explicit agency/hotel core keeps the ambiguity.
  if (matchedIds.has("home-services")) {
    const signalText = signals.map((field) => field.value).join(" ");
    const coreText = signals.filter((f) => ["identity.category", "identity.products-services", "identity.sector"].includes(f.fieldKey))
      .map((f) => f.value).join(" ");
    const cleaningCluster = /\b(?:residential|commercial|deep|move[- ]?(?:in|out)|airbnb|regular|house|home) cleaning\b/i.test(signalText)
      || /\bcleaning (?:company|services?)\b/i.test(signalText);
    if (cleaningCluster) {
      if (matchedIds.has("real-estate") && !/\b(?:estate agency|estate agents?|real estate)\b/i.test(coreText)) absorbed.add("real-estate");
      if (matchedIds.has("hotels-experiences") && !/\b(?:boutique hotels?|hotels?|guest ?houses?)\b/i.test(coreText)) absorbed.add("hotels-experiences");
      if (matchedIds.has("hospitality") && !/\b(?:restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine)\b/i.test(coreText)) absorbed.add("hospitality");
    }
  }
  // Professional-services cluster absorbs leakage sectors: mobility,
  // hospitality, fashion or property wording in generated fields does
  // not make an audit/tax/advisory firm a retailer or agency (Grant
  // Thornton Malta). A concrete other-sector core keeps the ambiguity.
  if (matchedIds.has("professional-services")) {
    const coreText = signals.filter((f) => ["identity.category", "identity.products-services", "identity.sector", "identity.subsector"].includes(f.fieldKey))
      .map((f) => f.value).join(" ");
    if (hasProfessionalServicesEvidence(coreText)) {
      const coreEvidence: ReadonlyArray<readonly [CanonicalSectorPackId, RegExp]> = [
        ["hospitality", /\b(?:winery|estate wines|vineyard|restaurants?|caf[eé]s?|baker(?:y|ies)|bistros?|cuisine|ftira)\b/i],
        ["fashion-retail", /\b(?:womenswear|menswear|resort wear|dresses|satchels?|handbags?|clothing|fashion|glassware|pottery|ceramics)\b/i],
        ["hotels-experiences", /\b(?:boutique hotels?|guest ?houses?|hotels?)\b/i],
        ["real-estate", /\b(?:estate agency|estate agents?|real estate)\b/i],
        ["clinics", /\b(?:hospitals?|dental|dentists?|patients?|medical cent(?:er|re)|clinics?)\b/i],
        ["salons-spas", /\b(?:hair salon|beauty salon|barbershop|day spa|aesthetic clinic)\b/i],
        ["fitness-coaching", /\b(?:personal training|pilates|gyms?|fitness studio)\b/i],
        ["home-services", /\b(?:residential|commercial|deep|regular) cleaning\b|\bcleaning (?:company|services?)\b/i],
        ["education", /\b(?:language school|english school|schools?|colleges?|universit(?:y|ies))\b/i],
        ["motorcycles", /\b(?:motorcycles?|motorbikes?|ktm)\b/i],
        ["ai-technology", /\b(?:saas|developer (?:technology|tools?)|software (?:engineering|architecture))\b/i],
      ];
      for (const [packId, pattern] of coreEvidence) {
        if (matchedIds.has(packId) && !pattern.test(coreText)) absorbed.add(packId);
      }
    }
  }
  const matches = rawMatches.filter((match) => !absorbed.has(match.id));
  const candidatePackIds = [...new Set(matches.map((match) => match.id))].sort();
  const evidenceFieldKeys = [...new Set(matches.map((match) => match.field.fieldKey))].sort();
  const sourceIds = [...new Set(matches.flatMap((match) => match.field.sourceIds))].sort();
  const base = { candidatePackIds, evidenceFieldKeys, sourceIds };
  const stored = active.find((field) => field.fieldKey === BRAND_SECTOR_FIELD_KEY && field.section === "identity");
  const selected = stored && isCanonicalSectorPackId(stored.value) ? stored.value : undefined;

  const consistency = checkSectorCategoryConsistency(
    Object.fromEntries(active.map((field) => [field.fieldKey, field.value])),
  );
  if (!consistency.consistent && stored?.state !== "confirmed") {
    return { ...base, status: "conflicting", reason: consistency.reason ?? "Brand sector conflicts with Category or Audience. Correct those fields and confirm the sector." };
  }
  if (selected && stored) {
    if (stored.state === "confirmed") {
      // The explicit sector decision is authoritative and resolves any
      // competing signals. Other fields are routinely bulk-confirmed from
      // scraped suggestions (Diar il-Bniet: handmade/fashion wording on a
      // restaurant), so letting them override the sector re-created the
      // deadlock PR #296 tried to fix: sector showed owner-confirmed yet
      // Find ideas stayed disabled with no action that could clear it.
      return { ...base, status: "ready", sectorPackId: selected, reason: "Owner-confirmed Brand sector." };
    }
    // Classification may be evidence-backed for planning, but Hunter
    // still requires the owner tap (see standard-extract gate in
    // brand-brain-activation): inferred sector never unlocks Hunter.
    if (candidatePackIds.length === 1 && candidatePackIds[0] === selected && stored.sourceIds.some((id) => sourceIds.includes(id))) {
      return { ...base, status: "ready", sectorPackId: selected, reason: "Brand sector is backed by current Brand evidence. Confirm it before running Hunter." };
    }
  }
  if (candidatePackIds.length === 1) {
    return {
      ...base,
      status: "needs-confirmation",
      reason: "Confirm the suggested Brand sector before running Hunter.",
    };
  }
  // Deterministic classification is missing (no candidate) or conflicting
  // (more than one): embedding routing may add a suggestion for the owner
  // to confirm, never a decision. Status stays missing/needs-confirmation
  // and sourceIds stays empty for a purely embedding-derived candidate so
  // bootstrap persistence (single candidate + sources -> inferred sector
  // -> ready) can never auto-confirm it.
  const embedding = suggestSectorPackFromText(signals.map((field) => field.value).join(" "));
  if (embedding.sectorPackId) {
    const suggested = embedding.sectorPackId;
    const candidates = candidatePackIds.includes(suggested)
      ? candidatePackIds
      : [...candidatePackIds, suggested];
    return {
      candidatePackIds: candidates,
      evidenceFieldKeys: candidatePackIds.length
        ? evidenceFieldKeys
        : [...new Set(signals.map((field) => field.fieldKey))].sort(),
      sourceIds: candidatePackIds.length ? sourceIds : [],
      status: candidatePackIds.length ? "needs-confirmation" : "missing",
      reason: candidatePackIds.length
        ? `More than one sector fits the suggested Brand details. Embedding suggestion: ${suggested}. Confirm the primary sector before running Hunter.`
        : `Embedding suggestion: ${suggested}. Confirm the suggested Brand sector before running Hunter. Use General only when no specialist sector applies.`,
    };
  }
  return {
    ...base,
    status: candidatePackIds.length ? "needs-confirmation" : "missing",
    reason: candidatePackIds.length > 1
      ? "More than one sector fits the suggested Brand details. Confirm the primary sector before running Hunter."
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
