/** The placement screens on the mint canvas (M-P4; Q548, Q549, Q551): the test is calm, the pages around it rise in turn, the badge is drawn from tokens. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlacementChoiceScreen from '../app/onboarding/placement/index';
import PlacementResultScreen from '../app/onboarding/placement/result';
import PlacementReviewScreen from '../app/onboarding/placement/review/[id]';
import PlacementTestScreen from '../app/onboarding/placement/test/index';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { useReducedMotion } from '../ui/use-reduced-motion';
import { goalView } from '../../test-support/profile-fixtures';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ id: '7' }),
  useFocusEffect: () => undefined,
  useNavigation: () => ({ isFocused: () => true, getState: () => ({ index: 0, routes: [] }) }),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);

const at = '2026-12-20T00:00:00.000Z';
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta: { requestId: 'r', timestamp: at } }));
const answers = { options: [{ id: 'o0', text: '喝' }, { id: 'o1', text: '看' }] };
const BODY: Record<string, unknown> = {
  '/onboarding/status': { hasActiveGoal: true, hasActiveLearningPlan: true, hasUsableLearningPlan: true, hasCompletedPlacement: false, placementEnabled: true, placementAvailable: true, nextStep: 'ready' },
  '/onboarding/goals/current': goalView({ reminderEnabled: false, reminderTime: null, dailyMinutes: 15 }),
  '/onboarding/placements': {
    id: 7, status: 'in_progress', startedAt: at, expiresAt: '2026-12-21T00:00:00.000Z', serverNow: at, answeredCount: 0, maxQuestions: 20,
    question: { key: 'k1', index: 1, type: 'mcq', skill: 'reading', content: '我___牛奶。', answers, image: null },
  },
  '/onboarding/placements/latest-result': {
    id: 7, status: 'completed', completedAt: at, durationSeconds: 60, recommendedLevel: { id: 3, code: 'HSK3', name: 'HSK 3' }, recommendedBand: null, atLeast: false,
    confidence: 'sufficient', confidenceReasons: [], finishReason: 'converged', answeredCount: 9, correctCount: 6, skills: [{ skill: 'reading', answered: 6, correct: 4 }],
    applied: { appliedAt: null, learningPlanId: null }, currentGoal: null,
  },
  '/learning/courses': { courses: [] },
  '/onboarding/placements/7/review': {
    id: 7,
    items: [{ index: 1, type: 'mcq', skill: 'reading', content: '我___牛奶。', answers, image: null, learnerAnswer: { choice: 'o1' }, correctAnswer: { optionId: 'o0' }, isCorrect: false, explanation: null }],
  },
};
const request = jest.fn(async (path: string, init?: RequestInit): Promise<Response> => {
  if (path.endsWith('/apply')) return new Promise<Response>(() => undefined);
  if (!(path in BODY)) throw new Error(`unexpected ${init?.method ?? 'GET'} ${path}`);
  return ok(BODY[path]);
});
const session: AuthSession = { getStatus: () => 'signed-in', subscribe: () => () => undefined, restore: jest.fn(), login: jest.fn(), register: jest.fn(), request, logout: jest.fn() };
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const flush = () => act(async () => undefined);
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const hidden = { includeHiddenElements: true };
let timing: jest.SpyInstance;
const rises = () =>
  timing.mock.calls
    .map(([, config]) => config as { duration: number; delay?: number; toValue: number })
    .filter(({ duration, toValue }) => duration === 200 && toValue === 1)
    .map(({ delay = 0 }) => delay)
    .sort((a, b) => a - b);

async function show(ui: ReactNode, reduced: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  await renderHook(() => useReducedMotion());
  await flush();
  timing = jest.spyOn(Animated, 'timing');
  jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>{ui}</SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
}
const press = async (name: string | RegExp, role: 'button' | 'radio' = 'button') => {
  await fireEvent.press(screen.getByRole(role, { name }));
  await flush();
};
afterEach(() => jest.restoreAllMocks());

const screens: [string, ReactNode, number[]][] = [
  ['the choice', <PlacementChoiceScreen key="c" />, [0, 60, 120, 180]],
  ['the test (calm)', <PlacementTestScreen key="t" />, []],
  ['the result', <PlacementResultScreen key="r" />, [0, 60, 120, 180]],
  ['the review', <PlacementReviewScreen key="v" />, [0, 60]],
];
it.each(screens)('%s: its parts rise in turn', async (_name, ui, delays) => {
  await show(ui, false);
  expect(rises()).toEqual(delays);
});
it.each(screens)('%s: nothing moves with reduced motion', async (_name, ui) => {
  await show(ui, true);
  expect(timing).not.toHaveBeenCalled();
});

it('the confirmation is a step of its own: its parts rise again', async () => {
  await show(<PlacementChoiceScreen />, false);
  timing.mockClear();
  await press('Tiếp tục');
  expect(screen.getByRole('header', { name: 'Sẵn sàng bắt đầu!' })).toBeTruthy();
  expect(rises()).toEqual([0, 60, 120, 180]);
});

describe('an answer of the test', () => {
  const card = (name: RegExp) => screen.getByRole('radio', { name });
  it('is marked as the choices of the steps before, and its words do not move', async () => {
    await show(<PlacementTestScreen />, true);
    const before = flat(card(/^A/));
    expect(before).toMatchObject({ borderWidth: 1, borderColor: '#6b7f79', minHeight: 75 });
    expect(screen.getAllByTestId('choice-mark').map((mark) => flat(mark).opacity)).toEqual([0, 0]);
    await press(/^A/, 'radio');
    expect(flat(card(/^A/))).toEqual(before);
    expect(screen.getAllByTestId('choice-mark').map((mark) => flat(mark).opacity)).toEqual([1, 0]);
  });

  it('stays clear to read while it is on its way', async () => {
    const stuck = request.getMockImplementation()!;
    request.mockImplementation((path: string, init?: RequestInit) => (path.endsWith('/answers') ? new Promise<Response>(() => undefined) : stuck(path, init)));
    await show(<PlacementTestScreen />, true);
    await press(/^A/, 'radio');
    await press('Tiếp tục');
    expect(screen.getByRole('button', { name: 'Đang gửi…' })).toBeTruthy();
    expect(card(/^A/)).toBeDisabled();
    expect(flat(card(/^A/)).opacity).toBe(1);
    request.mockImplementation(stuck);
  });
});

describe('the result', () => {
  it('draws the badge, with no picture of its own colours', async () => {
    await show(<PlacementResultScreen />, true);
    expect(screen.getByTestId('placement-hero', hidden)).toBeTruthy();
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn).not.toMatch(/"type":"Image"/);
    // The number in the shield is an SVG text.
    expect(drawn).toContain('"content":"3"');
  });

  it('says it is applying, with a spinner', async () => {
    await show(<PlacementResultScreen />, true);
    await press('Bắt đầu học HSK 3');
    expect(screen.getByRole('button', { name: 'Đang áp dụng…' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('button-busy')).toBeTruthy();
  });
});

it('every outlined button has an edge of 3:1', async () => {
  // The last: the back arrow of a bar may say the same.
  const edge = (name: string) => flat(screen.getAllByRole('button', { name }).at(-1)!).borderColor;
  await show(<PlacementResultScreen />, true);
  expect([edge('Xem lại từng câu'), edge('Làm lại')]).toEqual(['#6b7f79', '#6b7f79']);
  await show(<PlacementReviewScreen />, true);
  expect(edge('Quay lại kết quả')).toBe('#6b7f79');
  await show(<PlacementTestScreen />, true);
  await press('Thoát bài kiểm tra');
  expect(edge('Tiếp tục làm')).toBe('#6b7f79');
});
