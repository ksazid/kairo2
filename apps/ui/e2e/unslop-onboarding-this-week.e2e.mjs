import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, request }) => {
  expect((await request.post("http://127.0.0.1:4189/__e2e/reset")).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

for (const width of [390, 320]) {
  test(`stage 1 offers optional Instagram connect, no overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/brands/new?connect=instagram");
    await expect(page.getByRole("heading", { name: "Add your brand" })).toBeVisible();
    const box = page.getByRole("checkbox", { name: /Connect Instagram after adding this link \(optional\)/ });
    await expect(box).toBeVisible();
    await expect(box).toBeChecked();
    await expect(page.getByText(/last 12 authorised posts/).first()).toBeVisible();
    await expect(page.getByText(/Leave this unticked to use the website only/)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("This week: one h1, visible labels, disabled reasons, no duplicate setup card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?brand=brand-1");
  await expect(page.getByRole("heading", { level: 1, name: "This week" })).toBeVisible();
  await expect(page.getByText("New here? Set up in 4 short steps")).toHaveCount(0);
  await expect(page.getByText("Public link", { exact: true })).toBeVisible();
  await expect(page.getByText("Your idea", { exact: true })).toBeVisible();
  await expect(page.getByText(/Paste a link to enable/)).toBeVisible();
  await expect(page.getByText(/Add your idea to enable/)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // Create controls share one height (one CSS system).
  const heights = await page.evaluate(() =>
    [...document.querySelectorAll(".format-tabs a, .format-tabs button")].map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});
