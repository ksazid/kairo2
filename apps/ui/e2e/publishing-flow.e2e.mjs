import { test, expect } from "@playwright/test";

const appUrl = "http://127.0.0.1:4173";
const stubUrl = "http://127.0.0.1:4189";

test.beforeEach(async ({ context, request }) => {
  await request.post(`${stubUrl}/__e2e/reset`);
  await context.addCookies([{
    name: "kairo_access_token",
    value: "e2e-token",
    url: appUrl
  }]);
});

async function approveOpportunity(page) {
  await page.goto("/discover?brand=brand-1");

  await page.getByRole("button", { name: "Refresh discovery" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Hunter found 2 new opportunities." })).toBeVisible();

  const opportunity = page.getByRole("row").filter({ hasText: "AI workflows your team can use this week" });
  await expect(opportunity).toBeVisible();
  await opportunity.getByRole("link", { name: "Preview" }).click();

  await expect(page).toHaveURL(/\/discover\/opp-ai\?brand=brand-1/);
  await expect(page.getByRole("heading", { name: "AI workflows your team can use this week", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create with Kairo" }).click();

  await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-ai\?brand=brand-1/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "AI workflows your team can use this week", exact: true })).toBeVisible();
  await expect(page.getByLabel("Content caption")).toHaveValue("Five practical AI workflows your operations team can use this week.");

  const readiness = page.getByRole("button", { name: "Check readiness" });
  await expect(readiness).toBeEnabled();
  await readiness.click();
  await expect(page.getByText("Readiness review passed.")).toBeVisible();
  await expect(page.getByText("Ready to approve")).toBeVisible();

  const approve = page.getByRole("button", { name: "Approve & Lock" });
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeVisible();

}

test("Hunter opportunity can become reviewed, approved, and scheduled content", async ({ page }) => {
  await approveOpportunity(page);
  const schedule = page.getByRole("button", { name: "Schedule" });
  await expect(schedule).toBeEnabled({ timeout: 8_000 });
  await schedule.click();

  await expect(page.getByRole("button", { name: "Scheduled" })).toBeVisible();
  await expect(page.getByText("Kairo has accepted the publishing request. It is not live yet.")).toBeVisible();
});

test("Publish now needs no future time and shows the provider result", async ({ page }) => {
  await approveOpportunity(page);
  const controls = page.getByRole("region", { name: "Approval actions" });
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toMatch(/Publish this approved version.*now\?/);
    await dialog.accept();
  });
  const resultPromise = page.waitForResponse((response) =>
    response.url().endsWith("/api/content/action") && response.request().method() === "POST");
  await controls.getByRole("button", { name: "Publish now" }).click();
  const response = await resultPromise;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ action: "publish-now" });
  expect(response.request().postDataJSON()).not.toHaveProperty("scheduledFor");
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveAttribute("href", "https://www.instagram.com/p/E2EPublishReceipt/");
  await expect(controls.getByRole("button", { name: "Publish now" })).toHaveCount(0);
  await expect(controls.getByRole("button", { name: "Schedule" })).toBeDisabled();
});

test("Content Preview schedules in the same explicitly selected zone as Calendar", async ({ page }) => {
  await page.goto("/calendar?brand=brand-1");
  const zone = page.getByLabel("Publishing time zone");
  await expect(zone).toBeEnabled();
  await zone.selectOption("Europe/Malta");
  await approveOpportunity(page);
  const control = page.getByLabel("Publishing time", { exact: true });
  await expect(control).toBeEnabled();
  await expect(page.getByText("Publishing time (Europe/Malta)", { exact: true })).toBeVisible();
  await control.fill("2099-12-10T00:20");
  const posted = page.waitForResponse(response => response.url().endsWith("/api/content/action") &&
    response.request().postDataJSON()?.action === "schedule");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  const response = await posted;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ scheduledFor: "2099-12-09T23:20:00.000Z" });
  await expect(page.getByText("2099-12-10 00:20 (Europe/Malta)", { exact: true })).toBeVisible();
});
