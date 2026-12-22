/**
 * Pre-save admission eval (fresh f069237 follow-up): per-slot
 * score/verdict/reasons, deterministic repair only, ask-owner
 * ambiguous, block junk — negative control: junk confirmed input
 * must not save as Confirmed.
 */
import { describe, expect, it } from "vitest";
import { evaluateAdmission, evaluateDraftAdmission, evaluateFieldAdmission } from "./admission-eval";
import { KairoService, type KairoRepository } from "./index";
import { typedFactFromField } from "./typed-fact";

describe("admission eval per slot", () => {
  it("clean values admit at high score", () => {
    const result = evaluateAdmission([
      { fieldKey: "identity.name", value: "George Hotel" },
      { fieldKey: "identity.geography", value: "St Julian's, Malta" },
      { fieldKey: "identity.products-services", value: "Hotel stays and rooms" },
      { fieldKey: "identity.offers", value: "Set menu — EUR 32 (website · 2026-12-22)" },
      { fieldKey: "audience.primary", value: "Couples and leisure travellers" },
      { fieldKey: "identity.sector-pack-id", value: "hotels-experiences" },
      { fieldKey: "content.brand-photos", value: "https://cdn.example.com/hotel-room.jpg" },
    ], { brandId: "brand-a" });
    expect(result.verdict).toBe("admit");
    expect(result.score).toBeGreaterThanOrEqual(85);
    expect(result.receipt).toContain("admission name");
  });
  it("deterministic repairs only: name spacing, TEST strip, town decode, broken media", () => {
    const name = evaluateFieldAdmission("identity.name", "TEST f069237 Hotel - GeorgeHotel");
    expect(name.verdict).toBe("repair");
    expect(name.repairedValue).toBe("George Hotel");
    expect(name.reasons).toContain("test-label");
    const town = evaluateFieldAdmission("identity.geography", "San %C4%A0wann, Malta");
    expect(town.verdict).toBe("repair");
    expect(town.repairedValue).toBe("San Gwann, Malta");
    const media = evaluateFieldAdmission("content.brand-photos", "https://example.com/placeholder.jpg");
    expect(media.verdict).toBe("repair");
    expect(media.mediaFallback).toBe("labelled-stock");
    expect(media.repairedValue).toBe("");
  });
  it("ambiguous asks owner; junk blocks", () => {
    expect(evaluateFieldAdmission("identity.geography", "Malta").verdict).toBe("ask-owner");
    expect(evaluateFieldAdmission("identity.offers", "Rooms — EUR 120").verdict).toBe("ask-owner");
    for (const [fieldKey, value] of [
      ["identity.products-services", "Welcome to a home away from home"],
      ["identity.products-services", "Home, About, Gallery, Contact, Blog, FAQ"],
      ["identity.offers", "Suite stay — EUR 1,200 / GBP 1,000 per night"],
      ["audience.primary", "\"We welcome you to our wonderful hotel\""],
      ["identity.description", "Guaranteed best in Malta, miracle cure"],
    ] as const) {
      const slot = evaluateFieldAdmission(fieldKey, value);
      expect(slot.verdict, `${fieldKey}: ${value}`).toBe("block");
      expect(slot.score).toBeLessThan(40);
    }
    const foreign = evaluateAdmission(
      [{ fieldKey: "identity.offers", value: "Implants EUR 900", brandId: "brand-b" }],
      { brandId: "brand-a" });
    expect(foreign.verdict).toBe("block");
    expect(foreign.slots[0]!.reasons).toContain("cross-brand");
  });
  it("draft admission blocks blocked claims, admits owner copy", () => {
    expect(evaluateDraftAdmission({
      title: "A stay worth slowing down for",
      caption: "Rooms at George Hotel in St Julian's. Book direct.",
      cta: "Check availability",
    }).verdict).toBe("admit");
    expect(evaluateDraftAdmission({
      title: "Guaranteed results", caption: "Miracle cure, best in Malta.",
    }).verdict).toBe("block");
  });
  it("score distribution across a mixed batch is reported", () => {
    const batch = [
      ["identity.name", "George Hotel"], ["identity.name", "GeorgeHotel"],
      ["identity.geography", "Sliema, Malta"], ["identity.geography", "Malta"],
      ["identity.geography", "San %C4%A0wann, Malta"],
      ["identity.products-services", "Dental implants"],
      ["identity.products-services", "Welcome to a home away from home"],
      ["identity.offers", "Set menu — EUR 32 (website · 2026-12-22)"],
      ["identity.offers", "Suite — EUR 1,200 / GBP 1,000"],
      ["content.brand-photos", "https://cdn.example.com/room.jpg"],
      ["content.brand-photos", "https://example.com/logo.png"],
      ["audience.primary", "Local patients"],
    ] as const;
    const slots = batch.map(([fieldKey, value]) => evaluateFieldAdmission(fieldKey, value));
    const distribution = {
      admit: slots.filter((s) => s.verdict === "admit").length,
      repair: slots.filter((s) => s.verdict === "repair").length,
      askOwner: slots.filter((s) => s.verdict === "ask-owner").length,
      block: slots.filter((s) => s.verdict === "block").length,
      scores: slots.map((s) => s.score),
    };
    // Distribution: 6 admit / 3 repair / 1 ask-owner / 2 block.
    expect(distribution).toMatchObject({ admit: 6, repair: 3, askOwner: 1, block: 2 });
    expect(Math.min(...distribution.scores)).toBeLessThan(40);
    expect(Math.max(...distribution.scores)).toBe(100);
  });
  it("admission persists in typed-fact provenance receipt", () => {
    const fact = typedFactFromField({
      fieldKey: "identity.name", value: "George Hotel", state: "inferred",
      evidenceQuote: "admission name 65/100 repair (test-label,name-glued) · homepage title",
    }, "brand-a");
    expect(fact.provenance.admission).toEqual({
      score: 65, verdict: "repair", reasons: ["test-label", "name-glued"],
    });
  });
});

describe("negative control: junk confirmed must not save Confirmed", () => {
  function fakeService(withSource: boolean) {
    const calls: string[] = [];
    const repo = {
      getBrandForAccount: async () => ({ id: "brand-a", workspaceId: "w1", name: "George Hotel" }),
      listKnowledgeSources: async () => withSource ? [{ id: "src-1" }] : [],
      putConfirmedBrandBrainField: async (_a: string, _b: string, fieldKey: string, input: { value: string }) => {
        calls.push(`confirmed:${fieldKey}:${input.value}`);
        return { fieldKey, value: input.value, state: "confirmed" };
      },
      recordInferredBrandBrainField: async (_a: string, _b: string, input: { fieldKey: string; value: string; evidenceQuote?: string }) => {
        calls.push(`inferred:${input.fieldKey}:${input.value}`);
        return { fieldKey: input.fieldKey, value: input.value, state: "inferred", evidenceQuote: input.evidenceQuote };
      },
    } as unknown as KairoRepository;
    return { service: new KairoService(repo), calls };
  }
  it("tagline offer downgrades to Suggested with reason", async () => {
    const { service, calls } = fakeService(true);
    const saved = await service.putBrandBrainField("acct", "brand-a", "identity.products-services", {
      section: "identity", value: "Welcome to a home away from home",
    } as never);
    expect(saved.state).toBe("inferred");
    expect(calls.some((c) => c.startsWith("confirmed:"))).toBe(false);
    expect(saved.evidenceQuote).toContain("admission");
    expect(saved.evidenceQuote).toContain("block");
  });
  it("junk with no source is rejected Unknown, never confirmed", async () => {
    const { service, calls } = fakeService(false);
    await expect(service.putBrandBrainField("acct", "brand-a", "identity.offers", {
      section: "identity", value: "Suite stay — EUR 1,200 / GBP 1,000 per night",
    } as never)).rejects.toThrow(/not saved as confirmed/);
    expect(calls).toEqual([]);
  });
  it("repairable name saves repaired Confirmed; clean offer admits", async () => {
    const { service, calls } = fakeService(true);
    const repaired = await service.putBrandBrainField("acct", "brand-a", "identity.name", {
      section: "identity", value: "TEST f069237 Hotel - GeorgeHotel",
    } as never);
    expect(repaired.state).toBe("confirmed");
    expect(repaired.value).toBe("George Hotel");
    const clean = await service.putBrandBrainField("acct", "brand-a", "identity.products-services", {
      section: "identity", value: "Hotel stays and rooms",
    } as never);
    expect(clean.state).toBe("confirmed");
    expect(calls.filter((c) => c.startsWith("confirmed:"))).toHaveLength(2);
  });
});
