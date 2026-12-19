import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OnboardingGoalForm } from './onboarding-goal-form';
import type { LevelItem } from './onboarding-contract';

const push = vi.fn();
let currentSearchParams = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => currentSearchParams,
}));

function getLiveRegion(): HTMLElement {
  const regions = document.querySelectorAll<HTMLElement>(
    '[aria-live="polite"]',
  );
  expect(regions).toHaveLength(1);
  const region = regions[0];
  if (!region) throw new Error('live region missing');
  return region;
}

function expectRovingTabIndex(groupName: string, selectedName: string) {
  const group = screen.getByRole('radiogroup', { name: groupName });
  const radios = within(group).getAllByRole('radio');
  for (const radio of radios) {
    const isSelected = radio.getAttribute('aria-checked') === 'true';
    expect(radio.tabIndex).toBe(isSelected ? 0 : -1);
  }
  expect(
    radios.filter((radio) => radio.getAttribute('aria-checked') === 'true'),
  ).toHaveLength(1);
  expect(
    within(group).getByRole('radio', { name: selectedName }).tabIndex,
  ).toBe(0);
}

const sampleLevels: LevelItem[] = [
  { id: 1, name: 'HSK 1', orderIndex: 1, code: 'HSK1', minBand: 1, maxBand: 1 },
  { id: 2, name: 'HSK 2', orderIndex: 2, code: 'HSK2', minBand: 2, maxBand: 2 },
  { id: 3, name: 'HSK 3', orderIndex: 3, code: 'HSK3', minBand: 3, maxBand: 3 },
  {
    id: 7,
    name: 'HSK 7-9',
    orderIndex: 7,
    code: 'HSK7_9',
    minBand: 7,
    maxBand: 9,
  },
];

describe('OnboardingGoalForm', () => {
  beforeEach(() => {
    push.mockReset();
    vi.restoreAllMocks();
    currentSearchParams = new URLSearchParams();
  });

  it('renders default Giao tiep and HSK 3 with 2.245 tu vung, and verifies rendered copy for 7/8/9', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    const commRadio = screen.getByRole('radio', { name: /Giao tiếp/i });
    expect(commRadio).toHaveAttribute('aria-checked', 'true');

    const band3Radio = screen.getByRole('radio', { name: '3' });
    expect(band3Radio).toHaveAttribute('aria-checked', 'true');

    expect(screen.getByText('HSK 3 ~ 2.245 từ vựng')).toBeInTheDocument();
    expect(
      screen.getByText(/Có thể giao tiếp trong các tình huống/),
    ).toBeInTheDocument();

    const expectedCopy: Array<[string, string, string]> = [
      [
        '7',
        'HSK 7 ~ 11.092 từ vựng (chung cấp 7–9)',
        'Sử dụng tiếng Trung trong học thuật và công việc chuyên môn.',
      ],
      [
        '8',
        'HSK 8 ~ 11.092 từ vựng (chung cấp 7–9)',
        'Xử lý văn bản và thảo luận chuyên sâu ở mức độ cao.',
      ],
      [
        '9',
        'HSK 9 ~ 11.092 từ vựng (chung cấp 7–9)',
        'Thành thạo gần như người bản ngữ trong mọi lĩnh vực.',
      ],
    ];
    for (const [bandName, title, desc] of expectedCopy) {
      await user.click(screen.getByRole('radio', { name: bandName }));
      const titleEl = document.getElementById('level-title');
      const descEl = document.getElementById('level-desc');
      expect(titleEl).toBeVisible();
      expect(titleEl).toHaveTextContent(title, { normalizeWhitespace: false });
      expect(descEl).toBeVisible();
      expect(descEl?.textContent).toBe(desc);
      expect(getLiveRegion()).toContainElement(titleEl);
    }
  });

  it('offers only the levels with lessons, in order (Q503)', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );
    const group = screen.getByRole('radiogroup', {
      name: 'Cấp độ HSK mục tiêu',
    });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['1', '2', '3', '7', '8', '9']);
    expect(group).toHaveClass('levels--few');
    expect(screen.queryByText(/chưa mở/)).toBeNull();
  });

  it.each([
    [5, '3', 'HSK 3'],
    [4, '3', 'HSK 3'],
    // One level, three bands: the saved one stays (AGENTS.md, HSK7_9).
    [7, '7', 'HSK 7'],
    [8, '8', 'HSK 8'],
    [9, '9', 'HSK 9'],
  ])(
    'a saved band %i shows as %s (moved only when hidden, Q503), and Tiếp tục goes on with it',
    async (saved, radio, summary) => {
      const user = userEvent.setup();
      render(
        <OnboardingGoalForm
          initialPurpose="communication"
          initialBand={saved}
          levels={sampleLevels}
          notice="content_unavailable"
        />,
      );
      expectRovingTabIndex('Cấp độ HSK mục tiêu', radio);
      expect(document.getElementById('sum-level')).toHaveTextContent(summary);
      await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
      expect(push).toHaveBeenCalledWith(
        `/onboarding/plan?purpose=communication&band=${radio}`,
      );
    },
  );

  it('moves up to the first level when nothing lower is offered (Q503)', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={1}
        levels={sampleLevels.slice(1)}
      />,
    );
    expectRovingTabIndex('Cấp độ HSK mục tiêu', '2');
  });

  it('with no level at all, says so and keeps the button blocked (Q10)', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={[]}
      />,
    );
    const region = getLiveRegion();
    expect(region).toHaveClass('alert', 'alert--error');
    expect(region).toHaveTextContent('HSK 3 chưa mở. Hãy chọn cấp độ khác.');
    const button = screen.getByRole('button', { name: 'Tiếp tục' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(
      'HSK 3 chưa mở. Hãy chọn cấp độ khác.',
    );
    await user.click(button);
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps one live region node when the level changes', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );
    const before = getLiveRegion();
    expect(before).toHaveClass('level-info');
    await user.click(screen.getByRole('radio', { name: '2' }));
    expect(getLiveRegion()).toBe(before);
    expect(before).toContainElement(document.getElementById('level-title'));
    expect(
      screen.getByRole('button', { name: 'Tiếp tục' }),
    ).not.toHaveAttribute('aria-describedby');
  });

  it('prefers purpose and band from the current URL over stale initial props', () => {
    currentSearchParams = new URLSearchParams('purpose=work&band=7');
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    expect(screen.getByRole('radio', { name: /Công việc/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('radio', { name: /Giao tiếp/i })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('radio', { name: '7' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('radio', { name: '3' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(document.getElementById('level-title')).toHaveTextContent(
      'HSK 7 ~ 11.092 từ vựng (chung cấp 7–9)',
    );
  });

  it('falls back to initial props when URL params are invalid', () => {
    currentSearchParams = new URLSearchParams('purpose=bogus&band=10');
    render(
      <OnboardingGoalForm
        initialPurpose="hsk_exam"
        initialBand={2}
        levels={sampleLevels}
      />,
    );

    expect(screen.getByRole('radio', { name: /Thi HSK/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('radio', { name: '2' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('supports arrow key navigation in radio groups and calls replaceState', async () => {
    const user = userEvent.setup();
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    expectRovingTabIndex('Mục tiêu học tập', 'Giao tiếp');
    expectRovingTabIndex('Cấp độ HSK mục tiêu', '3');

    const commRadio = screen.getByRole('radio', { name: /Giao tiếp/i });
    commRadio.focus();

    // ArrowRight in purposes moves to 'Du học'
    await user.keyboard('{ArrowRight}');
    const studyAbroadRadio = screen.getByRole('radio', { name: /Du học/i });
    expect(studyAbroadRadio).toHaveAttribute('aria-checked', 'true');
    expect(replaceStateSpy).toHaveBeenCalledWith(
      null,
      '',
      '?purpose=study_abroad&band=3',
    );
    expect(studyAbroadRadio).toHaveFocus();
    expectRovingTabIndex('Mục tiêu học tập', 'Du học');
    expectRovingTabIndex('Cấp độ HSK mục tiêu', '3');

    // Focus levels radio and navigate
    const band3Radio = screen.getByRole('radio', { name: '3' });
    band3Radio.focus();
    await user.keyboard('{ArrowLeft}');
    const band2Radio = screen.getByRole('radio', { name: '2' });
    expect(band2Radio).toHaveAttribute('aria-checked', 'true');
    expect(replaceStateSpy).toHaveBeenCalledWith(
      null,
      '',
      '?purpose=study_abroad&band=2',
    );
    expect(band2Radio).toHaveFocus();
    expectRovingTabIndex('Cấp độ HSK mục tiêu', '2');
    expectRovingTabIndex('Mục tiêu học tập', 'Du học');
  });

  it('navigates with router.push to /onboarding/plan with correct query on continue', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="hsk_exam"
        initialBand={1}
        levels={sampleLevels}
      />,
    );

    const continueBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    await user.click(continueBtn);

    expect(push).toHaveBeenCalledWith(
      '/onboarding/plan?purpose=hsk_exam&band=1',
    );
  });

  it('Q362: back returns to the course step in both the mobile chrome and the web nav', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    // The mobile chrome (`.ob__top`) and the web nav (`.obw-nav`) each keep
    // one copy; CSS shows only one of them at a time.
    const backLink = within(
      document.querySelector<HTMLElement>('.ob__top')!,
    ).getByRole('link', { name: 'Quay lại' });
    expect(backLink).toHaveAttribute('href', '/onboarding/course');

    const nav = document.querySelector<HTMLElement>('.obw-nav')!;
    expect(within(nav).getByRole('link', { name: 'Quay lại' })).toHaveAttribute(
      'href',
      '/onboarding/course',
    );
  });

  it('web nav (Q81, Q362): step 2/5 with a single readable label and five tick marks', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    const nav = document.querySelector<HTMLElement>('.obw-nav')!;
    expect(nav).toHaveClass('w-only');

    // The mobile chrome keeps its own step text; at web it is hidden by
    // `.m-only` so only the nav copy is read.
    expect(document.querySelector('.ob__top')).toHaveClass('m-only');
    expect(
      within(document.querySelector<HTMLElement>('.ob__top')!).getByText(
        'Bước 2 trên 5',
      ),
    ).toHaveClass('sr-only');

    const count = within(nav).getByText('2/5');
    expect(count).toHaveAttribute('aria-label', 'Bước 2 trên 5');
    // Q548: one in the nav, one in the mobile chrome; CSS shows one of them.
    expect(count).toHaveAttribute('aria-current', 'step');
    expect(document.querySelector('.ob__step')).toHaveAttribute(
      'aria-current',
      'step',
    );
    // Exactly one readable label in the nav: the `ol` is decorative and no
    // `sr-only` copy repeats the sentence.
    expect(nav.querySelectorAll('.sr-only')).toHaveLength(0);
    expect(within(nav).queryByText('Bước 2 trên 5')).toBeNull();

    const ticks = nav.querySelectorAll('.obw-steps ol li');
    expect(ticks).toHaveLength(5);
    expect(nav.querySelector('.obw-steps ol')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(ticks[1]).toHaveClass('is-done');
    expect(ticks[2]).not.toHaveClass('is-done');

    expect(within(nav).getByRole('link', { name: 'Hán Lộ' })).toHaveAttribute(
      'href',
      '/learn',
    );
  });

  it('keeps one copy of every radio control (three web copies would be a regression)', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    expect(
      within(
        screen.getByRole('radiogroup', { name: 'Cấp độ HSK mục tiêu' }),
      ).getAllByRole('radio'),
    ).toHaveLength(6);
    expect(
      within(
        screen.getByRole('radiogroup', { name: 'Mục tiêu học tập' }),
      ).getAllByRole('radio'),
    ).toHaveLength(4);
    // The web layout restyles the same buttons; it never adds a native input.
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(10);
    expect(screen.getAllByRole('button', { name: 'Tiếp tục' })).toHaveLength(1);
  });

  it('web summary panel shows the live goal selection and stays web only', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
      />,
    );

    const panel = document.querySelector<HTMLElement>('.obw-summary__panel')!;
    expect(panel).toHaveClass('w-only');
    expect(document.getElementById('sum-goal')).toHaveTextContent('Giao tiếp');
    expect(document.getElementById('sum-level')).toHaveTextContent('HSK 3');

    fireEvent.click(screen.getByRole('radio', { name: /Công việc/ }));
    fireEvent.click(screen.getByRole('radio', { name: '7' }));

    expect(document.getElementById('sum-goal')).toHaveTextContent('Công việc');
    expect(document.getElementById('sum-level')).toHaveTextContent('HSK 7');
    expect(document.getElementById('level-title')).toHaveTextContent(
      'HSK 7 ~ 11.092 từ vựng (chung cấp 7–9)',
    );
  });

  it('displays notice alert when notice=content_unavailable is passed', () => {
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
        notice="content_unavailable"
      />,
    );

    expect(
      screen.getByText(
        'Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.',
      ),
    ).toBeInTheDocument();
  });

  it('hides the content_unavailable notice after the learner changes purpose', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
        notice="content_unavailable"
      />,
    );
    const noticeText =
      'Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.';
    expect(screen.getByText(noticeText)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Du học' }));

    expect(screen.getByRole('radio', { name: 'Du học' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByText(noticeText)).not.toBeInTheDocument();
  });

  it('hides the content_unavailable notice after the learner changes level', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
        notice="content_unavailable"
      />,
    );
    const noticeText =
      'Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.';
    expect(screen.getByText(noticeText)).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: '2' }));

    expect(screen.getByRole('radio', { name: '2' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByText(noticeText)).not.toBeInTheDocument();
  });

  it('keeps the content_unavailable notice when the learner re-clicks the selected purpose', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
        notice="content_unavailable"
      />,
    );
    const noticeText =
      'Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.';
    const selectedPurpose = screen.getByRole('radio', { name: 'Giao tiếp' });

    await user.click(selectedPurpose);

    expect(selectedPurpose).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(noticeText)).toBeInTheDocument();
  });

  it('keeps the content_unavailable notice when the learner re-clicks the selected level', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingGoalForm
        initialPurpose="communication"
        initialBand={3}
        levels={sampleLevels}
        notice="content_unavailable"
      />,
    );
    const noticeText =
      'Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.';
    const selectedLevel = screen.getByRole('radio', { name: '3' });

    await user.click(selectedLevel);

    expect(selectedLevel).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(noticeText)).toBeInTheDocument();
  });
});
