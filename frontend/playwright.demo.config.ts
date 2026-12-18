import { defineConfig, devices } from '@playwright/test';

// TN.1/TN.4: chạy trên một bản demo đang chạy, chỉ bằng URL (DEMO_BASE_URL, DEMO_MAIL_URL).
// Không chạy trên CI, không tự dựng server, không đụng DB; bộ e2e chính ở playwright.config.ts.
const out = process.env.DEMO_OUTPUT_DIR ?? '/tmp/hsk-e2e-demo';

export default defineConfig({
  testDir: './e2e-demo',
  workers: 1,
  retries: 0,
  timeout: 10 * 60_000,
  // Kết quả nằm ngoài repo; DEMO_OUTPUT_DIR để giữ ảnh của từng lượt.
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: `${out}/report` }],
  ],
  outputDir: `${out}/results`,
  use: {
    // Một thao tác kẹt phải đỏ nhanh, không chờ hết 10 phút của cả test.
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    contextOptions: { reducedMotion: 'reduce' },
    baseURL: process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:3400',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [
    {
      name: 'desktop-1440',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-390',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
});
