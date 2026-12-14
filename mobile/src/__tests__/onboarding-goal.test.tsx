/** Q503: the goal step offers only the levels the server says have lessons. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingGoal from '../app/onboarding/goal';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams: { purpose?: string; band?: string; notice?: string } = {};
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));

const meta = { requestId: 'r', timestamp: '2026-12-12T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
const level = (n: number, max = n) => ({
  id: n,
  name: `HSK ${n}`,
  orderIndex: n,
  code: max > n ? `HSK${n}_${max}` : `HSK${n}`,
  minBand: n,
  maxBand: max,
});
const goal = (band: number) => ({
  id: 1,
  targetLevelId: band,
  targetBand: band,
  dailyMinutes: 15,
  learningPurpose: 'hsk_exam',
  reminderEnabled: false,
  reminderTime: null,
  startDate: '2026-12-01',
  targetLevel: { id: band, code: `HSK${band}`, name: `HSK ${band}`, minBand: band, maxBand: band },
});

async function open(levels: unknown[], saved: unknown) {
  const paths: string[] = [];
  const session: AuthSession = {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    request: jest.fn(async (path: string) => {
      paths.push(path);
      return ok(path === '/onboarding/levels' ? levels : saved);
    }),
  };
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SessionProvider session={session}>
        <OnboardingGoal />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await screen.findByText('Bạn muốn đạt trình độ HSK nào?');
  return paths;
}
const offered = () =>
  screen
    .getAllByRole('radio')
    .map((radio) => [String(radio.props.accessibilityLabel), radio.props.accessibilityState.checked as boolean])
    .filter(([label]) => String(label).startsWith('HSK'));

beforeEach(() => {
  jest.clearAllMocks();
  for (const key of Object.keys(mockParams)) delete mockParams[key as keyof typeof mockParams];
});

it('lists the levels with lessons and nothing for the others', async () => {
  const paths = await open([level(1), level(3), level(7, 9)], null);
  expect(paths).not.toContain('/levels');
  expect(offered()).toEqual([
    ['HSK 1, ~ 500 từ', false],
    ['HSK 3, ~ 2.245 từ', true],
    ['HSK 7–9, ~ 11.092 từ (chung cấp 7–9)', false],
  ]);
  expect(screen.queryByText('Chưa mở')).toBeNull();
});

it('a goal whose level was hidden: the notice, the nearest level chosen, and "Tiếp tục" goes on with it', async () => {
  mockParams.notice = 'content_unavailable';
  await open([level(1)], goal(3));
  expect(screen.getByText('Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.')).toBeTruthy();
  expect(offered()).toEqual([['HSK 1, ~ 500 từ', true]]);
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
  expect(router.replace).toHaveBeenCalledWith('/onboarding/plan?purpose=hsk_exam&band=1');
});

// AGENTS.md: HSK 7–9 is one level, but the goal keeps its band 7, 8 or 9.
it.each([8, 9])('a goal of band %i shows the "HSK 7–9" card and keeps its band on "Tiếp tục", pressed again or left and back', async (band) => {
  await open([level(1), level(7, 9)], goal(band));
  expect(offered()).toEqual([
    ['HSK 1, ~ 500 từ', false],
    ['HSK 7–9, ~ 11.092 từ (chung cấp 7–9)', true],
  ]);
  const next = () => fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
  await next();
  await fireEvent.press(screen.getByRole('radio', { name: /^HSK 7–9/ }));
  await next();
  await fireEvent.press(screen.getByRole('radio', { name: /^HSK 1,/ }));
  await next();
  await fireEvent.press(screen.getByRole('radio', { name: /^HSK 7–9/ }));
  await next();
  const plan = (b: number) => [`/onboarding/plan?purpose=hsk_exam&band=${b}`];
  expect(jest.mocked(router.replace).mock.calls).toEqual([plan(band), plan(band), plan(1), plan(band)]);
});

it('a band of the link wins over the goal and is kept too; one that does not exist moves to an offered level', async () => {
  mockParams.band = '9';
  await open([level(1), level(7, 9)], goal(8));
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
  expect(router.replace).toHaveBeenLastCalledWith('/onboarding/plan?purpose=hsk_exam&band=9');
  await screen.unmount();
  mockParams.band = '12';
  await open([level(1), level(7, 9)], null);
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
  expect(router.replace).toHaveBeenLastCalledWith('/onboarding/plan?purpose=communication&band=7');
});

it('back from the plan step with another band in the URL, "HSK 7–9" still gives the goal its band', async () => {
  mockParams.band = '1';
  await open([level(1), level(7, 9)], goal(9));
  await fireEvent.press(screen.getByRole('radio', { name: /^HSK 7–9/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
  expect(router.replace).toHaveBeenLastCalledWith('/onboarding/plan?purpose=hsk_exam&band=9');
});

it('band 8 with HSK 7–9 hidden moves to the nearest level (Q503)', async () => {
  await open([level(1), level(3)], goal(8));
  expect(offered().find(([, checked]) => checked)?.[0]).toBe('HSK 3, ~ 2.245 từ');
});

it('no level at all: "Tiếp tục" stays off', async () => {
  await open([], null);
  expect(screen.getByRole('button', { name: 'Tiếp tục' }).props.accessibilityState).toMatchObject({ disabled: true });
});
