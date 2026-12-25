import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * Own server port: E2E_PORT, else one derived from the process id so parallel agents' runs do not
 * collide. Exported so Playwright's workers (which load this file again) reuse the same one.
 */
const PORT = Number(process.env.E2E_PORT ?? 3400 + (process.pid % 400));
process.env.E2E_PORT = String(PORT);

/**
 * A whole party in separate browser contexts (`npm run test:e2e`): a host screen and guests' phones, with
 * YouTube faked in the browser (e2e/fake-youtube.ts) and on the server. Rooms are kept in memory.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    ...devices["Pixel 7"],
    baseURL: `http://localhost:${PORT}`,
    launchOptions: {
      // E2E_CHROMIUM: a browser already on the machine (e.g. a cloud container's), when Playwright's own is missing.
      executablePath:
        process.env.E2E_CHROMIUM ??
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    },
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      BONFIRE_FAKE_YOUTUBE: "1",
      // In memory: the test needs no database.
      DATABASE_URL: "",
      POSTGRES_URL: "",
      NEXT_DIST_DIR: ".next-e2e",
    },
  },
});
