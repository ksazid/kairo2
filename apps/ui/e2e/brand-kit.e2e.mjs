import { test, expect } from "@playwright/test";

test("Brand Kit stands beside Brain and persists voice in the shared Brand DNA", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/settings?tab=workspace&brand=brand-1");
  await expect(page.getByRole("tab", { name: "Workspace", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Workspace details" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Brand identity" })).toHaveCount(0);

  const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(sidebar.getByRole("link", { name: "Brain", exact: true })).toBeVisible();
  await sidebar.getByRole("link", { name: "Brand Kit", exact: true }).click();
  await expect(page).toHaveURL(/\/brand-kit\?brand=brand-1$/);
  await page.getByRole("button", { name: "Open Voice", exact: true }).click();
  await page.getByRole("button", { name: "Add Tone of voice", exact: true }).click();
  await page.getByRole("textbox", { name: "Tone of voice" }).fill("Direct and practical");
  await page.getByRole("button", { name: "Save and confirm" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tone of voice saved to Brand DNA." })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Open Voice", exact: true }).click();
  await expect(page.getByText("Direct and practical", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit Tone of voice", exact: true }).click();
  await page.getByRole("textbox", { name: "Tone of voice" }).fill("Short and practical");
  const save = page.waitForResponse(response => response.url().endsWith("/api/brain") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save and confirm" }).click();
  expect((await save).request().postDataJSON()).toMatchObject({ brandId: "brand-1", fieldKey: "voice.tone", expectedVersion: 1 });
  await expect(page.getByText("Short and practical", { exact: true })).toBeVisible();

  await sidebar.getByRole("link", { name: "Brain", exact: true }).click();
  await page.getByRole("tab", { name: "Brand DNA" }).click();
  await expect(page.getByText("Short and practical", { exact: true })).toBeVisible();
});
