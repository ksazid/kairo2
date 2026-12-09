import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const api = "http://127.0.0.1:4189";
const insights = "/insights?brand=brand-1";
const preview = "/content/campaign-ai/asset-ai?brand=brand-1";
const title = "AI workflows your team can use this week";

for (const width of [390, 1366]) {
  test(`Insights opens the measured version, not an edited version at ${width}px`, async ({ page, context, request }) => {
    expect((await request.post(`${api}/__e2e/reset`)).ok()).toBe(true);
    expect((await request.post(`${api}/api/v1/brands/brand-1/simple-creations`, {
      data: { goal: "Prepare published content evidence" }
    })).ok()).toBe(true);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
    await page.setViewportSize({ width, height: 844 });
    const mutationMethods = [];
    context.on("request", req => {
      if (new URL(req.url()).origin === app && ["POST","PUT","PATCH","DELETE"].includes(req.method())) mutationMethods.push(req.method());
    });

    await page.goto(insights);
    await expect(page.getByRole("status", { name: "Insights data mode" })).toContainText("Live Brand data");
    const top = page.locator("#insights-top-content");
    const row = top.locator(".insights-top-row").filter({ hasText: title });
    const open = row.getByRole("link", { name: "Open preview", exact: true });
    await expect(open).toHaveAttribute("href", preview);
    await open.press("Enter");
    await expect(page).toHaveURL(`${app}${preview}`);
    await expect(page.getByLabel("Content caption")).toHaveValue("Five practical AI workflows your operations team can use this week.");

    const edit = await request.post(`${api}/api/v1/brands/brand-1/campaigns/campaign-ai/assets/asset-ai/versions`, {
      data: { expectedVersion: 1, content: JSON.stringify({ caption: "Edited copy without its own collected metrics." }) }
    });
    expect(edit.ok()).toBe(true);
    await page.goto(insights);
    await expect(row.getByText("Unavailable", { exact: true }).last()).toBeVisible();
    await expect(row.getByRole("link", { name: "Open preview", exact: true })).toHaveCount(0);

    const viewAll = top.getByRole("link", { name: "View all", exact: true });
    await expect(viewAll).toHaveAttribute("href", "/content?brand=brand-1");
    await viewAll.press("Enter");
    await expect(page).toHaveURL(`${app}/content?brand=brand-1`);
    await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible();
    expect(mutationMethods).toEqual([]);
    expect(await (await request.get(`${api}/__e2e/publish-state`)).json()).toMatchObject({ requests: [], commands: [] });
  });
}
