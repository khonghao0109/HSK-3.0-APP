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
  FILL_PROMPT,
  PASSWORD,
  publishPracticeExercises,
  readCspViolations,
  readyLessonId,
  registerReadyLearner,
  watchCsp,
} from './support/learner-fixtures';

// M3.6 Pha 2a/2b: Sổ lỗi and Ôn câu sai against the disposable e2e DB. Each
// test registers a fresh learner and records wrong attempts straight on the
// backend: the HSK 1 seed mcq "Choose the meaning of 你好" (Hello is right)
// and the fill_blank of publishPracticeExercises (HSK 3, 买 is right).
const MCQ_PROMPT = 'Choose the meaning of 你好';
const LATER =
  'Câu này sẽ quay lại ở phiên ôn sau. Bạn chưa thể làm lại ngay trong phiên này.';

type Exercise = {
  id: number;
  type: string;
  prompt: string;
  content: { options?: Array<{ id: string; text: string }> };
};
type Activity = {
  topics: Array<{ exercises: Exercise[] }>;
  standaloneExercises: Exercise[];
};
type Summary = {
  total: number;
  lessons: Array<{ id: number; title: string; orderIndex: number }>;
};

let hsk1Lesson = 0;
let hsk3Lesson = 0;

async function post(
  api: APIRequestContext,
  token: string,
  route: string,
  data: unknown,
): Promise<void> {
  const response = await api.post(`${BACKEND}${route}`, {
    headers: {
      authorization: `Bearer ${token}`,
      'idempotency-key': `mk-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
    },
    data,
  });
  expect(response.ok(), `POST ${route} → ${response.status()}`).toBe(true);
}

async function exercise(
  api: APIRequestContext,
  token: string,
  lessonId: number,
  prompt: string,
): Promise<Exercise> {
  const activity = await call<Activity>(
    api,
    'GET',
    `/learning/lessons/${lessonId}/activity`,
    token,
  );
  const found = [
    ...activity.topics.flatMap((topic) => topic.exercises),
    ...activity.standaloneExercises,
  ].find((item) => item.prompt === prompt);
  if (!found) throw new Error(`lesson ${lessonId} has no "${prompt}"`);
  return found;
}

function optionId(item: Exercise, text: string): string {
  const id = item.content.options?.find((option) => option.text === text)?.id;
  if (!id) throw new Error(`no option ${text}`);
  return id;
}

type Seeded = {
  token: string;
  mcqId: number;
  fillId: number;
  summary: Summary;
};

/** Fresh learner with one wrong mcq (HSK 1) and one wrong fill_blank (HSK 3). */
async function seedMistakes(
  page: Page,
  baseURL: string | undefined,
): Promise<Seeded> {
  const email = await registerReadyLearner(page, baseURL);
  const api = await playwrightRequest.newContext();
  try {
    const token = await backendLogin(api, email, PASSWORD);
    await post(api, token, `/learning/lessons/${hsk1Lesson}/start`, {});
    await post(api, token, `/learning/lessons/${hsk3Lesson}/start`, {});
    const mcq = await exercise(api, token, hsk1Lesson, MCQ_PROMPT);
    const fill = await exercise(api, token, hsk3Lesson, FILL_PROMPT);
    await post(api, token, `/learning/exercises/${mcq.id}/attempts`, {
      answer: { optionId: optionId(mcq, 'Thank you') },
    });
    await post(api, token, `/learning/exercises/${fill.id}/attempts`, {
      answer: { text: '卖' },
    });
    const summary = await call<Summary>(
      api,
      'GET',
      '/learning/mistakes/summary',
      token,
    );
    return { token, mcqId: mcq.id, fillId: fill.id, summary };
  } finally {
    await api.dispose();
  }
}

async function fixFill(token: string, fillId: number): Promise<void> {
  const api = await playwrightRequest.newContext();
  try {
    await post(api, token, `/learning/exercises/${fillId}/attempts`, {
      answer: { text: '买' },
    });
  } finally {
    await api.dispose();
  }
}

const wide = (info: TestInfo) => info.project.name.startsWith('desktop');

function counter(page: Page) {
  return page.locator('.mk-headcount:visible, .mk-mcount:visible');
}

function rows(page: Page) {
  return page.locator('.mk-list > li');
}

test.describe('Sổ lỗi and Ôn câu sai (M3.6)', () => {
  test.beforeAll(async () => {
    const hsk1 = await readyLessonId('HSK1');
    if (!hsk1) throw new Error('seed has no ready HSK1 lesson');
    hsk1Lesson = hsk1;
    hsk3Lesson = await publishPracticeExercises();
  });

  test('a learner without mistakes sees the empty book (Q455)', async ({
    page,
    baseURL,
  }) => {
    const csp = await watchCsp(page);
    await registerReadyLearner(page, baseURL);
    await page.goto('/learn/review/mistakes');
    await expect(page.getByText('Chưa có câu sai nào')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Về Ôn tập' })).toHaveAttribute(
      'href',
      '/learn/review',
    );
    await expect(
      page.getByRole('link', { name: 'Ôn lại câu sai' }),
    ).toHaveCount(0);
    await expect(counter(page)).toHaveText(/0\s*câu sai/u);
    expect(await readCspViolations(page)).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('rows, lesson filter and the Đã sửa filter (Q454)', async ({
    page,
    baseURL,
  }) => {
    const seeded = await seedMistakes(page, baseURL);
    await page.goto('/learn/review/mistakes');
    await expect(rows(page)).toHaveCount(2);
    await expect(counter(page)).toHaveText(/2\s*câu sai/u);
    await expect(
      page.getByRole('link', {
        name: /^Ôn câu sai: Choose the meaning of 你好 /,
      }),
    ).toHaveAttribute(
      'href',
      `/learn/review/mistakes/session?start=${seeded.mcqId}`,
    );

    const hsk3 = seeded.summary.lessons.find((l) => l.id === hsk3Lesson);
    if (!hsk3) throw new Error('summary has no HSK 3 lesson');
    const chip = page.getByRole('button', {
      name: `Bài ${hsk3.orderIndex} · ${hsk3.title}`,
    });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('我想___东西。');
    await expect(
      page.getByRole('link', { name: 'Ôn lại câu sai' }),
    ).toHaveAttribute(
      'href',
      `/learn/review/mistakes/session?lessonId=${hsk3Lesson}`,
    );

    await fixFill(seeded.token, seeded.fillId);
    await page.getByRole('button', { name: 'Đã sửa' }).click();
    await expect(counter(page)).toHaveText(/1\s*câu đã sửa/u);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).locator('.mk-badge--neutral')).toHaveText([
      'Sai 1 lần',
      'Đã sửa',
    ]);
    await expect(rows(page).getByRole('link')).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Ôn lại câu sai' }),
    ).toHaveCount(0);
  });

  test('row → session; a wrong answer shows the key, the note and only Tiếp tục (Q50, Q-G9)', async ({
    page,
    baseURL,
  }, testInfo) => {
    const seeded = await seedMistakes(page, baseURL);
    await page.goto('/learn/review/mistakes');
    await page
      .getByRole('link', { name: /^Ôn câu sai: Choose the meaning of 你好 / })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/learn/review/mistakes/session\\?start=${seeded.mcqId}$`),
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Ôn câu sai',
    );
    await expect(page.locator('.m02-bar__count')).toHaveText('1/2');
    await expect(page.locator('.m02-bar__count')).toHaveAttribute(
      'aria-label',
      'Câu 1 trên 2',
    );
    if (wide(testInfo)) {
      await expect(page.locator('.pq-kicker')).toHaveText(
        /^Bài \d+ · .+ · Trắc nghiệm$/u,
      );
    }

    const group = page.getByRole('radiogroup', { name: MCQ_PROMPT });
    await group.getByRole('radio', { name: 'Thank you' }).click();
    await expect(page.locator('.mk-result')).toContainText('Chưa đúng');
    await expect(group.getByRole('radio', { name: /Thank you/u })).toHaveClass(
      /is-wrong/u,
    );
    await expect(
      group.getByRole('radio', { name: /Thank you/u }),
    ).toContainText('Bạn đã chọn, sai');
    await expect(group.getByRole('radio', { name: /Hello/u })).toContainText(
      'Đáp án đúng',
    );
    await expect(page.getByText(LATER)).toBeVisible();
    const foot = page.locator('.ex-foot');
    await expect(foot.getByRole('button')).toHaveText(['Tiếp tục']);
    await expect(foot.getByRole('button')).toBeFocused();
    await expect(foot.getByRole('link', { name: 'Về sổ lỗi' })).toBeVisible();
  });

  test('right answers end with the summary and an emptied book', async ({
    page,
    baseURL,
  }) => {
    const csp = await watchCsp(page);
    const seeded = await seedMistakes(page, baseURL);
    await page.goto(`/learn/review/mistakes/session?start=${seeded.mcqId}`);

    await page.getByRole('radio', { name: 'Hello' }).click();
    await expect(page.locator('.m02-feedback__title')).toHaveText('Chính xác');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    await expect(page.locator('.m02-bar__count')).toHaveText('2/2');
    await page.getByLabel('Câu trả lời của bạn').fill('买');
    await page.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(page.locator('.m02-feedback__title')).toHaveText('Chính xác');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    await expect(
      page.getByRole('heading', { name: 'Bạn đã ôn xong 2 câu' }),
    ).toBeFocused();
    await expect(page.getByText('Đúng 2 · Chưa đúng 0')).toBeVisible();
    await page.getByRole('link', { name: 'Về sổ lỗi' }).click();
    await expect(page).toHaveURL(/\/learn\/review\/mistakes$/u);
    await expect(page.getByText('Chưa có câu sai nào')).toBeVisible();
    expect(await readCspViolations(page)).toEqual([]);
    expect(csp).toEqual([]);
  });

  test('no horizontal scroll on the list and the session', async ({
    page,
    baseURL,
  }) => {
    const seeded = await seedMistakes(page, baseURL);
    for (const path of [
      '/learn/review/mistakes',
      `/learn/review/mistakes/session?start=${seeded.mcqId}`,
    ]) {
      await page.goto(path);
      await expect(page.locator('.mk-list, .ex-body').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
