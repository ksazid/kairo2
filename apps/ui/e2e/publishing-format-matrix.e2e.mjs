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
  page.once("dialog", dialog => dialog.accept());
  await controls.getByRole("button", { name: "Publish now" }).click();
  await expect(controls).toContainText(/Queued|Published/);
  expect(await (await request.get(fixture)).json()).toEqual(["reel"]);
});

test("unsupported Facebook carousel shows a reason even with stale account capabilities", async ({ page, request }) => {
  await request.post(fixture, { data: { channel: "facebook", format: "carousel", capabilities: ["publish-carousel"] } });
  await page.goto(content);
  await expect(page.getByText("Kairo supports text and single images for Facebook publishing, not this format.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Schedule", exact: true })).toBeDisabled();
  expect(await (await request.get(fixture)).json()).toEqual([]);
});
