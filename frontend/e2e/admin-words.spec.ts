import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { queryDisposableDb } from './support/disposable-db';
import { BACKEND, backendLogin } from './support/learner-fixtures';

/**
 * M5.4 (Q460): màn Từ vựng qua BFF thật. Chạy với `--project=desktop-1440
 * --project=desktop-1024`; chữ Hán sinh theo thời điểm + project để hai
 * project không trùng `(hanzi, pinyin, pinyinTone)`.
 */

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';

const PROJECT_OFFSET: Record<string, number> = {
  'desktop-1440': 1,
  'desktop-1024': 2,
  'tablet-768': 3,
  'mobile-390': 4,
};
const DIGITS = '零一二三四五六七八九';

const wordsToArchive = new Set<number>();

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Mật khẩu').fill(adminPassword);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin\/exercises|forbidden)/u);
}

async function expectAccessibleWithoutHorizontalScroll(page: Page) {
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(axe.violations).toEqual([]);
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('M5.4 — Từ vựng (admin)', () => {
  test.beforeAll(() => {
    const status = queryDisposableDb(
      `SELECT status FROM "Level" WHERE code = 'HSK1' AND "deletedAt" IS NULL`,
    ).trim();
    expect(status, 'Level HSK1 phải có trong DB e2e').not.toBe('');
  });

  test.afterAll(async ({ request }) => {
    const ids = [...wordsToArchive];
    wordsToArchive.clear();
    if (ids.length === 0) return;
    const token = await backendLogin(request, adminEmail, adminPassword);
    for (const id of ids) {
      const response = await request.post(
        `${BACKEND}/admin/cms/words/${id}/archive`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      expect(response.ok(), `archive word ${id}`).toBe(true);
    }
  });

  test('thêm từ 1 nghĩa → duyệt → xuất bản → thấy trong danh sách → sửa nghĩa', async ({
    page,
  }, testInfo) => {
    const seed = Date.now() * 10 + (PROJECT_OFFSET[testInfo.project.name] ?? 0);
    const hanzi = `词${[...String(seed)].map((d) => DIGITS[Number(d)]).join('')}`;

    await loginAsAdmin(page);
    await page.goto('/admin/words');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Từ vựng' }),
    ).toBeVisible();
    await expect(
      // ≤900px the sidebar is a closed drawer: the link is in the DOM but hidden.
      page.getByRole('link', {
        name: 'Từ vựng',
        exact: true,
        includeHidden: true,
      }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    // M1.2a (Q460): không duyệt nghĩa ở màn này, chỉ link tới màn duyệt theo lô.
    await expect(
      page.getByRole('link', { name: 'Duyệt nghĩa theo lô' }),
    ).toHaveAttribute('href', '/admin/meanings');
    await expectAccessibleWithoutHorizontalScroll(page);

    await page.getByRole('link', { name: 'Thêm từ' }).click();
    await page.waitForURL('**/admin/words/new');
    await page.getByLabel(/^Chữ Hán/u).fill(hanzi);
    await page.getByLabel(/^Pinyin \*/u).fill('cí shì');
    await page.getByLabel(/^Pinyin số thanh/u).fill('ci2 shi4');
    await page.getByRole('checkbox', { name: 'HSK 1' }).check();
    await page.getByLabel(/^Nghĩa tiếng Việt 1/u).fill('từ thử e2e');
    await expectAccessibleWithoutHorizontalScroll(page);
    await page.getByRole('button', { name: 'Tạo từ' }).click();
    await page.waitForURL(/\/admin\/words\/\d+$/u);
    const wordId = Number(/words\/(\d+)$/u.exec(page.url())?.[1]);
    wordsToArchive.add(wordId);

    await expect(page.getByLabel(/^Nghĩa tiếng Việt 1/u)).toHaveValue(
      'từ thử e2e',
    );
    await expectAccessibleWithoutHorizontalScroll(page);

    await page.getByRole('radio', { name: 'Duyệt' }).check();
    await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
    const publish = page.getByRole('button', { name: 'Xuất bản', exact: true });
    await expect(publish).toBeEnabled();
    await publish.click();
    await expect(
      page.locator('.adm-badge--ok', { hasText: 'Đã xuất bản' }).first(),
    ).toBeVisible();

    await page.goto(`/admin/words?q=${encodeURIComponent(hanzi)}`);
    // Table row on desktop, card (list item) at ≤900px.
    const row = page
      .getByRole('row', { name: `Từ ${hanzi}` })
      .or(page.getByRole('listitem', { name: `Từ ${hanzi}` }))
      .filter({ visible: true });
    await expect(row).toBeVisible();
    await expect(row.getByText('Đã xuất bản')).toBeVisible();
    await expect(row.getByText('từ thử e2e')).toBeVisible();
    await expect(row.getByText('HSK 1', { exact: true })).toBeVisible();

    await row.getByRole('link', { name: `Sửa từ ${hanzi}` }).click();
    await page.waitForURL(`**/admin/words/${wordId}`);
    await page.getByLabel(/^Nghĩa tiếng Việt 1/u).fill('từ thử e2e (sửa)');
    await page.getByRole('button', { name: 'Lưu bản sửa' }).click();
    await expect(page.getByText('Bản sửa 2', { exact: true })).toBeVisible();
    await expect(page.getByLabel(/^Nghĩa tiếng Việt 1/u)).toHaveValue(
      'từ thử e2e (sửa)',
    );
  });
});
