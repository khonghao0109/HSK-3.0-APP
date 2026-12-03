import { parseSaveResult, parseWordDetail, parseWordSaved } from '../api/dictionary-contract';
import { ApiError, NetworkError, type AuthSession } from '../auth/session';
import { loadWordDetails, readAllSaved, saveWords } from '../learn/vocabulary-data';

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const envelope = (data: unknown) => ({ success: true, data, meta });

// `GET /dictionary/words/:id` as in docs/api/api.md A.5.
const detailBody = {
  id: 12,
  hanzi: '学习',
  traditional: '學習',
  pinyin: 'xué xí',
  pinyinTone: 'xue2 xi2',
  example: '我每天都学习中文。',
  meanings: [{ order: 1, en: 'to study', vi: 'học tập', partOfSpeech: 'verb', usage: null, note: null }],
  levels: [{ code: 'HSK1', name: 'HSK 1' }],
  sources: [],
  audio: null,
  examples: [{ hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí Zhōngwén.', vi: 'Tôi đang học tiếng Trung.', en: null, audio: null }],
  related: [],
};

describe('dictionary contract (A.5)', () => {
  it('keeps only the example sentences, the old example and meaning + part of speech', () => {
    expect(parseWordDetail(envelope(detailBody))).toEqual({
      example: '我每天都学习中文。',
      meanings: [{ vi: 'học tập', partOfSpeech: 'verb' }],
      examples: [{ hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí Zhōngwén.', vi: 'Tôi đang học tiếng Trung.' }],
    });
  });

  it('reads a meaning without partOfSpeech as null, as the web does', () => {
    expect(parseWordDetail(envelope({ example: null, meanings: [{ vi: null }], examples: [] })).meanings).toEqual([{ vi: null, partOfSpeech: null }]);
  });

  it('rejects a detail without examples and a body outside the envelope', () => {
    expect(() => parseWordDetail(envelope({ example: null, meanings: [] }))).toThrow();
    expect(() => parseWordDetail({ example: null, meanings: [], examples: [] })).toThrow();
  });

  it('reads the saved state, and only accepts a save result that says saved', () => {
    expect(parseWordSaved(envelope({ wordId: 12, saved: false }))).toEqual({ saved: false });
    expect(parseSaveResult(envelope({ wordId: 12, saved: true, eventId: null, occurredAt: null }))).toEqual({ saved: true });
    expect(() => parseSaveResult(envelope({ wordId: 12, saved: false }))).toThrow();
    expect(() => parseWordSaved(envelope({ wordId: 12 }))).toThrow();
  });
});

const ok = (data: unknown, status = 200) => new Response(JSON.stringify(envelope(data)), { status });
const fail = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code, message: 'x' }, meta }), { status });
const consentRequired = () => fail(403, 'CONSENT_REQUIRED');
const wordIdOf = (path: string) => Number(path.split('/')[3]);

type Call = { method: string; path: string; key: string | null };

function fakeSession(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const session: Pick<AuthSession, 'request'> = {
    request: async (path, init) => {
      const call = { method: init?.method ?? 'GET', path, key: new Headers(init?.headers).get('Idempotency-Key') };
      calls.push(call);
      return answer(call);
    },
  };
  return { session, calls };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('loadWordDetails (web vocabulary-unit-view.tsx)', () => {
  it('asks for every word at once and keeps the order of the ids', async () => {
    const waiting: (() => void)[] = [];
    const { session, calls } = fakeSession(
      ({ path }) => new Promise<Response>((resolve) => waiting.push(() => resolve(ok({ example: `例${wordIdOf(path)}`, meanings: [], examples: [] })))),
    );
    const loading = loadWordDetails(session, [4, 7]);
    await tick();
    expect(calls).toEqual([
      { method: 'GET', path: '/dictionary/words/4', key: null },
      { method: 'GET', path: '/dictionary/words/7', key: null },
    ]);
    waiting.reverse().forEach((answer) => answer());
    expect((await loading).map((item) => item?.example)).toEqual(['例4', '例7']);
  });

  it('turns the failure of one word into null and keeps the others', async () => {
    const { session } = fakeSession(({ path }) => {
      const id = wordIdOf(path);
      if (id === 1) return fail(404, 'WORD_NOT_FOUND');
      if (id === 2) throw new NetworkError();
      if (id === 3) return ok({ unexpected: true });
      return ok({ example: null, meanings: [], examples: [] });
    });
    expect(await loadWordDetails(session, [1, 2, 3, 4])).toEqual([null, null, null, { example: null, meanings: [], examples: [] }]);
  });
});

describe('readAllSaved', () => {
  it('is true only when every word reads saved', async () => {
    const all = fakeSession(({ path }) => ok({ wordId: wordIdOf(path), saved: true }));
    expect(await readAllSaved(all.session, [1, 2])).toBe(true);
    expect(all.calls.map((call) => `${call.method} ${call.path}`)).toEqual(['GET /dictionary/words/1/save', 'GET /dictionary/words/2/save']);

    const one = fakeSession(({ path }) => ok({ wordId: wordIdOf(path), saved: wordIdOf(path) === 1 }));
    expect(await readAllSaved(one.session, [1, 2])).toBe(false);
  });

  it.each([
    ['a missing word', () => fail(404, 'WORD_NOT_FOUND')],
    ['a plain 403', () => fail(403, 'FORBIDDEN')],
    ['a bad body', () => ok({})],
    [
      'no network',
      (): Response => {
        throw new NetworkError();
      },
    ],
  ])('is false on %s', async (_name, broken) => {
    const { session } = fakeSession(({ path }) => (wordIdOf(path) === 2 ? broken() : ok({ wordId: 1, saved: true })));
    expect(await readAllSaved(session, [1, 2])).toBe(false);
  });

  it('throws when consent is required, even if another word failed first', async () => {
    const { session } = fakeSession(({ path }) => (wordIdOf(path) === 1 ? fail(500, 'INTERNAL_SERVER_ERROR') : consentRequired()));
    await expect(readAllSaved(session, [1, 2])).rejects.toMatchObject({ status: 403, code: 'CONSENT_REQUIRED' });
  });
});

describe('saveWords ("Lưu để ôn")', () => {
  const keyFor = (wordId: number) => `unit-save-${wordId}`;
  const savedResult = (path: string) => ok({ wordId: wordIdOf(path), saved: true, eventId: '1', occurredAt: meta.timestamp }, 201);

  it('saves one word at a time, in order, each with its own key', async () => {
    const waiting: (() => void)[] = [];
    const { session, calls } = fakeSession(({ path }) => new Promise<Response>((resolve) => waiting.push(() => resolve(savedResult(path)))));
    const saved = new Set<number>();
    const saving = saveWords(session, [3, 5], keyFor, saved);
    await tick();
    expect(calls).toEqual([{ method: 'POST', path: '/dictionary/words/3/save', key: 'unit-save-3' }]);
    waiting[0]?.();
    await tick();
    expect(calls[1]).toEqual({ method: 'POST', path: '/dictionary/words/5/save', key: 'unit-save-5' });
    waiting[1]?.();
    await saving;
    expect([...saved]).toEqual([3, 5]);
  });

  it('stops at the first failure; the retry resends that word with the same key and skips saved ones', async () => {
    let down = true;
    const { session, calls } = fakeSession(({ path }) => (down && wordIdOf(path) === 2 ? fail(503, 'SERVICE_UNAVAILABLE') : savedResult(path)));
    const saved = new Set<number>();
    await expect(saveWords(session, [1, 2, 3], keyFor, saved)).rejects.toBeInstanceOf(ApiError);
    expect([...saved]).toEqual([1]);
    expect(calls.map((call) => call.key)).toEqual(['unit-save-1', 'unit-save-2']);

    down = false;
    calls.length = 0;
    await saveWords(session, [1, 2, 3], keyFor, saved);
    expect(calls.map((call) => call.key)).toEqual(['unit-save-2', 'unit-save-3']);
    expect([...saved]).toEqual([1, 2, 3]);
  });

  it('passes a consent refusal to the caller and marks nothing saved', async () => {
    const { session } = fakeSession(consentRequired);
    const saved = new Set<number>();
    await expect(saveWords(session, [1], keyFor, saved)).rejects.toMatchObject({ status: 403, code: 'CONSENT_REQUIRED' });
    expect(saved.size).toBe(0);
  });
});
