/** "Thi thử": the list of mock exams (api.md A.9d; web learn/exam/page.tsx), M7.7c Pha E; history link (Q243) Pha F. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamListScreen from '../app/exam';
import { SessionProvider } from '../auth/session-context';
import { examServer, fail, ok, testListItem, type ExamCall, type ExamServerOptions, type ListItem } from '../../test-support/exam-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => false },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      mockFocus.push(effect);
      return effect();
    }, [effect]),
}));
const mockFocus: (() => void | (() => void))[] = [];
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const level = (id: number) => ({ id, name: `HSK ${id}`, orderIndex: id, code: `HSK${id}`, minBand: id, maxBand: id });
const goal = (id: number) => ({
  id: 1,
  targetLevelId: id,
  targetBand: id,
  dailyMinutes: 20,
  learningPurpose: null,
  reminderEnabled: false,
  reminderTime: null,
  startDate: '2026-12-01',
  targetLevel: { id, code: `HSK${id}`, name: `HSK ${id}`, minBand: id, maxBand: id },
});
const scored = (attemptId: number, score: number) => ({ attemptId, status: 'submitted' as const, score, maxScore: 200, submittedAt: '2026-12-06T03:00:00.000Z', resultAvailable: true });

type Over = ExamServerOptions & { goalLevel?: number | null; goalFails?: boolean };

/** Levels HSK 1–3 and the learner's goal beside the exam routes. */
function server({ goalLevel = null, goalFails = false, route, ...options }: Over = {}) {
  return examServer({
    started: false,
    ...options,
    route: (call: ExamCall) => {
      const given = route?.(call);
      if (given) return given;
      if (call.path === '/levels') return ok([1, 2, 3].map(level));
      if (call.path === '/onboarding/goals/current') return goalFails ? fail(500, 'INTERNAL_ERROR') : ok(goalLevel === null ? null : goal(goalLevel));
      return undefined;
    },
  });
}

beforeEach(() => {
  mockFocus.length = 0;
  jest.clearAllMocks();
});

const settle = () => act(async () => new Promise<void>((resolve) => void setImmediate(() => resolve())));

async function show(api: ReturnType<typeof server>) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: api.request } as never}>
        <ExamListScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

const press = async (role: 'button' | 'radio' | 'menuitem', name: string | RegExp) => {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await settle();
};
const lastList = (api: ReturnType<typeof server>) => api.lists().at(-1)?.path;
const checked = (name: string) => screen.getByRole('radio', { name }).props.accessibilityState.checked;

describe('the level chip chosen at first', () => {
  it('is the level of the learner’s goal', async () => {
    const api = server({ goalLevel: 2, tests: [testListItem({ testId: 21, title: 'Đề HSK 2', levelCode: 'HSK2' }), testListItem()] });
    await show(api);
    expect(checked('HSK 2')).toBe(true);
    expect(checked('HSK 1')).toBe(false);
    expect(lastList(api)).toContain('levelCode=HSK2');
    expect(screen.getByText('Đề HSK 2')).toBeTruthy();
    expect(screen.queryByText('Đề thi thử HSK 1 - số 1')).toBeNull();
  });

  it('is the first published level without a goal', async () => {
    const api = server();
    await show(api);
    expect(checked('HSK 1')).toBe(true);
    expect(lastList(api)).toContain('levelCode=HSK1');
  });

  it('is the first published level when the goal cannot be read', async () => {
    await show(server({ goalFails: true }));
    expect(checked('HSK 1')).toBe(true);
    expect(screen.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
  });

  it('changes with a tap on another level', async () => {
    const api = server({ tests: [testListItem(), testListItem({ testId: 31, title: 'Đề HSK 3', levelCode: 'HSK3' })] });
    await show(api);
    await press('radio', 'HSK 3');
    expect(checked('HSK 3')).toBe(true);
    expect(lastList(api)).toContain('levelCode=HSK3');
    expect(screen.getByText('Đề HSK 3')).toBeTruthy();
  });
});

describe('a card', () => {
  it('of a test never taken says so and opens the intro', async () => {
    await show(server());
    expect(screen.getByRole('header', { name: 'Thi thử' })).toBeTruthy();
    expect(screen.getByText('Bắt đầu thi')).toBeTruthy();
    await press('button', 'Đề thi thử HSK 1 - số 1, Nghe, Đọc, 5 câu, 40 phút, Chưa làm');
    expect(router.navigate).toHaveBeenCalledWith('/exam/11');
  });

  it('of a test in progress opens the room of that attempt', async () => {
    await show(server({ tests: [testListItem({ status: 'in_progress', activeAttempt: { attemptId: 41, expiresAt: '2026-12-07T02:40:00.000Z' } })] }));
    expect(screen.getByText('Làm tiếp')).toBeTruthy();
    await press('button', 'Đề thi thử HSK 1 - số 1, Nghe, Đọc, 5 câu, 40 phút, Đang làm');
    expect(router.navigate).toHaveBeenCalledWith('/exam/attempt/41');
  });

  it('of a finished test shows the score and opens the result', async () => {
    await show(server({ tests: [testListItem({ status: 'done', latestAttempt: scored(40, 160) })] }));
    expect(screen.getByText('160')).toBeTruthy();
    expect(screen.getByText('/200')).toBeTruthy();
    await press('button', 'Đề thi thử HSK 1 - số 1, Nghe, Đọc, 5 câu, 40 phút, Đã làm, 160 trên 200 điểm');
    expect(router.navigate).toHaveBeenCalledWith('/exam/result/40');
  });

  it('of a finished test without a result reads "Chưa có điểm" and still opens the result', async () => {
    const latestAttempt = { ...scored(40, 0), score: null, maxScore: null, resultAvailable: false };
    await show(server({ tests: [testListItem({ status: 'done', skills: [], latestAttempt })] }));
    expect(screen.getByText('Chưa có điểm')).toBeTruthy();
    await press('button', 'Đề thi thử HSK 1 - số 1, Đề tổng hợp, 5 câu, 40 phút, Đã làm');
    expect(router.navigate).toHaveBeenCalledWith('/exam/result/40');
  });
});

describe('the filters', () => {
  const tests = [testListItem(), testListItem({ testId: 12, title: 'Đề chỉ đọc', skills: ['reading'] })];

  it('offer "Tất cả" and the skills the level has, and count what fits', async () => {
    const api = server({ tests });
    await show(api);
    expect(checked('Tất cả')).toBe(true);
    expect(screen.getByLabelText('2 đề phù hợp')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Viết' })).toBeNull();
    await press('radio', 'Nghe');
    expect(lastList(api)).toContain('skill=listening');
    expect(checked('Nghe')).toBe(true);
    expect(screen.getByLabelText('1 đề phù hợp')).toBeTruthy();
    expect(screen.queryByText('Đề chỉ đọc')).toBeNull();
    // The other skill chip stays: it comes from the whole level, not from the filtered page.
    expect(screen.getByRole('radio', { name: 'Đọc' })).toBeTruthy();
  });

  it('sort through a menu of the three orders', async () => {
    const api = server({ tests });
    await show(api);
    await press('button', 'Sắp xếp theo Mới nhất');
    expect(screen.getByRole('menuitem', { name: 'Cũ nhất' })).toBeTruthy();
    await press('menuitem', 'Điểm cao');
    expect(lastList(api)).toContain('sort=score');
    expect(screen.getByRole('button', { name: 'Sắp xếp theo Điểm cao' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Cũ nhất' })).toBeNull();
  });
});

describe('pages of 20', () => {
  const tests: ListItem[] = Array.from({ length: 25 }, (_, index) => testListItem({ testId: 100 + index, title: `Đề số ${index + 1}` }));

  it('move with "Trang sau" and "Trang trước"', async () => {
    const api = server({ tests });
    await show(api);
    expect(screen.getByLabelText('25 đề phù hợp')).toBeTruthy();
    expect(screen.getByText('Trang 1/2')).toBeTruthy();
    expect(screen.getByText('Đề số 20')).toBeTruthy();
    expect(screen.queryByText('Đề số 21')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trang trước' })).toBeNull();

    await press('button', 'Trang sau');
    expect(lastList(api)).toContain('page=2');
    expect(screen.getByText('Trang 2/2')).toBeTruthy();
    expect(screen.getByText('Đề số 21')).toBeTruthy();
    expect(screen.queryByText('Đề số 20')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull();

    await press('button', 'Trang trước');
    expect(screen.getByText('Đề số 1')).toBeTruthy();
  });

  it('sit beside a read of up to 100 tests of the level, which feeds the skill chips and the cup', async () => {
    const last = { title: 'Đề số 21', skills: ['writing' as const], status: 'done' as const, latestAttempt: scored(40, 180) };
    const api = server({ tests: [...tests.slice(0, 20), testListItem({ testId: 120, ...last })] });
    await show(api);
    expect(api.lists().map((call) => call.path)).toEqual(['/exam/tests?levelCode=HSK1&sort=newest&limit=100', '/exam/tests?levelCode=HSK1&sort=newest&page=1']);
    expect(screen.getByLabelText('21 đề phù hợp')).toBeTruthy();
    expect(screen.getByText('Trang 1/2')).toBeTruthy();
    expect(screen.getByText('Đề số 20')).toBeTruthy();
    expect(screen.queryByText('Đề số 21')).toBeNull();
    // Test 21 is on page 2, yet its skill has a chip and its score is the best of the level.
    expect(screen.getByRole('radio', { name: 'Viết' })).toBeTruthy();
    await press('button', 'Thành tích thi thử');
    expect(screen.getByText('Điểm cao nhất: 180/200 — Đề số 21')).toBeTruthy();
  });

  it('are not offered for a single page', async () => {
    await show(server());
    expect(screen.getByLabelText('1 đề phù hợp')).toBeTruthy();
    expect(screen.queryByText('Trang 1/1')).toBeNull();
  });
});

describe('without tests to show', () => {
  it('an empty level says so and offers every test', async () => {
    const api = server({ goalLevel: 1, tests: [testListItem({ testId: 21, title: 'Đề HSK 2', levelCode: 'HSK2' })] });
    await show(api);
    await press('radio', 'HSK 3');
    expect(screen.getByText('Chưa có đề ở cấp này')).toBeTruthy();
    expect(screen.getByText('Cấp đã chọn chưa có bộ đề đã xuất bản. Chọn cấp khác hoặc quay lại sau.')).toBeTruthy();
    expect(screen.getByLabelText('0 đề phù hợp')).toBeTruthy();
    // As on the web: the filters are dropped, which leads back to the learner's own level.
    await press('button', 'Xem tất cả đề');
    expect(checked('HSK 1')).toBe(true);
    expect(lastList(api)).toContain('levelCode=HSK1');
  });

  it('a failed read shows the web error and "Thử lại" reads again', async () => {
    const api = server();
    api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, (call) => call.path.startsWith('/exam/tests'));
    await show(api);
    expect(screen.getByText('Chưa tải được danh sách đề')).toBeTruthy();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.')).toBeTruthy();
    expect(screen.queryByText('Đề thi thử HSK 1 - số 1')).toBeNull();
    await press('button', 'Thử lại');
    expect(screen.queryByText('Chưa tải được danh sách đề')).toBeNull();
    expect(screen.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
  });

  it('no network shows the same block, and the list after "Thử lại"', async () => {
    const api = server();
    api.failNext('network');
    await show(api);
    expect(screen.getByText('Chưa tải được danh sách đề')).toBeTruthy();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối rồi thử lại.')).toBeTruthy();
    await press('button', 'Thử lại');
    expect(screen.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
  });

  it('a refresh that fails keeps the list and says the connection is gone', async () => {
    const api = server();
    await show(api);
    api.failNext('network');
    await act(async () => void mockFocus.at(-1)?.());
    await settle();
    expect(screen.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
  });
});

describe('around the list', () => {
  it('reads again when the learner comes back to it', async () => {
    const api = server();
    await show(api);
    const before = api.lists().length;
    await act(async () => void mockFocus.at(-1)?.());
    await settle();
    // The level read and the visible page.
    expect(api.lists().length).toBe(before + 2);
  });

  it('the cup says the best score of the level', async () => {
    const tests = [
      testListItem({ status: 'done', latestAttempt: scored(40, 120) }),
      testListItem({ testId: 12, title: 'Đề số 2', status: 'done', latestAttempt: scored(42, 160) }),
    ];
    await show(server({ tests }));
    await press('button', 'Thành tích thi thử');
    expect(screen.getByText('Điểm cao nhất: 160/200 — Đề số 2')).toBeTruthy();
  });

  it('the cup says there is no score yet', async () => {
    await show(server());
    await press('button', 'Thành tích thi thử');
    expect(screen.getByText('Chưa có điểm thi thử')).toBeTruthy();
  });

  it('goes back to Home', async () => {
    await show(server());
    await press('button', 'Quay lại Trang chủ');
    expect(router.replace).toHaveBeenCalledWith('/home');
  });

  it('has one history link, in the head of the list before the sort control, and it opens the history (Q243)', async () => {
    await show(server());
    expect(screen.getAllByLabelText('Lịch sử thi')).toHaveLength(1);
    const buttons = screen.getAllByRole('button').map((button) => button.props.accessibilityLabel);
    expect(buttons.indexOf('Lịch sử thi')).toBe(buttons.indexOf('Sắp xếp theo Mới nhất') - 1);
    expect(screen.getByText('Lịch sử thi')).toBeTruthy();
    await press('button', 'Lịch sử thi');
    expect(router.navigate).toHaveBeenCalledWith('/exam/history');
  });

  it('keeps the history link on an empty level', async () => {
    await show(server({ tests: [] }));
    expect(screen.getByText('Chưa có đề ở cấp này')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lịch sử thi' })).toBeTruthy();
  });

  it('has no history link while the list is loading or could not be read', async () => {
    const api = server();
    api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, (call) => call.path.startsWith('/exam/tests'));
    await show(api);
    expect(screen.getByText('Chưa tải được danh sách đề')).toBeTruthy();
    expect(screen.queryByText('Lịch sử thi')).toBeNull();
    expect(screen.queryByLabelText('Lịch sử thi')).toBeNull();
  });
});
