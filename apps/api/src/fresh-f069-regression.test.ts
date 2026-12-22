/** Fresh f069237 API layer: Hunter caption TEST/glue/foreign-brand,
 *  broken brand-photo reachability, save-layer facts binding. */
import { describe, expect, it } from "vitest";
import { deterministicHunterCaption, polishHunterCaption } from "./hunter-caption";
import { reachableMediaUrls } from "./simple-creation-routes";
import { confirmedFactsFromBrandFields } from "./template-media";

describe("fresh f069237 hunter caption", () => {
  it("TEST label and glued name never reach caption/headline/CTA", () => {
    const caption = deterministicHunterCaption({
      title: "TEST f069237 Hotel - GeorgeHotel stays",
      cta: "TEST f069237 Hotel - Book now",
      locality: "San %C4%A0wann, Malta",
      sector: "hotels-experiences",
      brandName: "TEST f069237 Hotel - GeorgeHotel",
    });
    expect(caption).not.toMatch(/TEST|f069237|GeorgeHotel|%C4/);
    expect(caption).toContain("San Gwann");
  });
  it("foreign-brand caption rebuilds deterministically", () => {
    const polished = polishHunterCaption(
      "Fernando Gastrotheque serves the best tasting menu in town, book your table with us this weekend for dinner.",
      { title: "Hotel stays", sector: "hotels-experiences", brandName: "George Hotel", foreignBrandNames: ["Fernando Gastrotheque"] },
    );
    expect(polished).not.toContain("Fernando");
  });
});

describe("fresh f069237 media reachability", () => {
  it("dead brand photos are excluded so labelled stock fills", async () => {
    const fetchImpl = (async (url: string) => url.includes("dead")
      ? new Response(null, { status: 404 })
      : new Response(null, { status: 200, headers: { "content-type": "image/jpeg" } })) as typeof fetch;
    await expect(reachableMediaUrls(
      ["https://cdn.example.com/dead.jpg", "https://cdn.example.com/room.jpg"], fetchImpl,
    )).resolves.toEqual(["https://cdn.example.com/room.jpg"]);
  });
});

describe("fresh f069237 save facts binding", () => {
  it("foreign-brand confirmed facts do not support the draft", () => {
    const facts = confirmedFactsFromBrandFields("George Hotel", [
      { fieldKey: "identity.products-services", value: "Dental implants", state: "confirmed", brandId: "brand-b" },
      { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed", brandId: "brand-a" },
    ], "brand-a");
    expect(facts.products).toEqual([]);
    expect(facts.location).toBe("Sliema, Malta");
  });
});
