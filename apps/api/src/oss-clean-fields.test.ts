import { describe, expect, it } from "vitest";
import { defuddleShadow, detectLanguageFranc, detectLanguageVote, findLocalities, findLocalitiesSync, htmlToCleanText, parsePriceAmount, stripJunkSegments, validateOffers } from "./oss-clean-fields";

describe("oss clean fields", () => {
  it("html-to-text keeps menu prices, drops hrefs", () => {
    const text = htmlToCleanText(`<main><h1>Menu</h1><p>Chicken Biryani <a href="https://bolt.eu/x">€11.99</a></p></main>`);
    expect(text).toContain("Chicken Biryani");
    expect(text).toContain("€11.99");
    expect(text).not.toContain("bolt.eu");
  });
  it("franc restricted finds Maltese, abstains short", () => {
    expect(detectLanguageFranc("Ħġieġ magħmul bl-idejn f'Malta għal rigali sbieħ u djar moderni f'Birkirkara")).toBe("mt");
    expect(detectLanguageFranc("Handmade glass")).toBeUndefined();
  });
  it("language vote agrees on English", async () => {
    await expect(detectLanguageVote("Handmade leather satchels and handbags crafted in the United Kingdom for women who love timeless design and quality materials every day")).resolves.toBe("en");
  });
  it("parsecurrency locale amounts", () => {
    expect(parsePriceAmount("14,95")).toBe(14.95);
    expect(parsePriceAmount("1.200,50")).toBe(1200.5);
  });
  it("zod gate drops junk and missing channel offers", () => {
    const offers = validateOffers([
      { name: "The Mini", amount: 250, currency: "GBP", channel: "website", observedAt: "2026-12-12T00:00:00Z" },
      { name: "Jenny Verified Buyer", amount: 250, currency: "GBP", channel: "website", observedAt: "2026-12-12T00:00:00Z" },
      { name: "Biryani", amount: 10, currency: "EUR", channel: "", observedAt: "2026-12-12T00:00:00Z" },
    ]);
    expect(offers).toHaveLength(1);
    expect(offers[0]?.name).toBe("The Mini");
  });
  it("zod gate drops (0) and truncated NIET offers", () => {
    const offers = validateOffers([
      { name: "Reviews (0)", amount: 1, currency: "EUR", channel: "website", observedAt: "2026-12-12T00:00:00Z" },
      { name: "NIET geschikt", amount: 12, currency: "EUR", channel: "website", observedAt: "2026-12-12T00:00:00Z" },
      { name: "Saté met", amount: 9.5, currency: "EUR", channel: "website", observedAt: "2026-12-12T00:00:00Z" },
      { name: "Chicken Biryani", amount: 14.95, currency: "EUR", channel: "website", observedAt: "2026-12-12T00:00:00Z" },
    ]);
    expect(offers.map((o) => o.name)).toEqual(["Chicken Biryani"]);
    expect(stripJunkSegments("Reviews (0). Seasonal menu with handmade pasta. NIET geschikt voor kinderen.")).toContain("Seasonal menu");
    expect(stripJunkSegments("Reviews (0). Seasonal menu with handmade pasta. NIET geschikt voor kinderen.")).not.toMatch(/\(0\)|NIET/);
  });
  it("wink gazetteer finds Malta localities folded", async () => {
    const found = await findLocalities("Our studio in Birkirkara near Sliema and Mellieha, deliveries to Zejtun");
    expect(found).toContain("Birkirkara");
    expect(found).toContain("Sliema");
  });
  it("junk segments: nav/cookie/recruitment never write fields", () => {
    const cleaned = stripJunkSegments(
      "JOIN OUR TEAM. We use cookies to improve your experience, accept all cookies. " +
      "Frank Salt sells and lets apartments and penthouses in Malta. See all properties. Join us since 1969.");
    expect(cleaned).toContain("apartments and penthouses");
    expect(cleaned.toLowerCase()).not.toContain("join");
    expect(cleaned.toLowerCase()).not.toContain("cookie");
    expect(cleaned.toLowerCase()).not.toContain("see all");
  });
  it("gazetteer sync ranks address locality over passing mention", () => {
    const found = findLocalitiesSync("Delivery areas include Valletta. Visit us at Triq il-Kbira, San Gwann, Malta for butter chicken.");
    expect(found[0]).toBe("San Gwann");
    expect(findLocalitiesSync("Clinics in Sliema, Zejtun and Burmarrad, Malta")).toEqual(
      expect.arrayContaining(["Sliema", "Burmarrad"]));
  });
  it("defuddle shadow never usable when main text is rich", async () => {
    const shadow = await defuddleShadow("<html><body><article><h1>Glass</h1><p>Handmade glass vases €30 in Ta Qali Malta for gifts</p></article></body></html>", "https://example.com", "x".repeat(500), 1);
    expect(shadow.usableAsFallback).toBe(false);
  });
});
