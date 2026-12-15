import { expect, test } from "@playwright/test";

const labels = ["All", "Needs you", "Ready", "Scheduled", "Live", "Problem"];

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`Content status labels and pointer targets agree at ${viewport.width}px`, async ({ page, context, request }) => {
    await request.post("http://127.0.0.1:4189/__e2e/reset");
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    await page.setViewportSize(viewport);
    await page.goto("/content?brand=brand-1");
    const statuses = page.getByRole("group", { name: "Content status", exact: true });
    await expect(statuses.getByRole("button")).toHaveCount(labels.length);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const overflow = await statuses.getByRole("button").evaluateAll(buttons =>
      buttons.filter(button => button.scrollWidth > button.clientWidth + 1).map(button => button.textContent?.trim()));
    expect(overflow).toEqual([]);

    for (const label of labels.slice(1).concat(labels[0])) {
      const current = statuses.getByRole("button", { name: new RegExp(`^${label} · \\d+$`) });
      await current.click();
      await expect(current).toHaveAttribute("aria-pressed", "true");
      await expect(statuses.locator('button[aria-pressed="true"]')).toHaveCount(1);
    }
  });
}

test("a partial load failure is honest instead of looking empty", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/content-unavailable");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/content?brand=brand-1");
  await expect(page.getByRole("alert")).toContainText("Couldn’t load your content");
  await expect(page.getByRole("alert")).toContainText("not an empty account");
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No content yet" })).toHaveCount(0);
});

for (const width of [320, 390, 1366]) {
  test(`Archive draft action is reachable without overflow at ${width}px`, async ({ page, context, request }) => {
    await request.post("http://127.0.0.1:4189/__e2e/reset");
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/content?brand=brand-1");
    const archive = page.getByRole("button", { name: "Archive draft" }).first();
    await expect(archive).toBeVisible();
    const geo = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll(".content-actions > button, .content-actions > a")];
      return { pageOverflow: document.documentElement.scrollWidth - innerWidth,
        minHeight: Math.min(...buttons.map((b) => b.getBoundingClientRect().height)),
        spill: buttons.filter((b) => b.getBoundingClientRect().right > innerWidth + 1).length };
    });
    expect(geo.pageOverflow).toBeLessThanOrEqual(0);
    expect(geo.spill).toBe(0);
    expect(geo.minHeight).toBeGreaterThanOrEqual(44);
  });
}
