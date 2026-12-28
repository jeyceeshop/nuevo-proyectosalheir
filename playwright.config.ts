import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  timeout: 120000,
  expect: { timeout: 6000 },
  use: {
    actionTimeout: 7000,
    baseURL: "http://localhost:5173",
    reducedMotion: "reduce",
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
    },
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: true,
  },
});
