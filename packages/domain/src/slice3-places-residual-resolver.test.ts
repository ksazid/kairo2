/** Slice 3 held-out: Places confidence gate (Q6/Q19), residual
 *  queue redesign (Q5/Q7–Q11/Q20), resolver wiring into the
 *  onboarding residual queue (SkinLab/Brillace/Perry classes).
 *  Fixtures are labelled audit classes, not live data. No Places
 *  network calls: stub provider only. */
import { describe, expect, it } from "vitest";
import {
  placesConfidenceGate, placesProposals, PlacesFallbackService,
  PLACES_ENTERPRISE_MONTHLY_HARD_CAP, PLACES_TOWN_CONTACT_SCORE,
  resolvePlacesConfig, type PlaceCandidate, type PlacesProvider,
} from "./places-fallback";
import {
  applyResidualAnswer, placesTownOptions, residualQueueFromFields, residualQuestionsFromFields,
  residualSkippedValue, RESIDUAL_SKIPPED_FIELD, type WiringField,
} from "./brand-brain-wiring";

const DATE = "2026-12-23";
const F = (fieldKey: string, value: string, state = "inferred", section = "identity",
  evidenceQuote?: string): WiringField =>
  ({ fieldKey, value, state, section, ...(evidenceQuote ? { evidenceQuote } : {}) });
const place = (extra: Partial<PlaceCandidate> = {}): PlaceCandidate => ({
  placeId: "fixture-1", name: "Waterfront Hotel", category: "Hotel",
  address: "Triq ix-Xatt, Gzira, Malta", locality: "Gzira", country: "MT",
  phone: "2133 0000", website: "https://waterfront.example.mt", ...extra,
});
const keys = (ps: ReturnType<typeof placesProposals>) => ps.map((p) => p.fieldKey);

describe("Places confidence gate: town/contact need >=80 or corroboration", () => {
  it("threshold is 80 and the 900/month cap is unchanged", () => {
    expect(PLACES_TOWN_CONTACT_SCORE).toBe(80);
    expect(PLACES_ENTERPRISE_MONTHLY_HARD_CAP).toBe(900);
    expect(resolvePlacesConfig({ PLACES_ENTERPRISE_MONTHLY_CAP: "5000" })
      .enterpriseMonthlyCap).toBe(900);
  });

  it.each([49, 50, 79])("score %i: no town/contact proposal, identity still Suggested", (score) => {
    const proposals = placesProposals(place(), score, "live");
    // Country-only geography may propose; the TOWN may not.
    expect(proposals.find((p) => p.fieldKey === "identity.geography")?.value)
      .toBe("Malta");
    expect(keys(proposals)).not.toContain("identity.contact");
    // Sector/offer/audience identity suggestions survive, Suggested
    // only, Powered by Google retained on every receipt.
    expect(keys(proposals)).toContain("identity.sector-pack-id");
    expect(proposals.every((p) => p.typedFact.state === "Suggested"
      && p.typedFact.confirmedBy === null)).toBe(true);
    expect(proposals.every((p) => p.evidenceQuote.startsWith("Powered by Google"))).toBe(true);
    // Gated town does not leak into description or receipt town.
    const description = proposals.find((p) => p.fieldKey === "identity.description");
    expect(description?.value).not.toContain("Gzira");
    expect(proposals.every((p) => p.typedFact.provenance.town === undefined)).toBe(true);
    expect(placesConfidenceGate(place(), score)).toMatchObject({
      townContactAllowed: false, reason: "low-score", candidates: ["Gzira"],
    });
  });

  it("score 80 boundary: town/contact proposed as Suggested", () => {
    const proposals = placesProposals(place(), 80, "live");
    expect(proposals.find((p) => p.fieldKey === "identity.geography")?.value)
      .toBe("Gzira, Malta");
    expect(keys(proposals)).toContain("identity.contact");
  });

  it("95 wrong town: website-town conflict beats score, residual candidates", () => {
    const gate = placesConfidenceGate(place(), 95, { websiteTown: "Sliema" });
    expect(gate).toMatchObject({ townContactAllowed: false, reason: "town-conflict" });
    expect(gate.candidates).toEqual(["Sliema", "Gzira"]);
    const proposals = placesProposals(place(), 95, "live", { websiteTown: "Sliema" });
    expect(proposals.find((p) => p.fieldKey === "identity.geography")?.value)
      .toBe("Malta"); // country only, never the wrong town
    expect(keys(proposals)).not.toContain("identity.contact");
  });

  it("corroborated low score: website locality or contact match allows", () => {
    for (const corroboration of [{ websiteTown: "Gzira" }, { knownPhone: "+356 2133 0000" }]) {
      const proposals = placesProposals(place(), 55, "live", corroboration);
      expect(keys(proposals), JSON.stringify(corroboration)).toContain("identity.geography");
      expect(keys(proposals), JSON.stringify(corroboration)).toContain("identity.contact");
      expect(placesConfidenceGate(place(), 55, corroboration).reason).toBe("corroborated");
    }
  });

  it("lookup: gated town travels as townResidual, never result.town", async () => {
    const provider: PlacesProvider = {
      mode: "live",
      search: async () => [place({ website: undefined, phone: undefined })],
      contact: async () => ({ phone: "2133 0000", website: "https://waterfront.example.mt" }),
    };
    const service = new PlacesFallbackService(
      { enabled: true, mode: "live", cacheTtlMs: 0, dailyCap: Number.POSITIVE_INFINITY,
        enterpriseDailyCap: null, enterpriseMonthlyCap: 900 },
      provider, Date.now,
      { kind: "in-memory",
        reserve: async () => ({ allowed: true, monthCalls: 1, dayCalls: 1 }),
        snapshot: async () => ({ monthCalls: 1, dayCalls: 1 }) });
    const result = await service.lookup({
      brandName: "Waterfront Hotel", websiteUrl: "https://waterfront.example.mt",
      needContact: true, websiteTown: "Sliema",
    });
    expect(result.status).toBe("suggested");
    expect(result.town).toBeUndefined();
    expect(result.townResidual).toMatchObject({
      reason: "town-conflict", candidates: ["Sliema", "Gzira"],
      attribution: "Powered by Google",
    });
    expect(result.confidenceGate?.townContactAllowed).toBe(false);
    expect(result.proposals.find((p) => p.fieldKey === "identity.geography")?.value)
      .toBe("Malta");
    expect(result.proposals.map((p) => p.fieldKey)).not.toContain("identity.contact");
    expect(result.autoConfirmed).toEqual([]);
    // Owner branch pick corroborates that branch's town/contact.
    const picked = service.proposalsForPick(result, "fixture-1");
    expect(picked.map((p) => p.fieldKey)).toContain("identity.geography");
  });
});

describe("residual queue: all named, honest taps, answered-or-skip persists", () => {
  const clinic: WiringField[] = [
    F("identity.name", "Harbour Clinic", "confirmed"),
    F("identity.sector-pack-id", "clinics", "confirmed"),
    F("identity.products-services", "Dental treatments", "confirmed"),
  ];

  it("full queue beyond 3: town/price/feature/audience/objective/tone/contact", () => {
    const queue = residualQueueFromFields(clinic, "clinics", DATE);
    expect(queue.open.map((q) => q.slot)).toEqual([
      "location", "consultation", "specialties", "audience",
      "objective", "tone", "ctaContact",
    ]);
    expect(queue.openCount).toBe(7);
    expect(queue.tapsLabel).toBe("3 taps + 7 residual questions");
    expect(queue.all.every((q) => q.state === "open" && q.question)).toBe(true);
    // Audience/objective/tone carry owner-choice options, never facts.
    expect(queue.open.find((q) => q.slot === "audience")?.options)
      .toContain("Local patients");
    expect(queue.open.find((q) => q.slot === "objective")?.options.length)
      .toBeGreaterThan(1);
    expect(queue.open.find((q) => q.slot === "tone")?.options.length)
      .toBeGreaterThan(1);
  });

  it("answering the first 3 reveals the rest — queue persists, not capped", () => {
    let fields = clinic;
    const first3 = residualQuestionsFromFields(fields, "clinics", DATE).slice(0, 3);
    for (const q of first3)
      fields = applyResidualAnswer(fields, q,
        q.slot === "location" ? "Mosta, Malta"
          : q.slot === "consultation" ? "Consultation — EUR 50" : "Implants, orthodontics");
    const rest = residualQuestionsFromFields(fields, "clinics", DATE);
    expect(rest.map((q) => q.slot)).toEqual(
      ["audience", "objective", "tone", "ctaContact"]);
  });

  it("skip persists across reload for audience/objective/tone/contact/enrichment", () => {
    for (const slot of ["audience", "objective", "tone", "ctaContact"]) {
      const stored = residualSkippedValue(clinic, slot);
      const reloaded = [...clinic,
        F(RESIDUAL_SKIPPED_FIELD, stored, "confirmed", "content-strategy")];
      const queue = residualQueueFromFields(reloaded, "clinics", DATE);
      expect(queue.open.map((q) => q.slot), slot).not.toContain(slot);
      // Named in the all/skipped list with skip state, not Missing.
      expect(queue.skipped.map((q) => q.slot), slot).toContain(slot);
      expect(queue.skipped.find((q) => q.slot === slot)?.state).toBe("skipped");
    }
    // Ask-later skip syncs into the residual queue (alias group).
    const askSkipped = [...clinic, F(RESIDUAL_SKIPPED_FIELD,
      "ask:audience.primary", "confirmed", "content-strategy")];
    expect(residualQueueFromFields(askSkipped, "clinics", DATE)
      .open.map((q) => q.slot)).not.toContain("audience");
    const askObjective = [...clinic, F(RESIDUAL_SKIPPED_FIELD,
      "ask:goals.objectives", "confirmed", "content-strategy")];
    expect(residualQueueFromFields(askObjective, "clinics", DATE)
      .open.map((q) => q.slot)).not.toContain("objective");
  });

  it("answered audience/objective/tone/contact close and stay closed", () => {
    let fields = clinic;
    for (const q of residualQuestionsFromFields(fields, "clinics", DATE)
      .filter((x) => ["audience", "objective", "tone", "ctaContact"].includes(x.slot)))
      fields = applyResidualAnswer(fields, q, q.options[0] ?? "Message us on WhatsApp");
    const queue = residualQueueFromFields(fields, "clinics", DATE);
    for (const slot of ["audience", "objective", "tone", "ctaContact"])
      expect(queue.all.map((q) => q.slot), slot).not.toContain(slot);
  });
});

describe("resolver wiring into residual queue", () => {
  it("SkinLab: aesthetics cluster Suggested+receipt, no health-checks, price residual", () => {
    const fields = [
      F("identity.name", "SkinLab Malta", "confirmed"),
      F("identity.sector-pack-id", "clinics"),
      F("identity.description",
        "Medical aesthetics clinic. Botox, dermal fillers, laser hair removal and skin treatments in Is-Swieqi. Consultation €50."),
      F("identity.products-services", "Clinic appointments and health checks"),
      F("identity.geography", "Swieqi, Malta"),
    ];
    const queue = residualQueueFromFields(fields, "clinics", DATE,
      { brandName: "SkinLab Malta", websiteUrl: "https://skinlab.example.mt" });
    const feature = queue.open.find((q) => q.slot === "specialties");
    expect(feature, JSON.stringify(queue.open.map((q) => q.slot))).toBeDefined();
    expect(feature!.receipt).toContain("Suggested cluster aesthetics");
    expect(feature!.receipt).toContain("owner must confirm");
    expect(feature!.options.join(" ")).not.toMatch(/health checks/i);
    expect(queue.open.map((q) => q.slot)).toContain("consultation"); // price residual
    const town = queue.open.find((q) => q.slot === "location");
    // Fix-loop5 A.2: geography without Places/structured
    // provenance is typed, never a tap candidate.
    expect(town?.options).toEqual([]);
  });

  it("Brillace Café: café cluster beats dining copy, no restaurant-dining option", () => {
    const fields = [
      F("identity.name", "Brillace Café", "confirmed"),
      F("identity.sector-pack-id", "hospitality"),
      F("identity.description",
        "Dining and kitchen menus, a la carte dinner menu and fresh pasta in Gzira. Specialty coffee, pistachio croissant and brunch."),
      F("identity.products-services", "Restaurant dining and menus"),
      F("identity.geography", "Gzira, Malta"),
    ];
    const queue = residualQueueFromFields(fields, "hospitality", DATE,
      { brandName: "Brillace Café", websiteUrl: "https://brillacecafe.example.mt" });
    const feature = queue.open.find((q) => q.slot === "cuisine");
    expect(feature).toBeDefined();
    expect(feature!.receipt).toContain("Suggested cluster cafe");
    expect(feature!.options.join(" ")).not.toMatch(/restaurant dining/i);
  });

  it("Perry bot-check: enrichment residual, identity Suggested only", () => {
    const fields = [
      F("identity.name", "Perry Estate Agents", "confirmed"),
      F("identity.sector-pack-id", "real-estate"),
      F("identity.description", "Verify you are human. Cloudflare captcha."),
      F("identity.products-services", "Property sales", "confirmed"),
      F("identity.geography", "Sliema, Malta"),
      F("content.enrichment-residual",
        "bot-check: site could not be read — confirm main services manually",
        "inferred", "content-strategy"),
      F("identity.places-fallback", "suggested|live|attempted||90||||name:Perry Estate Agents",
        "inferred", "identity", "Powered by Google · match 90/100 · Suggested — owner must confirm."),
    ];
    const queue = residualQueueFromFields(fields, "real-estate", DATE,
      { brandName: "Perry Estate Agents", websiteUrl: "https://perry.example.mt" });
    // QA A.5 dedupe by field: enrichment merges into the single
    // identity.products-services question (bot-check wording kept),
    // never a second ask for the same field.
    const enrichment = queue.open.find((q) => q.fieldKey === "identity.products-services");
    expect(enrichment).toBeDefined();
    expect(queue.open.filter((q) => q.fieldKey === "identity.products-services")).toHaveLength(1);
    expect(enrichment).toMatchObject({ reason: "bot-check", state: "open" });
    expect(enrichment!.question).toMatch(/bot check/i);
    // Skipping the merged question persists (legacy enrichment
    // skip alias closes it; one field, one question).
    const skipped = [...fields, F(RESIDUAL_SKIPPED_FIELD,
      residualSkippedValue(fields, "enrichment"), "confirmed", "content-strategy")];
    const after = residualQueueFromFields(skipped, "real-estate", DATE);
    expect(after.open.some((q) => q.fieldKey === "identity.products-services")).toBe(false);
    expect(after.skipped.some((q) => q.fieldKey === "identity.products-services")).toBe(true);
  });

  it("legacy sub-80 Places receipt town never resurfaces as tap option", () => {
    const legacy = [
      F("identity.places-fallback", "suggested|live|attempted|Gzira|49",
        "inferred", "identity",
        "Powered by Google · match 49/100 · town Gzira · slot placesReceipt · Suggested — owner must confirm."),
    ];
    expect(placesTownOptions(legacy).options).toEqual([]);
    const high = [
      F("identity.places-fallback", "suggested|live|attempted|Gzira|88",
        "inferred", "identity",
        "Powered by Google · match 88/100 · town Gzira · slot placesReceipt · Suggested — owner must confirm."),
    ];
    expect(placesTownOptions(high).options).toEqual(["Gzira, Malta"]);
  });

  it("town conflict: candidates named, no silent pick", () => {
    const fields = [
      F("identity.name", "Waterfront Hotel", "confirmed"),
      F("identity.sector-pack-id", "hotels-experiences"),
      F("identity.geography", "Sliema, Malta"),
      F("identity.branch-options", "Sliema, Malta | Gzira, Malta",
        "inferred", "identity",
        "Powered by Google · town residual (town-conflict, match 95/100): candidates Sliema, Malta or Gzira, Malta · slot branch · Suggested — owner must confirm."),
    ];
    const queue = residualQueueFromFields(fields, "hotels-experiences", DATE);
    const town = queue.open.find((q) => q.slot === "location");
    expect(town).toMatchObject({ reason: "town-conflict" });
    expect(town!.options).toEqual(["Sliema, Malta", "Gzira, Malta"]);
    expect(town!.question).toContain("Sliema or Gzira");
    expect(town!.receipt).toContain("Powered by Google");
  });
});
