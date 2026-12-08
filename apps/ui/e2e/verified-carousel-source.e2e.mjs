import {test, expect} from "@playwright/test";
const app="http://127.0.0.1:4173", api="http://127.0.0.1:4189";
const caption="The original, unchanged fixture caption.";
for(const width of [1366,390]){
 test(`attach a registered source in the same private draft at ${width}px`,async({page,context,request})=>{
  await request.post(`${api}/__e2e/reset`);
  const response=await request.post(`${api}/api/v1/brands/brand-1/manual-drafts`,{data:{
    requestId:"fixture-source",caption,format:"carousel",fixtureVerifiedSource:true,
  }});
  expect(response.status()).toBe(201);
  await context.addCookies([{name:"kairo_access_token",value:"e2e-token",url:app}]);
  await page.setViewportSize({width,height:900});
  await page.goto("/content/campaign-ai/asset-ai?brand=brand-1");
  const studio=page.getByRole("region",{name:"Carousel Studio",exact:true});
  const attach=studio.getByRole("button",{name:"Attach verified source to this draft"});
  await expect(attach).toBeEnabled();
  await page.getByRole("button",{name:"Choose a source",exact:true}).click();
  await expect(attach).toBeFocused();
  if(width===390) expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if(process.env.KAIRO_VERIFIED_SOURCE_SCREENSHOTS)
    await studio.screenshot({path:`${process.env.KAIRO_VERIFIED_SOURCE_SCREENSHOTS}/Kairo-source-${width}.png`,animations:"disabled",style:"nextjs-portal { visibility:hidden; }"});
  await attach.click();
  await expect(page.getByText("Verified source saved. Nothing was approved or published.",{exact:true})).toBeVisible();
  await expect(studio.getByRole("button",{name:"Start carousel slides"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox",{name:"Content caption"})).toHaveValue(caption);
  await expect(page.getByRole("button",{name:"Approve & Lock",exact:true})).toBeDisabled();
  expect((await (await request.get(`${api}/__e2e/publish-state`)).json()).commands).toEqual([]);
 });
}
