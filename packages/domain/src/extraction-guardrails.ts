/**
 * Extraction guardrails G1–G12 (2026-12-20, shadow-proven, ported to Kairo dev).
 *
 * Shadow comparison (16 real brands) showed the evidence ladder is rich
 * (photos/prices/subpages) but promotes junk to Confirmed: sub-brand names
 * from /dining/, locality-list locations, shop-product services, seller
 * CTAs as offers, wrong-city audiences, fake scores. This pure gate sits
 * between extraction and Confirmed status. Rejected fields become
 * residuals (owner tap / Unknown), never stored facts. Owner-entered
 * values are not gated here; this is extraction output only.
 *
 * G1 suggestions-only · G2 homepage-first identity · G3 location honesty
 * G4 services junk · G5 offer junk · G6 audience-city match
 * G7 sector-name consistency · G8 contact/CTA format · G9 literal evidence
 * G10 blocked honesty · G11 garble · G12 price isolation
 */
import {
  cleanServiceList, isPriceGarble,
  isConcatenatedJunk,
  isHomepageUrl,
  isReviewSnippet,
  isSloganHeading,
  localitiesIn,
  normalizeFieldText,
  reconcileAudience,
  validateGeography,
} from "./extraction-quality-gate";
import {
  classifyPublicContact, contactSafetyProblem,
} from "./public-contact";

export const EXTRACTION_GUARDRAILS = [
  "G1 suggestions-only: extraction never auto-confirms; score counts owner-confirmed only",
  "G2 identity homepage-first: name must not be slogan/descriptor/sub-brand",
  "G3 location honesty: locality lists/multi-location collapse to country/Unknown, never a guessed city",
  "G4 services junk gate: no shop products, prices, entities, nav/CTA, testimonials, FAQ/news, listing headings, gift vouchers",
  "G5 offer gate: no slogan, seller/register/book-now CTA, review or price-led offer",
  "G6 audience-locality match: city audience only when location city is evidenced; letting audience is renters, not buyers",
  "G7 sector-name consistency: name sector words must not contradict detected sector",
  "G8 contact/CTA format: valid email/phone; CTA is booking/enquiry/contact, never social/shop/checkout",
  "G9 evidence literal: quote-derived services/offer must literally appear in evidence",
  "G10 blocked honesty: robot/loading/403 yields fallback with zero invented fields",
  "G11 garble gate: entity/encoding garble rejects the field",
  "G12 price isolation: prices never leak into name/services/audience; offer price needs channel+date",
] as const;

export interface GuardrailField {
  fieldKey: string;
  value: string;
  /** Extraction status if the caller carries one; "confirmed" is gated (G1). */
  status?: string;
  evidence?: "quote-derived" | "template" | "inferred" | string;
  evidenceQuote?: string;
  sourceUrl?: string;
}

export interface GuardrailRejection {
  fieldKey: string;
  value: string;
  rule: string;
  reason: string;
}

export interface GuardrailResult<T extends GuardrailField> {
  kept: T[];
  rejected: GuardrailRejection[];
  guardrails: readonly string[];
}

const NAME_KEYS = new Set(["identity.name", "identity.brand-name", "name", "brand-name"]);
const SERVICE_KEYS = new Set(["identity.products-services", "identity.products", "identity.offerings", "services"]);
const OFFER_KEYS = new Set(["identity.offers", "offer", "offers"]);
const CONTACT_KEYS = new Set(["identity.contact", "contact", "identity.phone", "identity.email"]);
const CTA_KEYS = new Set(["identity.cta", "identity.cta-link", "cta", "cta_link", "cta-link"]);

const PRICE = /(?:€|£|\$|eur|gbp|usd)\s?\d/i;
const UNKNOWN_ENTITY = /&(?!(?:amp|apos|gt|lt|nbsp|quot|lsquo|rsquo|ldquo|rdquo|ndash|mdash|hellip|euro|pound|copy|reg|trade|deg|middot|bull|eacute|egrave|agrave|ccedil|ntilde|ouml|uuml|auml|#\d+|#x[0-9a-f]+);)[a-z]+;/i;

/** Extra G4 junk the shadow/Humaz comparison exposed beyond nav/shop. */
const SERVICE_JUNK_EXTRA = [
  /\b(?:gift vouchers?|buy (?:a )?voucher|good to know|owner login|property owner login)\b/i,
  /^\d+\s+bedrooms?\s+\d+\s+bathrooms?\b/i, // listing headings (QuickLets)
  /\b(?:bedrooms?|bathrooms?)\s+(?:penthouse|apartment|maisonette|villa)s?$/i,
  /^(?:commercial|residential|properties|listings?)$/i,
  /\b(?:new year'?s eve menu|wines?\s*\/\s*drinks list|drinks menu|wine & drinks menu|click on a menu)\b/i,
  /^(?:menus?|drinks list|wine list|wines?)$/i,
  /\b(?:new year'?s eve|christmas|valentine'?s|easter|seasonal|drinks|wine) menu$/i,
  /^(?:terraced houses?|apartments?|penthouses?|maisonettes?|villas?)$/i,
  /\b(?:dental clinic|clinic|hotel|restaurant|salon)$/i,
  /\b(?:add to cart|checkout|shop now|saved properties|register your property|what they say|frequently asked|latest news)\b/i,
];

const OFFER_JUNK = [
  /^(?:book (?:now|an appointment|a consultation)|visit us|message us|call us|contact us|register|register your property|sell your|list your|get the best price|take advantage|buy (?:a )?voucher|gift vouchers?)\b/i,
  /\b(?:register your property|sell or rent your property|ideal client to sell|best price for your property|limited offer|book now)\b/i,
  /&[a-z]+;|\bshop products?\b/i, // entity garble / shop label (Monada)
  /^[A-Z][\w' &]*\b(?:caf[eé]|bistro)(?=\s|$)[\w' &]*$/i, // sub-brand café label is identity, not offer (Juliani)
];

const NAME_DESCRIPTOR = /\b(?:find your|dream home|welcome|discover|elevate|best|largest|leading|premium\b.*\bin\b|what they say|loading|true hospitality)\b/i;

const SUBBRAND_BY_SECTOR: Array<[RegExp, RegExp, RegExp]> = [
  // [sector evidence, sub-brand words in name, name words that excuse it]
  [/\b(?:hotels?|resorts?|accommodation)\b/i, /(caf[eé]|restaurant|bistro|bar & grill|dining)/i, /\bhotel\b/i],
  [/\b(?:salons?|spas?|beauty|fitness)\b/i, /\b(?:shop|store|products?)\b/i, /$^/],
  [/\b(?:dental|clinics?|healthcare|aesthetics?)\b/i, /\b(?:pharmacy|shop|store)\b/i, /$^/],
  [/\b(?:restaurants?|caf[eé]s?|dining|cuisine)\b/i, /\b(?:hotel|suites|rooms)\b/i, /\b(?:restaurant|caf[eé])\b/i],
  [/\b(?:real estate|lettings|property sales|estate agents?)\b/i, /\b(?:caf[eé]|restaurant|hotel|salon)\b/i, /$^/],
];

/** G10: robot-challenge / loading-shell / blocked pages yield no fields. */
export function isBlockedExtraction(input: { httpStatus?: number; text?: string; title?: string }): boolean {
  if (input.httpStatus === 401 || input.httpStatus === 403 || input.httpStatus === 429) return true;
  const text = normalizeFieldText(`${input.title ?? ""} ${input.text ?? ""}`);
  if (!text) return true;
  if (/robot challenge|checking (?:the )?site connection security|verify you are human|are you a robot|captcha/i.test(text)) return true;
  if (/^loading( page)?\.?$/i.test(text) || (text.length < 120 && /\bloading page\b/i.test(text))) return true;
  return false;
}

export function applyExtractionGuardrails<T extends GuardrailField>(
  fields: readonly T[],
  options: { sectorEvidence?: string; evidenceText?: string } = {},
): GuardrailResult<T> {
  const kept: T[] = [];
  const rejected: GuardrailRejection[] = [];
  const sectorEvidence = options.sectorEvidence
    ?? fields.filter((f) => /sector|category|products|offers|description/.test(f.fieldKey)).map((f) => f.value).join(" ");
  const geography = fields.find((f) => f.fieldKey === "identity.geography" || f.fieldKey === "location")?.value;
  const geographyOk = geography ? validateGeography(geography).ok : false;
  const rejectedServiceTokens = new Set<string>();
  const fail = (f: T, rule: string, reason: string) =>
    rejected.push({ fieldKey: f.fieldKey, value: f.value, rule, reason });

  for (const field of fields) {
    const value = normalizeFieldText(field.value);
    const f = { ...field, value };
    // G1: extraction output is a suggestion; owner confirmation is separate.
    if (field.status && /^confirmed$/i.test(field.status)) {
      fail(f, "G1", "extraction must never auto-confirm; owner tap required");
      continue;
    }
    // G11 garble / unknown entities (known entities decode cleanly).
    if (/�/.test(field.value) || UNKNOWN_ENTITY.test(field.value)) {
      fail(f, "G11", "entity/encoding garble");
      continue;
    }
    // G12 price isolation outside offers.
    if (!OFFER_KEYS.has(f.fieldKey) && PRICE.test(value)
      && (NAME_KEYS.has(f.fieldKey) || SERVICE_KEYS.has(f.fieldKey) || f.fieldKey.startsWith("audience"))) {
      // Services keep the name, drop the price (cleanServiceList below);
      // name/audience with a price is leakage.
      if (!SERVICE_KEYS.has(f.fieldKey)) { fail(f, "G12", "price leaked into field"); continue; }
    }

    if (NAME_KEYS.has(f.fieldKey)) {
      if (NAME_DESCRIPTOR.test(value)) { fail(f, "G2", "slogan/descriptor name"); continue; }
      if (field.sourceUrl && !isHomepageUrl(field.sourceUrl)) {
        fail(f, "G2", "name evidence from subpage, not homepage");
        continue;
      }
      const subBrand = SUBBRAND_BY_SECTOR.some(([sector, words, excuse]) =>
        sector.test(sectorEvidence) && words.test(value) && !excuse.test(value));
      if (subBrand) { fail(f, "G2/G7", "sub-brand name contradicts sector"); continue; }
      kept.push(f);
      continue;
    }

    if (f.fieldKey === "identity.geography" || f.fieldKey === "location") {
      const verdict = validateGeography(value);
      if (!verdict.ok) { fail(f, "G3", `location ${verdict.reason ?? "invalid"}: never a guessed city`); continue; }
      kept.push(f);
      continue;
    }

    if (SERVICE_KEYS.has(f.fieldKey) || OFFER_KEYS.has(f.fieldKey)) {
      if (isConcatenatedJunk(value)) {
        // Trim to evidenced service phrases only; address/phone/hours/nav
        // parts never survive. No service phrase => reject (David/Adelphi).
        const parts = value.split(/[,;.]/).map((s) => s.trim()).filter(Boolean);
        const phrases = parts
          .filter((s) => s && !isConcatenatedJunk(s)
            && /\b(?:suites?|rooms?|treatments?|dining|menus?|stays?|sales|lettings?|styling|appointments?|breakfast)\b/i.test(s)
            && s.split(/\s+/).length <= 6);
        if (!phrases.length) { fail(f, "G4/G5", "address/phone/hours/nav concatenation, not an offer"); continue; }
        kept.push({ ...f, value: phrases.join(", ") });
        continue;
      }
      if (OFFER_KEYS.has(f.fieldKey)
        && (OFFER_JUNK.some((p) => p.test(value)) || isReviewSnippet(value) || isSloganHeading(value))) {
        fail(f, "G5", "CTA/seller/slogan/review offer, not a buyer offer");
        continue;
      }
      // Price garble splice never survives, provenance or not —
      // services too (fresh 35013b5 clinic garble rode products-
      // services into captions). OLD PATH DISABLED 2026-12-22:
      // offers-only garble check.
      if (isPriceGarble(value)) { fail(f, "G11", "price garble splice"); continue; }
      // Priced offers with channel+date provenance are legitimate (G12).
      if (OFFER_KEYS.has(f.fieldKey) && PRICE.test(value)
        && /\b(?:20\d{2}|website|in-store|online|menu|observed|source channel)\b/i.test(`${value} ${field.evidenceQuote ?? ""}`)) {
        kept.push(f);
        continue;
      }
      const cleaned = cleanServiceList(value);
      const survivors = cleaned.services.filter(
        (s) => !SERVICE_JUNK_EXTRA.some((p) => p.test(s)));
      if (!survivors.length) {
        if (SERVICE_KEYS.has(f.fieldKey)) {
          for (const token of value.toLowerCase().split(/[^a-z]+/).filter((t) => t.length > 3)) rejectedServiceTokens.add(token);
        }
        fail(f, OFFER_KEYS.has(f.fieldKey) ? "G5" : "G4", "no clean service/offer survived junk gate");
        continue;
      }
      if (OFFER_KEYS.has(f.fieldKey) && rejectedServiceTokens.size
        && value.toLowerCase().split(/[^a-z]+/).filter(Boolean).every((t) => rejectedServiceTokens.has(t))) {
        fail(f, "G5", "offer is the rejected shop-product brand");
        continue;
      }
      // G9 literal evidence for quote-derived values.
      const evidence = field.evidenceQuote ?? options.evidenceText;
      if (field.evidence === "quote-derived" && evidence
        && !survivors.some((s) => normalizeFieldText(evidence).toLowerCase().includes(s.toLowerCase()))) {
        fail(f, "G9", "quote-derived service/offer not literal in evidence");
        continue;
      }
      // G12: offer price needs channel+date provenance, else strip price.
      let out = survivors.length === cleaned.services.length && !cleaned.rejected.length ? value : survivors.join(", ");
      if (OFFER_KEYS.has(f.fieldKey) && PRICE.test(out)
        && !/\b(?:20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|website|in-store|online|menu)\b/i.test(`${value} ${field.evidenceQuote ?? ""}`)) {
        out = out.replace(/(?:€|£|\$|eur|gbp|usd)\s?\d+(?:[.,]\d+)?/gi, " ").replace(/\s+/g, " ").trim();
        if (!out) { fail(f, "G12", "price-only offer without channel+date"); continue; }
      }
      kept.push(out === value ? f : { ...f, value: out });
      continue;
    }

    if (f.fieldKey === "audience.primary" || f.fieldKey === "audience") {
      const reconciled = reconcileAudience(value, geographyOk ? geography : undefined, sectorEvidence);
      if (!reconciled.audience) { fail(f, "G6", "audience rejected (sector/city mismatch)"); continue; }
      let audience = reconciled.audience;
      // G6: letting-only business audience is renters, not buyers (QuickLets).
      const lettingOnly = /\b(?:lettings?|long lets?|short lets?|rentals?|rent property)\b/i.test(sectorEvidence)
        && !/\b(?:property sales|residential sales|for sale|sales agency)\b/i.test(sectorEvidence);
      if (lettingOnly && /\bbuyers?\b/i.test(audience) && !/\brenters?\b/i.test(audience)) {
        audience = audience.replace(/\bbuyers?\b/gi, "Renters");
      }
      // G6 strict: city audience with no evidenced city geography genericises.
      const cities = localitiesIn(audience);
      if (cities.length && !geographyOk) {
        audience = audience.replace(/\b(?:in|to|from|near)\s+.+$/i, "nearby");
      }
      kept.push({ ...f, value: audience });
      continue;
    }

    if (CONTACT_KEYS.has(f.fieldKey)) {
      /* G8 admits email, phone (international OR national format —
         Places Enterprise nationalPhoneNumber is e.g. "2138 1234"
         with no +356), and website URL, incl. "phone · website".
         OLD PATH DISABLED (fresh 9133129): /@|(\+\d|00\d)/ only,
         so every national-format Places phone and every website
         contact was rejected here and never reached the owner as
         Suggested. Junk labels ("Contact us") still fail: no
         email, no URL, fewer than 7 phone digits. */
      const phoneDigits = value.replace(/https?:\/\/\S+/gi, " ").replace(/\D/g, "");
      const isContact = /[^\s@]+@[^\s@]+\.[^\s@]+/.test(value)
        || /https?:\/\/[^\s]+\.[^\s]+/i.test(value)
        || (phoneDigits.length >= 7 && phoneDigits.length <= 15
          && /^[\d\s()+./·-]+$/.test(value.replace(/https?:\/\/\S+/gi, "").trim() || value));
      if (!isContact) { fail(f, "G8", "contact is not email/phone/website"); continue; }
      // Loop24 Slice E: extraction contact is public by
      // provenance (website/Places) only when clean —
      // private-marker/IBAN/bank/placeholder/malformed
      // partials never become a Suggested contact.
      const verdict = classifyPublicContact(value, "website");
      if (!verdict.ok) {
        fail(f, "G8", `contact refused (${verdict.reasons[0]})`);
        continue;
      }
      kept.push(f);
      continue;
    }
    if (CTA_KEYS.has(f.fieldKey)) {
      if (/(instagram|facebook|tiktok|checkout|cart|\/shop)/i.test(value)) {
        fail(f, "G8", "CTA is social/shop link");
        continue;
      }
      const problem = contactSafetyProblem(value);
      if (problem) {
        fail(f, "G8", `CTA refused (${problem})`);
        continue;
      }
      kept.push(f);
      continue;
    }

    kept.push(f);
  }
  return { kept, rejected, guardrails: EXTRACTION_GUARDRAILS };
}
