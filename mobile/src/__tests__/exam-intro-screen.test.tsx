/** "Giới thiệu đề": the facts of one mock exam and its start (web learn/exam/[testId] + exam-start-button), M7.7c Pha E. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamIntroScreen from '../app/exam/[testId]';
import { SessionProvider } from '../auth/session-context';
import { answerRow, examServer, type ExamCall, type ExamServerOptions } from '../../test-support/exam-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => false },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      mockFocus.push(effect);
      return effect();
    }, [effect]),
}));
const mockFocus: (() => void | (() => void))[] = [];
const mockParams = { testId: '11' };
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; dismissTo: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isStart = (call: ExamCall) => call.method === 'POST';

beforeEach(() => {
  mockFocus.length = 0;
  mockParams.testId = '11';
  jest.clearAllMocks();
});

const settle = () => act(async () => new Promise<void>((resolve) => void setImmediate(() => resolve())));

/** No attempt yet unless the test says so. */
async function show(options: ExamServerOptions = {}) {
  const api = examServer({ started: false, ...options });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: api.request } as never}>
        <ExamIntroScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
  return api;
}

const press = async (name: string) => {
  await act(async () => void fireEvent.press(screen.getByRole('button', { name })));
  await settle();
};

describe('the intro', () => {
  it('shows the facts of the test and its parts', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Giới thiệu đề' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Đề thi thử HSK 1 - số 1' })).toBeTruthy();
    expect(screen.getByText('HSK 1')).toBeTruthy();
    for (const fact of ['5 câu', '40 phút', '2 phần']) expect(screen.getByText(fact)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Cấu trúc đề' })).toBeTruthy();
    expect(screen.getByLabelText('Phần 1: Nghe, 2 câu · Nghe, 100 điểm')).toBeTruthy();
    expect(screen.getByLabelText('Phần 2: Đọc, 3 câu · Đọc, 100 điểm')).toBeTruthy();
    expect(screen.getByLabelText('Tổng cộng: 5 câu · 40 phút')).toBeTruthy();
    expect(screen.getByText('Điểm đạt: 120/200')).toBeTruthy();
  });

  it('lists the three rules of the web, the last one unchanged', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Quy định khi thi' })).toBeTruthy();
    expect(screen.getByText('Bài làm được lưu tự động sau mỗi câu.')).toBeTruthy();
    expect(screen.getByText('Hết giờ hệ thống tự nộp bài, kể cả khi bạn chưa làm hết câu.')).toBeTruthy();
    expect(screen.getByText('Kết quả và giải thích chi tiết có sau khi nộp bài.')).toBeTruthy();
  });

  it('has no history link and leaves to the list', async () => {
    await show();
    expect(screen.queryByText(/Lịch sử thi/)).toBeNull();
    await act(async () => void fireEvent.press(screen.getAllByRole('button', { name: 'Quay lại' })[0]));
    expect(router.replace).toHaveBeenCalledWith('/exam');
  });

  it('says a test that does not exist is not found', async () => {
    mockParams.testId = '99';
    await show();
    expect(screen.getByText('Không tìm thấy đề thi')).toBeTruthy();
    expect(screen.getByText('Đề thi này không tồn tại hoặc chưa mở.')).toBeTruthy();
    await press('Về danh sách đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam');
  });

  it('does not ask the server about an id that is not a number', async () => {
    mockParams.testId = 'abc';
    const api = await show();
    expect(screen.getByText('Không tìm thấy đề thi')).toBeTruthy();
    expect(api.calls).toEqual([]);
  });

  it('offers "Thử lại" when the intro cannot be read', async () => {
    const api = examServer({ started: false });
    api.failNext('network');
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider session={{ request: api.request } as never}>
          <ExamIntroScreen />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    await settle();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    await press('Thử lại');
    expect(screen.getByRole('button', { name: 'Bắt đầu thi' })).toBeTruthy();
  });
});

describe('"Bắt đầu thi"', () => {
  it('sends one POST for a double tap and opens the room', async () => {
    const api = await show();
    const start = screen.getByRole('button', { name: 'Bắt đầu thi' });
    await act(async () => {
      void fireEvent.press(start);
      void fireEvent.press(start);
    });
    await settle();
    expect(api.starts()).toHaveLength(1);
    expect(api.starts()[0].body).toEqual({ idempotencyKey: expect.stringMatching(UUID) });
    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith('/exam/attempt/41');
  });

  it('keeps its key after a network failure, so the retry is the same request', async () => {
    const api = await show();
    api.failNext('network', isStart);
    await press('Bắt đầu thi');
    expect(screen.getByText('Chưa bắt đầu được bài thi. Vui lòng thử lại.')).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
    await press('Bắt đầu thi');
    const [first, second] = api.starts();
    expect(first.idempotencyKey).toMatch(UUID);
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(router.navigate).toHaveBeenCalledWith('/exam/attempt/41');
  });

  it.each([
    [409, 'EXAM_TEST_UNAVAILABLE', 'Đề thi tạm thời không làm được. Vui lòng thử lại sau.'],
    [429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.'],
    [409, 'EXAM_IDEMPOTENCY_KEY_REUSED', 'Chưa bắt đầu được bài thi. Vui lòng thử lại.'],
    [500, 'INTERNAL_ERROR', 'Chưa bắt đầu được bài thi. Vui lòng thử lại.'],
  ])('drops its key after HTTP %i %s and says why it did not start', async (status, code, message) => {
    const api = await show();
    api.failNext({ status, code }, isStart);
    await press('Bắt đầu thi');
    expect(screen.getByText(message)).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
    await press('Bắt đầu thi');
    const [first, second] = api.starts();
    expect(second.idempotencyKey).toMatch(UUID);
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(router.navigate).toHaveBeenCalledWith('/exam/attempt/41');
  });

  it('uses a new key for the next start after one that worked', async () => {
    const api = await show();
    await press('Bắt đầu thi');
    await press('Bắt đầu thi');
    const [first, second] = api.starts();
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });

  it('reads the intro again when the test is gone (404), which then is not found', async () => {
    const api = await show();
    api.failNext({ status: 404, code: 'EXAM_TEST_NOT_FOUND' }, isStart);
    api.failNext({ status: 404, code: 'EXAM_TEST_NOT_FOUND' }, (call) => call.method === 'GET');
    await press('Bắt đầu thi');
    expect(api.intros()).toHaveLength(2);
    expect(screen.getByText('Không tìm thấy đề thi')).toBeTruthy();
  });
});

describe('with an attempt in progress', () => {
  it('shows the resume card instead of "Bắt đầu thi"', async () => {
    const api = await show({ started: true, answers: [answerRow('q1', { choice: 'a' })] });
    expect(screen.getByRole('header', { name: 'Bài đang làm' })).toBeTruthy();
    // 40 minutes are left at the server time of the reply; the device clock is not asked.
    expect(screen.getByText('Đã làm 1/5 câu · còn 40:00')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bắt đầu thi' })).toBeNull();
    await press('Làm tiếp');
    expect(router.navigate).toHaveBeenCalledWith('/exam/attempt/41');
    expect(api.starts()).toEqual([]);
  });

  it('has no resume card without one', async () => {
    await show();
    expect(screen.getByRole('button', { name: 'Bắt đầu thi' })).toBeTruthy();
    expect(screen.queryByText('Bài đang làm')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Làm tiếp' })).toBeNull();
  });

  it('reads the intro again on coming back from the room', async () => {
    const api = await show();
    await press('Bắt đầu thi');
    await act(async () => void mockFocus.at(-1)?.());
    await settle();
    expect(api.intros()).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Làm tiếp' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bắt đầu thi' })).toBeNull();
  });
});
