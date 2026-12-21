import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import { BACKEND, backendLogin } from './support/learner-fixtures';

/**
 * M1.2a (Q460): duyệt lô nghĩa tiếng Việt qua BFF thật. Chạy với
 * `--project=desktop-1440 --project=desktop-1024`. Mỗi project có một từ HSK1
 * chữ Hán ít gặp và một lô riêng (`hsk1-vi-NN`) để hai project không đụng nhau;
 * `dataSource.notes` mang mã lượt chạy nên hash lô không trùng lượt trước.
 */

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';

type Fixture = {
  nn: string;
  hanzi: string;
  pinyin: string;
  plain: string;
  tone: string;
};

const FIXTURES: Record<string, Fixture> = {
  'desktop-1440': {
    nn: '91',
    hanzi: '鬣',
    pinyin: 'liè',
    plain: 'lie',
    tone: 'lie4',
  },
  'desktop-1024': {
    nn: '92',
    hanzi: '鼯',
    pinyin: 'wú',
    plain: 'wu',
    tone: 'wu2',
  },
  'tablet-768': {
    nn: '93',
    hanzi: '麝',
    pinyin: 'shè',
    plain: 'she',
    tone: 'she4',
  },
  'mobile-390': {
    nn: '94',
    hanzi: '貘',
    pinyin: 'mò',
    plain: 'mo',
    tone: 'mo4',
  },
};

function fixtureFor(project: string): Fixture {
  const fixture = FIXTURES[project];
  if (!fixture) throw new Error(`No meaning batch fixture for ${project}`);
  return fixture;
}

/** Word HSK1 published có pinyinTone: từ điển duyệt lô đọc từ DB (A.8g). */
function seedWord(f: Fixture) {
  queryDisposableDb(`
    WITH w AS (
      INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", "pinyinTone", status, "isPure", "publishedAt", "updatedAt")
      VALUES (${sqlLiteral(f.hanzi)}, ${sqlLiteral(f.plain)}, ${sqlLiteral(f.plain)}, ${sqlLiteral(f.tone)},
        'published'::"ContentStatus", true, now(), now())
      ON CONFLICT (hanzi, pinyin, "pinyinTone") DO UPDATE
        SET status = 'published'::"ContentStatus", "deletedAt" = NULL, "updatedAt" = now()
      RETURNING id)
    INSERT INTO "WordLevel" ("wordId", "levelId")
      SELECT w.id, lv.id FROM w, "Level" lv WHERE lv.code = 'HSK1'
      ON CONFLICT DO NOTHING;`);
}

function batchFor(f: Fixture, runId: string) {
  return {
    schemaVersion: 1,
    batchId: `hsk1-vi-${f.nn}`,
    lessons: [1],
    dataSource: {
      code: `HSK30_VI_HSK1_B${f.nn}`,
      name: `Nghĩa tiếng Việt HSK1 lô ${f.nn} (e2e)`,
      version: '1',
      license: 'Original content authored for HSK 3.0 APP',
      attribution: 'HSK 3.0 APP',
      notes: `e2e ${runId}`,
    },
    review: {
      status: 'pending',
      reviewer: null,
      reviewedAt: null,
      contentSha256: null,
      notes: [],
    },
    properNames: [],
    entries: [
      {
        hanzi: f.hanzi,
        pinyin: f.pinyin,
        partOfSpeech: 'danh từ',
        meaningVi: 'từ thử e2e',
        examples: [
          {
            hanzi: `${f.hanzi}。`,
            pinyin: `${f.pinyin[0]!.toUpperCase()}${f.pinyin.slice(1)}.`,
            translationVi: 'Câu thử e2e.',
          },
        ],
      },
    ],
  };
}

/** Gỡ lô của project nếu còn nạp; 409 MEANING_BATCH_NOT_LOADED là đã sạch. */
async function rollback(request: APIRequestContext, f: Fixture) {
  const token = await backendLogin(request, adminEmail, adminPassword);
  const response = await request.post(
    `${BACKEND}/admin/cms/meaning-batches/rollback`,
    {
      headers: { authorization: `Bearer ${token}` },
      data: {
        dataSourceCode: `HSK30_VI_HSK1_B${f.nn}`,
        reason: 'dọn dữ liệu e2e',
      },
    },
  );
  expect([201, 409], `rollback B${f.nn}`).toContain(response.status());
}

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

test.describe('M1.2a — Duyệt nghĩa tiếng Việt theo lô (admin)', () => {
  test.beforeAll(async ({ request }, testInfo) => {
    const f = fixtureFor(testInfo.project.name);
    seedWord(f);
    await rollback(request, f);
  });

  test.afterAll(async ({ request }, testInfo) => {
    await rollback(request, fixtureFor(testInfo.project.name));
  });

  test('tải lô → chờ duyệt → xem diff → duyệt cả lô → hoàn tác', async ({
    page,
  }, testInfo) => {
    const f = fixtureFor(testInfo.project.name);
    const batch = batchFor(f, `${Date.now()}-${testInfo.project.name}`);

    await loginAsAdmin(page);
    await page.goto('/admin/meanings');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Duyệt nghĩa tiếng Việt' }),
    ).toBeVisible();
    await expect(
      // ≤900px the sidebar is a closed drawer: the link is in the DOM but hidden.
      page.getByRole('link', {
        name: 'Duyệt nghĩa',
        exact: true,
        includeHidden: true,
      }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expectAccessibleWithoutHorizontalScroll(page);

    // A-P2b: nút chọn tệp theo màu admin, không phải nút xám của trình duyệt.
    expect(
      await page
        .getByLabel('Tệp lô nghĩa (.json)')
        .evaluate(
          (input) => getComputedStyle(input, '::file-selector-button').color,
        ),
    ).toBe('rgb(6, 122, 96)');
    // A-P3: hàng lọc không dính vào đầu bảng.
    await expect(page.locator('form.adm-filters')).toHaveCSS(
      'margin-bottom',
      '12px',
    );
    await page.getByLabel('Tệp lô nghĩa (.json)').setInputFiles({
      name: `batch-${f.nn}.json`,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(batch, null, 2)),
    });
    // A-P3: giữ yêu cầu lại để thấy nút chọn tệp mờ đi trong lúc tải lô.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/admin/meanings', async (route) => {
      await held;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Tải lô lên' }).click();
    const fileInput = page.getByLabel('Tệp lô nghĩa (.json)');
    await expect(fileInput).toBeDisabled();
    expect(
      await fileInput.evaluate((input) => {
        const { opacity, cursor } = getComputedStyle(
          input,
          '::file-selector-button',
        );
        return { opacity, cursor };
      }),
    ).toEqual({ opacity: '0.55', cursor: 'default' });
    release();
    const uploaded = page.getByRole('status').filter({
      hasText: `Đã tải lô hsk1-vi-${f.nn} lên, đang chờ duyệt.`,
    });
    await expect(uploaded).toBeVisible();
    const detailLink = uploaded.getByRole('link', { name: 'Xem chi tiết' });
    const href = await detailLink.getAttribute('href');
    expect(href).toMatch(/^\/admin\/meanings\/\d+$/u);

    const listRow = page.locator('tbody tr', {
      has: page.locator(`a[href="${href}"]`),
    });
    await expect(listRow.getByText('Chờ duyệt')).toBeVisible();
    await expectAccessibleWithoutHorizontalScroll(page);

    await detailLink.click();
    await page.waitForURL(`**${href}`);
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: `Chi tiết lô hsk1-vi-${f.nn}`,
      }),
    ).toBeVisible();
    const diff = page.getByRole('table', {
      name: 'Nghĩa đề xuất của từng từ trong lô',
    });
    const diffRow = diff.getByRole('row').filter({ hasText: f.hanzi });
    await expect(diffRow.getByText('từ thử e2e')).toBeVisible();
    await expect(diffRow.getByText('Mới')).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Hoàn tác lô', exact: true }),
    ).toHaveAttribute('aria-disabled', 'true');
    await expectAccessibleWithoutHorizontalScroll(page);

    await page.getByRole('button', { name: 'Duyệt lô', exact: true }).click();
    const approve = page.getByRole('dialog', {
      name: `Duyệt lô hsk1-vi-${f.nn}?`,
    });
    await expect(approve).toBeVisible();
    // Admin e2e vừa tải lô lên nên là người tạo: cảnh báo bốn mắt (Q89).
    await expect(approve.getByRole('note')).toContainText(
      'Bạn là người tạo lô này.',
    );
    const confirm = approve.getByRole('button', { name: 'Duyệt lô' });
    await expect(confirm).toBeDisabled();
    await expectAccessibleWithoutHorizontalScroll(page);
    await approve
      .getByRole('checkbox', {
        name: 'Tôi đã kiểm tra toàn bộ 1 nghĩa trong lô',
      })
      .check();
    await confirm.click();
    await expect(
      page.getByText(`Đã duyệt lô hsk1-vi-${f.nn} và ghi audit log.`),
    ).toBeVisible();
    await expect(page.locator('.adm-page-head .adm-badge')).toHaveText(
      'Đã duyệt',
    );

    await page
      .getByRole('button', { name: `Hoàn tác lô hsk1-vi-${f.nn}` })
      .click();
    const undo = page.getByRole('dialog', {
      name: `Hoàn tác lô hsk1-vi-${f.nn}?`,
    });
    await expect(undo).toBeVisible();
    await expectAccessibleWithoutHorizontalScroll(page);
    await undo.getByLabel('Lý do hoàn tác *').fill('Kiểm thử e2e hoàn tác');
    await undo.getByRole('button', { name: 'Hoàn tác lô' }).click();
    await expect(
      page.getByText(
        `Đã hoàn tác lô hsk1-vi-${f.nn}: gỡ 1 nghĩa và 1 câu ví dụ.`,
      ),
    ).toBeVisible();
    await expect(page.locator('.adm-page-head .adm-badge')).toHaveText(
      'Đã hoàn tác',
    );

    await page.goto('/admin/meanings');
    await expect(listRow.getByText('Đã hoàn tác')).toBeVisible();
  });
});
