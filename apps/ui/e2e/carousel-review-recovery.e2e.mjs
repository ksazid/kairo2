import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const api = "http://127.0.0.1:4189";
const path = "/content/campaign-ai/asset-ai?brand=brand-1";
const findings = page => page.getByRole("region", { name: "Required changes", exact: true });
const approve = page => page.getByRole("button", { name: "Approve & Lock", exact: true });
const studio = page => page.getByRole("region", { name: "Carousel Studio", exact: true });

test.beforeEach(async ({ request, context }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

function countWrites(page) {
  const writes = [];
  page.on("request", r => { if (r.method() === "POST") writes.push(r.url()); });
  return writes;
}

test("unrendered carousel directs keyboard users to slides without performing review", async ({ page, request }) => {
  await request.post(`${api}/__e2e/carousel-template`);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(path);
  const action = findings(page).getByRole("button", { name: "Open Carousel Studio", exact: true });
  await expect(findings(page)).toContainText("Start, render and approve the slides");
  await expect(approve(page)).toBeDisabled();
  const writes = countWrites(page);
  await action.press("Enter");
  await expect(studio(page).getByRole("heading", { name: "Carousel Studio", exact: true })).toBeFocused();
  await expect(studio(page).getByRole("button", { name: "Start carousel slides", exact: true })).toBeVisible();
  expect(writes).toEqual([]);
  await studio(page).getByRole("button", { name: "Start carousel slides", exact: true }).click();
  await expect(findings(page)).toContainText("Content approval is a separate step.");
  await expect(approve(page)).toBeDisabled();
  const ledger = await (await request.get(`${api}/__e2e/publish-state`)).json();
  expect(ledger).toMatchObject({ requests: [], commands: [] });
});

test("caption-only shortcut focuses the sourced-copy control and preserves original caption", async ({ page, request }) => {
  await page.goto("/?brand=brand-1");
  await page.getByRole("button", { name: "Write my own", exact: true }).click();
  const draft = page.getByRole("region", { name: "Write my own" });
  await draft.getByLabel("Format", { exact: true }).selectOption("carousel");
  await draft.getByLabel("Draft title").fill("A practical carousel");
  await draft.getByLabel("Caption", { exact: true }).fill("Keep this caption.");
  await draft.getByRole("button", { name: "Save caption only" }).click();
  const action = findings(page).getByRole("button", { name: "Choose a source", exact: true });
  await expect(action).toBeVisible();
  await expect(findings(page)).not.toContainText("Choose approved media from the Brand library");
  const writes = countWrites(page);
  await action.press("Enter");
  const copy = studio(page).getByRole("button", { name: "Create sourced copy", exact: true });
  await expect(copy).toBeFocused();
  await copy.press("Enter");
  await expect(studio(page).getByLabel("Caption", { exact: true })).toHaveValue("Keep this caption.");
  await expect(studio(page).getByRole("button", { name: "Save draft", exact: true })).toBeDisabled();
  await expect(approve(page)).toBeDisabled();
  expect(writes).toEqual([]);
  expect(await (await request.get(`${api}/__e2e/publish-state`)).json()).toMatchObject({ requests: [], commands: [] });
});

test("approved slides remove the obsolete fix link but still need an explicit readiness check", async ({ page, request }) => {
  await request.post(`${api}/__e2e/carousel-template`, { data: { reviewState: "approved-slides" } });
  await page.goto(path);
  await expect(findings(page)).toContainText("Slides are approved. Run readiness again");
  await expect(findings(page).getByRole("button", { name: "Open Carousel Studio" })).toHaveCount(0);
  await expect(approve(page)).toBeDisabled();
  const before = await (await request.get(`${api}/__e2e/editor-state`)).json();
  expect(before.review.status).toBe("revision-required");
  expect(before.approval).toBeNull();
  await page.getByRole("button", { name: "Check again", exact: true }).click();
  await expect(approve(page)).toBeEnabled();
  expect(await (await request.get(`${api}/__e2e/publish-state`)).json()).toMatchObject({ requests: [], commands: [] });
});

test("stale carousel evidence leads to recorded evidence guidance without implying a caption-only fix", async ({ page, request }) => {
  await request.post(`${api}/__e2e/carousel-template`, { data: { reviewState: "stale-evidence" } });
  await page.goto(path);
  await expect(findings(page).getByRole("link", { name: "Archived dealer fee list", exact: true })).toHaveAttribute("href", "https://example.com/archive");
  const writes = countWrites(page);
  await findings(page).getByRole("button", { name: "Review stale evidence", exact: true }).press("Enter");
  const stale = page.getByRole("region", { name: "Fix stale claim" });
  await expect(stale.getByRole("heading")).toBeFocused();
  await expect(stale).toContainText("changing the caption alone is not enough");
  await expect(approve(page)).toBeDisabled();
  expect(writes).toEqual([]);
});

test("approved slides from a different draft version never get a ready message", async ({ page, request }) => {
  await request.post(`${api}/__e2e/carousel-template`, { data: { reviewState: "other-version-slides" } });
  await page.goto(path);
  await expect(findings(page)).toContainText("Kairo could not check the slides.");
  await expect(findings(page)).not.toContainText("Slides are approved.");
  await expect(approve(page)).toBeDisabled();
});
