/** The AI routes on mobile (M7.4d3 Pha A): chat-spec §6, §6.1 and the events of `ai-chat.sink.ts`. */
import { ContractError } from '../api/client';
import { fetchWithTimeout, REQUEST_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS, STREAM_START_TIMEOUT_MS } from '../api/timeout';
import { AiChatError, deleteAllConversations, deleteConversation, listConversations, readMessages, readStatus, saveFeedback, saveTutor, sendChat } from '../ai/ai-api';
import { NetworkError } from '../auth/session';
import { aiServer, answer, answerEvents, available, CHAT, CONVERSATIONS, fail, failWith, historyPage, message, messagesPath, ok, RESETS_AT, SETTINGS, sse } from '../../test-support/ai-fixtures';

const ID = '3f2b8c1e-5a47-4d0b-9c1a-7e6f5d4c3b2a';
const body = { clientEventId: ID, message: '把 và 被 khác gì?' };
const never = new AbortController().signal;

describe('AI status', () => {
  it('reads a granted account and a hidden one', async () => {
    expect(await readStatus(aiServer().session)).toEqual(available());
    expect(await readStatus(aiServer(() => ok({ available: false })).session)).toEqual({ available: false });
    expect(await readStatus(aiServer(() => ok({ available: false, hasHistory: true })).session)).toEqual({ available: false, hasHistory: true });
  });

  it('refuses a status without `available`', async () => {
    await expect(readStatus(aiServer(() => ok({ remaining: 3 })).session)).rejects.toBeInstanceOf(ContractError);
  });
});

describe('AI chat: sending one message', () => {
  it('asks for an event stream and sends ids and the message only, never a context', async () => {
    const server = aiServer();
    await sendChat(server.session, { ...body, conversationId: 5 }, {}, never);
    const [call] = server.of('POST', CHAT);
    expect(call.headers.get('accept')).toBe('text/event-stream');
    expect(call.body).toEqual({ clientEventId: ID, conversationId: 5, message: body.message });
  });

  it('reports meta and each piece of text as they arrive, then returns the whole answer', async () => {
    const stream = sse();
    const server = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const seen: unknown[] = [];
    const sent = sendChat(server.session, body, { meta: (meta) => seen.push(meta), delta: (text) => seen.push(text) }, never);
    stream.push(['meta', { conversationId: 5, messageId: 12, remaining: 6, resetsAt: RESETS_AT }], ['delta', { text: '你' }]);
    // An event cut in two by the network is one event.
    stream.raw('event: delta\ndata: {"te');
    stream.raw('xt":"好"}\n\n');
    stream.push(['citations', { items: [{ type: 'word', wordId: 3, label: '把 bǎ' }, { type: 'lesson', lessonId: 4 }, { type: 'later', x: 1 }] }], ['done', { outOfCurriculum: true, refused: false }]);
    stream.close();
    expect(await sent).toEqual(
      answer({ outOfCurriculum: true, citations: [{ type: 'word', wordId: 3, label: '把 bǎ' }, { type: 'lesson', lessonId: 4 }] }),
    );
    expect(seen).toEqual([{ conversationId: 5, messageId: 12, remaining: 6, resetsAt: RESETS_AT }, '你', '好']);
  });

  it('reads one JSON envelope with the same content when the server does not stream', async () => {
    const server = aiServer((call) => (call.path === CHAT ? ok(answer({ text: 'Xin chào', incomplete: true, error: { code: 'AI_PROVIDER_BUSY', refunded: false } })) : undefined));
    expect(await sendChat(server.session, body, {}, never)).toEqual(answer({ text: 'Xin chào', incomplete: true }));
  });

  it.each([
    ['an `error` event', (stream: ReturnType<typeof sse>) => (stream.push(['error', { code: 'AI_PROVIDER_BUSY', refunded: false }]), stream.close())],
    ['a stream that closes without `done`', (stream: ReturnType<typeof sse>) => stream.close()],
    ['a connection lost after text arrived', (stream: ReturnType<typeof sse>) => stream.fail()],
  ])('an answer that broke off with %s is incomplete and keeps its text', async (_name, end) => {
    const stream = sse();
    const server = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const sent = sendChat(server.session, body, {}, never);
    stream.push(...answerEvents().slice(0, 2));
    // Read first: a stream that errors drops what was not read yet.
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    end(stream);
    expect(await sent).toEqual(answer({ incomplete: true }));
  });

  it('a stream lost before `meta` is a network failure: nothing was answered', async () => {
    const stream = sse();
    const server = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const sent = sendChat(server.session, body, {}, never);
    stream.fail();
    await expect(sent).rejects.toBeInstanceOf(NetworkError);
  });

  it('keeps the code and the times of a refusal', async () => {
    const quota = aiServer((call) => (call.path === CHAT ? failWith(429, 'AI_DAILY_QUOTA_EXCEEDED', { resetsAt: RESETS_AT }) : undefined));
    const error = await sendChat(quota.session, body, {}, never).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AiChatError);
    expect(error).toMatchObject({ status: 429, code: 'AI_DAILY_QUOTA_EXCEEDED', details: { resetsAt: RESETS_AT } });

    const busy = aiServer((call) => (call.path === CHAT ? failWith(503, 'AI_PROVIDER_BUSY', { retryAfterSeconds: 30 }) : undefined));
    await expect(sendChat(busy.session, body, {}, never)).rejects.toMatchObject({ code: 'AI_PROVIDER_BUSY', details: { retryAfterSeconds: 30 } });

    const plain = aiServer((call) => (call.path === CHAT ? fail(409, 'AI_TURN_IN_PROGRESS') : undefined));
    await expect(sendChat(plain.session, body, {}, never)).rejects.toMatchObject({ status: 409, code: 'AI_TURN_IN_PROGRESS', details: {} });
  });

  it('a refusal whose body never arrives is a network failure, not a refusal without a code', async () => {
    const stalled = new Response(null, { status: 404 });
    stalled.json = () => Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const server = aiServer((call) => (call.path === CHAT ? stalled : undefined));
    await expect(sendChat(server.session, body, {}, never)).rejects.toBeInstanceOf(NetworkError);
  });

  it('sends a context of ids as given, and nothing else beside it', async () => {
    const server = aiServer();
    const context = { type: 'exam_question' as const, attemptId: 31, questionKey: 'q4' };
    await sendChat(server.session, { ...body, context }, {}, never);
    expect(server.of('POST', CHAT)[0].body).toEqual({ clientEventId: ID, message: body.message, context });
  });

  it('keeps the next steps it knows how to open and drops any other, without failing the answer', async () => {
    const actions = [{ label: 'Ôn 18 thẻ đến hạn', target: { type: 'review' } }, { label: 'Xem bài', target: { type: 'lesson', lessonId: 3 } }, { label: 7 }, 'x'];
    const stream = sse();
    stream.push(...answerEvents().slice(0, 3), ['done', { outOfCurriculum: false, refused: false, nextActions: actions }]);
    stream.close();
    const streamed = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const wanted = answer({ nextActions: [{ label: 'Ôn 18 thẻ đến hạn', target: 'review' }] });
    expect(await sendChat(streamed.session, body, {}, never)).toEqual(wanted);
    const whole = aiServer((call) => (call.path === CHAT ? ok(answer({ nextActions: actions })) : undefined));
    expect(await sendChat(whole.session, body, {}, never)).toEqual(wanted);
  });

  it('the request ends when the caller gives it up, not before', async () => {
    const stream = sse();
    const server = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const gone = new AbortController();
    void sendChat(server.session, body, {}, gone.signal).catch(() => undefined);
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    const [call] = server.of('POST', CHAT);
    expect(call.signal?.aborted).toBe(false);
    gone.abort();
    expect(call.signal?.aborted).toBe(true);
    stream.close();
  });
});

describe('AI history', () => {
  it('reads one page of conversations after a cursor', async () => {
    const page = { items: [{ id: 9, kind: 'assistant', createdAt: RESETS_AT }], nextCursor: 9 };
    const server = aiServer((call) => (call.path.startsWith(CONVERSATIONS) && call.method === 'GET' ? ok(page) : undefined));
    // `title` and `preview` are optional in OpenAPI: a reply without them reads as null, one with them keeps them.
    expect(await listConversations(server.session, 20)).toEqual({ items: [{ ...page.items[0], title: null, preview: null }], nextCursor: 9 });
    page.items[0] = { ...page.items[0], title: 'Câu đầu', preview: 'Trả lời đầu' } as (typeof page.items)[number];
    expect((await listConversations(server.session, 20)).items[0]).toMatchObject({ title: 'Câu đầu', preview: 'Trả lời đầu' });
    expect(server.calls.map((call) => call.path)).toEqual([`${CONVERSATIONS}?limit=20&cursor=20`, `${CONVERSATIONS}?limit=20&cursor=20`]);
  });

  it('reads one page of a conversation, newest first, and hands it back oldest first with the cursor of the page before', async () => {
    const all = [1, 2, 3, 4, 5].map((id) => message(id, id % 2 ? 'user' : 'model', `m${id}`));
    const server = aiServer((call) => historyPage({ path: call.path.replace('limit=20', 'limit=2') }, 5, all));
    const newest = await readMessages(server.session, 5, never);
    expect(newest.items.map((item) => item.text)).toEqual(['m4', 'm5']);
    expect(newest.nextCursor).toBe(4);
    const before = await readMessages(server.session, 5, never, 4);
    expect(before.items.map((item) => item.text)).toEqual(['m2', 'm3']);
    // The cursor keeps the order it was given under (api.md A.14).
    expect(server.calls.map((call) => call.path)).toEqual([`${messagesPath(5)}?limit=20&order=desc`, `${messagesPath(5)}?limit=20&order=desc&cursor=4`]);
  });

  it('deletes one conversation, or all of them', async () => {
    const server = aiServer();
    await deleteConversation(server.session, 5);
    await deleteAllConversations(server.session);
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([`DELETE ${CONVERSATIONS}/5`, `DELETE ${CONVERSATIONS}`]);
  });

  it('saves a rating of an answer, with the reason and note only when given', async () => {
    const server = aiServer((call) => (call.path === '/ai/messages/12/feedback' ? ok({ messageId: 12, rating: (call.body as { rating: string }).rating, reason: null, note: null }, 201) : undefined));
    expect(await saveFeedback(server.session, 12, { rating: 'helpful' })).toBe('helpful');
    expect(await saveFeedback(server.session, 12, { rating: 'report', reason: 'Thông tin sai', note: 'ví dụ sai' })).toBe('report');
    expect(server.calls.map((call) => call.body)).toEqual([{ rating: 'helpful' }, { rating: 'report', reason: 'Thông tin sai', note: 'ví dụ sai' }]);
  });

  it('saves the tutor switch and returns what the server kept', async () => {
    const server = aiServer();
    expect(await saveTutor(server.session, false)).toBe(false);
    expect(server.of('PUT', SETTINGS)[0].body).toEqual({ tutorEnabled: false });
  });
});

describe('request timeout and an event stream', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const stream = { headers: { accept: 'text/event-stream' } };
  const pending = (init: RequestInit) => {
    let signal: AbortSignal | undefined;
    void fetchWithTimeout((_input, given) => ((signal = given?.signal ?? undefined), new Promise<Response>(() => undefined)), 'http://x', init).catch(() => undefined);
    return () => signal?.aborted;
  };

  it('waits longer than the backend does for the first event of a stream (it starts with the first word of the answer)', () => {
    const aborted = pending(stream);
    jest.advanceTimersByTime(60_000);
    expect(aborted()).toBe(false);
    jest.advanceTimersByTime(STREAM_START_TIMEOUT_MS - 60_000);
    expect(aborted()).toBe(true);
  });

  it('still gives every other request up after the usual time', () => {
    const aborted = pending({ headers: { accept: 'application/json' } });
    jest.advanceTimersByTime(REQUEST_TIMEOUT_MS);
    expect(aborted()).toBe(true);
  });

  it('stops counting once the stream has started; the caller can still give up', async () => {
    const stream = sse();
    let signal: AbortSignal | undefined;
    const gone = new AbortController();
    await fetchWithTimeout(async (_input, init) => ((signal = init?.signal ?? undefined), stream.response), 'http://x', { signal: gone.signal });
    jest.advanceTimersByTime(REQUEST_TIMEOUT_MS * 4);
    expect(signal?.aborted).toBe(false);
    gone.abort();
    expect(signal?.aborted).toBe(true);
  });
});

describe('an answer whose stream stands still (A1)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const tick = async (ms: number) => {
    await jest.advanceTimersByTimeAsync(ms);
  };

  it('is given up after 75 s without a byte: what arrived stays, marked as broken off', async () => {
    const stream = sse();
    const server = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const sent = sendChat(server.session, body, {}, never);
    stream.push(...answerEvents().slice(0, 2));
    await tick(STREAM_IDLE_TIMEOUT_MS - 1000);
    // A byte within the time starts the wait again.
    stream.push(['delta', { text: '！' }]);
    await tick(STREAM_IDLE_TIMEOUT_MS - 1000);
    let settled = false;
    void sent.then(() => (settled = true));
    await tick(0);
    expect(settled).toBe(false);
    await tick(1000);
    expect(await sent).toEqual(answer({ text: '你好！', incomplete: true }));
    // The cancel travels from the response body to its source over a few turns of the loop.
    // The request itself is given up, not only the reading of it.
    expect(server.of('POST', CHAT)[0].signal?.aborted).toBe(true);
  });

  it('before `meta` it is a network failure, so the same event can be sent again', async () => {
    const stream = sse();
    const server = aiServer((call) => (call.path === CHAT ? stream.response : undefined));
    const sent = sendChat(server.session, body, {}, never).catch((reason: unknown) => reason);
    await tick(STREAM_IDLE_TIMEOUT_MS);
    expect(await sent).toBeInstanceOf(NetworkError);
  });
});

describe('sendChat: the listener on the screen\'s abort signal (Pha C, A4)', () => {
  const body = { clientEventId: '00000000-0000-4000-8000-000000000001', message: 'x' };
  const watched = () => {
    const gone = new AbortController();
    const add = jest.spyOn(gone.signal, 'addEventListener');
    const remove = jest.spyOn(gone.signal, 'removeEventListener');
    const left = () => add.mock.calls.filter(([, listener]) => !remove.mock.calls.some(([, removed]) => removed === listener)).length;
    return { gone, add, left };
  };

  it('is taken off again when the answer has arrived', async () => {
    const { gone, add, left } = watched();
    await sendChat(aiServer().session, body, {}, gone.signal);
    await sendChat(aiServer().session, body, {}, gone.signal);
    expect(add).toHaveBeenCalledTimes(2);
    expect(left()).toBe(0);
  });

  it('is taken off again when the send is refused, and when there is no network', async () => {
    const { gone, left } = watched();
    await expect(sendChat(aiServer(() => fail(429, 'AI_RATE_LIMITED')).session, body, {}, gone.signal)).rejects.toBeInstanceOf(AiChatError);
    await expect(sendChat(aiServer(() => new NetworkError()).session, body, {}, gone.signal)).rejects.toBeInstanceOf(NetworkError);
    expect(left()).toBe(0);
  });

  it('a stream that cannot be read (an event before `meta`) ends its request: nothing is left reading it', async () => {
    const stream = sse();
    const server = aiServer(() => stream.response);
    stream.push(['delta', { text: 'x' }]);
    await expect(sendChat(server.session, body, {}, new AbortController().signal)).rejects.toBeInstanceOf(ContractError);
    expect(server.of('POST', CHAT)[0].signal?.aborted).toBe(true);
  });
});
