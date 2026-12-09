import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const app = "http://127.0.0.1:4173";
const draftPath = "/content/campaign-ai/asset-ai?brand=brand-1";
const editorState = async request => (await request.get(`${api}/__e2e/editor-state`)).json();

for (const width of [390, 1366]) {
  test(`Content Preview navigation keeps the same brand without writing at ${width}px`, async ({ page, context, request }) => {
    expect((await request.post(`${api}/__e2e/reset`)).ok()).toBe(true);
    expect((await request.post(`${api}/__e2e/media-draft`)).ok()).toBe(true);
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(draftPath);

    const caption = page.getByLabel("Content caption", { exact: true });
    const savedCaption = await caption.inputValue();
    const before = await editorState(request);
    const writes = [];
    context.on("request", req => {
      if (new URL(req.url()).origin === app && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) writes.push(req.method());
    });

    await caption.fill("Unsaved text for navigation fixture");
    const explore = page.getByRole("link", { name: "Explore more ideas (opens in a new tab)", exact: true });
    await expect(explore).toHaveAttribute("href", "/discover?brand=brand-1");
    const popupPromise = page.waitForEvent("popup");
    await explore.press("Enter");
    const discover = await popupPromise;
    await expect(discover).toHaveURL(`${app}/discover?brand=brand-1`);
    await expect(discover.getByRole("heading", { name: "Discover", exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${app}${draftPath}`);
    await expect(caption).toHaveValue("Unsaved text for navigation fixture");
    await discover.close();

    const back = page.locator("a.content-preview-back");
    await expect(back).toHaveText("Back to Content");
    await back.press("Enter");
    await expect(page).toHaveURL(`${app}/content?brand=brand-1`);
    await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible();
    await page.goto(draftPath);
    await expect(caption).toHaveValue(savedCaption);
    expect(writes).toEqual([]);
    expect(await editorState(request)).toEqual(before);
    expect(await (await request.get(`${api}/__e2e/publish-state`)).json()).toMatchObject({ requests: [], commands: [] });
  });
}
