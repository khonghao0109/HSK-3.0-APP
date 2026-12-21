/** Sổ từ (Q481; mockup mobile/saved-words.html MB-07, without "Lọc nâng cao"). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentType } from 'react';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import SavedWordsScreen from '../app/dictionary/saved';
import ProfileTab from '../app/profile';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { STATE_TEXT } from '../ui/screen-state';
import { fakeSession, profileServer } from '../../test-support/profile-fixtures';

/** Focus as expo-router runs it: the effect on focus, its cleanup on blur; `blur()` / `focus()` move the screen. */
const mockFocus = new Set<{ blur: () => void; focus: () => void }>();
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true, dismissAll: jest.fn(), canDismiss: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      let cleanup = effect();
      const entry = {
        blur: () => {
          cleanup?.();
          cleanup = undefined;
        },
        focus: () => {
          cleanup = effect();
        },
      };
      mockFocus.add(entry);
      return () => {
        mockFocus.delete(entry);
        cleanup?.();
      };
    }, [effect]),
}));
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock; push: jest.Mock } }>('expo-router');

const PATH = '/dictionary/saved-words';
const meta = { requestId: 'r', timestamp: '2026-12-12T00:00:00.000Z' };
type Word = { wordId: number; hanzi: string; pinyin: string; meaningVi: string | null; levelCode: string | null; audio: { mediaId: number; mimeType: string; duration: number } | null; savedAt: string };
const xuexi: Word = { wordId: 12, hanzi: '学习', pinyin: 'xué xí', meaningVi: 'học tập', levelCode: 'HSK1', audio: { mediaId: 7, mimeType: 'audio/mpeg', duration: 2 }, savedAt: '2026-12-10T08:30:00.000Z' };
const bare: Word = { wordId: 13, hanzi: '研究', pinyin: 'yán jiū', meaningVi: null, levelCode: 'HSK7_9', audio: null, savedAt: '2026-12-09T08:30:00.000Z' };
const filler = Array.from({ length: 23 }, (_, n): Word => ({ ...xuexi, wordId: 100 + n, hanzi: `字${n}`, pinyin: `zi${n}`, meaningVi: `chữ ${n}`, levelCode: 'HSK2', audio: null }));
/** 25 words, newest first: two pages of 20. */
let saved: Word[];

type Call = { method: string; path: string };
let calls: Call[];
let offline: boolean;
/** A test may hold a reply back: it gets the call and answers when it wants. */
let hold: ((call: Call, answer: () => Response) => Promise<Response> | undefined) | null;

/** The backend of A.5: filters, then 20 a page. */
function answer(call: Call): Response {
  const query = new URLSearchParams(call.path.split('?')[1]);
  const page = Number(query.get('page'));
  const limit = Number(query.get('limit'));
  const level = query.get('levelCode');
  const q = query.get('q');
  const items = saved.filter((word) => (!level || word.levelCode === level) && (!q || word.hanzi.includes(q) || word.pinyin.startsWith(q) || (word.meaningVi ?? '').includes(q)));
  const pagination = { page, limit, total: items.length, totalPages: Math.ceil(items.length / limit) };
  return new Response(JSON.stringify({ success: true, data: items.slice((page - 1) * limit, page * limit), meta: { ...meta, pagination } }));
}
const session = fakeSession(async (path: string, init?: RequestInit) => {
  const call = { method: init?.method ?? 'GET', path };
  calls.push(call);
  if (offline) throw new NetworkError();
  if (!path.startsWith(`${PATH}?`)) return new Response(JSON.stringify({ success: false, error: { code: 'NOT_FOUND', message: 'x' }, meta }), { status: 404 });
  return (await hold?.(call, () => answer(call))) ?? answer(call);
});
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

beforeEach(() => {
  saved = [xuexi, bare, ...filler];
  calls = [];
  offline = false;
  hold = null;
  jest.clearAllMocks();
});

const settle = () => act(async () => undefined);
const blur = async () => {
  await act(async () => mockFocus.forEach((entry) => entry.blur()));
  await settle();
};
const focus = async () => {
  await act(async () => mockFocus.forEach((entry) => entry.focus()));
  await settle();
};
async function show(Screen: ComponentType = SavedWordsScreen, given = session) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={given}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await settle();
}
const press = async (name: string | RegExp, role: 'button' | 'radio' | 'link' = 'button') => {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await settle();
};
const paths = () => calls.map((call) => call.path);
const shown = () => (screen.getByTestId('saved-list').props.data as Word[]).map((word) => word.wordId);
const endReached = () => act(async () => screen.getByTestId('saved-list').props.onEndReached());
const search = async (text: string) => {
  const box = screen.getByLabelText('Tìm trong sổ từ');
  await act(async () => void fireEvent.changeText(box, text));
  await settle();
  return box;
};
/** A held reply and the way to let it go. */
function deferred() {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { gate, release: () => act(async () => release()) };
}

describe('Sổ từ', () => {
  it('shows the count, the level chips, and each word with its pinyin, meaning, level and speaker, newest first, with no unsave button', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Sổ từ' })).toBeTruthy();
    expect(screen.getByText('25 từ')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((chip) => chip.props.accessibilityLabel)).toEqual(['Tất cả', 'HSK 1', 'HSK 2', 'HSK 3', 'HSK 4', 'HSK 5', 'HSK 6', 'HSK 7–9']);
    expect(screen.getByRole('radio', { name: 'Tất cả' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('link', { name: '学习 xué xí: học tập, HSK 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nghe phát âm 学习' })).toBeTruthy();
    // A word without a Vietnamese meaning says so, as the dictionary does; one without audio has no speaker to press.
    expect(screen.getByRole('link', { name: '研究 yán jiū: Chưa có nghĩa tiếng Việt, HSK 7–9' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nghe phát âm 研究' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Bỏ lưu|Đã lưu|Xoá/ })).toBeNull();
    expect(shown().slice(0, 3)).toEqual([12, 13, 100]);
    expect(paths()).toEqual([`${PATH}?page=1&limit=20`]);
  });

  it('hides the level badge from screen readers: the row label already says the level (mockup aria-hidden)', async () => {
    await show();
    // The chip is the only "HSK 7–9" a screen reader finds; the badge of 研究 is still drawn.
    expect(screen.getAllByText('HSK 7–9')).toHaveLength(1);
    expect(screen.getAllByText('HSK 7–9', { includeHiddenElements: true })).toHaveLength(2);
  });

  it('opens the word page from a row', async () => {
    await show();
    await press('学习 xué xí: học tập, HSK 1', 'link');
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '12' } });
  });

  it('asks the server for one level when its chip is chosen, and for all again with "Tất cả"', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await show();
    await press('HSK 7–9', 'radio');
    expect(paths().at(-1)).toBe(`${PATH}?page=1&limit=20&levelCode=HSK7_9`);
    expect(screen.getByRole('radio', { name: 'HSK 7–9' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText('1 từ')).toBeTruthy();
    expect(said).toHaveBeenLastCalledWith('1 từ');
    said.mockRestore();
    expect(shown()).toEqual([13]);
    await press('Tất cả', 'radio');
    expect(paths().at(-1)).toBe(`${PATH}?page=1&limit=20`);
    expect(screen.getByText('25 từ')).toBeTruthy();
  });

  it('searches on the server once, when the keyboard submits, keeping the level', async () => {
    await show();
    await press('HSK 1', 'radio');
    const before = calls.length;
    const box = await search('  学 ');
    await search('  学习 ');
    expect(calls).toHaveLength(before);
    await act(async () => void fireEvent(box, 'submitEditing', { nativeEvent: { text: '  学习 ' } }));
    await settle();
    expect(paths().slice(before)).toEqual([`${PATH}?page=1&limit=20&levelCode=HSK1&q=${encodeURIComponent('学习')}`]);
    expect(shown()).toEqual([12]);
  });

  it('clears the search with its button and lists every word again', async () => {
    await show();
    const box = await search('学习');
    await act(async () => void fireEvent(box, 'submitEditing', { nativeEvent: { text: '学习' } }));
    await settle();
    await press('Xoá nội dung tìm kiếm');
    expect(paths().at(-1)).toBe(`${PATH}?page=1&limit=20`);
    expect(screen.getByLabelText('Tìm trong sổ từ').props.value).toBe('');
    expect(screen.getByText('25 từ')).toBeTruthy();
  });

  it('reads the next page once when the end of the list is reached, and stops at the last page', async () => {
    await show();
    await act(async () => {
      screen.getByTestId('saved-list').props.onEndReached();
      screen.getByTestId('saved-list').props.onEndReached();
    });
    await settle();
    expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=2&limit=20`]);
    expect(shown()).toHaveLength(25);
    expect(new Set(shown()).size).toBe(25);
    await endReached();
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('says a next page failed and reads that page once more with "Thử lại"', async () => {
    await show();
    let down = true;
    hold = (call) => (down && call.path.includes('page=2') ? Promise.reject(new NetworkError()) : undefined);
    await endReached();
    await settle();
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    expect(shown()).toHaveLength(20);
    // Scrolling does not hammer a page that just failed: the button asks again.
    await endReached();
    await settle();
    expect(calls).toHaveLength(2);
    down = false;
    await press('Thử lại');
    expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=2&limit=20`, `${PATH}?page=2&limit=20`]);
    expect(shown()).toHaveLength(25);
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('says a next page the server refused failed, not that the phone is offline, and names the loading sign', async () => {
    await show();
    let release = (): void => undefined;
    hold = (call) =>
      call.path.includes('page=2')
        ? new Promise((_, reject) => {
            release = () => reject(new Error('500'));
          })
        : undefined;
    await endReached();
    expect(screen.getByLabelText(STATE_TEXT.loading)).toBeTruthy();
    release();
    await settle();
    expect(screen.getByText(STATE_TEXT.error)).toBeTruthy();
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });

  it('forgets a failed next page when the list is read again', async () => {
    await show();
    hold = (call) => (call.path.includes('page=2') ? Promise.reject(new NetworkError()) : undefined);
    await endReached();
    await settle();
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    await press('HSK 2', 'radio');
    expect(screen.queryByText(STATE_TEXT.offline)).toBeNull();
  });

  it('reads the list again when the screen comes back, so a word unsaved on its page is gone', async () => {
    await show();
    await blur();
    saved = saved.filter((word) => word.wordId !== 12);
    await focus();
    expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=1&limit=20`]);
    expect(screen.getByText('24 từ')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^学习 / })).toBeNull();
  });

  describe('coming back with more than one page read', () => {
    /** 45 words: three pages. */
    beforeEach(() => {
      saved = [xuexi, bare, ...Array.from({ length: 43 }, (_, n): Word => ({ ...bare, wordId: 100 + n, hanzi: `字${n}`, levelCode: 'HSK2' }))];
    });
    const all = () => saved.map((word) => word.wordId);

    it('keeps every row in place while the pages are read again, then goes on from the next page', async () => {
      await show();
      await endReached();
      await settle();
      expect(shown()).toEqual(all().slice(0, 40));
      const slow = deferred();
      hold = (_call, reply) => slow.gate.then(reply);
      calls = [];
      await blur();
      await focus();
      expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=2&limit=20`]);
      expect(shown()).toEqual(all().slice(0, 40));
      // A loading sign above the rows would push them down.
      expect(screen.queryByLabelText(STATE_TEXT.loading)).toBeNull();
      await slow.release();
      await settle();
      expect(shown()).toEqual(all().slice(0, 40));
      hold = null;
      calls = [];
      await endReached();
      await settle();
      expect(paths()).toEqual([`${PATH}?page=3&limit=20`]);
      expect(shown()).toEqual(all());
    });

    it('drops a word of page 2 unsaved meanwhile, with no row lost or repeated', async () => {
      await show();
      await endReached();
      await settle();
      await blur();
      expect(shown()).toContain(125);
      saved = saved.filter((word) => word.wordId !== 125);
      await focus();
      expect(shown()).toEqual(all().slice(0, 40));
      expect(shown()).not.toContain(125);
      expect(screen.getByText('44 từ')).toBeTruthy();
    });

    it('keeps the rows when the new read fails, and says so', async () => {
      await show();
      await endReached();
      await settle();
      await blur();
      offline = true;
      await focus();
      expect(shown()).toEqual(all().slice(0, 40));
      expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
      // Above the list, not in it: in its header the learner, kept far down, would not see it.
      expect(within(screen.getByTestId('saved-list')).queryByText(STATE_TEXT.offline)).toBeNull();
      offline = false;
      calls = [];
      await press('Thử lại');
      expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=2&limit=20`]);
      expect(shown()).toEqual(all().slice(0, 40));
    });

    it('reads a page that was on its way when the learner left together with the others', async () => {
      await show();
      const slow = deferred();
      hold = (_call, reply) => slow.gate.then(reply);
      await endReached();
      await blur();
      hold = null;
      calls = [];
      await focus();
      expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=2&limit=20`]);
      // The old request, still without an answer, does not hold back the next page.
      await endReached();
      await settle();
      expect(paths().at(-1)).toBe(`${PATH}?page=3&limit=20`);
      expect(shown()).toEqual(all());
      await slow.release();
      await settle();
      expect(shown()).toEqual(all());
    });

    it('reads the next page after the new read when the end was reached meanwhile (FlatList tells it once)', async () => {
      await show();
      await endReached();
      await settle();
      const slow = deferred();
      hold = (_call, reply) => slow.gate.then(reply);
      await blur();
      await focus();
      calls = [];
      await endReached();
      expect(calls).toEqual([]);
      hold = null;
      await slow.release();
      await settle();
      expect(paths()).toEqual([`${PATH}?page=3&limit=20`]);
      expect(shown()).toEqual(all());
    });

    it('remembers the end reached during the new read even with an older next page still on its way', async () => {
      await show();
      const old = deferred();
      hold = (_call, reply) => old.gate.then(reply);
      await endReached();
      await blur();
      const slow = deferred();
      hold = (_call, reply) => slow.gate.then(reply);
      await focus();
      // The footer's loading sign was for the request now dropped.
      expect(screen.queryByLabelText(STATE_TEXT.loading)).toBeNull();
      await endReached();
      hold = null;
      calls = [];
      await slow.release();
      await settle();
      expect(paths()).toEqual([`${PATH}?page=3&limit=20`]);
      expect(shown()).toEqual(all());
      await old.release();
      expect(shown()).toEqual(all());
    });

    it('reads a next page that had failed together with the others', async () => {
      await show();
      hold = (call) => (call.path.includes('page=2') ? Promise.reject(new NetworkError()) : undefined);
      await endReached();
      await settle();
      expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
      hold = null;
      calls = [];
      await blur();
      await focus();
      expect(paths()).toEqual([`${PATH}?page=1&limit=20`, `${PATH}?page=2&limit=20`]);
      expect(shown()).toEqual(all().slice(0, 40));
      expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    });

    it('starts again from the first page when the filter changes', async () => {
      await show();
      await endReached();
      await settle();
      await blur();
      await focus();
      calls = [];
      await press('HSK 2', 'radio');
      expect(paths()).toEqual([`${PATH}?page=1&limit=20&levelCode=HSK2`]);
      expect(shown()).toEqual(all().slice(2, 22));
    });
  });

  it('keeps the newer read when an older one answers last', async () => {
    await show();
    const slow = deferred();
    hold = (call, reply) => (call.path.includes('levelCode=HSK1') ? slow.gate.then(reply) : undefined);
    await press('HSK 1', 'radio');
    await press('HSK 7–9', 'radio');
    expect(shown()).toEqual([13]);
    await slow.release();
    await settle();
    expect(shown()).toEqual([13]);
    expect(screen.getByRole('radio', { name: 'HSK 7–9' }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('checks the chosen chip at once and shows a loading sign until its words arrive', async () => {
    await show();
    expect(screen.queryByLabelText(STATE_TEXT.loading)).toBeNull();
    const slow = deferred();
    hold = (call, reply) => (call.path.includes('levelCode=HSK1') ? slow.gate.then(reply) : undefined);
    await press('HSK 1', 'radio');
    expect(screen.getByRole('radio', { name: 'HSK 1' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('radio', { name: 'Tất cả' }).props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByLabelText(STATE_TEXT.loading)).toBeTruthy();
    await slow.release();
    await settle();
    expect(screen.queryByLabelText(STATE_TEXT.loading)).toBeNull();
    expect(shown()).toEqual([12]);
  });

  it('shows the loading sign while a submitted search is on its way', async () => {
    await show();
    const slow = deferred();
    hold = (call, reply) => (call.path.includes('q=') ? slow.gate.then(reply) : undefined);
    const box = await search('学习');
    await act(async () => void fireEvent(box, 'submitEditing', { nativeEvent: { text: '学习' } }));
    await settle();
    expect(screen.getByLabelText(STATE_TEXT.loading)).toBeTruthy();
    await slow.release();
    await settle();
    expect(screen.queryByLabelText(STATE_TEXT.loading)).toBeNull();
    expect(shown()).toEqual([12]);
  });

  it('stops the loading sign when the new read fails, and says so', async () => {
    await show();
    offline = true;
    await press('HSK 1', 'radio');
    expect(screen.queryByLabelText(STATE_TEXT.loading)).toBeNull();
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'HSK 1' }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('drops a next page that answers after the list was read again', async () => {
    await show();
    const slow = deferred();
    hold = (call, reply) => (call.path.includes('page=2') ? slow.gate.then(reply) : undefined);
    await endReached();
    await press('HSK 2', 'radio');
    expect(shown()).toHaveLength(20);
    await slow.release();
    await settle();
    expect(shown()).toHaveLength(20);
    expect(shown()).not.toContain(12);
  });

  it('says the book is empty and offers Tra từ', async () => {
    saved = [];
    await show();
    expect(screen.getByText('0 từ')).toBeTruthy();
    expect(screen.getByText('Sổ từ đang trống')).toBeTruthy();
    expect(screen.getByText('Lưu từ khi học hoặc tra từ để ôn lại sau.')).toBeTruthy();
    await press('Tra từ');
    expect(router.navigate).toHaveBeenCalledWith('/dictionary');
  });

  it('says nothing matches a filter, and "Xem tất cả" clears the level and the search', async () => {
    await show();
    const box = await search('学习');
    await act(async () => void fireEvent(box, 'submitEditing', { nativeEvent: { text: '学习' } }));
    await settle();
    await press('HSK 3', 'radio');
    expect(screen.getByText('Không có từ nào khớp bộ lọc này.')).toBeTruthy();
    expect(screen.queryByText('Sổ từ đang trống')).toBeNull();
    await press('Xem tất cả');
    expect(paths().at(-1)).toBe(`${PATH}?page=1&limit=20`);
    expect(screen.getByLabelText('Tìm trong sổ từ').props.value).toBe('');
    expect(screen.getByText('25 từ')).toBeTruthy();
  });

  it('shows the shared offline state with "Thử lại"', async () => {
    offline = true;
    await show();
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    offline = false;
    await press('Thử lại');
    expect(screen.getByText('25 từ')).toBeTruthy();
  });

  it('is opened from the Sổ từ row of Hồ sơ', async () => {
    await show(ProfileTab, fakeSession(profileServer().request));
    await press('Sổ từ. Các từ bạn đã lưu để ôn');
    expect(router.push).toHaveBeenCalledWith('/dictionary/saved');
  });
});
