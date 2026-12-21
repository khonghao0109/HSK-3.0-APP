import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  request as playwrightRequest,
  test,
  type Page,
} from '@playwright/test';

import {
  backendLogin,
  BACKEND,
  call,
  PASSWORD,
  readCspViolations,
  readyLessonId,
  registerReadyLearner,
  sharedExamMedia,
  watchCsp,
} from './support/learner-fixtures';
import { queryDisposableDb } from './support/disposable-db';

// Q531/Q533: speaking_repeat between two graded exercises, published through
// the CMS API in the HSK 7–9 seed lesson and archived afterwards. Chromium's
// fake microphone records a real take.
test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

const ADMIN = {
  email: 'admin.frontend@example.test',
  password: 'FrontendTest-Admin-123',
};

type Exercise = {
  id: number;
  latestAttempt: { isCorrect: boolean | null; score: number | null } | null;
};
type Activity = {
  progress: { status: string; score: number | null };
  topics: Array<{ exercises: Exercise[] }>;
  standaloneExercises: Exercise[];
};
type Published = { first: number; speaking: number; last: number };

let lessonId = 0;
let foreignIds = '';
let published: Published;

async function adminApi() {
  const api = await playwrightRequest.newContext();
  return { api, token: await backendLogin(api, ADMIN.email, ADMIN.password) };
}

async function publishThree(): Promise<Published> {
  const { api, token } = await adminApi();
  try {
    const { audioId: mediaId } = await sharedExamMedia(api, token);
    const order = 900_000 + (Date.now() % 90_000);
    const publish = async (offset: number, payload: object) => {
      const draft = await call<{
        exercise: { id: number };
        revision: { id: number };
      }>(api, 'POST', '/admin/cms/exercises', token, {
        lessonId,
        orderIndex: order + offset,
        ...payload,
      });
      const base = `/admin/cms/exercises/${draft.exercise.id}/revisions/${draft.revision.id}`;
      await call(api, 'POST', `${base}/reviews`, token, {
        decision: 'approved',
      });
      await call(api, 'POST', `${base}/publish`, token);
      return draft.exercise.id;
    };
    const fill = { type: 'fill_blank', content: {} };
    const answer = { acceptedTexts: ['好'] };
    return {
      first: await publish(0, { ...fill, prompt: 'Điền trước 你___', answer }),
      speaking: await publish(1, {
        type: 'speaking_repeat',
        prompt: 'Nghe và đọc theo câu mẫu.',
        content: { referenceText: '你好，很高兴认识你。' },
        answer: {},
        mediaId,
      }),
      last: await publish(2, { ...fill, prompt: 'Điền sau 你___', answer }),
    };
  } finally {
    await api.dispose();
  }
}

async function learner(email: string) {
  const api = await playwrightRequest.newContext();
  const token = await backendLogin(api, email, PASSWORD);
  const data = await call<Activity>(
    api,
    'GET',
    `/learning/lessons/${lessonId}/activity`,
    token,
  );
  const mistakes = await call<Array<{ id: number }>>(
    api,
    'GET',
    `/learning/mistakes?source=lesson&lessonId=${lessonId}`,
    token,
  );
  await api.dispose();
  return {
    progress: data.progress,
    exercises: [
      ...data.topics.flatMap((topic) => topic.exercises),
      ...data.standaloneExercises,
    ],
    mistakes: mistakes.map((item) => item.id),
  };
}

async function fillBlank(page: Page, prompt: RegExp, text: string) {
  await expect(
    page.getByRole('heading', { level: 2, name: prompt }),
  ).toBeVisible();
  await page.getByLabel('Câu trả lời của bạn').fill(text);
  await page.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(page.locator('.m02-feedback')).toBeVisible();
  await page.getByRole('button', { name: 'Tiếp tục' }).click();
}

async function openSpeaking(page: Page, baseURL: string | undefined) {
  const email = await registerReadyLearner(page, baseURL);
  await watchCsp(page);
  await page.goto(`/learn/lessons/${lessonId}/practice`);
  await fillBlank(page, /Điền trước/u, '好');
  await expect(
    page.getByRole('heading', { name: 'Nghe và đọc theo câu mẫu.' }),
  ).toBeVisible();
  return email;
}

/** Last graded answer is wrong: the average is 50 only without the speaking one. */
async function finishAndCheck(page: Page, email: string) {
  await fillBlank(page, /Điền sau/u, '坏');
  await page.waitForURL(`**/learn/lessons/${lessonId}/complete`);
  await expect(page.locator('.done-medal__score')).toHaveText('50%');
  const state = await learner(email);
  expect(state.progress).toMatchObject({ status: 'done', score: 50 });
  expect(
    state.exercises.find((item) => item.id === published.speaking)
      ?.latestAttempt,
  ).toMatchObject({ isCorrect: null, score: null });
  expect(state.mistakes).toEqual([published.last]);
}

test.describe('Nói lặp lại trong Luyện tập (Q531, Q533)', () => {
  test.beforeAll(async () => {
    lessonId = (await readyLessonId('HSK7_9')) ?? 0;
    if (!lessonId) throw new Error('seed has no ready HSK7_9 lesson');
    published = await publishThree();
    // learner-lesson seeds a quiz exercise on the same HSK 7–9 lesson: it
    // would come first and count in the score. Drafted for this file only.
    const own = Object.values(published).join(',');
    foreignIds = queryDisposableDb(`
      UPDATE "LessonExercise" SET status = 'draft'::"ContentStatus"
      WHERE "lessonId" = ${lessonId} AND status = 'published'::"ContentStatus"
        AND id NOT IN (${own})
      RETURNING id`)
      .split('\n')
      .filter((id) => /^\d+$/u.test(id.trim()))
      .join(',');
  });

  test.afterAll(async () => {
    if (foreignIds !== '') {
      queryDisposableDb(
        `UPDATE "LessonExercise" SET status = 'published'::"ContentStatus" WHERE id IN (${foreignIds})`,
      );
    }
    const { api, token } = await adminApi();
    for (const id of Object.values(published)) {
      const response = await api.post(
        `${BACKEND}/admin/cms/exercises/${id}/archive`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      expect(response.ok()).toBe(true);
    }
    await api.dispose();
  });

  test('records, replays, records again and finishes without a score for it', async ({
    page,
    baseURL,
  }) => {
    const email = await openSpeaking(page, baseURL);
    const bodies: unknown[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST') bodies.push(request.postDataJSON());
    });
    await expect(page.locator('.sp-ref')).toHaveText('你好，很高兴认识你。');
    await expect(
      page.getByRole('button', { name: 'Phát câu mẫu' }),
    ).toBeVisible();
    const next = page.getByRole('button', { name: 'Tiếp tục' });
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    const overflow = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
    expect(await overflow()).toBeLessThanOrEqual(0);
    const axe = async () => {
      // Mid fade-in colours read as low contrast (learner-a11y.spec.ts).
      await page.waitForFunction(() =>
        document
          .getAnimations()
          .every((animation) => animation.playState !== 'running'),
      );
      const { violations } = await new AxeBuilder({ page }).analyze();
      return violations.map((violation) => violation.id);
    };
    expect(await axe()).toEqual([]);

    // Keyboard only: one button starts and stops, and keeps focus.
    const record = page.locator('.sp-take button').first();
    await record.focus();
    await page.keyboard.press('Enter');
    await expect(record).toHaveText('Dừng ghi');
    await expect(page.locator('.sp-status')).toContainText(
      'Đang ghi âm 0:01, tự dừng sau 10 giây.',
    );
    await page.keyboard.press('Enter');
    await expect(record).toHaveText('Ghi lại');
    await expect(record).toBeFocused();

    const mine = page.locator('.sp-take audio');
    await page.getByRole('button', { name: 'Nghe bạn đọc' }).click();
    await expect
      .poll(() => mine.evaluate((el: HTMLAudioElement) => el.currentTime))
      .toBeGreaterThan(0);
    const firstTake = await mine.getAttribute('src');
    await record.click();
    await expect(record).toHaveText('Dừng ghi');
    await record.click();
    await expect(record).toHaveText('Ghi lại');
    expect(await mine.getAttribute('src')).not.toBe(firstTake);
    expect(await axe()).toEqual([]);

    await next.click();
    const result = page.locator('.m02-feedback');
    await expect(result).toHaveClass(/m02-feedback--neutral/u);
    await expect(result).toContainText('Đã xong');
    await expect(next).toBeFocused();
    expect(await axe()).toEqual([]);
    // The recording never leaves: the only POST is "done".
    expect(bodies).toEqual([
      { answer: { done: true }, durationSeconds: expect.any(Number) },
    ]);
    await next.click();
    await finishAndCheck(page, email);
    expect(await readCspViolations(page)).toEqual([]);
  });

  test('skips without recording and still completes the lesson', async ({
    page,
    baseURL,
  }) => {
    const email = await openSpeaking(page, baseURL);
    await page.getByRole('button', { name: 'Không nói được lúc này' }).click();
    await expect(page.locator('.m02-feedback')).toContainText('Đã xong');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await finishAndCheck(page, email);
  });
});
