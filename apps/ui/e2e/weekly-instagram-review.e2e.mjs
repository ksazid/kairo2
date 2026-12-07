import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const week = "/content/weekly?brand=brand-1&week=2026-12-14";
const fixtureApi = "http://127.0.0.1:4189";
const proofDir = process.env.KAIRO_WEEKLY_VISUAL_EVIDENCE;

async function fixture(page, context, request, useBrief = false) {
  await request.post(`${fixtureApi}/__e2e/reset`);
  await request.post(`${fixtureApi}/__e2e/weekly${useBrief ? "?brief=1" : ""}`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.route("**/e2e-weekly/slide-*.jpeg", async route => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    if (proofDir) return route.fulfill({ contentType: "image/jpeg", body: await readFile(join(proofDir, name)) });
    return route.fulfill({ contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="216" height="270"><rect fill="#17191e" width="216" height="270"/><text x="20" y="52" fill="#ff7a21" font-size="16">DUKEMAN</text><text x="20" y="132" fill="#f5f1e8" font-size="22">Plan one stop</text></svg>',
    });
  });
}

test("weekly overview keeps caption, sources, slides, status and account visible after reload", async ({ page, context, request }, testInfo) => {
  await fixture(page, context, request);
  await page.setViewportSize({ width: 1365, height: 980 });
  await page.goto(week);
  await expect(page.getByRole("heading", { name: "Review your week" })).toBeVisible();
  await expect(page.getByText("1 of 2 ready to review")).toBeVisible();
  await expect(page.getByText("DukeMan · Instagram")).toBeVisible();
  await expect(page.getByText("Pick a place to stop before the ride.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: /Fixture rider guide/ })).toHaveAttribute("href", "https://example.com/ride");
  await expect(page.getByRole("img", { name: "Plan one stop" })).toBeVisible();
  await expect.poll(() => page.getByRole("img", { name: "Plan one stop" }).evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByText(/Proposed: Tue, 15 Dec.*Not scheduled/)).toBeVisible();
  await expect(page.getByRole("button", { name: /publish|schedule|approve/i })).toHaveCount(0);
  if (proofDir) await page.screenshot({ path: join(proofDir, "Kairo-weekly-desktop.png"), fullPage: true, animations: "disabled", style: "nextjs-portal { visibility: hidden; }" });
  await page.reload();
  await expect(page.getByText("1 of 2 ready to review")).toBeVisible();
  const status = await request.get(`${fixtureApi}/__e2e/publish-state`);
  expect((await status.json()).commands).toEqual([]);
});

test("phone-width keyboard retry only changes the failed card", async ({ page, context, request }) => {
  await fixture(page, context, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(week);
  await expect(page.getByText("1 of 2 ready to review")).toBeVisible();
  const first = page.getByRole("list", { name: "Weekly drafts" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Plan one stop before your next ride" }) });
  await expect(first.getByText("Ready to review", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect.poll(() => page.getByRole("img", { name: "Plan one stop" }).evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  if (proofDir) await page.screenshot({ path: join(proofDir, "Kairo-weekly-phone.png"), fullPage: true, animations: "disabled", style: "nextjs-portal { visibility: hidden; }" });
  const retry = page.getByRole("button", { name: "Retry this item" });
  await retry.focus();
  await expect(retry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Preparing copy")).toBeVisible();
  await expect(first.getByText("Ready to review", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry this item" })).toHaveCount(0);
});


test("one brief opens the weekly queue without separate research or render clicks", async ({ page, context, request }) => {
  await fixture(page, context, request, true);
  await page.setViewportSize({ width: 1365, height: 980 });
  await page.goto("/content?brand=brand-1");
  const link = page.getByRole("link", { name: "Weekly Instagram content" });
  await expect(link).toBeVisible();
  if (proofDir) {
    await page.screenshot({ path: join(proofDir, "Kairo-weekly-entry.png"), fullPage: false, animations: "disabled", style: "nextjs-portal { visibility: hidden; }" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(proofDir, "Kairo-weekly-entry-phone.png"), fullPage: false, animations: "disabled", style: "nextjs-portal { visibility: hidden; }" });
    await page.setViewportSize({ width: 1365, height: 980 });
  }
  // The actual Content entry must be reachable at phone width, not just its direct URL.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(link).toBeVisible();
  await link.click();
  await page.setViewportSize({ width: 1365, height: 980 });
  await expect(page.getByRole("heading", { name: "Prepare your Instagram week" })).toBeVisible();
  const start = page.getByRole("button", { name: "Prepare next week’s Instagram content" });
  await expect(start).toBeVisible();
  await expect(page.getByLabel("Instagram account")).toHaveValue("weekly-ig");
  await page.getByLabel("Time zone").fill("Europe/Malta");
  if (proofDir) {
    await page.screenshot({ path: join(proofDir, "Kairo-weekly-brief.png"), fullPage: true, animations: "disabled", style: "nextjs-portal { visibility: hidden; }" });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(start).toBeVisible();
    await page.screenshot({ path: join(proofDir, "Kairo-weekly-brief-phone.png"), fullPage: true, animations: "disabled", style: "nextjs-portal { visibility: hidden; }" });
  }
  await start.click();
  await expect(page.getByText("1 of 2 ready to review")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("heading", { name: "Review your week" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Fixture rider guide/ })).toBeVisible();
  await expect(page.getByRole("img", { name: "Plan one stop" })).toBeVisible();
  await expect(start).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("1 of 2 ready to review")).toBeVisible();
  expect((await (await request.get(`${fixtureApi}/__e2e/publish-state`)).json()).commands).toEqual([]);
});
