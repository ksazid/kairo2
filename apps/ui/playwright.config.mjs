import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.mjs",
  // CI next-dev compiles routes on demand; 8s expect / 45s test
  // timed out on slow-but-working saves (Updating... in screenshot,
  // PR397 playwright failed twice, mobile-webkit green).
  timeout: process.env.CI ? 90_000 : 45_000,
  expect: { timeout: process.env.CI ? 20_000 : 8_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["line"], ["html", { outputFolder: "playwright-report", open: "never" }], ["json"]] : "line",
  use: {
    baseURL,
    browserName: process.env.KAIRO_E2E_BROWSER === "webkit" ? "webkit" : "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  webServer: [
    {
      command: "node e2e/stub-api.mjs",
      url: "http://127.0.0.1:4189/health",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000
    },
    {
      command: "node ../../node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 4173",
      url: `${baseURL}/api/e2e/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        KAIRO_API_URL: "http://127.0.0.1:4189",
        KAIRO_E2E: "1",
        KAIRO_WEEKLY_INSTAGRAM_PREVIEW: "1",
        OIDC_ISSUER: "",
        OIDC_CLIENT_SECRET: "fixture-not-a-secret"
      }
    }
  ]
});
