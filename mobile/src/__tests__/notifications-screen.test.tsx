/** M7.3 Hồ sơ › "Tùy chọn thông báo": the "Nhắc học" switch and time (F3, Q468), the permission (Q486), Q487 words. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NotificationsScreen from '../app/notifications';
import { useNotificationAccess } from '../reminders/use-notification-access';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { fail, fakeSession, profileServer } from '../../test-support/profile-fixtures';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
}));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
const notifications = jest.requireMock<Record<string, jest.Mock>>('expo-notifications');
const granted = { granted: true, canAskAgain: true, status: 'granted' };
const undetermined = { granted: false, canAskAgain: true, status: 'undetermined' };
const refused = { granted: false, canAskAgain: false, status: 'denied' };

const WHY = 'Hán Lộ cần quyền thông báo để nhắc bạn học lúc 19:00 mỗi ngày. Bạn có thể tắt bất cứ lúc nào ở Hồ sơ.';
const DENIED = 'Thông báo đang bị tắt trong cài đặt của máy.';
const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flush = () => act(async () => undefined);

async function show(goal?: NonNullable<Parameters<typeof profileServer>[1]>['goal'], permission = granted, reply?: Parameters<typeof profileServer>[0]) {
  notifications.getPermissionsAsync.mockResolvedValue(permission);
  const server = profileServer(reply, { goal });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={fakeSession(server.request)}>
        <NotificationsScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
  return server;
}
const toggle = async () => {
  await fireEvent(screen.getByRole('switch', { name: 'Nhắc học' }), 'valueChange', !screen.getByRole('switch', { name: 'Nhắc học' }).props.value);
  await flush();
};
const press = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await flush();
};

beforeEach(() => jest.clearAllMocks());

describe('Tùy chọn thông báo', () => {
  it('shows "Nhắc học" as saved: on, at its time, with notifications allowed', async () => {
    await show({ reminderEnabled: true, reminderTime: '20:00', dailyMinutes: 15 });
    expect(screen.getByRole('header', { name: 'Tùy chọn thông báo' })).toBeTruthy();
    expect(screen.getByText('Nhắc bạn học đúng giờ đã chọn')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Nhắc học' }).props.value).toBe(true);
    expect(screen.getByRole('radio', { name: '20:00', checked: true })).toBeTruthy();
    expect(screen.queryByText(DENIED)).toBeNull();
  });

  it('explains first, then asks the system, then saves the reminder and schedules it (Q486)', async () => {
    const server = await show({ reminderEnabled: false, reminderTime: null, dailyMinutes: 15 }, undetermined);
    notifications.requestPermissionsAsync.mockResolvedValueOnce(granted);
    await toggle();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.queryByText(DENIED)).toBeNull(); // not asked yet: nothing is "off"
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    await press('Tiếp tục');
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(server.of('PUT', '/onboarding/goals/current/reminder').map((call) => call.body)).toEqual([{ reminderEnabled: true, reminderTime: '19:00' }]);
    expect(server.of('PUT', '/users/me/reminder-device').map((call) => call.body)).toEqual([{ active: true }]);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(9);
    expect(screen.queryByText(DENIED)).toBeNull();
  });

  it('"Để sau" asks nothing more, keeps the reminder on for the email and says notifications are off', async () => {
    const server = await show({ reminderEnabled: false, reminderTime: null, dailyMinutes: 15 }, undetermined);
    await toggle();
    await press('Để sau');
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(server.of('PUT', '/onboarding/goals/current/reminder').map((call) => call.body)).toEqual([{ reminderEnabled: true, reminderTime: '19:00' }]);
    expect(server.of('PUT', '/users/me/reminder-device').map((call) => call.body)).toEqual([{ active: false }]);
    // Never asked, so nothing is off in the settings (iOS lists no switch for it yet).
    expect(screen.queryByText(DENIED)).toBeNull();
  });

  it('refused by the system: says so and opens the settings', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await show({ reminderEnabled: true, reminderTime: '19:00', dailyMinutes: 15 }, refused);
    expect(screen.getByText(DENIED)).toBeTruthy();
    await press('Mở cài đặt');
    expect(openSettings).toHaveBeenCalledTimes(1);
    openSettings.mockRestore();
  });

  it('turning it off clears the schedule and tells the server, so the email goes back', async () => {
    const server = await show();
    await toggle();
    expect(server.of('PUT', '/onboarding/goals/current/reminder').map((call) => call.body)).toEqual([{ reminderEnabled: false }]);
    expect(server.of('PUT', '/users/me/reminder-device').map((call) => call.body)).toEqual([{ active: false }]);
    expect(notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('another time does not ask again: only turning it on does (Q486)', async () => {
    const server = await show({ reminderEnabled: true, reminderTime: '19:00', dailyMinutes: 15 }, undetermined);
    await fireEvent.press(screen.getByRole('radio', { name: '21:00' }));
    await flush();
    expect(screen.queryByText(WHY.replace('19:00', '21:00'))).toBeNull();
    expect(server.of('PUT', '/onboarding/goals/current/reminder').map((call) => call.body)).toEqual([{ reminderEnabled: true, reminderTime: '21:00' }]);
  });

  it('another time saves and schedules at that time', async () => {
    const server = await show();
    await fireEvent.press(screen.getByRole('radio', { name: '07:00' }));
    await flush();
    expect(server.of('PUT', '/onboarding/goals/current/reminder').map((call) => call.body)).toEqual([{ reminderEnabled: true, reminderTime: '07:00' }]);
    const [first] = notifications.scheduleNotificationAsync.mock.calls[0] as [{ trigger: { date: Date } }];
    expect(first.trigger.date.getHours()).toBe(7);
  });

  it.each([
    ['refused', () => fail(503, 'SERVICE_UNAVAILABLE'), 'Chưa lưu được lựa chọn. Thử lại sau ít phút.'],
    ['offline', () => new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('a save that fails (%s) puts the time back and does not call it a failed read', async (_name, answer, text) => {
    await show({ reminderEnabled: true, reminderTime: '19:00', dailyMinutes: 15 }, granted, (call) => (call.method === 'PUT' ? answer() : undefined));
    await fireEvent.press(screen.getByRole('radio', { name: '07:00' }));
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('radio', { name: '19:00', checked: true })).toBeTruthy();
  });

  it('asks the system once, even when the switch is turned on twice while the explanation is up (M7.5a N2)', async () => {
    await show({ reminderEnabled: false, reminderTime: null, dailyMinutes: 15 }, undetermined);
    notifications.requestPermissionsAsync.mockResolvedValue(granted);
    await toggle();
    await fireEvent(screen.getByRole('switch', { name: 'Nhắc học' }), 'valueChange', true);
    await flush();
    await press('Tiếp tục');
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});

// M7.5a N2: two asks at once (a double tap anywhere) share one explanation and one system dialog.
describe('useNotificationAccess', () => {
  it('asks once for two overlapping requests', async () => {
    notifications.getPermissionsAsync.mockResolvedValue(undetermined);
    notifications.requestPermissionsAsync.mockResolvedValue(granted);
    let ask: (time: string) => Promise<boolean> = async () => false;
    function Probe() {
      const access = useNotificationAccess();
      ask = access.ask;
      return access.explanation;
    }
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <Probe />
      </SafeAreaProvider>,
    );
    let first: Promise<boolean> = Promise.resolve(false);
    let second: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      first = ask('19:00');
      second = ask('19:00');
    });
    expect(screen.getAllByTestId('reminder-why-dialog')).toHaveLength(1);
    await press('Tiếp tục');
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });
});
