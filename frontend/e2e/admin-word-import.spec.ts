import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';

/**
 * M5.4 (Q99) — nhập từ vựng là loại "Từ vựng" ở trang Nhập dữ liệu, qua BFF
 * thật. Từ là chữ Hán ngẫu nhiên mỗi lượt; dọn bằng cách lưu trữ trong DB.
 */
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';
const DATA_SOURCE_CODE = 'FRONTEND_CONSOLE_V1';
const created: string[] = [];

function randomHanzi(): string {
  const hanzi = Array.from({ length: 3 }, () =>
    String.fromCodePoint(0x4e00 + Math.floor(Math.random() * 0x51a5)),
  ).join('');
  created.push(hanzi);
  return hanzi;
}

async function openWordImport(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Mật khẩu').fill(adminPassword);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/admin\//u);
  await page.goto('/admin/import');
  await page.getByLabel('Loại dữ liệu').selectOption('word');
  await page.waitForURL(/\/admin\/import\?type=word$/u);
  const source = await page
    .locator('#import-source option')
    .filter({ hasText: DATA_SOURCE_CODE })
    .getAttribute('value');
  await page.selectOption('#import-source', source ?? '');
}

async function previewFile(page: Page, name: string, rows: unknown[]) {
  await page.setInputFiles('#import-file', {
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(rows), 'utf8'),
  });
  await page.getByRole('button', { name: /Xem trước & kiểm tra/u }).click();
  await expect(page.getByText('Kết quả kiểm tra')).toBeVisible();
}

async function expectAccessibleWithoutHorizontalScroll(page: Page) {
  await page.mouse.move(0, 0);
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

const commitButton = (page: Page) =>
  page.getByRole('button', { name: /^Nhập dữ liệu$/u });

test.afterAll(() => {
  if (created.length === 0) return;
  queryDisposableDb(
    `UPDATE "Word" SET status = 'archived', "deletedAt" = now() WHERE hanzi IN (${created.map(sqlLiteral).join(', ')})`,
  );
});

test.describe('M5.4 — nhập từ vựng JSON', () => {
  test('từ mới thành bản nháp; nhập lại cùng từ chỉ thêm bản sửa, không tạo từ trùng', async ({
    page,
  }) => {
    const hanzi = randomHanzi();
    const row = {
      hanzi,
      pinyin: 'cè shì',
      pinyinTone: 'ce4 shi4',
      meanings: [{ meaningVi: 'kiểm thử' }],
    };
    await openWordImport(page);
    await previewFile(page, 'tu-vung.json', [row]);
    await expect(
      page.getByText(
        '1 từ mới, 0 từ đã có sẽ thêm bản sửa nháp, 0 từ không thay đổi.',
      ),
    ).toBeVisible();
    await expectAccessibleWithoutHorizontalScroll(page);
    await commitButton(page).click();
    await expect(page.getByRole('status')).toHaveText(
      'Đã nhập 1 từ ở dạng bản nháp, chờ duyệt.',
    );

    await page.getByRole('button', { name: 'Nhập tệp khác' }).click();
    await previewFile(page, 'tu-vung-2.json', [
      { ...row, pinyin: 'ceshi', meanings: [{ meaningVi: 'thử nghiệm' }] },
    ]);
    await expect(
      page.getByText(
        '0 từ mới, 1 từ đã có sẽ thêm bản sửa nháp, 0 từ không thay đổi.',
      ),
    ).toBeVisible();
    await commitButton(page).click();
    await expect(page.getByRole('status')).toHaveText(
      'Đã nhập 1 từ ở dạng bản nháp, chờ duyệt.',
    );
    expect(
      queryDisposableDb(
        `SELECT count(*) || '|' || min(status::text) FROM "Word" WHERE hanzi = ${sqlLiteral(hanzi)}`,
      ),
    ).toBe('1|draft');
    await page.getByRole('link', { name: 'Xem từ vựng' }).click();
    await page.waitForURL(/\/admin\/words$/u);
  });

  test('dòng lỗi hiện nhãn tiếng Việt và khoá nút nhập', async ({ page }) => {
    const hanzi = randomHanzi();
    await openWordImport(page);
    await previewFile(page, 'tu-vung-loi.json', [
      { hanzi, pinyin: 'ce', levelIds: [2_147_483_000] },
      { pinyin: 'ce' },
    ]);
    const table = page.getByRole('table');
    await expect(table).toContainText('Cấp độ không tồn tại.');
    await expect(table).toContainText('Thiếu trường bắt buộc.');
    await expect(commitButton(page)).toBeDisabled();
    await expectAccessibleWithoutHorizontalScroll(page);
  });
});
