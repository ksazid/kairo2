import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const api = "http://127.0.0.1:4189";
const name = "Account menu for Kairo E2E";

test.beforeEach(async ({ request, context }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

test("Account menu shows the session identity and dismisses on Escape", async ({ page }) => {
  await page.goto("/?brand=brand-1", { waitUntil: "domcontentloaded" });
  const trigger = page.getByRole("button", { name, exact: true });
  const menu = page.getByRole("menu", { name: "User menu" });
  await expect(trigger).toContainText("Kairo E2E");
  await expect(trigger).toBeEnabled();
  await trigger.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

const shortcuts = [
  { title: "Account & Profile", control: /^Account & Profile/, path: /\/settings\?tab=account&brand=brand-1/, heading: "Personal information" },
  { title: "Workspace", control: /^Manage Brands \/ Workspace/, path: /\/settings\?tab=workspace&brand=brand-1/, heading: "Workspace details" },
  { title: "Settings", control: /^Settings/, path: /\/settings\?brand=brand-1/, heading: "Personal information" },
  { title: "Add Brand", control: /^Add Brand/, path: /\/brands\/new/, heading: "Add your brand" },
];
for (const { title, control, path, heading } of shortcuts) {
  test(`Account menu ${title} opens the intended screen`, async ({ page }) => {
    await page.goto("/?brand=brand-1", { waitUntil: "domcontentloaded" });
    const trigger = page.getByRole("button", { name, exact: true });
    const menu = page.getByRole("menu", { name: "User menu" });
    await trigger.click();
    await menu.getByRole("menuitem", { name: control }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await expect(menu).toHaveCount(0);
  });
}

test("Log out invalidates the signed-in fixture and prompts sign-in on protected routes", async ({ page, context }) => {
  await page.goto("/?brand=brand-1");
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("menuitem", { name: "Log out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Can’t sign in right now" })).toBeVisible();
  expect((await context.cookies(app)).some(cookie => cookie.name === "kairo_access_token")).toBe(false);
  await page.goto("/content?brand=brand-1");
  await expect(page.getByRole("link", { name: "Try signing in again" })).toHaveAttribute("href", "/auth/login?returnTo=%2Fcontent%3Fbrand%3Dbrand-1");
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
});
