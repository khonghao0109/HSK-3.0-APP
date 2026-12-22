/** The placement test (M7.7c Pha A; web placement-test, spec §1.2 and §4.1–4.3, Q372). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, AppState, BackHandler, ScrollView, StyleSheet, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlacementTestScreen from '../app/onboarding/placement/test';
import { getConsentGate } from '../auth/app-session';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { media } from '../../test-support/fake-media';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => false, canGoBack: () => true },
    useFocusEffect: (effect: () => (() => void) | undefined) => useEffect(() => effect(), [effect]),
    // Nothing underneath: leaving goes home (placement-quit-navigation covers Hồ sơ).
    useNavigation: () => ({ getState: () => ({ index: 0, routes: [] }) }),
  };
});
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), { status });

type Question = {
  key: string;
  index: number;
  type: string;
  skill: string;
  content: string;
  answers: { options?: { id: string; text: string }[]; tokens?: { id: string; text: string }[] };
  image: { mediaId: number; kind: string } | null;
};
const mcq = (index: number, over: Partial<Question> = {}): Question => ({
  key: `q${index}`,
  index,
  type: 'mcq',
  skill: 'reading',
  content: `题目 ${index}`,
  answers: { options: [{ id: 'o1', text: '喝' }, { id: 'o2', text: '看' }] },
  image: null,
  ...over,
});
const view = (question: Question | null, over: object = {}) => ({
  id: 7,
  status: 'in_progress',
  startedAt: meta.timestamp,
  expiresAt: meta.timestamp,
  serverNow: meta.timestamp,
  answeredCount: question ? question.index - 1 : 0,
  maxQuestions: 20,
  question,
  ...over,
});
const accepted = (next: Question | null, over: object = {}) => ({
  id: 7,
  accepted: true,
  replayed: false,
  answeredCount: next ? next.index - 1 : 8,
  status: next ? 'in_progress' : 'completed',
  nextQuestion: next,
  ...over,
});

type Reply = Response | Promise<Response> | Error;
/** One queue of replies per "METHOD path"; the last one repeats. */
let replies: Record<string, (() => Reply)[]>;
const calls: { call: string; body: unknown }[] = [];
const request = jest.fn(async (path: string, init?: RequestInit) => {
  const call = `${init?.method ?? 'GET'} ${path}`;
  calls.push({ call, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
  const queue = replies[call];
  if (!queue?.length) throw new Error(`unexpected ${call}`);
  const reply = (queue.length > 1 ? queue.shift()! : queue[0]!)();
  if (reply instanceof Error) throw reply;
  return (await reply).clone();
});
const START = 'POST /onboarding/placements';
const CURRENT = 'GET /onboarding/placements/current';
const ANSWER = 'POST /onboarding/placements/7/answers';
const ABANDON = 'POST /onboarding/placements/7/abandon';
const on = (call: string, ...answers: (() => Reply)[]) => (replies[call] = answers);
const bodies = (call: string) => calls.filter((item) => item.call === call).map((item) => item.body as Record<string, unknown>);
/** A reply the test releases itself. */
function held() {
  let release: (response: Response) => void = () => undefined;
  const promise = new Promise<Response>((resolve) => (release = resolve));
  return { reply: () => promise, release: (response: Response) => act(async () => release(response)) };
}

let backHandlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
let appStateListeners: ((state: AppStateStatus) => void)[] = [];
beforeEach(() => {
  media.reset();
  jest.clearAllMocks();
  const gate = getConsentGate();
  gate.onConsentRequired();
  gate.closed('accepted');
  jest.mocked(router.push).mockClear();
  replies = {};
  calls.length = 0;
  backHandlers = [];
  appStateListeners = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backHandlers.push(handler);
    return { remove: () => void (backHandlers = backHandlers.filter((other) => other !== handler)) };
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListeners.push(listener);
    return { remove: () => undefined } as never;
  });
  on(START, () => ok(view(mcq(1)), 201));
});
afterEach(() => jest.restoreAllMocks());

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
async function show(Screen = PlacementTestScreen) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request } as never}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
}
const press = (label: string | RegExp) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const choose = (text: string) => press(new RegExp(`^[A-D]\\. ${text}$`));
const next = () => press('Tiếp tục');
const hardwareBack = () => act(async () => void backHandlers.at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 }));
const replaced = () => jest.mocked(router.replace).mock.calls.map(([path]) => path);
const checked = (text: string) => screen.getByLabelText(new RegExp(`^[A-D]\\. ${text}$`)).props.accessibilityState.checked;

describe('start and resume', () => {
  it('shows the pending question and never promises a fixed total (Q372)', async () => {
    on(START, () => ok(view(mcq(5))));
    await show();
    expect(screen.getByText('Bài kiểm tra xếp trình độ')).toBeTruthy();
    expect(screen.getByText('Câu 5 · tối đa 20 câu')).toBeTruthy();
    const bar = screen.getByLabelText('Tiến độ bài kiểm tra');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 20, now: 4 });
    expect(StyleSheet.flatten(within(bar).getByTestId('progress-fill').props.style)).toMatchObject({ transform: [{ scaleX: 0.2 }] });
    expect(screen.getByText('Đọc hiểu')).toBeTruthy();
    expect(screen.getByText('Chọn đáp án đúng')).toBeTruthy();
    expect(screen.getByText('题目 5')).toBeTruthy();
    expect(bodies(START)[0]?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('loads with the shared skeleton, like every other screen (MB-24)', async () => {
    on(START, () => new Promise<Response>(() => undefined));
    await show();
    expect(screen.getByRole('progressbar', { name: 'Đang tải nội dung' })).toBeTruthy();
  });

  it('puts the white option letter on jade 800 (MB-05, 5.3:1)', async () => {
    on(START, () => ok(view(mcq(1)), 201));
    await show();
    const letter = screen.getByText('A', { includeHiddenElements: true });
    expect(StyleSheet.flatten(letter.parent?.props.style).backgroundColor).toBe('#067a60');
  });

  it('retries a failed start with the same idempotency key, then focuses the question', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    on(START, () => new NetworkError(), () => ok(view(mcq(1)), 201));
    await show();
    expect(screen.getByText('Chưa tải được bài kiểm tra. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
    await press('Thử lại');
    expect(screen.getByText('题目 1')).toBeTruthy();
    expect(bodies(START)[1]).toEqual(bodies(START)[0]);
    expect(focus.mock.lastCall?.[1]).toBe('focus');
  });

  it('refuses a question that carries its answer, and shows none of it', async () => {
    on(START, () => ok(view({ ...mcq(1), correctAnswer: { optionId: 'o1' } } as Question)));
    await show();
    expect(screen.queryByText('题目 1')).toBeNull();
    expect(screen.getByText('Chưa tải được bài kiểm tra. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
  });

  it.each([
    [404, 'PLACEMENT_DISABLED', 'Bài xếp trình độ hiện chưa mở. Bạn vẫn có thể học theo lộ trình của mình.'],
    [409, 'PLACEMENT_BANK_UNAVAILABLE', 'Chưa đủ câu hỏi để làm bài xếp trình độ. Vui lòng thử lại sau.'],
  ])('says so on %s %s and leads on', async (status, code, text) => {
    on(START, () => fail(status, code));
    await show();
    expect(screen.getByText(text)).toBeTruthy();
    await press('Tiếp tục');
    expect(replaced()).toEqual(['/home']);
  });

  it('reads the attempt in progress when the start limit is reached', async () => {
    on(START, () => fail(429, 'RATE_LIMITED'));
    on(CURRENT, () => ok(view(mcq(3))));
    await show();
    expect(screen.getByText('题目 3')).toBeTruthy();
  });

  it('keeps the rate-limit message when there is nothing to resume', async () => {
    on(START, () => fail(429, 'RATE_LIMITED'));
    on(CURRENT, () => ok(null));
    await show();
    expect(screen.getByText('Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.')).toBeTruthy();
    expect(screen.getByLabelText('Thử lại')).toBeTruthy();
  });

  it('goes to the result when the attempt is already completed', async () => {
    on(START, () => ok(view(null, { status: 'completed' })));
    await show();
    expect(replaced()).toEqual(['/onboarding/placement/result']);
  });

  it('opens the consent screen, then starts again once accepted', async () => {
    on(START, () => fail(403, 'CONSENT_REQUIRED'), () => ok(view(mcq(1)), 201));
    await show();
    expect(router.push).toHaveBeenCalledWith('/consent');
    await act(async () => getConsentGate().closed('accepted'));
    expect(screen.getByText('题目 1')).toBeTruthy();
  });
});

describe('answering', () => {
  it('needs a choice before sending', async () => {
    await show();
    await next();
    expect(screen.getByText('Hãy chọn một đáp án.')).toBeTruthy();
    expect(bodies(ANSWER)).toEqual([]);
  });

  it('sends once however fast the button is pressed, and locks while it waits', async () => {
    const wait = held();
    on(ANSWER, wait.reply);
    await show();
    await choose('喝');
    // Two presses in the same frame, before React can re-render: the host's click handler, twice.
    // (Two `fireEvent.press` would need nested act() calls.)
    await act(async () => {
      const button = screen.getByLabelText('Tiếp tục');
      button.props.onClick({});
      button.props.onClick({});
    });
    expect(screen.getByLabelText('Đang gửi…')).toBeBusy();
    await press('Đang gửi…');
    await choose('看');
    expect([checked('喝'), checked('看')]).toEqual([true, false]);
    expect(bodies(ANSWER)).toHaveLength(1);
    await wait.release(ok(accepted(mcq(2))));
    expect(screen.getByText('题目 2')).toBeTruthy();
  });

  it('shows the next question with nothing chosen and focuses it', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    on(ANSWER, () => ok(accepted(mcq(2))));
    await show();
    await choose('喝');
    focus.mockClear();
    await next();
    expect(screen.getByText('Câu 2 · tối đa 20 câu')).toBeTruthy();
    expect([checked('喝'), checked('看')]).toEqual([false, false]);
    expect(focus).toHaveBeenCalled();
    expect(bodies(ANSWER)[0]).toEqual({ questionKey: 'q1', answer: { choice: 'o1' }, idempotencyKey: expect.any(String) });
  });

  it.each([
    ['no network', () => new NetworkError(), 'Chưa gửi được câu trả lời. Kiểm tra mạng rồi thử lại.'],
    ['a 503', () => fail(503, 'X'), 'Chưa gửi được câu trả lời. Kiểm tra mạng rồi thử lại.'],
    ['a 429', () => fail(429, 'RATE_LIMITED'), 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.'],
  ])('keeps the choice after %s and resends it with the same key', async (_name, reply, text) => {
    on(ANSWER, reply, () => ok(accepted(mcq(2))));
    await show();
    await choose('喝');
    await next();
    expect(screen.getByText(text)).toBeTruthy();
    expect(checked('喝')).toBe(true);
    await press('Thử lại');
    expect(screen.getByText('题目 2')).toBeTruthy();
    expect(bodies(ANSWER)[1]).toEqual(bodies(ANSWER)[0]);
  });

  it('keeps "Thử lại" on screen, busy, while the retry is on its way', async () => {
    const wait = held();
    on(ANSWER, () => new NetworkError(), wait.reply);
    await show();
    await choose('喝');
    await next();
    await press('Thử lại');
    expect(screen.getByLabelText('Thử lại')).toBeBusy();
    await press('Thử lại');
    expect(bodies(ANSWER)).toHaveLength(2);
    await wait.release(ok(accepted(mcq(2))));
    expect(screen.queryByLabelText('Thử lại')).toBeNull();
  });

  it('reads a failure out again when "Thử lại" fails the same way, keeping the focus on it', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const moved = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    on(ANSWER, () => new NetworkError());
    await show();
    await choose('喝');
    await next();
    moved.mockClear();
    await press('Thử lại');
    const failed = 'Chưa gửi được câu trả lời. Kiểm tra mạng rồi thử lại.';
    expect(said.mock.calls.filter(([text]) => text === failed)).toHaveLength(2);
    expect(screen.getByLabelText('Thử lại')).toBeTruthy();
    expect(moved).not.toHaveBeenCalled();
  });

  it.each([
    ['the flag was turned off', () => fail(404, 'PLACEMENT_DISABLED'), 'Bài xếp trình độ hiện chưa mở. Bạn vẫn có thể học theo lộ trình của mình.'],
  ])('ends the test when %s while answering', async (_name, reply, text) => {
    on(ANSWER, reply);
    await show();
    await choose('喝');
    await next();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('题目 1')).toBeNull();
  });

  it('leaves the consent screen to ask when an answer needs consent, with nothing locked', async () => {
    on(ANSWER, () => fail(403, 'CONSENT_REQUIRED'), () => ok(accepted(mcq(2))));
    await show();
    await choose('喝');
    await next();
    expect(router.push).toHaveBeenCalledWith('/consent');
    expect(screen.queryByText(/Chưa gửi được/)).toBeNull();
    await act(async () => getConsentGate().closed('accepted'));
    await next();
    expect(screen.getByText('题目 2')).toBeTruthy();
  });

  it('sends a new key after 409 IDEMPOTENCY_KEY_REUSED, even for the same answer to the same question', async () => {
    on(ANSWER, () => fail(409, 'IDEMPOTENCY_KEY_REUSED'), () => ok(accepted(mcq(2))));
    on(CURRENT, () => ok(view(mcq(1))));
    await show();
    await choose('喝');
    await next();
    await choose('喝');
    await next();
    const [first, second] = bodies(ANSWER);
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
    expect(screen.getByText('题目 2')).toBeTruthy();
  });

  it('retries the re-read itself when the question cannot be read again', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    on(ANSWER, () => fail(409, 'PLACEMENT_QUESTION_MISMATCH'));
    on(CURRENT, () => new NetworkError(), () => ok(view(mcq(4))));
    await show();
    await choose('喝');
    await next();
    expect(screen.getByText('Chưa tải được bài kiểm tra. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
    focus.mockClear();
    await press('Thử lại');
    expect(screen.getByText('题目 4')).toBeTruthy();
    expect(screen.getByText(/Câu hỏi đã thay đổi/)).toBeTruthy();
    expect(focus).toHaveBeenCalled();
    expect([bodies(START).length, bodies(ANSWER).length]).toEqual([1, 1]);
  });

  it.each([
    ['nothing is pending and it was completed', () => ok(view(null)), null],
    ['the answer reply has no next question', null, 4],
  ])('finds its way when %s', async (_name, current, index) => {
    if (current) {
      on(ANSWER, () => fail(409, 'PLACEMENT_QUESTION_MISMATCH'));
      on(CURRENT, () => ok(null));
      on(ABANDON, () => fail(409, 'PLACEMENT_NOT_IN_PROGRESS'));
    } else {
      on(ANSWER, () => ok(accepted(null, { status: 'in_progress', answeredCount: 3 })));
      on(CURRENT, () => ok(view(mcq(4))));
    }
    await show();
    await choose('喝');
    await next();
    expect(replaced()).toEqual(index === null ? ['/onboarding/placement/result'] : []);
    expect(screen.queryByText('题目 4') !== null).toBe(index === 4);
  });

  it('uses a new key when the learner changes the answer after a failure', async () => {
    on(ANSWER, () => new NetworkError(), () => ok(accepted(mcq(2))));
    await show();
    await choose('喝');
    await next();
    await choose('看');
    await next();
    const [first, second] = bodies(ANSWER);
    expect(second?.answer).toEqual({ choice: 'o2' });
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
  });

  it('says an answer was refused, without a retry of the same thing', async () => {
    on(ANSWER, () => fail(400, 'PLACEMENT_ANSWER_INVALID'));
    await show();
    await choose('喝');
    await next();
    expect(screen.getByText('Câu trả lời chưa được chấp nhận. Vui lòng thử lại.')).toBeTruthy();
    expect(screen.queryByLabelText('Thử lại')).toBeNull();
  });

  it.each(['PLACEMENT_QUESTION_MISMATCH', 'IDEMPOTENCY_KEY_REUSED'])('reads the pending question again after 409 %s', async (code) => {
    on(ANSWER, () => fail(409, code));
    on(CURRENT, () => ok(view(mcq(4))));
    await show();
    await choose('喝');
    await next();
    expect(screen.getByText('题目 4')).toBeTruthy();
    expect(screen.getByText('Câu hỏi đã thay đổi, có thể bạn đã trả lời ở nơi khác. Đây là câu đang chờ bạn.')).toBeTruthy();
  });

  it('offers a new attempt, with a new key, when this one expired', async () => {
    on(START, () => ok(view(mcq(1)), 201), () => ok(view(mcq(1, { content: '新题' })), 201));
    on(ANSWER, () => fail(409, 'PLACEMENT_EXPIRED'));
    await show();
    await choose('喝');
    await next();
    expect(screen.getByText('Bài kiểm tra đã quá 24 giờ nên không còn hiệu lực.')).toBeTruthy();
    await press('Làm bài mới');
    expect(screen.getByText('新题')).toBeTruthy();
    expect(bodies(START)[1]?.idempotencyKey).not.toBe(bodies(START)[0]?.idempotencyKey);
  });

  it.each([
    ['it was abandoned elsewhere', () => ok({ id: 7, status: 'abandoned' }), [], 'Bài kiểm tra này đã kết thúc. Bạn có thể làm một bài mới.'],
    ['it was completed elsewhere', () => fail(409, 'PLACEMENT_NOT_IN_PROGRESS'), ['/onboarding/placement/result'], null],
  ])('finds out how an attempt that is no longer in progress ended: %s', async (_name, abandon, routes, text) => {
    on(ANSWER, () => fail(409, 'PLACEMENT_NOT_IN_PROGRESS'));
    on(ABANDON, abandon);
    await show();
    await choose('喝');
    await next();
    expect(replaced()).toEqual(routes);
    expect(text === null ? null : screen.queryByText(text) !== null).toBe(text === null ? null : true);
    if (text !== null) {
      await press('Làm bài mới');
      expect(screen.getByText('题目 1')).toBeTruthy();
    }
  });

  it('replaces the test with the result once completed, and sends nothing more', async () => {
    on(ANSWER, () => ok(accepted(null)));
    await show();
    await choose('喝');
    await next();
    expect(replaced()).toEqual(['/onboarding/placement/result']);
    await press('Đang gửi…');
    expect(bodies(ANSWER)).toHaveLength(1);
  });

  it('sends the A.9d shape of true/false, fill blank and arrange', async () => {
    const trueFalse = mcq(1, { type: 'true_false', answers: {} });
    const fill = mcq(2, { type: 'fill_blank', skill: 'writing', content: '我___茶。', answers: {} });
    const arrange = mcq(3, { type: 'arrange_sentence', skill: 'writing', content: '', answers: { tokens: [{ id: 't1', text: '好' }, { id: 't2', text: '我' }] } });
    on(START, () => ok(view(trueFalse)));
    on(ANSWER, () => ok(accepted(fill)), () => ok(accepted(arrange)), () => ok(accepted(null)));
    await show();
    await press(/^[AB]\. Sai$/);
    await next();
    expect(screen.getByText('Viết')).toBeTruthy();
    expect(screen.getByLabelText('Câu trả lời của bạn').props.maxLength).toBe(200);
    await act(async () => void fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), ' 喝 '));
    await next();
    expect(screen.getByText('Sắp xếp thành câu đúng')).toBeTruthy();
    await press('Thêm 我');
    await next();
    expect(screen.getByText('Hãy ghép đủ các từ.')).toBeTruthy();
    await press('Thêm 好');
    await next();
    expect(bodies(ANSWER).map((body) => body.answer)).toEqual([{ value: false }, { text: '喝' }, { order: ['t2', 't1'] }]);
  });
});

describe('question media', () => {
  const grant = (id: number) => ok({ url: `/api/v1/media/${id}/content?expires=1&signature=s`, expiresAt: meta.timestamp });

  it('shows the picture through a media grant, and asks for a new one after a failure', async () => {
    on(START, () => ok(view(mcq(1, { image: { mediaId: 9, kind: 'image' } }))));
    on('GET /media/9/access', () => new NetworkError(), () => grant(9));
    await show();
    expect(screen.getByText('Không tải được hình của câu này.')).toBeTruthy();
    await press('Tải lại hình');
    const picture = screen.getByLabelText('Hình minh hoạ câu 1');
    expect(picture.props.source).toEqual({ uri: 'https://api.test/api/v1/media/9/content?expires=1&signature=s' });
    await act(async () => void fireEvent(picture, 'error'));
    expect(screen.getByText('Không tải được hình của câu này.')).toBeTruthy();
  });

  it('reads out that the picture did not load', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    on(START, () => ok(view(mcq(1, { image: { mediaId: 9, kind: 'image' } }))));
    on('GET /media/9/access', () => new NetworkError());
    await show();
    expect(said).toHaveBeenCalledWith('Không tải được hình của câu này.');
  });

  it('plays a question’s sound on demand only, and stops it when the question changes', async () => {
    on(START, () => ok(view(mcq(1, { image: { mediaId: 3, kind: 'audio' } }))));
    on('GET /media/3/access', () => grant(3));
    on(ANSWER, () => ok(accepted(mcq(2))));
    await show();
    expect(media.player.play).not.toHaveBeenCalled();
    await press('Nghe câu hỏi');
    expect(media.player.play).toHaveBeenCalledTimes(1);
    media.player.pause.mockClear();
    await choose('喝');
    await next();
    expect(media.player.pause).toHaveBeenCalled();
    expect(screen.queryByLabelText('Nghe câu hỏi')).toBeNull();
  });

  it('does not start a sound whose grant arrives after the question changed', async () => {
    const wait = held();
    on(START, () => ok(view(mcq(1, { image: { mediaId: 3, kind: 'audio' } }))));
    on('GET /media/3/access', wait.reply);
    on(ANSWER, () => ok(accepted(mcq(2))));
    await show();
    await press('Nghe câu hỏi');
    await choose('喝');
    await next();
    await wait.release(grant(3));
    expect(media.player.play).not.toHaveBeenCalled();
  });
});

describe('quitting', () => {
  it.each([
    ['the close button', () => press('Thoát bài kiểm tra')],
    ['Android back', hardwareBack],
  ])('asks first when leaving with %s', async (_name, leave) => {
    await show();
    await leave();
    expect(screen.getByText('Thoát bài kiểm tra?')).toBeTruthy();
    expect(screen.getByText('Kết quả các câu đã làm sẽ không được lưu. Bạn có thể làm lại bất cứ lúc nào.')).toBeTruthy();
    await press('Tiếp tục làm');
    expect(screen.queryByText('Thoát bài kiểm tra?')).toBeNull();
    expect([bodies(ABANDON), replaced()]).toEqual([[], []]);
  });

  it('abandons once confirmed, then goes home', async () => {
    on(ABANDON, () => ok({ id: 7, status: 'abandoned' }));
    await show();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(bodies(ABANDON)).toEqual([{}]);
    expect(replaced()).toEqual(['/home']);
  });

  it('stays in the dialog when it cannot abandon, and can try again', async () => {
    on(ABANDON, () => new NetworkError(), () => ok({ id: 7, status: 'abandoned' }));
    await show();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(screen.getByText('Chưa thoát được. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
    expect(replaced()).toEqual([]);
    await press('Thoát');
    expect(replaced()).toEqual(['/home']);
  });

  it('closes the dialog for the consent screen, which would open under it', async () => {
    on(ABANDON, () => fail(403, 'CONSENT_REQUIRED'), () => ok({ id: 7, status: 'abandoned' }));
    await show();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(router.push).toHaveBeenCalledWith('/consent');
    expect(screen.queryByText('Thoát bài kiểm tra?')).toBeNull();
    expect(replaced()).toEqual([]);
    await act(async () => getConsentGate().closed('accepted'));
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(replaced()).toEqual(['/home']);
  });

  it('reads out that it could not quit', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    on(ABANDON, () => new NetworkError());
    await show();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(said).toHaveBeenCalledWith('Chưa thoát được. Kiểm tra mạng rồi thử lại.');
  });

  it('sends no second answer after a failed quit while the first is still on its way', async () => {
    const answer = held();
    on(ANSWER, answer.reply);
    on(ABANDON, () => new NetworkError());
    await show();
    await choose('喝');
    await next();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    await press('Tiếp tục làm');
    await choose('看');
    await press('Đang gửi…');
    expect(bodies(ANSWER)).toHaveLength(1);
    expect(checked('喝')).toBe(true);
    await answer.release(ok(accepted(mcq(2))));
    expect(screen.getByText('题目 2')).toBeTruthy();
    expect(screen.getByLabelText('Tiếp tục')).not.toBeBusy();
  });

  it('unlocks after a failed quit when the answer came back during it, and resends with the same key', async () => {
    const answer = held();
    const abandon = held();
    on(ANSWER, answer.reply, () => ok(accepted(mcq(2))));
    on(ABANDON, abandon.reply);
    await show();
    await choose('喝');
    await next();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    await answer.release(ok(accepted(mcq(2))));
    await abandon.release(fail(500, 'X'));
    await press('Tiếp tục làm');
    await next();
    expect(screen.getByText('题目 2')).toBeTruthy();
    expect(bodies(ANSWER)[1]).toEqual(bodies(ANSWER)[0]);
  });

  it('leaves when abandoning finds placement turned off', async () => {
    on(ABANDON, () => fail(404, 'PLACEMENT_DISABLED'));
    await show();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(replaced()).toEqual(['/home']);
  });

  it('goes to the result when the attempt was completed meanwhile', async () => {
    on(ABANDON, () => fail(409, 'PLACEMENT_NOT_IN_PROGRESS'));
    await show();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    expect(replaced()).toEqual(['/onboarding/placement/result']);
  });

  it('ignores an answer that returns while the learner is quitting', async () => {
    const answer = held();
    const abandon = held();
    on(ANSWER, answer.reply);
    on(ABANDON, abandon.reply);
    await show();
    await choose('喝');
    await next();
    await press('Thoát bài kiểm tra');
    await press('Thoát');
    await answer.release(ok(accepted(null)));
    expect(replaced()).toEqual([]);
    await abandon.release(ok({ id: 7, status: 'abandoned' }));
    expect(replaced()).toEqual(['/home']);
  });

  it('just leaves when there is no attempt yet', async () => {
    on(START, () => new NetworkError());
    await show();
    await press('Thoát bài kiểm tra');
    expect(replaced()).toEqual(['/home']);
  });

  it('closes the dialog when the attempt ends behind it', async () => {
    const answer = held();
    on(ANSWER, answer.reply);
    await show();
    await choose('喝');
    await next();
    await press('Thoát bài kiểm tra');
    await answer.release(fail(409, 'PLACEMENT_EXPIRED'));
    expect(screen.queryByText('Thoát bài kiểm tra?')).toBeNull();
    expect(screen.getByText('Bài kiểm tra đã quá 24 giờ nên không còn hiệu lực.')).toBeTruthy();
  });
});

describe('small screens and large text', () => {
  const flat = (node: ReturnType<typeof screen.getByText> | null) => StyleSheet.flatten(node?.props.style);

  it('keeps the count beside the progress bar on a 320 pt phone', async () => {
    await show();
    const count = screen.getByText('Câu 1 · tối đa 20 câu');
    const row = flat(count.parent);
    const bar = flat(screen.getByRole('progressbar', { name: 'Tiến độ bài kiểm tra' }).parent);
    expect(row).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(bar.flexGrow).toBe(1);
    // 157 pt: "Câu 20 · tối đa 20 câu" in Inter Medium 15, from the font's advance widths.
    expect(Number(bar.flexBasis) + Number(row.gap) + 157).toBeLessThanOrEqual(320 - 2 * Number(row.paddingHorizontal));
  });

  it('lets the option letter grow with the text', async () => {
    await show();
    const mark = flat(screen.getByText('A').parent);
    expect(mark).toMatchObject({ minWidth: 36, minHeight: 36 });
    expect(mark.width).toBeUndefined();
    expect(mark.height).toBeUndefined();
  });

  // The nearest box around the complaint that is told where it landed, inside the scrolling area.
  const complaintBox = (inside: string) => {
    let box = screen.getByText(inside).parent;
    while (box && box.type !== 'RCTScrollView' && !box.props.onLayout) box = box.parent;
    expect(box?.props.onLayout).toBeDefined();
    return box!;
  };
  const laidOut = (inside: string, y: number) => fireEvent(complaintBox(inside), 'layout', { nativeEvent: { layout: { x: 0, y, width: 300, height: 120 } } });

  it('scrolls to a complaint and its "Thử lại" once they are laid out', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    on(ANSWER, () => new NetworkError());
    await show();
    await press(/^A\. /);
    await next();
    toEnd.mockClear();
    await laidOut('Thử lại', 640);
    expect(toEnd).toHaveBeenCalledTimes(1);
  });

  it('does not pull the view back down when the complaint only moves, as answers are edited above it', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    await show();
    await next();
    await laidOut('Hãy chọn một đáp án.', 640);
    toEnd.mockClear();
    await laidOut('Hãy chọn một đáp án.', 700);
    expect(toEnd).not.toHaveBeenCalled();
  });

  it('scrolls to it again when the same complaint comes back', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
    await show();
    await next();
    await laidOut('Hãy chọn một đáp án.', 640);
    toEnd.mockClear();
    await next();
    expect(toEnd).toHaveBeenCalledTimes(1);
  });

  it('shows the next question from its top, wherever the last one was scrolled to', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    on(ANSWER, () => ok(accepted(mcq(2))));
    await show();
    await press(/^A\. /);
    scrollTo.mockClear();
    await next();
    expect(screen.getByText('Câu 2 · tối đa 20 câu')).toBeOnTheScreen();
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  });
});

describe('Return before the typing has rendered (iOS delivers both events in one batch)', () => {
  it('sends what the field holds', async () => {
    on(START, () => ok(view(mcq(1, { type: 'fill_blank', skill: 'writing', content: '我___茶。', answers: {} })), 201));
    on(ANSWER, () => ok(accepted(null)));
    await show();
    const field = screen.getByLabelText('Câu trả lời của bạn');
    await act(async () => field.props.onChangeText('ab'));
    await act(async () => {
      field.props.onChangeText('abc');
      field.props.onSubmitEditing({ nativeEvent: { text: 'abc' } });
    });
    expect(bodies(ANSWER).map((body) => body.answer)).toEqual([{ text: 'abc' }]);
  });
});
