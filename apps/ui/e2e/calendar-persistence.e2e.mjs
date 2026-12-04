import { expect, test } from "@playwright/test";
const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189/api/v1/brands/brand-1";
const publishAsset = stub + "/campaigns/campaign-ai/assets/asset-ai";
const topic = "AI workflows your team can use this week";
const firstDate = "2099-12-10";
const secondDate = "2099-12-11";

test.beforeEach(async ({ request, context }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name:"kairo_access_token", value:"e2e-token", url:app }]);
  await request.post(stub + "/simple-creations", { data:{goal:"Calendar persistence fixture"} });
});

test("Calendar blocks unapproved drafts and makes no schedule", async ({ page, request }) => {
  await page.goto("/calendar?brand=brand-1");
  await page.getByRole("button", { name: new RegExp(topic) }).click();
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("button",{name:"Save schedule"})).toBeDisabled();
  await expect(dialog.getByText("Review and approve this exact version in Content first.")).toHaveCount(1);
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar persists schedule, move, cancellation and requeue without a second command", async ({ page,request }) => {
  await request.post(publishAsset + "/review", { data:{} });
  await request.post(publishAsset + "/approve", { data:{} });
  await page.goto("/calendar?brand=brand-1");
  await page.getByRole("button",{name:"List",exact:true}).click();
  const slot = page.getByRole("dialog");
  await page.getByRole("button", { name: new RegExp(topic) }).click();
  await slot.getByLabel("Date",{exact:true}).fill(firstDate);
  await slot.getByLabel("Time",{exact:true}).fill("12:30");
  await slot.getByRole("button",{name:"Save schedule"}).click();
  await expect(page.getByText("Schedule saved.",{exact:true})).toHaveCount(1);
  const read = async()=> (await request.get(stub+"/calendar")).json();
  expect(await read()).toMatchObject([{id:"command-ai",scheduledFor:firstDate+"T12:30:00.000Z",status:"scheduled"}]);

  await page.reload();
  await page.getByTestId("calendar-list-view").getByRole("button",{name:"Open",exact:true}).click();
  await expect(slot.getByLabel("Date",{exact:true})).toHaveValue(firstDate);
  await slot.getByLabel("Date",{exact:true}).fill(secondDate);
  await slot.getByRole("button",{name:"Save schedule"}).click();
  await expect(page.getByText("Schedule moved.",{exact:true})).toHaveCount(1);
  expect(await read()).toMatchObject([{id:"command-ai",scheduledFor:secondDate+"T12:30:00.000Z",status:"scheduled"}]);

  await page.reload();
  await page.getByTestId("calendar-list-view").getByRole("button",{name:"Open",exact:true}).click();
  await expect(slot.getByLabel("Date",{exact:true})).toHaveValue(secondDate);
  await slot.getByRole("button",{name:"Unschedule",exact:true}).click();
  await expect(page.getByText("Schedule cancelled.",{exact:true})).toHaveCount(1);
  expect(await read()).toMatchObject([{id:"command-ai",status:"cancelled"}]);

  await page.reload();
  await page.getByRole("button",{name:new RegExp(topic)}).click();
  await slot.getByLabel("Date",{exact:true}).fill(firstDate);
  await slot.getByRole("button",{name:"Save schedule"}).click();
  await expect(page.getByText("Schedule moved.",{exact:true})).toHaveCount(1);
  expect(await read()).toMatchObject([{id:"command-ai",scheduledFor:firstDate+"T10:00:00.000Z",status:"scheduled"}]);
});
