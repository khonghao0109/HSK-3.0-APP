import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

import ConsentScreen from '../app/consent';
import LearnPathScreen from '../app/learn';
import SignInScreen from '../app/sign-in';
import { requestJson, ContractError } from '../api/client';
import { parseLearningHome } from '../api/learning-contract';
import { getConsentGate } from '../auth/app-session';
import { ApiError, NetworkError, type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { useResource } from '../learn/use-resource';
import { ScreenState, STATE_TEXT, StaleBanner } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';
import { semantic } from '../theme/tokens';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), canGoBack: () => true, canDismiss: () => false },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-02T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
type Handler = (path: string, init?: RequestInit) => Response | Promise<Response>;

function fakeSession(handler: Handler): AuthSession {
  return {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(async () => undefined),
    register: jest.fn(async () => undefined),
    request: jest.fn(async (path: string, init?: RequestInit) => handler(path, init)),
    logout: jest.fn(),
  };
}
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (session: AuthSession) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider session={session}>{children}</SessionProvider>
      </SafeAreaProvider>
    );
  };

beforeEach(() => {
  // Reset the app-wide gate: open it and accept, which also clears a dead end.
  const gate = getConsentGate();
  gate.onConsentRequired();
  gate.closed('accepted');
  jest.clearAllMocks();
});

const home = {
  nextStep: 'ready',
  greetingName: null,
  dailyGoal: { targetMinutes: 20, minutesToday: 5 },
  streakDays: 3,
  continueLesson: null,
  currentCourse: null,
};

describe('response contracts', () => {
  it('accepts a home payload that matches the OpenAPI shape', async () => {
    const session = fakeSession(() => ok(home));
    await expect(requestJson(session, '/learning/home', parseLearningHome)).resolves.toMatchObject({ streakDays: 3 });
  });

  it('rejects a payload with a missing or wrong field instead of guessing', async () => {
    const session = fakeSession(() => ok({ ...home, streakDays: 'three' }));
    await expect(requestJson(session, '/learning/home', parseLearningHome)).rejects.toBeInstanceOf(ContractError);
  });
});

describe('useResource', () => {
  afterEach(() => jest.restoreAllMocks());

  it('keeps the data on screen when a reload goes offline', async () => {
    let fail = false;
    const session = fakeSession(() => ok(home));
    const load = jest.fn(async () => {
      if (fail) throw new NetworkError();
      return 'data';
    });
    const { result } = await renderHook(() => useResource(load), { wrapper: wrap(session) });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    fail = true;
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('offline'));
    expect(result.current.data).toBe('data');
  });

  it.each([
    ['error', new Error('boom'), STATE_TEXT.error],
    ['offline', new NetworkError(), STATE_TEXT.offline],
  ] as const)('reads a repeated %s out again after "Thử lại", on every ScreenState', async (_kind, failure, text) => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const session = fakeSession(() => ok(home));
    function Screen() {
      const { status, retry } = useResource(async () => {
        throw failure;
      });
      return <ScreenState status={status} onRetry={retry} />;
    }
    await render(<Screen />, { wrapper: wrap(session) });
    await screen.findByText(text);
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Thử lại' })));
    await screen.findByText(text);
    expect(say.mock.calls.filter(([said]) => said === text)).toHaveLength(2);
  });

  it('reads a repeated failure out again on the banner over stale data', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const session = fakeSession(() => ok(home));
    let fail = false;
    function Screen() {
      const { data, status, retry } = useResource(async () => {
        if (fail) throw new NetworkError();
        return 'data';
      });
      // The pull to refresh of a real screen: a reload while the data is shown.
      return data ? <><Text onPress={retry}>{data}</Text><StaleBanner status={status} onRetry={retry} /></> : null;
    }
    await render(<Screen />, { wrapper: wrap(session) });
    fail = true;
    await act(async () => void fireEvent.press(await screen.findByText('data')));
    await screen.findByText(STATE_TEXT.offline);
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Thử lại' })));
    await screen.findByText(STATE_TEXT.offline);
    expect(screen.getByText('data')).toBeTruthy();
    expect(say.mock.calls.filter(([said]) => said === STATE_TEXT.offline)).toHaveLength(2);
  });

  it('sends a 403 CONSENT_REQUIRED to the consent screen once', async () => {
    const session = fakeSession(() => ok(home));
    const load = async () => {
      throw new ApiError(403, 'CONSENT_REQUIRED');
    };
    await renderHook(() => [useResource(load), useResource(load)], { wrapper: wrap(session) });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/consent'));
    expect(router.push).toHaveBeenCalledTimes(1);
  });
});

const blocked = {
  documents: [
    { type: 'terms', status: 'blocked', version: '2.0', sha256: 'a'.repeat(64), effectiveAt: '2026-10-19T00:00:00Z', deadline: null },
    { type: 'privacy', status: 'accepted', version: '2.0', sha256: 'b'.repeat(64), effectiveAt: null, deadline: null },
  ],
  optional: [],
};

describe('after the consent screen closes', () => {
  it('reloads the waiting screen instead of spinning forever', async () => {
    const session = fakeSession(() => ok(home));
    let calls = 0;
    const load = async () => {
      calls += 1;
      if (calls === 1) throw new ApiError(403, 'CONSENT_REQUIRED');
      return 'data';
    };
    const { result } = await renderHook(() => useResource(load), { wrapper: wrap(session) });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/consent'));
    await act(async () => getConsentGate().closed('accepted'));
    await waitFor(() => expect(result.current.data).toBe('data'));
  });
});

describe('consent screen', () => {
  it('requires the tick, accepts the due version and goes back', async () => {
    const calls: { path: string; init?: RequestInit }[] = [];
    const session = fakeSession((path, init) => {
      calls.push({ path, init });
      return ok(path === '/users/me/consents' ? blocked : null);
    });
    getConsentGate().onConsentRequired();
    await render(<ConsentScreen />, { wrapper: wrap(session) });
    await screen.findByText('Chúng tôi đã cập nhật điều khoản');
    expect(screen.queryByText('Để sau')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Đồng ý và tiếp tục' }));
    expect(screen.getByText('Tick ô xác nhận để đồng ý.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Đồng ý và tiếp tục' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const accept = calls.find((c) => c.path === '/users/me/consents/accept');
    expect(JSON.parse(String(accept?.init?.body))).toEqual({
      documents: [{ type: 'terms', version: '2.0', sha256: 'a'.repeat(64) }],
    });
  });

  it('while blocked, lets the learner read the text, turn the reminder off, export, delete and sign out (Điều khoản mục 9)', async () => {
    const session = fakeSession((path) => ok(path === '/users/me/consents' ? blocked : []));
    await render(<ConsentScreen />, { wrapper: wrap(session) });
    await fireEvent.press(await screen.findByRole('button', { name: /^Đọc Điều khoản sử dụng/ }));
    expect(router.push).toHaveBeenCalledWith('/terms');
    expect(screen.getByRole('button', { name: /^Xuất dữ liệu/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Xoá tài khoản/ })).toBeTruthy();
    const sent = () =>
      jest
        .mocked(session.request)
        .mock.calls.filter(([, init]) => init?.method === 'PUT')
        .map(([path, init]) => [path, JSON.parse(String(init?.body))]);
    await fireEvent.press(screen.getByRole('button', { name: /^Tắt nhắc học/ }));
    await screen.findByText('Đã tắt nhắc học.');
    expect(sent()).toEqual([
      ['/onboarding/goals/current/reminder', { reminderEnabled: false }],
      ['/users/me/reminder-device', { active: false }],
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Đăng xuất' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/welcome'));
    expect(session.logout).toHaveBeenCalledTimes(1);
    // M7.3: the phone stops reminding and says so before the token goes.
    expect(sent().at(-1)).toEqual(['/users/me/reminder-device', { active: false }]);
    expect(sent()).toHaveLength(3);
  });

  it('goes back when nothing is due and stops redirecting (no loop)', async () => {
    const session = fakeSession(() => ok({ documents: [blocked.documents[1]], optional: [] }));
    getConsentGate().onConsentRequired();
    await render(<ConsentScreen />, { wrapper: wrap(session) });
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(getConsentGate().onConsentRequired()).toBe('show-error');
  });
});

const lesson = (id: number, state: string, completionPercent = 0) => ({
  state,
  id,
  title: `Bài số ${id}`,
  slug: `b${id}`,
  position: id,
  completionPercent,
});
const path = {
  nextStep: 'ready',
  goal: { learningPurpose: 'hsk_exam', targetLevelCode: 'HSK1', targetBand: 1 },
  levels: [
    {
      id: 1,
      code: 'HSK1',
      name: 'HSK 1',
      orderIndex: 1,
      lessonCount: 3,
      completedCount: 1,
      lessons: [lesson(1, 'done', 100), lesson(2, 'current', 40), lesson(3, 'locked')],
    },
  ],
  nextLesson: { lessonId: 2, title: 'Bài số 2', slug: 'b2', levelCode: 'HSK1', position: 2 },
};

describe('learning path', () => {
  it('draws done, current and locked lessons with their state, and opens the locked screen', async () => {
    const session = fakeSession((p) => ok(p === '/learning/path' ? path : { courses: [] }));
    await render(<LearnPathScreen />, { wrapper: wrap(session) });
    await screen.findByText('Lộ trình HSK 1');
    expect(screen.getByText('Hoàn thành 3 bài để nắm vững HSK 1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bài 1, Bài số 1, đã hoàn thành' })).toBeTruthy();
    expect(screen.getByText('Đang học · 40%')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Bài 3, Bài số 3, đã khoá' }));
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/lesson/[id]',
      params: { id: '3', title: 'Bài số 3', meta: 'HSK 1 • Bài 3', locked: '1' },
    });
  });
});

describe('learning path on a phone with a home indicator (K4)', () => {
  it('keeps the next-lesson card above the tab bar and its bottom inset', async () => {
    const session = fakeSession((p) => ok(p === '/learning/path' ? path : { courses: [] }));
    const withInset = { ...metrics, insets: { ...metrics.insets, bottom: 34 } };
    await render(
      <SafeAreaProvider initialMetrics={withInset}>
        <SessionProvider session={session}>
          <LearnPathScreen />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    const card = await screen.findByLabelText('Bài tiếp theo');
    // Tab row 56 + home indicator 34 + the mockup's 10pt gap.
    expect(StyleSheet.flatten(card.props.style).bottom).toBe(100);
  });
});

describe('consent screen status bar (K4)', () => {
  it('Q551: is mint from the status bar down', async () => {
    const session = fakeSession((path) => ok(path === '/users/me/consents' ? blocked : null));
    await render(<ConsentScreen />, { wrapper: wrap(session) });
    await screen.findByText('Chúng tôi đã cập nhật điều khoản');
    expect(StyleSheet.flatten(screen.getByTestId('consent-root').props.style).backgroundColor).toBe(semantic.surfaceCanvas);
    expect(StyleSheet.flatten(screen.getByTestId('consent-body').props.style).backgroundColor).toBe(semantic.surfaceCanvas);
  });
});

describe('accessibility and coming-soon actions', () => {
  it('gives every tab a 44pt target and a selected state', async () => {
    await render(<TabBar current="learn" />, { wrapper: wrap(fakeSession(() => ok(null))) });
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);
    for (const tab of tabs) {
      expect(StyleSheet.flatten(tab.props.style).minHeight).toBeGreaterThanOrEqual(44);
    }
    expect(screen.getByRole('tab', { name: 'Học' }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('announces "Tính năng sắp ra mắt." for the social sign-in buttons', async () => {
    const session = fakeSession(() => ok(null));
    await render(<SignInScreen />, { wrapper: wrap(session) });
    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục với Google' }));
    expect(screen.getByText('Tính năng sắp ra mắt.')).toBeTruthy();
  });
});
