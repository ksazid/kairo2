import { test, expect } from "@playwright/test";
const api = "http://127.0.0.1:4189";
test.beforeEach(async ({ context, request }) => {
  await request.post(`${api}/__e2e/reset`);
  await context.addCookies([{ name:"kairo_access_token",value:"e2e-token",url:"http://127.0.0.1:4173" }]);
});

test("workspace owner creates and revokes an invitation without sending anything", async ({ page }) => {
  await page.goto("/settings?tab=team&brand=brand-1");
  const section = page.getByRole("region",{name:"Workspace access"});
  await expect(section.getByText("Kairo E2E (you)")).toBeVisible();
  await section.getByRole("textbox",{name:"Invite email",exact:true}).fill("member@example.test");
  await section.getByRole("button",{name:"Create invitation",exact:true}).click();
  await expect(section.getByText("Invitation created. Kairo has not sent it.")).toBeVisible();
  await expect(section.getByRole("textbox",{name:"Invitation code",exact:true})).toHaveValue("Q".repeat(43));
  await section.getByRole("button",{name:"Revoke invitation",exact:true}).click();
  await expect(section.getByText("Invitation revoked.",{exact:true})).toBeVisible();
  await expect(section.getByRole("textbox",{name:"Invitation code",exact:true})).toHaveCount(0);
});

test("workspace owner downloads the workspace summary export", async ({ page }) => {
  await page.goto("/settings?tab=workspace&brand=brand-1");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link",{name:"Download workspace summary",exact:true}).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("kairo-workspace-summary.json");
  const stream = await download.createReadStream();
  let text = "";
  for await (const chunk of stream) text += chunk;
  expect(JSON.parse(text)).toMatchObject({exportType:"workspace-summary",workspace:{id:"ws-1"}});
});

test("workspace member only sees their role and cannot create invitations", async ({ page, request }) => {
  await request.post(`${api}/__e2e/team-member`);
  await page.goto("/settings?tab=team&brand=brand-1");
  const section = page.getByRole("region",{name:"Workspace access"});
  await expect(section.getByText("Only workspace owners can see the full roster and invitations.")).toBeVisible();
  await expect(section.getByRole("button",{name:"Create invitation",exact:true})).toHaveCount(0);
  await expect(section.getByRole("button",{name:"Accept invitation",exact:true})).toBeVisible();
});

test("account settings save and reload personal in-app alert preferences", async ({ page }) => {
  await page.goto("/settings?tab=account&brand=brand-1");
  const option = page.getByRole("checkbox",{name:"Publishing failures",exact:true});
  await expect(option).toBeChecked();
  await option.uncheck();
  await page.getByRole("button",{name:"Save alert preferences",exact:true}).click();
  await expect(page.getByText("In-app alert preferences saved.",{exact:true})).toBeVisible();
  await page.reload();
  await expect(option).not.toBeChecked();
});

test("Account Open Channels opens the real Channels and Publishing panel", async ({ page }) => {
  await page.goto("/settings?tab=account&brand=brand-1");
  await page.getByRole("button", { name: "Open Channels", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Channels & Publishing", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Connected channels", exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("brand")).toBe("brand-1");
});

test("owner can cancel, change, reload, and remove another fixture member's access", async ({ page }) => {
  const owner = { accountId: "acct-1", displayName: "Kairo E2E", role: "owner", self: true };
  const person = { accountId: "acct-qa", displayName: "Private QA member", role: "member", self: false };
  const writes = [];
  let active = true;
  await page.route("**/api/settings/workspace**", async route => {
    const req = route.request();
    if (req.method() === "GET" && new URL(req.url()).searchParams.get("action") === "team") {
      return route.fulfill({ json: { role: "owner", members: active ? [owner, person] : [owner], invitations: [] } });
    }
    if (req.method() === "POST") {
      const data = req.postDataJSON();
      writes.push(data);
      if (data.change === "remove") active = false;
      else person.role = data.change;
      return route.fulfill({ json: { ok: true } });
    }
    return route.continue();
  });
  await page.goto("/settings?tab=team&brand=brand-1");
  const section = page.getByRole("region", { name: "Workspace access" });
  const row = section.getByRole("article").filter({ hasText: person.displayName });
  const makeOwner = row.getByRole("button", { name: "Make owner", exact: true });
  page.once("dialog", dialog => dialog.dismiss());
  await makeOwner.click();
  expect(writes).toEqual([]);
  await expect(makeOwner).toBeEnabled();

  page.once("dialog", dialog => dialog.accept());
  await makeOwner.click();
  await expect(row.getByRole("button", { name: "Make member", exact: true })).toBeVisible();
  expect(writes[0]).toMatchObject({ action: "access", targetId: "acct-qa", change: "owner" });
  await page.reload();
  await expect(row.getByRole("button", { name: "Make member", exact: true })).toBeVisible();

  page.once("dialog", dialog => dialog.accept());
  await row.getByRole("button", { name: "Make member", exact: true }).click();
  await expect(makeOwner).toBeVisible();
  expect(writes[1]).toMatchObject({ action: "access", targetId: "acct-qa", change: "member" });

  page.once("dialog", dialog => dialog.accept());
  await row.getByRole("button", { name: "Remove access", exact: true }).click();
  await expect(row).toHaveCount(0);
  expect(writes[2]).toMatchObject({ action: "access", targetId: "acct-qa", change: "remove" });
  await page.reload();
  await expect(section.getByText("Kairo E2E (you)")).toBeVisible();
  await expect(row).toHaveCount(0);
});

test("each personal alert preference can be independently changed and restored", async ({ page }) => {
  await page.goto("/settings?tab=account&brand=brand-1");
  const options = ["Content ready for approval", "Publishing failures", "Connections that need attention"].map(name =>
    page.getByRole("checkbox", { name, exact: true }));
  await expect(options[0]).toBeVisible();
  const original = await Promise.all(options.map(control => control.isChecked()));
  const save = page.getByRole("button", { name: "Save alert preferences", exact: true });
  for (const [index, control] of options.entries()) {
    await control.setChecked(!original[index]);
    await save.click();
    await expect(page.getByText("In-app alert preferences saved.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(control).toBeChecked({ checked: !original[index] });
    for (const [otherIndex, other] of options.entries()) {
      if (otherIndex !== index) await expect(other).toBeChecked({ checked: original[otherIndex] });
    }
    await control.setChecked(original[index]);
    await save.click();
    await expect(page.getByText("In-app alert preferences saved.", { exact: true })).toBeVisible();
  }
});

test("opening Channels does not start an Instagram connection before Connect is clicked", async ({ page }) => {
  const startRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/channels/instagram/start") startRequests.push(request.url());
  });
  await page.goto("/settings?tab=channels&brand=brand-1");
  await expect(page.getByRole("heading", { name: "Connected channels", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Connect Instagram", exact: true }))
    .toHaveAttribute("href", "/channels/instagram/start?brand=brand-1");
  await page.waitForTimeout(1000);
  expect(startRequests).toEqual([]);
});

for (const width of [320, 390, 1366]) {
  test(`channel Disconnect geometry at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/settings?tab=channels&brand=brand-1");
    await expect(page.getByRole("heading", { name: "Connected channels", exact: true })).toBeVisible();
    const geo = await page.evaluate(() => {
      const btns=[...document.querySelectorAll("button,a")].filter(n=>/^(Disconnect|View)$/.test(n.textContent.trim()));
      return { overflow: document.documentElement.scrollWidth-innerWidth,
        bad: btns.filter(n=>{const r=n.getBoundingClientRect();const card=n.closest("article,section");const c=card?.getBoundingClientRect();
          return r.height<44||n.scrollWidth>n.clientWidth+1||(c&&(r.left<c.left-1||r.right>c.right+1));}).map(n=>n.textContent.trim()) };
    });
    expect(geo.overflow).toBeLessThanOrEqual(0);
    expect(geo.bad).toEqual([]);
  });
}
