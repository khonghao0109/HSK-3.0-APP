/** M7.3 (Q484, Q485, Q487): study reminders scheduled on the phone, and the "app reminds" stamp on the server. */
import { markStudied, onStudied } from '../reminders/studied';
import { REMINDER_DAYS, REMINDER_TIMES, reminderTimes } from '../reminders/reminder-plan';
import { stopReminders, syncReminders } from '../reminders/reminders';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => void mockStore.set(key, value)),
}));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async (_request: unknown) => 'id'),
  setNotificationChannelAsync: jest.fn(async () => null),
  getDevicePushTokenAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
const mockNotifications = jest.requireMock<Record<string, jest.Mock>>('expo-notifications');

const meta = { requestId: 'r', timestamp: '2026-12-12T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
const goal = (over: Partial<{ reminderEnabled: boolean; reminderTime: string | null; dailyMinutes: number }> = {}) => ({
  id: 1,
  targetLevelId: 3,
  targetBand: 3,
  dailyMinutes: 15,
  learningPurpose: 'hsk_exam',
  reminderEnabled: true,
  reminderTime: '19:00',
  startDate: '2026-12-01',
  targetLevel: { id: 3, code: 'HSK3', name: 'HSK 3', minBand: 3, maxBand: 3 },
  ...over,
});

function fakeSession(read: () => Promise<Response>) {
  const calls: { path: string; method: string; body: unknown }[] = [];
  return {
    calls,
    request: jest.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (method === 'GET') return read();
      return ok({ active: true });
    }),
  };
}
const device = (session: ReturnType<typeof fakeSession>) =>
  session.calls.filter((call) => call.path === '/users/me/reminder-device').map((call) => call.body);
const scheduled = () =>
  mockNotifications.scheduleNotificationAsync.mock.calls.map(([request]) => request as { content: { title: string; body: string }; trigger: { date: Date } });

// 2026-12-12 10:00 on the phone's clock.
const NOW = new Date(2026, 11, 12, 10, 0);

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
});

describe('reminderTimes', () => {
  it(`gives ${REMINDER_DAYS} reminders at the chosen time on the phone's clock, today first when still ahead`, () => {
    const times = reminderTimes(NOW, '19:30', false);
    expect(times).toHaveLength(9);
    expect(times[0]).toEqual(new Date(2026, 11, 12, 19, 30));
    expect(times[8]).toEqual(new Date(2026, 11, 20, 19, 30));
  });

  it('starts tomorrow when today\'s time has passed or the learner studied today', () => {
    expect(reminderTimes(NOW, '09:00', false)[0]).toEqual(new Date(2026, 11, 13, 9, 0));
    expect(reminderTimes(NOW, '19:30', true)[0]).toEqual(new Date(2026, 11, 13, 19, 30));
    expect(reminderTimes(NOW, '19:30', true)).toHaveLength(9);
  });

  // The server skips the reminder email for 8 days after a sync (APP_REMINDER_DAYS, study-reminder.reader.ts).
  it.each([false, true])('still has a reminder left 8 days after a sync at any minute of the day (studied today: %s)', (studied) => {
    const short: string[] = [];
    for (const time of REMINDER_TIMES) {
      for (let minute = 0; minute < 24 * 60; minute += 1) {
        const synced = new Date(2026, 11, 12, 0, minute);
        const last = reminderTimes(synced, time, studied).at(-1)!;
        if (last <= new Date(2026, 11, 12 + 8, 0, minute)) short.push(`${time} synced ${synced.toTimeString().slice(0, 5)}`);
      }
    }
    expect(short).toEqual([]);
  });

  it('keeps the time across a month end', () => {
    expect(reminderTimes(new Date(2026, 11, 30, 20, 0), '07:00', false)[1]).toEqual(new Date(2027, 0, 1, 7, 0));
  });
});

describe('syncReminders', () => {
  it('replaces the schedule with 9 reminders in the Q487 words, then says the app reminds', async () => {
    const session = fakeSession(async () => ok(goal({ dailyMinutes: 20 })));
    await expect(syncReminders(session, NOW)).resolves.toBe('scheduled');
    expect(mockNotifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(scheduled()).toHaveLength(9);
    expect(scheduled()[0].content).toMatchObject({ title: 'Đến giờ học rồi', body: 'Dành 20 phút học tiếng Trung hôm nay nhé.' });
    expect(scheduled()[0].trigger.date).toEqual(new Date(2026, 11, 12, 19, 0));
    expect(device(session)).toEqual([{ active: true }]);
    // Q485: nothing about the device leaves the phone.
    expect(mockNotifications.getDevicePushTokenAsync).not.toHaveBeenCalled();
    expect(mockNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('skips today once a lesson was finished on this phone today', async () => {
    await markStudied(NOW);
    const session = fakeSession(async () => ok(goal()));
    await syncReminders(session, NOW);
    expect(scheduled()[0].trigger.date).toEqual(new Date(2026, 11, 13, 19, 0));
  });

  it('clears the schedule and says so when the reminder is off, or no goal', async () => {
    for (const reply of [goal({ reminderEnabled: false, reminderTime: null }), null]) {
      jest.clearAllMocks();
      const session = fakeSession(async () => ok(reply));
      await expect(syncReminders(session, NOW)).resolves.toBe('off');
      expect(mockNotifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
      expect(scheduled()).toEqual([]);
      expect(device(session)).toEqual([{ active: false }]);
    }
  });

  it('clears the schedule and says so without the notification permission (the email goes on, Q485)', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: false });
    const session = fakeSession(async () => ok(goal()));
    await expect(syncReminders(session, NOW)).resolves.toBe('off');
    expect(scheduled()).toEqual([]);
    expect(device(session)).toEqual([{ active: false }]);
  });

  it('leaves the schedule alone when the goal cannot be read (offline)', async () => {
    const session = fakeSession(async () => {
      throw new TypeError('Network request failed');
    });
    await expect(syncReminders(session, NOW)).rejects.toThrow();
    expect(mockNotifications.cancelAllScheduledNotificationsAsync).not.toHaveBeenCalled();
    expect(device(session)).toEqual([]);
  });

  it('runs every caller one at a time: a second sync starts after the first has told the server', async () => {
    let release: () => void = () => undefined;
    const slow = fakeSession(() => new Promise((resolve) => (release = () => resolve(ok(goal({ reminderTime: '19:00' }))))));
    const first = syncReminders(slow, NOW);
    const fast = fakeSession(async () => ok(goal({ reminderTime: '21:00' })));
    const second = syncReminders(fast, NOW);
    const stop = stopReminders(fast);
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(fast.request).not.toHaveBeenCalled();
    release();
    await Promise.all([first, second, stop]);
    const order = mockNotifications.cancelAllScheduledNotificationsAsync.mock.invocationCallOrder;
    const lastFirstSchedule = mockNotifications.scheduleNotificationAsync.mock.invocationCallOrder[8];
    expect(order[1]).toBeGreaterThan(lastFirstSchedule);
    expect(device(slow)).toEqual([{ active: true }]);
    expect(device(fast)).toEqual([{ active: true }, { active: false }]);
  });
});

describe('stopReminders (sign-out)', () => {
  it('says the app stopped first, then clears the schedule and the reminders already shown', async () => {
    const order: string[] = [];
    const session = {
      request: jest.fn(async (path: string) => {
        order.push(path);
        return ok({ active: false });
      }),
    };
    mockNotifications.cancelAllScheduledNotificationsAsync.mockImplementationOnce(async () => void order.push('cancel'));
    await stopReminders(session);
    expect(order).toEqual(['/users/me/reminder-device', 'cancel']);
    expect(mockNotifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
  });

  it('still clears the schedule when the server cannot be reached', async () => {
    const session = { request: jest.fn(async () => Promise.reject(new TypeError('Network request failed'))) };
    await expect(stopReminders(session)).resolves.toBeUndefined();
    expect(mockNotifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
  });
});

describe('markStudied', () => {
  it('tells the listeners, so the schedule is redone', async () => {
    const heard = jest.fn();
    const off = onStudied(heard);
    await markStudied(NOW);
    off();
    await markStudied(NOW);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
