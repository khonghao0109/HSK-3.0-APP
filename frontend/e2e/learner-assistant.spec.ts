import AxeBuilder from '@axe-core/playwright';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Cookie,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';

import { AI_CHAT } from '../src/features/learner-ai/ai-values';
import {
  disposableDbUrl,
  queryDisposableDb,
  sqlLiteral,
} from './support/disposable-db';
import {
  BACKEND,
  PASSWORD,
  backendLogin,
  call,
  readyLessonId,
  registerReadyLearner,
  seedExamReviewFixtures,
  type ExamReviewFixture,
} from './support/learner-fixtures';
import { settled } from './support/settled';

// M7.4d2 A2: trợ lý AI web. "có quyền" cần stack bật chat + fake rag-api; hội thoại tạo qua backend.

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';
const shotDir = process.env.ASSISTANT_SHOT_DIR;
const GRAMMAR = { code: 'HSK1-G999', title: 'Ngữ pháp e2e trợ lý' };
const XSS = '<img src=x onerror=alert(1)>';
const AI_FINE =
  'Khi AI tạm tắt hoặc hết hạn mức, các phần khác của app (học bài, tra từ, ôn tập) vẫn hoạt động bình thường.';

type Learner = { cookies: Cookie[]; token: string; id: number };
/** Learner spec này tạo; afterAll xoá hội thoại AI của họ (AiMessage, AiFeedback xoá theo). */
const createdLearnerIds: number[] = [];
// Phản hồi "Hữu ích" ở lại DB dùng chung làm admin-ai A3 ("Chưa có phản hồi nào.") đỏ ở project sau.
test.afterAll(() => {
  if (createdLearnerIds.length === 0) return;
  queryDisposableDb(
    `DELETE FROM "AiConversation" WHERE "userId" IN (${createdLearnerIds.join(',')});`,
  );
});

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
  createdLearnerIds.push(user.id);
  return { cookies, token: accessToken, id: user.id };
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

type RagTurn = {
  text?: string;
  sourceKeys?: string[];
  actionIds?: string[];
  error?: string;
  delayMs?: number;
};
/** Kịch bản fake rag-api cho đúng câu hỏi này, gộp với các câu đã ghi (spec này là nơi duy nhất ghi). */
function scriptRag(message: string, entry: RagTurn): void {
  const file = process.env.FAKE_RAG_SCRIPT;
  if (!file) throw new Error('FAKE_RAG_SCRIPT is required');
  const now: Record<string, RagTurn> = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {};
  writeFileSync(file, JSON.stringify({ ...now, [message]: entry }));
}
const scriptSources = (message: string, sourceKeys: string[]) =>
  scriptRag(message, { sourceKeys });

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

/** Mỗi chữ hiện trong `at`; link theo tên kèm href. */
async function shows(at: Locator, texts: string[], links = new Map()) {
  for (const text of texts)
    await expect(at.getByText(text, { exact: true })).toBeVisible();
  for (const [name, href] of links)
    await expect(at.getByRole('link', { name })).toHaveAttribute('href', href);
}

/** Đề của learner-exam-review.spec, cùng tệp cache theo DB nên chỉ seed một lần. */
async function examFixture(): Promise<ExamReviewFixture> {
  const file =
    process.env.HSK_REVIEW_FIXTURE_FILE ??
    `/tmp/hsk-m45b2b-review-${createHash('sha256').update(disposableDbUrl()).digest('hex').slice(0, 16)}.json`;
  try {
    const cached = JSON.parse(readFileSync(file, 'utf8')) as ExamReviewFixture;
    const sql = `SELECT id FROM "Test" WHERE id = ${Number(cached.publishedTestId)} AND title = ${sqlLiteral(cached.title)}`;
    if (queryDisposableDb(sql) !== '') return cached;
  } catch {
    // Thiếu, hỏng hoặc của DB khác: seed lại.
  }
  const fixture = await seedExamReviewFixtures(`ast-${Date.now()}`);
  writeFileSync(file, JSON.stringify(fixture));
  return fixture;
}

/** Bài thi đã nộp, q2 làm sai (như learner-exam-review.spec). */
async function submittedExam(
  api: APIRequestContext,
  token: string,
): Promise<number> {
  const testId = (await examFixture()).publishedTestId;
  const { id } = await call<{ id: number }>(
    api,
    'POST',
    `/exam/tests/${testId}/attempts`,
    token,
    { idempotencyKey: randomUUID() },
  );
  await call(api, 'PUT', `/exam/attempts/${id}/answers/q2`, token, {
    answer: { value: false },
    isFlagged: false,
    expectedVersion: null,
    idempotencyKey: randomUUID(),
  });
  await call(api, 'POST', `/exam/attempts/${id}/submit`, token, {
    idempotencyKey: randomUUID(),
  });
  return id;
}

/** Từ trang bài học vào luyện tập và chọn sai câu 1 (mcq 你好 của seed HSK1). */
async function answerWrong(page: Page, lessonId: number) {
  await page.goto(`/learn/lessons/${lessonId}`);
  await page.getByRole('link', { name: 'Tiếp tục học' }).click();
  await page.getByRole('radio', { name: 'Thank you' }).click();
  await expect(page.locator('.m02-feedback--wrong')).toBeVisible();
}

const askAi = (page: Page) => page.getByRole('link', { name: /Hỏi AI/u });

/** Q560: trang khoá, ô nhập không nhận gì, axe sạch. */
async function locked(page: Page) {
  await expect(
    page.getByRole('heading', { level: 1, name: /Trợ lý AI/u }),
  ).toContainText('Đang thử nghiệm');
  await expect(
    page.getByText('Hỏi về từ vựng, ngữ pháp trong bài học.'),
  ).toBeVisible();
  await expect(
    page.getByText('Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.'),
  ).toBeVisible();
  const box = page.getByRole('textbox', { name: AI_CHAT.input });
  await expect(box).toBeDisabled();
  await expect(box).toHaveAttribute('aria-disabled', 'true');
  await box.focus();
  await expect(box).not.toBeFocused();
  await expect(page.getByText('Hội thoại của bạn')).toHaveCount(0);
  await expect(page.getByText(/tuổi|18\+/u)).toHaveCount(0);
  await settled(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
}

const narrow = (testInfo: TestInfo) =>
  ['mobile-390', 'tablet-768'].includes(testInfo.project.name);
const log = (page: Page) =>
  page.getByRole('log', { name: 'Cuộc trò chuyện với trợ lý' });

test.describe('Trợ lý AI web: không có quyền', () => {
  // Q560: mọi lối vào vẫn hiện; trang trợ lý ở trạng thái khoá, không gọi API chat.
  test('Q560: lối vào hiện, trang khoá không nhập được và không gọi chat', async ({
    page,
    baseURL,
  }, testInfo) => {
    await registerReadyLearner(page, baseURL);
    const chatCalls: string[] = [];
    page.on('request', (request) => {
      if (
        /\/api\/learner\/ai\/|\/ai\/(chat|conversations)/u.test(request.url())
      )
        chatCalls.push(`${request.method()} ${request.url()}`);
    });
    await page.goto('/learn');
    const explore = page.getByRole('list', { name: 'Khám phá' });
    await expect(
      explore.getByRole('link', { name: 'Trợ lý AI' }),
    ).toHaveAttribute('href', '/learn/assistant');
    await expect(
      explore.getByRole('link', { name: 'Hội thoại' }),
    ).toHaveAttribute('href', '/learn/assistant');
    if (!narrow(testInfo))
      await expect(
        page
          .getByRole('navigation', { name: 'Luyện thêm' })
          .getByRole('link', { name: 'Trợ lý AI' }),
      ).toHaveAttribute('href', '/learn/assistant');
    await explore.getByRole('link', { name: 'Trợ lý AI' }).click();
    await expect(page).toHaveURL(/\/learn\/assistant$/u);
    await locked(page);
    await shot(page, testInfo, 'locked');
    for (const path of ['/learn/assistant/1', '/learn/assistant/new']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/learn\/assistant$/u);
      await locked(page);
    }
    await page
      .context()
      .addCookies([{ name: 'hanlo_theme', value: 'dark', url: baseURL ?? '' }]);
    await page.goto('/learn/assistant');
    await locked(page);
    await shot(page, testInfo, 'locked-dark');
    expect(chatCalls).toEqual([]);
  });

  test('hồ sơ không có công tắc Giảng viên AI và dòng xoá lịch sử', async ({
    page,
    baseURL,
  }) => {
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/profile');
    await expect(
      page.getByRole('heading', { name: 'Quyền riêng tư & dữ liệu' }),
    ).toBeVisible();
    await expect(page.getByText('Giảng viên AI')).toHaveCount(0);
    await expect(page.getByText('Xoá lịch sử chat AI')).toHaveCount(0);
  });
  test('B2: không có "Hỏi AI" ở xem lại đề và dưới câu luyện tập sai', async ({
    page,
    baseURL,
    request,
  }) => {
    test.setTimeout(240_000);
    const email = await registerReadyLearner(page, baseURL);
    const token = await backendLogin(request, email, PASSWORD);
    const id = await submittedExam(request, token);
    await page.goto(`/learn/exam/attempts/${id}/review?q=2`);
    await expect(page.locator('#q-2')).toHaveClass(/is-current/u);
    await expect(askAi(page)).toHaveCount(0);
    await answerWrong(page, (await readyLessonId('HSK1')) ?? 0);
    await expect(askAi(page)).toHaveCount(0);
  });
});

test.describe('Trợ lý AI web: có quyền', () => {
  test.skip(
    process.env.LEARNER_AI_E2E !== 'on',
    'stack không bật AI (E2E_STACK_AI=on npm run test:e2e:stack)',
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
  const keys = () => [
    `word:${wordId}`,
    `lesson:${lessonId}`,
    `grammar:${GRAMMAR.code}`,
  ];

  test.beforeAll(async ({ browser, playwright }, testInfo) => {
    api = await playwright.request.newContext();
    learner = await newLearner(browser, api, testInfo, true);
    wordId = seedWord();
    lessonId = (await readyLessonId('HSK1')) ?? 0;
    expect(lessonId, 'seed has no ready HSK1 lesson').toBeGreaterThan(0);
    scriptSources(cite, keys());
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

  // A3 gửi từ giao diện: 3 tin/learner/phút nên mỗi kịch bản một learner mới; log đứng trước ô nhập.
  const field = (page: Page) =>
    page.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });
  /** Learner mới có quyền mở `at`. */
  async function enter(page: Page, testInfo: TestInfo, at: string) {
    const browser = page.context().browser()!;
    const learner = await newLearner(browser, api, testInfo, true);
    await page.context().addCookies(learner.cookies);
    await page.goto(at);
    return learner;
  }
  /** Learner mới có quyền mở hội thoại mới; `message` thì gửi luôn. */
  async function open(
    page: Page,
    testInfo: TestInfo,
    message?: string,
    at = '/learn/assistant/new',
  ) {
    const learner = await enter(page, testInfo, at);
    // Chờ status (limit 50) trước khi gửi, không thì hook dùng DAILY_TURNS = 10.
    await expect(page.locator('.ast-limit')).toContainText('/50 lượt hôm nay');
    if (message) await send(page, message);
    return learner;
  }
  async function send(page: Page, message: string) {
    await field(page).fill(message);
    await field(page).press('Enter');
  }
  const alert = (page: Page, text: string) =>
    page.getByRole('alert').filter({ hasText: text });
  const sourcesOf = (page: Page) =>
    log(page).getByRole('list', { name: 'Nguồn bài học' });

  test('gửi trong hội thoại mới: chữ hiện dần, URL có id, đứng đầu danh sách, trừ lượt', async ({
    page,
  }, testInfo) => {
    const message = `${tag} mới`;
    const text = 'Một hai ba bốn năm sáu bảy tám.';
    scriptRag(message, { text, delayMs: 250 });
    await open(page, testInfo);
    const limit = page.locator('.ast-limit');
    await expect(limit).toContainText('Còn 50/50 lượt hôm nay. Làm mới lúc');
    await shot(page, testInfo, 'new');
    await page.evaluate(() => Object.assign(window, { a3Mark: true }));
    await send(page, message);
    await expect(log(page).getByText(message, { exact: true })).toBeVisible();
    const answer = log(page).locator('.ast-msg--bot .ast-msg__text').last();
    await expect(answer).toHaveText(/\S/u);
    const partial = (await answer.textContent())?.length ?? 0;
    await shot(page, testInfo, 'streaming');
    await expect(answer).toHaveText(text);
    expect(partial, 'câu trả lời hiện dần').toBeLessThan(text.length);
    await expect(page).toHaveURL(/\/learn\/assistant\/\d+$/u);
    expect(await page.evaluate(() => 'a3Mark' in window)).toBe(true);
    await expect(limit).toContainText('Còn 49/50 lượt hôm nay. Làm mới lúc');
    if (narrow(testInfo))
      await page
        .getByRole('link', { name: 'Quay lại danh sách hội thoại' })
        .click();
    const list = page.getByRole('complementary', { name: 'Hội thoại của bạn' });
    await expect(list.locator('.ast-conv').first()).toContainText(message);
  });

  const desktopOnly = (testInfo: TestInfo) =>
    test.skip(testInfo.project.name !== 'desktop-1440', 'chỉ desktop-1440');
  const current = (page: Page) =>
    page
      .getByRole('complementary', { name: 'Hội thoại của bạn' })
      .locator('[aria-current="true"]');

  test('Q415 màn rộng: gõ ngay ở /learn/assistant, URL có id, đứng đầu danh sách', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo);
    const message = `${tag} rộng`;
    const text = 'Một hai ba bốn năm sáu bảy tám.';
    scriptRag(message, { text, delayMs: 250 });
    await open(page, testInfo, message, '/learn/assistant');
    await expect(log(page).locator('.ast-msg--bot .ast-msg__text')).toHaveText(
      text,
    );
    await expect(page).toHaveURL(/\/learn\/assistant\/\d+$/u);
    const list = page.getByRole('complementary', { name: 'Hội thoại của bạn' });
    await expect(list.locator('.ast-conv').first()).toContainText(message);
    await expect(current(page)).toHaveAttribute(
      'href',
      new URL(page.url()).pathname,
    );
  });

  test('Q415 màn hẹp: /learn/assistant chỉ có danh sách, không ô nhập', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-390', 'chỉ mobile-390');
    await enter(page, testInfo, '/learn/assistant');
    await expect(
      page.getByRole('heading', { name: 'Hội thoại của bạn' }),
    ).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
  });

  test('hết hạn mức khi mở: khối thay ô nhập, không cần gửi', async ({
    page,
  }, testInfo) => {
    // Dùng hết 50 lượt thật ở 3 lượt/phút quá chậm: giả status còn 0 lượt.
    await page.route('**/api/learner/ai/status', (route) =>
      route.fulfill({
        json: {
          success: true,
          data: {
            available: true,
            tutorEnabled: true,
            used: 50,
            limit: 50,
            remaining: 0,
            resetsAt: '2030-01-01T17:00:00.000Z',
          },
        },
      }),
    );
    await enter(page, testInfo, '/learn/assistant/new');
    const title = 'Đã hết hạn mức hôm nay';
    const back = 'Về danh sách hội thoại';
    // Q416: màn rộng (>= 1024) có danh sách bên cạnh nên không có link quay về.
    await shows(
      alert(page, title),
      [title, 'Bạn đã dùng hết 50 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.'],
      new Map(narrow(testInfo) ? [[back, '/learn/assistant']] : []),
    );
    if (!narrow(testInfo))
      await expect(
        alert(page, title).getByRole('link', { name: back }),
      ).toHaveCount(0);
    await expect(field(page)).toHaveCount(0);
    if (!narrow(testInfo)) await shot(page, testInfo, 'quota-wide');
  });

  test('lùi/tiến trình duyệt: URL, hội thoại và dòng đang mở khớp nhau', async ({
    page,
  }, testInfo) => {
    desktopOnly(testInfo);
    const learner = await enter(page, testInfo, '/learn');
    const other = `${tag} lịch sử cũ`;
    const otherId = await turn(api, learner.token, other);
    const message = `${tag} lịch sử`;
    /** URL, câu hỏi trong log (hoặc khung mới) và dòng aria-current. */
    async function at(path: string, question: string | null) {
      await expect(page).toHaveURL(path);
      if (question)
        await expect(
          log(page).getByText(question, { exact: true }),
        ).toBeVisible();
      else await expect(log(page).locator('.ast-msg')).toHaveCount(0);
      if (path === '/learn') return;
      if (question) await expect(current(page)).toHaveAttribute('href', path);
      else await expect(current(page)).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Trợ lý AI' }).first().click();
    await at('/learn/assistant', null);
    await expect(page.locator('.ast-limit')).toContainText('/50 lượt hôm nay');
    await send(page, message);
    await expect(page).toHaveURL(/\/learn\/assistant\/\d+$/u);
    const made = new URL(page.url()).pathname;
    await expect(log(page).getByText(`fake: ${message}`)).toBeVisible();
    await at(made, message);
    await page.goBack();
    await expect(page).toHaveURL('/learn');
    await page.goForward();
    // Next khôi phục cây của /learn/assistant cho mục đã replaceState: khung chat theo URL.
    await at(made, message);
    await page.getByRole('link', { name: new RegExp(other, 'u') }).click();
    await at(`/learn/assistant/${otherId}`, other);
    await page.goBack();
    await at(made, message);
  });

  test('câu trả lời có nguồn bài học', async ({ page }, testInfo) => {
    const message = `${tag} nguồn`;
    scriptSources(message, keys());
    await open(page, testInfo, message);
    await expect(sourcesOf(page).getByRole('link')).toHaveCount(2);
    for (const href of [`dictionary/${wordId}`, `lessons/${lessonId}`])
      await expect(
        sourcesOf(page).locator(`a[href="/learn/${href}"]`),
      ).toBeVisible();
    await shot(page, testInfo, 'sources');
    // Q437: "Sao chép" copies the answer as shown, without its sources.
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write']);
    const bubble = log(page)
      .locator('.ast-bubble')
      .filter({ has: page.getByRole('list', { name: 'Nguồn bài học' }) });
    const copy = bubble.getByRole('button', { name: 'Sao chép' });
    await expect(copy).toBeVisible();
    const answer = await bubble.locator('.ast-msg__text').textContent();
    await copy.click();
    // Q479: a toast shows the outcome; only the toast region reads it.
    await expect(
      page.locator('.toast-region .toast', { hasText: 'Đã sao chép' }),
    ).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã sao chép' }),
    ).toHaveCount(1);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      answer,
    );
  });

  test('hết hạn mức: khối thay ô nhập', async ({ page }, testInfo) => {
    // Dùng hết 50 lượt thật ở 3 lượt/phút mất ~17 phút: giả lời 429 như BFF.
    await page.route('**/api/learner/ai/chat', (route) =>
      route.fulfill({
        status: 429,
        json: {
          success: false,
          error: {
            kind: 'rate_limited',
            message: 'Too many requests. Try again shortly.',
            code: 'AI_DAILY_QUOTA_EXCEEDED',
            details: { resetsAt: '2030-01-01T17:00:00.000Z' },
          },
        },
      }),
    );
    await open(page, testInfo, `${tag} hết`);
    const title = 'Đã hết hạn mức hôm nay';
    await shows(
      alert(page, title),
      [title, 'Bạn đã dùng hết 50 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.'],
      // Q416: the back-to-list link only on narrow screens.
      new Map(
        narrow(testInfo)
          ? [['Về danh sách hội thoại', '/learn/assistant']]
          : [],
      ),
    );
    if (!narrow(testInfo))
      await expect(
        alert(page, title).getByRole('link', {
          name: 'Về danh sách hội thoại',
        }),
      ).toHaveCount(0);
    await expect(field(page)).toHaveCount(0);
    await shot(page, testInfo, 'quota');
  });

  test('trợ lý tắt giữa chừng', async ({ page }, testInfo) => {
    await open(page, testInfo);
    const admin = await backendLogin(api, adminEmail, adminPassword);
    const runtime = (enabled: boolean) =>
      call(api, 'PUT', '/admin/ai/runtime', admin, {
        enabled,
        reason: 'e2e A3',
      });
    try {
      await runtime(false);
      await send(page, `${tag} tắt`);
      const title = 'Trợ lý AI đang tạm tắt';
      await shows(
        alert(page, title),
        [title, `${title} để bảo trì.`, 'Thử lại', AI_FINE],
        new Map([['Về Trang chủ', '/learn']]),
      );
      await shot(page, testInfo, 'off');
    } finally {
      await runtime(true);
    }
  });

  // Backend: lỗi 'unavailable' trước chữ đầu → 503 AI_PROVIDER_BUSY (hoàn lượt) → câu "bận".
  for (const [title, text, abort] of [
    [
      'rag-api giả trả lỗi',
      'Trợ lý đang bận. Thử lại sau ít phút. Lượt của bạn không bị trừ.',
      false,
    ],
    ['lỗi mạng', 'Không kết nối được. Kiểm tra mạng rồi thử lại.', true],
  ] as const)
    test(`${title}: báo lỗi và nút Thử lại`, async ({ page }, testInfo) => {
      const message = `${tag} ${title}`;
      if (abort) await page.route('**/api/learner/ai/chat', (r) => r.abort());
      else scriptRag(message, { error: 'unavailable' });
      await open(page, testInfo, message);
      await shows(alert(page, text), [text, 'Thử lại']);
      if (abort) await shot(page, testInfo, 'network');
    });

  // B1 phản hồi + hồ sơ.
  const rate = (page: Page, name: string) =>
    page
      .getByRole('group', { name: 'Bạn thấy câu trả lời thế nào?' })
      .getByRole('button', { name });

  test('phản hồi: Hữu ích được lưu sau khi tải lại, lỗi thì không đổi', async ({
    page,
  }, testInfo) => {
    await open(page, testInfo, `${tag} phản hồi`);
    const helpful = rate(page, 'Hữu ích');
    await expect(helpful).toHaveAttribute('aria-pressed', 'false');
    await expect(page).toHaveURL(/\/learn\/assistant\/\d+$/u);
    await shot(page, testInfo, 'feedback-unrated');
    const saved = page.waitForResponse(
      (r) => r.url().includes('/feedback') && r.ok(),
    );
    await helpful.click();
    await saved;
    await expect(helpful).toHaveAttribute('aria-pressed', 'true');
    await shot(page, testInfo, 'feedback-rated');
    await page.reload();
    await expect(rate(page, 'Hữu ích')).toHaveAttribute('aria-pressed', 'true');
    await page.route('**/api/learner/ai/messages/*/feedback', (route) =>
      route.fulfill({
        status: 503,
        json: {
          success: false,
          error: { kind: 'unavailable', message: 'Service unavailable.' },
        },
      }),
    );
    await rate(page, 'Chưa rõ').click();
    await expect(
      alert(page, 'Chưa gửi được phản hồi. Thử lại sau ít phút.'),
    ).toBeVisible();
    await expect(rate(page, 'Chưa rõ')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(rate(page, 'Hữu ích')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, testInfo, 'feedback-error');
  });

  const tutor = (page: Page) =>
    page.getByRole('switch', { name: 'Giảng viên AI' });
  const clearRow = (page: Page) =>
    page.getByRole('button', { name: 'Xoá lịch sử chat AI' });
  /** Xác nhận xoá trong hộp thoại, chờ DELETE xong. */
  async function confirmClear(page: Page, testInfo: TestInfo, name: string) {
    await clearRow(page).click();
    const dialog = page.getByRole('dialog', { name: 'Xoá lịch sử chat AI?' });
    await expect(dialog).toBeVisible();
    await shot(page, testInfo, name);
    const done = page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/learner/ai/conversations') &&
        r.request().method() === 'DELETE',
    );
    await dialog
      .getByRole('button', { name: 'Xoá lịch sử', exact: true })
      .click();
    expect((await done).ok()).toBe(true);
  }

  test('công tắc Giảng viên AI: bật mặc định, tắt/bật giữ sau khi tải lại', async ({
    page,
  }, testInfo) => {
    await enter(page, testInfo, '/learn/profile');
    await expect(tutor(page)).toBeChecked();
    await shot(page, testInfo, 'profile-ai-on');
    for (const on of [false, true]) {
      const saved = page.waitForResponse(
        (r) => r.url().endsWith('/api/learner/ai/settings') && r.ok(),
      );
      await tutor(page).click();
      await saved;
      await page.reload();
      await expect(tutor(page)).toBeChecked({ checked: on });
      if (!on) await shot(page, testInfo, 'profile-ai-off');
    }
  });

  test('xoá lịch sử chat AI từ hồ sơ: danh sách rỗng', async ({
    page,
  }, testInfo) => {
    const learner = await enter(page, testInfo, '/learn');
    await turn(api, learner.token, `${tag} xoá`);
    await page.goto('/learn/profile');
    await confirmClear(page, testInfo, 'profile-ai-confirm');
    await page.goto('/learn/assistant');
    await expect(page.getByText('Chưa có cuộc trò chuyện nào')).toBeVisible();
  });

  test('thu hồi quyền nhưng còn lịch sử: chỉ còn dòng xoá', async ({
    page,
  }, testInfo) => {
    const learner = await enter(page, testInfo, '/learn');
    await turn(api, learner.token, `${tag} thu hồi`);
    const admin = await backendLogin(api, adminEmail, adminPassword);
    await call(api, 'PUT', `/admin/users/${learner.id}/ai-access`, admin, {
      granted: false,
    });
    await page.goto('/learn/profile');
    await expect(clearRow(page)).toBeVisible();
    await expect(tutor(page)).toHaveCount(0);
    await confirmClear(page, testInfo, 'profile-ai-confirm-revoked');
    await expect(clearRow(page)).toHaveCount(0);
    await expect(page.getByText('Đã xoá lịch sử chat AI.')).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Quyền riêng tư & dữ liệu' }),
    ).toBeVisible();
    await expect(page.getByText('Xoá lịch sử chat AI')).toHaveCount(0);
  });

  test('chỉ dùng bàn phím: mở trợ lý, hỏi, tới nguồn và hội thoại khác', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1440', 'chỉ desktop-1440');
    const learner = await open(page, testInfo);
    const oldId = await turn(api, learner.token, `${tag} phím cũ`);
    const message = `${tag} phím`;
    scriptSources(message, keys());
    const path: string[] = [];
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement;
        const name = (el?.getAttribute('aria-label') ?? el?.textContent ?? '')
          .replace(/\s+/gu, ' ')
          .trim()
          .slice(0, 60);
        const [role, href] = ['role', 'href'].map((k) => el?.getAttribute(k));
        return `${el?.tagName}${role ? `[${role}]` : ''} "${name}"${href ? ` href=${href}` : ''}`;
      });
    /** Tab tối đa 40 lần tới khi phần tử có focus khớp `want`. */
    async function reach(want: RegExp, key = 'Tab') {
      for (let n = 0; n < 40; n += 1) {
        await page.keyboard.press(key);
        const now = await focused();
        if (want.test(now)) return path.push(now);
      }
      throw new Error(`không tới ${want}: ${JSON.stringify(path)}`);
    }
    await page.goto('/learn');
    await reach(/"Trợ lý AI" href=\/learn\/assistant$/u);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/learn/assistant');
    await reach(/href=\/learn\/assistant\/new$/u);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/learn/assistant/new');
    await reach(/^TEXTAREA/u);
    await page.keyboard.type(message);
    await page.keyboard.press('Enter');
    await expect(sourcesOf(page).getByRole('link')).toHaveCount(2);
    await reach(/href=\/learn\/dictionary\/\d+$/u, 'Shift+Tab');
    await reach(new RegExp(`assistant/${oldId}$`, 'u'), 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/learn/assistant/${oldId}`);
    await reach(/"Quay lại danh sách hội thoại"|assistant\/new$/u, 'Shift+Tab');
    const body = JSON.stringify(path);
    console.log('[kbd]', body);
    await testInfo.attach('keyboard-focus', {
      body,
      contentType: 'application/json',
    });
  });

  // B2 "Hỏi AI": mỗi kịch bản một learner mới, tối đa 2 lượt gửi.
  const WHY = 'Vì sao câu này sai?';
  const EXPLAIN = 'Giải thích đáp án đúng';
  const chatBodies = (page: Page) => {
    const bodies: Array<Record<string, unknown>> = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/learner/ai/chat'))
        bodies.push(r.postDataJSON() as Record<string, unknown>);
    });
    return bodies;
  };
  const asking = (page: Page) => log(page).locator('.ast-asking');

  test('B2 Hỏi AI từ xem lại đề: dòng ngữ cảnh, gợi ý, hỏi tiếp giữ ngữ cảnh, Quay lại đúng câu', async ({
    page,
  }, testInfo) => {
    const text = 'Câu này sai vì đoạn văn nói điều ngược lại, hãy đọc kỹ.';
    scriptRag(WHY, { text, delayMs: 250 });
    const learner = await enter(page, testInfo, '/learn');
    const id = await submittedExam(api, learner.token);
    await page.goto(`/learn/exam/attempts/${id}/review?q=2`);
    const href = `/learn/assistant/new?attemptId=${id}&questionKey=q2&n=2`;
    const button = page.getByRole('link', { name: 'Hỏi AI về Câu 2' });
    await expect(button).toHaveAttribute('href', href);
    await button.scrollIntoViewIfNeeded();
    await shot(page, testInfo, 'ask-exam-button');
    const bodies = chatBodies(page);
    await button.click();
    await expect(page).toHaveURL(href);
    await expect(asking(page)).toHaveText('Đang hỏi về Câu 2 của bài thi.');
    await expect(page.locator('.ast-limit')).toContainText('/50 lượt hôm nay');
    await shows(page.locator('.ast-suggest'), [WHY, EXPLAIN]);
    await page.getByRole('button', { name: WHY }).click();
    const answer = log(page).locator('.ast-msg--bot .ast-msg__text').last();
    await expect(answer).toHaveText(/\S/u);
    const partial = (await answer.textContent())?.length ?? 0;
    await shot(page, testInfo, 'ask-streaming');
    await expect(answer).toHaveText(text);
    expect(partial, 'câu trả lời hiện dần').toBeLessThan(text.length);
    await expect(page).toHaveURL(/\/learn\/assistant\/\d+$/u);
    await expect(asking(page)).toHaveText('Đang hỏi về Câu 2 của bài thi.');
    await expect(page.locator('.ast-suggest')).toHaveCount(0);
    await shot(page, testInfo, 'ask-answered');
    const follow = `${tag} hỏi tiếp`;
    await send(page, follow);
    await expect(log(page).getByText(`fake: ${follow}`)).toBeVisible();
    await shot(page, testInfo, 'ask-followup');
    const context = { type: 'exam_question', attemptId: id, questionKey: 'q2' };
    expect(bodies.map((b) => [b.message, b.context])).toEqual([
      [WHY, context],
      [follow, context],
    ]);
    expect(bodies[0]).not.toHaveProperty('conversationId');
    expect(bodies[1]?.conversationId).toBe(
      Number(new URL(page.url()).pathname.split('/').pop()),
    );
    await page.getByRole('link', { name: 'Quay lại', exact: true }).click();
    await expect(page).toHaveURL(`/learn/exam/attempts/${id}/review?q=2#q-2`);
    await expect(page.locator('#q-2')).toHaveClass(/is-current/u);
  });

  test('B2 Hỏi AI dưới câu luyện tập làm sai: ngữ cảnh exercise_attempt', async ({
    page,
  }, testInfo) => {
    await enter(page, testInfo, '/learn');
    await answerWrong(page, lessonId);
    const button = page
      .locator('.m02-feedback--wrong')
      .getByRole('link', { name: 'Hỏi AI về Câu 1' });
    const href = new RegExp(
      `^/learn/assistant/new\\?exerciseAttemptId=(\\d+)&n=1&lessonId=${lessonId}$`,
      'u',
    );
    await expect(button).toHaveAttribute('href', href);
    await shot(page, testInfo, 'ask-exercise-button');
    const attemptId = Number(
      href.exec((await button.getAttribute('href')) ?? '')?.[1],
    );
    const bodies = chatBodies(page);
    await button.click();
    await expect(page).toHaveURL(
      `/learn/assistant/new?exerciseAttemptId=${attemptId}&n=1&lessonId=${lessonId}`,
    );
    await expect(asking(page)).toHaveText(
      'Đang hỏi về Câu 1 của bài luyện tập.',
    );
    await expect(page.locator('.ast-limit')).toContainText('/50 lượt hôm nay');
    await page.getByRole('button', { name: EXPLAIN }).click();
    await expect(
      log(page).locator('.ast-msg--bot .ast-msg__text').last(),
    ).toHaveText(`fake: ${EXPLAIN}`);
    expect(bodies[0]).toMatchObject({ message: EXPLAIN });
    expect(bodies[0]?.context).toEqual({
      type: 'exercise_attempt',
      attemptId,
    });
  });

  test('B2 Hỏi AI hết hạn mức: khối có "Quay lại" về câu hỏi ở mọi bề rộng', async ({
    page,
  }, testInfo) => {
    // Như "hết hạn mức: khối thay ô nhập": giả 429 của BFF, nên id trong URL không cần có thật.
    await page.route('**/api/learner/ai/chat', (route) =>
      route.fulfill({
        status: 429,
        json: {
          success: false,
          error: {
            kind: 'rate_limited',
            message: 'Too many requests. Try again shortly.',
            code: 'AI_DAILY_QUOTA_EXCEEDED',
            details: { resetsAt: '2030-01-01T17:00:00.000Z' },
          },
        },
      }),
    );
    await enter(
      page,
      testInfo,
      '/learn/assistant/new?attemptId=7&questionKey=q2&n=2',
    );
    await expect(page.locator('.ast-limit')).toContainText('/50 lượt hôm nay');
    await page.getByRole('button', { name: WHY }).click();
    const title = 'Đã hết hạn mức hôm nay';
    await shows(
      alert(page, title),
      [title],
      new Map([['Quay lại', '/learn/exam/attempts/7/review?q=2#q-2']]),
    );
    await expect(field(page)).toHaveCount(0);
    await shot(page, testInfo, 'ask-quota');
  });

  // B3 Nhận xét / Nhập vai / E0: mỗi kịch bản một learner mới, tối đa 2 lượt gửi.
  const startCard = (page: Page, title: string) =>
    page.getByRole('button', { name: new RegExp(`^${title}\\. `, 'u') });
  const bot = (page: Page) =>
    log(page).locator('.ast-msg--bot .ast-msg__text').last();
  const tutorOff = (token: string) =>
    call(api, 'PUT', '/ai/settings', token, { tutorEnabled: false });

  test('B3 nhập vai hai lượt: lượt mở gửi scenario đã trim, lượt sau chỉ có conversationId', async ({
    page,
  }, testInfo) => {
    const scenario = `${tag} tập gọi món`;
    const second = `${tag} vai lượt 2`;
    scriptRag(scenario, { text: 'Chào bạn, bạn muốn gọi món gì?' });
    scriptRag(second, { text: 'Món này rất ngon.' });
    await open(page, testInfo);
    const bodies = chatBodies(page);
    await startCard(page, AI_CHAT.roleplay).click();
    await page
      .getByRole('textbox', { name: AI_CHAT.scenario })
      .fill(`  ${scenario}  `);
    await shot(page, testInfo, 'roleplay-entry');
    await page.getByRole('button', { name: AI_CHAT.start }).click();
    await expect(log(page).getByText(scenario, { exact: true })).toBeVisible();
    await expect(bot(page)).toHaveText('Chào bạn, bạn muốn gọi món gì?');
    await expect(page).toHaveURL(/\/learn\/assistant\/\d+$/u);
    await shot(page, testInfo, 'roleplay-turn1');
    await send(page, second);
    await expect(bot(page)).toHaveText('Món này rất ngon.');
    await shot(page, testInfo, 'roleplay-turn2');
    expect(bodies.map((b) => b.message)).toEqual([scenario, second]);
    expect(bodies[0]?.context).toEqual({ type: 'roleplay', scenario });
    expect(bodies[0]).not.toHaveProperty('conversationId');
    expect(bodies[1]?.conversationId).toBe(
      Number(new URL(page.url()).pathname.split('/').pop()),
    );
    expect(bodies[1]).not.toHaveProperty('context');
    if (!narrow(testInfo))
      await expect(
        page
          .getByRole('complementary', { name: 'Hội thoại của bạn' })
          .locator('.ast-conv', { hasText: scenario })
          .locator('.ast-kind'),
      ).toHaveText(AI_CHAT.roleplay);
  });

  test('B3 nhận xét: ngữ cảnh coach_review, việc tiếp theo "Ôn …" tới /learn/review', async ({
    page,
  }, testInfo) => {
    const text = 'Bạn học đều, hãy ôn các thẻ đến hạn hôm nay.';
    scriptRag(AI_CHAT.coachMessage, { text, actionIds: ['a1'] });
    const learner = await open(page, testInfo);
    // A saved word makes a review card due now, so the coach summary offers action a1.
    const saved = await api.post(`${BACKEND}/dictionary/words/${wordId}/save`, {
      headers: {
        authorization: `Bearer ${learner.token}`,
        'idempotency-key': randomUUID(),
      },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    await shot(page, testInfo, 'coach-entry');
    const bodies = chatBodies(page);
    await startCard(page, AI_CHAT.coach).click();
    await expect(
      log(page).getByText(AI_CHAT.coachMessage, { exact: true }),
    ).toBeVisible();
    await expect(bot(page)).toHaveText(text);
    const next = log(page).locator('.ast-next').getByRole('link');
    await expect(next).toHaveCount(1);
    await expect(next).toHaveText(/^Ôn /u);
    await expect(next).toHaveAttribute('href', '/learn/review');
    await shot(page, testInfo, 'coach-answer');
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ message: AI_CHAT.coachMessage });
    expect(bodies[0]).not.toHaveProperty('conversationId');
    expect(bodies[0]?.context).toEqual({ type: 'coach_review' });
  });

  test('B3 công tắc Giảng viên AI tắt: có thẻ Nhập vai, không có thẻ Nhận xét', async ({
    page,
  }, testInfo) => {
    const learner = await enter(page, testInfo, '/learn');
    await tutorOff(learner.token);
    await page.goto('/learn/assistant/new');
    await expect(page.locator('.ast-limit')).toContainText('/50 lượt hôm nay');
    await expect(startCard(page, AI_CHAT.roleplay)).toBeVisible();
    await expect(startCard(page, AI_CHAT.coach)).toHaveCount(0);
  });

  test('B3 AI_TUTOR_DISABLED: tắt sau khi mở trang, bấm Nhận xét thì báo và có "Mở Hồ sơ"', async ({
    page,
  }, testInfo) => {
    const learner = await open(page, testInfo);
    await expect(startCard(page, AI_CHAT.coach)).toBeVisible();
    await tutorOff(learner.token);
    await startCard(page, AI_CHAT.coach).click();
    await expect(page.getByText(AI_CHAT.tutorOff)).toBeVisible();
    await expect(
      page.getByRole('link', { name: AI_CHAT.openProfile }),
    ).toHaveAttribute('href', '/learn/profile');
    await shot(page, testInfo, 'tutor-disabled');
  });

  test('B3 E0: dưới 1024 px "Hỏi AI" xuống dưới lời giải thích, cùng hàng "Tiếp tục"; 1440 giữ bố cục B2', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop-1024', 'chỉ 390, 768 và 1440');
    await enter(page, testInfo, '/learn');
    await answerWrong(page, lessonId);
    const feedback = page.locator('.m02-feedback--wrong');
    await expect(feedback).toHaveClass(/m02-feedback--ask/u);
    // Measure after ex-pop: mid-animation boxes are offset and shots blurred.
    await feedback.evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
    );
    const box = async (at: Locator) => {
      const b = await at.boundingBox();
      if (!b) throw new Error('no box');
      return b;
    };
    const ask = await box(feedback.locator('.m02-feedback__ask'));
    const text = await box(feedback.locator('.m02-feedback__text').last());
    const go = await box(feedback.getByRole('button', { name: 'Tiếp tục' }));
    if (narrow(testInfo)) {
      expect(ask.y).toBeGreaterThanOrEqual(text.y + text.height - 1);
      expect(
        Math.abs(ask.y + ask.height / 2 - (go.y + go.height / 2)),
      ).toBeLessThan(4);
    } else {
      expect(ask.y).toBeLessThan(text.y + text.height);
      expect(ask.x).toBeGreaterThanOrEqual(text.x + text.width - 1);
    }
    await shot(page, testInfo, 'e0-after');
  });
});
