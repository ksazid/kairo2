import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";

test("genuine zero-result run explains filters, stays empty and persists after reload", async ({ page, context, request }) => {
  await request.post(stub + "/__e2e/reset");
  await request.post(stub + "/__e2e/hunter-zero-results");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
  await page.goto("/discover?brand=brand-1");
  const latest = page.getByRole("status", { name: "Latest search status" });
  await expect(latest).toContainText("12 results found · 4 checked for fit · 4 set aside");
  await expect(latest).toContainText("Below evidence or relevance threshold: 4");
  await expect(latest).toContainText("2026-10-02 00:00 UTC");
  await expect(page.getByRole("heading", { name: "No new ideas found" })).toBeVisible();
  await expect(page.getByText(/Candidates did not meet the evidence or Brand-fit bar/).last()).toBeVisible();
  await expect(page.getByRole("link", { name: "Review brand sources and search topics" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Find new ideas", exact: true }).first().click();
  await expect(page.getByText(/Search finished with no strong new ideas/)).toBeVisible();
  await page.reload();
  await expect(latest).toContainText("4 set aside");
});
