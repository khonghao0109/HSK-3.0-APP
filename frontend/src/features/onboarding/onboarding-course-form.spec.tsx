import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CourseSummary } from '@/features/learner-course/course-model';
import type { CourseTransport } from '@/features/learner-course/course-transport';

import { OnboardingCourseForm } from './onboarding-course-form';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

function course(overrides: Partial<CourseSummary>): CourseSummary {
  return {
    code: 'HSK3_TOPIC',
    kind: 'topic',
    curriculumVersion: 'HSK_3_0',
    title: 'Chủ đề HSK 3.0',
    description: 'Học theo chủ đề.',
    enrolled: false,
    isCurrent: false,
    progress: { completedLessons: 0, totalLessons: 10 },
    ...overrides,
  };
}

const COURSES: CourseSummary[] = [
  course({}),
  course({
    code: 'HSK2_TEXTBOOK',
    kind: 'textbook',
    curriculumVersion: 'HSK_2_0',
    title: 'Giáo trình HSK chuẩn 2.0',
    description: 'Học theo sách.',
  }),
];

type SetCurrent = CourseTransport['setCurrent'];

function renderForm(setCurrent: SetCurrent, courses = COURSES) {
  render(<OnboardingCourseForm courses={courses} transport={{ setCurrent }} />);
}

function continueButton() {
  return screen.getByRole('button', { name: /Tiếp tục/ });
}

beforeEach(() => vi.clearAllMocks());

describe('OnboardingCourseForm (Q362)', () => {
  it('lists every course the API returned and preselects the topic course', () => {
    renderForm(vi.fn<SetCurrent>());
    const group = screen.getByRole('radiogroup', { name: 'Khoá học' });
    expect(group).toBeTruthy();
    const topic = screen.getByRole('radio', { name: /Chủ đề HSK 3\.0/ });
    const book = screen.getByRole('radio', {
      name: /Giáo trình HSK chuẩn 2\.0/,
    });
    expect(topic.getAttribute('aria-checked')).toBe('true');
    expect(book.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Học theo sách.')).toBeTruthy();
    expect(screen.getAllByText('1/5').length).toBeGreaterThan(0);
  });

  it('marks step 1/5 as the current one (Q548)', () => {
    renderForm(vi.fn());
    expect(screen.getAllByText('1/5')[0]).toHaveAttribute(
      'aria-current',
      'step',
    );
  });

  it('preselects the course the learner already has as current', () => {
    renderForm(vi.fn<SetCurrent>(), [
      COURSES[0]!,
      { ...COURSES[1]!, isCurrent: true },
    ]);
    expect(
      screen
        .getByRole('radio', { name: /Giáo trình/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('a textbook course is set current and goes to the plan with hidden hsk_exam/band 1', async () => {
    const setCurrent = vi
      .fn<SetCurrent>()
      .mockResolvedValue({ ok: true, data: {} });
    renderForm(setCurrent);
    fireEvent.click(screen.getByRole('radio', { name: /Giáo trình/ }));
    await act(async () => {
      fireEvent.click(continueButton());
    });
    expect(setCurrent).toHaveBeenCalledExactlyOnceWith('HSK2_TEXTBOOK');
    expect(push).toHaveBeenCalledExactlyOnceWith(
      '/onboarding/plan?purpose=hsk_exam&band=1&course=HSK2_TEXTBOOK',
    );
  });

  it('a specialty course skips the goal screen like a textbook course (GĐ5 M2.12c)', async () => {
    const setCurrent = vi
      .fn<SetCurrent>()
      .mockResolvedValue({ ok: true, data: {} });
    renderForm(setCurrent, [
      ...COURSES,
      course({
        code: 'BIZ_CN',
        kind: 'specialty',
        curriculumVersion: null,
        title: 'Tiếng Trung thương mại',
        description: 'Học theo ngành.',
      }),
    ]);
    fireEvent.click(screen.getByRole('radio', { name: /thương mại/ }));
    expect(
      screen.getByText(/khoá chuyên ngành không hỏi cấp HSK 3\.0/),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(continueButton());
    });
    expect(setCurrent).toHaveBeenCalledExactlyOnceWith('BIZ_CN');
    expect(push).toHaveBeenCalledExactlyOnceWith(
      '/onboarding/plan?purpose=hsk_exam&band=1&course=BIZ_CN',
    );
  });

  it('a topic course is set current and goes to the goal screen', async () => {
    const setCurrent = vi
      .fn<SetCurrent>()
      .mockResolvedValue({ ok: true, data: {} });
    renderForm(setCurrent);
    await act(async () => {
      fireEvent.click(continueButton());
    });
    expect(setCurrent).toHaveBeenCalledExactlyOnceWith('HSK3_TOPIC');
    expect(push).toHaveBeenCalledExactlyOnceWith('/onboarding/goal');
  });

  it('stays on the screen and shows an error when setting the course fails', async () => {
    const setCurrent = vi
      .fn<SetCurrent>()
      .mockResolvedValue({ ok: false, status: 503 });
    renderForm(setCurrent);
    await act(async () => {
      fireEvent.click(continueButton());
    });
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'Chưa chọn được khoá',
    );
    expect(continueButton().getAttribute('aria-disabled')).toBeNull();
  });

  it('disables the button while the request is pending', async () => {
    let resolve: (value: Awaited<ReturnType<SetCurrent>>) => void = () => {};
    const setCurrent = vi.fn<SetCurrent>(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    renderForm(setCurrent);
    await act(async () => {
      fireEvent.click(continueButton());
    });
    expect(continueButton().getAttribute('aria-disabled')).toBe('true');
    expect(continueButton().getAttribute('aria-busy')).toBe('true');
    fireEvent.click(continueButton());
    expect(setCurrent).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ ok: true, data: {} });
    });
    expect(push).toHaveBeenCalledOnce();
  });

  it('shows an empty state and no button when the API returned no course', () => {
    renderForm(vi.fn<SetCurrent>(), []);
    expect(screen.getByRole('alert').textContent).toContain('Chưa có khoá học');
    expect(screen.queryByRole('button', { name: /Tiếp tục/ })).toBeNull();
  });
});
