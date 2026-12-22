/** Tra từ (mockup dictionary.html; behaviour of web dictionary-search.tsx), M7.7c Pha C. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DictionaryScreen from '../app/dictionary';
import { NetworkError, type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { STATE_TEXT } from '../ui/screen-state';

const mockParams: { from?: string; q?: string } = {};
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; back: jest.Mock } }>('expo-router');

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const fail = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code, message: 'x' }, meta }), { status });
const word = (id: number, hanzi: string, over: object = {}) => ({
  id,
  hanzi,
  pinyin: 'xué xí',
  pinyinTone: 'xue2 xi2',
  meanings: [{ en: 'to study', vi: 'học tập' }],
  level: 'HSK 1',
  ...over,
});

type Pending = { query: string; signal?: AbortSignal | null; answer: (reply: Response | Error) => void };
let pending: Pending[] = [];
const request = jest.fn(
  (path: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      pending.push({
        query: decodeURIComponent(path.replace('/dictionary?query=', '')),
        signal: init?.signal,
        answer: (reply) => (reply instanceof Error ? reject(reply) : resolve(reply)),
      });
    }),
);
const session = { request } as Pick<AuthSession, 'request'>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeEach(() => {
  delete mockParams.from;
  delete mockParams.q;
  pending = [];
  jest.clearAllMocks();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

async function show() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session as never}>
        <DictionaryScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const box = () => screen.getByLabelText('Tra từ: chữ Hán, pinyin hoặc nghĩa tiếng Việt');
const type = (text: string) => act(async () => void fireEvent.changeText(box(), text));
const wait = (ms = 300) => act(() => jest.advanceTimersByTimeAsync(ms));
const answer = (index: number, reply: Response | Error) => act(async () => pending[index]!.answer(reply));
const press = (name: string | RegExp) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));
/** Return on the keyboard: the event carries the field's own text. */
const submit = (text: string) => act(async () => void fireEvent(box(), 'submitEditing', { nativeEvent: { text } }));
const rows = () => screen.queryAllByRole('link').map((row) => row.props.accessibilityLabel as string);

describe('the empty box', () => {
  it('asks for a word and sends nothing', async () => {
    await show();
    expect(screen.getByText('Nhập từ cần tra')).toBeTruthy();
    expect(screen.getByText('Gõ chữ Hán, pinyin hoặc nghĩa tiếng Việt để tra từ.')).toBeTruthy();
    await type('   ');
    await wait(1000);
    expect(request).not.toHaveBeenCalled();
  });

  it('is the "Tra từ" tab', async () => {
    await show();
    expect(screen.getByRole('tab', { name: 'Tra từ' }).props.accessibilityState).toMatchObject({ selected: true });
  });
});

describe('the pronunciation hint (Q530)', () => {
  const HINT = 'Mở một từ, bấm micro để chấm thanh điệu.';

  it('stands above the search box when a "Phát âm" entry opened the screen', async () => {
    mockParams.from = 'phat-am';
    await show();
    expect(screen.getByText(HINT)).toBeTruthy();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf(HINT)).toBeLessThan(tree.indexOf('"search-box"'));
  });

  it.each([undefined, 'khac'])('is not there with from=%s', async (from) => {
    mockParams.from = from;
    await show();
    expect(screen.queryByText(HINT)).toBeNull();
  });
});

describe('opened with a word (Q562, the handwriting tab)', () => {
  it('has it in the box and searches for it at once', async () => {
    mockParams.q = '币安';
    await show();
    expect(box().props.value).toBe('币安');
    expect(pending.map((call) => call.query)).toEqual(['币安']);
    await answer(0, ok([word(1, '币安')]));
    expect(screen.getByText('Kết quả (1)')).toBeTruthy();
  });

  it('gives the request up when the screen is left', async () => {
    mockParams.q = '币安';
    await show();
    await screen.unmount();
    expect(pending[0]!.signal?.aborted).toBe(true);
  });
});

describe('searching', () => {
  it('waits 300 ms after the last key and sends only that query', async () => {
    await show();
    for (const text of ['x', 'xu', 'xue']) {
      await type(text);
      await wait(100);
    }
    expect(request).not.toHaveBeenCalled();
    await wait(200);
    expect(pending.map((call) => call.query)).toEqual(['xue']);
  });

  it('lists the rows with their count, and opens a word', async () => {
    await show();
    await type('xue');
    await wait();
    await answer(0, ok([word(12, '学习'), word(13, '学生', { meanings: [{ en: 'student', vi: null }], level: null })]));
    expect(screen.getByText('Kết quả (2)')).toBeTruthy();
    expect(rows()).toEqual(['学习 xuéxí: học tập, HSK 1', '学生 xuéxí: Chưa có nghĩa tiếng Việt']);
    expect(screen.queryByText('student')).toBeNull();
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: /^学生/ })));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '13' } });
  });

  it('gives up the request typed over, and never shows its answer', async () => {
    await show();
    await type('a');
    await wait();
    await type('ab');
    expect(pending[0]!.signal?.aborted).toBe(true);
    await wait();
    // The old answer arrives late (a server that answered before the abort reached it).
    await answer(0, ok([word(1, '啊')]));
    expect(rows()).toEqual([]);
    await answer(1, ok([word(2, '爱')]));
    expect(rows()).toEqual(['爱 xuéxí: học tập, HSK 1']);
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
  });

  it('does not let a slow old answer replace a newer one', async () => {
    await show();
    await type('a');
    await wait();
    await type('ab');
    await wait();
    await answer(1, ok([word(2, '爱')]));
    await answer(0, ok([word(1, '啊')]));
    expect(rows()).toEqual(['爱 xuéxí: học tập, HSK 1']);
  });

  it('says when nothing matches', async () => {
    await show();
    await type('zzz');
    await wait();
    await answer(0, ok([]));
    expect(screen.getByText('Kết quả (0)')).toBeTruthy();
    expect(screen.getByText('Không tìm thấy kết quả')).toBeTruthy();
    expect(screen.getByText('Thử nhập chữ Hán khác, pinyin không dấu hoặc nghĩa tiếng Việt.')).toBeTruthy();
  });

  it('empties with the clear button, back to the hint, without a request', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'Xoá nội dung tìm kiếm' })).toBeNull();
    await type('xue');
    await press('Xoá nội dung tìm kiếm');
    await wait(1000);
    expect(box().props.value).toBe('');
    expect(screen.getByText('Nhập từ cần tra')).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });
});

describe('Return', () => {
  it('opens the first result only when the list answers what the box holds', async () => {
    await show();
    await type('xue');
    await wait();
    await answer(0, ok([word(12, '学习')]));
    await type('xueq');
    await submit('xueq');
    expect(router.navigate).not.toHaveBeenCalled();
    await type('xue');
    await wait();
    await answer(pending.length - 1, ok([word(12, '学习')]));
    await submit('xue');
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '12' } });
  });

  it('judges by the field’s own text, which may not have rendered yet', async () => {
    await show();
    await type('xue');
    await wait();
    await answer(0, ok([word(12, '学习')]));
    await submit('xues');
    expect(router.navigate).not.toHaveBeenCalled();
  });
});

describe('failures', () => {
  it('says lightly to slow down, without the rows of the string typed before', async () => {
    await show();
    await type('x');
    await wait();
    await answer(0, ok([word(12, '学习')]));
    await type('xu');
    await wait();
    await answer(1, fail(429, 'RATE_LIMITED'));
    expect(screen.getByText('Bạn tra quá nhanh. Đợi một lát rồi thử lại.')).toBeTruthy();
    expect(rows()).toEqual([]);
    expect(screen.getByText('Kết quả')).toBeTruthy();
    expect(screen.queryByText('Không tải được nội dung. Vui lòng thử lại.')).toBeNull();
    expect(screen.queryByText('Gõ chữ Hán, pinyin hoặc nghĩa tiếng Việt để tra từ.')).toBeNull();
    await press('Thử lại');
    expect(pending[2]!.query).toBe('xu');
    await answer(2, ok([word(13, '需')]));
    expect(screen.queryByText('Bạn tra quá nhanh. Đợi một lát rồi thử lại.')).toBeNull();
    expect(rows()).toHaveLength(1);
  });

  it('keeps the rows that answer what the box holds when asked to slow down', async () => {
    await show();
    await type('x');
    await wait();
    await answer(0, ok([word(12, '学习')]));
    await type('xu');
    await type('x');
    await wait();
    await answer(1, fail(429, 'RATE_LIMITED'));
    expect(screen.getByText('Bạn tra quá nhanh. Đợi một lát rồi thử lại.')).toBeTruthy();
    expect(rows()).toHaveLength(1);
    expect(screen.getByText('Kết quả (1)')).toBeTruthy();
  });

  it('shows the offline state and reruns at once on "Thử lại"', async () => {
    await show();
    await type('x');
    await wait();
    await answer(0, new NetworkError());
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    await press('Thử lại');
    expect(pending).toHaveLength(2);
    await answer(1, ok([word(12, '学习')]));
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
  });

  it('shows the web error for any other failure', async () => {
    await show();
    await type('x');
    await wait();
    await answer(0, fail(500, 'INTERNAL_ERROR'));
    expect(screen.getByText('Không tải được nội dung. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.getByText('Kết quả')).toBeTruthy();
    await press('Thử lại');
    expect(pending).toHaveLength(2);
  });

  it.each([
    ['offline', () => new NetworkError(), STATE_TEXT.offline],
    ['error', () => fail(500, 'INTERNAL_ERROR'), STATE_TEXT.error],
  ] as const)('reads a repeated %s out again after "Thử lại"', async (_kind, failure, text) => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await show();
    await type('x');
    await wait();
    await answer(0, failure());
    await press('Thử lại');
    await answer(1, failure());
    expect(screen.getByText(text)).toBeTruthy();
    expect(said.mock.calls.filter(([spoken]) => spoken === text)).toHaveLength(2);
    said.mockRestore();
  });

  it('reads a repeated "slow down" out again after "Thử lại", keeping the rows shown', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await show();
    await type('x');
    await wait();
    await answer(0, ok([word(12, '学习')]));
    await type('xu');
    await type('x');
    await wait();
    await answer(1, fail(429, 'RATE_LIMITED'));
    await press('Thử lại');
    expect(rows()).toHaveLength(1);
    await answer(2, fail(429, 'RATE_LIMITED'));
    expect(rows()).toHaveLength(1);
    expect(said.mock.calls.filter(([spoken]) => spoken === 'Bạn tra quá nhanh. Đợi một lát rồi thử lại.')).toHaveLength(2);
    said.mockRestore();
  });
});

describe('large text (mockup note 37, at most 299 CSS px)', () => {
  const window = Dimensions.get('window');
  const textSize = (fontScale: number) => Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale } });
  afterEach(() => Dimensions.set({ window }));
  const style = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

  async function showResults() {
    await show();
    await type('xue');
    await wait();
    await answer(0, ok([word(12, '学习')]));
  }

  it('keeps the tools and the rows on one line at the normal size', async () => {
    textSize(1);
    await showResults();
    expect(style('search-box').flexDirection).toBe('row');
    expect(style('result-12').flexDirection).toBe('row');
  });

  it('puts the tools under the input and stacks a row when the text is large', async () => {
    textSize(2);
    await showResults();
    expect(style('search-box').flexDirection).toBe('column');
    expect(style('search-tools').borderTopWidth).toBe(1);
    expect(style('search-tools').borderLeftWidth).toBe(0);
    expect(style('result-12').flexDirection).toBe('column');
  });
});

describe('what comes later (Q67)', () => {
  it('"Tra bằng ảnh chụp" opens the camera lookup (M7.5b Pha B1)', async () => {
    await show();
    await press('Tra bằng ảnh chụp');
    expect(router.navigate).toHaveBeenCalledWith('/ocr');
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
  });

  it('"Tra bằng chữ viết tay" opens the handwriting tab of Nhận diện chữ (M7.5a)', async () => {
    await show();
    await press('Tra bằng chữ viết tay');
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/ocr', params: { tab: 'viet-tay' } });
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
  });

  it.each(['Lịch sử tra cứu', 'Tra bằng giọng nói', 'Xem thêm trong Từ điển Hán Lộ'])(
    'says "%s" is coming',
    async (name) => {
      await show();
      await press(name);
      expect(screen.getByText('Tính năng sắp ra mắt.')).toBeTruthy();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('reads the toast out on iOS', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await show();
    await press('Tra bằng giọng nói');
    expect(said).toHaveBeenCalledWith('Tính năng sắp ra mắt.');
    said.mockRestore();
  });

  it('goes back to home from the app bar', async () => {
    await show();
    await press('Quay lại');
    expect(router.replace).toHaveBeenCalledWith('/home');
  });
});

describe('the machine translation card (Q569)', () => {
  const binance = {
    source: 'Binance',
    target: '币安',
    sourceLang: 'en',
    targetLang: 'zh-CN',
    pinyin: 'bì ān',
    words: [
      { id: 31, hanzi: '币', pinyin: 'bì' },
      { id: 32, hanzi: '安', pinyin: 'ān' },
    ],
  };
  const paths = () => request.mock.calls.map(([path]) => path);
  const card = () => screen.queryByTestId('machine-translation');

  async function noEntryFor(query: string) {
    await show();
    await type(query);
    await wait();
    await answer(0, ok([]));
  }

  it('asks for a translation only after an empty answer, and shows it under "Không tìm thấy"', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await noEntryFor('Binance');
    expect(paths()).toEqual(['/dictionary?query=Binance', '/dictionary/translate?query=Binance']);
    await answer(1, ok(binance));

    expect(screen.getByText('Không tìm thấy kết quả')).toBeTruthy();
    expect(card()).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Bản dịch máy' })).toBeTruthy();
    expect(screen.getByText('Binance')).toBeTruthy();
    expect(screen.getByText('币安')).toBeTruthy();
    expect(screen.getByText('bì ān')).toBeTruthy();
    expect(screen.getByText('Dịch bởi Google Dịch, có thể chưa chính xác.')).toBeTruthy();
    expect(said.mock.calls.filter(([text]) => text === 'Bản dịch máy: 币安')).toHaveLength(1);
    said.mockRestore();
  });

  it('opens a word from its chip', async () => {
    await noEntryFor('Binance');
    await answer(1, ok(binance));
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: '币 bì' })));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '31' } });
  });

  it('shows the Vietnamese meaning for a Han query', async () => {
    await noEntryFor('币安');
    await answer(1, ok({ ...binance, source: '币安', target: 'Binance', sourceLang: 'zh-CN', targetLang: 'vi', pinyin: null }));
    expect(screen.getByText('Binance')).toBeTruthy();
    expect(screen.queryByText('bì ān')).toBeNull();
  });

  it('never asks when the query has entries', async () => {
    await show();
    await type('xue');
    await wait();
    await answer(0, ok([word(12, '学习')]));
    expect(paths()).toEqual(['/dictionary?query=xue']);
    expect(card()).toBeNull();
  });

  it.each([
    ['a 503', () => fail(503, 'DICTIONARY_TRANSLATE_UNAVAILABLE')],
    ['no network', () => new NetworkError()],
  ])('shows no card on %s and keeps "Không tìm thấy"', async (_name, reply) => {
    await noEntryFor('Binance');
    await answer(1, reply());
    expect(card()).toBeNull();
    expect(screen.getByText('Không tìm thấy kết quả')).toBeTruthy();
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
  });
});
