import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";

test("Brand Sources uses an accessible intake form and truthfully manages scoped refresh", async ({ page, context, request }) => {
  await request.post(stub + "/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
  await page.goto("/brand?brand=brand-1");
  await page.getByRole("tab", { name: "Brand sources", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Brand sources", exact: true });
  const button = panel.getByRole("button", { name: "Add source", exact: true });
  await button.click();
  const input = panel.getByRole("textbox", { name: "Public website or profile URL" });
  const save = panel.getByRole("button", { name: "Save source", exact: true });
  await expect(input).toBeFocused();
  await input.fill("ftp://example.com/unsupported");
  await save.click();
  await expect(panel.getByRole("alert")).toContainText("Enter a valid public HTTP(S) URL.");
  await input.fill("https://EXAMPLE.com:443/#section");
  await save.click();
  await expect(panel.getByRole("alert")).toContainText("already saved");
  await input.fill("https://unavailable.example/about");
  await save.click();
  await expect(panel.getByRole("status")).toContainText("Source saved, but Kairo could not analyze that page.");
  const inaccessible = panel.getByRole("article", { name: "unavailable.example" });
  await expect(inaccessible.getByRole("link")).toHaveAttribute("href", "https://unavailable.example/about");
  await inaccessible.getByRole("button", { name: "Pause unavailable.example" }).click();
  await expect(inaccessible.getByText("Enable to refresh", { exact: true })).toBeVisible();
  await expect(inaccessible.getByRole("button", { name: "Refresh unavailable.example" })).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: "Brand sources", exact: true }).click();
  await expect(inaccessible.getByText("Paused", { exact: true })).toBeVisible();
  await inaccessible.getByRole("button", { name: "Enable unavailable.example" }).click();
  await inaccessible.getByRole("button", { name: "Refresh unavailable.example" }).click();
  await expect(panel.getByRole("status")).toContainText("The saved source was not changed.");
  await panel.getByRole("button", { name: "Refresh Public website" }).click();
  await expect(panel.getByRole("status")).toContainText("Public website analyzed.");
});
