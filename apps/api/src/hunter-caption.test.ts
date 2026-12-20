import { describe, expect, it } from "vitest";
import { deterministicHunterCaption, polishHunterCaption, providerUnavailable } from "./hunter-caption";
describe("hunter caption", () => {
  it("strips creative brief labels, keeps hook/cta/attribution", () => {
    const out = polishHunterCaption("Creative brief:\nFormat: image\nHook: Your first dental visit, explained\nVisual direction: bright clinic\nCTA: Message us to book\n\nSample imagery · Photo by Jane Doe on Unsplash", { title: "Dental check-ups in Malta" });
    expect(out).not.toMatch(/creative brief|visual direction|format:/i);
    expect(out).toContain("Your first dental visit, explained.");
    expect(out).toContain("Photo by Jane Doe on Unsplash");
  });
  it("rebuilds brief echo deterministically, no invented price/proof", () => {
    const out = polishHunterCaption("Creative brief:\nTurn signal into post", { title: "Dental check-ups and hygiene in Malta", attribution: "Photo by Ozkan Guner on Unsplash" });
    expect(out).toContain("Dental check-ups and hygiene in Malta.");
    expect(out).toContain("Sample imagery · Photo by Ozkan Guner on Unsplash");
    expect(out).not.toMatch(/€|%|rating|guarantee/i);
  });
  it("fallback caption polished", () => {
    expect(deterministicHunterCaption({ title: "Questions to ask at your check-up" })).toContain("Save this post");
  });
  it("provider unavailable detection", () => {
    expect(providerUnavailable(Object.assign(new Error("x"), { providerCode: "model-unavailable" }))).toBe(true);
    expect(providerUnavailable(new Error("Writing provider unavailable"))).toBe(true);
    expect(providerUnavailable(new Error("validation"))).toBe(false);
  });
});
