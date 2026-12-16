/** "Lịch sử thi" (api.md A.9d GET /exam/attempts; web learn/exam/history below 1024px, Q213, Q214, Q224), M7.7c Pha F. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamHistoryScreen from '../app/exam/history';
import { SessionProvider } from '../auth/session-context';
import { examServer, fail, historyItem, ok, type ExamCall, type ExamServerOptions, type HistoryItem } from '../../test-support/exam-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      mockFocus.push(effect);
      const cleanup = effect();
      return () => {
        mockFocus.splice(mockFocus.indexOf(effect), 1);
        cleanup?.();
      };
    }, [effect]),
}));
/** What the screen does each time it comes into view. */
const mockFocus: (() => void | (() => void))[] = [];
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; dismissTo: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const level = (id: number) => ({ id, name: `HSK ${id}`, orderIndex: id, code: `HSK${id}`, minBand: id, maxBand: id });
const isHistory = (call: ExamCall) => call.path.startsWith('/exam/attempts?');
const OFFLINE = 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.';
const FAILED = 'Không tải được nội dung. Vui lòng thử lại.';

/** Levels HSK 1–3 beside the exam routes. */
function server({ levelsFail = false, ...options }: ExamServerOptions & { levelsFail?: boolean } = {}) {
  return examServer({
    status: 'submitted',
    ...options,
    route: (call) => options.route?.(call) ?? (call.path === '/levels' ? (levelsFail ? fail(500, 'INTERNAL_ERROR') : ok([1, 2, 3].map(level))) : undefined),
  });
}
/** 25 attempts, newest first: "Lần 25" … "Lần 1"; the oldest five are HSK 2. */
const many = (): HistoryItem[] =>
  Array.from({ length: 25 }, (_, index) => historyItem({ attemptId: 125 - index, testTitle: `Lần ${25 - index}`, levelCode: index >= 20 ? 'HSK2' : 'HSK1' }));

beforeEach(() => jest.clearAllMocks());

const settle = () => act(async () => new Promise<void>((resolve) => void setImmediate(() => resolve())));

async function show(api: ReturnType<typeof server>) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: api.request } as never}>
        <ExamHistoryScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

const press = async (role: 'button' | 'radio', name: string | RegExp) => {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await settle();
};
/** The screen on top closes: this one is in view again. */
const refocus = async () => {
  await act(async () => mockFocus.forEach((effect) => void effect()));
  await settle();
};
const lastRead = (api: ReturnType<typeof server>) => api.histories().at(-1)?.path;
const chips = () =>
  within(screen.getByLabelText('Lọc lịch sử thi theo cấp HSK'))
    .getAllByRole('radio')
    .map((chip) => [chip.props.accessibilityLabel, chip.props.accessibilityState.checked]);

describe('the history', () => {
  it('reads the first 20 attempts of every level, with "Tất cả" chosen', async () => {
    const api = server({ history: many() });
    await show(api);
    expect(screen.getByRole('header', { name: 'Lịch sử thi' })).toBeTruthy();
    expect(api.histories().map((call) => call.path)).toEqual(['/exam/attempts?page=1&limit=20']);
    expect(chips()).toEqual([['Tất cả', true], ['HSK 1', false], ['HSK 2', false], ['HSK 3', false]]);
    expect(screen.getByRole('header', { name: '25 lần thi' })).toBeTruthy();
    expect(screen.getByText('Lần 25')).toBeTruthy();
    expect(screen.getByText('Lần 6')).toBeTruthy();
    expect(screen.queryByText('Lần 5')).toBeNull();
  });

  it('a row shows the test, the day, the three skills, the total and the pass state, and opens the result', async () => {
    await show(server());
    const label = 'Đề thi thử HSK 1 - số 1, 07/12/2026, Nghe 100, Đọc 60, Viết —, Tổng 160/200, Đạt';
    const row = within(screen.getByRole('button', { name: label }));
    expect(row.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
    expect(row.getByText('07/12/2026')).toBeTruthy();
    for (const [skill, score] of [['Nghe', '100'], ['Đọc', '60'], ['Viết', '—']]) {
      expect(row.getByText(skill)).toBeTruthy();
      expect(row.getByText(score)).toBeTruthy();
    }
    expect(row.queryByText('Nói')).toBeNull();
    expect(row.getByText('Tổng 160/200')).toBeTruthy();
    expect(row.getByText('Đạt')).toBeTruthy();
    await press('button', label);
    // Marked as opened from here: back on the result then returns here.
    expect(router.navigate).toHaveBeenCalledWith('/exam/result/41?from=history');
  });

  it.each([
    ['failed', { passed: false, score: 90 }, 'Chưa đạt', 'Tổng 90/200'],
    ['no pass score', { passed: null, passScore: null }, '—', 'Tổng 160/200'],
    ['not graded yet', { passed: null, score: null, maxScore: null, skills: [] }, 'Đang chấm', 'Tổng —'],
  ])('a row that %s reads its badge and total, and still opens the result', async (_name, over, badge, total) => {
    await show(server({ history: [historyItem({ attemptId: 40, status: 'timed_out', ...over })] }));
    const row = screen.getByRole('button', { name: new RegExp(`${total}, ${badge}$`) });
    expect(within(row).getByText(total)).toBeTruthy();
    // No word for how the attempt ended: the web has none.
    expect(screen.queryByText(/Hết giờ|Đã nộp|Đang làm/)).toBeNull();
    await act(async () => void fireEvent.press(row));
    expect(router.navigate).toHaveBeenCalledWith('/exam/result/40?from=history');
  });

  it('states the pass score when every attempt is on screen and shares it', async () => {
    await show(server({ history: [historyItem(), historyItem({ attemptId: 40, score: 90, passed: false })] }));
    expect(screen.getByText('Điểm đạt HSK 1 là từ 120/200.')).toBeTruthy();
  });

  it('does not state it while other attempts are on another page', async () => {
    await show(server({ history: many().map((item) => ({ ...item, levelCode: 'HSK1' })) }));
    expect(screen.queryByText(/Điểm đạt HSK 1 là từ/)).toBeNull();
  });

  it('back leads to the list of tests', async () => {
    await show(server());
    await press('button', 'Quay lại danh sách đề thi');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam');
  });
});

describe('the level filter and the pages', () => {
  it('a level chip reads that level from page 1', async () => {
    const api = server({ history: many() });
    await show(api);
    await press('button', 'Trang sau');
    await press('radio', 'HSK 2');
    expect(lastRead(api)).toBe('/exam/attempts?page=1&limit=20&levelCode=HSK2');
    expect(chips()).toEqual([['Tất cả', false], ['HSK 1', false], ['HSK 2', true], ['HSK 3', false]]);
    expect(screen.getByRole('header', { name: '5 lần thi' })).toBeTruthy();
    expect(screen.getByText('Lần 5')).toBeTruthy();
    expect(screen.queryByText('Lần 25')).toBeNull();
    await press('radio', 'Tất cả');
    expect(lastRead(api)).toBe('/exam/attempts?page=1&limit=20');
  });

  it('moves with "Trang sau" and "Trang trước", keeping the level', async () => {
    const api = server({ history: many().map((item) => ({ ...item, levelCode: 'HSK1' })) });
    await show(api);
    await press('radio', 'HSK 1');
    expect(within(screen.getByLabelText('Phân trang lịch sử thi')).getByText('Trang 1/2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Trang trước' })).toBeNull();

    await press('button', 'Trang sau');
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20&levelCode=HSK1');
    expect(screen.getByText('Trang 2/2')).toBeTruthy();
    expect(screen.getByText('Lần 5')).toBeTruthy();
    expect(screen.queryByText('Lần 6')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull();

    await press('button', 'Trang trước');
    expect(lastRead(api)).toBe('/exam/attempts?page=1&limit=20&levelCode=HSK1');
    expect(screen.getByText('Lần 25')).toBeTruthy();
  });

  it('offers no pages for a single page', async () => {
    await show(server());
    expect(screen.getByRole('header', { name: '1 lần thi' })).toBeTruthy();
    expect(screen.queryByLabelText('Phân trang lịch sử thi')).toBeNull();
    expect(screen.queryByText('Trang 1/1')).toBeNull();
  });

  it('a page past the end leads back to page 1', async () => {
    const history = many();
    const api = server({ history });
    await show(api);
    history.splice(5);
    await press('button', 'Trang sau');
    expect(api.histories().map((call) => call.path).slice(-2)).toEqual(['/exam/attempts?page=2&limit=20', '/exam/attempts?page=1&limit=20']);
    expect(screen.getByRole('header', { name: '5 lần thi' })).toBeTruthy();
    expect(screen.getByText('Lần 25')).toBeTruthy();
    expect(screen.queryByLabelText('Phân trang lịch sử thi')).toBeNull();
  });
});

describe('without attempts to show', () => {
  it('no attempt at all: says so and leads to the tests', async () => {
    await show(server({ history: [] }));
    expect(screen.getByText('Chưa có lần thi nào')).toBeTruthy();
    expect(screen.getByText('Các lần thi thử của bạn sẽ được lưu tại đây kèm điểm từng phần.')).toBeTruthy();
    expect(screen.getByRole('header', { name: '0 lần thi' })).toBeTruthy();
    expect(chips()[0]).toEqual(['Tất cả', true]);
    await press('button', 'Chọn đề thi');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam');
  });

  it('no attempt at the chosen level: says so and leads back to every level', async () => {
    const api = server();
    await show(api);
    await press('radio', 'HSK 3');
    expect(screen.getByText('Chưa có lần thi nào ở cấp này')).toBeTruthy();
    expect(screen.getByText('Xem tất cả các lần thi của bạn ở mọi cấp HSK.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chọn đề thi' })).toBeNull();
    await press('button', 'Xem tất cả');
    expect(lastRead(api)).toBe('/exam/attempts?page=1&limit=20');
    expect(chips()[0]).toEqual(['Tất cả', true]);
    expect(screen.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
  });

  it('loading shows the skeleton', async () => {
    await show(server({ route: (call) => (isHistory(call) ? new Promise<Response>(() => undefined) : undefined) }));
    expect(screen.getByRole('progressbar', { name: 'Đang tải nội dung' })).toBeTruthy();
    expect(screen.queryByLabelText('Lọc lịch sử thi theo cấp HSK')).toBeNull();
  });

  it.each([
    ['a server failure', (api: ReturnType<typeof server>) => api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, isHistory), FAILED],
    ['no network', (api: ReturnType<typeof server>) => api.failNext('network', isHistory), OFFLINE],
    ['levels that cannot be read', (api: ReturnType<typeof server>) => api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, (call) => call.path === '/levels'), FAILED],
    ['a reply that is not the A.9d shape', (api: ReturnType<typeof server>) => api.failNext({ status: 200, code: 'NOT_AN_ENVELOPE' }, isHistory), FAILED],
  ])('%s shows the Q436 sentence alone, and "Thử lại" reads again', async (_name, breakIt, sentence) => {
    const api = server({ history: many() });
    breakIt(api);
    await show(api);
    expect(screen.getByText('Chưa tải được lịch sử thi')).toBeTruthy();
    expect(screen.getByText(sentence)).toBeTruthy();
    // Nothing that would read as data: no chips, no count, no pages.
    expect(screen.queryByLabelText('Lọc lịch sử thi theo cấp HSK')).toBeNull();
    expect(screen.queryByText(/lần thi$/)).toBeNull();
    expect(screen.queryByLabelText('Phân trang lịch sử thi')).toBeNull();
    await press('button', 'Thử lại');
    expect(screen.queryByText('Chưa tải được lịch sử thi')).toBeNull();
    expect(screen.getByRole('header', { name: '25 lần thi' })).toBeTruthy();
  });
});

describe('a read that fails while attempts are on screen', () => {
  it('a failed page change keeps the last good page whole, and says it is not fresh', async () => {
    const api = server({ history: many() });
    await show(api);
    api.failNext('network', isHistory);
    await press('button', 'Trang sau');
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20');
    // The old rows stay only together with the banner.
    expect(screen.getByText(OFFLINE)).toBeTruthy();
    expect(screen.getByText('Lần 25')).toBeTruthy();
    expect(screen.queryByText('Lần 5')).toBeNull();
    // Chips, count and pages are those of the same reply: the page has not moved.
    expect(screen.getByText('Trang 1/2')).toBeTruthy();
    expect(screen.queryByText('Trang 2/2')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trang trước' })).toBeNull();
    expect(screen.getByRole('header', { name: '25 lần thi' })).toBeTruthy();
    expect(chips()[0]).toEqual(['Tất cả', true]);

    // "Trang sau" again asks for page 2, not 3.
    api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, isHistory);
    await press('button', 'Trang sau');
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20');
    expect(screen.getByText('Không tải được nội dung. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.getByText('Trang 1/2')).toBeTruthy();

    // The banner retries the page that was asked for.
    await press('button', 'Thử lại');
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20');
    expect(screen.getByText('Trang 2/2')).toBeTruthy();
    expect(screen.getByText('Lần 5')).toBeTruthy();
    expect(screen.queryByText('Lần 25')).toBeNull();
    expect(screen.queryByText(OFFLINE)).toBeNull();
    expect(screen.queryByText('Không tải được nội dung. Vui lòng thử lại.')).toBeNull();
  });

  it('a failed level change keeps the chip, the count and the rows of the last good reply', async () => {
    const api = server({ history: many() });
    await show(api);
    api.failNext('network', isHistory);
    await press('radio', 'HSK 2');
    expect(lastRead(api)).toBe('/exam/attempts?page=1&limit=20&levelCode=HSK2');
    expect(screen.getByText(OFFLINE)).toBeTruthy();
    expect(chips()).toEqual([['Tất cả', true], ['HSK 1', false], ['HSK 2', false], ['HSK 3', false]]);
    expect(screen.getByRole('header', { name: '25 lần thi' })).toBeTruthy();
    expect(screen.getByText('Lần 25')).toBeTruthy();
    await press('button', 'Thử lại');
    expect(chips()[2]).toEqual(['HSK 2', true]);
    expect(screen.getByRole('header', { name: '5 lần thi' })).toBeTruthy();
    expect(screen.queryByText(OFFLINE)).toBeNull();
  });

  it('a reply that is not the A.9d shape is never drawn: the last good page stays, with the banner', async () => {
    const api = server({ history: many() });
    await show(api);
    api.failNext({ status: 200, code: 'NOT_AN_ENVELOPE' }, isHistory);
    await press('button', 'Trang sau');
    expect(screen.getByText('Không tải được nội dung. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.getByText('Trang 1/2')).toBeTruthy();
    expect(screen.getByText('Lần 25')).toBeTruthy();
  });
});

describe('back in view after a result was opened', () => {
  it('reads the same level and page again: a row graded meanwhile shows its score', async () => {
    const history = many().map((item) => ({ ...item, levelCode: 'HSK1' }));
    history[24] = historyItem({ attemptId: 101, testTitle: 'Lần 1', passed: null, score: null, maxScore: null, skills: [] });
    const api = server({ history });
    await show(api);
    await press('radio', 'HSK 1');
    await press('button', 'Trang sau');
    expect(screen.getByRole('button', { name: /^Lần 1, .*Tổng —, Đang chấm$/ })).toBeTruthy();
    const before = api.histories().length;

    // The result read graded it.
    history[24] = historyItem({ attemptId: 101, testTitle: 'Lần 1' });
    await refocus();
    expect(api.histories()).toHaveLength(before + 1);
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20&levelCode=HSK1');
    expect(screen.getByRole('button', { name: /^Lần 1, .*Tổng 160\/200, Đạt$/ })).toBeTruthy();
    expect(screen.queryByText('Đang chấm')).toBeNull();
    expect(screen.getByText('Trang 2/2')).toBeTruthy();
  });

  it('a re-read that fails keeps the last reply, under the banner that says so', async () => {
    const api = server({ history: many() });
    await show(api);
    api.failNext('network', isHistory);
    await refocus();
    expect(api.histories()).toHaveLength(2);
    expect(screen.getByText(OFFLINE)).toBeTruthy();
    expect(screen.getByRole('header', { name: '25 lần thi' })).toBeTruthy();
    expect(screen.getByText('Lần 25')).toBeTruthy();
    expect(screen.getByText('Trang 1/2')).toBeTruthy();
    await press('button', 'Thử lại');
    expect(screen.queryByText(OFFLINE)).toBeNull();
    expect(screen.getByText('Lần 25')).toBeTruthy();
  });
});

describe('a slow read overtaken by a newer choice', () => {
  it('does not put its own level and page back: "Thử lại" reads what was asked last', async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const real = server({ history: many() });
    const isLevel3 = (call: ExamCall) => call.path.includes('levelCode=HSK3');
    const api = server({ history: many(), route: (call) => (isLevel3(call) ? held.then(() => real.request(call.path)) : undefined) });
    await show(api);
    // HSK 3 has no attempt, and its reply is slow.
    await press('radio', 'HSK 3');
    await press('radio', 'Tất cả');
    api.failNext('network', isHistory);
    await press('button', 'Trang sau');
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20');
    await act(async () => release?.());
    await settle();
    expect(api.histories().filter(isLevel3)).toHaveLength(1);

    expect(screen.getByText(OFFLINE)).toBeTruthy();
    await press('button', 'Thử lại');
    expect(lastRead(api)).toBe('/exam/attempts?page=2&limit=20');
    expect(api.histories().filter(isLevel3)).toHaveLength(1);
    expect(screen.getByText('Trang 2/2')).toBeTruthy();
    expect(chips()[0]).toEqual(['Tất cả', true]);
  });
});
