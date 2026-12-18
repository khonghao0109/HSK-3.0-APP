import { randomBytes } from 'node:crypto';

import {
  expect,
  type APIRequestContext,
  type Page,
  type TestInfo,
} from '@playwright/test';

// TN.4: chỉ dùng URL của bản deploy. Không dựng server, không đụng DB.
export const BASE_URL = process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:3400';
export const MAIL_URL = process.env.DEMO_MAIL_URL ?? 'http://127.0.0.1:8125';

export function adminCredentials() {
  const email = process.env.DEMO_ADMIN_EMAIL;
  const password = process.env.DEMO_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error(
      'Đặt DEMO_ADMIN_EMAIL và DEMO_ADMIN_PASSWORD trong môi trường.',
    );
  return { email, password };
}

export const newEmail = (tag: string) =>
  `tn4-${tag}-${Date.now()}-${randomBytes(2).toString('hex')}@example.test`;
export const newPassword = () => `Tn4-${randomBytes(12).toString('hex')}`;

/** API sau BFF phải trả lời; dừng sớm với thông báo dễ hiểu thay vì treo ở bước đầu. */
export async function assertStackUp(request: APIRequestContext) {
  const response = await request
    .post(`${BASE_URL}/api/learner/session/login`, {
      headers: { origin: new URL(BASE_URL).origin },
      data: { email: 'nobody@example.test', password: 'x'.repeat(12) },
      timeout: 15_000,
    })
    .catch((error: Error) => error);
  const status =
    response instanceof Error ? response.message : response.status();
  expect(
    [401, 429].includes(status as number),
    `Bản deploy ở ${BASE_URL} không sẵn sàng: đăng nhập thử phải trả 401 hoặc 429 (API sống), nhận ${status}.`,
  ).toBe(true); // 429: giới hạn đăng nhập theo IP, vẫn là API trả lời
}

/** Ảnh đính kèm báo cáo cho mỗi chặng. */
export async function shot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: false }),
    contentType: 'image/png',
  });
}

/** Ghi lại mọi phản hồi 5xx để cuối test khẳng định rỗng (429 do giới hạn tần suất thì bước tự thử lại). */
export function watchServerErrors(page: Page) {
  const errors: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 500)
      errors.push(`${response.status()} ${new URL(response.url()).pathname}`);
  });
  return errors;
}

/** Lấy link (đường dẫn + hash) trong email mới nhất gửi tới `to` có tiêu đề chứa `subject`. */
export async function mailLink(
  request: APIRequestContext,
  to: string,
  subject: string,
  pattern: RegExp,
) {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await request.get(
          `${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
        );
        if (!response.ok()) return undefined;
        const body = (await response.json()) as {
          messages: { ID: string; Subject: string }[];
        };
        id = body.messages.find((m) => m.Subject.includes(subject))?.ID;
        return id;
      },
      {
        message: `Chờ email "${subject}" tới ${to} trong Mailpit ${MAIL_URL}`,
        timeout: 90_000,
      },
    )
    .toBeTruthy();
  const message = (await (
    await request.get(`${MAIL_URL}/api/v1/message/${id}`)
  ).json()) as {
    Text: string;
  };
  const link = message.Text.match(pattern)?.[0];
  expect(link, `Email "${subject}" không có link khớp ${pattern}`).toBeTruthy();
  // Link mang origin công khai; giữ đường dẫn và hash để mở trên DEMO_BASE_URL.
  const url = new URL(link ?? '');
  return url.pathname + url.hash;
}

export async function signUp(page: Page, email: string, password: string) {
  await page.goto('/sign-up');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý/ }).check();
  const registered = page.waitForResponse((r) =>
    r.url().endsWith('/api/learner/session/register'),
  );
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  expect((await registered).status(), 'Đăng ký học viên').toBe(201);
  await expect(page).toHaveURL(/\/onboarding\/course/);
}

export async function adminLogin(page: Page) {
  const { email, password } = adminCredentials();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await page.waitForURL(/\/admin/);
}

/**
 * API giới hạn 20 yêu cầu/phút cho mỗi người dùng; bấm nhanh như test sẽ nhận 429 và màn hiện lỗi.
 * Làm lại `step` (phải làm lại được) mỗi 10 giây tới khi qua, tối đa 90 giây.
 */
export async function untilThrottleClears(step: () => Promise<void>) {
  await expect(step).toPass({ intervals: [10_000], timeout: 90_000 });
}

/** Duyệt rồi xuất bản bản sửa mới nhất ở trang nội dung admin đang mở; chạy lại được ở bất kỳ bước nào. */
export async function approveAndPublish(page: Page) {
  const url = page.url();
  await untilThrottleClears(async () => {
    if (page.url() !== url || !(await publishState(page).isVisible()))
      await page.goto(url);
    if (
      ((await publishState(page).textContent()) ?? '').includes('Đã xuất bản')
    )
      return;
    const approve = page.getByRole('radio', { name: 'Duyệt' });
    if (await approve.isVisible()) {
      await approve.check();
      await page.getByRole('button', { name: 'Gửi đánh giá' }).click();
    }
    const publish = page.getByRole('button', { name: 'Xuất bản', exact: true });
    await expect(publish).toBeEnabled({ timeout: 5_000 });
    await publish.click();
    await expect(publishState(page)).toContainText('Đã xuất bản', {
      timeout: 5_000,
    });
  });
}

/** Thẻ "Trạng thái hiện tại" của chính nội dung đang mở (bảng chủ đề bên dưới cũng có nhãn "Đã xuất bản"). */
export const publishState = (page: Page) =>
  page.getByRole('region', { name: 'Trạng thái hiện tại' });

/** Onboarding khoá chủ đề HSK 3.0 cấp 1: Khoá → Mục tiêu → Kế hoạch, bỏ qua xếp lớp. Kết thúc ở /learn. */
export async function onboardTopicHsk1(
  page: Page,
  snap: (name: string) => Promise<void> = async () => {},
) {
  await page.goto('/onboarding/course');
  const course = page
    .getByRole('radiogroup', { name: 'Khoá học' })
    .getByRole('radio', { name: /Chủ đề HSK 3\.0/ });
  await course.click();
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/onboarding\/goal/);
  await page.getByRole('radio', { name: 'Thi HSK' }).click();
  await page
    .getByRole('radiogroup', { name: 'Cấp độ HSK mục tiêu' })
    .getByRole('radio', { name: '1', exact: true })
    .click();
  await snap('02-muc-tieu');
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  await expect(page).toHaveURL(/\/onboarding\/plan/);
  await snap('03-ke-hoach');
  const completed = page.waitForResponse((r) =>
    r.url().endsWith('/api/learner/onboarding/complete'),
  );
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
  expect((await completed).status()).toBe(200);
  await page.waitForURL(/\/(learn|onboarding\/placement)$/);
  if (page.url().endsWith('/onboarding/placement'))
    await page.getByRole('link', { name: 'Làm sau' }).click();
  await expect(page).toHaveURL(/\/learn$/);
}
