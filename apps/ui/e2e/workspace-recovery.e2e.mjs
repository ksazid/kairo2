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

for (const { width, height, sessionTimeouts } of [
  { width: 1360, height: 900, sessionTimeouts: 2 },
  { width: 390, height: 844, sessionTimeouts: 4 },
]) {
  test(`session timeout gets one automatic deep-link retry at ${width}px`, async ({ page, context, request }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    expect((await request.post(`${fixtures}/reset`)).ok()).toBe(true);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    expect((await request.post(`${fixtures}/directory-unavailable`, { data: { target: "session", sessionTimeouts } })).ok()).toBe(true);
    const route = "/settings?brand=brand-1&tab=workspace";
    const absolute = new URL(route, "http://127.0.0.1:4173").href;
    const loads = [];
    const writes = [];
    page.on("request", req => {
      if (req.isNavigationRequest() && req.url() === absolute) loads.push(req.url());
      if (!["GET", "HEAD"].includes(req.method())) writes.push(req.method());
    });

    await page.goto(route, { waitUntil: "commit" });
    const automatic = page.getByRole("status").filter({ hasText: "Kairo is checking for your workspace again" });
    await expect(automatic).toBeVisible({ timeout: 20_000 });
    if (process.env.KAIRO_AUDIT_PREVIEWS) {
      await page.screenshot({ path: `${process.env.KAIRO_AUDIT_PREVIEWS}/workspace-checking-${width}.png`, fullPage: true });
    }
    await expect.poll(() => loads.length).toBe(2);

    if (sessionTimeouts === 2) {
      await expect(page.getByRole("heading", { name: "Workspace details", exact: true })).toBeVisible();
    } else {
      await expect(page.getByText("Kairo couldn’t load your workspace. Try again in a moment.", { exact: false })).toBeVisible({ timeout: 20_000 });
      await expect(automatic).toHaveCount(0);
      // The retry delay elapses but the guard prevents a third automatic navigation.
      await page.waitForTimeout(3000);
      expect(loads).toEqual([absolute, absolute]);
      const retry = page.getByRole("button", { name: "Try again", exact: true });
      await page.keyboard.press("Tab");
      await expect(retry).toBeFocused();
      if (process.env.KAIRO_AUDIT_PREVIEWS) {
        await page.screenshot({ path: `${process.env.KAIRO_AUDIT_PREVIEWS}/workspace-manual-${width}.png`, fullPage: true });
      }
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Workspace details", exact: true })).toBeVisible();
      expect(loads).toEqual([absolute, absolute, absolute]);
    }
    await expect(page).toHaveURL(absolute);
    expect((await (await request.get(`${fixtures}/directory-unavailable`)).json()).failures).toBe(sessionTimeouts);
    expect(writes).toEqual([]);
  });
}
