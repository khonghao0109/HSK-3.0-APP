/** Danh sách hội thoại (M7.4d3 Pha A): mockup assistant-list.html, chat-spec §1.3, §6. */
// Before the library: this file unmounts by itself, see afterEach.
import '@testing-library/react-native/dont-cleanup-after-each';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AssistantListScreen from '../app/assistant/index';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { aiServer, CONVERSATIONS, fail, ok, STATUS, type AiCall } from '../../test-support/ai-fixtures';

const mockFocusEffects: (() => void)[] = [];
let mockParams: { gone?: string } = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => true, canGoBack: () => true },
    useFocusEffect: (effect: () => void) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        effect();
      }, [effect]),
    useCanGoBack: () => true,
    useLocalSearchParams: () => mockParams,
  };
});

let consoleSpies: jest.SpyInstance[];
beforeEach(() => {
  jest.clearAllMocks();
  mockFocusEffects.length = 0;
  mockParams = {};
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => jest.spyOn(console, method).mockImplementation(() => undefined));
});
afterEach(async () => {
  // The list batches its re-render on a 50 ms timer (VirtualizedList), which its unmount clears. The automatic cleanup
  // first waits a macrotask outside act, and on a loaded machine that timer fired there: an act warning (gate 21/12).
  // So the screen is unmounted here, inside act, before anything waits.
  await cleanup();
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flush = () => act(async () => undefined);
const show = async (server: ReturnType<typeof aiServer>) => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={server.session}>
        <AssistantListScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
  await flush();
};

const made = (id: number, createdAt = new Date().toISOString(), over: object = {}) => ({ id, kind: 'assistant', createdAt, title: `Câu hỏi ${id}`, preview: `Trả lời ${id}`, ...over });
const messageReads = (server: ReturnType<typeof aiServer>) => server.calls.filter((call) => call.path.includes('/messages'));
/** Two conversations of today, then (after cursor 8) one more. */
const twoPages = (call: AiCall) => {
  if (call.method !== 'GET') return undefined;
  if (call.path === `${CONVERSATIONS}?limit=20`) return ok({ items: [made(9), made(8)], nextCursor: 8 });
  if (call.path === `${CONVERSATIONS}?limit=20&cursor=8`) return ok({ items: [made(7)], nextCursor: null });
  return undefined;
};

describe('Trợ lý AI, locked for an account the chat is not open to (Q560)', () => {
  it.each([
    ['`available: false`', () => ok({ available: false })],
    ['`available: false` with history left', () => ok({ available: false, hasHistory: true })],
  ])('with %s: what it is, its chat dimmed and closed, the sentence read once; nothing else is read or sent', async (_name, reply) => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const server = aiServer((call) => (call.path === STATUS ? reply() : undefined));
    await show(server);
    expect(screen.getByRole('header', { name: 'Trợ lý AI' })).toBeTruthy();
    expect(screen.getByText('Đang thử nghiệm')).toBeTruthy();
    expect(screen.getByText('Trợ lý dùng AI và nguồn bài học Hán Lộ để trả lời.')).toBeTruthy();
    expect(screen.getByText('Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.')).toBeTruthy();
    const input = screen.getByLabelText('Câu hỏi cho trợ lý');
    expect(input.props.editable).toBe(false);
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeDisabled();
    expect(StyleSheet.flatten(screen.getByTestId('assistant-locked-chat').props.style).opacity).toBe(0.5);
    // Nothing of the list: no new conversation, no row.
    expect(screen.queryByRole('button', { name: 'Cuộc trò chuyện mới' })).toBeNull();
    expect(announce.mock.calls).toEqual([['Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.']]);
    // The status only: no conversation read, no chat sent, nothing written.
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([`GET ${STATUS}`]);
    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại Trang chủ' }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('a status that cannot be read: the error with "Thử lại", not the locked page; nothing else is read', async () => {
    let broken = true;
    const server = aiServer((call) => (call.path === STATUS && broken ? fail(500, 'INTERNAL_ERROR') : undefined));
    await show(server);
    expect(screen.getByTestId('screen-state')).toBeTruthy();
    expect(screen.queryByText('Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.')).toBeNull();
    expect(server.calls.map((call) => call.path)).toEqual([STATUS]);
    broken = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await flush();
    await flush();
    expect(screen.getByRole('header', { name: 'Trợ lý AI' })).toBeTruthy();
    expect(screen.getByText('Chưa có cuộc trò chuyện nào')).toBeTruthy();
  });
});

describe('Danh sách hội thoại', () => {
  it('with no conversation: the empty state, and both ways to a new one', async () => {
    await show(aiServer());
    expect(screen.getByRole('header', { name: 'Trợ lý AI' })).toBeTruthy();
    expect(screen.getByText('Chưa có cuộc trò chuyện nào')).toBeTruthy();
    expect(screen.getByText('Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.')).toBeTruthy();
    // The mockup's search box has no route behind it.
    expect(screen.queryByPlaceholderText('Tìm cuộc trò chuyện')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Đặt câu hỏi đầu tiên' }));
    for (const button of screen.getAllByRole('button', { name: 'Cuộc trò chuyện mới' })) await fireEvent.press(button);
    expect((router.navigate as jest.Mock).mock.calls).toEqual([['/assistant/new'], ['/assistant/new'], ['/assistant/new']]);
  });

  it('shows each conversation with its title, its preview and time, under its day, from the one read of the list; a row opens it', async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const server = aiServer((call) => (call.path === `${CONVERSATIONS}?limit=20` ? ok({ items: [made(9), made(8, yesterday)], nextCursor: null }) : twoPages(call)));
    await show(server);
    expect(screen.getByText('Hôm nay')).toBeTruthy();
    expect(screen.getByText('7 ngày qua')).toBeTruthy();
    expect(screen.getByText('Câu hỏi 9')).toBeTruthy();
    expect(screen.getByText('Trả lời 9')).toBeTruthy();
    expect(screen.getByText('Hôm qua')).toBeTruthy();
    expect(screen.queryByText('Chưa có cuộc trò chuyện nào')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Câu hỏi 8/ }));
    expect(router.navigate).toHaveBeenCalledWith('/assistant/8');
    // Pha D: the list is one request; no row reads its messages.
    expect(messageReads(server)).toEqual([]);
    expect(server.calls.filter((call) => call.path.startsWith(CONVERSATIONS))).toHaveLength(1);
  });

  it.each([
    ['`title: null` (no message yet)', { title: null, preview: null }],
    ['no `title` and no `preview` in the reply', { title: undefined, preview: undefined }],
  ])('a conversation with %s is a row without content that still opens it; the list is not an error', async (_name, over) => {
    const server = aiServer((call) => (call.path === `${CONVERSATIONS}?limit=20` ? ok({ items: [made(9, undefined, over), made(8)], nextCursor: null }) : undefined));
    await show(server);
    expect(screen.getByText('Câu hỏi 8')).toBeTruthy();
    const row = within(screen.getByTestId('assistant-row-9'));
    expect(row.queryByText('Trả lời 9')).toBeNull();
    await fireEvent.press(row.getByRole('button', { name: /^Cuộc trò chuyện mới/ }));
    expect(router.navigate).toHaveBeenCalledWith('/assistant/9');
    expect(messageReads(server)).toEqual([]);
  });

  it('shows a title and a preview as plain text, each cut to its lines', async () => {
    const title = '<b>**Đậm**</b> https://example.test';
    await show(aiServer((call) => (call.path === `${CONVERSATIONS}?limit=20` ? ok({ items: [made(9, undefined, { title, preview: '# Tiêu đề\n- mục' })], nextCursor: null }) : undefined)));
    expect(screen.getByText(title).props.numberOfLines).toBe(1);
    expect(screen.getByText('# Tiêu đề\n- mục').props.numberOfLines).toBe(2);
  });

  it('reads the next page when the end of the list is reached, once', async () => {
    const server = aiServer(twoPages);
    await show(server);
    expect(screen.queryByText('Câu hỏi 7')).toBeNull();
    const list = screen.getByTestId('assistant-list');
    await act(async () => {
      list.props.onEndReached();
      list.props.onEndReached();
    });
    await waitFor(() => expect(screen.getByText('Câu hỏi 7')).toBeTruthy());
    await act(async () => list.props.onEndReached());
    expect(server.calls.filter((call) => call.path.startsWith(`${CONVERSATIONS}?`)).map((call) => call.path)).toEqual([`${CONVERSATIONS}?limit=20`, `${CONVERSATIONS}?limit=20&cursor=8`]);
  });

  it('says so when it is reached from a conversation that no longer exists (A3)', async () => {
    mockParams = { gone: '1' };
    await show(aiServer(twoPages));
    expect(screen.getByRole('alert')).toHaveTextContent('Cuộc trò chuyện này không còn nữa.');
  });

  it('marks roleplay, coach and "Hỏi AI" conversations with a small label; a plain one has none (B6)', async () => {
    const kinds = ['assistant', 'roleplay', 'coach', 'explain'].map((kind, index) => ({ ...made(9 - index), kind }));
    await show(aiServer((call) => (call.path === `${CONVERSATIONS}?limit=20` ? ok({ items: kinds, nextCursor: null }) : twoPages(call))));
    expect(within(screen.getByTestId('assistant-row-8')).getByText('Nhập vai')).toBeTruthy();
    expect(within(screen.getByTestId('assistant-row-7')).getByText('Nhận xét')).toBeTruthy();
    expect(within(screen.getByTestId('assistant-row-6')).getByText('Hỏi AI')).toBeTruthy();
    expect(within(screen.getByTestId('assistant-row-9')).queryByText(/Nhập vai|Nhận xét|Hỏi AI/)).toBeNull();
  });

  it('drops the "không còn nữa" sentence once the learner opens a conversation', async () => {
    mockParams = { gone: '1' };
    await show(aiServer(twoPages));
    await fireEvent.press(screen.getByRole('button', { name: /^Câu hỏi 8/ }));
    expect(router.setParams).toHaveBeenCalledWith({ gone: undefined });
  });

  it('reads the list again when the screen comes back', async () => {
    const server = aiServer(twoPages);
    await show(server);
    await act(async () => mockFocusEffects.at(-1)?.());
    await flush();
    expect(server.calls.filter((call) => call.path === `${CONVERSATIONS}?limit=20`)).toHaveLength(2);
  });

  it('says so when the list cannot be read, and reads it again on "Thử lại"', async () => {
    let lost = true;
    const server = aiServer((call) => (lost && call.path.startsWith(CONVERSATIONS) ? new NetworkError() : twoPages(call)));
    await show(server);
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Câu hỏi 9')).toBeTruthy());
  });
});

describe('Danh sách hội thoại: deleting one asks first', () => {
  const dialog = () => within(screen.getByTestId('assistant-delete-dialog'));
  const openDialog = async (id: number) => {
    await fireEvent.press(within(screen.getByTestId(`assistant-row-${id}`)).getByRole('button', { name: 'Xoá cuộc trò chuyện' }));
  };

  it('sends nothing until the dialog is confirmed; "Huỷ" sends nothing', async () => {
    const server = aiServer(twoPages);
    await show(server);
    await openDialog(9);
    expect(dialog().getByRole('header', { name: 'Xoá cuộc trò chuyện này?' })).toBeTruthy();
    expect(dialog().getByText('Toàn bộ tin nhắn trong cuộc trò chuyện sẽ bị xoá vĩnh viễn.')).toBeTruthy();
    expect(server.calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
    await fireEvent.press(dialog().getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByTestId('assistant-delete-dialog')).toBeNull();
    expect(server.calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
    expect(screen.getByText('Câu hỏi 9')).toBeTruthy();
  });

  it('"Xoá" deletes that conversation only, once, and takes its row away', async () => {
    const server = aiServer(twoPages);
    await show(server);
    await openDialog(9);
    const confirm = dialog().getByRole('button', { name: 'Xoá' });
    await fireEvent.press(confirm);
    await flush();
    expect(server.calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([`${CONVERSATIONS}/9`]);
    expect(screen.queryByTestId('assistant-delete-dialog')).toBeNull();
    expect(screen.queryByText('Câu hỏi 9')).toBeNull();
    expect(screen.getByText('Câu hỏi 8')).toBeTruthy();
  });

  it('keeps the row and says so when the delete fails', async () => {
    const server = aiServer((call) => (call.method === 'DELETE' ? fail(500, 'INTERNAL_ERROR') : twoPages(call)));
    await show(server);
    await openDialog(9);
    await fireEvent.press(dialog().getByRole('button', { name: 'Xoá' }));
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent('Chưa xoá được. Thử lại sau ít phút.');
    expect(screen.getByText('Câu hỏi 9')).toBeTruthy();
  });
});

describe('Danh sách hội thoại: large text (M7.7d Pha A, E1)', () => {
  const window = Dimensions.get('window');
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale } }));
  afterEach(() => act(async () => Dimensions.set({ window })));
  const listOf = () => aiServer((call) => (call.path === `${CONVERSATIONS}?limit=20` ? ok({ items: [made(9, undefined, { title: 'Thanh 3 đọc thế nào cho đúng?' })], nextCursor: null }) : undefined));
  const top = () => StyleSheet.flatten(screen.getByTestId('assistant-row-top-9').props.style);

  it('keeps the title and the time on one line at the normal size, as the mockup', async () => {
    await textSize(1);
    await show(listOf());
    expect(top().flexDirection).toBe('row');
    expect(screen.getByText('Thanh 3 đọc thế nào cho đúng?').props.numberOfLines).toBe(1);
  });

  it('puts the time under the title, which gets two lines, when the text is large', async () => {
    await textSize(2.35);
    await show(listOf());
    expect(top().flexDirection).toBe('column');
    expect(screen.getByText('Thanh 3 đọc thế nào cho đúng?').props.numberOfLines).toBe(2);
  });
});
