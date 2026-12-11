import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";

test("stale claim shows its source, then a replacement requires an independent review and approval", async ({ context, page, request }) => {
  await request.post(`${stub}/__e2e/reset`);
  await request.post(`${stub}/__e2e/stale-claim`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
  await page.goto("/content/campaign-ai/asset-ai?brand=brand-1");
  const readiness = page.getByRole("button", { name: "Check readiness", exact: true });
  const approve = page.getByRole("button", { name: "Approve & Lock", exact: true });
  await readiness.click();
  await expect(page.getByText("Blocks approval:", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Archived dealer fee list" })).toHaveAttribute("href", "https://example.com/archive");
  await expect(page.getByText(/exact expiry date was not recorded/i)).toBeVisible();
  await expect(approve).toBeDisabled();

  await page.reload();
  await expect(page.getByRole("link", { name: "Archived dealer fee list" })).toBeVisible();
  await page.getByRole("button", { name: "See recovery options" }).click();
  await page.getByRole("radio", { name: "The current price list separates labour from parts." }).check();
  await page.getByRole("button", { name: "Create recovery version" }).click();
  await expect(page.getByText(/Recovery draft saved as a new version/)).toBeVisible();
  await expect(page.getByLabel("Content caption")).toHaveValue("The current price list separates labour from parts.");
  await expect(approve).toBeDisabled();
  await expect(page.getByRole("region", { name: "Fix stale claim" })).toHaveCount(0);

  const requestSent = page.waitForRequest(r => r.url().endsWith("/api/content/action") && r.postDataJSON()?.action === "review");
  await readiness.click();
  expect((await requestSent).postDataJSON().expectedVersion).toBe(2);
  await page.getByText(/Suggestions \(\d+\) — optional/).click();
  await expect(page.getByText("Suggestion:", { exact: true })).toBeVisible();
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeVisible();
  const state = await (await request.get(`${stub}/__e2e/editor-state`)).json();
  expect(state.approval.versionId).toBe("version-ai-2");
});
