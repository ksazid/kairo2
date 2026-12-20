import { describe, expect, it } from "vitest";
import {
  detectPageHealth,
  extractAddressFromText,
  detectSocialLink,
  extractHtmlPage,
  extractPricesFromText,
  extractReadableAboutPage,
  isAboutOrStoryUrl,
  isPathDisallowed,
  isRobotsAllowed,
  parseRobotsTxt,
  parseSitemapXml,
  robotsCrawlDelay,
} from "./oss-extraction";

// Mdina-Glass-like: rich meta/nav/social/heritage, CSR product grid, no prices.
const MDINA_HTML = `<!doctype html>
<html lang="en"><head>
<title>Mdina Glass Malta | Blown Glass | Handmade Glassware</title>
<meta name="description" content="Handmade glassware from Malta since 1968. Practical and decorative pieces for everyday living, made by the Said family.">
<meta property="og:title" content="Mdina Glass">
<meta property="og:description" content="Malta's first glass company, set up in 1968.">
<meta property="og:image" content="/images/hero.jpg">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="https://mdinaglass.example/">
<link rel="alternate" hreflang="mt" href="https://mdinaglass.example/mt/">
</head><body>
<header><nav>
<a href="/">Home</a>
<a href="/collections/vases">Vases</a>
<a href="/collections/lighting">Lighting</a>
<a href="/collections/jewellery">Jewellery</a>
<a href="/collections/christmas">Christmas</a>
<a href="/gift-vouchers">Gift Vouchers</a>
<a href="/about-us">About Us</a>
<a href="/contact">Contact</a>
<a href="/cart">Cart</a>
</nav></header>
<main>
<h1>Handmade glass, part of your every day living</h1>
<p>Mdina Glass was set up in 1968 and was Malta's first glass company. The Said family
has kept the craft alive for generations, blowing practical and decorative glassware
in Mdina, with timeless beauty and craftsmanship in every piece that leaves the studio.</p>
<p>Visitors can watch glass blowing and sculpting at the workshop, choose a gift from
the bubble range or riviera tumblers, and have pieces shipped worldwide from our
outlets around Malta. Trade partners and stockists are welcome to get in touch.</p>
<div class="product-grid">Loading...</div>
<img src="/images/vase.jpg" alt="Blue bubble vase">
<a href="/collections/vases?utm_source=newsletter">Shop vases</a>
<a href="https://external.example/press">Press coverage</a>
</main>
<footer>
<a href="https://www.facebook.com/mdinaglassmalta">Facebook</a>
<a href="https://www.instagram.com/mdinaglass/">Instagram</a>
<a href="https://x.com/MDINAGLASSMALTA">X</a>
<a href="https://www.facebook.com/sharer/sharer.php?u=https://mdinaglass.example">Share</a>
</footer>
<script>var tracker = "€999 should not count";</script>
</body></html>`;

// Charles-&-Ron-like: Cloudflare challenge, 403, no brand content at all.
const CHARLES_BLOCKED_HTML = `<!doctype html>
<html lang="en"><head><title>Just a moment...</title>
<meta name="robots" content="noindex,nofollow"></head>
<body><h1>Just a moment...</h1>
<p>Checking your browser before accessing charlesandron.example.</p>
<p>Please enable javascript and cookies to continue.</p>
<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>
<div>Performance &amp; security by Cloudflare</div>
</body></html>`;

// Spicee-Hutt-like: parked domain on a marketplace.
const PARKED_HTML = `<!doctype html>
<html><head><title></title></head><body>
<h1>spiceehutt.example</h1>
<p>Want a domain name like this?</p>
<p>This domain is parked. Buy this domain on Namecheap.</p>
</body></html>`;

const JSON_LD_HTML = `<!doctype html>
<html lang="en"><head>
<title>Spice House Birkirkara | Menu</title>
<meta name="description" content="Biryani, curries and grills in Birkirkara.">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Restaurant",
      "name": "Spice House",
      "servesCuisine": ["Indian", "Pakistani"],
      "priceRange": "€€",
      "telephone": "+356 2100 0000",
      "address": { "@type": "PostalAddress", "streetAddress": "1 Valley Road",
                   "addressLocality": "Birkirkara", "postalCode": "BKR 1000",
                   "addressCountry": "MT" },
      "openingHours": ["Mo-Su 11:00-22:00"],
      "sameAs": ["https://www.instagram.com/spicehouse", "https://www.facebook.com/spicehouse"],
      "aggregateRating": { "@type": "AggregateRating", "ratingValue": 4.6, "reviewCount": 812 },
      "hasMenu": {
        "@type": "Menu",
        "hasMenuSection": [
          { "@type": "MenuSection", "name": "Mains", "hasMenuItem": [
            { "@type": "MenuItem", "name": "Chicken Biryani",
              "description": "Layered basmati with saffron",
              "offers": { "@type": "Offer", "price": 10.0, "priceCurrency": "EUR" } },
            { "@type": "MenuItem", "name": "Lamb Rogan Josh",
              "offers": { "@type": "Offer", "price": "12.50", "priceCurrency": "EUR" } }
          ]},
          { "@type": "MenuSection", "name": "Breads", "hasMenuItem": [
            { "@type": "MenuItem", "name": "Garlic Naan",
              "offers": { "@type": "Offer", "price": 3.5, "priceCurrency": "EUR" } }
          ]}
        ]
      }
    },
    {
      "@type": "Product",
      "name": "Family Feast Box",
      "sku": "FEAST-4",
      "brand": { "@type": "Brand", "name": "Spice House" },
      "offers": { "@type": "Offer", "price": 39.99, "priceCurrency": "EUR",
                  "availability": "https://schema.org/InStock" }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [{ "@type": "Question", "name": "Do you deliver?",
        "acceptedAnswer": { "@type": "Answer", "text": "Yes, across Malta." } }]
    },
  ]
}
</script>
</head><body><main>
<h1>Spice House</h1>
<p>Our kitchen serves biryani, curries and charcoal grills every day in Birkirkara,
with family recipes, fresh naan from the tandoor and generous portions for sharing
at home or in the restaurant with friends and family alike.</p>
<p>Chicken Biryani €10.00 in store. Garlic Naan only 3,50 €.</p>
</main></body></html>`;

describe("extractHtmlPage — Mdina-like homepage", () => {
  const page = extractHtmlPage(MDINA_HTML, "https://www.mdinaglass.example/");

  it("parses title, meta, OG, canonical and alternates", () => {
    expect(page.title).toContain("Mdina Glass Malta");
    expect(page.description).toContain("since 1968");
    expect(page.openGraph.description).toContain("first glass company");
    expect(page.twitter.card).toBe("summary_large_image");
    expect(page.canonicalUrl).toBe("https://mdinaglass.example/");
    expect(page.alternates).toEqual([{ hreflang: "mt", url: "https://mdinaglass.example/mt/" }]);
    expect(page.language).toBe("en");
    expect(page.heroImage).toBe("https://www.mdinaglass.example/images/hero.jpg");
  });

  it("extracts nav categories without generic utility labels", () => {
    expect(page.categories).toEqual(["Vases", "Lighting", "Jewellery", "Christmas", "Gift Vouchers"]);
    expect(page.navLinks.map((link) => link.url)).toContain(
      "https://www.mdinaglass.example/collections/vases",
    );
  });

  it("Manouche: nav action/info labels are not categories, menu offers are", () => {
    const manouche = extractHtmlPage(`<!doctype html>
<html lang="en"><head><title>Manouche</title></head><body>
<header><nav>
<a href="/order">Order Online</a>
<a href="/reservations">Reservations</a>
<a href="/allergen">Allergen Information</a>
<a href="/culture">Culture</a>
<a href="/brochure">Finger Food Brochure</a>
<a href="/afternoon-tea">Afternoon Tea</a>
<a href="/sunday-roast">Sunday Roast</a>
<a href="/menus">Bistro Menus</a>
</nav></header>
<main><h1>Craft Bakery &amp; Bistro</h1>
<p>Manouche is a craft bakery and bistro serving afternoon tea and Sunday roast in Malta.</p></main>
</body></html>`, "https://manouche.com.mt/");
    expect(manouche.categories).toEqual(["Afternoon Tea", "Sunday Roast", "Bistro Menus"]);
  });

  it("keeps same-domain links only, deduped and tracking-stripped", () => {
    const urls = page.links.map((link) => link.url);
    expect(urls).toContain("https://www.mdinaglass.example/collections/vases");
    expect(urls.some((url) => url.includes("external.example"))).toBe(false);
    expect(urls.some((url) => url.includes("utm_"))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("finds social profiles and ignores share intents", () => {
    expect(page.socialLinks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ platform: "instagram", handle: "mdinaglass" }),
        expect.objectContaining({ platform: "facebook", handle: "mdinaglassmalta" }),
        expect.objectContaining({ platform: "x", handle: "MDINAGLASSMALTA" }),
      ]),
    );
    expect(page.socialLinks).toHaveLength(3);
  });

  it("strips boilerplate from text, keeps heritage, finds no invented prices", () => {
    expect(page.text).toContain("set up in 1968");
    expect(page.text).not.toContain("tracker");
    expect(page.headings[0]).toEqual({
      level: 1,
      text: "Handmade glass, part of your every day living",
    });
    expect(page.prices).toEqual([]);
    expect(page.images).toEqual([
      { url: "https://www.mdinaglass.example/images/vase.jpg", alt: "Blue bubble vase" },
    ]);
    expect(page.health.state).toBe("ok");
  });
});

describe("blocked / parked / thin detection", () => {
  it("classifies a Cloudflare 403 challenge as blocked (Charles-like)", () => {
    const page = extractHtmlPage(CHARLES_BLOCKED_HTML, "https://charlesandron.example/", {
      statusCode: 403,
    });
    expect(page.health.state).toBe("blocked");
    expect(page.health.isBlocked).toBe(true);
    expect(page.health.reasons).toEqual(
      expect.arrayContaining(["http-403", "cloudflare-challenge"]),
    );
    expect(page.categories).toEqual([]);
    expect(page.socialLinks).toEqual([]);
  });

  it("classifies a parked marketplace domain as parked (Spicee-like)", () => {
    const page = extractHtmlPage(PARKED_HTML, "https://spiceehutt.example/");
    expect(page.health.state).toBe("parked");
    expect(page.health.isParked).toBe(true);
    expect(page.health.reasons).toContain("parked-domain");
    expect(page.title).toBeUndefined();
  });

  it("classifies a CSR loading shell as thin, not ok", () => {
    const page = extractHtmlPage(
      `<html><head><title>Shop</title></head><body>
       <header><nav><a href="/a">Vases</a><a href="/b">Lighting</a></nav></header>
       <main><p>Select currency</p><p>Loading...</p><p>Loading...</p></main></body></html>`,
      "https://mdinaglass.example/collections/vases",
    );
    expect(page.health.state).toBe("thin");
    expect(page.health.reasons).toContain("loading-placeholder");
  });

  it("does not call a real page parked for a registrar footer mention", () => {
    const health = detectPageHealth({
      title: "Real Bakery",
      text: `Fresh bread every morning. ${"Sourdough, pastizzi and cakes baked in our Valletta bakery since 1990. ".repeat(6)} Domain registered via Namecheap.`,
    });
    expect(health.state).toBe("ok");
  });
});

describe("JSON-LD product / menu extraction", () => {
  const page = extractHtmlPage(JSON_LD_HTML, "https://spicehouse.example/menu");

  it("tolerates trailing commas and flattens @graph entities", () => {
    expect(page.jsonLd).toHaveLength(1);
    expect(page.structured.localBusinesses).toEqual([
      expect.objectContaining({
        type: "Restaurant",
        name: "Spice House",
        address: "1 Valley Road, Birkirkara, BKR 1000, MT",
        telephone: "+356 2100 0000",
        openingHours: ["Mo-Su 11:00-22:00"],
        servesCuisine: ["Indian", "Pakistani"],
        ratingValue: 4.6,
        reviewCount: 812,
      }),
    ]);
    expect(page.structured.faqs).toEqual([
      { question: "Do you deliver?", answer: "Yes, across Malta." },
    ]);
  });

  it("extracts menu items with section and structured prices", () => {
    expect(page.structured.menuItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Chicken Biryani", section: "Mains", price: 10, currency: "EUR" }),
        expect.objectContaining({ name: "Lamb Rogan Josh", section: "Mains", price: 12.5 }),
        expect.objectContaining({ name: "Garlic Naan", section: "Breads", price: 3.5 }),
      ]),
    );
    expect(page.structured.products).toEqual([
      expect.objectContaining({ name: "Family Feast Box", sku: "FEAST-4", price: 39.99, availability: "InStock" }),
    ]);
    expect(page.prices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amount: 10, currency: "EUR", source: "json-ld", context: "Chicken Biryani" }),
        expect.objectContaining({ amount: 39.99, currency: "EUR", source: "json-ld" }),
      ]),
    );
  });

  it("takes social links from sameAs", () => {
    expect(page.socialLinks.map((link) => link.platform).sort()).toEqual(["facebook", "instagram"]);
  });
});

describe("microdata and text prices", () => {
  it("parses nested microdata product/offer and its price", () => {
    const page = extractHtmlPage(
      `<html><head><title>Vase</title></head><body><main>
       <div itemscope itemtype="https://schema.org/Product">
         <span itemprop="name">Bubble Vase</span>
         <div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
           <meta itemprop="priceCurrency" content="EUR">
           <span itemprop="price" content="45.00">€45.00</span>
         </div>
       </div>
       <p>${"Hand blown in Malta by master glassmakers using traditional techniques. ".repeat(4)}</p>
       </main></body></html>`,
      "https://mdinaglass.example/products/bubble-vase",
    );
    expect(page.microdata[0]?.type).toBe("Product");
    expect(page.microdata[0]?.properties.name).toEqual(["Bubble Vase"]);
    expect(page.prices).toContainEqual(
      expect.objectContaining({ amount: 45, currency: "EUR", source: "microdata", context: "Bubble Vase" }),
    );
  });

  it("parses symbol/code prices in EU and US formats, ignoring bare numbers", () => {
    const prices = extractPricesFromText(
      "Biryani €10, naan 3,50 €, feast EUR 39.99, vase $1,234.56, tray 1.234,56 €, since 1968, open 11-22",
    );
    expect(prices.map((price) => [price.amount, price.currency])).toEqual(
      expect.arrayContaining([
        [10, "EUR"],
        [3.5, "EUR"],
        [39.99, "EUR"],
        [1234.56, "USD"],
        [1234.56, "EUR"],
      ]),
    );
    expect(prices).toHaveLength(5);
  });

  it("classifies social URLs and rejects share/post URLs", () => {
    expect(detectSocialLink("https://www.tiktok.com/@spicehouse")).toEqual(
      expect.objectContaining({ platform: "tiktok", handle: "spicehouse" }),
    );
    expect(detectSocialLink("https://www.instagram.com/p/ABC123/")).toBeUndefined();
    expect(detectSocialLink("https://example.com/instagram")).toBeUndefined();
  });
});

describe("sitemap parsing", () => {
  it("parses a urlset with lastmod/priority and dedupes", () => {
    const sitemap = parseSitemapXml(
      `<?xml version="1.0" encoding="UTF-8"?>
       <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
         <url><loc>https://mdinaglass.example/</loc><lastmod>2026-12-01</lastmod><priority>1.0</priority></url>
         <url><loc>https://mdinaglass.example/about-us</loc></url>
         <url><loc>https://mdinaglass.example/</loc></url>
       </urlset>`,
    );
    expect(sitemap.kind).toBe("urlset");
    expect(sitemap.urls).toEqual([
      "https://mdinaglass.example/",
      "https://mdinaglass.example/about-us",
    ]);
    expect(sitemap.entries[0]).toEqual({
      url: "https://mdinaglass.example/",
      lastmod: "2026-12-01",
      priority: 1,
    });
  });

  it("parses a sitemap index into child sitemaps", () => {
    const sitemap = parseSitemapXml(
      `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
         <sitemap><loc>https://shop.example/sitemap-products.xml</loc></sitemap>
         <sitemap><loc>https://shop.example/sitemap-pages.xml</loc></sitemap>
       </sitemapindex>`,
    );
    expect(sitemap.kind).toBe("sitemapindex");
    expect(sitemap.sitemaps).toHaveLength(2);
    expect(sitemap.urls).toEqual([]);
  });
});

describe("robots.txt helpers", () => {
  const robots = `
User-agent: *
Disallow: /admin
Allow: /admin/public
Disallow: /*.pdf$
Crawl-delay: 2

User-agent: KairoBot
Disallow: /private

Sitemap: https://mdinaglass.example/sitemap.xml
`;

  it("parses groups and sitemaps", () => {
    const parsed = parseRobotsTxt(robots);
    expect(parsed.sitemaps).toEqual(["https://mdinaglass.example/sitemap.xml"]);
    expect(parsed.groups).toHaveLength(2);
    expect(robotsCrawlDelay(parsed)).toBe(2);
  });

  it("applies longest-match with Allow winning, wildcards and $ anchors", () => {
    expect(isRobotsAllowed(robots, "https://mdinaglass.example/collections/vases")).toBe(true);
    expect(isPathDisallowed(robots, "/admin/settings")).toBe(true);
    expect(isRobotsAllowed(robots, "/admin/public/page")).toBe(true);
    expect(isPathDisallowed(robots, "/files/price-list.pdf")).toBe(true);
    expect(isRobotsAllowed(robots, "/files/price-list.pdf?download=1")).toBe(true);
  });

  it("prefers the specific user-agent group over *", () => {
    expect(isPathDisallowed(robots, "/private", "KairoBot/0.1")).toBe(true);
    // Specific group replaces * for that agent, so /admin is not disallowed for it.
    expect(isRobotsAllowed(robots, "/admin", "KairoBot/0.1")).toBe(true);
    expect(isRobotsAllowed(robots, "/private", "OtherBot/1.0")).toBe(true);
  });

  it("treats empty Disallow as allow-all", () => {
    expect(isRobotsAllowed("User-agent: *\nDisallow:\n", "/anything")).toBe(true);
  });
});

// Readability/jsdom are optional at runtime; skip their tests if absent.
const hasReadabilityDeps = await Promise.all([
  import("jsdom").then(() => true).catch(() => false),
  import("@mozilla/readability").then(() => true).catch(() => false),
]).then((results) => results.every(Boolean));

describe("Readability gating", () => {
  it("recognises about/story URLs only", () => {
    expect(isAboutOrStoryUrl("https://mdinaglass.example/about-us")).toBe(true);
    expect(isAboutOrStoryUrl("https://shop.example/our-story.html")).toBe(true);
    expect(isAboutOrStoryUrl("https://shop.example/collections/vases")).toBe(false);
    expect(isAboutOrStoryUrl("https://shop.example/")).toBe(false);
  });

  it("returns null for non-about pages without running Readability", async () => {
    await expect(
      extractReadableAboutPage(MDINA_HTML, "https://mdinaglass.example/collections/vases"),
    ).resolves.toBeNull();
  });

  it.skipIf(!hasReadabilityDeps)("extracts clean heritage text from an about page", async () => {
    const aboutHtml = `<!doctype html><html><head><title>About Us | Mdina Glass</title></head>
    <body><header><nav><a href="/">Home</a><a href="/cart">Cart</a></nav></header>
    <main><article><h1>Our story</h1>
    <p>Mdina Glass was set up in 1968 and was Malta's first glass company. The Said family
    founded the workshop in Mdina, and Joseph Said took over the running of the company
    in 1985, introducing lampwork and fusion techniques alongside traditional glass blowing.</p>
    <p>Today the studio makes practical and decorative glassware, from bubble vases to
    riviera tumblers, shipped worldwide and sold through outlets around Malta, keeping a
    family tradition of timeless beauty and craftsmanship alive for a new generation.</p>
    </article></main><footer>Copyright, privacy, terms, select currency EUR</footer>
    </body></html>`;
    const readable = await extractReadableAboutPage(
      aboutHtml,
      "https://mdinaglass.example/about-us",
    );
    expect(readable?.text).toContain("set up in 1968");
    expect(readable?.text).toContain("Said family");
    expect(readable?.length).toBeGreaterThan(200);
  });

  it.skipIf(!hasReadabilityDeps)("returns null when the about page is too short to trust", async () => {
    await expect(
      extractReadableAboutPage(
        "<html><head><title>About</title></head><body><p>Loading...</p></body></html>",
        "https://shop.example/about",
      ),
    ).resolves.toBeNull();
  });
});

describe("locality address rung", () => {
  it("footer locality+postcode without street is location evidence", () => {
    expect(extractAddressFromText("Visit us in Valletta VLT 1234 for details")).toContain("Valletta VLT 1234");
    expect(extractAddressFromText("Find us: Sliema, Malta")).toContain("Sliema, Malta");
    expect(extractAddressFromText("Discover Malta holidays")).toBeUndefined();
  });
});

describe("bot-block metadata location",()=>{
 it("head metadata + .mt domain give location when body blocked",()=>{
  const html=`<html><head><title>Restaurant | Sliema, Malta</title><meta name="geo.placename" content="Sliema"></head><body>Checking your browser</body></html>`;
  expect(extractHtmlPage(html,"https://example.com.mt/").addressText).toMatch(/Sliema/);
  expect(extractHtmlPage("<html><head><title>Blocked</title></head><body>Access denied</body></html>","https://example.mt/").addressText).toBe("Malta");
 });
});
