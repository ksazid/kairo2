import { describe, expect, it } from "vitest";
import { parseUnsplashPhotos, pickDistinctUnsplash, unsplashConfigFromEnv, searchSectorUnsplash, trackUnsplashDownload, clearStockSearchCache, UNSPLASH_FIXTURE, SECTOR_STOCK_QUERIES } from "./unsplash-stock";

describe("unsplash stock supply", () => {
  it("missing key disables honestly", async () => {
    expect(unsplashConfigFromEnv({})).toBeNull();
    expect(unsplashConfigFromEnv({ KAIRO_UNSPLASH_ACCESS_KEY: "  " })).toBeNull();
    const r = await searchSectorUnsplash("clinics", 3, null);
    expect(r.assets).toEqual([]); expect(r.disabled).toMatch(/KAIRO_UNSPLASH_ACCESS_KEY/);
  });
  it("parses fixture, rejects before/after, licence+label+attribution recorded, hotlink verbatim", () => {
    const assets = parseUnsplashPhotos(UNSPLASH_FIXTURE, "clinics", "smile");
    expect(assets.map((a) => a.providerId)).toEqual(["abc123", "abc123"]);
    const a = assets[0]!;
    expect(a.url).toBe("https://images.unsplash.com/photo-abc?ixid=fixture&w=1080");
    expect(a.licence).toMatch(/Unsplash License/);
    expect(a.label).toMatch(/Sample imagery/);
    expect(a.attribution).toBe("Photo by Fixture Photographer on Unsplash");
    expect(a.photographerUrl).toContain("utm_source=kairo");
    expect(a.attributionUrl).toContain("utm_medium=referral");
    expect(a.downloadLocation).toContain("/download");
    expect(pickDistinctUnsplash(assets, 3)).toHaveLength(1);
  });
  it("all 6 demo sectors have queries (salon/fitness split + legacy combined); search uses Client-ID auth", async () => {
    expect(Object.keys(SECTOR_STOCK_QUERIES)).toHaveLength(7);
    expect(SECTOR_STOCK_QUERIES["salons-spas"]).toBeTruthy();
    expect(SECTOR_STOCK_QUERIES["fitness-coaching"]).toBeTruthy();
    let auth = ""; let url = "";
    const r = await searchSectorUnsplash("clinics", 1, { accessKey: "test-key" }, async (u, init) => {
      url = u; auth = init?.headers?.Authorization ?? "";
      return { ok: true, status: 200, json: async () => UNSPLASH_FIXTURE };
    });
    expect(auth).toBe("Client-ID test-key");
    expect(url).toContain("api.unsplash.com/search/photos");
    expect(url).toContain("orientation=portrait");
    expect(r.assets).toHaveLength(1);
  });
  it("download tracking hits download_location with Client-ID on use", async () => {
    const [asset] = parseUnsplashPhotos(UNSPLASH_FIXTURE, "clinics", "smile");
    let called = ""; let auth = "";
    const r = await trackUnsplashDownload(asset!, { accessKey: "test-key" }, async (u, init) => {
      called = u; auth = init?.headers?.Authorization ?? "";
      return { ok: true, status: 200, json: async () => ({}) };
    });
    expect(r.tracked).toBe(true);
    expect(called).toBe(asset!.downloadLocation);
    expect(auth).toBe("Client-ID test-key");
    expect((await trackUnsplashDownload(asset!, null)).tracked).toBe(false);
  });
  it("search failure surfaces status, no silent fallback", async () => {
    await expect(searchSectorUnsplash("hotels", 1, { accessKey: "k" }, async () => ({ ok: false, status: 403, json: async () => ({}) })))
      .rejects.toThrow(/403/);
  });
});

describe("clinic photo relevance",()=>{
 it("office/desk alt rejected for clinics",()=>{
  const fixture={results:[
   {id:"off1",alt_description:"Modern office interior with desks and laptops",urls:{regular:"https://images.unsplash.com/off"},links:{},user:{name:"A"}},
   {id:"den1",alt_description:"Dentist consultation with patient",urls:{regular:"https://images.unsplash.com/den"},links:{},user:{name:"B"}},
  ]};
  expect(parseUnsplashPhotos(fixture,"clinics","dental").map(a=>a.providerId)).toEqual(["den1"]);
 });
});

describe("gaps2: save-all stock search sharing (latency)", () => {
  it("3 parallel draft renders share one stock search; repeat hits cache", async () => {
    clearStockSearchCache();
    let fetches = 0;
    const fetchImpl = async () => {
      fetches++;
      await new Promise((r) => setTimeout(r, 30));
      return { ok: true, status: 200, json: async () => UNSPLASH_FIXTURE };
    };
    const started = Date.now();
    const results = await Promise.all([1, 2, 3].map(() =>
      searchSectorUnsplash("clinics", 1, { accessKey: "k" }, fetchImpl as never,
        ["doctor consultation patient clinic"])));
    expect(results.every((r) => r.assets.length === 1)).toBe(true);
    expect(fetches).toBe(1);
    expect(Date.now() - started).toBeLessThan(120);
    await searchSectorUnsplash("clinics", 1, { accessKey: "k" }, fetchImpl as never,
      ["doctor consultation patient clinic"]);
    expect(fetches).toBe(1);
    clearStockSearchCache();
  });
});
