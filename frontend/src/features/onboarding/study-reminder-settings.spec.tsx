import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StudyReminderSettings } from './study-reminder-settings';

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const goToConsent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/learner-session-failure', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/lib/api/learner-session-failure')
  >()),
  goToConsent: () => goToConsent(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  router.replace.mockClear();
  goToConsent.mockReset();
});

function saved(reminderEnabled: boolean, reminderTime: string | null) {
  return Response.json({
    success: true,
    data: { reminderEnabled, reminderTime },
  });
}

function bodyOf(spy: ReturnType<typeof vi.spyOn>, call = 0): unknown {
  const [url, init] = (spy.mock.calls[call] ?? []) as [string, RequestInit?];
  expect(url).toBe('/api/learner/study-reminder');
  expect(init?.method).toBe('PUT');
  return JSON.parse(String(init?.body));
}

describe('StudyReminderSettings (F3, Q468: mẫu web/notifications.html "Nhắc học")', () => {
  it('shows the "Nhắc học" switch with its hint and the saved time', () => {
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '20:00' }}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Nhắc học' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription('Nhắc bạn học đúng giờ đã chọn');
    const time = screen.getByRole('combobox', { name: 'Giờ nhắc học' });
    expect(time).toHaveValue('20:00');
    expect(time).toBeEnabled();
  });

  it('keeps a saved time that is not one of the plan screen options', () => {
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '07:30' }}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Giờ nhắc học' })).toHaveValue(
      '07:30',
    );
  });

  it('turns the reminder off with only the switch, then on again with the chosen time', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(saved(false, null))
      .mockResolvedValueOnce(saved(true, '20:00'));
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '20:00' }}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Nhắc học' });
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toHaveAttribute('aria-busy'));
    expect(bodyOf(spy)).toEqual({ reminderEnabled: false });
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByRole('combobox', { name: 'Giờ nhắc học' }),
    ).toBeDisabled();

    fireEvent.click(toggle);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(toggle).not.toHaveAttribute('aria-busy'));
    expect(bodyOf(spy, 1)).toEqual({
      reminderEnabled: true,
      reminderTime: '20:00',
    });
    expect(toggle).toBeChecked();
  });

  it('saves a new time while the reminder is on', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(saved(true, '06:30'));
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '20:00' }}
      />,
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Giờ nhắc học' }), {
      target: { value: '06:30' },
    });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(bodyOf(spy)).toEqual({
      reminderEnabled: true,
      reminderTime: '06:30',
    });
  });

  it('turns on with the default time when none was saved', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(saved(true, '19:00'));
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: false, reminderTime: null }}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Nhắc học' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(bodyOf(spy)).toEqual({
      reminderEnabled: true,
      reminderTime: '19:00',
    });
  });

  it('goes back to the saved state and says why when saving fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 503 }),
    );
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '20:00' }}
      />,
    );
    const toggle = screen.getByRole('switch', { name: 'Nhắc học' });
    fireEvent.click(toggle);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
    );
    expect(toggle).toBeChecked();
  });

  it('sends a learner whose session ended back to sign-in, then here', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 401 }),
    );
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '20:00' }}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Nhắc học' }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        '/sign-in?next=/learn/profile&anchor=nhac-hoc',
      ),
    );
  });

  it('sends a learner who must accept the terms again to /consent, saving nothing (R8)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(
        { success: false, error: { kind: 'consent_required' } },
        { status: 403, headers: { 'x-hsk-consent': 'required' } },
      ),
    );
    render(
      <StudyReminderSettings
        initial={{ reminderEnabled: true, reminderTime: '20:00' }}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Nhắc học' }));
    await waitFor(() => expect(goToConsent).toHaveBeenCalledOnce());
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
