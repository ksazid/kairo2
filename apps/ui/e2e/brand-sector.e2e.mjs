import { test, expect } from "@playwright/test";

test("sector review blocks Hunter, persists the selected ID, then reaches content preview", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await request.post("http://127.0.0.1:4189/__e2e/require-sector-review");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/brand?brand=brand-1");
  await expect(page.getByRole("button", { name: "Run Discovery" })).toBeDisabled();
  await page.getByRole("button", { name: "Review Brand sector" }).click();
  const selector = page.getByRole("combobox", { name: "Edit Brand sector" });
  await expect(selector).toHaveValue("ai-technology");
  const update = page.waitForResponse((response) => response.url().endsWith("/api/brain") && response.request().method() === "POST");
  await selector.selectOption("ai-technology");
  await page.getByRole("listitem").filter({ has: selector }).getByRole("button", { name: "Save", exact: true }).click();
  const saved = await update;
  expect(saved.request().postDataJSON()).toMatchObject({ action: "edit-field", fieldKey: "identity.sector-pack-id", section: "identity", value: "ai-technology" });
  await expect(page.getByRole("button", { name: "Run Discovery" })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("button", { name: "Run Discovery" })).toBeEnabled();
  await page.goto("/discover?brand=brand-1");
  await page.getByRole("button", { name: "Refresh discovery" }).click();
  const opportunity = page.getByRole("row").filter({ hasText: "AI workflows your team can use this week" });
  await opportunity.getByRole("link", { name: "Preview", exact: true }).click();
  await expect(page.getByText("Private until you publish.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-ai\?brand=brand-1/, { timeout: 15_000 });
  await expect(page.getByLabel("Content caption")).toHaveValue("Five practical AI workflows your operations team can use this week.");
  expect(await (await request.get("http://127.0.0.1:4189/__e2e/publish-state")).json()).toMatchObject({ requests: [], commands: [] });
});

const api = "http://127.0.0.1:4189";
const sectorPath = "/brand?brand=brand-1&section=dna&review=sector";
const notice = (page) => page.getByRole("region", { name: "Discovery readiness", exact: true });
const selectSector = (page) => page.getByRole("combobox", { name: "Edit Brand sector" });

for (const [origin, mobile] of [["/", false], ["/discover", true]]) {
  test(`sector shortcut from ${origin} focuses the editor and never writes on cancel or back`, async ({ page, context, request }) => {
    await request.post(`${api}/__e2e/reset`);
    await request.post(`${api}/__e2e/require-sector-review`);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    if (mobile) await page.setViewportSize({ width: 390, height: 844 });
    const mutations = [];
    page.on("request", (req) => { if (req.method() === "POST") mutations.push(req.url()); });
    await page.goto(`${origin}?brand=brand-1`);
    if (mobile) await expect(page.getByRole("button", { name: "Refresh discovery" })).toBeDisabled();
    const shortcut = notice(page).getByRole("link", { name: "Confirm your sector" });
    await expect(shortcut).toHaveAttribute("href", sectorPath);
    await shortcut.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp("/brand\\?brand=brand-1&section=dna&review=sector$"));
    const selector = selectSector(page);
    await expect(selector).toBeFocused();
    await expect(selector).toHaveValue("ai-technology");
    if (mobile) {
      await expect(selector).toBeInViewport();
      const bounds = await selector.boundingBox();
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
    }
    await selector.selectOption("motorcycles");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    const edit = page.getByRole("button", { name: "Edit Brand sector" });
    await expect(edit).toBeFocused();
    await expect(selector).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Find ideas", exact: true })).toHaveCount(0);
    await edit.click();
    await expect(selector).toHaveValue("ai-technology");
    await selector.selectOption("motorcycles");
    await page.goBack();
    await expect(shortcut).toBeVisible();
    expect(mutations).toEqual([]);
  });
}

test("explicit sector confirmation saves only the current Brand and returns to Discover without refreshing", async ({ page, context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await request.post(`${api}/__e2e/require-sector-review`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/discover?brand=brand-1");
  await notice(page).getByRole("link", { name: "Confirm your sector" }).click();
  const mutations = [];
  page.on("request", (req) => { if (req.method() === "POST") mutations.push(req.url()); });
  await expect(selectSector(page)).toBeFocused();
  await selectSector(page).selectOption("ai-technology");
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/brain") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Confirm sector" }).click();
  expect((await saved).request().postDataJSON()).toMatchObject({ brandId: "brand-1", fieldKey: "identity.sector-pack-id", expectedVersion: 0, value: "ai-technology" });
  const next = page.getByRole("link", { name: "Find ideas", exact: true });
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("href", "/discover?brand=brand-1");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/discover\?brand=brand-1$/);
  await expect(page.getByRole("button", { name: "Refresh discovery" })).toBeEnabled();
  await expect(notice(page).getByRole("link", { name: "Confirm your sector" })).toHaveCount(0);
  expect(mutations).toEqual(["http://127.0.0.1:4173/api/brain"]);
  await page.goto(sectorPath);
  await page.reload();
  await expect(selectSector(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Run Discovery" })).toBeEnabled();
  await page.getByRole("button", { name: "Edit Brand sector" }).click();
  await expect(selectSector(page)).toHaveValue("ai-technology");
});

test("sector confirmation keeps other requirements gated and shows a recoverable save error", async ({ page, context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await request.post(`${api}/__e2e/require-sector-review`, { data: { alsoMissingAudience: true } });
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto(sectorPath);
  const selector = selectSector(page);
  await selector.selectOption("motorcycles");
  await page.getByRole("button", { name: "Confirm sector" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose the sector matching this fixture" })).toBeVisible();
  await expect(selector).toHaveValue("motorcycles");
  await selector.selectOption("ai-technology");
  await page.getByRole("button", { name: "Confirm sector" }).click();
  await expect(page.getByText("Sector confirmed. Review the remaining requirements before finding ideas.")).toBeVisible();
  await expect(notice(page)).toContainText("audience");
  await expect(page.getByRole("link", { name: "Find ideas", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Run Discovery" })).toBeDisabled();
});
