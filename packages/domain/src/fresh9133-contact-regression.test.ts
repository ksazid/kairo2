/** Fresh 9133129 defects B+C: contact receipt visible 0/5 in setup;
 *  Places Enterprise contact (national phone / website) never
 *  surfaced as Suggested with Powered by Google receipt. */
import { describe, expect, it } from "vitest";
import { contactReceiptFromFields, residualQuestionsFromFields } from "./brand-brain-wiring";
import { placesProposals, type PlaceCandidate } from "./places-fallback";
import { validateAndDeduplicateBrandBrainProposals } from "./brand-brain-write-gate";
import { applyExtractionGuardrails } from "./extraction-guardrails";

const gateOptions = {
  inspectedSourceIds: new Set<string>(),
  syntheticFallback: true,
  sourceRequiredFields: new Set(["identity.products-services"]),
  valueLimit: () => 2_000,
};
const place = (extra: Partial<PlaceCandidate>): PlaceCandidate => ({
  placeId: "place-1", name: "LifeScan Malta", category: "Medical clinic",
  address: "Birkirkara, Malta", locality: "Birkirkara", country: "MT", ...extra,
});

describe("Places contact admitted as Suggested typed fact", () => {
  it("national-format phone + website: one Suggested contact, attribution leads", () => {
    const proposals = placesProposals(
      place({ phone: "2138 1234", website: "https://lifescan.example.mt" }), 88, "live");
    const contact = proposals.find((p) => p.fieldKey === "identity.contact");
    expect(contact?.value).toBe("2138 1234 · https://lifescan.example.mt");
    expect(contact?.evidenceQuote).toMatch(/^Powered by Google/);
    expect(contact?.typedFact).toMatchObject({
      slot: "ctaContact", state: "Suggested", confirmedBy: null,
      provenance: { source: "google-places", attribution: "Powered by Google", matchScore: 88 },
    });
    // Survives the whole write gate (noise + G8 + admission) on
    // synthetic fallback — was dropped by both noise and G8.
    const kept = validateAndDeduplicateBrandBrainProposals(proposals, gateOptions);
    const stored = kept.find((p) => p.fieldKey === "identity.contact");
    expect(stored?.value).toBe("2138 1234 · https://lifescan.example.mt");
    expect(stored?.evidenceQuote).toMatch(/^Powered by Google/);
  });

  it("website-only and phone-only Enterprise results both surface contact", () => {
    for (const extra of [{ website: "https://lifescan.example.mt" }, { phone: "2138 1234" }]) {
      const proposals = placesProposals(place(extra), 80, "live");
      const kept = validateAndDeduplicateBrandBrainProposals(proposals, gateOptions);
      expect(kept.some((p) => p.fieldKey === "identity.contact"), JSON.stringify(extra)).toBe(true);
    }
  });

  it("G8 still rejects junk contact labels", () => {
    const { kept, rejected } = applyExtractionGuardrails([
      { fieldKey: "identity.contact", value: "Contact us" },
      { fieldKey: "identity.contact", value: "Book now" },
      { fieldKey: "identity.contact", value: "2138 1234" },
      { fieldKey: "identity.contact", value: "https://example.mt/contact" },
      { fieldKey: "identity.contact", value: "hello@example.mt" },
    ]);
    expect(kept.map((f) => f.value)).toEqual([
      "2138 1234", "https://example.mt/contact", "hello@example.mt",
    ]);
    expect(rejected).toHaveLength(2);
  });
});

describe("contact receipt from persisted fields, every state", () => {
  const placesContact = {
    fieldKey: "identity.contact", value: "2138 1234 · https://lifescan.example.mt",
    state: "inferred",
    evidenceQuote: "Powered by Google · match 88/100 · town Birkirkara · slot ctaContact · Suggested — owner must confirm.",
  };
  it("suggested Places contact: receipt names value + Powered by Google + owner confirm", () => {
    const r = contactReceiptFromFields([placesContact]);
    expect(r.status).toBe("suggested");
    expect(r.receipt).toContain("Suggested contact (not confirmed): 2138 1234");
    expect(r.receipt).toContain("Powered by Google");
    expect(r.receipt).toContain("match 88/100");
    expect(r.receipt).toContain("owner must confirm");
  });
  it("confirmed / skipped / unknown receipts all derivable", () => {
    expect(contactReceiptFromFields([{ ...placesContact, state: "confirmed" }]))
      .toMatchObject({ status: "confirmed" });
    expect(contactReceiptFromFields([{ ...placesContact, state: "confirmed" }]).receipt)
      .toContain("Contact confirmed: 2138 1234");
    expect(contactReceiptFromFields([
      { fieldKey: "content.residual-skipped", value: "ctaContact", state: "confirmed" },
    ]).receipt).toMatch(/Contact skipped/);
    expect(contactReceiptFromFields([]).receipt).toMatch(/No contact found/);
    // Junk stored contact is unknown, never a Suggested receipt.
    expect(contactReceiptFromFields([
      { fieldKey: "identity.contact", value: "Contact us", state: "inferred" },
    ]).status).toBe("unknown");
  });
  it("contact residual question carries the same receipt (demo + generic pack)", () => {
    const base = [
      { fieldKey: "identity.geography", value: "Birkirkara, Malta", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Health screening — EUR 90 (website · 2026-12-22)", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "MRI scans, health screening", state: "confirmed" },
      placesContact,
    ];
    for (const pack of ["clinics", "generic"]) {
      const q = residualQuestionsFromFields(base, pack, "2026-12-22")
        .find((x) => x.slot === "ctaContact");
      expect(q, pack).toBeDefined();
      expect(q!.options).toEqual(["2138 1234 · https://lifescan.example.mt"]);
      expect(q!.receipt).toContain("Suggested contact (not confirmed)");
      expect(q!.receipt).toContain("Powered by Google");
    }
  });
});
