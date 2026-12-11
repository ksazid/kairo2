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

test("waits out an API cold start with an honest loading state, without a click", async ({ page, context, request }) => {
  expect((await request.post(`${fixtures}/reset`)).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  // First session read is held past the 8s per-attempt timeout, as when the
  // API host is waking; the retry must recover inside the overall budget.
  expect((await request.post(`${fixtures}/directory-delay`, { data: { delayMs: 9_500, times: 1 } })).ok()).toBe(true);
  const writes = [];
  page.on("request", req => { if (!["GET", "HEAD"].includes(req.method())) writes.push(req.method()); });
  await page.goto("/settings?brand=brand-1&tab=workspace", { waitUntil: "commit" });
  await expect(page.getByRole("heading", { name: "Loading your workspace" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Workspace details", exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("heading", { name: "Workspace temporarily unavailable" })).toHaveCount(0);
  expect(writes).toEqual([]);
});
