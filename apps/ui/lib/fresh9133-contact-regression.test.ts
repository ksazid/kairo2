/** Fresh 9133129 B+C (UI): contact receipt suppressed exactly when
 *  asked/confirmed (0/5 in setup); Places Suggested contact receipt
 *  lost Powered by Google. Panel + setup receipts now always render
 *  the persisted-field receipt. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contactReceiptFromFields, residualQuestions } from "./value-first";

const placesContact = {
  fieldKey: "identity.contact", value: "2138 1234 · https://lifescan.example.mt",
  state: "inferred",
  evidenceQuote: "Powered by Google · match 88/100 · town Birkirkara · slot ctaContact · Suggested — owner must confirm.",
};
const answered = [
  { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
  { fieldKey: "identity.geography", value: "Birkirkara, Malta", state: "confirmed" },
  { fieldKey: "identity.offers", value: "Health screening — EUR 90 (website · 2026-12-22)", state: "confirmed" },
  { fieldKey: "identity.products-services", value: "MRI scans, health screening", state: "confirmed" },
];

describe("fresh 9133129 contact receipt (UI)", () => {
  it("asked state: question + receipt both carry Suggested contact + Powered by Google", () => {
    const fields = [...answered, placesContact];
    const q = residualQuestions(fields, { brandName: "LifeScan" })
      .find((x) => x.slot === "ctaContact");
    expect(q?.options).toEqual(["2138 1234 · https://lifescan.example.mt"]);
    expect(q?.receipt).toContain("Suggested contact (not confirmed)");
    expect(q?.receipt).toContain("Powered by Google");
    expect(contactReceiptFromFields(fields).receipt).toContain("Powered by Google");
  });
  it("every state has a receipt: confirmed, skipped, unknown", () => {
    expect(contactReceiptFromFields([...answered, { ...placesContact, state: "confirmed" }]).receipt)
      .toMatch(/Contact confirmed: 2138 1234/);
    expect(contactReceiptFromFields([...answered,
      { fieldKey: "content.residual-skipped", value: "ctaContact", state: "confirmed" }]).receipt)
      .toMatch(/Contact skipped/);
    expect(contactReceiptFromFields(answered).receipt).toMatch(/No contact found/);
  });
  it("panel renders receipt unconditionally; setup receipts include it", () => {
    const panel = readFileSync(new URL("../app/value-first-panels.tsx", import.meta.url), "utf8");
    // Old suppression gate must stay gone (commented history only).
    expect(panel).not.toContain('return !asked&&contact.status!=="confirmed"');
    expect(panel).toContain("<strong>Contact</strong><small>{skippedResidual.has(\"ctaContact\")");
    const flowB = readFileSync(new URL("../app/setup/flow-b-client.tsx", import.meta.url), "utf8");
    expect(flowB).toContain("contactReceiptFromFields(fields).receipt");
  });
});
