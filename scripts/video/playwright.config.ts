import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

/** Own port, as in the e2e config, so a video run can sit beside a test run. */
const PORT = Number(process.env.VIDEO_PORT ?? 3800 + (process.pid % 100));
process.env.VIDEO_PORT = String(PORT);

/**
 * `npm run video`: drives the real app with YouTube faked and made-up songs, then builds the how-to
 * videos from the stills (see docs/video.md). Rooms are kept in memory.
 */
export default defineConfig({
  testDir: ".",
  testMatch: "*.video.ts",
  workers: 1,
  fullyParallel: false,
  // Capture, then filming and encoding both shapes and the loop: about half an hour here.
  timeout: 60 * 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: {
      executablePath:
        process.env.E2E_CHROMIUM ??
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    },
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    cwd: "../..",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      BONFIRE_FAKE_YOUTUBE: "1",
      DATABASE_URL: "",
      POSTGRES_URL: "",
      NEXT_DIST_DIR: ".next-e2e",
    },
  },
});
