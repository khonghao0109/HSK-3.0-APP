/** Sổ lỗi and Ôn câu sai (M3.6, mobile Pha 5a): the list and the review session. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import MistakesScreen from '../app/review/mistakes';
import MistakesSessionScreen from '../app/review/mistakes-session';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams = { value: {} as Record<string, string> };
const mockRouter = { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams.value,
  useFocusEffect: () => undefined,
}));
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ replace: jest.fn(), play: jest.fn(), pause: jest.fn(), setPlaybackRate: jest.fn() }),
  useAudioPlayerStatus: () => ({ isLoaded: false, playing: false, didJustFinish: false, error: null, currentTime: 0, duration: 0 }),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const ok = (data: unknown, extra: object = {}, status = 200) => new Response(JSON.stringify({ success: true, data, meta: { ...meta, ...extra } }), { status });
const fail = (status: number) => new Response(JSON.stringify({ success: false, error: { code: 'NOT_FOUND', message: 'x' }, meta }), { status });
const pagination = (page: number, totalPages: number) => ({ pagination: { page, limit: 20, total: 0, totalPages } });

const lesson = { id: 7, title: 'Mua sắm', orderIndex: 4 };
const row = (id: number, extra: object = {}) => ({
  source: 'lesson', id, type: 'mcq', skill: null, preview: `我${id}＿＿。`, wrongCount: 1, lastWrongAt: '2026-10-18T08:00:00.000Z',
  fixed: false, levelCode: 'HSK3', lesson, test: null, ai: { attemptId: 900 + id, questionKey: null }, ...extra,
});
const examRow = row(5, { source: 'exam', type: 'single_choice', skill: 'reading', preview: 'Câu thi 5', lesson: null, test: { id: 3, title: 'HSK 3 – Đề 04' }, ai: { attemptId: 31, questionKey: 'q12' }, wrongCount: 3 });
const summary = (total: number) => ({ total, lessons: total ? [{ ...lesson, count: 2 }] : [], levels: total ? [{ levelCode: 'HSK3', count: total }] : [] });

async function show(Screen: () => React.JSX.Element, request: jest.Mock) {
  const session: AuthSession = {
    getStatus: () => 'signed-in', subscribe: () => () => undefined, restore: jest.fn(), login: jest.fn(), register: jest.fn(), request, logout: jest.fn(),
  };
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <SessionProvider session={session}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = async (label: string) => act(async () => fireEvent.press(screen.getByLabelText(label)));
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.value = {};
});

describe('Sổ lỗi', () => {
  const paths = (request: jest.Mock) => request.mock.calls.map(([path]) => String(path));

  it('counts, lists and filters open mistakes; a lesson row starts the session there, an exam row opens its review', async () => {
    const request = jest.fn(async (path: string) => {
      if (path.startsWith('/learning/mistakes/summary')) return ok(summary(3));
      return ok([row(1, { wrongCount: 2 }), examRow], pagination(1, 1));
    });
    await show(MistakesScreen, request);
    expect(await screen.findByText('3 câu sai')).toBeTruthy();
    // FIX2 P4: the lesson-only summary decides "Ôn lại câu sai", as on the web.
    expect(paths(request)).toEqual(['/learning/mistakes/summary?status=open', '/learning/mistakes?page=1&limit=20&status=open', '/learning/mistakes/summary?status=open&source=lesson']);
    expect(screen.getAllByRole('radio').map((chip) => chip.props.accessibilityLabel)).toEqual(['Tất cả', 'Bài 4 · Mua sắm', 'HSK 3']);
    expect(screen.getByText('Sai 2 lần')).toBeTruthy();
    expect(screen.queryByText('Xem thêm')).toBeNull();

    await press('Ôn câu sai: 我1＿＿。 Bài 4 · Mua sắm, ngày 18/10/2026, sai 2 lần');
    expect(mockRouter.navigate).toHaveBeenLastCalledWith({ pathname: '/review/mistakes-session', params: { start: '1' } });
    await press('Xem lại câu sai: Câu thi 5 HSK 3 – Đề 04, ngày 18/10/2026, sai 3 lần');
    expect(mockRouter.navigate).toHaveBeenLastCalledWith('/exam/review/31?q=q12');
    await press('Ôn lại câu sai');
    expect(mockRouter.navigate).toHaveBeenLastCalledWith({ pathname: '/review/mistakes-session', params: {} });

    await press('Bài 4 · Mua sắm');
    expect(paths(request).filter((path) => path.startsWith('/learning/mistakes?')).at(-1)).toBe('/learning/mistakes?page=1&limit=20&status=open&lessonId=7');
    expect(screen.getByRole('radio', { name: 'Bài 4 · Mua sắm' }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('offers "Ôn lại câu sai" only when the chosen filter has lesson mistakes (FIX2 P4)', async () => {
    const both = { total: 3, lessons: [{ ...lesson, count: 2 }], levels: [{ levelCode: 'HSK3', count: 2 }, { levelCode: 'HSK4', count: 1 }] };
    const lessonOnly = { total: 2, lessons: [{ ...lesson, count: 2 }], levels: [{ levelCode: 'HSK3', count: 2 }] };
    const request = jest.fn(async (path: string) => {
      if (path.startsWith('/learning/mistakes/summary')) return ok(path.includes('source=lesson') ? lessonOnly : both);
      return ok([row(1)], pagination(1, 1));
    });
    await show(MistakesScreen, request);
    await screen.findByText('3 câu sai');
    expect(screen.getByLabelText('Ôn lại câu sai')).toBeTruthy();
    await press('HSK 4');
    expect(paths(request).at(-1)).toBe('/learning/mistakes/summary?status=open&source=lesson');
    expect(screen.queryByLabelText('Ôn lại câu sai')).toBeNull();
    await press('HSK 3');
    await press('Ôn lại câu sai');
    expect(mockRouter.navigate).toHaveBeenLastCalledWith({ pathname: '/review/mistakes-session', params: { levelCode: 'HSK3' } });
  });

  it('"Đã sửa" switches to fixed rows, which open nothing, and hides the session button', async () => {
    const request = jest.fn(async (path: string) => {
      const fixed = path.includes('status=fixed');
      if (path.startsWith('/learning/mistakes/summary')) return ok(summary(fixed ? 1 : 3));
      return ok([row(1, { fixed })], pagination(1, 1));
    });
    await show(MistakesScreen, request);
    await screen.findByText('3 câu sai');
    expect(screen.getByRole('switch', { name: 'Đã sửa' }).props.accessibilityState).toMatchObject({ checked: false });
    await press('Đã sửa');
    expect(await screen.findByText('1 câu đã sửa')).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith('1 câu đã sửa');
    expect(paths(request).at(-1)).toBe('/learning/mistakes?page=1&limit=20&status=fixed');
    expect(screen.queryByLabelText('Ôn lại câu sai')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Ôn câu sai/ })).toBeNull();
    expect(screen.getByLabelText('我1＿＿。 Bài 4 · Mua sắm, ngày 18/10/2026, sai 1 lần, Đã sửa')).toBeTruthy();
  });

  it('"Xem thêm" appends the next page; a failed page says so and keeps the rows', async () => {
    let second: Response | null = fail(500);
    const request = jest.fn(async (path: string) => {
      if (path.startsWith('/learning/mistakes/summary')) return ok(summary(21));
      if (path.includes('page=2')) return second ?? ok([row(2)], pagination(2, 2));
      return ok([row(1)], pagination(1, 2));
    });
    await show(MistakesScreen, request);
    await screen.findByText('Xem thêm');
    await press('Xem thêm');
    expect(screen.getByText('Không tải được nội dung. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.getByText('我1＿＿。')).toBeTruthy();
    second = null;
    await press('Xem thêm');
    expect(screen.getByText('我2＿＿。')).toBeTruthy();
    expect(screen.queryByText('Xem thêm')).toBeNull();
  });

  it('with no mistake at all says so (Q456) and leads back to Ôn tập', async () => {
    const request = jest.fn(async (path: string) => (path.startsWith('/learning/mistakes/summary') ? ok(summary(0)) : ok([], pagination(1, 0))));
    await show(MistakesScreen, request);
    expect(await screen.findByText('Chưa có câu sai nào')).toBeTruthy();
    expect(screen.queryByLabelText('Ôn lại câu sai')).toBeNull();
    await press('Về Ôn tập');
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe('Ôn câu sai', () => {
  const choices = [{ id: 'a', text: '一' }, { id: 'b', text: '二' }];
  const exercise = (id: number) => ({ id, topicId: null, type: 'mcq', prompt: `Câu hỏi ${id}`, content: { options: choices }, version: 1, orderIndex: id, media: null, latestAttempt: { attemptId: 1 } });
  const activity = (exercises: unknown[]) => ({
    state: 'current', lesson: { id: 7, title: 'Mua sắm', description: null }, level: { code: 'HSK3' }, position: 4,
    progress: { status: 'learning', completionPercent: 50 }, topics: [], standaloneExercises: exercises,
  });

  function backend(results: (object | number)[]) {
    return jest.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const next = results.shift() ?? 500;
        return typeof next === 'number' ? fail(next) : ok({ attemptId: 77, ...next }, {}, 201);
      }
      if (path.startsWith('/learning/mistakes?')) return ok([row(1), row(2), row(3), row(4), row(9, { fixed: true })], pagination(1, 1));
      if (path === '/learning/lessons/7/activity') return ok(activity([exercise(1), exercise(2), exercise(3)]));
      if (path === '/ai/status') return fail(404);
      throw new Error(`unexpected ${path}`);
    });
  }

  it('reviews the open lesson items from the start one, notes a miss will come back, skips the gone ones, and sums up', async () => {
    mockParams.value = { start: '2', lessonId: '7' };
    const request = backend([{ isCorrect: false, explanation: '二 là hai.', correctAnswer: { optionId: 'b' } }, { isCorrect: true, explanation: null }, 404]);
    await show(MistakesSessionScreen, request);
    expect(await screen.findByText('Câu hỏi 2')).toBeTruthy();
    expect(request.mock.calls[0]?.[0]).toBe('/learning/mistakes?page=1&limit=50&source=lesson&status=open&lessonId=7');
    expect(screen.getByText('Ôn câu sai')).toBeTruthy();
    expect(screen.getByLabelText('Câu 1 trên 4')).toBeTruthy();

    await press('一');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    expect(screen.getByText('Đáp án đúng: 二')).toBeTruthy();
    expect(screen.getByText('Câu này sẽ quay lại ở phiên ôn sau. Bạn chưa thể làm lại ngay trong phiên này.')).toBeTruthy();
    expect(screen.queryByText('Thử lại')).toBeNull();
    await press('Tiếp tục');

    expect(screen.getByText('Câu hỏi 1')).toBeTruthy();
    await press('二');
    expect(screen.getByText('Chính xác')).toBeTruthy();
    expect(screen.queryByText(/quay lại ở phiên ôn sau/)).toBeNull();
    await press('Tiếp tục');

    // Exercise 3: the attempt finds it gone.
    await press('二');
    expect(screen.getByText('Câu này hiện không ôn được nên được bỏ qua.')).toBeTruthy();
    await press('Tiếp tục');
    // Exercise 4 is no longer in its lesson.
    expect(screen.getByText('Câu này hiện không ôn được nên được bỏ qua.')).toBeTruthy();
    await press('Tiếp tục');

    expect(screen.getByText('Bạn đã ôn xong 4 câu')).toBeTruthy();
    expect(screen.getByText('Đúng 1 · Chưa đúng 1 · Bỏ qua 2')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Bạn đã ôn xong 4 câu. Đúng 1 · Chưa đúng 1 · Bỏ qua 2');
    await press('Về sổ lỗi');
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('passes over an exercise that came back ungraded: neither right nor wrong (Q531)', async () => {
    mockParams.value = { start: '2', lessonId: '7' };
    await show(MistakesSessionScreen, backend([{ isCorrect: null, score: null, explanation: null }, { isCorrect: true, explanation: null }, { isCorrect: true, explanation: null }]));
    await screen.findByText('Câu hỏi 2');
    await press('一');
    expect(screen.getByText('Câu này hiện không ôn được nên được bỏ qua.')).toBeTruthy();
    expect(screen.queryByText('Chưa đúng')).toBeNull();
    await press('Tiếp tục');
    for (let left = 0; left < 2; left += 1) {
      await press('二');
      await press('Tiếp tục');
    }
    await press('Tiếp tục');
    expect(screen.getByText('Đúng 2 · Chưa đúng 0 · Bỏ qua 2')).toBeTruthy();
  });

  it('"Hỏi AI" names the question by its place in the lesson, not in the queue (FIX2 P5)', async () => {
    mockParams.value = { start: '2', lessonId: '7' };
    const ai = backend([{ isCorrect: false, explanation: null, correctAnswer: { optionId: 'b' } }]);
    const request = jest.fn(async (path: string, init?: RequestInit) =>
      path === '/ai/status' ? ok({ available: true, tutorEnabled: true, used: 0, limit: 10, remaining: 10, resetsAt: meta.timestamp }) : ai(path, init),
    );
    await show(MistakesSessionScreen, request);
    expect(await screen.findByText('Câu hỏi 2')).toBeTruthy();
    expect(screen.getByLabelText('Câu 1 trên 4')).toBeTruthy();
    await press('一');
    await press('Hỏi AI về Câu 2');
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/assistant/[id]', params: { id: 'new', exerciseAttemptId: '77', n: '2' } });
  });

  it('with nothing open to review says so', async () => {
    const request = jest.fn(async (path: string) => {
      if (path.startsWith('/learning/mistakes?')) return ok([], pagination(1, 0));
      if (path === '/ai/status') return fail(404);
      throw new Error(`unexpected ${path}`);
    });
    await show(MistakesSessionScreen, request);
    expect(await screen.findByText('Không có câu sai nào để ôn.')).toBeTruthy();
  });
});
