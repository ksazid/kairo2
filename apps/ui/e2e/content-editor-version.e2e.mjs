import { test, expect } from "@playwright/test";

const appUrl = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";
const path = "/content/campaign-ai/asset-ai?brand=brand-1";
const auth = { name: "kairo_access_token", value: "e2e-token", url: appUrl };
const readiness = page => page.getByRole("button", { name: "Check readiness", exact: true });
const approve = page => page.getByRole("button", { name: "Approve & Lock", exact: true });
const caption = page => page.getByLabel("Content caption");

test.beforeEach(async ({ context, request }) => {
  await request.post(`${stub}/__e2e/reset`);
  await request.post(`${stub}/__e2e/media-draft`);
  await context.addCookies([auth]);
});

test("attachment switches media and version before readiness; an unsaved caption survives", async ({ page, request }) => {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "AI workflows your team can use this week", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  const localCaption = "A useful guide worth keeping for your team's next planning session.";
  await expect(caption(page)).toBeEnabled();
  await caption(page).fill(localCaption);
  await expect(caption(page)).toHaveValue(localCaption);
  await page.getByLabel("Upload an approved image").setInputFiles({
    name: "workflows.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOksAAAAASUVORK5CYII=", "base64")
  });
  const button = page.getByRole("button", { name: "Attach 1 image", exact: true });
  await expect(button).toBeEnabled();
  let release;
  let observed;
  const entered = new Promise((resolve) => { observed = resolve; });
  const hold = new Promise((resolve) => { release = resolve; });
  await page.route("**/api/content/snapshot?**", async route => { observed(); await hold; await route.continue(); }, { times: 1 });
  await button.click();
  await entered;
  await expect(readiness(page)).toBeDisabled();
  await expect(approve(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Saving…", exact: true })).toBeDisabled();
  release();
  await expect(page.getByText("Production media attached as a new version.", { exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("img", { name: "AI workflows your team can use this week", exact: true }))
    .toHaveAttribute("src", "/malta-drive.webp");
  await expect(caption(page)).toHaveValue(localCaption);
  await expect(readiness(page)).toBeDisabled();

  await expect(page.getByRole("button", { name: "Save version", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Save version", exact: true }).click();
  // Exact current notice copy (stronger than the old substring check).
  await expect(page.getByText(
    "Version 3 saved. Readiness resets for this new version — check readiness again before approving.",
    { exact: true },
  )).toBeVisible({ timeout: 20_000 });
  await expect(readiness(page)).toBeEnabled();
  const reviewed = page.waitForRequest(r => r.url().endsWith("/api/content/action") && r.postDataJSON()?.action === "review");
  await readiness(page).click();
  expect((await reviewed).postDataJSON().expectedVersion).toBe(3);
  await expect(approve(page)).toBeEnabled();
  await approve(page).click();
  await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeVisible();
  const state = await (await request.get(`${stub}/__e2e/editor-state`)).json();
  expect(state.approval.versionId).toBe("version-ai-3");
  expect(state.version.content).toContain(localCaption);
  await page.reload();
  await expect(page.getByRole("heading", { name: "AI workflows your team can use this week", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Approved & Locked", exact: true })).toBeVisible();
  await expect(caption(page)).toHaveValue(localCaption);
});

test("a stale review cannot approve another tab's version and recovery keeps unsaved text", async ({ page, browser, request }) => {
  const other = await browser.newContext();
  try {
    await other.addCookies([auth]);
    const second = await other.newPage();
    await page.goto(path);
    await readiness(page).click();
    await expect(approve(page)).toBeEnabled();
    await second.goto(appUrl + path);
    const freshCaption = "The second editor saved a new angle for this week's content.";
    await caption(second).fill(freshCaption);
    await second.getByRole("button", { name: "Save version" }).click();
    await expect(second.getByText("Version 2 saved.")).toBeVisible();
    await approve(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "changed in another tab" })).toBeVisible();
    await expect(approve(page)).toBeDisabled();

    const unsaved = "Keep this independent draft until I decide whether to save it.";
    await caption(page).fill(unsaved);
    await page.getByRole("button", { name: "Load latest version" }).click();
    await expect(page.getByText(/Your unsaved caption was kept/)).toBeVisible();
    await expect(caption(page)).toHaveValue(unsaved);
    await expect(approve(page)).toBeDisabled();
    await expect(readiness(page)).toBeDisabled();
    let state = await (await request.get(`${stub}/__e2e/editor-state`)).json();
    expect(state.version.content).toContain(freshCaption);
    expect(state.approval).toBeNull();

    await page.getByRole("button", { name: "Save version" }).click();
    await expect(page.getByText("Version 3 saved.")).toBeVisible();
    await readiness(page).click();
    await expect(approve(page)).toBeEnabled();
    await approve(page).click();
    await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeVisible();
    state = await (await request.get(`${stub}/__e2e/editor-state`)).json();
    expect(state.approval.versionId).toBe("version-ai-3");
    expect(state.version.content).toContain(unsaved);
  } finally { await other.close(); }
});

test("rejects generated artwork without losing the caption or requiring manual upload", async ({ page, request }) => {
  await page.goto(path);
  const generate = page.getByRole("button", { name: "Generate image", exact: true });
  const remove = page.getByRole("button", { name: "Remove image from draft", exact: true });
  await expect(generate).toBeEnabled();
  await generate.click();
  await expect(remove).toBeEnabled();
  const privateCaption = await caption(page).inputValue();
  const generated = (await (await request.get(`${stub}/__e2e/editor-state`)).json()).version;
  expect(generated.libraryAssetRefs[0].libraryAssetId).toBe("generated-fixture-2");
  await remove.click();
  await expect(page.getByRole("status").filter({ hasText: "Image removed from this draft" })).toBeVisible();
  await expect(caption(page)).toHaveValue(privateCaption);
  await page.reload();
  await expect(generate).toBeEnabled();
  await expect(approve(page)).toBeDisabled();
  await expect(caption(page)).toHaveValue(privateCaption);
  await generate.click();
  await expect(remove).toBeEnabled();
  const latest = await (await request.get(`${stub}/__e2e/editor-state`)).json();
  expect(latest.version.libraryAssetRefs[0].libraryAssetId).toBe("generated-fixture-4");
  expect(latest.approval).toBeNull();
});


test("caption tools are honest local edits and More ideas opens real Discovery", async ({ page }) => {
  await page.goto(path);
  const local = "My new first sentence. Keep the second sentence for now.";
  await caption(page).fill(local);
  await page.getByRole("button", { name: "Keep first sentence" }).click();
  await expect(caption(page)).toHaveValue("My new first sentence.");
  await expect(page.getByRole("status").filter({ hasText: "Save version to keep the change" })).toBeVisible();
  const link = page.getByRole("link", { name: "Explore more ideas" });
  await expect(link).toHaveAttribute("href", "/discover?brand=brand-1");
  const opened = page.context().waitForEvent("page");
  await link.click();
  const discover = await opened;
  await expect(discover).toHaveURL(/\/discover\?brand=brand-1$/);
  await expect(caption(page)).toHaveValue("My new first sentence.");
});
