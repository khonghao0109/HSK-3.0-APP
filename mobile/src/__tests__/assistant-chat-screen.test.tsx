/** Ô chat AI (M7.4d3 Pha A): mockup assistant.html + assistant-states.html, chat-spec §1.3, §4, §5, §6.1. */
// Before the library: this file unmounts by itself, see afterEach.
import '@testing-library/react-native/dont-cleanup-after-each';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useChat } from '../ai/use-chat';
import AssistantChatScreen from '../app/assistant/[id]';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { aiServer, answerEvents, available, CHAT, fail, failWith, historyPage, message, messagesPath, ok, sse, sseAnswer, STATUS, type AiCall } from '../../test-support/ai-fixtures';

let mockParams: { id: string; attemptId?: string; questionKey?: string; n?: string; exerciseAttemptId?: string } = { id: 'new' };
const mockFocusEffects: (() => void)[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), dismissTo: jest.fn(), canDismiss: () => true, canGoBack: jest.fn(() => true) },
    useCanGoBack: () => true,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => void) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        effect();
      }, [effect]),
  };
});

// No message, token or email may reach the console (B6).
let consoleSpies: jest.SpyInstance[];
beforeEach(() => {
  jest.clearAllMocks();
  mockFocusEffects.length = 0;
  mockParams = { id: 'new' };
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => jest.spyOn(console, method).mockImplementation(() => undefined));
});
afterEach(async () => {
  // The automatic cleanup first waits a macrotask outside act, where a late update of the screen would log an act
  // warning (assistant-list-screen.test.tsx, gate 21/12). So the screen is unmounted here, inside act, first.
  await cleanup();
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flush = () => act(async () => undefined);
const show = async (server: ReturnType<typeof aiServer>, id = 'new', about: { attemptId?: string; questionKey?: string; n?: string; exerciseAttemptId?: string } = {}) => {
  mockParams = { id, ...about };
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={server.session}>
        <AssistantChatScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
  return view;
};
const QUESTION = '把 và 被 khác gì?';
const input = () => screen.getByLabelText('Câu hỏi cho trợ lý');
const ask = async (text = QUESTION) => {
  await fireEvent.changeText(input(), text);
  await fireEvent.press(screen.getByRole('button', { name: 'Gửi câu hỏi' }));
  await flush();
};
const chatOnly = (reply: (call: AiCall) => Response | Error | undefined) => (call: AiCall) => (call.path === CHAT ? reply(call) : undefined);
const sent = (server: ReturnType<typeof aiServer>) => server.of('POST', CHAT).map((call) => call.body as { clientEventId: string; message: string; conversationId?: number });

describe('Ô chat for an account the chat is not open to: the locked /assistant instead (Q560)', () => {
  it.each([
    ['`available: false`', () => ok({ available: false })],
    ['`available: false` with history left', () => ok({ available: false, hasHistory: true })],
  ])('with %s the route goes to /assistant, drawing nothing of the chat and sending nothing', async (_name, reply) => {
    const server = aiServer((call) => (call.path === STATUS ? reply() : undefined));
    await show(server);
    expect((router.dismissTo as jest.Mock).mock.calls).toEqual([['/assistant']]);
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
    expect(screen.queryByText(/Trợ lý|AI/)).toBeNull();
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([`GET ${STATUS}`]);
  });

  it.each([
    ['a status that cannot be read', () => fail(500, 'INTERNAL_ERROR')],
    ['no network', () => new NetworkError()],
  ])('with %s: the error with "Thử lại", nothing of the chat, nothing sent', async (_name, reply) => {
    const server = aiServer((call) => (call.path === STATUS ? reply() : undefined));
    await show(server);
    expect(screen.getByTestId('screen-state')).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
    expect(server.of('POST', CHAT)).toHaveLength(0);
  });
});

describe('Ô chat: the access went while the screen was open', () => {
  it('coming back to the screen reads the status again; with `available: false` it goes to the locked /assistant', async () => {
    let granted = true;
    const server = aiServer((call) => (call.path === STATUS && !granted ? ok({ available: false }) : undefined));
    await show(server);
    expect(input()).toBeTruthy();
    granted = false;
    await act(async () => mockFocusEffects.at(-1)?.());
    await flush();
    expect((router.dismissTo as jest.Mock).mock.calls).toEqual([['/assistant']]);
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
  });

  it('with 403 CONSENT_REQUIRED the chat is gone, the error is there', async () => {
    let granted = true;
    const server = aiServer((call) => (call.path === STATUS && !granted ? fail(403, 'CONSENT_REQUIRED') : undefined));
    await show(server);
    expect(input()).toBeTruthy();
    granted = false;
    await act(async () => mockFocusEffects.at(-1)?.());
    await flush();
    expect(screen.getByTestId('screen-state')).toBeTruthy();
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
  });
});


describe('Ô chat: asking', () => {
  it('shows the mockup screen: title, labelled input and send button, the notice, the turns left', async () => {
    await show(aiServer());
    expect(screen.getByRole('header', { name: 'Trợ lý Hán Lộ' })).toBeTruthy();
    expect(input().props.placeholder).toBe('Hỏi thêm điều bạn thắc mắc…');
    expect(input().props.maxLength).toBe(1000);
    // At the largest text sizes neither the hint in the input nor the title may be cut (A4, Simulator 08/12).
    expect(input().props.maxFontSizeMultiplier).toBe(2);
    expect(screen.getByRole('header', { name: 'Trợ lý Hán Lộ' }).props.maxFontSizeMultiplier).toBe(2);
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeTruthy();
    expect(screen.getByText('Tài khoản thử. Đừng nhập thông tin cá nhân. Nội dung được gửi tới Google và có thể được người của Google đọc. AI có thể mắc lỗi.')).toBeTruthy();
    // 17:00Z is midnight in Việt Nam.
    expect(screen.getByText('Còn 7/10 lượt hôm nay. Làm mới lúc 00:00.')).toBeTruthy();
  });

  it('sends the message with a UUID and no context, shows it, the answer as it is written, and the turns left after it', async () => {
    const stream = sse();
    const server = aiServer(chatOnly(() => stream.response));
    await show(server);
    await ask(`  ${QUESTION}  `);
    expect(sent(server)).toEqual([{ clientEventId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), message: QUESTION }]);
    expect(screen.getByText(QUESTION)).toBeTruthy();
    // MB-01: white on violet 600, 4.6:1.
    expect(StyleSheet.flatten(screen.getByText(QUESTION).props.style).color).toBe('#ffffff');
    expect(StyleSheet.flatten(screen.getByText(QUESTION).parent?.props.style).backgroundColor).toBe('#7b61d9');
    expect(input().props.value).toBe('');
    expect(screen.getByLabelText('Trợ lý đang trả lời')).toBeTruthy();

    await act(async () => stream.push(...answerEvents({ text: '你' }).slice(0, 2)));
    await waitFor(() => expect(screen.getByText('你')).toBeTruthy());
    expect(screen.getByText('Còn 6/10 lượt hôm nay. Làm mới lúc 00:00.')).toBeTruthy();
    await act(async () => {
      stream.push(['delta', { text: '好' }], ['citations', { items: [] }], ['done', { outOfCurriculum: false, refused: false }]);
      stream.close();
    });
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.queryByLabelText('Trợ lý đang trả lời')).toBeNull();
  });

  it('the next message goes into the conversation the first one opened', async () => {
    const server = aiServer();
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await ask('Còn 被 thì sao?');
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(sent(server)[1]).toMatchObject({ conversationId: 5, message: 'Còn 被 thì sao?' });
    expect(sent(server)[1].clientEventId).not.toBe(sent(server)[0].clientEventId);
  });

  it('a double tap sends one request', async () => {
    const stream = sse();
    const server = aiServer(chatOnly(() => stream.response));
    await show(server);
    await fireEvent.changeText(input(), QUESTION);
    const button = screen.getByRole('button', { name: 'Gửi câu hỏi' });
    await fireEvent.press(button);
    await fireEvent.press(button);
    // The second tap finds the input already emptied by the first: it is not an empty question.
    expect(screen.queryByText('Hãy nhập câu hỏi trước khi gửi.')).toBeNull();
    await fireEvent.changeText(input(), 'thêm một câu');
    await fireEvent.press(button);
    await flush();
    expect(server.of('POST', CHAT)).toHaveLength(1);
  });

  it('two sends in the same frame are one request (the lock is a ref, not state)', async () => {
    const stream = sse();
    const server = aiServer(chatOnly(() => stream.response));
    const hook = await renderHook(() => useChat(null, available(), { leave: () => undefined, missing: () => undefined, restore: () => undefined }), {
      wrapper: ({ children }) => <SessionProvider session={server.session}>{children}</SessionProvider>,
    });
    let results: boolean[] = [];
    await act(async () => {
      results = [hook.result.current.send('một'), hook.result.current.send('hai')];
    });
    expect(results).toEqual([true, false]);
    expect(sent(server).map((body) => body.message)).toEqual(['một']);
  });

  const hookWith = async (server: ReturnType<typeof aiServer>, sticky?: Parameters<typeof useChat>[3]) =>
    renderHook(() => useChat(null, available(), { leave: () => undefined, missing: () => undefined, restore: () => undefined }, sticky), {
      wrapper: ({ children }) => <SessionProvider session={server.session}>{children}</SessionProvider>,
    });
  const sendAndWait = async (hook: Awaited<ReturnType<typeof hookWith>>, server: ReturnType<typeof aiServer>, count: number, ...args: Parameters<ReturnType<typeof useChat>['send']>) => {
    await act(async () => void hook.result.current.send(...args));
    await waitFor(() => expect(hook.result.current.busy).toBe(false));
    expect(server.of('POST', CHAT)).toHaveLength(count);
  };

  it('the context of the screen ("Hỏi AI" about one question) goes with every turn, ids only (§6.1)', async () => {
    const server = aiServer();
    const about = { type: 'exam_question' as const, attemptId: 31, questionKey: 'q4' };
    const hook = await hookWith(server, about);
    await sendAndWait(hook, server, 1, 'Vì sao câu này sai?');
    await sendAndWait(hook, server, 2, 'Còn ví dụ khác không?');
    expect(sent(server).map((body) => (body as { context?: unknown }).context)).toEqual([about, about]);
    expect(Object.keys(sent(server)[1]).sort()).toEqual(['clientEventId', 'context', 'conversationId', 'message']);
  });

  it('a context given with one send (roleplay, coach) opens the conversation and is not sent again', async () => {
    const server = aiServer();
    const hook = await hookWith(server);
    await sendAndWait(hook, server, 1, 'tập gọi món', { type: 'roleplay', scenario: 'tập gọi món' });
    await sendAndWait(hook, server, 2, '你好');
    expect(sent(server).map((body) => (body as { context?: unknown }).context)).toEqual([{ type: 'roleplay', scenario: 'tập gọi món' }, undefined]);
  });

  it('sends nothing for an empty message and says so', async () => {
    const server = aiServer();
    await show(server);
    await ask('   ');
    expect(server.of('POST', CHAT)).toHaveLength(0);
    expect(screen.getByText('Hãy nhập câu hỏi trước khi gửi.')).toBeTruthy();
  });

  it('gives the request up when the learner leaves the screen', async () => {
    const stream = sse();
    const server = aiServer(chatOnly(() => stream.response));
    const view = await show(server);
    await ask();
    const [call] = server.of('POST', CHAT);
    expect(call.signal?.aborted).toBe(false);
    await view.unmount();
    expect(call.signal?.aborted).toBe(true);
  });

  it('reads a finished answer out, with no live region', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    await show(aiServer());
    await ask();
    await waitFor(() => expect(announce).toHaveBeenCalledWith('你好'));
    expect(screen.getByTestId('assistant-answer-latest').props.accessibilityLiveRegion).toBeUndefined();
    platform.restore();
    announce.mockRestore();
  });
});

describe('Ô chat: after a network failure', () => {
  it('"Thử lại" sends the same clientEventId again; a new message gets a new one', async () => {
    let lost = true;
    const server = aiServer(chatOnly(() => (lost ? new NetworkError() : sseAnswer())));
    await show(server);
    await ask();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    expect(screen.getByText(QUESTION)).toBeTruthy();
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(sent(server)).toHaveLength(2);
    expect(sent(server)[1]).toEqual(sent(server)[0]);
    expect(screen.queryByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeNull();
    expect(screen.getAllByText(QUESTION)).toHaveLength(1);

    await ask('Câu mới');
    await waitFor(() => expect(sent(server)).toHaveLength(3));
    expect(sent(server)[2].clientEventId).not.toBe(sent(server)[0].clientEventId);
  });
});

describe('Ô chat: a new question instead of "Thử lại"', () => {
  it('takes the place of the question that failed: that one is not left in the log as if it had been asked', async () => {
    let lost = true;
    const server = aiServer(chatOnly(() => (lost ? new NetworkError() : sseAnswer())));
    await show(server);
    await ask();
    expect(screen.getByText(QUESTION)).toBeTruthy();
    lost = false;
    await ask('Câu khác hẳn');
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByText('Câu khác hẳn')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});

describe('Ô chat: every refusal of §6.1 has its own state', () => {
  it.each([
    ['AI_RATE_LIMITED', () => fail(429, 'AI_RATE_LIMITED'), 'Bạn gửi quá nhanh. Thử lại sau một phút.'],
    ['AI_CHAT_BLOCKED_DURING_EXAM', () => fail(409, 'AI_CHAT_BLOCKED_DURING_EXAM'), 'Bạn đang có bài thi chưa nộp. Nộp bài rồi quay lại hỏi trợ lý nhé.'],
    ['AI_TURN_IN_PROGRESS', () => fail(409, 'AI_TURN_IN_PROGRESS'), 'Câu hỏi này đang được trả lời. Chờ một chút rồi thử lại.'],
    ['AI_PROVIDER_BUSY without a time', () => failWith(503, 'AI_PROVIDER_BUSY', { retryAfterSeconds: 30 }), 'Trợ lý đang bận. Thử lại sau ít phút. Lượt của bạn không bị trừ.'],
    ['AI_PROVIDER_BUSY until a time', () => failWith(503, 'AI_PROVIDER_BUSY', { retryAt: '2026-12-07T08:00:00.000Z' }), /^Trợ lý đang tạm nghỉ vì hết lượt dùng chung\. Thử lại sau 15:00( 7\/12)?\. Lượt của bạn không bị trừ\.$/],
    ['a server error', () => fail(500, 'INTERNAL_ERROR'), 'Chưa gửi được câu hỏi. Thử lại sau ít phút.'],
  ])('%s: its sentence, and "Thử lại" sends the same message again', async (_name, reply, sentence) => {
    const server = aiServer(chatOnly(reply));
    await show(server);
    await ask();
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await flush();
    expect(sent(server)).toHaveLength(2);
    expect(sent(server)[1]).toEqual(sent(server)[0]);
  });

  it('AI_EVENT_REUSED: its sentence, the question back in the input, and the next send is a new event', async () => {
    let reused = true;
    const server = aiServer(chatOnly(() => (reused ? fail(409, 'AI_EVENT_REUSED') : sseAnswer())));
    await show(server);
    await ask();
    expect(screen.getByRole('alert')).toHaveTextContent('Câu hỏi này đã được gửi trước đó nhưng không còn câu trả lời. Hãy gửi lại như một câu hỏi mới.');
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(input().props.value).toBe(QUESTION);
    reused = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi câu hỏi' }));
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(sent(server)[1].clientEventId).not.toBe(sent(server)[0].clientEventId);
  });

  it('AI_DAILY_QUOTA_EXCEEDED: the quota state with the reset time; nothing more can be sent', async () => {
    const server = aiServer(chatOnly(() => failWith(429, 'AI_DAILY_QUOTA_EXCEEDED', { resetsAt: '2026-12-07T18:30:00.000Z' })));
    await show(server);
    await ask();
    expect(screen.getByText('Đã hết hạn mức hôm nay')).toBeTruthy();
    expect(screen.getByText('Bạn đã dùng hết 10 câu hỏi hôm nay. Hạn mức làm mới lúc 01:30.')).toBeTruthy();
    // It was refused, not asked: the question does not stay in the log.
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByText('Khi AI tạm tắt hoặc hết hạn mức, các phần khác của app (học bài, tra từ, ôn tập) vẫn hoạt động bình thường.')).toBeTruthy();
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gửi câu hỏi' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Về danh sách hội thoại' }));
    expect(router.back).toHaveBeenCalled();
    expect(server.of('POST', CHAT)).toHaveLength(1);
  });

  it('no turns left on entry: the quota state at once, and no way to send', async () => {
    const server = aiServer((call) => (call.path === STATUS ? ok(available({ used: 10, remaining: 0 })) : undefined));
    await show(server);
    expect(screen.getByText('Bạn đã dùng hết 10 câu hỏi hôm nay. Hạn mức làm mới lúc 00:00.')).toBeTruthy();
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gửi câu hỏi' })).toBeNull();
    expect(server.of('POST', CHAT)).toHaveLength(0);
  });

  it('the last turn used: the quota state replaces the input after the answer', async () => {
    const server = aiServer(chatOnly(() => sseAnswer({ remaining: 0 })));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.getByText('Đã hết hạn mức hôm nay')).toBeTruthy();
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
  });

  it('404 AI_CONVERSATION_NOT_FOUND (deleted elsewhere): back to the list, which says so; no "Thử lại" loop', async () => {
    const server = aiServer(chatOnly(() => fail(404, 'AI_CONVERSATION_NOT_FOUND')));
    await show(server, '9');
    await ask();
    expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/assistant', params: { gone: '1' } });
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AI_DISABLED: the "tạm tắt" state with Thử lại and Về Trang chủ', async () => {
    const server = aiServer(chatOnly(() => fail(503, 'AI_DISABLED')));
    await show(server);
    await ask();
    expect(screen.getByText('Trợ lý AI đang tạm tắt')).toBeTruthy();
    expect(screen.getByText('Trợ lý AI đang tạm tắt để bảo trì.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Về Trang chủ' }));
    expect(router.replace).toHaveBeenCalledWith('/home');
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await flush();
    expect(sent(server)).toHaveLength(2);
  });

  it('paused until a time on entry (`pausedUntil`): the shared-quota sentence, no input; "Thử lại" reads the status again', async () => {
    let paused = true;
    const later = new Date(Date.now() + 3_600_000).toISOString();
    const server = aiServer((call) => (call.path === STATUS && paused ? ok(available({ pausedUntil: later })) : undefined));
    await show(server);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Trợ lý đang tạm nghỉ vì hết lượt dùng chung\. Thử lại sau \d\d:\d\d( \d+\/\d+)?\. Lượt của bạn không bị trừ\.$/);
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
    paused = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByLabelText('Câu hỏi cho trợ lý')).toBeTruthy());
    expect(server.of('POST', CHAT)).toHaveLength(0);
  });

  it('404 AI_CHAT_NOT_AVAILABLE in the middle: leaves the chat for Home', async () => {
    const server = aiServer(chatOnly(() => fail(404, 'AI_CHAT_NOT_AVAILABLE')));
    await show(server);
    await ask();
    // The list underneath goes too: Back from Home must not lead to a screen about AI.
    expect(router.dismissAll).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/home');
    expect((router.dismissAll as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan((router.replace as jest.Mock).mock.invocationCallOrder[0]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Ô chat: what an answer can carry', () => {
  it('marks an answer that broke off, and one from outside the curriculum', async () => {
    const server = aiServer(chatOnly(() => {
      const stream = sse();
      stream.push(...answerEvents({ text: 'Dở dang' }).slice(0, 2), ['error', { code: 'AI_PROVIDER_BUSY', refunded: false }]);
      stream.close();
      return stream.response;
    }));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('Dở dang')).toBeTruthy());
    expect(screen.getByText('Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.')).toBeTruthy();
    expect(screen.queryByText('Ngoài giáo trình')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('labels "Ngoài giáo trình"; shows a refusal as the answer it is', async () => {
    const refusal = 'Mình không thể trả lời nội dung này. Mình có thể giúp bạn học tiếng Trung: từ vựng, ngữ pháp, bài học và luyện hội thoại.';
    const replies = [sseAnswer({ text: 'Kiến thức chung', outOfCurriculum: true }), sseAnswer({ text: refusal, refused: true, messageId: 14 })];
    const server = aiServer(chatOnly(() => replies.shift()));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('Ngoài giáo trình')).toBeTruthy());
    await ask('câu khác');
    await waitFor(() => expect(screen.getByText(refusal)).toBeTruthy());
    expect(screen.getAllByText('Ngoài giáo trình')).toHaveLength(1);
  });

  it('shows only the sources that came with a label; none without', async () => {
    const replies = [
      sseAnswer({ citations: [{ type: 'word', wordId: 3 }, { type: 'grammar', code: 'HSK1-G031' }] }),
      sseAnswer({ messageId: 14, citations: [{ type: 'word', wordId: 3, label: '把 bǎ' }, { type: 'lesson', lessonId: 4 }] }),
    ];
    const server = aiServer(chatOnly(() => replies.shift()));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.queryByText('Nguồn bài học')).toBeNull();
    expect(screen.queryByText(/HSK1-G031|word|grammar/)).toBeNull();
    await ask('câu khác');
    await waitFor(() => expect(screen.getByText('把 bǎ')).toBeTruthy());
    expect(screen.getAllByText('Nguồn bài học')).toHaveLength(1);
    expect(screen.queryByText(/lesson/)).toBeNull();
  });
});

describe('Ô chat: reopening a conversation', () => {
  const history = [message(1, 'user', 'Câu cũ'), message(2, 'model', 'Trả lời cũ', { outOfCurriculum: true }), message(3, 'user', 'Câu hai'), message(4, 'model', 'Dở', { incomplete: true })];

  it('shows its messages in order and continues in it', async () => {
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? historyPage(call, 9, history) : undefined));
    await show(server, '9');
    expect(screen.getByText('Câu cũ')).toBeTruthy();
    expect(screen.getByText('Trả lời cũ')).toBeTruthy();
    expect(screen.getByText('Ngoài giáo trình')).toBeTruthy();
    expect(screen.getByText('Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.')).toBeTruthy();
    await ask();
    expect(sent(server)[0]).toMatchObject({ conversationId: 9 });
  });

  it('says so when the messages cannot be read, and reads them again on "Thử lại"', async () => {
    let lost = true;
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? (lost ? new NetworkError() : historyPage(call, 9, history)) : undefined));
    await show(server, '9');
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Câu cũ')).toBeTruthy());
  });

  it('a turn answered while the messages could not be read is shown once when they are read after all', async () => {
    let lost = true;
    const turn = [message(11, 'user', QUESTION), message(12, 'model', '你好')]; // 12: the id the answer came with
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? (lost ? new NetworkError() : historyPage(call, 9, [...history, ...turn])) : undefined));
    await show(server, '9');
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Câu cũ')).toBeTruthy());
    expect(screen.getAllByText(QUESTION)).toHaveLength(1);
    expect(screen.getAllByText('你好')).toHaveLength(1);
  });

  it('keeps a turn answered here that a slow first read of the messages does not have yet', async () => {
    let answer: (response: Response) => void = () => undefined;
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? new Promise<Response>((resolve) => (answer = resolve)) : undefined));
    await show(server, '9');
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    // The read was served before the turn was stored.
    await act(async () => answer(ok({ items: [...history].reverse(), nextCursor: null })));
    await waitFor(() => expect(screen.getByText('Câu cũ')).toBeTruthy());
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(screen.getByText('你好')).toBeTruthy();
  });

  it('messages read again while an answer is being written do not double that turn or cut its answer short', async () => {
    let lost = true;
    // The backend stores the question and a placeholder answer before the first event (ai-chat.service `begin`).
    const half = [message(11, 'user', QUESTION), message(12, 'model', '你', { incomplete: true })];
    const stream = sse();
    const server = aiServer((call) => {
      if (call.path === CHAT) return stream.response;
      return call.path.startsWith(messagesPath(9)) ? (lost ? new NetworkError() : historyPage(call, 9, [...history, ...half])) : undefined;
    });
    await show(server, '9');
    await ask();
    await act(async () => stream.push(...answerEvents({ text: '你' }).slice(0, 2)));
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Câu cũ')).toBeTruthy());
    expect(screen.getAllByText(QUESTION)).toHaveLength(1);
    await act(async () => {
      stream.push(['delta', { text: '好' }], ['citations', { items: [] }], ['done', { outOfCurriculum: false, refused: false }]);
      stream.close();
    });
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.getAllByText(QUESTION)).toHaveLength(1);
    // Only the old cut-off answer of the history carries the sentence, not this one.
    expect(screen.getAllByText('Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.')).toHaveLength(1);
  });

  it('a turn the server stored but whose answer never arrived is shown once after the messages are read and it is retried (A5)', async () => {
    let historyLost = true;
    let answerLost = true;
    const stored = [message(11, 'user', QUESTION), message(12, 'model', '你好')];
    const server = aiServer((call) => {
      if (call.path === CHAT) return answerLost ? new NetworkError() : sseAnswer();
      return call.path.startsWith(messagesPath(9)) ? (historyLost ? new NetworkError() : historyPage(call, 9, [...history, ...stored])) : undefined;
    });
    await show(server, '9');
    await ask();
    historyLost = false;
    await fireEvent.press(screen.getAllByRole('button', { name: 'Thử lại' })[0]);
    await waitFor(() => expect(screen.getByText('Câu cũ')).toBeTruthy());
    answerLost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull());
    expect(screen.getAllByText(QUESTION)).toHaveLength(1);
    expect(screen.getAllByText('你好')).toHaveLength(1);
  });

  it('an id that is not a conversation is the not-found screen', async () => {
    await show(aiServer(), 'abc');
    expect(screen.getByText('Không tìm thấy trang')).toBeTruthy();
  });
});

const contextOf = (server: ReturnType<typeof aiServer>) => sent(server).map((body) => (body as { context?: unknown }).context);
const FEEDBACK = '/ai/messages/12/feedback';
const feedbackOf = (server: ReturnType<typeof aiServer>) => server.of('POST', FEEDBACK).map((call) => call.body);
const saved = (call: AiCall) => ok({ messageId: 12, rating: (call.body as { rating: string }).rating, reason: null, note: null }, 201);

describe('Ô chat: "Hỏi AI" about one question of a mock exam (B1)', () => {
  const ABOUT = { attemptId: '31', questionKey: 'q4', n: '4' };
  const context = { type: 'exam_question', attemptId: 31, questionKey: 'q4' };

  it('says which question it is about, offers two ready questions, and sends the ids with every turn', async () => {
    const server = aiServer();
    await show(server, 'new', ABOUT);
    expect(screen.getByText('Đang hỏi về Câu 4 của bài thi.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Nhận xét/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Nhập vai/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Vì sao câu này sai?' }));
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Giải thích đáp án đúng' })).toBeNull();
    await ask('Còn ví dụ khác không?');
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(sent(server).map((body) => body.message)).toEqual(['Vì sao câu này sai?', 'Còn ví dụ khác không?']);
    expect(contextOf(server)).toEqual([context, context]);
  });

  it.each([
    ['AI_CONTEXT_NOT_FOUND', 404, 'Không tìm thấy câu hỏi này. Hãy quay lại và thử lại.'],
    ['AI_CONTEXT_NOT_ALLOWED', 422, 'Chưa thể hỏi về câu này.'],
  ])('%s: its sentence, and nothing to retry', async (code, status, sentence) => {
    const server = aiServer(chatOnly(() => fail(status, code)));
    await show(server, 'new', ABOUT);
    await ask();
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it.each([
    ['an attempt id that is not a number', { ...ABOUT, attemptId: 'abc' }],
    ['a question key that is not one', { ...ABOUT, questionKey: 'q4 ; drop' }],
    ['no question key', { attemptId: '31' }],
  ])('%s is the not-found screen: nothing is sent about a question the app cannot name', async (_name, about) => {
    const server = aiServer();
    await show(server, 'new', about);
    expect(screen.getByText('Không tìm thấy trang')).toBeTruthy();
  });

  it('a conversation reopened from the list has no such context', async () => {
    const server = aiServer();
    await show(server, '9', ABOUT);
    await ask();
    expect(contextOf(server)).toEqual([undefined]);
    expect(screen.queryByText('Đang hỏi về Câu 4 của bài thi.')).toBeNull();
  });
});

describe('Ô chat: "Nhận xét" of the AI tutor (B5)', () => {
  const coach = () => sseAnswer({ text: 'Bạn nên ôn thẻ.', nextActions: [{ label: 'Ôn 18 thẻ đến hạn', target: { type: 'review' } }, { label: 'Lạ', target: { type: 'later' } }] });

  it('opens a coach conversation; the next step of the answer opens Ôn tập; later turns carry no context', async () => {
    const replies = [coach(), sseAnswer({ messageId: 14 })];
    const server = aiServer(chatOnly(() => replies.shift()));
    await show(server);
    await fireEvent.press(screen.getByRole('button', { name: /^Nhận xét/ }));
    await waitFor(() => expect(screen.getByText('Bạn nên ôn thẻ.')).toBeTruthy());
    expect(sent(server)[0]).toMatchObject({ message: 'Nhận xét tiến độ học của mình', context: { type: 'coach_review' } });
    expect(screen.getByText('Nhận xét tiến độ học của mình')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Nhập vai/ })).toBeNull();
    expect(screen.queryByText('Lạ')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ôn 18 thẻ đến hạn' }));
    expect(router.navigate).toHaveBeenCalledWith('/review');
    await ask('Mình yếu kỹ năng nào?');
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(contextOf(server)[1]).toBeUndefined();
  });

  it('is not offered while the learner has the AI tutor switched off', async () => {
    await show(aiServer((call) => (call.path === STATUS ? ok(available({ tutorEnabled: false })) : undefined)));
    expect(screen.getByRole('button', { name: /^Nhập vai/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Nhận xét/ })).toBeNull();
    expect(screen.queryByText(/Giảng viên/)).toBeNull();
  });

  it('AI_TUTOR_DISABLED: its sentence and the way to the switch in Hồ sơ', async () => {
    const server = aiServer(chatOnly(() => fail(422, 'AI_TUTOR_DISABLED')));
    await show(server);
    await fireEvent.press(screen.getByRole('button', { name: /^Nhận xét/ }));
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent('Giảng viên AI đang tắt. Bật lại ở Hồ sơ để nhận nhận xét.');
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Mở Hồ sơ' }));
    expect(router.navigate).toHaveBeenCalledWith('/profile');
  });
});

describe('Ô chat: roleplay (B6)', () => {
  const scenario = () => screen.getByLabelText('Tình huống muốn luyện');

  it('asks for the situation (1 to 200 characters), opens with it, and does not send it again', async () => {
    const server = aiServer();
    await show(server);
    await fireEvent.press(screen.getByRole('button', { name: /^Nhập vai/ }));
    expect(scenario().props.maxLength).toBe(200);
    expect(scenario().props.placeholder).toBe('Ví dụ: tập gọi món');
    await fireEvent.press(screen.getByRole('button', { name: 'Bắt đầu' }));
    expect(screen.getByText('Hãy nhập tình huống trước khi bắt đầu.')).toBeTruthy();
    expect(server.of('POST', CHAT)).toHaveLength(0);
    await fireEvent.changeText(scenario(), '  tập gọi món  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Bắt đầu' }));
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(sent(server)[0]).toMatchObject({ message: 'tập gọi món', context: { type: 'roleplay', scenario: 'tập gọi món' } });
    expect(screen.queryByLabelText('Tình huống muốn luyện')).toBeNull();
    await ask('我要一碗面');
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(contextOf(server)[1]).toBeUndefined();
  });

  it('"Huỷ" closes the form and sends nothing; a reopened conversation offers neither start', async () => {
    const server = aiServer();
    await show(server);
    await fireEvent.press(screen.getByRole('button', { name: /^Nhập vai/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByLabelText('Tình huống muốn luyện')).toBeNull();
    expect(server.of('POST', CHAT)).toHaveLength(0);
  });

  it('a conversation opened from the list offers neither start', async () => {
    await show(aiServer(), '9');
    expect(screen.queryByRole('button', { name: /^Nhập vai/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Nhận xét/ })).toBeNull();
  });
});

describe('Ô chat: rating an answer (B4)', () => {
  const rate = (name: string) => screen.getByRole('button', { name });

  it('"Hữu ích" is sent once, shown as chosen, and thanked', async () => {
    const server = aiServer((call) => (call.path === FEEDBACK ? saved(call) : undefined));
    await show(server);
    expect(screen.queryByText('Bạn thấy câu trả lời thế nào?')).toBeNull();
    await ask();
    await waitFor(() => expect(screen.getByText('Bạn thấy câu trả lời thế nào?')).toBeTruthy());
    await fireEvent.press(rate('Hữu ích'));
    await flush();
    expect(feedbackOf(server)).toEqual([{ rating: 'helpful' }]);
    expect(rate('Hữu ích').props.accessibilityState).toMatchObject({ selected: true });
    expect(rate('Chưa rõ').props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByText('Cảm ơn bạn! Phản hồi đã được ghi nhận.')).toBeTruthy();
  });

  it('a second tap while the first is on its way sends nothing more', async () => {
    let answerIt: (response: Response) => void = () => undefined;
    const server = aiServer((call) => (call.path === FEEDBACK ? new Promise<Response>((resolve) => (answerIt = resolve)) : undefined));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await fireEvent.press(rate('Hữu ích'));
    await fireEvent.press(rate('Chưa rõ'));
    expect(feedbackOf(server)).toEqual([{ rating: 'helpful' }]);
    await act(async () => answerIt(ok({ messageId: 12, rating: 'helpful', reason: null, note: null }, 201)));
  });

  it('goes back to what it was when the write is refused, and says so', async () => {
    const server = aiServer((call) => (call.path === FEEDBACK ? fail(500, 'INTERNAL_ERROR') : call.path.startsWith(messagesPath(9)) ? ok({ items: [message(11, 'user', 'Câu cũ'), message(12, 'model', 'Trả lời cũ', { feedbackRating: 'unclear' })], nextCursor: null }) : undefined));
    await show(server, '9');
    // The rating of the history is the one shown.
    expect(rate('Chưa rõ').props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(rate('Hữu ích'));
    await flush();
    expect(rate('Chưa rõ').props.accessibilityState).toMatchObject({ selected: true });
    expect(rate('Hữu ích').props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByText('Chưa gửi được phản hồi. Thử lại sau ít phút.')).toBeTruthy();
  });

  it('"Báo cáo" asks for a reason and an optional note of at most 500 characters, then sends them', async () => {
    const server = aiServer((call) => (call.path === FEEDBACK ? saved(call) : undefined));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await fireEvent.press(rate('Báo cáo'));
    const dialog = within(screen.getByTestId('assistant-report-dialog'));
    expect(dialog.getByRole('header', { name: 'Báo cáo câu trả lời' })).toBeTruthy();
    expect(dialog.getAllByRole('radio').map((radio) => radio.props.accessibilityLabel)).toEqual(['Thông tin sai', 'Không liên quan câu hỏi', 'Nội dung không phù hợp']);
    const note = dialog.getByLabelText('Mô tả thêm (không bắt buộc)');
    expect(note.props.maxLength).toBe(500);
    expect(feedbackOf(server)).toHaveLength(0);
    await fireEvent.press(dialog.getByRole('radio', { name: 'Không liên quan câu hỏi' }));
    await fireEvent.changeText(note, '  ví dụ dùng sai cấu trúc  ');
    await fireEvent.press(dialog.getByRole('button', { name: 'Gửi' }));
    await flush();
    expect(feedbackOf(server)).toEqual([{ rating: 'report', reason: 'Không liên quan câu hỏi', note: 'ví dụ dùng sai cấu trúc' }]);
    expect(screen.queryByTestId('assistant-report-dialog')).toBeNull();
    expect(screen.getByText('Đã gửi báo cáo. Cảm ơn bạn đã giúp Hán Lộ tốt hơn.')).toBeTruthy();
    expect(rate('Báo cáo').props.accessibilityState).toMatchObject({ selected: true });
  });

  it('"Huỷ" in the report dialog sends nothing; a report without a note sends none', async () => {
    const server = aiServer((call) => (call.path === FEEDBACK ? saved(call) : undefined));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await fireEvent.press(rate('Báo cáo'));
    await fireEvent.press(within(screen.getByTestId('assistant-report-dialog')).getByRole('button', { name: 'Huỷ' }));
    expect(feedbackOf(server)).toHaveLength(0);
    await fireEvent.press(rate('Báo cáo'));
    await fireEvent.press(within(screen.getByTestId('assistant-report-dialog')).getByRole('button', { name: 'Gửi' }));
    await flush();
    expect(feedbackOf(server)).toEqual([{ rating: 'report', reason: 'Thông tin sai' }]);
  });

  it('is not offered for an answer still being written, nor for one that broke off', async () => {
    const stream = sse();
    const server = aiServer(chatOnly(() => stream.response));
    await show(server);
    await ask();
    await act(async () => stream.push(...answerEvents().slice(0, 2)));
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(screen.queryByText('Bạn thấy câu trả lời thế nào?')).toBeNull();
    await act(async () => stream.close());
    await waitFor(() => expect(screen.getByText('Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.')).toBeTruthy());
    expect(screen.queryByText('Bạn thấy câu trả lời thế nào?')).toBeNull();
  });
});

describe('Ô chat: sources (B3)', () => {
  it('a word and a lesson open their screens; a grammar point is a label only; one without a label is not there', async () => {
    const citations = [
      { type: 'word', wordId: 3, label: '把 bǎ' },
      { type: 'grammar', code: 'HSK1-G031', label: 'Câu chữ 是' },
      { type: 'lesson', lessonId: 45, label: 'Chào hỏi' },
      { type: 'topic', lessonId: 46, topicId: 210, label: 'Ngữ pháp: 也 và 都' },
      { type: 'word', wordId: 9 },
    ];
    await show(aiServer(chatOnly(() => sseAnswer({ citations }))));
    await ask();
    await waitFor(() => expect(screen.getByText('Nguồn bài học')).toBeTruthy());
    expect(screen.getByText('Câu chữ 是')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Câu chữ 是' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '把 bǎ' }));
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: '/dictionary/[id]', params: { id: '3' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Chào hỏi' }));
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: '/lesson/[id]', params: { id: '45', title: 'Chào hỏi', meta: '' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Ngữ pháp: 也 và 都' }));
    // A topic's name is not its lesson's title: the lesson screen shows its own while it loads (Pha C, A3).
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: '/lesson/[id]', params: { id: '46', meta: '' } });
    expect(screen.getAllByRole('button').filter((button) => /把|Chào|也/.test(String(button.props.accessibilityLabel)))).toHaveLength(3);
  });
});

describe('Ô chat: findings of the Pha B review', () => {
  const twoWrites = () => {
    const answers: ((response: Response) => void)[] = [];
    const server = aiServer((call) => (call.path === FEEDBACK ? new Promise<Response>((resolve) => answers.push(resolve)) : undefined));
    return { server, answers };
  };

  it('a pressable source is a 44-point target of its own', async () => {
    await show(aiServer(chatOnly(() => sseAnswer({ citations: [{ type: 'word', wordId: 3, label: '把 bǎ' }] }))));
    await ask();
    const chip = await screen.findByRole('button', { name: '把 bǎ' });
    expect(StyleSheet.flatten(chip.props.style).minHeight).toBe(44);
    expect(chip.props.hitSlop).toBeUndefined();
  });

  it('a different rating given while one is on its way is not dropped in silence', async () => {
    const { server, answers } = twoWrites();
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Hữu ích' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Chưa rõ' }));
    await flush();
    expect(feedbackOf(server)).toEqual([{ rating: 'helpful' }]);
    expect(screen.getByText('Chưa gửi được phản hồi. Thử lại sau ít phút.')).toBeTruthy();
    await act(async () => answers[0](ok({ messageId: 12, rating: 'helpful', reason: null, note: null }, 201)));
  });

  it('a report that could not be sent keeps its note for the next try', async () => {
    const server = aiServer((call) => (call.path === FEEDBACK ? fail(500, 'INTERNAL_ERROR') : undefined));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Báo cáo' }));
    await fireEvent.changeText(within(screen.getByTestId('assistant-report-dialog')).getByLabelText('Mô tả thêm (không bắt buộc)'), 'ví dụ sai');
    await fireEvent.press(within(screen.getByTestId('assistant-report-dialog')).getByRole('button', { name: 'Gửi' }));
    await flush();
    await fireEvent.press(screen.getByRole('button', { name: 'Báo cáo' }));
    expect(within(screen.getByTestId('assistant-report-dialog')).getByLabelText('Mô tả thêm (không bắt buộc)').props.value).toBe('ví dụ sai');
  });

  it('a typed question refused for its context goes back to the input; the ready coach sentence does not', async () => {
    const server = aiServer(chatOnly(() => fail(422, 'AI_CONTEXT_NOT_ALLOWED')));
    await show(server, 'new', { attemptId: '31', questionKey: 'q4', n: '4' });
    await ask('Câu tự gõ rất dài');
    expect(input().props.value).toBe('Câu tự gõ rất dài');

    const coach = aiServer(chatOnly(() => fail(422, 'AI_TUTOR_DISABLED')));
    await show(coach);
    await fireEvent.press(screen.getAllByRole('button', { name: /^Nhận xét/ }).at(-1)!);
    await flush();
    expect(screen.getAllByLabelText('Câu hỏi cho trợ lý').at(-1)!.props.value).toBe('');
  });

  it('a message typed after the opening roleplay turn failed still opens the roleplay conversation', async () => {
    let lost = true;
    const server = aiServer(chatOnly(() => (lost ? new NetworkError() : sseAnswer())));
    await show(server);
    await fireEvent.press(screen.getByRole('button', { name: /^Nhập vai/ }));
    await fireEvent.changeText(screen.getByLabelText('Tình huống muốn luyện'), 'tập gọi món');
    await fireEvent.press(screen.getByRole('button', { name: 'Bắt đầu' }));
    await flush();
    lost = false;
    await ask('你好');
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(contextOf(server)[1]).toEqual({ type: 'roleplay', scenario: 'tập gọi món' });
  });

  it('a message typed after a failed roleplay start and then refused for its context still goes back to the input', async () => {
    const replies: (() => Response | Error)[] = [() => new NetworkError(), () => fail(422, 'AI_CONTEXT_NOT_ALLOWED')];
    const server = aiServer(chatOnly(() => replies.shift()?.()));
    await show(server);
    await fireEvent.press(screen.getByRole('button', { name: /^Nhập vai/ }));
    await fireEvent.changeText(screen.getByLabelText('Tình huống muốn luyện'), 'tập gọi món');
    await fireEvent.press(screen.getByRole('button', { name: 'Bắt đầu' }));
    await flush();
    await ask('你好');
    expect(input().props.value).toBe('你好');
  });

  it('a source that cannot be pressed keeps its own height beside one that can', async () => {
    await show(aiServer(chatOnly(() => sseAnswer({ citations: [{ type: 'word', wordId: 3, label: '把 bǎ' }, { type: 'grammar', code: 'G1', label: 'Câu chữ 是' }] }))));
    await ask();
    const chip = await screen.findByRole('button', { name: '把 bǎ' });
    expect(StyleSheet.flatten(chip.parent!.props.style).alignItems).toBe('center');
  });
});

describe('Ô chat: the rating block is under the newest answer only (Q406)', () => {
  const BLOCK = 'Bạn thấy câu trả lời thế nào?';
  const turns = (...ids: number[]) => {
    const left = [...ids];
    return chatOnly(() => sseAnswer({ messageId: left.shift(), text: `Trả lời ${ids.length - left.length}` }));
  };
  const feedbackTo = (server: ReturnType<typeof aiServer>) => server.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/feedback')).map((call) => call.path);

  it('moves down to the answer that has just arrived; the one before has none', async () => {
    const chat = turns(12, 14);
    const server = aiServer((call) => (call.path.endsWith('/feedback') ? saved(call) : chat(call)));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText('Trả lời 1')).toBeTruthy());
    expect(screen.getAllByText(BLOCK)).toHaveLength(1);
    await ask('Câu thứ hai');
    await waitFor(() => expect(screen.getByText('Trả lời 2')).toBeTruthy());
    expect(screen.getAllByText(BLOCK)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Hữu ích' }));
    await flush();
    expect(feedbackTo(server)).toEqual(['/ai/messages/14/feedback']);
  });

  it('is gone while the next answer is being written, and back under the last whole answer when that one never came', async () => {
    let n = 0;
    const server = aiServer(chatOnly(() => (n++ === 0 ? sseAnswer() : new NetworkError())));
    await show(server);
    await ask();
    await waitFor(() => expect(screen.getByText(BLOCK)).toBeTruthy());
    await ask('Câu thứ hai');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy());
    expect(screen.getAllByText(BLOCK)).toHaveLength(1);
  });

  it('has none anywhere while the newest answer is being written', async () => {
    const stream = sse();
    let n = 0;
    await show(aiServer(chatOnly(() => (n++ === 0 ? sseAnswer() : stream.response))));
    await ask();
    await waitFor(() => expect(screen.getByText(BLOCK)).toBeTruthy());
    await ask('Câu thứ hai');
    expect(screen.queryByText(BLOCK)).toBeNull();
    await act(async () => (stream.push(...answerEvents({ messageId: 14 })), stream.close()));
    await waitFor(() => expect(screen.getAllByText(BLOCK)).toHaveLength(1));
  });

  it('a reopened conversation shows it once, under its last answer, with the rating that was saved', async () => {
    const items = [message(11, 'user', 'Câu một'), message(12, 'model', 'Trả lời một', { feedbackRating: 'helpful' }), message(13, 'user', 'Câu hai'), message(14, 'model', 'Trả lời hai', { feedbackRating: 'unclear' })];
    await show(aiServer((call) => (historyPage(call, 9, items))), '9');
    await waitFor(() => expect(screen.getByText('Trả lời hai')).toBeTruthy());
    expect(screen.getAllByText(BLOCK)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Chưa rõ' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole('button', { name: 'Hữu ích' }).props.accessibilityState).toMatchObject({ selected: false });
  });

  it('a conversation whose last answer broke off has no block at all', async () => {
    const items = [message(11, 'user', 'Câu một'), message(12, 'model', 'Trả lời một'), message(13, 'user', 'Câu hai'), message(14, 'model', 'Trả lời', { incomplete: true })];
    await show(aiServer((call) => (historyPage(call, 9, items))), '9');
    await waitFor(() => expect(screen.getByText('Trả lời một')).toBeTruthy());
    expect(screen.queryByText(BLOCK)).toBeNull();
  });

  it('uses the icons of the mockup: thumbs up, thumbs down, flag', async () => {
    await show(aiServer());
    await ask();
    await waitFor(() => expect(screen.getByText(BLOCK)).toBeTruthy());
    expect(within(screen.getByRole('button', { name: 'Hữu ích' })).getByTestId('icon-thumbs-up-fill', { includeHiddenElements: true })).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Chưa rõ' })).getByTestId('icon-thumbs-down', { includeHiddenElements: true })).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Báo cáo' })).getByTestId('icon-flag', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('Ô chat: "Hỏi AI" about one exercise answered wrong (Pha C, A2)', () => {
  const ABOUT = { exerciseAttemptId: '77', n: '3' };
  const context = { type: 'exercise_attempt', attemptId: 77 };

  it('says which question it is about, offers the two ready questions, and sends the attempt id alone with every turn', async () => {
    const server = aiServer();
    await show(server, 'new', ABOUT);
    expect(screen.getByText('Đang hỏi về Câu 3 của bài luyện tập.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Nhận xét/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Vì sao câu này sai?' }));
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    await ask('Còn ví dụ khác không?');
    await waitFor(() => expect(sent(server)).toHaveLength(2));
    expect(contextOf(server)).toEqual([context, context]);
  });

  it.each([
    ['an attempt id that is not a number', { exerciseAttemptId: '7x', n: '3' }],
    ['no question number', { exerciseAttemptId: '77' }],
    ['an exam question at the same time', { exerciseAttemptId: '77', n: '3', attemptId: '31', questionKey: 'q4' }],
  ])('%s is the not-found screen', async (_name, about) => {
    await show(aiServer(), 'new', about);
    expect(screen.getByText('Không tìm thấy trang')).toBeTruthy();
  });

  it('a conversation reopened from the list has no such context', async () => {
    const server = aiServer();
    await show(server, '9', ABOUT);
    await ask();
    expect(contextOf(server)).toEqual([undefined]);
    expect(screen.queryByText('Đang hỏi về Câu 3 của bài luyện tập.')).toBeNull();
  });

  it('the way back is called "Quay lại": under this chat is the question, not the list of conversations (PO 09/12/2026)', async () => {
    await show(aiServer((call) => (call.path === STATUS ? ok(available({ used: 10, remaining: 0 })) : undefined)), 'new', ABOUT);
    expect(screen.queryByLabelText('Quay lại danh sách hội thoại')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Về danh sách hội thoại' })).toBeNull();
    // The bar's arrow and the button of the used-up quota.
    const back = screen.getAllByRole('button', { name: 'Quay lại' });
    expect(back).toHaveLength(2);
    await fireEvent.press(back[1]);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('a chat opened from the list keeps naming the list', async () => {
    await show(aiServer((call) => (call.path === STATUS ? ok(available({ used: 10, remaining: 0 })) : undefined)), '9');
    expect(screen.getByLabelText('Quay lại danh sách hội thoại')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Về danh sách hội thoại' })).toBeTruthy();
  });

  it('with nothing underneath (opened by a link) the way back leads to the list, and says so', async () => {
    jest.mocked(router.canGoBack).mockReturnValue(false);
    try {
      await show(aiServer(), 'new', ABOUT);
      expect(screen.queryByRole('button', { name: 'Quay lại' })).toBeNull();
      await fireEvent.press(screen.getByLabelText('Quay lại danh sách hội thoại'));
      expect(router.replace).toHaveBeenCalledWith('/assistant');
    } finally {
      jest.mocked(router.canGoBack).mockReturnValue(true);
    }
  });
});

describe('Ô chat: reopening a long conversation reads its newest page first (Pha D, D2)', () => {
  const OLDER = 'Xem tin nhắn cũ hơn';
  const BLOCK = 'Bạn thấy câu trả lời thế nào?';
  // 45 messages: questions on odd ids, answers on even ones; the last message (45) is a question left without an answer,
  // so the newest answer is 44.
  const long = Array.from({ length: 45 }, (_, index) => message(index + 1, index % 2 === 0 ? 'user' : 'model', `Tin ${index + 1}`));
  const reads = (server: ReturnType<typeof aiServer>) => server.calls.filter((call) => call.path.startsWith(messagesPath(9))).map((call) => call.path.slice(messagesPath(9).length));
  const shown = () => screen.getAllByText(/^Tin \d+$/).map((node) => Number(String(node.props.children).slice(4)));
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const open = async (route: (call: AiCall) => Response | Error | Promise<Response> | undefined = () => undefined) => {
    const server = aiServer((call) => route(call) ?? historyPage(call, 9, long));
    await show(server, '9');
    await waitFor(() => expect(screen.getByText('Tin 45')).toBeTruthy());
    return server;
  };

  it('asks for one page, newest first, and shows it oldest first', async () => {
    const server = await open();
    expect(reads(server)).toEqual(['?limit=20&order=desc']);
    expect(shown()).toEqual(range(26, 45));
    expect(screen.getByRole('button', { name: OLDER })).toBeTruthy();
  });

  it('"Xem tin nhắn cũ hơn" reads the page before with the same order and the id of the oldest message shown, until there is none left', async () => {
    const server = await open();
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
    expect(shown()).toEqual(range(6, 45));
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    await waitFor(() => expect(screen.getByText('Tin 1')).toBeTruthy());
    // Every message once, in order; nothing more to read.
    expect(shown()).toEqual(range(1, 45));
    expect(screen.queryByRole('button', { name: OLDER })).toBeNull();
    expect(reads(server)).toEqual(['?limit=20&order=desc', '?limit=20&order=desc&cursor=26', '?limit=20&order=desc&cursor=6']);
  });

  it('a conversation that fits one page has no such button', async () => {
    await show(aiServer((call) => historyPage(call, 9, long.slice(0, 4))), '9');
    await waitFor(() => expect(screen.getByText('Tin 4')).toBeTruthy());
    expect(screen.queryByRole('button', { name: OLDER })).toBeNull();
  });

  it('two reads asked for in the same frame are one request (the lock is a ref, not state)', async () => {
    const server = aiServer((call) => historyPage(call, 9, long));
    const hook = await renderHook(() => useChat(9, available(), { leave: () => undefined, missing: () => undefined, restore: () => undefined }), {
      wrapper: ({ children }) => <SessionProvider session={server.session}>{children}</SessionProvider>,
    });
    await waitFor(() => expect(hook.result.current.history).toBe('ready'));
    await act(async () => {
      void hook.result.current.readOlder();
      void hook.result.current.readOlder();
    });
    await waitFor(() => expect(hook.result.current.older).toBe('idle'));
    expect(reads(server)).toEqual(['?limit=20&order=desc', '?limit=20&order=desc&cursor=26']);
    expect(hook.result.current.bubbles.map((bubble) => bubble.text)).toEqual(range(6, 45).map((n) => `Tin ${n}`));
  });

  it('the rating block stays under the newest answer when older answers are read in (Q406)', async () => {
    const server = aiServer((call) => (call.path.endsWith('/feedback') ? ok({ messageId: 44, rating: 'helpful', reason: null, note: null }, 201) : historyPage(call, 9, long)));
    await show(server, '9');
    await waitFor(() => expect(screen.getByText('Tin 45')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
    expect(screen.getAllByText(BLOCK)).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Hữu ích' }));
    await flush();
    expect(server.calls.filter((call) => call.path.endsWith('/feedback')).map((call) => call.path)).toEqual(['/ai/messages/44/feedback']);
  });

  it('a page that cannot be read says so on the control itself, keeps what is shown, and pressing it reads the same page', async () => {
    let lost = true;
    const server = await open((call) => (call.path.includes('cursor=26') && lost ? new NetworkError() : undefined));
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    // The sentence and the way to try again are the one control that was pressed: nothing is added above the log.
    const retry = await screen.findByRole('button', { name: 'Chưa tải được tin nhắn cũ hơn. Thử lại' });
    expect(shown()).toEqual(range(26, 45));
    expect(screen.queryByRole('button', { name: OLDER })).toBeNull();
    lost = false;
    await fireEvent.press(retry);
    await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
    expect(screen.queryByText(/Chưa tải được tin nhắn cũ hơn/)).toBeNull();
    expect(shown()).toEqual(range(6, 45));
    expect(reads(server).slice(1)).toEqual(['?limit=20&order=desc&cursor=26', '?limit=20&order=desc&cursor=26']);
  });

  it('a turn made here stays last, once, when the page before is read after it', async () => {
    const server = await open(chatOnly(() => sseAnswer({ conversationId: 9, messageId: 47, text: 'Trả lời mới' })));
    await ask('Câu mới');
    await waitFor(() => expect(screen.getByText('Trả lời mới')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
    expect(shown()).toEqual(range(6, 45));
    expect(screen.getAllByText('Câu mới')).toHaveLength(1);
    expect(screen.getAllByText('Trả lời mới')).toHaveLength(1);
    expect(reads(server)).toEqual(['?limit=20&order=desc', '?limit=20&order=desc&cursor=26']);
    // The block is under the answer just given.
    expect(screen.getAllByText(BLOCK)).toHaveLength(1);
  });

  it('says "Đang tải tin nhắn cũ hơn…" while the page is on its way', async () => {
    let answer: (response: Response) => void = () => undefined;
    await open((call) => (call.path.includes('cursor=26') ? new Promise<Response>((resolve) => (answer = resolve)) : undefined));
    const control = screen.getByTestId('assistant-older');
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    // The same control, busy: a screen reader's focus stays on it (review of Pha D).
    expect(screen.getByRole('button', { name: 'Đang tải tin nhắn cũ hơn…' })).toBe(control);
    expect(control.props.accessibilityState).toMatchObject({ busy: true });
    await act(async () => answer(historyPage({ path: `${messagesPath(9)}?limit=20&order=desc&cursor=26` }, 9, long) as Response));
    await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
    expect(screen.queryByText('Đang tải tin nhắn cũ hơn…')).toBeNull();
  });

  it('does not jump to the end when older messages come in above, and still follows a new answer down', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    try {
      let page: (response: Response) => void = () => undefined;
      await open((call) => (call.path.includes('cursor=26') ? new Promise<Response>((resolve) => (page = resolve)) : call.path === CHAT ? sseAnswer({ conversationId: 9, messageId: 47, text: 'Trả lời mới' }) : undefined));
      // The handler of the render on screen now, as the native view calls it.
      const resized = () => act(async () => void screen.getByLabelText('Cuộc trò chuyện với trợ lý').props.onContentSizeChange(390, 2000));
      await resized();
      expect(toEnd).toHaveBeenCalled();
      toEnd.mockClear();
      await fireEvent.press(screen.getByRole('button', { name: OLDER }));
      // The control may change its height while it loads (large text), then the page arrives: both changes are at the top.
      await resized();
      await act(async () => page(historyPage({ path: `${messagesPath(9)}?limit=20&order=desc&cursor=26` }, 9, long) as Response));
      await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
      await resized();
      expect(toEnd).not.toHaveBeenCalled();
      await ask('Câu mới');
      await waitFor(() => expect(screen.getByText('Trả lời mới')).toBeTruthy());
      await resized();
      expect(toEnd).toHaveBeenCalled();
    } finally {
      toEnd.mockRestore();
    }
  });

  it('reads the failure out on iOS, and the control that was pressed is still the one on screen', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    try {
      await open((call) => (call.path.includes('cursor=26') ? new NetworkError() : undefined));
      const control = screen.getByTestId('assistant-older');
      await fireEvent.press(control);
      await waitFor(() => expect(announce).toHaveBeenCalledWith('Chưa tải được tin nhắn cũ hơn.'));
      expect(screen.getByRole('button', { name: 'Chưa tải được tin nhắn cũ hơn. Thử lại' })).toBe(control);
      // One mechanism on both platforms: the announcement, no live region.
      expect(control.props.accessibilityLiveRegion).toBeUndefined();
      // A second failure, after "Thử lại", is read out again.
      expect(announce).toHaveBeenCalledTimes(1);
      await fireEvent.press(control);
      await waitFor(() => expect(announce).toHaveBeenCalledTimes(2));
    } finally {
      platform.restore();
      announce.mockRestore();
    }
  });

  it('follows the end for a question sent while an older page is still on its way', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    try {
      await open((call) => (call.path.includes('cursor=26') ? new Promise<Response>(() => undefined) : call.path === CHAT ? sseAnswer({ conversationId: 9, messageId: 47, text: 'Trả lời mới' }) : undefined));
      const resized = () => act(async () => void screen.getByLabelText('Cuộc trò chuyện với trợ lý').props.onContentSizeChange(390, 2000));
      await resized();
      await fireEvent.press(screen.getByRole('button', { name: OLDER }));
      toEnd.mockClear();
      // The control keeps its height while it loads: the next change of size is the question at the end.
      await ask('Câu mới');
      await waitFor(() => expect(screen.getByText('Trả lời mới')).toBeTruthy());
      await resized();
      expect(toEnd).toHaveBeenCalled();
    } finally {
      toEnd.mockRestore();
    }
  });

  it('a turn made here is not shown a second time when an older page holds its stored copy', async () => {
    // Contrived by hand, as after a first read that failed and many turns: the newest page is all turns made here
    // (dropped), and the page before it holds the stored copy of the first of them (ids 21 and 22).
    let firstRead = true;
    const server = aiServer((call) => {
      if (call.path === CHAT) return sseAnswer({ conversationId: 9, messageId: 22, text: 'Trả lời tại đây' });
      if (!call.path.startsWith(messagesPath(9))) return undefined;
      if (call.path.includes('cursor=')) return ok({ items: [message(22, 'model', 'Trả lời tại đây'), message(21, 'user', 'Câu tại đây'), message(20, 'model', 'Tin cũ')], nextCursor: null });
      if (firstRead) return ((firstRead = false), new NetworkError());
      return ok({ items: [message(31, 'model', 'Tin mới'), message(30, 'user', 'Hỏi mới')], nextCursor: 30 });
    });
    await show(server, '9');
    await ask('Câu tại đây');
    await waitFor(() => expect(screen.getByText('Trả lời tại đây')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Tin mới')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: OLDER }));
    await waitFor(() => expect(screen.getByText('Tin cũ')).toBeTruthy());
    expect(screen.getAllByText('Câu tại đây')).toHaveLength(1);
    expect(screen.getAllByText('Trả lời tại đây')).toHaveLength(1);
  });

  it('a change at the end that did not resize the log does not make the next older page jump to the end', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    try {
      let n = 0;
      await open((call) => (call.path === CHAT ? (n++ === 0 ? fail(429, 'AI_RATE_LIMITED') : fail(409, 'AI_TURN_IN_PROGRESS')) : undefined));
      const resized = () => act(async () => void screen.getByLabelText('Cuộc trò chuyện với trợ lý').props.onContentSizeChange(390, 2000));
      await ask('Câu mới');
      await resized();
      // "Thử lại" is refused with another sentence of the same height: no change of size is reported.
      await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
      await flush();
      toEnd.mockClear();
      await fireEvent.press(screen.getByRole('button', { name: OLDER }));
      await waitFor(() => expect(screen.getByText('Tin 6')).toBeTruthy());
      await resized();
      expect(toEnd).not.toHaveBeenCalled();
    } finally {
      toEnd.mockRestore();
    }
  });

  it('still follows what grows at the end without a new message: the roleplay form of a new conversation', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    try {
      await show(aiServer());
      const resized = () => act(async () => void screen.getByLabelText('Cuộc trò chuyện với trợ lý').props.onContentSizeChange(390, 900));
      await resized();
      toEnd.mockClear();
      await fireEvent.press(screen.getByRole('button', { name: /^Nhập vai/ }));
      await resized();
      expect(toEnd).toHaveBeenCalled();
    } finally {
      toEnd.mockRestore();
    }
  });
});
