/** Nghe and Nói in a Từ vựng unit (M7.7b Pha 2d; web practice-bar, Q385/Q386). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, Linking, Platform, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import UnitScreen from '../app/unit/[topicId]';
import { SessionProvider } from '../auth/session-context';
import { media } from '../../test-support/fake-media';
import { withPhoneFormData } from '../../test-support/phone-form-data';

const mockLeaves: (() => void)[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => ({ lessonId: '7', topicId: '11' }),
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        const cleanup = effect();
        if (cleanup) mockLeaves.push(cleanup);
        return cleanup;
      }, [effect]),
  };
});
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
const word = (id: number, hanzi: string, pinyin: string, vi: string, audio: { mediaId: number } | null = null) => ({
  id, topicId: 11, hanzi, pinyin, pinyinTone: null, meanings: [{ vi }], image: null, audio,
});
const WORDS = [word(101, '周末', 'zhōu mò', 'cuối tuần', { mediaId: 5 }), word(102, '打算', 'dǎ suàn', 'dự định'), word(103, '超市', 'chāo shì', 'siêu thị')];
const FIRST = { hanzi: '周末我去超市。', pinyin: 'Zhōumò wǒ qù chāoshì.', vi: 'Cuối tuần tôi đi siêu thị.' };
const SECOND = { hanzi: '我打算去超市。', pinyin: 'Wǒ dǎsuàn qù chāoshì.', vi: 'Tôi định đi siêu thị.' };
const DETAILS: Record<number, object> = {
  101: { examples: [FIRST], example: null, meanings: [{ vi: 'cuối tuần', partOfSpeech: 'danh từ' }] },
  102: { examples: [SECOND], example: null, meanings: [{ vi: 'dự định', partOfSpeech: 'động từ' }] },
  103: { examples: [], example: null, meanings: [{ vi: 'siêu thị', partOfSpeech: 'danh từ' }] },
};

let withStrokes = false;
const sentForms: { get(name: string): unknown }[] = [];
withPhoneFormData();
const request = jest.fn(async (path: string, init?: { body?: unknown }) => {
  if (path === '/users/me/consents') return ok({ documents: [], optional: [{ type: 'pronunciation', granted: true }] });
  if (path === '/pronunciation/assessments') {
    if (init?.body instanceof FormData) sentForms.push(init.body);
    return ok({ wordId: 101, experimental: true, syllables: [] });
  }
  const save = /^\/dictionary\/words\/(\d+)\/save$/.exec(path);
  if (save) return ok({ wordId: Number(save[1]), saved: false });
  const one = /^\/dictionary\/words\/(\d+)$/.exec(path);
  if (one) {
    const id = Number(one[1]);
    return ok({ id, hanzi: WORDS.find((w) => w.id === id)?.hanzi ?? '', traditional: null, pinyin: 'x', pinyinTone: null, audio: null, levels: [], sources: [], related: [], ...DETAILS[id] });
  }
  if (path.startsWith('/dictionary/characters/strokes')) {
    const hanzi = decodeURIComponent(path.split('hanzi=')[1] ?? '');
    const characters = withStrokes && hanzi === '周末' ? [...hanzi].map((c) => ({ hanzi: c, strokeCount: 1, strokes: ['M 100 100 L 900 100 Z'], medians: [[[100, 100], [900, 100]]], sourceCode: 'S' })) : [];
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
  if (path === '/learning/lessons/7') return ok({ words: WORDS });
  if (path === '/media/5/access') return ok({ url: '/api/v1/media/5/content?expires=1&signature=s', expiresAt: meta.timestamp });
  throw new Error(`unexpected ${path}`);
});

let appStateListeners: ((state: AppStateStatus) => void)[] = [];
beforeEach(() => {
  media.reset();
  withStrokes = false;
  mockLeaves.length = 0;
  appStateListeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListeners.push(listener);
    return { remove: () => void (appStateListeners = appStateListeners.filter((other) => other !== listener)) } as never;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function open() {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <SessionProvider session={{ request } as never}>
        <UnitScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await screen.findByLabelText('Tiếp');
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const next = () => press('Tiếp');
const has = (label: string) => screen.queryByLabelText(label) !== null;
const spoken = () => media.speak.mock.calls.map(([text, options]) => [text, options.rate]);
const appGoes = (state: AppStateStatus) => act(async () => [...appStateListeners].forEach((listener) => listener(state)));
const takes = () => [...media.files].map((file) => file.split('/').at(-1));
const record = async () => {
  await press('Nói');
  await press('Dừng ghi');
};
/** Card, example, quiz of 周末: leaves the screen on the card of 打算 (no recording of its own). */
async function toSecondWord() {
  await next();
  await next();
  await press('cuối tuần');
  await press('Tiếp tục');
}
const NO_VOICE = /Máy chưa có giọng đọc tiếng Trung/;

describe('Nghe', () => {
  it('plays the recording of a word that has one, not the phone’s voice', async () => {
    await open();
    await press('Nghe');
    expect(request).toHaveBeenCalledWith('/media/5/access', undefined);
    expect(media.player.play).toHaveBeenCalled();
    expect(media.speak).not.toHaveBeenCalled();
  });

  it('reads a word without a recording with the phone’s voice', async () => {
    await open();
    await toSecondWord();
    await press('Nghe');
    expect(spoken()).toEqual([['打算', 0.9]]);
  });

  it('reads the example sentence: "Nghe câu", "Nghe chậm", and the bar', async () => {
    await open();
    await next();
    await press('Nghe câu');
    await press('Nghe chậm');
    await press('Nghe');
    expect(spoken()).toEqual([[FIRST.hanzi, 0.9], [FIRST.hanzi, 0.6], [FIRST.hanzi, 0.9]]);
    expect(media.player.replace).not.toHaveBeenCalled();
  });

  it('says in Vietnamese that the phone has no Chinese voice, and offers only what it can play', async () => {
    media.voices = [];
    await open();
    expect(has('Nghe')).toBe(true);
    expect(screen.queryByText(NO_VOICE)).toBeNull();
    await next();
    expect([has('Nghe'), has('Nghe câu'), has('Nghe chậm')]).toEqual([false, false, false]);
    expect(screen.getByText(NO_VOICE)).toBeTruthy();
    await next();
    await press('cuối tuần');
    await press('Tiếp tục');
    expect(has('Nghe')).toBe(false);
    expect(screen.getByText(NO_VOICE)).toBeTruthy();
  });

  it('says when the phone could not read a sentence', async () => {
    await open();
    await next();
    await press('Nghe câu');
    await act(async () => media.speak.mock.calls[0]?.[1].onError?.(new Error('x')));
    expect(screen.getByText('Không đọc được bằng giọng máy. Thử lại sau.')).toBeTruthy();
  });
});

describe('"Nghe và sắp xếp"', () => {
  async function throughArrange() {
    await toSecondWord();
    await next();
    await next();
    await press('dự định');
    await press('Tiếp tục');
    await next();
    await press('siêu thị');
    await press('Tiếp tục');
    for (const [left, right] of [['zhōumò 周末', 'cuối tuần'], ['dǎsuàn 打算', 'dự định'], ['chāoshì 超市', 'siêu thị']]) {
      await press(left);
      await press(right);
    }
    await press('Tiếp tục');
    for (const chip of ['周末', '我', '去', '超市']) await press(`Thêm ${chip}`);
    await press('Xác nhận');
    await press('Tiếp tục');
  }

  it('ends the unit when the phone has a Chinese voice: the sentence is heard, not shown', async () => {
    await open();
    expect(screen.getByLabelText('Bước 1 trên 11')).toBeTruthy();
    await throughArrange();
    expect(screen.getByText('Nghe rồi xếp lại câu')).toBeTruthy();
    expect(screen.getByText('Ôn tập 3/3 · Nghe và sắp xếp')).toBeTruthy();
    expect(screen.queryByText(SECOND.vi)).toBeNull();
    media.speak.mockClear();
    await press('Nghe câu');
    await press('Nghe chậm');
    expect(spoken()).toEqual([[SECOND.hanzi, 0.9], [SECOND.hanzi, 0.6]]);
    for (const chip of ['我', '打算', '去', '超市']) await press(`Thêm ${chip}`);
    await press('Xác nhận');
    expect(screen.getByText('Chính xác')).toBeTruthy();
    expect(screen.getByText(`${SECOND.pinyin} ${SECOND.vi}`)).toBeTruthy();
  });

  it('is left out without one', async () => {
    media.voices = [];
    await open();
    expect(screen.getByLabelText('Bước 1 trên 10')).toBeTruthy();
    await throughArrange();
    expect(screen.queryByText('Nghe rồi xếp lại câu')).toBeNull();
    expect(screen.getByLabelText('Lưu để ôn')).toBeTruthy();
  });
});

describe('Nói: the microphone', () => {
  it('is asked for only when Nói is pressed', async () => {
    await open();
    await next();
    await next();
    await press('cuối tuần');
    await press('Tiếp tục');
    expect(media.askPermission).not.toHaveBeenCalled();
    await press('Nói');
    expect(media.askPermission).toHaveBeenCalledTimes(1);
  });

  it('once allowed records, with the audio session open for the mic only while it records', async () => {
    await open();
    await press('Nói');
    expect(media.record).toHaveBeenCalledTimes(1);
    expect(media.audioMode.mock.lastCall?.[0]).toMatchObject({ allowsRecording: true, playsInSilentMode: true });
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
    expect(screen.getByText('Đọc to 周末 (zhōumò). Tự dừng sau khoảng 4 giây.')).toBeTruthy();
    await press('Dừng ghi');
    expect(media.recorderStop).toHaveBeenCalled();
    expect(media.audioMode.mock.lastCall?.[0]).toMatchObject({ allowsRecording: false });
    expect(screen.getByText('Đã ghi xong')).toBeTruthy();
    expect(screen.getByText('Bản ghi chỉ nằm trên máy này, trừ khi bạn bấm Chấm thanh điệu; khi đó bản ghi được gửi để chấm rồi bỏ ngay.')).toBeTruthy();
    expect(takes()).toEqual(['recording-1.m4a']);
  });

  // A word: the server takes 5 s at most, so the take ends 750 ms before (the 250 ms tick and the native stop come after).
  it.each([
    ['a word', 0, 4250],
    ['a sentence', 1, 10_000],
  ])('stops by itself at the limit for %s', async (_name, steps, limit) => {
    await open();
    for (let step = 0; step < steps; step += 1) await next();
    jest.useFakeTimers();
    await press('Nói');
    await act(async () => void (await jest.advanceTimersByTimeAsync(limit - 300)));
    expect(media.recorderStop).not.toHaveBeenCalled();
    expect(screen.getByText(`0:0${Math.floor((limit - 300) / 1000)}`)).toBeTruthy();
    await act(async () => void (await jest.advanceTimersByTimeAsync(400)));
    expect(media.recorderStop).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Đã ghi xong')).toBeTruthy();
  });

  it.each([
    ['refused now', true],
    ['refused before (the system asks no more)', false],
  ])('when %s, shows how to allow it in Settings and lets the learner go on', async (_name, canAskAgain) => {
    media.permission = { granted: false, canAskAgain };
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await open();
    await press('Nói');
    expect(screen.getByText('Chưa có quyền dùng micro')).toBeTruthy();
    expect(screen.getByText('Mở Cài đặt, bật quyền Micro cho ứng dụng, rồi quay lại bấm Thử lại. Bạn vẫn học tiếp được mà không cần ghi âm.')).toBeTruthy();
    expect([media.record.mock.calls.length, media.files.size]).toEqual([0, 0]);
    await press('Mở Cài đặt');
    expect(settings).toHaveBeenCalled();
    media.permission = { granted: true, canAskAgain: true };
    await press('Thử lại');
    expect(media.record).toHaveBeenCalledTimes(1);
  });

  it('can be skipped after a refusal', async () => {
    media.permission = { granted: false, canAskAgain: false };
    await open();
    await press('Nói');
    await press('Bỏ qua bước này');
    expect(screen.getByLabelText('Bước 2 trên 11')).toBeTruthy();
    expect(screen.queryByText('Chưa có quyền dùng micro')).toBeNull();
  });

  it('says when the phone cannot record, and leaves no file', async () => {
    media.prepareError = true;
    await open();
    await press('Nói');
    expect(screen.getByText('Không ghi âm được')).toBeTruthy();
    expect(media.audioMode.mock.lastCall?.[0]).toMatchObject({ allowsRecording: false });
    media.prepareError = false;
    await press('Thử lại');
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
  });

  it('plays the model ("Giọng mẫu": the recording of the word) and the take ("Bạn đọc")', async () => {
    await open();
    await record();
    await press('Giọng mẫu');
    expect(request).toHaveBeenCalledWith('/media/5/access', undefined);
    await press('Bạn đọc');
    expect(media.player.replace).toHaveBeenLastCalledWith({ uri: expect.stringContaining('recording-1.m4a') });
    expect(media.speak).not.toHaveBeenCalled();
  });

  it('plays "Giọng mẫu" with the phone’s voice when there is no recording, and offers none without a voice', async () => {
    await open();
    await toSecondWord();
    await record();
    await press('Giọng mẫu');
    expect(spoken()).toEqual([['打算', 0.9]]);
    await screen.unmount();
    media.voices = [];
    await open();
    await next();
    await record();
    expect([has('Giọng mẫu'), has('Bạn đọc')]).toEqual([false, true]);
  });

  it('finishes the take before Nghe makes a sound', async () => {
    await open();
    await next();
    await press('Nói');
    await press('Nghe câu');
    expect(screen.getByText('Đã ghi xong')).toBeTruthy();
    expect(Math.max(...media.recorderStop.mock.invocationCallOrder)).toBeLessThan(Math.min(...media.speak.mock.invocationCallOrder));
  });
});

describe('Nói: Chấm thanh điệu (M7.2 Pha 1c)', () => {
  it('is offered for the word of the card, with its own take, and not for the example sentence', async () => {
    await open();
    await record();
    await press('Ghi lại');
    expect(has('Chấm thanh điệu')).toBe(false);
    await press('Dừng ghi');
    await press('Chấm thanh điệu');
    expect(sentForms).toHaveLength(1);
    expect(sentForms[0]?.get('wordId')).toBe('101');
    expect(sentForms[0]?.get('audio')).toMatchObject({ uri: expect.stringContaining('recording-2.m4a') });
    expect(screen.getByText('Kết quả thanh điệu')).toBeTruthy();
    await next();
    await record();
    expect([has('Bạn đọc'), has('Chấm thanh điệu')]).toEqual([true, false]);
    expect(screen.getByText('Bản ghi chỉ nằm trên máy này, không gửi đi và mất khi rời màn hình.')).toBeTruthy();
  });
});

describe('Nói: on Android, why the mic first (Q412, M7.7d Pha B)', () => {
  const WHY = 'Hán Lộ dùng micro để bạn ghi lại giọng đọc và nghe lại trên máy. Bản ghi chỉ được gửi đi để chấm thanh điệu khi bạn bấm Chấm và đã đồng ý.';
  const on = (os: 'android' | 'ios') => jest.replaceProperty(Platform, 'OS', os);
  afterEach(() => jest.restoreAllMocks());

  it('the first time, says why in Vietnamese before Android asks; "Tiếp tục" lets Android ask, then it records', async () => {
    const platform = on('android');
    media.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    media.askPermission.mockImplementationOnce(async () => (media.permission = { granted: true, canAskAgain: true, status: 'granted' as const }));
    await open();
    await press('Nói');
    expect(screen.getByText('Cho phép dùng micro')).toBeTruthy();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(media.askPermission).not.toHaveBeenCalled();
    expect(media.record).not.toHaveBeenCalled();
    await press('Tiếp tục');
    expect(media.askPermission).toHaveBeenCalledTimes(1);
    expect(media.record).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Cho phép dùng micro')).toBeNull();
    platform.restore();
  });

  it('"Để sau" asks nothing and records nothing; Nói again says why again', async () => {
    const platform = on('android');
    media.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await open();
    await press('Nói');
    await press('Để sau');
    expect(screen.queryByText('Cho phép dùng micro')).toBeNull();
    expect(media.askPermission).not.toHaveBeenCalled();
    expect([media.record.mock.calls.length, media.files.size]).toEqual([0, 0]);
    expect(screen.queryByText('Chưa có quyền dùng micro')).toBeNull();
    await press('Nói');
    expect(screen.getByText('Cho phép dùng micro')).toBeTruthy();
    platform.restore();
  });

  it('says nothing more once the mic is allowed', async () => {
    const platform = on('android');
    media.permission = { granted: true, canAskAgain: true, status: 'granted' };
    await open();
    await press('Nói');
    expect(screen.queryByText('Cho phép dùng micro')).toBeNull();
    expect(media.record).toHaveBeenCalledTimes(1);
    platform.restore();
  });

  it('after a first refusal Android may still ask: says why again before it does (C1, M7.5b Pha A)', async () => {
    const platform = on('android');
    media.permission = { granted: false, canAskAgain: true, status: 'denied' };
    media.askPermission.mockImplementationOnce(async () => (media.permission = { granted: true, canAskAgain: true, status: 'granted' as const }));
    await open();
    await press('Nói');
    expect(screen.getByText('Cho phép dùng micro')).toBeTruthy();
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(media.askPermission).not.toHaveBeenCalled();
    await press('Tiếp tục');
    expect(media.askPermission).toHaveBeenCalledTimes(1);
    expect(media.record).toHaveBeenCalledTimes(1);
    platform.restore();
  });

  it('after Android stopped asking (denied for good), says nothing first and keeps the Settings sheet', async () => {
    const platform = on('android');
    media.permission = { granted: false, canAskAgain: false, status: 'denied' };
    await open();
    await press('Nói');
    expect(screen.queryByText('Cho phép dùng micro')).toBeNull();
    expect(media.askPermission).toHaveBeenCalledTimes(1);
    expect(media.record).not.toHaveBeenCalled();
    expect(screen.getByText('Chưa có quyền dùng micro')).toBeTruthy();
    expect(screen.getByText('Mở Cài đặt')).toBeTruthy();
    platform.restore();
  });

  it('iOS has no such step: its own dialog carries the sentence', async () => {
    const platform = on('ios');
    media.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    await open();
    await press('Nói');
    expect(screen.queryByText('Cho phép dùng micro')).toBeNull();
    expect(media.askPermission).toHaveBeenCalledTimes(1);
    platform.restore();
  });
});

describe('Nói: awkward moments', () => {
  const holdPrepare = () => {
    let ready: () => void = () => undefined;
    media.prepareGate = new Promise<void>((resolve) => (ready = resolve));
    return () => act(async () => ready());
  };

  it('records again after the phone refused to start (Android keeps the recorder prepared)', async () => {
    media.recordError = true;
    await open();
    await press('Nói');
    expect(screen.getByText('Không ghi âm được')).toBeTruthy();
    expect(takes()).toEqual([]);
    media.recordError = false;
    await press('Thử lại');
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
  });

  it('records nothing when "Nghe" is pressed while the mic is still opening', async () => {
    const ready = holdPrepare();
    await open();
    await next();
    await press('Nói');
    await press('Nghe câu');
    await ready();
    expect([media.record.mock.calls.length, takes()]).toEqual([0, []]);
    expect(spoken()).toEqual([[FIRST.hanzi, 0.9]]);
  });

  it('records nothing behind the writing board opened while the mic is still opening', async () => {
    withStrokes = true;
    const ready = holdPrepare();
    await open();
    await screen.findByLabelText('Viết');
    await press('Nói');
    await press('Viết');
    await ready();
    expect([media.record.mock.calls.length, takes()]).toEqual([0, []]);
  });

  it('says so when Android could not write the take (its stop resolves without a file)', async () => {
    media.stopAnswer = { isRecording: false, durationMillis: 0 };
    await open();
    await record();
    expect(screen.getByText('Không ghi âm được')).toBeTruthy();
    expect(takes()).toEqual([]);
    media.stopAnswer = { isRecording: false, url: 'file:///take' };
    await press('Thử lại');
    await press('Dừng ghi');
    expect(screen.getByText('Đã ghi xong')).toBeTruthy();
  });

  it('forgets that the voice failed once the step is left, or a recording is played', async () => {
    const failed = 'Không đọc được bằng giọng máy. Thử lại sau.';
    const fail = () => act(async () => media.speak.mock.lastCall?.[1].onError?.(new Error('x')));
    await open();
    await next();
    await press('Nghe câu');
    await fail();
    await next();
    await press('cuối tuần');
    await press('Tiếp tục');
    // The next card has a practice bar again: it must not carry the old report.
    expect(screen.queryByText(failed)).toBeNull();
    await press('Nghe');
    await fail();
    expect(screen.getByText(failed)).toBeTruthy();
    await record();
    expect(screen.queryByText(failed)).toBeNull();
  });

  it('records when Nói is pressed again before an abandoned start has finished opening', async () => {
    const ready = holdPrepare();
    await open();
    await next();
    await press('Nói');
    await press('Nghe câu');
    await press('Nói');
    await ready();
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
    expect(media.record).toHaveBeenCalledTimes(1);
    expect(takes()).toEqual(['recording-2.m4a']);
  });

  it('stops the sound of a step that is left', async () => {
    await open();
    await next();
    await press('Nghe câu');
    media.speechStop.mockClear();
    await next();
    expect(media.speechStop).toHaveBeenCalled();
  });

  it('keeps the take on the phone: recording, replaying and closing send nothing', async () => {
    const network = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => ok({}));
    await open();
    await act(async () => undefined);
    request.mockClear();
    await record();
    await press('Bạn đọc');
    await screen.unmount();
    expect([request.mock.calls, network.mock.calls]).toEqual([[], []]);
  });

  it('gives the screen reader "Dừng ghi" when the pressed button gave way to the recording sheet', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    await open();
    await record();
    focus.mockClear();
    await press('Ghi lại');
    expect(focus.mock.lastCall?.[0]).toMatchObject({ props: { accessibilityLabel: 'Dừng ghi' } });
  });
});

describe('Nói: the take is deleted', () => {
  it('when recording again', async () => {
    await open();
    await record();
    await press('Ghi lại');
    expect(takes()).toEqual(['recording-2.m4a']);
  });

  it('when going to the next step', async () => {
    await open();
    await record();
    await next();
    expect(takes()).toEqual([]);
  });

  it('when the screen closes', async () => {
    await open();
    await record();
    await screen.unmount();
    expect(takes()).toEqual([]);
  });

  it('when the screen loses focus, though it stays mounted', async () => {
    await open();
    await record();
    await act(async () => mockLeaves.forEach((leave) => leave()));
    expect(takes()).toEqual([]);
    expect(screen.queryByText('Đã ghi xong')).toBeNull();
  });

  it('when the step is left in the middle of recording', async () => {
    await open();
    await press('Nói');
    await next();
    expect(takes()).toEqual([]);
    expect(media.audioMode.mock.lastCall?.[0]).toMatchObject({ allowsRecording: false });
  });

  it.each([
    ['the screen closes', async () => void (await screen.unmount())],
    ['the screen loses focus, though it stays mounted', async () => act(async () => mockLeaves.forEach((leave) => leave()))],
  ])('and the mic is stopped when %s in the middle of recording', async (_name, leave) => {
    await open();
    await press('Nói');
    media.recorderStop.mockClear();
    await leave();
    expect(media.recorderStop).toHaveBeenCalled();
    expect(takes()).toEqual([]);
  });

  it('when the app goes to the background and the screen is then destroyed', async () => {
    await open();
    await press('Nói');
    await appGoes('background');
    expect(media.recorderStop).toHaveBeenCalled();
    expect(screen.getByText('Đã ghi xong')).toBeTruthy();
    await screen.unmount();
    expect(takes()).toEqual([]);
  });

  it('when the app goes to the background while the mic is being opened: nothing is recorded', async () => {
    let open_: () => void = () => undefined;
    media.prepareGate = new Promise<void>((resolve) => (open_ = resolve));
    await open();
    await press('Nói');
    await appGoes('background');
    await act(async () => open_());
    expect([media.record.mock.calls.length, takes()]).toEqual([0, []]);
    media.prepareGate = null;
    await appGoes('active');
    await press('Nói');
    expect(media.record).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the screen closes', async () => void (await screen.unmount())],
    ['the step is left', async () => next()],
  ])('when %s while the mic is being opened', async (_name, leave) => {
    let ready: () => void = () => undefined;
    media.prepareGate = new Promise<void>((resolve) => (ready = resolve));
    await open();
    await press('Nói');
    await leave();
    await act(async () => ready());
    expect([media.record.mock.calls.length, takes()]).toEqual([0, []]);
  });

  it('and nothing records when the step is left while the system is still asking', async () => {
    let answer: () => void = () => undefined;
    media.askPermission.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve({ granted: true, canAskAgain: true }))));
    await open();
    await press('Nói');
    await next();
    await act(async () => answer());
    expect([media.record.mock.calls.length, takes()]).toEqual([0, []]);
  });

  it('keeps recording through the "inactive" iOS sends once its permission dialog is gone (C3, M7.5b Pha A)', async () => {
    // Order measured on the iOS Simulator: the grant, the recording starts, then "inactive" and "active" arrive.
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    media.permission = { granted: false, canAskAgain: true, status: 'undetermined' };
    media.askPermission.mockImplementationOnce(async () => (media.permission = { granted: true, canAskAgain: true, status: 'granted' as const }));
    await open();
    await press('Nói');
    expect(media.record).toHaveBeenCalledTimes(1);
    await appGoes('inactive');
    await appGoes('active');
    expect(media.recorderStop).not.toHaveBeenCalled();
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
    platform.restore();
  });

  it('still records after the permission dialog sent the app to the background (Android)', async () => {
    let answer: () => void = () => undefined;
    media.askPermission.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve({ granted: true, canAskAgain: true }))));
    await open();
    await press('Nói');
    await appGoes('background');
    await act(async () => answer());
    await appGoes('active');
    expect(media.record).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Đang ghi âm/)).toBeTruthy();
  });
});
