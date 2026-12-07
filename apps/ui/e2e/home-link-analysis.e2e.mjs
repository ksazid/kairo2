import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";

test("Home shows what it read and withholds creation for unreadable links", async ({ context, page, request }) => {
  await request.post(`${stub}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const field = page.getByRole("textbox", { name: "Viral content URL" });
  const button = page.getByRole("button", { name: "Analyse link", exact: true });
  const panel = field.locator("xpath=ancestor::section[1]");
  await field.fill("https://example.com/guide");
  await button.click();
  await expect(panel.getByText("Compare the light before changing the camera settings.")).toBeVisible();
  await expect(panel.getByRole("link", { name: "example.com" })).toHaveAttribute("href", "https://example.com/guide");
  await expect(panel.getByRole("button", { name: "Create with Kairo" })).toBeVisible();
  await field.fill("https://www.instagram.com/p/locked");
  await expect(panel.getByRole("button", { name: "Create with Kairo" })).toHaveCount(0);
  await button.click();
  await expect(panel.getByText("Kairo couldn’t read this Instagram post.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Create with Kairo" })).toHaveCount(0);
  await field.fill("https://www.instagram.com/p/");
  await button.click();
  await expect(panel.getByText(/paste a direct Instagram post/i)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Create with Kairo" })).toHaveCount(0);
  await field.fill("not-a-link");
  await button.click();
  await expect(panel.getByRole("alert")).toContainText("Use a public http(s) link");
  await expect(panel.getByRole("button", { name: "Create with Kairo" })).toHaveCount(0);
});
