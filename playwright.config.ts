import { defineConfig, devices } from "@playwright/test"

/*
 * Browser tests against the local dev server (port 3002, or E2E_PORT). Local
 * dev signs every request in as DEV_AUTH_USER_ID, a real account, so each test
 * makes its own uniquely keyed project and deletes it (see tests/e2e/fixtures.ts).
 * Run with `npm run test:e2e`, which loads .env.development.local; it reuses a
 * running dev server on that port or starts one.
 */
const port = Number(process.env.E2E_PORT ?? 3002)
process.env.E2E_BASE_URL = `http://localhost:${port}`

const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } }

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["line"]],
  outputDir: "./test-results",
  use: {
    baseURL: process.env.E2E_BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: desktop },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    // Dark mode reruns only the smoke tests (tagged `@smoke`).
    { name: "dark", grep: /@smoke/, use: { ...desktop, colorScheme: "dark" } },
  ],
  webServer: {
    command: `npx next dev -p ${port}`,
    // A mintask page, so another app on the same port never counts as ready.
    url: `${process.env.E2E_BASE_URL}/projects`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
