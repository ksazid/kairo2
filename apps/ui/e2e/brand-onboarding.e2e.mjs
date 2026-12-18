import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const publicUrl = "https://example.com/brand";
const result = page => page.getByRole("region", { name: "Brand setup result" });

test.beforeEach(async ({ request, context }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

async function openBrandResult(page) {
  await expect(page).toHaveURL(/\/setup\?brand=brand-2&setup=created(-needs-enrichment)?$/);
  await expect(page.getByRole("heading", { name: "Set up Studio North", exact: true })).toBeVisible();
  const setup = new URL(page.url()).searchParams.get("setup");
  await page.goto(`/brand?brand=brand-2&setup=${setup}`);
}
async function submit(page, button) {
  await button.click();
  await openBrandResult(page);
}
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
  await openBrandResult(page);
  await expect(result(page)).toContainText("Studio North was added.");
  const state = await (await request.get(`${api}/__e2e/onboarding`)).json();
  expect(state.creates).toBe(1);
  await page.reload();
  await expect(result(page)).toContainText("Studio North was added.");
  await page.getByRole("tab", { name: "Brand sources", exact: true }).click();
  await expect(page.getByRole("tabpanel", { name: "Brand sources", exact: true }).getByRole("link", { name: /example.com/ })).toHaveAttribute("href", publicUrl);
  const writes = [];
  page.on("request", req => { if (req.method() === "POST") writes.push(req.url()); });
  await result(page).getByRole("link", { name: "Go to Ideas", exact: true }).click();
  await expect(page).toHaveURL(/\/discover\?brand=brand-2$/);
  expect(writes).toEqual([]);
});

test("incomplete sector opens the existing editor in one keyboard action", async ({ page, request }) => {
  await request.post(`${api}/__e2e/onboarding`, { data: { mode: "sector" } });
  await submit(page, await fill(page));
  const next = result(page).getByRole("link", { name: "Review one thing" });
  await next.press("Enter");
  await expect(page.getByRole("combobox", { name: "Edit Brand sector" })).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Edit Brand sector" })).toHaveValue("ai-technology");
});

for (const mode of ["partial", "partial-stored"]) {
  test(`an unavailable analysis preserves the saved Brand and source context (${mode})`, async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await request.post(`${api}/__e2e/onboarding`, { data: { mode } });
    await submit(page, await fill(page));
    await expect(result(page)).toContainText("Studio North was added.");
    await expect(result(page)).toContainText("could not finish analysing your link");
    await result(page).getByRole("link", { name: "Review brand sources", exact: true }).click();
    const sources = page.getByRole("tabpanel", { name: "Brand sources", exact: true });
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
    await submit(page, await fill(page));
    await expect(result(page)).toContainText("could not finish analysing");
    await result(page).getByRole("link", { name: "Review brand sources", exact: true }).click();
    const sources = page.getByRole("tabpanel", { name: "Brand sources", exact: true });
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
      await expect(result(page)).toContainText(outcome === "ready" ? "ready to look for ideas" : "Add or confirm audience before finding ideas.");
    }
    await page.reload();
    await expect(result(page)).toContainText(outcome === "ready" ? "ready to look for ideas"
      : outcome === "needs DNA" ? "Add or confirm audience before finding ideas." : "could not finish analysing");
    expect((await (await request.get(`${api}/__e2e/onboarding`)).json()).creates).toBe(1);
    if (outcome === "ready") {
      const writes = [];
      page.on("request", req => { if (req.method() === "POST") writes.push(req.url()); });
      await result(page).getByRole("link", { name: "Go to Ideas", exact: true }).click();
      await expect(page).toHaveURL(/\/discover\?brand=brand-2$/);
      expect(writes).toEqual([]);
    } else {
      await expect(result(page).getByRole("link", { name: "Go to Ideas", exact: true })).toHaveCount(0);
    }
  });
}

for (const viewport of [{ width: 1360, height: 900 }, { width: 390, height: 844 }]) {
  test(`one new Brand reaches a confirmed publish receipt at ${viewport.width}px`, async ({ page, request }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    expect((await request.post(`${api}/__e2e/onboarding`, { data: { mode: "journey" } })).ok()).toBe(true);
    const ledger = async () => (await request.get(`${api}/__e2e/publish-state`)).json();
    const providerStatus = async (status) => expect((await request.post(`${api}/__e2e/publish-state`, { data: { status } })).ok()).toBe(true);
    const topic = "AI workflows your team can use this week";

    await test.step("Add one Brand and retain its starting source", async () => {
      await submit(page, await fill(page));
      await expect(result(page)).toContainText("Studio North was added.");
      await page.reload();
      await expect(result(page)).toContainText("Studio North was added.");
      await page.getByRole("tab", { name: "Brand sources", exact: true }).click();
      await expect(page.getByRole("tabpanel", { name: "Brand sources", exact: true }).getByRole("link", { name: /example.com/ })).toHaveAttribute("href", publicUrl);
      expect((await (await request.get(`${api}/__e2e/onboarding`)).json()).creates).toBe(1);
    });

    await test.step("Find an idea for this Brand and make a private draft", async () => {
      await result(page).getByRole("link", { name: "Go to Ideas", exact: true }).click();
      await expect(page).toHaveURL(/\/discover\?brand=brand-2$/);
      await page.getByRole("button", { name: "Find new ideas" }).click();
      const idea = page.getByRole("row").filter({ hasText: topic });
      await expect(idea).toBeVisible();
      await idea.getByRole("link", { name: "Preview", exact: true }).click();
      await expect(page).toHaveURL(/\/discover\/opp-ai\?brand=brand-2$/);
      await page.getByRole("button", { name: "Create draft", exact: true }).click();
      await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-ai\?brand=brand-2$/);
      await expect(page.getByLabel("Content caption")).toHaveValue("Five practical AI workflows your operations team can use this week.");
      expect((await ledger()).requests).toHaveLength(0);
    });

    const controls = page.getByRole("region", { name: "Approval actions" });
    const opener = controls.getByRole("button", { name: "Publish now", exact: true });
    const confirmation = page.getByRole("dialog", { name: "Publish now?" });
    const receiptUrl = "https://www.instagram.com/p/E2EPublishReceipt/";
    await test.step("Review and lock the draft, with no publishing side effect", async () => {
      await expect(opener).toHaveCount(0);
      await page.getByRole("button", { name: "Check readiness", exact: true }).click();
      await controls.getByRole("button", { name: "Approve & Lock", exact: true }).click();
      await expect(controls.getByRole("button", { name: "Approved & Locked", exact: true })).toBeVisible();
      await page.reload();
      await expect(opener).toBeEnabled();
      expect((await ledger()).requests).toHaveLength(0);
      await opener.click();
      await expect(confirmation.getByText("Studio North Instagram · Instagram", { exact: true })).toBeVisible();
      await confirmation.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(confirmation).toHaveCount(0);
      expect((await ledger()).requests).toHaveLength(0);
    });

    await test.step("Submit once; verify the simulated receipt, reload, and check Brand scope", async () => {
      await providerStatus("scheduled");
      await opener.click();
      await confirmation.getByRole("button", { name: "Confirm publish", exact: true }).click();
      await expect(controls.getByText("Queued for publishing", { exact: true })).toBeVisible();
      const receipt = controls.getByRole("link", { name: "View on Instagram", exact: true });
      await expect(receipt).toHaveCount(0);
      await providerStatus("published");
      await expect(receipt).toHaveAttribute("href", receiptUrl, { timeout: 14_000 });
      await page.reload();
      await expect(receipt).toHaveAttribute("href", receiptUrl);
      const data = await ledger();
      expect(data.requests).toEqual([expect.objectContaining({ expectedVersion: 1, channelAccountId: "channel-journey-instagram", contentType: "carousel" })]);
      expect(data.commands).toEqual([expect.objectContaining({ versionId: "version-ai-1", status: "published", publishedUrl: receiptUrl })]);
      await page.goto("/content?brand=brand-1");
      await expect(page.getByRole("heading", { name: "Posts", exact: true })).toBeVisible();
      await expect(page.getByText(topic, { exact: true })).toHaveCount(0);
    });
  });
}
