import { describe, expect, it, vi } from "vitest";
import {
  buildPostCardElement,
  clampCopy,
  extractMenuPrices,
  isCategoryMismatch,
  OsmNominatimClient,
  OSM_ATTRIBUTION,
  parseMenuPriceLines,
  POST_CARD_HEIGHT,
  POST_CARD_WIDTH,
  renderPostCardJpeg,
  type FetchLike,
  type SatoriElement,
} from "./oss-media";

const flatten = (node: SatoriElement, out: SatoriElement[] = []): SatoriElement[] => {
  out.push(node);
  const children = node.props.children;
  if (Array.isArray(children)) children.forEach((c) => flatten(c, out));
  else if (children && typeof children === "object") flatten(children, out);
  return out;
};
const texts = (node: SatoriElement): string[] =>
  flatten(node).flatMap((n) => (typeof n.props.children === "string" ? [n.props.children] : []));

describe("post card element tree", () => {
  it("is a 1080x1350 border-box, overflow-hidden tree with clamped copy", () => {
    const tree = buildPostCardElement({
      brandName: "Spicee Hutt Birkirkara",
      eyebrow: "Lunch",
      headline: "Biryani Fridays ".repeat(30),
      body: "Fresh from the tandoor. ".repeat(40),
      cta: "Order ahead ".repeat(20),
    });
    expect(tree.props.style).toMatchObject({
      width: POST_CARD_WIDTH,
      height: POST_CARD_HEIGHT,
      boxSizing: "border-box",
      overflow: "hidden",
    });
    for (const node of flatten(tree)) {
      expect(node.props.style.boxSizing).toBe("border-box");
    }
    const all = texts(tree);
    expect(all[0]).toBe("Spicee Hutt Birkirkara");
    // Long copy is truncated with an ellipsis rather than spilling.
    expect(all.some((t) => t.endsWith("…") && t.length <= 110)).toBe(true);
    expect(all.every((t) => t.length <= 260)).toBe(true);
    expect(clampCopy("  a   b  ", 10)).toBe("a b");
  });

  it("falls back to safe colours and brand headline", () => {
    const tree = buildPostCardElement({ brandName: "Mdina Glass", headline: "", background: "red" });
    expect(tree.props.style.backgroundColor).toBe("#faf7f2");
    expect(texts(tree)).toEqual(["Mdina Glass", "Mdina Glass"]);
  });

  it("requires a font buffer and renders JPEG via injected satori/sharp", async () => {
    await expect(
      renderPostCardJpeg({ brandName: "B", headline: "H", fonts: [] }),
    ).rejects.toThrow(/font/);
    await expect(
      renderPostCardJpeg({ brandName: "B", headline: "H", fonts: [{ name: "X", data: new Uint8Array(0) }] }),
    ).rejects.toThrow(/font/);

    const satori = vi.fn(async (_el: SatoriElement, opts: { width: number; height: number; fonts: { name: string; data: ArrayBuffer }[] }) => {
      expect(opts).toMatchObject({ width: 1080, height: 1350 });
      expect(opts.fonts[0]!.data.byteLength).toBe(4);
      return "<svg/>";
    });
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff]);
    const chain = {
      resize: vi.fn(() => chain),
      flatten: vi.fn(() => chain),
      jpeg: vi.fn(() => ({ toBuffer: async () => jpegBytes })),
    };
    const sharp = vi.fn(() => chain);
    const card = await renderPostCardJpeg(
      { brandName: "B", headline: "H", fonts: [{ name: "Barlow", data: new Uint8Array([1, 2, 3, 4]) }] },
      { satori: satori as never, sharp: sharp as never },
    );
    expect(chain.resize).toHaveBeenCalledWith(1080, 1350);
    expect(card).toMatchObject({ contentType: "image/jpeg", width: 1080, height: 1350 });
    expect(card.bytes).toEqual(jpegBytes);
    expect(card.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("menu price parser", () => {
  const provenance = { channel: "instagram", observedAt: "2026-12-12", source: "menu-photo" };

  it("parses symbol/code prices with channel+date provenance on every item", () => {
    const items = parseMenuPriceLines(
      [
        "MENU",
        "Chicken Biryani ........ €10",
        "Lamb Biryani 11,99 €",
        "Naan EUR 2.50",
        "Thali 1.234,56 €",
        "Chef special — ask us",
        "Biryani 10", // no currency: ambiguous, rejected
        "Total €24.49",
        "VAT included",
      ].join("\n"),
      provenance,
    );
    expect(items.map((i) => [i.name, i.amount, i.currency])).toEqual([
      ["Chicken Biryani", 10, "EUR"],
      ["Lamb Biryani", 11.99, "EUR"],
      ["Naan", 2.5, "EUR"],
      ["Thali", 1234.56, "EUR"],
    ]);
    expect(items[0]).toMatchObject({
      amountMinor: 1000,
      priceText: "€10",
      channel: "instagram",
      observedAt: "2026-12-12",
      source: "menu-photo",
    });
    // Same dish on another channel stays a distinct, separately-sourced price.
    const bolt = parseMenuPriceLines("Chicken Biryani €11.99", { channel: "bolt", observedAt: "2026-12-12" });
    expect(bolt[0]).toMatchObject({ amount: 11.99, channel: "bolt" });
  });

  it("rejects prices without channel or a valid date", () => {
    expect(() => parseMenuPriceLines("Naan €2", { channel: "", observedAt: "2026-12-12" })).toThrow(/channel/);
    expect(() => parseMenuPriceLines("Naan €2", { channel: "bolt", observedAt: "not-a-date" })).toThrow(/observedAt/);
  });

  it("uses the injected recognizer instead of tesseract.js", async () => {
    const recognizer = vi.fn(async () => ({ text: "Naan €2.50\n", confidence: 91 }));
    const { items, ocr } = await extractMenuPrices(new Uint8Array([1]), provenance, { recognizer });
    expect(recognizer).toHaveBeenCalledWith(expect.any(Uint8Array), "eng");
    expect(ocr.confidence).toBe(91);
    expect(items).toHaveLength(1);
    expect(items[0]!.name).toBe("Naan");
  });
});

describe("OSM Nominatim client", () => {
  const row = {
    osm_type: "node",
    osm_id: 42,
    display_name: "Spicee Hutt, Birkirkara, Malta",
    lat: "35.9",
    lon: "14.46",
    category: "amenity",
    type: "restaurant",
    address: { town: "Birkirkara", country: "Malta" },
  };

  function client(fetchImpl: FetchLike, clock = { t: 0 }) {
    const sleeps: number[] = [];
    const osm = new OsmNominatimClient({
      fetch: fetchImpl,
      userAgent: "Kairo/1.0 (test)",
      now: () => clock.t,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.t += ms;
      },
    });
    return { osm, sleeps, clock };
  }

  it("requires fetch + userAgent, sends attribution and flags category mismatch", async () => {
    expect(() => new OsmNominatimClient({ fetch: undefined as never, userAgent: "x" })).toThrow(/fetch/);
    expect(() => new OsmNominatimClient({ fetch: vi.fn() as never, userAgent: " " })).toThrow(/userAgent/);

    const fetchImpl = vi.fn<FetchLike>(async () => ({
      ok: true,
      status: 200,
      json: async () => [row, { ...row, osm_id: 43, type: "car_wash" }],
    }));
    const { osm } = client(fetchImpl);
    const result = await osm.search("Spicee Hutt Birkirkara", { expectedCategory: "restaurant", countryCodes: "mt" });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toContain("nominatim.openstreetmap.org/search?");
    expect(url).toContain("format=jsonv2");
    expect(url).toContain("countrycodes=mt");
    expect(init.headers["User-Agent"]).toBe("Kairo/1.0 (test)");
    expect(result.attribution).toBe(OSM_ATTRIBUTION);
    expect(result.cached).toBe(false);
    expect(result.places[0]).toMatchObject({ lat: 35.9, lon: 14.46, categoryMismatch: false });
    expect(result.places[1]!.categoryMismatch).toBe(true);
    expect(isCategoryMismatch({ category: "amenity", type: "cafe" }, "restaurant")).toBe(false);
    expect(isCategoryMismatch({ type: "car_wash" })).toBe(false);
  });

  it("caches repeats and enforces 1 req/s between network calls", async () => {
    const clock = { t: 10_000 };
    const fetchImpl = vi.fn<FetchLike>(async () => ({ ok: true, status: 200, json: async () => [row] }));
    const { osm, sleeps } = client(fetchImpl, clock);

    await osm.search("A");
    const cached = await osm.search("a"); // case-insensitive cache hit, no fetch, no wait
    expect(cached.cached).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);

    await osm.search("B"); // distinct query must wait out the 1s interval
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([1000]);

    clock.t += 1000; // interval elapsed: no further wait
    await osm.search("C");
    expect(sleeps).toEqual([1000]);
  });

  it("surfaces HTTP errors and rejects empty queries", async () => {
    const { osm } = client(async () => ({ ok: false, status: 429, json: async () => [] }));
    await expect(osm.search(" ")).rejects.toThrow(/query/);
    await expect(osm.search("A")).rejects.toThrow(/429/);
  });
});
