import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const api = "http://127.0.0.1:4189";
const insights = "/insights?brand=brand-1";
const measuredTitle = "AI workflows your team can use this week";
const beforeFix = process.env.KAIRO_QA_BASELINE === "1";

test.beforeEach(async ({ context, request }) => {
  expect((await request.post(`${api}/__e2e/reset`)).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

async function seedMeasuredPost(request) {
  expect((await request.post(`${api}/api/v1/brands/brand-1/simple-creations`, {
    data: { goal: "Prepare published content evidence" },
  })).ok()).toBe(true);
}

test("baseline reproduces unrelated travel demo and blank composer", async ({ page, request }) => {
  test.skip(!beforeFix, "Runs only on uncopied base application code");
  await seedMeasuredPost(request);
  await page.goto(insights);
  const link = page.getByRole("link", { name: "Create from insight", exact: true });
  const href = await link.getAttribute("href");
  expect(new URL(href, app).searchParams.get("title")).toBe("Create a save-worthy Malta travel guide");
  await link.press("Enter");
  await expect(page.getByLabel("Idea title", { exact: true })).toHaveValue("");
});

for (const width of [390, 1366]) {
  test(`measured post starts a same-brand editable idea without writing at ${width}px`, async ({ page, context, request }) => {
    test.skip(beforeFix, "Candidate behavior");
    await seedMeasuredPost(request);
    await page.setViewportSize({ width, height: 844 });
    const writes = [];
    context.on("request", req => {
      if (new URL(req.url()).origin === app && ["POST","PUT","PATCH","DELETE"].includes(req.method())) writes.push(req.method());
    });
    await page.goto(insights);
    const link = page.getByRole("link", { name: "Create from insight", exact: true });
    const href = await link.getAttribute("href");
    const destination = new URL(href, app);
    expect(destination.searchParams.get("brand")).toBe("brand-1");
    expect(destination.searchParams.get("insightVersion")).toBe("version-ai-1");
    expect(destination.searchParams.has("title")).toBe(false);
    await link.press("Enter");
    await expect(page).toHaveURL(destination.href);
    const idea = page.getByRole("region", { name: "Create your own idea" });
    await expect(idea.getByLabel("Idea title", { exact: true })).toHaveValue(measuredTitle);
    await expect(idea.getByLabel("Idea direction", { exact: true })).toHaveValue(/verify any claims/);
    await expect(idea.getByRole("button", { name: "Draft from idea", exact: true })).toBeEnabled();

    const edit = await request.post(`${api}/api/v1/brands/brand-1/campaigns/campaign-ai/assets/asset-ai/versions`, {
      data: { expectedVersion: 1, content: JSON.stringify({ caption: "Edited copy without its own collected metrics." }) },
    });
    expect(edit.ok()).toBe(true);
    await page.goto(insights);
    await expect(page.getByText("No matching insight", { exact: true })).toBeVisible();
    await expect(link).toHaveCount(0);
    await page.goto(destination.href);
    await expect(idea.getByLabel("Idea title", { exact: true })).toHaveValue("");
    await expect(page.getByText(/That insight no longer matches an available version/)).toBeVisible();

    expect((await request.post(`${api}/api/v1/workspaces/ws-1/brands`, { data: { brandName: "Preview Brand" } })).ok()).toBe(true);
    await page.goto("/insights?brand=brand-2");
    await expect(page.getByText("No matching insight", { exact: true })).toBeVisible();
    await expect(link).toHaveCount(0);
    destination.searchParams.set("brand", "brand-2");
    await page.goto(destination.href);
    await expect(idea.getByLabel("Idea title", { exact: true })).toHaveValue("");
    expect(writes).toEqual([]);
    expect(await (await request.get(`${api}/__e2e/publish-state`)).json()).toMatchObject({ requests: [], commands: [] });
  });
}
