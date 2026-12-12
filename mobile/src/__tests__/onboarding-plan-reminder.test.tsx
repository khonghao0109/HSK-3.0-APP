import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingPlanScreen from '../app/onboarding/plan';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { goalView } from '../../test-support/profile-fixtures';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  setNotificationChannelAsync: jest.fn(async () => null),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));
const notifications = jest.requireMock<Record<string, jest.Mock>>('expo-notifications');

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const levels = [{ id: 3, name: 'HSK 3', orderIndex: 3, code: 'HSK3', minBand: 3, maxBand: 3 }];
const status = { hasActiveGoal: true, hasActiveLearningPlan: true, hasUsableLearningPlan: true, hasCompletedPlacement: true, placementAvailable: false, nextStep: 'ready' };

function server() {
  const calls: { method: string; path: string; body: unknown }[] = [];
  let saved: Parameters<typeof goalView>[0] | null = null;
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    calls.push({ method, path, body });
    if (method === 'GET' && path === '/onboarding/goals/current') return ok(saved && goalView(saved));
    if (method === 'GET' && path === '/levels') return ok(levels);
    if (method === 'POST' && path === '/onboarding/goals') {
      saved = { reminderEnabled: body!.reminderEnabled as boolean, reminderTime: (body!.reminderTime as string) ?? null, dailyMinutes: body!.dailyMinutes as number };
      return ok({}, 201);
    }
    if (method === 'POST' && path === '/learning-plans') return ok({}, 201);
    if (method === 'GET' && path === '/onboarding/status') return ok(status);
    if (method === 'PUT' && path === '/users/me/reminder-device') return ok({ active: body!.active });
    throw new Error(`unexpected ${method} ${path}`);
  });
  const session: AuthSession = {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    request,
    logout: jest.fn(),
  };
  return { session, calls };
}
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const flush = () => act(async () => undefined);
async function show() {
  const api = server();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={api.session}>
        <OnboardingPlanScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
  return api;
}
const submit = async () => {
  await fireEvent.press(screen.getAllByRole('button', { name: 'Tiếp tục' })[0]);
  await flush();
};

beforeEach(() => jest.clearAllMocks());

// Q491: the reminder line names this phone and the chosen time.
describe('onboarding plan reminder (M7.3)', () => {
  it('says the phone reminds at the chosen time', async () => {
    await show();
    expect(await screen.findByText('Chúng tôi sẽ nhắc bạn qua thông báo trên máy này lúc 19:00.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '07:00' }));
    expect(await screen.findByText('Chúng tôi sẽ nhắc bạn qua thông báo trên máy này lúc 07:00.')).toBeTruthy();
    expect(screen.queryByText(/qua email/)).toBeNull();
  });

  it('with the reminder on, explains and asks for the permission after saving, schedules it, then goes on (Q486)', async () => {
    const api = await show();
    await submit();
    const dialog = screen.getByTestId('reminder-why-dialog');
    expect(within(dialog).getByText('Hán Lộ cần quyền thông báo để nhắc bạn học lúc 19:00 mỗi ngày. Bạn có thể tắt bất cứ lúc nào ở Hồ sơ.')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    notifications.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    await fireEvent.press(within(dialog).getByRole('button', { name: 'Tiếp tục' }));
    await flush();
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(api.calls.filter((call) => call.path === '/users/me/reminder-device').map((call) => call.body)).toEqual([{ active: true }]);
    expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(9);
    expect(router.replace).toHaveBeenCalledWith('/home');
    notifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  });

  it('with the reminder off, asks nothing and says the app does not remind', async () => {
    const api = await show();
    await fireEvent(screen.getByRole('switch', { name: 'Nhận nhắc nhở học tập' }), 'valueChange', false);
    await submit();
    expect(screen.queryByTestId('reminder-why-dialog')).toBeNull();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(api.calls.filter((call) => call.path === '/users/me/reminder-device').map((call) => call.body)).toEqual([{ active: false }]);
    expect(router.replace).toHaveBeenCalledWith('/home');
  });
});
