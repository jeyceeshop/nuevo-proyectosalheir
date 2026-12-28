import { generatePin } from "./server/auth.js";
process.env.PLAYWRIGHT_PIN ??= generatePin();
import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  timeout: 120000,
  expect: { timeout: 6000 },
  use: {
    actionTimeout: 7000,
    baseURL: "http://127.0.0.1:5194",
    reducedMotion: "reduce",
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
    },
  },
  webServer: {
    command: "node --import tsx server/test-site.ts",
    url: "http://127.0.0.1:5194",
    reuseExistingServer: false,
  },
});
