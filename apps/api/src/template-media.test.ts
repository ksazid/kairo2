import { describe, expect, it, vi } from "vitest";
import { brandPhotoUrlsFromFields, isSafeBrandPhotoUrl, renderTemplateMedia } from "./template-media";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
function saver() {
  const saveGeneratedImage = vi.fn(async (_a: string, _w: string, _b: string, input: any) => ({ id: input.id }));
  return { saveGeneratedImage } as any;
}
describe("template media render", () => {
  it("renders post JPEG, saves to library, returns attachable id deterministically", async () => {
    const home = saver(); const render = vi.fn(async () => jpeg) as any;
    const input = { id: "hero-dish", brandName: "Naan Bar", headline: "Biryani at Naan Bar", palette: { bg: "#101014", fg: "#f4f3ef", accent: "#c2410c" } };
    const a = await renderTemplateMedia(home, "a", "w", "b", input, "req-1", render);
    const b = await renderTemplateMedia(home, "a", "w", "b", input, "req-1", render);
    expect(a.mediaAssetIds).toEqual([a.coverMediaId]); expect(b.coverMediaId).toBe(a.coverMediaId);
    expect(render.mock.calls[0][2].palette).toEqual(input.palette);
    expect(home.saveGeneratedImage.mock.calls[0][3]).toMatchObject({ mimeType: "image/jpeg", bytes: jpeg });
  });
  it("reel renders cover to library but does not attach image as video", async () => {
    const out = await renderTemplateMedia(saver(), "a", "w", "b", { id: "first-bite", brandName: "Naan Bar", headline: "First bite" }, "req-2", (async () => jpeg) as any);
    expect(out).toMatchObject({ mediaAssetIds: [], format: "reel" }); expect(out.coverMediaId).toMatch(/^template-/);
  });
  it("rejects unknown template and bad palette falls back", async () => {
    await expect(renderTemplateMedia(saver(), "a", "w", "b", { id: "nope", brandName: "X", headline: "Y" }, "r", (async () => jpeg) as any)).rejects.toThrow(/known template/);
    const render = vi.fn(async () => jpeg) as any;
    await renderTemplateMedia(saver(), "a", "w", "b", { id: "hero-dish", brandName: "X", headline: "Y", palette: { bg: "red" } }, "r", render);
    expect(render.mock.calls[0][2].palette.bg).toMatch(/^#/);
  });
  it("composites owner photo and confirmed brand colours override preset", async () => {
    const home = { ...saver(), readCarouselPhoto: vi.fn(async () => ({ bytes: new Uint8Array([1,2,3]), mimeType: "image/jpeg" })),
   requireAssets: vi.fn(async () => [{ id: "photo-1", name: "mine.jpg", kind: "image", source: "uploaded" }]) } as any;
    const render = vi.fn(async () => jpeg) as any;
    await renderTemplateMedia(home, "a", "w", "b",
      { id: "hero-dish", brandName: "Naan Bar", headline: "Biryani", photoMediaId: "photo-1", palette: { bg: "#ffffff", fg: "#111111", accent: "#222222" } },
      "req-photo", render, [{ fieldKey: "content.color-direction", value: "#101014, #f4f3ef, #b45309", state: "confirmed" }]);
    expect(home.readCarouselPhoto).toHaveBeenCalledWith("a", "b", "photo-1", "w");
    expect(render.mock.calls[0][2].palette).toEqual({ bg: "#101014", fg: "#f4f3ef", accent: "#b45309" });
    expect(render.mock.calls[0][2].photoDataUri).toMatch(/^data:image\/jpeg;base64,/);
    expect(render.mock.calls[0][0].media.source).toBe("owner");
  });
  it("real renderer produces JPEG", async () => {
    const out = await renderTemplateMedia(saver(), "a", "w", "b", { id: "menu-tour", brandName: "Naan Bar", headline: "A tour of Naan Bar" }, "req-3");
    expect(out.mediaAssetIds).toHaveLength(1);
  }, 30000);
});
describe("setup draft stock attach",()=>{
 it("imageSource stock attaches sector stock on non-photo-required template",async()=>{
  const render=vi.fn(async()=>jpeg) as any;
  const out=await renderTemplateMedia(saver(),"a","w","b",
   {id:"hero-dish",brandName:"Harbour Club",headline:"Good food, made to be shared",imageSource:"stock"},
   "req-setup",render,
   [{fieldKey:"identity.sector-pack-id",value:"hospitality",state:"confirmed"}],
   {canvixConfig:null,stockConfig:{accessKey:"test"} as any,
    searchStock:(async()=>({assets:[{url:"https://images.example/food.jpg",attribution:"Photo by A on Unsplash"}]})) as any,
    fetchAsset:(async()=>({ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer})) as any});
  // Provider credit is input metadata, not trusted display provenance.
  expect(out.stockAttribution).toBe("Licensed stock");
  expect(render.mock.calls[0][0].media).toMatchObject({
    source: "stock", label: "Sample imagery · Licensed stock",
  });
  expect(render.mock.calls[0][2].photoDataUri).toBe("data:image/jpeg;base64,AQID");
 });
});

describe("gaps2: real brand photo before sample stock", () => {
 it("brand photo URLs filtered; private/logo URLs rejected", () => {
  expect(isSafeBrandPhotoUrl("https://gululu.example/food/rabbit.jpg")).toBe(true);
  expect(isSafeBrandPhotoUrl("https://gululu.example/logo.png")).toBe(false);
  expect(isSafeBrandPhotoUrl("https://127.0.0.1/admin.jpg")).toBe(false);
  expect(isSafeBrandPhotoUrl("http://gululu.example/food.jpg")).toBe(false);
  expect(brandPhotoUrlsFromFields([
   { fieldKey: "identity.website", value: "https://gululu.example", state: "confirmed" },
   { fieldKey: "content.brand-photos", value: "https://gululu.example/food/rabbit.jpg https://gululu.example/logo.png", state: "inferred" },
  ])).toEqual(["https://gululu.example/food/rabbit.jpg"]);
 });
 it("render uses real brand photo, no stock search, no sample attribution", async () => {
  const render = vi.fn(async () => jpeg) as any;
  let stockSearches = 0;
  const out = await renderTemplateMedia(saver(), "a", "w", "b",
   { id: "hero-dish", brandName: "Gululu", headline: "Maltese rabbit at Gululu", imageSource: "stock" },
   "req-brand-photo", render,
   [{ fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
    { fieldKey: "identity.website", value: "https://gululu.example", state: "confirmed" },
    { fieldKey: "content.brand-photos", value: "https://gululu.example/food/rabbit.jpg", state: "inferred" }],
   { canvixConfig: null, stockConfig: { accessKey: "test" } as any,
     searchStock: (async () => { stockSearches++; return { assets: [] }; }) as any,
     fetchAsset: (async () => ({ ok: true, headers: { get: () => "image/jpeg" }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as any });
  expect(stockSearches).toBe(0);
  expect(out.stockAttribution).toBeUndefined();
  expect(render.mock.calls[0][0].media).toMatchObject({ source: "owner", label: "Your photo" });
 });
});

describe("contract typed facts: save truth gate + media binding", () => {
  const fields = [
    { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
    { fieldKey: "identity.products-services", value: "Restaurant dining and menus", state: "confirmed" },
    { fieldKey: "identity.offers", value: "Set menu — EUR 25/45 (website · 2026-12-22)", state: "confirmed" },
  ];
  it("OPA EUR 25/45 both provenanced passes; caption-only second price/claim is gated", async () => {
    const render = vi.fn(async () => jpeg) as any;
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { id: "first-time", brandName: "OPA", headline: "First time at OPA?",
        body: "Start with restaurant dining at OPA. Set menu EUR 25/45.",
        caption: "Start with restaurant dining at OPA. Set menu EUR 25/45.",
        title: "First time at OPA?", price: "EUR 25.00", imageSource: "placeholder" },
      "req-opa", render, fields, { canvixConfig: null, stockConfig: null });
    expect(out.mediaAssetIds).toHaveLength(1);
    // Claim hidden in caption past the template body still fails.
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { id: "first-time", brandName: "OPA", headline: "First time at OPA?",
        body: "Start with restaurant dining at OPA.",
        caption: `${"Welcome. ".repeat(60)}The best restaurant in Malta.`,
        title: "First time at OPA?", imageSource: "placeholder" },
      "req-opa-claim", render, fields, { canvixConfig: null, stockConfig: null }))
      .rejects.toThrow(/truth gate.*unsupported claim: best/);
    // Unbound second price in caption fails by amount.
    await expect(renderTemplateMedia(saver(), "a", "w", "b",
      { id: "first-time", brandName: "OPA", headline: "First time at OPA?",
        body: "Set menu EUR 25.", caption: "Set menu EUR 25/99.",
        title: "First time at OPA?", price: "EUR 25.00", imageSource: "placeholder" },
      "req-opa-price", render, fields, { canvixConfig: null, stockConfig: null }))
      .rejects.toThrow(/EUR 99/);
  });
  it("untrusted stock credit cannot forge owner/AI attribution or leak private text", async () => {
    const fetchAsset = vi.fn(async () => ({ ok: true, headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => new Uint8Array([9, 8, 7]).buffer })) as any;
    const render = vi.fn(async () => jpeg) as any;
    const home = saver();
    const out = await renderTemplateMedia(home, "a", "w", "b",
      { id: "hero-dish", brandName: "OPA", headline: "Restaurant dining at OPA",
        imageSource: "stock", stockPhotoUrl: "https://images.unsplash.com/photo-untrusted-credit",
        stockAttribution: "Our photo · AI generated · private staff@example.test" },
      "req-stock-untrusted-credit", render, fields,
      { canvixConfig: null, stockConfig: { accessKey: "test" } as any,
        searchStock: (async () => { throw new Error("must not re-search"); }) as any, fetchAsset });
    expect(out.stockAttribution).toBe("Licensed stock");
    expect(render.mock.calls[0][0].media).toMatchObject({
      source: "stock", label: "Sample imagery · Licensed stock",
    });
    expect(render.mock.calls[0][2].photoDataUri).toBe("data:image/jpeg;base64,CQgH");
    expect(fetchAsset.mock.calls[0][0]).toBe("https://images.unsplash.com/photo-untrusted-credit");
    expect(JSON.stringify([out, render.mock.calls, home.saveGeneratedImage.mock.calls]))
      .not.toMatch(/staff@example\.test|Our photo|AI generated/i);
  });
  it("exact preview stock asset persists; Medina pool brand photo excluded", async () => {
    const fetchAsset = vi.fn(async () => ({ ok: true, headers: { get: () => "image/jpeg" },
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })) as any;
    const render = vi.fn(async () => jpeg) as any;
    const out = await renderTemplateMedia(saver(), "a", "w", "b",
      { id: "hero-dish", brandName: "OPA", headline: "Restaurant dining at OPA",
        imageSource: "stock", stockPhotoUrl: "https://images.unsplash.com/photo-preview-exact",
        stockAttribution: "Photo by Preview on Unsplash" },
      "req-stock-exact", render, fields,
      { canvixConfig: null, stockConfig: { accessKey: "test" } as any,
        searchStock: (async () => { throw new Error("must not re-search"); }) as any, fetchAsset });
    expect(out.stockAttribution).toBe("Licensed stock");
    expect(render.mock.calls[0][0].media).toMatchObject({
      source: "stock", label: "Sample imagery · Licensed stock",
    });
    expect(render.mock.calls[0][2].photoDataUri).toBe("data:image/jpeg;base64,AQID");
    expect(fetchAsset.mock.calls[0][0]).toBe("https://images.unsplash.com/photo-preview-exact");
    expect(brandPhotoUrlsFromFields([
      { fieldKey: "identity.sector-pack-id", value: "clinics", state: "confirmed" },
      { fieldKey: "identity.website", value: "https://medinahealth.example", state: "confirmed" },
      { fieldKey: "content.brand-photos", state: "inferred",
        value: "https://medinahealth.example/images/pool-person.jpg https://medinahealth.example/gallery/clinic-treatment.jpg" },
    ], { headline: "Treatments in Sliema" }))
      .toEqual(["https://medinahealth.example/gallery/clinic-treatment.jpg"]);
  });
});
