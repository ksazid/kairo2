import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const surfaces = ["/", "/settings", "/brand", "/discover"];

test.beforeEach(async ({ context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

test("Discovery readiness is consistent across Home, Settings, Brand Brain, and Discover", async ({ page }) => {
  test.setTimeout(75_000);
  for (const route of surfaces) {
    await page.goto(`${route}?brand=brand-1`);
    await expect(page.locator(".topbar .ready-dot")).toHaveText("Ready to find ideas");
    await expect(page.getByRole("region", { name: "Readiness", exact: true })).toContainText("Kairo can find ideas now.");
  }
  await expect(page.getByRole("button", { name: "Find new ideas" })).toBeEnabled();
  const thumbnail = page.getByRole("img", { name: "AI workflows your team can use this week", exact: true });
  await expect(thumbnail).toHaveAttribute("src", "/malta-car.webp");
  await expect.poll(() => thumbnail.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
});

test("Discovery readiness names blockers and links to the correct Brand DNA", async ({ page, request }) => {
  test.setTimeout(75_000);
  await request.post(`${api}/api/v1/workspaces/ws-1/brands`, { data: { brandName: "Incomplete Brand" } });
  for (const route of surfaces) {
    await page.goto(`${route}?brand=brand-2`);
    await expect(page.locator(".topbar .ready-dot")).toHaveText("Brand setup incomplete");
    const notice = page.getByRole("region", { name: "Readiness", exact: true });
    await expect(notice).toContainText("Add or confirm audience before finding ideas.");
    await expect(notice).not.toContainText("positioning");
    await expect(notice.getByRole("link", { name: "Review brand details" })).toHaveAttribute("href", "/brand?brand=brand-2&section=dna#brand-brain");
  }
  await expect(page.getByRole("button", { name: "Find new ideas" })).toBeDisabled();
  await page.getByRole("region", { name: "Readiness", exact: true }).getByRole("link", { name: "Review brand details" }).click();
  await expect(page.getByRole("tab", { name: /Brand details/ })).toHaveAttribute("aria-selected", "true");
});

test("Discovery readiness reports an outage without suggesting onboarding or losing saved opportunities", async ({ page, request }) => {
  test.setTimeout(75_000);
  await request.post(`${api}/__e2e/activation-unavailable`);
  for (const route of surfaces) {
    await page.goto(`${route}?brand=brand-1`);
    await expect(page.locator(".topbar .ready-dot")).toHaveText("Readiness unavailable");
    const notice = page.getByRole("region", { name: "Readiness", exact: true });
    await expect(notice).toContainText("Kairo could not check this brand’s readiness.");
    await expect(notice.getByRole("link", { name: "Try again" })).toHaveAttribute("href", `${route}?brand=brand-1`);
    await expect(notice.getByRole("link", { name: "Review brand details" })).toHaveCount(0);
    if (route === "/brand") {
      await expect(page.getByLabel("Readiness checklist")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Find ideas" })).toBeDisabled();
    }
  }
  await expect(page.getByRole("button", { name: "Find new ideas" })).toBeDisabled();
  await expect(page.getByText(/Showing\s+2\s+of\s+2\s+ideas/i)).toBeVisible();
});

test("Discovery readiness is visible and actionable on a narrow phone layout", async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await request.post(`${api}/api/v1/workspaces/ws-1/brands`, { data: { brandName: "Incomplete Brand" } });
  await page.goto("/settings?brand=brand-2");
  const notice = page.getByRole("region", { name: "Readiness", exact: true });
  await expect(notice).toBeVisible();
  const link = notice.getByRole("link", { name: "Review brand details" });
  await expect(link).toBeVisible();
  const box = await link.boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("discovery-readiness-mobile.png") });
  await link.click();
  await expect(page.getByRole("tab", { name: /Brand details/ })).toHaveAttribute("aria-selected", "true");
});
