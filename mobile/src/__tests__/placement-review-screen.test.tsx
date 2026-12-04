/** Every answered question of a completed placement, one under the other (M7.7c Pha B, Q378; web placement-review-list). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlacementReviewScreen from '../app/onboarding/placement/review/[id]';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

let mockParams: { id: string } = { id: '7' };
let mockHistory = true;
jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => false, canGoBack: () => mockHistory },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), { status });

const item = (index: number, over: object) => ({
  index,
  type: 'mcq',
  skill: 'reading',
  content: '我每天早上___牛奶。',
  answers: { options: [{ id: 'o0', text: '喝' }, { id: 'o1', text: '看' }] },
  image: null,
  learnerAnswer: { choice: 'o1' },
  correctAnswer: { optionId: 'o0' },
  isCorrect: false,
  explanation: '“喝” là uống.',
  ...over,
});
const review = {
  id: 7,
  items: [
    item(1, {}),
    item(2, {
      type: 'arrange_sentence',
      skill: 'writing',
      content: '',
      answers: { tokens: [{ id: 't0', text: '我' }, { id: 't1', text: '好' }] },
      learnerAnswer: { order: ['t0', 't1'] },
      correctAnswer: { tokenIds: ['t0', 't1'] },
      isCorrect: true,
      explanation: null,
    }),
    item(3, {
      type: 'fill_blank',
      skill: 'writing',
      content: '他___水。',
      answers: {},
      learnerAnswer: { text: '看' },
      correctAnswer: { acceptedTexts: ['喝', '要喝'] },
      explanation: null,
    }),
  ],
};

let reply: () => Response | Error;
const request = jest.fn(async (path: string) => {
  if (path.startsWith('/media/')) return ok({ url: '/api/v1/media/31/content?token=t', expiresAt: meta.timestamp });
  const next = reply();
  if (next instanceof Error) throw next;
  return next;
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: '7' };
  mockHistory = true;
  reply = () => ok(review);
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const show = async () => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request } as never}>
        <PlacementReviewScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
};
const press = async (name: string) => {
  await fireEvent.press(screen.getAllByRole('button', { name })[0]!);
  await act(async () => undefined);
};
const replaced = () => jest.mocked(router.replace).mock.calls.map(([to]) => to);

describe('the placement review', () => {
  it('counts the right answers and shows every question with its verdict', async () => {
    await show();
    expect(request.mock.calls[0]?.[0]).toBe('/onboarding/placements/7/review');
    expect(screen.getByRole('header', { name: 'Xem lại từng câu' })).toBeTruthy();
    expect(screen.getByText('Bạn trả lời đúng 1/3 câu.')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Câu 1 · Đọc hiểu' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Câu 2 · Viết' })).toBeTruthy();
    expect(screen.getByLabelText('Câu 1: Sai')).toBeTruthy();
    expect(screen.getByLabelText('Câu 2: Đúng')).toBeTruthy();
  });

  it('marks the chosen and the right option in words, not by colour alone', async () => {
    await show();
    expect(screen.getByLabelText('A. 喝. Đáp án đúng')).toBeTruthy();
    expect(screen.getByLabelText('B. 看. Bạn chọn')).toBeTruthy();
    expect(screen.getByText('“喝” là uống.', { exact: false })).toBeTruthy();
    expect(screen.getAllByText('Giải thích: ', { exact: false })).toHaveLength(1);
  });

  it('writes out arranged and typed answers beside the right ones', async () => {
    await show();
    expect(screen.getAllByLabelText('Bạn trả lời: 我好')).toHaveLength(1);
    expect(screen.getByLabelText('Đáp án đúng: 我好')).toBeTruthy();
    expect(screen.getByLabelText('Bạn trả lời: 看')).toBeTruthy();
    expect(screen.getByLabelText('Đáp án đúng: 喝 hoặc 要喝')).toBeTruthy();
  });

  it('says when an answer cannot be read, and shows true or false and letter-only options once', async () => {
    reply = () =>
      ok({
        id: 7,
        items: [
          item(1, { type: 'arrange_sentence', answers: { tokens: [] }, learnerAnswer: null, correctAnswer: { tokenIds: ['t9'] } }),
          item(2, { type: 'true_false', answers: {}, learnerAnswer: { value: true }, correctAnswer: { value: true }, isCorrect: true }),
          item(3, { answers: { options: [{ id: 'o0', text: 'A' }, { id: 'o1', text: 'B' }] }, isCorrect: true, learnerAnswer: { choice: 'o0' } }),
        ],
      });
    await show();
    expect(screen.getByLabelText('Bạn trả lời: Không đọc được đáp án.')).toBeTruthy();
    expect(screen.getByLabelText('Đáp án đúng: Không đọc được đáp án.')).toBeTruthy();
    expect(screen.getByLabelText('A. Đúng. Bạn chọn. Đáp án đúng')).toBeTruthy();
    expect(screen.getByLabelText('B. Sai')).toBeTruthy();
    expect(screen.getByLabelText('A. Bạn chọn. Đáp án đúng')).toBeTruthy();
    expect(screen.queryByText('A. A')).toBeNull();
  });

  it('shows the picture of a question', async () => {
    reply = () => ok({ id: 7, items: [item(1, { image: { mediaId: 31, kind: 'image' } })] });
    await show();
    expect(request.mock.calls.map(([path]) => path)).toContain('/media/31/access');
    expect(screen.getByLabelText('Hình minh hoạ câu 1')).toBeTruthy();
  });

  it('goes back to the result, or opens it when nothing is underneath', async () => {
    await show();
    await press('Quay lại kết quả');
    expect(router.back).toHaveBeenCalledTimes(1);
    mockHistory = false;
    await press('Quay lại kết quả');
    expect(replaced()).toEqual(['/onboarding/placement/result']);
  });

  it('says an attempt that is not theirs cannot be found', async () => {
    reply = () => fail(404, 'PLACEMENT_NOT_FOUND');
    await show();
    expect(screen.getByText('Không tìm thấy bài xếp trình độ này.')).toBeTruthy();
    await press('Về trang chủ');
    expect(replaced()).toEqual(['/home']);
  });

  it('does not ask the backend about an id that is not a number', async () => {
    mockParams = { id: '7abc' };
    await show();
    expect(screen.getByText('Không tìm thấy bài xếp trình độ này.')).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });

  it('goes home for an attempt that is not completed', async () => {
    reply = () => fail(409, 'PLACEMENT_NOT_COMPLETED');
    await show();
    expect(replaced()).toEqual(['/home']);
  });

  it('offers to load again offline', async () => {
    let offline = true;
    reply = () => (offline ? new NetworkError() : ok(review));
    await show();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    offline = false;
    await press('Thử lại');
    expect(screen.getByText('Bạn trả lời đúng 1/3 câu.')).toBeTruthy();
  });
});
