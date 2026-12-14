import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LEARNER_AUTH_ERROR_MESSAGES } from '@/features/learner-auth/learner-auth-messages';

import { ReminderOptOutFlow } from './reminder-opt-out-flow';

const TOKEN = 'fake-opt-out-token-aaaaaaaaaaaaaaaaaaaaaaaa';
const PROFILE = '/learn/profile?anchor=nhac-hoc#nhac-hoc';

function open(url: string) {
  window.history.replaceState(null, '', url);
  const replaceState = vi.spyOn(window.history, 'replaceState');
  render(<ReminderOptOutFlow />);
  return replaceState;
}

function respond(status: number) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status }));
}

const click = () =>
  userEvent.setup().click(screen.getByRole('button', { name: 'Tắt nhắc nhở' }));

describe('ReminderOptOutFlow (M5.8, Q480)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('removes the token from the URL and waits for the click', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const replaceState = open(`/reminders/off#token=${TOKEN}`);
    await screen.findByRole('heading', { level: 1, name: 'Tắt nhắc nhở học' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/reminders/off');
    expect(window.location.href).not.toContain(TOKEN);
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('posts the token once and says the app reminder is off too', async () => {
    const fetchSpy = respond(204);
    open(`/reminders/off#token=${TOKEN}`);
    await screen.findByRole('heading', { name: 'Tắt nhắc nhở học' });
    await click();
    const heading = await screen.findByRole('heading', {
      name: 'Đã tắt nhắc nhở học',
    });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(
      screen.getByText(/sẽ tắt khi bạn mở ứng dụng lần tới/u),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Mở Hồ sơ để bật lại' }),
    ).toHaveAttribute('href', PROFILE);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe('/api/reminders/opt-out');
    expect(init?.method).toBe('POST');
    // The page's no-referrer meta would otherwise make the POST send `Origin: null`.
    expect(init?.referrerPolicy).toBe('same-origin');
    expect(JSON.parse(String(init?.body))).toEqual({ token: TOKEN });
  });

  it('shows the invalid link view when the BFF answers 400', async () => {
    respond(400);
    open(`/reminders/off#token=${TOKEN}`);
    await screen.findByRole('heading', { name: 'Tắt nhắc nhở học' });
    await click();
    await screen.findByRole('heading', {
      name: 'Liên kết không còn hiệu lực',
    });
    expect(screen.getByRole('link', { name: 'Mở Hồ sơ' })).toHaveAttribute(
      'href',
      PROFILE,
    );
  });

  it('shows the invalid link view at once without a token, never calling the BFF', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    open('/reminders/off');
    await screen.findByRole('heading', {
      name: 'Liên kết không còn hiệu lực',
    });
    expect(
      screen.queryByRole('button', { name: 'Tắt nhắc nhở' }),
    ).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    [429, LEARNER_AUTH_ERROR_MESSAGES.rateLimited],
    [503, LEARNER_AUTH_ERROR_MESSAGES.generic],
  ])('maps %i to its message and keeps the button', async (status, message) => {
    respond(status);
    open(`/reminders/off#token=${TOKEN}`);
    await screen.findByRole('heading', { name: 'Tắt nhắc nhở học' });
    await click();
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(message),
    );
    expect(
      screen.getByRole('button', { name: 'Tắt nhắc nhở' }),
    ).toBeInTheDocument();
  });

  it('shows the network message when fetch fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    open(`/reminders/off#token=${TOKEN}`);
    await screen.findByRole('heading', { name: 'Tắt nhắc nhở học' });
    await click();
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        LEARNER_AUTH_ERROR_MESSAGES.network,
      ),
    );
  });
});
