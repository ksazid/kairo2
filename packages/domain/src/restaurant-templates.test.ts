import { describe, expect, it } from "vitest";
import { RESTAURANT_TEMPLATES, fillTemplate, truthGate, pickMedia } from "./restaurant-templates";

const naanBar = {
  brandName: "Naan Bar Malta",
  products: ["biryani", "naan", "curry"],
  location: "Valletta, Malta",
  confirmedText: "Indian restaurant in Valletta",
};
describe("restaurant templates", () => {
  it("has 20 templates across post/carousel/reel with layered slots", () => {
    expect(RESTAURANT_TEMPLATES).toHaveLength(20);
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
  it("six layout archetypes, de-duplicated copy", () => {
    expect(new Set(RESTAURANT_TEMPLATES.map((t) => t.layout)).size).toBe(6);
    const v = fillTemplate("hero-dish", naanBar);
    expect(v[0]!.slots.body).toBe("Valletta, Malta");
    expect(v[1]!.slots.headline).not.toContain("Naan Bar");
    expect(v[0]!.caption.match(/Naan Bar/g)).toHaveLength(1);
  });
  it("media priority owner > stock > placeholder", () => {
    expect(pickMedia("o.jpg", "s.jpg").source).toBe("owner");
    expect(pickMedia(undefined, "s.jpg").source).toBe("stock");
  });
});
