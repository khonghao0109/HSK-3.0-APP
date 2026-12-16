import { defineConfig, devices } from '@playwright/test';

// TN.1: smoke trên bản demo đang chạy. Không chạy trên CI,
// không tự dựng server, không đụng DB; bộ e2e chính ở playwright.config.ts.
export default defineConfig({
  testDir: './e2e-demo',
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    contextOptions: { reducedMotion: 'reduce' },
    baseURL: process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:3400',
  },
});
