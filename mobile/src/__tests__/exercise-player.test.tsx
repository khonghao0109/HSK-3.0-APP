/** Kiểm tra (quiz/[lessonId]) through the activity player: M7.7b Pha 2b. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import QuizScreen from '../app/quiz/[lessonId]';
import { formatClock } from '../learn/format';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockParams = { value: { lessonId: '7' } };
const mockFocusEffects: (() => unknown)[] = [];
const mockRouter = { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() {
      return mockRouter;
    },
    useLocalSearchParams: () => mockParams.value,
    useFocusEffect: (effect: () => unknown) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        void effect();
      }, [effect]),
  };
});
const mockPlayer = { replace: jest.fn(), play: jest.fn(), pause: jest.fn(), setPlaybackRate: jest.fn() };
type Status = { isLoaded: boolean; playing: boolean; didJustFinish: boolean; error: string | null; currentTime: number; duration: number };
const mockStatus: { set: (status: Status) => void } = { set: () => undefined };
jest.mock('expo-audio', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    useAudioPlayer: () => mockPlayer,
    useAudioPlayerStatus: () => {
      const [status, set] = useState<Status>({ isLoaded: false, playing: false, didJustFinish: false, error: null, currentTime: 0, duration: 0 });
      mockStatus.set = set;
      return status;
    },
    setAudioModeAsync: jest.fn(async () => undefined),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const fail = (status: number, message: string, code = 'CONFLICT') =>
  new Response(JSON.stringify({ success: false, error: { code, message }, meta }), { status });

const choices = [{ id: 'a', text: '一' }, { id: 'b', text: '二' }];
const ex = (id: number, type: string, content: unknown, extra: object = {}) => ({
  id, topicId: null, type, prompt: `Câu hỏi ${id}`, content, version: 1, orderIndex: id, media: null, latestAttempt: null, ...extra,
});
const mcq = ex(1, 'mcq', { options: choices });
const fill = ex(2, 'fill_blank', {}, { prompt: '我___学生。' });
const arrange = ex(3, 'arrange_sentence', { tokens: [{ id: 't1', text: '好' }, { id: 't2', text: '你' }] });
const pairs = [
  { id: 'p1', left: '家', leftReading: 'jiā', right: 'nhà' },
  { id: 'p2', left: '爸爸', right: 'bố' },
  { id: 'p3', left: '妈妈', right: 'mẹ' },
];
const matching = ex(4, 'matching', { pairs });
const clipMedia = { id: 9, url: '/x', type: 'audio', mimeType: 'audio/wav', duration: 3 };
const listening = ex(5, 'listening_choice', { options: choices }, { media: clipMedia });

const topic = (id: number, status: string, exercises: unknown[] = [], type = 'vocabulary', orderIndex = 1) => ({
  id, title: `Topic ${id}`, subtitle: null, type, orderIndex, content: [], progress: { status, completionPercent: status === 'done' ? 100 : 0 }, exercises,
});

type Options = {
  exercises?: unknown[];
  topics?: ReturnType<typeof topic>[];
  lesson?: 'not_started' | 'learning' | 'done';
  state?: string;
  /** One entry per attempt POST, in order; the last one repeats. A number is a failing status. */
  results?: (object | number | 'hold')[];
  completeStatus?: number[];
  /** What GET /progress/lessons/7 reads after a refused complete. */
  progressAfter?: string;
  startStatus?: number;
  /** GET /ai/status: a body, a failing status, or never answered. Without it the account has no AI. */
  ai?: object | number | 'hold';
  /** What every read of the status after the first one answers. */
  aiLater?: object | number;
};
type Write = { path: string; key: string | undefined; body: unknown };

function backend(options: Options = {}) {
  const writes: Write[] = [];
  let locked = false;
  const results = [...(options.results ?? [{ isCorrect: true, explanation: 'Giải thích đúng.' }])];
  const completes = [...(options.completeStatus ?? [])];
  let release: (response: Response) => void = () => undefined;
  const attempt = (data: object) => ok({ attemptId: 1, ...data }, 201);
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      writes.push({ path, key: new Headers(init.headers).get('Idempotency-Key') ?? undefined, body: JSON.parse(String(init.body)) });
      if (path.endsWith('/attempts')) {
        const next = results.length > 1 ? results.shift() : results[0];
        if (next === 'hold') return new Promise<Response>((resolve) => (release = resolve));
        if (typeof next === 'number') return new Response('{}', { status: next });
        return attempt(next as object);
      }
      if (path === '/learning/lessons/7/start' && options.startStatus) {
        locked = true;
        return fail(options.startStatus, 'Complete the previous lesson first.', 'lesson_locked');
      }
      if (path === '/learning/lessons/7/complete') {
        const status = completes.shift();
        if (status) return fail(status, 'x');
      }
      return ok({}, 201);
    }
    if (path === '/learning/lessons/7/activity') {
      const lesson = options.lesson ?? 'learning';
      return ok({
        state: locked ? 'locked' : (options.state ?? (lesson === 'done' ? 'done' : 'current')),
        lesson: { id: 7, title: 'Gia đình', description: null },
        level: { code: 'HSK1' },
        position: 1,
        progress: { status: lesson, completionPercent: lesson === 'done' ? 100 : 0 },
        topics: options.topics ?? [],
        standaloneExercises: options.exercises ?? [mcq],
      });
    }
    if (path === '/ai/status') {
      if (options.aiLater && request.mock.calls.filter(([asked]) => asked === '/ai/status').length > 1) return typeof options.aiLater === 'number' ? fail(options.aiLater, 'x', 'INTERNAL_ERROR') : ok(options.aiLater);
      if (options.ai === 'hold') return new Promise<Response>(() => undefined);
      return typeof options.ai === 'object' ? ok(options.ai) : fail(options.ai ?? 404, 'x', 'AI_CHAT_NOT_AVAILABLE');
    }
    if (path === '/learning/lessons/7') return ok({ words: [] });
    if (path === '/progress/lessons/7') return ok({ status: options.progressAfter ?? 'learning' });
    if (path === '/learning/path') return ok({ nextStep: 'ready', goal: null, levels: [], nextLesson: null });
    if (path === '/media/9/access') return ok({ url: '/api/v1/media/9/content?expires=1&signature=s', expiresAt: meta.timestamp });
    throw new Error(`unexpected ${path}`);
  });
  return {
    request,
    writes,
    attempts: () => writes.filter((w) => w.path.endsWith('/attempts')),
    release: (data: object) => release(attempt(data)),
  };
}

async function show(request: AuthSession['request']) {
  const session: AuthSession = {
    getStatus: () => 'signed-in', subscribe: () => () => undefined, restore: jest.fn(), login: jest.fn(), register: jest.fn(), request, logout: jest.fn(),
  };
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
      <SessionProvider session={session}>
        <QuizScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = async (label: string) => act(async () => fireEvent.press(screen.getByLabelText(label)));
const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState.disabled;
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);

beforeEach(() => {
  jest.clearAllMocks();
  mockFocusEffects.length = 0;
});

describe('multiple choice', () => {
  it('writes nothing on open; a choice is a radio that starts the lesson and sends the answer at once', async () => {
    const api = backend({ lesson: 'not_started' });
    await show(api.request);
    expect(await screen.findByText('Câu hỏi 1')).toBeTruthy();
    expect(screen.getByText('Luyện tập')).toBeTruthy();
    expect(screen.getByLabelText('Câu 1 trên 1')).toBeTruthy();
    expect(api.writes).toEqual([]);
    expect(screen.getByRole('radio', { name: '二' }).props.accessibilityState).toMatchObject({ checked: false });

    await press('二');
    expect(api.writes.map((w) => w.path)).toEqual(['/learning/lessons/7/start', '/learning/exercises/1/attempts']);
    const sent = api.attempts()[0];
    expect(sent?.key).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/);
    expect(sent?.body).toEqual({ answer: { optionId: 'b' }, durationSeconds: expect.any(Number) });
    expect(screen.getByRole('radio', { name: /^二/ }).props.accessibilityState).toMatchObject({ checked: true, disabled: true });
  });

  it('says "Chính xác" without explanation or answer, even if the server sent them', async () => {
    const api = backend({ results: [{ isCorrect: true, explanation: 'Giải thích đúng.', correctAnswer: { optionId: 'b' } }] });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('二');
    expect(screen.getByText('Chính xác')).toBeTruthy();
    expect(screen.getByText('Câu của bạn hoàn toàn đúng.')).toBeTruthy();
    expect(screen.queryByText(/Đáp án đúng/)).toBeNull();
    expect(screen.queryByText('Giải thích đúng.')).toBeNull();
    expect(screen.getByTestId('feedback-live').props.accessibilityLiveRegion).toBeUndefined();
    expect(announce).toHaveBeenCalledWith('Chính xác. Câu của bạn hoàn toàn đúng.');
  });

  it('turns "Xác nhận" into a spinner while the answer is checked (M-P6)', async () => {
    const api = backend({ exercises: [fill], results: ['hold'] });
    await show(api.request);
    await act(async () => fireEvent.changeText(await screen.findByLabelText('Câu trả lời của bạn'), '是'));
    expect(screen.queryByTestId('button-busy')).toBeNull();
    await press('Xác nhận');
    expect(screen.getByTestId('button-busy')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đang kiểm tra…' }).props.accessibilityState).toMatchObject({ disabled: true, busy: true });
  });

  it('on Android also speaks the verdict: TalkBack read nothing from the live region (M-P6)', async () => {
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      const api = backend({ results: [{ isCorrect: true, explanation: null, correctAnswer: { optionId: 'b' } }] });
      await show(api.request);
      await screen.findByText('Câu hỏi 1');
      await press('二');
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith('Chính xác. Câu của bạn hoàn toàn đúng.');
    } finally {
      Platform.OS = os;
    }
  });

  it('after a miss shows the explanation and the correct option, and announces both (G3)', async () => {
    const api = backend({ results: [{ isCorrect: false, explanation: '二 là hai.', correctAnswer: { optionId: 'b' } }] });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    expect(screen.queryByText(/二 là hai|Đáp án đúng/)).toBeNull();
    await press('一');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    expect(screen.getByText('二 là hai.')).toBeTruthy();
    expect(screen.getByText('Đáp án đúng: 二')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '一, sai' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: '二, đáp án đúng' })).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Chưa đúng. 二 là hai. Đáp án đúng: 二');
  });

  it('locks the choices while sending; a failed send keeps the key and body for the retry', async () => {
    const api = backend({ results: ['hold'] });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('二');
    expect(screen.getByText('Đang chấm…')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: '一' })));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: '二' })));
    expect(api.attempts()).toHaveLength(1);

    const retry = backend({ results: [503, { isCorrect: true, explanation: null }] });
    api.request.mockImplementation(retry.request);
    await act(async () => api.release({ isCorrect: 'broken' }));
    expect(screen.getByText('Không gửi được câu trả lời. Vui lòng thử lại.')).toBeTruthy();
    await press('Thử lại');
    await press('Thử lại');
    const [first, second] = retry.attempts();
    const original = api.attempts()[0];
    expect(second?.key).toBe(first?.key);
    expect(first?.key).toBe(original?.key);
    expect(second?.body).toEqual(original?.body);
    expect(screen.getByText('Chính xác')).toBeTruthy();
  });

  it('gives a different choice after a failure its own key', async () => {
    const api = backend({ results: [503, { isCorrect: true, explanation: null }] });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('一');
    await press('二');
    const [first, second] = api.attempts();
    expect(second?.key).not.toBe(first?.key);
  });
});

describe('before an answer is sent', () => {
  it('nothing on screen gives an answer away, even when the activity carries one', async () => {
    const secret = 'ĐÁP-ÁN-BÍ-MẬT';
    const leaky = ex(1, 'mcq', { options: choices.map((o) => ({ ...o, isCorrect: o.id === 'b', note: secret })), correctOptionId: 'b' }, {
      answer: { optionId: 'b', text: secret },
      explanation: secret,
    });
    const past = ex(2, 'fill_blank', {}, { latestAttempt: { attemptId: 4, isCorrect: false, explanation: secret, correctAnswer: { acceptedTexts: [secret] } } });
    await show(backend({ exercises: [leaky, past] }).request);
    await screen.findByText('Câu hỏi 1');
    const tree = JSON.stringify(screen.toJSON());
    expect(tree).toContain('Câu hỏi 1');
    expect(tree).not.toContain(secret);
    expect(tree).not.toMatch(/đáp án đúng|Đáp án đúng|isCorrect|correctOptionId|correctAnswer/);
    // The second question already has an attempt that carries its answer: showing it gives nothing away.
    await press('一');
    await press('Tiếp tục');
    const second = JSON.stringify(screen.toJSON());
    expect(second).toContain('Câu hỏi 2');
    expect(second).not.toContain(secret);
  });
});

describe('fill_blank', () => {
  it('sends the trimmed text on "Xác nhận" and shows the accepted text after a miss', async () => {
    const api = backend({ exercises: [fill], results: [{ isCorrect: false, explanation: null, correctAnswer: { acceptedTexts: ['是', '系'], caseSensitive: false } }] });
    await show(api.request);
    expect(await screen.findByLabelText('Câu trả lời của bạn')).toBeTruthy();
    expect(disabled('Xác nhận')).toBe(true);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Câu trả lời của bạn'), '  不 '));
    expect(api.attempts()).toHaveLength(0);
    await press('Xác nhận');
    expect(api.attempts()[0]?.body).toMatchObject({ answer: { text: '不' } });
    expect(screen.getByText('Đáp án đúng: 是')).toBeTruthy();
    expect(screen.getByLabelText('Câu trả lời của bạn').props.editable).toBe(false);
  });
});

describe('dictation (M3.7, Q455, Q456)', () => {
  const hanzi = ex(8, 'dictation', { inputMode: 'hanzi' }, { media: clipMedia, prompt: 'Nghe và chép lại câu bạn nghe được.' });
  const pinyin = ex(8, 'dictation', { inputMode: 'pinyin' }, { media: clipMedia });
  const field = () => screen.getByLabelText('Câu bạn nghe được');

  it('plays only on request, sends the typed sentence on "Xác nhận" and shows the sentence with its pinyin after a miss', async () => {
    const api = backend({ exercises: [hanzi], results: [{ isCorrect: false, explanation: null, correctAnswer: { acceptedTexts: ['你好。'], caseSensitive: false, pinyin: 'nǐ hǎo' } }] });
    await show(api.request);
    expect(await screen.findByText('Nghe và chép lại câu bạn nghe được.')).toBeTruthy();
    expect(field().props.placeholder).toBe('Nhập câu chữ Hán…');
    expect(api.request.mock.calls.some(([path]) => String(path).startsWith('/media/'))).toBe(false);
    await press('Phát câu cần chép');
    expect(mockPlayer.replace).toHaveBeenCalled();
    expect(screen.queryByText(/tối đa/)).toBeNull();
    expect(disabled('Xác nhận')).toBe(true);
    await act(async () => fireEvent.changeText(field(), ' 你号 '));
    await press('Xác nhận');
    expect(api.attempts()[0]?.body).toMatchObject({ answer: { text: '你号' } });
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    expect(screen.getByText('Đáp án đúng: 你好。 (nǐ hǎo)')).toBeTruthy();
    expect(screen.queryByText(/sai thanh/)).toBeNull();
    expect(field().props.editable).toBe(false);
  });

  it('in pinyin mode says "Đúng âm, sai thanh" with the miss, and announces it', async () => {
    const api = backend({ exercises: [pinyin], results: [{ isCorrect: false, toneMismatch: true, explanation: 'Thanh 3.', correctAnswer: { acceptedTexts: ['你好'], caseSensitive: false, pinyin: 'nǐ hǎo' } }] });
    await show(api.request);
    await screen.findByText('Câu hỏi 8');
    expect(field().props.placeholder).toMatch(/^Nhập pinyin/);
    await act(async () => fireEvent.changeText(field(), 'ni1 hao1'));
    await act(async () => fireEvent(field(), 'submitEditing', { nativeEvent: { text: 'ni1 hao1' } }));
    expect(api.attempts()[0]?.body).toMatchObject({ answer: { text: 'ni1 hao1' } });
    expect(screen.getByText('Đúng âm, sai thanh.\nThanh 3.')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Chưa đúng. Đúng âm, sai thanh. Thanh 3. Đáp án đúng: 你好 (nǐ hǎo)');
  });

  it('in pinyin mode will not send Hán characters and says why; the keyboard is ASCII (G7)', async () => {
    const api = backend({ exercises: [pinyin], results: [] });
    await show(api.request);
    await screen.findByText('Câu hỏi 8');
    expect(field().props).toMatchObject({ autoCorrect: false, autoCapitalize: 'none' });
    expect(['ascii-capable', 'visible-password']).toContain(field().props.keyboardType);
    expect(screen.queryByText('Bài này chép pinyin. Hãy tắt bộ gõ chữ Hán.')).toBeNull();
    await act(async () => fireEvent.changeText(field(), '你好'));
    expect(screen.getByText('Bài này chép pinyin. Hãy tắt bộ gõ chữ Hán.')).toBeTruthy();
    expect(field().props.accessibilityHint).toBe('Bài này chép pinyin. Hãy tắt bộ gõ chữ Hán.');
    // VoiceOver: a live region alone is not read on iOS (use-announce.ts).
    expect(announce).toHaveBeenCalledWith('Bài này chép pinyin. Hãy tắt bộ gõ chữ Hán.');
    expect(disabled('Xác nhận')).toBe(true);
    await act(async () => fireEvent(field(), 'submitEditing', { nativeEvent: { text: '你好' } }));
    expect(api.attempts()).toHaveLength(0);
  });

  it('a right sentence reads "Chính xác"', async () => {
    const api = backend({ exercises: [hanzi], results: [{ isCorrect: true, explanation: null }] });
    await show(api.request);
    await screen.findByLabelText('Câu bạn nghe được');
    await act(async () => fireEvent.changeText(field(), '你好'));
    await press('Xác nhận');
    expect(screen.getByText('Chính xác')).toBeTruthy();
    expect(screen.getByText('Câu của bạn hoàn toàn đúng.')).toBeTruthy();
  });
});

describe('arrange_sentence', () => {
  it('is built by tapping words in and out, and sends every token in the placed order', async () => {
    const api = backend({ exercises: [arrange], results: [{ isCorrect: false, explanation: null, correctAnswer: { tokenIds: ['t2', 't1'] } }] });
    await show(api.request);
    expect(await screen.findByText('(Chạm vào từ để ghép câu)')).toBeTruthy();
    // The words are above the sentence being built, as on practice.html ("các từ ở trên").
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Thêm 好')).toBeLessThan(tree.indexOf('Chạm vào các từ ở trên để ghép câu'));
    await press('Thêm 好');
    expect(disabled('Xác nhận')).toBe(true);
    expect(disabled('好, đã dùng')).toBe(true);
    await press('Bỏ 好 khỏi câu');
    await press('Thêm 好');
    await press('Thêm 你');
    expect(api.attempts()).toHaveLength(0);
    await press('Xác nhận');
    expect(api.attempts()[0]?.body).toMatchObject({ answer: { tokenIds: ['t1', 't2'] } });
    expect(screen.getByText('Câu đúng: 你好')).toBeTruthy();
  });
});

describe('matching', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('pairs by tapping both sides, ignores taps on a wrong pair for a moment, and sends the whole log', async () => {
    const api = backend({ exercises: [matching], results: [{ isCorrect: false, explanation: 'Xem lại 家.' }] });
    await show(api.request);
    expect(await screen.findByText('Chọn một ô bên trái, rồi chọn nghĩa của nó bên phải. Bấm lại ô đang chọn để bỏ chọn.')).toBeTruthy();
    await press('jiā 家');
    expect(screen.getByLabelText('jiā 家').props.accessibilityState).toMatchObject({ selected: true });
    await press('jiā 家');
    expect(screen.getByLabelText('jiā 家').props.accessibilityState).toMatchObject({ selected: false });
    await press('jiā 家');
    await press('bố');
    expect(announce).toHaveBeenLastCalledWith('Chưa đúng: 家 jiā không phải bố. Chọn lại.');
    await press('爸爸');
    expect(screen.getByLabelText('爸爸').props.accessibilityState).toMatchObject({ selected: false });
    await act(async () => void jest.advanceTimersByTime(700));
    // Meaning first works too.
    await press('nhà');
    await press('jiā 家');
    expect(announce).toHaveBeenLastCalledWith('Đúng: 家 jiā là nhà. Còn 2 cặp.');
    expect(screen.getByLabelText('jiā 家, đã ghép')).toBeTruthy();
    // The locked cells cannot be used any more: the screen reader goes to the next open word (web).
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    await press('爸爸');
    await press('bố');
    expect(api.attempts()).toHaveLength(0);
    await press('妈妈');
    await press('mẹ');
    const right = (id: string) => ({ leftId: id, rightId: id });
    expect(api.attempts()[0]?.body).toMatchObject({ answer: { moves: [{ leftId: 'p1', rightId: 'p2' }, right('p1'), right('p2'), right('p3')] } });
    expect(screen.getByText('Hoàn thành · Sai 1 lần')).toBeTruthy();
    // Finished with wrong moves is not a failure: the web uses its neutral card (Pha E).
    expect(StyleSheet.flatten(screen.getByTestId('feedback-card').props.style).backgroundColor).toBe('#ffffff');
    expect(screen.getByText('Xem lại 家.')).toBeTruthy();
    expect(screen.queryByText(/Đáp án đúng|Câu đúng/)).toBeNull();
  });

  it('with no wrong move says every pair is right', async () => {
    const api = backend({ exercises: [matching] });
    await show(api.request);
    await screen.findByText('Câu hỏi 4');
    for (const [left, right] of [['jiā 家', 'nhà'], ['爸爸', 'bố'], ['妈妈', 'mẹ']] as const) {
      await press(left);
      await press(right);
    }
    expect(screen.getByText('Bạn đã ghép đúng cả 3 cặp.')).toBeTruthy();
  });
});

describe('listening_choice', () => {
  it('plays only on request through a media grant, with the speed choice of the run (Q56, Q170, Q171)', async () => {
    const api = backend({ exercises: [listening, ex(6, 'listening_choice', listening.content, { media: clipMedia })] });
    await show(api.request);
    expect(await screen.findByText('Câu hỏi 5')).toBeTruthy();
    expect(api.request.mock.calls.some(([path]) => String(path).startsWith('/media/'))).toBe(false);
    expect(screen.getByLabelText('Tốc độ phát 1×').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText('0:03')).toBeTruthy();
    await press('Tốc độ phát 0,75×');
    expect(mockPlayer.setPlaybackRate).toHaveBeenLastCalledWith(0.75);
    expect(screen.getByText('Tốc độ 0,75×')).toBeTruthy();
    await press('Nghe lại');
    expect(mockPlayer.replace).toHaveBeenCalledWith({ uri: 'https://api.test/api/v1/media/9/content?expires=1&signature=s' });
    await press('二');
    mockPlayer.pause.mockClear();
    expect(focus).not.toHaveBeenCalled();
    await press('Tiếp tục');
    expect(screen.getByText('Tốc độ 0,75×')).toBeTruthy();
    // The sound of the question left behind stops, and the screen reader goes to the new prompt.
    expect(mockPlayer.pause).toHaveBeenCalled();
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
  });
});

describe('a lesson without questions (web "Hoàn thành bài học")', () => {
  it('is completed only by its button, once every unit is done', async () => {
    const api = backend({ exercises: [], topics: [topic(11, 'done')] });
    await show(api.request);
    expect(await screen.findByText('Bài học này chưa có bài tập.')).toBeTruthy();
    expect(api.writes).toEqual([]);
    await press('Hoàn thành bài học');
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    expect(api.writes.map((w) => w.path)).toEqual(['/learning/lessons/7/complete']);
  });

  it('starts a not started lesson that has no topic, before completing it', async () => {
    const api = backend({ exercises: [], topics: [], lesson: 'not_started' });
    await show(api.request);
    expect(await screen.findByText('Bài học này chưa có bài tập.')).toBeTruthy();
    expect(api.writes).toEqual([]);
    await press('Hoàn thành bài học');
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    expect(api.writes.map((w) => w.path)).toEqual(['/learning/lessons/7/start', '/learning/lessons/7/complete']);
  });

  it('offers no button while a unit is open, or once the lesson is done', async () => {
    await show(backend({ exercises: [], topics: [topic(11, 'not_started')] }).request);
    expect(await screen.findByText('Mở khi xong các đơn vị trên')).toBeTruthy();
    expect(screen.queryByLabelText('Hoàn thành bài học')).toBeNull();
    await screen.unmount();
    await show(backend({ exercises: [], topics: [topic(11, 'done')], lesson: 'done' }).request);
    expect(await screen.findByText('Bài học này chưa có bài tập.')).toBeTruthy();
    expect(screen.queryByLabelText('Hoàn thành bài học')).toBeNull();
  });
});

describe('saving the lesson', () => {
  const answered = [ex(1, 'mcq', { options: choices }, { latestAttempt: { attemptId: 3 } })];

  it('counts a refused complete as saved only when progress reads done', async () => {
    const lost = backend({ exercises: answered, completeStatus: [409] });
    await show(lost.request);
    expect(await screen.findByText('Chưa lưu được kết quả bài học. Vui lòng thử lại.')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Chưa lưu được kết quả bài học. Vui lòng thử lại.');
    await screen.unmount();
    await show(backend({ exercises: answered, completeStatus: [409], progressAfter: 'done' }).request);
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    // Focus moves to it (review announce): announcing it too read it twice.
    expect(announce).not.toHaveBeenCalledWith('Đã hoàn thành bài học');
  });

  it('still closes a topic added to a done lesson, without completing the lesson again', async () => {
    const fresh = topic(20, 'not_started', [ex(2, 'mcq', { options: choices }, { topicId: 20, latestAttempt: { attemptId: 8 } })], 'quiz', 5);
    const api = backend({ lesson: 'done', topics: [fresh], exercises: answered });
    await show(api.request);
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    expect(api.writes.map((w) => w.path)).toEqual(['/learning/topics/20/start', '/learning/topics/20/complete']);
  });

  it('leaves for the lesson when starting it says it is locked (Q18)', async () => {
    const api = backend({ lesson: 'not_started', startStatus: 409 });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('二');
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '7' } });
    expect(api.attempts()).toHaveLength(0);
  });
});

describe('listening times (Q55, web formatClock)', () => {
  it.each([
    [0, '0:00'],
    [59.6, '0:59'],
    [60, '1:00'],
    [119.7, '1:59'],
  ])('writes %s s as %s', (seconds, text) => expect(formatClock(seconds)).toBe(text));

  it('shows the total rounded up, from the file once it plays', async () => {
    const long = ex(5, 'listening_choice', listening.content, { media: { ...clipMedia, duration: null } });
    await show(backend({ exercises: [long] }).request);
    await screen.findByText('Câu hỏi 5');
    expect(screen.queryByText(/^\d:\d\d$/)).toBeNull();
    await press('Nghe lại');
    await act(async () => mockStatus.set({ isLoaded: true, playing: true, didJustFinish: false, error: null, currentTime: 1.4, duration: 61.2 }));
    expect(screen.getByText('0:01')).toBeTruthy();
    expect(screen.getByText('1:02')).toBeTruthy();
  });
});

describe('the run (Q48, Q49, Q58)', () => {
  it('counts a question it cannot show, sends nothing for it, and then cannot finish the lesson', async () => {
    const api = backend({ exercises: [ex(1, 'essay', {}), ex(2, 'mcq', { options: choices })] });
    await show(api.request);
    expect(await screen.findByText('Dạng bài này sắp ra mắt.')).toBeTruthy();
    await press('Tiếp tục');
    await press('二');
    await press('Tiếp tục');
    expect(screen.getByText('Bạn đã làm xong phần luyện tập')).toBeTruthy();
    expect(api.writes.map((w) => w.path)).toEqual(['/learning/exercises/2/attempts']);
    await press('Về bài học');
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '7' } });
  });

  it('starts at the first unanswered question and leaves without asking', async () => {
    await show(backend({ exercises: [ex(1, 'mcq', { options: choices }, { latestAttempt: { attemptId: 3 } }), ex(2, 'mcq', { options: choices })] }).request);
    expect(await screen.findByLabelText('Câu 2 trên 2')).toBeTruthy();
    await press('Thoát bài luyện tập');
    expect(mockRouter.dismissTo).toHaveBeenCalledWith({ pathname: '/lesson/[id]', params: { id: '7' } });
  });

  it('after the last question closes the remaining topics, completes the lesson, and retries a failure', async () => {
    const topics = [topic(11, 'done'), topic(15, 'not_started', [], 'ai_speaking', 2)];
    const api = backend({ topics, completeStatus: [500] });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('二');
    await press('Tiếp tục');
    expect(await screen.findByText('Chưa lưu được kết quả bài học. Vui lòng thử lại.')).toBeTruthy();
    expect(api.writes.map((w) => w.path).slice(1)).toEqual(['/learning/topics/15/start', '/learning/topics/15/complete', '/learning/lessons/7/complete']);
    await press('Thử lại');
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    await press('Về bài học');
    expect(mockRouter.dismissTo).toHaveBeenCalled();
  });

  it('closes a topic in the background once its last question is answered', async () => {
    const quiz = topic(20, 'not_started', [ex(1, 'mcq', { options: choices }, { topicId: 20 })], 'quiz', 5);
    const api = backend({ topics: [quiz], exercises: [ex(2, 'mcq', { options: choices })] });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('二');
    await press('Tiếp tục');
    await waitFor(() => expect(api.writes.map((w) => w.path)).toContain('/learning/topics/20/complete'));
    expect(api.writes.map((w) => w.path)).not.toContain('/learning/lessons/7/complete');
    expect(screen.getByText('Câu hỏi 2')).toBeTruthy();
  });

  it('completes the lesson on opening once every question has an attempt; a done lesson writes nothing', async () => {
    const answered = [ex(1, 'mcq', { options: choices }, { latestAttempt: { attemptId: 3 } })];
    const open = backend({ exercises: answered });
    await show(open.request);
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    expect(open.writes.map((w) => w.path)).toEqual(['/learning/lessons/7/complete']);
    await screen.unmount();

    const done = backend({ exercises: answered, lesson: 'done' });
    await show(done.request);
    expect(await screen.findByText('Đã hoàn thành bài học')).toBeTruthy();
    expect(done.writes).toEqual([]);
  });

  it('stays shut while a unit before it is not done, or the lesson is locked', async () => {
    const api = backend({ topics: [topic(11, 'not_started')] });
    await show(api.request);
    expect(await screen.findByText('Mở khi xong các đơn vị trên')).toBeTruthy();
    expect(screen.queryByText('Câu hỏi 1')).toBeNull();
    expect(api.writes).toEqual([]);
    await screen.unmount();
    await show(backend({ state: 'locked', lesson: 'not_started' }).request);
    expect(await screen.findByText('Hoàn thành bài trước để mở khoá.')).toBeTruthy();
    await screen.unmount();
    // Every question answered but a unit still open: opening Kiểm tra must not close that unit.
    const early = backend({ topics: [topic(11, 'not_started')], exercises: [ex(1, 'mcq', { options: choices }, { latestAttempt: { attemptId: 3 } })] });
    await show(early.request);
    expect(await screen.findByText('Mở khi xong các đơn vị trên')).toBeTruthy();
    expect(early.writes).toEqual([]);
  });
});

describe('fill_blank: Return before the typing has rendered', () => {
  it('sends what the field holds', async () => {
    const api = backend({ exercises: [fill], results: [{ isCorrect: true, explanation: null, correctAnswer: null }] });
    await show(api.request);
    const field = await screen.findByLabelText('Câu trả lời của bạn');
    await act(async () => field.props.onChangeText('ab'));
    await act(async () => {
      field.props.onChangeText('abc');
      field.props.onSubmitEditing({ nativeEvent: { text: 'abc' } });
    });
    expect(api.attempts().map((attempt) => attempt.body)).toEqual([expect.objectContaining({ answer: { text: 'abc' } })]);
  });
});

describe('"Hỏi AI" under a wrong answer (Q388, M7.4d3 Pha C)', () => {
  const AI = { available: true, tutorEnabled: true, used: 0, limit: 10, remaining: 10, resetsAt: meta.timestamp };
  const miss = { attemptId: 41, isCorrect: false, explanation: '二 là hai.', correctAnswer: { optionId: 'b' } };
  const askAi = () => screen.queryByRole('button', { name: 'Hỏi AI về Câu 1' });

  it('opens a new conversation about that attempt: its id and the number of the question, nothing of the question itself', async () => {
    const api = backend({ results: [miss], ai: AI });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    expect(askAi()).toBeNull();
    await press('一');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    await waitFor(() => expect(askAi()).toBeTruthy());
    await press('Hỏi AI về Câu 1');
    expect(mockRouter.navigate).toHaveBeenCalledWith({ pathname: '/assistant/[id]', params: { id: 'new', exerciseAttemptId: '41', n: '1' } });
    // The run is where it was: the same question, answered, with the way on.
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    expect(screen.getByLabelText('Tiếp tục')).toBeTruthy();
  });

  it('is not offered under a right answer', async () => {
    const api = backend({ results: [{ attemptId: 41, isCorrect: true, explanation: null }], ai: AI });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('一');
    expect(screen.getByText('Chính xác')).toBeTruthy();
    await act(async () => undefined);
    expect(askAi()).toBeNull();
  });

  it.each([
    ['`available: false`', { available: false }],
    ['a status that cannot be read', 500],
    ['an account without the chat (404)', 404],
    ['a status that never answers', 'hold' as const],
  ])('with %s there is no button, and the question is answered and passed as before', async (_name, ai) => {
    const api = backend({ exercises: [mcq, fill], results: [miss], ai });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('一');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    await act(async () => undefined);
    expect(askAi()).toBeNull();
    expect(screen.queryByText(/thử lại|Thử lại/)).toBeNull();
    await press('Tiếp tục');
    // The next question (fill_blank) is on screen.
    expect(screen.getByLabelText('Xác nhận')).toBeTruthy();
    expect(screen.queryByText('Chưa đúng')).toBeNull();
  });

  it('is not offered when the attempt came back without an id the chat could name', async () => {
    const api = backend({ results: [{ ...miss, attemptId: 'x' }], ai: AI });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('一');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    await act(async () => undefined);
    expect(askAi()).toBeNull();
  });

  it('is not offered for matching finished with wrong moves: the card is not a miss, and the assistant is not told the moves (PO 09/12/2026)', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    try {
      const api = backend({ exercises: [matching], results: [{ attemptId: 41, isCorrect: false, explanation: null }], ai: AI });
      await show(api.request);
      await screen.findByText('Câu hỏi 4');
      await press('jiā 家');
      await press('bố');
      await act(async () => void jest.advanceTimersByTime(700));
      for (const [left, right] of [['jiā 家', 'nhà'], ['爸爸', 'bố'], ['妈妈', 'mẹ']]) {
        await press(left);
        await press(right);
      }
      expect(await screen.findByText('Hoàn thành · Sai 1 lần')).toBeTruthy();
      await act(async () => undefined);
      expect(screen.queryByRole('button', { name: /^Hỏi AI/ })).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ['access taken away meanwhile', { available: false }],
    ['a status that can no longer be read', 500],
  ])('reads the status again when the run comes back on top: %s takes the button away (§1.3)', async (_name, aiLater) => {
    const api = backend({ exercises: [mcq, { ...mcq, id: 6, prompt: 'Câu hỏi 6' }], results: [miss], ai: AI, aiLater });
    await show(api.request);
    await screen.findByText('Câu hỏi 1');
    await press('一');
    await waitFor(() => expect(askAi()).toBeTruthy());
    // The chat was on top and is left again.
    await act(async () => void mockFocusEffects.forEach((effect) => effect()));
    await waitFor(() => expect(askAi()).toBeNull());
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    await press('Tiếp tục');
    await screen.findByText('Câu hỏi 6');
    await press('一');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    await act(async () => undefined);
    expect(screen.queryByRole('button', { name: /^Hỏi AI/ })).toBeNull();
  });
});
