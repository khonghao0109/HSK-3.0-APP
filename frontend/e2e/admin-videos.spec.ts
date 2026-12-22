import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
  type TestInfo,
} from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import { BACKEND, backendLogin } from './support/learner-fixtures';

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';

/** Videos created by a test, archived in afterEach through the backend. */
const videosToArchive = new Set<number>();

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Mật khẩu').fill(adminPassword);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin\/exercises|forbidden)/u);
}

function uniqueTitle(testInfo: TestInfo, base: string): string {
  return `${base} ${testInfo.project.name} ${Date.now().toString(36)}`;
}

async function api<T = Record<string, unknown>>(
  request: APIRequestContext,
  method: 'get' | 'post',
  path: string,
  data?: object,
) {
  const token = await backendLogin(request, adminEmail, adminPassword);
  const response = await request[method](`${BACKEND}${path}`, {
    headers: { authorization: `Bearer ${token}` },
    ...(data ? { data } : {}),
  });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  return (await response.json()) as { data: T };
}

/** A video with one submitted revision of two lines, made through the backend. */
async function seedVideo(request: APIRequestContext, title: string) {
  const levels = (
    await api<Array<{ id: number; code: string }>>(request, 'get', '/levels')
  ).data;
  const levelId = levels.find((level) => level.code === 'HSK1')?.id;
  const metadata = {
    youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    title,
    channel: 'Hán Lộ Studio',
    levelId,
    orderIndex: 1,
  };
  const created = await api(request, 'post', '/admin/cms/videos', metadata);
  const id = (created.data.video as { id: number }).id;
  videosToArchive.add(id);
  await api(request, 'post', `/admin/cms/videos/${id}/revisions`, {
    ...metadata,
    lines: [
      {
        startMs: 4000,
        endMs: 8000,
        hanzi: '你好',
        pinyin: 'nǐ hǎo',
        meaningVi: 'Xin chào',
      },
      { startMs: 9000, endMs: 138000, hanzi: '谢谢' },
    ],
  });
  return id;
}

/** A public HSK1 dictionary word for the tag picker (Q467), created once per database. */
function ensurePublicWord(hanzi: string, pinyin: string, vi: string) {
  if (
    queryDisposableDb(
      `SELECT id FROM "Word" WHERE hanzi = ${sqlLiteral(hanzi)}`,
    )
  )
    return;
  queryDisposableDb(`WITH w AS (
      INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", "pinyinTone", status, "isPure", "publishedAt", "updatedAt")
      VALUES (${sqlLiteral(hanzi)}, ${sqlLiteral(pinyin)}, ${sqlLiteral(pinyin)}, ${sqlLiteral(pinyin)}, 'published'::"ContentStatus", true, now(), now())
      RETURNING id),
    m AS (INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningVi", "meaningViNormalized", "updatedAt")
      SELECT id, 1, ${sqlLiteral(vi)}, ${sqlLiteral(vi)}, now() FROM w)
    INSERT INTO "WordLevel" ("wordId", "levelId") SELECT w.id, lv.id FROM w, "Level" lv WHERE lv.code = 'HSK1';`);
}

async function expectNoHorizontalScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

test.describe('M3.8a Pha B — Video admin', () => {
  test.afterEach(async ({ request }) => {
    const ids = [...videosToArchive];
    videosToArchive.clear();
    for (const id of ids)
      await api(request, 'post', `/admin/cms/videos/${id}/archive`);
  });

  test('danh sách: cột theo mẫu, lọc, tìm, không lượt xem, axe', async ({
    page,
    request,
  }, testInfo) => {
    const title = uniqueTitle(testInfo, 'Hội thoại đặt phòng');
    await seedVideo(request, title);
    await loginAsAdmin(page);
    await page.goto('/admin/videos');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Video' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Thêm video' })).toBeVisible();

    const filters = page.getByRole('search', { name: 'Lọc video' });
    await filters.getByLabel('Tìm theo tiêu đề hoặc kênh').fill(title);
    await filters.getByLabel('Trạng thái duyệt').selectOption('pending');
    await filters.getByRole('button', { name: 'Lọc' }).click();
    await page.waitForURL(/reviewState=pending/u);

    const edit = page
      .getByRole('link', { name: `Sửa video ${title}` })
      .filter({ visible: true });
    await expect(edit).toHaveCount(1);
    await expect(
      page.getByText('02:18', { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(
      page.getByText('1/2 dòng').filter({ visible: true }),
    ).toBeVisible();
    await expect(page.getByText(/lượt xem/iu)).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    const axe = await new AxeBuilder({ page }).include('main').analyze();
    expect(axe.violations).toEqual([]);

    await filters.getByLabel('Trạng thái duyệt').selectOption('approved');
    await filters.getByRole('button', { name: 'Lọc' }).click();
    await expect(
      page.getByText('Không có video nào khớp bộ lọc.'),
    ).toBeVisible();
  });

  test('soạn: dòng phụ đề, từ đã tách, trạng thái', async ({
    page,
    request,
  }, testInfo) => {
    const title = uniqueTitle(testInfo, 'Chi tiết video');
    const id = await seedVideo(request, title);
    await loginAsAdmin(page);
    await page.goto(`/admin/videos/${id}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Soạn video' }),
    ).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Đường dẫn' }),
    ).toContainText(title);
    await expect(page.getByLabel('Bắt đầu').first()).toHaveValue('00:00:04');
    await expect(page.getByLabel('Chữ Hán').first()).toHaveValue('你好');
    // A-P5: tab đang chọn gạch chân bằng màu accent (Q550).
    await expect(
      page.locator('.adm-video-tab[aria-selected="true"]'),
    ).toHaveCSS('border-bottom-color', 'rgb(6, 122, 96)');
    // 你好 is one row or 你 + 好, depending on which words other specs added to the shared DB.
    await expect(
      page.getByRole('table', { name: 'Từ đã tách từ phụ đề video' }),
    ).toContainText(/你[\s\S]*好/u);
    const status = page.getByRole('region', { name: 'Trạng thái' });
    await expect(status).toContainText('Chờ duyệt');
    await expect(status).toContainText('02:18');
    await expectNoHorizontalScroll(page);
    const axe = await new AxeBuilder({ page }).include('main').analyze();
    expect(axe.violations).toEqual([]);

    await page.goto('/admin/videos/999999999');
    await expect(
      page.getByRole('heading', { name: 'Không tìm thấy video' }),
    ).toBeVisible();
  });

  test('thêm video, nhập dòng phụ đề, gửi duyệt', async ({
    page,
  }, testInfo) => {
    const title = uniqueTitle(testInfo, 'Video mới');
    await loginAsAdmin(page);
    await page.goto('/admin/videos');
    await page.getByRole('link', { name: 'Thêm video' }).click();
    await page.waitForURL(/\/admin\/videos\/new$/u);
    await page.getByLabel(/URL YouTube/u).fill('https://youtu.be/dQw4w9WgXcQ');
    await page.getByLabel(/Tiêu đề/u).fill(title);
    await page.getByLabel(/Cấp HSK/u).selectOption({ label: 'HSK 1' });
    await page.getByRole('button', { name: 'Tạo video' }).click();
    await page.waitForURL(/\/admin\/videos\/\d+$/u);
    videosToArchive.add(Number(/(\d+)$/u.exec(page.url())?.[1]));

    await page.getByRole('button', { name: 'Thêm dòng' }).click();
    await page.getByLabel('Bắt đầu').fill('00:00:01');
    await page.getByLabel('Kết thúc').fill('00:00:03,500');
    await page.getByLabel('Chữ Hán').fill('谢谢');
    await page.getByLabel('Nghĩa tiếng Việt').fill('Cảm ơn');
    await page
      .getByRole('region', { name: 'Kiểm tra trước khi gửi' })
      .getByRole('button', { name: 'Gửi duyệt' })
      .click();
    await expect(page.getByText('Đã gửi duyệt bản sửa mới.')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Trạng thái' }),
    ).toContainText('Chờ duyệt');
    await expect(
      page.getByRole('table', { name: 'Từ đã tách từ phụ đề video' }),
    ).toContainText('谢谢');
    await expectNoHorizontalScroll(page);
  });

  test('tạo phụ đề tự động: hỏi trước khi thay, chờ, điền bảng, gửi duyệt (M3.8d)', async ({
    page,
    request,
  }, testInfo) => {
    const id = await seedVideo(request, uniqueTitle(testInfo, 'Phụ đề AI'));
    // Never a real Gemini call: the BFF route is answered here.
    let release = () => {};
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sent: unknown[] = [];
    await page.route(
      '**/api/admin/videos/subtitles/draft-from-youtube',
      async (route) => {
        sent.push(route.request().postDataJSON());
        await waiting;
        await route.fulfill({
          json: {
            success: true,
            data: {
              lines: [
                {
                  lineIndex: 1,
                  startMs: 1000,
                  endMs: 3500,
                  hanzi: '再见',
                  pinyin: 'zàijiàn',
                  meaningVi: 'Tạm biệt',
                },
              ],
              words: [],
              issues: [],
            },
          },
        });
      },
    );
    await loginAsAdmin(page);
    await page.goto(`/admin/videos/${id}`);
    const button = page.getByRole('button', { name: 'Tạo phụ đề tự động' });
    await expect(button).toBeVisible();
    await expect(page.getByLabel('Chữ Hán dòng 2')).toHaveValue('谢谢');
    await expectNoHorizontalScroll(page);

    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Thay phụ đề đang có?' });
    await expect(dialog).toContainText('2 dòng');
    const dialogAxe = await new AxeBuilder({ page })
      .include('dialog[open]')
      .analyze();
    expect(dialogAxe.violations).toEqual([]);
    await dialog.getByRole('button', { name: 'Huỷ' }).click();
    await expect(button).toBeFocused();
    expect(sent).toEqual([]);

    await button.click();
    await dialog.getByRole('button', { name: 'Thay phụ đề' }).click();
    await expect(
      page.getByText('Đang tạo phụ đề… (có thể mất 1–2 phút)'),
    ).toBeVisible();
    await expect(button).toBeDisabled();
    release();
    await expect(page.getByText('Đã tạo 1 dòng phụ đề nháp.')).toBeVisible();
    await expect(
      page.getByRole('tab', { name: 'Bảng dòng thời gian' }),
    ).toBeFocused();
    await expect(page.getByLabel('Chữ Hán dòng 1')).toHaveValue('再见');
    await expect(page.getByLabel('Kết thúc dòng 1')).toHaveValue(
      '00:00:03,500',
    );
    await expect(page.getByLabel('Chữ Hán dòng 2')).toHaveCount(0);
    expect(sent).toEqual([{ youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' }]);
    await expectNoHorizontalScroll(page);
    await page.screenshot({
      path: testInfo.outputPath('draft.png'),
      fullPage: true,
    });

    // The draft goes the usual way: a revision that waits for review.
    await page.getByRole('button', { name: 'Gửi duyệt' }).first().click();
    await expect(page.getByText('Đã gửi duyệt bản sửa mới.')).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Trạng thái' }),
    ).toContainText('Chờ duyệt');
  });

  test('gắn tay từ "Chờ gắn", gửi duyệt, duyệt và xuất bản', async ({
    page,
    request,
  }, testInfo) => {
    ensurePublicWord('犰狳', 'qiúyú', 'con tatu');
    const id = await seedVideo(request, uniqueTitle(testInfo, 'Gắn tay'));
    await loginAsAdmin(page);
    await page.goto(`/admin/videos/${id}`);
    // The seeded lines hold 你好 and 谢谢; tag 谢谢 with the picked word.
    await page.getByRole('button', { name: /^Gắn từ 谢谢$/u }).click();
    const dialog = page.getByRole('dialog', { name: 'Gắn từ 谢谢' });
    await dialog.getByLabel('Tìm từ (chữ Hán hoặc pinyin)').fill('犰狳');
    await dialog.getByRole('button', { name: 'Tìm' }).click();
    await dialog.getByRole('radio', { name: /犰狳/u }).check();
    await dialog.getByRole('button', { name: 'Gắn', exact: true }).click();
    await expect(dialog).toBeHidden();
    const words = page.getByRole('table', {
      name: 'Từ đã tách từ phụ đề video',
    });
    await expect(words.getByRole('row', { name: /谢谢/u })).toContainText(
      'con tatu',
    );

    await page
      .getByRole('region', { name: 'Kiểm tra trước khi gửi' })
      .getByRole('button', { name: 'Gửi duyệt' })
      .click();
    await expect(page.getByText('Đã gửi duyệt bản sửa mới.')).toBeVisible();
    const workflow = page.getByRole('region', { name: 'Quy trình xuất bản' });
    await workflow.getByRole('radio', { name: 'Duyệt' }).check();
    await workflow.getByRole('button', { name: 'Gửi đánh giá' }).click();
    const publish = workflow.getByRole('button', { name: 'Xuất bản' });
    await expect(publish).toBeEnabled();
    await publish.click();
    await expect(
      workflow.getByText('Bản sửa mới nhất đã được xuất bản.'),
    ).toBeVisible();
    await expect(words.getByRole('row', { name: /谢谢/u })).toContainText(
      'Đã gắn',
    );
    const axe = await new AxeBuilder({ page }).include('main').analyze();
    expect(axe.violations).toEqual([]);
  });
});
