import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const site = "http://127.0.0.1:4173";
const idea = "AI workflows your team can use this week";
const other = "How to build trust before customers compare providers";

test.beforeEach(async ({ request, context }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: site }]);
});

test("Discover Save and Dismiss update the list and survive reload", async ({ page }) => {
  await page.goto("/discover?brand=brand-1");
  await page.getByRole("button", { name: `Save ${idea}`, exact: true }).click();
  await expect(page.getByRole("button", { name: `${idea} saved`, exact: true })).toBeDisabled();
  await page.reload();
  await page.getByRole("button", { name: /^Saved(?: \d+)?$/ }).click();
  await expect(page.getByRole("button", { name: `${idea} saved`, exact: true })).toBeDisabled();
  await page.getByRole("button", { name: `Dismiss ${idea}`, exact: true }).click();
  await expect(page.getByText(idea, { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(idea, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: `${other} saved`, exact: true })).toBeDisabled();
});

test("Discover Preview and Save idea retain the correct opportunity", async ({ page }) => {
  await page.goto("/discover?brand=brand-1");
  const row = page.getByRole("row").filter({ hasText: idea });
  await row.getByRole("link", { name: "Preview", exact: true }).click();
  await expect(page).toHaveURL(/\/discover\/opp-ai\?brand=brand-1/);
  await expect(page.getByRole("heading", { name: idea, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save idea", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeDisabled();
});
