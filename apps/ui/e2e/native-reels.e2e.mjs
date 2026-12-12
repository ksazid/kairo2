import { expect, test } from "@playwright/test";

async function openReel(page, context, request, width) {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/content-items");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
  await page.goto("/content/campaign-ai/asset-draft-reel?brand=brand-1", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Native Reel plan" })).toBeVisible();
}

for (const width of [1366, 390, 320]) {
  test(`native Reel plan is visible, honest and aligned at ${width}px`, async ({ page, context, request }) => {
    await openReel(page, context, request, width);
    const panel = page.locator(".reel-plan");
    for (const label of [
      "Original audio", "Meta Sound Collection", "Trend sound — attach in Instagram",
      "Trend format, cleared track", "Licensed stock music",
    ]) {
      await expect(panel.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(panel).toContainText("never downloads or bakes in chart songs");
    await expect(panel).toContainText("Hook & cover checklist");

    // Geometry: no lane card, field, chip or checklist row spills outside
    // the panel, and lane cards never overlap each other.
    const geometry = await panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const lanes = [...el.querySelectorAll(".reel-lane")].map((node) => node.getBoundingClientRect());
      const spills = [...el.querySelectorAll(".reel-lane, .reel-plan-fields input, .reel-plan-fields select, .reel-plan-fields textarea, .reel-plan-checklist label, .reel-plan-chip, .reel-plan-durations button")]
        .map((node) => node.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1)).length;
      let overlaps = 0;
      for (let i = 1; i < lanes.length; i += 1) {
        if (lanes[i].top < lanes[i - 1].bottom - 1) overlaps += 1;
      }
      return { spills, overlaps, panelWidth: box.width };
    });
    expect(geometry.spills).toBe(0);
    expect(geometry.overlaps).toBe(0);
    expect(geometry.panelWidth).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow > 0) {
      const culprits = await page.evaluate(() => [...document.querySelectorAll("body *")]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.right > innerWidth + 1)
        .slice(0, 12)
        .map(({ el, r }) => `${el.tagName}.${el.className} right=${Math.round(r.right)} w=${Math.round(r.width)}`));
      console.log(`overflow ${overflow}px at ${width}:`, culprits);
    }
    expect(overflow).toBeLessThanOrEqual(0);
    if (process.env.KAIRO_REEL_SCREENSHOTS) {
      await panel.screenshot({
        path: `${process.env.KAIRO_REEL_SCREENSHOTS}/native-reel-plan-${width}.png`,
        animations: "disabled",
      });
    }
  });
}

test("Meta lane explains Instagram Login reconnect; manual lane builds a package", async ({ page, context, request }) => {
  await openReel(page, context, request, 390);
  const panel = page.locator(".reel-plan");

  await panel.getByLabel(/Meta Sound Collection/).check();
  await expect(panel).toContainText("connected via Instagram Login");
  await expect(panel).toContainText("will not silently publish this Reel silent");
  await expect(panel).toContainText("Fix before approval");

  await panel.getByLabel(/Trend sound — attach in Instagram/).check();
  await panel.getByLabel("Exact Instagram audio name").fill("Exact sound name");
  await expect(panel.getByRole("heading", { name: "Manual-attach package" })).toBeVisible();
  await expect(panel).toContainText("attach this exact audio");
  await expect(panel).toContainText("Exact sound name");
  await expect(panel).not.toContainText("trending now");
});

test("template shot list, caption phrases and hook overlay update live", async ({ page, context, request }) => {
  await openReel(page, context, request, 1366);
  const panel = page.locator(".reel-plan");

  await panel.getByLabel("Reel template").selectOption("before-after");
  await expect(panel).toContainText("Film these clips:");
  await expect(panel).toContainText("identical angle");

  await panel.getByLabel(/Hook text/).fill("Look where you want to go");
  await panel.getByLabel("On-screen captions (editable)").fill("Look where you want to go on unfamiliar roads");
  await expect(panel.locator(".reel-caption-phrases li")).toHaveCount(2);
  await expect(page.locator(".reel-overlay-hook")).toHaveText("Look where you want to go");
  await expect(page.locator(".reel-overlay-caption")).toHaveText("Look where you want to");

  // Plan edits are unsaved version changes, like caption edits.
  await expect(page.getByRole("button", { name: "Save version" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
