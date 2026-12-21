import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { deriveOfferNameFromContext, isBotChallengePage, PublicBrandReferenceError, PublicBrandReferenceHttpReader } from "./public-brand-reference";

const publicHost = async () => [{ address: "93.184.216.34", family: 4 as const }];

describe("PublicBrandReferenceHttpReader", () => {
  it("bot-challenge interstitials fail as blocked-site, never as brand content (Magri/Fapi)", async () => {
    const shells = [
      `<html><head><meta http-equiv="refresh" content="0;/.well-known/sgcaptcha/?r=%2F"></head></html>`,
      `<html><head><script nonce="x">(function(){setTimeout(function(){window.location.reload();},5000);})();</script></head><body></body></html>`,
    ];
    for (const body of shells) {
      expect(isBotChallengePage(body)).toBe(true);
      const reader = new PublicBrandReferenceHttpReader({ resolveHost: publicHost,
        transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body }) });
      await expect(reader.read("https://magricycles.com/")).rejects.toMatchObject({ kind: "blocked-site" });
    }
    // Ta' Kris: sgcaptcha script on a full-content WordPress page is not a challenge.
    expect(isBotChallengePage(`<html><head><script src="/.well-known/sgcaptcha/x.js"></script></head><body><main><h1>Ta Kris Restaurant</h1><p>${"Traditional Maltese cuisine in Gzira. ".repeat(60)}</p></main></body></html>`)).toBe(false);
    expect(isBotChallengePage("<html><body><main><h1>Bikes</h1><p>Road bikes and repairs in Malta.</p></main></body></html>")).toBe(false);
  });
  it("OSS ensemble writes fields: gazetteer location, Malta English, junk stripped", async () => {
    const html = `<html lang="en-US"><head><title>Frank Salt Real Estate Malta</title></head><body>
      <nav><a href="/careers">JOIN OUR TEAM</a><a href="/properties">See All Properties</a><a href="/lettings">Lettings</a></nav>
      <div class="cookie-consent">We use cookies, accept all cookies to continue.</div>
      <main><h1>Frank Salt Real Estate</h1>
      <p>Frank Salt is a real estate agency in St Julian's, Malta offering residential sales, lettings,
      commercial property and property management for buyers, sellers, landlords and tenants across Malta.</p>
      <p>Apartments, penthouses, villas and maisonettes for sale and to let. Rentals from EUR 375 per month.</p>
      <p>Join our team since 1969 and grow your career with us in real estate sales across the island.</p></main>
      </body></html>`;
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: html }),
    });
    const reference = await reader.read("https://franksalt.com.mt/");
    expect(reference.excerpt.toLowerCase()).not.toContain("join our team");
    expect(reference.excerpt.toLowerCase()).not.toContain("cookie");
    expect(reference.excerpt).toContain("lettings");
    expect(reference.extraction?.location).toContain("Malta");
    expect(reference.extraction?.language).toBe("en-MT");
    expect(reference.extraction?.categories?.join(" ").toLowerCase()).not.toContain("join");
  });

  it("requests a stable English representation from public websites", async () => {
    let requestHeaders: Record<string, string> | undefined;
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async (request) => {
        requestHeaders = request.headers;
        return { status: 200, headers: { "content-type": "text/html" }, body: "<main>English Brand description</main>" };
      },
    });
    await reader.read("https://example.com");
    expect(requestHeaders?.["accept-language"]).toMatch(/^en-GB/);
    expect(requestHeaders?.["accept-encoding"]).toBe("gzip, deflate, br");
  });

  it.each([
    ["gzip", gzipSync],
    ["br", brotliCompressSync],
    ["deflate", deflateSync],
  ])("decodes %s-compressed website evidence before HTML extraction", async (encoding, compress) => {
    const body = compress(Buffer.from("<html><head><title>Python</title></head><body><main>Python is a programming language for developers.</main></body></html>"));
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "text/html", "content-encoding": encoding }, body }),
    });

    await expect(reader.read("https://www.python.org/")).resolves.toMatchObject({
      title: "Python",
      excerpt: expect.stringContaining("programming language for developers"),
    });
  });

  it("rejects compressed or binary bytes that are mislabeled as decoded text", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "text/html" },
        body: gzipSync(Buffer.from("<main>Python developer platform</main>")),
      }),
    });

    await expect(reader.read("https://www.python.org/")).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("prefers primary main content over unrelated page chrome", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: `<html><body><div>Worldwide offices Berlin Paris Tokyo Singapore</div><main><h1>Payments infrastructure for the internet</h1><p>Accept payments and grow revenue.</p></main><footer>Founders and office directory</footer></body></html>` }),
    });
    const result = await reader.read("https://example.com");
    expect(result.excerpt).toContain("Payments infrastructure");
    expect(result.excerpt).not.toContain("Worldwide offices");
    expect(result.excerpt).not.toContain("office directory");
  });

  it("filters leaked carousel selectors while preserving product copy", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: "<main><h1>Natural wool shoes</h1><p>Comfortable shoes made with merino wool.</p><div>li.swiper-slide-active]:z-1'> SHOP MEN SHOP WOMEN</div></main>" }),
    });
    const result = await reader.read("https://example.com");
    expect(result.excerpt).toContain("Comfortable shoes made with merino wool");
    expect(result.excerpt).not.toContain("swiper-slide-active");
  });

  it("decodes common typographic HTML entities in extracted website text", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: "<main>Beginner&rsquo;s guide &mdash; clear steps&hellip;</main>" }),
    });
    await expect(reader.read("https://example.com/guide")).resolves.toMatchObject({
      excerpt: "Beginner's guide — clear steps…",
    });
  });

  it("removes known no-JavaScript fallback boilerplate from primary evidence", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "text/html" },
        body: "<main>Python programming for developers. Notice: This page displays a fallback because interactive scripts did not run. Possible causes include disabled JavaScript or failure to load scripts or stylesheets. Beginner tutorials and documentation.</main>",
      }),
    });
    const result = await reader.read("https://example.com/");
    expect(result.excerpt).toContain("Python programming for developers");
    expect(result.excerpt).toContain("Beginner tutorials and documentation");
    expect(result.excerpt).not.toMatch(/interactive scripts|disabled JavaScript/);
  });

  it("rejects local/private literal targets before network access", async () => {
    let resolved = false;
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: async () => { resolved = true; return [{ address: "93.184.216.34", family: 4 as const }]; },
      transport: async () => { throw new Error("should not run"); },
    });

    for (const url of ["http://127.0.0.1/admin", "http://169.254.169.254/latest", "http://[::1]/"]) {
      await expect(reader.read(url)).rejects.toBeInstanceOf(PublicBrandReferenceError);
    }
    expect(resolved).toBe(false);
  });

  it("rejects a public hostname that resolves to a private address", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: async () => [{ address: "10.0.0.7", family: 4 as const }],
      transport: async () => { throw new Error("should not run"); },
    });

    await expect(reader.read("https://example.com/about")).rejects.toMatchObject({ kind: "unsafe-target" });
  });

  it("pins the resolved public address and extracts bounded page context", async () => {
    const calls: Array<{ url: string; address: string; family: 4 | 6 }> = [];
    const reader = new PublicBrandReferenceHttpReader({
      now: () => new Date("2026-08-15T18:23:00.000Z"),
      resolveHost: publicHost,
      transport: async (request) => {
        calls.push({ url: request.url.toString(), address: request.address, family: request.family });
        return {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
          body: `<!doctype html><html lang="en"><head><title>The Duke 390</title><meta name="description" content="Rider-first Duke 390 ownership and riding content"></head><body><header>Account Search</header><nav>Home About Privacy</nav><main><h1>Duke 390</h1><p>Rides, ownership, modifications and rider questions.</p><a href="/products">Products</a><a href="https://other.example/about">Other</a><script>ignore me</script></main><aside>Related promotions</aside><footer>Terms Contact</footer></body></html>`,
        };
      },
    });

    await expect(reader.read("https://example.com/about")).resolves.toEqual({
      url: "https://example.com/about",
      title: "The Duke 390",
      summary: "Rider-first Duke 390 ownership and riding content",
      excerpt: "The Duke 390 Rider-first Duke 390 ownership and riding content Headings: Duke 390. Language: en. Duke 390 Rides, ownership, modifications and rider questions. Products Other",
      retrievedAt: "2026-08-15T18:23:00.000Z",
      links: ["https://example.com/products"],
      extraction: { language: "en" },
    });
    expect(calls).toEqual([{ url: "https://example.com/about", address: "93.184.216.34", family: 4 }]);
  });

  it("uses OpenGraph/social metadata when a public profile page exposes little visible body text", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "text/html" },
        body: `<!doctype html><html><head><meta property="og:title" content="The Duke 390 (@_dukeman390)"><meta property="og:description" content="Duke motorcycle rides, ownership notes and modifications."><meta name="twitter:description" content="Fallback description"></head><body><div id="root"></div></body></html>`,
      }),
    });

    await expect(reader.read("https://www.instagram.com/_dukeman390/")).resolves.toMatchObject({
      title: "The Duke 390 (@_dukeman390)",
      summary: "Duke motorcycle rides, ownership notes and modifications.",
      excerpt: expect.stringContaining("Duke motorcycle rides, ownership notes and modifications."),
    });
  });

  it("reads broad text responses without requiring HTML", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "text/markdown; charset=utf-8" },
        body: "# Brand notes\nDuke 390 ownership, riding and maintenance content for enthusiasts.",
      }),
    });

    await expect(reader.read("https://example.com/brand.md")).resolves.toMatchObject({
      excerpt: "# Brand notes Duke 390 ownership, riding and maintenance content for enthusiasts.",
    });
  });

  it("safely truncates oversized textual pages instead of discarding usable evidence", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      maxBytes: 8_000,
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: `<html><head><title>Wolt Malta</title><meta name="description" content="Food, groceries and local delivery in Malta"></head><body><main>Order food and groceries from local restaurants and stores in Malta.</main><script>${"x".repeat(9_000)}`,
      }),
    });

    await expect(reader.read("https://example.com/malta")).resolves.toMatchObject({
      title: "Wolt Malta",
      summary: "Food, groceries and local delivery in Malta",
      excerpt: expect.stringContaining("Order food and groceries from local restaurants and stores in Malta."),
    });
  });

  it("does not truncate oversized or partially downloaded PDF content as text", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "text/html" },
        body: Buffer.from("%PDF-1.4\nBT (partial document) Tj ET", "latin1"),
        truncated: true,
      }),
    });

    await expect(reader.read("https://example.com/document")).rejects.toMatchObject({ kind: "too-large" });
  });

  it("extracts text from a bounded text-based PDF URL and reports document metadata", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<< /Title (Duke Brand Guide) >>endobj\n2 0 obj<< /Length 90 >>stream\nBT /F1 12 Tf 72 720 Td (Duke 390 rider-first ownership and modification guidance.) Tj ET\nendstream\nendobj\n%%EOF", "latin1");
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "application/pdf" }, body: pdf }),
    });

    const result = await reader.read("https://example.com/brand-guide.pdf");
    expect(result).toMatchObject({
      title: "Duke Brand Guide",
      contentType: "application/pdf",
      sizeBytes: pdf.length,
      excerpt: expect.stringContaining("Duke 390 rider-first ownership and modification guidance."),
    });
  });

  it("extracts text from Flate-compressed PDF content streams", async () => {
    const compressed = deflateSync(Buffer.from("BT /F1 12 Tf (Performance motorcycle content for practical Duke owners.) Tj ET", "latin1"));
    const pdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj<< /Filter /FlateDecode /Length ", "latin1"),
      Buffer.from(String(compressed.length), "ascii"),
      Buffer.from(" >>stream\n", "latin1"),
      compressed,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "application/octet-stream" }, body: pdf }),
    });

    await expect(reader.read("https://example.com/download?id=guide")).resolves.toMatchObject({
      contentType: "application/pdf",
      excerpt: expect.stringContaining("Performance motorcycle content for practical Duke owners."),
    });
  });

  it("does not claim success for a PDF with no safely extractable text", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({
        status: 200,
        headers: { "content-type": "application/pdf" },
        body: Buffer.from("%PDF-1.4\n1 0 obj<< /Type /XObject /Subtype /Image >>endobj\n%%EOF", "latin1"),
      }),
    });

    await expect(reader.read("https://example.com/scanned.pdf")).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("revalidates redirects and refuses a redirect to a local target", async () => {
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 302, headers: { location: "http://127.0.0.1/private" }, body: "" }),
    });

    await expect(reader.read("https://example.com/start")).rejects.toMatchObject({ kind: "unsafe-target" });
  });

  it("wires Cambridge Satchel extraction: products, GBP offer, location, language, clean URLs, no AST leak", async () => {
    const html = `<!doctype html><html lang="en-GB"><head>
      <title>The Cambridge Satchel Company | Leather Satchels &amp; Handbags</title>
      <meta name="description" content="Handmade leather satchels and handbags in full-grain leather.">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
        {"@type":"Store","name":"Cambridge Satchel","address":{"@type":"PostalAddress","addressLocality":"Cambridge","addressCountry":"England"}},
        {"@type":"Product","name":"The Mini Satchel","category":"Satchels","url":"/products/mini-satchel?utm_source=newsletter",
         "offers":{"@type":"Offer","price":185,"priceCurrency":"GBP","availability":"https://schema.org/InStock"}}
      ]}</script></head><body>
      <header><nav><a href="/collections/satchels?utm_source=nav">Satchels</a>
      <a href="/collections/handbags">Handbags</a><a href="/collections/leather-bags">Leather Bags</a>
      <a href="/cart">Cart</a></nav></header>
      <main><h1>Leather satchels, handmade in England</h1>
      <p>Handmade leather satchels and handbags in full-grain leather, hand-stitched in England since 2008.
      Our workshop is based in Cambridge, England and every leather bag is made to last for years of daily use.</p>
      <p>Sign up for 10% off your first order by email.</p>
      <div>{"type":"div","props":{"children":"Satchels","className":"grid"}}</div>
      <a href="/products/mini-satchel?utm_source=newsletter&fbclid=abc">Shop the Mini Satchel</a>
      </main></body></html>`;
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      now: () => new Date("2026-12-12T10:00:00.000Z"),
      transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: html }),
    });
    const result = await reader.read("https://www.cambridgesatchel.example/?utm_source=google");
    expect(result.extraction).toMatchObject({
      language: "en-GB",
      location: "Cambridge, England",
      categories: ["Satchels", "Handbags", "Leather Bags"],
      products: [expect.objectContaining({ name: "The Mini Satchel", category: "Satchels" })],
      offers: [expect.objectContaining({
        name: "The Mini Satchel", amount: 185, currency: "GBP", channel: "website",
        observedAt: "2026-12-12T10:00:00.000Z",
        url: "https://www.cambridgesatchel.example/products/mini-satchel",
      })],
    });
    expect(result.excerpt).toContain("Categories: Satchels, Handbags, Leather Bags.");
    expect(result.excerpt).toContain("Products: The Mini Satchel.");
    expect(result.excerpt).toContain("Location: Cambridge, England.");
    expect(result.excerpt).toContain("Language: en-GB.");
    expect(result.excerpt).toContain("Offer: The Mini Satchel — GBP 185.00 (source channel: website; observed 2026-12-12; https://www.cambridgesatchel.example/products/mini-satchel).");
    expect(result.excerpt).not.toMatch(/utm_|fbclid/);
    expect(result.excerpt).not.toMatch(/"type"|"root"|"children"|className/);
    expect(result.links?.join(" ")).not.toMatch(/utm_|fbclid/);
  });

  it("wires Charles & Ron and Mdina Glass extraction with EUR offers and Malta locations", async () => {
    const pages: Record<string, string> = {
      "charlesandron.example": `<!doctype html><html lang="en-MT"><head>
        <title>Charles &amp; Ron | Maltese Designer Fashion</title>
        <script type="application/ld+json">{"@type":"Product","name":"Tile Print Dress","category":"Dresses",
        "url":"/products/tile-print-dress?utm_campaign=launch",
        "offers":{"@type":"Offer","price":240,"priceCurrency":"EUR"}}</script></head><body>
        <header><nav><a href="/collections/womenswear">Womenswear</a><a href="/collections/dresses">Dresses</a></nav></header>
        <main><p>Womenswear and dresses with Maltese tile prints and heritage prints, designed in Valletta, Malta.
        Resort wear collections for weddings and occasions across Malta and Gozo.</p></main></body></html>`,
      "mdinaglass.example": `<!doctype html><html lang="en"><head>
        <title>Mdina Glass Malta | Blown Glass | Handmade Glassware</title>
        <script type="application/ld+json">{"@graph":[
          {"@type":"Store","name":"Mdina Glass","address":{"@type":"PostalAddress","addressLocality":"Mdina","addressCountry":"Malta"}},
          {"@type":"Product","name":"Bubble Vase","category":"Vases","url":"/products/bubble-vase?gclid=abc",
           "offers":{"@type":"Offer","price":45,"priceCurrency":"EUR"}}
        ]}</script></head><body>
        <header><nav><a href="/collections/vases">Vases</a><a href="/collections/lighting">Lighting</a></nav></header>
        <main><p>Handmade blown glass vases and candleholders from Mdina, Malta since 1968.
        Each piece is unique because blown glass varies by hand in our workshop.</p></main></body></html>`,
    };
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      now: () => new Date("2026-12-12T10:00:00.000Z"),
      transport: async (request) => ({
        status: 200,
        headers: { "content-type": "text/html" },
        body: pages[request.url.hostname] ?? "",
      }),
    });
    const charles = await reader.read("https://charlesandron.example/");
    expect(charles.extraction).toMatchObject({
      language: "en-MT",
      categories: ["Womenswear", "Dresses"],
      products: [expect.objectContaining({ name: "Tile Print Dress" })],
      offers: [expect.objectContaining({ amount: 240, currency: "EUR", channel: "website", url: "https://charlesandron.example/products/tile-print-dress" })],
    });
    expect(charles.excerpt).toContain("Maltese tile prints");
    const mdina = await reader.read("https://mdinaglass.example/");
    expect(mdina.extraction).toMatchObject({
      location: "Mdina, Malta",
      categories: ["Vases", "Lighting"],
      offers: [expect.objectContaining({ name: "Bubble Vase", amount: 45, currency: "EUR", channel: "website" })],
    });
    expect(mdina.excerpt).toContain("Offer: Bubble Vase — EUR 45.00 (source channel: website; observed 2026-12-12;");
    expect(mdina.excerpt).not.toMatch(/gclid/);
  });
});

describe("offer product names", () => {
  it("derives real product name from price context, rejects generic Bags", () => {
    expect(deriveOfferNameFromContext("Bags The Mini Satchel in Black £250.00")).toBe("The Mini Satchel in Black");
    expect(deriveOfferNameFromContext("Bags £250.00")).toBeUndefined();
    expect(deriveOfferNameFromContext("Jenny Verified Buyer The Mini Satchel £250.00")).toBe("The Mini Satchel");
    expect(deriveOfferNameFromContext("New In The Tote Bag £295.00")).toBe("The Tote Bag");
    expect(deriveOfferNameFromContext("Jenny Verified Buyer £250.00")).toBeUndefined();
    expect(deriveOfferNameFromContext("Reviews (0) Chicken Biryani €14.95")).toBeUndefined();
    expect(deriveOfferNameFromContext("NIET geschikt €12.00")).toBeUndefined();
  });

  it("wrong-location guard: structured Dutch address beats Malta gazetteer mentions", async () => {
    const html = `<html lang="nl"><head><title>Diar Restaurant Amsterdam</title>
      <script type="application/ld+json">{"@type":"Restaurant","name":"Diar","address":{"@type":"PostalAddress","streetAddress":"Herengracht 1","addressLocality":"Amsterdam","addressCountry":"Netherlands"}}</script></head>
      <body><nav><a href="/menu">Menu (0)</a><a href="/starters">Starters</a></nav>
      <main><h1>Diar Restaurant</h1><p>Our restaurant in Amsterdam, Netherlands serves handmade pasta and a seasonal menu.
      Delivery areas once included Valletta, Sliema and Birkirkara in Malta stories. Chicken Biryani €14.95 on the menu for dining guests.</p></main></body></html>`;
    const reader = new PublicBrandReferenceHttpReader({
      resolveHost: publicHost,
      transport: async () => ({ status: 200, headers: { "content-type": "text/html" }, body: html }),
    });
    const reference = await reader.read("https://diar.example/");
    expect(reference.extraction?.location).toContain("Amsterdam");
    expect(reference.extraction?.location).not.toContain("multiple locations");
    expect(reference.extraction?.categories ?? []).not.toContain("Menu (0)");
  });
});

describe("gaps3 subpage price/media enrichment", () => {
  it("bounded same-host pricing/gallery subpages merge offers channel+date and real media", async () => {
    const pages: Record<string, string> = {
      "/": `<html lang="en"><head><title>Physio Clinic Malta</title>
        <meta property="og:image" content="https://physioclinic.example.mt/hero.webp"></head>
        <body><nav><a href="/pricing">Pricing</a><a href="/gallery">Gallery</a><a href="https://evil.example/pricing">Evil</a></nav>
        <main><h1>Physio Clinic Malta</h1><p>${"Physiotherapy and rehabilitation in Mosta, Malta for sports injuries and back pain. ".repeat(4)}</p></main></body></html>`,
      "/robots.txt": "User-agent: *\nAllow: /\n",
      "/pricing": `<html lang="en"><head><title>Pricing — Physio Clinic</title></head><body><main>
        <h1>Pricing</h1><p>Physiotherapy assessment €50. Follow-up physiotherapy session €40.
        Penthouse listing nearby €450,000 for sale.</p></main></body></html>`,
      "/gallery": `<html lang="en"><head><title>Gallery — Physio Clinic</title></head><body><main>
        <h1>Gallery</h1><p>Our clinic rooms and treatment spaces in Mosta.</p>
        <img src="/gallery/room.jpg" alt="Treatment room"><img src="/logo.png" alt="logo"></main></body></html>`,
    };
    const calls: string[] = [];
    const reader = new PublicBrandReferenceHttpReader({
      now: () => new Date("2026-12-21T10:00:00.000Z"),
      resolveHost: publicHost,
      transport: async (request) => {
        calls.push(request.url.pathname);
        const body = pages[request.url.pathname];
        return body
          ? { status: 200, headers: { "content-type": request.url.pathname.endsWith(".txt") ? "text/plain" : "text/html" }, body }
          : { status: 404, headers: {}, body: "not found" };
      },
    });
    const reference = await reader.read("https://physioclinic.example.mt/");
    expect(calls).toContain("/pricing");
    expect(calls).not.toContain("https://evil.example/pricing");
    expect(reference.extraction?.offers).toEqual(expect.arrayContaining([
      expect.objectContaining({ amount: 50, currency: "EUR", channel: "website", observedAt: "2026-12-21T10:00:00.000Z" }),
    ]));
    expect(reference.excerpt).toContain("EUR 50.00 (source channel: website; observed 2026-12-21;");
    const imageUrls = (reference.extraction?.images ?? []).map((i) => i.url);
    expect(imageUrls[0]).toContain("hero.webp");
    expect(imageUrls.some((u) => u.includes("gallery/room.jpg"))).toBe(true);
    expect(imageUrls.some((u) => u.includes("logo"))).toBe(false);
  });
});
