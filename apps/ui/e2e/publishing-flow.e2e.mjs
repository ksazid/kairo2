import { test, expect } from "@playwright/test";

const appUrl = "http://127.0.0.1:4173";
const stubUrl = "http://127.0.0.1:4189";

test.beforeEach(async ({ context, request }) => {
  await request.post(`${stubUrl}/__e2e/reset`);
  await context.addCookies([{
    name: "kairo_access_token",
    value: "e2e-token",
    url: appUrl
  }]);
});

async function approveOpportunity(page) {
  await page.goto("/discover?brand=brand-1");

  const opportunity = page.getByRole("row").filter({ hasText: "AI workflows your team can use this week" });
  await expect(opportunity).toBeVisible();
  await opportunity.getByRole("link", { name: "Preview" }).click();

  await expect(page).toHaveURL(/\/discover\/opp-ai\?brand=brand-1/);
  await expect(page.getByRole("heading", { name: "AI workflows your team can use this week", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create draft" }).click();

  await expect(page).toHaveURL(/\/content\/campaign-ai\/asset-ai\?brand=brand-1/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "AI workflows your team can use this week", exact: true })).toBeVisible();
  await expect(page.getByLabel("Content caption")).toHaveValue("Five practical AI workflows your operations team can use this week.");

  const readiness = page.getByRole("button", { name: "Check readiness" });
  await expect(readiness).toBeEnabled();
  await readiness.click();
  await expect(page.getByText("Readiness review passed.")).toBeVisible();
  await expect(page.getByText("Ready to approve")).toBeVisible();

  const approve = page.getByRole("button", { name: "Approve & Lock" });
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeVisible();

}

test("Hunter opportunity can become reviewed, approved, and scheduled content", async ({ page }) => {
  await approveOpportunity(page);
  const schedule = page.getByRole("button", { name: "Schedule" });
  await expect(schedule).toBeEnabled({ timeout: 8_000 });
  await schedule.click();
  await expect(page.getByRole("region", { name: "Confirm schedule" })).toContainText("Schedule this post to");
  await page.getByRole("button", { name: "Confirm schedule", exact: true }).click();

  await expect(page.getByRole("button", { name: "Scheduled" })).toBeVisible();
  await expect(page.getByText("Kairo has accepted the publishing request. It is not live yet.")).toBeVisible();
});

test("Publish now needs no future time and shows the provider result", async ({ page }) => {
  await approveOpportunity(page);
  const controls = page.getByRole("region", { name: "Approval actions" });
  const resultPromise = page.waitForResponse((response) =>
    response.url().endsWith("/api/content/action") && response.request().method() === "POST");
  const confirmation = await openPublishConfirmation(page, controls);
  await confirmation.getByRole("button", { name: "Confirm publish" }).click();
  const response = await resultPromise;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ action: "publish-now" });
  expect(response.request().postDataJSON()).not.toHaveProperty("scheduledFor");
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveAttribute("href", "https://www.instagram.com/p/E2EPublishReceipt/");
  await expect(controls.getByRole("button", { name: "Publish now" })).toHaveCount(0);
  await expect(controls.getByRole("button", { name: "Schedule" })).toBeDisabled();
});

test("Content Preview schedules in the same explicitly selected zone as Calendar", async ({ page }) => {
  await page.goto("/calendar?brand=brand-1");
  const zone = page.getByLabel("Publishing time zone");
  await expect(zone).toBeEnabled();
  await zone.selectOption("Europe/Malta");
  await approveOpportunity(page);
  const control = page.getByLabel("Publishing time", { exact: true });
  await expect(control).toBeEnabled();
  await expect(page.getByText("Publishing time (Europe/Malta)", { exact: true })).toBeVisible();
  await control.fill("2099-12-10T00:20");
  const posted = page.waitForResponse(response => response.url().endsWith("/api/content/action") &&
    response.request().postDataJSON()?.action === "schedule");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByRole("region", { name: "Confirm schedule" })).toContainText("2099-12-10 00:20 (Europe/Malta)");
  await page.getByRole("button", { name: "Confirm schedule", exact: true }).click();
  const response = await posted;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ scheduledFor: "2099-12-09T23:20:00.000Z" });
  await expect(page.getByText("2099-12-10 00:20 (Europe/Malta)", { exact: true })).toBeVisible();
});

for (const original of ["scheduled", "cancelled"]) {
  test(`Publish now moves one exact ${original} request without creating a duplicate`, async ({ page, request }) => {
    await approveOpportunity(page);
    const controls = page.getByRole("region", { name: "Approval actions" });
    await page.getByLabel("Publishing time", { exact: true }).fill("2099-12-10T18:00");
    await controls.getByRole("button", { name: "Schedule", exact: true }).click();
    await page.getByRole("button", { name: "Confirm schedule", exact: true }).click();
    await expect(controls.getByRole("button", { name: "Scheduled", exact: true })).toBeVisible();
    if (original === "cancelled") {
      expect((await request.post(`${stubUrl}/__e2e/publish-state`, { data: { status: original } })).ok()).toBe(true);
      await page.reload();
      await expect(controls.getByText("Publishing cancelled", { exact: true })).toBeVisible();
    }
    const proof = async () => (await request.get(`${stubUrl}/__e2e/publish-state`)).json();
    const [before] = (await proof()).commands;
    const posted = page.waitForResponse(response => response.url().endsWith("/api/content/action") &&
      response.request().postDataJSON()?.action === "publish-now");
    const confirmation = await openPublishConfirmation(page, controls);
    await expect(confirmation.getByText("This sends the scheduled post early instead of keeping its original time.")).toHaveCount(original === "scheduled" ? 1 : 0);
    await confirmation.getByRole("button", { name: "Confirm publish" }).click();
    const response = await posted;
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON()).toMatchObject({
      publishNowFrom: { commandId: before.id, scheduledFor: before.scheduledFor, status: original }
    });
    expect(response.request().postDataJSON()).not.toHaveProperty("scheduledFor");
    await expect(controls.getByRole("button", { name: "Publish now", exact: true })).toHaveCount(0);
    const after = await proof();
    expect(after.commands).toMatchObject([{ id: before.id, versionId: before.versionId, status: "scheduled" }]);
    expect(Date.parse(after.commands[0].scheduledFor)).toBeLessThan(Date.parse(before.scheduledFor));
    expect(after.requests.filter(item => item.publishNowFrom)).toHaveLength(1);
  });
}

for (const status of ["published", "failed"]) {
  test(`Content Preview reads a delayed ${status} receipt without reloading or publishing twice`, async ({ page, request }) => {
    await approveOpportunity(page);
    const mutate = async (value) => expect((await request.post(`${stubUrl}/__e2e/publish-state`, { data: { status: value } })).ok()).toBe(true);
    await mutate("scheduled");
    const controls = page.getByRole("region", { name: "Approval actions" });
    const confirmation = await openPublishConfirmation(page, controls);
    await confirmation.getByRole("button", { name: "Confirm publish" }).click();
    await expect(controls.getByText("Queued for publishing", { exact: true })).toBeVisible();
    await mutate("dispatching");
    await expect(controls.getByText("Publishing", { exact: true })).toBeVisible({ timeout: 12_000 });
    const read = page.waitForResponse(response => response.url().includes("/api/content/snapshot?") &&
      response.request().method() === "GET" && response.ok());
    await mutate(status);
    const readResponse = await read;
    expect(readResponse.headers()["cache-control"]).toContain("no-store");
    const expected = status === "published" ? "Published" : "Publishing failed";
    await expect(controls.getByText(expected, { exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveCount(status === "published" ? 1 : 0);
    const proof = await (await request.get(`${stubUrl}/__e2e/publish-state`)).json();
    expect(proof.requests).toHaveLength(1);
    expect(proof.commands).toMatchObject([{ id: "command-ai", status }]);
  });
}

test("Immediate publishing progresses from queued to unknown to confirmed without a duplicate", async ({ page, request }) => {
  await approveOpportunity(page);
  const mutate = async status => expect((await request.post(`${stubUrl}/__e2e/publish-state`, { data: { status } })).ok()).toBe(true);
  await mutate("scheduled");
  const controls = page.getByRole("region", { name: "Approval actions" });
  const confirmation = await openPublishConfirmation(page, controls);
  await confirmation.getByRole("button", { name: "Confirm publish" }).click();
  const queued = controls.getByText("Queued for publishing", { exact: true });
  await expect(queued).toBeVisible();
  const proof = async()=> (await request.get(`${stubUrl}/__e2e/publish-state`)).json();
  const locked = await (await request.get(`${stubUrl}/__e2e/editor-state`)).json();
  expect((await proof()).commands).toMatchObject([{id:"command-ai",versionId:locked.approval.versionId,status:"scheduled"}]);
  await mutate("unknown");
  await expect(controls.getByText("Awaiting confirmation", { exact: true })).toBeVisible({ timeout: 12_000 });
  await expect(queued).toHaveCount(0);
  await expect(controls.getByRole("button", { name: "Schedule", exact: true })).toBeDisabled();
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveCount(0);
  expect((await proof()).commands).toHaveLength(1);
  expect((await proof()).commands[0]).not.toHaveProperty("publishedUrl");
  await page.reload();
  await expect(controls.getByText("Awaiting confirmation", { exact: true })).toBeVisible();
  expect((await proof()).requests).toHaveLength(1);
  await mutate("published");
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toBeVisible({ timeout: 12_000 });
  await expect(queued).toHaveCount(0);
  const settled=await proof();
  expect(settled.requests).toHaveLength(1);
  expect(settled.requests[0]).toMatchObject({expectedVersion:locked.version.version});
  expect(settled.commands).toEqual([expect.objectContaining({id:"command-ai",versionId:locked.approval.versionId,status:"published",publishedUrl:"https://www.instagram.com/p/E2EPublishReceipt/"})]);
});

test("A failed receipt stays visible in Content, Campaigns, Calendar, notices and Insights", async ({ page, request }) => {
  await approveOpportunity(page);
  const mutate = async status => expect((await request.post(`${stubUrl}/__e2e/publish-state`, { data: { status } })).ok()).toBe(true);
  await mutate("scheduled");
  const controls = page.getByRole("region", { name: "Approval actions" });
  const confirmation = await openPublishConfirmation(page, controls);
  await confirmation.getByRole("button", { name: "Confirm publish" }).click();
  await expect(controls.getByText("Queued for publishing", { exact: true })).toBeVisible();
  await mutate("failed");
  await expect(controls.getByText("Publishing failed", { exact: true })).toBeVisible({ timeout: 12_000 });
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveCount(0);

  await page.goto("/content?brand=brand-1");
  await expect(page.getByRole("heading", { name: "Posts", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("row").filter({ hasText: "AI workflows your team can use this week" }).getByText("Publishing failed", { exact: true })).toBeVisible();
  // The bell is disabled until hydration (clientReady gate), so an enabled
  // button proves the click handler is attached.
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  const notices = page.getByRole("dialog", { name: "Notifications" });
  await expect(notices).toBeVisible();
  await expect(notices.getByText("AI workflows your team can use this week", { exact: true })).toBeVisible();
  await expect(notices.getByText("Publishing failed", { exact: true }))
    .toBeVisible({ timeout: 20_000 });

  await page.goto("/campaigns?brand=brand-1");
  await expect(page.getByRole("heading", { name: "Campaigns", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Open campaign", exact: true }).click();
  await expect(page).toHaveURL(/\/campaigns\/campaign-ai\?brand=brand-1$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "AI Workflow Education", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Publishing failed", { exact: true })).toBeVisible();

  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  const activity = page.getByRole("region", { name: "Publishing activity" });
  await expect(activity.getByText("Publishing failed", { exact: true })).toBeVisible();
  await expect(activity.getByRole("button", { name: /AI workflows/ })).toBeEnabled();
  await activity.getByRole("button", { name: /AI workflows/ }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", {
    name: "AI workflows your team can use this week", exact: true,
  })).toBeVisible();
  await expect(drawer.getByText("Publishing failed", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Save schedule", exact: true })).toBeDisabled();

  await page.goto("/insights?brand=brand-1");
  await expect(page.getByRole("heading", { name: "Insights", exact: true }))
    .toBeVisible({ timeout: 20_000 });
  const insightsActivity = page.getByText("Publishing activity", { exact: true });
  await expect(insightsActivity).toBeVisible();
  await insightsActivity.click();
  await expect(page.getByText(
    "AI workflows your team can use this week: Publishing failed", { exact: true },
  )).toBeVisible({ timeout: 20_000 });
});

async function openPublishConfirmation(page, controls) {
  await controls.getByRole("button", { name: "Publish now", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Publish now?" });
  await expect(confirmation).toBeVisible();
  return confirmation;
}

async function openApprovedFixture(page, request) {
  expect((await request.post(`${stubUrl}/__e2e/publishing-format-matrix`, {
    data: { channel: "instagram", format: "image", capabilities: ["publish-image"] }
  })).ok()).toBe(true);
  await page.goto("/content/campaign-ai/asset-ai?brand=brand-1");
  await expect(page.getByRole("button", { name: "Approved & Locked" })).toBeVisible();
}

for (const width of [1360, 390]) {
  test(`Publish now confirms the exact post and can be safely dismissed at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openApprovedFixture(page, request);
    const controls = page.getByRole("region", { name: "Approval actions" });
    const opener = controls.getByRole("button", { name: "Publish now", exact: true });
    const ledger = async () => (await request.get(`${stubUrl}/__e2e/publish-state`)).json();
    await expect(opener).toBeEnabled();
    await opener.focus();
    await expect(opener).toBeFocused();
    await page.keyboard.press("Enter");
    const confirmation = page.getByRole("dialog", { name: "Publish now?" });
    const cancel = confirmation.getByRole("button", { name: "Cancel" });
    await expect(confirmation.getByText("AI workflows your team can use this week", { exact: true })).toBeVisible();
    await expect(confirmation.getByText("1 · Approved and locked", { exact: true })).toBeVisible();
    await expect(confirmation.getByText("Acme Instagram · Instagram", { exact: true })).toBeVisible();
    await expect(cancel).toBeFocused();
    expect((await confirmation.boundingBox()).width).toBeLessThan(width);
    expect((await ledger()).requests).toHaveLength(0);

    await page.keyboard.press("Escape");
    await expect(confirmation).not.toBeVisible();
    await expect(opener).toBeFocused();
    await openPublishConfirmation(page, controls);
    await cancel.click();
    await expect(confirmation).not.toBeVisible();
    await expect(opener).toBeFocused();
    expect((await ledger()).requests).toHaveLength(0);

    await openPublishConfirmation(page, controls);
    const response = page.waitForResponse(r => r.url().endsWith("/api/content/action") && r.request().postDataJSON()?.action === "publish-now");
    await confirmation.getByRole("button", { name: "Confirm publish" }).evaluate(button => { button.click(); button.click(); });
    const locked = await (await request.get(`${stubUrl}/__e2e/editor-state`)).json();
    const result = await response;
    expect(result.ok()).toBe(true);
    expect(result.request().postDataJSON()).toMatchObject({ expectedVersion: locked.version.version, channelAccountId: "channel-instagram-1" });
    await expect(controls.getByRole("link", { name: "View on Instagram" })).toBeVisible();
    expect((await ledger()).requests).toHaveLength(1);
  });
}

test("A lost Publish now response does not trigger a retry or show a false success", async ({ page, request }) => {
  await openApprovedFixture(page, request);
  await page.route("**/api/content/action", async (route) => {
    if (route.request().postDataJSON()?.action !== "publish-now") return route.continue();
    await route.fetch();
    await route.abort("connectionreset");
  });
  const controls = page.getByRole("region", { name: "Approval actions" });
  const confirmation = await openPublishConfirmation(page, controls);
  await confirmation.getByRole("button", { name: "Confirm publish" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "could not confirm whether it received the publish request" })).toBeVisible();
  await expect(controls.getByRole("button", { name: "Publish now", exact: true })).toBeDisabled();
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveCount(0);
  await page.getByRole("button", { name: "Load latest version" }).click();
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toBeVisible();
  expect((await (await request.get(`${stubUrl}/__e2e/publish-state`)).json()).requests).toHaveLength(1);
});

test("A version changed elsewhere cannot publish from an open confirmation", async ({ page, request }) => {
  await openApprovedFixture(page, request);
  const controls = page.getByRole("region", { name: "Approval actions" });
  const confirmation = await openPublishConfirmation(page, controls);
  await page.route("**/api/content/action", async (route) => {
    if (route.request().postDataJSON()?.action !== "publish-now") return route.continue();
    await route.fulfill({ status: 409, json: { error: "Stale version." } });
  });
  await confirmation.getByRole("button", { name: "Confirm publish" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This content changed in another tab or session" })).toBeVisible();
  await expect(controls.getByRole("button", { name: "Publish now", exact: true })).toBeDisabled();
  await expect(controls.getByRole("link", { name: "View on Instagram" })).toHaveCount(0);
  expect((await (await request.get(`${stubUrl}/__e2e/publish-state`)).json()).requests).toHaveLength(0);
});
