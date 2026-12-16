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
  await expect(page.getByRole("heading", { name: "Campaigns", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  const list = page.getByRole("region", { name: "Campaigns", exact: true });
  await expect(list.getByText("1 of 1 assets ready · 3 planned", { exact: true })).toBeVisible();
  await expect(list.getByText("Partially published", { exact: true })).toBeVisible();
  await expect(list.getByText("No scheduled dates", { exact: true })).toBeVisible();
  await expect(list.getByText("LinkedIn", { exact: true })).toHaveCount(0);
  await list.getByRole("link", { name: "Open campaign", exact: true }).click();
  await expect(page).toHaveURL(/\/campaigns\/campaign-ai\?brand=brand-1$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "AI Workflow Education", exact: true }))
    .toBeVisible({ timeout: 20_000 });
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
  await expect(page.getByRole("heading", { name: "AI Workflow Education", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  // Save is disabled until hydration (clientReady gate), so an enabled
  // button proves the click handler is attached.
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Campaign saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.route("**/api/campaigns/bookmark", route => route.fulfill({ status: 503, json: { error: "Save temporarily unavailable" } }), { times: 1 });
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Save temporarily unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Campaign removed from saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveAttribute("aria-pressed", "false");
});

test("Add asset stays in its campaign and an ambiguous save can be retried without duplication", async ({ request, page }) => {
  expect((await request.post(brand + "/simple-creations", { data: { goal: "Fixture campaign add draft" } })).ok()).toBe(true);
  await page.goto("/campaigns/campaign-ai?brand=brand-1");
  await expect(page.getByRole("heading", { name: "AI Workflow Education", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  const add = page.getByRole("button", { name: "Add asset", exact: true });
  // Add asset is disabled until hydration (clientReady gate), so an
  // enabled button proves the click handler is attached.
  await expect(add).toBeEnabled();
  await add.click();
  const form = page.getByRole("form", { name: "Add private draft to this campaign" });
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(add).toBeFocused();
  await expect(add).toBeEnabled();
  await add.click();
  await expect(form).toBeVisible();
  await expect(page).toHaveURL(/\/campaigns\/campaign-ai\?brand=brand-1$/);
  await form.getByLabel("Draft title").fill("Private carousel QA");
  await form.getByLabel("Instagram format").selectOption("carousel");
  await form.getByLabel("Audience").fill("Test readers");
  await form.getByLabel("Call to action").fill("Save the checklist");
  await form.getByLabel("Draft caption").fill("A private test caption.");
  let firstId;
  await page.route("**/api/campaigns/private-drafts", async route => {
    firstId = route.request().postDataJSON().requestId;
    const saved = await route.fetch();
    expect(saved.status()).toBe(201);
    await route.fulfill({ status: 502, json: { error: "Save could not be confirmed. Retry the same draft." } });
  }, { times: 1 });
  const save = form.getByRole("button", { name: "Save private draft", exact: true });
  await save.click();
  await expect(form.getByRole("alert")).toContainText("Retry the same draft");
  await expect(form.getByLabel("Draft caption")).toHaveValue("A private test caption.");
  const retry = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/campaigns/private-drafts"));
  await save.click();
  expect((await retry).postDataJSON()).toMatchObject({ requestId: firstId, brandId: "brand-1", campaignId: "campaign-ai", format: "carousel" });
  await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-draft-1\?brand=brand-1$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Private carousel QA", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await page.goto("/campaigns/campaign-ai?brand=brand-1");
  await expect(page.getByRole("heading", { name: "AI Workflow Education", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Private carousel QA", { exact: true })).toHaveCount(1);
  const detail = await (await request.get(campaign)).json();
  expect(detail.assets.filter(entry => entry.asset.topic === "Private carousel QA")).toHaveLength(1);
  expect(await (await request.get(brand + "/calendar")).json()).toEqual([]);
});
