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
