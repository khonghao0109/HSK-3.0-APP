/** The Từ vựng unit as the web runs it (vocabulary-unit-flow, M7.7b Pha 2c). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import UnitScreen from '../app/unit/[topicId]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

const mockRouter = { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() {
      return mockRouter;
    },
    useLocalSearchParams: () => ({ lessonId: '7', topicId: '11' }),
    useFocusEffect: (effect: () => unknown) => useEffect(() => void effect(), [effect]),
  };
});
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ replace: jest.fn(), play: jest.fn(), pause: jest.fn(), setPlaybackRate: jest.fn() }),
  useAudioPlayerStatus: () => ({ isLoaded: false, playing: false, didJustFinish: false, error: null, currentTime: 0, duration: 0 }),
  setAudioModeAsync: jest.fn(async () => undefined),
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => ({}),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const word = (id: number, hanzi: string, pinyin: string, vi: string | null, audio: { mediaId: number } | null = null) => ({
  id, topicId: 11, hanzi, pinyin, pinyinTone: null, meanings: [{ vi }], image: null, audio,
});
const WORDS = [word(101, '周末', 'zhōu mò', 'cuối tuần', { mediaId: 5 }), word(102, '打算', 'dǎ suàn', 'dự định'), word(103, '超市', 'chāo shì', 'siêu thị')];
const DETAILS: Record<number, object> = {
  101: { examples: [{ hanzi: '周末我去超市。', pinyin: 'Zhōumò wǒ qù chāoshì.', vi: 'Cuối tuần tôi đi siêu thị.' }], example: null, meanings: [{ vi: 'cuối tuần', partOfSpeech: 'danh từ' }] },
  102: { examples: [], example: null, meanings: [{ vi: 'dự định', partOfSpeech: 'động từ' }] },
  103: { examples: [], example: null, meanings: [{ vi: 'siêu thị', partOfSpeech: 'danh từ' }] },
};
const detail = (id: number) => ({
  id, hanzi: WORDS.find((w) => w.id === id)?.hanzi ?? '', traditional: null, pinyin: 'x', pinyinTone: null, audio: null, levels: [], sources: [], related: [], ...DETAILS[id],
});

type Options = { words?: typeof WORDS; saved?: boolean; saveFails?: number; missingDetail?: number; strokesFor?: string };
type Write = { path: string; key: string | undefined };

function backend(options: Options = {}) {
  const writes: Write[] = [];
  let failures = options.saveFails ?? 0;
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    const save = /^\/dictionary\/words\/(\d+)\/save$/.exec(path);
    if (init?.method === 'POST') {
      writes.push({ path, key: new Headers(init.headers).get('Idempotency-Key') ?? undefined });
      if (save) {
        const id = Number(save[1]);
        if (id === 102 && failures > 0) {
          failures -= 1;
          return new Response('{}', { status: 503 });
        }
        return ok({ wordId: id, saved: true, eventId: 'e', occurredAt: meta.timestamp }, 201);
      }
      return ok({}, 201);
    }
    if (save) return ok({ wordId: Number(save[1]), saved: options.saved ?? false });
    const one = /^\/dictionary\/words\/(\d+)$/.exec(path);
    if (one) return Number(one[1]) === options.missingDetail ? new Response('{}', { status: 404 }) : ok(detail(Number(one[1])));
    if (path.startsWith('/dictionary/characters/strokes')) {
      const hanzi = decodeURIComponent(path.split('hanzi=')[1] ?? '');
      const characters = hanzi === options.strokesFor ? [...hanzi].map((c) => ({ hanzi: c, strokeCount: 1, strokes: ['M 100 100 L 900 100 Z'], medians: [[[100, 100], [900, 100]]], sourceCode: 'S' })) : [];
      return ok({ characters, sources: [{ code: 'S', name: 'Nét', version: null, license: null, attribution: 'Nguồn nét', referenceUrl: null }] });
    }
    if (path === '/learning/lessons/7/activity') {
      return ok({
        state: 'current',
        lesson: { id: 7, title: 'Kế hoạch', description: null },
        level: { code: 'HSK3' },
        position: 1,
        progress: { status: 'not_started', completionPercent: 0 },
        topics: [{ id: 11, title: 'Cuối tuần', subtitle: null, type: 'vocabulary', orderIndex: 1, content: [], progress: { status: 'not_started', completionPercent: 0 }, exercises: [] }],
        standaloneExercises: [],
      });
    }
    if (path === '/learning/lessons/7') return ok({ words: options.words ?? WORDS });
    if (path === '/media/5/access') return ok({ url: '/api/v1/media/5/content?expires=1&signature=s', expiresAt: meta.timestamp });
    throw new Error(`unexpected ${path}`);
  });
  return {
    request,
    writes,
    saves: () => writes.filter((w) => w.path.endsWith('/save')),
  };
}

async function show(request: AuthSession['request']) {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SessionProvider session={{ request } as never}>
        <UnitScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const next = () => press('Tiếp');

/** Walks from the first card to the first quiz (card, example, quiz of 周末). */
async function toFirstQuiz() {
  await screen.findByLabelText('Bước 1 trên 9');
  await next();
  await next();
}

/** Answers the three quizzes (right, wrong, right) and leaves the screen on the first drill. */
async function throughWords() {
  await toFirstQuiz();
  await press('cuối tuần');
  await press('Tiếp tục');
  await next();
  await press('siêu thị');
  await press('Tiếp tục');
  await next();
  await press('siêu thị');
  await press('Tiếp tục');
}

async function matchAll() {
  for (const [left, right] of [['zhōumò 周末', 'cuối tuần'], ['dǎsuàn 打算', 'dự định'], ['chāoshì 超市', 'siêu thị']]) {
    await press(left);
    await press(right);
  }
}

async function throughDrills() {
  await matchAll();
  await press('Tiếp tục');
  for (const chip of ['周末', '我', '去', '超市']) await press(`Thêm ${chip}`);
  await press('Xác nhận');
  await press('Tiếp tục');
}

beforeEach(() => Object.values(mockRouter).forEach((fn) => 'mockClear' in fn && (fn as jest.Mock).mockClear()));

describe('the word steps', () => {
  it('shows the card with the joined pinyin, part of speech, meaning and its audio', async () => {
    await show(backend().request);
    expect(await screen.findByLabelText('Bước 1 trên 9')).toBeTruthy();
    expect(screen.getByRole('header', { name: '周末' })).toBeTruthy();
    expect(screen.getByText('zhōumò')).toBeTruthy();
    expect(screen.getByText('danh từ')).toBeTruthy();
    expect(screen.getByText('cuối tuần')).toBeTruthy();
    expect(screen.getByLabelText('Nghe phát âm 周末')).toBeTruthy();
    expect(screen.queryByLabelText('Viết')).toBeNull();
  });

  it('shows the example sentence with its pinyin and meaning', async () => {
    await show(backend().request);
    await screen.findByLabelText('Bước 1 trên 9');
    await next();
    expect(screen.getByText('Câu ví dụ')).toBeTruthy();
    expect(screen.getByLabelText(/^Câu ví dụ với 周末/)).toBeTruthy();
    expect(screen.getByText('Zhōumò wǒ qù chāoshì.')).toBeTruthy();
    expect(screen.getByText('Cuối tuần tôi đi siêu thị.')).toBeTruthy();
  });

  it('gives nothing away before the learner picks a meaning', async () => {
    await show(backend().request);
    await toFirstQuiz();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual(['dự định', 'siêu thị', 'cuối tuần']);
    expect(new Set(radios.map((r) => JSON.stringify(StyleSheet.flatten(r.props.style)))).size).toBe(1);
    for (const radio of radios) expect(radio.props.accessibilityState).toEqual({ checked: false, disabled: false });
    expect(screen.queryByText(/nghĩa là|Đáp án đúng|Chính xác|Chưa đúng/)).toBeNull();
    expect(screen.queryByLabelText('Tiếp tục')).toBeNull();
  });

  it('grades a right pick at once', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await show(backend().request);
    await toFirstQuiz();
    await press('cuối tuần');
    expect(screen.getByLabelText('cuối tuần, đúng')).toBeTruthy();
    expect(screen.getByText('Chính xác')).toBeTruthy();
    expect(screen.getByText('周末 zhōumò nghĩa là cuối tuần.')).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('Chính xác. 周末 zhōumò nghĩa là cuối tuần.');
  });

  it('after a wrong pick shows the right meaning and takes no second pick', async () => {
    await show(backend().request);
    await toFirstQuiz();
    await press('dự định');
    expect(screen.getByLabelText('dự định, sai')).toBeTruthy();
    expect(screen.getByLabelText('cuối tuần, đáp án đúng')).toBeTruthy();
    expect(screen.getByText('Đáp án đúng: 周末 zhōumò là cuối tuần.')).toBeTruthy();
    await press('siêu thị');
    expect(screen.queryByLabelText('siêu thị, đúng')).toBeNull();
  });

  it('skips the example of a word whose dictionary entry cannot be read', async () => {
    await show(backend({ missingDetail: 101 }).request);
    await screen.findByText('周末');
    await next();
    expect(screen.getByText(/^Chọn nghĩa đúng của/)).toBeTruthy();
    expect(screen.queryByText('Câu ví dụ')).toBeNull();
  });

  it('offers Viết only when every character of the word has strokes', async () => {
    await show(backend({ strokesFor: '周末' }).request);
    expect(await screen.findByLabelText('Viết')).toBeTruthy();
    await press('Viết');
    expect(screen.getByLabelText('Đóng bảng viết')).toBeTruthy();
    await press('Đóng bảng viết');
    expect(screen.queryByLabelText('Đóng bảng viết')).toBeNull();
  });
});

describe('the review drills and the result', () => {
  it('runs matching then arranging, graded on the phone without writing anything', async () => {
    const api = backend();
    await show(api.request);
    await throughWords();
    expect(screen.getByText('Ôn tập 1/2 · Ghép từ với nghĩa')).toBeTruthy();
    await matchAll();
    expect(screen.getByText('Bạn đã ghép đúng cả 3 cặp.')).toBeTruthy();
    await press('Tiếp tục');
    expect(screen.getByText('Ôn tập 2/2 · Sắp xếp')).toBeTruthy();
    expect(screen.getByText('Cuối tuần tôi đi siêu thị.')).toBeTruthy();
    expect(screen.getByText('Còn 4 mảnh. Xếp đủ rồi bấm Xác nhận.')).toBeTruthy();
    expect(screen.getByLabelText('Xác nhận').props.accessibilityState.disabled).toBe(true);
    for (const chip of ['超市', '我', '去', '周末']) await press(`Thêm ${chip}`);
    await press('Xác nhận');
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    expect(screen.getByText('Câu đúng: 周末我去超市。')).toBeTruthy();
    expect(api.writes).toEqual([]);
  });

  it('saves the unit once and shows the score, the count and each word with its mark', async () => {
    const api = backend();
    await show(api.request);
    await throughWords();
    await throughDrills();
    expect(await screen.findByText('Bạn đã hoàn thành đơn vị học')).toBeTruthy();
    expect(screen.getByLabelText('Trả lời đúng 67%')).toBeTruthy();
    expect(screen.getByLabelText('Từ đã học 3')).toBeTruthy();
    expect(screen.getByLabelText('周末, zhōumò, cuối tuần, Đúng')).toBeTruthy();
    expect(screen.getByLabelText('打算, dǎsuàn, dự định, Sai 1 lần')).toBeTruthy();
    expect(api.writes.map((w) => w.path)).toEqual(['/learning/lessons/7/start', '/learning/topics/11/start', '/learning/topics/11/complete']);
  });

  it('hides the score without any quiz', async () => {
    // No meaning: no quiz; no dictionary entry: no example, so no drill either.
    await show(backend({ words: [word(101, '周末', 'zhōu mò', null)], missingDetail: 101 }).request);
    await screen.findByText('周末');
    await next();
    expect(await screen.findByLabelText('Từ đã học 1')).toBeTruthy();
    expect(screen.queryByText('Trả lời đúng')).toBeNull();
  });
});

describe('"Lưu để ôn"', () => {
  async function toResult(api: ReturnType<typeof backend>) {
    await show(api.request);
    await throughWords();
    await throughDrills();
    await screen.findByLabelText('Lưu để ôn');
  }

  it('saves each word once, however fast it is pressed', async () => {
    const api = backend();
    await toResult(api);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Lưu để ôn'));
      fireEvent.press(screen.getByLabelText('Lưu để ôn'));
    });
    expect(await screen.findByLabelText('Đã lưu để ôn')).toBeTruthy();
    await press('Đã lưu để ôn');
    expect(api.saves().map((w) => w.path)).toEqual([101, 102, 103].map((id) => `/dictionary/words/${id}/save`));
    expect(new Set(api.saves().map((w) => w.key)).size).toBe(3);
  });

  it('after a failure resends only what is missing, with the same key', async () => {
    const api = backend({ saveFails: 1 });
    await toResult(api);
    await press('Lưu để ôn');
    expect(await screen.findByText('Chưa lưu được. Bạn thử lại nhé.')).toBeTruthy();
    await press('Lưu để ôn');
    expect(await screen.findByLabelText('Đã lưu để ôn')).toBeTruthy();
    const sent = api.saves();
    expect(sent.map((w) => w.path)).toEqual([101, 102, 102, 103].map((id) => `/dictionary/words/${id}/save`));
    expect(sent[2]?.key).toBe(sent[1]?.key);
    expect(screen.queryByText('Chưa lưu được. Bạn thử lại nhé.')).toBeNull();
  });

  it('shows words that are all saved already as saved, writing nothing', async () => {
    const api = backend({ saved: true });
    await show(api.request);
    await throughWords();
    await throughDrills();
    expect(await screen.findByLabelText('Đã lưu để ôn')).toBeTruthy();
    await press('Đã lưu để ôn');
    expect(api.saves()).toEqual([]);
  });
});

describe('screen reader focus after a press (web)', () => {
  const spyFocus = () => jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
  const focused = (focus: ReturnType<typeof spyFocus>) => focus.mock.lastCall?.[0];

  it('goes to "Tiếp tục" once a meaning is picked and once a sentence is checked', async () => {
    const focus = spyFocus();
    await show(backend().request);
    await toFirstQuiz();
    await press('cuối tuần');
    expect(focused(focus)).toMatchObject({ props: { accessibilityLabel: 'Tiếp tục' } });
    await press('Tiếp tục');
    await next();
    await press('siêu thị');
    await press('Tiếp tục');
    await next();
    await press('siêu thị');
    await press('Tiếp tục');
    await matchAll();
    expect(focused(focus)).toMatchObject({ props: { accessibilityLabel: 'Tiếp tục' } });
    await press('Tiếp tục');
    for (const chip of ['周末', '我', '去', '超市']) await press(`Thêm ${chip}`);
    await press('Xác nhận');
    expect(focused(focus)).toMatchObject({ props: { accessibilityLabel: 'Tiếp tục' } });
    focus.mockRestore();
  });

  it('goes back to "Viết" when the writing board closes', async () => {
    const focus = spyFocus();
    await show(backend({ strokesFor: '周末' }).request);
    await screen.findByLabelText('Viết');
    await press('Viết');
    await press('Đóng bảng viết');
    expect(focused(focus)).toMatchObject({ props: { accessibilityLabel: 'Viết' } });
    focus.mockRestore();
  });

  // Android pads a nested Noto Serif SC span unless the root text sets its line height (K0: 2.86 em).
  it('gives the quiz question, which nests Han text, its own line height', async () => {
    await show(backend().request);
    await toFirstQuiz();
    const style = StyleSheet.flatten(screen.getByRole('header', { name: /Chọn nghĩa đúng của/ }).props.style);
    expect(style.lineHeight / style.fontSize).toBeGreaterThanOrEqual(1.5);
  });
});
