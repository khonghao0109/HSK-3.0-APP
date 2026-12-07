/** The AI routes on mobile (M7.4d3 Pha A): chat-spec §6, §6.1 and the events of `ai-chat.sink.ts`. */
import { ContractError } from '../api/client';
import { fetchWithTimeout, REQUEST_TIMEOUT_MS, STREAM_START_TIMEOUT_MS } from '../api/timeout';
import { AiChatError, deleteAllConversations, deleteConversation, listConversations, readConversation, readStatus, saveTutor, sendChat } from '../ai/ai-api';
import { NetworkError } from '../auth/session';
import { aiServer, answer, answerEvents, available, CHAT, CONVERSATIONS, fail, failWith, message, messagesPath, ok, RESETS_AT, SETTINGS, sse } from '../../test-support/ai-fixtures';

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

  it('hands the caller\'s signal to the request', async () => {
    const server = aiServer();
    const gone = new AbortController();
    await sendChat(server.session, body, {}, gone.signal);
    expect(server.of('POST', CHAT)[0].signal).toBe(gone.signal);
  });
});

describe('AI history', () => {
  it('reads one page of conversations after a cursor', async () => {
    const page = { items: [{ id: 9, kind: 'assistant', createdAt: RESETS_AT }], nextCursor: 9 };
    const server = aiServer((call) => (call.path.startsWith(CONVERSATIONS) && call.method === 'GET' ? ok(page) : undefined));
    expect(await listConversations(server.session, 20)).toEqual(page);
    expect(server.calls.map((call) => call.path)).toEqual([`${CONVERSATIONS}?limit=20&cursor=20`]);
  });

  it('reads a conversation page by page until its last message', async () => {
    const pages = [
      { items: [message(1, 'user', 'a'), message(2, 'model', 'b')], nextCursor: 2 },
      { items: [message(3, 'user', 'c')], nextCursor: null },
    ];
    const server = aiServer((call) => (call.path.startsWith(messagesPath(5)) ? ok(pages.shift()) : undefined));
    expect((await readConversation(server.session, 5, never)).map((item) => item.text)).toEqual(['a', 'b', 'c']);
    expect(server.calls.map((call) => call.path)).toEqual([`${messagesPath(5)}?limit=100`, `${messagesPath(5)}?limit=100&cursor=2`]);
  });

  it('deletes one conversation, or all of them', async () => {
    const server = aiServer();
    await deleteConversation(server.session, 5);
    await deleteAllConversations(server.session);
    expect(server.calls.map((call) => `${call.method} ${call.path}`)).toEqual([`DELETE ${CONVERSATIONS}/5`, `DELETE ${CONVERSATIONS}`]);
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
