/** "Chấm thanh điệu" on the recorded sheet (M7.2 Pha 1c; Q500, Q505, Q528; api.md A.17). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { getConsentGate } from '../auth/app-session';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { PracticeSheet } from '../ui/practice-sheet';
import { media } from '../../test-support/fake-media';
import { withPhoneFormData, wire } from '../../test-support/phone-form-data';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { push: jest.Mock } }>('expo-router');

const TAKE = 'file:///data/cache/Audio/recording-1.m4a';
const CONSENTS = 'GET /users/me/consents';
const PUT = 'PUT /users/me/consents/optional/pronunciation';
const POST = 'POST /pronunciation/assessments';
const CHECK = 'Chấm thanh điệu';
const ASK = 'Gửi bản ghi để chấm thanh điệu?';
const AGREE = 'Đồng ý và chấm';
const WITHDRAW = 'Rút đồng ý';
const TITLE = 'Kết quả thanh điệu';

const meta = { requestId: 'r', timestamp: '2026-12-17T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const fail = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code, message: 'x' }, meta }), { status });
const syllable = (hanzi: string, pinyin: string, expectedTone: number, heardTone: number | null, verdict: string) => ({
  hanzi, pinyin, expectedTone, acceptedTones: [expectedTone], heardTone, verdict, initialFinal: 'not_scored',
});
const NI_HAO = [syllable('你', 'nǐ', 2, 3, 'close'), syllable('好', 'hǎo', 3, 3, 'correct')];

type Reply = Response | Error | Promise<Response> | undefined;
let granted: boolean;
let syllables: object[];
let calls: string[];
let bodies: unknown[];
let signals: (AbortSignal | null | undefined)[];
let route: (at: string) => Reply;
const request = jest.fn(async (path: string, init?: RequestInit) => {
  const at = `${init?.method ?? 'GET'} ${path}`;
  calls.push(at);
  bodies.push(init?.body);
  signals.push(init?.signal);
  const given = route(at);
  if (given instanceof Error) throw given;
  if (given) return given;
  if (at === CONSENTS) return ok({ documents: [], optional: [{ type: 'analytics', granted: true }, { type: 'pronunciation', granted }] });
  if (at === PUT) {
    granted = (JSON.parse(String(init?.body)) as { granted: boolean }).granted;
    return ok({ type: 'pronunciation', granted });
  }
  if (at === POST) return granted ? ok({ wordId: 12, experimental: true, syllables }) : fail(403, 'PRONUNCIATION_CONSENT_REQUIRED');
  throw new Error(`unexpected ${at}`);
});

withPhoneFormData();
beforeEach(() => {
  media.reset();
  media.files.add(TAKE);
  granted = true;
  syllables = NI_HAO;
  calls = [];
  bodies = [];
  signals = [];
  route = () => undefined;
});
afterEach(() => jest.restoreAllMocks());

type Over = { hanzi?: string; wordId?: number; onOutcome?: (y: number) => void };
const sheet = (over: Over = {}) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <SessionProvider session={{ request } as never}>
      <PracticeSheet
        state="recorded" elapsedMs={0} seconds={4.5} hanzi="你好" pinyin="nǐ hǎo" wordId={12} takeUri={TAKE}
        onStop={jest.fn()} onAgain={jest.fn()} onModel={null} onMine={jest.fn()} {...over}
      />
    </SessionProvider>
  </SafeAreaProvider>
);
const open = async (over?: Over) => void (await render(sheet(over)));
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const shown = (text: string) => screen.queryByText(text) !== null;
const held = () => {
  let release: (reply: Response) => void = () => undefined;
  const reply = new Promise<Response>((resolve) => (release = resolve));
  return { reply, release: (given: Response) => act(async () => release(given)) };
};

describe('where the button is', () => {
  it.each(['你', '你好', '哪儿', '一点儿'])('%s: one or two syllables, a 儿 at the end not counted', async (hanzi) => {
    await open({ hanzi });
    expect(shown(CHECK)).toBe(true);
    expect(calls).toEqual([]);
  });

  it.each(['图书馆', '儿童节', '幼儿园'])('%s: three syllables, a 儿 at the start or inside counted', async (hanzi) => {
    await open({ hanzi });
    expect(shown(CHECK)).toBe(false);
  });

  it('not where there is no word (an example sentence)', async () => {
    await open({ wordId: undefined });
    expect(shown(CHECK)).toBe(false);
  });
});

describe('asking first', () => {
  beforeEach(() => void (granted = false));

  it('reads the consent at the first press only; "Để sau" sends nothing', async () => {
    await open();
    await press(CHECK);
    expect(shown(ASK)).toBe(true);
    expect(shown('Bản ghi được gửi tới máy chủ của Hán Lộ để chấm thanh điệu rồi bỏ ngay. Chúng tôi không lưu bản ghi, không lưu kết quả và không gửi cho bên thứ ba. Tính năng đang thử nghiệm nên kết quả có thể sai. Bạn rút lại đồng ý bất cứ lúc nào.')).toBe(true);
    await press('Để sau');
    expect(shown(ASK)).toBe(false);
    expect(calls).toEqual([CONSENTS]);
    expect(shown(CHECK)).toBe(true);
  });

  it('"Đồng ý và chấm" saves the consent, then sends the take', async () => {
    await open();
    await press(CHECK);
    await press(AGREE);
    expect(calls).toEqual([CONSENTS, PUT, POST]);
    expect(bodies[1]).toBe('{"granted":true}');
    expect(await wire(bodies[2])).toContain('filename="take.m4a"');
    expect([shown(ASK), shown(TITLE)]).toEqual([false, true]);
  });

  it('sends no take when the consent could not be saved', async () => {
    route = (at) => (at === PUT ? fail(503, 'SERVICE_UNAVAILABLE') : undefined);
    await open();
    await press(CHECK);
    await press(AGREE);
    expect(calls).toEqual([CONSENTS, PUT]);
    expect(screen.getByRole('alert')).toHaveTextContent('Chưa lưu được lựa chọn. Thử lại sau ít phút.');
  });

  it('asks again when the server says the consent is gone, without opening the legal consent screen', async () => {
    granted = true;
    await open();
    route = (at) => (at === POST ? fail(403, 'PRONUNCIATION_CONSENT_REQUIRED') : undefined);
    await press(CHECK);
    expect(shown(ASK)).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
    route = () => undefined;
    await press(AGREE);
    expect(calls).toEqual([CONSENTS, POST, PUT, POST]);
    expect(shown(TITLE)).toBe(true);
  });
});

describe('the result', () => {
  it('shows each syllable with the tone to say and what was heard, as a trial, without a score', async () => {
    syllables = [
      ...NI_HAO,
      syllable('吗', 'ma', 5, 4, 'wrong'),
      syllable('马', 'mǎ', 3, 5, 'wrong'),
      syllable('妈', 'mā', 1, null, 'wrong'),
      syllable('骂', 'mà', 4, null, 'uncertain'),
    ];
    await open();
    await press(CHECK);
    expect(calls).toEqual([CONSENTS, POST]);
    const labels = syllables.map((_one, index) => screen.getByTestId(`tone-${index}`).props.accessibilityLabel);
    expect(labels).toEqual([
      'Âm tiết 你, cần thanh 2, nghe gần giống thanh 3',
      'Âm tiết 好, cần thanh 3, đúng thanh',
      'Âm tiết 吗, cần thanh nhẹ, nghe như thanh 4',
      'Âm tiết 马, cần thanh 3, nghe như thanh nhẹ',
      'Âm tiết 妈, cần thanh 1, chưa đúng thanh',
      'Âm tiết 骂, cần thanh 4, chưa chắc, thử đọc to và rõ hơn',
    ]);
    for (const text of ['Thử nghiệm', 'Nghe gần giống thanh 3', 'Đúng thanh', 'Nghe như thanh 4', 'Chưa đúng thanh', 'Chưa chắc, thử đọc to và rõ hơn', 'Cần đọc: thanh nhẹ', 'Cần đọc: thanh 2', 'Chỉ chấm thanh điệu; phụ âm đầu và vần chưa chấm.']) {
      expect(shown(text)).toBe(true);
    }
    expect(screen.queryByText(/\/100/)).toBeNull();
    expect(shown(CHECK)).toBe(false);
  });

  it('gives a syllable it could not judge a neutral tile, not the green of a right one', async () => {
    syllables = [syllable('好', 'hǎo', 3, 3, 'correct'), syllable('骂', 'mà', 4, null, 'uncertain')];
    await open();
    await press(CHECK);
    const tiles = syllables.map((_one, index) => StyleSheet.flatten(screen.getByTestId(`tone-${index}`).props.style).backgroundColor);
    expect(tiles).toEqual(['#effaf6', '#e2e7ee']);
  });

  it('is read out: a live region, announced on iOS, with the focus on its title', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    await open();
    await press(CHECK);
    expect(screen.getByTestId('tone-result').props.accessibilityLiveRegion).toBeUndefined();
    expect(announce).toHaveBeenLastCalledWith('Âm tiết 你, cần thanh 2, nghe gần giống thanh 3. Âm tiết 好, cần thanh 3, đúng thanh');
    expect(focus.mock.lastCall?.[0]).toMatchObject({ props: { children: TITLE } });
    platform.restore();
  });

  it('"Rút đồng ý" withdraws, takes the result away, and the next press asks again', async () => {
    await open();
    await press(CHECK);
    await press(WITHDRAW);
    expect([calls.at(-1), bodies.at(-1)]).toEqual([PUT, '{"granted":false}']);
    expect([shown(TITLE), shown(CHECK)]).toEqual([false, true]);
    await press(CHECK);
    expect(shown(ASK)).toBe(true);
  });

  it('says that the consent was withdrawn, until the next press', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await open();
    await press(CHECK);
    expect(shown('Đã rút đồng ý.')).toBe(false);
    await press(WITHDRAW);
    expect(screen.getByText('Đã rút đồng ý.').props.accessibilityLiveRegion).toBeUndefined();
    expect(announce).toHaveBeenLastCalledWith('Đã rút đồng ý.');
    await press(CHECK);
    expect(shown('Đã rút đồng ý.')).toBe(false);
    platform.restore();
  });

  it('keeps the result and says why when the withdrawal was not saved', async () => {
    await open();
    await press(CHECK);
    route = (at) => (at === PUT ? new NetworkError() : undefined);
    await press(WITHDRAW);
    expect(shown(TITLE)).toBe(true);
    expect(screen.getByRole('alert')).toHaveTextContent('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.');
  });
});

describe('in a sheet of limited height', () => {
  it.each<[string, () => Reply]>([['the result', () => undefined], ['an error', () => new NetworkError()]])('%s is scrolled to once it is laid out, the bare button is not', async (_name, answer) => {
    const onOutcome = jest.fn();
    const laidOut = () => fireEvent(screen.getByTestId('tone-check'), 'layout', { nativeEvent: { layout: { x: 0, y: 180, width: 300, height: 200 } } });
    route = (at) => (at === POST ? answer() : undefined);
    await open({ onOutcome });
    await laidOut();
    expect(onOutcome).not.toHaveBeenCalled();
    await press(CHECK);
    await laidOut();
    expect(onOutcome.mock.calls).toEqual([[180]]);
  });
});

describe('sending', () => {
  it('sends once however often the button is pressed, and says it is working', async () => {
    const answer = held();
    route = (at) => (at === POST ? answer.reply : undefined);
    await open();
    const button = screen.getByLabelText(CHECK);
    await act(async () => {
      fireEvent.press(button);
      fireEvent.press(button);
    });
    expect(screen.getByRole('button', { name: CHECK, busy: true, disabled: true })).toBeTruthy();
    await press(CHECK);
    expect(calls).toEqual([CONSENTS, POST]);
    await answer.release(ok({ wordId: 12, experimental: true, syllables }));
    expect(shown(TITLE)).toBe(true);
  });

  it('gives the upload up when the sheet closes, and never starts it after that', async () => {
    const answer = held();
    route = (at) => (at === POST ? answer.reply : undefined);
    await open();
    await press(CHECK);
    await screen.unmount();
    expect(signals.at(-1)?.aborted).toBe(true);

    calls = [];
    granted = false;
    const saved = held();
    route = (at) => (at === PUT ? saved.reply : undefined);
    await open();
    await press(CHECK);
    await press(AGREE);
    await screen.unmount();
    await saved.release(ok({ type: 'pronunciation', granted: true }));
    expect(calls).toEqual([CONSENTS, PUT]);
    // The choice itself is not given up with the screen.
    expect(signals.at(-1)?.aborted).not.toBe(true);
  });
});

const LATER = 'Chưa chấm được lúc này, thử lại sau.';
const TOO_LONG = 'Bản ghi quá dài, đọc gọn trong khoảng 4 giây.';
const UNREADABLE = 'Không đọc được bản ghi, thử ghi lại.';
describe('when it fails', () => {
  it.each<[string, () => Reply, string]>([
    ['413', () => fail(413, 'UPLOAD_TOO_LARGE'), TOO_LONG],
    ['422 too long', () => fail(422, 'PRONUNCIATION_AUDIO_TOO_LONG'), TOO_LONG],
    ['415', () => fail(415, 'PRONUNCIATION_AUDIO_UNSUPPORTED'), UNREADABLE],
    ['422 unreadable', () => fail(422, 'PRONUNCIATION_AUDIO_UNREADABLE'), UNREADABLE],
    ['429', () => fail(429, 'TOO_MANY_REQUESTS'), 'Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.'],
    ['503 busy', () => fail(503, 'PRONUNCIATION_BUSY'), 'Máy chấm đang bận, thử lại sau vài giây.'],
    ['503 timeout', () => fail(503, 'PRONUNCIATION_TIMEOUT'), LATER],
    ['503 unavailable', () => fail(503, 'PRONUNCIATION_UNAVAILABLE'), LATER],
    ['400', () => fail(400, 'MULTIPART_INVALID'), LATER],
    ['404', () => fail(404, 'WORD_NOT_FOUND'), LATER],
    ['a broken answer', () => ok({ wordId: 12 }), LATER],
    ['offline', () => new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('says why (%s), and the next press tries again', async (_name, answer, text) => {
    route = (at) => (at === POST ? answer() : undefined);
    await open();
    await press(CHECK);
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    route = () => undefined;
    await press(CHECK);
    expect([screen.queryByRole('alert'), shown(TITLE)]).toEqual([null, true]);
  });

  it.each(['PRONUNCIATION_TOO_LONG', 'PRONUNCIATION_WORD_UNSUPPORTED'])('%s: the word cannot be checked, so the button goes', async (code) => {
    route = (at) => (at === POST ? fail(422, code) : undefined);
    await open();
    await press(CHECK);
    expect(shown('Từ này chưa chấm được thanh điệu.')).toBe(true);
    expect([shown(CHECK), screen.queryByRole('alert')]).toEqual([false, null]);
  });

  it('says nothing when the session has ended (the session screen takes over)', async () => {
    route = (at) => (at === POST ? fail(401, 'UNAUTHORIZED') : undefined);
    await open();
    await press(CHECK);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a missing legal consent still opens its own screen', async () => {
    route = (at) => (at === CONSENTS ? fail(403, 'CONSENT_REQUIRED') : undefined);
    await open();
    await press(CHECK);
    expect(router.push).toHaveBeenCalledWith('/consent');
    getConsentGate().closed('dismissed');
  });
});
