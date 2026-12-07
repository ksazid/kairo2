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
