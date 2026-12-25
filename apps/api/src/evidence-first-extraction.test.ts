import { describe, expect, it } from "vitest";
import {
  PublicBrandReferenceHttpReader, subpageEnrichmentPaths,
} from "./public-brand-reference";
import { extractHtmlPage } from "./oss-extraction";

const publicHost = async () => [{ address: "93.184.216.34", family: 4 as const }];

const HOME = `<html><head><title>Spa Brand Malta</title></head><body>
<main><h1>Spa Brand</h1>
<p>Welcome to Spa Brand in Sliema, Malta. Explore our services and treatments
for clients who want calm, care and relaxation near the sea front promenade.</p>
<p>Our studio is open every day for appointments, gift vouchers and enquiries
from residents and visitors staying in Sliema and St Julian's in Malta.</p>
<a href="/spa/japanese-head-spa">Japanese Head Spa</a>
<a href="/shop/gift-set">Gift set</a>
<img src="https://spa.example.mt/hero.jpg" alt="Spa interior">
<img src="https://spa.example.mt/gallery.jpg" alt="Treatment room">
</main></body></html>`;

const SUBPAGE = `<html><head><title>Japanese Head Spa</title></head><body>
<main><div class="service-card"><h2>Japanese Head Spa</h2>
<p>A relaxing scalp ritual with warm water, massage and aromatherapy
for clients. Book now to reserve your appointment at our Sliema studio.</p>
<a href="/book">Book now</a></div></main></body></html>`;

const SHOP = `<html><head><title>Gift Set</title></head><body>
<main><div class="product-card"><h2>Head Spa Gift Set</h2>
<p>Shampoo and towel gift set. Add to cart and buy now from our shop
for delivery across Malta this week while stocks last today.</p></div>
</main></body></html>`;

function reader(evidenceFirstEnabled: boolean) {
  return new PublicBrandReferenceHttpReader({
    resolveHost: publicHost,
    evidenceFirstEnabled,
    transport: async (request) => {
      const path = request.url.pathname;
      const body = path === "/robots.txt"
        ? "User-agent: *\nAllow: /\n"
        : path === "/spa/japanese-head-spa" ? SUBPAGE
        : path.startsWith("/shop") ? SHOP
        : HOME;
      return {
        status: 200,
        headers: { "content-type": path === "/robots.txt" ? "text/plain" : "text/html" },
        body,
      };
    },
  });
}

describe("ADR-001 P1 discarded service subpage recovery", () => {
  it("flag ON recovers linked service-detail subpage with structural blocks", async () => {
    const reference = await reader(true).read("https://spa.example.mt/");
    const blocks = reference.extraction?.evidenceBlocks ?? [];
    const card = blocks.find((b) => b.title === "Japanese Head Spa");
    expect(card).toBeTruthy();
    expect(card).toMatchObject({
      blockType: "service-card",
      pageType: "service-detail",
      sourceUrl: "https://spa.example.mt/spa/japanese-head-spa",
      action: "book",
    });
    expect(typeof card!.position).toBe("number");
    expect(card!.text.length).toBeLessThanOrEqual(400);
    expect(reference.excerpt).toContain("Service evidence");
    expect(reference.excerpt).toContain("Japanese Head Spa");
    // Merchandise subpage is not an enrichment candidate.
    expect(blocks.some((b) => b.title === "Head Spa Gift Set")).toBe(false);
  });

  it("flag OFF is parity: no blocks, generic services word stops enrichment", async () => {
    const reference = await reader(false).read("https://spa.example.mt/");
    expect(reference.extraction?.evidenceBlocks).toBeUndefined();
    expect(reference.excerpt).not.toContain("Service evidence");
  });

  it("subpage paths broaden only when evidence-first is on", () => {
    const links = [
      "https://spa.example.mt/spa/japanese-head-spa",
      "https://spa.example.mt/our-services",
      "https://spa.example.mt/treatments/facial.html",
      "https://spa.example.mt/shop/gift-set",
    ];
    const off = subpageEnrichmentPaths("https://spa.example.mt/", links);
    const on = subpageEnrichmentPaths("https://spa.example.mt/", links, { evidenceFirst: true });
    expect(on).toContain("https://spa.example.mt/spa/japanese-head-spa");
    expect(on).toContain("https://spa.example.mt/our-services");
    expect(on.some((p) => p.includes("/shop/"))).toBe(false);
    expect(off).not.toContain("https://spa.example.mt/our-services");
  });

  it("extractHtmlPage blocks are opt-in and bounded", () => {
    const off = extractHtmlPage(SUBPAGE, "https://spa.example.mt/spa/japanese-head-spa");
    expect(off.evidenceBlocks).toBeUndefined();
    const on = extractHtmlPage(SUBPAGE, "https://spa.example.mt/spa/japanese-head-spa", {
      includeEvidenceBlocks: true,
    });
    expect(on.evidenceBlocks?.length).toBeGreaterThan(0);
    expect(on.evidenceBlocks!.every((b) => b.text.length <= 400)).toBe(true);
    expect(on.evidenceBlocks![0]).toMatchObject({ pageType: "service-detail" });
  });
});
