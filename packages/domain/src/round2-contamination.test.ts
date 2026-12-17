import { describe, expect, it } from "vitest";
import { deepExtractionProposals, type PublicBrandReference } from "./brand-brain-bootstrap";
import { cleanBrandFieldProposals, hasHotelEvidence } from "./brand-field-cleanup";
import {
  BrandDiscoveryPlanService, isContaminatedTopic, projectInitialBrandDiscoveryPlan,
  type BrandDiscoveryPlan, type BrandDiscoveryPlanRepository,
} from "./brand-discovery-plan";
import type { BrandIntelligenceSnapshot } from "./brand-intelligence-snapshot";

/** Round-2 regressions (PR #335 benchmark): Luzzu Cruises read as
 *  fashion/handmade, Domus Zamittello as beauty salon/facials, and
 *  correcting the sector left contaminated Hunter search topics. */
const ref = (title: string, excerpt: string): PublicBrandReference & { sourceId: string } =>
  ({ title, excerpt, url: "https://example.mt/", retrievedAt: "2026-12-17T00:00:00.000Z", sourceId: "s1" });

function pipeline(title: string, excerpt: string) {
  const cleaned = cleanBrandFieldProposals(
    deepExtractionProposals([ref(title, excerpt)]),
    { pageTitle: title, vocabulary: [title, excerpt] },
  );
  const byKey = (k: string) => cleaned.find((i) => i.fieldKey === k)?.value ?? "";
  return { byKey, all: cleaned.map((i) => `${i.fieldKey}: ${i.value}`).join(" | ") };
}

const LUZZU_TITLE = "Luzzu Cruises | Boat Trips in Malta";
const LUZZU = [
  "Luzzu Cruises runs boat trips and harbour cruises from Sliema with swim stops at the Blue Lagoon.",
  "Daily departures, tickets online, open bar on board. Guests love our handmade pastizzi and craft drinks.",
  "Book your day trip to Comino and Gozo. Find us at Sliema Ferries, Malta.",
].join(" ");

const DOMUS_TITLE = "Domus Zamittello | Luxury Suites in Valletta";
const DOMUS = [
  "Domus Zamittello offers luxury suites and rooms in a historic Valletta palazzo. Book your stay with breakfast included.",
  "Guests enjoy our spa corner with facials and massage treatments during their stay. Check-in from 3pm.",
  "Find us in Valletta, Malta. Reserve your suite online.",
].join(" ");

describe("round-2 contamination guard", () => {
  it("Luzzu Cruises is boat tours, never fashion/handmade", () => {
    const { byKey, all } = pipeline(LUZZU_TITLE, LUZZU);
    expect(all).not.toMatch(/fashion|handmade process|gifting/i);
    expect(`${byKey("identity.sector")} ${byKey("identity.category")}`).toMatch(/boat|cruise|experience|tour/i);
  });

  it("Domus Zamittello suites are a hotel, never beauty salon/facials", () => {
    expect(hasHotelEvidence(`${DOMUS_TITLE} ${DOMUS}`)).toBe(true);
    const { byKey, all } = pipeline(DOMUS_TITLE, DOMUS);
    expect(byKey("identity.category")).not.toMatch(/beauty|salon/i);
    expect(byKey("audience.primary")).not.toMatch(/facials/i);
    expect(all).not.toMatch(/beauty salon/i);
  });

  it("contrast: a real salon and real craft maker still classify", () => {
    const salon = pipeline("Elena Hair & Beauty Salon Sliema",
      "Elena is a hair and beauty salon in Sliema offering hair styling, facials, manicures and waxing. Book a treatment with our stylists.");
    expect(`${salon.byKey("identity.sector")} ${salon.byKey("identity.category")}`).toMatch(/salon|beauty|spa/i);
    const craft = pipeline("Mdina Glass | Handmade Glassware Malta",
      "Mdina Glass makes handmade glassware pieces, hand-blown vases and pottery collections in Malta. Shop handmade pieces and gifts.");
    expect(craft.all).toMatch(/handmade|glassware|craft/i);
  });
});

const field = (fieldKey: string, value: string, section = "identity") => ({
  fieldKey, section, value, state: "confirmed" as const, origin: "user-confirmed" as const,
  confidence: { score: 1, level: "high" as const }, sourceIds: [], version: 2,
  updatedAt: "2026-12-17T10:00:00.000Z",
});

function snapshotWith(topics: string): BrandIntelligenceSnapshot {
  return {
    schemaVersion: "1", snapshotVersion: "brand-1@2026-12-17T10:00:00.000Z",
    workspaceId: "workspace-1", brandId: "brand-1", brandName: "Luzzu Cruises",
    status: "ready-for-hunter", hunterReady: true,
    completeness: { score: 92, knownGroups: 6, totalGroups: 6 },
    readiness: { status: "ready", score: 92, brandIntelligenceScore: 90, evidenceCoverage: 84, confidence: 88, gaps: [], generationReady: true, generationGaps: [], evaluatedAt: "2026-12-17T10:00:00.000Z" },
    context: { brandName: "Luzzu Cruises" },
    fields: [
      field("identity.sector", "Hotels & experiences"),
      field("identity.category", "Boat tours"),
      field("identity.products-services", "Boat trips, harbour cruises, swim stops"),
      field("audience.primary", "Visitors and families", "audience"),
      field("content.preferred-topics", topics, "content-strategy"),
    ],
    weakFields: [], readinessGaps: [], evidenceSourceIds: [], activeSourceIds: [],
    performanceMemory: [], updatedAt: "2026-12-17T10:00:00.000Z",
  } as unknown as BrandIntelligenceSnapshot;
}

class MemoryRepo implements BrandDiscoveryPlanRepository {
  readonly versions: BrandDiscoveryPlan[] = [];
  async getLatest(_a: string, brandId: string) { return this.versions.filter((p) => p.brandId === brandId).at(-1); }
  async append(_a: string, plan: BrandDiscoveryPlan) { this.versions.push(structuredClone(plan)); return structuredClone(plan); }
}

describe("correction regenerates search topics", () => {
  it("contaminated topics are dropped at projection", () => {
    expect(isContaminatedTopic("Handmade process", "Hotels & experiences Boat tours")).toBe(true);
    expect(isContaminatedTopic("Gifting moments", "Hotels & experiences Boat tours")).toBe(true);
    expect(isContaminatedTopic("Boat trips", "Hotels & experiences Boat tours")).toBe(false);
    expect(isContaminatedTopic("Handmade process", "Fashion & retail Craft")).toBe(false);
    const plan = projectInitialBrandDiscoveryPlan(
      snapshotWith("Handmade process, Product care, Gifting moments, Customer stories"));
    expect(plan.topics.map((t) => t.name).join(" ")).not.toMatch(/handmade|gifting|product care/i);
    expect(plan.topics.length).toBeGreaterThan(0);
  });

  it("customized plan: sector correction replaces contaminated topics, keeps fitting ones", async () => {
    const repo = new MemoryRepo();
    const service = new BrandDiscoveryPlanService(repo);
    const stale = projectInitialBrandDiscoveryPlan(snapshotWith("Boat trips"));
    repo.versions.push({
      ...stale, state: "customized", snapshotVersion: "brand-1@old",
      topics: [
        { id: "handmade", name: "Handmade process", priority: "High", audience: "Shoppers", audienceOrigin: "brand", entities: ["Handmade process"], sourceClasses: ["Official sources"] },
        { id: "boat", name: "Boat trips", priority: "High", audience: "Visitors and families", audienceOrigin: "brand", entities: ["Boat trips"], sourceClasses: ["Official sources"] },
      ],
    });
    const plan = await service.ensure("account-1", snapshotWith("Boat trips, harbour cruises"));
    expect(plan.topics.map((t) => t.name)).not.toContain("Handmade process");
    expect(plan.topics.map((t) => t.name)).toContain("Boat trips");
    expect(plan.revision).toBe(stale.revision + 1);
  });
});
