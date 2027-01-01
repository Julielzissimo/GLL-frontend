import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./local-e2e",
  testMatch: "bid-pendencies.local.spec.js",
  workers: 1,
  timeout: 60000,
  use: { browserName: "chromium", headless: true, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: "python -m http.server 4179 --bind 127.0.0.1 --directory web",
    url: "http://127.0.0.1:4179",
    reuseExistingServer: false,
  },
});
