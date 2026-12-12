import { expect, test } from "@playwright/test";

async function openDraft(page, context, request, width) {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/content-items");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.goto("/content/campaign-ai/asset-ai?brand=brand-1", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Content quality" })).toBeVisible();
}

for (const width of [1366, 390, 320]) {
  test(`quality rubric is visible, honest and aligned at ${width}px`, async ({ page, context, request }) => {
    await openDraft(page, context, request, width);
    const panel = page.locator(".quality-rubric");
    for (const label of ["Truth", "Specificity", "Hook", "Native format", "Voice", "Usefulness", "Cleanliness"]) {
      await expect(panel.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(panel).toContainText("ship bar");
    await expect(panel).toContainText("no invented scores");
    // Geometry: no row, score chip or guidance control spills outside the panel,
    // and rows never overlap each other (the misalignment class of bug).
    const geometry = await panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const rows = [...el.querySelectorAll(".quality-rubric-row")].map((row) => row.getBoundingClientRect());
      const spills = [...el.querySelectorAll(".quality-rubric-row, .quality-score, .quality-rubric-total, summary, select")]
        .map((node) => node.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1)).length;
      let overlaps = 0;
      for (let i = 1; i < rows.length; i += 1) {
        if (rows[i].top < rows[i - 1].bottom - 1) overlaps += 1;
      }
      return { spills, overlaps, panelWidth: box.width };
    });
    expect(geometry.spills).toBe(0);
    expect(geometry.overlaps).toBe(0);
    expect(geometry.panelWidth).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("hook guidance and niche template pack open without layout breakage", async ({ page, context, request }) => {
  await openDraft(page, context, request, 390);
  const panel = page.locator(".quality-rubric");
  await panel.locator("summary").click();
  await expect(panel.getByLabel("Niche template pack")).toBeVisible();
  await panel.getByLabel("Niche template pack").selectOption("clinic");
  await expect(panel).toContainText("Medical promises");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
