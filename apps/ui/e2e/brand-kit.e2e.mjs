import { test, expect } from "@playwright/test";

test("Brand Kit stands beside Brain and persists voice in the shared Brand DNA", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/settings?tab=workspace&brand=brand-1");
  await expect(page.getByRole("tab", { name: "Workspace", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Workspace details" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Brand identity" })).toHaveCount(0);

  const sidebar = page.getByRole("navigation", { name: "Primary navigation" });
  await expect(sidebar.getByRole("link", { name: "Brand", exact: true })).toBeVisible();
  // Brand Kit left the primary nav (#299); it is reached from Brand via
  // the Brand sections tabs, and its route still exists.
  await expect(sidebar.getByRole("link", { name: "Brand Kit", exact: true })).toHaveCount(0);
  await sidebar.getByRole("link", { name: "Brand", exact: true }).click();
  await expect(page).toHaveURL(/\/brand\?brand=brand-1$/);
  await expect(page.getByRole("heading", { name: "Brand voice & facts", exact: true })).toBeVisible();
  const sections = page.getByRole("navigation", { name: "Brand sections" });
  await expect(sections.getByRole("link", { name: "Facts & voice", exact: true }))
    .toHaveAttribute("href", "/brand?brand=brand-1");
  const lookAndPhotos = sections.getByRole("link", { name: "Look & photos", exact: true });
  await expect(lookAndPhotos).toHaveAttribute("href", "/brand-kit?brand=brand-1");
  await lookAndPhotos.click();
  await expect(page).toHaveURL(/\/brand-kit\?brand=brand-1$/);
  await expect(page.getByRole("heading", { name: "Brand Kit", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open Voice", exact: true }).click();
  await page.getByRole("button", { name: "Add Tone of voice", exact: true }).click();
  await page.getByRole("textbox", { name: "Tone of voice" }).fill("Direct and practical");
  await page.getByRole("button", { name: "Save and confirm" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tone of voice saved to your brand details." })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Open Voice", exact: true }).click();
  await expect(page.getByText("Direct and practical", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit Tone of voice", exact: true }).click();
  await page.getByRole("textbox", { name: "Tone of voice" }).fill("Short and practical");
  const save = page.waitForResponse(response => response.url().endsWith("/api/brain") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Save and confirm" }).click();
  expect((await save).request().postDataJSON()).toMatchObject({ brandId: "brand-1", fieldKey: "voice.tone", expectedVersion: 1 });
  await expect(page.getByText("Short and practical", { exact: true })).toBeVisible();

  await sidebar.getByRole("link", { name: "Brand", exact: true }).click();
  await expect(page).toHaveURL(/\/brand\?brand=brand-1$/);
  await page.getByRole("tab", { name: "Brand details" }).click();
  await expect(page.getByText("Short and practical", { exact: true })).toBeVisible();
});

test("the palette editor keeps invalid values out of the save path", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.goto("/brand-kit?brand=brand-1");
  await page.getByRole("button", { name: "Open Visuals", exact: true }).click();
  await page.getByRole("button", { name: "Add Color palette", exact: true }).click();
  const palette = page.getByRole("textbox", { name: "Color palette" });
  const save = page.getByRole("button", { name: "Save and confirm" });
  for (const invalid of ["#GGGGGG", "#123", "navy", "#111111, #222222, #333333, #444444"]) {
    await palette.fill(invalid);
    await expect(palette).toHaveAttribute("aria-invalid", "true");
    await expect(save).toBeDisabled();
    await expect(page.getByText(/^Enter one to three six-digit hex colors, for example/)).toBeVisible();
  }
  await palette.fill("#102030, #f8f8f8, #8840be");
  await expect(save).toBeEnabled();
  await expect(palette).toHaveAttribute("aria-invalid", "false");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add Color palette", exact: true })).toBeVisible();
  const invalidServerWrite = await page.request.post("/api/brain", { data: { action: "edit-field", brandId: "brand-1", fieldKey: "content.color-direction", section: "content-strategy", value: "#GGGGGG" } });
  expect(invalidServerWrite.status()).toBe(400);
  expect(await invalidServerWrite.json()).toMatchObject({ error: expect.stringContaining("six-digit hex colors") });
});

test("two tabs adding the same Brand Kit guidance cannot silently overwrite the first save", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  const second = await context.newPage();
  for (const [tab, value] of [[page, "First tab saved"], [second, "Second tab unsaved"]]) {
    await tab.goto("/brand-kit?brand=brand-1");
    await tab.getByRole("button", { name: "Open Voice", exact: true }).click();
    await tab.getByRole("button", { name: "Add Tone of voice", exact: true }).click();
    await tab.getByRole("textbox", { name: "Tone of voice" }).fill(value);
  }
  await page.getByRole("button", { name: "Save and confirm" }).click();
  await expect(page.getByText("Tone of voice saved to your brand details.")).toBeVisible();
  const pending = second.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/brain"));
  await second.getByRole("button", { name: "Save and confirm" }).click();
  expect((await pending).postDataJSON()).toMatchObject({ expectedVersion: 0 });
  await expect(second.getByRole("alert").filter({ hasText: "changed; reload and retry" })).toBeVisible();
  await expect(second.getByRole("textbox", { name: "Tone of voice" })).toHaveValue("Second tab unsaved");
  await page.reload();
  await page.getByRole("button", { name: "Open Voice", exact: true }).click();
  await expect(page.getByText("First tab saved", { exact: true })).toBeVisible();
});

test("Brand Kit Cancel discards keyboard edits without changing the saved Brand DNA", async ({ page, context, request }) => {
  const app = "http://127.0.0.1:4173";
  expect((await request.post("http://127.0.0.1:4189/__e2e/reset")).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/brand-kit?brand=brand-1");
  await page.getByRole("button", { name: "Open Voice", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Add Tone of voice", exact: true }).press("Enter");
  const field = page.getByRole("textbox", { name: "Tone of voice" });
  await field.fill("Confirmed tone for this brand");
  await page.getByRole("button", { name: "Save and confirm", exact: true }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Tone of voice saved to your brand details." })).toBeVisible();

  const writes = [];
  page.on("request", req => {
    if (new URL(req.url()).pathname === "/api/brain" && req.method() === "POST") writes.push(req);
  });
  await page.getByRole("button", { name: "Edit Tone of voice", exact: true }).press("Enter");
  await field.fill("Temporary edit that must disappear");
  await page.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
  await expect(field).toHaveCount(0);
  await expect(page.getByText("Confirmed tone for this brand", { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "Open Voice", exact: true }).press("Enter");
  await expect(page.getByText("Confirmed tone for this brand", { exact: true })).toBeVisible();
  await expect(page.getByText("Temporary edit that must disappear", { exact: true })).toHaveCount(0);
  expect(writes).toHaveLength(0);
});
