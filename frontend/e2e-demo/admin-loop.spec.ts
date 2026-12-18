import { expect, test } from '@playwright/test';

import {
  adminLogin,
  approveAndPublish,
  assertStackUp,
  newEmail,
  newPassword,
  onboardTopicHsk1,
  publishState,
  untilThrottleClears,
  shot,
  signUp,
} from './support';

// TN.4: kịch bản demo của admin. Bài 25 khoá chủ đề HSK1 được nạp ở trạng thái chờ duyệt.
// Dọn: không hoàn tác. CMS chỉ có "Lưu trữ" (không hoàn tác được, bài không xuất bản lại được),
// nên test chịu được trạng thái đã xuất bản: lượt sau bỏ qua bước xuất bản và vẫn kiểm phía học viên.
const LESSON_25 = 'Ôn tập và từ bổ sung';

test.beforeAll(async ({ request }) => assertStackUp(request));

test('admin: đăng nhập, Tổng quan, xuất bản bài 25, học viên thấy bài', async ({
  page,
  browser,
}, testInfo) => {
  await adminLogin(page);
  await page.goto('/admin');
  await expect(page).toHaveTitle(/Tổng quan/);
  await expect(page.getByRole('main')).toBeVisible();
  await shot(page, testInfo, 'tong-quan');

  await page.goto('/admin/content?search=hsk1-pilot-l25-on-tap-bo-sung');
  await page
    .getByRole('link', { name: LESSON_25 })
    .filter({ visible: true })
    .first()
    .click();
  await page.waitForURL(/\/admin\/content\/lessons\/\d+/);
  const lessonId = page.url().match(/lessons\/(\d+)/)?.[1];
  await expect(publishState(page)).toBeVisible();
  if (!((await publishState(page).textContent()) ?? '').includes('Đã xuất bản'))
    await approveAndPublish(page);
  else
    testInfo.annotations.push({
      type: 'bai-25',
      description: 'đã xuất bản từ lượt trước',
    });
  await expect(publishState(page)).toContainText('Đã xuất bản');
  await shot(page, testInfo, 'bai-25-xuat-ban');

  // Phía học viên: một học viên mới mở được bài 25.
  const learner = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
  });
  const learnerPage = await learner.newPage();
  await signUp(learnerPage, newEmail('admin-check'), newPassword());
  await onboardTopicHsk1(learnerPage);
  await learnerPage.goto(`/learn/lessons/${lessonId}`);
  await expect(learnerPage.getByRole('heading', { level: 1 })).toContainText(
    LESSON_25,
  );
  await shot(learnerPage, testInfo, 'bai-25-phia-hoc-vien');
  await learner.close();
});

// speaking_repeat tạo trọn bằng UI trong bài nháp riêng của test, dọn bằng "Lưu trữ" bài đó (Q531: bỏ qua không chấm).
test('admin: bài nói speaking_repeat trong bài riêng, học viên bấm "Không nói được lúc này"', async ({
  page,
  browser,
}, testInfo) => {
  const tag = `tn4-${Date.now()}`;
  // Giảm dần theo thời gian: bài mới đứng trước bài sót lại (chưa lưu trữ) của lượt hỏng nên vẫn là bài đầu của cấp.
  const order = String(1_000_000 - (Math.floor(Date.now() / 1000) % 900_000));
  await adminLogin(page);

  // Mỗi bước tạo/mở trang bọc trong untilThrottleClears: admin làm nhanh sẽ chạm giới hạn 20 yêu cầu/phút.
  const create = async (
    form: string,
    fill: () => Promise<void>,
    button: string,
    done: RegExp,
  ) =>
    untilThrottleClears(async () => {
      if (done.test(new URL(page.url()).pathname)) return;
      await page.goto(form);
      await fill();
      await page.getByRole('button', { name: button }).click();
      await page.waitForURL(done, { timeout: 10_000 });
    });

  await create(
    '/admin/content/lessons/new',
    async () => {
      await page.getByLabel(/Tiêu đề/).fill(`TN.4 bài nói ${tag}`);
      // Bài chỉ mở khi là bài đầu của cấp (Q18): dùng cấp cuối danh sách, bản demo không có bài nào ở đó.
      const level = page.getByLabel(/Cấp độ/);
      const lastLevel =
        (await level.locator('option').allTextContents()).at(-1) ?? '';
      await level.selectOption({ label: lastLevel });
      await page.getByLabel(/Mô tả/).fill('Bài do TN.4 tạo, sẽ lưu trữ.');
      await page.getByLabel(/Thứ tự/).fill(order);
      await page.getByLabel(/Slug/).fill(tag);
    },
    'Tạo bài học',
    /\/admin\/content\/lessons\/\d+$/,
  );
  const lessonUrl = new URL(page.url()).pathname;
  const lessonId = lessonUrl.split('/').pop();

  try {
    // Bài chỉ xuất bản được khi có một chủ đề đã xuất bản.
    await create(
      `/admin/content/topics/new?lessonId=${lessonId}`,
      async () => {
        await page.getByLabel(/Tiêu đề/).fill(`Chủ đề ${tag}`);
        await page
          .getByLabel(/Nội dung JSON/)
          .fill('[{"type":"text","value":"你好"}]');
        await page.getByLabel(/Thứ tự/).fill('1');
      },
      'Tạo chủ đề',
      /\/admin\/content\/topics\/\d+$/,
    );
    await approveAndPublish(page);

    await create(
      `/admin/exercises/new?lessonId=${lessonId}`,
      async () => {
        await page.getByLabel(/Loại bài tập/).selectOption('speaking_repeat');
        await page.getByLabel(/Đề bài/).fill('Nghe rồi đọc theo câu mẫu.');
        await page.getByLabel(/Thứ tự/).fill('1');
        await page.getByLabel('Câu mẫu').fill('你好');
        await page.getByLabel(/^Audio/).selectOption({ index: 1 }); // audio có sẵn đầu tiên
      },
      'Tạo bài tập',
      /\/admin\/exercises\/\d+$/,
    );
    await approveAndPublish(page);
    await shot(page, testInfo, 'bai-noi-xuat-ban');

    await page.goto(lessonUrl);
    await approveAndPublish(page);

    const learner = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
    });
    const learnerPage = await learner.newPage();
    await signUp(learnerPage, newEmail('speaking'), newPassword());
    await onboardTopicHsk1(learnerPage);
    await learnerPage.goto(`/learn/lessons/${lessonId}/practice`);
    await expect(
      learnerPage.getByRole('heading', { name: 'Nghe rồi đọc theo câu mẫu.' }),
    ).toBeVisible();
    await learnerPage
      .getByRole('button', { name: 'Không nói được lúc này' })
      .click();
    await expect(
      learnerPage.getByText('Đã xong', { exact: true }),
    ).toBeVisible();
    await expect(
      learnerPage.getByRole('button', { name: 'Tiếp tục' }),
    ).toBeVisible();
    await shot(learnerPage, testInfo, 'bai-noi-bo-qua');
    await learner.close();
  } finally {
    const archived = page.getByText('Đã lưu trữ — không thể thay đổi.');
    await untilThrottleClears(async () => {
      await page.goto(lessonUrl);
      await expect(publishState(page).or(archived).first()).toBeVisible({
        timeout: 5_000,
      });
      if (await archived.isVisible()) return;
      await page.getByRole('button', { name: 'Lưu trữ', exact: true }).click();
      await page.getByRole('button', { name: 'Xác nhận lưu trữ' }).click();
      await expect(archived).toBeVisible({ timeout: 5_000 });
    });
  }
});
