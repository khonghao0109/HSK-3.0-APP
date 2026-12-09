/** A tiny in-memory AI server for the chat tests (chat-spec §6 shapes; `ai-chat.sink.ts` for the events). */
import type { AuthSession } from '../src/auth/session';
import { fail, meta, ok } from './review-fixtures';

export { fail, meta, ok };

export const STATUS = '/ai/status';
export const CHAT = '/ai/chat';
export const CONVERSATIONS = '/ai/conversations';
export const SETTINGS = '/ai/settings';
export const messagesPath = (id: number) => `${CONVERSATIONS}/${id}/messages`;

export const RESETS_AT = '2026-12-07T17:00:00.000Z';
export const available = (over: object = {}) => ({ available: true, tutorEnabled: true, used: 3, limit: 10, remaining: 7, resetsAt: RESETS_AT, ...over });

export const message = (id: number, role: 'user' | 'model', text: string, over: object = {}) => ({
  id,
  role,
  text,
  citations: [],
  incomplete: false,
  refused: false,
  outOfCurriculum: false,
  createdAt: '2026-12-07T03:30:00.000Z',
  feedbackRating: null,
  ...over,
});

export const answer = (over: object = {}) => ({
  conversationId: 5,
  messageId: 12,
  remaining: 6,
  resetsAt: RESETS_AT,
  text: '你好',
  citations: [],
  outOfCurriculum: false,
  refused: false,
  incomplete: false,
  nextActions: [] as unknown[],
  ...over,
});

/** An error envelope with `error.details`, as the exception filter writes extra fields. */
export const failWith = (status: number, code: string, details: object) =>
  new Response(JSON.stringify({ success: false, error: { code, message: 'x', details }, meta }), { status });

export type SseEvent = [name: string, data: object];
const frame = ([name, data]: SseEvent) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

export const answerEvents = (over: object = {}): SseEvent[] => {
  const full = answer(over);
  return [
    ['meta', { conversationId: full.conversationId, messageId: full.messageId, remaining: full.remaining, resetsAt: full.resetsAt }],
    ['delta', { text: full.text }],
    ['citations', { items: full.citations }],
    ['done', { outOfCurriculum: full.outOfCurriculum, refused: full.refused, ...(full.nextActions.length > 0 ? { nextActions: full.nextActions } : {}) }],
  ];
};

/** An event stream the test feeds by hand: `push` events or raw text, then `close` or `fail`. */
export function sse() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  return {
    response: new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } }),
    push: (...events: SseEvent[]) => controller.enqueue(encoder.encode(events.map(frame).join(''))),
    raw: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
    fail: () => controller.error(new TypeError('Network request failed')),
  };
}

/** A whole answer as one closed stream. */
export function sseAnswer(over: object = {}) {
  const stream = sse();
  stream.push(...answerEvents(over));
  stream.close();
  return stream.response;
}

/**
 * `GET /ai/conversations/:id/messages` as the backend pages it (api.md A.14): `order=desc` reads newest first, the
 * cursor is the id of the last item of the page before and keeps its order. `call` is undefined for any other path.
 */
export function historyPage(call: { path: string }, id: number, all: readonly { id: number }[]): Response | undefined {
  const [bare, query = ''] = call.path.split('?');
  if (bare !== messagesPath(id)) return undefined;
  const params = new URLSearchParams(query);
  const desc = params.get('order') === 'desc';
  const cursor = Number(params.get('cursor') ?? 0);
  const limit = Number(params.get('limit') ?? 20);
  const sorted = [...all].sort((x, y) => (desc ? y.id - x.id : x.id - y.id));
  const rest = cursor ? sorted.filter((item) => (desc ? item.id < cursor : item.id > cursor)) : sorted;
  const items = rest.slice(0, limit);
  return ok({ items, nextCursor: rest.length > limit ? items[items.length - 1].id : null });
}

export type AiCall = { method: string; path: string; body: unknown; headers: Headers; signal: AbortSignal | null };
type Reply = Response | Error | Promise<Response> | undefined;

/** `route` answers a call or leaves it to the default: a granted account with no history that answers "你好". */
export function aiServer(route: (call: AiCall) => Reply = () => undefined) {
  const calls: AiCall[] = [];
  const request = jest.fn(async (path: string, init?: RequestInit): Promise<Response> => {
    const call: AiCall = {
      method: init?.method ?? 'GET',
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      headers: new Headers(init?.headers),
      signal: init?.signal ?? null,
    };
    calls.push(call);
    const given = route(call);
    if (given instanceof Error) throw given;
    if (given) return given;
    const [bare] = path.split('?');
    if (call.method === 'GET' && bare === STATUS) return ok(available());
    if (call.method === 'GET' && bare === CONVERSATIONS) return ok({ items: [], nextCursor: null });
    if (call.method === 'GET' && bare.endsWith('/messages')) return ok({ items: [], nextCursor: null });
    if (call.method === 'POST' && bare === CHAT) return sseAnswer();
    if (call.method === 'PUT' && bare === SETTINGS) return ok(call.body);
    if (call.method === 'DELETE') return ok(null);
    return fail(404, 'NOT_FOUND');
  });
  const session: AuthSession = {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: async () => 'signed-in',
    login: async () => undefined,
    register: async () => undefined,
    request,
    logout: jest.fn(async () => undefined),
  };
  const of = (method: string, path: string) => calls.filter((call) => call.method === method && call.path.split('?')[0] === path);
  return { calls, session, of };
}
