/** "Xếp trình độ" in Hồ sơ: the way back for whoever chose "Làm sau" (M7.7c Pha B, spec §1.1, Q374; web placement-profile-section). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileTab from '../app/profile';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockFocusEffects: (() => void)[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => false },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        effect();
      }, [effect]),
  };
});

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), { status });

const status = (over: object = {}) => ({
  hasActiveGoal: true,
  hasActiveLearningPlan: true,
  hasUsableLearningPlan: true,
  hasCompletedPlacement: false,
  placementEnabled: true,
  placementAvailable: true,
  nextStep: 'ready',
  ...over,
});
const attempt = {
  id: 7,
  status: 'in_progress',
  startedAt: meta.timestamp,
  expiresAt: meta.timestamp,
  serverNow: meta.timestamp,
  answeredCount: 3,
  maxQuestions: 20,
  question: { key: 'q4', index: 4, type: 'mcq', skill: 'reading', content: 'q', answers: { options: [{ id: 'o1', text: '喝' }] }, image: null },
};
const result = {
  id: 6,
  status: 'completed',
  completedAt: '2026-12-04T05:00:00.000Z',
  durationSeconds: 760,
  recommendedLevel: { id: 3, code: 'HSK3', name: 'HSK 3' },
  recommendedBand: null,
  atLeast: false,
  confidence: 'sufficient',
  confidenceReasons: [],
  finishReason: 'converged',
  answeredCount: 9,
  correctCount: 6,
  skills: [{ skill: 'reading', answered: 9, correct: 6 }],
  applied: { appliedAt: null, learningPlanId: null },
  currentGoal: null,
};

const ME = '/auth/me';
const STATUS = '/onboarding/status';
const CURRENT = '/onboarding/placements/current';
const LATEST = '/onboarding/placements/latest-result';
let replies: Record<string, () => Response | Promise<Response> | Error>;
const request = jest.fn(async (path: string) => {
  const next = replies[path]?.() ?? new Error(`unexpected ${path}`);
  if (next instanceof Error) throw next;
  return await next;
});
const asked = () => request.mock.calls.map(([path]) => path);

beforeEach(() => {
  jest.clearAllMocks();
  mockFocusEffects.length = 0;
  replies = {
    [ME]: () => ok({ user: { id: 1, email: 'pl@hanlo.vn', name: null, role: 'user', createdAt: meta.timestamp } }),
    [STATUS]: () => ok(status()),
    [CURRENT]: () => ok(null),
    [LATEST]: () => ok(null),
    // The other blocks of the tab (M7.7c Pha G).
    '/learning/home': () => ok({ nextStep: 'ready', greetingName: null, dailyGoal: { targetMinutes: 20, minutesToday: 0 }, streakDays: 0, continueLesson: null, currentCourse: null }),
    '/users/me/consents': () => ok({ documents: [], optional: [] }),
    '/users/me/data-exports': () => ok([]),
  };
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const show = async () => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request, logout: jest.fn() } as never}>
        <ProfileTab />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
};
const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await act(async () => undefined);
};
const pushed = () => jest.mocked(router.push).mock.calls.map(([to]) => to);
const START_ROW = 'Làm bài xếp trình độ. ~15 phút · tối đa 20 câu';
const section = () => screen.queryByRole('header', { name: 'Xếp trình độ' });

describe('Xếp trình độ in Hồ sơ', () => {
  it('scrolls with the rest of the tab, so large text cannot push anything off the screen', async () => {
    await show();
    const body = screen.getByTestId('profile-body');
    expect(body.type).toBe('RCTScrollView');
    expect(StyleSheet.flatten(body.props.contentContainerStyle)).toMatchObject({ flexGrow: 1 });
    expect(within(body).getByRole('header', { name: 'Xếp trình độ' })).toBeTruthy();
    expect(within(body).getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
  });

  it.each([
    ['switched off', { placementEnabled: false }],
    ['not said', { placementEnabled: undefined }],
  ])('is hidden when placement is %s, and reads nothing more', async (_name, over) => {
    replies[STATUS] = () => ok(status(over));
    await show();
    expect(section()).toBeNull();
    expect(asked()).not.toContain(LATEST);
    expect(asked()).not.toContain(CURRENT);
    expect(screen.getByText('pl@hanlo.vn')).toBeTruthy();
  });

  it('is hidden, and the account stays, when the status cannot be read', async () => {
    replies[STATUS] = () => new NetworkError();
    await show();
    expect(section()).toBeNull();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
  });

  it('offers the test to a learner who has not taken it, whatever the course (Q374)', async () => {
    replies[STATUS] = () => ok(status({ placementAvailable: false }));
    await show();
    expect(section()).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Xem kết quả/ })).toBeNull();
    await press(START_ROW);
    expect(pushed()).toEqual(['/onboarding/placement/test']);
  });

  it('offers to go on with the attempt in progress', async () => {
    replies[CURRENT] = () => ok(attempt);
    await show();
    expect(screen.queryByRole('button', { name: START_ROW })).toBeNull();
    await press('Tiếp tục bài đang làm. Đã trả lời 3 câu · tối đa 20 câu');
    expect(pushed()).toEqual(['/onboarding/placement/test']);
  });

  it('sums up the latest result and offers to take the test again', async () => {
    replies[LATEST] = () => ok(result);
    await show();
    expect(screen.getByRole('button', { name: 'Làm lại bài xếp trình độ. ~15 phút · tối đa 20 câu' })).toBeTruthy();
    await press('Xem kết quả. HSK 3 · Đủ tin cậy · 04/12/2026');
    expect(pushed()).toEqual(['/onboarding/placement/result']);
  });

  it('shows what it could read when the rest fails', async () => {
    replies[LATEST] = () => fail(500, 'INTERNAL');
    await show();
    expect(screen.getByRole('button', { name: START_ROW })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Xem kết quả/ })).toBeNull();
  });

  it('keeps the latest result when the attempt cannot be read', async () => {
    replies[CURRENT] = () => new NetworkError();
    replies[LATEST] = () => ok(result);
    await show();
    expect(screen.getByRole('button', { name: /^Xem kết quả/ })).toBeTruthy();
  });

  it('reads again when the tab comes back into view', async () => {
    await show();
    replies[CURRENT] = () => ok(attempt);
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: /^Tiếp tục bài đang làm/ })).toBeTruthy();
  });

  it('keeps the rows it had when a later read fails', async () => {
    replies[CURRENT] = () => ok(attempt);
    replies[LATEST] = () => ok(result);
    await show();
    replies[CURRENT] = () => new NetworkError();
    replies[LATEST] = () => fail(500, 'INTERNAL');
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: /^Tiếp tục bài đang làm/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Xem kết quả/ })).toBeTruthy();
  });

  it('opens consent when a row needs it', async () => {
    replies[LATEST] = () => fail(403, 'CONSENT_REQUIRED');
    await show();
    expect(pushed()).toEqual(['/consent']);
  });

  it('falls back to the rows on screen, not to those of an overtaken read', async () => {
    await show();
    let release: () => void = () => undefined;
    const slow = new Promise<Response>((resolve) => (release = () => resolve(ok(null))));
    replies[CURRENT] = () => slow;
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    replies[CURRENT] = () => ok(attempt);
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    await act(async () => undefined);
    await act(async () => release());
    replies[CURRENT] = () => new NetworkError();
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: /^Tiếp tục bài đang làm/ })).toBeTruthy();
  });
});
