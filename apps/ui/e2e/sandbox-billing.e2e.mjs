import { test, expect } from "@playwright/test";
const api = "http://127.0.0.1:4189";
const settings = "/settings?tab=workspace&brand=brand-1";
test.beforeEach(async ({ context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name:"kairo_access_token",value:"e2e-token",url:"http://127.0.0.1:4173" }]);
});

test("production-default billing stays off with no checkout action",async({page})=>{
  await page.goto(settings);
  await expect(page.getByText("Test billing is not enabled for this workspace. Kairo is not collecting payments.",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Start test checkout"})).toHaveCount(0);
});

test("test checkout stays pending until provider coverage is reflected on reload",async({page,request})=>{
  await request.post(`${api}/__e2e/sandbox-billing`,{data:{state:"none"}});
  await page.goto(settings);
  await expect(page.getByText("Test mode only. No real charges or paid Kairo access.",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Start test checkout",exact:true}).click();
  await expect(page.getByRole("alert").getByText("Waiting for the payment provider to confirm this test checkout.")).toBeVisible();
  await page.getByRole("button",{name:"Refresh billing status",exact:true}).click();
  await expect(page.getByText("Awaiting provider confirmation",{exact:true})).toBeVisible();
  await expect(page.getByText("No active test entitlement.",{exact:true})).toBeVisible();
  await request.post(`${api}/__e2e/sandbox-billing`,{data:{state:"active"}});
  await page.reload();
  await expect(page.getByRole("button",{name:"Manage test subscription",exact:true})).toBeVisible();
  await expect(page.getByText(/Test entitlement active/)).toBeVisible();
  await page.route("https://billing.stripe.com/**",route=>route.fulfill({status:200,contentType:"text/html",body:"<h1>Test billing portal</h1>"}));
  await page.getByRole("button",{name:"Manage test subscription",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Test billing portal"})).toBeVisible();
  await page.goto(settings);
  await request.post(`${api}/__e2e/sandbox-billing`,{data:{state:"canceled"}});
  await page.reload();
  await expect(page.getByText("Canceled",{exact:true})).toBeVisible();
  await expect(page.getByText("No active test entitlement.",{exact:true})).toBeVisible();
});
