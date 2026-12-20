import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import { BACKEND, backendLogin } from './support/learner-fixtures';

/**
 * M5.4 (Q458): màn Cấp độ, tab Truyện và Soạn truyện qua BFF thật. Chạy với
 * `--project=desktop-1440 --project=desktop-1024`; dữ liệu theo hậu tố project
 * để hai project chạy song song không đụng nhau.
 */

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';

/** Mỗi project sửa một cấp riêng. */
// The stack seed has HSK1, HSK2, HSK3 and HSK7_9; projects run one after
// another and each restores the name it changed.
const LEVEL_BY_PROJECT: Record<string, string> = {
  'desktop-1440': 'HSK2',
  'desktop-1024': 'HSK3',
  'tablet-768': 'HSK2',
  'mobile-390': 'HSK3',
};

const storiesToArchive = new Set<number>();
let renamedLevel: { code: string; name: string } | null = null;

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

test.describe('M5.4 — Cấp độ và Truyện (admin)', () => {
  test.beforeAll(() => {
    // Xuất bản truyện cần Level published (STORY_LEVEL_NOT_PUBLISHED); seed
    // e2e phải có HSK1 published, không thì đỏ ở đây với lý do rõ.
    const status = queryDisposableDb(
      `SELECT status FROM "Level" WHERE code = 'HSK1' AND "deletedAt" IS NULL`,
    ).trim();
    expect(status, 'Level HSK1 phải published trong DB e2e').toBe('published');
  });

  test.afterEach(async ({ request }) => {
    if (renamedLevel) {
      queryDisposableDb(
        `UPDATE "Level" SET name = ${sqlLiteral(renamedLevel.name)} WHERE code = ${sqlLiteral(renamedLevel.code)}`,
      );
      renamedLevel = null;
    }
    const ids = [...storiesToArchive];
    storiesToArchive.clear();
    if (ids.length === 0) return;
    const token = await backendLogin(request, adminEmail, adminPassword);
    for (const id of ids) {
      const response = await request.post(
        `${BACKEND}/admin/cms/stories/${id}/archive`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      expect(response.ok(), `archive story ${id}`).toBe(true);
    }
  });

  test('màn Cấp độ: mọi cấp trong DB gồm HSK 7–9, không có "Thêm cấp", sửa tên rồi khôi phục', async ({
    page,
  }, testInfo) => {
    const code = LEVEL_BY_PROJECT[testInfo.project.name] ?? 'HSK2';
    const label = `HSK ${code.slice(3)}`;
    const original = queryDisposableDb(
      `SELECT name FROM "Level" WHERE code = ${sqlLiteral(code)}`,
    ).trim();
    expect(original, `Level ${code} phải có trong DB e2e`).not.toBe('');
    renamedLevel = { code, name: original };

    await loginAsAdmin(page);
    await page.goto('/admin/levels');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cấp độ' }),
    ).toBeVisible();
    const table = page.getByRole('table', { name: 'Danh sách cấp độ HSK' });
    const levelCount = Number(
      queryDisposableDb(
        'SELECT count(*) FROM "Level" WHERE "deletedAt" IS NULL',
      ).trim(),
    );
    expect(levelCount).toBeGreaterThan(0);
    await expect(table.locator('tbody tr')).toHaveCount(levelCount);
    await expect(table.getByText('HSK7_9', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Thêm cấp/u })).toHaveCount(
      0,
    );
    await expect(page.getByText(/Invariant/u)).toHaveCount(0);
    await expectAccessibleWithoutHorizontalScroll(page);

    const renamed = `${original} e2e`;
    for (const name of [renamed, original]) {
      await page.getByRole('button', { name: `Sửa cấp ${label}` }).click();
      const dialog = page.getByRole('dialog', { name: `Sửa cấp ${label}` });
      await dialog.getByLabel(/^Tên/u).fill(name);
      await dialog.getByRole('button', { name: 'Lưu' }).click();
      await expect(dialog).toBeHidden();
      await expect(
        table.locator('tr', { hasText: code }).getByText(name, { exact: true }),
      ).toBeVisible();
    }
    renamedLevel = null;
  });

  test('soạn truyện 2 đoạn → duyệt → xuất bản → thấy ở tab Truyện', async ({
    page,
  }, testInfo) => {
    const slug = `e2e-story-${testInfo.project.name.replace(/[^a-z0-9]/gu, '-')}-${Date.now().toString(36)}`;
    const title = `Truyện e2e ${slug}`;

    await loginAsAdmin(page);
    await page.goto('/admin/content?type=story');
    await expect(
      page
        .getByRole('navigation', { name: 'Loại nội dung' })
        .getByRole('link', { name: 'Truyện', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expectAccessibleWithoutHorizontalScroll(page);
    await page.getByRole('link', { name: 'Tạo truyện' }).click();
    await page.waitForURL('**/admin/content/stories/new');

    await page.getByLabel(/^Tiêu đề/u).fill(title);
    await page.getByLabel(/^Cấp HSK/u).selectOption({ label: 'HSK 1' });
    await page.getByLabel(/^Thứ tự/u).fill(String(Date.now() % 999_999));
    await page.getByLabel(/^Slug/u).fill(slug);
    await page.getByLabel(/^Chữ Hán đoạn 1/u).fill('小明第一次去北京。');
    await page
      .getByLabel(/^Pinyin đoạn 1/u)
      .fill('Xiǎomíng dì yī cì qù Běijīng.');
    await page.getByRole('button', { name: 'Thêm đoạn' }).click();
    await page.getByLabel(/^Chữ Hán đoạn 2/u).fill('他很高兴。');
    await page.getByLabel(/^Nghĩa tiếng Việt đoạn 2/u).fill('Cậu ấy rất vui.');
    await page.getByRole('button', { name: 'Tạo truyện' }).click();
    await page.waitForURL(/\/admin\/content\/stories\/\d+$/u);
    const storyId = Number(/stories\/(\d+)$/u.exec(page.url())?.[1]);
    storiesToArchive.add(storyId);

    const hanzi = page.getByLabel(/^Chữ Hán đoạn 2/u);
    await expect(hanzi).toHaveValue('他很高兴。');
    // A-P2b: chữ trong ô nhiều dòng không dính viền, ngày giờ không
    // xuống dòng từng ký tự (cột hẹp ở 1024 tách giữa ngày và giờ).
    await expect(hanzi).toHaveCSS('padding-top', '8px');
    await expect(hanzi).toHaveCSS('padding-bottom', '8px');
    const updated = await page
      .locator('section[aria-labelledby="story-state-title"] dd')
      .last()
      .evaluate((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return { text: cell.textContent, lines: range.getClientRects().length };
      });
    expect(updated.text).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/u);
    expect(updated.lines).toBeLessThanOrEqual(2);
    await expectAccessibleWithoutHorizontalScroll(page);

    await page.getByRole('radio', { name: 'Duyệt' }).check();
    await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
    const publish = page.getByRole('button', { name: 'Xuất bản', exact: true });
    await expect(publish).toBeEnabled();
    await publish.click();
    await expect(
      page.locator('.adm-badge--ok', { hasText: 'Đã xuất bản' }).first(),
    ).toBeVisible();

    await page.goto(`/admin/content?type=story&search=${slug}`);
    // Table row on desktop, card (list item) at ≤900px.
    const row = page
      .getByRole('row', { name: `Truyện ${title}` })
      .or(page.getByRole('listitem', { name: `Truyện ${title}` }))
      .filter({ visible: true });
    await expect(row).toBeVisible();
    await expect(row.getByText('Đã xuất bản')).toBeVisible();
  });
});
