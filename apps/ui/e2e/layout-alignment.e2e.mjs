import { expect, test } from "@playwright/test";

const routes = [
  "/?brand=brand-1",
  "/content?brand=brand-1",
  "/campaigns?brand=brand-1",
  "/calendar?brand=brand-1",
  "/discover?brand=brand-1",
  "/brand?brand=brand-1",
  "/brand-kit?brand=brand-1",
  "/insights?brand=brand-1",
  "/settings?tab=channels&brand=brand-1",
];

for (const width of [1366, 834, 390, 320]) {
  for (const route of routes) {
    test(`no page-level horizontal overflow on ${route} at ${width}px`, async ({ page, context, request }) => {
      await request.post("http://127.0.0.1:4189/__e2e/reset");
      await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${route} at ${width}px`).toBeLessThanOrEqual(0);
    });
  }
}

test("mobile bottom nav labels are fully visible and More reaches secondary destinations", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/content?brand=brand-1");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  for (const label of ["Home", "Ideas", "Content", "Calendar", "Insights"]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  const clipped = await nav.evaluate((el) =>
    [...el.querySelectorAll(":scope > a, :scope > details > summary")]
      .filter((item) => getComputedStyle(item).display !== "none")
      .filter((item) => item.scrollWidth > item.clientWidth + 1)
      .map((item) => item.textContent?.trim()));
  expect(clipped).toEqual([]);
  await nav.getByLabel("More destinations").click();
  await expect(nav.getByRole("link", { name: "Brand voice & facts", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
});
