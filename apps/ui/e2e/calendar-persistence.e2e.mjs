import { expect, test } from "@playwright/test";
const app = "http://127.0.0.1:4173";
const stub = "http://127.0.0.1:4189/api/v1/brands/brand-1";
const publishAsset = stub + "/campaigns/campaign-ai/assets/asset-ai";
const topic = "AI workflows your team can use this week";
const firstDate = "2099-12-10";
const secondDate = "2099-12-11";

async function approveFixture(request) {
  const data = { expectedVersion: 1 };
  expect((await request.post(publishAsset + "/review", { data })).ok()).toBe(true);
  expect((await request.post(publishAsset + "/approve", { data })).ok()).toBe(true);
}

test.use({ timezoneId: "UTC" });

test.beforeEach(async ({ request, context }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name:"kairo_access_token", value:"e2e-token", url:app }]);
  await request.post(stub + "/simple-creations", { data:{goal:"Calendar persistence fixture"} });
});

test("Calendar blocks unapproved drafts and makes no schedule", async ({ page, request }) => {
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  await page.getByRole("button", { name: new RegExp(topic) }).click();
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("button",{name:"Save schedule"})).toBeDisabled();
  await expect(dialog.getByText("Review and approve this exact version in Content first.")).toHaveCount(1);
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar persists schedule, move, cancellation and requeue without a second command", async ({ page,request }) => {
  await approveFixture(request);
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  await page.getByRole("button",{name:"List",exact:true}).click();
  const slot = page.getByRole("dialog");
  await page.getByRole("button", { name: new RegExp(topic) }).click();
  await slot.getByLabel("Date",{exact:true}).fill(firstDate);
  await slot.getByLabel("Time",{exact:true}).fill("12:30");
  await slot.getByRole("button",{name:"Save schedule"}).click();
  await expect(page.getByText("Schedule saved.",{exact:true})).toHaveCount(1);
  const read = async()=> (await request.get(stub+"/calendar")).json();
  expect(await read()).toMatchObject([{id:"command-ai",scheduledFor:firstDate+"T12:30:00.000Z",status:"scheduled"}]);

  await page.reload();
  await page.getByTestId("calendar-list-view").getByRole("button",{name:"Open",exact:true}).click();
  await expect(slot.getByLabel("Date",{exact:true})).toHaveValue(firstDate);
  await slot.getByLabel("Date",{exact:true}).fill(secondDate);
  await slot.getByRole("button",{name:"Save schedule"}).click();
  await expect(page.getByText("Schedule moved.",{exact:true})).toHaveCount(1);
  expect(await read()).toMatchObject([{id:"command-ai",scheduledFor:secondDate+"T12:30:00.000Z",status:"scheduled"}]);

  await page.reload();
  await page.getByTestId("calendar-list-view").getByRole("button",{name:"Open",exact:true}).click();
  await expect(slot.getByLabel("Date",{exact:true})).toHaveValue(secondDate);
  await slot.getByRole("button",{name:"Unschedule",exact:true}).click();
  await expect(page.getByText("Schedule cancelled.",{exact:true})).toHaveCount(1);
  expect(await read()).toMatchObject([{id:"command-ai",status:"cancelled"}]);

  await page.reload();
  await page.getByRole("button",{name:new RegExp(topic)}).click();
  await slot.getByLabel("Date",{exact:true}).fill(firstDate);
  // The drawer default is now the next future hour, not 10:00, so set the
  // exact time this assertion checks instead of relying on the default.
  await slot.getByLabel("Time",{exact:true}).fill("10:00");
  await expect(slot.getByLabel("Time",{exact:true})).toHaveValue("10:00");
  await slot.getByRole("button",{name:"Save schedule"}).click();
  await expect(page.getByText("Schedule moved.",{exact:true})).toHaveCount(1);
  expect(await read()).toMatchObject([{id:"command-ai",scheduledFor:firstDate+"T10:00:00.000Z",status:"scheduled"}]);
});

test("Calendar opens on today and shares Malta wall time across all publishing views", async ({ page, request }) => {
  await page.clock.setFixedTime(new Date("2026-12-31T23:15:00Z"));
  await approveFixture(request);
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  const zone = page.getByLabel("Publishing time zone");
  await expect(zone).toBeEnabled();
  await zone.selectOption("Europe/Malta");
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Month", exact: true }).click();
  await expect(page.getByText("January 2027", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: new RegExp(topic) }).click();
  const slot = page.getByRole("dialog");
  await expect(slot.getByText("Schedule (Europe/Malta)", { exact: true })).toBeVisible();
  await slot.getByLabel("Date", { exact:true }).fill(firstDate);
  await slot.getByLabel("Time", { exact:true }).fill("00:20");
  await slot.getByRole("button", { name:"Save schedule" }).click();
  await expect(page.getByText("Schedule saved.", { exact:true })).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toMatchObject([
    { id:"command-ai", scheduledFor:"2099-12-09T23:20:00.000Z" },
  ]);
  await expect(page.getByTestId("calendar-month-view").getByRole("button", { name:new RegExp(topic) })).toContainText("00:20");
  await page.getByRole("button", { name:"Week", exact:true }).click();
  const block = page.getByTestId("calendar-week-view").getByRole("button", { name:new RegExp(topic) });
  await block.scrollIntoViewIfNeeded();
  await expect(block).toContainText(/12:20/);
  await page.getByRole("button", { name:"List", exact:true }).click();
  await expect(page.getByTestId("calendar-list-view").getByText(/Publishing time zone|Scheduled \(Europe\/Malta\)/)).toBeVisible();
  await page.getByTestId("calendar-list-view").getByRole("button", { name:"Open", exact:true }).click();
  await expect(slot.getByLabel("Date", { exact:true })).toHaveValue(firstDate);
  await expect(slot.getByLabel("Time", { exact:true })).toHaveValue("00:20");
  await slot.getByRole("link", { name:"Open full preview", exact:true }).click();
  await expect(page.getByText(firstDate + " 00:20 (Europe/Malta)", { exact:true })).toBeVisible();
});

test("Calendar rejects both Malta daylight-saving edge times without writing", async ({ page, request }) => {
  await page.clock.setFixedTime(new Date("2026-01-01T10:00:00Z"));
  await approveFixture(request);
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  const zone = page.getByLabel("Publishing time zone");
  await expect(zone).toBeEnabled();
  await zone.selectOption("Europe/Malta");
  await page.getByRole("button", { name: new RegExp(topic) }).click();
  const slot = page.getByRole("dialog");
  await slot.getByLabel("Date", { exact:true }).fill("2026-03-29");
  await slot.getByLabel("Time", { exact:true }).fill("02:30");
  await slot.getByRole("button", { name:"Save schedule" }).click();
  await expect(slot.getByRole("alert")).toContainText("This time does not exist");
  await slot.getByLabel("Date", { exact:true }).fill("2026-10-25");
  await slot.getByRole("button", { name:"Save schedule" }).click();
  await expect(slot.getByRole("alert")).toContainText("This time occurs twice");
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar hydrates with browser-specific zones and preserves a saved zone", async ({ page }) => {
  const hydrationErrors = [];
  const capture = text => {
    if (/hydrat|server rendered|errors\/418/i.test(text)) hydrationErrors.push(text);
  };
  page.on("pageerror", error => capture(error.message));
  page.on("console", message => { if (message.type() === "error") capture(message.text()); });
  await page.addInitScript(() => {
    // Exercise a different client ICU zone catalog without changing clock conversions.
    const real = Intl.supportedValuesOf.bind(Intl);
    Intl.supportedValuesOf = key => key === "timeZone" ? ["Europe/Malta", "Pacific/Chatham"] : real(key);
    const key = "kairo:publishing-time-zone:brand-1";
    if (!localStorage.getItem(key)) localStorage.setItem(key, "Europe/Malta");
  });
  await page.goto("/calendar?brand=brand-1");
  const zone = page.getByLabel("Publishing time zone");
  await expect(zone).toBeEnabled();
  await expect(zone).toHaveValue("Europe/Malta");
  await expect(zone.locator('option[value="Pacific/Chatham"]')).toHaveCount(1);
  await zone.selectOption("Pacific/Chatham");
  await page.reload();
  await expect(zone).toBeEnabled();
  await expect(zone).toHaveValue("Pacific/Chatham");
  expect(hydrationErrors).toEqual([]);
});

test("Calendar Week slot and drag-and-drop use the chosen hour without writing until Save", async ({ page, request }) => {
  // Match a future week on both the mocked page clock and the real server clock.
  const monday = new Date();
  monday.setUTCHours(8, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() + 7 - ((monday.getUTCDay() + 6) % 7));
  const targetDay = new Date(monday);
  targetDay.setUTCDate(targetDay.getUTCDate() + 1);
  const targetDate = targetDay.toISOString().slice(0, 10);
  await page.clock.setFixedTime(monday);
  await approveFixture(request);
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  await page.getByRole("button", { name: "Week", exact: true }).click();
  const slot = page.getByRole("button", { name: new RegExp(`^Schedule at 3.*PM on ${targetDate}$`, "i") });
  await slot.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Date", { exact: true })).toHaveValue(targetDate);
  await expect(dialog.getByLabel("Time", { exact: true })).toHaveValue("15:00");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: new RegExp(topic) }).dragTo(slot);
  await expect(dialog.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  await expect(dialog.getByLabel("Date", { exact: true })).toHaveValue(targetDate);
  await expect(dialog.getByLabel("Time", { exact: true })).toHaveValue("15:00");
  const read = async () => (await request.get(stub + "/calendar")).json();
  expect(await read()).toEqual([]);
  await dialog.getByRole("button", { name: "Save schedule", exact: true }).click();
  await expect(page.getByText("Schedule saved.", { exact: true })).toBeVisible();
  expect(await read()).toMatchObject([{ assetId: "asset-ai", scheduledFor: `${targetDate}T15:00:00.000Z` }]);
});

test("Calendar drawer traps keyboard focus, closes with Escape and returns to its opener", async ({ page, request }) => {
  await page.goto("/calendar?brand=brand-1");
  const open = page.getByRole("button", { name: "Schedule content", exact: true });
  await expect(open).toBeEnabled();
  await open.press("Enter");
  const dialog = page.getByRole("dialog");
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByLabel("Time", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

async function seedCancelledCalendarCommand(request) {
  await approveFixture(request);
  const scheduledFor = firstDate + "T12:30:00.000Z";
  expect((await request.post(publishAsset + "/schedule", {
    data: { expectedVersion: 1, contentType: "image", scheduledFor },
  })).ok()).toBe(true);
  expect((await request.post(stub + "/publish-commands/command-ai/cancel", {
    data: { expectedScheduledFor: scheduledFor },
  })).ok()).toBe(true);
}

test.describe("Calendar time controls before client startup", () => {
  test.use({ javaScriptEnabled: false });
  test("the cancelled activity and Week time-slot controls are not initially actionable", async ({ page, request }) => {
    await seedCancelledCalendarCommand(request);
    await page.goto("/calendar?brand=brand-1");
    const activity = page.getByRole("region", { name: "Publishing activity", exact: true });
    await expect(activity.getByRole("button", { name: new RegExp(topic) })).toBeDisabled();
    await expect(page.getByTestId("calendar-week-view").getByRole("button", { name: /^Schedule at / }).first()).toBeDisabled();
  });
});

test("cancelled activity reopens the existing command on the first click after reload", async ({ page, request }) => {
  await seedCancelledCalendarCommand(request);
  await page.goto("/calendar?brand=brand-1", { waitUntil: "domcontentloaded" });
  await page.reload({ waitUntil: "domcontentloaded" });
  const button = page.getByRole("region", { name: "Publishing activity", exact: true })
    .getByRole("button", { name: new RegExp(topic) });
  await button.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toMatchObject([
    { id: "command-ai", status: "cancelled", scheduledFor: firstDate + "T12:30:00.000Z" },
  ]);
});

test("List view shows all scheduled content without inactive period controls", async ({ page, request }) => {
  await approveFixture(request);
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00Z"));
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  await page.getByRole("button", { name: new RegExp(topic) }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Date", { exact: true }).fill("2099-12-10");
  // The drawer default is now the next future hour (11:00 at the fixed
  // 10:00 clock), not 10:00, so set the exact time asserted below.
  await drawer.getByLabel("Time", { exact: true }).fill("10:00");
  await expect(drawer.getByLabel("Time", { exact: true })).toHaveValue("10:00");
  await drawer.getByRole("button", { name: "Save schedule" }).click();
  await expect(page.getByText("Schedule saved.", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const view = page.getByRole("group", { name: "Calendar view" });
  const controls = page.getByRole("region", { name: "Calendar controls" });
  await view.getByRole("button", { name: "List", exact: true }).press("Enter");
  const list = page.getByTestId("calendar-list-view");
  await expect(list.getByText(topic, { exact: true })).toBeVisible();
  for (const name of ["Previous period", "Next period", "Today"]) {
    await expect(controls.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  await expect(controls.getByText("All scheduled dates", { exact: true })).toBeVisible();
  if (process.env.KAIRO_AUDIT_PREVIEWS) {
    await controls.screenshot({ path: process.env.KAIRO_AUDIT_PREVIEWS + "/calendar-list-phone.png" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await controls.screenshot({ path: process.env.KAIRO_AUDIT_PREVIEWS + "/calendar-list-desktop.png" });
  }
  await page.reload();
  await expect(view.getByRole("button", { name: "List", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(list.getByText(topic, { exact: true })).toBeVisible();
  await view.getByRole("button", { name: "Month", exact: true }).click();
  await expect(page.getByText("December 2026", { exact: true })).toBeVisible();
  await controls.getByRole("button", { name: "Next period" }).press("Enter");
  await expect(page.getByText("January 2027", { exact: true })).toBeVisible();
  await controls.getByRole("button", { name: "Previous period" }).press("Enter");
  await expect(page.getByText("December 2026", { exact: true })).toBeVisible();
  await controls.getByRole("button", { name: "Previous period" }).press("Enter");
  await controls.getByRole("button", { name: "Today", exact: true }).press("Enter");
  await expect(page.getByText("December 2026", { exact: true })).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toMatchObject([
    { id: "command-ai", status: "scheduled", scheduledFor: "2099-12-10T10:00:00.000Z" }
  ]);
});

test("Calendar channel filters hide nonmatching drafts and restore them without scheduling", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  const filters = page.getByRole("group", { name: "Channel filter" });
  const draft = page.getByRole("button", { name: new RegExp(topic) });
  await expect(draft).toBeVisible();
  for (const channel of ["LinkedIn", "Facebook"]) {
    const filter = filters.getByRole("button", { name: channel, exact: true });
    await filter.press("Enter");
    await expect(filter).toHaveAttribute("aria-pressed", "true");
    await expect(draft).toHaveCount(0);
    await expect(page.getByText("No unscheduled content for these filters.")).toBeVisible();
  }
  const instagram = filters.getByRole("button", { name: "Instagram" });
  await instagram.press("Enter");
  await expect(instagram).toHaveAttribute("aria-pressed", "true");
  await expect(draft).toBeVisible();
  const all = filters.getByRole("button", { name: "All" });
  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(draft).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar drawer Edit opens the exact draft at its caption editor", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar?brand=brand-1");
  const topicButton = page.getByRole("button", { name: new RegExp(topic) });
  await expect(topicButton).toBeEnabled();
  await topicButton.press("Enter");
  const drawer = page.getByRole("dialog");
  // Wait for the drawer's focus effect to land on Close before pressing
  // Enter on Edit, so the effect cannot steal focus and activate Close.
  await expect(drawer.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await drawer.getByRole("link", { name: "Edit", exact: true }).press("Enter");
  await expect(page).toHaveURL(app + "/content/campaign-ai/asset-ai?brand=brand-1#caption-editor");
  const editor = page.getByRole("textbox", { name: "Content caption" });
  await expect(editor).toHaveAttribute("id", "caption-editor");
  await expect(editor).toBeInViewport();
  await expect.poll(() => editor.evaluate(node =>
    node.getBoundingClientRect().top >= document.querySelector(".topbar").getBoundingClientRect().bottom
  )).toBe(true);
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar campaign filter switches between each campaign and all drafts", async ({ page, request }) => {
  expect((await request.post("http://127.0.0.1:4189/__e2e/calendar-second-campaign")).ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar?brand=brand-1");
  await expect(page.getByLabel("Publishing time zone")).toBeEnabled();
  const campaign = page.getByRole("combobox", { name: "Campaign", exact: true });
  const workflow = page.getByRole("button", { name: new RegExp(topic) });
  const rider = page.getByRole("button", { name: /Find better light at a familiar stop/ });
  await expect(workflow).toBeVisible();
  await expect(rider).toBeVisible();
  await campaign.selectOption({ label: "Rider Photography" });
  await expect(workflow).toHaveCount(0);
  await expect(rider).toBeVisible();
  await campaign.selectOption({ label: "AI Workflow Education" });
  await expect(rider).toHaveCount(0);
  await expect(workflow).toBeVisible();
  await campaign.selectOption({ label: "All campaigns" });
  await expect(workflow).toBeVisible();
  await expect(rider).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar draft picker excludes unapproved drafts and View all drafts preserves the brand", async ({ page, request }) => {
  expect((await request.post("http://127.0.0.1:4189/__e2e/calendar-second-campaign")).ok()).toBe(true);
  await page.goto("/calendar?brand=brand-1");
  const open = page.getByRole("button", { name: "Schedule content", exact: true });
  await expect(open).toBeEnabled();
  await open.press("Enter");
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Choose content to schedule" })).toBeVisible();
  // Unapproved drafts are not offered in the schedule dialog at all.
  await expect(drawer.getByRole("button", { name: /Find better light at a familiar stop/ })).toHaveCount(0);
  await expect(drawer.getByText(/unapproved drafts cannot be scheduled/)).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Save schedule" })).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.getByRole("link", { name: "View all drafts" }).press("Enter");
  await expect(page).toHaveURL(app + "/content?brand=brand-1");
  await expect(page.getByRole("heading", { name: "Posts", exact: true })).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});

test("Calendar full preview opens the exact private draft without saving drawer edits", async ({ page, request }) => {
  await approveFixture(request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/calendar?brand=brand-1");
  const topicButton = page.getByRole("button", { name: new RegExp(topic) });
  await expect(topicButton).toBeEnabled();
  await topicButton.press("Enter");
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: topic, exact: true })).toBeVisible();
  // Wait for the drawer's focus effect to land on Close before editing
  // fields, so it cannot steal focus mid-interaction.
  await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await drawer.getByLabel("Date", { exact: true }).fill(firstDate);
  await drawer.getByLabel("Time", { exact: true }).fill("12:30");
  await expect(drawer.getByRole("button", { name: "Save schedule" })).toBeEnabled();
  await drawer.getByRole("link", { name: "Open full preview", exact: true }).press("Enter");
  await expect(page).toHaveURL(app + "/content/campaign-ai/asset-ai?brand=brand-1");
  await expect(page.getByRole("textbox", { name: "Content caption" })).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
  await page.goBack();
  await expect(page).toHaveURL(app + "/calendar?brand=brand-1");
  await expect(page.getByRole("button", { name: new RegExp(topic) })).toBeVisible();
  expect(await (await request.get(stub + "/calendar")).json()).toEqual([]);
});
