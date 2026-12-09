import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";
const draft = "/content/campaign-ai/asset-ai?brand=brand-1";

test.beforeEach(async ({ context, request }) => {
  expect((await request.post(`${stub}/__e2e/reset`)).ok()).toBe(true);
  expect((await request.post(`${stub}/__e2e/weekly`)).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

for (const width of [1366, 390]) {
  test(`DukeMan carousel suggestions track unsaved copy at ${width}px`, async ({ page, request }, testInfo) => {
    expect((await request.post(`${stub}/__e2e/carousel-template`, { data: { reviewState: "operator-import" } })).ok()).toBe(true);
    await page.setViewportSize({ width, height: 844 });
    const writes = [];
    page.on("request", r => {
      if (new URL(r.url()).pathname.startsWith("/api/content") && !["GET", "HEAD"].includes(r.method())) writes.push(r.url());
    });
    await page.goto(draft);
    const panel = page.getByRole("region", { name: "Instagram draft tips", exact: true });
    const caption = page.getByRole("textbox", { name: "Content caption", exact: true });
    await expect(caption).toBeEnabled();
    await caption.fill("x".repeat(124) + "👩‍🔧" + "hidden suffix");
    await expect(panel.getByText("x".repeat(124) + "👩‍🔧… more", { exact: true })).toBeVisible();
    await expect(panel.getByText(/hidden suffix/)).toHaveCount(0);
    await caption.fill("Save this, share it and follow for more. #माल्टा #أخبار #माल्टा");
    await expect(panel.getByText("Choose one main action for the reader.")).toBeVisible();
    await expect(panel.getByText("Remove repeated hashtags.")).toBeVisible();

    const studio = page.getByRole("region", { name: "Carousel Studio", exact: true });
    await studio.getByLabel("Slide 2 headline", { exact: true }).fill("Check your tyres");
    await studio.getByLabel("Slide 2 body", { exact: true }).fill("Fixture cover.");
    await expect(panel.getByText("Slides 1 and 2: Check that each slide adds something useful.")).toBeVisible();
    await studio.getByLabel("Slide 2 body", { exact: true }).fill("A distinct point");
    await expect(panel.getByText(/Slides 1 and 2:/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(writes).toEqual([]);
    expect((await (await request.get(`${stub}/__e2e/carousel-template`)).json()).commands).toBe(0);
    await panel.screenshot({ path: testInfo.outputPath("carousel-review.png") });
  });

  test(`DukeMan image suggestions stay with the private draft at ${width}px`, async ({ page, request }, testInfo) => {
    expect((await request.post(`${stub}/__e2e/media-draft`, { data: { withImage: true } })).ok()).toBe(true);
    const state = `${stub}/__e2e/editor-state`;
    const original = await (await request.get(state)).json();
    await page.setViewportSize({ width, height: 844 });
    await page.goto(draft);
    const preview = page.getByRole("article", { name: "Instagram Post preview" });
    const image = preview.getByRole("img");
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
    const panel = page.getByRole("region", { name: "Instagram draft tips", exact: true });
    await expect(panel.getByText(/check the crop on a small screen/i)).toBeVisible();
    await preview.getByRole("textbox", { name: "Content caption" }).fill("Save this for your next ride. #माल्टा #माल्टा");
    await expect(panel.getByText("Remove repeated hashtags.")).toBeVisible();
    await expect(panel.getByText("Choose one main action for the reader.")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await (await request.get(state)).json()).toEqual(original);
    expect((await (await request.get(`${stub}/__e2e/manual-draft-state`)).json()).commands).toBe(0);
    await page.getByRole("region", { name: "Preview", exact: true }).screenshot({ path: testInfo.outputPath("image-review.png") });
  });
}
