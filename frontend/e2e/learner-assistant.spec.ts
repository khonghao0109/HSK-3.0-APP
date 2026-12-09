import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Cookie,
  type Page,
  type TestInfo,
} from '@playwright/test';

import { queryDisposableDb } from './support/disposable-db';
import {
  BACKEND,
  PASSWORD,
  backendLogin,
  call,
  readyLessonId,
  registerReadyLearner,
} from './support/learner-fixtures';

// M7.4d2 A2: trợ lý AI web. "có quyền" cần stack bật chat + fake rag-api; hội thoại tạo qua backend.

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';
const shotDir = process.env.ASSISTANT_SHOT_DIR;
const GRAMMAR = { code: 'HSK1-G999', title: 'Ngữ pháp e2e trợ lý' };
const XSS = '<img src=x onerror=alert(1)>';

type Learner = { cookies: Cookie[]; token: string };

/** Learner mới đã xong onboarding (cookie BFF + token backend), có thể cấp quyền AI. */
async function newLearner(
  browser: Browser,
  api: APIRequestContext,
  testInfo: TestInfo,
  grant: boolean,
): Promise<Learner> {
  const baseURL = testInfo.project.use.baseURL;
  const context = await browser.newContext({ baseURL });
  const email = await registerReadyLearner(await context.newPage(), baseURL);
  const cookies = await context.cookies();
  await context.close();
  const { user, accessToken } = await call<{
    user: { id: number };
    accessToken: string;
  }>(api, 'POST', '/auth/login', undefined, { email, password: PASSWORD });
  if (grant) {
    const admin = await backendLogin(api, adminEmail, adminPassword);
    await call(api, 'PUT', `/admin/users/${user.id}/ai-access`, admin, {
      granted: true,
      kind: 'internal_test',
      confirmAdultTestAccount: true,
    });
  }
  return { cookies, token: accessToken };
}

/** Một lượt chat qua backend; 429 AI_RATE_LIMITED thì chờ sang phút sau. */
async function turn(
  api: APIRequestContext,
  token: string,
  message: string,
  conversationId?: number,
): Promise<number> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await api.post(`${BACKEND}/ai/chat`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      data: { clientEventId: randomUUID(), message, conversationId },
    });
    const body = await response.text();
    if (response.status() === 429 && body.includes('AI_RATE_LIMITED')) {
      await new Promise((r) => setTimeout(r, 61_000 - (Date.now() % 60_000)));
      continue;
    }
    expect(response.status(), body).toBe(200);
    return (JSON.parse(body) as { data: { conversationId: number } }).data
      .conversationId;
  }
  throw new Error(`"${message}" vẫn bị giới hạn sau 3 phút`);
}

/** sourceKeys cho đúng câu hỏi này (spec này là nơi duy nhất ghi script fake rag-api). */
function scriptSources(message: string, sourceKeys: string[]): void {
  const file = process.env.FAKE_RAG_SCRIPT;
  if (!file) throw new Error('FAKE_RAG_SCRIPT is required');
  writeFileSync(file, JSON.stringify({ [message]: { sourceKeys } }));
}

/** Từ và điểm ngữ pháp công khai của riêng spec này (seed không có). */
function seedWord(): number {
  return Number(
    queryDisposableDb(`
      WITH w AS (
        INSERT INTO "Word" (hanzi, pinyin, "pinyinNormalized", status, "isPure", "publishedAt", "updatedAt")
        VALUES ('助手', 'zhùshǒu', 'zhushou', 'published'::"ContentStatus", true, now(), now())
        ON CONFLICT (hanzi, pinyin, "pinyinTone") DO UPDATE SET "updatedAt" = now()
        RETURNING id),
      m AS (
        INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningVi", "updatedAt")
        SELECT id, 1, 'trợ thủ', now() FROM w
        WHERE NOT EXISTS (SELECT 1 FROM "WordMeaning" x WHERE x."wordId" = w.id)),
      g AS (
        INSERT INTO "GrammarPoint" (code, "levelId", "orderIndex", title, pattern, status, "updatedAt")
        SELECT '${GRAMMAR.code}', id, 9999, '${GRAMMAR.title}', '主语 + 是 + 名词', 'published'::"ContentStatus", now()
        FROM "Level" WHERE code = 'HSK1'
        ON CONFLICT DO NOTHING)
      SELECT id FROM w;`).split('\n')[0],
  );
}

async function shot(page: Page, testInfo: TestInfo, name: string) {
  const project = testInfo.project.name;
  if (!shotDir || project === 'desktop-1024') return;
  if (project === 'desktop-1440')
    await page.setViewportSize({ width: 1280, height: 900 });
  const { width } = page.viewportSize() ?? { width: 0 };
  await page.screenshot({
    path: `${shotDir}/${name}-${width}.png`,
    fullPage: true,
  });
}

const narrow = (testInfo: TestInfo) =>
  ['mobile-390', 'tablet-768'].includes(testInfo.project.name);
const log = (page: Page) =>
  page.getByRole('log', { name: 'Cuộc trò chuyện với trợ lý' });

test.describe('Trợ lý AI web: không có quyền', () => {
  test('không có mục, trang trả 404 và không lộ khung chat', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn');
    await expect(page.getByRole('heading', { name: 'Khám phá' })).toBeVisible();
    await expect(page.getByText('Trợ lý AI')).toHaveCount(0);
    for (const path of ['/learn/assistant', '/learn/assistant/1']) {
      expect((await page.goto(path))?.status(), path).toBe(404);
      await expect(page.getByText('Trợ lý Hán Lộ')).toHaveCount(0);
      await expect(page.getByText('Hội thoại của bạn')).toHaveCount(0);
    }
  });
});

test.describe('Trợ lý AI web: có quyền', () => {
  test.skip(
    process.env.LEARNER_AI_E2E !== 'on',
    'stack không bật AI (chạy bằng /tmp/hsk-m74d2-a2/stack.sh)',
  );
  test.describe.configure({ timeout: 240_000 });

  const tag = `ast${Date.now() % 1e6}`;
  const ask = `${tag} hỏi từ`;
  const cite = `${tag} hỏi nguồn`;
  let learner: Learner;
  let api: APIRequestContext;
  let askId = 0;
  let citeId = 0;
  let xssId = 0;
  let wordId = 0;
  let lessonId = 0;

  test.beforeAll(async ({ browser, playwright }, testInfo) => {
    api = await playwright.request.newContext();
    learner = await newLearner(browser, api, testInfo, true);
    wordId = seedWord();
    lessonId = (await readyLessonId('HSK1')) ?? 0;
    expect(lessonId, 'seed has no ready HSK1 lesson').toBeGreaterThan(0);
    scriptSources(cite, [
      `word:${wordId}`,
      `lesson:${lessonId}`,
      `grammar:${GRAMMAR.code}`,
    ]);
    askId = await turn(api, learner.token, ask);
    citeId = await turn(api, learner.token, cite);
    xssId = await turn(api, learner.token, XSS);
  });
  test.afterAll(async () => api.dispose());
  test.beforeEach(async ({ page }) =>
    page.context().addCookies(learner.cookies),
  );

  test('danh sách nhóm "Hôm nay", mở hội thoại và quay lại', async ({
    page,
  }, testInfo) => {
    await page.goto('/learn');
    await expect(
      page.getByRole('link', { name: 'Trợ lý AI' }).first(),
    ).toBeVisible();
    await page.goto('/learn/assistant');
    const list = page.getByRole('complementary', { name: 'Hội thoại của bạn' });
    await expect(list.getByText('Hôm nay')).toBeVisible();
    const row = list.getByRole('link', { name: new RegExp(ask, 'u') });
    await expect(row).toContainText(`fake: ${ask}`);
    // Một trang (< 20 hội thoại): không có nút; trang sau đã có vitest (cần > 20 lượt, quá chậm với 3 lượt/phút).
    await expect(
      page.getByRole('button', { name: 'Xem thêm cuộc trò chuyện' }),
    ).toHaveCount(0);
    await shot(page, testInfo, 'list');
    await row.click();
    await expect(page).toHaveURL(`/learn/assistant/${askId}`);
    await expect(log(page).getByText(ask, { exact: true })).toBeVisible();
    if (narrow(testInfo)) {
      await expect(list).toBeHidden();
      await page
        .getByRole('link', { name: 'Quay lại danh sách hội thoại' })
        .click();
      await expect(page).toHaveURL('/learn/assistant');
      await expect(log(page)).toHaveCount(0);
    }
    await expect(list).toBeVisible();
  });

  test('nguồn bài học: từ và bài có link, ngữ pháp là chữ', async ({
    page,
  }, testInfo) => {
    await page.goto(`/learn/assistant/${citeId}`);
    const sources = log(page).getByRole('list', { name: 'Nguồn bài học' });
    await expect(
      sources.locator(`a[href="/learn/dictionary/${wordId}"]`),
    ).toBeVisible();
    await expect(
      sources.locator(`a[href="/learn/lessons/${lessonId}"]`),
    ).toBeVisible();
    await expect(sources.getByText(GRAMMAR.title)).toBeVisible();
    await expect(sources.getByRole('link')).toHaveCount(2);
    if (narrow(testInfo)) await shot(page, testInfo, 'conversation');
  });

  test('tin nhắn là chữ thuần', async ({ page }) => {
    await page.goto(`/learn/assistant/${xssId}`);
    await expect(log(page).getByText(XSS, { exact: true })).toBeVisible();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
  });

  test('hội thoại đã mất', async ({ page }, testInfo) => {
    await page.goto('/learn/assistant/999999');
    await expect(
      page.getByText('Cuộc trò chuyện này không còn nữa.'),
    ).toBeVisible();
    await shot(page, testInfo, 'gone');
  });

  test('xem tin nhắn cũ hơn', async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-1440',
      'chỉ chạy ở desktop-1440 (11 lượt ≈ 4 phút)',
    );
    test.setTimeout(480_000);
    const first = `${tag} dài 1`;
    const id = await turn(api, learner.token, first);
    for (let n = 2; n <= 11; n += 1)
      await turn(api, learner.token, `${tag} dài ${n}`, id);
    await page.goto(`/learn/assistant/${id}`);
    await expect(
      log(page).getByText(`${tag} dài 11`, { exact: true }),
    ).toBeVisible();
    await expect(log(page).locator('.ast-msg')).toHaveCount(20);
    await expect(log(page).getByText(first, { exact: true })).toHaveCount(0);
    const older = page.getByRole('button', { name: 'Xem tin nhắn cũ hơn' });
    await shot(page, testInfo, 'conversation');
    await older.click();
    await expect(log(page).getByText(first, { exact: true })).toHaveCount(1);
    await expect(log(page).locator('.ast-msg')).toHaveCount(22);
    await expect(older).toHaveCount(0);
  });

  test('ảnh danh sách rỗng', async ({ browser, page }, testInfo) => {
    test.skip(!shotDir, 'chỉ chụp khi có ASSISTANT_SHOT_DIR');
    const empty = await newLearner(browser, api, testInfo, true);
    await page.context().clearCookies();
    await page.context().addCookies(empty.cookies);
    await page.goto('/learn/assistant');
    await expect(page.getByText('Chưa có cuộc trò chuyện nào')).toBeVisible();
    await shot(page, testInfo, 'empty');
  });
});
