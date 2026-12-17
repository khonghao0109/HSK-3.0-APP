import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type { LearningHome } from '@/features/learner-home/learning-home-contract';
import { getLearningHome } from '@/features/learner-home/learning-home-service';
import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import { getOptionalConsents } from '@/features/legal/legal-documents-service';
import type { PlacementResult } from '@/features/learner-placement/placement-result-model';
import { getLatestPlacementResult } from '@/features/learner-placement/placement-service';
import type { OnboardingStatus } from '@/features/onboarding/onboarding-contract';
import {
  getCurrentGoal,
  getOnboardingStatus,
} from '@/features/onboarding/onboarding-service';

import { getMyReports } from '@/features/content-report/report-service';
import { readAiStatus } from '@/features/learner-ai/ai-status-server';

import LearnerProfilePage, { metadata } from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-home/learning-home-service', () => ({
  getLearningHome: vi.fn(),
}));
vi.mock('@/features/legal/legal-documents-service', () => ({
  getOptionalConsents: vi.fn(),
}));
vi.mock('@/features/onboarding/onboarding-service', () => ({
  getCurrentGoal: vi.fn(),
  getOnboardingStatus: vi.fn(),
}));
vi.mock('@/features/learner-placement/placement-service', () => ({
  getLatestPlacementResult: vi.fn(),
}));
// Its own behaviour is proven in privacy-rights-panel.spec.tsx.
vi.mock('@/features/privacy/privacy-rights-panel', () => ({
  PrivacyRightsPanel: ({ variant }: { variant?: string }) => (
    <div data-testid="privacy-rights-panel" data-variant={variant} />
  ),
}));

vi.mock('@/features/learner-ai/ai-status-server', () => ({
  readAiStatus: vi.fn(),
}));
// Its own behaviour is proven in profile-ai.spec.tsx.
vi.mock('@/features/learner-ai/profile-ai', () => ({
  ProfileAi: ({ tutorEnabled }: { tutorEnabled?: boolean }) => (
    <div data-testid="profile-ai" data-tutor={tutorEnabled?.toString()} />
  ),
}));

// Its own behaviour is proven in my-reports.spec.tsx.
vi.mock('@/features/content-report/my-reports', () => ({
  MyReports: ({ initial }: { initial: { total: number } }) => (
    <div data-testid="my-reports" data-total={initial.total} />
  ),
}));
vi.mock('@/features/content-report/report-service', () => ({
  getMyReports: vi.fn(),
}));

const home: LearningHome = {
  nextStep: 'ready',
  greetingName: 'Minh',
  dailyGoal: null,
  streakDays: 0,
  continueLesson: null,
};

function status(placementEnabled?: boolean): OnboardingStatus {
  return {
    hasActiveGoal: true,
    hasActiveLearningPlan: true,
    hasUsableLearningPlan: true,
    hasCompletedPlacement: false,
    // A textbook learner: never offered in onboarding (Q374).
    placementAvailable: false,
    ...(placementEnabled === undefined ? {} : { placementEnabled }),
    nextStep: 'ready',
  };
}

function rowValue(term: string): string | null {
  return screen.getByText(term).nextElementSibling?.textContent ?? null;
}

describe('LearnerProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'learner@example.com', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getOptionalConsents).mockResolvedValue({
      analytics: false,
      marketing: false,
      pronunciation: false,
    });
    vi.mocked(getOnboardingStatus).mockResolvedValue(status(false));
    vi.mocked(getCurrentGoal).mockResolvedValue(null);
    vi.mocked(getLatestPlacementResult).mockResolvedValue(null);
    vi.mocked(readAiStatus).mockResolvedValue(null);
    vi.mocked(getMyReports).mockResolvedValue({ items: [], total: 0 });
  });

  it('has "Yêu cầu hỗ trợ của bạn"; a failed read only empties that section (Q519)', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getMyReports).mockResolvedValueOnce({ items: [], total: 3 });
    const show = async () =>
      render(
        <LearnerToastProvider>
          {await LearnerProfilePage()}
        </LearnerToastProvider>,
      );
    const view = await show();
    const name = 'Yêu cầu hỗ trợ của bạn';
    expect(
      within(screen.getByRole('region', { name })).getByTestId('my-reports'),
    ).toHaveAttribute('data-total', '3');
    view.unmount();

    vi.mocked(getMyReports).mockRejectedValueOnce(
      new BackendRequestError(normalizeApiFailure({ status: 503 })),
    );
    await show();
    expect(
      within(screen.getByRole('region', { name })).queryByTestId('my-reports'),
    ).toBeNull();
    expect(screen.getByText('learner@example.com')).toBeInTheDocument();
  });

  it('a session lost while reading the reports goes to sign-in', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getMyReports).mockRejectedValueOnce(
      new BackendRequestError(normalizeApiFailure({ status: 401 })),
    );
    await expect(LearnerProfilePage()).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in?next=/learn/profile',
    );
  });

  it('has a "Nhắc học" section, anchor #nhac-hoc, with the saved reminder (F3, Q468)', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getCurrentGoal).mockResolvedValue({
      id: 7,
      targetLevelId: 1,
      targetBand: 1,
      dailyMinutes: 15,
      learningPurpose: 'hsk_exam',
      reminderEnabled: true,
      reminderTime: '20:00',
      startDate: '2026-12-01',
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      targetLevel: {
        id: 1,
        code: 'HSK1',
        name: 'HSK 1',
        minBand: 1,
        maxBand: 1,
      },
    });
    const { container } = render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    const section = container.querySelector('section#nhac-hoc');
    expect(section).not.toBeNull();
    const scope = within(section as HTMLElement);
    expect(scope.getByText('Nhắc học')).toBeInTheDocument();
    expect(
      scope.getByText('Nhắc bạn học đúng giờ đã chọn'),
    ).toBeInTheDocument();
    expect(scope.getByRole('switch', { name: 'Nhắc học' })).toBeChecked();
    expect(scope.getByRole('combobox', { name: 'Giờ nhắc học' })).toHaveValue(
      '20:00',
    );
  });

  it('has no "Nhắc học" section without an active goal', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    const { container } = render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(container.querySelector('#nhac-hoc')).toBeNull();
  });

  it('says the reminder could not be read, with a retry, instead of hiding what the email link opens (UI-UP 2b3, Q436)', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getCurrentGoal).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 503 })),
    );
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    const section = screen.getByRole('region', { name: 'Tuỳ chọn thông báo' });
    expect(section).toHaveAttribute('id', 'nhac-hoc');
    expect(within(section).getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(
      within(section).getByRole('button', { name: 'Thử lại' }),
    ).toBeVisible();
    expect(within(section).queryByRole('switch')).toBeNull();
  });

  it('sets the page title', () => {
    expect(metadata.title).toBe('Hồ sơ');
  });

  it('redirects to /sign-in?next=/learn/profile without a learner session (F3, Q468)', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(LearnerProfilePage()).rejects.toThrow(
      /^NEXT_REDIRECT:\/sign-in\?next=\/learn\/profile$/,
    );
    expect(getLearningHome).not.toHaveBeenCalled();
  });

  it('keeps the reminder section through sign-in for the email link (R7, Q468)', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    await expect(
      LearnerProfilePage({
        searchParams: Promise.resolve({ anchor: 'nhac-hoc' }),
      }),
    ).rejects.toThrow(
      /^NEXT_REDIRECT:\/sign-in\?next=\/learn\/profile&anchor=nhac-hoc$/,
    );
    await expect(
      LearnerProfilePage({
        searchParams: Promise.resolve({ anchor: '//evil.example' }),
      }),
    ).rejects.toThrow(/^NEXT_REDIRECT:\/sign-in\?next=\/learn\/profile$/);
  });

  it('keeps the reminder section when a backend read finds the session gone (R7 review)', async () => {
    vi.mocked(getLearningHome).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 401 })),
    );
    await expect(
      LearnerProfilePage({
        searchParams: Promise.resolve({ anchor: 'nhac-hoc' }),
      }),
    ).rejects.toThrow(
      /^NEXT_REDIRECT:\/sign-in\?next=\/learn\/profile&anchor=nhac-hoc$/,
    );
  });

  it('sends a consent 403 to /consent and back to the reminder section when it was asked for (GĐ5-TAIL A2)', async () => {
    const consentRequired = () =>
      new BackendRequestError(
        normalizeApiFailure({
          status: 403,
          body: { error: { code: 'CONSENT_REQUIRED' } },
        }),
      );
    vi.mocked(getLearningHome).mockRejectedValue(consentRequired());
    await expect(
      LearnerProfilePage({
        searchParams: Promise.resolve({ anchor: 'nhac-hoc' }),
      }),
    ).rejects.toThrow(
      `NEXT_REDIRECT:/consent?returnTo=${encodeURIComponent('/learn/profile?anchor=nhac-hoc#nhac-hoc')}`,
    );
    await expect(
      LearnerProfilePage({
        searchParams: Promise.resolve({ anchor: '//evil.example' }),
      }),
    ).rejects.toThrow(
      new RegExp(`^NEXT_REDIRECT:/consent\\?returnTo=%2Flearn%2Fprofile$`),
    );
  });

  it.each([401, 403])(
    'redirects to /sign-in when the home fetch returns %i',
    async (status) => {
      vi.mocked(getLearningHome).mockRejectedValue(
        new BackendRequestError(normalizeApiFailure({ status })),
      );
      await expect(LearnerProfilePage()).rejects.toThrow(
        'NEXT_REDIRECT:/sign-in',
      );
    },
  );

  it.each([503, 429])(
    'still renders email and sign-out when the home fetch returns %i',
    async (status) => {
      vi.mocked(getLearningHome).mockRejectedValue(
        new BackendRequestError(normalizeApiFailure({ status })),
      );
      const { container } = render(
        <LearnerToastProvider>
          {await LearnerProfilePage()}
        </LearnerToastProvider>,
      );
      expect(rowValue('Tên')).toBe('Không tải được tên hiển thị.');
      expect(rowValue('Email')).toBe('learner@example.com');
      expect(
        screen.getByRole('button', { name: 'Đăng xuất' }),
      ).toBeInTheDocument();
      expect(container.querySelector('[style]')).toBeNull();
      expect(container.querySelector('.w-chip')).toBeNull();
    },
  );

  it('still renders email and sign-out on a network or parse error', async () => {
    vi.mocked(getLearningHome).mockRejectedValue(new TypeError('fetch failed'));
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(rowValue('Tên')).toBe('Không tải được tên hiển thị.');
    expect(rowValue('Email')).toBe('learner@example.com');
    expect(
      screen.getByRole('button', { name: 'Đăng xuất' }),
    ).toBeInTheDocument();
  });

  it('shows the name, email and sign-out button', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Hồ sơ' }),
    ).toBeInTheDocument();
    expect(rowValue('Tên')).toBe('Minh');
    expect(document.querySelector('[style]')).toBeNull();
    expect(rowValue('Email')).toBe('learner@example.com');
    expect(
      screen.getByRole('button', { name: 'Đăng xuất' }),
    ).toBeInTheDocument();
    expect(getLearningHome).toHaveBeenCalledWith('learner-token');
    // Streak chip of the web top bar from the same /learning/home (Q83).
    expect(document.querySelector('.w-top .w-chip')).toHaveTextContent(
      'Chuỗi ngày học: 0 ngày',
    );
  });

  it('shows a placeholder when there is no display name', async () => {
    vi.mocked(getLearningHome).mockResolvedValue({
      ...home,
      greetingName: null,
    });
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(rowValue('Tên')).toBe('Chưa có tên hiển thị');
  });

  it('has a "Quyền riêng tư & dữ liệu" section with the saved optional consents and the data rights (M1.7b2 B3)', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getOptionalConsents).mockResolvedValue({
      analytics: true,
      marketing: false,
      pronunciation: false,
    });
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    const section = screen.getByRole('region', {
      name: 'Quyền riêng tư & dữ liệu',
    });
    expect(getOptionalConsents).toHaveBeenCalledWith('learner-token');
    expect(
      within(section).getByRole('switch', { name: 'Phân tích sản phẩm' }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      within(section).getByRole('switch', { name: 'Tin tức và ưu đãi' }),
    ).toHaveAttribute('aria-checked', 'false');
    expect(
      within(section).getByRole('link', { name: /Quyền riêng tư/ }),
    ).toHaveAttribute('href', '/privacy');
    expect(
      within(section).getByRole('link', { name: /Điều khoản sử dụng/ }),
    ).toHaveAttribute('href', '/terms');
    expect(within(section).getByTestId('privacy-rights-panel')).toHaveAttribute(
      'data-variant',
      'profile',
    );
    expect(screen.getAllByRole('button', { name: 'Đăng xuất' })).toHaveLength(
      1,
    );
  });

  it('says the optional consents could not be read instead of guessing them', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getOptionalConsents).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 503 })),
    );
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(screen.queryByRole('switch')).toBeNull();
    const section = screen.getByRole('region', {
      name: 'Quyền riêng tư & dữ liệu',
    });
    expect(within(section).getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(screen.getByTestId('privacy-rights-panel')).toBeInTheDocument();
  });

  it('redirects to /sign-in when reading the consents returns 401', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(getOptionalConsents).mockRejectedValue(
      new BackendRequestError(normalizeApiFailure({ status: 401 })),
    );
    await expect(LearnerProfilePage()).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in',
    );
  });

  it.each([
    ['unreadable', null],
    ['off', { available: false as const }],
    ['off without history', { available: false as const, hasHistory: false }],
  ])('shows nothing about AI when the chat is %s (Q414)', async (_n, ai) => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(readAiStatus).mockResolvedValue(ai);
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(screen.queryByTestId('profile-ai')).toBeNull();
  });

  it('shows only the clear row, no switch, when the chat is off with history (chat-spec §1.2)', async () => {
    vi.mocked(getLearningHome).mockResolvedValue(home);
    vi.mocked(readAiStatus).mockResolvedValue({
      available: false,
      hasHistory: true,
    });
    render(
      <LearnerToastProvider>{await LearnerProfilePage()}</LearnerToastProvider>,
    );
    expect(screen.getByTestId('profile-ai')).not.toHaveAttribute('data-tutor');
  });

  it.each([true, false])(
    'puts the AI rows (tutor %s) after the consent switches, before "Quyền riêng tư" (as mobile)',
    async (tutorEnabled) => {
      vi.mocked(getLearningHome).mockResolvedValue(home);
      vi.mocked(readAiStatus).mockResolvedValue({
        available: true,
        tutorEnabled,
        used: 0,
        limit: 10,
        remaining: 10,
        resetsAt: '2026-12-09T17:00:00Z',
      });
      render(
        <LearnerToastProvider>
          {await LearnerProfilePage()}
        </LearnerToastProvider>,
      );
      const ai = screen.getByTestId('profile-ai');
      expect(ai).toHaveAttribute('data-tutor', String(tutorEnabled));
      const after = (a: Element, b: Element) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
      expect(
        after(screen.getByRole('switch', { name: 'Tin tức và ưu đãi' }), ai),
      ).toBeTruthy();
      expect(
        after(ai, screen.getByRole('link', { name: /Quyền riêng tư/ })),
      ).toBeTruthy();
    },
  );

  describe('placement entry (spec §1.1, Q374)', () => {
    const latest: PlacementResult = {
      id: 7,
      status: 'completed',
      completedAt: '2026-12-02T18:30:00.000Z',
      durationSeconds: 760,
      recommendedLevel: { id: 2, code: 'HSK2', name: 'HSK 2' },
      recommendedBand: null,
      atLeast: false,
      confidence: 'provisional',
      confidenceReasons: ['not_converged'],
      finishReason: 'max_questions',
      answeredCount: 20,
      correctCount: 9,
      skills: [{ skill: 'reading', answered: 20, correct: 9 }],
      applied: { appliedAt: null, learningPlanId: null },
      currentGoal: { id: 12, targetLevelId: 3, targetBand: 3 },
    };

    async function renderProfile() {
      vi.mocked(getLearningHome).mockResolvedValue(home);
      render(
        <LearnerToastProvider>
          {await LearnerProfilePage()}
        </LearnerToastProvider>,
      );
    }

    const section = () =>
      screen.queryByRole('region', { name: 'Xếp trình độ' });

    it('offers the test when placement is enabled, even to a textbook learner', async () => {
      vi.mocked(getOnboardingStatus).mockResolvedValue(status(true));
      await renderProfile();
      const found = section();
      if (!found) throw new Error('no placement section');
      expect(
        within(found).getByRole('link', { name: /Làm bài xếp trình độ/ }),
      ).toHaveAttribute('href', '/onboarding/placement/test');
      expect(
        within(found).queryByRole('link', { name: /Xem kết quả/ }),
      ).toBeNull();
    });

    it('summarises the latest result with its label and date, and links to it', async () => {
      vi.mocked(getOnboardingStatus).mockResolvedValue(status(true));
      vi.mocked(getLatestPlacementResult).mockResolvedValue(latest);
      await renderProfile();
      const link = screen.getByRole('link', { name: /Xem kết quả/ });
      expect(link).toHaveAttribute('href', '/onboarding/placement/result');
      // 18:30 UTC is already 03/12 in the app time zone (Q168).
      expect(link).toHaveTextContent('HSK 2 · Kết quả tạm · 03/12/2026');
    });

    it('is absent when placement is off, and then reads no result', async () => {
      for (const enabled of [false, undefined]) {
        vi.mocked(getOnboardingStatus).mockResolvedValue(status(enabled));
        await renderProfile();
        expect(section()).toBeNull();
        document.body.innerHTML = '';
      }
      expect(getLatestPlacementResult).not.toHaveBeenCalled();
    });

    it('keeps the profile when the placement reads fail', async () => {
      const down = new BackendRequestError(
        normalizeApiFailure({ status: 503 }),
      );
      vi.mocked(getOnboardingStatus).mockRejectedValue(down);
      await renderProfile();
      expect(section()).toBeNull();
      expect(rowValue('Email')).toBe('learner@example.com');
      document.body.innerHTML = '';

      vi.mocked(getOnboardingStatus).mockResolvedValue(status(true));
      vi.mocked(getLatestPlacementResult).mockRejectedValue(down);
      await renderProfile();
      expect(
        screen.getByRole('link', { name: /Làm bài xếp trình độ/ }),
      ).toBeInTheDocument();
    });

    it('sends a lost session to sign-in', async () => {
      vi.mocked(getLearningHome).mockResolvedValue(home);
      vi.mocked(getOnboardingStatus).mockRejectedValue(
        new BackendRequestError(normalizeApiFailure({ status: 401 })),
      );
      await expect(LearnerProfilePage()).rejects.toThrow(
        'NEXT_REDIRECT:/sign-in',
      );
    });
  });
});
