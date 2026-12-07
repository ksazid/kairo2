import { test, expect } from "@playwright/test";

test("an unavailable login lands on a public retry screen without looping", async ({ request, page }) => {
  const returnTo = "/brand-kit?brand=brand-1";
  const login = "/auth/login?returnTo=" + encodeURIComponent(returnTo);
  const response = await request.get(login, { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  const destination = new URL(response.headers().location);
  expect(destination.pathname).toBe("/auth/retry");
  expect(destination.searchParams.get("returnTo")).toBe(returnTo);

  await page.goto(login);
  await expect(page.getByRole("heading", { name: "Can’t sign in right now" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Try signing in again" })).toHaveAttribute("href", login);
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
});

test("an expired callback stops on the retry screen without exposing provider text", async ({ page }) => {
  await page.goto("/auth/callback?error_description=private-provider-message");
  await expect(page.getByRole("heading", { name: "Can’t sign in right now" })).toBeVisible();
  await expect(page.getByText("This sign-in attempt expired.", { exact: false })).toBeVisible();
  await expect(page.getByText("private-provider-message")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Try signing in again" })).toHaveAttribute("href", "/auth/login?returnTo=%2F");
});
