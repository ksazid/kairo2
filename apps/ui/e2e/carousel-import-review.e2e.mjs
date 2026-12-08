import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const app="http://127.0.0.1:4173", api="http://127.0.0.1:4189";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
for(const width of [1366,390]) {
  test(`private import previews keep exact slide bytes across reload at ${width}px`,async({page,context,request})=>{
    await request.post(`${api}/__e2e/reset`);
    await request.post(`${api}/__e2e/carousel-template`,{data:{reviewState:"private-import"}});
    await context.addCookies([{name:"kairo_access_token",value:"e2e-token",url:app}]);
    await page.setViewportSize({width,height:900});
    const writes=[];
    page.on("request",r=>{if(["POST","PATCH","PUT","DELETE"].includes(r.method()) && !r.url().includes("/_next/"))writes.push(r.url())});
    await page.goto("/content/campaign-ai/asset-ai?brand=brand-1");
    const studio=page.getByRole("region",{name:"Carousel Studio",exact:true});
    const fallbackFontPath=process.env.KAIRO_IMPORT_REVIEW_FALLBACK_FONT;
    if(fallbackFontPath) await page.route("**/e2e-private-font.ttf", route=>route.fulfill({path:fallbackFontPath,contentType:"font/ttf"}));
    const read=async()=>{
      if(fallbackFontPath){
        await page.addStyleTag({content:`@font-face{font-family:KairoFixtureFallback;src:url("/e2e-private-font.ttf") format("truetype");font-display:block} * {font-family:KairoFixtureFallback,sans-serif!important}`});
        await page.evaluate(()=>document.fonts.load("15px KairoFixtureFallback"));
      }
      await studio.scrollIntoViewIfNeeded({timeout:25_000});
      const notice=studio.getByText("Private import · 3 slides · Not ready to publish",{exact:true});
      await expect(notice).toBeVisible();
      const images=studio.getByRole("img",{name:/Rendered slide/});
      await expect(images).toHaveCount(3);
      await expect.poll(()=>images.evaluateAll(items=>items.every(im=>im.complete && im.naturalWidth===1080))).toBe(true);
      await expect(page.getByRole("button",{name:"Approve & Lock",exact:true})).toBeDisabled();
      await expect(studio.getByRole("button",{name:"Approve rendered slides",exact:true})).toHaveCount(0);
      if(width===390) expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      return Promise.all(await images.evaluateAll(xs=>xs.map(e=>e.src)).then(urls=>urls.map(async(u, index)=>{
        expect(new URL(u).searchParams.get("position")).toBe(String(index));
        const response=await context.request.get(u);
        expect(response.status()).toBe(200);
        expect(response.headers()["cache-control"]).toContain("no-store");
        return sha(await response.body());
      })));
    };
    const first=await read();
    expect(new Set(first).size).toBe(3);
    await page.reload();
    expect(await read()).toEqual(first);
    const dir=process.env.KAIRO_IMPORT_REVIEW_FIXTURES;
    if(dir){
      const exact=await Promise.all([0,1,2].map(async(i)=>sha(await readFile(`${dir}/slide-00${i}.jpg`))));
      expect(first).toEqual(exact);
      await studio.screenshot({path:`${dir}/Kairo-private-import-${width}.png`,animations:"disabled",style:"nextjs-portal { visibility:hidden; }"});
    }
    const signedOut=await request.get(`${app}/api/content/carousel/import-preview?${new URLSearchParams({brandId:"brand-1",projectId:"carousel-fixture",versionId:"carousel-import-"+"a".repeat(64),position:"0"})}`);
    expect(signedOut.status()).toBe(401);
    expect(writes).toEqual([]);
    expect((await (await request.get(`${api}/__e2e/publish-state`)).json()).commands).toEqual([]);
  });
}
