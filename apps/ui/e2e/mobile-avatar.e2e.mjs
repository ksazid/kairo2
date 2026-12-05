import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const settings = "/settings?tab=avatar&brand=brand-1";
const phones = [
  {label:"compact 320px", width:320, height:680},
  {label:"iOS-size viewport",width:390,height:844},
  {label:"Android-size viewport",width:412,height:915},
];

for (const {label,width,height} of phones) {
  test.describe(label,()=>{
    test.use({viewport:{width,height},hasTouch:true,isMobile:true});
    test.beforeEach(async({context,request})=>{
      await request.post(`${api}/__e2e/reset`);
      await context.addCookies([{name:"kairo_access_token",value:"e2e-token",url:"http://127.0.0.1:4173"}]);
    });

    test("Avatar saves only preferences without clipping controls or offering test clips", async({page,request})=>{
      await page.goto(settings);
      const screen=()=>page.getByRole("region",{name:/^Avatar preferences$|^Saved Avatar preferences$/});
      await expect(page.getByRole("heading",{name:"Avatar preferences",exact:true})).toBeVisible();
      await expect(page.getByText(/This screen saves preferences only/)).toBeVisible();
      await expect(page.getByRole("button",{name:"Uploads unavailable",exact:true})).toBeDisabled();
      await expect(screen().locator("input[type=file]")).toHaveCount(0);
      const illustration=page.getByRole("img",{name:"Presenter style illustration",exact:true});
      await illustration.scrollIntoViewIfNeeded();
      await expect.poll(()=>illustration.evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
      const open=page.getByRole("button",{name:"Continue to Look",exact:true});
      await open.scrollIntoViewIfNeeded();
      const bounds=await open.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect((bounds?.x??-1)+(bounds?.width??0)).toBeLessThanOrEqual(width+1);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      await open.focus();
      await page.keyboard.press("Enter");
      const casual=page.getByRole("button",{name:"Casual",exact:true});
      await casual.tap();
      await expect(casual).toHaveAttribute("aria-pressed","true");
      await page.getByRole("button",{name:"Studio",exact:true}).tap();
      await page.getByRole("button",{name:"Continue to Voice",exact:true}).tap();
      const prefer=page.getByRole("button",{name:/^Prefer a talking avatar/});
      await prefer.tap();
      await expect(prefer).toHaveAttribute("aria-pressed","true");
      await page.getByRole("button",{name:"Review presenter",exact:true}).tap();
      await page.getByRole("button",{name:"Save Avatar preferences",exact:true}).tap();
      await expect(page.getByRole("heading",{name:"Saved Avatar preferences",exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:"No Avatar video was generated.",exact:true})).toBeVisible();
      const saved=await (await request.get(`${api}/__e2e/presenter-state`)).json();
      expect(saved.lastWrite).toEqual({displayName:expect.any(String),status:"draft",mode:"talking-avatar",
        visualStyle:"Casual",background:"Studio",voiceStyle:"Voice requested; enrollment not configured"});
      await page.reload();
      await expect(page.getByRole("heading",{name:"Saved Avatar preferences",exact:true})).toBeVisible();
      await expect(page.getByText("Casual · Studio",{exact:true})).toBeVisible();
      await expect(page.getByText("Private test clips are not available in Settings.",{exact:true})).toBeVisible();
      await expect(page.getByRole("button",{name:/Generate private test/})).toHaveCount(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    });
  });
}

test.describe("phone-width main navigation",()=>{
  test.use({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  test("opens Home, Discover, Content and Calendar without page-level horizontal overflow",async({page,context,request})=>{
    await request.post(`${api}/__e2e/reset`);
    await context.addCookies([{name:"kairo_access_token",value:"e2e-token",url:"http://127.0.0.1:4173"}]);
    const screens=[
      ["/?brand=brand-1","What should we create next?"],
      ["/discover?brand=brand-1","Discover"],
      ["/content?brand=brand-1","Content"],
      ["/calendar?brand=brand-1","Calendar"],
    ];
    for (const [path,heading] of screens) {
      await page.goto(path);
      await expect(page.getByRole("heading",{name:heading,exact:true})).toBeVisible();
      const bounds=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth}));
      expect(bounds.page,path).toBeLessThanOrEqual(bounds.viewport+1);
    }
  });
});
