/**
 * Targeted field contract (Sazid 2026-12-22): do not scrape
 * everything then filter. Determine needed fields from the website
 * identity + Google location, fetch relevant evidence only, and ask
 * the owner a few open questions for volatile facts.
 *
 * Website (Suggested, literal evidence): identity, services,
 * photos, contact, socials.
 * Google location (Suggested, owner pick/confirm): name, category,
 * address, phone, hours, website, photos, rating evidence.
 * Owner confirms (open questions): price/offer, town, main push,
 * CTA. Prices are Suggested only when explicit + dated, and the
 * owner is always asked to confirm or update — scraped prices go
 * stale, so pricing pages are not crawled by default.
 */
export const TARGETED_FIELD_CONTRACT = {
  website: ["identity", "services", "photos", "contact", "socials"],
  googleLocation: ["name", "category", "address", "phone", "hours", "website", "photos", "ratingEvidence"],
  ownerConfirms: ["priceOffer", "town", "mainPush", "cta"],
  priceRule: "explicit-dated-suggested-owner-confirm-or-update",
  fetchRule: "relevant-only",
} as const;

export interface TargetedFetchPlan {
  fetch: string[];
  skip: string[];
  ownerQuestions: string[];
}

/** Plan from what is already known: fetch only missing relevant
 *  evidence; volatile price/offer/town/main-push/CTA go to owner. */
export function planTargetedFetch(known: {
  website?: Partial<Record<(typeof TARGETED_FIELD_CONTRACT.website)[number], boolean>>;
  googleLocation?: Partial<Record<(typeof TARGETED_FIELD_CONTRACT.googleLocation)[number], boolean>>;
  ownerConfirmed?: Partial<Record<(typeof TARGETED_FIELD_CONTRACT.ownerConfirms)[number], boolean>>;
  blocked?: boolean;
} = {}): TargetedFetchPlan {
  const fetch: string[] = [];
  const skip: string[] = [];
  for (const field of TARGETED_FIELD_CONTRACT.website)
    (known.website?.[field] ? skip : fetch).push(`website:${field}`);
  // Google location is the location source when the site is blocked
  // or town is unknown; otherwise it only fills missing contact.
  const needGoogle = known.blocked || !known.ownerConfirmed?.town;
  for (const field of TARGETED_FIELD_CONTRACT.googleLocation)
    (needGoogle && !known.googleLocation?.[field] ? fetch : skip).push(`google:${field}`);
  skip.push("website:pricing-pages");
  const ownerQuestions = TARGETED_FIELD_CONTRACT.ownerConfirms
    .filter((field) => !known.ownerConfirmed?.[field])
    .map((field) => ({
      priceOffer: "What is the current price/offer? Confirm the suggested price or update it.",
      town: "Which town should posts promote?",
      mainPush: "What should we push first?",
      cta: "How should people book or contact you?",
    }[field]));
  return { fetch, skip, ownerQuestions };
}

/** Contract v2 question budget (40-brand local test 2026-12-22:
 *  autofill 80%, questions 5.13 typical 5 max 6, offer 40/40).
 *  3 prefilled taps + 1 bundled confirm (town/mainPush/CTA) +
 *  1 price confirm/update/skip; branch pick only if ambiguous. */
export const QUESTION_BUDGET = {
  taps: 3, bundledConfirm: 1, priceQuestion: 1, typicalTotal: 5, maxTotal: 6,
  extraOnlyIf: ["branch ambiguous", "price ambiguous/conflicting"],
} as const;
export const NEVER_FETCH = ["pricing-pages", "listings-pages", "blog", "shop-products", "reviews-text", "competitor-pages"] as const;
export const AUTOFILL_TARGET_PCT = 75;
export const PRICE_RECONFIRM_DAYS = 90;
export function priceNeedsReconfirm(confirmedDate: string, today: string): boolean {
  const age = (Date.parse(today) - Date.parse(confirmedDate)) / 86_400_000;
  return !(age >= 0 && age <= PRICE_RECONFIRM_DAYS);
}
/** Autofill = required slots prefilled Suggested/Confirmed before
 *  owner answers; price counts only explicit+dated Suggested. */
export function autofillPct(slots: Array<{ requirement: string; status: string }>): number {
  const required = slots.filter((s) => s.requirement === "required");
  if (!required.length) return 0;
  const filled = required.filter((s) => s.status === "Suggested" || s.status === "Confirmed").length;
  return Math.floor(100 * filled / required.length);
}
export const GOOGLE_CATEGORY_OFFER: Record<string, string> = {
  "Dental clinic": "Dental treatments",
  "Physiotherapist": "Physiotherapy and rehabilitation",
  "Medical clinic": "Clinic appointments and health checks",
  "Skin care clinic": "Aesthetic treatments",
  "Hotel": "Hotel stays and rooms", "Resort": "Hotel stays and rooms",
  "Restaurant": "Restaurant dining and menus",
  "Cafe": "Café, brunch and bakery", "Bakery": "Café, brunch and bakery",
  "Barber shop": "Barbering and grooming",
  "Hair salon": "Hair and beauty treatments",
  "Beauty salon": "Hair and beauty treatments",
  "Gym": "Gym memberships and classes", "Spa": "Spa and massage treatments",
};
