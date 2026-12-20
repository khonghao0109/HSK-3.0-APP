import { readFile } from 'node:fs/promises';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';

/**
 * M5.5 (Q495) — trang Tổng quan `/admin` theo docs/ui_reference/admin/
 * dashboard.html. Số liệu nạp thẳng vào DB ở tháng 5 của một năm riêng cho mỗi
 * project, nên số trên trang là chính xác dù các project chạy chung một DB.
 */
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';
const userEmail = process.env.E2E_USER_EMAIL ?? 'user.frontend@example.test';
const userPassword = process.env.E2E_USER_PASSWORD ?? 'FrontendTest-User-123';
const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;

const YEARS: Record<string, number> = {
  'desktop-1440': 2021,
  'desktop-1024': 2022,
  'tablet-768': 2023,
  'mobile-390': 2024,
};

function rangeOf(testInfo: TestInfo) {
  const year = YEARS[testInfo.project.name];
  if (!year) throw new Error(`thiếu năm cho ${testInfo.project.name}`);
  return { year, query: `from=${year}-05-01&to=${year}-05-31` };
}

const wordWithoutMeaning = (year: number) => `鬣${year}-${runId}`;

/** 3 người học, 1 bài hoàn thành, 4 kết quả thi, 1 từ thiếu nghĩa trong tháng 5. */
function seed(year: number) {
  const people = [
    ['Nguyễn Minh Anh', 1],
    ['Trần Văn Nam', 2],
    ['Lê Thu Hà', 3],
  ] as const;
  const email = (n: number) =>
    sqlLiteral(`dash-${year}-${n}-${runId}@e2e.test`);
  const userId = (n: number) =>
    `(SELECT id FROM "User" WHERE email = ${email(n)})`;
  const testId = `(SELECT id FROM "Test" WHERE title = ${sqlLiteral(`Đề kiểm tra ${year} ${runId}`)})`;
  const lessonId = `(SELECT id FROM "Lesson" WHERE status = 'published' AND "deletedAt" IS NULL ORDER BY id LIMIT 1)`;
  const sections = sqlLiteral(
    JSON.stringify({
      schemaVersion: 1,
      sections: [
        { skill: 'listening', questionCount: 50, correctCount: 39 },
        { skill: 'reading', questionCount: 100, correctCount: 83 },
      ],
    }),
  );
  const result = (n: number, score: number, day: string) =>
    `(${userId(n)}, ${testId}, ${score}, 200, ${sections}::jsonb, '${year}-05-${day}')`;
  queryDisposableDb(`
    INSERT INTO "User" (email, name, password, role, "createdAt", "updatedAt")
    VALUES ${people
      .map(
        ([name, n]) =>
          `(${email(n)}, ${sqlLiteral(name)}, 'not-a-real-hash', 'user', '${year}-05-02', now())`,
      )
      .join(', ')};
    INSERT INTO "Test" ("levelId", title, duration, status, "updatedAt")
    SELECT id, ${sqlLiteral(`Đề kiểm tra ${year} ${runId}`)}, 30, 'draft', now()
    FROM "Level" WHERE code = 'HSK1';
    INSERT INTO "Result" ("userId", "testId", score, "maxScore", "detailJson", "createdAt")
    VALUES ${[
      result(1, 190, '31T03:24:00'),
      result(2, 172, '31T02:58:00'),
      result(3, 150, '20T02:00:00'),
      result(3, 90, '10T02:00:00'),
      // Kỳ trước (30 ngày của tháng 4 và 31/3): một bài 70%.
      `(${userId(3)}, ${testId}, 140, 200, ${sections}::jsonb, '${year}-04-15')`,
    ].join(', ')};
    INSERT INTO "LearningEvent" ("userId", type, "lessonId", "idempotencyKey", "occurredAt")
    VALUES (${userId(1)}, 'lesson_started', ${lessonId}, 'dash-a-${year}-${runId}', '${year}-05-12'),
           (${userId(1)}, 'lesson_completed', ${lessonId}, 'dash-b-${year}-${runId}', '${year}-05-31T02:12:00'),
           (${userId(2)}, 'lesson_started', ${lessonId}, 'dash-c-${year}-${runId}', '${year}-05-12');
    WITH word AS (
      INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", "pinyinTone", status, "isPure", "publishedAt", "updatedAt")
      VALUES (${sqlLiteral(wordWithoutMeaning(year))}, 'lie', 'lie', 'lie4', 'published', true, now(), now()) RETURNING id
    )
    INSERT INTO "WordLevel" ("wordId", "levelId")
    SELECT word.id, "Level".id FROM word, "Level" WHERE code = 'HSK1';
    UPDATE "User" SET "lastLoginAt" = '${year}-05-31T02:41:00' WHERE email = ${email(3)};
  `);
}

async function login(page: Page, email = adminEmail, password = adminPassword) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin\/|forbidden)/u);
}

function consoleIssues(page: Page): string[] {
  const issues: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning')
      issues.push(message.text());
  });
  page.on('pageerror', (error) => issues.push(error.message));
  return issues;
}

async function expectAccessibleWithoutHorizontalScroll(page: Page) {
  await page.mouse.move(0, 0);
  // Các khối hiện dần khi mở trang: chờ xong rồi mới đo tương phản.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((item) => item.finished)),
  );
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('M5.5 — trang Tổng quan', () => {
  // Từ đã xuất bản học viên thấy được: xoá cả khi test đỏ giữa chừng.
  test.afterEach(({}, testInfo) => {
    queryDisposableDb(
      `DELETE FROM "Word" WHERE hanzi = ${sqlLiteral(wordWithoutMeaning(rangeOf(testInfo).year))};`,
    );
  });

  test('số liệu, biểu đồ, bảng hoạt động đúng dữ liệu đã nạp; không lộ tên đầy đủ, email, IP', async ({
    page,
  }, testInfo) => {
    const { year, query } = rangeOf(testInfo);
    seed(year);
    const issues = consoleIssues(page);
    await login(page);
    await page.goto(`/admin?${query}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Tổng quan',
    );
    const kpi = (label: string) =>
      page.locator('.dash-kpi').filter({ hasText: label });
    await expect(kpi('Người học đang hoạt động')).toContainText('3');
    await expect(kpi('Người học đang hoạt động')).toContainText('↑ 200,0%');
    await expect(kpi('Tỷ lệ hoàn thành bài học')).toContainText('50,0%');
    // (95 + 86 + 75 + 45) / 4 = 75,25 → 75,3; kỳ trước 70.
    await expect(kpi('Điểm trung bình bài kiểm tra')).toContainText(
      '75,3 / 100',
    );
    await expect(kpi('Điểm trung bình bài kiểm tra')).toContainText(
      '↑ 5,3 điểm',
    );
    await expect(
      page.getByRole('region', { name: 'Phân bố điểm số' }).locator('li'),
    ).toHaveText([
      /90 – 100\s*25,0% \(1\)/u,
      /80 – 89\s*25,0% \(1\)/u,
      /70 – 79\s*25,0% \(1\)/u,
      /60 – 69\s*0,0% \(0\)/u,
      /< 60\s*25,0% \(1\)/u,
    ]);
    // CSP chặn style="" nên lát và thanh phải có kích thước thật.
    const bar = await page.locator('.dash-fill--listening').boundingBox();
    const track = await page.locator('.dash-bar').first().boundingBox();
    expect((bar?.width ?? 0) / (track?.width ?? 1)).toBeCloseTo(0.78, 1);
    await expect(page.locator('.dash-donut circle')).toHaveCount(4);

    // Q553: 70–100 thang mint, dưới 60 đỏ son (60–69 không có bài nào).
    const slices = page.locator('.dash-donut circle');
    for (const [index, color] of [
      'rgb(5, 92, 72)',
      'rgb(6, 122, 96)',
      'rgb(12, 147, 121)',
      'rgb(217, 59, 48)',
    ].entries())
      await expect(slices.nth(index)).toHaveCSS('stroke', color);
    const dots = page.locator('.dash-legend i');
    await expect(dots.nth(3)).toHaveCSS('background-color', 'rgb(201, 133, 0)');
    await expect(dots.nth(4)).toHaveCSS('background-color', 'rgb(217, 59, 48)');

    // Số từ thiếu nghĩa khác 0: đỏ cảnh báo, không phải màu chữ của ô bảng.
    await expect(
      page
        .locator('section[aria-labelledby="dash-words"] .dash-facts__alert')
        .first(),
    ).toHaveCSS('color', 'rgb(179, 38, 30)');

    const rows = page.locator('.dash-activity tbody tr');
    await expect(rows.first()).toContainText(`31/05/${year} 10:24`);
    await expect(rows.first()).toContainText('Nguyễn M. A.');
    await expect(rows.first()).toContainText('Điểm: 190/200');
    await expect(rows.filter({ hasText: 'Đăng nhập' })).toContainText(
      'Lê T. H.',
    );
    const main = await page.locator('main').innerText();
    expect(main).not.toMatch(/Minh Anh|Thu Hà|@e2e\.test|\bIP\b/u);

    await expectAccessibleWithoutHorizontalScroll(page);
    await page.screenshot({
      path: testInfo.outputPath('dashboard.png'),
      fullPage: true,
    });
    // A-P1: bốn khối hiện dần một lần khi mở trang.
    const blocks = page.locator('.dash-kpis, .dash-panels, .dash-activity');
    await expect(blocks).toHaveCount(4);
    for (const [reducedMotion, name] of [
      ['no-preference', 'adm-fade-in'],
      ['reduce', 'none'],
    ] as const) {
      await page.emulateMedia({ reducedMotion });
      for (const block of await blocks.all())
        await expect(block).toHaveCSS('animation-name', name);
    }

    const activity = page.locator('.dash-activity');
    const wrap = activity.getByRole('region');
    // Bảng ở đáy thẻ theo góc bo, vòng focus không bị cắt.
    // Thẻ bo 16px, viền 1px: mép trong bo 15px.
    for (const corner of ['left', 'right'])
      await expect(wrap).toHaveCSS(`border-bottom-${corner}-radius`, '15px');
    await page.keyboard.press('Tab');
    await wrap.focus();
    await expect(wrap).not.toHaveCSS('box-shadow', 'none');
    for (const corner of ['left', 'right'])
      await expect(wrap).toHaveCSS(`border-bottom-${corner}-radius`, '15px');
    await expect(activity).toHaveCSS('overflow', 'visible');
    await expect(
      page.locator('section[aria-labelledby="dash-words"]'),
    ).toHaveCSS('overflow', 'hidden');

    expect(issues).toEqual([]);
  });

  test('đổi khoảng ngày bằng form; khoảng sai báo lỗi, không vỡ trang', async ({
    page,
  }, testInfo) => {
    const { year } = rangeOf(testInfo);
    await login(page);
    await page.goto('/admin');
    await page.locator('.dash-range summary').click();
    await page.getByLabel('Từ ngày').fill(`${year}-02-01`);
    await page.getByLabel('Đến ngày').fill(`${year}-02-03`);
    await expectAccessibleWithoutHorizontalScroll(page);
    await page.getByRole('button', { name: 'Áp dụng' }).click();
    await page.waitForURL(`**/admin?from=${year}-02-01&to=${year}-02-03`);
    await expect(
      page.getByText('Chưa có hoạt động nào của người học trong kỳ này.'),
    ).toBeVisible();

    await page.goto(`/admin?from=${year}-02-03&to=${year}-02-01`);
    await expect(
      page.getByRole('alert').filter({ hasText: 'Khoảng thời gian' }),
    ).toBeVisible();
    await expect(page.getByLabel('Từ ngày')).toBeVisible();
    await expectAccessibleWithoutHorizontalScroll(page);
  });

  test('Xuất báo cáo tải CSV đúng khoảng đang xem', async ({
    page,
  }, testInfo) => {
    const { year, query } = rangeOf(testInfo);
    await login(page);
    await page.goto(`/admin?${query}`);
    const downloading = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Xuất báo cáo' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(
      `tong-quan-${year}-05-01-${year}-05-31.csv`,
    );
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv).toContain('Phân bố điểm,90 – 100,1,');
    expect(csv).toContain('Bài thi,Bài đã chấm,4,1');
    expect(csv).not.toMatch(/Nguyễn|Trần|Lê T/u);
  });

  test('sidebar mở Tổng quan; người học bị chặn, khách về đăng nhập', async ({
    page,
    request,
  }) => {
    const anonymous = await request.get('/api/admin/dashboard/export');
    expect(anonymous.status()).toBe(401);
    await page.goto('/admin');
    await page.waitForURL(/\/login/u);

    await login(page);
    const menu = page.getByRole('button', { name: 'Mở hoặc thu gọn menu' });
    if (await menu.isVisible()) await menu.click();
    await page
      .getByRole('complementary', { name: 'Điều hướng quản trị' })
      .getByRole('link', { name: 'Tổng quan' })
      .click();
    await page.waitForURL(/\/admin$/u);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Tổng quan',
    );

    await page.context().clearCookies();
    await login(page, userEmail, userPassword);
    // Trang đăng nhập admin không cấp phiên cho người học (403 của API: e2e backend).
    await expect(page).toHaveURL(/\/forbidden/u);
    await page.goto('/admin');
    await page.waitForURL(/\/login/u);
  });
});
