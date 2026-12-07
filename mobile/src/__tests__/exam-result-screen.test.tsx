/** "Kết quả bài thi" (api.md A.9d result; web attempts/[attemptId]/result without the review parts), M7.7c Pha E. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamResultScreen from '../app/exam/result/[attemptId]';
import { SessionProvider } from '../auth/session-context';
import { examServer, type ExamCall, type ExamServerOptions } from '../../test-support/exam-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
const mockParams = { attemptId: '41' };
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; dismissTo: jest.Mock; back: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const isResult = (call: ExamCall) => call.path.endsWith('/result');

beforeEach(() => {
  mockParams.attemptId = '41';
  jest.clearAllMocks();
});

const settle = () => act(async () => new Promise<void>((resolve) => void setImmediate(() => resolve())));

/** A submitted attempt 41 of test 11, handed in 12 min 34 s after it began. */
async function show(options: ExamServerOptions = {}, before?: (api: ReturnType<typeof examServer>) => void) {
  const api = examServer({ status: 'submitted', elapsedSeconds: 754, ...options });
  before?.(api);
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: api.request } as never}>
        <ExamResultScreen />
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

describe('the three pass states, in the words of the web', () => {
  it('passed: "Đạt" as the headline and as the badge', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Đạt' })).toBeTruthy();
    expect(screen.getAllByText('Đạt')).toHaveLength(2);
    expect(screen.queryByText(/Chúc mừng/)).toBeNull();
    expect(screen.getByText('Điểm đạt từ 120/200')).toBeTruthy();
  });

  it('failed: "Bạn chưa đạt" with the badge "Chưa đạt"', async () => {
    await show({ result: { passed: false, score: 90 } });
    expect(screen.getByRole('header', { name: 'Bạn chưa đạt' })).toBeTruthy();
    expect(screen.getByText('Chưa đạt')).toBeTruthy();
    expect(screen.queryByText('Đạt')).toBeNull();
  });

  it('no pass score: says so, without a badge or a pass line', async () => {
    await show({ result: { passed: null, passScore: null } });
    expect(screen.getByRole('header', { name: 'Đề này chưa đặt điểm đạt' })).toBeTruthy();
    expect(screen.queryByText('Đạt')).toBeNull();
    expect(screen.queryByText('Chưa đạt')).toBeNull();
    expect(screen.queryByText(/Điểm đạt từ/)).toBeNull();
  });
});

describe('the result', () => {
  it('shows the score, the test, the time spent and the date', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Kết quả bài thi' })).toBeTruthy();
    expect(screen.getByLabelText('160 trên 200 điểm')).toBeTruthy();
    expect(screen.getByText('160')).toBeTruthy();
    expect(screen.getByText('/200 điểm')).toBeTruthy();
    expect(screen.getByText('Đề thi thử HSK 1 - số 1')).toBeTruthy();
    expect(screen.getByText('Thời gian làm bài 12:34')).toBeTruthy();
    expect(screen.getByText('Ngày thi 07/12/2026')).toBeTruthy();
  });

  it('writes a long attempt as h:mm:ss and the date in Vietnam time', async () => {
    // 18:30 UTC is 01:30 of the next day in Vietnam.
    await show({ result: { startedAt: '2026-12-07T17:00:00.000Z', submittedAt: '2026-12-07T18:30:05.000Z' } });
    expect(screen.getByText('Thời gian làm bài 1:30:05')).toBeTruthy();
    expect(screen.getByText('Ngày thi 08/12/2026')).toBeTruthy();
  });

  it('marks an attempt the clock handed in', async () => {
    await show({ status: 'timed_out' });
    expect(screen.getByText('Hết giờ · tự nộp')).toBeTruthy();
  });

  it('has no such mark on an attempt the learner handed in', async () => {
    await show();
    expect(screen.getByText('/200 điểm')).toBeTruthy();
    expect(screen.queryByText('Hết giờ · tự nộp')).toBeNull();
  });

  it('shows the score of each skill, in words too', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Kết quả theo kỹ năng' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Nghe: 100 trên 100 điểm' }).props.accessibilityValue).toMatchObject({ now: 100 });
    expect(screen.getByRole('progressbar', { name: 'Đọc: 60 trên 100 điểm' }).props.accessibilityValue).toMatchObject({ now: 60 });
    expect(screen.getByText('100/100')).toBeTruthy();
    expect(screen.getByText('60/100')).toBeTruthy();
    expect(screen.getByText('Điểm kỹ năng là tổng điểm các phần của kỹ năng đó; mỗi phần tối đa 100 điểm.')).toBeTruthy();
  });

  it('lists the weak areas with their level in words', async () => {
    await show({
      result: {
        weakAreas: [
          { slug: 'a', name: 'Từ vựng đồ ăn', answered: 3, correct: 1, accuracy: 33.3, level: 'weak' },
          { slug: 'b', name: 'Câu hỏi với 吗', answered: 4, correct: 2, accuracy: 50, level: 'medium' },
        ],
      },
    });
    expect(screen.getByRole('header', { name: 'Điểm yếu cần cải thiện' })).toBeTruthy();
    expect(screen.getByLabelText('Từ vựng đồ ăn: Yếu')).toBeTruthy();
    expect(screen.getByLabelText('Câu hỏi với 吗: Trung bình')).toBeTruthy();
    expect(screen.queryByText('Chưa đủ dữ liệu để xác định điểm yếu.')).toBeNull();
  });

  it('says there is not enough data when no area is weak', async () => {
    await show({ result: { weakAreas: [] } });
    expect(screen.getByText('Chưa đủ dữ liệu để xác định điểm yếu.')).toBeTruthy();
  });

  it('says a mock exam gives no XP or badge', async () => {
    await show();
    expect(screen.getByText('Kết quả thi thử không cộng XP hay huy hiệu.')).toBeTruthy();
  });

  it('has none of the review parts or the history link (hidden in this phase)', async () => {
    await show();
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual(['Quay lại giới thiệu đề', 'Làm lại đề này']);
    for (const hidden of [/Xem lại bài/, /Giải thích chi tiết/, /Kết quả theo dạng câu/, /Lịch sử thi/, /Xem tất cả/]) {
      expect(screen.queryByText(hidden)).toBeNull();
      expect(screen.queryByLabelText(hidden)).toBeNull();
    }
  });
});

describe('leaving the result', () => {
  it('"Làm lại đề này" goes to the intro of the test, over the finished room', async () => {
    await show();
    await press('Làm lại đề này');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('back goes to the intro of the test, not to the finished room', async () => {
    await show();
    await press('Quay lại giới thiệu đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
    expect(router.back).not.toHaveBeenCalled();
  });
});

describe('an attempt without a result', () => {
  it('still running (409 EXAM_ATTEMPT_NOT_TERMINAL): the room takes the place of this screen', async () => {
    await show({ status: 'in_progress', elapsedSeconds: 60 });
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/exam/attempt/41');
  });

  it('cancelled (409 EXAM_ATTEMPT_CLOSED): says so and leads to the intro of its test', async () => {
    const api = await show({ status: 'invalidated' });
    expect(screen.getByRole('header', { name: 'Không có kết quả' })).toBeTruthy();
    expect(screen.getByText('Bài thi đã bị huỷ, không có kết quả.')).toBeTruthy();
    expect(api.reads()).toHaveLength(1);
    await press('Về màn giới thiệu đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
  });

  it('cancelled, and the attempt cannot be read either: leads Home', async () => {
    await show({ status: 'invalidated' }, (api) => api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, (call) => call.path === '/exam/attempts/41'));
    expect(screen.getByText('Bài thi đã bị huỷ, không có kết quả.')).toBeTruthy();
    await press('Về màn giới thiệu đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/home');
  });

  it('any other 409: "Chưa tải được kết quả", and "Thử lại" reads it again', async () => {
    const api = await show({}, (server) => server.failNext({ status: 409, code: 'EXAM_RESULT_UNAVAILABLE' }, isResult));
    expect(screen.getByRole('header', { name: 'Chưa tải được kết quả' })).toBeTruthy();
    expect(screen.getByText('Vui lòng thử lại sau ít phút.')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    await press('Thử lại');
    expect(api.results()).toHaveLength(2);
    expect(screen.getByRole('header', { name: 'Đạt' })).toBeTruthy();
  });

  it('a server failure: "Thử lại" reads it again', async () => {
    const api = await show({}, (server) => server.failNext({ status: 500, code: 'INTERNAL_ERROR' }, isResult));
    expect(screen.getByText('Không tải được nội dung. Vui lòng thử lại.')).toBeTruthy();
    await press('Thử lại');
    expect(api.results()).toHaveLength(2);
    expect(screen.getByText('Thời gian làm bài 12:34')).toBeTruthy();
  });

  it('no network: "Thử lại" reads it again', async () => {
    const api = await show({}, (server) => server.failNext('network'));
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    await press('Thử lại');
    expect(api.results()).toHaveLength(2);
    expect(screen.getByRole('header', { name: 'Đạt' })).toBeTruthy();
  });

  it('an attempt that is not the learner’s (404) is not found', async () => {
    mockParams.attemptId = '77';
    await show();
    expect(screen.getByRole('header', { name: 'Không tìm thấy bài thi' })).toBeTruthy();
    expect(screen.getByText('Bài thi này không tồn tại hoặc không thuộc tài khoản của bạn.')).toBeTruthy();
    await press('Về trang học');
    expect(router.dismissTo).toHaveBeenCalledWith('/home');
  });
});
