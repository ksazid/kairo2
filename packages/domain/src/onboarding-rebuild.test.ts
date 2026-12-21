import { describe, expect, it } from "vitest";
import { runOnboardingStraightPath, scrapeStandard, inferSuggestions, straightPathProposals, mergeStraightPathProposals } from "./onboarding-rebuild";

const page = (title: string, body: string, extra = "") =>
  `<html><head><title>${title}</title>${extra}</head><body><main><h1>${title}</h1>${body}<p>${"Real brand content for customers in Malta. ".repeat(40)}</p></main></body></html>`;
const stock = [
  { url: "https://stock/gym.jpg", alt: "gym fitness training workout", attribution: "Pexels" },
  { url: "https://stock/hotel.jpg", alt: "hotel pool sea view room", attribution: "Pexels" },
  { url: "https://stock/food.jpg", alt: "restaurant table plated food chef", attribution: "Pexels" },
  { url: "https://stock/home.jpg", alt: "modern apartment interior living room", attribution: "Pexels" },
  { url: "https://stock/clinic.jpg", alt: "dental clinic patient consultation", attribution: "Pexels" },
  { url: "https://stock/salon.jpg", alt: "hair salon styling beauty", attribution: "Pexels" },
];
const run = (html: string, url: string, brand: string) =>
  runOnboardingStraightPath({ html, url, brand, observedDate: "2026-12-21", stock });

describe("onboarding straight-path rebuild golden corpus", () => {
  it("fitness never gets hotel tone; CTA sector-correct; media matched", async () => {
    const r = await run(page("Reflex Fitness", `<h2>Personal training</h2><p>Personal training studios in Sliema and Attard. Gym membership.</p><script type="application/ld+json">{"addressLocality":"Sliema"}</script>`),
      "https://reflex.com.mt/", "Reflex Fitness");
    expect(r.suggestions.pack).toBe("fitness-coaching");
    expect(r.suggestions.tone.value).not.toMatch(/hospitality|guest stays/i);
    expect(r.suggestions.location.value).toContain("Sliema");
    expect(r.drafts[0]?.cta).toBe("Start training");
    expect(r.media.kind).toBe("stock");
    expect(r.residual.length).toBeLessThanOrEqual(3);
    expect(r.retrievedBeforeTaps).toBe(0);
    expect(r.receiptsVisible.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(r.drafts)).not.toMatch(/\[confirm|Add your photo|Plan your visit/);
  });
  it("real estate CTA viewing, listing price isolated, offer Unknown not Blocked", async () => {
    const r = await run(page("A+ Real Estate", `<h2>Residential sales</h2><p>Real estate in Gzira. Residential sales, lettings. Apartment for sale €365,000.</p><script type="application/ld+json">{"addressLocality":"Gzira"}</script>`),
      "https://aplusmalta.com/", "A+ Real Estate");
    expect(r.suggestions.pack).toBe("real-estate");
    expect(r.scrape.prices).toEqual([]);
    expect(r.offerPrices).toBe("Unknown (not Blocked)");
    expect(r.drafts[0]?.cta).toBe("Book a viewing");
    expect(r.suggestions.location.value).toContain("Gzira");
  });
  it("hotel location from structured, audience specific, media hotel", async () => {
    const r = await run(page("La Falconeria Hotel", `<h2>Rooms and suites</h2><p>Boutique hotel in Valletta. Rooms and suites, breakfast.</p><script type="application/ld+json">{"addressLocality":"Valletta"}</script>`),
      "https://www.lafalconeria.com/", "La Falconeria");
    expect(r.suggestions.pack).toBe("hotels-experiences");
    expect(r.suggestions.location.value).toContain("Valletta");
    expect(r.media.url).toContain("hotel");
    expect(r.drafts[0]?.cta).toBe("Check availability");
  });
  it("blocked clinic/restaurant honest: no invented location/offer, residual ≤3", async () => {
    for (const [brand, url] of [["Baddie Aesthetics", "https://baddieaesthetics.com.mt/"], ["Maldonado Bistro", "https://www.maldonado.com.mt/"]] as const) {
      const r = await run(`<html><head><title>Just a moment</title></head><body>Checking your browser sgcaptcha</body></html>`, url, brand);
      expect(r.scrape.blocked).toBe(true);
      expect(r.suggestions.location.status).toBe("Unknown");
      expect(r.suggestions.offer.status).toBe("Unknown");
      expect(r.residual.length).toBeLessThanOrEqual(3);
      expect(r.retrievedBeforeTaps).toBe(0);
    }
  });
  it("clinic services lexicon + evidenced price channel/date", async () => {
    const r = await run(page("Baddie Aesthetics", `<h2>Aesthetic treatments</h2><p>Botox, dermal fillers, laser hair removal in Ta Xbiex. Botox €180.</p><a href="tel:+35621000000">Call</a><script type="application/ld+json">{"addressLocality":"Ta Xbiex"}</script>`),
      "https://baddieaesthetics.com.mt/", "Baddie Aesthetics");
    expect(r.suggestions.pack).toBe("clinics");
    expect(r.suggestions.offer.value).toMatch(/Botox|Laser|Aesthetic/i);
    expect(r.scrape.prices[0]).toMatchObject({ amount: 180, channel: "website", observedDate: "2026-12-21" });
    expect(r.scrape.contact).toContain("+356");
    expect(r.drafts[0]?.cta).toBe("Book an appointment");
  });
  it("restaurant + salon sectors, real photo first", async () => {
    const rest = await run(page("Maldonado Bistro", `<h2>Fine dining</h2><p>Restaurant fine dining, tasting experiences in Victoria Gozo.</p><img src="https://x/dish.jpg" alt="plated dish"><script type="application/ld+json">{"addressLocality":"Victoria"}</script>`),
      "https://www.maldonado.com.mt/", "Maldonado Bistro");
    expect(rest.suggestions.pack).toBe("hospitality");
    expect(rest.media.kind).toBe("real");
    expect(rest.drafts[0]?.cta).toBe("Book a table");
    const salon = scrapeStandard(page("StyleX Salon", `<h2>Hair styling</h2><p>Hair salon hair styling, hair colour in Sliema.</p>`), "https://stylex.mt/", "2026-12-21");
    expect(inferSuggestions(salon, "StyleX Salon").pack).toBe("salons-spas");
  });
});

describe("live wiring: straightPathProposals into bootstrap", () => {
  it("fitness reference yields sector/audience/offer/tone proposals, no hotel tone", () => {
    const props = straightPathProposals([{ url: "https://reflex.com.mt/", title: "Reflex Fitness",
      excerpt: "Personal training studios in Sliema. Personal training and gym membership. " + "Train with us in Malta. ".repeat(30),
      sourceId: "src-1" }], "Reflex Fitness", "2026-12-21");
    const by = Object.fromEntries(props.map((p) => [p.fieldKey, p.value]));
    expect(by["identity.sector"]).toContain("Fitness");
    expect(by["voice.tone"]).not.toMatch(/hospitality|guest/i);
    expect(by["identity.offers"]).toMatch(/Personal Training/i);
    expect(props.every((p) => p.evidence === "inferred" && p.sourceIds[0] === "src-1")).toBe(true);
  });
  it("straight proposals replace layered core proposals, deep fields kept", () => {
    const layered = [{ fieldKey: "voice.tone", value: "hospitality guest stays" },
      { fieldKey: "content.pillars", value: "Tips" }];
    const straight = [{ fieldKey: "voice.tone", value: "Friendly, fresh and confident" }];
    expect(mergeStraightPathProposals(layered, straight).map((p) => p.value))
      .toEqual(["Tips", "Friendly, fresh and confident"]);
  });
  it("synthetic fallback yields no proposals (blocked honest)", () => {
    expect(straightPathProposals([{ url: "https://x.mt/", excerpt: "unavailable", sourceId: "synthetic-fallback" }], "X", "2026-12-21")).toEqual([]);
  });
});

describe("gaps2: real prices/media extraction path", () => {
  it("scrapeStandard: real images resolved, logo/icon excluded, prices parsed", () => {
    const html = page("Gululu", `<p>Traditional Maltese restaurant. Fish platter €65, set menu EUR 34.90.</p>
      <img alt="Rabbit dish" src="/food/rabbit.jpg"><img src="/logo.png"><img data-src="/food/fish.jpg" alt="Fish">`,
      `<meta property="og:image" content="https://gululu.example/hero.jpg">`);
    const scrape = scrapeStandard(html, "https://gululu.example/", "2026-12-21");
    expect(scrape.photos.map((p) => p.url)).toEqual([
      "https://gululu.example/hero.jpg",
      "https://gululu.example/food/rabbit.jpg",
      "https://gululu.example/food/fish.jpg",
    ]);
    expect(scrape.prices.map((p) => p.amount)).toEqual([65, 34.9]);
  });
  it("straightPathProposals: priced offer + brand photos flow with provenance", () => {
    const proposals = straightPathProposals([{
      url: "https://gululu.example/", title: "Gululu Restaurant", sourceId: "s1",
      excerpt: "Gululu Restaurant traditional Maltese dining in St Julian's, Malta. Fish platter €65. Brand photos: https://gululu.example/food/rabbit.jpg https://gululu.example/logo.png",
    }], "Gululu Restaurant", "2026-12-21");
    const offers = proposals.find((p) => p.fieldKey === "identity.offers");
    expect(offers?.value).toContain("EUR 65.00 (website · 2026-12-21)");
    const photos = proposals.find((p) => p.fieldKey === "content.brand-photos");
    expect(photos?.value).toContain("https://gululu.example/food/rabbit.jpg");
    expect(photos?.value).not.toContain("logo");
  });
});
