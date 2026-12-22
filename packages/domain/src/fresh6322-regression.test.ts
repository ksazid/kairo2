/** Fresh 632279a: first-save 10/15, contact 1/5, Places 21/32.
 *  Spinola/Westin/Zeris/Engel/SCRAM + replacements. */
import { describe, expect, it } from "vitest";
import { evaluateDraftAdmission } from "./admission-eval";
import { BrandBrainBootstrapService } from "./brand-brain-bootstrap";
import {
  MockPlacesProvider, PlacesFallbackService, resolvePlacesConfig,
} from "./places-fallback";

describe("price-garble draft repair, not block (Zeris 1/3)", () => {
  it("multi-currency splice caption repairs and saves", () => {
    const ev = evaluateDraftAdmission(
      { title: "Dinner at Zeris", caption: "Set menu — EUR 32 / GBP 27 per person. Book your table." },
      { geography: "Marsaskala, Malta", sectorPack: "hospitality" });
    expect(ev.verdict).not.toBe("block");
    const caption = ev.slots.find((s) => s.fieldKey === "content.caption");
    expect(caption?.repairedValue).toContain("EUR 32");
    expect(caption?.repairedValue).not.toContain("GBP");
  });
  it("same-currency fragment splice drops prices, keeps copy", () => {
    const ev = evaluateDraftAdmission(
      { title: "Zeris", caption: "Mains EUR 2.63 EUR 2.50 EUR 15.00 — fresh seafood in Marsaskala." },
      { geography: "Marsaskala, Malta", sectorPack: "hospitality" });
    expect(ev.verdict).not.toBe("block");
  });
  it("clean bound EUR price still admits untouched", () => {
    const ev = evaluateDraftAdmission(
      { title: "Zeris", caption: "Set menu — EUR 32 per person (website · 2026-12-22)." },
      { geography: "Marsaskala, Malta", sectorPack: "hospitality" });
    expect(ev.verdict).toBe("admit");
  });
});

describe("Places contact for readable brands (contact 1/5)", () => {
  const catalog = [{
    placeId: "spinola-1", name: "Spinola Clinic", category: "Medical clinic",
    address: "St Julian's, Malta", locality: "St Julian's", country: "MT",
    website: "https://spinola.example.mt", phone: "2138 0000",
  }];
  function harness(existingFields: Array<Record<string, unknown>> = []) {
    const fields: Array<Record<string, unknown>> = [...existingFields];
    const repository = {
      getBrandForAccount: async () => ({
        id: "brand-1", workspaceId: "ws-1", name: "Spinola Clinic",
        publicSourceUrl: "https://spinola.example.mt/",
      }),
      listBrandBrainFields: async () => fields.map((f) => ({ ...f, sourceIds: [] })),
      listKnowledgeSources: async () => [],
      createKnowledgeSource: async (_a: string, _b: string, input: Record<string, unknown>) => ({
        id: "source-1", workspaceId: "ws-1", brandId: "brand-1", type: "url",
        status: "active", hasPrivateContent: false,
        createdAt: "2026-12-22T00:00:00Z", updatedAt: "2026-12-22T00:00:00Z", ...input,
      }),
      listActiveKnowledgeExtractsForBrandBrain: async () => [],
      recordInferredBrandBrainField: async (_a: string, _b: string, input: Record<string, unknown>) => {
        const field = { id: `f-${fields.length}`, workspaceId: "ws-1", brandId: "brand-1",
          state: "inferred", version: 1, updatedAt: "2026-12-22T00:00:00Z", sourceIds: [], ...input };
        const i = fields.findIndex((f) => f.fieldKey === input.fieldKey);
        if (i >= 0) fields[i] = field; else fields.push(field);
        return field;
      },
      putConfirmedBrandBrainField: async () => { throw new Error("unused"); },
    };
    const provider = new MockPlacesProvider(catalog);
    const places = new PlacesFallbackService(
      { ...resolvePlacesConfig({ PLACES_FALLBACK_ENABLED: "true" }), mode: "mock-shadow" },
      provider);
    const reader = { read: async (url: string) => ({
      url, title: "Spinola Clinic", retrievedAt: "2026-12-22T00:00:00Z",
      excerpt: "Spinola Clinic offers GP appointments, blood tests and health checks in St Julian's, Malta.",
    }) };
    const service = new BrandBrainBootstrapService(
      repository as never, undefined, reader as never, places);
    return { fields, provider, service };
  }

  it("readable site, no contact: Places contact Suggested + receipt persisted", async () => {
    const { fields, provider, service } = harness();
    const result = await service.build("account-1", "brand-1", {});
    expect(provider.calls).toBeGreaterThan(0);
    const contact = fields.find((f) => f.fieldKey === "identity.contact");
    expect(contact?.value).toContain("2138 0000");
    expect(contact?.state).toBe("inferred"); // Suggested, never auto-confirmed
    expect(String(contact?.evidenceQuote)).toContain("Powered by Google");
    expect(fields.some((f) => f.fieldKey === "identity.places-fallback")).toBe(true);
    expect(result.placesFallback?.retryOf).toBe("contact-missing");
  });

  it("persisted receipt: re-analyze never re-burns Places (quota)", async () => {
    const { provider, service } = harness([{
      id: "f-0", workspaceId: "ws-1", brandId: "brand-1", section: "identity",
      fieldKey: "identity.places-fallback", value: "no-match|live|attempted",
      state: "inferred", version: 1, updatedAt: "2026-12-22T00:00:00Z",
    }]);
    await service.build("account-1", "brand-1", {});
    expect(provider.calls).toBe(0);
    expect(provider.contactCalls).toBe(0);
  });
});
