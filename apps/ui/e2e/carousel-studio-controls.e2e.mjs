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
