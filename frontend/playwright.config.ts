import { defineConfig, devices } from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '3200';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  // Vitest unit specs for e2e helpers live here; they are not browser tests.
  // M2.3b: the placement spec needs a backend with PLACEMENT_ENABLED=true (off
  // by default, and it would add the placement step to every onboarding spec).
  testIgnore: [
    '**/e2e/support/**',
    ...(process.env.PLACEMENT_ENABLED === 'true'
      ? []
      : ['**/learner-placement.spec.ts']),
  ],
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'desktop-1440',
      use: {
        ...devices['Desktop Chrome'],
        browserName: 'chromium',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'desktop-1024',
      // M2.7e: the keyboard-only runs cover desktop-1440 and mobile-390.
      grepInvert: /@keyboard/u,
      use: {
        ...devices['Desktop Chrome'],
        browserName: 'chromium',
        viewport: { width: 1024, height: 768 },
      },
    },
    {
      name: 'mobile-390',
      // M2.10a: the web frame (`@web`) only runs from 1024px.
      grepInvert: /@web/u,
      use: {
        ...devices['iPhone 13'],
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
      },
    },
    {
      name: 'tablet-768',
      // M2.7e: the keyboard-only runs cover desktop-1440 and mobile-390.
      // M2.10a: the web frame (`@web`) only runs from 1024px.
      grepInvert: /@keyboard|@web/u,
      use: {
        ...devices['iPad (gen 7)'],
        browserName: 'chromium',
        viewport: { width: 768, height: 1024 },
      },
    },
  ],
});
