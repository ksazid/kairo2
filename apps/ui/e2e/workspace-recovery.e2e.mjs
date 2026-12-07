import { test, expect } from "@playwright/test";

const fixtures = "http://127.0.0.1:4189/__e2e";

for (const { target, route, restored } of [
  { target: "session", route: "/settings?brand=brand-1&tab=workspace", restored: "Workspace details" },
  { target: "brands", route: "/brand-kit?brand=brand-1", restored: "Brand Kit" },
]) {
  test(`recovers one transient ${target} outage without a click or changing the deep link`, async ({ page, context, request }) => {
    await page.setViewportSize(target === "brands" ? { width: 390, height: 844 } : { width: 1360, height: 900 });
    expect((await request.post(`${fixtures}/reset`)).ok()).toBe(true);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    expect((await request.post(`${fixtures}/directory-unavailable`, { data: { target, once: true } })).ok()).toBe(true);
    const writes = [];
    page.on("request", req => { if (!["GET", "HEAD"].includes(req.method())) writes.push(req.method()); });
    await page.goto(route);
    await expect(page.getByRole("heading", { name: restored, exact: true })).toBeVisible();
    await expect(page).toHaveURL(new URL(route, "http://127.0.0.1:4173").href);
    await expect(page.getByRole("heading", { name: "Workspace temporarily unavailable" })).toHaveCount(0);
    expect((await (await request.get(`${fixtures}/directory-unavailable`)).json()).failures).toBe(1);
    expect(writes).toEqual([]);
  });

  test(`recovers from a temporary ${target} outage without signing out or losing the selected route`, async ({ page, context, request }) => {
    await request.post(`${fixtures}/reset`);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    expect((await request.post(`${fixtures}/directory-unavailable`, { data: { target } })).ok()).toBe(true);
    try {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: "Workspace temporarily unavailable" })).toBeVisible();
      await expect(page).toHaveURL(new URL(route, "http://127.0.0.1:4173").href);
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
    } finally {
      await request.post(`${fixtures}/directory-unavailable`, { data: { target: null } });
    }
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page.getByRole("heading", { name: restored, exact: true })).toBeVisible();
    await expect(page).toHaveURL(new URL(route, "http://127.0.0.1:4173").href);
  });
}
