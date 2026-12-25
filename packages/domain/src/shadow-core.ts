/**
 * Shadow-core single path (2026-12-20). One deterministic contract for
 * extraction -> suggestion -> owner confirmation -> drafts/media, shared
 * by Kairo (dev) and Humaz (prod). Intelligence proposes; this gate
 * disposes; owner confirms. No path (write, read projection, chips,
 * Hunter/writer input, template media) may bypass it.
 */
import { applyExtractionGuardrails, isBlockedExtraction } from "./extraction-guardrails";
import { cleanServiceList, deglueBrandName, isConcatenatedJunk, isGarbleClaimPhrase, isLogoLikeMedia, isPriceGarble, isUsableMediaUrl, localitiesIn, normalizeFieldText, normalizeTownName, validateGeography } from "./extraction-quality-gate";
import { isJunkClaimPhrase, isTruncatedClaim } from "./brand-field-cleanup";
import { hasTestShaLabel, parsePlacesFallbackField, stripTestShaLabel, type WiringField } from "./brand-brain-wiring";

export { applyExtractionGuardrails, isBlockedExtraction };
export { isConcatenatedJunk };

/** Clean offer suggestion or undefined. Offer is only an evidenced
 *  service phrase (or owner-typed, which never passes through here). */
export function cleanOfferSuggestion(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const text = normalizeFieldText(value);
  if (isConcatenatedJunk(text)) return undefined;
  const { kept } = applyExtractionGuardrails(
    [{ fieldKey: "identity.offers", value: text, status: "inferred" }]);
  if (!kept.length) return undefined;
  const { services } = cleanServiceList(kept[0]!.value);
  const clean = services.filter((s) => !isConcatenatedJunk(s));
  // A proper-name café/shop label is identity, not an offer.
  if (clean.length === 1 && /caf[eé]|restaurant|bistro/i.test(clean[0]!)
    && !/dining|menus?|brunch|breakfast|lunch|dinner/i.test(clean[0]!)) return undefined;
  return clean.length ? clean.join(", ") : undefined;
}

/** Location as a clean field: one locality (+country), multi-location
 *  collapses to country, never guessed, never buried in offer text. */
const LOCALITY_DISPLAY: Record<string, string> = {
  "st julians": "St Julian's", "st pauls bay": "St Paul's Bay",
};
export function parseLocation(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const value = normalizeFieldText(text);
  const localities = localitiesIn(value).map((l) =>
    LOCALITY_DISPLAY[l] ?? l.replace(/\b\w/g, (c) => c.toUpperCase()));
  const country = /\bmalta\b/i.test(value) ? "Malta" : /\bgozo\b/i.test(value) ? "Gozo, Malta" : undefined;
  if (localities.length === 1) return country ? `${localities[0]}, ${country}` : localities[0];
  if (localities.length > 1) return country; // multi-location: country only
  return country;
}

export interface ShadowField { fieldKey: string; value: string; state?: string; section?: string; version?: number; evidenceQuote?: string }

/** Read projection gate: stored junk (pre-gate rows) never reaches chips,
 *  Hunter/writer or templates. Junk offer/services are dropped to
 *  residual; location is recovered as its own clean field. */
export function projectBrainFields<T extends ShadowField>(fields: readonly T[]): T[] {
  const out: T[] = [];
  // Owner-confirmed geography is truth, never re-parsed: typed
  // "St Julian's, Malta" (curly apostrophe normalised) and
  // multi-location "Across Malta" persist verbatim after reload and
  // beat any Suggested/inferred "Malta" duplicate.
  // OLD PATH DISABLED 2026-12-21: parseLocation() ran on confirmed
  // geography too, collapsing typed towns/multi-location to "Malta"
  // on every read (listBrandBrain), so the residual re-asked.
  const confirmedGeography = fields.find((f) =>
    f.fieldKey === "identity.geography" && f.state === "confirmed" && f.value.trim());
  let geography = confirmedGeography
    ?? fields.find((f) => f.fieldKey === "identity.geography" && parseLocation(f.value));
  /* Places town admission on read (live residual town 5/5):
     geography stored country-only/missing while the persisted
     Places receipt carries an evidenced town — admit it as
     Suggested geography (Powered by Google receipt rides along),
     never confirmed. Branch-pick (multiple towns) never picks.
     OLD PATH DISABLED: receipt town ignored, typed residual. */
  const geoTownMissing = !geography || /^malta$/i.test(geography.value.trim());
  if (!confirmedGeography && geoTownMissing) {
    const places = fields.find((f) => f.fieldKey === "identity.places-fallback" && f.state !== "stale");
    // Validated structured grammar only (fix-loop9 A.4): a
    // malformed places-fallback value admits no Suggested
    // geography on read; the town stays residual.
    const town = parsePlacesFallbackField(
      places as WiringField | undefined)?.grantTown ?? "";
    if (places && town) {
      geography = {
        ...places, fieldKey: "identity.geography", section: "identity",
        value: /,\s*malta$/i.test(town) ? town : `${town}, Malta`,
        state: "inferred",
      } as T;
    }
  }
  for (const field of fields) {
    if (/products-services|identity\.offers|offerings/.test(field.fieldKey) && field.state !== "confirmed") {
      const clean = cleanOfferSuggestion(field.value);
      if (!geography) {
        const loc = parseLocation(field.value);
        if (loc) geography = { ...field, fieldKey: "identity.geography", value: loc, state: "inferred", section: "identity" } as T;
      }
      if (!clean) continue;
      out.push(clean === field.value ? field : { ...field, value: clean });
      continue;
    }
    if (field.fieldKey === "identity.geography") {
      if (confirmedGeography) {
        // Confirmed copy wins; inferred duplicate is dropped, never
        // shown as a second Suggested location beside the typed town.
        if (field !== confirmedGeography) continue;
        const value = normalizeTownName(field.value);
        out.push(value === field.value ? field : { ...field, value });
        continue;
      }
      const loc = parseLocation(field.value);
      if (!loc) continue;
      // Country-only stored geography yields to the admitted
      // Places town above (pushed after the loop).
      if (/^malta$/i.test(loc) && geography && !/^malta$/i.test(geography.value.trim())) continue;
      out.push(loc === field.value ? field : { ...field, value: loc });
      continue;
    }
    // Garbled claims warning-list rows never render: honest
    // generic verify wording shows instead of concatenated junk.
    // Same truncated+junk+garble set as cleanup/admission/
    // readiness (r2 "proces" tail, "BlackNovember" token).
    // OLD PATH DISABLED 2026-12-23: concatenated/price garble
    // only — truncated and camel-glued claims rendered on read.
    if (field.fieldKey === "boundaries.claims-to-avoid"
      && (isConcatenatedJunk(field.value) || isPriceGarble(field.value)
        || field.value.replace(/^verify before repeating:\s*/i, "")
          .split(";").map((claim) => claim.trim()).filter(Boolean)
          .some((claim) => isTruncatedClaim(claim)
            || isJunkClaimPhrase(claim) || isGarbleClaimPhrase(claim)))) continue;
    // Read projection cleans stored rows too (fresh f069237):
    // TEST labels, glued names and broken photo URLs in pre-gate
    // rows never reach chips/drafts/media on reload.
    if (field.fieldKey === "identity.name") {
      const value = deglueBrandName(stripTestShaLabel(field.value));
      out.push(value === field.value ? field : { ...field, value });
      continue;
    }
    if (field.fieldKey === "content.brand-photos") {
      const brandName = fields.find((f) => f.fieldKey === "identity.name")?.value ?? "";
      const value = field.value.split(/\s+/).filter((url) => isUsableMediaUrl(url) && !isLogoLikeMedia(url, "", brandName)).join(" ");
      if (!value) continue;
      out.push(value === field.value ? field : { ...field, value });
      continue;
    }
    // Single-source TEST detection (r2): bare "TEST <Name>" rows
    // clean on read too, not only TEST+sha shapes.
    if (typeof field.value === "string" && hasTestShaLabel(field.value)) {
      out.push({ ...field, value: stripTestShaLabel(field.value) });
      continue;
    }
    out.push(field);
  }
  if (geography && !out.some((f) => f.fieldKey === "identity.geography")) out.push(geography);
  return out;
}

/** Blocked-site fallback (Gozo Prime): extraction failure is an owner-tap
 *  setup, never a dead end. Defaults are labelled suggestions only. */
export function blockedSiteFallback(brandName: string, websiteUrl = "") {
  const raw = `${brandName} ${websiteUrl}`.toLowerCase();
  const sector = /dental|clinic|medical/.test(raw) ? "clinics"
    : /hotel|resort|guesthouse/.test(raw) ? "hotels-experiences"
    : /restaurant|cafe|dining|trattoria/.test(raw) ? "hospitality"
    : /real ?estate|realty|properties|estate/.test(raw) ? "real-estate"
    : /salon|barber|hair|beauty|spa/.test(raw) ? "salons-spas" : "generic";
  const defaults: Record<string, { audience: string; offer: string }> = {
    clinics: { audience: "Local patients", offer: "Clinic appointments and health checks" },
    "hotels-experiences": { audience: "Couples and leisure travellers", offer: "Hotel stays and rooms" },
    hospitality: { audience: "Local diners", offer: "Restaurant dining and menus" },
    "real-estate": { audience: "Buyers and sellers", offer: "Property sales" },
    "salons-spas": { audience: "Local clients", offer: "Hair and beauty treatments" },
    generic: { audience: "People nearby", offer: "" },
  };
  return {
    blocked: true as const,
    sectorSuggestion: sector,
    audienceSuggestion: defaults[sector]!.audience,
    offerSuggestion: defaults[sector]!.offer, // "" => owner types offer
    location: parseLocation(`${brandName} ${websiteUrl}`),
    usableAfterOwnerTaps: 3,
    autoConfirmed: [] as string[],
  };
}

const MEDIA_FORBIDDEN: Record<string, RegExp> = {
  // Medina proof: pool/person/team stock never illustrates clinic
  // treatments. OLD PATH DISABLED: pool/person alt passed clinics.
  clinics: /restaurant table|chef|hotel room|hair salon|gym|pool|swimming|beach|team portrait|staff portrait/i,
  "hotels-experiences": /dental|dentist|clinic|hair salon|chef plating|gym/i,
  hospitality: /dental|dentist|clinic|hair salon|hotel room|gym|spa massage|swimming pool/i,
  "real-estate": /dental|dentist|restaurant|hair salon|gym|spa/i,
  "salons-spas": /dental|dentist|clinic|restaurant|chef|hotel pool|apartment|gym|fitness|training|workout|pilates|yoga/i,
  "fitness-coaching": /dental|dentist|restaurant|hotel room|hair salon|salon|nails|manicure|beauty|massage|facial|barber/i,
};

/** Sector-locked sample media: a dental image never illustrates a
 *  restaurant/salon draft. Unknown alt text is not trusted for demo sectors. */
export function sectorMediaAllowed(sectorPack: string, altText: string): boolean {
  const forbidden = MEDIA_FORBIDDEN[sectorPack];
  if (!forbidden) return true;
  return !forbidden.test(altText);
}

/** Score = floor(100 x owner-confirmed required / required). Suggestions
 *  never count; incomplete never rounds to 100. */
export function confirmedScore(fields: readonly ShadowField[], requiredKeys: readonly string[]) {
  const confirmed = requiredKeys.filter((k) =>
    fields.some((f) => f.fieldKey === k && f.state === "confirmed" && f.value.trim()
      && !/not known yet|to be confirmed|unknown/i.test(f.value))).length;
  return { confirmed, required: requiredKeys.length, score: requiredKeys.length ? Math.floor((100 * confirmed) / requiredKeys.length) : 0 };
}
