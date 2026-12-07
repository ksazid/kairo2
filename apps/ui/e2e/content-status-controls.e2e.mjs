import { expect, test } from "@playwright/test";

const labels = [
  "All", "Draft", "In review", "Scheduled", "Queued for publishing", "Publishing",
  "Published", "Publishing failed", "Awaiting confirmation", "Publishing needs attention",
  "Publishing cancelled",
];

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
      const current = statuses.getByRole("button", { name: label, exact: true });
      await current.click();
      await expect(current).toHaveAttribute("aria-pressed", "true");
      await expect(statuses.locator('button[aria-pressed="true"]')).toHaveCount(1);
    }
  });
}
