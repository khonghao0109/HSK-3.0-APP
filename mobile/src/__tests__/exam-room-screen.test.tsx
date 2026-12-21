/** Phòng thi thử (api.md A.9d; behaviour of web exam-take.tsx; PO 07/12/2026 "as web"), M7.7c Pha E. */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, BackHandler, Dimensions, StyleSheet, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamRoomScreen from '../app/exam/attempt/[attemptId]';
import { SessionProvider } from '../auth/session-context';
import { answerRow, examServer, group, question, section } from '../../test-support/exam-fixtures';
import { media } from '../../test-support/fake-media';

let mockAttemptId = '41';
/** Every focus effect of the mounted screen with its pending cleanup: `cover` / `uncover` run them as a blur and a focus do. */
const mockFocus = new Set<{ effect: () => void | (() => void); cleanup: void | (() => void) }>();
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ attemptId: mockAttemptId }),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      const entry = { effect, cleanup: effect() };
      mockFocus.add(entry);
      return () => {
        mockFocus.delete(entry);
        if (entry.cleanup) entry.cleanup();
      };
    }, [effect]),
}));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; back: jest.Mock; dismissTo: jest.Mock } }>('expo-router');

type Server = ReturnType<typeof examServer>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OFFLINE = 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại. Bài làm sẽ được lưu khi có mạng lại.';
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const appListeners: ((state: AppStateStatus) => void)[] = [];
let backHandlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
let announce: jest.SpyInstance;

/** Lets pending replies land and moves the jest clocks (timers, `Date.now`, `performance.now`) by `ms`. */
const pass = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const toApp = (state: AppStateStatus) => act(async () => void (appListeners.forEach((listener) => listener(state)), await jest.advanceTimersByTimeAsync(0)));
/** Another screen is pushed over the room, which stays mounted (a native stack). */
const cover = () =>
  act(async () => {
    for (const entry of mockFocus) {
      if (entry.cleanup) entry.cleanup();
      entry.cleanup = undefined;
    }
    await jest.advanceTimersByTimeAsync(0);
  });
const uncover = () =>
  act(async () => {
    for (const entry of mockFocus) entry.cleanup = entry.effect();
    await jest.advanceTimersByTimeAsync(0);
  });
const hardwareBack = () => act(async () => void backHandlers.at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 }));

async function open(server: Server) {
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: server.request } as never}>
        <ExamRoomScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await pass();
  return view;
}

async function press(role: 'button' | 'radio', name: string) {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await pass();
}
const openPanel = (number: number, total = 5) => press('button', `Câu ${number} trên ${total}. Mở danh sách câu hỏi`);
const jumpTo = async (number: number, from: number, total = 5) => {
  await openPanel(from, total);
  await press('button', `Câu ${number}, chưa làm`);
};
const openSubmit = async () => {
  await openPanel(1, screen.queryByText('Câu 1/2') ? 2 : 5);
  await press('button', 'Nộp bài');
  return screen.getByTestId('exam-submit-dialog');
};
const confirmSubmit = async (dialog: ReturnType<typeof screen.getByTestId>) => {
  await act(async () => void fireEvent.press(within(dialog).getByRole('button', { name: 'Nộp bài' })));
  await pass();
};
const checked = (name: string) => (screen.getByRole('radio', { name }).props.accessibilityState as { checked: boolean }).checked;
const isSubmit = (call: { path: string }) => call.path.endsWith('/submit');
const isSave = (call: { method: string }) => call.method === 'PUT';
const isRead = (call: { method: string; path: string }) => call.method === 'GET' && call.path === '/exam/attempts/41';
/** Two reading questions, no sound and no picture: the only requests are the room's own. */
const plain = (over: Parameters<typeof examServer>[0] = {}) => examServer({ sections: [section(1, 'reading', [group('s1-g1', [question(1), question(2)])])], ...over });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-07T02:00:00.000Z') });
  media.reset();
  jest.clearAllMocks();
  mockAttemptId = '41';
  appListeners.length = 0;
  backHandlers = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appListeners.push(listener);
    return { remove: () => void appListeners.splice(appListeners.indexOf(listener), 1) };
  });
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backHandlers.push(handler);
    return { remove: () => void (backHandlers = backHandlers.filter((other) => other !== handler)) };
  });
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('opening the room', () => {
  it('shows the paper with the server countdown on question 1', async () => {
    const server = examServer();
    await open(server);
    expect(screen.getByRole('header', { name: 'Đề thi thử HSK 1 - số 1' })).toBeTruthy();
    expect(screen.getByText('Câu 1/5')).toBeTruthy();
    expect(screen.getByRole('timer')).toHaveTextContent('40:00');
    expect(screen.getByRole('timer').props.accessibilityLabel).toBe('Thời gian còn lại: 40 phút 0 giây');
    expect(screen.getByRole('progressbar', { name: 'Tiến độ bài thi' }).props.accessibilityValue).toEqual({ min: 0, max: 5, now: 0, text: undefined });
    expect(screen.getByRole('header', { name: 'Phần 1 · Nghe' })).toBeTruthy();
    expect(screen.getByText('Đã lưu')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Câu trước' }).props.accessibilityState).toEqual({ disabled: true });
  });

  it('resumes at the first unanswered question with the saved answers', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'c' }), answerRow('q2', { value: false })], elapsedSeconds: 600 });
    await open(server);
    expect(screen.getByText('Câu 3/5')).toBeTruthy();
    expect(screen.getByRole('timer')).toHaveTextContent('30:00');
    expect(screen.getByRole('progressbar', { name: 'Tiến độ bài thi' }).props.accessibilityValue).toEqual({ min: 0, max: 5, now: 2, text: undefined });
    await press('button', 'Câu trước');
    expect(checked('B. Sai')).toBe(true);
  });

  it('offers "Thử lại" when the attempt cannot be read, then opens it', async () => {
    const server = examServer();
    server.failNext('network');
    await open(server);
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    await press('button', 'Thử lại');
    expect(screen.getByText('Câu 1/5')).toBeTruthy();
  });

  it('says so when the attempt does not exist', async () => {
    mockAttemptId = '99';
    await open(examServer());
    expect(screen.getByText('Không tìm thấy bài thi')).toBeTruthy();
    expect(screen.getByText('Bài thi này không tồn tại hoặc không thuộc tài khoản của bạn.')).toBeTruthy();
    await press('button', 'Về trang học');
    expect(router.replace).toHaveBeenCalledWith('/home');
  });

  it('says that a type the exam cannot answer is not supported', async () => {
    await open(examServer());
    await jumpTo(5, 1);
    expect(screen.getByText('Dạng câu này chưa hỗ trợ trong bài thi.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nộp bài' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Câu sau' })).toBeNull();
  });

  it('shows the picture of a question through the grants of the attempt', async () => {
    const server = examServer();
    await open(server);
    await jumpTo(3, 1);
    expect((screen.getByLabelText('Một tách trà').props.source as { uri: string }).uri).toMatch(/^https:\/\/api\.test\/api\/v1\/media\/601\/content\?expires=\d+&signature=(ab){32}$/);
  });
});

describe('answering', () => {
  it('saves a choice at once with the version and a key in the body', async () => {
    const server = examServer();
    await open(server);
    await press('radio', 'B. 香蕉');
    expect(server.saves()).toHaveLength(1);
    expect(server.saves()[0]!.path).toBe('/exam/attempts/41/answers/q1');
    expect(server.saves()[0]!.body).toEqual({ answer: { choice: 'b' }, isFlagged: false, expectedVersion: null, idempotencyKey: expect.stringMatching(UUID) });
    expect(server.row('q1')?.answer).toEqual({ choice: 'b' });
    expect(checked('B. 香蕉')).toBe(true);
    expect(screen.getByText('Đã lưu')).toBeTruthy();
  });

  it('keeps an answer the network refused and resends it with the same key; a changed answer gets a new key', async () => {
    const server = examServer();
    await open(server);
    server.failNext('network', isSave);
    await press('radio', 'B. 香蕉');
    expect(server.saves()).toHaveLength(1);
    expect(server.row('q1')).toBeUndefined();
    expect(checked('B. 香蕉')).toBe(true);
    expect(screen.getByText('Chưa lưu')).toBeTruthy();
    expect(screen.getByText(OFFLINE)).toBeTruthy();

    await press('button', 'Thử lại');
    expect(server.saves()).toHaveLength(2);
    expect(server.saves()[1]!.idempotencyKey).toBe(server.saves()[0]!.idempotencyKey);
    expect(server.saves()[1]!.body).toEqual(server.saves()[0]!.body);
    expect(server.row('q1')?.answer).toEqual({ choice: 'b' });
    expect(screen.getByText('Đã lưu')).toBeTruthy();
    expect(screen.queryByText(OFFLINE)).toBeNull();

    await press('radio', 'C. 西瓜');
    expect(server.saves()).toHaveLength(3);
    expect(server.saves()[2]!.idempotencyKey).toMatch(UUID);
    expect(server.saves()[2]!.idempotencyKey).not.toBe(server.saves()[0]!.idempotencyKey);
    expect(server.saves()[2]!.body).toMatchObject({ answer: { choice: 'c' }, expectedVersion: 1 });
  });

  it('retries an unsent answer by itself', async () => {
    const server = examServer();
    await open(server);
    server.failNext('network', isSave);
    await press('radio', 'A. 苹果');
    expect(server.row('q1')).toBeUndefined();
    await pass(5_000);
    expect(server.saves()).toHaveLength(2);
    expect(server.saves()[1]!.idempotencyKey).toBe(server.saves()[0]!.idempotencyKey);
    expect(server.row('q1')?.answer).toEqual({ choice: 'a' });
  });

  it('waits for a pause in typing before saving a blank, and saves at once when the question is left', async () => {
    const server = examServer();
    await open(server);
    await jumpTo(3, 1);
    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶'));
    await pass(599);
    expect(server.saves()).toHaveLength(0);
    await pass(1);
    expect(server.saves().map((call) => call.body)).toEqual([{ answer: { text: '茶' }, isFlagged: false, expectedVersion: null, idempotencyKey: expect.stringMatching(UUID) }]);

    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶叶'));
    await press('button', 'Câu sau');
    expect(screen.getByText('Câu 4/5')).toBeTruthy();
    expect(server.saves()).toHaveLength(2);
    expect(server.saves()[1]!.body).toMatchObject({ answer: { text: '茶叶' }, expectedVersion: 1 });
  });

  it('counts a refused blank as saved again once it is retyped and the server takes it', async () => {
    const server = examServer();
    await open(server);
    await jumpTo(3, 1);
    server.failNext({ status: 400, code: 'EXAM_ANSWER_INVALID', details: { field: 'answer.text' } }, isSave);
    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶'));
    await pass(600);
    expect(server.row('q3')).toBeUndefined();
    expect(screen.getByText('Chưa lưu')).toBeTruthy();

    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶叶'));
    await pass(600);
    expect(server.row('q3')?.answer).toEqual({ text: '茶叶' });
    expect(screen.getByText('Đã lưu')).toBeTruthy();
    expect(screen.queryByText('Chưa lưu')).toBeNull();
    await openPanel(3);
    await press('button', 'Nộp bài');
    expect(within(screen.getByTestId('exam-submit-dialog')).queryByText('Còn 1 câu chưa lưu được.')).toBeNull();
  });

  it('saves a sentence only when every word is placed', async () => {
    const server = examServer();
    await open(server);
    await jumpTo(4, 1);
    await press('button', 'Thêm 我');
    await press('button', 'Thêm 喝');
    expect(server.saves()).toHaveLength(0);
    await press('button', 'Thêm 茶');
    expect(server.saves().map((call) => call.body)).toEqual([{ answer: { order: ['t2', 't1', 't3'] }, isFlagged: false, expectedVersion: null, idempotencyKey: expect.stringMatching(UUID) }]);
  });

  it('flags a question through the same save and says so', async () => {
    const server = examServer();
    await open(server);
    await press('button', 'Đánh dấu');
    expect(server.saves()[0]!.body).toMatchObject({ answer: null, isFlagged: true, expectedVersion: null });
    expect(screen.getByText('Đã đánh dấu câu 1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đánh dấu' }).props.accessibilityState).toMatchObject({ selected: true });
    await press('button', 'Đánh dấu');
    expect(server.saves()[1]!.body).toMatchObject({ answer: null, isFlagged: false, expectedVersion: 1 });
    expect(screen.getByText('Đã bỏ đánh dấu câu 1')).toBeTruthy();
  });

  it('takes the row another session saved and says so', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'a' })] });
    await open(server);
    await press('button', 'Câu trước');
    server.bump('q1', { choice: 'c' });
    await press('radio', 'B. 香蕉');
    expect(checked('C. 西瓜')).toBe(true);
    expect(screen.getByText('Câu 1 vừa được lưu ở phiên khác. Đã tải bản mới nhất.')).toBeTruthy();
  });
});

describe('moving between questions', () => {
  it('goes back and forth and jumps from the list of questions', async () => {
    const server = examServer({ answers: [answerRow('q2', { value: true }), answerRow('q4', null, { isFlagged: true })] });
    await open(server);
    await press('button', 'Câu sau');
    expect(screen.getByText('Câu 2/5')).toBeTruthy();
    await press('button', 'Câu trước');
    expect(screen.getByText('Câu 1/5')).toBeTruthy();

    await openPanel(1);
    expect(screen.getByRole('header', { name: 'Danh sách câu' })).toBeTruthy();
    expect(screen.getByText('1/5')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Câu 1, câu hiện tại' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole('button', { name: 'Câu 2, đã làm' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Câu 3, chưa làm' })).toBeTruthy();
    await press('button', 'Câu 4, đánh dấu');
    expect(screen.getByText('Câu 4/5')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Danh sách câu' })).toBeNull();
  });

  it('lists what is unanswered and flagged before submitting, and jumps to a question', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'a' }), answerRow('q2', null, { isFlagged: true })] });
    await open(server);
    expect(screen.getByText('Câu 2/5')).toBeTruthy();
    await openPanel(2);
    await press('button', 'Xem lại');
    expect(screen.getByRole('header', { name: 'Xem lại bài thi' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Chọn câu hỏi để xem lại' })).toBeTruthy();
    expect(screen.getByLabelText('Đã trả lời: 1')).toBeTruthy();
    expect(screen.getByLabelText('Chưa trả lời: 4')).toBeTruthy();
    expect(screen.getByLabelText('Đánh dấu: 1')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Phần 1 · Nghe' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Phần 2 · Đọc' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Câu 1, đã trả lời' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Câu 2, chưa trả lời, đã đánh dấu' })).toBeTruthy();
    expect(screen.getByText('Mẹo: Nhấn số câu để quay lại câu đó.')).toBeTruthy();
    expect(screen.getByRole('timer')).toHaveTextContent('40:00');

    await press('button', 'Câu 4, chưa trả lời');
    expect(screen.getByText('Câu 4/5')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Xem lại bài thi' })).toBeNull();

    await openPanel(4);
    await press('button', 'Xem lại');
    await press('button', 'Quay lại bài thi');
    expect(screen.getByText('Câu 4/5')).toBeTruthy();
    await openPanel(4);
    await press('button', 'Xem lại');
    await press('button', 'Nộp bài');
    expect(within(screen.getByTestId('exam-submit-dialog')).getByText('Bạn còn 4 câu chưa làm.')).toBeTruthy();
  });
});

describe('large text', () => {
  it('keeps the three navigation buttons in a wrapping row, each as wide as the room allows', async () => {
    const window = Dimensions.get('window');
    await open(plain());
    await act(async () => Dimensions.set({ window: { width: 402, height: 874, scale: 3, fontScale: 2.35 } }));
    expect(StyleSheet.flatten(screen.getByLabelText('Điều hướng câu hỏi').props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    await act(async () => Dimensions.set({ window }));
  });

  it('gives each navigation button room for its words at the largest text: the row wraps instead of breaking a word', async () => {
    const window = Dimensions.get('window');
    await open(plain());
    const basis = () => StyleSheet.flatten(screen.getByRole('button', { name: 'Câu sau' }).props.style).flexBasis;
    await act(async () => Dimensions.set({ window: { width: 402, height: 874, scale: 3, fontScale: 1 } }));
    expect(basis()).toBe(96);
    await act(async () => Dimensions.set({ window: { width: 402, height: 874, scale: 3, fontScale: 2.35 } }));
    // 3 × 225.6 does not fit 402: one button a row.
    expect(basis()).toBeCloseTo(225.6);
    await act(async () => Dimensions.set({ window }));
  });
});

describe('the clock', () => {
  it('keeps counting and saving when the session object is replaced under the room', async () => {
    const server = plain({ elapsedSeconds: 2390 });
    const view = await open(server);
    expect(screen.getByRole('timer')).toHaveTextContent('00:10');
    await act(async () =>
      void view.rerender(
        <SafeAreaProvider initialMetrics={metrics}>
          <SessionProvider session={{ request: server.request } as never}>
            <ExamRoomScreen />
          </SessionProvider>
        </SafeAreaProvider>,
      ),
    );
    await pass(2_000);
    expect(screen.getByRole('timer')).toHaveTextContent('00:08');
    expect(server.reads()).toHaveLength(1);
    await press('radio', 'A. 苹果');
    await pass(1_000);
    expect(server.row('q1')?.answer).toEqual({ choice: 'a' });
  });

  it('counts on the monotonic clock: moving the device date does not end the exam', async () => {
    const server = plain({ elapsedSeconds: 2395 });
    await open(server);
    expect(screen.getByRole('timer')).toHaveTextContent('00:05');
    jest.setSystemTime(new Date('2027-01-01T00:00:00.000Z'));
    await pass(1_000);
    expect(screen.getByRole('timer')).toHaveTextContent('00:04');
    expect(screen.queryByText('Hết giờ. Bài làm đã được lưu.')).toBeNull();
    await pass(4_000);
    expect(screen.getByText('Hết giờ. Bài làm đã được lưu.')).toBeTruthy();
  });

  it('follows the remaining time of every server reply', async () => {
    const server = plain();
    await open(server);
    server.advance(600);
    await press('radio', 'A. 苹果');
    expect(screen.getByRole('timer')).toHaveTextContent('30:00');
  });

  it('reads the attempt again when the app comes back', async () => {
    const server = plain();
    await open(server);
    server.advance(900);
    await toApp('background');
    await toApp('active');
    expect(server.reads()).toHaveLength(2);
    expect(screen.getByRole('timer')).toHaveTextContent('25:00');
  });

  it('warns once under five minutes, in words and in colour', async () => {
    const server = plain({ elapsedSeconds: 2098 });
    await open(server);
    expect(screen.queryByText('Còn dưới 5 phút.')).toBeNull();
    await pass(3_000);
    expect(screen.getByRole('timer')).toHaveTextContent('04:59');
    expect(StyleSheet.flatten(screen.getByRole('timer').props.style)).toMatchObject({ color: '#c0392b' });
    expect(screen.getByText('Còn dưới 5 phút.')).toBeTruthy();
    await pass(10_000);
    expect(announce.mock.calls.filter(([text]) => text === 'Còn dưới 5 phút.')).toHaveLength(1);
  });

  it('locks at zero without submitting, reads the attempt once 6 s later and then offers the result', async () => {
    const server = plain({ elapsedSeconds: 2390 });
    await open(server);
    await press('radio', 'A. 苹果');
    await pass(10_000);
    expect(screen.getByRole('alert')).toHaveTextContent('Hết giờ. Bài làm đã được lưu.');
    expect(screen.getByRole('timer')).toHaveTextContent('00:00');
    expect(screen.getByRole('radio', { name: 'B. 香蕉' }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.queryByRole('button', { name: 'Xem kết quả' })).toBeNull();

    server.expire();
    await pass(5_999);
    expect(server.reads()).toHaveLength(1);
    await pass(1);
    expect(server.reads()).toHaveLength(2);
    expect(server.status()).toBe('timed_out');
    expect(server.submits()).toHaveLength(0);
    await pass(60_000);
    expect(server.reads()).toHaveLength(2);
    expect(router.replace).not.toHaveBeenCalled();

    await press('button', 'Xem kết quả');
    expect(router.replace).toHaveBeenCalledWith('/exam/result/41');
  });

  it('reads the attempt again every 6 s while that read fails, until the result can be offered', async () => {
    const server = plain({ elapsedSeconds: 2390 });
    await open(server);
    await pass(10_000);
    expect(screen.getByRole('alert')).toHaveTextContent('Hết giờ. Bài làm đã được lưu.');
    server.failNext('network', isRead);
    await pass(6_000);
    expect(server.reads()).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Xem kết quả' })).toBeNull();

    server.expire();
    await pass(5_999);
    expect(server.reads()).toHaveLength(2);
    await pass(1);
    expect(server.reads()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Xem kết quả' })).toBeTruthy();
    await pass(60_000);
    expect(server.reads()).toHaveLength(3);
  });

  it('stops reading after 3 failed reads in a row, says so and reads again from "Thử lại" with the count at zero', async () => {
    const server = plain({ elapsedSeconds: 2390 });
    await open(server);
    await pass(10_000);
    server.expire();
    for (let failure = 1; failure <= 3; failure += 1) server.failNext('network', isRead);
    await pass(12_000);
    expect(server.reads()).toHaveLength(3);
    expect(screen.queryByText('Chưa tải được kết quả')).toBeNull();
    await pass(6_000);
    expect(server.reads()).toHaveLength(4);
    expect(screen.getByText('Chưa tải được kết quả')).toBeTruthy();
    expect(screen.getByText('Vui lòng thử lại sau ít phút.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xem kết quả' })).toBeNull();
    expect(announce).toHaveBeenCalledWith('Chưa tải được kết quả. Vui lòng thử lại sau ít phút.');
    await pass(120_000);
    expect(server.reads()).toHaveLength(4);

    for (let failure = 1; failure <= 3; failure += 1) server.failNext('network', isRead);
    await press('button', 'Thử lại');
    expect(server.reads()).toHaveLength(5);
    expect(screen.queryByText('Chưa tải được kết quả')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    await pass(12_000);
    expect(server.reads()).toHaveLength(7);
    expect(screen.getByText('Chưa tải được kết quả')).toBeTruthy();
    await pass(120_000);
    expect(server.reads()).toHaveLength(7);

    await press('button', 'Thử lại');
    expect(server.reads()).toHaveLength(8);
    expect(screen.getByRole('button', { name: 'Xem kết quả' })).toBeTruthy();
    expect(screen.queryByText('Chưa tải được kết quả')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    await pass(120_000);
    expect(server.reads()).toHaveLength(8);
  });

  it('counts the failed reads from zero again when the app comes back', async () => {
    const server = plain({ elapsedSeconds: 2390 });
    await open(server);
    await pass(10_000);
    server.expire();
    for (let failure = 1; failure <= 4; failure += 1) server.failNext('network', isRead);
    await pass(18_000);
    expect(screen.getByText('Chưa tải được kết quả')).toBeTruthy();

    await toApp('active');
    expect(server.reads()).toHaveLength(5);
    expect(screen.queryByText('Chưa tải được kết quả')).toBeNull();
    await pass(5_999);
    expect(server.reads()).toHaveLength(5);
    await pass(1);
    expect(server.reads()).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Xem kết quả' })).toBeTruthy();
    await pass(120_000);
    expect(server.reads()).toHaveLength(6);
  });

  it('asks again every 6 s, never faster and without counting, while the server still says the attempt is open', async () => {
    // The local clock reaches zero while the server still has 10 s (plus its 5 s grace) to go.
    const server = plain({ elapsedSeconds: 2390 });
    await open(server);
    await pass(10_000);
    expect(screen.getByRole('alert')).toHaveTextContent('Hết giờ. Bài làm đã được lưu.');
    for (let read = 2; read <= 6; read += 1) {
      await pass(5_999);
      expect(server.reads()).toHaveLength(read - 1);
      await pass(1);
      expect(server.reads()).toHaveLength(read);
    }
    expect(server.status()).toBe('in_progress');
    expect(screen.queryByText('Chưa tải được kết quả')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xem kết quả' })).toBeNull();

    server.expire();
    await pass(6_000);
    expect(server.reads()).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Xem kết quả' })).toBeTruthy();
    await pass(120_000);
    expect(server.reads()).toHaveLength(7);
  });

  it('sends an answer typed inside the last typing pause when the clock reaches zero', async () => {
    const server = examServer({ sections: [section(1, 'reading', [group('s1-g1', [question(1, 'fill_blank')])])], elapsedSeconds: 2399 });
    await open(server);
    await pass(500);
    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶'));
    // Zero comes at 1 000 ms; the typing pause alone would send at 1 100 ms.
    await pass(500);
    expect(screen.getByText('Hết giờ. Bài làm đã được lưu.')).toBeTruthy();
    expect(server.row('q1')?.answer).toEqual({ text: '茶' });
  });

  it('resends an answer the network refused when the clock reaches zero', async () => {
    const server = plain({ elapsedSeconds: 2399 });
    await open(server);
    server.failNext('network', isSave);
    await press('radio', 'A. 苹果');
    expect(server.row('q1')).toBeUndefined();
    // Zero comes at 1 000 ms; the retry by itself would come at 5 000 ms.
    await pass(1_000);
    expect(screen.getByText('Hết giờ. Bài làm đã được lưu.')).toBeTruthy();
    expect(server.row('q1')?.answer).toEqual({ choice: 'a' });
  });
});

describe('submitting', () => {
  it('asks first with the unanswered count and sends one POST for a double tap', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'a' }, { isFlagged: true })] });
    await open(server);
    await press('button', 'Câu trước');
    const dialog = await openSubmit();
    expect(within(dialog).getByRole('header', { name: 'Nộp bài?' })).toBeTruthy();
    expect(within(dialog).getByText('Bạn còn 4 câu chưa làm.')).toBeTruthy();
    expect(within(dialog).getByText('1 câu đã đánh dấu.')).toBeTruthy();
    expect(within(dialog).getByText('Sau khi nộp, bạn không thể sửa bài.')).toBeTruthy();
    expect(server.submits()).toHaveLength(0);

    // Two presses in the same frame, before React can re-render: the host's click handler, twice.
    // (Two `fireEvent.press` would need nested act() calls.)
    await act(async () => {
      const confirm = within(dialog).getByRole('button', { name: 'Nộp bài' });
      confirm.props.onClick({});
      confirm.props.onClick({});
    });
    await pass();
    expect(server.submits()).toHaveLength(1);
    expect(server.submits()[0]!.body).toEqual({ idempotencyKey: expect.stringMatching(UUID) });
    expect(server.status()).toBe('submitted');
    expect(screen.queryByTestId('exam-submit-dialog')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Bài đã được nộp.');
    expect(screen.queryByRole('timer')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    await press('button', 'Xem kết quả');
    expect(router.replace).toHaveBeenCalledWith('/exam/result/41');
  });

  it('"Tiếp tục làm" sends nothing', async () => {
    const server = examServer();
    await open(server);
    const dialog = await openSubmit();
    await act(async () => void fireEvent.press(within(dialog).getByRole('button', { name: 'Tiếp tục làm' })));
    expect(screen.queryByTestId('exam-submit-dialog')).toBeNull();
    expect(server.submits()).toHaveLength(0);
  });

  it('keeps the key when the network fails and says there is no connection', async () => {
    const server = examServer();
    await open(server);
    const dialog = await openSubmit();
    server.failNext('network', isSubmit);
    await confirmSubmit(dialog);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.');
    expect(server.status()).toBe('in_progress');
    await confirmSubmit(dialog);
    expect(server.submits()).toHaveLength(2);
    expect(server.submits()[1]!.idempotencyKey).toBe(server.submits()[0]!.idempotencyKey);
    expect(screen.getByRole('alert')).toHaveTextContent('Bài đã được nộp.');
  });

  it('saves what is still unsent before the submit', async () => {
    const server = examServer();
    await open(server);
    server.failNext('network', isSave);
    await press('radio', 'A. 苹果');
    await confirmSubmit(await openSubmit());
    expect(server.row('q1')?.answer).toEqual({ choice: 'a' });
    expect(server.calls.findIndex(isSubmit)).toBeGreaterThan(server.calls.findLastIndex(isSave));
    expect(server.status()).toBe('submitted');
  });

  it('takes "already submitted" as done', async () => {
    const server = examServer();
    await open(server);
    const dialog = await openSubmit();
    server.close('submitted');
    await confirmSubmit(dialog);
    expect(screen.getByRole('alert')).toHaveTextContent('Bài đã được nộp.');
    expect(screen.getByRole('button', { name: 'Xem kết quả' })).toBeTruthy();
  });

  it.each([
    ['EXAM_ATTEMPT_EXPIRED', 'Hết giờ. Bài làm đã được lưu.'],
    ['EXAM_ATTEMPT_CLOSED', 'Bài thi đã kết thúc.'],
  ])('locks the room on %s', async (code, message) => {
    const server = examServer();
    await open(server);
    const dialog = await openSubmit();
    server.failNext({ status: 409, code }, isSubmit);
    await confirmSubmit(dialog);
    expect(screen.queryByTestId('exam-submit-dialog')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Đánh dấu' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('says the submit failed on any other answer', async () => {
    const server = examServer();
    await open(server);
    const dialog = await openSubmit();
    server.failNext({ status: 500, code: 'INTERNAL_ERROR' }, isSubmit);
    await confirmSubmit(dialog);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Không nộp được. Thử lại.');
  });
});

describe('leaving', () => {
  it('asks first, from the close button and from Android back, with the clock sentence', async () => {
    const server = examServer();
    await open(server);
    await press('button', 'Thoát bài thi');
    expect(screen.getByRole('header', { name: 'Thoát bài thi?' })).toBeTruthy();
    expect(screen.getByText('Đồng hồ vẫn chạy khi bạn thoát. Bài làm đã được lưu, bạn có thể quay lại làm tiếp trước khi hết giờ.')).toBeTruthy();
    await press('button', 'Tiếp tục làm');
    expect(screen.queryByRole('header', { name: 'Thoát bài thi?' })).toBeNull();
    expect(router.back).not.toHaveBeenCalled();

    await hardwareBack();
    expect(screen.getByRole('header', { name: 'Thoát bài thi?' })).toBeTruthy();
    await press('button', 'Thoát');
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('counts the unsaved answers in the question and tries them once more on the way out', async () => {
    const server = examServer();
    await open(server);
    server.failNext('network', isSave);
    await press('radio', 'A. 苹果');
    await press('button', 'Thoát bài thi');
    expect(screen.getByText('Đồng hồ vẫn chạy khi bạn thoát. Bài làm đã được lưu, bạn có thể quay lại làm tiếp trước khi hết giờ. Còn 1 câu chưa lưu.')).toBeTruthy();
    await press('button', 'Thoát');
    expect(server.row('q1')?.answer).toEqual({ choice: 'a' });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('leaves a finished attempt without asking, and never asks for its media', async () => {
    const server = examServer({ status: 'submitted' });
    await open(server);
    expect(screen.getByRole('alert')).toHaveTextContent('Bài đã được nộp.');
    expect(screen.getByRole('button', { name: 'Xem kết quả' })).toBeTruthy();
    await jumpTo(3, 1);
    await pass(10_000);
    expect(server.grantReads()).toHaveLength(0);
    expect(media.player.play).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Âm thanh Nghe')).toBeNull();

    await hardwareBack();
    expect(screen.queryByRole('header', { name: 'Thoát bài thi?' })).toBeNull();
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('"Về màn giới thiệu đề" goes back to the intro of the test', async () => {
    await open(examServer({ status: 'timed_out' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Hết giờ. Bài làm đã được lưu.');
    await press('button', 'Về màn giới thiệu đề');
    // Pops to the intro underneath instead of stacking a second one.
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('stops the section sound and sends a typed answer when the room is left', async () => {
    const server = examServer();
    const view = await open(server);
    expect(media.player.replace).toHaveBeenLastCalledWith({ uri: expect.stringMatching(/\/media\/501\/content\?/) });
    await jumpTo(3, 1);
    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶'));
    media.player.pause.mockClear();
    await view.unmount();
    await pass();
    expect(media.player.pause).toHaveBeenCalled();
    expect(media.player.replace).toHaveBeenLastCalledWith(null);
    expect(server.row('q3')?.answer).toEqual({ text: '茶' });
  });
});

describe('after the room is left', () => {
  it('reads the attempt no more, even when the last save comes back refused as expired', async () => {
    const server = examServer();
    const view = await open(server);
    await jumpTo(3, 1);
    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '茶'));
    server.failNext({ status: 409, code: 'EXAM_ATTEMPT_EXPIRED' }, isSave);
    await view.unmount();
    await pass();
    expect(server.saves()).toHaveLength(1);
    const reads = server.reads().length;
    await pass(6_000);
    expect(server.reads()).toHaveLength(reads);
  });
});

describe('the Listening bar', () => {
  it('is pinned under every question while the section file plays, with no control', async () => {
    const server = examServer({ elapsedSeconds: 90 });
    await open(server);
    await act(async () => void (media.setStatus({ isLoaded: true, duration: 600 }), await jest.advanceTimersByTimeAsync(0)));
    await act(async () => void (media.setStatus({ playing: true, currentTime: 90 }), await jest.advanceTimersByTimeAsync(0)));
    expect(media.player.seekTo).toHaveBeenCalledWith(90);
    const bar = screen.getByLabelText('Âm thanh Nghe');
    expect(within(bar).getByText('Đang phát phần nghe')).toBeTruthy();
    expect(within(bar).getByText('Còn lại 08:30')).toBeTruthy();
    expect(within(bar).queryAllByRole('button')).toEqual([]);

    // A Reading question: the file goes on, and so does its bar (web: the header player).
    await jumpTo(3, 1);
    expect(screen.getByRole('header', { name: 'Phần 2 · Đọc' })).toBeTruthy();
    expect(media.player.replace).not.toHaveBeenCalledWith(null);
    expect(within(screen.getByLabelText('Âm thanh Nghe')).getByText('Đang phát phần nghe')).toBeTruthy();
  });

  it('stops the section sound while another screen covers the room, and follows the server clock again once back on top', async () => {
    const server = examServer({ elapsedSeconds: 90 });
    await open(server);
    await act(async () => void (media.setStatus({ isLoaded: true, duration: 600 }), await jest.advanceTimersByTimeAsync(0)));
    await act(async () => void (media.setStatus({ playing: true, currentTime: 90 }), await jest.advanceTimersByTimeAsync(0)));
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(media.player.pause).not.toHaveBeenCalled();

    await cover();
    expect(media.player.pause).toHaveBeenCalledTimes(1);
    await act(async () => void (media.setStatus({ playing: false }), await jest.advanceTimersByTimeAsync(0)));
    // The attempt goes on under the other screen: the countdown runs, the sound does not.
    await pass(5_000);
    expect(screen.getByRole('timer')).toHaveTextContent('38:25');
    expect(media.player.play).toHaveBeenCalledTimes(1);

    server.advance(30);
    const reads = server.reads().length;
    await uncover();
    expect(server.reads()).toHaveLength(reads + 1);
    expect(media.player.seekTo).toHaveBeenLastCalledWith(120);
    expect(media.player.play).toHaveBeenCalledTimes(2);
  });

  it('says the section is over when its time has passed and its file cannot be loaded', async () => {
    const server = examServer({ elapsedSeconds: 700, unavailable: [501] });
    await open(server);
    const bar = screen.getByLabelText('Âm thanh Nghe');
    expect(within(bar).getByText('Phần nghe đã kết thúc')).toBeTruthy();
    expect(within(bar).queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(within(bar).queryByText(/^Còn lại/)).toBeNull();
  });

  it('is absent from a paper without section sound', async () => {
    const server = plain();
    await open(server);
    expect(screen.getByText('Câu 1/2')).toBeTruthy();
    expect(screen.queryByLabelText(/^Âm thanh/)).toBeNull();
    expect(server.grantReads()).toHaveLength(0);
  });
});
