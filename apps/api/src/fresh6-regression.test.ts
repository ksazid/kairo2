import { describe, expect, it } from "vitest";
import { extractAddressFromText, extractHtmlPage } from "./oss-extraction";

/** Fresh-6 location/nav regressions: footer/contact/JSON-LD address rung
 *  and nav labels never becoming categories. Synthetic HTML. */
const page = (body: string, head = "") => `<!doctype html><html lang="en"><head>
<title>Example Brand Malta</title>${head}</head><body>${body}</body></html>`;

describe("fresh-6 footer/contact/JSON-LD location rung", () => {
  it("Zerafa/Galea street addresses are read from the footer", () => {
    for (const address of ["24 South Street, Valletta", "214 Merchant Street, Valletta"]) {
      const extracted = extractHtmlPage(page(`
        <main><h1>Welcome</h1><p>${"Real brand content about our services and team in Malta. ".repeat(6)}</p></main>
        <footer><p>Visit us: ${address}, Malta</p><a href="/contact">Contact</a></footer>`),
        "https://example.mt/");
      expect(extracted.addressText).toContain(address);
      expect(extracted.footerText).toContain(address);
      // Body text stays boilerplate-free; address rides separately.
      expect(extracted.text).not.toContain(address);
    }
  });

  it("Aquarium Qawra address from contact block / Triq form", () => {
    const extracted = extractHtmlPage(page(`
      <main><h1>Malta National Aquarium</h1><p>${"Animal exhibits and visitor experiences in Qawra, Malta. ".repeat(6)}</p></main>
      <section class="contact"><address>Triq it-Trunciera, Qawra SPB 1234, Malta</address></section>
      <footer><p>Winter School Programme for students</p></footer>`),
      "https://aquarium.example.mt/");
    expect(extracted.addressText).toMatch(/Triq it-Trunciera, Qawra/);
  });

  it("JSON-LD address wins for non-LocalBusiness types (Dentist/Restaurant)", () => {
    const head = `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org", "@type": "Dentist", name: "Zerafa Dental Studio",
      address: { "@type": "PostalAddress", streetAddress: "24 South Street", addressLocality: "Valletta", addressCountry: "MT" },
    })}</script>`;
    const extracted = extractHtmlPage(page(`
      <main><h1>Dental clinic</h1><p>${"Dental treatments and patient care in Valletta, Malta. ".repeat(6)}</p></main>`, head),
      "https://zerafa.example.mt/");
    expect(extracted.addressText).toContain("24 South Street");
    expect(extracted.addressText).toContain("Valletta");
    expect(extracted.structured.entities[0]?.type).toBe("Dentist");
  });

  it("extractAddressFromText: street forms only, no invented address", () => {
    expect(extractAddressFromText("Find us at 214 Merchant Street, Valletta, Malta"))
      .toBe("214 Merchant Street, Valletta");
    expect(extractAddressFromText("Regent House, Suite 15, Bisazza Street, Sliema, SLM15 Malta"))
      .toContain("Bisazza Street");
    expect(extractAddressFromText("Paceville Avenue, St Julian's STJ 3103, Malta Contact"))
      .toContain("Paceville Avenue");
    expect(extractAddressFromText("Book a treatment or buy gift vouchers online"))
      .toBeUndefined();
  });
});

describe("fresh-6 nav labels are not categories", () => {
  it("Onsen/FreeMyMe nav labels excluded from categories", () => {
    const extracted = extractHtmlPage(page(`
      <header><nav>
        <a href="/brands">Brands</a><a href="/book">Book a Treatment</a>
        <a href="/vouchers">Gift Vouchers</a><a href="/cart">Cart 0</a>
        <a href="/pricing">Pricing</a><a href="/new">New to Freemyme</a>
        <a href="/booking">online booking</a>
        <a href="/hair">Hair Styling</a><a href="/facials">Facials</a>
      </nav></header>
      <main><h1>Hair spa</h1><p>${"Hair styling, facials and beauty treatments in Malta. ".repeat(6)}</p></main>`),
      "https://onsen.example.mt/");
    expect(extracted.categories).not.toContain("Brands");
    expect(extracted.categories).not.toContain("Book a Treatment");
    expect(extracted.categories).not.toContain("Pricing");
    expect(extracted.categories).not.toContain("online booking");
    expect(extracted.categories).toContain("Hair Styling");
  });
});
