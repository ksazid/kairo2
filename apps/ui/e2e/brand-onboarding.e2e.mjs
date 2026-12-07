import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const publicUrl = "https://example.com/brand";
const result = page => page.getByRole("region", { name: "Brand setup result" });

test.beforeEach(async ({ request, context }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

async function fill(page) {
  await page.goto("/brands/new");
  await expect(page.getByRole("heading", { name: "Add your brand", exact: true })).toBeVisible();
  await page.getByLabel("Brand name", { exact: true }).fill("Studio North");
  await page.getByLabel("Public website or profile URL", { exact: true }).fill(publicUrl);
  return page.getByRole("button", { name: "Add brand", exact: true });
}

test("a delayed submit creates one Brand and offers a safe return for a ready Brand", async ({ page, request }) => {
  await request.post(`${api}/__e2e/onboarding`, { data: { mode: "ready", delay: true } });
  await (await fill(page)).dblclick();
  await expect(page.getByRole("button", { name: "Adding your brand…" })).toBeDisabled();
  await expect(result(page)).toContainText("Studio North was added.");
  const state = await (await request.get(`${api}/__e2e/onboarding`)).json();
  expect(state.creates).toBe(1);
  await page.reload();
  await expect(result(page)).toContainText("Studio North was added.");
  await page.getByRole("tab", { name: "Sources", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Sources", exact: true }).getByRole("link", { name: /example.com/ })).toHaveAttribute("href", publicUrl);
  const writes = [];
  page.on("request", req => { if (req.method() === "POST") writes.push(req.url()); });
  await result(page).getByRole("link", { name: "Find ideas", exact: true }).click();
  await expect(page).toHaveURL(/\/discover\?brand=brand-2$/);
  expect(writes).toEqual([]);
});

test("incomplete sector opens the existing editor in one keyboard action", async ({ page, request }) => {
  await request.post(`${api}/__e2e/onboarding`, { data: { mode: "sector" } });
  await (await fill(page)).click();
  const next = result(page).getByRole("link", { name: "Review one thing" });
  await next.press("Enter");
  await expect(page.getByRole("combobox", { name: "Edit Brand sector" })).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Edit Brand sector" })).toHaveValue("ai-technology");
});

for (const mode of ["partial", "partial-stored"]) {
  test(`an unavailable analysis preserves the saved Brand and source context (${mode})`, async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await request.post(`${api}/__e2e/onboarding`, { data: { mode } });
    await (await fill(page)).click();
    await expect(result(page)).toContainText("Studio North was added.");
    await expect(result(page)).toContainText("could not finish analysing your link");
    await result(page).getByRole("link", { name: "Review sources", exact: true }).click();
    const sources = page.getByRole("tabpanel", { name: "Sources", exact: true });
    const input = sources.getByLabel("Public website or profile URL");
    if (mode === "partial") {
      await expect(input).toHaveValue(publicUrl);
      await expect(input).toBeFocused();
      const bounds = await input.boundingBox();
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
      await page.reload();
      await expect(input).toHaveValue(publicUrl);
      await sources.getByRole("button", { name: "Save source", exact: true }).click();
      await expect(sources.getByRole("link", { name: /example.com/ })).toHaveAttribute("href", publicUrl);
      await page.reload();
      await expect(input).toHaveCount(0);
    } else {
      await expect(input).toHaveCount(0);
      await expect(sources.getByRole("link", { name: /example.com/ })).toHaveAttribute("href", publicUrl);
      await expect(sources.getByRole("button", { name: "Refresh example.com", exact: true })).toBeVisible();
    }
    const state = await (await request.get(`${api}/__e2e/onboarding`)).json();
    expect(state.creates).toBe(1);
  });
}

for (const [mode, action, outcome] of [
  ["partial-becomes-ready", "Save source", "ready"],
  ["partial-stored-becomes-ready", "Refresh example.com", "ready"],
  ["partial-stored", "Refresh example.com", "needs DNA"],
  ["partial-retry-fails", "Refresh example.com", "failed"],
]) {
  test(`recovery reflects current readiness after ${action}: ${outcome}`, async ({ page, request }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await request.post(`${api}/__e2e/onboarding`, { data: { mode } });
    await (await fill(page)).click();
    await expect(result(page)).toContainText("could not finish analysing");
    await result(page).getByRole("link", { name: "Review sources", exact: true }).click();
    const sources = page.getByRole("tabpanel", { name: "Sources", exact: true });
    const retry = sources.getByRole("button", { name: action, exact: true });
    if (action.startsWith("Refresh")) {
      const row = sources.getByRole("article", { name: "example.com" });
      await expect(row).toBeVisible();
      const bounds = await retry.boundingBox();
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
      expect(await row.evaluate(el => el.parentElement.scrollWidth <= el.parentElement.clientWidth + 1)).toBe(true);
    }
    await retry.click();
    if (outcome === "failed") {
      await expect(sources.getByText("Kairo could not analyze example.com. The saved source was not changed.")).toBeVisible();
      await expect(result(page)).toContainText("could not finish analysing");
    } else {
      await expect(result(page)).not.toContainText("could not finish analysing");
      await expect(result(page)).toContainText(outcome === "ready" ? "ready to look for ideas" : "audience and positioning");
    }
    await page.reload();
    await expect(result(page)).toContainText(outcome === "ready" ? "ready to look for ideas"
      : outcome === "needs DNA" ? "audience and positioning" : "could not finish analysing");
    expect((await (await request.get(`${api}/__e2e/onboarding`)).json()).creates).toBe(1);
    if (outcome === "ready") {
      const writes = [];
      page.on("request", req => { if (req.method() === "POST") writes.push(req.url()); });
      await result(page).getByRole("link", { name: "Find ideas", exact: true }).click();
      await expect(page).toHaveURL(/\/discover\?brand=brand-2$/);
      expect(writes).toEqual([]);
    } else {
      await expect(result(page).getByRole("link", { name: "Find ideas", exact: true })).toHaveCount(0);
    }
  });
}
