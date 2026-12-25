/**
 * Clean-up layer between raw extraction and Brand Brain fields.
 *
 * Raw snippets are evidence, never field values. This module:
 * - rejects noise (structured-data leaks, social URLs, delivery/checkout
 *   boilerplate, AST/JSON keys, navigation labels);
 * - rewrites a clean value from the evidence sentence and keeps the
 *   sentence separately as the field's evidence quote;
 * - normalises the brand name (page titles are not brand names, and
 *   near-miss spellings of the brand's own words are corrected);
 * - dedupes topic lists across near-duplicates;
 * - marks audience / voice / objective as medium-confidence inference;
 * - drops anything it cannot clean — unknown stays unknown.
 */
import type { BrandBrainProposal } from "./brand-brain-bootstrap";
import {
  hasCanonicalSplitJunk, hasConjunctionFragmentEdge,
} from "./terminology-packs";
import { isPlaceholderBrandValue } from "./brand-placeholder";
import { canonicalFieldForKey, validateCanonicalValue } from "./evidence-ladder";
import {
  deglueBrandName, hasGarbleToken, isCommonVocabularyWord, isGarbleClaimPhrase,
  isNavMenuGarble, isTruncatedFinalToken, repairGarbleText,
} from "./extraction-quality-gate";
export {
  hasGarbleToken, isGarbleClaimPhrase, isTruncatedFinalToken, repairGarbleText,
} from "./extraction-quality-gate";

export const MEDIUM_INFERRED_FIELDS = new Set([
  "audience.primary", "audience.pains", "audience.motivations", "audience.sophistication",
  "voice.tone", "voice.vocabulary", "goals.objectives",
]);

const SOCIAL_URL = /https?:\/\/(?:www\.)?(?:facebook|instagram|tiktok|youtube|pinterest|x|twitter|linkedin)\.com\/[^\s)"']*/gi;
const ANY_URL = /https?:\/\/[^\s)"']+/gi;
const NOISE_PATTERNS: RegExp[] = [
  /\bListItem\b/i,
  /\b(?:BreadcrumbList|ItemList|WebPage|Organization|LocalBusiness|Product|Offer|AggregateRating)\s*:/,
  /"@type"\s*:/,
  /\b(?:type|root|children|props|className)\s*[:;]/i,
  /^(?:type|root|children|props|paragraph|heading|text|span|div)(?:\s*;\s*(?:type|root|children|props|paragraph|heading|text|span|div))+$/i,
  /\b(?:leave in a safe place|safe place|delivery instructions|track (?:your )?order|returns? (?:&|and) exchanges?|shipping (?:&|and) returns?|free (?:uk )?delivery|checkout|add to (?:cart|bag|basket)|buy now|shop now|read more|learn more|sign up|subscribe|cookie|privacy policy|terms (?:&|and) conditions|please (?:carefully )?return|return your|dust bag|refund|exchange (?:your|within)|warranty claim)\b/i,
  /\bSocial:\s*https?:/i,
  /\b(?:log ?in|sign ?in|book (?:an )?appointment|find a doctor|patient portal|doctors?'? login)\b/i,
  /[\w.+-]+@[\w-]+\.[\w.]+/,
  /\b(?:unfortunately|highly disappointed|very disappointed|worst|terrible service|best of tiktok)\b/i,
  /\b(?:join (?:our|the) team|join us|careers?|vacanc(?:y|ies)|we(?:'re| are) hiring|work with us|cookie consent|accept (?:all )?cookies|consent preferences|see all (?:properties|products|listings)|skip to (?:main )?content)\b/i,
  // SEO / review-widget titles are not brand facts (Spicee Test9 terminology).
  /\breviews?,\s*ratings?\b/i,
  /\bcentred on (?:email|phone|contact|login|the website)\b/i,
  // Scraper count badges ("Reviews (0)", "Starters (0)") are UI chrome.
  /\(\s*0\s*\)/,
  // Truncated / negated fragments, e.g. a Dutch menu note cut at "NIET".
  /^\s*(?:niet|geen)\b/i,
  /\bNIET\s*$/,
  /(?:…|\.\.\.)\s*$/,
];

/** A list item / offer label that is scraper chrome or a truncated fragment. */
export function isScraperJunkItem(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return true;
  if (/\(\s*0\s*\)/.test(text)) return true;
  if (/^(?:niet|geen)\b/i.test(text) || /\bNIET\s*$/.test(text)) return true;
  // Leading conjunction = nav-list fragment ("& Experience", Phoenicia).
  if (/^(?:&|and\b|or\b)/i.test(text)) return true;
  // Conjunction fragment edge (fix-loop11 A): trailing /
  // doubled conjunctions are truncated fragments too.
  if (hasConjunctionFragmentEdge(text)) return true;
  // Split-junk parity (fix-loop12 A): pack service beside a
  // lone nonsense token, any separator, is a junk item.
  if (hasCanonicalSplitJunk(text, isCommonVocabularyWord))
    return true;
  if (/(?:…|\.\.\.)\s*$/.test(text)) return true;
  // Dangling conjunction/preposition = sentence cut mid-phrase.
  if (/\b(?:and|or|the|of|to|with|for|en|met|van|voor|een|het|de|aan|bij)\s*$/i.test(text)
    && text.split(" ").length >= 2) return true;
  // A lone cut-off label ("NIET", "GEEN") is not a name.
  if (/^(?:NIET|GEEN|MENU|HOME|SEARCH)$/.test(text)) return true;
  return false;
}

/**
 * Navigation / action / information labels scraped from a site menu.
 * They are page chrome, never products, offers or categories
 * (Manouche: "Order Online, Reservations, Allergen Information,
 * Finger Food Brochure N/A" became the offers field).
 */
const NAV_ACTION_ITEM = /^(?:order online|order now|reservations?|book(?: a table| a treatment| an appointment| a session| a class| now| online)?|allergen information|allergens?|find us|locations?|our locations?|opening hours|brochures?|menus?|a la carte|à la carte|our team|the team|concept|our process|our story|about(?: us)?|contact(?: us)?|culture|n\/a|not available|coming soon|view (?:menu|all)|see (?:menu|all)|download(?: menu| brochure)?|private (?:dining|events) enquir(?:y|ies)|home|all services|services|our services|all products|products|classes|timetable|schedule|brands?|pricing|prices?|rates?|cart(?:\s*\(?\d+\)?)?|basket(?:\s*\(?\d+\)?)?|bag(?:\s*\(?\d+\)?)?|checkout|wishlist|account|my account|log ?in|sign ?in|sign up|search|patient education|education|winter school(?: programme| program)?|school (?:programme|program)|new to .+|get started|learn more|read more|shop(?: all| now)?|sale|offers?|promotions?|faq|faqs|gallery|what's on|become a patron|be part of us!?|accessibility(?: & facilities)?|annual reports?|departments? directory|leaflets? and brochures?|meet the team|subsidiaries|group of companies|corporate|board of directors|leadership team|business|wholesale|pay bill|top up|open search dialog|certifications?|travel info|my booking|en)$/i;

export function isNavActionItem(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim().replace(/[.:]+$/, "");
  if (!text) return true;
  if (NAV_ACTION_ITEM.test(text)) return true;
  // "<Brand> home" logo/nav label (Move Better Studio home).
  if (/\bhome$/i.test(text) && !/\bhomeware\b/i.test(text)) return true;
  // A brochure / N/A suffix marks a download label, not a sellable offer.
  if (/\bbrochure\b/i.test(text) || /\bn\/a\b/i.test(text)) return true;
  // Property-site chrome: favourites counter, contact/search/guide/
  // programme menu labels and office labels are navigation, never an
  // offer (Perry Estate Agents offer was its whole menu).
  if (/^(?:e-?mail us|favourites?\s*\d*|favorites?\s*\d*|search properties.*|buying process|buyer expenses|overseas buyers? guide.*|.*\b(?:residence|retirement) (?:programme|program)\b.*|retirement in \w+.*|.*\|\s*(?:head office|branch|office))$/i.test(text)) return true;
  return false;
}

/**
 * A comma list that is mostly site navigation (Onsen: "Brands, Book a
 * Treatment, Gift Vouchers, … Cart 0"; FreeMyMe: "Pricing, New to
 * Freemyme, online booking, gear, packs…") is not an offer list with a
 * few junk items to trim — the whole list is chrome. Offer stays
 * unknown + owner question; the non-nav tail ("gear, packs") must not
 * survive as a sellable offer either.
 */
export function isNavLabelList(value: string): boolean {
  const items = value.replace(/\([^)]*\)\s*$/, "").split(/[,;]/)
    .map((item) => item.trim().replace(/^(?:…|\.\.\.)\s*/, "").replace(/\s*(?:…|\.\.\.)$/, ""))
    .filter(Boolean);
  if (items.length < 3) return items.length > 0 && items.every((item) => isNavActionItem(item));
  const nav = items.filter((item) => isNavActionItem(item) || /^(?:online booking|booking|appointments?|gift (?:vouchers?|cards?|certificates?)|vouchers?)$/i.test(item)).length;
  return (nav >= 2 && nav / items.length >= 0.3) || (items.length >= 6 && nav >= 3);
}

/** Menu / page headings are not signature phrases ("A LA CARTE"). */
const MENU_NAV_HEADING = /^(?:a la carte|à la carte|signature items?|our process|our story|our team|the team|concept|find us|locations?|opening hours|order online|reservations?|allergen information|indulgent menu|traditional recipes|best quality ingredients)$/i;

export function isMenuNavHeading(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim().replace(/[.!:]+$/, "");
  if (MENU_NAV_HEADING.test(text) || isNavActionItem(text)) return true;
  // Short all-caps phrases are headings, not voice ("SIGNATURE ITEMS").
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 4 && letters === letters.toUpperCase() && text.split(" ").length <= 4) return true;
  return false;
}


/**
 * Keyword nouns scraped from prose / schema are not offers. A bare
 * occupation ("baker"), a venue type ("bakery", "bistro") or a section
 * label ("entertainment", "culture") is never a product; "pastries"
 * counts only with menu/dish evidence in prose — a bare structured
 * "Products: Pastries" keyword list is the scrape that produced the
 * Ta' Nenu "baker, entertainment, pastries" offers, not menu evidence.
 * "Entertainment" survives only for an evidenced editorial brand.
 */
const JUNK_OFFER_ITEM = /^(?:baker|bakers|bakery|bakeries|bistro|bistros|culture|lifestyle)$/i;

/** Duration / price-prefix fragments from a price-list scrape
 *  ("MINUTES", "45 minutes", "from", "from from") are column chrome,
 *  never a named offer or service (Elena Salon). */
const DURATION_OR_FROM_ITEM = /^(?:\d+\s*)?(?:minutes?|mins?|hours?|hrs?|seconds?|secs?|duration)$|^(?:from\s*)+$|^\d+\s*(?:minutes?|mins?|hours?|hrs?)\s+from$|^\d+$/i;

export function isJunkOfferItem(value: string, evidenceText = ""): boolean {
  const text = value.replace(/\s+/g, " ").trim().replace(/[.:]+$/, "");
  if (JUNK_OFFER_ITEM.test(text) || DURATION_OR_FROM_ITEM.test(text)) return true;
  if (/^(?:&|and\b|or\b)/i.test(text)) return true;
  // Conjunction fragment edge (fix-loop11 A): trailing /
  // doubled conjunctions are truncated fragments too.
  if (hasConjunctionFragmentEdge(text)) return true;
  // Split-junk parity (fix-loop12 A): pack service beside a
  // lone nonsense token, any separator, is a junk item.
  if (hasCanonicalSplitJunk(text, isCommonVocabularyWord))
    return true;
  // Filter-widget artifacts ("No", "Yes", "1-4 Dive Specialties",
  // "2-5 days" facet ranges) are UI chrome, never offers/products.
  if (/^(?:no|yes|all|any|none)$/i.test(text)) return true;
  if (/^\d+\s*[-–—]\s*\d+\b/.test(text)) return true;
  if (/^(?:filter|filters|sort by|show all|view all|load more)$/i.test(text)) return true;
  const prose = evidenceText.replace(/\b(?:products|categories|location|language|offer):[^.]*\.?/gi, " ");
  if (/^entertainment$/i.test(text)) {
    const editorial = /\b(?:news|journalism|editorial|publication|publisher|magazine|media outlet)\b/i.test(prose);
    const food = /\b(?:restaurants?|dining|menus?|cuisine|diners?|ftira|rabbit)\b/i.test(prose);
    return !(editorial && !food);
  }
  if (/^sports?$/.test(text.toLowerCase())) {
    // Editorial sport section is a real offering; a bare "sport" tail on
    // a fitness/service list is a truncated fragment (Move Better).
    return !/\b(?:news|journalism|editorial|publication|publisher|magazine|media outlet)\b/i.test(prose);
  }
  if (/^(?:brunch|sushi)$/i.test(text)) {
    // A stray brunch/sushi keyword is not a hotel/restaurant offer:
    // keep only with menu/served prose evidence (Casa Ellul).
    return !new RegExp(`\\b${text}\\b[^.]{0,60}\\b(?:menu|served|serves|daily|weekends?)\\b|\\b(?:menu|served|serves)\\b[^.]{0,60}\\b${text}\\b`,'i').test(prose);
  }
  if (/^pastries$|^pastry$/i.test(text)) {
    return !/\bpastries\b[^.]{0,60}\b(?:menu|served|baked|fresh|daily)\b|\b(?:menu|served|baked|fresh|daily)\b[^.]{0,60}\bpastries\b/i.test(prose);
  }
  return false;
}

/** Restaurant evidence strong enough to outrank a baker/bakery label. */
export function hasRestaurantEvidence(text: string): boolean {
  return /\brestaurants?\b/i.test(text)
    && /\b(?:menus?|dining|reservations?|dishes|cuisine|tables?|guests?|diners?|ftira|rabbit|traditional|wood[- ]fired pizza|vegan|take[- ]?away|wine list)\b/i.test(text)
    || /\b(?:ftira|rabbit|traditional\s+(?:maltese\s+)?(?:dishes|cuisine))\b/i.test(text)
      && /\b(?:menus?|dining|reservations?|book a table)\b/i.test(text);
}

/**
 * Category from restaurant evidence: "Traditional Maltese restaurant"
 * only when traditional + Maltese + restaurant are all evidenced,
 * otherwise plain "Restaurant". Undefined without restaurant evidence,
 * so a craft bakery & bistro (Manouche) keeps its own label.
 */
export function restaurantCategoryFromEvidence(text: string): string | undefined {
  if (!hasRestaurantEvidence(text)) return undefined;
  if (/\btraditional\b/i.test(text) && /\bmaltese\b/i.test(text) && /\brestaurants?\b/i.test(text)) {
    return "Traditional Maltese restaurant";
  }
  return "Restaurant";
}

/**
 * Salon / spa / aesthetic-clinic evidence: an explicit salon/spa/barber
 * label, or a cluster of salon services (hair/blowdry/facials/manicure/
 * waxing/aesthetic…). A single stray "beauty" or "hair" word, a fashion
 * boutique and a medical/dental clinic are not salons (Elena Salon was
 * read as fashion retail with sector unknown).
 */
const SALON_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["hair styling", /\bhair\s+(?:styling|salon|colour|color|cut|care|treatments?)\b|\bhairdress\w*\b/i],
  ["blow-dry", /\bblow[-\s]?dry\b/i],
  ["facials", /\bfacials?\b/i],
  ["manicure", /\bmanicures?\b/i],
  ["pedicure", /\bpedicures?\b/i],
  ["waxing", /\bwaxing\b/i],
  ["aesthetic treatments", /\baesthetics?\b/i],
  ["beauty treatments", /\bbeauty\s+(?:salon|treatments?|therapy|studio)\b/i],
  ["nail treatments", /\bnail\s+(?:salon|bar|treatments?|care|extensions?)\b/i],
  ["brows and lashes", /\b(?:brows?|lashes|lash\s+(?:lift|extensions?))\b/i],
  ["massage", /\bmassage\b/i],
  ["spray tan", /\bspray tan(?:ning)?\b/i],
  ["hot stone massage", /\bhot stone(?: massage| therapy)?\b/i],
  ["hair extensions", /\bhair extensions?\b/i],
];

export function salonServicesFromEvidence(text: string): string[] {
  return SALON_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

export function hasSalonEvidence(text: string): boolean {
  const services = salonServicesFromEvidence(text);
  if (/\b(?:hair\s+(?:&|and)\s+beauty\s+salon|hair\s+salon|beauty\s+salon|nail\s+salon|barbershop|day\s+spa|aesthetic\s+clinic|beauty\s+clinic)\b/i.test(text)) return true;
  if (/\bsalons?\b/i.test(text) && services.length >= 1) return true;
  if (/\bspas?\b/i.test(text) && services.length >= 1) return true;
  // Service cluster without the word salon (aesthetic clinic menus).
  // Strong medical signals keep a clinic a clinic.
  const medical = /\b(?:hospitals?|dental|dentists?|doctors?|patients?|medical\s+cent(?:er|re)|physiotherap\w*)\b/i.test(text);
  return services.length >= 2 && !medical;
}

/** Category from salon evidence, e.g. "Hair & beauty salon". */
export function salonCategoryFromEvidence(text: string): string | undefined {
  if (!hasSalonEvidence(text)) return undefined;
  const hair = /\bhair\b|\bblow[-\s]?dry\b|\bhairdress\w*\b/i.test(text);
  const beauty = /\bfacials?\b|\bmanicures?\b|\bpedicures?\b|\bwaxing\b|\baesthetics?\b|\bbeauty\b|\bnail\s+(?:salon|bar|treatments?)\b|\b(?:brows?|lashes)\b/i.test(text);
  if (hair && beauty) return "Hair & beauty salon";
  if (hair) return /\bbarbershop\b/i.test(text) ? "Barbershop" : "Hair salon";
  if (/\baesthetic\s+clinic\b/i.test(text)) return "Aesthetic clinic";
  if (beauty) return "Beauty salon";
  if (/\bspas?\b/i.test(text)) return "Spa";
  return "Salon";
}

export const SALON_SECTOR_LABEL = "Salons / Spas / Beauty";
export const SALON_PILLARS = "Hair and beauty services, treatment results, behind the scenes";
export const SALON_TOPICS = "Hair and beauty service guidance, treatment results and aftercare, behind the scenes at the salon, appointment guidance";

/**
 * Fitness / coaching evidence: personal training, gym, Pilates, boxing,
 * nutrition coaching cluster. A boutique, salon or restaurant mentioning
 * "sport"/"training" in passing is not fitness (Move Better Studio was
 * read as unknown kind, so retail templates filled audience/objective).
 */
const FITNESS_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["personal training", /\bpersonal\s+train(?:ing|ers?)\b/i],
  ["partner and small group training", /\b(?:partner|small\s+group|semi[- ]private)\s+train(?:ing)?\b/i],
  ["Pilates", /\bpilates\b/i],
  ["boxing", /\bboxing\b/i],
  ["nutrition coaching", /\bnutrition\s+coach(?:ing)?\b/i],
  ["strength training", /\bstrength\s+(?:training|coaching)\b/i],
  ["yoga", /\byoga\s+(?:studio|classes|instructor|sessions?)\b/i],
  ["group classes", /\b(?:fitness|training|exercise)\s+classes\b/i],
  ["gym membership", /\bgym\s+(?:membership|members?)\b/i],
  ["reformer Pilates", /\breformer (?:pilates|classes)\b/i],
  ["HIIT", /\bhiit(?: classes)?\b|\bhigh intensity interval training\b/i],
  ["kickboxing", /\bkickboxing\b/i],
];

export function fitnessServicesFromEvidence(text: string): string[] {
  return FITNESS_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

export function hasFitnessEvidence(text: string): boolean {
  const services = fitnessServicesFromEvidence(text);
  if (/\b(?:personal\s+train(?:ing|ers?)|fitness\s+(?:studio|coach(?:ing)?|centre|center)|gyms?|crossfit|bootcamps?)\b/i.test(text)
    && services.length >= 1) return true;
  return services.length >= 2;
}

export function fitnessCategoryFromEvidence(text: string): string | undefined {
  if (!hasFitnessEvidence(text)) return undefined;
  if (/\bpersonal\s+train/i.test(text)) return "Personal training studio";
  if (/\bpilates\b/i.test(text) && !/\bgyms?\b/i.test(text)) return "Pilates studio";
  if (/\byoga\b/i.test(text)) return "Yoga studio";
  if (/\bgyms?\b/i.test(text)) return "Gym";
  return "Fitness studio";
}

export const FITNESS_SECTOR_LABEL = "Fitness & coaching";
export const FITNESS_OBJECTIVE = "Book sessions and join programmes";
export const FITNESS_PILLARS = "Training guidance, coaching and session results, behind the scenes";
export const FITNESS_TOPICS = "Training guidance, session and programme highlights, nutrition basics, member progress and booking guidance";

/**
 * Hotel / guesthouse evidence: explicit hotel label, or suites/rooms +
 * stay/check-in/guests cluster. "Boutique" alone is fashion, "resort
 * wear" is clothing, a restaurant with brunch is not a hotel
 * (Casa Ellul boutique hotel was read as fashion + brunch).
 */
const HOTEL_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["suites", /\bsuites?\b/i],
  ["rooms", /\b(?:guest ?rooms?|hotel rooms?|double rooms?|rooms? and suites?)\b/i],
  ["stays", /\b(?:book (?:your|a) stay|direct stays?|overnight stays?|stay with us)\b/i],
  ["breakfast", /\bbreakfast\b[^.]{0,50}\b(?:served|included|daily|guests?)\b|\b(?:served|included)\b[^.]{0,50}\bbreakfast\b/i],
  ["check-in", /\bcheck[- ]?in\b/i],
  ["airport transfers", /\bairport (?:transfers?|shuttle)\b/i],
  ["late checkout", /\blate check[- ]?out\b/i],
  ["room service", /\broom service\b|\bin-room dining\b/i],
  ["concierge", /\bconcierge\b/i],
];
export function hotelServicesFromEvidence(text: string): string[] {
  return HOTEL_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasHotelEvidence(text: string): boolean {
  const clean = text.replace(/\bresort wear\b/gi, " ");
  const label = /\b(?:boutique hotels?|luxury hotels?|hotels?|guest ?houses?|bed and breakfast|b&b|aparthotels?)\b/i.test(clean);
  // Suites/rooms + stay verbs is accommodation even without the word
  // "hotel" (Domus Zamittello palazzo suites read as beauty salon).
  const stayCluster = /\b(?:suites?|guest ?rooms?|rooms?)\b/i.test(clean)
    && /\b(?:check[- ]?in|check[- ]?out|book (?:your|a|now)|guests?|accommodation|overnight|stay|breakfast included)\b/i.test(clean);
  if (label && (stayCluster || (/\b(?:suites?|rooms?)\b/i.test(clean) && /\b(?:guests?|stay|accommodation|check[- ]?in)\b/i.test(clean)))) return true;
  // Resort hotel label is hotel evidence even without room/stay
  // cluster in the snippet (Qawra Palace Resort, fresh 7ddd4ce).
  if (/\bresorts?\b/i.test(clean) && /\b(?:hotels?|resorts?|pools?|families|guests?)\b/i.test(clean)) return true;
  return stayCluster && /\b(?:accommodation|book (?:your|a) stay|check[- ]?in)\b/i.test(clean);
}
export function hotelCategoryFromEvidence(text: string): string | undefined {
  if (!hasHotelEvidence(text)) return undefined;
  if (/\bboutique hotels?\b/i.test(text)) return /\bluxury\b/i.test(text) ? "Luxury boutique hotel" : "Boutique hotel";
  if (/\bguest ?houses?\b/i.test(text)) return "Guesthouse";
  if (/\bbed and breakfast|b&b\b/i.test(text)) return "Bed and breakfast";
  if (/\bresorts?\b/i.test(text.replace(/\bresort wear\b/gi," "))) return "Resort hotel";
  return "Hotel";
}
export const HOTEL_SECTOR_LABEL = "Hotels / Experiences";
export const HOTEL_OBJECTIVE = "Book direct stays";
export const HOTEL_PILLARS = "Rooms and suites, guest experiences, local guidance";
export const HOTEL_TOPICS = "Room and suite highlights, guest experiences, local area guidance and booking guidance";

/**
 * Real-estate evidence: estate agency / properties for sale / lettings
 * cluster. A hotel or holiday-let mentioning "properties" is not an
 * agency; an agency listing hotel properties for sale is not a hotel
 * (Perry Estate Agents was read as boutique-hotel guests in Valletta).
 */
const REAL_ESTATE_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["residential sales", /\b(?:residential sales|properties for sale|property sales|homes for sale)\b/i],
  ["commercial sales", /\bcommercial (?:sales|property|properties)\b/i],
  ["lettings", /\b(?:lettings?|properties to let|long lets?|rentals?)\b/i],
  ["property management", /\bproperty management\b/i],
  ["valuations", /\bvaluations?\b/i],
  ["buy-to-let", /\bbuy[- ]to[- ]let\b/i],
  ["off-plan properties", /\boff[- ]plan\b/i],
  ["penthouses", /\bpenthouses?\b/i],
  ["commercial leasing", /\bcommercial (?:leasing|leases?)\b|\boffice leasing\b|\bretail leasing\b/i],
];
export function realEstateServicesFromEvidence(text: string): string[] {
  return REAL_ESTATE_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasRealEstateEvidence(text: string): boolean {
  const agency = /\b(?:estate agents?|estate agency|real estate (?:agency|agents?|company)|letting agents?|realtors?)\b/i.test(text);
  // "Property management" / landlords / tenants alone are a cleaning
  // company's customers, not an agency (Tidy Malta): the cluster needs
  // an actual sales/lettings offer, not just property-adjacent people.
  const cluster = /\b(?:properties (?:for sale|to let)|property (?:sales|lettings?)|residential sales|commercial (?:sales|property)|lettings?)\b/i.test(text)
    && /\b(?:buyers?|sellers?|viewings?|for sale|to let)\b/i.test(text);
  return agency || cluster;
}
export function realEstateCategoryFromEvidence(text: string): string | undefined {
  if (!hasRealEstateEvidence(text)) return undefined;
  return /\bfamily[- ]run\b/i.test(text) ? "Family-run estate agency" : "Estate agency";
}
export const REAL_ESTATE_SECTOR_LABEL = "Real Estate";
export const REAL_ESTATE_OBJECTIVE = "Generate buyer, seller, landlord and tenant enquiries and viewings";
export const REAL_ESTATE_PILLARS = "New listings, buying and renting guidance, neighbourhood living and market updates";
export const REAL_ESTATE_TOPICS = "Properties for sale and to let, area guides, buying and renting guidance, market updates";

/**
 * Home-services / cleaning evidence: cleaning label or service cluster.
 * Landlords, tenants, Airbnb hosts and property managers are cleaning
 * customers — they must not turn a cleaning company into an estate
 * agency (Tidy Malta), and "cleaning" in a hotel/salon amenity list
 * alone is not a cleaning business.
 */
const CLEANING_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["residential cleaning", /\b(?:residential|house|home|domestic) cleaning\b/i],
  ["commercial cleaning", /\b(?:commercial|office) cleaning\b/i],
  ["deep cleaning", /\bdeep clean(?:ing|s)?\b/i],
  ["move-in / move-out cleaning", /\bmove[- ]?(?:in|out)(?:\s*\/\s*move[- ]?(?:in|out))? cleaning\b|\bend of (?:tenancy|lease) cleaning\b/i],
  ["Airbnb / short-let cleaning", /\b(?:airbnb|short[- ]let|holiday let|turnover) cleaning\b/i],
  ["regular cleaning", /\b(?:regular|weekly|fortnightly|recurring) cleaning\b/i],
  ["carpet and upholstery cleaning", /\b(?:carpet|upholstery) cleaning\b/i],
  ["window cleaning", /\bwindow cleaning\b/i],
  ["post-construction cleaning", /\b(?:post[- ]construction|after[- ]builders?) cleaning\b/i],
];
export function cleaningServicesFromEvidence(text: string): string[] {
  return CLEANING_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasCleaningEvidence(text: string): boolean {
  const services = cleaningServicesFromEvidence(text);
  const label = /\b(?:cleaning (?:company|services?|professionals?|specialists?|team)|professional cleaners?|house cleaners?|domestic cleaners?)\b/i.test(text);
  if (label && services.length >= 1) return true;
  if (services.length >= 2) return true;
  // A cleaning cluster with booking/customer language, no agency label.
  return services.length >= 1
    && /\b(?:book (?:a |your )?clean|get a quote|cleaners? (?:in|across)|we clean)\b/i.test(text)
    && !/\b(?:estate agents?|estate agency|real estate)\b/i.test(text);
}
export function cleaningCategoryFromEvidence(text: string): string | undefined {
  if (!hasCleaningEvidence(text)) return undefined;
  return /\bcommercial\b/i.test(text) && /\bresidential\b/i.test(text)
    ? "Residential and commercial cleaning service" : "Professional cleaning service";
}
export const CLEANING_SECTOR_LABEL = "Home Services";
export const CLEANING_OBJECTIVE = "Book cleaning appointments and recurring cleans";
export const CLEANING_PILLARS = "Cleaning services, before and after results, practical home care guidance";
export const CLEANING_TOPICS = "Cleaning service guidance, before and after results, seasonal deep-clean reminders and booking guidance";

/**
 * Education evidence: school/courses/students/learn cluster. Student
 * accommodation, host families and hotel options are where learners
 * sleep, not what the brand is — they must not turn a language school
 * into a boutique hotel (ESE Malta). A hotel with a cookery class or a
 * salon training day is not a school: a school/course label plus a
 * learner cluster is required.
 */
const EDUCATION_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["General English", /\bgeneral english\b/i],
  ["Intensive English", /\bintensive (?:english|courses?)\b/i],
  ["Long-Term General English", /\blong[- ]term (?:general )?english\b/i],
  ["private lessons", /\bprivate (?:english )?(?:lessons?|tuition)\b/i],
  ["business English", /\bbusiness english\b/i],
  ["exam preparation", /\b(?:exam|test) preparation\b/i],
  ["English courses", /\benglish courses?\b/i],
  ["language courses", /\blanguage courses?\b/i],
  ["junior programmes", /\bjunior (?:programmes?|programs?|courses?)\b/i],
  ["online lessons", /\bonline (?:lessons?|classes|courses?)\b/i],
];
export function educationServicesFromEvidence(text: string): string[] {
  return EDUCATION_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
/**
 * Secondary programmes/sections are not the primary business: an
 * aquarium's Winter School Programme, a dental studio's Patient
 * Education section and a restaurant's cooking classes must never set
 * category/audience (fresh-6: Galea's Kitchen, Malta National
 * Aquarium, Zerafa Dental all read as school/students). Strip those
 * phrases before any education test.
 */
export function stripSecondaryEducationProgrammes(text: string): string {
  return text
    .replace(/\b(?:winter|summer|spring|autumn|holiday|school)\s+school\s+(?:programme|program|camp|club)\b/gi, " ")
    .replace(/\bschool\s+(?:programme|program|visits?|trips?|groups?|holidays?)\b/gi, " ")
    .replace(/\b(?:patient|client|visitor|public)\s+education\b/gi, " ")
    .replace(/\beducation(?:al)?\s+(?:programme|program|section|resources?|hub)\b/gi, " ")
    .replace(/\b(?:cooking|cookery)\s+(?:classes|courses|workshops?)\b/gi, " ")
    .replace(/\bworkshops?\b/gi, " ");
}

/** Explicit education identity (title/hero/schema-grade), not a section. */
export function hasExplicitEducationLabel(text: string): boolean {
  const clean = stripSecondaryEducationProgrammes(text);
  return /\b(?:language school|school of (?:english|languages?)|english school|education(?:al)? (?:centre|center|institute|organisation|organization)|training (?:institute|centre|center)|colleges?|universit(?:y|ies)|primary school|secondary school|high school|nursery school|driving school|dance school|music school|art school)\b/i.test(clean)
    || /\b(?:EducationalOrganization|CollegeOrUniversity|ElementarySchool|MiddleSchool|HighSchool|Preschool)\b/.test(clean);
}

/**
 * Primary-business lock: title/hero/schema-grade evidence of another
 * business (restaurant, aquarium/attraction, dental/clinic, salon,
 * fitness, dive, hotel, agency…) outranks secondary education
 * keywords. Student accommodation/hotel options on a language school
 * do not lock it out — hasExplicitEducationLabel wins first.
 */
export function primaryNonEducationBusiness(text: string): string | undefined {
  const clean = stripSecondaryEducationProgrammes(text);
  if (/\b(?:aquariums?|zoos?|museums?|botanical gardens?|visitor attractions?)\b/i.test(clean)) return "attraction";
  if (/\b(?:dental|dentists?|orthodont\w*|implants?)\b/i.test(clean)
    && /\b(?:treatments?|patients?|appointments?|clinic|studio|services?|care)\b/i.test(clean)) return "clinic";
  if (/\b(?:hospitals?|medical cent(?:er|re)|healthcare|physiotherap\w*)\b/i.test(clean)
    && /\b(?:patients?|treatments?|appointments?|care|clinic)\b/i.test(clean)) return "clinic";
  if (hasRestaurantEvidence(clean)
    || /\b(?:restaurants?|caf[eé]s?|bistros?|brasseries?|eater(?:y|ies))\b/i.test(clean)
      && /\b(?:menus?|dining|cuisine|dishes|book a table|reservations?)\b/i.test(clean)) return "restaurant";
  if (/\b(?:Restaurant|Dentist|MedicalClinic|Physician|Aquarium|Zoo|Museum|HealthAndBeautyBusiness|ExerciseGym|HairSalon|BeautySalon|DaySpa|RealEstateAgent|AutomotiveBusiness|FoodEstablishment)\b/.test(clean)) return "structured";
  if (hasSalonEvidence(clean)) return "salon";
  if (hasFitnessEvidence(clean)) return "fitness";
  if (hasDiveEvidence(clean)) return "dive";
  if (hasRealEstateEvidence(clean)) return "realestate";
  if (hasCleaningEvidence(clean)) return "cleaning";
  if (hasProfessionalServicesEvidence(clean)) return "professional";
  if (hasAutomotiveDealerEvidence(clean)) return "automotive";
  if (hasCyclingEvidence(clean)) return "cycling";
  return undefined;
}

export function hasEducationEvidence(text: string): boolean {
  const clean = stripSecondaryEducationProgrammes(text);
  // Primary-business lock: education only wins when an explicit
  // school/courses identity is present; a secondary programme on a
  // restaurant/aquarium/clinic never makes it a school.
  if (!hasExplicitEducationLabel(clean) && primaryNonEducationBusiness(clean)) return false;
  const services = educationServicesFromEvidence(clean);
  const label = /\b(?:language school|school of (?:english|languages?)|english school|education(?:al)? (?:centre|center|institute)|training (?:institute|centre|center)|colleges?|universit(?:y|ies)|schools?)\b/i.test(clean)
    || /\b(?:EducationalOrganization|CollegeOrUniversity|ElementarySchool|MiddleSchool|HighSchool|Preschool|School)\b/.test(clean);
  const learnerCluster = /\b(?:students?|learners?|teachers?|lessons?|courses?|enrol\w*|learn (?:english|a language)|study(?:ing)? (?:english|abroad))\b/i.test(clean);
  if (label && learnerCluster && (services.length >= 1 || /\b(?:courses?|lessons?|students?|learners?)\b/i.test(clean))) return true;
  // Course cluster without the word school (course-provider sites) —
  // still subject to the primary-business lock above.
  return services.length >= 2 && /\b(?:students?|learners?|enrol\w*)\b/i.test(clean);
}
export function educationCategoryFromEvidence(text: string): string | undefined {
  if (!hasEducationEvidence(text)) return undefined;
  text = stripSecondaryEducationProgrammes(text);
  if (/\b(?:school of english|english school|learn english|general english|english courses?)\b/i.test(text)) return "English language school";
  if (/\blanguage school|language courses?\b/i.test(text)) return "Language school";
  if (/\buniversit/i.test(text)) return "University";
  if (/\bcolleges?\b/i.test(text)) return "College";
  return "School";
}
export const EDUCATION_SECTOR_LABEL = "Education";
export const EDUCATION_OBJECTIVE = "Grow enrolments and course enquiries";
export const EDUCATION_PILLARS = "Courses and learning outcomes, student life, teacher guidance";
export const EDUCATION_TOPICS = "Course highlights, student life and activities, learning tips and enrolment guidance";

/**
 * Professional-services evidence: audit / tax / advisory / accounting /
 * legal cluster. Generic "consulting" or "advisory" alone is not a firm:
 * at least two service terms including a hard service (audit, tax,
 * accounting, legal, bookkeeping, payroll…), or an explicit firm label
 * plus a service, is required. A mobility/retail template must never
 * describe an audit firm (Grant Thornton Malta was read as drivers and
 * riders), and a software/restaurant page mentioning tax in passing is
 * not a professional-services firm.
 */
const PROFESSIONAL_SERVICES: ReadonlyArray<readonly [string, RegExp, boolean]> = [
  // [label, pattern, hard service]
  ["audit services", /\baudit(?:ing|s)?\b|\bassurance services?\b/i, true],
  ["tax services", /\btax(?:ation)?\b/i, true],
  ["advisory services", /\badvisory\b/i, false],
  ["accounting services", /\baccount(?:ing|ancy|ants?)\b/i, true],
  ["legal services", /\blegal\s+(?:services?|advice|advisory)\b|\blaw firm\b|\bsolicitors?\b|\battorneys?\b/i, true],
  ["bookkeeping", /\bbookkeeping\b/i, true],
  ["payroll services", /\bpayroll\b/i, true],
  ["corporate services", /\bcorporate\s+(?:services?|finance|advisory)\b/i, true],
  ["consulting services", /\b(?:management|business|strategy|financial)\s+consulting\b|\bconsulting\s+(?:services?|firm)\b/i, false],
];
export function professionalServicesFromEvidence(text: string): string[] {
  return PROFESSIONAL_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasProfessionalServicesEvidence(text: string): boolean {
  const matched = PROFESSIONAL_SERVICES.filter(([, pattern]) => pattern.test(text));
  const hard = matched.filter(([, , isHard]) => isHard).length;
  const firmLabel = /\b(?:professional services firm|accounting firm|audit firm|law firm|legal firm|advisory firm|consulting firm|firm of (?:accountants|auditors|solicitors)|chartered accountants?)\b/i.test(text);
  if (firmLabel && matched.length >= 1) return true;
  if (/\bprofessional services\b/i.test(text) && hard >= 1) return true;
  return matched.length >= 2 && hard >= 1;
}
export function professionalCategoryFromEvidence(text: string): string | undefined {
  if (!hasProfessionalServicesEvidence(text)) return undefined;
  const services = professionalServicesFromEvidence(text);
  const has = (label: string) => services.includes(label);
  if (has("audit services") && has("tax services") && has("advisory services")) return "Audit, tax and advisory firm";
  if (has("legal services") && !has("audit services") && !has("accounting services")) return "Law firm";
  if (has("audit services") && has("accounting services")) return "Accounting and audit firm";
  if (has("accounting services") && has("tax services")) return "Accounting and tax firm";
  if (has("audit services")) return "Audit and advisory firm";
  if (has("accounting services")) return "Accounting firm";
  return "Professional services firm";
}
export const PROFESSIONAL_SECTOR_LABEL = "Professional Services";
export const PROFESSIONAL_OBJECTIVE = "Generate client enquiries and build authority with businesses and finance leaders";
export const PROFESSIONAL_PILLARS = "Expert insight, regulatory updates, practical guidance for businesses";
export const PROFESSIONAL_TOPICS = "Expert guidance, regulatory updates, deadlines and practical checklists for businesses";


/**
 * Automotive dealer / distributor evidence: showroom, dealer or
 * distributor label plus vehicles/models/test-drive/service cluster.
 * A car dealer's news/blog pages must not make it an editorial
 * publisher (Toyota Malta audience was "automotive news readers"),
 * and a distributor's brands are its offer (Fapi Motors offer was
 * missing). Rental-only and passing car mentions stay out.
 */
const AUTOMOTIVE_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["new cars", /\bnew cars?\b/i],
  ["hybrid cars", /\bhybrid(?: cars?| models?| vehicles?)?\b/i],
  ["electric vehicles", /\b(?:electric vehicles?|electric cars?|all-electric|evs?)\b/i],
  ["motorcycles", /\b(?:motorcycles?|motorbikes?)\b/i],
  ["test drives", /\btest drives?\b/i],
  ["vehicle servicing", /\b(?:service cent(?:er|re)|servicing|after[- ]sales|vehicle service)\b/i],
  ["spare parts", /\bspare parts\b/i],
  ["commercial vehicles", /\b(?:commercial vehicles?|vans?|light commercial)\b/i],
  ["marine craft", /\b(?:marine|yachts?|boats?)\b/i],
];
export function automotiveServicesFromEvidence(text: string): string[] {
  return AUTOMOTIVE_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasAutomotiveDealerEvidence(text: string): boolean {
  const label = /\b(?:car dealers?|dealership|showroom|official distributor|exclusive distributor|distributor of|authorised dealer|authorized dealer|dealer and service)\b/i.test(text);
  const vehicles = /\b(?:new cars?|cars?|vehicles?|motorcycles?|motorbikes?|hybrid|models?|test drives?)\b/i.test(text);
  if (label && vehicles) return true;
  // Model-range pages without the word dealer: models + price/test/service.
  return /\b(?:new (?:cars?|models?)|hybrid models?|model range)\b/i.test(text)
    && /\b(?:test drives?|starting from|service cent(?:er|re)|showroom|book a test)\b/i.test(text)
    && !/\b(?:car rental|vehicle rental|rent a car)\b/i.test(text);
}
export function automotiveCategoryFromEvidence(text: string): string | undefined {
  if (!hasAutomotiveDealerEvidence(text)) return undefined;
  const moto = /\b(?:motorcycles?|motorbikes?|ktm|husqvarna|gasgas|harley)\b/i.test(text);
  const cars = /\b(?:new cars?|hybrid cars?|electric cars?|suvs?)\b/i.test(text);
  if (moto && cars) return "Vehicle and motorcycle distributor";
  if (moto) return "Motorcycle distributor and dealer";
  return /\bdistributor\b/i.test(text) ? "Car distributor and dealer" : "Car dealer and service centre";
}
export const AUTOMOTIVE_SECTOR_LABEL = "Automotive";
export const AUTOMOTIVE_OBJECTIVE = "Generate enquiries and test-drive bookings";
export const AUTOMOTIVE_PILLARS = "New models, ownership guidance, service and test-drive invitations";
export const AUTOMOTIVE_TOPICS = "New model highlights, hybrid and electric guidance, ownership and service tips, test-drive invitations";
const AUTOMOTIVE_BRANDS = ["KTM", "Husqvarna", "GASGAS", "Harley-Davidson", "Changan", "KGM", "SsangYong", "Toyota", "OHM"];
export function automotiveBrandsFromEvidence(text: string): string[] {
  return AUTOMOTIVE_BRANDS.filter((b) => new RegExp(`\\b${b.replace("-", "[- ]")}\\b`, "i").test(text));
}

/**
 * Bicycle-shop evidence (Magri Cycles): bicycle sales/repairs label or
 * bike-type cluster plus service/repairs. Motorcycles are automotive,
 * not cycling; a fashion "bike shorts" mention is not a bike shop.
 */
const CYCLING_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["road bikes", /\broad bikes?\b/i],
  ["mountain bikes", /\bmountain bikes?\b/i],
  ["e-bikes", /\be[- ]?bikes?\b/i],
  ["kids bikes", /\b(?:kids|children'?s) bikes?\b/i],
  ["city bikes", /\bcity (?:e[- ]?)?bikes?\b/i],
  ["bicycle repairs and servicing", /\b(?:bicycle|bike) (?:repairs?|servicing|service|care)\b/i],
  ["cycling accessories and apparel", /\b(?:cycling (?:accessories|apparel|clothing|shoes)|helmets?)\b/i],
];
export function cyclingServicesFromEvidence(text: string): string[] {
  return CYCLING_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasCyclingEvidence(text: string): boolean {
  if (/\b(?:motorcycles?|motorbikes?)\b/i.test(text) && !/\bbicycles?\b/i.test(text)) return false;
  const label = /\b(?:bicycle (?:shop|store|sales|dealer|retailer)|bike shop|cycling shop|specialist bicycle|bicycle sales (?:&|and) repairs?)\b/i.test(text);
  const services = cyclingServicesFromEvidence(text);
  if (label && services.length >= 1) return true;
  return services.length >= 3 && /\b(?:bicycles?|cycling|cyclists?)\b/i.test(text);
}
export function cyclingCategoryFromEvidence(text: string): string | undefined {
  return hasCyclingEvidence(text) ? "Bicycle shop and repair service" : undefined;
}
export const CYCLING_SECTOR_LABEL = "Retail / Cycling";
export const CYCLING_OBJECTIVE = "Drive shop visits, bike sales and repair bookings";
export const CYCLING_PILLARS = "Bikes in store, repair and servicing guidance, riding tips";
export const CYCLING_TOPICS = "New bikes and e-bikes, choosing the right size, repair and servicing guidance, local riding tips";

/**
 * Dive / experience evidence: dive centre, PADI/SSI, scuba courses,
 * try dives, guided/wreck dives, dive packages. A dive centre inside
 * a resort hotel is a dive business, not the hotel (Divewise Malta
 * read as hotel guests / hospitality guest stays because of its
 * hotel location). Hotel location words must not win.
 */
const DIVE_SERVICES: ReadonlyArray<readonly [string, RegExp]> = [
  ["scuba diving courses", /\bscuba (?:diving )?(?:courses?|training|lessons?)\b|\bdiving courses?\b/i],
  ["PADI courses", /\bPADI\b/i],
  ["Open Water course", /\bopen water\b/i],
  ["Advanced Open Water course", /\badvanced (?:open water|diver)\b/i],
  ["try dives", /\b(?:try dives?|discover scuba|intro(?:ductory)? dives?)\b/i],
  ["guided dives", /\bguided (?:dives?|diving)\b/i],
  ["wreck diving", /\bwreck div(?:e|es|ing)\b/i],
  ["night diving", /\bnight div(?:e|es|ing)\b/i],
  ["dive packages", /\bdive packages?\b|\bdiving packages?\b/i],
  ["specialty courses", /\b(?:dive )?specialt(?:y|ies)(?: courses?)?\b/i],
  ["equipment rental", /\b(?:diving |dive )?equipment rental\b/i],
  ["snorkelling", /\bsnorkel(?:ling|ing)?\b/i],
];
export function diveServicesFromEvidence(text: string): string[] {
  return DIVE_SERVICES.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
export function hasDiveEvidence(text: string): boolean {
  const services = diveServicesFromEvidence(text);
  const label = /\b(?:dive cent(?:er|re)|dive shop|diving cent(?:er|re)|scuba diving|PADI (?:dive )?(?:centre|center|resort|school)|SSI (?:dive )?(?:centre|center|school))\b/i.test(text);
  if (label && services.length >= 1) return true;
  return services.length >= 3 && /\b(?:divers?|diving|scuba|underwater)\b/i.test(text);
}
export function diveCategoryFromEvidence(text: string): string | undefined {
  if (!hasDiveEvidence(text)) return undefined;
  return /\bPADI\b/i.test(text) ? "PADI dive centre" : "Dive centre";
}
export const DIVE_SECTOR_LABEL = "Hotels / Experiences";
export const DIVE_OBJECTIVE = "Book dive courses, try dives and guided dive packages";
export const DIVE_PILLARS = "Dive courses and training, guided and wreck dives, underwater Malta";
export const DIVE_TOPICS = "Course highlights, try-dive guidance, wreck and reef dive sites, booking and safety guidance";

/**
 * Sector-template defaults (afternoon tea, Sunday roast, bistro…) must
 * not be injected into generated fields without evidence in the source
 * text. Returns the defaults present in `value` but absent from evidence.
 */
const SECTOR_DEFAULTS: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/\bafternoon tea\b/i, /\bafternoon tea\b/i],
  [/\bsunday roast\b/i, /\bsunday roast\b/i],
  [/\bbistros?\b/i, /\bbistros?\b/i],
  [/\bbaker(?:y|ies)\b/i, /\bbaker(?:y|ies)\b/i],
  [/\bfresh bakes\b/i, /\b(?:fresh bakes|baked (?:every day|daily)|bakes are)\b/i],
];

export function unevidencedSectorDefaults(value: string, evidenceText: string): RegExp[] {
  if (!evidenceText.trim()) return [];
  return SECTOR_DEFAULTS.filter(([inValue, inEvidence]) => inValue.test(value) && !inEvidence.test(evidenceText))
    .map(([inValue]) => inValue);
}

/**
 * Strip list items / clauses carrying unevidenced sector defaults from a
 * topic list. "Bakery and bistro menus, afternoon tea and dining
 * experiences" with no bistro/afternoon-tea evidence becomes
 * "Menus, dining experiences" (menu itself is evidenced).
 */
export function stripUnevidencedSectorDefaults(value: string, evidenceText: string): string {
  const defaults = unevidencedSectorDefaults(value, evidenceText);
  if (!defaults.length) return value;
  const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean).flatMap((item) => {
    if (!defaults.some((pattern) => pattern.test(item))) return [item];
    // Keep an evidenced remainder of a compound item ("…bistro menus"
    // -> "Menus", "afternoon tea and dining experiences" -> the latter).
    const parts = item.split(/\s+and\s+/i).map((part) => part.trim()).filter(Boolean)
      .filter((part) => !defaults.some((pattern) => pattern.test(part))
        && !/^(?:bakery|bakeries|baker|bakers|bistro|bistros)$/i.test(part));
    if (parts.length) return parts;
    if (/\bmenus?\b/i.test(item) && /\bmenus?\b/i.test(evidenceText)) return ["Menus"];
    return [];
  });
  return items.join(", ");
}

const PEOPLE_SEGMENT = /\b(?:diners?|guests?|customers?|shoppers?|visitors?|tourists?|travell?ers?|famil(?:y|ies)|locals?|women|men|buyers?|patients?|readers?|developers?|households?|couples?|professionals?|businesses|collectors?|enthusiasts?|owners?|tenants?|landlords?|sellers?|students?|learners?|teams?|riders?|drivers?|founders?|leads?|audience|people|parents?|children|kids|foodies|brunch[- ]lovers?|coffee[- ]lovers?|residents?|neighbours?|neighbors?|clients?|members?|subscribers?|followers?|creators?|artists?|makers?|homeowners?|renters?|investors?|managers?|operators?|merchants?|retailers?)\b/i;

/**
 * An audience value must name a people segment. An about/hero blurb
 * ("At Manouche, we spend every day working to bring back…") describes
 * the brand, not who it serves: unknown stays unknown.
 */
export function isValidAudienceValue(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 3 || isPlaceholderBrandValue(text)) return false;
  if (isTruncatedClaim(text)) return false;
  // A scraped sentence is not a segment, however many people it mentions
  // (Ta' Nenu: "Nevertheless, whether you visit Valletta…, locals and
  // tourists looking for a reason to linger…"). Discourse connectives,
  // conditional/visit/reason openers mark prose, not an audience phrase.
  if (/^(?:nevertheless|however|although|though|whether|visit|visiting|the reason|reason|in fact|meanwhile|instead|otherwise|therefore|thus|hence|moreover|furthermore|additionally|besides|indeed|actually|when|while|whilst|if|because|since|after|before|once|as)\b/i.test(text)) return false;
  if (/\bwhether you\b|\breason to (?:visit|linger|return|come)\b/i.test(text)) return false;
  // Verb-phrase junk describes an activity, not who is served
  // ("locals cooking for baker…", "guests baking for entertainment").
  if (/\b(?:locals?|tourists?|visitors?|guests?|diners?|customers?|families|shoppers?)\s+(?:cooking|baking|serving|working|preparing|catering)\s+for\b/i.test(text)) return false;
  if (/\b(?:cooking|baking|serving|working)\s+for\s+(?:the\s+)?(?:baker|entertainment|pastries)\b/i.test(text)) return false;
  // "Guest rooms" is a facility, not a people segment.
  if (!PEOPLE_SEGMENT.test(text.replace(/\bguest rooms?\b/gi, " "))) return false;
  // First-person facility/about copy ("Our hotel has guest rooms…",
  // "We spend every day…"), not a segment ("Our customers are families…").
  if (/^(?:our\s+(?:hotel|restaurant|bakery|bistro|caf[eé]|shop|store|team|brand|company)\s+(?:has|is|are|delights|welcomes|offers|serves)|we\s+(?:spend|bring|make|create|offer|serve|delight|welcome))\b/i.test(text)
    && !/\b(?:looking for|seeking|who (?:want|need|love))\b/i.test(text)) return false;
  // First-person about copy that merely mentions guests/customers in
  // passing is still an about blurb, not a segment.
  if (/\b(?:we|our)\b/i.test(text) && text.length > 90
    && !/\b(?:looking for|seeking|who|for (?:diners|guests|families|locals|visitors|customers|shoppers))\b/i.test(text)) return false;
  if (/^(?:at|welcome to)\b[^.]{0,60}\b(?:we|our)\b/i.test(text)) return false;
  return true;
}

const PLACE_POSSESSIVE = new Set([
  "malta", "gozo", "england", "scotland", "wales", "london", "valletta",
  "birkirkara", "sliema", "mdina", "cambridge", "uk", "italy", "france",
]);

/** Geography/locality allowlist (places, never brands): Malta and
 *  Gozo localities plus generic place words, so "St Julian's",
 *  "Ta' Xbiex" and "Mellieha" pass the foreign-name gate while a
 *  foreign proper name ("Ta' Cenc" on Kempinski) does not. This is
 *  a place list, not a brand list — no brand is hardcoded. */
const LOCALITY_TOKEN = new Set((
  "malta gozo comino valletta sliema julians pauls bay xbiex qali gwann giljan "
  + "mellieha mdina rabat mosta naxxar attard balzan lija swieqi pembroke msida gzira hamrun "
  + "paola fgura zabbar zejtun qawra bugibba marsaskala marsaxlokk burmarrad tarxien siggiewi "
  + "dingli xlendi marsalforn victoria birkirkara birgu birzebbuga bormla senglea isla kalkara "
  + "marsa qormi venera luqa gudja ghaxaq mqabba qrendi safi zurrieq kirkop lawrenz kercem "
  + "gharb ghasri munxar nadur qala sannat xaghra xewkija zebbug fontana ghajnsielem mgarr "
  + "lucia lucija pawl peters georges thomas ramla tuffieha ghajn paradise anchor armier "
  + "marfa cirkewwa hondoq sellum tigne floriana pietà pieta marsamxett grand harbour harbor "
  + "england scotland wales ireland london cambridge italy france spain germany netherlands "
  + "belgium india dubai europe mediterranean uk usa america australia canada sicily "
  + "amsterdam rotterdam berlin munich hamburg paris lyon madrid barcelona lisbon rome milan "
  + "naples venice athens vienna prague warsaw budapest stockholm oslo copenhagen helsinki "
  + "reykjavik dublin belfast edinburgh cardiff manchester liverpool leeds glasgow bristol "
  + "brighton oxford york bath exeter norwich leicester sheffield newcastle southampton "
  + "portsmouth plymouth aberdeen swansea newport holland luxembourg switzerland austria "
  + "poland czechia slovakia hungary croatia slovenia serbia albania greece turkey cyprus "
  + "portugal denmark sweden norway finland iceland estonia latvia lithuania romania "
  + "bulgaria ukraine morocco tunisia algeria egypt israel lebanon jordan qatar kuwait "
  + "bahrain oman emirates pakistan bangladesh nepal thailand vietnam malaysia singapore "
  + "indonesia philippines japan china korea taiwan zealand york angeles francisco kong"
).split(" "));
const LOCALITY_PHRASE = new Set([
  "st julians", "saint julians", "san giljan", "st pauls bay", "san pawl",
  "ta xbiex", "ta qali", "san gwann", "santa venera", "santa lucia",
  "santa lucija", "san lawrenz", "st peters", "st georges", "st thomas",
  "mellieha bay", "golden bay", "ramla bay", "paradise bay", "anchor bay",
  "ghajn tuffieha", "tas sellum", "tigne point", "grand harbour",
  "grand harbor", "marsamxett harbour", "st pauls", "san martin",
  // Il-Belt is Valletta's Maltese name (locality, never a venue).
  "il belt", "tal belt",
]);
/** Title-case words that are ordinary copy, not proper names:
 *  descriptors, imperatives, connectors and common nouns that
 *  legitimately appear capitalised in products/offers/headlines. */
const TITLE_COMMON = new Set((
  "the a an and or of de la le di da del della von van in on at to for with your our us "
  + "san santa saint st ta tal il "
  + "hotel hotels resort resorts spa spas restaurant restaurants cafe cafes bakery bakeries "
  + "bistro bistros clinic clinics dental salon salons fitness gym gyms suite suites room rooms "
  + "collection collections menu menus grand royal palace plaza tower towers bay beach beaches "
  + "garden gardens terrace terraces rooftop sea island islands town city village villages "
  + "harbour harbor marina waterfront promenade square squares street streets road roads "
  + "avenue lane lanes triq sqaq alley hill hills valley valleys cliff cliffs cave caves "
  + "temple temples church churches cathedral museum museums castle castles fort forts "
  + "lighthouse market markets festival festivals feast feasts carnival regatta fireworks "
  + "discover explore enjoy welcome book reserve plan start celebrate experience escape "
  + "stay stays visit call join taste savour savor indulge relax unwind recharge reconnect "
  + "new year years eve day days night nights morning mornings evening evenings sunset sunsets "
  + "sunrise golden hour hours black friday white christmas easter summer winter spring autumn "
  + "fall january february march april may june july august september october november december "
  + "monday tuesday wednesday thursday friday saturday sunday weekend weekends sale sales "
  + "offer offers special specials limited exclusive premium luxury boutique traditional maltese "
  + "mediterranean european international national central north south east west upper lower "
  + "old five star stars mini midi maxi classic signature original heritage vintage edition "
  + "editions teeth whitening hair colouring coloring hot stone deep tissue bed breakfast "
  + "rabbit stew sea bass grilled octopus ftira pastizzi kinnie couples families guests "
  + "visitors tourists locals residents travellers travelers diners shoppers patients clients "
  + "customers members students children women men people businesses professionals teams "
  + "founders leaders managers partners directors owners chefs bakers makers artists designers "
  + "doctors dentists teachers buyers sellers landlords tenants homeowners renters investors "
  + "operators merchants retailers creators followers subscribers audience community "
  + "afternoon tea teas roast roasts sunday lunch lunches dinner dinners chicken biryani "
  + "nihari karahi naan pasta pizza burger burgers salad salads soup soups starter starters "
  + "dessert desserts cake cakes pastry pastries bread breads cheese cheeses fish fishes "
  + "meat meats beef pork lamb duck prawn prawns shrimp shrimps calamari octopus mussels "
  + "oysters salmon tuna cod bass bream rabbit chicken chickens egg eggs mushroom mushrooms "
  + "truffle truffles garlic lemon lemons tomato tomatoes potato potatoes rice rices curry "
  + "curries grill grills grilled fried baked roasted steamed fresh local seasonal daily "
  + "blowdry blow dry styling colouring coloring haircut haircuts shave shaves beard beards "
  + "facial facials manicure manicures pedicure pedicures waxing threading tinting lashes "
  + "brows nails nail massage massages treatment treatments therapy therapies personal "
  + "training group groups class classes session sessions programme programmes program programs "
  + "course courses lesson lessons school schools education language languages english maltese "
  + "learner learners teacher teachers student students exam exams certificate certificates "
  + "road mountain city kids bike bikes bicycle bicycles cycling cyclist cyclists helmet helmets "
  + "motorcycle motorcycles motorbike motorbikes car cars vehicle vehicles hybrid hybrids "
  + "electric diesel petrol automatic manual dealer dealers distributor distributors showroom "
  + "showrooms servicing repairs repair parts accessories accessory tyre tyres tire tires "
  + "tile tiles print prints printed dress dresses womenswear menswear resort wear wears "
  + "flaneur glassware vase vases lampwork jewellery jewelry tumbler tumblers candleholder "
  + "candleholders pottery ceramics bag bags tote totes satchel satchels handbag handbags "
  + "wallet wallets purse purses scarf scarves belt belts shoe shoes footwear clothing "
  + "fashion retail wholesale online store stores shop shops boutique boutiques "
  // Common product/dish vocabulary (recurrence 2026-12-23: domain
  // gate in UI freePosts dropped "General English", "Set Menu"
  // and "Seafood Platter" as foreign names).
  + "general intensive private set seafood platter platters sharing board boards "
  // Sector descriptor vocabulary (proof 8311d8a): Places display
  // names carry descriptors ("Malta Homes Real Estate",
  // "LivingWell Health & Fitness Club", "TemptAsian Restaurant");
  // Real/Club/Asian/Fusion are descriptors, never foreign names.
  // No brand names here — own/Places identity is the allowlist.
  + "real club clubs asian fusion cuisine cuisines sushi thai indian chinese japanese "
  + "cosmetic cosmetics dentistry swimming centre center centres centers studio studios "
  + "gallery galleries tours tour diving veterinary eye bar bars fine living well pro pan "
  + "letting loan loans membership memberships rehabilitation laser removal canal root"
).split(" "));
const COMMON_POSSESSIVE = new Set((
  "women men children chef owner guest guests customer customers patient patients client "
  + "clients member members family families couple couples visitor visitors traveller "
  + "travellers traveler travelers local locals resident residents shopper shoppers diner "
  + "diners student students teacher teachers doctor doctors dentist dentists baker bakers "
  + "maker makers artist artists designer designers founder founders leader leaders manager "
  + "managers partner partners director directors everyone everybody someone somebody"
).split(" "));

export interface CrossBrandNameOptions {
  /** Confirmed geography text: its proper names are the brand's own. */
  geography?: string;
  /** Owner-confirmed field text: proper names in it are allowed. */
  confirmedText?: string;
  /** Extra allowed proper names/tokens supplied by the caller. */
  allowlist?: readonly string[];
  /** Own-site evidence text: a capitalised multiword name evidenced
   *  there is an offering (distributor brands, named collections),
   *  not contamination. Apostrophe/possessive foreign names are
   *  never excused by evidence — "Ta' Cenc" mentioned on a page is
   *  still another brand in Kempinski fields. */
  evidencedText?: string;
}

const properKey = (token: string): string => token.toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[’‘']/g, "").replace(/[^a-z0-9]+/g, "");
const properTokensOf = (text: string): string[] =>
  text.split(/[^A-Za-zÀ-ÿ0-9]+/).map(properKey).filter(Boolean);

/**
 * Foreign proper name in a value, or undefined when every proper
 * name is the brand's own. Systemic, no hardcoded brand list:
 * a capitalised multiword / apostrophe proper name ("Ta' Cenc",
 * "Cenc Hotel", "Hotel Juliani", possessive "Julian's") that is
 * not in the brand tokens, domain token, geography, confirmed
 * text or locality allowlist is cross-brand contamination
 * (fresh 7457f5b r2: Kempinski drafts contained Ta' Cenc).
 * Localities pass ("St Julian's", "Ta' Xbiex", "Mellieha");
 * title-case common vocabulary passes ("The Meadow Collection",
 * "Black November Sale", "Book Now").
 * OLD PATH DISABLED 2026-12-23: possessive-only detection, applied
 * to visual fields only — a bare foreign proper name in products/
 * offers/audience/geography/claims/drafts passed every gate. */
export function crossBrandName(
  value: string, brandName?: string, domainToken?: string,
  opts: CrossBrandNameOptions = {},
): string | undefined {
  if (!value?.trim()) return undefined;
  /* Own-identity token variants (proof 8311d8a): glued and spaced
     forms of the same name are the same name — "MaltaHomes" =
     "Malta Homes", "LivingWell" = "Living Well", "ProClinic" =
     "Pro Clinic", Places "LivingWell Health & Fitness Club"
     covers its spaced/glued variants. Every identity string
     (brand, domain, geography, confirmed, allowlist) contributes
     its tokens, camel halves and squashed consecutive joins.
     OLD PATH DISABLED 2026-12-23: brand camel halves only, so a
     Places display-name variant whose descriptor token was not
     vocabulary blocked as foreign. */
  const identityTokens = (text: string): string[] => {
    const tokens = properTokensOf(text);
    const halves = text.split(/\s+/).flatMap((token) =>
      token.replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
        .replace(/([A-ZÀ-Þ]+)([A-ZÀ-Þ][a-zà-ÿ])/g, "$1 $2")
        .split(/[^A-Za-zÀ-ÿ0-9]+/).map(properKey).filter(Boolean));
    const joins: string[] = [];
    for (const seq of [tokens, halves]) {
      for (let i = 0; i < seq.length; i += 1) {
        let joined = "";
        for (let j = i; j < Math.min(seq.length, i + 4); j += 1) {
          joined += seq[j];
          if (j > i) joins.push(joined);
        }
      }
    }
    return [...tokens, ...halves, ...joins];
  };
  const allowed = new Set<string>([
    ...identityTokens(brandName ?? ""),
    ...(domainToken ? identityTokens(domainToken) : []),
    ...identityTokens(opts.geography ?? ""),
    ...identityTokens(opts.confirmedText ?? ""),
    ...(opts.allowlist ?? []).flatMap(identityTokens),
    ...PLACE_POSSESSIVE,
  ]);
  const evidenced = new Set(properTokensOf(opts.evidencedText ?? ""));
  const tokenAllowed = (raw: string, allowEvidenced = false, strict = false): boolean => {
    if (allowEvidenced && evidenced.has(properKey(raw))) return true;
    const key = properKey(raw);
    if (!key || key.length <= 2) return true;
    if (allowed.has(key) || LOCALITY_TOKEN.has(key)) return true;
    // Strict (article/saint proper names): common vocabulary never
    // excuses "Ta' Nenu" / "Tal-Familja" — a Maltese dictionary
    // word after Ta'/Tal- is exactly how a foreign venue name
    // looks (recurrence 2026-12-23). Brand/geography/confirmed/
    // locality above still pass. OLD PATH DISABLED: vocabulary
    // excuse applied to every shape, apostrophe names included.
    if (!strict && (TITLE_COMMON.has(key) || isCommonVocabularyWord(raw))) return true;
    if (/^[A-Z0-9]{2,}$/.test(raw)) return true; // acronym: PADI, EUR, KTM
    // Glued brand token whose camel halves are all allowed/common
    // ("GozoEstates" = Gozo + Estates) is vocabulary, not foreign.
    const halves = raw.replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, "$1 $2")
      .split(/[^A-Za-zÀ-ÿ]+/).filter(Boolean);
    return halves.length >= 2 && halves.every((half) => tokenAllowed(half, allowEvidenced, strict));
  };

  // 1. Apostrophe / saint proper names: "Ta' Cenc", "Tal-Familja",
  //    "San Lawrenz". Locality phrases and brand-owned names pass.
  //    (Tal-/L-/Il- carry their own hyphen separator; requiring a
  //    second separator missed every Tal- name — recurrence.)
  for (const match of value.matchAll(
    /\b(Ta'\s*|Tal-\s*|L-\s*|Il-\s*|(?:San|Santa|St\.?|Saint)[\s-])([A-ZÀ-Þ][\p{L}'-]+)/gu)) {
    const phrase = match[0].trim();
    const phraseKey = properTokensOf(phrase).join(" ");
    if (LOCALITY_PHRASE.has(phraseKey)) continue;
    if (tokenAllowed(match[2]!, false, true)) continue;
    return phrase;
  }
  // 2. Possessive proper name ("Julian's …" on Manouche). Place
  //    possessives and common-noun possessives ("Women's") pass.
  for (const match of value.matchAll(
    /\b(?:(St|Saint|San|Santa)\s+)?([A-ZÀ-Þ][\p{L}'-]+)'s\b/gu)) {
    if (match[1]) continue; // St Julian's is a locality
    const name = match[2]!;
    if (COMMON_POSSESSIVE.has(properKey(name)) || tokenAllowed(name)) continue;
    return name;
  }
  // 3. Capitalised multiword sequence with a non-vocabulary token:
  //    "Cenc Hotel", "Hotel Juliani", "ForteDent Clinic" (foreign
  //    brand). Every token common/locality/brand-owned passes.
  const connector = /^(?:of|de|la|le|di|da|del|della|von|van|and|&)$/i;
  const isCapitalised = (token: string): boolean =>
    /^[A-ZÀ-Þ][\p{L}0-9'-]*$/u.test(token) && /[a-zà-ÿ]/.test(token);
  for (const clause of value.split(/[.!?;,\n:—–]+/)) {
    const tokens = clause.split(/[\s,()[\]{}"“”]+/)
      .map((token) => token.replace(/^[^\p{L}\p{N}&]+|[^\p{L}\p{N}&]+$/gu, ""))
      .filter(Boolean);
    let sequence: string[] = [];
    const flush = (): string | undefined => {
      const caps = sequence.filter((token) => !connector.test(token));
      sequence = [];
      if (caps.length < 2) return undefined;
      const foreign = caps.filter((token) => !tokenAllowed(token, true));
      return foreign.length ? caps.join(" ") : undefined;
    };
    for (const token of tokens) {
      if (isCapitalised(token) || (connector.test(token) && sequence.length)) {
        sequence.push(token);
      } else {
        const hit = flush();
        if (hit) return hit;
      }
    }
    const hit = flush();
    if (hit) return hit;
  }
  return undefined;
}
/** Alias naming the gate by what it detects. */
export const foreignProperName = crossBrandName;

/** Sample/stock credit contamination (proof a879): attribution for
 *  sample media ("Photo by Jane Doe on Unsplash", "Credit: Pexels",
 *  "Sample image: …") is metadata, never brand copy. Strip the
 *  credit clause; keep the owner's own sentence. */
export function stripSampleCredits(value: string): string {
  if (!value) return value;
  const credit = /\b(?:photo|image|picture|media|sample(?:\s+(?:photo|image|picture|media))?|stock(?:\s+(?:photo|image))?)\s+(?:by|from|via|credit)\b|\b(?:photo|image|picture|media|sample|stock)\s+credit\b|\b(?:sample|stock)\s+(?:imagery|photo|image|picture|media)\b|\bcredit\s*:|\b(?:source|via)\s*:?\s*(?:unsplash|pexels|pixabay|freepik|shutterstock|getty(?:\s+images)?|istock(?:photo)?|adobe\s+stock)\b|\bon\s+(?:unsplash|pexels|pixabay|freepik|shutterstock|getty(?:\s+images)?|istock(?:photo)?)\b|©\s*[A-ZÀ-Þ]/i;
  if (!credit.test(value)
    && !/\b(?:sample|stock)\s+(?:photo|image|picture|media)\s*:/i.test(value)) return value;
  const kept = value
    .replace(/\b(?:sample|stock)\s+(?:photo|image|picture|media)\s*:\s*/gi, " ")
    .replace(/\([^)]*(?:unsplash|pexels|pixabay|freepik|shutterstock|getty|istock|photo\s+by|image\s+by|credit\s*:)[^)]*\)/gi, " ")
    .split(/(?<=[.!?])\s+|\s*[;•]\s*/)
    .map((part) => part.trim())
    .filter((part) => part && !credit.test(part));
  return kept.join(" ").replace(/\s+/g, " ").replace(/\s+([,.!?;:])/g, "$1").trim();
}

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True competitor claim: comparative/switching copy aimed at the
 *  foreign name. Only this blocks a whole draft; a stray foreign
 *  token/clause is repaired away (proof a879: gate blocked 12/15
 *  for suppressible tokens). */
export function isTrueCompetitorClaim(
  value: string, foreignName: string,
): boolean {
  const name = escapeRegExp(foreignName.trim()
    .replace(/^(?:unlike|better than|cheaper than|switch from)\s+/i, ""));
  if (!name) return false;
  return new RegExp(
    `(?:\\b(?:better|cheaper|faster|more|less|best|top|number\\s+one|#1|superior|unlike|versus|vs\\.?|compared\\s+(?:to|with)|alternative\\s+to|switch(?:ing)?\\s+from|move\\s+from|leave|beat(?:s|ing)?|outperform\\w*|why\\s+choose\\s+us\\s+over)\\b[^.!?;]{0,60}\\b${name}\\b)`
    + `|(?:\\b${name}\\b[^.!?;]{0,40}\\b(?:customers?|guests?|patients?|clients?|members?|diners?)\\b[^.!?;]{0,30}\\b(?:switch|move|choose|prefer|love)\\b)`,
    "i").test(value);
}

export interface ForeignRepairResult {
  /** Repaired copy, or undefined when unrepairable/competitor claim. */
  value?: string;
  foreign?: string;
  competitorClaim: boolean;
  repaired: boolean;
}

/** Repair-first foreign handling (proof a879 redesign): strip
 *  sample credits, suppress the clause/segment carrying a foreign
 *  proper name (or just the name phrase), keep clean own copy.
 *  Block (value undefined) only for a true competitor claim or
 *  when nothing meaningful survives.
 *  OLD PATH DISABLED 2026-12-23: any foreign token blocked the
 *  whole draft at save (3/15 saved). */
export function repairForeignNameCopy(
  value: string, brandName?: string, domainToken?: string,
  opts: CrossBrandNameOptions = {},
): ForeignRepairResult {
  let text = stripSampleCredits(value ?? "");
  const creditStripped = text !== (value ?? "").replace(/\s+/g, " ").trim();
  let foreign = crossBrandName(text, brandName, domainToken, opts);
  if (!foreign) {
    return { value: text, competitorClaim: false, repaired: creditStripped };
  }
  if (isTrueCompetitorClaim(text, foreign)) {
    return { foreign, competitorClaim: true, repaired: false };
  }
  const firstForeign = foreign;
  for (let round = 0; round < 8 && foreign; round += 1) {
    if (isTrueCompetitorClaim(text, foreign)) {
      return { foreign, competitorClaim: true, repaired: false };
    }
    // 1. Suppress the sentence/clause carrying the foreign name
    //    when a meaningful clean remainder survives.
    const clauses = text.split(/(?<=[.!?])\s+|\s*;\s*/).filter(Boolean);
    const cleanClauses = clauses.filter((clause) =>
      !crossBrandName(clause, brandName, domainToken, opts));
    if (cleanClauses.length && cleanClauses.length < clauses.length
      && cleanClauses.join(" ").split(/\s+/).filter(Boolean).length >= 3) {
      text = cleanClauses.join(" ");
    } else {
      // 2. Remove just the foreign phrase (with its preposition /
      //    possessive), keep the rest of the sentence.
      const name = escapeRegExp(foreign);
      const next = text
        .replace(new RegExp(`\\b(?:at|from|by|near|via|with|to|of)\\s+(?:the\\s+)?${name}(?:'s)?\\b`, "gi"), " ")
        .replace(new RegExp(`\\b${name}(?:'s)?\\b`, "gi"), " ")
        .replace(/\s+/g, " ").replace(/\s+([,.!?;:])/g, "$1")
        .replace(/^[,;:\s—–-]+/, "").replace(/[,;:\s—–-]+$/, "").trim();
      if (!next || next === text) break;
      text = next;
    }
    foreign = crossBrandName(text, brandName, domainToken, opts);
  }
  const words = text.split(/\s+/).filter(Boolean);
  if (foreign || words.length < 1 || !/[A-Za-zÀ-ÿ]{3,}/.test(text)) {
    return { foreign: foreign ?? firstForeign, competitorClaim: false, repaired: false };
  }
  // Dangling connector tail after suppression is garble, not copy.
  text = text.replace(/\b(?:and|or|the|of|to|with|for|a|an|in|on|at|by|from)\s*$/i, "").trim();
  if (text.split(/\s+/).filter(Boolean).length < 1) {
    return { foreign: firstForeign, competitorClaim: false, repaired: false };
  }
  return { value: text, foreign: firstForeign, competitorClaim: false, repaired: true };
}

/** Mid-word cap fragment tail: "...location in v", "The Art of Gi". */
export function hasFragmentTail(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  const last = text.split(/[\s,;]+/).filter(Boolean).at(-1) ?? "";
  if (/^[a-z]$/i.test(last) && !/^(?:a|i)$/i.test(last)) return true;
  return /\b(?:of|the|in|to|for)\s+[A-Z][a-z]$/u.test(text);
}

/** Truncated claim fragment: ellipsis, a dangling function word,
 *  or a final token cut off mid-word ("…maker proces", r2).
 *  OLD PATH DISABLED 2026-12-23: function-word/ellipsis tails
 *  only — a mid-word final token passed as a complete claim. */
export function isTruncatedClaim(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  return hasFragmentTail(text) || isTruncatedFinalToken(text)
    || /(?:…|\.\.\.)\s*$/.test(text)
    || /\b(?:and|or|the|of|to|with|for|a|an|in|on|are|is|by|from|that|which)\s*$/i.test(text)
    // Cap-cut clause tail: "…gift buyers and visitors with a store"
    // (Mdina Glass) — a facility noun dangling after with a/an.
    || /\bwith an?\s+(?:store|shop|outlet|location|website|studio|workshop)\s*$/i.test(text);
}

/**
 * Dedupe claim phrases, dropping truncated fragments and any phrase
 * already contained in a longer complete one (and vice versa).
 */
export function dedupeClaimPhrases(phrases: readonly string[]): string[] {
  // Repair concatenated phrase tokens first ("BlackNovember" ->
  // "Black November"); truncated/garble phrases then drop whole.
  const complete = [...new Set(phrases.map((phrase) => repairGarbleText(phrase).replace(/\s+/g, " ").trim().replace(/[.;]+$/, "").toLowerCase()).filter(Boolean))]
    .filter((phrase) => !isTruncatedClaim(phrase) && !hasGarbleToken(phrase));
  return complete.filter((phrase, index) => !complete.some((other, otherIndex) =>
    otherIndex !== index && other.length > phrase.length && other.includes(phrase)));
}

export function isNoiseText(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return true;
  if (NOISE_PATTERNS.some((pattern) => pattern.test(text))) return true;
  // A value that is mostly URLs is a link dump, not a brand fact.
  if (/https?:\/\//i.test(text)) {
    const withoutUrls = text.replace(ANY_URL, " ").replace(/\s+/g, " ").trim();
    if (withoutUrls.length < Math.max(12, text.length * 0.45)) return true;
  }
  return false;
}

/** Noise that must not even appear as an evidence quote. */
export function isHardNoiseText(value: string): boolean {
  return /\bListItem\b|\bSocial:\s*https?:|"@type"\s*:|\b(?:type|root|children|props|className)\s*[:;]|\b(?:leave in a safe place|delivery instructions|checkout|add to (?:cart|bag|basket)|please (?:carefully )?return|return your|dust bag|refund)\b/i.test(value)
    || /^(?:type|root|children|props|paragraph)(?:\s*;\s*(?:type|root|children|props|paragraph))+$/i.test(value.trim());
}

/** Strip noise fragments; return undefined when nothing usable remains. */
export function stripMarkdown(value: string): string {
  return value
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\s#{1,6}\s+/g, " ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^>\s+/gm, "");
}

export function stripNoise(value: string): string | undefined {
  let text = stripMarkdown(value).replace(/\s+/g, " ").trim();
  text = text.replace(SOCIAL_URL, " ");
  text = text.replace(/\bSocial:\s*/gi, " ");
  text = text.replace(/\bListItem:\s*/gi, " ");
  text = text.replace(/\s+/g, " ").replace(/^[\s,;:·|–—-]+|[\s,;:·|–—-]+$/g, "").trim();
  if (!text || isNoiseText(text)) return undefined;
  return text;
}

/**
 * Short brand name from a page title / owner name. SEO titles such as
 * "Leather Satchels & Handbags Handcrafted in the UK" are descriptions,
 * not names; prefer the owner-supplied name, else the first title segment
 * only when it looks like a name (short, no product-list verbs).
 */
export function normaliseBrandName(ownerName: string | undefined, title: string | undefined): string | undefined {
  const owner = ownerName ? deglueBrandName(ownerName.replace(/\s+Test(?:\s*\d+)?$/i, "")) : undefined;
  if (owner && owner.length >= 2 && owner.length <= 60) return owner;
  const firstRaw = title?.split(/[|·–—]/)[0]?.trim();
  const first = firstRaw ? deglueBrandName(firstRaw) : undefined;
  if (first && first.length <= 40 && !/\b(?:handcrafted|handmade|shop|buy|best|official site|home)\b/i.test(first)
    && first.split(" ").length <= 5) return first;
  return undefined;
}

/** Correct near-miss spellings: brand words win, then frequent source words.
 * A misspelling present in the source ("Satchell" in nav) must not legitimise
 * itself — the correct form ("Satchel"/"satchels") is far more frequent. */
export function correctNearMissSpellings(value: string, vocabulary: readonly string[], brandName?: string): string {
  const counts = new Map<string, number>();
  for (const item of vocabulary) for (const w of item.toLowerCase().split(/[^a-zà-ÿ]+/i)) {
    if (w.length >= 4) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const brandWords = new Set((brandName ?? "").toLowerCase().split(/[^a-zà-ÿ]+/i).filter((w) => w.length >= 4));
  // Venue/sector words are never "corrected" into a junk noun: frequent
  // "baker" in prose must not rewrite category "Bakery" to "Baker"
  // (Ta' Nenu), and "baker" itself is never a correction target.
  const protectedWords = new Set(["bakery", "bakeries", "bistro", "bistros", "restaurant", "restaurants", "pastries", "entertainment", "traditional", "maltese", "right", "light", "salon", "salons", "blowdry", "facials", "manicure", "pedicure", "waxing", "aesthetic", "aesthetics", "sliema", "minutes", "couples", "travellers", "travelers", "guests", "students", "learners", "teachers", "courses", "lessons", "english", "school", "schools", "education", "enrolments", "audit", "auditing", "tax", "advisory", "accounting", "accountants", "legal", "bookkeeping", "payroll", "businesses", "finance", "leaders", "regulatory"]);
  const junkTargets = new Set(["baker", "bakers", "coupled"]);
  return value.replace(/[A-Za-zÀ-ÿ]{5,}/g, (word) => {
    const lower = word.toLowerCase();
    if (brandWords.has(lower) || protectedWords.has(lower)) return word;
    let best: string | undefined; let bestCount = 0;
    for (const candidateRaw of [...brandWords, ...counts.keys()]) {
      const candidate = candidateRaw.replace(/sses$/, "ss").replace(/ies$/, "y").replace(/s$/, "");
      if (junkTargets.has(candidate) || candidate.length < 4 || candidate === lower || lower === `${candidate}s` || lower === `${candidate}es` || (lower.endsWith("s") && candidate === lower.slice(0,-1)) || editDistance(lower, candidate) !== 1) continue;
      const count = brandWords.has(candidate) ? Number.MAX_SAFE_INTEGER : (counts.get(candidateRaw) ?? 0) + (counts.get(`${candidate}s`) ?? 0);
      if (count > bestCount) { best = candidate; bestCount = count; }
    }
    if (!best) return word;
    // Only override a spelling the source also uses when correct form dominates.
    if (counts.has(lower) && bestCount < (counts.get(lower) ?? 0) * 2 && !brandWords.has(best)) return word;
    return /^[A-Z]/.test(word) ? best[0]!.toUpperCase() + best.slice(1) : best;
  });
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return 2;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (a.length - i) + (b.length - j);
}

const TOPIC_FIELDS = new Set(["content.pillars", "content.preferred-topics", "content.core-topics", "content.related-topics", "content.evergreen-topics", "content.freshness-topics"]);

/** Dedupe a topic list, dropping near-duplicates ("Collections" vs "New collections"). */
export function dedupeTopics(value: string): string {
  const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean)
    .filter((item) => !isScraperJunkItem(item) && !isNoiseText(item)
      && !/^(?:home|contact(?: us)?|about(?: us)?|menu|search|cart|bag|basket|account|log ?in|sign ?in|reviews?|ratings?|cookie.*|newsletter|subscribe.*)$/i.test(item));
  const kept: string[] = [];
  for (const item of items) {
    const norm = item.toLowerCase().replace(/^(?:new|latest)\s+/, "").replace(/\s+(?:guidance|updates?|stories)$/, "").trim();
    const duplicateIndex = kept.findIndex((existing) => {
      const existingNorm = existing.toLowerCase().replace(/^(?:new|latest)\s+/, "").replace(/\s+(?:guidance|updates?|stories)$/, "").trim();
      return existingNorm === norm || existingNorm.includes(norm) || norm.includes(existingNorm);
    });
    if (duplicateIndex >= 0) {
      // Keep the more specific (longer) phrasing.
      if (item.length > kept[duplicateIndex]!.length) kept[duplicateIndex] = item;
      continue;
    }
    kept.push(item);
  }
  return kept.join(", ");
}


const NAV_ITEM = /^(?:new in|new arrivals|shop(?: all| by.*| now)?|sale|bestsellers?|best sellers?|men'?s|women'?s|unisex|collections?|gift cards?|about(?: us)?|contact(?: us)?|home|search|account|cart(?:\s+(?:drawer|item count|items?|count))?|bag|basket|checkout|wishlist|\d+|stores?|journal|blog|autumn\s*\|\s*winter.*|spring\s*\|\s*summer.*|ss\d{2}|aw\d{2}|order online|order now|reservations?|book(?: a table| now| online)?|allergen information|find us|locations?|opening hours|a la carte|à la carte|our team|concept|our process|n\/a|all services|services|our services|all products|classes|timetable|schedule|brands?|pricing|prices?|cart(?:\s*\d+)?|patient education|new to .+)$/i;

/**
 * Review-widget / merchandising prefixes are not part of a product name:
 * "Jenny Verified Buyer The Mini Satchel", "New In The Meadow Collection".
 * Strip them repeatedly; a bare prefix leaves nothing (unknown, not a name).
 */
export function stripOfferNamePrefix(value: string): string {
  let text = value.replace(/\s+/g, " ").trim().replace(/^[\s:·|–—-]+/, "");
  for (let i = 0; i < 4; i += 1) {
    const next = text
      .replace(/^(?:[A-Z][\p{L}'-]+(?:\s+[A-Z]\.)?\s+)?verified\s+(?:buyer|review|purchase|customer)\b[\s:·|–—-]*/iu, "")
      .replace(/^(?:customer\s+review|review(?:ed)?\s+by\s+[A-Z][\p{L}'-]+)\b[\s:·|–—-]*/iu, "")
      .replace(/^(?:new\s+in|new\s+arrivals?|just\s+landed|bestsellers?|best\s+sellers?|back\s+in\s+stock|sale|shop(?:\s+now|\s+all)?|discover|explore)\b[\s:·|–—-]*/i, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  return stripOfferDurationTail(text);
}

/**
 * Price-list column chrome glued to a service name ("Blowdry 45 MINUTES
 * from", "Facial treatment from from") is not part of the name.
 */
export function stripOfferDurationTail(value: string): string {
  return value.replace(/\s+/g, " ").trim()
    .replace(/\s+\d+\s*(?:minutes?|mins?|hours?|hrs?)\b.*$/i, "")
    .replace(/(?:\s+from)+\s*$/i, "")
    .replace(/\s+(?:minutes?|mins?|duration)\s*$/i, "")
    .trim();
}

function productKey(item: string): string {
  return item.toLowerCase().replace(/^the\s+/, "").replace(/\s+collection$/, "")
    .replace(/ies$/, "y").replace(/s$/, "").trim();
}

const UMBRELLA_CATEGORY = /^(?:bags?|leather bags?|products?|items?|collections?|range|goods)$/i;
const CATEGORY_ITEM = /^(?:satchels?|handbags?|leather bags?|tote bags?|crossbody(?: bags?)?|clutch(?:es| bags?)?|backpacks?|wallets?|purses?|belts?|scarves|shoes|footwear|womenswear|menswear|dresses|resort wear|ready-to-wear|garments|clothing|glassware|glassware sets|vases|candleholders|tumblers|lanterns|lighting|jewellery|pottery|ceramics|biryani|nihari|karahi|naan|curries|grills|jackets|fleece|packs|gear|blowdry|blow-dry|facials?|manicure|pedicure|waxing|hair styling|hair colour|hair color|aesthetic treatments?|beauty treatments?|nail treatments?)$/i;

/**
 * Contamination guard: cross-sector terms with no verbatim evidence on
 * the brand's own pages are dropped, never presented as fact (Zerafa
 * Dental offer absorbed "apartments" + bedroom/kitchen review text;
 * "apartments" appears nowhere on its homepage). Only applied when
 * evidence text is available to check against.
 */
const CONTAMINATION_TERMS: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/\bapartments?\b/i, /\bapartments?\b/i],
  [/\bbedrooms?\b/i, /\bbedrooms?\b/i],
  [/\ben[- ]suite\b/i, /\ben[- ]suite\b/i],
  [/\bholiday (?:lets?|rentals?|apartments?)\b/i, /\bholiday (?:lets?|rentals?|apartments?)\b/i],
  [/\bkitchen reviews?\b/i, /\bkitchen\b/i],
  [/\bbedroom reviews?\b/i, /\bbedroom\b/i],
];
export function unevidencedContamination(value: string, evidenceText: string): boolean {
  if (!evidenceText.trim()) return false;
  return CONTAMINATION_TERMS.some(([term, evidence]) => term.test(value) && !evidence.test(evidenceText));
}

function cleanProductItems(value: string, brandName?: string, evidenceText = ""): string[] {
  if (isNavLabelList(value)) return [];
  const brand = brandName?.toLowerCase();
  const items = value.split(/[,;]/)
    .map((i) => stripOfferNamePrefix(i.trim().replace(/^(?:collections?|categories|products?|services?)\s*:\s*/i, "")).replace(/\s+/g, " "))
    .filter(Boolean)
    .filter((i) => !NAV_ITEM.test(i) && !isNavActionItem(i) && !isScraperJunkItem(i) && !isJunkOfferItem(i, evidenceText) && !hasFragmentTail(i) && !/^[A-Z][a-z]{1,2}$/.test(i) && !/[…]$|\.\.\.$|'\d$/.test(i) && i.length <= 60)
    .filter((i) => !/\b(?:join (?:our|the) team|join us|careers?|vacanc|hiring|cookie|consent|see all|log ?in|sign ?in|my account|newsletter|subscribe|cart drawer|cart item count|item count|add to (?:cart|bag|basket)|checkout)\b/i.test(i) && !/^\d+$/.test(i))
    .filter((i) => !/^(?:e-?mail|phone|telephone|contact(?: us)?|address|location|opening hours|directions|reviews?|ratings?)$/i.test(i)
      && !/@|https?:|www\.|^#{1,6}\s|\breviews?\b|\bratings?\b/i.test(i))
    .filter((i) => i.toLowerCase() !== brand && !/^(?:the\s+)?(?:shop|buy|discover|explore)\b/i.test(i))
    .filter((i) => !unevidencedContamination(i, evidenceText));
  const seen = new Map<string, string>();
  for (const item of items) {
    const key = productKey(item);
    const existing = seen.get(key);
    // "Meadow" vs "The Meadow Collection": keep the collection form.
    if (!existing || (/\bcollection\b/i.test(item) && !/\bcollection\b/i.test(existing))) seen.set(key, item);
  }
  let kept = [...seen.values()];
  // An umbrella category duplicates its specific categories ("Leather Bags"
  // alongside Satchels + Handbags); keep it only when nothing specific exists.
  const specific = kept.filter((i) => CATEGORY_ITEM.test(i) && !UMBRELLA_CATEGORY.test(i));
  if (specific.length >= 2) kept = kept.filter((i) => !UMBRELLA_CATEGORY.test(i));
  else kept = kept.filter((i) => !/^(?:products?|items?|collections?|range|goods)$/i.test(i));
  return kept.slice(0, 12);
}

/** Clean product/terminology list: drop nav labels, brand name, truncated items. */
export function cleanProductList(value: string, brandName?: string, evidenceText = ""): string | undefined {
  const kept = cleanProductItems(value, brandName, evidenceText);
  return kept.length ? kept.slice(0, 10).join(", ") : undefined;
}

export interface GroupedProducts { collections: string[]; categories: string[]; products: string[] }

/** Split a flat list into collections vs categories vs named products. */
export function groupProductItems(items: readonly string[]): GroupedProducts {
  const groups: GroupedProducts = { collections: [], categories: [], products: [] };
  for (const item of items) {
    if (/\bcollection\b/i.test(item)) groups.collections.push(item);
    else if (CATEGORY_ITEM.test(item) || (/s$/i.test(item) && item === item.toLowerCase())) groups.categories.push(item);
    else groups.products.push(item);
  }
  return groups;
}

/**
 * Products field with collections and categories split, never duplicated.
 * A single-kind list stays a plain list (no label churn).
 */
export function formatGroupedProducts(groups: GroupedProducts, brandName?: string, flatItems?: readonly string[], evidenceText = ""): string | undefined {
  const clean = (items: string[]) => cleanProductItems(items.join(", "), brandName, evidenceText);
  const collections = clean(groups.collections);
  // Split only when collections exist; otherwise a plain list in source order.
  if (!collections.length) {
    const flat = clean([...(flatItems ?? [...groups.categories, ...groups.products])]);
    return flat.length ? flat.join(", ") : undefined;
  }
  const seen = new Set(collections.map(productKey));
  const categories = clean(groups.categories).filter((i) => !seen.has(productKey(i)));
  categories.forEach((i) => seen.add(productKey(i)));
  const products = clean(groups.products).filter((i) => !seen.has(productKey(i)));
  const parts: string[] = [];
  if (collections.length) parts.push(`Collections: ${collections.join(", ")}`);
  if (categories.length) parts.push(`Categories: ${categories.join(", ")}`);
  if (products.length) parts.push(`Products: ${products.join(", ")}`);
  if (!parts.length) return undefined;
  if (parts.length === 1) return parts[0]!.replace(/^(?:Collections|Categories|Products):\s*/, "");
  return parts.join("; ");
}

export function cleanProductsServices(value: string, brandName?: string, evidenceText = ""): string | undefined {
  if (hasProfessionalServicesEvidence(evidenceText)) {
    const items = cleanProductItems(value, brandName, evidenceText)
      .filter((i) => /\b(?:audit|tax|advisory|accounting|accountancy|legal|bookkeeping|payroll|corporate|consulting|assurance)\b/i.test(i)
        && !/\b(?:vehicles?|cars?|motorcycles?|mobility|driving|riding|menus?|dining|collections?|dresses)\b/i.test(i));
    if (items.length) return items.join(", ");
    const services = professionalServicesFromEvidence(evidenceText);
    if (services.length) return services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ");
  }
  if (hasEducationEvidence(evidenceText)) {
    const items = cleanProductItems(value, brandName, evidenceText)
      .filter((i) => /\b(?:english|courses?|lessons?|tuition|exam preparation|programmes?|programs?)\b/i.test(i)
        && !/\b(?:accommodation|hotel|host famil|residence|suites?|rooms?)\b/i.test(i));
    if (items.length) return items.join(", ");
    const services = educationServicesFromEvidence(evidenceText);
    if (services.length) return services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ");
  }
  if (hasCleaningEvidence(evidenceText)) {
    const items = cleanProductItems(value, brandName, evidenceText)
      .filter((i) => /clean/i.test(i));
    if (items.length) return items.join(", ");
    const services = cleaningServicesFromEvidence(evidenceText);
    if (services.length) return services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ");
  }
  if (hasRealEstateEvidence(evidenceText)) {
    const items = cleanProductItems(value, brandName, evidenceText)
      .filter((i) => /\b(?:sales|lettings?|rentals?|property management|valuations?|residential|commercial)\b/i.test(i));
    if (items.length) return items.join(", ");
    const services = realEstateServicesFromEvidence(evidenceText);
    if (services.length) return services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ");
  }
  if (hasDiveEvidence(evidenceText)) {
    const services = diveServicesFromEvidence(evidenceText);
    if (services.length) return services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ");
  }
  if (hasHotelEvidence(evidenceText) && /^\s*(?:brunch|sushi)\s*$/i.test(value)) {
    const services = hotelServicesFromEvidence(evidenceText);
    return services.length ? services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ") : "Suites and stays";
  }
  if (hasAutomotiveDealerEvidence(evidenceText)) {
    const brands = automotiveBrandsFromEvidence(evidenceText);
    const services = automotiveServicesFromEvidence(evidenceText);
    const items = [...brands, ...services.map((x) => x[0]!.toUpperCase() + x.slice(1))];
    if (items.length) return [...new Set(items)].slice(0, 10).join(", ");
  }
  if (hasCyclingEvidence(evidenceText)) {
    const services = cyclingServicesFromEvidence(evidenceText);
    if (services.length) return services.map((x) => x[0]!.toUpperCase() + x.slice(1)).join(", ");
  }
  let items = cleanProductItems(value, brandName, evidenceText)
    // Techniques are not offers (lampwork/glassblowing describe how, not
    // what is sold), however evidenced.
    .filter((i) => !/^(?:lampwork|glassblowing|fusion techniques?)$/i.test(i));
  // Offer evidence verification: when source evidence is available, an
  // item must actually appear in it (singular/plural tolerant) — an
  // unverified jewellery/tumblers list item is dropped, not confirmed.
  if (evidenceText.trim()) {
    const evidence = ` ${evidenceText.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
    const evidenced = items.filter((item) => {
      const name = item.toLowerCase().replace(/^(?:the)\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
      if (!name) return false;
      if (/\bcollection$/i.test(item) && /^[A-Z]/.test(item)) return true; // named collection
      const variants = [name, name.replace(/ies$/, "y"), name.replace(/s$/, ""), `${name}s`];
      if (variants.some((v) => evidence.includes(` ${v} `) || evidence.includes(` ${v}s `))) return true;
      // Token-level: "Motorcycle ownership" evidenced by "Motorcycle
      // rides, ownership notes" — every significant token present.
      const tokens = name.split(" ").filter((t) => t.length > 2);
      return tokens.length > 1 && tokens.every((t) => evidence.includes(` ${t} `) || evidence.includes(` ${t}s `) || evidence.includes(` ${t.replace(/s$/, "")} `));
    });
    // Only narrow when at least one item verifies; a wholly unmatched
    // list keeps the honest suggestion for owner review.
    if (evidenced.length) items = evidenced;
  }
  return formatGroupedProducts(groupProductItems(items), brandName, items, evidenceText);
}

/** Flat item names from a possibly grouped products value. */
export function productItemNames(value: string): string[] {
  return value.split(/[,;]/).map((i) => i.trim().replace(/^(?:collections?|categories|products?|services?)\s*:\s*/i, "")).filter(Boolean);
}

function cleanMotivations(value: string): string | undefined {
  if (/^(?:shop|buy|discover|explore)\b/i.test(value.trim())) return undefined;
  const text = stripNoise(stripOfferNamePrefix(value).replace(/^(?:#{1,6}\s*)?(?:overview|menu|about(?: us)?)\s*[:\-–—]?\s*/i, ""));
  if (!text || isReviewOrCollabText(text) || isTruncatedClaim(text)) return undefined;
  if (/\b(?:return|refund|exchange|dust bag|delivery|shipping|checkout|warranty|please)\b/i.test(text)) return undefined;
  if (!/\b(?:love|choose|praise|designed|versatile|quality|unique|handmade|handcrafted|crafted|durable|lasts?|known for|famous|original|leading|authentic|flavou?r|friendly|value)\b/i.test(text)) return undefined;
  return text;
}

/** Evidenced heritage/craft/since facts — only what the source actually says. */
export interface EvidencedFacts {
  craftPlace?: string; // "handcrafted in the UK"
  since?: string; // "since 2008"
  heritage?: string; // "heritage prints" / "heritage"
  familyRun?: boolean;
  material?: string;
}

export function evidencedFacts(text: string): EvidencedFacts {
  const craft = text.match(/\b(handcrafted|handmade|hand-stitched|hand-blown|made|designed|blown)\s+in\s+(the UK|UK|England|Scotland|Wales|Malta|Gozo|Italy|London|Valletta)\b/i);
  const since = text.match(/\b(?:since|founded in|established in|est\.?)\s+((?:18|19|20)\d{2})\b/i);
  const heritage = text.match(/\bheritage\s+(?:prints?|designs?|craft|leather|glass|inspiration)\b/i)?.[0]
    ?? (/\bheritage\b/i.test(text) ? "heritage" : undefined);
  const material = text.match(/\b(full-grain leather|vegetable-tanned leather|bridle leather)\b/i)?.[1]?.toLowerCase();
  return {
    ...(craft ? { craftPlace: `${craft[1]!.toLowerCase()} in ${/^the uk$/i.test(craft[2]!) ? "the UK" : craft[2]}` } : {}),
    ...(since ? { since: `since ${since[1]}` } : {}),
    ...(heritage ? { heritage: heritage.toLowerCase() } : {}),
    ...(/\bfamily[- ]run\b/i.test(text) ? { familyRun: true } : {}),
    ...(material ? { material } : {}),
  };
}

const DIFFERENTIATOR_SIGNAL = /\b(?:handcrafted|handmade|hand-stitched|hand-blown|made in|designed in|blown in|since (?:18|19|20)\d{2}|founded|established|heritage|family[- ]run|original|first|only|unique|each (?:one|piece)|no two|full-grain|vegetable-tanned|crafted to last|made to last|unlike|compared (?:with|to))\b/i;

/**
 * Differentiation must be an evidenced differentiator, not a shop line,
 * review, or product list. No signal -> unknown.
 */
export function cleanDifferentiation(value: string): string | undefined {
  if (/^(?:shop|buy|discover|explore)\b/i.test(value.trim())) return undefined;
  const text = stripNoise(stripOfferNamePrefix(value));
  if (!text || isReviewOrCollabText(text)) return undefined;
  if (!DIFFERENTIATOR_SIGNAL.test(text)) return undefined;
  const sentence = text.split(/(?<=[.!?])\s/).find((s) => DIFFERENTIATOR_SIGNAL.test(s)) ?? text;
  return sentence.length <= 240 ? sentence.replace(/[.\s]+$/, "") : undefined;
}

const GENERIC_COMPETITOR = /^(?:other|traditional|mass[- ]produced|fast fashion|high street|competitors?|alternatives?|rival brands?|brands?|bags?|products?|retailers?|shops?|stores?|the rest|everyone else)\b/i;

/** Named competitors only, from an explicit comparison/list. Else unknown. */
export function parseCompetitorNames(value: string, brandName?: string): string[] {
  const text = stripOfferNamePrefix(value.replace(/\s+/g, " ").trim());
  const capture = text.match(/\b(?:competitors?|alternatives?|rival brands?)(?:\s+to\s+[^,.;]+?)?\s+(?:include|such as|are|:)\s*([^.;]+)/i)?.[1]
    ?? text.match(/\b(?:unlike|compared (?:with|to)|versus|vs\.?)\s+([^,.;]+)/i)?.[1]
    ?? (/^[A-Z][\p{L}&' -]+(?:,\s*[A-Z][\p{L}&' -]+)*(?:\s+and\s+[A-Z][\p{L}&' -]+)?$/u.test(text) ? text : undefined);
  if (!capture) return [];
  const names = capture.split(/\s*,\s*|\s+and\s+/).map((name) =>
    name.trim().replace(/^(?:the\s+)?(?:brands?\s+)?/i, "").replace(/\s+(?:which|who|that|because)\b.*$/i, "").trim())
    .filter((name) => /^[A-Z][\p{L}'-]+(?:\s+(?:[A-Z][\p{L}'-]+|&)){0,3}$/u.test(name)
      && !GENERIC_COMPETITOR.test(name) && name.toLowerCase() !== brandName?.toLowerCase());
  return [...new Set(names)].slice(0, 6);
}

export function cleanCompetitors(value: string, brandName?: string): string | undefined {
  if (isHardNoiseText(value) || isReviewOrCollabText(value)) return undefined;
  const names = parseCompetitorNames(value, brandName);
  return names.length ? names.join(", ") : undefined;
}

const MALTA_PLACES = ["Valletta","Birkirkara","Sliema","St Julian's","San Gwann","San Ġwann","Mellieha","Mellieħa","Mdina","Ta' Qali","Attard","Zejtun","Żejtun","Burmarrad","Qawra","Bugibba","Marsaskala","Mosta","Naxxar","Swieqi","Pembroke","Gzira","Msida","Hamrun","Paola","Fgura","Zabbar","Żabbar","Rabat","Gozo","Victoria"];

const MALTA_LOCALITY_VARIANTS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Sliema", /\bSliema\b/i],
  ["St Julian's", /\b(?:St\.?|Saint)\s+Julian'?s\b|\bSan\s+Giljan\b/i],
  ["Valletta", /\bValletta\b/i],
  ["Birkirkara", /\bBirkirkara\b/i],
  ["Mdina", /\bMdina\b/i],
  ["Mellieha", /\bMellie[ħh]a\b/i],
  ["San Gwann", /\bSan\s+[GĠ]wann\b/i],
  ["Attard", /\bAttard\b/i], ["Mosta", /\bMosta\b/i], ["Naxxar", /\bNaxxar\b/i],
  ["Swieqi", /\bSwieqi\b/i], ["Pembroke", /\bPembroke\b/i], ["Gzira", /\bG[żz]ira\b/i],
  ["Msida", /\bMsida\b/i], ["Hamrun", /\b[ĦH]amrun\b/i], ["Paola", /\bPaola\b/i],
  ["Fgura", /\bFgura\b/i], ["Zabbar", /\b[ŻZ]abbar\b/i], ["Rabat", /\bRabat\b/i],
  ["Zejtun", /\b[ŻZ]ejtun\b/i], ["Qawra", /\bQawra\b/i], ["Bugibba", /\bBugibba\b/i],
  ["Marsaskala", /\bMarsaskala\b/i], ["Burmarrad", /\bBurmarrad\b/i],
  ["Ta' Qali", /\bTa'\s+Qali\b/i], ["Victoria", /\bVictoria\b/i], ["Gozo", /\bGozo\b/i],
];

/**
 * Malta localities with real address context (street / visit-us /
 * located-at), in order of appearance. Passing mentions ("clients
 * travel from Gozo", "near Sliema") are not addresses and never win
 * geography over an address (Elena Salon: Sliema/St Julian's, not Gozo).
 */
export function addressLocalitiesFromEvidence(text: string): string[] {
  const hits: Array<{ place: string; index: number }> = [];
  for (const [place, pattern] of MALTA_LOCALITY_VARIANTS) {
    for (const match of text.matchAll(new RegExp(pattern.source, "gi"))) {
      const index = match.index ?? 0;
      const before = text.slice(Math.max(0, index - 90), index);
      const after = text.slice(index, index + match[0].length + 45);
      // "from Gozo" / "near Sliema" directly before the place = passing.
      if (/\b(?:from|near|close to|travel(?:ling)? from|visiting from|delivery to|areas? served)\s*$/i.test(before)) continue;
      // Closed old site is not an address (Ta' Kris Sliema closed).
      if (/\bclosed\b/i.test(text.slice(index, index + match[0].length + 60))) continue;
      const addressContext = /\b(?:triq|street|road|avenue|address|visit us|find us|located at|based at|salon at|clinic at|shop at|store at|restaurant at)\b/i.test(before)
        || /\d+\s+[A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+){0,3},?\s*$/u.test(before)
        || /^[^,.;]{0,30},\s*Malta\b/i.test(after) && /\b(?:triq|street|road|avenue|address|visit us|located|based)\b/i.test(before);
      if (addressContext) hits.push({ place, index });
    }
  }
  // A locality named as closed anywhere is the old site, even when
  // other mentions lack the closed marker (Ta' Kris Sliema).
  const closedPlaces = new Set(MALTA_LOCALITY_VARIANTS
    .filter(([, pattern]) => new RegExp(`(?:${pattern.source})[^.;]{0,60}\\bclos(?:e|es|ed|ing)\\b`, "i").test(text))
    .map(([place]) => place));
  const liveHits = closedPlaces.size && hits.some((hit) => !closedPlaces.has(hit.place))
    ? hits.filter((hit) => !closedPlaces.has(hit.place)) : hits;
  const ordered = [...new Map(liveHits.sort((a, b) => a.index - b.index).map((hit) => [hit.place, hit.place])).values()];
  // Victoria is in Gozo: the town is the address, Gozo the island.
  return ordered.includes("Victoria") ? ordered.filter((place) => place !== "Gozo") : ordered;
}

export function formatAddressLocalities(localities: readonly string[]): string {
  if (localities.length === 1 && localities[0] === "Gozo") return "Gozo, Malta";
  const joined = localities.length > 1
    ? `${localities.slice(0, -1).join(", ")} and ${localities.at(-1)}` : localities[0] ?? "";
  return `${joined}, Malta`;
}

function cleanGeography(value: string, vocabulary: readonly string[]): string | undefined {
  const rawText = stripNoise(value); if (!rawText) return undefined;
  // Nav segments and repeated localities are scrape mess, not a place:
  // "Find Us, Locations, St Julian's, Malta, St Julian's" -> "St Julian's, Malta".
  const segments = [...new Map(rawText.split(",").map((part) => part.trim()).filter(Boolean)
    .filter((part) => !isNavActionItem(part) && !/^(?:find us|locations?|contact(?: us)?|directions|opening hours|address)$/i.test(part))
    .map((part) => [part.toLowerCase(), part] as const)).values()];
  const text = segments.length && segments.join(", ") !== rawText && !/multiple locations/i.test(rawText)
    ? segments.join(", ") : rawText;
  if (!text) return undefined;
  // Evidence listing 3+ Malta localities is multi-site, never single-site
  // (Frank Salt Mellieha / Saint James Burmarrad, Test9). Wrong-location
  // guard: never rewrite a value that itself names another country, and
  // never invent Malta from vocabulary alone when the value is elsewhere.
  const nonMaltaCountry = /\b(?:Netherlands|Nederland|Morocco|Maroc|United Kingdom|UK|England|Scotland|Wales|India|Italy|France|Spain|Germany|Ireland|Belgium|United States|USA|Australia)\b/i.test(text);
  // Address evidence beats a structured/passing locality: "Gozo, Malta"
  // with salon addresses in Sliema and St Julian's is Sliema/St Julian's.
  const addressLocalities = nonMaltaCountry ? [] : addressLocalitiesFromEvidence(vocabulary.join(" "));
  if (addressLocalities.length >= 1 && addressLocalities.length <= 2
    && /\b(?:malta|gozo)\b/i.test(text)) {
    const valueLocalities = MALTA_LOCALITY_VARIANTS
      .filter(([, pattern]) => pattern.test(text)).map(([place]) => place);
    const coversAll = addressLocalities.every((place) => valueLocalities.includes(place));
    // 1-2 address localities are the geography; passing mentions
    // ("from Gozo") must not expand it into multiple locations.
    if (!coversAll || !/online\s+(?:store|shop)\b/i.test(text)) {
      return addressLocalities.length >= 2
        ? `Malta (multiple locations: ${addressLocalities.join(", ")})`
        : formatAddressLocalities(addressLocalities);
    }
  }
  if (!nonMaltaCountry && !/multiple locations/i.test(text)
    && (/\b(?:malta|gozo)\b/i.test(text) || MALTA_PLACES.some((place) => new RegExp(`\\b${place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)))) {
    const haystack = vocabulary.join(" ");
    const found = MALTA_PLACES.filter((place, index, all) =>
      all.findIndex((x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "") === place.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) === index
      && new RegExp(`\\b${place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(haystack));
    const multi = addressLocalities.length >= 3 ? addressLocalities : found;
    if (multi.length >= 3 && /malta/i.test(`${text} ${haystack}`)) {
      return `Malta (multiple locations: ${multi.slice(0, 4).join(", ")})`;
    }
  }
  // Scraped suffix junk ("Valletta, Malta — online stone"): keep only a
  // real online-store/shop suffix, drop other em-dash tails.
  // Full street address from footer/contact/JSON-LD ("24 South Street,
  // Valletta", "214 Merchant Street, Valletta") reduces to its locality.
  if (/\b(?:triq|street|road|avenue|lane|drive|square|place)\b/i.test(text) && addressLocalities.length >= 1) {
    return formatAddressLocalities(addressLocalities.slice(0, 2));
  }
  const withoutSuffixJunk = text.replace(/\s*—\s*online\s+(?!store\b|shop\b).*$/i, "").trim();
  if (withoutSuffixJunk !== text) return withoutSuffixJunk;
  const vocabularyText = vocabulary.join(" ");
  // A restaurant's "order online" is takeaway, not an online store.
  const online = /\b(?:shop online|online store|delivery worldwide|ships? worldwide|e-?commerce)\b/i.test(vocabularyText)
    || (/\border online\b/i.test(vocabularyText)
      && !/\b(?:bakery|bistro|restaurant|caf[eé]|dining|menus?|takeaway|afternoon tea|sunday roast)\b/i.test(vocabularyText));
  // Full postal address -> service area (city, country), keep address as quote.
  if (/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/.test(text) || (text.match(/,/g) ?? []).length >= 3) {
    const parts = text.split(",").map((x) => x.trim()).filter(Boolean);
    const country = parts.find((x) => /^(?:UK|United Kingdom|England|Malta|Gozo|India|Italy|France|Spain|Germany|Ireland)$/i.test(x));
    const city = [...parts].reverse().find((x) => !isNavActionItem(x)
      && (/^[A-Z][a-z]+(?:\s[A-Z][a-z]+)?$/.test(x) || MALTA_PLACES.some((place) => place.toLowerCase() === x.toLowerCase()))
      && x.toLowerCase() !== country?.toLowerCase());
    if (city || country) return `${[city, country].filter(Boolean).join(", ")}${online ? " — online store" : ""}`;
  }
  return online && !/online/i.test(text) ? `${text} — online store` : text;
}

const GENERIC_OFFER_LABEL = /^(?:bags?|products?|items?|collections?|shop|range|goods)$/i;

function cleanOffers(value: string, productHint?: string, evidenceQuote?: string, evidenceText = ""): string | undefined {
  if (isHardNoiseText(value)) return undefined;
  const entries = value.replace(SOCIAL_URL, " ").split(/;\s+(?=(?:[A-Z£€$₹]|GBP|EUR|USD|INR|Price observed))/)
    .map((e) => e.replace(/\s+/g, " ").trim())
    // Nav/action/info segments glued to a real entry ("…; culture") drop out.
    .map((entry) => entry.split(/;\s*/).filter((segment) => segment && !isNavActionItem(segment)).join("; "))
    .filter(Boolean)
    // "(0)" count badges and truncated/negated fragments ("NIET …",
    // "… NIET", dangling "met") are not offers; drop, never relabel them.
    .filter((entry) => !/\(\s*0\s*\)/.test(entry) && !/^(?:niet|geen)\b/i.test(entry)
      && !/\bNIET\b[^)]*$/.test(entry.replace(/\([^)]*\)\s*$/, ""))
      && !/(?:…|\.\.\.)\s*(?:\([^)]*\))?\s*$/.test(entry)
      && !isNavActionItem(entry));
  const cleaned = entries.filter((entry) => !isNavLabelList(entry.split(/\s*[—–-]\s*(?=(?:GBP|EUR|USD|INR|£|€|\$|₹))/i)[0] ?? entry)).map((entry) => {
    // Source URL/host is provenance for the evidence quote, never publishable
    // field copy. Keep only concise channel + observed date.
    let text = entry
      .replace(/\(source:\s*[^)]+\)/gi, "")
      .replace(/\(source channel:\s*([^;]+);\s*observed\s*([0-9-]+)(?:;\s*https?:\/\/[^)]+)?\)/gi, "($1 · $2)")
      .replace(/\s+—\s+observed via\s+(\w+)\s+on\s+([0-9-]+)(?:,\s*source channel\s+\w+)?/gi, " ($1 · $2)")
      .replace(ANY_URL, "")
      .replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
    const fallbackName = () => namedProductBeforePrice(evidenceQuote ?? "")
      ?? (productHint && !GENERIC_OFFER_LABEL.test(productHint) ? stripOfferNamePrefix(productHint) : undefined);
    // "Jenny Verified Buyer The Mini Satchel — GBP …" / "New In … — GBP …":
    // the prefix is review/merchandising noise, never part of the offer name.
    const labelled = text.match(/^([^—–-]+?)\s*[—–-]\s*((?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,].*)$/i)
      ?? text.match(/^(.+?)\s+((?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,].*)$/i);
    if (labelled) {
      // Duration/from column labels ("MINUTES", "from from") are not
      // offers, priced or not; a real service keeps its name with the
      // duration tail stripped ("Blowdry 45 MINUTES from" -> "Blowdry").
      if (isJunkOfferItem(labelled[1]!.trim(), evidenceText)) return "";
      const label = stripOfferDurationTail(stripOfferNamePrefix(labelled[1]!.trim()));
      // A nav/action/info label is not an offer, priced or not
      // ("Order Online — EUR 1.00", "Finger Food Brochure N/A").
      if (isScraperJunkItem(label) || isNavActionItem(label) || isJunkOfferItem(label, evidenceText) || unevidencedContamination(label, evidenceText)) return "";
      const usable = label && !GENERIC_OFFER_LABEL.test(label) && !isReviewOrCollabText(label)
        && !/^(?:i|my|we)\b/i.test(label) ? label : undefined;
      text = `${usable ?? fallbackName() ?? "Price observed"} — ${labelled[2]}`;
    } else if (/^(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?[\d,]/i.test(text)) {
      text = `${fallbackName() ?? "Price observed"} — ${text}`;
    } else {
      // Discount / unpriced offer: still strip review/merchandising prefixes.
      if (isJunkOfferItem(text, evidenceText)) return "";
      // Drop nav-list fragment items ("& Experience") from a comma list,
      // keep the real items (Phoenicia offer regression).
      text = text.split(/,\s*/).filter((item) => item && !isScraperJunkItem(item) && !isNavActionItem(item) && !isJunkOfferItem(item, evidenceText) && !unevidencedContamination(item, evidenceText)).join(", ");
      if (!text) return "";
      text = stripOfferDurationTail(stripOfferNamePrefix(text));
      if (isNavActionItem(text) || isJunkOfferItem(text, evidenceText)) return "";
    }
    return text;
  }).filter(Boolean);
  const byOffer = new Map<string, string>();
  for (const entry of cleaned) {
    const key = entry.toLowerCase().replace(/^the\s+/, "").replace(/\s*\([^)]*\)\s*$/, "");
    const existing = byOffer.get(key);
    const date = entry.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
    const existingDate = existing?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
    if (!existing || date > existingDate) byOffer.set(key, entry);
  }
  return byOffer.size ? [...byOffer.values()].join("; ") : undefined;
}

/** Nearest capitalised product name before a price in evidence text. */
export function namedProductBeforePrice(text: string): string | undefined {
  const beforePrice = text.split(/(?:GBP|EUR|USD|INR|£|€|\$|₹)\s?\d/i)[0] ?? "";
  const candidates = [...beforePrice.matchAll(/\b((?:The\s+)?[A-Z][\p{L}'-]+(?:\s+(?:[A-Z][\p{L}'-]+|in|of|&)){1,5})\b/gu)]
    .map((m) => stripOfferNamePrefix(m[1]!.trim()).replace(/^(?:Shop|Bags?|Products?|Items?|Collections?)\s+/i, "").trim())
    .map((name) => stripOfferDurationTail(name))
    .filter((name) => name.split(" ").length >= 2 && !GENERIC_OFFER_LABEL.test(name) && !isJunkOfferItem(name)
      && !/\b(?:minutes?|mins?|duration)\b/i.test(name)
      && !/^(?:New In|Shop|Bestsellers?|Collections?|Verified Buyer)$/i.test(name)
      && !/\bverified\s+(?:buyer|review|purchase)\b/i.test(name) && !isReviewOrCollabText(name));
  return candidates.at(-1);
}

const FOOD_SIGNAL = /\b(?:bakery|bakeries|bistro|restaurant|caf[eé]|brasserie|patisserie|pâtisserie|dining|menus?|afternoon tea|sunday roast|brunch|takeaway|cuisine|diners?|ftira|rabbit|traditional maltese)\b/i;

export function cleanAudienceValue(value: string, signalText = "", evidenceText = ""): string | undefined {
  const salvaged = value.replace(/\s+with an?\s+(?:store|shop|outlet|location|website|studio|workshop)\b.*$/i, "").trim();
  const text = stripNoise((salvaged.length >= 12 ? salvaged : value).replace(/^read more\s*/i, ""));
  if (!text) return undefined;
  // Professional services beat mobility/retail leakage: an audit, tax
  // and advisory firm serves businesses and finance leaders, never
  // drivers and riders (Grant Thornton Malta).
  const professionalEvidence = `${signalText} ${evidenceText}`;
  if (hasProfessionalServicesEvidence(professionalEvidence)
    && (/\b(?:drivers?|riders?|vehicles?|mobility|diners?|guests?|travellers?|travelers?|shoppers?|fashion|patients?|students?|learners?|tourists?|visitors?|homeowners?|buyers?|sellers?|hotel stay|boutique hotel)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:businesses|finance leaders|companies|organisations|organizations|clients?|decision[- ]makers?|founders?|executives?)\b/i.test(text))) {
    const services = professionalServicesFromEvidence(professionalEvidence).slice(0, 3);
    const place = /\bmalta\b/i.test(professionalEvidence) ? " in Malta" : "";
    return `Businesses, finance leaders and decision-makers looking for ${services.length ? joinList(services) : "audit, tax and advisory services"}${place}`;
  }
  if (hasProfessionalServicesEvidence(professionalEvidence)
    && /\b(?:businesses|finance leaders|companies|clients?)\b/i.test(text)) return text;
  if (hasAutomotiveDealerEvidence(professionalEvidence)
    && (/\b(?:readers?|news|diners?|guests?|shoppers?|fashion|patients?|students?|hotel stay)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:drivers?|riders?|owners?|buyers?|customers?)\b/i.test(text))) {
    const place = /\bmalta\b/i.test(professionalEvidence) ? " in Malta" : "";
    const moto = /\b(?:motorcycles?|motorbikes?|ktm|husqvarna)\b/i.test(professionalEvidence);
    const cars = /\b(?:new cars?|hybrid|electric cars?)\b/i.test(professionalEvidence);
    const people = moto && cars ? "Drivers, riders and vehicle owners" : moto ? "Riders and motorcycle owners" : "Drivers and car buyers";
    return `${people} looking for new models, test drives and servicing${place}`;
  }
  if (hasCyclingEvidence(professionalEvidence)
    && (/\b(?:readers?|diners?|guests?|fashion|patients?|hotel stay|drivers?)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:cyclists?|riders?|families|customers?)\b/i.test(text))) {
    const place = /\bmalta\b/i.test(professionalEvidence) ? " in Malta" : "";
    return `Cyclists, families and riders looking for bikes, e-bikes and repair servicing${place}`;
  }
  // Education beats student-accommodation/hotel leakage: a language
  // school serves students and learners, not hotel guests (ESE Malta).
  const educationEvidence = `${signalText} ${evidenceText}`;
  if (hasEducationEvidence(educationEvidence)
    && (/\b(?:guests?|travellers?|travelers?|couples?|coupled|shoppers?|fashion|diners?|patients?|hotel stay|boutique hotel|buyers?|homeowners?)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:students?|learners?|pupils?|parents?)\b/i.test(text))) {
    const services = educationServicesFromEvidence(educationEvidence).slice(0, 3);
    const place = /\bmalta\b/i.test(educationEvidence) ? " in Malta" : "";
    return `Students and learners looking for ${services.length ? joinList(services.map((s) => s.toLowerCase())) : "courses and lessons"}${place}`;
  }
  // A valid student/learner audience on a school is final: later sector
  // rewrites (hotel guests) must not displace it.
  if (hasEducationEvidence(educationEvidence) && /\b(?:students?|learners?)\b/i.test(text)) return text;
  // Primary-business lock: a student/course audience leaked from a
  // secondary programme (restaurant/aquarium/dental) is rewritten to
  // the primary business's people, or unknown — never students as fact.
  const primaryBusiness = primaryNonEducationBusiness(educationEvidence);
  if (primaryBusiness && !hasExplicitEducationLabel(educationEvidence)
    && /\b(?:students?|learners?|pupils?|enrol\w*)\b/i.test(text)) {
    const place = /\bmalta\b/i.test(educationEvidence) ? " in Malta" : "";
    if (primaryBusiness === "restaurant") return `Diners, guests and visitors looking for food, menus and dining experiences${place}`;
    if (primaryBusiness === "attraction") return `Visitors and families looking for a day out and things to see${place}`;
    if (primaryBusiness === "clinic") return `Patients and families looking for trusted healthcare, treatments and clear guidance${place}`;
    return undefined;
  }
  const cleaningEvidence = `${signalText} ${evidenceText}`;
  if (hasCleaningEvidence(cleaningEvidence)
    && (/\b(?:buyers?|sellers?|guests?|travellers?|shoppers?|fashion|diners?|patients?|hotel stay|listings?)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:homeowners?|households?|businesses|landlords?|hosts?|residents?)\b/i.test(text))) {
    const place = /\bmalta\b/i.test(cleaningEvidence) ? " in Malta" : "";
    const segments = ["Homeowners and households"];
    if (/\b(?:commercial|office|business)/i.test(cleaningEvidence)) segments.push("businesses");
    if (/\b(?:airbnb|short[- ]let|holiday let)/i.test(cleaningEvidence)) segments.push("Airbnb and short-let hosts");
    else if (/\blandlords?\b/i.test(cleaningEvidence)) segments.push("landlords");
    return `${segments.join(", ")} looking for professional cleaning${place}`;
  }
  const realEstateEvidence = `${signalText} ${evidenceText}`;
  if (hasRealEstateEvidence(realEstateEvidence)
    && (/\b(?:guests?|travellers?|travelers?|couples?|shoppers?|fashion|diners?|patients?|hotel stay)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:buyers?|sellers?|landlords?|tenants?|homeowners?|investors?)\b/i.test(text))) {
    const place = /\bmalta\b/i.test(realEstateEvidence) ? " in Malta" : "";
    return `Buyers, sellers, landlords and tenants looking for property guidance and listings${place}`;
  }
  const diveEvidence = `${signalText} ${evidenceText}`;
  if (hasDiveEvidence(diveEvidence)
    && (/\b(?:hotel guests|guests?|travellers?|couples?|shoppers?|diners?|hotel stay|boutique hotel)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || !/\b(?:divers?|snorkellers?|beginners?|visitors?)\b/i.test(text))) {
    const place = /\bmalta\b/i.test(diveEvidence) ? " in Malta" : "";
    const beginners = /\b(?:try dives?|discover scuba|beginners?|open water)\b/i.test(diveEvidence);
    return `${beginners ? "Beginners, certified divers and visitors" : "Certified divers and visitors"} looking for dive courses, try dives and guided dives${place}`;
  }
  if (hasDiveEvidence(diveEvidence) && /\bdivers?\b/i.test(text)) return text;
  const hotelEvidence = `${signalText} ${evidenceText}`;
  if (!hasRealEstateEvidence(hotelEvidence) && !hasDiveEvidence(hotelEvidence) && hasHotelEvidence(hotelEvidence)
    && (/\b(?:shoppers?|fashion|dresses|collections?|gift buyers|homeware|diners?|patients?|clients?|members?|facials?|massage|beauty treatments?)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      // Resort evidence beats a boutique suggestion (Qawra Palace
      // Resort read as "boutique hotel guests", fresh 7ddd4ce).
      || (/\bresort\b/i.test(hotelEvidence) && /\bboutique\b/i.test(text))
      || !/\b(?:guests?|travellers?|travelers?|couples?|visitors?|families)\b/i.test(text))) {
    const place = /\bvalletta\b/i.test(hotelEvidence) ? " in Valletta" : /\bmalta\b/i.test(hotelEvidence) ? " in Malta" : "";
    // Boutique only when evidenced; resort/family evidence first.
    // OLD PATH DISABLED: every hotel audience was "boutique hotel stay".
    if (/\bresort\b/i.test(hotelEvidence)) return `Families, couples and leisure travellers looking for a resort stay${place}`;
    if (/\bboutique\b/i.test(hotelEvidence)) return `Guests, travellers and couples looking for a boutique hotel stay${place}`;
    return `Guests, travellers and couples looking for a hotel stay${place}`;
  }
  const fitnessEvidence = `${signalText} ${evidenceText}`;
  if (hasFitnessEvidence(fitnessEvidence)
    && (/\b(?:shoppers?|fashion|dresses|collections?|gift buyers|homeware|diners?|patients?)\b/i.test(text)
      || !isValidAudienceValue(text) || text.length > 90
      || (!/\b(?:clients?|members?)\b/i.test(text) && !/\b(?:women|men|locals?|beginners?)\b/i.test(text)))) {
    const services = fitnessServicesFromEvidence(fitnessEvidence).slice(0, 3);
    return `Clients and members looking for ${services.length ? joinList(services) : "personal training and coaching"}`;
  }
  const salonEvidence = `${signalText} ${evidenceText}`;
  if (hasSalonEvidence(salonEvidence) && !hasHotelEvidence(salonEvidence)
    && (/\b(?:shoppers?|fashion|dresses|collections?|gift buyers|homeware|diners?)\b/i.test(text)
      || !isValidAudienceValue(text)
      // Scraped about-sentence or a bare "Guests" salvaged from it:
      // the salon segment is clients and guests, not food salvage.
      || text.length > 90
      || (!/\bclients?\b/i.test(text) && !/\b(?:women|men|locals?|families)\b/i.test(text)))) {
    const services = salonServicesFromEvidence(salonEvidence).slice(0, 3);
    return `Clients and guests looking for ${services.length ? joinList(services) : "hair, beauty and aesthetic treatments"}`;
  }
  const food = FOOD_SIGNAL.test(`${text} ${signalText}`);
  // Raw page snippet -> clean audience phrase from the signals inside it.
  // A full scraped sentence that does not start with the people segment
  // ("A favourite for locals and tourists…", "Afternoon Tea is served…
  // for families and locals") is salvaged to the segment it names.
  const startsWithPeople = /^(?:diners?|guests?|customers?|shoppers?|visitors?|tourists?|families|locals?|women|men|buyers?|patients?|readers?|developers?|households?|couples?|professionals?|businesses|collectors?|enthusiasts?|owners?|tenants?|landlords?|sellers?|students?|learners?|teams?|riders?|drivers?|founders?|parents?|children|kids|foodies|residents?|neighbours?|neighbors?|clients?|members?|creators?|artists?|makers?|homeowners?|renters?|investors?|gift buyers|homeware shoppers|outdoor enthusiasts|independent|busy|local)\b/i.test(text);
  // Template audience phrases ("Product and engineering teams that
  // plan…", "People and businesses seeking…") are not scraped sentences:
  // only a finite-verb sentence that does not start with the segment is.
  const scrapedSentence = !startsWithPeople && text.split(" ").length >= 8
    && /\b(?:is|are|was|were|served|serves|delights|welcomes|offers|favourite|favorite)\b/i.test(text);
  if (/^(?:new arrivals|shop|discover|explore)\b/i.test(text) || text.length > 140 || !isValidAudienceValue(text) || scrapedSentence) {
    const signals: string[] = [];
    if (food) {
      // Food brands serve diners/guests; a gift/home mention in passing
      // must never become a gift/homeware audience (Manouche).
      if (/\bdiners?\b/i.test(text)) signals.push("diners");
      if (/\bguests?\b/i.test(text.replace(/\bguest rooms?\b/gi, " "))) signals.push("guests");
      if (/\bfamil(?:y|ies)\b/i.test(text)) signals.push("families");
      if (/\blocals?\b/i.test(text)) signals.push("locals");
      if (/\btourists?\b/i.test(text)) signals.push("tourists");
      else if (/\bvisitors?\b/i.test(text)) signals.push("visitors");
      if (/\bcustomers?\b/i.test(text)) signals.push("customers");
      return signals.length ? titleCaseList(signals) : undefined;
    }
    if (/\bwomen'?s?\b/i.test(text)) signals.push("women");
    if (/\bmen'?s?\b/i.test(text)) signals.push("men");
    if (/\bgift/i.test(text)) signals.push("gift buyers");
    if (/\bhome(?:ware)?\b/i.test(text)) signals.push("homeware shoppers");
    if (/\bvisitors?|tourists?\b/i.test(text)) signals.push("visitors");
    if (/\bfamil(?:y|ies)\b/i.test(text)) signals.push("families");
    const product = text.match(/\b(leather bags|handbags|satchels|glassware|womenswear|menswear|collections?)\b/i)?.[1]?.toLowerCase();
    if (signals.length && product) return `Shoppers looking for ${product}${signals.includes("women") ? ", especially women" : ""}`;
    if (signals.length) return titleCaseList(signals);
    return undefined; // unknown stays unknown
  }
  // Wrong-sector audience for a food brand is not clean evidence.
  if (food && /\b(?:gift buyers|homeware shoppers)\b/i.test(text)
    && !/\b(?:diners?|guests?|families|locals|visitors?)\b/i.test(text)) return undefined;
  // Sector defaults in an audience phrase need source evidence too
  // ("looking for bakery, bistro and seasonal menu experiences").
  const cleaned = stripUnevidencedSectorDefaults(text, evidenceText);
  return isValidAudienceValue(cleaned) ? cleaned : undefined;
}

function titleCaseList(items: string[]): string {
  const joined = items.join(", ");
  return joined[0]!.toUpperCase() + joined.slice(1);
}

function joinList(items: string[]): string {
  const list = items.slice(0, 3);
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] ?? "";
}

/**
 * Description from evidenced facts, never an SEO-title tautology
 * ("Leather Satchels & Handbags Handcrafted in the UK. Shop leather
 * satchels…"). Heritage / handmade-in / since appear only when evidenced.
 */
export function cleanDescription(
  value: string,
  context: { brandName?: string; pageTitle?: string; signalText?: string; productItems?: string[] } = {},
): string | undefined {
  const text = stripNoise(stripOfferNamePrefix(value));
  if (!text) return undefined;
  const facts = evidencedFacts(`${value} ${context.pageTitle ?? ""} ${context.signalText ?? ""}`);
  const title = context.pageTitle?.trim();
  const seoTautology = Boolean(title && title.length > 30 && text.toLowerCase().includes(title.toLowerCase()))
    || /^(?:shop|buy|discover|explore)\b/i.test(value.trim())
    || /\b(?:provides the products and services on its website|products or services described)\b/i.test(text)
    || /\.\s*(?:shop|buy|discover|explore)\b/i.test(text)
    || /^(?:leather\s+)?(?:satchels?|handbags?|bags?|glassware|womenswear|dresses)\b[^.]{0,60}\b(?:handcrafted|handmade|designed)\s+in\b/i.test(text);
  const brand = context.brandName;
  const categories = (context.productItems ?? []).filter((i) => !/\bcollection\b/i.test(i));
  const productPhrase = categories.length
    ? joinList(categories.slice(0, 3).map((i) => (/^[A-Z]/.test(i) && !CATEGORY_ITEM.test(i) ? i : i.toLowerCase())))
    : undefined;
  if (seoTautology) {
    if (!brand || !productPhrase) return undefined;
    const heritageClause = facts.heritage && facts.heritage !== "heritage" ? ` with ${facts.heritage}` : "";
    const lead = facts.heritage === "heritage" ? `${brand} is a heritage brand making ${productPhrase}`
      : `${brand} makes ${productPhrase}${heritageClause}`;
    const clauses = [facts.material ? `in ${facts.material}` : "", facts.craftPlace ?? "", facts.since ?? "",
      facts.familyRun ? "family-run" : ""].filter(Boolean);
    return `${lead}${clauses.length ? `, ${clauses.join(", ")}` : ""}.`;
  }
  // Usable description: drop any shop sentence, append evidenced facts it lacks.
  let kept = text.split(/(?<=[.!?])\s+/).filter((s) => !/^(?:shop|buy|discover|explore)\b/i.test(s.trim())).join(" ").trim();
  if (!kept) return undefined;
  const missing = [facts.craftPlace, facts.since].filter((fact): fact is string =>
    fact !== undefined && !kept.toLowerCase().includes(fact.toLowerCase()));
  if (missing.length && kept.length <= 220) kept = `${kept.replace(/[.\s]+$/, "")}, ${missing.join(", ")}.`;
  return kept;
}

const GENERIC_SIGNATURE = /^(?:shop|buy|discover|explore|welcome to|official (?:site|store)|home of)\b/i;

/** Specific signature phrase from evidenced signals, if one exists. */
export function specificSignature(signalText: string): string | undefined {
  const slogan = signalText.match(/\b(?:crafted|designed|made|built) to (?:last|stand out|be kept|be gifted)(?:,\s*(?:crafted|designed|made) to (?:last|stand out|be kept|be gifted))?/i)?.[0];
  if (slogan) return slogan[0]!.toUpperCase() + slogan.slice(1);
  const facts = evidencedFacts(signalText);
  if (facts.craftPlace) return facts.craftPlace[0]!.toUpperCase() + facts.craftPlace.slice(1);
  if (facts.heritage && facts.heritage !== "heritage") return facts.heritage[0]!.toUpperCase() + facts.heritage.slice(1);
  return undefined;
}

function cleanSignature(value: string, signalText = ""): string | undefined {
  const parts = value.split(";")
    .filter((part) => !GENERIC_SIGNATURE.test(part.trim()))
    .map((part) => stripNoise(stripOfferNamePrefix(part)))
    .filter((part): part is string => Boolean(part))
    .filter((part) => !isReviewOrCollabText(part) && !isMenuNavHeading(part)
      && !/\b(?:safe place|delivery|checkout|returns?|shipping|shop now|buy now)\b/i.test(part));
  if (parts.length) return [...new Set(parts.map((part) => part.toLowerCase()))]
    .map((lower) => parts.find((part) => part.toLowerCase() === lower)!).slice(0, 3).join("; ");
  // Shop/generic signature: replace with a specific evidenced phrase or unknown.
  return specificSignature(signalText);
}

const BOUNDARY_CLAIM = /\b(?:best|leading|original|first|only|number one|#1|guaranteed|handcrafted in|handmade in|hand-stitched in|made in|designed in|since (?:18|19|20)\d{2}|founded|established|heritage|family[- ]run)\b/i;

const FOREIGN_CLAIM_PLACES = [
  "Soho", "Mayfair", "Chelsea", "Kensington", "Shoreditch", "Camden", "Notting Hill",
  "Brooklyn", "Manhattan", "Beverly Hills", "Hollywood", "Dubai", "Marina Bay",
];

/**
 * A claim phrase that is a fragment ("only 15", "only 15 minutes from…",
 * a bare price) or anchored to a foreign place with no address evidence
 * there ("best hair salon in Soho" on a Malta salon) is scrape leakage,
 * not a claim to verify. A corroborated local claim ("first … in
 * Sliema", with Sliema address evidence) is kept.
 */
export function isJunkClaimPhrase(phrase: string, evidenceText = ""): boolean {
  const text = phrase.replace(/\s+/g, " ").trim().replace(/[.;]+$/, "");
  if (!text || isTruncatedClaim(text)) return true;
  // Shared claims-garble set (r2): concatenated phrase token
  // ("BlackNovember") or truncated final token ("…proces") is
  // junk as stored; boundaryClaimPhrases repairs the former
  // before this check, so a repaired phrase can still survive.
  if (isGarbleClaimPhrase(text)) return true;
  // Contact-form labels are not claims ("best days or times (optional)
  // anything else?", "only on you", bare "only" — Move Better Studio).
  if (/\(optional\)|\banything else\b|\bbest (?:days?|times?|time to contact)\b|\bpreferred (?:days?|times?|contact)\b|\bonly on you\b|^(?:the\s+)?only$/i.test(text)) return true;
  // A since/founded year must be in the source evidence: Perry says
  // since 1981, a scraped "since 2004" claim is leakage, not a fact.
  const sinceYear = text.match(/\b(?:since|founded in|established in|est\.?)\s+((?:18|19|20)\d{2})\b/i)?.[1];
  if (sinceYear && evidenceText && !new RegExp(`\\b(?:since|founded in|established in|est\\.?)\\s+${sinceYear}\\b`, "i").test(evidenceText)) return true;
  if (/\?$/.test(text) && /\b(?:best|only|first)\b/i.test(text)) return true;
  if (/\b(?:best|leading|original|first|only)\b[^.]{0,30}\b(?:sushi|brunch)\b/i.test(text)
    && !/\b(?:sushi|brunch)\b[^.]{0,60}\b(?:menu|served|serves|daily)\b|\b(?:menu|served|serves)\b[^.]{0,60}\b(?:sushi|brunch)\b/i.test(evidenceText)) return true;
  // Fragment: superlative + bare number / duration / price, nothing else.
  if (/^(?:the\s+)?(?:only|first|best|leading|original|number one|#1)\s+(?:€|£|\$|eur|gbp|usd)?\s?\d+(?:\.\d+)?\s*(?:minutes?|mins?|hours?|hrs?|%|euros?|pounds?)?$/i.test(text)) return true;
  // Travel-time / price fragments are not boundary claims.
  if (/\bonly\s+\d+\s*(?:minutes?|mins?|hours?|hrs?)\b/i.test(text)) return true;
  if (/^(?:the\s+)?only\s+(?:from\s+)?(?:€|£|\$|eur|gbp|usd)\s?\d/i.test(text)) return true;
  const evidence = evidenceText || text;
  for (const place of FOREIGN_CLAIM_PLACES) {
    if (!new RegExp(`\\b${place}\\b`, "i").test(text)) continue;
    const addressThere = new RegExp(
      `(?:triq|street|road|avenue|address|visit us|located (?:at|in)|based (?:at|in)|salon (?:at|in)|shop (?:at|in))[^.]{0,70}\\b${place}\\b`, "i").test(evidence);
    if (!addressThere) return true;
  }
  // "best … in <Place>" where the place occurs only inside this claim
  // and is not a Malta locality: uncorroborated foreign leakage.
  const placeMatch = text.match(/\bin\s+([A-Z][\p{L}'-]+(?:\s+[A-Z][\p{L}'-]+)?)\s*$/u);
  if (placeMatch && evidenceText) {
    const place = placeMatch[1]!;
    const isMalta = MALTA_LOCALITY_VARIANTS.some(([, pattern]) => pattern.test(place))
      || /^(?:malta|gozo)$/i.test(place);
    const occurrences = evidenceText.match(new RegExp(`\\b${place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"))?.length ?? 0;
    if (!isMalta && occurrences <= 1) return true;
  }
  return false;
}

/** Concise evidenced claim phrases that need owner proof before repeating. */
export function boundaryClaimPhrases(rawText: string, evidenceText = rawText): string[] {
  // Deterministic garble repair first: "BlackNovember" claims
  // become "Black November" instead of dropping or rendering glued.
  const text = repairGarbleText(rawText);
  const facts = evidencedFacts(text);
  const phrases: string[] = [];
  if (facts.craftPlace) phrases.push(facts.craftPlace);
  if (facts.since && (!evidenceText || evidenceText === text || new RegExp(facts.since.replace(" ", "\\s+"), "i").test(evidenceText))) phrases.push(facts.since);
  if (facts.familyRun) phrases.push("family-run");
  for (const match of text.matchAll(/\b(?:the\s+)?(original|first|only|best|leading|number one|#1|guaranteed)\b[^,.;]{0,48}/gi)) {
    let phrase = match[0].trim().replace(/\s+(?:shop|buy|online).*$/i, "");
    // Capture cut mid-word by the length cap: drop the partial word.
    const after = text[(match.index ?? 0) + match[0].length] ?? "";
    if (/[\p{L}\p{N}]/u.test(after)) phrase = phrase.replace(/\s+\S*$/, "");
    // Strip dangling function words so a claim never ends mid-phrase.
    while (/\b(?:and|or|the|of|to|with|for|a|an|in|on|are|is|by|from|that|which)$/i.test(phrase)) {
      phrase = phrase.replace(/\s+\S+$/, "").trim();
    }
    if (/\(optional\)|anything else|best (?:days|times)/i.test(phrase)) continue;
    if (phrase.split(" ").length <= 8 && !isTruncatedClaim(phrase) && !isJunkClaimPhrase(phrase, evidenceText) && !isReviewOrCollabText(phrase)) {
      phrases.push(phrase.toLowerCase());
    }
  }
  return dedupeClaimPhrases(phrases).slice(0, 4);
}

function cleanBoundaries(value: string, pageTitle?: string, evidenceText = ""): string | undefined {
  // A claim buried in structured-data/social noise is not recoverable.
  if (isHardNoiseText(value)) return undefined;
  const text = stripNoise(stripOfferNamePrefix(
    repairGarbleText(value.replace(/^verify before repeating:\s*/i, ""))));
  if (!text || isReviewOrCollabText(text)) return undefined;
  // No evidenced claim -> unknown, never a manufactured boundary.
  if (!BOUNDARY_CLAIM.test(text)) return undefined;
  const isSeoTitle = Boolean(pageTitle && text.toLowerCase().includes(pageTitle.toLowerCase()))
    || /^(?:shop|buy|discover|explore)\b/i.test(text) || text.length > 180;
  if (isSeoTitle) {
    const phrases = boundaryClaimPhrases(text, evidenceText || text);
    return phrases.length ? `Verify before repeating: ${phrases.join("; ")}` : undefined;
  }
  // Semicolon claim lists: dedupe and drop truncated / fragment /
  // foreign-place claims, keeping corroborated local ones.
  if (text.includes(";")) {
    const phrases = dedupeClaimPhrases(text.split(";").map((part) => part.trim())
      .filter((phrase) => !isJunkClaimPhrase(phrase, evidenceText || text)));
    return phrases.length ? `Verify before repeating: ${phrases.join("; ")}` : undefined;
  }
  const claim = text.split(/(?<=[.!?])\s/)[0]!.trim();
  if (isNoiseText(claim) || isTruncatedClaim(claim) || isJunkClaimPhrase(claim, evidenceText || text)) return undefined;
  return `Verify before repeating: ${claim.replace(/[.\s]+$/, "")}`;
}

const GENERIC_VOICE = /^(?:clear|warm|friendly|helpful|useful|approachable|engaging)(?:[,\s]+(?:and\s+)?(?:clear|warm|friendly|helpful|useful|audience-focused|approachable|engaging))*[.\s]*$/i;

/** Voice must be brand-specific; generic/shop voice is rewritten or unknown. */
export function cleanVoiceTone(value: string, signalText: string, productHint?: string, evidenceText = ""): string | undefined {
  const rawText = stripNoise(stripOfferNamePrefix(value));
  if (!rawText) return undefined;
  // Voice is never centred on a junk noun or an unevidenced sector
  // default ("centred on baker", Ta' Nenu): drop that clause, keep the rest.
  const centredJunk = /,?\s*centred on (?:baker|bakers|entertainment|pastries|email|phone|contact|login|the website)\b[^.,;]*/i;
  const centredDefault = unevidencedSectorDefaults(rawText, evidenceText).length
    ? /,?\s*centred on (?:afternoon tea|sunday roast|bakery|bistro)\b[^.,;]*/i : undefined;
  const text = rawText.replace(centredJunk, "").replace(centredDefault ?? /$^/, "")
    .replace(/\s+/g, " ").replace(/[,;\s]+$/, "").trim();
  if (!text) return undefined;
  if (hasProfessionalServicesEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:expert|trusted)\b/i.test(text)
      && !/\b(?:food-led|fashion-led|craft-led|hospitality-led|guest stays|drivers?|riders?|mobility|centred on (?:services|products|collections))\b/i.test(text)) return text;
    return "Expert, trusted and clear, centred on practical guidance for businesses and finance leaders";
  }
  // Car/specification tone junk on a real-estate brand (fresh proof:
  // "specification-led, centred on models, ownership and servicing"
  // survived offer correction): property evidence wins, automotive
  // tone terms never pass for a non-automotive brand.
  if (hasRealEstateEvidence(`${signalText} ${evidenceText}`)
    && /\b(?:specification-led|models, ownership|ownership and servicing|vehicle servicing|test drives?)\b/i.test(text)) {
    return "Trusted, local and property-led, centred on buyers, sellers, landlords and tenants";
  }
  if (hasAutomotiveDealerEvidence(`${signalText} ${evidenceText}`) && !hasRealEstateEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:knowledgeable|expert|trusted)\b/i.test(text) && !/\b(?:food-led|fashion-led|craft-led|guest stays|news readers)\b/i.test(text)) return text;
    return "Knowledgeable, trusted and clear, centred on models, ownership and servicing";
  }
  if (hasCyclingEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:passionate|knowledgeable|trusted)\b/i.test(text) && !/\b(?:food-led|fashion-led|guest stays)\b/i.test(text)) return text;
    return "Passionate, knowledgeable and helpful, centred on bikes, fitting and repairs";
  }
  if (hasEducationEvidence(`${signalText} ${evidenceText}`)
    && !primaryNonEducationBusiness(`${signalText} ${evidenceText}`)) {
    if (/\blearning-led\b/i.test(text)
      && !/\b(?:hospitality-led|food-led|fashion-led|guest stays)\b/i.test(text)) return text;
    return "Warm, encouraging and learning-led, centred on students, teachers and course outcomes";
  }
  if (hasCleaningEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:reliable|thorough|home-led|service-led)\b/i.test(text)
      && !/\b(?:property-led|hospitality-led|food-led|fashion-led|guest stays|listings?)\b/i.test(text)) return text;
    return "Reliable, thorough and service-led, centred on spotless homes and workplaces";
  }
  if (hasRealEstateEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:trusted|local|property-led)\b/i.test(text)
      && !/\b(?:hospitality-led|food-led|craft-led|fashion-led|guest stays)\b/i.test(text)) return text;
    const since = evidencedFacts(evidenceText).since ?? evidencedFacts(signalText).since;
    return `Trusted, local and property-led, centred on buyers, sellers, landlords and tenants${since ? `, ${since}` : ""}`;
  }
  if (hasDiveEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:adventurous|experienced|passionate|knowledgeable)\b/i.test(text)
      && !/\b(?:hospitality-led|guest stays|food-led|fashion-led)\b/i.test(text)) return text;
    return "Adventurous, experienced and safety-led, centred on dive courses, guided dives and underwater Malta";
  }
  if (hasHotelEvidence(`${signalText} ${evidenceText}`)) {
    if (/\b(?:warm|welcoming|hospitality-led)\b/i.test(text)
      && !/\b(?:food-led|craft-led|fashion-led|style-led|centred on (?:brunch|sushi|services|products|collections))\b/i.test(text)) return text;
    return "Warm, welcoming and hospitality-led, centred on guest stays and local experiences";
  }
  if (hasFitnessEvidence(`${signalText} ${evidenceText}`)
    && /\b(?:food-led|craft-led|fashion-led|style-led|centred on (?:services|products|collections))\b/i.test(text)) {
    return "Warm, encouraging and coaching-led, centred on training and progress";
  }
  // Salon voice is style/beauty-led, never craft/food/fashion-led and
  // never "centred on services" (Elena Salon).
  const salonEvidence = `${signalText} ${evidenceText}`;
  if (hasSalonEvidence(salonEvidence)) {
    const hair = /\bhair\b|\bblow[-\s]?dry\b/i.test(salonEvidence);
    if (/\b(?:style-led|beauty-led)\b/i.test(text)
      && !/\b(?:craft-led|food-led|fashion-led)\b/i.test(text)
      && !/\bcentred on services\b/i.test(text)) return text;
    return hair
      ? "Warm, polished and style-led, centred on hair and beauty treatments"
      : "Warm, polished and beauty-led, centred on beauty treatments";
  }
  // Fashion/retail signals beat a stray menu/resort word: food-led voice
  // on a boutique is sector leakage, rewrite lead to style-led.
  const retailSignal = /\b(?:boutique|womenswear|menswear|resort wear|dresses|clothing|fashion|jewellery|jewelry|scarves|silk|linen|cashmere)\b/i.test(signalText);
  const foodVenue = /\b(?:restaurants?|bakery|bakeries|bistros?|caf[eé]s?|dining room|book a table|afternoon tea|sunday roast|cuisine)\b/i.test(signalText);
  if (/\bfood-led\b/i.test(text) && retailSignal && !foodVenue) {
    return text.replace(/food-led/i, "style-led");
  }
  const generic = /^(?:shop|buy|discover|explore)\b/i.test(value.trim()) || GENERIC_VOICE.test(text)
    || /\b(?:join (?:our|the) team|join us|careers?|vacanc|hiring|cookie|consent)\b/i.test(text)
    || /\bcentred on (?:email|phone|contact|login|the website)\b/i.test(text)
    || /^(?:clear|warm)[^.]*(?:audience-focused|focused on (?:collections|styling|materials|care guidance)|helpful)/i.test(text)
    || /^(?:shop|buy|discover|explore)\b/i.test(text);
  if (!generic) return text;
  const facts = evidencedFacts(signalText);
  const craft = /\b(handcrafted|handmade|hand-stitched|craft|maker|glassblowing|lampwork)\b/i.test(signalText);
  const product = productHint && !GENERIC_OFFER_LABEL.test(productHint)
    && !isJunkOfferItem(productHint) && !/\b(?:afternoon tea|sunday roast|bakery|bistro)\b/i.test(productHint)
    ? productHint.toLowerCase() : undefined;
  if (!craft && !product && !facts.heritage && !FOOD_SIGNAL.test(signalText)) return undefined; // unknown stays unknown
  const food = FOOD_SIGNAL.test(signalText) && foodVenue
    && !/\b(?:glassware|glassblowing|pottery|ceramics|satchels?|handbags?|boutique|womenswear|resort wear|dresses)\b/i.test(signalText);
  const lead = food ? "Warm, welcoming and food-led"
    : facts.heritage ? "Heritage-led, warm and craft-focused"
    : craft ? "Warm, clear and craft-led" : "Warm and clear";
  const tail = [facts.craftPlace, facts.since].filter(Boolean).join(", ");
  return `${lead}${product ? `, centred on ${product.replace(/\bmaltese\b/gi, "Maltese")}` : ""}${tail ? ` ${tail}` : ""}`;
}

export function isReviewOrCollabText(value: string): boolean {
  return /\b(?:unfortunately|highly disappointed|very disappointed|worst experience|terrible service|best of tiktok|customer review|verified (?:buyer|review|purchase|customer)|reviewer|rated|stars?|collaboration|collab|in partnership with|\bi (?:love|bought|ordered|received|wear|use)\b|my (?:bag|order|purchase)|gifted|unboxing)\b/i.test(value)
    || /^[“"']/.test(value.trim());
}

function cleanVisualDirection(value: string, brandName?: string, domainToken?: string, evidenceText = ""): string | undefined {
  const text = stripNoise(value);
  if (!text) return undefined;
  // Unevidenced cross-sector imagery (bedroom/kitchen reviews on a
  // dental studio) is contamination, not visual direction.
  if (unevidencedContamination(text, evidenceText)) return undefined;
  if (/\b(?:bedrooms?|kitchens?)\b[^.]*\breviews?\b|\breviews?\b[^.]*\b(?:bedrooms?|kitchens?)\b/i.test(text)
    && !/\b(?:bedrooms?|kitchens?)\b/i.test(evidenceText)) return undefined;
  // Another brand's name in visual identity is leakage, not direction.
  if (crossBrandName(text, brandName, domainToken)) return undefined;
  // A shop tagline, customer review or collaboration post is not visual direction.
  if (/^shop\b/i.test(text) || /\bshop (?:online|now|the collection)\b/i.test(text)) return undefined;
  if (isReviewOrCollabText(text)) return undefined;
  // Misfiled company copy (history/awards/positioning) is not visual guidance.
  if (/\b(?:since (?:18|19|20)\d{2}|founded|established|family[- ]run|leading|award|heritage brand|our story)\b/i.test(text)
    && !/\b(?:close[- ]ups?|photograph|imagery|interior|walkthrough|colours?|colors?)\b/i.test(text)) return undefined;
  if (!/\b(?:close[- ]ups?|colours?|colors?|light|process|workshop|furnace|interior|booths?|prints?|glassblowing|photograph\w*|imagery|walkthroughs?|neighbourhood|neighborhood|spaces|teams? at work|explainers?|materials|maker|finished pieces|real use|detail|contrast|accents?|studio|minimal|direction)\b/i.test(text)) return undefined;
  return text;
}

function cleanPains(value: string, signalText = ""): string | undefined {
  const text = stripNoise(value)?.replace(/\bchoosing the light size\b/i, "Choosing the right size")
    .replace(/\blight size and fit\b/i, "right size and fit");
  if (!text) return undefined;
  // Mobility/retail pains on a professional-services firm are leakage.
  if (hasProfessionalServicesEvidence(signalText)
    && /\b(?:drivers?|riders?|vehicles?|mobility|size and fit|material|marks|scratches?|stains?)\b/i.test(text)) return undefined;
  // Retail material/size pains on a fitness brand are leakage; a fitness
  // pain needs fitness evidence (consistency/motivation/time), else unknown.
  if (hasFitnessEvidence(signalText)
    && /\b(?:material|marks|scratches?|stains?|size and fit|choosing the right size|care for)\b/i.test(text)) {
    if (/\b(?:consistency|motivation|staying on track)\b/i.test(signalText)) return "Staying consistent and motivated between sessions";
    if (/\b(?:busy|no time|fit (?:training|exercise) in)\b/i.test(signalText)) return "Finding time to train consistently";
    return undefined;
  }
  // A menu-item description is not a customer pain (Spicee Test9).
  const painSignal = /\b(?:too spicy|fragile|break|difficult|hard to choose|expensive|slow|queue|bland|worried|afraid|problem|complaint|disappointed|scratches?|stains?|which size|care for|too heavy|hurts|digs|waiting|delay)\b/i.test(text);
  if (!painSignal && /\b(?:served with|cooked in|garnished|ingredients?|sauce|rice|curry|dish|menu)\b/i.test(text)) return undefined;
  if (!painSignal && text.length > 90) return undefined;
  return text;
}

function cleanLanguage(value: string, signalText: string): string | undefined {
  const text = stripNoise(value);
  if (!text) return undefined;
  // Malta evidence beats a declared en-US (Saint James Test9).
  if (/^(?:en[-_]us|english \(us\))$/i.test(text) && /\b(?:malta|gozo|birkirkara|sliema|valletta|burmarrad|mellieha|san gwann)\b|\.mt\b/i.test(signalText)) {
    return "English (Malta)";
  }
  if (/^en[-_]mt$/i.test(text)) return "English (Malta)";
  if (/^en[-_]gb$/i.test(text)) return "English (UK)";
  if (/^en[-_]us$/i.test(text)) return "English (US)";
  return text;
}

function cleanObjective(value: string, evidenceQuote?: string, signalText = ""): string | undefined {
  let text = stripNoise(value);
  if (!text) return undefined;
  const evidence = evidenceQuote ?? "";
  // A restaurant objective is tables/orders, never the retail template —
  // even when "handmade" made the scraper classify it as craft/fashion.
  const signals = `${signalText} ${evidence}`;
  if (hasProfessionalServicesEvidence(signals)
    && (/\b(?:fill tables|sell (?:products )?online|takeaway|dining|book sessions|book direct stays|guest stays|book appointments|enquiries and viewings|drivers?|riders?|mobility|vehicles?)\b/i.test(text)
      || !/\b(?:enquir\w*|leads?|authority|clients?|businesses)\b/i.test(text))) {
    return PROFESSIONAL_OBJECTIVE;
  }
  if (hasEducationEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining|book sessions|book direct stays|guest stays|book appointments|enquiries and viewings)\b/i.test(text)) {
    return EDUCATION_OBJECTIVE;
  }
  if (hasCleaningEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining|book sessions|book direct stays|guest stays|enquiries(?: and viewings)?|buyers?|sellers?|listings?)\b/i.test(text)) {
    return CLEANING_OBJECTIVE;
  }
  if (hasRealEstateEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining|book appointments|book sessions|book direct stays|guest stays)\b/i.test(text)) {
    return REAL_ESTATE_OBJECTIVE;
  }
  if (hasDiveEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining|book appointments|book sessions|book direct stays|guest stays)\b/i.test(text)) {
    return DIVE_OBJECTIVE;
  }
  if (hasHotelEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining|book appointments|book sessions)\b/i.test(text)) {
    return HOTEL_OBJECTIVE;
  }
  if (hasFitnessEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining|book appointments)\b/i.test(text)) {
    return FITNESS_OBJECTIVE;
  }
  // A salon objective is appointments, never tables or online sales.
  if (hasSalonEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|takeaway|dining)\b/i.test(text)) {
    return "Book appointments";
  }
  if (hasAutomotiveDealerEvidence(signals)
    && /\b(?:fill tables|sell (?:products )?online|book appointments|book sessions|book direct stays|guest stays)\b/i.test(text)) return AUTOMOTIVE_OBJECTIVE;
  if (hasCyclingEvidence(signals)
    && /\b(?:fill tables|book appointments|book sessions|book direct stays|guest stays)\b/i.test(text)) return CYCLING_OBJECTIVE;
  const retailSignals = /\b(?:boutique|womenswear|menswear|resort wear|dresses|clothing|fashion|jewellery|jewelry|scarves|shop online|online store|collections?)\b/i.test(signals);
  const foodVenueSignals = /\b(?:restaurants?|bakery|bakeries|bistros?|caf[eé]s?|dining room|book a table|afternoon tea|sunday roast|cuisine|takeaway)\b/i.test(signals);
  if (/\bfill tables\b/i.test(text) && retailSignals && !foodVenueSignals) {
    text = "Sell products online";
  }
  if (/\bsell (?:products )?online\b/i.test(text)
    && /\b(?:restaurants?|caf[eé]s?|dining|menus?|takeaway|book a table|reservations?|diners?)\b/i.test(signals)
    && !/\b(?:online store|shop online|e-?commerce|merchandise shop)\b/i.test(signals)) {
    text = /\btakeaway|order/i.test(signals) ? "Fill tables and drive takeaway orders" : "Fill tables";
  }
  // Unsupported repeat/loyalty claims are stripped, not laundered by a price.
  if (/\brepeat\b/i.test(text) && !/\b(?:repeat|returning|loyalty|members?|subscri(?:be|ption))\b/i.test(evidence)) {
    text = text.replace(/\s+and grow repeat(?: local)? customers/i, "").replace(/\s+and grow repeat\b/i, "").trim();
  }
  if (/\bonline\b/i.test(text) && evidence && !/\b(?:online|shop|store|order|collections?|cart|checkout|GBP|EUR|£|€)\b/i.test(`${evidence} ${signals}`)) {
    text = text.replace(/\s+online/i, "").trim();
  }
  return text;
}

function cleanPositioning(value: string, brandName: string | undefined, evidenceText = "", sourceText = ""): string | undefined {
  let text = stripNoise(value);
  if (!text) return undefined;
  const differentiator = `${value} ${evidenceText}`.match(/\b(handcrafted|handmade|hand-stitched|made|designed|blown) in (the UK|UK|England|Malta|Italy|London)\b/i)
    ?? `${value} ${evidenceText}`.match(/\b(since \d{4}|family[- ]run|full-grain leather|vegetable-tanned leather)\b/i);
  // Page title used as the subject ("Leather Satchels … UK makes …").
  const verb = text.match(/^(.{20,}?)\s+(makes|provides|offers|creates|publishes|sells)\s+(.+)$/i);
  if (verb && brandName && verb[1]!.split(" ").length >= 5) {
    text = `${brandName} ${verb[2]!.toLowerCase()} ${verb[3]!}`;
  }
  if (differentiator && !text.toLowerCase().includes(differentiator[0].toLowerCase().replace(/^made/i, "handcrafted"))) {
    const phrase = differentiator[0].replace(/^Made in/i, "handcrafted in").replace(/^(Handcrafted|Handmade|Hand-stitched|Designed|Blown)/, (m) => m.toLowerCase());
    text = `${text.replace(/[.\s]+$/, "")}, ${phrase}.`;
  }
  // Restaurant evidence outranks a bakery/bistro label, and sector
  // defaults without source evidence are removed from the serving list
  // ("is a bakery serving afternoon tea" -> traditional Maltese
  // restaurant serving its evidenced dishes, Ta' Nenu). A craft bakery
  // & bistro with evidenced afternoon tea (Manouche) is untouched:
  // it has no restaurant evidence and the default is evidenced.
  // Fashion/craft/food positioning on a salon is sector leakage:
  // rewrite from the evidenced salon category and services.
  const professionalText = `${sourceText} ${evidenceText}`;
  if (hasProfessionalServicesEvidence(professionalText)
    && (/\b(?:drivers?|riders?|vehicles?|mobility|motorcycles?|hotel|guest stays|fashion|dresses|collections?|craft|handmade|homeware|estate agency|listings|restaurant|dining|menus?|sell products|products and services on its website)\b/i.test(text)
      || !/\b(?:audit|tax|advisory|accounting|legal|professional services|firm)\b/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ")))) {
    const services = professionalServicesFromEvidence(professionalText).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "audit, tax and advisory services";
    const category = (professionalCategoryFromEvidence(professionalText) ?? "Professional services firm").toLowerCase();
    const place = /\bmalta\b/i.test(professionalText) ? " in Malta" : "";
    return `${brandName ?? "The firm"} is ${/^[aeiou]/i.test(category) ? "an" : "a"} ${category}${place} offering ${list} for businesses and finance leaders.`;
  }
  if (hasProfessionalServicesEvidence(professionalText)
    && /\b(?:audit|tax|advisory|accounting|legal|professional services)\b/i.test(text)) return text;
  const educationText = `${sourceText} ${evidenceText}`;
  if (hasEducationEvidence(educationText)
    && (/\b(?:hotel|guest stays|fashion|dresses|collections?|craft|handmade|homeware|estate agency|listings|sell products|products and services on its website)\b/i.test(text)
      || !/\b(?:school|courses?|lessons?|students?|learners?|english|education)\b/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ")))) {
    const services = educationServicesFromEvidence(educationText).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "courses and lessons";
    const place = /\bst\.? julian/i.test(educationText) ? " in St Julian's, Malta" : /\bmalta\b/i.test(educationText) ? " in Malta" : "";
    return `${brandName ?? "The school"} is an ${(educationCategoryFromEvidence(educationText) ?? "school").toLowerCase()}${place} offering ${list} for students and learners.`;
  }
  if (hasEducationEvidence(educationText) && /\b(?:school|courses?|students?|learners?)\b/i.test(text)) return text;
  const cleaningText = `${sourceText} ${evidenceText}`;
  if (hasCleaningEvidence(cleaningText)
    && (/\b(?:estate agency|property guidance|listings|hotel|guest stays|fashion|dresses|collections?|craft|handmade|homeware|sell products|products and services on its website)\b/i.test(text)
      || !/\bclean/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ")))) {
    const services = cleaningServicesFromEvidence(cleaningText);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "professional cleaning";
    const place = /\bmalta\b/i.test(cleaningText) ? " in Malta" : "";
    return `${brandName ?? "The company"} is a ${(cleaningCategoryFromEvidence(cleaningText) ?? "professional cleaning service").toLowerCase()}${place} offering ${list} for homeowners, businesses and hosts.`;
  }
  const realEstateText = `${sourceText} ${evidenceText}`;
  if (hasRealEstateEvidence(realEstateText)
    && (/\b(?:hotel|guest stays|fashion|dresses|collections?|craft|handmade|homeware|brunch|sushi|sell products|products and services on its website)\b/i.test(text)
      || !/\b(?:estate agency|property|properties|buyers?|sellers?|lettings?)\b/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ")))) {
    const services = realEstateServicesFromEvidence(realEstateText);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "residential sales and lettings";
    const since = evidencedFacts(evidenceText).since ?? evidencedFacts(sourceText).since;
    const place = /\bmalta\b/i.test(realEstateText) ? " in Malta" : "";
    return `${brandName ?? "The agency"} is a ${(realEstateCategoryFromEvidence(realEstateText) ?? "estate agency").toLowerCase()}${place} offering ${list} for buyers, sellers, landlords and tenants${since ? `, ${since}` : ""}.`;
  }
  const diveText = `${sourceText} ${evidenceText}`;
  if (hasDiveEvidence(diveText)
    && (/\b(?:hotel|guest stays|fashion|dresses|collections?|craft|handmade|homeware|brunch|sushi|sell products|products and services on its website)\b/i.test(text)
      || !/\b(?:dive|diving|scuba|PADI|underwater)\b/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ")))) {
    const services = diveServicesFromEvidence(diveText).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "dive courses and guided dives";
    const place = /\bmalta\b/i.test(diveText) ? " in Malta" : "";
    return `${brandName ?? "The dive centre"} is a ${(diveCategoryFromEvidence(diveText) ?? "dive centre").toLowerCase()}${place} offering ${list} for beginners and certified divers.`;
  }
  const salonText = `${sourceText} ${evidenceText}`;
  const salonCategory = salonCategoryFromEvidence(salonText);
  if (salonCategory && /hair|barber|nail|salon/i.test(salonCategory) && /\b(?:hotel|guest stays|boutique hotel|welcoming guests|fashion|dresses|collections?|craft|handmade|homeware|bakery|bistro|restaurant|dining|menus?)\b/i.test(text)
    && !/\b(?:salon|spa|barbershop|aesthetic clinic)\b/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " "))) {
    const services = salonServicesFromEvidence(salonText).slice(0, 4);
    const serviceList = services.length > 1
      ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "hair and beauty treatments";
    return `${brandName ?? "The salon"} is a ${salonCategory.toLowerCase()} offering ${serviceList} for clients and guests.`;
  }
  const hotelText = `${sourceText} ${evidenceText}`;
  const hotelSalonCategory = salonCategoryFromEvidence(hotelText);
  const primarySalonIdentity = hotelSalonCategory && /hair|barber|beauty salon/i.test(hotelSalonCategory)
    && /\b(?:hair salon|barbershop|beauty salon|hairdress\w*|blow[-\s]?dry)\b/i.test(hotelText);
  if (!primarySalonIdentity && hasHotelEvidence(hotelText)
    && (/\b(?:fashion|dresses|collections?|craft|handmade|homeware|brunch|sushi|sell products|products and services on its website)\b/i.test(text)
      || !/\b(?:hotel|suites?|rooms?|guests?|stay)\b/i.test(text.replace(new RegExp((brandName ?? "$^").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), " ")))) {
    const category = (hotelCategoryFromEvidence(hotelText) ?? "Hotel").toLowerCase();
    const suites = hotelText.match(/\b(nine|\d+)\s+suites?\b/i)?.[0]?.toLowerCase();
    const place = /\bvalletta\b/i.test(hotelText) ? " in Valletta" : /\bmalta\b/i.test(hotelText) ? " in Malta" : "";
    return `${brandName ?? "The hotel"} is a ${category}${suites ? ` with ${suites}` : ""}${place}, welcoming guests, travellers and couples.`;
  }
  const fitnessText = `${sourceText} ${evidenceText}`;
  if (hasFitnessEvidence(fitnessText)
    && (/\b(?:products and services on its website|fashion|dresses|collections?|craft|handmade|homeware|bakery|bistro|restaurant|dining|menus?|sell products)\b/i.test(text)
      || text.split(" ").length <= 8)) {
    const services = fitnessServicesFromEvidence(fitnessText).slice(0, 4);
    const list = services.length > 1 ? `${services.slice(0, -1).join(", ")} and ${services.at(-1)}` : services[0] ?? "personal training and coaching";
    const since = evidencedFacts(fitnessText).since;
    return `${brandName ?? "The studio"} is a ${(fitnessCategoryFromEvidence(fitnessText) ?? "fitness studio").toLowerCase()} offering ${list} for clients and members${since ? `, ${since}` : ""}.`;
  }
  const restaurantCategory = restaurantCategoryFromEvidence(`${sourceText} ${evidenceText}`);
  if (restaurantCategory && /\b(?:baker|bakery|bistro)\b/i.test(text) && !/\brestaurant\b/i.test(text)) {
    text = text.replace(/\b(?:craft\s+)?(?:bakery\s*&\s*bistro|bakery|bistro|baker)\b/gi, restaurantCategory.toLowerCase());
  }
  for (const phrase of ["afternoon tea", "sunday roast", "fresh bakes"]) {
    if (unevidencedSectorDefaults(text, sourceText).some((pattern) => pattern.test(phrase))) {
      text = text.replace(new RegExp(`\\b${phrase}\\b\\s*,\\s*`, "gi"), "")
        .replace(new RegExp(`,\\s*${phrase}\\b`, "gi"), "")
        .replace(new RegExp(`\\b${phrase}\\s+and\\s+`, "gi"), "")
        .replace(new RegExp(`\\s+and\\s+${phrase}\\b`, "gi"), "")
        .replace(new RegExp(`\\b${phrase}\\b`, "gi"), "");
    }
  }
  if (/\bserving\s+(?:for|\.|,|$)/i.test(text) || /\bserving\s*$/i.test(text)) {
    const dishes = ["traditional Maltese dishes", "ftira", "rabbit"]
      .filter((dish) => new RegExp(`\\b${dish}\\b`, "i").test(sourceText));
    text = dishes.length
      ? text.replace(/\bserving\b\s*/i, `serving ${dishes.join(", ")} `)
      : text.replace(/\s*\bserving\b\s*/i, " ");
  }
  text = text.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
  // Grammar: bare adjectives become nouns, lists get an Oxford-style join.
  text = text
    .replace(/\bcrossbody(?=\s*(?:,|and|\.|$))/gi, "crossbody bags")
    .replace(/\btote(?=\s*(?:,|and|\.|$))/gi, "tote bags")
    .replace(/,\s*([^,]+),\s*([^,]+?)\s+and\s+/g, ", $1, $2 and ")
    .replace(/\s+/g, " ").trim();
  // Positioning nav garble (fresh 1df7f11): a menu dump that no
  // sector rewrite salvaged is Unknown, never stored positioning —
  // gated like offer nav junk. OLD PATH DISABLED: cleanPositioning
  // returned the nav text verbatim with a full stop appended.
  if (isNavMenuGarble(text)) return undefined;
  if (!/[.!?]$/.test(text)) text += ".";
  return text;
}

/**
 * Category/sector from evidence, not a scraped occupation noun:
 * restaurant evidence beats "Baker"/"Bakery" (Ta' Nenu), while a craft
 * bakery & bistro without restaurant evidence keeps its label (Manouche).
 */
function cleanCategory(value: string, fieldKey: string, evidenceText: string): string | undefined {
  const text = stripNoise(value);
  if (!text) return undefined;
  const professionalCategory = professionalCategoryFromEvidence(evidenceText);
  if (professionalCategory) {
    if (fieldKey === "identity.sector" && !/professional services/i.test(text)) return PROFESSIONAL_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/audit|tax|advisory|accounting|legal|professional/i.test(text)) return professionalCategory;
    if (fieldKey === "identity.category" && !/\b(?:audit|tax|advisory|accounting|legal|law firm|professional services)\b/i.test(text)) return professionalCategory;
    return text; // firm evidence wins; never fall through to mobility/retail
  }
  // Primary-business lock: a School/Education label leaked from a
  // secondary programme is replaced by the primary business category.
  const primaryBusiness = primaryNonEducationBusiness(evidenceText);
  if (primaryBusiness && !hasExplicitEducationLabel(evidenceText)
    && /\b(?:school|education|students?|courses?)\b/i.test(text)) {
    if (primaryBusiness === "restaurant") {
      const restaurant = restaurantCategoryFromEvidence(evidenceText) ?? "Restaurant";
      return fieldKey === "identity.sector" ? "Restaurants / Hospitality" : restaurant;
    }
    if (primaryBusiness === "attraction") {
      const label = /\baquariums?\b/i.test(evidenceText) ? "Aquarium"
        : /\bzoos?\b/i.test(evidenceText) ? "Zoo" : /\bmuseums?\b/i.test(evidenceText) ? "Museum" : "Visitor attraction";
      return fieldKey === "identity.sector" ? "Hotels / Experiences" : label;
    }
    if (primaryBusiness === "clinic") {
      const label = /\bdental|dentists?\b/i.test(evidenceText) ? "Dental clinic" : "Clinic and healthcare";
      return fieldKey === "identity.sector" ? "Clinics / Healthcare" : label;
    }
    return undefined; // unknown beats a leaked school label
  }
  const educationCategory = educationCategoryFromEvidence(evidenceText);
  if (educationCategory) {
    if (fieldKey === "identity.sector" && !/education/i.test(text)) return EDUCATION_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/language|english|school|education/i.test(text)) return educationCategory;
    if (fieldKey === "identity.category" && !/\b(?:language school|english school|school|college|university)\b/i.test(text)) return educationCategory;
    return text; // school evidence wins; never fall through to hotel
  }
  const cleaningCategory = cleaningCategoryFromEvidence(evidenceText);
  if (cleaningCategory) {
    if (fieldKey === "identity.sector" && !/home services|cleaning/i.test(text)) return CLEANING_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/cleaning|home services/i.test(text)) return "Cleaning";
    if (fieldKey === "identity.category" && !/\bcleaning\b/i.test(text)) return cleaningCategory;
    return text;
  }
  const realEstateCategory = realEstateCategoryFromEvidence(evidenceText);
  if (realEstateCategory) {
    if (fieldKey === "identity.sector" && !/real estate/i.test(text)) return REAL_ESTATE_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/estate agency|property|lettings?/i.test(text)) return realEstateCategory;
    if (fieldKey === "identity.category" && !/\b(?:estate agency|estate agents?|real estate)\b/i.test(text)) return realEstateCategory;
    return text; // agency evidence wins; never fall through to hotel
  }
  const diveCategory = diveCategoryFromEvidence(evidenceText);
  if (diveCategory) {
    if (fieldKey === "identity.sector" && !/hotels?|experiences|diving/i.test(text)) return DIVE_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/dive|diving|scuba|PADI/i.test(text)) return diveCategory;
    if (fieldKey === "identity.category" && !/\b(?:dive cent(?:er|re)|diving|scuba|PADI)\b/i.test(text)) return diveCategory;
    return text; // dive evidence wins over hotel location
  }
  // Primary locks ahead of hotel/fashion/clinic leakage.
  const locks: Array<[RegExp,string,string]> = [
    [/\b(?:winery|vineyard|wine estate|winemaking)\b/i, "Winery", "Food & Drink / Winery"],
    [/\b(?:catamaran|boat (?:tour|trip|cruise))\b/i, "Catamaran day trip and boat tour", "Tourism / Experiences"],
    [/\b(?:veterinary (?:clinic|practice|hospital)|animal clinic|pet clinic)\b/i, "Veterinary clinic for pets", "Veterinary / Pet Care"],
    [/\b(?:fine jewellery|engagement rings|wedding bands)\b/i, "Fine jewellery boutique", "Retail / Jewellery"],
  ];
  for (const [pattern,label,sector] of locks) {
    if (pattern.test(evidenceText) && !pattern.test(text)) {
      // Only rewrite leaked neighbouring labels, not correct other labels
      // when evidence is a secondary mention on a hotel/fashion title.
      if (/\b(?:hotel|museum|fashion|glassware|clinic and healthcare|school)\b/i.test(text)
        || fieldKey === "identity.sector") return fieldKey === "identity.sector" ? sector : label;
    }
    if (pattern.test(evidenceText) && pattern.test(text)) return text;
  }
  const primarySalonCategory = salonCategoryFromEvidence(evidenceText);
  const primarySalon = primarySalonCategory && /hair|barber|beauty salon/i.test(primarySalonCategory)
    && /\b(?:hair salon|barbershop|beauty salon|hairdress\w*|blow[-\s]?dry)\b/i.test(evidenceText)
    ? primarySalonCategory : undefined;
  const hotelCategory = primarySalon ? undefined : hotelCategoryFromEvidence(evidenceText);
  if (hotelCategory) {
    if (fieldKey === "identity.sector" && !/hotels?|experiences/i.test(text)) return HOTEL_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/hotel|guesthouse|accommodation|resort/i.test(text)) return hotelCategory;
    if (fieldKey === "identity.category" && !/\b(?:hotel|guesthouse|bed and breakfast|aparthotel)\b/i.test(text)) return hotelCategory;
  }
  const fitnessCategory = fitnessCategoryFromEvidence(evidenceText);
  if (fitnessCategory) {
    if (fieldKey === "identity.sector" && !/fitness|coaching/i.test(text)) return FITNESS_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/personal training|pilates|yoga|gym|fitness|boxing/i.test(text)) return fitnessCategory;
    if (fieldKey === "identity.category" && !/\b(?:personal training|pilates|yoga|fitness|gym|boxing)\b/i.test(text)) return fitnessCategory;
  }
  // Salon service evidence beats a fashion/retail/craft/food label,
  // but never a hotel: spa/facial amenities on suites are secondary
  // (Domus Zamittello category was overwritten Hotel -> Beauty salon).
  const salonCategory = primarySalon ?? (hasHotelEvidence(evidenceText) ? undefined : salonCategoryFromEvidence(evidenceText));
  if (salonCategory) {
    if (fieldKey === "identity.sector" && !/salons?\s*\/\s*spas?|beauty/i.test(text)) return SALON_SECTOR_LABEL;
    if (fieldKey === "identity.subsector" && !/hair|beauty|aesthetic|salon|spa|barber/i.test(text)) {
      return salonCategory === "Hair & beauty salon" ? "Hair & beauty"
        : salonCategory === "Aesthetic clinic" ? "Aesthetics" : salonCategory;
    }
    if (fieldKey === "identity.category" && text.toLowerCase() !== salonCategory.toLowerCase()
      && !/\b(?:hair & beauty salon|hair salon|beauty salon|aesthetic clinic|barbershop|spa)\b/i.test(text)) {
      return salonCategory;
    }
  }
  const restaurant = restaurantCategoryFromEvidence(evidenceText);
  if (restaurant && /\b(?:baker|bakery|bistro)\b/i.test(text) && !/\brestaurant\b/i.test(text)) {
    return fieldKey === "identity.sector" ? "Restaurants / Hospitality" : restaurant;
  }
  if (/^bakers?$/i.test(text)) return undefined; // occupation, not a category
  return text;
}

export interface CleanupContext {
  brandName?: string;
  pageTitle?: string;
  vocabulary?: readonly string[];
  /** Source URLs, so a name matching the brand domain is not cross-brand. */
  sourceUrls?: readonly string[];
  /** Confirmed geography: its proper names are the brand's own. */
  geography?: string;
  /** Owner-confirmed field text: proper names in it are allowed. */
  confirmedText?: string;
  /** Own/Places identity names (identityNameAllowlist): display-name
   *  variants of this brand, never foreign (proof 8311d8a). */
  allowlist?: readonly string[];
}

/** Drop list segments carrying a foreign proper name, keeping the
 *  clean remainder ("Spa treatments, Ta' Cenc tours" on Kempinski
 *  -> "Spa treatments"). Undefined when nothing clean survives.
 *  A value with no foreign name returns unchanged. */
export function dropForeignNameSegments(
  value: string, brandName?: string, domainToken?: string,
  opts: CrossBrandNameOptions = {},
): string | undefined {
  if (!crossBrandName(value, brandName, domainToken, opts)) return value;
  const prefix = value.match(/^verify before repeating:\s*/i)?.[0] ?? "";
  const body = value.slice(prefix.length);
  for (const separator of ["; ", ", "]) {
    const parts = body.split(separator).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    const kept = parts.filter((part) =>
      !crossBrandName(part, brandName, domainToken, opts));
    if (kept.length && kept.length < parts.length) {
      const joined = kept.join(separator);
      if (!crossBrandName(joined, brandName, domainToken, opts))
        return `${prefix}${joined}`;
    }
  }
  return undefined;
}

function domainTokenFromUrls(urls: readonly string[] | undefined): string | undefined {
  for (const url of urls ?? []) {
    try {
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
      const token = host.split(".")[0];
      if (token && token.length >= 3) return token;
    } catch { /* not a URL */ }
  }
  return undefined;
}

/**
 * Clean every proposal: value rewritten, evidence sentence kept separate,
 * noise dropped, confidence normalised. Returns only usable proposals.
 */
export function cleanBrandFieldProposals(
  proposals: readonly BrandBrainProposal[],
  context: CleanupContext = {},
): BrandBrainProposal[] {
  const brandName = normaliseBrandName(context.brandName, context.pageTitle);
  const vocabulary = context.vocabulary ?? proposals.map((proposal) => proposal.value);
  // Source evidence only: proposal values themselves must not "evidence"
  // a sector default they injected (afternoon tea in the pillars value
  // is not evidence the brand serves afternoon tea).
  const evidenceText = context.vocabulary?.length ? context.vocabulary.join(" ") : "";
  const productHintRaw = proposals.find((x) => x.fieldKey === "identity.products-services")?.value ?? "";
  const productItems = cleanProductList(correctNearMissSpellings(productHintRaw, vocabulary, brandName), brandName, evidenceText)?.split(",").map((x) => x.trim()) ?? [];
  const productHint = (productItems.find((x) => /\b(?:satchels?|handbags?|glassware|vases|biryani|dresses|womenswear|menswear|blowdry|blow-dry|facials?|manicure|waxing)\b/i.test(x) && !/collection/i.test(x))
    ?? productItems.find((x) => !/collection/i.test(x) && !/^(?:bags?|products?|items?)$/i.test(x) && !isJunkOfferItem(x)))?.replace(/^(?:the\s+)/i, "");
  const signalText = `${context.pageTitle ?? ""} ` + proposals.map((x) => `${x.value} ${x.evidenceQuote ?? ""}`).join(" ") + " " + vocabulary.join(" ");
  const out: BrandBrainProposal[] = [];
  for (const proposal of proposals) {
    const rawValue = correctNearMissSpellings(proposal.value.replace(/\s+/g, " ").trim(), vocabulary, brandName);
    if (isPlaceholderBrandValue(rawValue)) {
      // Generic voice/description placeholders are rewritten from evidenced
      // signals when possible, else dropped (unknown) — never displayed as-is.
      if (proposal.fieldKey === "audience.primary") {
        const specific = cleanAudienceValue(rawValue, signalText, evidenceText);
        if (specific && !isPlaceholderBrandValue(specific)) {
          out.push({ ...proposal, value: specific, evidence: "inferred", confidence: "medium",
            evidenceQuote: proposal.evidenceQuote ?? rawValue });
        } else {
          // No evidenced segment: keep the honest gap, unlabelled.
          out.push({ ...proposal, evidenceQuote: undefined, confidence: undefined });
        }
        continue;
      }
      if (proposal.fieldKey === "positioning.value-proposition") {
        const specific = cleanPositioning(rawValue, brandName, `${context.pageTitle ?? ""} ${proposal.evidenceQuote ?? ""}`, evidenceText);
        if (specific && !isPlaceholderBrandValue(specific)) {
          out.push({ ...proposal, value: specific, evidence: "inferred", confidence: "medium",
            evidenceQuote: proposal.evidenceQuote ?? rawValue });
        } else {
          out.push({ ...proposal, evidenceQuote: undefined, confidence: undefined });
        }
        continue;
      }
      if (proposal.fieldKey === "voice.tone" || proposal.fieldKey === "identity.description") {
        const specific = proposal.fieldKey === "voice.tone"
          ? cleanVoiceTone(rawValue, signalText, productHint, evidenceText)
          : cleanDescription(rawValue, {
            ...(brandName ? { brandName } : {}), ...(context.pageTitle ? { pageTitle: context.pageTitle } : {}),
            signalText, productItems,
          });
        if (specific && specific !== rawValue && !isPlaceholderBrandValue(specific)) {
          out.push({
            ...proposal, value: specific, evidence: "inferred", confidence: "medium",
            evidenceQuote: specificSignature(signalText) ?? evidencedFacts(signalText).craftPlace,
          });
        }
        continue;
      }
      // Other placeholders survive only as unlabelled gaps handled by the
      // write gate; never attach an evidence quote or confidence to them.
      out.push({ ...proposal, evidenceQuote: undefined, confidence: undefined });
      continue;
    }
    let value: string | undefined;
    switch (proposal.fieldKey) {
      case "audience.primary": value = cleanAudienceValue(rawValue, signalText, evidenceText); break;
      case "identity.description": value = cleanDescription(rawValue, {
        ...(brandName ? { brandName } : {}), ...(context.pageTitle ? { pageTitle: context.pageTitle } : {}),
        signalText: `${signalText} ${proposal.evidenceQuote ?? ""}`, productItems,
      }); break;
      case "voice.vocabulary": value = cleanSignature(rawValue, signalText); break;
      case "boundaries.claims-to-avoid": value = cleanBoundaries(rawValue, context.pageTitle, evidenceText); break;
      case "content.competitors-watchlist": value = cleanCompetitors(rawValue, brandName); break;
      case "content.visual-direction":
      case "content.imagery-direction": value = cleanVisualDirection(rawValue, brandName, domainTokenFromUrls(context.sourceUrls), evidenceText || signalText); break;
      case "content.color-direction":
      case "content.typography-direction":
      case "content.logo-guidance":
        value = crossBrandName(rawValue, brandName, domainTokenFromUrls(context.sourceUrls))
          ? undefined : stripNoise(rawValue);
        break;
      case "positioning.value-proposition": value = cleanPositioning(rawValue, brandName, `${context.pageTitle ?? ""} ${proposal.evidenceQuote ?? ""}`, evidenceText); break;
      case "identity.category":
      case "identity.sector":
      case "identity.subsector": value = cleanCategory(rawValue, proposal.fieldKey,
        evidenceText || signalText.replace(/Restaurants?\s*\/\s*Hospitality|Restaurant, food and hospitality/gi, " ")); break;
      case "identity.products-services": value = cleanProductsServices(rawValue, brandName, evidenceText); break;
      case "content.terminology": {
        value = cleanProductList(rawValue, brandName, evidenceText);
        if (value) {
          // Exact spelling includes case: restore product/collection casing.
          const casing = new Map(productItems.map((item) => [item.toLowerCase(), item]));
          value = value.split(",").map((item) => casing.get(item.trim().toLowerCase()) ?? item.trim()).join(", ");
        }
        break;
      }
      case "goals.objectives": value = cleanObjective(rawValue, proposal.evidenceQuote, signalText); break;
      case "audience.motivations": value = cleanMotivations(rawValue); break;
      case "positioning.differentiation": value = cleanDifferentiation(rawValue); break;
      case "identity.geography": value = cleanGeography(rawValue, [signalText]); break;
      case "identity.language": value = cleanLanguage(rawValue, signalText); break;
      case "audience.pains": value = cleanPains(rawValue, signalText); break;
      case "identity.offers": value = cleanOffers(rawValue, productHint ? productHint[0]!.toUpperCase() + productHint.slice(1) : undefined, proposal.evidenceQuote ?? rawValue, evidenceText); break;
      case "voice.tone": value = cleanVoiceTone(rawValue, signalText, productHint, evidenceText); break;
      default: {
        // Fashion/craft/food pillar templates on a salon become salon
        // pillars/topics: services, results, behind the scenes.
        const professionalTopics = TOPIC_FIELDS.has(proposal.fieldKey) && hasProfessionalServicesEvidence(`${signalText} ${evidenceText}`)
          && (/\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|fashion|dresses|styling|listings|buying and renting|guest|hotel|rooms?|suites?|brand story|products or services|customer value|product guidance|vehicles?|mobility|driving|riding|ownership)\b/i.test(rawValue)
            || !/\b(?:expert|regulatory|guidance|businesses|audit|tax|advisory|accounting|legal|deadlines?|checklists?)\b/i.test(rawValue))
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? PROFESSIONAL_PILLARS : PROFESSIONAL_TOPICS)
          : undefined;
        const educationTopics = professionalTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasEducationEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|fashion|dresses|styling|listings|buying and renting|guest|hotel|rooms?|suites?|brand story)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? EDUCATION_PILLARS : EDUCATION_TOPICS)
          : undefined);
        const cleaningTopics = educationTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasCleaningEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|fashion|dresses|styling|listings|buying and renting|guest|hotel|rooms?|suites?)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? CLEANING_PILLARS : CLEANING_TOPICS)
          : undefined);
        const realEstateTopics = cleaningTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasRealEstateEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|fashion|dresses|styling|brunch|sushi|guest|hotel|rooms?|suites?)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? REAL_ESTATE_PILLARS : REAL_ESTATE_TOPICS)
          : undefined);
        const diveTopics = realEstateTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasDiveEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|afternoon tea|fashion|dresses|styling|brunch|sushi|brand story|guest|hotel|rooms?|suites?)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? DIVE_PILLARS : DIVE_TOPICS)
          : undefined);
        const hotelTopics = diveTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasHotelEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|afternoon tea|fashion|dresses|styling|brunch|sushi|brand story)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? HOTEL_PILLARS : HOTEL_TOPICS)
          : undefined);
        const fitnessTopics = hotelTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasFitnessEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|afternoon tea|fashion|dresses|brand story)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? FITNESS_PILLARS : FITNESS_TOPICS)
          : undefined);
        const salonTopics = fitnessTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey) && hasSalonEvidence(`${signalText} ${evidenceText}`)
          && /\b(?:collections?|materials|care guidance|maker|gifting|homeware|dining|menus?|afternoon tea|fashion|dresses)\b/i.test(rawValue)
          && !/\b(?:behind the scenes|treatment results)\b/i.test(rawValue)
          ? (proposal.fieldKey === "content.pillars" || proposal.fieldKey === "content.core-topics" ? SALON_PILLARS : SALON_TOPICS)
          : undefined);
        value = salonTopics ?? (TOPIC_FIELDS.has(proposal.fieldKey)
          ? stripUnevidencedSectorDefaults(dedupeTopics(rawValue), evidenceText) || undefined
          : stripNoise(rawValue));
        break;
      }
    }
    if (!value) continue; // unknown stays unknown
    // Food evidence outweighs generic craft/handmade wording: a bakery/
    // bistro is never a handmade-craft/homeware retailer (Manouche).
    // Concrete craft products (glassware, pottery…) keep the ambiguity.
    const vocabularyText = vocabulary.join(" ");
    if (FOOD_SIGNAL.test(vocabularyText)
      && !/\b(?:glassware|glassblowing|pottery|ceramics|satchels?|handbags?|womenswear|dresses|leather bags)\b/i.test(vocabularyText)) {
      if (["identity.category", "identity.sector", "identity.subsector"].includes(proposal.fieldKey)
        && /\b(?:handmade craft|craft producer|retail\s*\/\s*craft|homeware)\b/i.test(value)) continue;
      if (TOPIC_FIELDS.has(proposal.fieldKey)
        && /\b(?:maker process|choosing handmade|gifting|homeware|care guidance for (?:pieces|glassware))\b/i.test(value)) continue;
      if (proposal.fieldKey === "positioning.value-proposition"
        && /\b(?:keep and gift|homeware|handmade pieces people)\b/i.test(value)) continue;
    }
    // Generic retail template must not describe a clinic / agency / service.
    if (TOPIC_FIELDS.has(proposal.fieldKey)
      && /\b(?:show the store|featured products|shop the collection|new arrivals)\b/i.test(value)
      && /\b(?:hospital|clinic|healthcare|real estate|estate agency|properties|patients?)\b/i.test(signalText)) continue;
    // Raw page title is not a category.
    if (proposal.fieldKey === "identity.category" && context.pageTitle
      && (value === context.pageTitle || value.includes("|"))) continue;
    if (TOPIC_FIELDS.has(proposal.fieldKey)) value = stripUnevidencedSectorDefaults(dedupeTopics(value), evidenceText);
    if (!value) continue;
    // Never store a value truncated mid-word / mid-phrase: keep a
    // complete leading sentence, trim a dangling list tail, else drop.
    if (/(?:…|\.\.\.)\s*$/.test(value)) {
      const complete = value.match(/^[^.!?]*[.!?](?=\s|$)/)?.[0]?.trim();
      if (!complete || complete.length < 12) continue;
      value = complete;
    } else {
      while (/\b(?:and|or|the|of|to|with|for|a|an|in|on|are|is|by|from|that|which)\s*$/i.test(value)
        && value.split(" ").length > 3) {
        value = value.replace(/\s+\S+\s*$/, "").replace(/[,;\s]+$/, "").trim();
      }
    }
    if (!value) continue;
    if (hasFragmentTail(value)) {
      // Drop a truncated list tail ("..., The Art of Gi"); a truncated
      // sentence with no complete list remainder stays unknown.
      const items = value.split(/[,;]/).map((item) => item.trim()).filter(Boolean);
      const kept = items.filter((item) => !hasFragmentTail(item));
      if (items.length < 2 || kept.length === items.length || !kept.length) continue;
      value = kept.join(", ");
    }
    value = correctNearMissSpellings(value, vocabulary, brandName);
    if (brandName && context.pageTitle && value.includes(context.pageTitle)) {
      value = value.split(context.pageTitle).join(brandName);
    }
    /* Foreign proper-name gate (fresh 7457f5b r2): a capitalised
       multiword/apostrophe name that is not the brand, its domain,
       confirmed geography/text or a locality ("Ta' Cenc" on
       Kempinski) drops from products/offers/claims segment-wise
       and drops audience/geography whole. Competitors-watchlist
       is exempt: foreign names are its whole point. Localities
       ("St Julian's", "Ta' Xbiex", "Mellieha") pass.
       OLD PATH DISABLED 2026-12-23: crossBrandName checked
       possessives in visual fields only, so Ta' Cenc reached
       Kempinski products/offers/audience/geography/claims. */
    const foreignGated = /^(?:identity\.(?:products-services|offers|geography)|audience\.|boundaries\.claims-to-avoid)/.test(proposal.fieldKey);
    if (foreignGated) {
      const gateOpts: CrossBrandNameOptions = {
        ...(context.geography ? { geography: context.geography } : {}),
        ...(context.confirmedText ? { confirmedText: context.confirmedText } : {}),
        ...(context.allowlist?.length ? { allowlist: context.allowlist } : {}),
        ...(evidenceText ? { evidencedText: evidenceText } : {}),
      };
      const domainToken = domainTokenFromUrls(context.sourceUrls);
      const cleaned = /^(?:identity\.(?:products-services|offers)|boundaries\.claims-to-avoid)$/.test(proposal.fieldKey)
        ? dropForeignNameSegments(value, brandName, domainToken, gateOpts)
        : crossBrandName(value, brandName, domainToken, gateOpts) ? undefined : value;
      if (!cleaned) continue; // foreign name only: unknown stays unknown
      value = cleaned;
    }
    let quoteCandidate = (proposal.fieldKey === "identity.products-services" || proposal.fieldKey === "content.terminology") ? value : proposal.evidenceQuote ?? (rawValue !== value || MEDIUM_INFERRED_FIELDS.has(proposal.fieldKey) ? rawValue : undefined);
    if (proposal.fieldKey === "positioning.value-proposition" && quoteCandidate && context.pageTitle && quoteCandidate.includes(context.pageTitle)) {
      // Page title is not a quote for the whole claim; keep only the
      // differentiator fragment that actually supports the value.
      const diff = quoteCandidate.match(/\b(?:handcrafted|handmade|designed|made) in (?:the )?(?:UK|England|Malta|Italy|London)\b/i)?.[0];
      quoteCandidate = diff ? `${brandName ?? "Brand"} — ${diff.toLowerCase()}` : value;
    }
    if ((proposal.fieldKey === "content.visual-direction" || proposal.fieldKey === "content.imagery-direction") && quoteCandidate && isReviewOrCollabText(quoteCandidate)) quoteCandidate = undefined;
    if (proposal.fieldKey === "identity.offers" && quoteCandidate) {
      quoteCandidate = quoteCandidate.split(/;\s+/).map((part) => stripOfferNamePrefix(part)).join("; ");
    }
    if (proposal.fieldKey === "identity.description" && quoteCandidate && context.pageTitle && quoteCandidate.includes(context.pageTitle)) {
      const phrases = boundaryClaimPhrases(quoteCandidate);
      quoteCandidate = phrases.length ? `${brandName ?? "Brand"} — ${phrases.join("; ")}` : value;
    }
    let evidenceQuote = quoteCandidate && !isHardNoiseText(quoteCandidate)
      ? (() => { const q = correctNearMissSpellings(stripMarkdown(quoteCandidate).replace(SOCIAL_URL, " ").replace(/\s+/g, " ").trim(), vocabulary, brandName);
          return q.length <= 320 ? q : q.slice(0, 320).replace(/\s+\S*$/, ""); })() : undefined;
    // A dropped foreign segment must not leak back via the receipt:
    // a gated field's quote carrying a foreign name falls back to
    // the cleaned value itself.
    if (evidenceQuote && foreignGated
      && crossBrandName(evidenceQuote, brandName, domainTokenFromUrls(context.sourceUrls), {
        ...(context.geography ? { geography: context.geography } : {}),
        ...(context.confirmedText ? { confirmedText: context.confirmedText } : {}),
        ...(context.allowlist?.length ? { allowlist: context.allowlist } : {}),
      })) evidenceQuote = value;
    const medium = MEDIUM_INFERRED_FIELDS.has(proposal.fieldKey)
      || ((proposal.fieldKey === "content.visual-direction" || proposal.fieldKey === "content.imagery-direction") && proposal.evidence === "inferred");
    out.push({
      ...proposal,
      value,
      ...(evidenceQuote ? { evidenceQuote } : { evidenceQuote: undefined }),
      confidence: medium ? "medium" : proposal.confidence ?? (proposal.evidence === "template" ? "medium" : "high"),
      ...(medium && proposal.evidence !== "template" ? { evidence: "inferred" as const } : {}),
    });
  }
  // Canonical validator (evidence ladder): junk/filter/nav, generic or
  // service-as-audience, hotel/location leak, weak objective and
  // sector-default tone never become Brand DNA — the field stays unknown
  // for the owner Yes/No residual instead of being guessed.
  const sectorHint = hasDiveEvidence(evidenceText) ? "dive"
    : (salonCategoryFromEvidence(evidenceText) && /hair|barber|beauty salon/i.test(salonCategoryFromEvidence(evidenceText)!)
      && /\b(?:hair salon|barbershop|beauty salon|hairdress\w*|blow[-\s]?dry)\b/i.test(evidenceText)) ? "salon"
    : hasHotelEvidence(evidenceText) ? "hotel"
    : hasSalonEvidence(evidenceText) ? "salon"
    : hasFitnessEvidence(evidenceText) ? "fitness"
    : hasEducationEvidence(evidenceText) ? "education"
    : hasProfessionalServicesEvidence(evidenceText) ? "professional"
    : hasAutomotiveDealerEvidence(evidenceText) ? "automotive"
    : hasCyclingEvidence(evidenceText) ? "cycling"
    : hasCleaningEvidence(evidenceText) ? "cleaning"
    : hasRealEstateEvidence(evidenceText) ? "real estate"
    : hasHotelEvidence(evidenceText) ? "hotel" : undefined;
  const canonicalOut = out.flatMap((proposal) => {
    const field = canonicalFieldForKey(proposal.fieldKey);
    if (!field || isPlaceholderBrandValue(proposal.value)) return [proposal];
    if (proposal.fieldKey === "identity.offers") {
      // Price/discount segments need channel + observed date provenance.
      // Split on "; " only outside the provenance parentheses.
      const rawSegments: string[] = [];
      let depth = 0; let start = 0;
      for (let i = 0; i < proposal.value.length; i += 1) {
        const ch = proposal.value[i]!;
        if (ch === "(") depth += 1;
        else if (ch === ")") depth = Math.max(0, depth - 1);
        else if (ch === ";" && depth === 0) { rawSegments.push(proposal.value.slice(start, i).trim()); start = i + 1; }
      }
      rawSegments.push(proposal.value.slice(start).trim());
      const segments = rawSegments.filter(Boolean).filter((segment) =>
        !/(?:€|£|\$|₹|\bEUR\b|\bGBP\b|\bUSD\b|\bINR\b)\s?\d|\d{1,3}\s?%\s?off/i.test(segment)
        || (/\b(?:instagram|facebook|website|in[- ]store|menu|bolt|wolt|whatsapp|online store|shop)\b/i.test(segment)
          && /\b\d{4}-\d{2}-\d{2}\b/.test(segment)));
      if (!segments.length) return [];
      const offerValue = segments.join("; ");
      const offerReasons = validateCanonicalValue(field, offerValue, {
        ...(sectorHint ? { sectorHint } : {}), evidenceText, ...(brandName ? { brandName } : {}),
      });
      return offerReasons.length ? [] : [{ ...proposal, value: offerValue }];
    }
    const reasons = validateCanonicalValue(field, proposal.value, {
      ...(sectorHint ? { sectorHint } : {}),
      evidenceText,
      ...(brandName ? { brandName } : {}),
    });
    return reasons.length ? [] : [proposal];
  });
  // Cross-field topic dedupe: pillars and preferred-topics must not repeat.
  const seenTopics = new Set<string>();
  return canonicalOut.map((proposal) => {
    if (!TOPIC_FIELDS.has(proposal.fieldKey)) return proposal;
    const items = proposal.value.split(/[,;]/).map((item) => item.trim()).filter(Boolean)
      .filter((item) => {
        const norm = item.toLowerCase().replace(/^(?:new|latest)\s+/, "").replace(/\s+(?:guidance|updates?|stories)$/, "").trim();
        if (seenTopics.has(norm)) return false;
        seenTopics.add(norm);
        return true;
      });
    return { ...proposal, value: items.join(", ") };
  }).filter((proposal) => proposal.value.trim().length >= 3);
}

/** Golden-set scoring: share of expected signals present, noise absent. */
export function scoreBrandFields(
  proposals: readonly BrandBrainProposal[],
  expected: { present: readonly string[]; absent: readonly string[] },
): { score: number; hits: string[]; misses: string[]; noise: string[] } {
  const haystack = proposals.map((proposal) => `${proposal.fieldKey}: ${proposal.value}`).join("\n").toLowerCase();
  const hits = expected.present.filter((signal) => haystack.includes(signal.toLowerCase()));
  const misses = expected.present.filter((signal) => !haystack.includes(signal.toLowerCase()));
  const noise = expected.absent.filter((signal) => haystack.includes(signal.toLowerCase()));
  const total = expected.present.length + expected.absent.length;
  const score = total ? Math.round(((hits.length + (expected.absent.length - noise.length)) / total) * 100) : 100;
  return { score, hits, misses, noise };
}
