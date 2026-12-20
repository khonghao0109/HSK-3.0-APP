/** The optional placement step after the plan (M7.7c Pha A; web placement-choice, Q374, Q382). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ComponentType } from 'react';
import { AccessibilityInfo, BackHandler, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlacementChoiceScreen from '../app/onboarding/placement';
import OnboardingPlanScreen from '../app/onboarding/plan';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => ({ purpose: 'hsk_exam', band: '3' }),
    useFocusEffect: (effect: () => (() => void) | undefined) => useEffect(() => effect(), [effect]),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const goal = (band: number) => ({
  id: 4,
  targetLevelId: 7,
  targetBand: band,
  dailyMinutes: 15,
  learningPurpose: 'hsk_exam',
  reminderEnabled: false,
  reminderTime: null,
  startDate: '2026-12-04',
  targetLevel: { id: 7, code: 'HSK3', name: 'HSK 3', minBand: 3, maxBand: 3 },
});

let available: boolean | undefined;
let band: number;
let hasGoal: boolean;
let statusFails: boolean;
const request = jest.fn(async (path: string, init?: RequestInit) => {
  if (path === '/onboarding/status') {
    if (statusFails) throw new Error('boom');
    return ok({
      hasActiveGoal: true,
      hasActiveLearningPlan: true,
      hasUsableLearningPlan: true,
      hasCompletedPlacement: false,
      nextStep: 'ready',
      ...(available === undefined ? {} : { placementAvailable: available }),
    });
  }
  if (path === '/onboarding/goals/current') return ok(hasGoal ? goal(band) : null);
  if (path === '/levels') return ok([{ id: 7, name: 'HSK 3', orderIndex: 3, code: 'HSK3', minBand: 3, maxBand: 3 }]);
  if (path === '/onboarding/goals' || path === '/learning-plans') return ok({}, 201);
  throw new Error(`unexpected ${init?.method ?? 'GET'} ${path}`);
});

let backHandlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
beforeEach(() => {
  jest.clearAllMocks();
  available = true;
  band = 3;
  hasGoal = true;
  statusFails = false;
  backHandlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backHandlers.push(handler);
    return { remove: () => void (backHandlers = backHandlers.filter((other) => other !== handler)) };
  });
});
afterEach(() => jest.restoreAllMocks());

async function show(Screen: ComponentType) {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SessionProvider session={{ request } as never}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const replaced = () => jest.mocked(router.replace).mock.calls.map(([path]) => path);

describe('after the plan step', () => {
  const save = async () => {
    await show(OnboardingPlanScreen);
    await press('Tiếp tục');
  };

  it('goes to the placement step when the backend offers it', async () => {
    await save();
    expect(replaced()).toEqual(['/onboarding/placement']);
  });

  it.each([
    ['says it is not available (a textbook course, the flag off, too small a bank)', () => (available = false)],
    ['does not say', () => (available = undefined)],
    ['cannot be reached', () => (statusFails = true)],
  ])('goes home as before when the status %s', async (_name, arrange) => {
    arrange();
    await save();
    expect(replaced()).toEqual(['/home']);
  });
});

describe('the choice of how to start', () => {
  it('offers the test and the plan of the chosen level (Q382)', async () => {
    band = 5;
    await show(PlacementChoiceScreen);
    expect(screen.getByText('Bạn muốn bắt đầu thế nào?')).toBeTruthy();
    expect(screen.getByText('Chọn một lối vào phù hợp. Bạn có thể đổi lựa chọn sau trong Hồ sơ.')).toBeTruthy();
    expect(screen.getByLabelText('Bước 4 trên 5')).toBeTruthy();
    expect(screen.getByText('~15 phút · tối đa 20 câu')).toBeTruthy();
    expect(screen.getByText('Lộ trình HSK 5')).toBeTruthy();
    expect(screen.getByText('Theo mục tiêu bạn đã chọn')).toBeTruthy();
    expect(screen.queryByText(/500 từ|HSK 1/)).toBeNull();
    expect(screen.getByRole('radio', { name: /^Làm bài xếp trình độ/ })).toBeChecked();
  });

  it('leaves the edge of the chosen card to its mark, and keeps the icon tile in sight on it (Q548)', async () => {
    await show(PlacementChoiceScreen);
    const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
    expect(screen.getAllByRole('radio').map((card) => flat(card).borderWidth)).toEqual([1, 1]);
    expect(screen.getAllByTestId('choice-icon').map((tile) => flat(tile).backgroundColor)).toEqual(['#ffffff', '#e3f2ec']);
  });

  it('starts the plan of the chosen level as before', async () => {
    await show(PlacementChoiceScreen);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: /^Lộ trình HSK 3/ })));
    await press('Bắt đầu học HSK 3');
    expect(replaced()).toEqual(['/home']);
  });

  it('lets the learner skip it', async () => {
    await show(PlacementChoiceScreen);
    await press('Làm sau');
    expect(replaced()).toEqual(['/home']);
  });

  it('goes back to the plan step it came from', async () => {
    await show(PlacementChoiceScreen);
    await press('Quay lại');
    expect(replaced()).toEqual(['/onboarding/plan?purpose=hsk_exam&band=3']);
  });

  it('confirms the test before it opens it', async () => {
    await show(PlacementChoiceScreen);
    await press('Tiếp tục');
    expect(screen.getByText('Sẵn sàng bắt đầu!')).toBeTruthy();
    expect(screen.getByLabelText('Bước 5 trên 5')).toBeTruthy();
    expect(screen.getByText('Làm bài xếp trình độ (~15 phút, tối đa 20 câu)')).toBeTruthy();
    expect(screen.getByText('Điều gì xảy ra tiếp theo?')).toBeTruthy();
    expect(screen.getByText('Nếu đổi ý, bạn có thể học theo lộ trình HSK 3 ngay và làm bài xếp trình độ sau trong Hồ sơ.')).toBeTruthy();
    expect(replaced()).toEqual([]);
    await press('Làm bài ngay');
    expect(replaced()).toEqual(['/onboarding/placement/test']);
  });

  it('takes the screen reader to the new title on each of the two steps', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    await show(PlacementChoiceScreen);
    expect(focus).not.toHaveBeenCalled();
    await press('Tiếp tục');
    expect(focus).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.press(screen.getAllByLabelText('Quay lại')[0]!));
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it('lets the learner go on when the step cannot be loaded', async () => {
    statusFails = true;
    await show(PlacementChoiceScreen);
    await press('Làm sau');
    expect(replaced()).toEqual(['/home']);
  });

  it('can still take the plan on the confirmation', async () => {
    await show(PlacementChoiceScreen);
    await press('Tiếp tục');
    await press('Học lộ trình HSK 3 thay vì làm bài');
    expect(replaced()).toEqual(['/home']);
  });

  it.each([
    ['the "Quay lại" button', async () => act(async () => void fireEvent.press(screen.getAllByLabelText('Quay lại')[1]!))],
    ['the back arrow', async () => act(async () => void fireEvent.press(screen.getAllByLabelText('Quay lại')[0]!))],
    ['Android back', async () => act(async () => void backHandlers.at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 }))],
  ])('returns from the confirmation to the choice with %s', async (_name, back) => {
    await show(PlacementChoiceScreen);
    await press('Tiếp tục');
    await back();
    expect(screen.getByText('Bạn muốn bắt đầu thế nào?')).toBeTruthy();
    expect(replaced()).toEqual([]);
  });

  it.each([
    ['the backend does not offer it', () => (available = false)],
    ['there is no goal', () => (hasGoal = false)],
  ])('shows nothing to choose and goes home when %s', async (_name, arrange) => {
    arrange();
    await show(PlacementChoiceScreen);
    expect(screen.queryByText('Bạn muốn bắt đầu thế nào?')).toBeNull();
    expect(replaced()).toEqual(['/home']);
  });
});
