/** Luyện viết Hán tự (M7.5a, Q465; mockup hanzi-writing.html without stroke names). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HanziWritingScreen from '../app/hanzi-writing';
import { type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams: { hanzi?: string } = { hanzi: '学习' };
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { back: jest.Mock; replace: jest.Mock; canGoBack: jest.Mock } }>('expo-router');

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const stroke = (y: number) => `M 200 ${y} L 800 ${y} L 800 ${y + 40} Z`;
const median = (y: number) => [
  [200, y + 20],
  [800, y + 20],
];
const STROKES = {
  characters: [
    { hanzi: '学', strokeCount: 3, strokes: [stroke(700), stroke(500), stroke(300)], medians: [median(700), median(500), median(300)], sourceCode: 'MAKEMEAHANZI_GRAPHICS' },
    { hanzi: '习', strokeCount: 1, strokes: [stroke(500)], medians: [median(500)], sourceCode: 'MAKEMEAHANZI_GRAPHICS' },
  ],
  sources: [{ code: 'MAKEMEAHANZI_GRAPHICS', name: 'Make Me a Hanzi', version: 'bddc96d4', license: 'Arphic Public License', attribution: 'x', referenceUrl: null }],
};
let answer: () => Promise<Response> = async () => ok(STROKES);
const request = jest.fn((_path: string) => answer());
const session = { request } as Pick<AuthSession, 'request'>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.hanzi = '学习';
  answer = async () => ok(STROKES);
});

async function show() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session as never}>
        <HanziWritingScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const board = () => screen.getByTestId('practice-board');
const fills = () => ['done', 'now', 'next'].map((state) => screen.queryAllByTestId(`practice-stroke-${state}`).length);

describe('Luyện viết Hán tự', () => {
  it('reads the strokes of the word once, and starts on its first character, first stroke', async () => {
    await show();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(`/dictionary/characters/strokes?hanzi=${encodeURIComponent('学习')}`);
    expect(screen.getByText('Luyện viết Hán tự')).toBeTruthy();
    expect(screen.getByText('Viết chữ 学 theo thứ tự nét')).toBeTruthy();
    expect(board().props.accessibilityLabel).toBe('Ô lưới mễ và chữ 学, đang ở nét 1 trên 3');
    expect(screen.getByText('Nét 1/3')).toBeTruthy();
    expect(fills()).toEqual([0, 1, 2]);
  });

  it('steps through the strokes: done, now and next painted, the list in step (no stroke names, Q465)', async () => {
    await show();
    await press('Nét tiếp');
    expect(screen.getByText('Nét 2/3')).toBeTruthy();
    expect(fills()).toEqual([1, 1, 1]);
    expect(screen.getByText('Thứ tự 3 nét')).toBeTruthy();
    expect(screen.getByLabelText('Nét 1: Đã viết')).toBeTruthy();
    expect(screen.getByLabelText('Nét 2: Đang viết')).toBeTruthy();
    expect(screen.getByLabelText('Nét 3: Chưa viết')).toBeTruthy();
    await press('Nét trước');
    expect(screen.getByText('Nét 1/3')).toBeTruthy();
  });

  it('says so at the last stroke, and starts again from the first', async () => {
    await show();
    await press('Nét tiếp');
    await press('Nét tiếp');
    await press('Nét tiếp');
    expect(screen.getByText('Nét 3/3')).toBeTruthy();
    expect(screen.getByText('Đã hết 3 nét của chữ này.')).toBeTruthy();
    await press('Viết lại từ đầu');
    expect(screen.getByText('Nét 1/3')).toBeTruthy();
    expect(screen.getByText('Đã xoá nét, viết lại từ đầu.')).toBeTruthy();
  });

  it('switches character with the chips, from its first stroke', async () => {
    await show();
    expect(screen.getByLabelText('Chọn chữ trong bài để luyện viết')).toBeTruthy();
    await press('Nét tiếp');
    await press('习');
    expect(screen.getByRole('button', { name: '习', selected: true })).toBeTruthy();
    expect(screen.getByText('Viết chữ 习 theo thứ tự nét')).toBeTruthy();
    expect(screen.getByText('Nét 1/1')).toBeTruthy();
  });

  it('has no chips for a word of one character', async () => {
    mockParams.hanzi = '学';
    answer = async () => ok({ ...STROKES, characters: [STROKES.characters[0]] });
    await show();
    expect(screen.queryByLabelText('Chọn chữ trong bài để luyện viết')).toBeNull();
  });

  it('credits the stroke data (Q365) and goes back with "Xong"', async () => {
    await show();
    expect(screen.getByText(/Dữ liệu nét chữ:/)).toBeTruthy();
    await press('Xong');
    await press('Xong, quay lại chi tiết từ');
    expect(router.back).toHaveBeenCalledTimes(2);
  });

  // M7.5a Z3 (TL review N3): opened from a link with nothing behind it, "Xong" goes to Tra từ as the back arrow does.
  it('leaves for Tra từ with either "Xong" when there is nothing to go back to', async () => {
    await show();
    router.canGoBack.mockReturnValue(false);
    await press('Xong');
    await press('Xong, quay lại chi tiết từ');
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace.mock.calls).toEqual([['/dictionary'], ['/dictionary']]);
    router.canGoBack.mockReturnValue(true);
  });

  it('says when the word has no stroke data, or when the read fails, and reads again on "Thử lại"', async () => {
    answer = async () => ok({ characters: [], sources: [] });
    await show();
    expect(screen.getByText('Chưa có dữ liệu nét cho từ này.')).toBeTruthy();
    answer = async () => {
      throw new TypeError('Network request failed');
    };
    mockParams.hanzi = '学习';
    await press('Thử lại');
    expect(screen.getByText('Không tải được nét chữ. Vui lòng thử lại.')).toBeTruthy();
    answer = async () => ok(STROKES);
    await press('Thử lại');
    expect(screen.getByText('Nét 1/3')).toBeTruthy();
  });
});
