/**
 * "Xem lại bài thi" after the attempt is over (api.md A.9d review and media-grants; web
 * attempts/[attemptId]/review below 1024px, Q239, Q240), M7.7c Pha F.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { AppState, ScrollView, StyleSheet, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExamReviewScreen from '../app/exam/review/[attemptId]';
import { SessionProvider } from '../auth/session-context';
import { color } from '../theme/tokens';
import {
  answerRow,
  examServer,
  group,
  media as mediaRef,
  question,
  reviewQuestions,
  section,
  type AnswerRow,
  type ExamCall,
  type ExamServerOptions,
  type Section,
} from '../../test-support/exam-fixtures';
import { media } from '../../test-support/fake-media';

const mockBlur: { cleanup: (() => void) | null; focus: (() => void | (() => void))[] } = { cleanup: null, focus: [] };
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => undefined), deleteItemAsync: jest.fn(async () => undefined) }));
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      const cleanup = effect();
      mockBlur.cleanup = cleanup ?? null;
      mockBlur.focus.push(effect);
      return () => {
        mockBlur.focus.splice(mockBlur.focus.indexOf(effect), 1);
        cleanup?.();
      };
    }, [effect]),
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const mockParams: { attemptId: string; q?: string } = { attemptId: '41' };
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; dismissTo: jest.Mock; back: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const appListeners: ((state: AppStateStatus) => void)[] = [];
const isReview = (call: ExamCall) => call.path.endsWith('/review');
const isGrants = (call: ExamCall) => call.path.endsWith('/media-grants');
const signed = (mediaId: number) => new RegExp(`^https://api\\.test/api/v1/media/${mediaId}/content\\?expires=\\d+&signature=(ab){32}$`);

/**
 * s1 Listening, group clip 701: q1 mcq (own clip 801, own picture 901), q2 true_false.
 * s2 Reading, group picture 601 without alt text: q3 fill_blank, q4 arrange_sentence, q5 writing.
 */
const sections = (): Section[] => [
  section(1, 'listening', [
    group(
      's1-g1',
      [
        question(1, 'mcq', { skill: 'listening', audio: mediaRef(801), image: mediaRef(901, 'image', { altText: 'Một quả táo' }) }),
        question(2, 'true_false', { skill: 'listening' }),
      ],
      { audio: mediaRef(701) },
    ),
  ]),
  section(2, 'reading', [group('s2-g1', [question(3, 'fill_blank'), question(4, 'arrange_sentence'), question(5, 'writing', { skill: 'writing' })], { image: mediaRef(601, 'image') })]),
];
/** q1 wrong and flagged, q2 right, q3 blank, q4 right, q5 blank. */
const answers = (): AnswerRow[] => [answerRow('q1', { choice: 'b' }, { isFlagged: true }), answerRow('q2', { value: true }), answerRow('q4', { order: ['t2', 't1', 't3'] })];
/** The web label of the picture, then its own words when it has some. */
const APPLE = 'Hình ảnh câu 1: Một quả táo';
const GROUP_PICTURE = 'Hình ảnh của nhóm câu';
const EXPLANATION = '男：你吃什么？女：我吃苹果。';
const explained = () => reviewQuestions(sections(), answers()).map((item) => (item.key === 'q1' ? { ...item, explanation: EXPLANATION } : item));

beforeEach(() => {
  mockParams.attemptId = '41';
  delete mockParams.q;
  mockBlur.cleanup = null;
  mockBlur.focus.length = 0;
  media.reset();
  appListeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appListeners.push(listener);
    return { remove: () => void appListeners.splice(appListeners.indexOf(listener), 1) };
  });
});
afterEach(() => jest.restoreAllMocks());

const settle = () => act(async () => new Promise<void>((resolve) => void setImmediate(() => resolve())));
const report = async (patch: Parameters<typeof media.setStatus>[0]) => {
  await act(async () => void media.setStatus(patch));
  await settle();
};

async function show(options: ExamServerOptions = {}, before?: (api: ReturnType<typeof examServer>) => void) {
  const api = examServer({ status: 'submitted', elapsedSeconds: 754, sections: sections(), answers: answers(), review: { questions: explained() }, ...options });
  before?.(api);
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request: api.request } as never}>
        <ExamReviewScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
  return { api, view };
}

const press = async (role: 'button' | 'radio', name: string) => {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await settle();
};
const card = (n: number) => within(screen.getByTestId(`review-question-${n}`));
const state = (name: string) => screen.getByRole('button', { name }).props.accessibilityState;
const sources = () => media.player.replace.mock.calls.map(([source]) => (source as { uri: string }).uri);

describe('the review: summary, filters and the grid', () => {
  it('counts every question in the summary', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Xem lại bài thi' })).toBeTruthy();
    const summary = within(screen.getByLabelText('Tổng quan bài làm'));
    expect(summary.getByLabelText('3 Đã trả lời')).toBeTruthy();
    expect(summary.getByLabelText('2 Chưa trả lời')).toBeTruthy();
    expect(summary.getByLabelText('1 Đánh dấu')).toBeTruthy();
    expect(summary.getByLabelText('1 Câu sai')).toBeTruthy();
  });

  it('offers the four filters with their counts, "Tất cả" first', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Chọn câu hỏi để xem lại' })).toBeTruthy();
    const filters = within(screen.getByLabelText('Lọc câu theo kết quả'));
    expect(filters.getAllByRole('radio').map((chip) => [chip.props.accessibilityLabel, chip.props.accessibilityState.checked])).toEqual([
      ['Tất cả 5', true],
      ['Đúng 2', false],
      ['Sai 1', false],
      ['Đánh dấu 1', false],
    ]);
    expect(screen.getByText('Chạm vào số câu để xem đáp án bạn chọn, đáp án đúng và giải thích.')).toBeTruthy();
  });

  it('a filter narrows the grid and the list, not the summary or the counts', async () => {
    await show();
    const cells = () => within(screen.getByLabelText('Danh sách câu hỏi')).getAllByRole('button').map((cell) => cell.props.accessibilityLabel);
    expect(cells()).toEqual(['Câu 1, Sai, đánh dấu', 'Câu 2, Đúng', 'Câu 3, Chưa trả lời', 'Câu 4, Đúng', 'Câu 5, Chưa trả lời']);
    await press('radio', 'Đúng 2');
    expect(cells()).toEqual(['Câu 2, Đúng', 'Câu 4, Đúng']);
    expect(screen.queryByTestId('review-question-1')).toBeNull();
    expect(screen.getByTestId('review-question-2')).toBeTruthy();
    expect(screen.getByTestId('review-question-4')).toBeTruthy();
    expect(screen.getByLabelText('1 Câu sai')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Tất cả 5' }).props.accessibilityState.checked).toBe(false);
    await press('radio', 'Sai 1');
    expect(cells()).toEqual(['Câu 1, Sai, đánh dấu']);
    // A section or group without a question left is gone.
    expect(screen.getByRole('header', { name: 'Nghe · Phần 1' })).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Đọc · Phần 2' })).toBeNull();
  });

  it.each([
    ['Tất cả 0', 'Chưa có câu nào để xem lại', { review: { questions: [] } }],
    ['Đúng 0', 'Chưa có câu đúng', { answers: [] }],
    ['Sai 0', 'Không có câu sai', { answers: [] }],
    ['Đánh dấu 0', 'Chưa đánh dấu câu nào', { answers: [] }],
  ])('"%s" with nothing to show says "%s"', async (chip, text, options) => {
    await show({ review: undefined, ...options });
    await press('radio', chip);
    expect(screen.getByText(text)).toBeTruthy();
    expect(within(screen.getByLabelText('Danh sách câu hỏi')).queryAllByRole('button')).toEqual([]);
    expect(screen.getByLabelText('Tổng quan bài làm')).toBeTruthy();
  });

  it('a tap on a number scrolls to the card of that question', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await show();
    await act(async () => void fireEvent(screen.getByTestId('review-list'), 'layout', { nativeEvent: { layout: { x: 0, y: 400, width: 358, height: 2000 } } }));
    await act(async () => void fireEvent(screen.getByTestId('review-question-4'), 'layout', { nativeEvent: { layout: { x: 0, y: 900, width: 358, height: 300 } } }));
    scrollTo.mockClear();
    await press('button', 'Câu 4, Đúng');
    // 16 of page padding, the list at 400 in the column, the card at 900 in the list.
    expect(scrollTo).toHaveBeenCalledWith({ y: 1316, animated: true });
    expect(screen.queryByRole('button', { name: 'Câu trước' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Câu sau' })).toBeNull();
  });

  it('opens on the question named by q once its card and the list are laid out, then stays put (Q476)', async () => {
    mockParams.q = 'q4';
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await show();
    scrollTo.mockClear();
    await act(async () => void fireEvent(screen.getByTestId('review-question-4'), 'layout', { nativeEvent: { layout: { x: 0, y: 900, width: 358, height: 300 } } }));
    // The list has no place yet: nothing moves.
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => void fireEvent(screen.getByTestId('review-list'), 'layout', { nativeEvent: { layout: { x: 0, y: 400, width: 358, height: 2000 } } }));
    expect(scrollTo).toHaveBeenCalledWith({ y: 1316, animated: true });
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // A later layout (a picture or a clip loaded) does not pull the page back.
    await act(async () => void fireEvent(screen.getByTestId('review-question-4'), 'layout', { nativeEvent: { layout: { x: 0, y: 950, width: 358, height: 300 } } }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('radio', { name: /^Tất cả/ }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('does not scroll for a q that is not a question of the attempt (Q476)', async () => {
    mockParams.q = 'q999';
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
    await show();
    scrollTo.mockClear();
    await act(async () => void fireEvent(screen.getByTestId('review-list'), 'layout', { nativeEvent: { layout: { x: 0, y: 400, width: 358, height: 2000 } } }));
    await act(async () => void fireEvent(screen.getByTestId('review-question-4'), 'layout', { nativeEvent: { layout: { x: 0, y: 900, width: 358, height: 300 } } }));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('rings a flagged cell in solid amber over the colour of its status, as the web', async () => {
    await show();
    const flagged = StyleSheet.flatten(screen.getByRole('button', { name: 'Câu 1, Sai, đánh dấu' }).props.style);
    expect(flagged).toMatchObject({ borderWidth: 2, borderColor: color.amber500, backgroundColor: color.red100 });
    expect(flagged.borderStyle).toBeUndefined();
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Câu 2, Đúng' }).props.style)).toMatchObject({ borderWidth: 1, borderColor: color.jade600 });
  });
});

describe('the review: sections, groups and question cards', () => {
  it('heads each section with its skill and number, each group with its number', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Nghe · Phần 1' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Đọc · Phần 2' })).toBeTruthy();
    expect(screen.getAllByRole('header', { name: 'Nhóm 1' })).toHaveLength(2);
  });

  it('a wrong mcq: status and flag in words, every option, the chosen and the right one marked, the explanation', async () => {
    await show();
    const q1 = card(1);
    expect(q1.getByRole('header', { name: 'Câu 1' })).toBeTruthy();
    expect(q1.getByText('Sai')).toBeTruthy();
    expect(q1.getByText('Đánh dấu')).toBeTruthy();
    expect(q1.getByText('Câu hỏi 1')).toBeTruthy();
    const options = within(q1.getByLabelText('Các phương án'));
    expect(options.getByLabelText('A. 苹果, Đáp án đúng')).toBeTruthy();
    expect(options.getByLabelText('B. 香蕉, Bạn chọn')).toBeTruthy();
    expect(options.getByLabelText('C. 西瓜')).toBeTruthy();
    expect(q1.getByLabelText('Bạn chọn: B. 香蕉')).toBeTruthy();
    expect(q1.getByLabelText('Đáp án đúng: A. 苹果')).toBeTruthy();
    expect(q1.getByText('Vì sao?')).toBeTruthy();
    expect(q1.getByText(EXPLANATION)).toBeTruthy();
  });

  it('a right answer is marked only as the right one; no explanation line without an explanation', async () => {
    await show({ answers: [answerRow('q1', { choice: 'a' })], review: undefined });
    const q1 = card(1);
    expect(q1.getByText('Đúng')).toBeTruthy();
    expect(q1.queryByText('Đánh dấu')).toBeNull();
    expect(q1.getByLabelText('A. 苹果, Đáp án đúng')).toBeTruthy();
    expect(q1.queryByLabelText(/, Bạn chọn$/)).toBeNull();
    expect(q1.queryByText('Vì sao?')).toBeNull();
  });

  it('the other types read the answer and the key on two lines', async () => {
    await show();
    // The status, the answer and the key all read "Đúng" here.
    expect(card(2).getAllByText('Đúng')).toHaveLength(3);
    expect(card(2).getByLabelText('Bạn chọn: Đúng')).toBeTruthy();
    expect(card(2).getByLabelText('Đáp án đúng: Đúng')).toBeTruthy();
    expect(card(2).queryByLabelText('Các phương án')).toBeNull();
    expect(card(4).getByLabelText('Bạn chọn: 我喝茶')).toBeTruthy();
    expect(card(4).getByLabelText('Đáp án đúng: 我喝茶')).toBeTruthy();
  });

  it('an unanswered question says so, and still shows the key', async () => {
    await show();
    // Once as the status, once as the answer.
    expect(card(3).getAllByText('Chưa trả lời')).toHaveLength(2);
    expect(card(3).getByLabelText('Bạn chọn: Chưa trả lời')).toBeTruthy();
    expect(card(3).getByLabelText('Đáp án đúng: 茶 / 茶水')).toBeTruthy();
  });

  it('back leads to the result of the attempt', async () => {
    await show();
    await press('button', 'Quay lại kết quả bài thi');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/result/41');
  });
});

describe('the review: pictures and sound', () => {
  it('reads the grants once for the whole screen and shows each picture with its words', async () => {
    const { api } = await show();
    expect(api.grantReads()).toHaveLength(1);
    expect(screen.getByLabelText(APPLE).props.source.uri).toMatch(signed(901));
    // No alt text in the snapshot: the web label alone.
    expect(screen.getByLabelText(GROUP_PICTURE).props.source.uri).toMatch(signed(601));
  });

  it('names a picture without words by the web label of its place: the question, or the group', async () => {
    await show({ sections: [section(1, 'reading', [group('s1-g1', [question(1, 'mcq', { image: mediaRef(901, 'image') })], { image: mediaRef(601, 'image') })])], answers: [], review: undefined });
    expect(card(1).getByLabelText('Hình ảnh câu 1').props.source.uri).toMatch(signed(901));
    expect(screen.getByLabelText('Hình ảnh của nhóm câu').props.source.uri).toMatch(signed(601));
    expect(screen.queryByLabelText('Hình ảnh của câu hỏi')).toBeNull();
  });

  it('reads no grants for a review without media', async () => {
    const { api } = await show({ sections: [section(1, 'reading', [group('s1-g1', [question(1)])])], answers: [], review: undefined });
    expect(card(1).getByLabelText('Đáp án đúng: A. 苹果')).toBeTruthy();
    expect(api.grantReads()).toHaveLength(0);
  });

  it('says a clip or a picture is loading until the grants arrive', async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const real = examServer({ status: 'submitted', sections: sections() });
    await show({ route: (call) => (isGrants(call) ? held.then(() => real.request(call.path)) : undefined) });
    expect(screen.getAllByText('Đang tải âm thanh…')).toHaveLength(2);
    expect(screen.getAllByText('Đang tải hình ảnh…')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Âm thanh câu 1' })).toBeNull();
    await act(async () => release?.());
    await settle();
    expect(screen.queryByText('Đang tải âm thanh…')).toBeNull();
    expect(screen.getByRole('button', { name: 'Âm thanh câu 1' })).toBeTruthy();
  });

  it('plays a clip on a tap, stops it on the next, and plays it again as often as asked', async () => {
    await show();
    expect(media.player.play).not.toHaveBeenCalled();
    await press('button', 'Âm thanh câu 1');
    expect(sources()).toHaveLength(1);
    expect(sources()[0]).toMatch(signed(801));
    expect(media.player.play).toHaveBeenCalledTimes(1);
    expect(state('Âm thanh câu 1')).toMatchObject({ busy: true, selected: false });
    await report({ isLoaded: true, playing: true });
    expect(state('Âm thanh câu 1')).toMatchObject({ busy: false, selected: true });

    await press('button', 'Âm thanh câu 1');
    expect(media.player.pause).toHaveBeenCalled();
    expect(state('Âm thanh câu 1')).toMatchObject({ busy: false, selected: false });

    for (const round of [2, 3, 4]) {
      await press('button', 'Âm thanh câu 1');
      await report({ isLoaded: true, playing: true });
      await report({ playing: false, didJustFinish: true });
      expect(media.player.play).toHaveBeenCalledTimes(round);
      expect(state('Âm thanh câu 1')).toMatchObject({ busy: false, selected: false });
    }
    // No speed, seek or time control (web: the browser's own player, nothing to copy).
    expect(media.player.setPlaybackRate).not.toHaveBeenCalled();
    expect(media.player.seekTo).not.toHaveBeenCalled();
  });

  it('plays one clip at a time: the clip of the group takes over from the clip of the question', async () => {
    await show();
    await press('button', 'Âm thanh câu 1');
    await report({ isLoaded: true, playing: true });
    media.player.pause.mockClear();
    await press('button', 'Âm thanh của nhóm câu');
    expect(media.player.pause).toHaveBeenCalled();
    expect(sources().at(-1)).toMatch(signed(701));
    expect(state('Âm thanh câu 1')).toMatchObject({ busy: false, selected: false });
    await report({ isLoaded: true, playing: true });
    expect(state('Âm thanh của nhóm câu')).toMatchObject({ selected: true });
    expect(state('Âm thanh câu 1')).toMatchObject({ selected: false });
  });

  it('a clip that fails gets one fresh grant and plays again; a second failure says it cannot be loaded', async () => {
    const { api } = await show();
    await press('button', 'Âm thanh câu 1');
    api.advance(301);
    await report({ error: 'HTTP 403' });
    expect(api.grantReads()).toHaveLength(2);
    expect(sources()).toHaveLength(2);
    expect(sources()[1]).toMatch(signed(801));
    expect(sources()[1]).not.toBe(sources()[0]);
    expect(media.player.play).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Không tải được âm thanh.')).toBeNull();

    await report({ error: 'HTTP 403' });
    expect(api.grantReads()).toHaveLength(2);
    expect(card(1).getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Âm thanh câu 1' })).toBeNull();
    // The other clip is still offered.
    expect(screen.getByRole('button', { name: 'Âm thanh của nhóm câu' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('a picture that fails gets one fresh grant; a second failure says it cannot be loaded', async () => {
    const { api } = await show();
    await act(async () => void fireEvent(screen.getByLabelText(APPLE), 'error'));
    await settle();
    expect(api.grantReads()).toHaveLength(2);
    expect(screen.getByLabelText(APPLE)).toBeTruthy();
    await act(async () => void fireEvent(screen.getByLabelText(APPLE), 'error'));
    await settle();
    expect(api.grantReads()).toHaveLength(2);
    expect(card(1).getByText('Không tải được hình ảnh.')).toBeTruthy();
    expect(screen.queryByLabelText(APPLE)).toBeNull();
    expect(screen.getByLabelText(GROUP_PICTURE)).toBeTruthy();
  });

  it('a clip that played from its fresh grant gets another one when that expires too', async () => {
    const { api } = await show();
    await press('button', 'Âm thanh câu 1');
    api.advance(301);
    await report({ error: 'HTTP 403' });
    expect(api.grantReads()).toHaveLength(2);
    await report({ isLoaded: true, playing: true });
    await press('button', 'Âm thanh câu 1');
    expect(state('Âm thanh câu 1')).toMatchObject({ busy: false, selected: false });

    api.advance(301);
    await press('button', 'Âm thanh câu 1');
    await report({ playing: false, error: 'HTTP 403' });
    expect(api.grantReads()).toHaveLength(3);
    expect(screen.queryByText('Không tải được âm thanh.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Âm thanh câu 1' })).toBeTruthy();
    expect(sources().at(-1)).toMatch(signed(801));
    expect(media.player.play).toHaveBeenCalledTimes(4);
    // Still one retry for each address: a failure of the newest one is final.
    await report({ error: 'HTTP 403' });
    expect(api.grantReads()).toHaveLength(3);
    expect(card(1).getByText('Không tải được âm thanh.')).toBeTruthy();
  });

  it('a clip that starts from its fresh grant and breaks again is not retried without end', async () => {
    const { api } = await show();
    await press('button', 'Âm thanh câu 1');
    await report({ error: 'HTTP 403' });
    expect(api.grantReads()).toHaveLength(2);
    await report({ isLoaded: true, playing: true });
    await report({ playing: false, error: 'stream cut' });
    expect(api.grantReads()).toHaveLength(2);
    expect(card(1).getByText('Không tải được âm thanh.')).toBeTruthy();
  });

  it('a picture that loaded from its fresh grant gets another one when it fails again', async () => {
    const { api } = await show();
    await act(async () => void fireEvent(screen.getByLabelText(APPLE), 'error'));
    await settle();
    await act(async () => void fireEvent(screen.getByLabelText(APPLE), 'load'));
    await act(async () => void fireEvent(screen.getByLabelText(APPLE), 'error'));
    await settle();
    expect(api.grantReads()).toHaveLength(3);
    expect(screen.getByLabelText(APPLE)).toBeTruthy();
    expect(screen.queryByText('Không tải được hình ảnh.')).toBeNull();
  });

  it('two media failing together share one fresh read of the grants', async () => {
    const { api } = await show();
    const [first, second] = [screen.getByLabelText(APPLE), screen.getByLabelText(GROUP_PICTURE)].map((picture) => picture.props.onError as () => void);
    // Both before the first read answers.
    await act(async () => void [first(), second()]);
    await settle();
    expect(api.grantReads()).toHaveLength(2);
  });

  it('a media the server no longer has, or a grant of another kind, cannot be loaded', async () => {
    await show({ unavailable: [801, 601] });
    expect(card(1).getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(screen.getByText('Không tải được hình ảnh.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Âm thanh câu 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Âm thanh của nhóm câu' })).toBeTruthy();
  });

  it('matches a grant by media and by kind', async () => {
    const wrongKind = { mediaId: 801, kind: 'image', url: `/api/v1/media/801/content?expires=1&signature=${'ab'.repeat(32)}`, expiresAt: '2026-12-07T02:20:00.000Z' };
    await show({
      route: (call) => (isGrants(call) ? new Response(JSON.stringify({ success: true, data: { grants: [wrongKind], unavailable: [] }, meta: { requestId: 'r', timestamp: '2026-12-07T02:15:00.000Z' } }), { status: 200 }) : undefined),
    });
    expect(card(1).getByText('Không tải được âm thanh.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Âm thanh câu 1' })).toBeNull();
  });

  it('grants that cannot be read leave every media unloaded and the answers on screen', async () => {
    const { api } = await show({}, (server) => server.failNext('network', isGrants));
    expect(screen.getAllByText('Không tải được âm thanh.')).toHaveLength(2);
    expect(screen.getAllByText('Không tải được hình ảnh.')).toHaveLength(2);
    expect(card(1).getByLabelText('Đáp án đúng: A. 苹果')).toBeTruthy();
    expect(api.grantReads()).toHaveLength(1);
  });

  it.each([
    ['the app is active again', async () => act(async () => appListeners.forEach((listener) => listener('active')))],
    ['the screen is back in view', async () => act(async () => mockBlur.focus.forEach((effect) => void effect()))],
  ])('reads grants that could not be read once more when %s', async (_name, back) => {
    const { api } = await show({}, (server) => server.failNext('network', isGrants));
    expect(screen.getAllByText('Không tải được âm thanh.')).toHaveLength(2);
    await back();
    await settle();
    expect(api.grantReads()).toHaveLength(2);
    expect(screen.queryByText('Không tải được âm thanh.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Âm thanh câu 1' })).toBeTruthy();
    expect(screen.getByLabelText(APPLE)).toBeTruthy();
    // Grants that were read are not read again by coming back.
    await back();
    await settle();
    expect(api.grantReads()).toHaveLength(2);
  });

  it.each([
    ['the screen loses focus', async () => act(async () => mockBlur.cleanup?.())],
    ['the app goes to the background', async () => act(async () => appListeners.forEach((listener) => listener('background')))],
    ['the app is no longer active', async () => act(async () => appListeners.forEach((listener) => listener('inactive')))],
  ])('stops the clip when %s', async (_name, leave) => {
    await show();
    await press('button', 'Âm thanh câu 1');
    await report({ isLoaded: true, playing: true });
    media.player.pause.mockClear();
    await leave();
    await settle();
    expect(media.player.pause).toHaveBeenCalled();
    expect(state('Âm thanh câu 1')).toMatchObject({ busy: false, selected: false });
  });

  it('stops the clip when the screen closes', async () => {
    const { view } = await show();
    await press('button', 'Âm thanh câu 1');
    await report({ isLoaded: true, playing: true });
    media.player.pause.mockClear();
    await view.unmount();
    expect(media.player.pause).toHaveBeenCalled();
  });

  it('keeps the signed addresses in memory: nothing is written to the device store or to the log', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => undefined));
    await show();
    await press('button', 'Âm thanh câu 1');
    await report({ error: 'HTTP 403' });
    await act(async () => void fireEvent(screen.getByLabelText(APPLE), 'error'));
    await settle();
    expect(sources().every((uri) => uri.includes('signature='))).toBe(true);
    expect(logs.map((log) => log.mock.calls.flat().map(String).join(' ')).join(' ')).not.toMatch(/signature=|\/content\?/);
    const written = JSON.stringify(jest.mocked(SecureStore.setItemAsync).mock.calls);
    expect(written).not.toContain('signature=');
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });
});

describe('an attempt without a review', () => {
  it('still running (409 EXAM_ATTEMPT_NOT_TERMINAL): the room takes this screen’s place and no answer is ever shown', async () => {
    const { api } = await show({ status: 'in_progress', elapsedSeconds: 60 });
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/exam/attempt/41');
    for (const leak of [/Đáp án đúng/, /Vì sao\?/, /苹果/, /Bạn chọn/, EXPLANATION]) {
      expect(screen.queryByText(leak)).toBeNull();
      expect(screen.queryByLabelText(leak)).toBeNull();
    }
    expect(screen.queryByLabelText('Tổng quan bài làm')).toBeNull();
    expect(api.reviews()).toHaveLength(1);
    expect(api.grantReads()).toHaveLength(0);
  });

  it('cancelled (409 EXAM_ATTEMPT_CLOSED): says so and leads to the intro of its test', async () => {
    const { api } = await show({ status: 'invalidated' });
    expect(screen.getByRole('header', { name: 'Không xem lại được bài thi' })).toBeTruthy();
    expect(screen.getByText('Bài thi đã bị huỷ nên không có nội dung xem lại.')).toBeTruthy();
    expect(api.reads()).toHaveLength(1);
    await press('button', 'Về màn giới thiệu đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam/11');
    await press('button', 'Quay lại danh sách đề');
    expect(router.dismissTo).toHaveBeenLastCalledWith('/exam');
  });

  it('cancelled, and the attempt cannot be read either: leads to the list', async () => {
    await show({ status: 'invalidated' }, (api) => api.failNext({ status: 500, code: 'INTERNAL_ERROR' }, (call) => call.path === '/exam/attempts/41'));
    await press('button', 'Về màn giới thiệu đề');
    expect(router.dismissTo).toHaveBeenCalledWith('/exam');
  });

  it('any other 409: "Chưa tải được bài xem lại", and "Thử lại" reads it again', async () => {
    const { api } = await show({}, (server) => server.failNext({ status: 409, code: 'EXAM_RESULT_UNAVAILABLE' }, isReview));
    expect(screen.getByRole('header', { name: 'Chưa tải được bài xem lại' })).toBeTruthy();
    expect(screen.getByText('Vui lòng thử lại sau ít phút.')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    await press('button', 'Thử lại');
    expect(api.reviews()).toHaveLength(2);
    expect(card(1).getByLabelText('Đáp án đúng: A. 苹果')).toBeTruthy();
  });

  it('an attempt that is not the learner’s (404) is not found', async () => {
    mockParams.attemptId = '77';
    await show();
    expect(screen.getByRole('header', { name: 'Không tìm thấy bài thi' })).toBeTruthy();
    expect(screen.getByText('Bài thi này không tồn tại hoặc không thuộc tài khoản của bạn.')).toBeTruthy();
    await press('button', 'Về trang học');
    expect(router.dismissTo).toHaveBeenCalledWith('/home');
  });

  it('an id that is not a number is not found, without a request', async () => {
    mockParams.attemptId = 'abc';
    const { api } = await show();
    expect(screen.getByRole('header', { name: 'Không tìm thấy bài thi' })).toBeTruthy();
    expect(api.calls).toHaveLength(0);
  });

  it('loading shows the skeleton, not an empty review', async () => {
    await show({ route: (call) => (isReview(call) ? new Promise<Response>(() => undefined) : undefined) });
    expect(screen.getByRole('progressbar', { name: 'Đang tải nội dung' })).toBeTruthy();
    expect(screen.queryByLabelText('Tổng quan bài làm')).toBeNull();
  });

  it('no network: says so, and "Thử lại" reads it again', async () => {
    const { api } = await show({}, (server) => server.failNext('network', isReview));
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    await press('button', 'Thử lại');
    expect(api.reviews()).toHaveLength(2);
    expect(screen.getByLabelText('Tổng quan bài làm')).toBeTruthy();
  });

  it('a server failure: says so, and "Thử lại" reads it again', async () => {
    const { api } = await show({}, (server) => server.failNext({ status: 500, code: 'INTERNAL_ERROR' }, isReview));
    expect(screen.getByText('Không tải được nội dung. Vui lòng thử lại.')).toBeTruthy();
    await press('button', 'Thử lại');
    expect(api.reviews()).toHaveLength(2);
  });
});

describe('Xem lại bài thi: "Hỏi AI" (M7.4d3 Pha B, chat-spec §1.3, §6.1)', () => {
  const granted = { available: true, tutorEnabled: true, used: 0, limit: 10, remaining: 10, resetsAt: '2026-12-07T17:00:00.000Z' };

  it.each([
    ['the account has no chat', { available: false }],
    ['only history is left', { available: false, hasHistory: true }],
  ])('has no such button when %s', async (_name, ai) => {
    await show({ ai });
    expect(screen.getByTestId('review-question-1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Hỏi AI/ })).toBeNull();
    expect(screen.queryByText(/Hỏi AI/)).toBeNull();
  });

  it('has one on every graded question; it opens a new conversation about that question, by ids only', async () => {
    await show({ ai: granted });
    expect(screen.getAllByRole('button', { name: /^Hỏi AI về Câu \d+$/ })).toHaveLength(5);
    await fireEvent.press(within(screen.getByTestId('review-question-4')).getByRole('button', { name: 'Hỏi AI về Câu 4' }));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/assistant/[id]', params: { id: 'new', attemptId: '41', questionKey: 'q4', n: '4' } });
  });
});
