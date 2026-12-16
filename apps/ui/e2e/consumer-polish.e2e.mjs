import { expect, test } from "@playwright/test";

async function signIn(context) {
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
}

test("Content paginates, persists filters in the URL and survives back/forward", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/content-many");
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/content?brand=brand-1");

  await expect(page.getByText(/Showing 1–12 of \d+ content items/)).toBeVisible();
  await expect(page.locator(".content-grid-card, .content-table-row")).toHaveCount(12);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText(/Showing 13–24 of \d+ content items/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");

  // Filter change resets to page 1 and is shareable.
  await page.getByRole("group", { name: "Content format" }).getByRole("button", { name: /Reel/ }).click();
  await expect(page).toHaveURL(/format=reel/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(page.getByText(/Showing 1–\d+ of \d+ content items/)).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText(/Showing 13–24 of \d+ content items/)).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/format=reel/);

  // A shared link opens already filtered.
  await page.goto("/content?brand=brand-1&bucket=needs-you&format=image&q=Safety");
  await expect(page.getByLabel("Search Content")).toHaveValue("Safety");
  await expect(page.getByRole("group", { name: "Content status" }).getByRole("button", { name: /Needs you/ }))
    .toHaveAttribute("aria-pressed", "true");
});

test("Campaigns and Ideas persist filters in the URL", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/content-items");
  await signIn(context);

  await page.goto("/campaigns?brand=brand-1&status=draft&q=DukeMan");
  await expect(page.getByLabel("Search campaigns")).toHaveValue("DukeMan");
  await page.getByLabel("Campaign date filter").selectOption("upcoming");
  await expect(page).toHaveURL(/date=upcoming/);
  await expect(page).toHaveURL(/status=draft/);

  await page.goto("/discover?brand=brand-1&filter=saved&format=reel");
  await expect(page.getByRole("button", { name: /Saved/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Search ideas").fill("rider");
  await expect(page).toHaveURL(/q=rider/);
  await expect(page).toHaveURL(/filter=saved/);
});

test("first-post guide is skippable and resumable with ?setup=1", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await signIn(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?brand=brand-1&setup=1");

  const guide = page.getByRole("region", { name: /Your first post/ });
  await expect(guide).toBeVisible();
  await expect(guide.getByRole("progressbar")).toBeVisible();
  await expect(guide.getByText(/Nothing is published without your approval/)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await guide.getByRole("button", { name: "Skip for now" }).click();
  await expect(guide).toHaveCount(0);
  await page.goto("/?brand=brand-1");
  await expect(page.getByRole("region", { name: /Your first post/ })).toHaveCount(0);
  await page.goto("/?brand=brand-1&setup=1");
  await expect(page.getByRole("region", { name: /Your first post/ })).toBeVisible();
});

test("alt text can be authored on a draft and the time-zone picker persists", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/content-items");
  await signIn(context);
  await page.goto("/content/campaign-ai/asset-ai?brand=brand-1");

  const alt = page.getByLabel("Alt text", { exact: true });
  await expect(alt).toBeVisible();
  await expect(alt).toBeEnabled();
  await alt.fill("A rider in a helmet checking the road ahead.");
  // "Unsaved changes" now appears in the approval bar, the Draft tools
  // status and the Before-approval list, so a bare substring locator is a
  // strict-mode violation. Assert the exact bar label and the exact
  // Draft-tools status instead (stronger, not weaker).
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  await expect(page.getByRole("status").filter({
    hasText: "Unsaved changes — kept on this device. Save version to keep them.",
  })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save version", exact: true })).toBeEnabled();

  await page.goto("/settings?tab=channels&brand=brand-1");
  await expect(page.getByRole("heading", { name: "Connected channels", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  const zone = page.getByLabel("Publishing time zone");
  await expect(zone).toBeVisible();
  await expect(zone).toBeEnabled();
  await zone.selectOption("Europe/Malta");
  await expect(zone).toHaveValue("Europe/Malta");
  await page.reload();
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  await expect(page.getByLabel("Publishing time zone")).toHaveValue("Europe/Malta");
  // Dead disabled surfaces stay hidden; safeguards remain as plain statements.
  await expect(page.getByText("Use best-time recommendations")).toHaveCount(0);
  await expect(page.getByText("Chosen per post")).toHaveCount(0);
  await expect(page.getByText(/Always required — nothing publishes without your approval/)).toBeVisible();
});
