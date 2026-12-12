import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const api = "http://127.0.0.1:4189";

for (const width of [390, 1366]) {
  for (const sample of [false, true]) {
    test(`Compare hides only previous-period evidence at ${width}px (${sample ? "sample" : "captured"})`, async ({ page, context, request }) => {
      expect((await request.post(`${api}/__e2e/reset`)).ok()).toBe(true);
      await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
      const seeded = sample
        ? await request.post(`${api}/api/v1/workspaces/ws-1/brands`, { data: { brandName: "Compare sample brand" } })
        : await request.post(`${api}/api/v1/brands/brand-1/simple-creations`, { data: { goal: "Prepare published content evidence" } });
      expect(seeded.ok()).toBe(true);
      await page.setViewportSize({ width, height: 844 });
      const writes = [];
      context.on("request", req => {
        if (new URL(req.url()).origin === app && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) writes.push(req.method());
      });
      await page.goto(`/insights?brand=${sample ? "brand-2" : "brand-1"}`);
      const compare = page.getByRole("button", { name: "Compare", exact: true });
      const legend = page.getByText(sample ? "Previous period" : "Previous captured point", { exact: true });
      const callout = page.getByText(sample ? "+31% vs previous" : /No prior captured point|% vs previous captured point/);
      const currentReach = page.locator(".insights-chart-tooltip strong");
      const narrow = width === 390;
      const chart = page.getByRole("img", { name: /Performance trend for/ });
      const summary = page.getByRole("region", { name: "Performance summary" });
      await expect(compare).toHaveAttribute("aria-pressed", "true");
      await expect(legend).toBeVisible();
      await expect(chart).toBeVisible();
      await expect(summary).toBeVisible();
      if (narrow) {
        // The layout already hides the floating tooltip at phone width.
        await expect(callout).toBeHidden();
        await expect(currentReach).toBeHidden();
      } else {
        await expect(callout).toBeVisible();
        await expect(currentReach).toBeVisible();
      }
      const originalReach = await summary.innerText();

      if (width === 390) await compare.press("Enter");
      else await compare.click();
      await expect(compare).toHaveAttribute("aria-pressed", "false");
      await expect(legend).toHaveCount(0);
      await expect(callout).toHaveCount(0);
      await expect(chart).toBeVisible();
      await expect.poll(() => summary.innerText()).toBe(originalReach);

      await compare.press("Space");
      await expect(compare).toHaveAttribute("aria-pressed", "true");
      await expect(legend).toBeVisible();
      if (narrow) await expect(callout).toBeHidden();
      else await expect(callout).toBeVisible();
      expect(writes).toEqual([]);
      expect(await (await request.get(`${api}/__e2e/publish-state`)).json()).toMatchObject({ requests: [], commands: [] });
    });
  }
}
