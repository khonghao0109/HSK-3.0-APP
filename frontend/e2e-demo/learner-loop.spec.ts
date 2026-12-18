import { expect, test, type Page, type Response } from '@playwright/test';

import {
  assertStackUp,
  mailLink,
  newEmail,
  newPassword,
  onboardTopicHsk1,
  shot,
  signUp,
  untilThrottleClears,
  watchServerErrors,
} from './support';

// TN.4 (thay M2.E): người học đi hết vòng học trên bản deploy, chỉ qua giao diện.
// Mỗi lượt một học viên mới, nên chạy lại trên dữ liệu cũ vẫn đúng.

const MEDIA = /\/api\/learner\/media\/\d+\/content/;
const mediaOk = (page: Page) =>
  page.waitForResponse(
    (r) =>
      MEDIA.test(r.url()) &&
      [200, 206].includes(r.status()) &&
      (r.headers()['content-type'] ?? '').startsWith('audio/'), // tranh câu hỏi đi cùng route
  );

const visibleChip = (page: Page) =>
  page.getByRole('button', { name: /^Thêm / }).filter({ visible: true });
const freeOption = (page: Page) =>
  page.getByRole('radio', { disabled: false }).filter({ visible: true });

test.beforeAll(async ({ request }) => assertStackUp(request));

/** Bấm qua một đơn vị học (thẻ, câu hỏi, ghép cặp) tới màn kết quả. Đáp án nào cũng được chấp nhận. */
async function finishUnit(page: Page) {
  const done = page.getByRole('link', { name: 'Về bài', exact: true });
  const next = page
    .getByRole('button', {
      name: /^(Tiếp|Tiếp tục|Đã hiểu|Hoàn thành|Xác nhận)$/,
    })
    .filter({ visible: true });
  const option = freeOption(page);
  const chip = visibleChip(page);
  const cells = (column: string) =>
    page
      .getByRole('list', { name: column, exact: true })
      .getByRole('button', { disabled: false });
  for (let step = 0; step < 300; step++) {
    // Chờ màn ổn định: luôn có một trong các điều khiển dưới đây.
    await expect(
      done.or(next).or(option).or(chip).or(cells('Từ')).first(),
    ).toBeVisible();
    if (await done.isVisible()) return;
    if (await cells('Từ').count()) {
      // Ghép cặp: thử từng ô phải tới khi cặp được nhận (ô trái biến mất khỏi danh sách còn mở).
      const before = await cells('Từ').count();
      for (let j = 0; j < (await cells('Nghĩa').count()); j++) {
        await cells('Từ').first().click();
        await cells('Nghĩa').nth(j).click();
        const matched = await expect(cells('Từ'))
          .toHaveCount(before - 1, { timeout: 1_500 })
          .then(
            () => true,
            () => false,
          );
        if (matched) break;
      }
      continue;
    }
    if ((await next.count()) && (await next.first().isEnabled())) {
      await next.first().click();
      continue;
    }
    if (await chip.count()) await chip.first().click();
    else if (await option.count()) await option.first().click();
  }
  throw new Error('Đơn vị học không tới màn kết quả sau 300 bước');
}

test('người học: đăng ký → xác minh → học Bài 1 → ôn → từ điển → thi thử → đề mẫu → hồ sơ → đăng xuất', async ({
  page,
  request,
}, testInfo) => {
  page.setDefaultTimeout(20_000);
  const serverErrors = watchServerErrors(page);
  const email = newEmail('learner');

  await test.step('đăng ký và xác minh email qua Mailpit', async () => {
    await signUp(page, email, newPassword());
    const link = await mailLink(
      request,
      email,
      'Xác thực địa chỉ email',
      /\S+\/verify-email#token=\S+/,
    );
    await page.goto(link);
    const confirmed = page.waitForResponse((r) =>
      r.url().endsWith('/api/learner/email-verification/confirm'),
    );
    await page.getByRole('button', { name: 'Xác thực email' }).click();
    expect((await confirmed).status()).toBe(204);
    await expect(
      page.getByRole('heading', { name: 'Email đã được xác thực' }),
    ).toBeVisible();
    await shot(page, testInfo, '01-xac-minh');
  });

  await test.step('onboarding khoá chủ đề HSK1: Mục tiêu → Kế hoạch', async () => {
    await onboardTopicHsk1(page, (name) => shot(page, testInfo, name));
  });

  let lessonUrl = '';
  await test.step('lộ trình: mở Bài 1, học hết các đơn vị', async () => {
    await page.goto('/learn/path');
    const first = page
      .getByRole('link', { name: /^Bài 1\b/ })
      .filter({ visible: true });
    await shot(page, testInfo, '04-lo-trinh');
    await first.first().click();
    await expect(page).toHaveURL(/\/learn\/lessons\/\d+$/);
    lessonUrl = new URL(page.url()).pathname;
    const units = page.getByRole('link', {
      name: /^(Từ vựng|Ngữ pháp|Bài khoá)/,
    });
    const count = await units.filter({ visible: true }).count();
    expect(count, 'Bài 1 có đơn vị học').toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await page.goto(lessonUrl);
      await units.filter({ visible: true }).nth(i).click();
      await finishUnit(page);
      const save = page.getByRole('button', { name: 'Lưu để ôn' });
      if (await save.isVisible()) {
        await save.click();
        await expect(
          page.getByRole('button', { name: 'Đã lưu để ôn' }),
        ).toBeVisible();
      }
      await expect(
        page.getByRole('link', { name: 'Về bài', exact: true }),
      ).not.toHaveAttribute('aria-disabled', 'true');
    }
    await shot(page, testInfo, '05-hoc-xong-don-vi');
  });

  await test.step('phần luyện tập tới màn hoàn thành bài', async () => {
    await page.goto(`${lessonUrl}/practice`);
    for (let i = 0; i < 60 && !/\/complete$/.test(page.url()); i++) {
      const answer = page.getByRole('textbox', { name: 'Câu trả lời của bạn' });
      const chip = visibleChip(page);
      const option = freeOption(page);
      const next = page.getByRole('button', { name: 'Tiếp tục' });
      const retry = page.getByRole('button', { name: 'Thử lại' });
      await expect(
        answer.or(chip).or(option).or(next).or(retry).first(),
      ).toBeVisible();
      if (await retry.isVisible()) {
        // 429 khi lưu kết quả bài: chờ cửa sổ giới hạn mở lại rồi bấm "Thử lại".
        await untilThrottleClears(async () => {
          if (await retry.isVisible()) await retry.click();
          await expect(page).toHaveURL(/\/complete$/, { timeout: 3_000 });
        });
        break;
      }
      if (await next.isVisible()) await next.click();
      else if (await answer.isVisible()) {
        await answer.fill('高兴');
        await page.getByRole('button', { name: 'Xác nhận' }).click();
        await expect(next).toBeVisible(); // ô nhập vẫn hiện (khoá) sau khi chấm
      } else if (await chip.count()) {
        while (await chip.count()) await chip.first().click();
        await page.getByRole('button', { name: 'Xác nhận' }).click();
        await expect(next).toBeVisible();
      } else await option.first().click();
    }
    await expect(page).toHaveURL(/\/learn\/lessons\/\d+\/complete$/);
    await shot(page, testInfo, '06-hoan-thanh-bai');
  });

  await test.step('Ôn từ mới: lật và chấm một thẻ', async () => {
    await page.getByRole('link', { name: 'Ôn từ mới' }).click();
    await expect(page).toHaveURL(/\/learn\/review$/);
    await page
      .getByRole('link', { name: /Bắt đầu ôn/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/learn\/review\/session/);
    await page.getByRole('button', { name: 'Lật thẻ để xem nghĩa' }).click();
    const graded = page.waitForResponse(
      (r) =>
        r.url().includes('/api/learner/review/') &&
        r.request().method() !== 'GET',
    );
    await page
      .getByRole('group', { name: 'Bạn nhớ từ này thế nào?' })
      .getByRole('button', { name: /^Tốt, gặp lại sau / })
      .click();
    expect((await graded).ok()).toBe(true);
    await shot(page, testInfo, '07-on-tap');
  });

  await test.step('từ điển: tra 谢谢, phát audio', async () => {
    await page.goto('/learn/dictionary?q=谢谢');
    await page
      .getByRole('link', { name: /谢谢/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/learn\/dictionary\/\d+$/);
    const audio = mediaOk(page);
    await page
      .getByRole('button', { name: /^Nghe phát âm/ })
      .first()
      .click();
    expect((await audio).headers()['content-type']).toBe('audio/mpeg');
    await shot(page, testInfo, '08-tu-dien');
  });

  await test.step('thi thử mock-01 đủ 40 câu, phần Nghe phát audio từng câu', async () => {
    await page.goto('/learn/exam?levelCode=HSK1');
    await page
      .getByRole('list', { name: 'Danh sách đề thi' })
      .getByRole('link', { name: /^Đề thi thử HSK1 – số 1, .*40 câu/ })
      .click();
    await page.getByRole('button', { name: 'Bắt đầu thi' }).click();
    await expect(page.getByRole('timer')).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Điều hướng câu hỏi' });
    let played = 0;
    const audioOk: number[] = [];
    const onAudio = (r: Response) => {
      if (
        MEDIA.test(r.url()) &&
        (r.headers()['content-type'] ?? '').startsWith('audio/')
      )
        audioOk.push(r.status());
    };
    page.on('response', onAudio);
    for (let q = 1; q <= 40; q++) {
      const play = page.getByRole('button', { name: 'Phát', exact: true });
      if (await play.isVisible()) {
        // Câu Nghe: audio nạp từ media (blob đã tải trước cũng tính), phần tử audio có nguồn.
        await play.click();
        await expect(
          page.getByRole('button', { name: /^(Đang phát|Đã nghe)$/ }),
        ).toBeVisible();
        await expect
          .poll(() =>
            page
              .locator('audio')
              .first()
              .evaluate((a: HTMLAudioElement) => a.readyState),
          )
          .toBeGreaterThan(0);
        played++;
      }
      await page.getByRole('radio').first().click();
      await expect(
        page.getByRole('status').filter({ hasText: 'Đã lưu' }),
      ).toBeVisible();
      if (q < 40) await nav.getByRole('button', { name: 'Câu sau' }).click();
    }
    expect(played, 'mock-01 có 20 câu Nghe').toBe(20);
    page.off('response', onAudio);
    expect(
      audioOk.length,
      'audio phần Nghe tải qua route media',
    ).toBeGreaterThan(0);
    expect(
      audioOk.every((s) => s === 200 || s === 206),
      `mã trả về audio: ${audioOk.join(',')}`,
    ).toBe(true);
    // Desktop: nút ở danh sách câu và cuối trang; mobile: trong thanh điều hướng.
    await page
      .getByRole('button', { name: 'Nộp bài' })
      .filter({ visible: true })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Nộp bài' }).click();
    await page
      .getByRole('alert')
      .getByRole('link', { name: 'Xem kết quả' })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Kết quả bài thi' }),
    ).toBeVisible();
    await shot(page, testInfo, '09-ket-qua-thi');
    await page.getByRole('link', { name: 'Xem lại bài' }).first().click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Xem lại bài thi' }),
    ).toBeVisible();
    await shot(page, testInfo, '10-xem-lai');
  });

  await test.step('đề mẫu HSK 3.0 cấp 1: phần Nghe có mp3 cả section (Q387)', async () => {
    await page.goto('/learn/exam?levelCode=HSK1');
    await page
      .getByRole('list', { name: 'Danh sách đề thi' })
      .getByRole('link', { name: /^HSK 3\.0 · Đề mẫu 01,/ })
      .click();
    const mp3 = mediaOk(page);
    await page.getByRole('button', { name: 'Bắt đầu thi' }).click();
    const bar = page.getByRole('region', { name: 'Âm thanh Nghe' });
    await expect(bar).toBeVisible();
    expect((await mp3).headers()['content-type']).toBe('audio/mpeg');
    await expect
      .poll(() =>
        bar.locator('audio').evaluate((a: HTMLAudioElement) => a.duration),
      )
      .toBeGreaterThan(60);
    await shot(page, testInfo, '11-de-mau-nghe');
  });

  await test.step('hồ sơ: mục Yêu cầu hỗ trợ, rồi đăng xuất', async () => {
    await page.goto('/learn/profile');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Yêu cầu hỗ trợ của bạn' }),
    ).toBeVisible();
    await shot(page, testInfo, '12-ho-so');
    const out = page.waitForResponse((r) =>
      r.url().endsWith('/api/learner/session/logout'),
    );
    await page
      .getByRole('button', { name: 'Đăng xuất', exact: true })
      .first()
      .click();
    expect((await out).ok()).toBe(true);
    await page.goto('/learn');
    await expect(page).toHaveURL(/\/sign-in/);
  });

  expect(serverErrors).toEqual([]);
});

test('quên mật khẩu: email → đặt mật khẩu mới → đăng nhập lại', async ({
  page,
  request,
}, testInfo) => {
  const email = newEmail('reset');
  await signUp(page, email, newPassword());
  await page.goto('/learn/profile');
  await page
    .getByRole('button', { name: 'Đăng xuất', exact: true })
    .first()
    .click();
  await page.waitForURL((url) => url.pathname === '/');

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Gửi liên kết' }).click();
  await expect(
    page.getByRole('heading', { name: 'Kiểm tra email của bạn' }),
  ).toBeVisible();
  const link = await mailLink(
    request,
    email,
    'Đặt lại mật khẩu',
    /\S+\/reset-password#token=\S+/,
  );
  await page.goto(link);
  const password = newPassword();
  await page.getByLabel('Mật khẩu mới', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click();
  await expect(
    page.getByRole('heading', { name: 'Đã đặt lại mật khẩu' }),
  ).toBeVisible();
  await shot(page, testInfo, 'dat-lai-mat-khau');
  await page.getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  const login = page.waitForResponse((r) =>
    r.url().endsWith('/api/learner/session/login'),
  );
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  expect((await login).status()).toBe(200);
  await expect(page).toHaveURL(/\/(learn|onboarding)/);
  await shot(page, testInfo, 'dang-nhap-lai');
});
