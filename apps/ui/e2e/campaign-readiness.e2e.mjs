import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";
const brand = stub + "/api/v1/brands/brand-1";
const campaign = brand + "/campaigns/campaign-ai";
const asset = campaign + "/assets/asset-ai";

test.beforeEach(async ({ request, context }) => {
  await request.post(stub + "/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

test("Campaign list and detail separate actual readiness and publication from a declared plan", async ({ request, page }) => {
  expect((await request.post(brand + "/simple-creations", { data: { goal: "Fixture campaign", plannedAssetCount: 3 } })).ok()).toBe(true);
  expect((await request.post(asset + "/review", { data: { expectedVersion: 1 } })).ok()).toBe(true);
  expect((await request.post(asset + "/approve", { data: { expectedVersion: 1 } })).ok()).toBe(true);
  expect((await request.post(asset + "/schedule", { data: { channelAccountId: "channel-ig", contentType: "carousel", expectedVersion: 1 } })).ok()).toBe(true);
  await page.goto("/campaigns?brand=brand-1");
  const list = page.getByRole("region", { name: "Campaigns", exact: true });
  await expect(list.getByText("1 of 1 assets ready · 3 planned", { exact: true })).toBeVisible();
  await expect(list.getByText("Partially published", { exact: true })).toBeVisible();
  await expect(list.getByText("No scheduled dates", { exact: true })).toBeVisible();
  await expect(list.getByText("LinkedIn", { exact: true })).toHaveCount(0);
  await list.getByRole("link", { name: "Open campaign", exact: true }).click();
  await expect(page.getByRole("heading", { name: "AI Workflow Education" })).toBeVisible();
  await expect(page.getByText("Partially published", { exact: true })).toBeVisible();
  await expect(page.getByText("1 of 1 assets ready", { exact: true })).toBeVisible();
  await expect(page.getByText("1 of 1 current assets published.", { exact: true })).toBeVisible();
  await expect(page.getByText("2 planned assets not yet created.", { exact: true })).toBeVisible();
  await expect(page.getByText("No scheduled assets.", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Campaign channel" }).getByRole("button", { name: "LinkedIn" })).toHaveCount(0);
});

test("Campaign Save and Unsave persist and a failed write preserves the last saved state", async ({ request, page }) => {
  expect((await request.post(brand + "/simple-creations", { data: { goal: "Fixture campaign bookmark" } })).ok()).toBe(true);
  await page.goto("/campaigns/campaign-ai?brand=brand-1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Campaign saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.route("**/api/campaigns/bookmark", route => route.fulfill({ status: 503, json: { error: "Save temporarily unavailable" } }), { times: 1 });
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Save temporarily unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Campaign removed from saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveAttribute("aria-pressed", "false");
});
