import { describe, expect, it } from "vitest";
import { extractHtmlPage } from "./oss-extraction";

const html = (body: string, head = "") => `<html><head><title>4Strength Gym</title>${head}</head><body>${body}<main><h1>Train in Gzira</h1><p>Personal training and group classes for athletes in Gzira, Malta. Open gym memberships and coaching.</p></main></body></html>`;

describe("logo media extraction (fresh 9ce0d50)", () => {
  it("header logo never becomes image or hero; real photo kept", () => {
    const page = extractHtmlPage(html(`
      <header><img src="/uploads/4strength-gym.png" alt="4Strength Gym"></header>
      <main><img src="/uploads/gym-floor.jpg" alt="Members training"></main>`),
      "https://4strengthgym.example/");
    expect(page.images.map((i) => i.url)).toEqual(["https://4strengthgym.example/uploads/gym-floor.jpg"]);
    expect(page.heroImage).toBeUndefined();
  });
  it("logo-only site yields no images (labelled stock fallback downstream)", () => {
    const page = extractHtmlPage(html(`
      <header><img src="/brand.png" alt="logo" width="180" height="60"></header>
      <footer><img src="/crest.png" alt="crest"></footer>`),
      "https://hotel.example/");
    expect(page.images).toEqual([]);
    expect(page.heroImage).toBeUndefined();
  });
  it("og:image logo rejected, og photo kept as hero", () => {
    const bad = extractHtmlPage(html("", `<meta property="og:image" content="/logo-500x500.png">`), "https://clinic.example/");
    expect(bad.heroImage).toBeUndefined();
    const good = extractHtmlPage(html("", `<meta property="og:image" content="/images/clinic-room.jpg">`), "https://clinic.example/");
    expect(good.heroImage).toBe("https://clinic.example/images/clinic-room.jpg");
  });
  it("small declared dimensions rejected in body", () => {
    const page = extractHtmlPage(html(`<main><img src="/badge.png" alt="award" width="120" height="120"><img src="/dish.jpg" alt="dish" width="1200" height="800"></main>`),
      "https://restaurant.example/");
    expect(page.images.map((i) => i.url)).toEqual(["https://restaurant.example/dish.jpg"]);
  });
});

describe("QA held-out extraction contexts", () => {
  it("main-section brand-v2 logo with brand alt excluded; og brand-malta hero rejected", () => {
    const page = extractHtmlPage(html(`
      <main><img src="/uploads/4strength-gym-v2.png" alt="4Strength Gym" width="800" height="800">
      <img src="/uploads/gym-floor.jpg" alt="Members training"></main>`,
      `<meta property="og:image" content="/uploads/4strength-gym-malta.png">`),
      "https://4strengthgym.example/");
    expect(page.images.map((i) => i.url)).toEqual(["https://4strengthgym.example/uploads/gym-floor.jpg"]);
    expect(page.heroImage).toBeUndefined();
  });
  it("watermark, badge, site-branding class excluded", () => {
    const page = extractHtmlPage(html(`<main>
      <img src="/uploads/watermark.png" alt="">
      <img src="/uploads/award-badge.png" alt="award">
      <img src="/uploads/hero.jpg" class="site-branding" alt="">
      <img src="/uploads/pool-terrace.jpg" alt="Pool terrace"></main>`),
      "https://hotel.example/");
    expect(page.images.map((i) => i.url)).toEqual(["https://hotel.example/uploads/pool-terrace.jpg"]);
  });
  it("header hero photo 1600x900 passes, small header logo does not", () => {
    const page = extractHtmlPage(html(`
      <header><img src="/uploads/hotel-logo.png" alt="logo" width="180" height="60">
      <img src="/uploads/harbour-view.jpg" alt="Harbour view" width="1600" height="900"></header>`),
      "https://hotel.example/");
    expect(page.images.map((i) => i.url)).toEqual(["https://hotel.example/uploads/harbour-view.jpg"]);
  });
  it("srcset picks largest candidate, square food PNG kept", () => {
    const page = extractHtmlPage(html(`<main>
      <img srcset="/uploads/dish-300x300.jpg 300w, /uploads/dish-1200x900.jpg 1200w" alt="Signature dish">
      <img src="/uploads/dish-800x800.png" alt="Signature dish"></main>`),
      "https://restaurant.example/");
    expect(page.images.map((i) => i.url)).toEqual([
      "https://restaurant.example/uploads/dish-1200x900.jpg",
      "https://restaurant.example/uploads/dish-800x800.png",
    ]);
  });
});

describe("re-QA 5ba19f7 sponsor/partner extraction", () => {
  it("sponsor-mark in main excluded; partner gym interior kept", () => {
    const page = extractHtmlPage(html(`<main>
      <img src="/partners/sponsor-mark.png" alt="Our partners">
      <img src="/uploads/4strength-gym-studio.png" alt="">
      <img src="/partners/gym-interior-weights.jpg" alt="Partner gym interior">
      <img src="/uploads/gym-floor.jpg" alt="Members training"></main>`),
      "https://4strengthgym.example/");
    expect(page.images.map((i) => i.url)).toEqual([
      "https://4strengthgym.example/partners/gym-interior-weights.jpg",
      "https://4strengthgym.example/uploads/gym-floor.jpg",
    ]);
  });
});
