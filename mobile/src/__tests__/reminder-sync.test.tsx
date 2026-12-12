/** M7.3: the schedule is redone on start, back to the foreground (at most hourly), after a lesson; cleared signed out. */
import { act, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AppState } from 'react-native';

import type { AuthSession, SessionStatus } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { ReminderSync } from '../reminders/reminder-sync';
import { markStudied } from '../reminders/studied';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => undefined) }));
const mockSync = jest.fn(async (_session: unknown) => 'scheduled' as const);
jest.mock('../reminders/reminders', () => ({
  ...jest.requireActual('../reminders/reminders'),
  syncReminders: (session: unknown) => mockSync(session),
}));
let mockTap: (() => void) | null = null;
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  addNotificationResponseReceivedListener: jest.fn((listener: () => void) => {
    mockTap = listener;
    return { remove: jest.fn() };
  }),
}));
const notifications = jest.requireMock<Record<string, jest.Mock>>('expo-notifications');

let appState: ((state: string) => void) | null = null;
jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: string) => void) => {
  appState = listener;
  return { remove: jest.fn() };
}) as never);

function sessionWith(initial: SessionStatus) {
  let status = initial;
  const listeners = new Set<() => void>();
  const session: AuthSession = {
    getStatus: () => status,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    restore: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    request: jest.fn(),
    logout: jest.fn(),
  };
  const set = (next: SessionStatus) =>
    act(async () => {
      status = next;
      listeners.forEach((listener) => listener());
    });
  return { session, set };
}
const show = async (session: AuthSession) => {
  await render(
    <SessionProvider session={session}>
      <ReminderSync />
    </SessionProvider>,
  );
  await act(async () => undefined);
};
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-12T03:00:00Z'), doNotFake: ['nextTick', 'setImmediate'] });
});
afterEach(() => jest.useRealTimers());

describe('ReminderSync', () => {
  it('syncs once signed in, again back in the foreground only after an hour', async () => {
    const { session } = sessionWith('signed-in');
    await show(session);
    expect(mockSync).toHaveBeenCalledTimes(1);
    await act(async () => appState?.('active'));
    expect(mockSync).toHaveBeenCalledTimes(1);
    jest.setSystemTime(Date.now() + HOUR);
    await act(async () => appState?.('active'));
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it('syncs right after a lesson is finished on the phone', async () => {
    const { session } = sessionWith('signed-in');
    await show(session);
    await act(async () => markStudied());
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it('clears the schedule and the reminders already shown when signed out or expired, and does not sync', async () => {
    const { session, set } = sessionWith('signed-in');
    await show(session);
    await set('signed-out');
    expect(notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
    await set('expired');
    expect(notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(2);
    expect(notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(2);
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it('syncs before the session is restored (a cold start on a deep link), once, and again after a new sign-in', async () => {
    const { session, set } = sessionWith('unknown');
    await show(session);
    expect(mockSync).toHaveBeenCalledTimes(1);
    await set('signed-in');
    expect(mockSync).toHaveBeenCalledTimes(1);
    await set('signed-out');
    await set('signed-in');
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it('a tap on a reminder opens the learning home', async () => {
    const { session } = sessionWith('signed-in');
    await show(session);
    await act(async () => mockTap?.());
    expect(router.navigate).toHaveBeenCalledWith('/home');
  });

  // '/' restores the session: a learner still signed in goes on to the home, the others to welcome.
  it.each(['signed-out', 'expired', 'unknown'] as const)('a tap while the session is %s opens the first screen', async (status) => {
    const { session, set } = sessionWith('signed-in');
    await show(session);
    await set(status);
    await act(async () => mockTap?.());
    expect(jest.mocked(router.navigate).mock.calls).toEqual([['/']]);
  });
});
