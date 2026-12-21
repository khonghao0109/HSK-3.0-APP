import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { BACKEND, backendLogin } from './support/learner-fixtures';

/**
 * M5.4 (ADR-009 C3b-2, Q461): màn Khoá học qua BFF thật. Chạy với
 * `--project=desktop-1440 --project=desktop-1024`; mã và thứ tự khoá sinh theo
 * thời điểm + project để hai project không trùng `code`/`orderIndex`.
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

const toArchive: string[] = [];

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

test.describe('M5.4 — Khoá học (admin)', () => {
  test.afterAll(async ({ request }) => {
    const paths = toArchive.splice(0).reverse();
    if (paths.length === 0) return;
    const token = await backendLogin(request, adminEmail, adminPassword);
    for (const path of paths) {
      const response = await request.post(`${BACKEND}${path}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.ok(), `archive ${path}`).toBe(true);
    }
  });

  test('tạo khoá chuyên ngành → đơn vị → bài trong đơn vị → lọc ở Nội dung; bài khoá; xuất bản', async ({
    page,
  }, testInfo) => {
    const seed =
      Number(String(Date.now()).slice(-8)) * 10 +
      (PROJECT_OFFSET[testInfo.project.name] ?? 0);
    const code = `E2E_COURSE_${seed}`;
    const title = `Khoá e2e ${seed}`;
    const lessonTitle = `Bài e2e ${seed}`;

    await loginAsAdmin(page);
    await page.goto('/admin/courses');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Khoá học' }),
    ).toBeVisible();
    await expect(
      // ≤900px the sidebar is a closed drawer: the link is in the DOM but hidden.
      page.getByRole('link', {
        name: 'Khoá học',
        exact: true,
        includeHidden: true,
      }),
    ).toHaveAttribute('aria-current', 'page');
    await expectAccessibleWithoutHorizontalScroll(page);

    // Tạo khoá.
    await page.getByRole('link', { name: 'Tạo khoá học' }).click();
    await page.waitForURL('**/admin/courses/new');
    await page.getByLabel('Mã *').fill(code);
    await page.getByLabel('Loại khoá *').selectOption('specialty');
    await page.getByLabel('Tên khoá *').fill(title);
    await page.getByLabel('Thứ tự *').fill(String(seed));
    await expectAccessibleWithoutHorizontalScroll(page);
    await page.getByRole('button', { name: 'Tạo khoá học' }).click();
    await page.waitForURL(/\/admin\/courses\/\d+$/u);
    const courseId = Number(/courses\/(\d+)$/u.exec(page.url())?.[1]);
    toArchive.push(`/admin/cms/courses/${courseId}/archive`);
    await expect(
      page.getByRole('heading', { level: 1, name: title }),
    ).toBeVisible();

    // Tạo đơn vị (khoá chuyên ngành: không bắt buộc cấp HSK).
    // A-P4a: nút "Thêm đơn vị" không dính sát dưới tiêu đề "Đơn vị".
    const unitsTitle = await page
      .getByRole('heading', { name: 'Đơn vị', exact: true })
      .boundingBox();
    const addUnit = await page
      .getByRole('button', { name: 'Thêm đơn vị' })
      .boundingBox();
    expect(unitsTitle && addUnit).toBeTruthy();
    if (unitsTitle && addUnit)
      expect(
        Math.round(addUnit.y - (unitsTitle.y + unitsTitle.height)),
      ).toBeGreaterThanOrEqual(8);
    await page.getByRole('button', { name: 'Thêm đơn vị' }).click();
    const unitDialog = page.getByRole('dialog', { name: 'Thêm đơn vị' });
    await unitDialog.getByLabel('Tên đơn vị *').fill('Đơn vị e2e');
    await unitDialog.getByLabel('Thứ tự *').fill('1');
    await unitDialog.getByRole('button', { name: 'Lưu' }).click();
    await expect(unitDialog).toBeHidden();
    const units = page.getByRole('table', { name: `Đơn vị của khoá ${code}` });
    await expect(units.getByText('Đơn vị e2e')).toBeVisible();
    await expectAccessibleWithoutHorizontalScroll(page);

    // Tạo bài trong đơn vị → mở trang bài.
    await page
      .getByRole('button', { name: 'Tạo bài trong đơn vị Đơn vị e2e' })
      .click();
    const lessonDialog = page.getByRole('dialog', {
      name: 'Tạo bài trong đơn vị Đơn vị e2e',
    });
    await lessonDialog.getByLabel('Tiêu đề *').fill(lessonTitle);
    await lessonDialog.getByLabel('Thứ tự *').fill('1');
    await lessonDialog.getByLabel('Slug *').fill(`bai-e2e-${seed}`);
    await lessonDialog.getByRole('button', { name: 'Tạo bài học' }).click();
    await page.waitForURL(/\/admin\/content\/lessons\/\d+$/u);
    const lessonId = Number(/lessons\/(\d+)$/u.exec(page.url())?.[1]);
    toArchive.push(`/admin/cms/lessons/${lessonId}/archive`);

    // "Xem bài" của đơn vị lọc trang Nội dung theo courseUnitId.
    await page.goto(`/admin/courses/${courseId}`);
    await page
      .getByRole('link', { name: 'Xem bài của đơn vị Đơn vị e2e' })
      .click();
    await page.waitForURL(/\/admin\/content\?courseUnitId=\d+$/u);
    await expect(
      page.getByRole('status').filter({ hasText: 'Đang lọc theo đơn vị #' }),
    ).toBeVisible();
    await expect(
      page.getByText(lessonTitle, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/^Bài e2e /u).filter({ visible: true }),
    ).toHaveCount(1);

    // Công tắc bài khoá: tắt qua dialog → bảng ghi "Ẩn" → bật lại.
    await page.goto(`/admin/courses/${courseId}`);
    const toggle = page.getByRole('switch', {
      name: 'Hiện bài khoá cho người học',
    });
    await expect(toggle).toBeChecked();
    await toggle.click();
    const hideDialog = page.getByRole('dialog', {
      name: 'Ẩn bài khoá của khoá này?',
    });
    await expect(hideDialog).toContainText('Dữ liệu không bị xoá');
    await expectAccessibleWithoutHorizontalScroll(page);
    await hideDialog.getByRole('button', { name: 'Ẩn bài khoá' }).click();
    await expect(toggle).not.toBeChecked();
    // Khoá của lượt trước đã lưu trữ ở afterAll: lọc bản nháp là đủ.
    await page.goto(`/admin/courses?kind=specialty&status=draft&limit=100`);
    // Table row on desktop, card (list item) at ≤900px.
    const row = page
      .getByRole('row')
      .or(page.getByRole('listitem'))
      .filter({ hasText: code, visible: true });
    await expect(row.getByText('Ẩn', { exact: true })).toBeVisible();
    await page.goto(`/admin/courses/${courseId}`);
    await toggle.click();
    await page
      .getByRole('dialog', { name: 'Hiện lại bài khoá của khoá này?' })
      .getByRole('button', { name: 'Hiện bài khoá' })
      .click();
    await expect(toggle).toBeChecked();

    // Xuất bản khoá (qua dialog xác nhận).
    await page.getByRole('button', { name: 'Xuất bản khoá học' }).click();
    await page
      .getByRole('dialog', { name: 'Xuất bản khoá học?' })
      .getByRole('button', { name: 'Xuất bản' })
      .click();
    await expect(
      page.locator('.adm-badge--ok', { hasText: 'Đã xuất bản' }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Xuất bản khoá học' }),
    ).toHaveCount(0);
    await expectAccessibleWithoutHorizontalScroll(page);
  });
});
