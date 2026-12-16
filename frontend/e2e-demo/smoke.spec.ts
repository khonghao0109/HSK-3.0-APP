import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

// TN.1: vòng ngắn trên bản demo đang chạy với dữ liệu thật đã nạp. Chạy:
//   DEMO_ADMIN_EMAIL=… DEMO_ADMIN_PASSWORD=… npx playwright test -c playwright.demo.config.ts
// Không in mật khẩu: giá trị chỉ lấy từ môi trường.

test('học viên mới: đăng ký, mở bài, tra từ, nghe phát âm, mở đề thi', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const shot = async (name: string) => {
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  };
  const serverErrors: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 500 || response.status() === 429)
      serverErrors.push(
        `${response.status()} ${new URL(response.url()).pathname}`,
      );
  });

  await page.goto('/sign-up');
  await page.getByLabel('Email').fill(`smoke-pw-${Date.now()}@example.test`);
  await page
    .getByLabel('Mật khẩu', { exact: true })
    .fill(`Sm-${randomBytes(12).toString('hex')}`);
  await page.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý/ }).check();
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(page).toHaveURL(/\/onboarding\/course/);
  // Các bước chọn mục tiêu đã có bộ e2e chính kiểm; ở đây chỉ cần một học viên sẵn sàng học.
  const onboarded = await page.evaluate(async () => {
    const response = await fetch('/api/learner/onboarding/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        learningPurpose: 'hsk_exam',
        targetBand: 1,
        dailyMinutes: 15,
        reminderEnabled: false,
        reminderTime: null,
        startDate: new Date().toLocaleDateString('sv'),
      }),
    });
    return response.status;
  });
  expect(onboarded).toBe(200);

  await page.goto('/learn/path');
  await page.locator('a[href^="/learn/lessons/"]:visible').first().click();
  await expect(page).toHaveURL(/\/learn\/lessons\/\d+/);
  await expect(page.locator('h1')).toBeVisible();
  await shot('1-lesson');

  await page.goto('/learn/courses/HSK2_TEXTBOOK');
  await expect(page.locator('h1')).toBeVisible();
  await shot('2-textbook-course');

  await page.goto('/learn/dictionary?q=谢谢');
  await page.getByRole('link', { name: /谢谢/ }).first().click();
  await expect(page).toHaveURL(/\/learn\/dictionary\/\d+/);
  const audio = page.waitForResponse(
    (response) =>
      /\/api\/learner\/media\/\d+\/content/.test(response.url()) &&
      response.ok(),
  );
  await page
    .getByRole('button', { name: /^Nghe phát âm/ })
    .first()
    .click();
  expect((await audio).headers()['content-type']).toBe('audio/mpeg');
  await shot('3-word');

  await page.goto('/learn/exam');
  await page
    .locator('a[href^="/learn/exam/"]:not([href$="/history"]):visible')
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Bắt đầu thi' })).toBeVisible();
  await shot('4-exam');

  expect(serverErrors).toEqual([]);
});

test('quản trị viên: đăng nhập, mở Tổng quan', async ({ page }, testInfo) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.DEMO_ADMIN_EMAIL ?? '');
  await page.getByLabel('Mật khẩu').fill(process.env.DEMO_ADMIN_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/admin/);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tổng quan');
  await expect(page.locator('.dash-kpi').first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('admin.png') });
});
