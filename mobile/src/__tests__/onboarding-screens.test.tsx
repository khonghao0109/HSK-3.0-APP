/** The three onboarding steps on the mint canvas (M-P3; Q548, Q549, Q551): parts rise in turn, a card takes the choice without moving, a button says it is saving. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingCourse from '../app/onboarding/course';
import OnboardingGoal from '../app/onboarding/goal';
import OnboardingPlan from '../app/onboarding/plan';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { RadioCard } from '../onboarding/option';
import { useReducedMotion } from '../ui/use-reduced-motion';

jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() }, useLocalSearchParams: () => ({}), useFocusEffect: () => undefined }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: true })) }));

const meta = { requestId: 'r', timestamp: '2026-12-20T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
const never = () => new Promise<Response>(() => undefined);
const course = { kind: 'topic', curriculumVersion: 'HSK_3_0', description: null, code: 'HSK3_TOPIC', title: 'Chủ đề HSK 3.0', enrolled: false, isCurrent: false, progress: { completedLessons: 0, totalLessons: 4 } };
const levels = [{ id: 3, name: 'HSK 3', orderIndex: 3, code: 'HSK3', minBand: 3, maxBand: 3 }];
const request = jest.fn((path: string, init?: RequestInit): Promise<Response> => {
  // What is sent stays on its way.
  if (init?.method && init.method !== 'GET') return never();
  if (path === '/learning/courses') return Promise.resolve(ok({ courses: [course] }));
  return Promise.resolve(ok(path === '/onboarding/goals/current' ? null : levels));
});
const session: AuthSession = { getStatus: () => 'signed-in', subscribe: () => () => undefined, restore: jest.fn(), login: jest.fn(), register: jest.fn(), request, logout: jest.fn() };
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const flush = () => act(async () => undefined);
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
let timing: jest.SpyInstance;
const timings = () => timing.mock.calls.map(([, config]) => config as { duration: number; delay?: number; toValue: number });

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
afterEach(() => jest.restoreAllMocks());

describe('the parts of a step', () => {
  const steps: [string, ReactNode, number[]][] = [
    ['course', <OnboardingCourse key="c" />, [0, 60, 120, 180]],
    ['goal', <OnboardingGoal key="g" />, [0, 60, 120, 180]],
    ['plan', <OnboardingPlan key="p" />, [0, 60, 120, 180, 180]],
  ];
  it.each(steps)('%s: they rise one after the other', async (_name, ui, delays) => {
    await show(ui, false);
    const rises = timings().filter(({ duration, toValue }) => duration === 200 && toValue === 1);
    expect(rises.map(({ delay = 0 }) => delay).sort((a, b) => a - b)).toEqual(delays);
  });
  it.each(steps)('%s: nothing moves with reduced motion', async (_name, ui) => {
    await show(ui, true);
    expect(timing).not.toHaveBeenCalled();
  });
});

describe('a choice', () => {
  const card = (selected: boolean) => <RadioCard label="HSK 3" selected={selected} onPress={jest.fn()}>{null}</RadioCard>;
  const radio = () => screen.getByRole('radio', { name: 'HSK 3' });
  const mark = () => flat(screen.getByTestId('choice-mark'));

  it('has an edge of 3:1 that keeps its width, so choosing does not move the words', async () => {
    await show(card(false), true);
    const off = flat(radio());
    expect(off).toMatchObject({ borderWidth: 1, borderColor: '#6b7f79' });
    expect(mark()).toMatchObject({ opacity: 0, borderWidth: 2, borderColor: '#067a60', backgroundColor: '#e3f2ec' });
    await screen.rerender(card(true));
    expect(flat(radio())).toEqual(off);
    expect(radio()).toBeChecked();
  });

  it('is marked inside the corners of its own card, and the card sets no second edge', async () => {
    await show(<RadioCard label="HSK 3" selected style={{ borderRadius: 16 }} onPress={jest.fn()}>{null}</RadioCard>, true);
    expect(mark().borderRadius).toBe(16);
    await show(<RadioCard label="HSK 3" selected onPress={jest.fn()}>{null}</RadioCard>, true);
    expect(mark().borderRadius).toBe(14);
  });

  it('is marked at once with reduced motion', async () => {
    await show(card(true), true);
    expect(mark().opacity).toBe(1);
  });

  it('fades its mark in, and gives under the finger', async () => {
    await show(<OnboardingGoal />, false);
    timing.mockClear();
    await fireEvent.press(screen.getByRole('radio', { name: 'Du học' }));
    expect(timings().map(({ duration, toValue }) => [duration, toValue]).sort()).toEqual([[150, 0], [150, 1]]);
    timing.mockClear();
    await fireEvent(screen.getByRole('radio', { name: 'Du học' }), 'pressIn');
    expect(timings()).toEqual([expect.objectContaining({ toValue: 0.97 })]);
  });
});

describe('while a step is being saved', () => {
  it.each([
    ['course', <OnboardingCourse key="c" />, 'Tiếp tục'],
    ['plan', <OnboardingPlan key="p" />, 'Đang lưu…'],
  ] as [string, ReactNode, string][])('%s: the button shows it and takes no second press', async (_name, ui, label) => {
    await show(ui, true);
    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
    await flush();
    expect(screen.getByRole('button', { name: label }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('button-busy')).toBeTruthy();
  });
});
