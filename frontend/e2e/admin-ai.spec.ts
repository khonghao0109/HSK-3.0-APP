import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';

import { queryDisposableDb, sqlLiteral } from './support/disposable-db';
import { BACKEND } from './support/learner-fixtures';

/**
 * M7.4d1 — AI Ops (kill switch), Phản hồi AI, và quyền trợ lý AI trong màn
 * Người dùng. User seed bằng SQL như admin-users.spec.ts (chép password hash
 * của user fixture). Mỗi test tự dọn: dòng AiRuntimeState duy nhất, quyền của
 * user mình seed, hội thoại/phản hồi mình seed. AuditLog chỉ thêm, không xoá.
 * Dòng AiRuntimeState bị xoá chứ không khôi phục, và user seed (mỗi project
 * một user) ở lại: chỉ chạy trên database disposable.
 */

const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin.frontend@example.test';
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ?? 'FrontendTest-Admin-123';
const learnerEmail = process.env.E2E_USER_EMAIL ?? 'user.frontend@example.test';
const learnerPassword =
  process.env.E2E_USER_PASSWORD ?? 'FrontendTest-User-123';
// GET /ai/status chỉ trả available:true khi backend chạy với cờ này.
const chatOn = process.env.AI_CHAT_ENABLED === 'true';
// Chỉ chụp khi lead đưa thư mục ngoài repo (so sánh với mockup).
const shotDir = process.env.ADMIN_AI_SHOT_DIR;

const CONFIRM_LABEL =
  'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.';
const HTML_QUESTION = '<img src=x onerror="window.aiXss=1"><b>đậm</b>';
const LONG_TAIL = 'cuối-đoạn-dài';
const PAGE_SIZE = 20;
const REPORT_ROWS = PAGE_SIZE + 3;

let tag = 'm74d1';
let email = '';
let name = '';

function visible(locator: Locator) {
  return locator.filter({ visible: true });
}

async function login(page: Page, user = adminEmail, password = adminPassword) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(user);
  await page.getByLabel('Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/(admin\/|forbidden)/u);
}

async function shot(page: Page, testInfo: TestInfo, state: string) {
  if (!shotDir) return;
  await page.screenshot({
    path: `${shotDir}/real-${state}-${testInfo.project.name}.png`,
    fullPage: true,
  });
}

/** axe 0 vi phạm và không cuộn ngang ở bề rộng của project. */
async function expectAccessibleAndFitting(page: Page) {
  const audit = await new AxeBuilder({ page }).analyze();
  expect(audit.violations.map((violation) => violation.id)).toEqual([]);
  const overflow = await page.evaluate(() => ({
    html: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(overflow.html, JSON.stringify(overflow)).toBeLessThanOrEqual(
    overflow.viewport,
  );
  expect(overflow.body, JSON.stringify(overflow)).toBeLessThanOrEqual(
    overflow.viewport,
  );
}

function resetRuntime(): void {
  queryDisposableDb('DELETE FROM "AiRuntimeState";');
}

function resetAccess(): void {
  queryDisposableDb(`
    DELETE FROM "AiChatAccess" WHERE "userId" IN
      (SELECT id FROM "User" WHERE email = ${sqlLiteral(email)});
  `);
}

function resetFeedback(): void {
  // Hội thoại của mình nhận ra qua nội dung tin nhắn seed (scenario chỉ dành
  // cho roleplay nên không dùng làm nhãn được).
  queryDisposableDb(`
    DELETE FROM "AiConversation" WHERE id IN (SELECT "conversationId"
      FROM "AiMessage" WHERE text LIKE ${sqlLiteral(`${tag} seed %`)});
  `);
}

/**
 * 1 "Hữu ích", 1 "Chưa rõ", REPORT_ROWS "Báo cáo"; dòng mới nhất là báo cáo có
 * câu hỏi dạng HTML và câu trả lời dài hơn 160 ký tự.
 */
function seedFeedback(): void {
  resetFeedback();
  const last = REPORT_ROWS + 2;
  queryDisposableDb(`
    WITH c AS (
      INSERT INTO "AiConversation" ("userId", kind, "updatedAt")
      SELECT id, 'assistant', CURRENT_TIMESTAMP
      FROM "User" WHERE email = ${sqlLiteral(email)} RETURNING id
    ), m AS (
      INSERT INTO "AiMessage" ("conversationId", role, text)
      SELECT c.id, 'model', ${sqlLiteral(`${tag} seed `)} || n FROM c, generate_series(1, ${last}) n
      RETURNING id
    )
    INSERT INTO "AiFeedback" ("messageId", rating, reason, "questionText", "answerText", "updatedAt")
    SELECT id,
      (CASE n WHEN 1 THEN 'helpful' WHEN 2 THEN 'unclear' ELSE 'report' END)::"AiFeedbackRating",
      ${sqlLiteral(tag)} || '-r-' || n,
      CASE WHEN n = ${last} THEN ${sqlLiteral(HTML_QUESTION)} ELSE 'Câu hỏi ' || n END,
      CASE WHEN n = ${last} THEN repeat('甲', 170) || ${sqlLiteral(LONG_TAIL)} ELSE 'Trả lời ' || n END,
      CURRENT_TIMESTAMP
    FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM m) numbered
    ORDER BY n;
  `);
}

function reportRows(page: Page) {
  return visible(page.getByText(new RegExp(`^${tag}-r-\\d+$`, 'u')));
}

async function aiStatus(request: APIRequestContext): Promise<unknown> {
  const session = await request.post(`${BACKEND}/auth/login`, {
    data: { email, password: learnerPassword },
  });
  expect(session.status()).toBe(201);
  const { data } = (await session.json()) as { data: { accessToken: string } };
  const status = await request.get(`${BACKEND}/ai/status`, {
    headers: { authorization: `Bearer ${data.accessToken}` },
  });
  expect(status.status()).toBe(200);
  return ((await status.json()) as { data: { available: boolean } }).data
    .available;
}

async function openAccessDialog(page: Page) {
  const opener = page.getByRole('button', {
    name: `Quyền trợ lý AI của ${name}`,
  });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Quyền trợ lý AI' });
  await expect(dialog).toBeVisible();
  return { opener, dialog };
}

/** Tab (hoặc Shift+Tab) tới khi `target` nhận focus; trả về thứ tự đã đi qua. */
async function tabTo(page: Page, target: Locator, key = 'Tab') {
  const order: string[] = [];
  for (let presses = 0; presses < 120; presses += 1) {
    if (await target.evaluate((node) => node === document.activeElement)) {
      return order;
    }
    await page.keyboard.press(key);
    order.push(
      await page.evaluate(() => {
        const node = document.activeElement;
        if (!node || node === document.body) return 'BODY';
        return (
          node.getAttribute('aria-label') ??
          node.getAttribute('aria-labelledby') ??
          (node instanceof HTMLInputElement || node instanceof HTMLSelectElement
            ? node.labels?.[0]?.textContent
            : node.textContent
          )
            ?.trim()
            .slice(0, 40) ??
          node.tagName
        );
      }),
    );
  }
  throw new Error(`không tới được bằng ${key}: ${order.join(' > ')}`);
}

test.describe('Admin AI (M7.4d1)', () => {
  test.beforeAll(({}, testInfo) => {
    const project = testInfo.project.name.replace(/[^a-z0-9]+/giu, '-');
    tag = `m74d1-${project}`;
    email = `${tag}-learner@example.test`;
    name = `M74d1 Learner (${testInfo.project.name})`;
    queryDisposableDb(`
      INSERT INTO "User" (email, password, name, role, status, "emailVerifiedAt", "createdAt", "updatedAt")
      SELECT ${sqlLiteral(email)}, password, ${sqlLiteral(name)},
        'user'::"Role", 'active'::"AccountStatus",
        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      FROM "User" WHERE email = ${sqlLiteral(learnerEmail)}
      ON CONFLICT (email) DO UPDATE SET
        name = EXCLUDED.name, role = 'user'::"Role",
        status = 'active'::"AccountStatus", "deletedAt" = NULL,
        "updatedAt" = CURRENT_TIMESTAMP;
    `);
  });

  let pageErrors: string[] = [];

  test.beforeEach(async ({ page }) => {
    resetRuntime();
    resetAccess();
    resetFeedback();
    pageErrors = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        pageErrors.push(`console: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => {
      pageErrors.push(`pageerror: ${error.message}`);
    });
  });

  test.afterEach(() => {
    resetRuntime();
    resetAccess();
    resetFeedback();
    expect(pageErrors, pageErrors.join('\n')).toEqual([]);
  });

  test('A1: cấp quyền (loại + ô tích bắt buộc) rồi thu hồi có bước xác nhận', async ({
    page,
    request,
  }, testInfo) => {
    await login(page);
    await page.goto(`/admin/users?q=${encodeURIComponent(email)}`);
    let { opener, dialog } = await openAccessDialog(page);
    await expect(dialog.getByText('Chưa được cấp quyền.')).toBeVisible();
    const grant = dialog.getByRole('button', { name: 'Cấp quyền' });
    await expect(grant).toBeDisabled();
    await shot(page, testInfo, 'access-none');
    await expectAccessibleAndFitting(page);

    await dialog.getByLabel('Loại tài khoản').selectOption('committee_demo');
    await dialog.getByLabel(CONFIRM_LABEL).check();
    await grant.click();
    await expect(
      page.getByRole('status').filter({
        hasText: `Đã cấp quyền trợ lý AI cho ${name} (Tài khoản demo hội đồng).`,
      }),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    const accessRow = `SELECT a.kind, a."revokedAt" IS NULL FROM "AiChatAccess" a
      JOIN "User" u ON u.id = a."userId" WHERE u.email = ${sqlLiteral(email)}`;
    expect(queryDisposableDb(accessRow)).toBe('committee_demo|t');
    expect(await aiStatus(request)).toBe(chatOn);

    ({ opener, dialog } = await openAccessDialog(page));
    await expect(
      dialog.getByText(
        /^Đang có quyền: Tài khoản demo hội đồng · cấp lúc \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/u,
      ),
    ).toBeVisible();
    await expect(grant).toHaveCount(0);
    await shot(page, testInfo, 'access-granted');
    await dialog.getByRole('button', { name: 'Thu hồi quyền' }).click();
    await expect(dialog.getByText('Thu hồi quyền trợ lý AI?')).toBeVisible();
    await expect(
      dialog.getByText(
        'Người dùng sẽ không dùng được trợ lý AI ngay sau khi thu hồi. Lịch sử hội thoại vẫn được giữ.',
      ),
    ).toBeVisible();
    // Chưa xác nhận thì quyền vẫn còn.
    expect(queryDisposableDb(accessRow)).toBe('committee_demo|t');
    await shot(page, testInfo, 'access-revoke-confirm');
    await expectAccessibleAndFitting(page);
    await dialog.getByRole('button', { name: 'Xác nhận thu hồi' }).click();
    await expect(
      page.getByRole('status').filter({
        hasText: `Đã thu hồi quyền trợ lý AI của ${name}.`,
      }),
    ).toBeVisible();
    await expect(opener).toBeFocused();
    expect(queryDisposableDb(accessRow)).toBe('committee_demo|f');
    expect(await aiStatus(request)).toBe(false);

    ({ dialog } = await openAccessDialog(page));
    await expect(
      dialog.getByText(/^Đã thu hồi lúc \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\.$/u),
    ).toBeVisible();
  });

  test('A2: kill switch tắt qua hộp xác nhận kèm lý do, giữ sau tải lại, bật một bước, báo tạm nghỉ', async ({
    page,
  }, testInfo) => {
    const reason = `Sự cố chi phí ${tag}`;
    await login(page);
    await page.goto('/admin/ai');
    await expect(
      page.getByRole('heading', { level: 1, name: 'AI Ops' }),
    ).toBeVisible();
    const toggle = page.getByRole('switch', { name: 'Bật trợ lý AI' });
    await expect(toggle).toBeChecked();
    await expect(page.getByText('Đang bật', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Cập nhật lúc/u)).toHaveCount(0);
    await shot(page, testInfo, 'aiops-on');
    await expectAccessibleAndFitting(page);

    await toggle.click();
    const dialog = page.getByRole('dialog', { name: 'Tắt trợ lý AI?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Lý do tắt')).toBeFocused();
    // Mở hộp chưa đổi gì trên server.
    expect(queryDisposableDb('SELECT count(*) FROM "AiRuntimeState"')).toBe(
      '0',
    );
    await dialog.getByLabel('Lý do tắt').fill(reason);
    await expect(dialog.getByText(`${reason.length}/500`)).toBeVisible();
    await shot(page, testInfo, 'aiops-dialog');
    await expectAccessibleAndFitting(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(toggle).toBeChecked();

    await toggle.click();
    await dialog.getByRole('button', { name: 'Tắt trợ lý AI' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã tắt trợ lý AI.' }),
    ).toBeVisible();
    for (let pass = 0; pass < 2; pass += 1) {
      await expect(toggle).not.toBeChecked();
      await expect(page.getByText('Đang tắt', { exact: true })).toBeVisible();
      await expect(
        page.getByText(`Lý do: ${reason}`, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(/^Cập nhật lúc \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/u),
      ).toBeVisible();
      if (pass === 0) await page.reload();
    }
    expect(
      queryDisposableDb('SELECT enabled, reason FROM "AiRuntimeState"'),
    ).toBe(`f|${reason}`);
    await shot(page, testInfo, 'aiops-off');
    await expectAccessibleAndFitting(page);

    await toggle.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã bật trợ lý AI.' }),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(toggle).toBeChecked();
    await expect(page.getByText('Đang bật', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Lý do:/u)).toHaveCount(0);

    queryDisposableDb(
      `UPDATE "AiRuntimeState" SET "blockedUntil" = (now() AT TIME ZONE 'UTC') + INTERVAL '2 hours';`,
    );
    await page.reload();
    await expect(
      page.getByText(
        /^Trợ lý AI đang tạm nghỉ vì hết hạn mức của nhà cung cấp tới \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\. Bật lại không kết thúc được việc tạm nghỉ này\.$/u,
      ),
    ).toBeVisible();
    await shot(page, testInfo, 'aiops-paused');
    await expectAccessibleAndFitting(page);
  });

  test('A3: phản hồi mở ở "Báo cáo", lọc, "Tải thêm" không lặp, HTML là chữ, mở rộng bằng bàn phím', async ({
    page,
  }, testInfo) => {
    await login(page);
    await page.goto('/admin/ai-feedback');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Phản hồi AI' }),
    ).toBeVisible();
    const filters = page.getByRole('group', { name: 'Lọc theo loại phản hồi' });
    await expect(
      filters.getByRole('button', { name: 'Báo cáo', pressed: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Không có phản hồi nào khớp bộ lọc.'),
    ).toBeVisible();
    await shot(page, testInfo, 'feedback-empty');
    await filters.getByRole('button', { name: 'Tất cả' }).click();
    await expect(page.getByText('Chưa có phản hồi nào.')).toBeVisible();

    seedFeedback();
    await page.reload();
    await expect(reportRows(page)).toHaveCount(PAGE_SIZE);
    await expect(
      visible(page.getByText('Báo cáo', { exact: true })),
    ).toHaveCount(PAGE_SIZE + 1);
    // Câu hỏi dạng HTML hiện nguyên văn, không sinh phần tử và không chạy.
    await expect(
      visible(page.getByText(HTML_QUESTION, { exact: true })),
    ).toHaveCount(1);
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(await page.evaluate(() => 'aiXss' in window)).toBe(false);
    await shot(page, testInfo, 'feedback-report');
    await expectAccessibleAndFitting(page);

    // Thanh bên cũng có một nút tên "Thu gọn": chỉ tìm trong danh sách.
    const list = page.getByRole('region', { name: 'Danh sách phản hồi AI' });
    const more = visible(list.getByRole('button', { name: 'Xem thêm' }));
    await expect(more).toHaveCount(1);
    await expect(visible(page.getByText(LONG_TAIL))).toHaveCount(0);
    await more.focus();
    await page.keyboard.press('Enter');
    const less = visible(list.getByRole('button', { name: 'Thu gọn' }));
    await expect(less).toBeFocused();
    await expect(less).toHaveAttribute('aria-expanded', 'true');
    await expect(visible(page.getByText(LONG_TAIL))).toHaveCount(1);
    await shot(page, testInfo, 'feedback-expanded');
    await page.keyboard.press('Space');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(visible(page.getByText(LONG_TAIL))).toHaveCount(0);

    await page.getByRole('button', { name: 'Tải thêm' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã tải thêm 3 phản hồi.' }),
    ).toBeVisible();
    await expect(reportRows(page)).toHaveCount(REPORT_ROWS);
    const reasons = await reportRows(page).allTextContents();
    expect(new Set(reasons).size).toBe(REPORT_ROWS);
    await expect(page.getByRole('button', { name: 'Tải thêm' })).toHaveCount(0);
    await expectAccessibleAndFitting(page);

    await filters.getByRole('button', { name: 'Hữu ích' }).click();
    await expect(
      filters.getByRole('button', { name: 'Hữu ích', pressed: true }),
    ).toBeVisible();
    await expect(reportRows(page)).toHaveText([`${tag}-r-1`]);
    await filters.getByRole('button', { name: 'Chưa rõ' }).click();
    await expect(reportRows(page)).toHaveText([`${tag}-r-2`]);
  });

  test('A4: người học không mở được hai trang AI; BFF trả 401 khi thiếu phiên và 403 khi phiên không còn là quản trị', async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? 'http://127.0.0.1:3200').origin;
    const userId = queryDisposableDb(
      `SELECT id FROM "User" WHERE email = ${sqlLiteral(email)}`,
    );
    const gets = [
      '/api/admin/ai/runtime',
      '/api/admin/ai/feedback',
      `/api/admin/users/${userId}/ai-access`,
    ];
    const puts: [string, object][] = [
      // Q409: tắt phải có lý do, thiếu thì BFF trả 400 trước khi tới backend kiểm quyền.
      [
        '/api/admin/ai/runtime',
        { enabled: false, reason: 'A4: phiên không còn là quản trị' },
      ],
      [
        `/api/admin/users/${userId}/ai-access`,
        { granted: true, kind: 'internal_test', confirmAdultTestAccount: true },
      ],
    ];
    async function expectAll(status: number, cookie?: string) {
      const headers = { origin, ...(cookie ? { cookie } : {}) };
      for (const path of gets) {
        const response = await page.request.get(path, { headers });
        expect(response.status(), `GET ${path}`).toBe(status);
      }
      for (const [path, data] of puts) {
        const response = await page.request.put(path, { headers, data });
        expect(response.status(), `PUT ${path}`).toBe(status);
      }
    }

    // Chưa đăng nhập: hai trang về /login, BFF trả 401.
    for (const path of ['/admin/ai', '/admin/ai-feedback']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/u);
    }
    await expectAll(401);

    // Người học đăng nhập ở /login không được cấp phiên quản trị.
    await login(page, email, learnerPassword);
    await expect(page).toHaveURL(/\/forbidden/u);
    for (const path of ['/admin/ai', '/admin/ai-feedback']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/u);
    }
    // Lỗi console duy nhất được phép: 403 của chính lần đăng nhập bị từ chối.
    expect(pageErrors).toEqual([
      'console: Failed to load resource: the server responded with a status of 403 (Forbidden)',
    ]);
    pageErrors.length = 0;

    // Phiên quản trị còn sống nhưng tài khoản đã về vai trò người học.
    const setRole = (role: 'admin' | 'user') =>
      queryDisposableDb(
        `UPDATE "User" SET role = '${role}'::"Role" WHERE id = ${userId};`,
      );
    setRole('admin');
    try {
      await login(page, email, learnerPassword);
      await expect(page).toHaveURL(/\/admin\//u);
    } finally {
      setRole('user');
    }
    for (const path of ['/admin/ai', '/admin/ai-feedback']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/forbidden/u);
      await expect(
        page.getByRole('heading', { name: 'Không có quyền truy cập' }),
      ).toBeVisible();
      await expect(page.getByRole('switch')).toHaveCount(0);
    }
    // page.request không tự gửi cookie Secure trên http (xem admin-users U3).
    const session = (await page.context().cookies()).find((cookie) =>
      /admin_session$/u.test(cookie.name),
    );
    expect(session).toBeTruthy();
    await expectAll(403, `${session!.name}=${session!.value}`);
    expect(queryDisposableDb('SELECT count(*) FROM "AiRuntimeState"')).toBe(
      '0',
    );
    expect(
      queryDisposableDb(
        `SELECT count(*) FROM "AiChatAccess" WHERE "userId" = ${userId}`,
      ),
    ).toBe('0');
  });

  test('A5: ba luồng chỉ bằng bàn phím (Tab, Shift+Tab, Enter, Space, Esc) @keyboard', async ({
    page,
  }, testInfo) => {
    const log = (flow: string, order: string[]) =>
      console.log(
        `[keyboard ${testInfo.project.name}] ${flow}: ${order.join(' > ')}`,
      );
    await login(page);

    // Kill switch.
    await page.goto('/admin/ai');
    const toggle = page.getByRole('switch', { name: 'Bật trợ lý AI' });
    log('aiops trang -> công tắc', await tabTo(page, toggle));
    await page.keyboard.press('Space');
    const off = page.getByRole('dialog', { name: 'Tắt trợ lý AI?' });
    await expect(off.getByLabel('Lý do tắt')).toBeFocused();
    await page.keyboard.type('Thử bàn phím');
    const inDialog: string[] = [];
    for (let presses = 0; presses < 4; presses += 1) {
      await page.keyboard.press('Tab');
      inDialog.push(
        await page.evaluate(() => {
          const node = document.activeElement;
          if (!node || node === document.body) return 'BODY';
          const inside = node.closest('dialog') ? 'trong hộp' : 'NGOÀI HỘP';
          return `${node.textContent?.trim() || node.tagName} (${inside})`;
        }),
      );
    }
    log('aiops hộp tắt, 4 lần Tab từ ô lý do', inDialog);
    expect(inDialog.slice(0, 2)).toEqual([
      'Huỷ (trong hộp)',
      'Tắt trợ lý AI (trong hộp)',
    ]);
    // Trang phía sau hộp modal không bao giờ nhận focus.
    expect(
      inDialog.filter((step) => !/\(trong hộp\)$|^BODY$/u.test(step)),
    ).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(off).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(toggle).toBeChecked();
    await page.keyboard.press('Space');
    await tabTo(page, off.getByRole('button', { name: 'Tắt trợ lý AI' }));
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã tắt trợ lý AI.' }),
    ).toBeVisible();
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(
      page.getByRole('status').filter({ hasText: 'Đã bật trợ lý AI.' }),
    ).toBeVisible();
    await expect(toggle).toBeChecked();

    // Phản hồi.
    seedFeedback();
    await page.goto('/admin/ai-feedback');
    await expect(reportRows(page)).toHaveCount(PAGE_SIZE);
    const filters = page.getByRole('group', { name: 'Lọc theo loại phản hồi' });
    log(
      'feedback trang -> lọc "Hữu ích"',
      await tabTo(page, filters.getByRole('button', { name: 'Hữu ích' })),
    );
    await page.keyboard.press('Enter');
    await expect(reportRows(page)).toHaveText([`${tag}-r-1`]);
    await tabTo(page, filters.getByRole('button', { name: 'Báo cáo' }));
    await page.keyboard.press('Space');
    await expect(reportRows(page)).toHaveCount(PAGE_SIZE);
    log(
      'feedback lọc -> "Xem thêm"',
      await tabTo(
        page,
        visible(page.getByRole('button', { name: 'Xem thêm' })),
      ),
    );
    await page.keyboard.press('Enter');
    await expect(visible(page.getByText(LONG_TAIL))).toHaveCount(1);
    await tabTo(page, page.getByRole('button', { name: 'Tải thêm' }));
    await page.keyboard.press('Enter');
    await expect(reportRows(page)).toHaveCount(REPORT_ROWS);

    // Quyền trợ lý AI.
    await page.goto(`/admin/users?q=${encodeURIComponent(email)}`);
    const opener = page.getByRole('button', {
      name: `Quyền trợ lý AI của ${name}`,
    });
    await tabTo(page, opener);
    await page.keyboard.press('Enter');
    const access = page.getByRole('dialog', { name: 'Quyền trợ lý AI' });
    await expect(access.getByText('Chưa được cấp quyền.')).toBeVisible();
    log(
      'access hộp -> ô xác nhận',
      await tabTo(page, access.getByLabel(CONFIRM_LABEL)),
    );
    await page.keyboard.press('Space');
    log(
      'access ô xác nhận -> "Cấp quyền"',
      await tabTo(page, access.getByRole('button', { name: 'Cấp quyền' })),
    );
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('status').filter({
        hasText: `Đã cấp quyền trợ lý AI cho ${name} (Tài khoản thử nội bộ).`,
      }),
    ).toBeVisible();
    await expect(opener).toBeFocused();
    await page.keyboard.press('Enter');
    log(
      'access hộp (đang có quyền) -> "Thu hồi quyền"',
      await tabTo(page, access.getByRole('button', { name: 'Thu hồi quyền' })),
    );
    await page.keyboard.press('Enter');
    await expect(access.getByRole('button', { name: 'Huỷ' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      access.getByRole('button', { name: 'Xác nhận thu hồi' }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('status').filter({
        hasText: `Đã thu hồi quyền trợ lý AI của ${name}.`,
      }),
    ).toBeVisible();
    await expect(opener).toBeFocused();
  });
});
