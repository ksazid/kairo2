import { test, expect } from "@playwright/test";

const appUrl = "http://127.0.0.1:4173";

test.beforeEach(async ({ context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{
    name: "kairo_access_token",
    value: "e2e-token",
    url: appUrl
  }]);
});

test("authenticated core journey stays inside Kairo and uses real page routing", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "What should we create next?" })).toBeVisible();
  await expect(page.getByText("Kairo recommends")).toBeVisible();

  await page.getByRole("link", { name: "Ideas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ideas", exact: true })).toBeVisible();
  await expect(page.getByText(/Showing\s+2\s+of\s+2\s+ideas/i)).toBeVisible();

  await page.getByRole("searchbox", { name: "Search ideas" }).fill("AI workflows");
  await expect(page.getByText(/Showing\s+1\s+of\s+2\s+ideas/i)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "AI workflows your team can use this week" })).toBeVisible();

  await page.getByRole("link", { name: "Content", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No content yet" })).toBeVisible();

  await page.getByRole("link", { name: "Brand voice & facts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Brand voice & facts", exact: true })).toBeVisible();
  await expect(page.locator(".topbar .ready-dot")).toHaveText("Ready to find ideas");
});

test("website onboarding creates a Brand and lands in Brand Brain", async ({ page }) => {
  await page.goto("/brands/new");

  await expect(page.getByRole("heading", { name: "Add your brand" })).toBeVisible();
  await page.getByLabel("Brand name", { exact: true }).fill("Dukeman");
  await page.getByLabel("Public website or profile URL").fill("https://www.instagram.com/_dukeman390/");
  await page.getByRole("button", { name: "Add brand" }).click();

  await expect(page).toHaveURL(/\/brand\?brand=brand-\d+&setup=created/);
  await expect(page.getByRole("heading", { name: "Brand voice & facts", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Brand setup result" })).toContainText("Dukeman was added.");
  await expect(page.getByRole("button", { name: /Dukeman/ })).toBeVisible();
});

test("not-ready Brand sees non-actionable sample Discover data with real readiness", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4189/api/v1/workspaces/ws-1/brands", {
    data: { brandName: "Preview Brand" }
  });

  await page.goto("/discover?brand=brand-2");

  const mode = page.getByRole("status", { name: "Ideas data mode" });
  await expect(mode).toContainText("Brand not ready");
  await expect(mode).toContainText("Sample preview");
  await expect(mode).toContainText("62%");
  await expect(page.getByText(/Showing\s+1–4\s+of\s+4\s+(?:sample\s+)?ideas/i)).toBeVisible();
  await expect(page.getByText(/renting a car|car rental|airport pickup/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Find new ideas" })).toBeDisabled();
  await expect(page.locator(".discover-source-cell").filter({ hasText: "Sample idea preview" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Sample ideas cannot be used or saved" }).first()).toBeDisabled();
});

test("Insights shows no sample dashboard for a real Brand until live aggregates exist", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4189/api/v1/workspaces/ws-1/brands", {
    data: { brandName: "Preview Brand" }
  });

  await page.goto("/insights?brand=brand-2");

  const mode = page.getByRole("status", { name: "Insights data mode" });
  await expect(mode).toContainText("No live metrics yet");
  await expect(mode).not.toContainText("Sample");
  await expect(page.getByText(/car rental|rental car/i)).toHaveCount(0);
  await expect(page.getByText("SAMPLE")).toHaveCount(0);
});

test("Insights switches to normalized live metrics when evidence gate passes", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4189/api/v1/brands/brand-1/simple-creations", {
    data: { goal: "Prepare published content evidence" }
  });

  await page.goto("/insights?brand=brand-1");

  const mode = page.getByRole("status", { name: "Insights data mode" });
  await expect(mode).toContainText("Live Brand data");
  await expect(mode).toContainText("Data type");
  await expect(mode).toContainText("Live");
  await expect(page.getByRole("region", { name: "Performance summary" }).getByText("2K")).toBeVisible();
  await expect(page.getByRole("region", { name: "Performance summary" }).getByText("14.0%")).toBeVisible();
  await expect(page.getByRole("region", { name: "Performance summary" }).getByText("80")).toBeVisible();
  await expect(page.getByText("Current evidence")).toBeVisible();
  const evidence = page.getByRole("region", { name: "Instagram collection evidence" });
  await expect(evidence.getByText("24-hour check: Collected", { exact: true })).toBeVisible();
  await expect(evidence.getByText(/Metrics captured:/)).toBeVisible();
  await expect(evidence.getByRole("link")).toHaveAttribute("href", "https://www.instagram.com/p/E2EPublishReceipt/");
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await expect(page.getByText("SAMPLE")).toHaveCount(0);
});

test("Insights retries one earlier metrics read without putting a post on the publishing queue", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/metric-retry");
  await page.goto("/insights?brand=brand-1");
  const evidence = page.getByRole("region", { name: "Instagram collection evidence" });
  await expect(evidence.getByText("Kairo could not collect metrics for this check yet.", { exact: true })).toBeVisible();
  await expect(evidence.getByText("provider-400")).toHaveCount(0);
  await evidence.getByRole("button", { name: "Retry this metrics check" }).click();
  await expect(evidence.getByText("24-hour check: Queued", { exact: true })).toBeVisible();
  await expect(evidence.getByRole("button", { name: "Retry this metrics check" })).toHaveCount(0);
  expect(await (await request.get("http://127.0.0.1:4189/api/v1/brands/brand-1/calendar")).json()).toEqual([]);
});

test("protected routes still redirect when the access token is missing", async ({ request }) => {
  const response = await request.get(`${appUrl}/discover`, { maxRedirects: 0 });

  expect([307, 308]).toContain(response.status());
  const redirect = new URL(response.headers().location, appUrl);
  expect(`${redirect.pathname}${redirect.search}`).toBe("/auth/login?returnTo=%2Fdiscover");
});

test("a format switch and Instagram editorial brief reach the intended draft preview", async ({ page }) => {
  await page.goto("/?format=reel");
  const area = page.getByRole("region", { name: "Create your own idea" });
  await area.getByRole("button", { name: "Add an Instagram editorial brief" }).click();
  await area.getByLabel("Idea title").fill("Will the 390 Duke fit you?");
  await area.getByLabel("Series theme").fill("Duke 390 Owner Lab");
  await area.getByLabel("Who it's for").fill("First-time buyers");
  await area.getByLabel("What the reader should be able to do").fill("Check their fit at the dealership");
  await area.getByLabel("Call to action").fill("Save this checklist");
  await area.getByLabel("Exclude dates and time references").check();
  await expect(area.getByText("Dates, clock times, durations, and relative timing are excluded.", { exact: true })).toBeVisible();
  await area.getByLabel("Exclude release and feature announcements").check();
  await area.getByLabel("Exclude words or phrases").fill("BYOK, launch price");
  const create = area.getByRole("button", { name: "Draft from idea", exact: true });
  await expect(create).toBeDisabled();
  await area.getByLabel("Evidence link", { exact: true }).fill("https://www.ktm.com/en-gb/models/naked-bike/2026-ktm-390-duke/technical-specifications.html");
  await area.getByLabel("Second evidence link (optional)", { exact: true }).fill("https://example.com/second-model-guide");

  const started = page.waitForRequest(request => request.method() === "POST" && request.url().endsWith("/api/home/generate"));
  await page.getByRole("button", { name: "Carousel", exact: true }).click();
  await create.click();
  const body = (await started).postDataJSON();
  expect(body).toMatchObject({
    format: "carousel",
    title: "Will the 390 Duke fit you?",
    supportingSource: "https://example.com/second-model-guide",
    editorialBrief: { theme: "Duke 390 Owner Lab", audience: "First-time buyers", useCase: "Check their fit at the dealership", callToAction: "Save this checklist",
      restrictions: { omitDates: true, omitAnnouncements: true, excludedTerms: ["BYOK", "launch price"] } },
  });
  await expect(page).toHaveURL(/\/content\/[^/]+\/[^?]+\?brand=/);
  await page.getByRole("button", { name: "Check readiness", exact: true }).click();
  const evidence = page.getByRole("region", { name: "Editorial evidence" });
  await expect(evidence.getByRole("link", { name: "Fixture manufacturer guide" })).toHaveAttribute("href", "https://example.com/fixture-manufacturer-guide");
  await expect(evidence.getByText("Illustrative example", { exact: false })).toBeVisible();
  await page.reload();
  await expect(evidence.getByRole("link", { name: "Fixture manufacturer guide" })).toBeVisible();
});

test("late provider metrics distinguish measured zero from an unavailable count", async ({page,request})=>{
  const stub="http://127.0.0.1:4189";
  expect((await request.post(stub+"/__e2e/late-metrics")).ok()).toBe(true);
  await page.goto("/insights?brand=brand-1");
  const evidence=page.getByRole("region",{name:"Instagram collection evidence"});
  await expect(evidence.getByText("24-hour check: Collected (collected late)",{exact:true})).toBeVisible();
  await expect(evidence.getByText("Reach: 0",{exact:true})).toBeVisible();
  await expect(evidence.getByText("Impressions: Unavailable",{exact:true})).toBeVisible();
  await expect(evidence.getByText("Impressions: 0",{exact:true})).toHaveCount(0);
  await expect(evidence.getByRole("link")).toHaveAttribute("href","https://www.instagram.com/p/E2EPublishReceipt/");
  expect(await (await request.get(stub+"/api/v1/brands/brand-1/calendar")).json()).toEqual([]);
});


test("Content search reports zero items honestly and Clear filters restores results", async ({ page, request }) => {
  await request.post("http://127.0.0.1:4189/api/v1/brands/brand-1/simple-creations", {
    data: { goal: "Create a private card for filter controls" },
  });
  await page.goto("/content?brand=brand-1");
  const search = page.getByRole("searchbox", { name: "Search Content" });
  await expect(page.getByRole("link", { name: "Open preview", exact: true })).toHaveCount(1);
  await search.fill("no match for this fixture");
  await expect(page.getByRole("heading", { name: "No content matches these filters", exact: true })).toBeVisible();
  await expect(page.getByText("0 content items", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Content pages" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("link", { name: "Open preview", exact: true })).toHaveCount(1);
});
