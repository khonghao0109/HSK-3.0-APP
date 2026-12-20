/** "Kết quả bài thi" (api.md A.9d result and review; web attempts/[attemptId]/result), M7.7c Pha E; review parts and history link Pha F. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { BackHandler, Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamResultScreen from '../app/exam/result/[attemptId]';
import { SessionProvider } from '../auth/session-context';
import { answerRow, examServer, group, question, reviewQuestion, section, type ExamCall, type ExamServerOptions } from '../../test-support/exam-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
const mockParams: { attemptId: string; from?: string } = { attemptId: '41' };
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; dismissTo: jest.Mock; back: jest.Mock; canGoBack: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const isResult = (call: ExamCall) => call.path.endsWith('/result');
const isReview = (call: ExamCall) => call.path.endsWith('/review');

const backHandlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
beforeEach(() => {
  mockParams.attemptId = '41';
  delete mockParams.from;
  jest.clearAllMocks();
  backHandlers.length = 0;
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_type, handler) => {
    backHandlers.push(handler);
    return { remove: () => void backHandlers.splice(backHandlers.indexOf(handler), 1) };
  });
});
const hardwareBack = () => act(async () => void backHandlers.at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 }));
const textSize = (fontScale: number) => act(async () => Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale } }));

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

});

describe('the parts fed by the review of the attempt', () => {
  /** q1 mcq right, q2 true_false wrong, q3 fill_blank wrong, q4 arrange_sentence and q5 writing unanswered. */
  const answers = [answerRow('q1', { choice: 'a' }), answerRow('q2', { value: false }), answerRow('q3', { text: '水' })];

  it('offers "Xem lại bài" before "Làm lại đề này", and it opens the review', async () => {
    const api = await show();
    expect(api.reviews()).toHaveLength(1);
    expect(screen.getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual(['Quay lại giới thiệu đề', 'Lịch sử thi', 'Xem lại bài', 'Làm lại đề này']);
    await press('Xem lại bài');
    expect(router.navigate).toHaveBeenCalledWith('/exam/review/41');
    expect(screen.queryByText(/Sổ lỗi/)).toBeNull();
    expect(screen.queryByText(/Xem đáp án/)).toBeNull();
  });

  it('counts right answers by question type, in the order the types first appear', async () => {
    await show({ answers });
    expect(screen.getByRole('header', { name: 'Kết quả theo dạng câu' })).toBeTruthy();
    const rows = ['Trắc nghiệm 1/1', 'Đúng/Sai 0/1', 'Điền chỗ trống 0/1', 'Sắp xếp câu 0/1'];
    for (const row of rows) expect(screen.getByLabelText(row)).toBeTruthy();
    expect(screen.getAllByLabelText(/ \d+\/\d+$/).map((row) => row.props.accessibilityLabel)).toEqual(rows);
    expect(screen.getByText('Trắc nghiệm')).toBeTruthy();
    expect(screen.getByText('1/1')).toBeTruthy();
    // After the skills, before the weak areas.
    const headers = screen.getAllByRole('header').map((header) => header.props.children);
    expect(headers.indexOf('Kết quả theo kỹ năng')).toBeLessThan(headers.indexOf('Kết quả theo dạng câu'));
    expect(headers.indexOf('Kết quả theo dạng câu')).toBeLessThan(headers.indexOf('Điểm yếu cần cải thiện'));
  });

  it('adds up questions of one type', async () => {
    const sections = [section(1, 'reading', [group('s1-g1', [question(1, 'true_false'), question(2, 'mcq'), question(3, 'true_false')])])];
    await show({ sections, answers: [answerRow('q1', { value: true }), answerRow('q3', { value: true })] });
    expect(screen.getAllByLabelText(/ \d+\/\d+$/).map((row) => row.props.accessibilityLabel)).toEqual(['Đúng/Sai 2/2', 'Trắc nghiệm 0/1']);
  });

  it('has no type card when the exam grades none of the types', async () => {
    await show({ sections: [section(1, 'writing', [group('s1-g1', [question(1, 'writing', { skill: 'writing' })])])] });
    expect(screen.queryByText('Kết quả theo dạng câu')).toBeNull();
    expect(screen.getByRole('button', { name: 'Xem lại bài' })).toBeTruthy();
  });

  it('previews the first wrong question under "Giải thích chi tiết", and "Xem tất cả" opens the review', async () => {
    await show({ answers });
    expect(screen.getByRole('header', { name: 'Giải thích chi tiết' })).toBeTruthy();
    expect(screen.getByText('Câu 2')).toBeTruthy();
    expect(screen.getByText('Sai')).toBeTruthy();
    expect(screen.getByText('Câu hỏi 2')).toBeTruthy();
    expect(screen.getByText('Bạn chọn: Sai · Đáp án đúng: Đúng')).toBeTruthy();
    // Only the first wrong one, and neither its explanation nor a "Vì sao?" line.
    expect(screen.queryByText('Câu 3')).toBeNull();
    expect(screen.queryByText(/Vì sao/)).toBeNull();
    await press('Xem tất cả');
    expect(router.navigate).toHaveBeenCalledWith('/exam/review/41');
  });

  it('a wrong answer that cannot be read is previewed as "Chưa trả lời"; a missing key is left out', async () => {
    const questions = [reviewQuestion(1, 'mcq', { learnerAnswer: { choice: 'gone' }, correctAnswer: { optionId: 'gone too' } })];
    await show({ review: { questions } });
    expect(screen.getByText('Bạn chọn: Chưa trả lời')).toBeTruthy();
  });

  it('has no preview when nothing is wrong: an unanswered question is not a wrong one', async () => {
    await show({ answers: [answerRow('q1', { choice: 'a' })] });
    expect(screen.getByRole('header', { name: 'Kết quả theo dạng câu' })).toBeTruthy();
    expect(screen.queryByText('Giải thích chi tiết')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xem tất cả' })).toBeNull();
  });

  it.each([
    ['a server failure', { status: 500, code: 'INTERNAL_ERROR' }],
    ['no network', 'network' as const],
    ['a reply that is not the A.9d shape', { status: 200, code: 'NOT_AN_ENVELOPE' }],
  ])('a review that cannot be read (%s) hides only the two blocks it feeds', async (_name, failure) => {
    const api = await show({ answers }, (server) => server.failNext(failure, isReview));
    expect(api.reviews()).toHaveLength(1);
    expect(screen.queryByText('Kết quả theo dạng câu')).toBeNull();
    expect(screen.queryByText('Giải thích chi tiết')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xem tất cả' })).toBeNull();
    // The result itself is whole, without an error line, and the review can still be opened.
    expect(screen.getByLabelText('160 trên 200 điểm')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Kết quả theo kỹ năng' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    await press('Xem lại bài');
    expect(router.navigate).toHaveBeenCalledWith('/exam/review/41');
  });

  it('reads no review for an attempt without a result', async () => {
    const api = await show({}, (server) => server.failNext({ status: 409, code: 'EXAM_RESULT_UNAVAILABLE' }, isResult));
    expect(api.reviews()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Xem lại bài' })).toBeNull();
  });
});

describe('the history link of the bar', () => {
  it('opens the history, and is the only one on the screen', async () => {
    await show();
    expect(screen.getAllByLabelText('Lịch sử thi')).toHaveLength(1);
    await press('Lịch sử thi');
    expect(router.navigate).toHaveBeenCalledWith('/exam/history');
  });

  it('is navy on the light bar (Q551)', async () => {
    await show();
    expect(StyleSheet.flatten(screen.getByText('Lịch sử thi').props.style)).toMatchObject({ color: '#0b1c46' });
  });

  it('is there on a cancelled attempt and on one still to be graded', async () => {
    const cancelled = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <SessionProvider session={{ request: examServer({ status: 'invalidated' }).request } as never}>
          <ExamResultScreen />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    await settle();
    expect(screen.getByText('Bài thi đã bị huỷ, không có kết quả.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lịch sử thi' })).toBeTruthy();
    await cancelled.unmount();

    await show({}, (server) => server.failNext({ status: 409, code: 'EXAM_RESULT_UNAVAILABLE' }, isResult));
    expect(screen.getByText('Vui lòng thử lại sau ít phút.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lịch sử thi' })).toBeTruthy();
  });

  it('keeps its words at large text, on a target of 44 that leaves the title its room', async () => {
    await show();
    await textSize(2.35);
    const link = screen.getByRole('button', { name: 'Lịch sử thi' });
    expect(within(link).getByText('Lịch sử thi')).toBeTruthy();
    const box = StyleSheet.flatten(link.props.style);
    expect(box.minHeight).toBeGreaterThanOrEqual(44);
    expect(box.minWidth).toBeGreaterThanOrEqual(44);
    // The words wrap inside half the bar; the title has the rest.
    expect(box.maxWidth).toBe(195);
    expect(StyleSheet.flatten(within(link).getByText('Lịch sử thi').props.style)).toMatchObject({ flexShrink: 1 });
    expect(screen.getByRole('header', { name: 'Kết quả bài thi' })).toBeTruthy();
    await textSize(1);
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
    expect(screen.queryByRole('button', { name: 'Quay lại' })).toBeNull();
    await press('Quay lại giới thiệu đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
    expect(router.back).not.toHaveBeenCalled();
    await hardwareBack();
    expect(router.dismissTo).toHaveBeenCalledTimes(2);
    expect(router.back).not.toHaveBeenCalled();
  });

  it('opened from the history: back, on the bar and on the device, returns to the history', async () => {
    mockParams.from = 'history';
    await show();
    // The label says no more than the destination: the intro is not where this back goes.
    expect(screen.queryByRole('button', { name: 'Quay lại giới thiệu đề' })).toBeNull();
    await press('Quay lại');
    expect(router.back).toHaveBeenCalledTimes(1);
    await hardwareBack();
    expect(router.back).toHaveBeenCalledTimes(2);
    expect(router.dismissTo).not.toHaveBeenCalled();
    // The other ways out are unchanged.
    await press('Làm lại đề này');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
  });

  it('opened from the history: still returns there after the review came back with params of its own', async () => {
    mockParams.from = 'history';
    await show();
    // The review pops to this screen by its path alone, which replaces the params.
    delete mockParams.from;
    await textSize(1.1);
    expect(screen.queryByRole('button', { name: 'Quay lại giới thiệu đề' })).toBeNull();
    await press('Quay lại');
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
    await textSize(1);
  });

  it('opened from the history with nothing underneath: back is the intro of the test', async () => {
    mockParams.from = 'history';
    router.canGoBack.mockReturnValue(false);
    await show();
    // Still the generic label: it is true of either destination.
    await press('Quay lại');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
    expect(router.back).not.toHaveBeenCalled();
    router.canGoBack.mockReturnValue(true);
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
