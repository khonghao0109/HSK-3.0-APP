import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { queryDisposableDb } from './support/disposable-db';
import { BACKEND, backendLogin, call } from './support/learner-fixtures';

/**
 * M5.4 — hẹn giờ xuất bản qua BFF thật (Q461, không có mockup). Chạy với
 * `--project=desktop-1440 --project=desktop-1024`; mỗi lượt tạo truyện riêng.
 */

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';

const storiesToArchive = new Set<number>();
const VN_OFFSET_MS = 7 * 3_600_000;

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Mật khẩu').fill(adminPassword);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin\/exercises|forbidden)/u);
}

async function expectAccessibleWithoutHorizontalScroll(page: Page) {
  // Nút primary đang hover có lỗi tương phản sẵn của admin.css.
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

/** Giá trị datetime-local theo giờ VN, cách hiện tại `minutes` phút. */
function vnLocal(minutes: number): string {
  return new Date(Date.now() + VN_OFFSET_MS + minutes * 60_000)
    .toISOString()
    .slice(0, 16);
}

/** `YYYY-MM-DDTHH:mm` → `dd/mm/yyyy hh:mm` (Q95). */
function q95(local: string): string {
  const [date = '', time = ''] = local.split('T');
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year} ${time}`;
}

test.describe('M5.4 — Hẹn giờ xuất bản (admin)', () => {
  test.afterEach(async ({ request }) => {
    const ids = [...storiesToArchive];
    storiesToArchive.clear();
    if (ids.length === 0) return;
    const token = await backendLogin(request, adminEmail, adminPassword);
    const headers = { authorization: `Bearer ${token}` };
    for (const id of ids) {
      // Lịch còn chờ (test dừng giữa chừng) phải huỷ để job không xuất bản.
      const pending = await call<Array<{ id: number }>>(
        request,
        'GET',
        `/admin/cms/scheduled-publishes?entityType=story&entityId=${id}&status=pending`,
        token,
      );
      for (const schedule of pending) {
        await request.post(
          `${BACKEND}/admin/cms/scheduled-publishes/${schedule.id}/cancel`,
          { headers },
        );
      }
      const response = await request.post(
        `${BACKEND}/admin/cms/stories/${id}/archive`,
        { headers },
      );
      expect(response.ok(), `archive story ${id}`).toBe(true);
    }
  });

  test('truyện đã duyệt → hẹn giờ +10 phút → thấy ở Lịch xuất bản → đổi giờ → huỷ', async ({
    page,
    request,
  }, testInfo) => {
    const levelId = Number(
      queryDisposableDb(
        `SELECT id FROM "Level" WHERE code = 'HSK1' AND "deletedAt" IS NULL`,
      ).trim(),
    );
    expect(levelId, 'Level HSK1 phải có trong DB e2e').toBeGreaterThan(0);
    const slug = `e2e-sched-${testInfo.project.name.replace(/[^a-z0-9]/gu, '-')}-${Date.now().toString(36)}`;
    const token = await backendLogin(request, adminEmail, adminPassword);
    const created = await call<{
      story: { id: number };
      revision: { id: number };
    }>(request, 'POST', '/admin/cms/stories', token, {
      levelId,
      title: `Truyện hẹn giờ ${slug}`,
      slug,
      orderIndex: Date.now() % 999_999,
      content: [{ type: 'paragraph', hanzi: '小明去北京。' }],
    });
    const storyId = created.story.id;
    storiesToArchive.add(storyId);
    await call(
      request,
      'POST',
      `/admin/cms/stories/${storyId}/revisions/${created.revision.id}/reviews`,
      token,
      { decision: 'approved' },
    );

    await loginAsAdmin(page);
    await page.goto(`/admin/content/stories/${storyId}`);
    await expect(
      page.getByRole('button', { name: 'Xuất bản', exact: true }),
    ).toBeEnabled();
    const scheduleButton = page.getByRole('button', {
      name: 'Hẹn giờ xuất bản',
    });
    await expect(scheduleButton).toBeEnabled();
    await expectAccessibleWithoutHorizontalScroll(page);

    const first = vnLocal(10);
    await scheduleButton.click();
    const dialog = page.getByRole('dialog', { name: 'Hẹn giờ xuất bản' });
    await dialog.getByLabel('Ngày giờ xuất bản').fill(first);
    await dialog.getByRole('button', { name: 'Lưu lịch' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(`Sẽ xuất bản lúc ${q95(first)}`)).toBeVisible();
    await expectAccessibleWithoutHorizontalScroll(page);

    await page.goto('/admin/schedules?status=pending');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Lịch xuất bản' }),
    ).toBeVisible();
    await expect(
      // ≤900px the sidebar is a closed drawer: the link is in the DOM but hidden.
      page.getByRole('link', { name: 'Lịch xuất bản', includeHidden: true }),
    ).toHaveAttribute('aria-current', 'page');
    const row = page.getByRole('row').filter({
      has: page.getByRole('link', { name: `Truyện #${storyId}` }),
    });
    await expect(row).toBeVisible();
    await expect(row.getByText('Chờ', { exact: true })).toBeVisible();
    await expect(row.getByText(q95(first))).toBeVisible();
    // A-P3: hàng lọc không dính vào đầu bảng.
    await expect(page.locator('form.adm-filters')).toHaveCSS(
      'margin-bottom',
      '12px',
    );
    await expectAccessibleWithoutHorizontalScroll(page);

    await row.getByRole('link', { name: `Truyện #${storyId}` }).click();
    await page.waitForURL(`**/admin/content/stories/${storyId}`);
    const second = vnLocal(30);
    await page.getByRole('button', { name: 'Đổi giờ' }).click();
    const reschedule = page.getByRole('dialog', { name: 'Đổi giờ xuất bản' });
    await expect(reschedule.getByLabel('Ngày giờ xuất bản')).toHaveValue(first);
    await reschedule.getByLabel('Ngày giờ xuất bản').fill(second);
    await reschedule.getByRole('button', { name: 'Lưu lịch' }).click();
    await expect(reschedule).toBeHidden();
    await expect(
      page.getByText(`Sẽ xuất bản lúc ${q95(second)}`),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Huỷ hẹn giờ' }).click();
    const confirm = page.getByRole('dialog', { name: 'Huỷ hẹn giờ xuất bản?' });
    await confirm.getByRole('button', { name: 'Xác nhận huỷ' }).click();
    await expect(confirm).toBeHidden();
    await expect(page.getByText(/Sẽ xuất bản lúc/u)).toHaveCount(0);
    await expect(scheduleButton).toBeEnabled();

    await page.goto('/admin/schedules?status=cancelled');
    const cancelled = page.getByRole('row').filter({
      has: page.getByRole('link', { name: `Truyện #${storyId}` }),
    });
    await expect(cancelled.getByText('Đã huỷ', { exact: true })).toBeVisible();
    await expect(cancelled.getByRole('button')).toHaveCount(0);
    await expectAccessibleWithoutHorizontalScroll(page);
  });
});
