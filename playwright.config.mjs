import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  retries: 1,
  use: {
    baseURL: 'http://localhost:4173',
    headless: true,
  },
  webServer: {
    // This command runs a full production build (Vite build + PWA precache +
    // prerender of every tool page) before starting the preview server, which
    // takes well over 15s in CI. The timeout covers build + boot, so keep it
    // generous — a tight value here is a flaky "Timed out waiting from
    // config.webServer" failure, not a real test failure.
    command: 'npm run build && npm run preview',
    port: 4173,
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
})
