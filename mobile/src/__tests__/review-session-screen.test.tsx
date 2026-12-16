/**
 * Phiên ôn (api.md A.7b; behaviour of web review-session.tsx; look: PO 07/12/2026 "as web" over
 * flashcards.html and review-complete.html), M7.7c Pha D.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Linking, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ReviewSessionScreen from '../app/review/session';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { media } from '../../test-support/fake-media';
import { card, fail, ok, reviewServer, session, summary } from '../../test-support/review-fixtures';

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; replace: jest.Mock; back: jest.Mock; push: jest.Mock; dismissTo: jest.Mock } }>('expo-router');

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const cards = () => [
  card(1, '学习', { audio: 31, example: '我学习中文。', wordId: 12 }),
  card(2, '学生', { pinyin: 'xue2 sheng5', vi: 'học sinh', audio: 32 }),
  card(3, '啊', { pinyin: 'a5', vi: null, en: 'ah' }),
];

beforeEach(() => {
  media.reset();
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-07T08:00:00.000Z') });
});
afterEach(() => jest.useRealTimers());

/** Lets the pending replies and effects land. */
const settle = (ms = 0) => act(() => jest.advanceTimersByTimeAsync(ms));

async function show(server: ReturnType<typeof reviewServer>, bottom = 0) {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ ...metrics, insets: { ...metrics.insets, bottom } }}>
      <SessionProvider session={{ request: server.request } as never}>
        <ReviewSessionScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
  return view;
}

const press = (name: string | RegExp) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));
const flip = () => press('Lật thẻ để xem nghĩa');
const gradeButton = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}, gặp lại sau`) });
async function grade(label: string) {
  await press(new RegExp(`^${label}, gặp lại sau`));
  await settle();
}
const counter = () => screen.getByTestId('review-counter').props.children as string;
const front = () => screen.queryByTestId('review-front');
const back = () => screen.queryByTestId('review-back');

describe('the grade bar', () => {
  it('stays above the home indicator', async () => {
    await show(reviewServer(cards()), 34);
    expect(StyleSheet.flatten(screen.getByLabelText('Bạn nhớ từ này thế nào?').props.style)).toMatchObject({ paddingBottom: 46 });
  });
});

describe('starting', () => {
  it('loads with the shared skeleton, like every other screen (MB-24)', async () => {
    await show(reviewServer(cards(), () => new Promise<Response>(() => undefined)));
    expect(screen.getByRole('progressbar', { name: 'Đang tải nội dung' })).toBeTruthy();
  });

  it('resumes the running session without creating one', async () => {
    const server = reviewServer(cards());
    await show(server);
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /review/sessions/current']);
    expect(counter()).toBe('1 / 3');
    expect(screen.getByLabelText('Tiến độ phiên ôn tập').props.accessibilityValue).toMatchObject({ text: 'Thẻ 1 trên 3' });
  });

  it('creates one with a key when none is running, then reads its cards', async () => {
    let created = false;
    const server = reviewServer(cards(), (call) => {
      if (call.path === '/review/sessions/current' && !created) return fail(404, 'REVIEW_SESSION_NOT_FOUND');
      if (call.path === '/review/sessions') created = true;
      return undefined;
    });
    await show(server);
    expect(server.creates()).toHaveLength(1);
    expect(server.creates()[0]!.body).toEqual({});
    expect(server.creates()[0]!.key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(counter()).toBe('1 / 3');
  });

  it.each([
    ['REVIEW_NOTHING_DUE', 'Không có thẻ đến hạn', 'Lưu thêm từ khi học hoặc tra từ, thẻ sẽ đến hạn để ôn.'],
    ['REVIEW_DAILY_LIMIT_REACHED', 'Bạn đã ôn đủ số thẻ hôm nay', 'Thẻ còn lại sẽ chờ đến ngày mai. Đổi số thẻ mỗi ngày trong Cài đặt ôn tập.'],
  ])('shows the %s screen', async (code, title, text) => {
    const server = reviewServer(cards(), (call) =>
      call.path === '/review/sessions/current' ? fail(404, 'REVIEW_SESSION_NOT_FOUND') : call.path === '/review/sessions' ? fail(409, code) : undefined,
    );
    await show(server);
    expect(screen.getByRole('header', { name: title })).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(front()).toBeNull();
  });

  it('leads from nothing due to the dictionary and the path', async () => {
    const server = reviewServer([], (call) =>
      call.path === '/review/sessions/current' ? fail(404, 'REVIEW_SESSION_NOT_FOUND') : call.path === '/review/sessions' ? fail(409, 'REVIEW_NOTHING_DUE') : undefined,
    );
    await show(server);
    await press('Tra từ');
    expect(router.replace).toHaveBeenLastCalledWith('/dictionary');
    await press('Lộ trình học');
    expect(router.replace).toHaveBeenLastCalledWith('/learn');
  });

  it('offers the settings and the way back when today’s limit is used up', async () => {
    const server = reviewServer(cards(), (call) => {
      if (call.path === '/review/sessions/current') return fail(404, 'REVIEW_SESSION_NOT_FOUND');
      if (call.path === '/review/sessions') return fail(409, 'REVIEW_DAILY_LIMIT_REACHED');
      if (call.path === '/review/preferences') return ok({ dailyCardLimit: 10, levelCodes: [], levels: [] });
      return undefined;
    });
    await show(server);
    await press('Về Ôn tập');
    // The overview is under the session: go back to it, not onto a second one.
    expect(router.dismissTo).toHaveBeenCalledWith('/review');
    expect(router.replace).not.toHaveBeenCalledWith('/review');
    await act(async () => void fireEvent.press(screen.getAllByRole('button', { name: 'Cài đặt ôn tập' }).at(-1)!));
    await settle();
    expect(screen.getByText('Số thẻ mỗi ngày')).toBeTruthy();
  });

  it('keeps one create key through "Thử lại" after a failed start', async () => {
    let broken = true;
    const server = reviewServer(cards(), (call) => {
      if (call.path === '/review/sessions/current' && server.creates().length < 2) return fail(404, 'REVIEW_SESSION_NOT_FOUND');
      if (call.path === '/review/sessions' && broken) return new NetworkError();
      return undefined;
    });
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await show(server);
    expect(screen.getByText('Chưa tải được phiên ôn')).toBeTruthy();
    expect(said).toHaveBeenCalledWith('Chưa tải được phiên ôn. Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.');
    broken = false;
    await press('Thử lại');
    await settle();
    expect(server.creates()).toHaveLength(2);
    expect(server.creates()[1]!.key).toBe(server.creates()[0]!.key);
    expect(counter()).toBe('1 / 3');
  });

  it('completes at once a session that has no card left', async () => {
    const server = reviewServer([]);
    await show(server);
    expect(server.completes()).toHaveLength(1);
    expect(screen.getByText('Đã hoàn thành phiên ôn tập')).toBeTruthy();
  });
});

describe('a card (PO 07/12: as the web)', () => {
  it('shows only the Han characters on the front, each in its own square, read as one word', async () => {
    await show(reviewServer(cards()));
    expect(screen.getByLabelText('学习')).toBeTruthy();
    expect(screen.getAllByTestId('tzg-cell', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText(/xuéxí/)).toBeNull();
    expect(screen.queryByText('học tập')).toBeNull();
    expect(screen.getByText('Chạm vào thẻ để lật mặt sau')).toBeTruthy();
    expect(back()).toBeNull();
  });

  it('flips to the meaning, the word with its pinyin and the example, and flips back', async () => {
    await show(reviewServer(cards()));
    await flip();
    expect(screen.getByText('học tập')).toBeTruthy();
    expect(screen.getByText('学习 · xuéxí')).toBeTruthy();
    expect(screen.getByText('我学习中文。')).toBeTruthy();
    expect(front()).toBeNull();
    await press('Lật lại mặt trước');
    expect(front()).toBeTruthy();
  });

  it('cannot be graded from the front (Q266), and shows when each grade brings it back', async () => {
    const server = reviewServer(cards());
    await show(server);
    expect(gradeButton('Tốt').props.accessibilityState).toMatchObject({ disabled: true });
    await grade('Tốt');
    expect(server.grades()).toHaveLength(0);
    await flip();
    expect(['Chưa nhớ', 'Khó', 'Tốt', 'Dễ'].map((label) => gradeButton(label).props.accessibilityLabel)).toEqual([
      'Chưa nhớ, gặp lại sau 1 phút',
      'Khó, gặp lại sau 6 phút',
      'Tốt, gặp lại sau 1 ngày',
      'Dễ, gặp lại sau 4 ngày',
    ]);
    expect(gradeButton('Tốt').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('credits CC-CEDICT under an English meaning (Q196)', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockImplementation(async () => undefined);
    await show(reviewServer([cards()[2]!]));
    await flip();
    expect(screen.getByText('ah')).toBeTruthy();
    expect(screen.getByText('Nghĩa tiếng Anh:')).toBeTruthy();
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: 'CC-CEDICT' })));
    expect(open).toHaveBeenCalledWith('https://www.mdbg.net/chinese/dictionary?page=cc-cedict');
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: 'CC BY-SA 4.0' })));
    expect(open).toHaveBeenCalledWith('https://creativecommons.org/licenses/by-sa/4.0/');
  });

  it('opens the word page of the card', async () => {
    await show(reviewServer(cards()));
    await flip();
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: 'Xem chi tiết 学习' })));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '12' } });
  });
});

describe('grading', () => {
  it('sends the card, the grade and the time on it, then shows the next card face up front', async () => {
    const server = reviewServer(cards());
    await show(server);
    await settle(2_500);
    await flip();
    await grade('Tốt');
    expect(server.grades()).toHaveLength(1);
    expect(server.grades()[0]!.path).toBe('/review/sessions/41/reviews');
    expect(server.grades()[0]!.body).toEqual({ cardId: 1, grade: 'good', durationMs: 2500 });
    expect(server.grades()[0]!.key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(counter()).toBe('2 / 3');
    expect(screen.getByLabelText('学生')).toBeTruthy();
    expect(back()).toBeNull();
  });

  it('sends one request however fast the buttons are pressed', async () => {
    let answer: (reply: Response) => void = () => undefined;
    const server = reviewServer(cards(), (call) => (call.path.endsWith('/reviews') ? new Promise<Response>((resolve) => (answer = resolve)) : undefined));
    await show(server);
    await flip();
    const good = gradeButton('Tốt');
    const easy = gradeButton('Dễ');
    await act(async () => {
      fireEvent.press(good);
      fireEvent.press(good);
      fireEvent.press(easy);
    });
    expect(server.grades()).toHaveLength(1);
    expect(gradeButton('Dễ').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => answer(ok({ replayed: false, cardId: 1, grade: 'good', next: card(1, 'x').preview.good, session: { reviewedCount: 1, plannedCount: 3 } }, 201)));
    await settle();
    expect(server.grades()).toHaveLength(1);
    expect(counter()).toBe('2 / 3');
  });

  it('keeps the card offline, retrying with the same key and body, and again on "Thử lại"', async () => {
    let online = false;
    const server = reviewServer(cards(), (call) => (call.path.endsWith('/reviews') && !online ? new NetworkError() : undefined));
    await show(server);
    await flip();
    await grade('Khó');
    await settle(400 + 800 + 1200);
    expect(server.grades()).toHaveLength(4);
    expect(screen.getByText('Chưa lưu được kết quả. Kiểm tra kết nối rồi thử lại.')).toBeTruthy();
    expect(counter()).toBe('1 / 3');
    expect(back()).toBeTruthy();
    await settle(20_000);
    online = true;
    await press('Thử lại');
    await settle();
    expect(server.grades()).toHaveLength(5);
    expect(new Set(server.grades().map((call) => call.key)).size).toBe(1);
    // The server compares the body of a replayed key: the time on the card must not grow.
    expect(new Set(server.grades().map((call) => JSON.stringify(call.body))).size).toBe(1);
    expect(counter()).toBe('2 / 3');
  });

  it('uses a new key when another grade is chosen after a failure', async () => {
    let online = false;
    const server = reviewServer(cards(), (call) => (call.path.endsWith('/reviews') && !online ? fail(429, 'TOO_MANY_REQUESTS') : undefined));
    await show(server);
    await flip();
    await grade('Khó');
    expect(server.grades()).toHaveLength(1);
    online = true;
    await grade('Dễ');
    expect(server.grades()[1]!.key).not.toBe(server.grades()[0]!.key);
    expect(server.grades()[1]!.body).toMatchObject({ grade: 'easy' });
  });

  it.each(['REVIEW_CARD_ALREADY_REVIEWED', 'REVIEW_CARD_UNAVAILABLE'])('passes a card the server answers %s for', async (code) => {
    const server = reviewServer(cards(), (call) => (call.path.endsWith('/reviews') ? fail(409, code) : undefined));
    await show(server);
    await flip();
    await grade('Tốt');
    expect(screen.getByLabelText('学生')).toBeTruthy();
    expect(screen.queryByText('Chưa lưu được kết quả. Kiểm tra kết nối rồi thử lại.')).toBeNull();
  });

  it('says the session expired, stops the sound and starts a new one with a new key', async () => {
    let expired = true;
    const server = reviewServer(cards(), (call) => {
      // No session at first (one is created), and none again after the expiry until the second create.
      if (call.path === '/review/sessions/current' && server.creates().length < (server.grades().length ? 2 : 1)) return fail(404, 'REVIEW_SESSION_NOT_FOUND');
      if (call.path.endsWith('/reviews') && expired) return fail(409, 'REVIEW_SESSION_EXPIRED');
      return undefined;
    });
    await show(server);
    await flip();
    media.player.pause.mockClear();
    await grade('Tốt');
    expect(screen.getByRole('header', { name: 'Phiên ôn đã hết hạn' })).toBeTruthy();
    expect(media.player.pause).toHaveBeenCalled();
    expired = false;
    await press('Bắt đầu phiên mới');
    await settle();
    expect(server.creates()).toHaveLength(2);
    expect(server.creates()[1]!.key).not.toBe(server.creates()[0]!.key);
    expect(counter()).toBe('1 / 3');
  });

  it('cannot resend an unsent grade from the front face: "Thử lại" says so', async () => {
    const server = reviewServer(cards(), (call) => (call.path.endsWith('/reviews') ? fail(429, 'TOO_MANY_REQUESTS') : undefined));
    await show(server);
    await flip();
    await grade('Khó');
    expect(screen.getByRole('button', { name: 'Thử lại' }).props.accessibilityState).toMatchObject({ disabled: false });
    await press('Lật lại mặt trước');
    expect(screen.getByRole('button', { name: 'Thử lại' }).props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe('the sound of a card (Q364)', () => {
  it('plays only when asked, through a media grant', async () => {
    const server = reviewServer(cards());
    await show(server);
    expect(media.player.play).not.toHaveBeenCalled();
    await press('Nghe phát âm 学习');
    await settle();
    expect(server.calls.some((call) => call.path === '/media/31/access')).toBe(true);
    expect(media.player.play).toHaveBeenCalled();
  });

  it('stops when the next card comes, and a grant that arrives late does not play', async () => {
    let grant: (reply: Response) => void = () => undefined;
    const server = reviewServer(cards(), (call) => (call.path === '/media/31/access' ? new Promise<Response>((resolve) => (grant = resolve)) : undefined));
    await show(server);
    await press('Nghe phát âm 学习');
    await flip();
    media.player.pause.mockClear();
    await grade('Tốt');
    expect(media.player.pause).toHaveBeenCalled();
    await act(async () => grant(ok({ url: '/api/v1/media/31/content?token=t', expiresAt: '2026-12-07T00:00:00.000Z' })));
    await settle();
    expect(media.player.play).not.toHaveBeenCalled();
  });

  it('is on the front only, and only for a word with audio', async () => {
    await show(reviewServer(cards()));
    await flip();
    expect(screen.queryByRole('button', { name: 'Nghe phát âm 学习' })).toBeNull();
    await grade('Tốt');
    await flip();
    await grade('Tốt');
    expect(screen.getByLabelText('啊')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Nghe phát âm/ })).toBeNull();
  });
});

describe('the end of a session', () => {
  async function finishAll(server: ReturnType<typeof reviewServer>) {
    await show(server);
    for (const label of ['Chưa nhớ', 'Tốt', 'Dễ']) {
      await flip();
      await grade(label);
    }
  }

  it('completes after the last card and shows the numbers and the forgotten words', async () => {
    const server = reviewServer(cards());
    await finishAll(server);
    expect(server.completes()).toHaveLength(1);
    expect(server.completes()[0]!.path).toBe('/review/sessions/41/complete');
    expect(screen.getByText('Đã hoàn thành phiên ôn tập')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Ôn tập hôm nay' })).toBeTruthy();
    expect(['Thẻ đã ôn: 3 thẻ', 'Nhớ: 2 thẻ', 'Chưa nhớ: 1 thẻ'].map((name) => !!screen.getByLabelText(name))).toEqual([true, true, true]);
    expect(screen.getByText('Tỷ lệ ghi nhớ 67% · Thời gian 2 phút 5 giây')).toBeTruthy();
    expect(screen.getByRole('header', { name: '1 thẻ chưa nhớ' })).toBeTruthy();
    expect(screen.getByLabelText('学习, xuéxí · học tập')).toBeTruthy();
    expect(screen.getByText('Phiên ôn không cộng XP hay huy hiệu. Thẻ chưa nhớ sẽ quay lại sớm hơn.')).toBeTruthy();
    await press('Về Ôn tập');
    // The overview is under the session: go back to it, not onto a second one.
    expect(router.dismissTo).toHaveBeenCalledWith('/review');
    expect(router.replace).not.toHaveBeenCalledWith('/review');
  });

  it('reviews the forgotten cards again from the finished session, without asking for a current one first (Q278)', async () => {
    const server = reviewServer(cards());
    await finishAll(server);
    const before = server.calls.length;
    await press('Ôn lại thẻ chưa nhớ');
    await settle();
    expect(server.calls[before]).toMatchObject({ method: 'POST', path: '/review/sessions', body: { retrySessionId: 41 } });
    expect(server.creates()).toHaveLength(1);
  });

  it('has no retry button when nothing was forgotten', async () => {
    const server = reviewServer([], (call) =>
      call.path.endsWith('/complete') ? ok({ session: session({ status: 'completed' }), summary: summary({ again: 0, forgot: 0, retentionPercent: 100 }) }) : undefined,
    );
    await show(server);
    expect(screen.getByText('Đã hoàn thành phiên ôn tập')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ôn lại thẻ chưa nhớ' })).toBeNull();
  });

  it('shows no grade button while the last card is being completed, and retries a failed completion', async () => {
    let answer: (reply: Response | Promise<Response>) => void = () => undefined;
    let held = true;
    const server = reviewServer([cards()[0]!], (call) => (call.path.endsWith('/complete') && held ? new Promise<Response>((resolve) => (answer = resolve)) : undefined));
    await show(server);
    await flip();
    await grade('Tốt');
    expect(screen.queryByRole('button', { name: /gặp lại sau/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lật thẻ để xem nghĩa' })).toBeNull();
    await act(async () => answer(fail(500, 'INTERNAL_ERROR')));
    await settle();
    expect(screen.getByText('Chưa tải được phiên ôn')).toBeTruthy();
    held = false;
    await press('Thử lại');
    await settle();
    expect(server.completes()).toHaveLength(2);
    expect(screen.getByText('Đã hoàn thành phiên ôn tập')).toBeTruthy();
  });

  it('can be ended early, after asking', async () => {
    const server = reviewServer(cards());
    await show(server);
    await press('Kết thúc phiên');
    expect(screen.getByText('Kết thúc phiên ôn bây giờ? Thẻ chưa chấm vẫn còn đến hạn.')).toBeTruthy();
    await press('Tiếp tục ôn');
    expect(server.completes()).toHaveLength(0);
    await press('Kết thúc phiên');
    await act(async () => void fireEvent.press(screen.getByTestId('end-confirm')));
    await settle();
    expect(server.completes()).toHaveLength(1);
  });
});

describe('the settings over a session', () => {
  const prefs = { dailyCardLimit: 20, levelCodes: [], levels: [] };
  const openSettings = async () => {
    await act(async () => void fireEvent.press(screen.getAllByRole('button', { name: 'Cài đặt ôn tập' })[0]!));
    await settle();
  };

  it('starts a due session after a retry that had nothing left, once the settings are saved', async () => {
    const server = reviewServer(cards(), (call) => {
      if (call.path === '/review/preferences') return ok(prefs);
      if (call.path === '/review/sessions' && (call.body as { retrySessionId?: number }).retrySessionId) return fail(409, 'REVIEW_NOTHING_DUE');
      return undefined;
    });
    await show(server);
    for (const label of ['Chưa nhớ', 'Tốt', 'Dễ']) {
      await flip();
      await grade(label);
    }
    await press('Ôn lại thẻ chưa nhớ');
    await settle();
    expect(screen.getByRole('header', { name: 'Không có thẻ đến hạn' })).toBeTruthy();
    await openSettings();
    const before = server.calls.length;
    await press('Lưu cài đặt');
    await settle();
    const after = server.calls.slice(before).filter((call) => call.path.startsWith('/review/sessions'));
    expect(after.some((call) => (call.body as { retrySessionId?: number } | undefined)?.retrySessionId)).toBe(false);
    expect(after.map((call) => call.path)).toContain('/review/sessions/current');
  });

  it('does not come back by itself over the next session after it was left open at the end', async () => {
    let answer: () => void = () => undefined;
    const server = reviewServer([cards()[0]!], (call) => {
      if (call.path === '/review/preferences') return ok(prefs);
      if (call.path.endsWith('/reviews')) {
        return new Promise<Response>((resolve) => {
          answer = () => resolve(ok({ replayed: false, cardId: 1, grade: 'again', next: card(1, 'x').preview.again, session: { reviewedCount: 1, plannedCount: 1 } }, 201));
        });
      }
      return undefined;
    });
    await show(server);
    await flip();
    await press(/^Chưa nhớ, gặp lại sau/);
    await openSettings();
    expect(screen.getByText('Số thẻ mỗi ngày')).toBeTruthy();
    await act(async () => answer());
    await settle();
    await press('Ôn lại thẻ chưa nhớ');
    await settle();
    expect(screen.queryByText('Số thẻ mỗi ngày')).toBeNull();
  });

  it('gets out of the way of the consent screen', async () => {
    const server = reviewServer(cards(), (call) => (call.path === '/review/preferences' ? fail(403, 'CONSENT_REQUIRED') : undefined));
    await show(server);
    await openSettings();
    expect(router.push).toHaveBeenCalledWith('/consent');
    expect(screen.queryByText('Số thẻ mỗi ngày')).toBeNull();
  });
});

describe('leaving and coming back', () => {
  it('closes without a request, and resumes the same session with the cards left', async () => {
    const server = reviewServer(cards());
    const view = await show(server);
    await flip();
    await grade('Tốt');
    const sent = server.calls.length;
    await press('Đóng phiên ôn tập');
    expect(router.back).toHaveBeenCalled();
    expect(server.calls).toHaveLength(sent);
    await act(async () => void view.unmount());
    await show(server);
    expect(server.creates()).toHaveLength(0);
    expect(counter()).toBe('2 / 3');
    expect(screen.getByLabelText('学生')).toBeTruthy();
  });
});
