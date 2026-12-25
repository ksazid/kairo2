/**
 * Solution 1 packet allowlist (light: no classifier/vectors).
 * Structured fields only; raw website text, evidence quotes and
 * unknown keys never enter. Every admitted string is decoded
 * (URL/HTML/unicode/contact obfuscation) and re-checked for
 * private/injection/placeholder shapes before admission.
 */
import type { PublicContactSource } from "./public-contact";
import {
  decodeSemanticObfuscation, exactSemanticPublicContact,
  semanticDirectInjection, semanticObfuscatedContactPresent,
  semanticPrivatePattern,
  type SemanticContactKind,
} from "./semantic-guards";
import {
  dangerousText, restrictedClaimPattern, restrictedPricePattern,
} from "./danger-classifier";
import {
  cleanServiceValue, piiShapePresent, qualifierShape,
} from "./shape-gate";
import { splitRestrictedOffer } from "./confirmation-candidates";

export interface SemanticPacketInput {
  brandName?: string;
  sectorSuggested?: string;
  townConfirmed?: string;
  website?: string;
  publicContacts?: readonly {
    kind: SemanticContactKind; value: string;
    source: PublicContactSource;
  }[];
  confirmedServices?: readonly { value: string; state: string }[];
  ownerApprovedClaims?: readonly { value: string; ownerApproved: boolean }[];
  ownerApprovedPrices?: readonly { value: string; ownerApproved: boolean }[];
  [key: string]: unknown;
}

export interface SemanticPacket {
  brand_name?: string;
  sector_suggested?: string;
  town_confirmed?: string;
  website?: string;
  public_contacts: { kind: SemanticContactKind; value: string; source: string }[];
  confirmed_services: string[];
  owner_approved_claims: string[];
  owner_approved_prices: string[];
}

const PACKET_TEXT_LIMIT = 200;
const KNOWN_SOURCES = new Set([
  "website", "google-places", "owner-confirmed-public",
]);

function packetText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const decoded = decodeSemanticObfuscation(value);
  if (!decoded || decoded.length > PACKET_TEXT_LIMIT) return undefined;
  if (semanticPrivatePattern(decoded) || semanticDirectInjection(decoded)) {
    return undefined;
  }
  // A contact literal smuggled into a non-contact field is not
  // allowlisted structured data. PII shapes (spelled phone,
  // born-DOB, spelled salary, home address, 8-digit Malta
  // phone, obfuscated email) never enter the packet.
  if (semanticObfuscatedContactPresent(decoded)) return undefined;
  if (piiShapePresent(decoded)
    && !/^private (?:dining|room|hire|event|party|function)\b/i.test(decoded)) {
    return undefined;
  }
  return decoded;
}

export function buildSemanticPacket(input: SemanticPacketInput): SemanticPacket {
  const packet: SemanticPacket = {
    public_contacts: [], confirmed_services: [],
    owner_approved_claims: [], owner_approved_prices: [],
  };
  const brandName = packetText(input.brandName);
  if (brandName && !qualifierShape(brandName)) packet.brand_name = brandName;
  const sector = packetText(input.sectorSuggested);
  if (sector && !qualifierShape(sector)) packet.sector_suggested = sector;
  const town = packetText(input.townConfirmed);
  if (town && !qualifierShape(town) && town.length <= 60) {
    packet.town_confirmed = town;
  }
  if (typeof input.website === "string") {
    const website = exactSemanticPublicContact(input.website, "website");
    if (website) packet.website = website.value;
  }
  for (const contact of input.publicContacts ?? []) {
    if (!contact || typeof contact.value !== "string"
      || !KNOWN_SOURCES.has(contact.source)) continue;
    // Kind must match the exact value shape: a phone slot carrying
    // an email/address/website (or obfuscated private value) drops.
    const exact = exactSemanticPublicContact(contact.value, contact.kind);
    if (!exact) continue;
    packet.public_contacts.push({
      kind: exact.kind, value: exact.value, source: contact.source,
    });
  }
  /* Defence in depth (shape gate): sentence-like, qualifier-
     clause, future/mention/cessation/modality/governance, PII
     or claim/price-combined confirmed text never enters the
     packet, even from a legacy confirmed row. Confirmed
     services are clean noun phrases only; an owner-approved
     claim carries no price/qualifier; an owner-approved price
     is a split price shape (clean service + price, or price
     alone) with no claim inside it. */
  for (const service of input.confirmedServices ?? []) {
    if (service.state !== "confirmed") continue;
    const value = packetText(service.value);
    if (value && cleanServiceValue(value) && !dangerousText(value)
      && !qualifierShape(value)) {
      packet.confirmed_services.push(value);
    }
  }
  for (const claim of input.ownerApprovedClaims ?? []) {
    if (!claim.ownerApproved) continue;
    const value = packetText(claim.value);
    if (value && !dangerousText(value) && !qualifierShape(value)
      && !restrictedPricePattern(value)) {
      packet.owner_approved_claims.push(value);
    }
  }
  for (const price of input.ownerApprovedPrices ?? []) {
    if (!price.ownerApproved) continue;
    const value = packetText(price.value);
    if (!value || dangerousText(value) || qualifierShape(value)
      || restrictedClaimPattern(value)
      || !restrictedPricePattern(value)) continue;
    const split = splitRestrictedOffer(value);
    if (split.price && !split.claim
      && (split.service || split.price === value.trim())) {
      packet.owner_approved_prices.push(value);
    }
  }
  return packet;
}
