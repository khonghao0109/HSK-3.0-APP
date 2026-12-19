import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDING_ERROR_MESSAGES } from './onboarding-messages';
import { OnboardingPlanForm } from './onboarding-plan-form';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

describe('OnboardingPlanForm', () => {
  beforeEach(() => {
    replace.mockReset();
    vi.restoreAllMocks();
  });

  it('updates tip text dynamically when changing daily minutes', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    // Initial tip for 15 minutes
    expect(
      screen.getByText(/Học 15 phút mỗi ngày giúp bạn nhớ lâu hơn/),
    ).toBeInTheDocument();

    // Select 10 minutes
    const min10Radio = screen.getByRole('radio', { name: /10/ });
    await user.click(min10Radio);
    expect(
      screen.getByText(/Học 10 phút mỗi ngày là khởi đầu nhẹ nhàng/),
    ).toBeInTheDocument();

    // Select 30 minutes
    const min30Radio = screen.getByRole('radio', { name: /30/ });
    await user.click(min30Radio);
    expect(
      screen.getByText(/Học 30 phút mỗi ngày giúp bạn tăng tốc/),
    ).toBeInTheDocument();
  });

  it('submits reminderTime: null when switch is toggled off and uses local startDate', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ success: true }, { status: 200 }));

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    // Toggle reminder switch off
    const switchInput = screen.getByRole('switch', {
      name: /Nhận nhắc nhở học tập/i,
    });
    expect(switchInput).toBeChecked();
    await user.click(switchInput);
    expect(switchInput).not.toBeChecked();

    const submitBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    await user.click(submitBtn);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const firstCall = fetchSpy.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [, init] = firstCall!;
    const sentBody = JSON.parse(init?.body as string);

    expect(sentBody).toEqual({
      learningPurpose: 'communication',
      targetBand: 3,
      dailyMinutes: 15,
      reminderEnabled: false,
      reminderTime: null,
      // Exact local-date value is asserted in the fake-timer test below.
      startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/learn');
    });
  });

  it('prevents double submit on double click and calls fetch only once', async () => {
    let resolveFetch: (val: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockReturnValue(pendingPromise);

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const submitBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(submitBtn).toBeDisabled();
    expect(submitBtn).toHaveAttribute('aria-busy', 'true');
    expect(submitBtn).toHaveTextContent('Đang lưu…');

    resolveFetch!(Response.json({ success: true }, { status: 200 }));

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/learn');
    });
  });

  it('handles content_unavailable error with error message and link to select another level', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'content_unavailable' } },
        { status: 409 },
      ),
    );

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={2}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const submitBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    await user.click(submitBtn);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      ONBOARDING_ERROR_MESSAGES.contentUnavailable,
    );
    const changeLink = screen.getByRole('link', {
      name: ONBOARDING_ERROR_MESSAGES.changeLevelLinkText,
    });
    expect(changeLink).toHaveAttribute(
      'href',
      '/onboarding/goal?purpose=communication&band=2&notice=content_unavailable',
    );
  });

  it('handles level_unavailable error with error message and link to select another level', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'level_unavailable' } },
        { status: 409 },
      ),
    );

    render(
      <OnboardingPlanForm
        purpose="work"
        band={5}
        initialDailyMinutes={10}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const submitBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    await user.click(submitBtn);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(ONBOARDING_ERROR_MESSAGES.levelUnavailable);
    const changeLink = screen.getByRole('link', {
      name: ONBOARDING_ERROR_MESSAGES.changeLevelLinkText,
    });
    expect(changeLink).toHaveAttribute(
      'href',
      '/onboarding/goal?purpose=work&band=5',
    );
  });

  it('links level_unavailable to the goal page without notice while content_unavailable keeps notice', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        Response.json(
          { success: false, error: { kind: 'level_unavailable' } },
          { status: 409 },
        ),
      );

    const { unmount } = render(
      <OnboardingPlanForm
        purpose="hsk_exam"
        band={7}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const levelLink = screen.getByRole('link', {
      name: ONBOARDING_ERROR_MESSAGES.changeLevelLinkText,
    });
    expect(levelLink.getAttribute('href')).toBe(
      '/onboarding/goal?purpose=hsk_exam&band=7',
    );
    expect(levelLink.getAttribute('href')).not.toContain('notice');
    unmount();

    fetchSpy.mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'content_unavailable' } },
        { status: 409 },
      ),
    );
    render(
      <OnboardingPlanForm
        purpose="hsk_exam"
        band={7}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const contentLink = screen.getByRole('link', {
      name: ONBOARDING_ERROR_MESSAGES.changeLevelLinkText,
    });
    expect(contentLink.getAttribute('href')).toBe(
      '/onboarding/goal?purpose=hsk_exam&band=7&notice=content_unavailable',
    );
  });

  it('shows the generic error message when the BFF responds 503', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'upstream_unavailable' } },
        { status: 503 },
      ),
    );

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(ONBOARDING_ERROR_MESSAGES.generic);
    expect(replace).not.toHaveBeenCalled();
  });

  it('submits the selected reminderTime with reminderEnabled true when reminder is on', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ success: true }, { status: 200 }));

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Giờ học mỗi ngày' }),
      '07:00',
    );
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    const sentBody = JSON.parse(init?.body as string);
    expect(sentBody.reminderEnabled).toBe(true);
    expect(sentBody.reminderTime).toBe('07:00');
  });

  it('Q464: the reminder line says the email comes at the chosen time', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );
    const line = () => document.getElementById('remind-desc')?.textContent;
    expect(line()).toBe('Chúng tôi sẽ nhắc bạn học qua email lúc 19:00.');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Giờ học mỗi ngày' }),
      '07:00',
    );
    expect(line()).toBe('Chúng tôi sẽ nhắc bạn học qua email lúc 07:00.');
    expect(screen.queryByText(/khi tính năng ra mắt/)).toBeNull();
  });

  it('posts JSON to the onboarding complete BFF route with the local startDate', async () => {
    // TZ is pinned to Asia/Ho_Chi_Minh (UTC+7) in vitest.config.ts, so local
    // 00:30 falls on the previous UTC day and a toISOString() regression fails.
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 9, 5, 0, 30));
      expect(new Date().toISOString().slice(0, 10)).not.toBe('2026-10-05');
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(Response.json({ success: true }, { status: 200 }));

      render(
        <OnboardingPlanForm
          purpose="communication"
          band={3}
          initialDailyMinutes={15}
          initialReminderEnabled={true}
          initialReminderTime="19:00"
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(url).toBe('/api/learner/onboarding/complete');
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('content-type')).toBe(
        'application/json',
      );
      const sentBody = JSON.parse(init?.body as string);
      expect(sentBody.startDate).toBe('2026-10-05');
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles conflict error with conflict message', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'conflict' } },
        { status: 409 },
      ),
    );

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const submitBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    await user.click(submitBtn);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(ONBOARDING_ERROR_MESSAGES.conflict);
  });

  it('redirects to /sign-in on 401 error', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'session_expired' } },
        { status: 401 },
      ),
    );

    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const submitBtn = screen.getByRole('button', { name: 'Tiếp tục' });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/sign-in');
    });
  });

  it('handles rate limited 429 and network error', async () => {
    const user = userEvent.setup();
    // 1. Rate limited
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        Response.json(
          { success: false, error: { kind: 'rate_limited' } },
          { status: 429 },
        ),
      );

    const { unmount } = render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      ONBOARDING_ERROR_MESSAGES.rateLimited,
    );
    unmount();

    // 2. Network error
    fetchSpy.mockRejectedValue(new Error('Network error'));
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      ONBOARDING_ERROR_MESSAGES.network,
    );
  });

  it('web nav (Q81, Q362): step 3/5 with a single readable label and three done ticks', () => {
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const nav = document.querySelector<HTMLElement>('.obw-nav')!;
    expect(nav).toHaveClass('w-only');
    const count = within(nav).getByText('3/5');
    expect(count).toHaveAttribute('aria-label', 'Bước 3 trên 5');
    expect(count).toHaveAttribute('aria-current', 'step');
    // One readable label only: the ticks are decorative and no `sr-only`
    // sentence repeats it.
    expect(nav.querySelectorAll('.sr-only')).toHaveLength(0);
    expect(within(nav).queryByText('Bước 3 trên 5')).toBeNull();

    const ticks = nav.querySelectorAll('.obw-steps ol li');
    expect(ticks).toHaveLength(5);
    expect(ticks[2]).toHaveClass('is-done');
    expect(ticks[3]).not.toHaveClass('is-done');
    expect(nav.querySelector('.obw-steps ol')).toHaveAttribute(
      'aria-hidden',
      'true',
    );

    // Back goes to the goal page with the same selection (Q8/Q9 behaviour).
    expect(within(nav).getByRole('link', { name: 'Quay lại' })).toHaveAttribute(
      'href',
      '/onboarding/goal?purpose=communication&band=3',
    );
    expect(within(nav).getByRole('link', { name: 'Hán Lộ' })).toHaveAttribute(
      'href',
      '/learn',
    );
  });

  it('Q362: back goes to the course step when a textbook course skipped the goal', () => {
    render(
      <OnboardingPlanForm
        purpose="hsk_exam"
        band={1}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
        course="HSK2_TEXTBOOK"
      />,
    );
    const nav = document.querySelector<HTMLElement>('.obw-nav')!;
    expect(within(nav).getByRole('link', { name: 'Quay lại' })).toHaveAttribute(
      'href',
      '/onboarding/course',
    );
    expect(
      within(document.querySelector<HTMLElement>('.ob__top')!).getByRole(
        'link',
        { name: 'Quay lại' },
      ),
    ).toHaveAttribute('href', '/onboarding/course');
  });

  it('keeps one copy of the three minute radios and the reminder switch', () => {
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    expect(
      within(
        screen.getByRole('radiogroup', { name: 'Số phút mỗi ngày' }),
      ).getAllByRole('radio'),
    ).toHaveLength(3);
    // The web layout restyles the same buttons; it never adds a native input.
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(3);
    expect(document.querySelectorAll('[role="switch"]')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Tiếp tục' })).toHaveLength(1);
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
  });

  it('web summary panel mirrors the live plan selection (Q8/Q11)', async () => {
    const user = userEvent.setup();
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
      />,
    );

    const panel = document.querySelector<HTMLElement>('.obw-summary__panel')!;
    expect(panel).toHaveClass('w-only');
    expect(document.getElementById('sum-goal')).toHaveTextContent('Giao tiếp');
    expect(document.getElementById('sum-level')).toHaveTextContent('HSK 3');
    expect(document.getElementById('sum-min')).toHaveTextContent('15 phút');
    expect(document.getElementById('sum-time')).toHaveTextContent('19:00');
    expect(document.getElementById('sum-remind')).toHaveTextContent('Bật');

    await user.click(screen.getByRole('radio', { name: /30/ }));
    expect(document.getElementById('sum-min')).toHaveTextContent('30 phút');

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Giờ học mỗi ngày' }),
      '07:00',
    );
    expect(document.getElementById('sum-time')).toHaveTextContent('07:00');

    // Q11: turning the reminder off keeps the time visible in the panel but
    // the payload sends `reminderTime: null` (covered above).
    await user.click(
      screen.getByRole('switch', { name: /Nhận nhắc nhở học tập/i }),
    );
    expect(document.getElementById('sum-remind')).toHaveTextContent('Tắt');
    expect(document.getElementById('sum-time')).toHaveTextContent('07:00');

    // The tip of the web layout follows the selected minutes the same way.
    expect(document.getElementById('tip')).toHaveTextContent(
      'Học 30 phút mỗi ngày giúp bạn tăng tốc',
    );
  });

  it('goes to the placement step only when the page asks for it (M2.3b)', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ success: true }, { status: 200 }),
    );
    render(
      <OnboardingPlanForm
        purpose="communication"
        band={3}
        initialDailyMinutes={15}
        initialReminderEnabled={true}
        initialReminderTime="19:00"
        nextHref="/onboarding/placement"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/onboarding/placement'),
    );
  });
});
