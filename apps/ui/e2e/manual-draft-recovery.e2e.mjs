import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aM5cAAAAASUVORK5CYII=", "base64");

test("Home does not accept idea text before the client is ready", async ({ browser, request }) => {
  await request.post(`${api}/__e2e/reset`);
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: "http://127.0.0.1:4173" });
  try {
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    const page = await context.newPage();
    await page.goto("/?brand=brand-1");
    await expect(page.getByRole("textbox", { name: "Idea title", exact: true })).toBeDisabled();
    await expect(page.getByRole("textbox", { name: "Idea direction", exact: true })).toBeDisabled();
  } finally { await context.close(); }
});

test("an owner can save caption, intent, and artwork during AI downtime without duplicate drafts", async ({ page, context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await request.post(`${api}/__e2e/creation-busy`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/?brand=brand-1");
  await page.getByRole("textbox", { name: "Idea title", exact: true }).fill("Buying used");
  await page.getByRole("textbox", { name: "Idea direction", exact: true }).fill("Ask for dated service receipts.");
  await page.getByRole("button", { name: "Create idea", exact: true }).click();
  await expect(page.getByText("Kairo’s AI provider is temporarily busy.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Write a draft without AI", exact: true }).click();
  const draft = page.getByRole("region", { name: "Write a draft without AI", exact: true });
  await expect(draft.getByLabel("Draft title")).toHaveValue("Buying used");
  await expect(draft.getByLabel("Editorial intent (optional)")).toHaveValue("Ask for dated service receipts.");
  await draft.getByLabel("Caption", { exact: true }).fill("Ask for dated receipts before paying a deposit.");
  await draft.getByLabel("Artwork (optional)").setInputFiles({ name: "qa-artwork.png", mimeType: "image/png", buffer: png });
  await draft.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(draft.getByRole("alert")).toContainText("could not confirm the save");
  await expect(draft.getByLabel("Caption", { exact: true })).toHaveValue("Ask for dated receipts before paying a deposit.");
  await expect(draft.getByText("qa-artwork.png", { exact: true })).toBeVisible();
  await draft.getByRole("button", { name: "Check or retry the same save" }).click();
  await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-ai\?brand=brand-1/);
  const state = await (await request.get(`${api}/__e2e/manual-draft-state`)).json();
  expect(state.attempts).toHaveLength(2);
  expect(new Set(state.attempts).size).toBe(1);
  expect(state.draft).toMatchObject({ title: "Buying used", caption: "Ask for dated receipts before paying a deposit.", intent: "Ask for dated service receipts.", mediaAssetIds: [expect.any(String)] });
  expect(state.commands).toBe(0);
});

test("the browser can recover the same AI creation after losing the status and reloading", async ({ page, context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await request.post(`${api}/__e2e/creation-resume`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/?brand=brand-1");
  await page.getByRole("textbox", { name: "Idea title", exact: true }).fill("Save my progress");
  await page.getByRole("textbox", { name: "Idea direction", exact: true }).fill("Explain why to keep service receipts.");
  await page.getByRole("button", { name: "Create idea", exact: true }).click();
  await expect(page.getByText("The creation status could not be checked.", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Check latest AI creation", exact: true }).click();
  await expect(page.getByRole("link", { name: "Open finished draft", exact: true })).toBeVisible();
  expect(await (await request.get(`${api}/__e2e/creation-resume`)).json()).toEqual({ posts: 1 });
});


test("a manual carousel can select campaign evidence and start slides without publishing", async ({ page, context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/?brand=brand-1");
  await page.getByRole("button", { name: "Write a draft without AI" }).click();
  const draft = page.getByRole("region", { name: "Write a draft without AI" });
  await draft.getByLabel("Format", { exact: true }).selectOption("carousel");
  await expect(draft.getByText("Without one you can save the caption", { exact: false })).toBeVisible();
  await draft.getByLabel("Draft title").fill("Practical workflows");
  await draft.getByLabel("Caption", { exact: true }).fill("The documented workflow has a review step.");
  await draft.getByLabel("Supporting claim").selectOption({ label: "AI Workflow Education: The documented workflow has a review step." });
  await expect(draft.getByRole("link", { name: "Workflow documentation" })).toHaveAttribute("href", "https://example.com/workflow");
  await draft.getByRole("button", { name: "Save draft", exact: true }).click();
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await studio.getByRole("button", { name: "Start carousel slides" }).click();
  await expect(studio.getByLabel("Slide 1 headline")).toBeVisible();
  await page.reload();
  await expect(studio.getByLabel("Slide 1 headline")).toBeVisible();
  const state = await (await request.get(`${api}/__e2e/manual-draft-state`)).json();
  expect(state.draft).toMatchObject({ sourceCampaignId: "campaign-ai", claimId: "current-workflow-claim", mediaAssetIds: [] });
  expect(state.commands).toBe(0);
});

test("a caption-only carousel explains its blocker and offers a sourced copy", async ({ page, context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/?brand=brand-1");
  await page.getByRole("button", { name: "Write a draft without AI" }).click();
  const draft = page.getByRole("region", { name: "Write a draft without AI" });
  await draft.getByLabel("Format", { exact: true }).selectOption("carousel");
  await draft.getByLabel("Draft title").fill("Practical workflows");
  await draft.getByLabel("Caption", { exact: true }).fill("Keep this caption.");
  await draft.getByRole("button", { name: "Save caption only" }).click();
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await expect(studio.getByText("The original draft stays here.", { exact: false })).toBeVisible();
  await expect(studio.getByRole("button", { name: "Start carousel slides" })).toHaveCount(0);
  await studio.getByRole("button", { name: "Create sourced copy" }).click();
  await expect(studio.getByLabel("Caption", { exact: true })).toHaveValue("Keep this caption.");
  await expect(studio.getByRole("button", { name: "Save draft", exact: true })).toBeDisabled();
  expect((await (await request.get(`${api}/__e2e/manual-draft-state`)).json()).commands).toBe(0);
});
