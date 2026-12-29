import { defineConfig } from '@playwright/test';
import config from './playwright.config.js';
export default defineConfig({
  ...config,
  testMatch: 'dashboard-portfolio.spec.js',
  webServer: { command: 'python -m http.server 4188 --bind 127.0.0.1 --directory web', url: 'http://127.0.0.1:4188', reuseExistingServer: !process.env.CI },
});
