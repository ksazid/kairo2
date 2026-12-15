import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const app = "http://127.0.0.1:4173";
const steps = ["Reading site", "Learning your offer", "Saving your brand facts"];

function screenshotPath(testInfo, name) {
  return process.env.KAIRO_LOADER_SCREENSHOTS
    ? `${process.env.KAIRO_LOADER_SCREENSHOTS}/${name}`
    : testInfo.outputPath(name);
}

async function expectLoader(page, step = 1) {
  const progress = page.getByRole("progressbar", { name: "Learning your brand" });
  await expect(progress).toBeVisible();
  await expect(progress).toHaveAttribute("aria-valuemin", "0");
  await expect(progress).toHaveAttribute("aria-valuemax", "3");
  await expect(progress).toHaveAttribute("aria-valuenow", String(step));
  await expect(progress).toHaveAttribute("aria-valuetext", `${steps[step - 1]} — step ${step} of 3`);
  const list = page.locator(".brand-learning-steps");
  for (const name of steps) await expect(list.getByText(name, { exact: true })).toBeVisible();
  await expect(list.locator('[aria-current="step"]')).toContainText(steps[step - 1]);
  return progress;
}

test.beforeEach(async ({ request, context }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: app }]);
});

test("adding a brand shows the animated learning steps while the button is disabled", async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await request.post(`${api}/__e2e/onboarding`, { data: { mode: "ready" } });
  // Hold the server action open so the waiting state can be inspected.
  await page.route("**/brands/new*", async route => {
    if (route.request().method() === "POST") await new Promise(resolve => setTimeout(resolve, 4_000));
    await route.continue();
  });
  await page.goto("/brands/new");
  await page.getByLabel("Brand name", { exact: true }).fill("Studio North");
  await page.getByLabel("Public website or profile URL", { exact: true }).fill("https://example.com/brand");
  await page.getByRole("button", { name: "Add brand", exact: true }).click();

  const button = page.getByRole("button", { name: "Adding your brand…" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expectLoader(page, 1);

  // Steps advance while waiting, and stay inside the phone viewport without overlap.
  await expectLoader(page, 2);
  const loader = page.locator(".kairo-processing-page");
  const box = await loader.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  const items = await page.locator(".brand-learning-steps li").all();
  const boxes = await Promise.all(items.map(item => item.boundingBox()));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width - 1);
  await expect(page.locator(".kairo-intelligence-spark")).toBeVisible();
  await expect(page.getByText("Building your brand profile")).toBeVisible();
  await page.screenshot({ path: screenshotPath(testInfo, "brand-learning-loader-onboarding-mobile.png") });

  await expect(page.getByRole("region", { name: "Brand setup result" })).toContainText("Studio North was added.");
  await expect(page.getByRole("progressbar", { name: "Learning your brand" })).toHaveCount(0);
});

test("adding a source shows the same loader while Save source is disabled", async ({ page }, testInfo) => {
  await page.route("**/api/brain", async route => {
    if ((route.request().postData() ?? "").includes("add-source")) {
      await new Promise(resolve => setTimeout(resolve, 3_000));
    }
    await route.continue();
  });
  await page.goto("/brand?brand=brand-1");
  await page.getByRole("tab", { name: "Brand sources", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Brand sources", exact: true });
  await panel.getByRole("button", { name: "Add source", exact: true }).click();
  await panel.getByLabel("Public website or profile URL").fill("https://unavailable.example/about");
  await panel.getByRole("button", { name: "Save source", exact: true }).click();

  const save = panel.getByRole("button", { name: "Saving and analyzing…" });
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expectLoader(page, 1);
  await panel.screenshot({ path: screenshotPath(testInfo, "brand-learning-loader-add-source-desktop.png") });

  await expect(panel.getByRole("status")).toContainText("Source saved, but Kairo could not analyze that page.");
  await expect(page.getByRole("progressbar", { name: "Learning your brand" })).toHaveCount(0);
});

test("reduced motion keeps the steps and progress but stops the animation", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await request.post(`${api}/__e2e/onboarding`, { data: { mode: "ready" } });
  await page.route("**/brands/new*", async route => {
    if (route.request().method() === "POST") await new Promise(resolve => setTimeout(resolve, 2_500));
    await route.continue();
  });
  await page.goto("/brands/new");
  await page.getByLabel("Brand name", { exact: true }).fill("Studio North");
  await page.getByLabel("Public website or profile URL", { exact: true }).fill("https://example.com/brand");
  await page.getByRole("button", { name: "Add brand", exact: true }).click();

  await expectLoader(page, 1);
  const animation = await page.locator(".kairo-intelligence-spark").evaluate(el => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
  await expect(page.getByRole("region", { name: "Brand setup result" })).toContainText("Studio North was added.");
});

// Full-page spark loader verified locally (3/3).
