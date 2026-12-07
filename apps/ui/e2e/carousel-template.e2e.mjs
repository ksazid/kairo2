import { test, expect } from "@playwright/test";

const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189";
const path = "/content/campaign-ai/asset-ai?brand=brand-1";
const browserSession = { name: "kairo_access_token", value: "e2e-token", url: app };

for (const editorial of [false, true]) {
  test(editorial ? "Editorial Cards requires selection and remains on the saved draft" : "Classic is selected initially and stays the default", async ({ page, context, request }) => {
    await request.post(`${stub}/__e2e/reset`);
    await request.post(`${stub}/__e2e/carousel-template`);
    await context.addCookies([browserSession]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const studio = page.getByRole("region", { name: "Carousel Studio" });
    await expect(studio.getByRole("radio", { name: "Classic (default)" })).toBeChecked();
    await expect(studio.getByRole("radio", { name: "Editorial Cards" })).not.toBeChecked();
    if (editorial) await studio.getByRole("radio", { name: "Editorial Cards" }).check();
    await studio.getByRole("button", { name: "Start carousel slides", exact: true }).click();
    const label = `Template: ${editorial ? "Editorial Cards" : "Classic"}`;
    await expect(studio.getByText(label, { exact: true })).toBeVisible();
    await page.reload();
    await expect(studio.getByText(label, { exact: true })).toBeVisible();
    await expect(studio.getByRole("radio")).toHaveCount(0);
    expect(await (await request.get(`${stub}/__e2e/carousel-template`)).json())
      .toEqual({ templateId: editorial ? "kairo-editorial-v1" : "kairo-brand", commands: 0 });
  });
}


test("Editorial Cards lets a user save and remove a private Brand photo", async ({ page, context, request }) => {
  await request.post(`${stub}/__e2e/reset`);
  await request.post(`${stub}/__e2e/carousel-template`, { data: { photo: true } });
  await context.addCookies([browserSession]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const studio = page.getByRole("region", { name: "Carousel Studio" });
  await studio.getByRole("radio", { name: "Editorial Cards" }).check();
  await studio.getByRole("button", { name: "Start carousel slides", exact: true }).click();
  await studio.getByRole("button", { name: "Choose photo for slide 1" }).click();
  await studio.getByLabel("Choose from Brand media").selectOption({ label: "workflows.png" });
  await studio.getByRole("button", { name: "Use photo for slide 1" }).click();
  await expect(studio.getByText("Photo attached", { exact: true })).toBeVisible();
  await page.reload();
  await expect(studio.getByText("Photo attached", { exact: true })).toBeVisible();
  await studio.getByRole("button", { name: "Remove photo from slide 1" }).click();
  await expect(studio.getByText("Photo attached", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(studio.getByRole("button", { name: "Choose photo for slide 1" })).toBeVisible();
  expect(await (await request.get(`${stub}/__e2e/carousel-template`)).json())
    .toEqual({ templateId: "kairo-editorial-v1", commands: 0 });
});
