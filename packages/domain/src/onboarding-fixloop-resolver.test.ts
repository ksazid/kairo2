/** Fix loop QA c8bf970 classes 1+8 held-out variants (beyond QA
 *  probes): identity precedence, bot-check context rules, PII,
 *  price formats, compound splitting. Local only. */
import { describe, expect, it } from "vitest";
import { resolveTerminology, scrubPii, splitCompoundNames } from "./terminology-resolver";

describe("identity cluster never flipped by body terms", () => {
  it("café identity + heavy dining body stays café", () => {
    const r = resolveTerminology({ sector: "restaurants", identity: "Brillace Café brillacecafe.mt",
      evidence: "restaurant dining menu kitchen chef tasting menu dinner lunch starters mains desserts wine list reservations" });
    expect(r.primaryCluster).toBe("cafe");
    expect(r.concepts.some((c) => c.cluster === "cafe")).toBe(true);
    expect(r.rejected.some((x) => x.reason.startsWith("contradictory-cluster:restaurant"))).toBe(true);
  });
  it("dental identity + physio body stays dental, physio Suggested only", () => {
    const r = resolveTerminology({ sector: "clinics", identity: "Pearl Dental Clinic",
      evidence: "physiotherapy rehabilitation sports injury physio therapy manual therapy exercise rehabilitation" });
    expect(r.primaryCluster).toBe("dental");
    const physio = r.concepts.filter((c) => c.cluster === "physio");
    expect(physio.every((c) => c.state === "Suggested" && c.offerConfirmable === false)).toBe(true);
    expect(r.rejected.some((x) => x.reason.includes("physio"))).toBe(false);
  });
  it("salon identity + gym body stays hair-beauty", () => {
    const r = resolveTerminology({ sector: "salons-spas-fitness", identity: "Hair Haven Salon",
      evidence: "gym fitness classes membership personal training weights cardio gym membership" });
    expect(r.primaryCluster).toBe("hair-beauty");
  });
  it("lettings identity + sales body stays lettings; sales identity + lettings body stays sales", () => {
    const a = resolveTerminology({ sector: "real-estate", identity: "ProLets lettings",
      evidence: "property for sale apartments for sale buying a home property sales penthouses for sale" });
    expect(a.primaryCluster).toBe("lettings");
    const b = resolveTerminology({ sector: "real-estate", identity: "ABC Property Sales estate agents",
      evidence: "lettings rentals tenants long lets rental properties letting agents" });
    expect(b.primaryCluster).toBe("sales");
  });
  it("held-out: bakery identity + restaurant body; hotel identity + spa body", () => {
    const a = resolveTerminology({ sector: "restaurants", identity: "Crust Bakery",
      evidence: "restaurant dining menu chef kitchen dinner reservations tasting menu" });
    expect(a.primaryCluster).toBe("bakery");
    const b = resolveTerminology({ sector: "hotels", identity: "Palazzo Hotel",
      evidence: "spa massage treatments wellness spa day sauna treatments" });
    expect(b.primaryCluster).toBe("hotel-stays");
  });
  it("identity concept in second cluster is never rejected", () => {
    const r = resolveTerminology({ sector: "clinics", identity: "Pearl Dental and Aesthetics Clinic",
      evidence: "botox fillers dental implants" });
    // Both identity clusters survive as Suggested concepts;
    // only body-only contradictory concepts may be rejected.
    expect(r.concepts.some((c) => c.cluster === "dental")).toBe(true);
    expect(r.concepts.some((c) => c.cluster === "aesthetics")).toBe(true);
  });
});

describe("bot-check novel phrasings fail closed, legit copy passes", () => {
  const junk = [
    "Just a moment... Sliema set menu €50 leading cafe",
    "Verify you're not a robot to continue. Valletta €20",
    "Error 429 too many requests. Birkirkara",
    "Security check required before accessing this site. Mosta",
    "Attention Required! Cloudflare Ray ID: abc. Gzira",
    "Please complete the captcha. San Gwann €99",
    "403 Forbidden. Access denied by server. Naxxar",
    "Checking if the site connection is secure. Paola",
    "Human verification in progress. Fgura",
  ];
  it.each(junk)("bot-check: %s", (evidence) => {
    const r = resolveTerminology({ sector: "restaurants", identity: "Brillace Café", evidence });
    expect(r.botCheck).toBe(true);
    expect(r.primaryCluster).toBe("cafe");
    expect(r.town).toBeNull();
    expect(r.residuals.some((x) => x.field === "enrichment")).toBe(true);
    expect(r.residuals.some((x) => x.field === "price")).toBe(false);
    expect(r.concepts.every((c) => c.provenance.source !== "evidence")).toBe(true);
  });
  const legit = [
    "Rooms from €403 per night in Sliema, coffee and brunch",
    "Set menu 403 euros for a group in Valletta, cafe open daily",
    "We removed the captcha from our booking page. Cafe in Mosta serving coffee",
    "Captcha-free booking and specialty coffee in Birkirkara",
    "Our cloudflare-powered site loads fast. Cafe in Gzira",
  ];
  it.each(legit)("not bot-check: %s", (evidence) => {
    const r = resolveTerminology({ sector: "restaurants", identity: "Brillace Café", evidence });
    expect(r.botCheck).toBe(false);
    expect(r.town).toBeNull();
    expect(r.residuals.some((x) => x.field === "town")).toBe(true);
  });
});

describe("PII scrub, price formats, compounds (class 8)", () => {
  it("scrubs spaced/dotted phone, [at][dot] email, IBAN", () => {
    for (const raw of ["call 99 12 34 56 today", "call 99.12.34.56", "tel +356 9912 3456",
      "mail info [at] pearl [dot] com.mt", "mail info(at)pearl(dot)com",
      "pay MT84 MALT 0110 0001 2345 MTLC AST0 01S now"]) {
      const out = scrubPii(raw);
      expect(out.found, raw).toBe(true);
      expect(out.text).toContain("[pii]");
    }
    expect(scrubPii("open 2026.12.23 in Sliema").found).toBe(false);
  });
  it("price formats residual: 50€, euros, % off, free consultation", () => {
    for (const evidence of ["treatments 50€ in Mosta", "consultation 50 euros",
      "20% off this week", "20 % discount on stays", "free consultation for new patients",
      "complimentary assessment included", "free first visit"]) {
      const r = resolveTerminology({ sector: "clinics", identity: "Pearl Dental Clinic", evidence });
      expect(r.residuals.some((x) => x.field === "price"), evidence).toBe(true);
    }
  });
  it("compound names split: pearldentalclinic / NailBar / PhysioPro + held-out", () => {
    expect(splitCompoundNames("pearldentalclinic")).toMatch(/pearl dental clinic/i);
    expect(splitCompoundNames("NailBar")).toMatch(/nail bar/i);
    expect(splitCompoundNames("PhysioPro")).toMatch(/physio pro/i);
    expect(splitCompoundNames("glowbeautysalon")).toMatch(/glow beauty salon/i);
    expect(splitCompoundNames("barber")).toBe("barber");
    const r = resolveTerminology({ identity: "pearldentalclinic.mt", evidence: "implants and orthodontics in Mosta" });
    expect(r.sector).toBe("clinics");
    expect(r.primaryCluster).toBe("dental");
    const n = resolveTerminology({ sector: "salons-spas-fitness", identity: "NailBar Malta", evidence: "manicures and pedicures" });
    expect(n.primaryCluster).toBe("hair-beauty");
  });
});
