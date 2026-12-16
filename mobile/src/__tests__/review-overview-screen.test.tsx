/**
 * Tab "Ôn tập" (api.md A.7b overview; content of web review-overview.tsx, look of
 * review-calendar.html) and "Cài đặt ôn tập" (web review-settings.tsx), M7.7c Pha D.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ReviewScreen from '../app/review';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { STATE_TEXT } from '../ui/screen-state';
import { fail, ok, reviewServer, type Call } from '../../test-support/review-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      mockFocus.push(effect);
      return effect();
    }, [effect]),
}));
const mockFocus: (() => void | (() => void))[] = [];
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const overview = {
  timezone: 'Asia/Ho_Chi_Minh',
  dueToday: 12,
  upcoming: { days3: 4, days7: 9, days14: 15 },
  retention7d: 87 as number | null,
  calendar: Array.from({ length: 31 }, (_, day) => ({ date: `2026-12-${String(day + 1).padStart(2, '0')}`, reviewed: day === 1 ? 18 : 0 })),
  recentSessions: [{ sessionId: 41, completedAt: '2026-12-02T20:30:00.000Z', reviewedCount: 20, retentionPercent: 85 as number | null }],
};
const preferences = { dailyCardLimit: 20, levelCodes: [] as string[], levels: [{ code: 'HSK1', name: 'HSK 1' }, { code: 'HSK3', name: 'HSK 3' }] };

type Over = { overview?: Partial<typeof overview>; limit?: boolean; route?: (call: Call) => Response | Error | Promise<Response> | undefined };

function server(over: Over = {}) {
  const state = { limit: over.limit ?? false, preferences: { ...preferences } };
  const api = reviewServer([], (call) => {
    const given = over.route?.(call);
    if (given) return given;
    if (call.path === '/review/overview') return ok({ ...overview, ...over.overview });
    if (call.path === '/review/queue?limit=1') return ok({ dueCount: 0, dailyLimitReached: state.limit, items: [] });
    if (call.path === '/review/preferences') {
      if (call.method === 'PUT') state.preferences = { ...state.preferences, ...(call.body as object) };
      return ok(state.preferences);
    }
    return undefined;
  });
  return { ...api, state };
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
        <ReviewScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

const press = async (name: string | RegExp) => {
  await act(async () => void fireEvent.press(screen.getByRole('button', { name })));
  await settle();
};

describe('the overview', () => {
  it('is the "Ôn tập" tab with the due count, which starts a session', async () => {
    await show(server());
    expect(screen.getByRole('tab', { name: 'Ôn tập' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('Thêm 4 thẻ trong 3 ngày tới')).toBeTruthy();
    await press('Đến hạn hôm nay: 12 thẻ. Bắt đầu ôn');
    expect(router.navigate).toHaveBeenCalledWith('/review/session');
  });

  it('opens Sổ lỗi (M3.6)', async () => {
    await show(server());
    await press('Sổ lỗi');
    expect(router.navigate).toHaveBeenCalledWith('/review/mistakes');
  });

  it('shows the retention, what is coming, the month and the latest sessions in the learner’s timezone (Q268, Q276)', async () => {
    await show(server());
    expect(screen.getByLabelText('Tỷ lệ ghi nhớ 87 phần trăm')).toBeTruthy();
    for (const text of ['3 ngày tới: 4 thẻ', '7 ngày tới: 9 thẻ', '14 ngày tới: 15 thẻ']) expect(screen.getByLabelText(text)).toBeTruthy();
    expect(screen.getByText('Tháng 12, 2026')).toBeTruthy();
    expect(screen.getByLabelText('2 tháng 12: ôn 11–20 thẻ')).toBeTruthy();
    expect(screen.getByLabelText('3 tháng 12: không ôn')).toBeTruthy();
    // 20:30 UTC on the 2nd is already the 3rd in Việt Nam.
    expect(screen.getByLabelText('Ngày 03/12/2026, 20 thẻ, đúng 85%')).toBeTruthy();
    expect(screen.getByText('Lịch sử lưu 30 ngày gần nhất; bảng hiện 5 phiên mới nhất.')).toBeTruthy();
  });

  it('says what is missing when there is no review yet', async () => {
    await show(server({ overview: { retention7d: null, recentSessions: [] } }));
    expect(screen.getByLabelText('Tỷ lệ ghi nhớ: chưa có dữ liệu')).toBeTruthy();
    expect(screen.getByText('Chưa có lượt ôn trong 7 ngày qua')).toBeTruthy();
    expect(screen.queryByText('—')).toBeNull(); // MB-37: it read as an empty progress bar
    expect(screen.getByText('Chưa có phiên ôn nào trong 30 ngày qua.')).toBeTruthy();
  });

  it('leads to the dictionary when nothing is due, and starts nothing', async () => {
    await show(server({ overview: { dueToday: 0 } }));
    expect(screen.getByLabelText('Đến hạn hôm nay: 0 thẻ')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Bắt đầu ôn/ })).toBeNull();
    expect(screen.getByText('Không có thẻ đến hạn')).toBeTruthy();
    expect(screen.getByText('Lưu thêm từ khi học hoặc tra từ, thẻ sẽ đến hạn để ôn.')).toBeTruthy();
    await press('Tra từ');
    expect(router.replace).toHaveBeenCalledWith('/dictionary');
  });

  it('says when today’s limit is used up, and opens the settings from there', async () => {
    await show(server({ limit: true }));
    expect(screen.getByText('Bạn đã ôn đủ số thẻ hôm nay')).toBeTruthy();
    expect(screen.getByText('Thẻ còn lại sẽ chờ đến ngày mai. Đổi số thẻ mỗi ngày trong Cài đặt ôn tập.')).toBeTruthy();
    await press('Cài đặt ôn tập');
    expect(screen.getByText('Số thẻ mỗi ngày')).toBeTruthy();
  });

  it('shows the offline state and reloads on "Thử lại"', async () => {
    let online = false;
    const api = server({ route: (call) => (call.path === '/review/overview' && !online ? new NetworkError() : undefined) });
    await show(api);
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    online = true;
    await press('Thử lại');
    expect(screen.getByText('Thêm 4 thẻ trong 3 ngày tới')).toBeTruthy();
  });

  it('reads again when it comes back into view, after a session', async () => {
    const api = server();
    await show(api);
    const reads = () => api.calls.filter((call) => call.path === '/review/overview').length;
    expect(reads()).toBe(1);
    await act(async () => void mockFocus.at(-1)!());
    await settle();
    expect(reads()).toBe(2);
  });
});

describe('Cài đặt ôn tập (Q279–Q282)', () => {
  async function openSettings(api: ReturnType<typeof server>) {
    await show(api);
    await press('Cài đặt ôn tập');
  }
  const radio = (name: string) => screen.getByRole('radio', { name });
  const checked = (name: string) => radio(name).props.accessibilityState.checked as boolean;
  const choose = (name: string) => act(async () => void fireEvent.press(radio(name)));
  const puts = (api: ReturnType<typeof server>) => api.calls.filter((call) => call.method === 'PUT');

  it('shows the saved values and says nothing about automatic sound (PO 07/12)', async () => {
    await openSettings(server());
    expect(screen.getByText('Áp dụng cho các phiên ôn tiếp theo. Thay đổi được lưu vào tài khoản.')).toBeTruthy();
    expect(checked('20 thẻ')).toBe(true);
    expect(checked('Tất cả cấp')).toBe(true);
    expect(radio('Chỉ HSK 3')).toBeTruthy();
    expect(screen.queryByText(/Tự phát âm/)).toBeNull();
  });

  it('saves the choice and reads the overview again', async () => {
    const api = server();
    await openSettings(api);
    await choose('10 thẻ');
    await choose('Chỉ HSK 3');
    await press('Lưu cài đặt');
    expect(puts(api).map((call) => call.body)).toEqual([{ dailyCardLimit: 10, levelCodes: ['HSK3'] }]);
    expect(screen.getByText('Đã lưu cài đặt ôn tập.')).toBeTruthy();
    expect(api.calls.filter((call) => call.path === '/review/overview')).toHaveLength(2);
    await choose('30 thẻ');
    expect(screen.queryByText('Đã lưu cài đặt ôn tập.')).toBeNull();
  });

  it('goes back to the saved values and says so when the save fails', async () => {
    const api = server({ route: (call) => (call.method === 'PUT' ? fail(500, 'INTERNAL_ERROR') : undefined) });
    await openSettings(api);
    await choose('10 thẻ');
    await choose('Chỉ HSK 1');
    await press('Lưu cài đặt');
    expect(screen.getByText('Chưa lưu được cài đặt. Thử lại sau.')).toBeTruthy();
    expect(checked('20 thẻ')).toBe(true);
    expect(checked('Tất cả cấp')).toBe(true);
  });

  it('sends one save for two quick taps', async () => {
    const api = server({ route: (call) => (call.method === 'PUT' ? new Promise<Response>(() => undefined) : undefined) });
    await openSettings(api);
    const save = screen.getByRole('button', { name: 'Lưu cài đặt' });
    await act(async () => {
      fireEvent.press(save);
      fireEvent.press(save);
    });
    expect(puts(api)).toHaveLength(1);
  });

  it('cannot save what it could not load', async () => {
    const api = server({ route: (call) => (call.path === '/review/preferences' ? new NetworkError() : undefined) });
    await openSettings(api);
    expect(screen.getByText('Chưa tải được cài đặt.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu cài đặt' }).props.accessibilityState).toMatchObject({ disabled: true });
    await press('Huỷ');
    expect(screen.queryByText('Số thẻ mỗi ngày')).toBeNull();
    expect(puts(api)).toHaveLength(0);
  });
});
