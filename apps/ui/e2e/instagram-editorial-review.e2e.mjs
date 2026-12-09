import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";

for (const width of [1366, 390]) {
  test(`Instagram suggestions track unsaved copy without saving or publishing at ${width}px`, async ({ page, context, request }) => {
    expect((await request.post(`${stub}/__e2e/reset`)).ok()).toBe(true);
    expect((await request.post(`${stub}/__e2e/carousel-template`, { data: { reviewState: "operator-import" } })).ok()).toBe(true);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
    await page.setViewportSize({ width, height: 844 });
    const writes = [];
    page.on("request", r => {
      if (new URL(r.url()).pathname.startsWith("/api/content") && !["GET", "HEAD"].includes(r.method())) writes.push(r.url());
    });
    await page.goto("/content/campaign-ai/asset-ai?brand=brand-1");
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
  });
}
