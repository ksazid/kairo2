import { expect, test } from "@playwright/test";

async function openBrand(page, context, request, width) {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/rich-brand-brain");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
  await page.goto("/brand?brand=brand-1", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Deep grounding/ })).toBeVisible();
}

for (const width of [1366, 390, 320]) {
  test(`deep brand grounding + examples aligned at ${width}px`, async ({ page, context, request }) => {
    await openBrand(page, context, request, width);
    const panel = page.locator(".brand-grounding");
    for (const label of [
      "Instagram (official connect)", "Website / public pages", "Menu / price list",
      "Reviews you supply", "Your best posts & notes",
      "Language & dialect", "Signature phrases", "Offers & prices you may publish",
    ]) {
      await expect(panel.getByText(label, { exact: true }).first()).toBeVisible();
    }
    await expect(panel).toContainText("No scraping, no passwords");
    await expect(panel.locator(".ig-ranking")).toContainText("Imported 30/50");
    await expect(panel.locator(".ig-ranking")).toContainText("analysed 20 (cap 24)");
    await expect(panel.locator(".ig-ranking")).toContainText("Highest-viewed · 4");
    await expect(panel.locator(".ig-ranking")).toContainText("216 views");
    await expect(panel.locator(".ig-ranking")).toContainText("views unavailable");
    await expect(panel.locator(".ig-ranking")).toContainText("never treated as zero");
    await expect(panel).toContainText("₹249");
    await expect(panel).toContainText("Ghar jaisa khana");

    const geometry = await panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const spills = [...el.querySelectorAll(".brand-grounding-sources li, .brand-grounding-status, .brand-grounding-fields li, .brand-example, .brand-examples-tabs button, .brand-grounding-actions button, .ig-ranking, .ig-ranking-category, .ig-ranking-category li")]
        .map((node) => node.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1)).length;
      const textSpills=[...el.querySelectorAll(".brand-grounding-status")].filter(n=>n.scrollWidth>n.clientWidth+1).length; return { spills: spills+textSpills, panelWidth: box.width };
    });
    expect(geometry.spills).toBe(0);
    expect(geometry.panelWidth).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (process.env.KAIRO_GROUNDING_SCREENSHOTS) {
      await panel.screenshot({
        path: `${process.env.KAIRO_GROUNDING_SCREENSHOTS}/brand-grounding-${width}.png`,
        animations: "disabled",
      });
    }
  });
}

test("example Post, Carousel and Reel switch from confirmed DNA", async ({ page, context, request }) => {
  await openBrand(page, context, request, 390);
  const panel = page.locator(".brand-grounding");
  await expect(panel.locator(".brand-example")).toContainText("Post — offer, in your voice");
  await panel.getByRole("button", { name: "Carousel", exact: true }).click();
  await expect(panel.locator(".brand-example")).toContainText("Slide 1");
  await expect(panel.locator(".brand-example")).toContainText("Dal Tadka");
  await panel.getByRole("button", { name: "Reel", exact: true }).click();
  await expect(panel.locator(".brand-example")).toContainText("0–2s hook text");
  await expect(panel.locator(".brand-example")).toContainText("never baked-in chart songs");
  await expect(panel).toContainText("Built entirely from confirmed Brand DNA");
  if (process.env.KAIRO_GROUNDING_SCREENSHOTS) {
    await panel.locator(".brand-examples").screenshot({
      path: `${process.env.KAIRO_GROUNDING_SCREENSHOTS}/brand-example-reel-390.png`,
      animations: "disabled",
    });
  }
});
