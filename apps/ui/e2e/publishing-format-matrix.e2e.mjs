import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const content = "/content/campaign-ai/asset-ai?brand=brand-1";
const fixture = `${api}/__e2e/publishing-format-matrix`;

test.beforeEach(async ({ context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

test("native Reel Publish now sends native reel format instead of generic video", async ({ page, request }) => {
  await request.post(fixture, { data: { channel: "instagram", format: "reel", capabilities: ["publish-reel"] } });
  await page.goto(content);
  const controls = page.getByRole("region", { name: "Approval actions" });
  await expect(controls.getByRole("button", { name: "Publish now" })).toBeEnabled();
  await controls.getByRole("button", { name: "Publish now" }).click();
  const confirmation = page.getByRole("dialog", { name: "Publish now?" });
  await expect(confirmation.getByText("Reel", { exact: true })).toBeVisible();
  await confirmation.getByRole("button", { name: "Confirm publish" }).click();
  await expect(controls).toContainText(/Queued|Published/);
  expect(await (await request.get(fixture)).json()).toEqual(["reel"]);
});

test("unsupported Facebook carousel shows a reason even with stale account capabilities", async ({ page, request }) => {
  await request.post(fixture, { data: { channel: "facebook", format: "carousel", capabilities: ["publish-carousel"] } });
  await page.goto(content);
  const reason = "Kairo supports text and single images for Facebook publishing, not this format.";
  await expect(page.getByLabel("Required changes").getByText(reason, { exact: true })).toBeVisible();
  await expect(page.getByLabel("Next step").getByText(reason, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Schedule", exact: true })).toBeDisabled();
  expect(await (await request.get(fixture)).json()).toEqual([]);
});

test("approved carousel restores the exact signed slides after reload without reopening Studio", async ({ page, request }) => {
  await request.post(fixture, { data: { channel: "instagram", format: "carousel", capabilities: ["publish-carousel"] } });
  const render = "render-approved";
  let version = "version-ai-1";
  let requestedRender;
  await page.route("**/api/content/carousel?*", route => {
    requestedRender = new URL(route.request().url()).searchParams.get("approvedRenderVersionId");
    return route.fulfill({ json: {
    contentVersionId: version, renderVersionId: render, status: "approved",
    slides: [1, 2, 3].map(n => ({ renderedUrl: `https://cdn.kairo.test/card-${n}.jpg` })),
    } });
  });
  await page.route("https://cdn.kairo.test/**", route => route.fulfill({ contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#222"/></svg>',
  }));
  await page.goto(content);
  await page.reload();
  const preview = page.getByRole("article", { name: "Instagram Carousel preview" });
  await expect(preview.getByRole("img", { name: /card 1/ })).toHaveAttribute("src", "https://cdn.kairo.test/card-1.jpg");
  await preview.getByRole("button", { name: "Next card" }).click();
  await preview.getByRole("button", { name: "Next card" }).click();
  await expect(preview.getByRole("img", { name: /card 3/ })).toHaveAttribute("src", "https://cdn.kairo.test/card-3.jpg");
  await expect(preview.getByText("3/3", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cards (3)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start carousel slides" })).toHaveCount(0);
  await expect(page.getByText("Production media is missing.", { exact: false })).toHaveCount(0);
  version = "stale-version";
  await page.reload();
  await expect(preview.getByText("Approved slides preview unavailable. The publishing status below is unchanged.", { exact: true })).toBeVisible();
  await expect(preview.getByRole("img", { name: /card/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeDisabled();
  expect(await (await request.get(fixture)).json()).toEqual([]);
  version = "version-ai-1";
  await request.post(fixture, { data: { channel: "instagram", format: "carousel",
    capabilities: ["publish-carousel"], status: "published", approvedRenderVersionId: render } });
  await page.reload();
  await expect(page.getByRole("link", { name: "View on Instagram" })).toHaveAttribute("href", "https://www.instagram.com/p/E2ECarouselReceipt/");
  await expect(preview.getByRole("img", { name: /card 1/ })).toHaveAttribute("src", "https://cdn.kairo.test/card-1.jpg");
  expect(requestedRender).toBe(render);
});

test("Calendar schedules an approved native Reel with publish-reel only", async ({ page, request }) => {
  await request.post(fixture, { data: { channel: "instagram", format: "reel", capabilities: ["publish-reel"] } });
  let releaseHydration;
  const hydration = new Promise(resolve => { releaseHydration = resolve; });
  await page.route(/\/_next\/static\/chunks\/.*\.js(?:\?|$)/, async route => {
    await hydration;
    await route.continue();
  });
  const reel = page.getByRole("button", { name: /Instagram AI workflows your team can use this week Reel/ });
  try {
    await page.goto("/calendar?brand=brand-1", { waitUntil: "commit" });
    await expect(reel).toBeDisabled();
  } finally {
    releaseHydration();
  }
  await expect(reel).toBeEnabled();
  await reel.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Approved destination:", { exact: false })).toBeVisible();
  await dialog.getByRole("textbox", { name: "Date", exact: true }).fill("2099-12-10");
  await dialog.getByRole("textbox", { name: "Time", exact: true }).fill("18:00");
  const write = page.waitForResponse(response => response.url().endsWith("/api/calendar/action") && response.request().method() === "POST");
  await dialog.getByRole("button", { name: "Save schedule", exact: true }).click();
  expect((await write).ok()).toBe(true);
  expect(await (await request.get(fixture)).json()).toEqual(["reel"]);
});

test("approved Instagram version in an unsupported format offers a corrected copy instead of a dead end", async ({ page, request }) => {
  await request.post(fixture, { data: { channel: "instagram", format: "text", capabilities: ["publish-image"] } });
  await page.goto(content);
  const reason = "Kairo supports images, image carousels, and Reels for Instagram publishing, not this format.";
  await expect(page.getByLabel("Next step").getByText(reason, { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Schedule", exact: true })).toBeDisabled();
  const recovery = page.getByLabel("Publishing recovery");
  await expect(recovery.getByRole("heading", { name: "This version cannot be published as saved" })).toBeVisible();
  await recovery.getByRole("button", { name: "Create corrected copy" }).click();
  await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-draft-1\?brand=brand-1/);
  await expect(page.getByRole("button", { name: "Approve & Lock" })).toBeVisible();
  expect(await (await request.get(fixture)).json()).toEqual([]);
});
