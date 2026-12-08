import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const fixtures = "http://127.0.0.1:4189/__e2e";
const pagePath = "/content/campaign-ai/asset-ai?brand=brand-1";

test.beforeEach(async ({ request, context }) => {
  expect((await request.post(`${fixtures}/reset`)).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

test("Reload Carousel Studio retries the failed read without changing approved slides", async ({ page, request }) => {
  expect((await request.post(`${fixtures}/carousel-template`, { data: { reviewState: "approved-slides" } })).ok()).toBe(true);
  let unavailable = true;
  let recoveredReads = 0;
  let writes = 0;
  await page.route(/\/api\/content\/carousel(?:\?|$)/, async route => {
    if (route.request().method() !== "GET") { writes++; return route.continue(); }
    if (unavailable) return route.fulfill({ status: 503, json: { error: "Fixture outage" } });
    recoveredReads++;
    return route.continue();
  });
  await page.goto(pagePath);
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await expect(studio.getByRole("alert")).toContainText("existing slides have not been changed");
  unavailable = false;
  await studio.getByRole("button", { name: "Reload Carousel Studio" }).press("Enter");
  await expect(studio.getByText("approved · 2 slides · 0 blocking errors")).toBeVisible();
  await expect(studio.getByRole("img", { name: "Rendered slide 1" })).toBeVisible();
  await expect(studio.getByRole("button", { name: "Reload Carousel Studio" })).toHaveCount(0);
  expect(recoveredReads).toBe(1);
  expect(writes).toBe(0);
  expect((await (await request.get(`${fixtures}/carousel-template`)).json()).commands).toBe(0);
});

test("Cancelling the Brand photo picker does not change the slide", async ({ page, request }) => {
  expect((await request.post(`${fixtures}/carousel-template`, { data: { photo: true } })).ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(pagePath);
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await studio.getByRole("radio", { name: "Editorial Cards" }).check();
  await studio.getByRole("button", { name: "Start carousel slides", exact: true }).click();
  await studio.getByRole("button", { name: "Choose photo for slide 1" }).click();
  const select = studio.getByLabel("Choose from Brand media");
  await expect(select).toHaveValue("");
  await expect(studio.getByRole("button", { name: "Use photo for slide 1" })).toBeDisabled();
  await select.selectOption({ label: "workflows.png" });
  await expect(studio.getByRole("button", { name: "Use photo for slide 1" })).toBeEnabled();
  await studio.getByRole("button", { name: "Cancel photo selection" }).press("Enter");
  await expect(select).toHaveCount(0);
  await page.reload();
  await expect(studio.getByRole("button", { name: "Choose photo for slide 1" })).toBeVisible();
  await expect(studio.getByText("Photo attached", { exact: true })).toHaveCount(0);
  expect((await (await request.get(`${fixtures}/carousel-template`)).json()).commands).toBe(0);
});

test("Rendered slide previews load and remain visible after reopening Studio", async ({ page, request }) => {
  expect((await request.post(`${fixtures}/carousel-template`, { data: { reviewState: "approved-slides" } })).ok()).toBe(true);
  await page.goto(pagePath);
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  for (const reopen of [false, true]) {
    if (reopen) await page.reload();
    for (const position of [1, 2]) {
      const slide = studio.getByRole("img", { name: `Rendered slide ${position}` });
      await expect(slide).toBeVisible();
      await expect.poll(() => slide.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    }
  }
  expect((await (await request.get(`${fixtures}/carousel-template`)).json()).commands).toBe(0);
});

test("An unavailable Brand photo list can be cancelled and reopened", async ({ page, request }) => {
  expect((await request.post(`${fixtures}/carousel-template`, { data: { photo: true } })).ok()).toBe(true);
  await page.goto(pagePath);
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await studio.getByRole("radio", { name: "Editorial Cards" }).check();
  await studio.getByRole("button", { name: "Start carousel slides", exact: true }).click();
  let blockMedia = true;
  await page.route(/\/api\/content\/media\?/, route =>
    blockMedia ? route.fulfill({ status: 503, json: { error: "Fixture outage" } }) : route.continue());
  const choose = studio.getByRole("button", { name: "Choose photo for slide 1" });
  await choose.press("Enter");
  await expect(studio.getByLabel("Choose from Brand media")).toHaveCount(0);
  await expect(studio.getByText("Could not load Brand photos.", { exact: false })).toBeVisible();
  await studio.getByRole("button", { name: "Cancel photo selection" }).press("Enter");
  blockMedia = false;
  await choose.press("Enter");
  await expect(studio.getByLabel("Choose from Brand media").getByRole("option", { name: "workflows.png" })).toHaveCount(1);
  await expect(studio.getByRole("button", { name: "Use photo for slide 1" })).toBeDisabled();
  expect((await (await request.get(`${fixtures}/carousel-template`)).json()).commands).toBe(0);
});

test("Saving one carousel slide preserves the other unsaved edit and reloads both saved edits", async ({ page, request }) => {
  expect((await request.post(`${fixtures}/carousel-template`)).ok()).toBe(true);
  await page.goto(pagePath);
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await studio.getByRole("button", { name: "Start carousel slides", exact: true }).click();
  const headline = studio.getByLabel("Slide 1 headline");
  const body = studio.getByLabel("Slide 2 body");
  const saveFirst = studio.getByRole("button", { name: "Save slide 1", exact: true });
  const saveSecond = studio.getByRole("button", { name: "Save slide 2", exact: true });
  await expect(saveFirst).toBeDisabled();
  await expect(saveSecond).toBeDisabled();
  await headline.fill("Use one side light");
  await body.fill("Compare one brighter and one shaded frame.");
  await saveFirst.press("Enter");
  await expect(saveFirst).toBeDisabled();
  await expect(body).toHaveValue("Compare one brighter and one shaded frame.");
  await expect(saveSecond).toBeEnabled();
  await saveSecond.press("Enter");
  await expect(saveSecond).toBeDisabled();
  await page.reload();
  await expect(headline).toHaveValue("Use one side light");
  await expect(body).toHaveValue("Compare one brighter and one shaded frame.");
  expect((await (await request.get(`${fixtures}/carousel-template`)).json()).commands).toBe(0);
});
