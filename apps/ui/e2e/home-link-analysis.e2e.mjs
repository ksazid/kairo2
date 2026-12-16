import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";

test("Home link opens the standard editor with the source retained, and invalid links are withheld", async ({ context, page, request }) => {
  await request.post(`${stub}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const field = page.getByRole("textbox", { name: "Public content link" });
  const button = page.getByRole("button", { name: "Check link", exact: true });
  const panel = field.locator("xpath=ancestor::section[1]");

  await field.fill("https://example.com/guide");
  await button.click();
  await expect(page).toHaveURL(/\/content\?brand=brand-1&create=reel&link=https%3A%2F%2Fexample\.com%2Fguide$/);
  await expect(page.getByLabel("Editorial intent (optional)")).toHaveValue("Source link: https://example.com/guide");
  await expect(page.getByLabel("Caption", { exact: true })).toHaveValue("");
  await expect(page.getByText("Nothing is scheduled or published.")).toBeVisible();

  await page.goto("/");
  await field.fill("https://www.instagram.com/p/");
  await button.click();
  await expect(panel.getByRole("alert")).toContainText(/paste a direct Instagram post/i);
  await expect(page).toHaveURL(/\/(\?brand=brand-1)?$/);

  await field.fill("not-a-link");
  await button.click();
  await expect(panel.getByRole("alert")).toContainText("Use a public http(s) link");
  await expect(page).toHaveURL(/\/(\?brand=brand-1)?$/);
});
