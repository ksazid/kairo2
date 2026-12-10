import { test, expect } from "@playwright/test";

const fixtures = "http://127.0.0.1:4189/__e2e";
const base = "http://127.0.0.1:4173";

test.beforeEach(async ({ context, request }) => {
  expect((await request.post(`${fixtures}/reset`)).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: base }]);
});

test("Home does not send users in a circle when only one recommendation is available", async ({ page, request }) => {
  expect((await request.post(`${fixtures}/home-one-opportunity`)).ok()).toBe(true);
  await page.goto("/?brand=brand-1&format=carousel");
  const featured = page.locator(".recommendation");
  await expect(featured.getByRole("heading", { name: "AI workflows your team can use this week" })).toBeVisible();
  await expect(featured.getByRole("link", { name: "See another", exact: true })).toHaveCount(0);
  if (process.env.KAIRO_AUDIT_PREVIEWS) {
    await featured.screenshot({ path: `${process.env.KAIRO_AUDIT_PREVIEWS}/home-one-recommendation.png` });
  }
  await featured.getByRole("link", { name: "View evidence" }).click();
  await expect(page).toHaveURL(`${base}/discover/opp-ai?brand=brand-1`);
  await expect(page.getByRole("heading", { level: 1, name: "AI workflows your team can use this week" })).toBeVisible();
});

test("See another changes the idea and preserves the chosen brand and format", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?brand=brand-1&format=carousel");
  const featured = page.locator(".recommendation");
  await expect(featured.getByRole("heading", { name: "AI workflows your team can use this week" })).toBeVisible();
  if (process.env.KAIRO_AUDIT_PREVIEWS) {
    await featured.screenshot({ path: `${process.env.KAIRO_AUDIT_PREVIEWS}/home-multiple-recommendations.png` });
  }
  await featured.getByRole("link", { name: "See another", exact: true }).press("Enter");
  await expect(featured.getByRole("heading", { name: "How to build trust before customers compare providers" })).toBeVisible();
  await expect(page).toHaveURL(`${base}/?format=carousel&idea=opp-trust&brand=brand-1`);
  await expect(featured.getByRole("link", { name: "View evidence" })).toHaveAttribute("href", "/discover/opp-trust?brand=brand-1");
});

test("View evidence is clickable at 1366px with multiple recommendations", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/?brand=brand-1&format=carousel");
  const featured = page.locator(".recommendation");
  await expect(featured.getByRole("link", { name: "See another", exact: true })).toBeVisible();
  await featured.getByRole("link", { name: "View evidence" }).click();
  await expect(page).toHaveURL(`${base}/discover/opp-ai?brand=brand-1`);
});
