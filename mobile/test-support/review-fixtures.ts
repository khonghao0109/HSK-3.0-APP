/** A tiny in-memory review server for the screen tests (api.md A.7b shapes). */
export const meta = { requestId: 'r', timestamp: '2026-12-07T00:00:00.000Z' };
export const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
export const fail = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code, message: 'x' }, meta }), { status });

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const inMs = (ms: number) => ({ state: 'learning', dueAt: new Date(Date.now() + ms + 30_000).toISOString(), intervalDays: 0 });

export function card(cardId: number, hanzi: string, over: { vi?: string | null; en?: string; audio?: number | null; example?: string | null; pinyin?: string; wordId?: number } = {}) {
  return {
    cardId,
    state: 'new',
    dueAt: meta.timestamp,
    word: {
      id: over.wordId ?? cardId * 10,
      hanzi,
      traditional: null,
      pinyin: over.pinyin ?? 'xue2 xi2',
      pinyinTone: over.pinyin ?? 'xue2 xi2',
      example: over.example ?? null,
      meanings: [{ order: 1, en: over.en ?? 'to study', vi: over.vi === undefined ? 'học tập' : over.vi, partOfSpeech: null, usage: null, note: null }],
      levels: [],
      sources: [],
      audio: over.audio ? { mediaId: over.audio, mimeType: 'audio/mpeg', duration: 1 } : null,
    },
    preview: { again: inMs(MINUTE), hard: inMs(6 * MINUTE), good: inMs(DAY), easy: inMs(4 * DAY) },
  };
}

export const session = (over: object = {}) => ({
  sessionId: 41,
  status: 'in_progress',
  plannedCount: 3,
  reviewedCount: 0,
  startedAt: meta.timestamp,
  expiresAt: meta.timestamp,
  ...over,
});

export const summary = (over: object = {}) => ({
  again: 1,
  hard: 0,
  good: 1,
  easy: 1,
  remembered: 2,
  forgot: 1,
  retentionPercent: 67,
  totalDurationMs: 125_000,
  ...over,
});

export type Call = { method: string; path: string; body: unknown; key: string | null };
type Reply = Response | Error | Promise<Response> | undefined;

/**
 * `route` answers a call or leaves it to the default: one session of the given cards, each grade
 * accepted, then the summary. Every call is recorded with its body and Idempotency-Key.
 */
export function reviewServer(cards: ReturnType<typeof card>[], route: (call: Call) => Reply = () => undefined) {
  const calls: Call[] = [];
  const graded: number[] = [];
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? 'GET',
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      key: new Headers(init?.headers).get('Idempotency-Key'),
    };
    calls.push(call);
    const given = route(call);
    if (given instanceof Error) throw given;
    if (given) return given;
    const counts = { reviewedCount: graded.length, plannedCount: cards.length };
    if (path === '/review/sessions/current') return ok({ session: session(counts), items: cards.filter((item) => !graded.includes(item.cardId)) });
    if (path === '/review/sessions') return ok({ created: true, session: session(counts) }, 201);
    if (path.endsWith('/reviews')) {
      const body = call.body as { cardId: number; grade: string };
      graded.push(body.cardId);
      return ok({ replayed: false, cardId: body.cardId, grade: body.grade, next: inMs(DAY), session: { ...counts, reviewedCount: graded.length } }, 201);
    }
    if (path.endsWith('/complete')) return ok({ session: session({ ...counts, status: 'completed', expiresAt: null }), summary: summary() });
    if (/^\/media\/\d+\/access$/.test(path)) return ok({ url: `/api/v1${path.replace('access', 'content')}?token=t`, expiresAt: meta.timestamp });
    throw new Error(`unexpected ${call.method} ${path}`);
  });
  const of = (method: string, end: string) => calls.filter((call) => call.method === method && call.path.endsWith(end));
  return { request, calls, graded, grades: () => of('POST', '/reviews'), creates: () => of('POST', '/review/sessions'), completes: () => of('POST', '/complete') };
}
