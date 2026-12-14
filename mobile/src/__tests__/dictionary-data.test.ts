/** Reads, writes and display rules of the dictionary (web learner-dictionary, api.md A.5), M7.7c Pha C. */
import { ApiError, type AuthSession } from '../auth/session';
import { loadWord, searchDictionary, setWordSaved } from '../dictionary/dictionary-api';
import { normalizeSearchQuery, parseWordId, rowLabel, searchRow, sourceLine, wordFacts, wordView } from '../dictionary/dictionary-model';
import { readWordStrokes } from '../learn/stroke-data';

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const failure = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: 'x' }, meta }), { status });

const item = { id: 31, hanzi: '学生', pinyin: 'xué sheng', pinyinTone: 'xue2 sheng5', meanings: [{ en: 'student', vi: 'học sinh' }], level: 'HSK 1' };
const cedict = { name: 'CC-CEDICT', version: '2026-10', license: 'CC BY-SA 4.0', attribution: 'MDBG' };
const book = { name: 'Giáo trình thử', version: '2', license: 'Khác', attribution: 'Ai đó' };
const page = {
  id: 12,
  hanzi: '学习',
  traditional: '學習',
  pinyin: 'xué xí',
  pinyinTone: 'xue2 xi2',
  example: '我每天都学习中文。',
  meanings: [
    { order: 1, en: 'to study', vi: ' học tập ', partOfSpeech: 'verb', usage: null, note: null },
    { order: 2, en: 'to learn', vi: null, partOfSpeech: null, usage: null, note: null },
    { order: 3, en: 'research', vi: 'nghiên cứu', partOfSpeech: null, usage: null, note: null },
  ],
  levels: [{ code: 'HSK1', name: 'HSK 1' }],
  sources: [cedict, book],
  audio: null,
  examples: [
    { hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí.', vi: ' Tôi đang học. ', en: 'x', source: book, audio: null },
    { hanzi: '他学习历史。', pinyin: null, vi: '  ', en: null, source: book, audio: null },
  ],
  related: [item],
  hanViet: 'học tập',
  characters: [
    { hanzi: '学', hanViet: 'học', strokeCount: 8, radical: { hanzi: '子', hanViet: 'tử', strokeCount: 3 } },
    { hanzi: '习', hanViet: 'tập', strokeCount: null, radical: null },
  ],
};

type Call = { path: string; init?: RequestInit };
function session(answer: (call: Call) => Response) {
  const calls: Call[] = [];
  const request: AuthSession['request'] = async (path, init) => {
    calls.push({ path, init });
    return answer({ path, init });
  };
  return { calls, request };
}

describe('the search query (web normalizeSearchQuery)', () => {
  it.each([
    ['  学习 ', '学习'],
    ['', null],
    ['   ', null],
    ['a'.repeat(64), 'a'.repeat(64)],
    ['a'.repeat(65), null],
  ])('%j → %j', (typed, query) => expect(normalizeSearchQuery(typed)).toBe(query));
});

describe('the word id of the route', () => {
  it.each([
    ['12', 12],
    ['0', null],
    ['012', null],
    ['-3', null],
    ['1.5', null],
    ['abc', null],
    ['2147483648', null],
    [undefined, null],
  ])('%j → %j', (raw, id) => expect(parseWordId(raw)).toBe(id));
});

describe('a result row (Q65, Q70, Q354)', () => {
  it('shows tone marks as one word, the first Vietnamese meaning and the level', () => {
    const row = searchRow(item);
    expect(row).toEqual({ id: 31, hanzi: '学生', pinyin: 'xuésheng', meaning: 'học sinh', level: 'HSK 1' });
    expect(rowLabel(row)).toBe('学生 xuésheng: học sinh, HSK 1');
  });

  it('never falls back to English, and says so', () => {
    const row = searchRow({ ...item, meanings: [{ en: 'student', vi: '  ' }], level: null });
    expect(row.meaning).toBeNull();
    expect(rowLabel(row)).toBe('学生 xuésheng: Chưa có nghĩa tiếng Việt');
  });
});

describe('the word page view (web [id]/page.tsx)', () => {
  const view = wordView(page);

  it('joins the Vietnamese meanings and lists them one by one (Q70, Q324)', () => {
    expect(view.vietnamese).toBe('học tập; nghiên cứu');
    expect(view.meanings).toEqual(['học tập', 'nghiên cứu']);
    expect(view.pinyin).toBe('xuéxí');
    expect(view.level).toBe('HSK 1');
    expect(view.related).toEqual([{ id: 31, hanzi: '学生', pinyin: 'xuésheng', meaning: 'học sinh', level: 'HSK 1' }]);
  });

  it('lists a radical and a stroke count only for the characters that have them (M3.4d)', () => {
    expect(wordFacts(view.hanViet, view.characters)).toEqual([
      { label: 'Âm Hán Việt', lines: ['học tập'] },
      { label: 'Bộ thủ', lines: ['学: 子 (tử) · 3 nét'] },
      { label: 'Số nét', lines: ['学: 8 nét'] },
    ]);
    expect(wordFacts(null, [{ ...view.characters[0]!, radical: { hanzi: '子', hanViet: null, strokeCount: 3 } }])).toEqual([
      { label: 'Bộ thủ', lines: ['子 · 3 nét'] },
      { label: 'Số nét', lines: ['8 nét'] },
    ]);
    expect(wordFacts(null, [])).toEqual([]);
  });

  it('offers the traditional form only when it differs (Q68)', () => {
    expect(view.traditional).toBe('學習');
    expect(wordView({ ...page, traditional: '学习' }).traditional).toBeNull();
    expect(wordView({ ...page, traditional: null }).traditional).toBeNull();
  });

  it('shows the API examples with their Vietnamese only, and their sources once each (Q315)', () => {
    expect(view.examples).toEqual([
      { hanzi: '我在学习中文。', vi: 'Tôi đang học.' },
      { hanzi: '他学习历史。', vi: null },
    ]);
    expect(view.exampleSources).toEqual([book]);
    expect(view.source).toEqual(cedict);
  });

  it('falls back to the old single example, credited to the primary source (Q311)', () => {
    const old = wordView({ ...page, examples: [] });
    expect(old.examples).toEqual([{ hanzi: '我每天都学习中文。', vi: null }]);
    expect(old.exampleSources).toEqual([cedict]);
    expect(wordView({ ...page, examples: [], example: null }).examples).toEqual([]);
  });
});

describe('a source credit line (web source-credit.tsx, Q196)', () => {
  it('gives name, attribution and licence when the licence has a deed', () => {
    expect(sourceLine(cedict)).toEqual({ text: 'CC-CEDICT · MDBG', license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' } });
    expect(sourceLine({ ...cedict, attribution: null })).toMatchObject({ text: 'CC-CEDICT' });
  });

  it('gives only the name for any other licence', () => {
    expect(sourceLine(book)).toEqual({ text: 'Giáo trình thử', license: null });
  });
});

describe('reads and writes (A.5)', () => {
  it('searches with the query as one encoded parameter, and passes the abort signal on', async () => {
    const api = session(() => reply([item]));
    const controller = new AbortController();
    await expect(searchDictionary(api, 'a&b#c 学', controller.signal)).resolves.toHaveLength(1);
    expect(api.calls[0]!.path).toBe(`/dictionary?query=${encodeURIComponent('a&b#c 学')}`);
    expect(api.calls[0]!.init?.signal).toBe(controller.signal);
    expect(api.calls[0]!.init?.method).toBeUndefined();
  });

  it('keeps a 429 as the API error it is', async () => {
    const api = session(() => failure(429, 'RATE_LIMITED'));
    await expect(searchDictionary(api, 'x', new AbortController().signal)).rejects.toMatchObject({ status: 429 });
  });

  it('reads the word and whether it is saved', async () => {
    const api = session(({ path }) => (path.endsWith('/save') ? reply({ wordId: 12, saved: true }) : reply(page)));
    await expect(loadWord(api, 12)).resolves.toMatchObject({ saved: true, word: { hanzi: '学习' } });
    expect(api.calls.map((call) => call.path).sort()).toEqual(['/dictionary/words/12', '/dictionary/words/12/save']);
  });

  it('says the word is missing on 404, and passes other failures on', async () => {
    await expect(loadWord(session(() => failure(404, 'WORD_NOT_FOUND')), 12)).resolves.toBeNull();
    await expect(loadWord(session(() => failure(500, 'INTERNAL_ERROR')), 12)).rejects.toBeInstanceOf(ApiError);
    const half = session(({ path }) => (path.endsWith('/save') ? failure(500, 'INTERNAL_ERROR') : reply(page)));
    await expect(loadWord(half, 12)).rejects.toMatchObject({ status: 500 });
  });

  it('saves with a new idempotency key every time, and unsaves without one', async () => {
    const api = session(({ init }) =>
      init?.method === 'DELETE' ? reply({ wordId: 12, saved: false }) : reply({ wordId: 12, saved: true, eventId: null, occurredAt: null }, 201),
    );
    await expect(setWordSaved(api, 12, true)).resolves.toBe(true);
    await expect(setWordSaved(api, 12, false)).resolves.toBe(false);
    await expect(setWordSaved(api, 12, true)).resolves.toBe(true);
    expect(api.calls.map((call) => [call.init?.method, call.path])).toEqual([
      ['POST', '/dictionary/words/12/save'],
      ['DELETE', '/dictionary/words/12/save'],
      ['POST', '/dictionary/words/12/save'],
    ]);
    const key = (index: number) => new Headers(api.calls[index]!.init?.headers).get('Idempotency-Key');
    expect(key(0)).toBeTruthy();
    expect(key(2)).toBeTruthy();
    expect(key(2)).not.toBe(key(0));
    expect(key(1)).toBeNull();
  });
});

describe('the strokes of a long word (A.5: 400 above 8 distinct characters)', () => {
  const strokes = () => session(() => reply({ characters: [], sources: [] }));

  it('asks while at most 8 characters are distinct', async () => {
    const api = strokes();
    await readWordStrokes(api, '一二三四五六七八一二三四五六七八');
    expect(api.calls).toHaveLength(1);
  });

  it('has no data for 9, without asking for what the API refuses', async () => {
    const api = strokes();
    await expect(readWordStrokes(api, '一二三四五六七八九')).resolves.toBeNull();
    expect(api.calls).toHaveLength(0);
  });
});
