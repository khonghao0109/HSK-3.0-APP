import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { PASSWORD } from './support/learner-fixtures';

// Q548 Pha B1: look of the placement test at every width, in both themes. The
// placement calls are mocked, so it needs no PLACEMENT_ENABLED; the real flow,
// the choice and the confirmation are in learner-placement.

const ROUTE = '/onboarding/placement/test';
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const MCQ = {
  type: 'mcq',
  skill: 'reading',
  content: '他每天早上去哪儿学习？',
  answers: {
    options: [
      { id: 'a', text: '他在学校学习。' },
      { id: 'b', text: '他去图书馆。' },
      { id: 'c', text: 'Anh ấy về nhà.' },
    ],
  },
};
const FILL = {
  type: 'fill_blank',
  skill: 'writing',
  content: '我___学生。',
  answers: {},
};
const ARRANGE = {
  type: 'arrange_sentence',
  skill: 'writing',
  content: '',
  answers: {
    tokens: ['我', '明天', '去', '图书馆'].map((text, index) => ({
      id: `t${index}`,
      text,
    })),
  },
};

/** A signed-in learner on the test with this question pending. */
async function openTest(page: Page, baseURL: string, question: object | null) {
  const response = await page.request.post('/api/learner/session/register', {
    headers: {
      origin: new URL(baseURL).origin,
      'content-type': 'application/json',
    },
    data: {
      email: `learner.ptlook.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.test`,
      password: PASSWORD,
    },
  });
  expect(response.status()).toBe(201);
  await mock(page, question);
  return page.goto(ROUTE);
}

/** `null`: the first load fails. Answers and quitting always fail. */
async function mock(page: Page, question: object | null) {
  await page.unrouteAll();
  await page.route('**/api/learner/onboarding/placements**', (route) =>
    question && route.request().url().endsWith('/placements')
      ? route.fulfill({
          json: {
            data: {
              id: 7,
              status: 'in_progress',
              answeredCount: 2,
              maxQuestions: 20,
              question: { key: 'k', index: 3, image: null, ...question },
            },
          },
        })
      : route.fulfill({ status: 500, json: {} }),
  );
  await page.route('**/api/learner/onboarding/placements/**', (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
}

const root = (page: Page) => page.locator('.lp2.obn-calm');
const themeButton = (page: Page) =>
  page.getByRole('button', { name: 'Chế độ tối' });
const quit = (page: Page) =>
  page.getByRole('button', { name: 'Thoát bài kiểm tra' }).first();

async function expectClean(page: Page, state: string) {
  await page.waitForFunction(() =>
    document.getAnimations().every((item) => item.playState !== 'running'),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  expect
    .soft(
      violations.map(
        ({ id, nodes }) =>
          `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
      ),
      state,
    )
    .toEqual([]);
  for (const target of await page
    .locator(':is(a, button, input):visible:not(nextjs-portal *)')
    .all()) {
    const box = (await target.boundingBox())!;
    expect
      .soft(Math.min(box.width, box.height), `${state} 44px`)
      .toBeGreaterThanOrEqual(43.9);
  }
}

test.describe('Placement test look (Q548)', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`axe and 44px targets of every state, ${theme}`, async ({
      page,
      baseURL,
      context,
    }) => {
      test.setTimeout(90_000);
      await context.addCookies([
        { name: 'hanlo_theme', value: theme, url: baseURL! },
      ]);
      const html = await (await openTest(page, baseURL!, MCQ))!.text();
      expect(html).toContain(`class="lp2 obn obn-calm" data-theme="${theme}"`);
      await expect(root(page)).toHaveCSS(
        'background-color',
        theme === 'dark' ? 'rgb(10, 26, 28)' : 'rgb(247, 252, 250)',
      );

      await page.getByRole('radio').nth(1).click();
      await page.locator('.pt-next').click();
      await expect(page.locator('.pt-alert')).toBeVisible();
      await expectClean(page, 'chosen answer, not sent');
      await quit(page).click();
      await page.getByRole('button', { name: 'Thoát', exact: true }).click();
      await expect(page.locator('.pt-dialog__error')).toBeVisible();
      await expectClean(page, 'quit dialog with an error');

      await mock(page, FILL);
      await page.reload();
      await page.getByLabel('Câu trả lời của bạn').fill('是');
      await expectClean(page, 'fill the blank');

      await mock(page, ARRANGE);
      await page.reload();
      await page.getByRole('button', { name: 'Thêm 我' }).click();
      await expectClean(page, 'arrange');

      await mock(page, null);
      await page.reload();
      await expect(page.getByRole('button', { name: 'Thử lại' })).toBeVisible();
      await expectClean(page, 'first load failed');
    });
  }

  test('the theme button keeps the question and the chosen answer', async ({
    page,
    baseURL,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openTest(page, baseURL!, MCQ);
    const answer = page.getByRole('radio').nth(1);
    await answer.click();
    await themeButton(page).click();
    await expect(root(page)).toHaveAttribute('data-theme', 'dark');
    await expect(answer).toHaveAttribute('aria-checked', 'true');
    // In the bar from 1024px, above it below: it never covers the counter.
    const [button, count] = await Promise.all([
      themeButton(page).boundingBox(),
      page.locator('.pt-count').boundingBox(),
    ]);
    expect(
      count!.x + count!.width <= button!.x ||
        button!.y + button!.height <= count!.y,
    ).toBe(true);
  });

  test('calm: no cursor, nothing to pause, no movement over 200ms, none when reduced', async ({
    page,
    baseURL,
  }) => {
    // Every animation and transition that starts, with its whole length.
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      const look = () => {
        for (const item of document.getAnimations()) {
          const { endTime, iterations } = item.effect!.getComputedTiming();
          const target = (item.effect as KeyframeEffect).target!;
          // The loading skeleton is a loop, there before the question only.
          if (iterations === Infinity && target.closest('.skeleton')) continue;
          if (Number(endTime) > 200)
            seen.push(`${target.className} ${String(endTime)}`);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await openTest(page, baseURL!, MCQ);
    await page.mouse.move(300, 300);
    await page.getByRole('radio').nth(1).click();
    await page.locator('.pt-next').click();
    await expect(page.locator('.pt-alert')).toBeVisible();
    await quit(page).click();
    const dialog = page.getByRole('dialog');
    // Opacity and transform, both 200ms.
    await expect(dialog).toHaveCSS('transition-property', 'opacity, transform');
    await expect(dialog).toHaveCSS('transition-duration', '0.2s, 0.2s');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    // Sent at last: the progress bar moves on.
    await page.route('**/placements/7/answers', (route) =>
      route.fulfill({
        json: {
          data: {
            status: 'in_progress',
            answeredCount: 3,
            nextQuestion: { key: 'k2', index: 4, image: null, ...MCQ },
          },
        },
      }),
    );
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.locator('.pt-count')).toContainText('Câu 4');
    await expect(page.locator('.pt-bar .progress > span')).toHaveCSS(
      'transform',
      'matrix(0.15, 0, 0, 1, 0, 0)',
    );
    expect(await page.evaluate(() => Reflect.get(window, 'seen'))).toEqual([]);

    await expect(page.locator('.lp2-cursor, .lp2-pause')).toHaveCount(0);
    await expect(root(page)).not.toHaveCSS('cursor', 'none');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await quit(page).click();
    expect(await dialog.evaluate((item) => item.getAnimations().length)).toBe(
      0,
    );
  });

  test('a chosen answer differs in forced colours by its edge, and focus shows', async ({
    page,
    baseURL,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openTest(page, baseURL!, MCQ);
    const answers = page.getByRole('radio');
    await answers.first().focus();
    await page.keyboard.press('ArrowDown');
    const look = (index: number) =>
      answers.nth(index).evaluate((item) => {
        const { borderTopColor, outlineStyle, outlineColor } =
          getComputedStyle(item);
        return { borderTopColor, outlineStyle, outlineColor };
      });
    const [plain, chosen] = [await look(0), await look(1)];
    expect(chosen.borderTopColor).not.toBe(plain.borderTopColor);
    expect(chosen.outlineStyle).toBe('solid');
    expect(chosen.outlineColor).not.toContain('rgba');
  });
});
