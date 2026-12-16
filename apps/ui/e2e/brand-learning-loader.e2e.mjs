import { test, expect } from "@playwright/test";

const api = "http://127.0.0.1:4189";
const app = "http://127.0.0.1:4173";
const steps = ["Reading site", "Learning your offer", "Saving your brand facts"];

function screenshotPath(testInfo, name) {
  return process.env.KAIRO_LOADER_SCREENSHOTS
    ? `${process.env.KAIRO_LOADER_SCREENSHOTS}/${name}`
    : testInfo.outputPath(name);
}

// The steps advance every 1.6s, so a sequence of separate expects races
// the timer under load: by the last check the step has moved on and the
// exact-step assertion can never pass again. Snapshot the whole loader
// atomically instead and assert it is internally consistent at whatever
// step it has reached (>= minStep), which is the same contract.
async function expectLoader(page, minStep = 1) {
  let observed = 0;
  await expect.poll(async () => {
    const state = await page.evaluate(() => {
      const progress = document.querySelector('[role="progressbar"][aria-label="Learning your brand"]');
      const list = document.querySelector(".brand-learning-steps");
      if (!progress || !list) return null;
      const rect = progress.getBoundingClientRect();
      return {
        visible: rect.width > 0 && rect.height > 0,
        min: progress.getAttribute("aria-valuemin"),
        max: progress.getAttribute("aria-valuemax"),
        now: Number(progress.getAttribute("aria-valuenow")),
        text: progress.getAttribute("aria-valuetext"),
        labels: [...list.querySelectorAll("li")].map((item) => item.textContent.trim()),
        current: list.querySelector('[aria-current="step"]')?.textContent.trim() ?? null,
      };
    }).catch(() => null);
    if (!state?.visible || state.min !== "0" || state.max !== "3") return 0;
    if (!(state.now >= minStep && state.now <= steps.length)) return 0;
    if (state.text !== `${steps[state.now - 1]} — step ${state.now} of 3`) return 0;
    if (!steps.every((name) => state.labels.some((label) => label.includes(name)))) return 0;
    if (!state.current?.includes(steps[state.now - 1])) return 0;
    observed = state.now;
    return state.now;
  }).toBeGreaterThanOrEqual(minStep);
  return observed;
}

// Submit lands on the guided setup step; the setup result region itself
// lives on Brand (same pattern as brand-onboarding.e2e.mjs).
async function openBrandResult(page) {
  await expect(page).toHaveURL(/\/setup\?brand=brand-2&setup=created(-needs-enrichment)?$/);
  await expect(page.getByRole("heading", { name: "Set up Studio North", exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Learning your brand" })).toHaveCount(0);
  const setup = new URL(page.url()).searchParams.get("setup");
  await page.goto(`/brand?brand=brand-2&setup=${setup}`);
  await expect(page.getByRole("region", { name: "Brand setup result" })).toContainText("Studio North was added.");
  await expect(page.getByRole("progressbar", { name: "Learning your brand" })).toHaveCount(0);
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
    if (route.request().method() === "POST") await new Promise(resolve => setTimeout(resolve, 6_000));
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

  await openBrandResult(page);
});

test("adding a source shows the same loader while Save source is disabled", async ({ page }, testInfo) => {
  await page.route("**/api/brain", async route => {
    if ((route.request().postData() ?? "").includes("add-source")) {
      await new Promise(resolve => setTimeout(resolve, 5_000));
    }
    await route.continue();
  });
  await page.goto("/brand?brand=brand-1");
  await expect(page.getByRole("heading", { name: "Brand voice & facts", exact: true })).toBeVisible();
  const sourcesTab = page.getByRole("tab", { name: "Brand sources", exact: true });
  await sourcesTab.click();
  await expect(sourcesTab).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel", { name: "Brand sources", exact: true });
  await panel.getByRole("button", { name: "Add source", exact: true }).click();
  await panel.getByLabel("Public website or profile URL").fill("https://unavailable.example/about");
  await panel.getByRole("button", { name: "Save source", exact: true }).click();

  const save = panel.getByRole("button", { name: "Saving and analyzing…" });
  await expect(save).toBeDisabled();
  await expect(save).toHaveAttribute("aria-busy", "true");
  await expectLoader(page, 1);
  await panel.screenshot({ path: screenshotPath(testInfo, "brand-learning-loader-add-source-desktop.png") });

  await expect(panel.getByRole("status").filter({ hasText: "Source saved" }))
    .toContainText("Source saved, but Kairo could not analyze that page.");
  await expect(page.getByRole("progressbar", { name: "Learning your brand" })).toHaveCount(0);
});

test("reduced motion keeps the steps and progress but stops the animation", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await request.post(`${api}/__e2e/onboarding`, { data: { mode: "ready" } });
  await page.route("**/brands/new*", async route => {
    if (route.request().method() === "POST") await new Promise(resolve => setTimeout(resolve, 5_000));
    await route.continue();
  });
  await page.goto("/brands/new");
  await page.getByLabel("Brand name", { exact: true }).fill("Studio North");
  await page.getByLabel("Public website or profile URL", { exact: true }).fill("https://example.com/brand");
  await page.getByRole("button", { name: "Add brand", exact: true }).click();

  await expectLoader(page, 1);
  const animation = await page.locator(".kairo-intelligence-spark").evaluate(el => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
  await openBrandResult(page);
});
