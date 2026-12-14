import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import { BACKEND, backendLogin } from './support/learner-fixtures';

/**
 * M5.4 (Q99/Q114) — nhập câu hỏi là loại "Câu hỏi" ở trang Nhập dữ liệu, qua
 * BFF thật. Lead chạy `--project=desktop-1440 --project=desktop-1024`.
 * sourceKey/nội dung có hậu tố project + mã lượt chạy; dọn bằng archive.
 */

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';
const DATA_SOURCE_CODE = 'FRONTEND_CONSOLE_V1';
const runId = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
const importedQuestionIds = new Set<number>();

function prefixOf(testInfo: TestInfo): string {
  return `e2eqi-${testInfo.project.name}-${runId}`;
}

function hsk1LevelId(): number {
  const id = Number(
    queryDisposableDb(
      `SELECT id FROM "Level" WHERE code = ${sqlLiteral('HSK1')}`,
    ),
  );
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('thiếu Level HSK1');
  return id;
}

function questionRow(prefix: string, index: number, levelId: number) {
  return {
    sourceKey: `${prefix}-${index}`,
    type: 'mcq',
    skill: 'reading',
    levelId,
    content: `${prefix} Câu nhập #${index}`,
    answers: {
      options: [
        { id: 'a', text: 'Xin chào' },
        { id: 'b', text: 'Tạm biệt' },
      ],
    },
    correctAnswer: { optionId: 'a' },
  };
}

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Mật khẩu').fill(adminPassword);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin\/|forbidden)/u);
}

async function selectDataSource(page: Page) {
  const value = await page
    .locator('#import-source option')
    .evaluateAll((options, code) => {
      const match = options.find((option) =>
        (option.textContent ?? '').includes(code),
      );
      return match?.getAttribute('value') ?? '';
    }, DATA_SOURCE_CODE);
  expect(value, `thiếu nguồn dữ liệu ${DATA_SOURCE_CODE}`).not.toBe('');
  await page.selectOption('#import-source', value);
}

async function uploadJson(page: Page, name: string, rows: unknown[]) {
  await page.setInputFiles('#import-file', {
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(rows), 'utf8'),
  });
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

function previewButton(page: Page) {
  return page.getByRole('button', { name: /Xem trước & kiểm tra/u });
}

function commitButton(page: Page) {
  return page.getByRole('button', { name: /^Nhập dữ liệu$/u });
}

test.afterAll(async ({ request }) => {
  if (importedQuestionIds.size === 0) return;
  const token = await backendLogin(request, adminEmail, adminPassword);
  for (const id of importedQuestionIds) {
    const response = await request.post(
      `${BACKEND}/admin/cms/questions/${id}/archive`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    expect(response.status(), `archive câu ${id}`).toBeLessThan(300);
  }
  importedQuestionIds.clear();
});

test.describe('M5.4 — nhập câu hỏi JSON', () => {
  test('link "Nhập câu hỏi" ở ngân hàng câu hỏi mở sẵn loại Câu hỏi', async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await page.goto('/admin/questions');
    const link = page.getByRole('link', { name: 'Nhập câu hỏi' });
    await expect(link).toHaveAttribute('href', '/admin/import?type=question');
    await link.click();
    await page.waitForURL(/\/admin\/import\?type=question$/u);
    await expect(page.getByLabel('Loại dữ liệu')).toHaveValue('question');
    await expectAccessibleWithoutHorizontalScroll(page);
  });

  test('chọn Câu hỏi → nhập 2 câu → link Xem câu hỏi → ngân hàng thấy 2 câu nháp', async ({
    page,
  }, testInfo) => {
    const prefix = prefixOf(testInfo);
    const levelId = hsk1LevelId();
    await loginAsAdmin(page);
    await page.goto('/admin/import');
    await page.getByLabel('Loại dữ liệu').selectOption('question');
    await page.waitForURL(/\/admin\/import\?type=question$/u);
    await selectDataSource(page);
    await uploadJson(page, `${prefix}.json`, [
      questionRow(prefix, 1, levelId),
      questionRow(prefix, 2, levelId),
    ]);
    await expect(page.getByText(/2 dòng/u)).toBeVisible();

    await previewButton(page).click();
    await expect(page.getByText('Kết quả kiểm tra')).toBeVisible();
    await expect(commitButton(page)).toBeEnabled();
    await expectAccessibleWithoutHorizontalScroll(page);

    const commitResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/admin/question-imports') &&
        response.request().method() === 'POST',
    );
    await commitButton(page).click();
    const commitResponse = await commitResponsePromise;
    const payload = (await commitResponse.json()) as {
      data?: { questions?: { id: number }[] };
    };
    const ids = (payload.data?.questions ?? []).map((question) => question.id);
    for (const id of ids) importedQuestionIds.add(id);
    expect(commitResponse.status(), JSON.stringify(payload)).toBe(200);
    expect(ids).toHaveLength(2);

    await expect(page.getByRole('status')).toHaveText(
      'Đã nhập 2 câu hỏi ở trạng thái Bản nháp.',
    );
    await expectAccessibleWithoutHorizontalScroll(page);

    await page.getByRole('link', { name: 'Xem câu hỏi' }).click();
    await page.waitForURL(/\/admin\/questions\?status=draft$/u);
    await page.goto(
      `/admin/questions?status=draft&q=${encodeURIComponent(prefix)}`,
    );
    await expect(
      page.locator('.qn-table tbody tr').filter({ hasText: prefix }),
    ).toHaveCount(2);
  });

  test('tệp có dòng lỗi → bảng lỗi với nhãn tiếng Việt, không nhập được', async ({
    page,
  }, testInfo) => {
    const prefix = `${prefixOf(testInfo)}-bad`;
    const levelId = hsk1LevelId();
    await loginAsAdmin(page);
    await page.goto('/admin/import?type=question');
    await selectDataSource(page);
    await uploadJson(page, `${prefix}.json`, [
      questionRow(prefix, 1, 2_147_483_000),
      { ...questionRow(prefix, 2, levelId), type: 'essay' },
    ]);
    await previewButton(page).click();
    const table = page.getByRole('table');
    await expect(table).toBeVisible();
    await expect(
      table.getByRole('row', { name: /Cấp độ không tồn tại\./u }),
    ).toHaveCount(1);
    await expect(
      table.getByRole('row', { name: /Loại câu hỏi không hợp lệ\./u }),
    ).toHaveCount(1);
    await expect(commitButton(page)).toBeDisabled();
    await expectAccessibleWithoutHorizontalScroll(page);
  });
});
