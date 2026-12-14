import { describe, expect, it } from "vitest";
import { RESTAURANT_TEMPLATES, TEMPLATE_POOL_COUNTS, fillTemplate, truthGate, pickMedia, splitChecklistItems } from "./restaurant-templates";

const naanBar = {
  brandName: "Naan Bar Malta",
  products: ["biryani", "naan", "curry"],
  location: "Valletta, Malta",
  confirmedText: "Indian restaurant in Valletta",
};
describe("restaurant templates", () => {
  it("pool: 38 templates, 16 post / 12 carousel / 10 reel, layered slots", () => {
    expect(TEMPLATE_POOL_COUNTS).toEqual({ total: 38, post: 16, carousel: 12, reel: 10 });
    expect(new Set(RESTAURANT_TEMPLATES.map((t) => t.id)).size).toBe(38);
    for (const tpl of RESTAURANT_TEMPLATES) {
      expect(tpl.goal).toBeTruthy(); expect(tpl.sectors.length).toBeGreaterThan(0);
      expect(tpl.slotRules).toContain("photo-replaceable");
      expect(["Poppins", "Inter", "Montserrat"]).toContain(tpl.fontPair.heading);
    }
    for (const f of ["post", "carousel", "reel"]) expect(RESTAURANT_TEMPLATES.some((t) => t.format === f)).toBe(true);
    expect(RESTAURANT_TEMPLATES[0]!.layers.map((l) => l.kind)).toContain("photo");
  });
  it("Naan Bar golden: 3 variants, truth pass, placeholder media labelled", () => {
    const v = fillTemplate("hero-dish", naanBar);
    expect(v).toHaveLength(3);
    expect(v[0]!.slots.headline).toContain("Biryani");
    expect(v.every((x) => x.truth.pass)).toBe(true);
    expect(v[0]!.media.source).toBe("placeholder");
  });
  it("truth gate blocks unsupported local/best claims and unprovenanced price", () => {
    expect(truthGate("Best local biryani €10", naanBar).pass).toBe(false);
    expect(fillTemplate("price-anchor", naanBar)[0]!.truth.pass).toBe(false);
    const withPrice = { ...naanBar, offers: [{ name: "biryani", price: "€10", channel: "in-store", observedDate: "2026-12-12" }] };
    expect(fillTemplate("price-anchor", withPrice)[0]!.truth.pass).toBe(true);
  });
  it("14 layout archetypes, de-duplicated copy", () => {
    expect(new Set(RESTAURANT_TEMPLATES.map((t) => t.layout)).size).toBe(14);
    const v = fillTemplate("hero-dish", naanBar);
    expect(v[0]!.slots.body).toBe("Valletta, Malta");
    expect(v[1]!.slots.headline).not.toContain("Naan Bar");
    expect(v[0]!.caption.match(/Naan Bar/g)).toHaveLength(1);
  });
  it("checklist separators: bullet, pipe, newline, numbered prefixes", () => {
    expect(splitChecklistItems("Tyre pressure \u2022 Chain \u2022 Lights \u2022 Fuel"))
      .toEqual(["Tyre pressure", "Chain", "Lights", "Fuel"]);
    expect(splitChecklistItems("Tyres | Chain | Lights")).toEqual(["Tyres", "Chain", "Lights"]);
    expect(splitChecklistItems("Tyres\nChain\nLights")).toEqual(["Tyres", "Chain", "Lights"]);
    expect(splitChecklistItems("1. Tyres\n2) Chain\n- Lights\n\u2022 Fuel"))
      .toEqual(["Tyres", "Chain", "Lights", "Fuel"]);
    expect(splitChecklistItems("Tyres; Chain, Lights \u00b7 Fuel; Extra"))
      .toEqual(["Tyres", "Chain", "Lights", "Fuel"]);
  });
  it("media priority owner > stock > placeholder", () => {
    expect(pickMedia("o.jpg", "s.jpg").source).toBe("owner");
    expect(pickMedia(undefined, "s.jpg").source).toBe("stock");
  });
});

describe("pool truth rules", () => {
  it("proof template fails without review evidence, passes with it", () => {
    expect(fillTemplate("testimonial-proof", naanBar)[0]!.truth.pass).toBe(false);
    const withProof = { ...naanBar, confirmedText: "Review quote: lovely naan, rated 5 star" };
    expect(fillTemplate("testimonial-proof", withProof)[0]!.truth.pass).toBe(true);
  });
  it("countdown fails without confirmed date; discount needs provenance", () => {
    expect(fillTemplate("countdown-event", naanBar)[0]!.truth.pass).toBe(false);
    expect(truthGate("50% off biryani", naanBar).pass).toBe(false);
    expect(truthGate("Customers love our 5-star biryani", naanBar).pass).toBe(false);
  });
});
