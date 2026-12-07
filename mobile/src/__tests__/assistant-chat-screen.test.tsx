/** Ô chat AI (M7.4d3 Pha A): mockup assistant.html + assistant-states.html, chat-spec §1.3, §4, §5, §6.1. */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useChat } from '../ai/use-chat';
import AssistantChatScreen from '../app/assistant/[id]';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { aiServer, answerEvents, available, CHAT, fail, failWith, message, messagesPath, ok, sse, sseAnswer, STATUS, type AiCall } from '../../test-support/ai-fixtures';

let mockParams: { id: string } = { id: 'new' };
const mockFocusEffects: (() => void)[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => true, canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => void) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        effect();
      }, [effect]),
    Unmatched: () => <Text>unmatched-route</Text>,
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
afterEach(() => {
  for (const spy of consoleSpies) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flush = () => act(async () => undefined);
const show = async (server: ReturnType<typeof aiServer>, id = 'new') => {
  mockParams = { id };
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

describe('Ô chat: hidden unless the account has it (§1.3)', () => {
  it.each([
    ['`available: false`', () => ok({ available: false })],
    ['`available: false` with history left', () => ok({ available: false, hasHistory: true })],
    ['a status that cannot be read', () => fail(500, 'INTERNAL_ERROR')],
    ['no network', () => new NetworkError()],
  ])('with %s the route shows the not-found screen and nothing of the chat', async (_name, reply) => {
    const server = aiServer((call) => (call.path === STATUS ? reply() : undefined));
    await show(server);
    expect(screen.getByText('unmatched-route')).toBeTruthy();
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
    expect(screen.queryByText(/Trợ lý|AI/)).toBeNull();
    expect(server.of('POST', CHAT)).toHaveLength(0);
  });
});

describe('Ô chat: the access went while the screen was open', () => {
  it.each([
    ['`available: false`', () => ok({ available: false })],
    ['403 CONSENT_REQUIRED', () => fail(403, 'CONSENT_REQUIRED')],
  ])('coming back to the screen reads the status again; with %s the chat is gone', async (_name, reply) => {
    let granted = true;
    const server = aiServer((call) => (call.path === STATUS && !granted ? reply() : undefined));
    await show(server);
    expect(input()).toBeTruthy();
    granted = false;
    await act(async () => mockFocusEffects.at(-1)?.());
    await flush();
    expect(screen.getByText('unmatched-route')).toBeTruthy();
    expect(screen.queryByLabelText('Câu hỏi cho trợ lý')).toBeNull();
  });
});

describe('Ô chat: asking', () => {
  it('shows the mockup screen: title, labelled input and send button, the notice, the turns left', async () => {
    await show(aiServer());
    expect(screen.getByRole('header', { name: 'Trợ lý Hán Lộ' })).toBeTruthy();
    expect(input().props.placeholder).toBe('Hỏi thêm điều bạn thắc mắc...');
    expect(input().props.maxLength).toBe(1000);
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
    const hook = await renderHook(() => useChat(null, available(), { leave: () => undefined, restore: () => undefined }), {
      wrapper: ({ children }) => <SessionProvider session={server.session}>{children}</SessionProvider>,
    });
    let results: boolean[] = [];
    await act(async () => {
      results = [hook.result.current.send('một'), hook.result.current.send('hai')];
    });
    expect(results).toEqual([true, false]);
    expect(sent(server).map((body) => body.message)).toEqual(['một']);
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

  it('reads a finished answer out on iOS and marks it as a live region for Android', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const platform = jest.replaceProperty(Platform, 'OS', 'ios');
    await show(aiServer());
    await ask();
    await waitFor(() => expect(announce).toHaveBeenCalledWith('你好'));
    expect(screen.getByTestId('assistant-answer-latest').props.accessibilityLiveRegion).toBe('polite');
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
    expect(screen.getByText('Không kết nối được. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
    expect(screen.getByText(QUESTION)).toBeTruthy();
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('你好')).toBeTruthy());
    expect(sent(server)).toHaveLength(2);
    expect(sent(server)[1]).toEqual(sent(server)[0]);
    expect(screen.queryByText('Không kết nối được. Kiểm tra mạng rồi thử lại.')).toBeNull();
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
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? ok({ items: history, nextCursor: null }) : undefined));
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
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? (lost ? new NetworkError() : ok({ items: history, nextCursor: null })) : undefined));
    await show(server, '9');
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    lost = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.getByText('Câu cũ')).toBeTruthy());
  });

  it('a turn answered while the messages could not be read is shown once when they are read after all', async () => {
    let lost = true;
    const turn = [message(11, 'user', QUESTION), message(12, 'model', '你好')]; // 12: the id the answer came with
    const server = aiServer((call) => (call.path.startsWith(messagesPath(9)) ? (lost ? new NetworkError() : ok({ items: [...history, ...turn], nextCursor: null })) : undefined));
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
    await act(async () => answer(ok({ items: history, nextCursor: null })));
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
      return call.path.startsWith(messagesPath(9)) ? (lost ? new NetworkError() : ok({ items: [...history, ...half], nextCursor: null })) : undefined;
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

  it('an id that is not a conversation is the not-found screen', async () => {
    await show(aiServer(), 'abc');
    expect(screen.getByText('unmatched-route')).toBeTruthy();
  });
});
