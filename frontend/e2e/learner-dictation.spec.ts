import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Page,
  type TestInfo,
} from '@playwright/test';

import {
  BACKEND,
  backendLogin,
  call,
  PASSWORD,
  readCspViolations,
  readyLessonId,
  registerReadyLearner,
  sharedExamMedia,
  watchCsp,
} from './support/learner-fixtures';

// M3.7 Pha 4: nghe chép in the practice player of the HSK 7–9 seed lesson,
// the same way learner-matching.spec.ts does it: each test publishes its own
// dictation exercise (audio = the shared listening WAV) and archives it
// afterwards; the learner's other exercises are answered through the API
// first, so the player opens on the dictation one.

const ADMIN = {
  email: 'admin.frontend@example.test',
  password: 'FrontendTest-Admin-123',
};
const SENTENCE = '你好。';
const PINYIN = 'nǐ hǎo';

type ActivityExercise = {
  id: number;
  type: string;
  content: Record<string, unknown>;
  latestAttempt: { isCorrect: boolean; score: number } | null;
};
type Activity = {
  topics: Array<{ exercises: ActivityExercise[] }>;
  standaloneExercises: ActivityExercise[];
};

const toArchive = new Set<number>();
let lessonId = 0;

function promptFor(testInfo: TestInfo, label: string): string {
  return `Nghe chép e2e ${label} ${testInfo.project.name}`;
}

async function adminApi() {
  const api = await playwrightRequest.newContext();
  return { api, token: await backendLogin(api, ADMIN.email, ADMIN.password) };
}

/** Publishes one dictation exercise through the CMS API (validator runs). */
async function publishDictation(
  prompt: string,
  inputMode: 'hanzi' | 'pinyin',
): Promise<number> {
  const { api, token } = await adminApi();
  try {
    // One clip per disposable DB: the media guard allows 5 uploads per admin
    // per minute, and 2 tests x 4 projects ingesting each would pass it.
    const { audioId: mediaId } = await sharedExamMedia(api, token);
    const draft = await call<{
      exercise: { id: number };
      revision: { id: number };
    }>(api, 'POST', '/admin/cms/exercises', token, {
      lessonId,
      type: 'dictation',
      prompt,
      content: { inputMode },
      answer: { acceptedTexts: [SENTENCE], pinyin: PINYIN },
      explanation: 'Câu nghe: 你好。',
      mediaId,
      orderIndex: 900_000 + (Date.now() % 90_000),
    });
    const base = `/admin/cms/exercises/${draft.exercise.id}/revisions/${draft.revision.id}`;
    await call(api, 'POST', `${base}/reviews`, token, { decision: 'approved' });
    await call(api, 'POST', `${base}/publish`, token);
    toArchive.add(draft.exercise.id);
    return draft.exercise.id;
  } finally {
    await api.dispose();
  }
}

/** Any well-formed answer, only to move the player past an exercise. */
function anyAnswer(exercise: ActivityExercise): unknown {
  const ids = (key: string) =>
    ((exercise.content[key] as Array<{ id: string }> | undefined) ?? []).map(
      (item) => item.id,
    );
  switch (exercise.type) {
    case 'mcq':
    case 'listening_choice':
      return { optionId: ids('options')[0] };
    case 'arrange_sentence':
      return { tokenIds: ids('tokens') };
    case 'matching':
      return { moves: ids('pairs').map((id) => ({ leftId: id, rightId: id })) };
    default:
      return { text: 'x' };
  }
}

async function learnerApi(email: string) {
  const api = await playwrightRequest.newContext();
  return { api, token: await backendLogin(api, email, PASSWORD) };
}

async function post(
  api: APIRequestContext,
  token: string,
  route: string,
  key: string,
  data: unknown,
) {
  const response = await api.post(`${BACKEND}${route}`, {
    headers: { authorization: `Bearer ${token}`, 'idempotency-key': key },
    data,
  });
  expect(response.ok(), `POST ${route} → ${response.status()}`).toBe(true);
}

async function activity(api: APIRequestContext, token: string) {
  const data = await call<Activity>(
    api,
    'GET',
    `/learning/lessons/${lessonId}/activity`,
    token,
  );
  return [
    ...data.topics.flatMap((topic) => topic.exercises),
    ...data.standaloneExercises,
  ];
}

/** New learner whose only open exercise of the lesson is `exerciseId`. */
async function learnerAt(
  page: Page,
  baseURL: string | undefined,
  exerciseId: number,
): Promise<string> {
  const email = await registerReadyLearner(page, baseURL);
  const { api, token } = await learnerApi(email);
  try {
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    await post(
      api,
      token,
      `/learning/lessons/${lessonId}/start`,
      `start-${stamp}`,
      {},
    );
    for (const exercise of await activity(api, token)) {
      if (exercise.id === exerciseId || exercise.latestAttempt) continue;
      await post(
        api,
        token,
        `/learning/exercises/${exercise.id}/attempts`,
        `pre-${exercise.id}-${stamp}`,
        { answer: anyAnswer(exercise), durationSeconds: 1 },
      );
    }
  } finally {
    await api.dispose();
  }
  return email;
}

async function latestAttempt(email: string, exerciseId: number) {
  const { api, token } = await learnerApi(email);
  try {
    return (await activity(api, token)).find(
      (exercise) => exercise.id === exerciseId,
    )?.latestAttempt;
  } finally {
    await api.dispose();
  }
}

test.describe('Nghe chép trong Kiểm tra (M3.7)', () => {
  test.beforeAll(async () => {
    lessonId = (await readyLessonId('HSK7_9')) ?? 0;
    if (!lessonId) throw new Error('seed has no ready HSK7_9 lesson');
  });

  test.afterAll(async () => {
    const { api, token } = await adminApi();
    try {
      for (const id of toArchive) {
        const response = await api.post(
          `${BACKEND}/admin/cms/exercises/${id}/archive`,
          { headers: { authorization: `Bearer ${token}` } },
        );
        expect([200, 201, 409]).toContain(response.status());
      }
      toArchive.clear();
    } finally {
      await api.dispose();
    }
  });

  test('hanzi: the typed sentence is checked and saved as right', async ({
    page,
    baseURL,
  }, testInfo) => {
    const prompt = promptFor(testInfo, 'chữ Hán');
    const exerciseId = await publishDictation(prompt, 'hanzi');
    const email = await learnerAt(page, baseURL, exerciseId);
    await watchCsp(page);

    await page.goto(`/learn/lessons/${lessonId}/practice`);
    await expect(
      page.getByRole('heading', { level: 2, name: prompt }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Phát câu cần chép' }),
    ).toBeVisible();
    const field = page.getByLabel('Câu bạn nghe được');
    await expect(field).toHaveAttribute('placeholder', 'Nhập câu chữ Hán…');
    const check = page.getByRole('button', { name: 'Xác nhận' });
    await expect(check).toHaveAttribute('aria-disabled', 'true');

    await field.fill(`  ${SENTENCE} `);
    await check.click();
    await expect(page.locator('.m02-feedback__title')).toHaveText('Chính xác');
    await expect(page.getByRole('button', { name: 'Tiếp tục' })).toBeFocused();
    await expect
      .poll(() => latestAttempt(email, exerciseId))
      .toMatchObject({ isCorrect: true, score: 100 });
    expect(await readCspViolations(page)).toEqual([]);
  });

  test('pinyin: right syllables with a wrong tone are wrong, with the tone line and the answer', async ({
    page,
    baseURL,
  }, testInfo) => {
    const prompt = promptFor(testInfo, 'pinyin');
    const exerciseId = await publishDictation(prompt, 'pinyin');
    const email = await learnerAt(page, baseURL, exerciseId);
    await watchCsp(page);

    await page.goto(`/learn/lessons/${lessonId}/practice`);
    const field = page.getByLabel('Câu bạn nghe được');
    await expect(field).toHaveAttribute(
      'placeholder',
      'Nhập pinyin, ví dụ: nǐ hǎo hoặc ni3 hao3…',
    );
    await field.fill('ni3 hao2');
    await field.press('Enter');

    const bar = page.locator('.m02-feedback--wrong');
    await expect(bar.locator('.m02-feedback__title')).toHaveText('Chưa đúng');
    await expect(bar).toContainText('Đúng âm, sai thanh.');
    await expect(bar).toContainText(`Đáp án đúng: ${SENTENCE} (${PINYIN})`);
    await expect(bar.getByRole('button')).toHaveText(['Tiếp tục']);
    await expect
      .poll(() => latestAttempt(email, exerciseId))
      .toMatchObject({ isCorrect: false, score: 0 });
    expect(await readCspViolations(page)).toEqual([]);
  });
});
