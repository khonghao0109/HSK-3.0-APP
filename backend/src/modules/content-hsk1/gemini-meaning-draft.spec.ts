import {
  draftGeminiMeaningBatch,
  type DraftWord,
  geminiDraftBatchId,
  isGeminiDraftBatch,
  type MeaningDraftAnswer,
  MeaningDraftError,
  requestRagMeaningDraft,
  runMeaningDraftCommand,
  validateGeminiDraftBatch,
} from './gemini-meaning-draft';
import { meaningBatchContentSha256 } from './meaning-batch';

const word = (n: number): DraftWord => ({
  hanzi: `字${n}`,
  pinyinTone: 'zi4',
  level: 'HSK1',
  meaningEn: `sense ${n}`,
});
const words = (count: number) =>
  Array.from({ length: count }, (_, n) => word(n));
/** A rag-api answer that gives every word sent a meaning. */
const answer = (
  sent: { hanzi: string }[],
  usage = { attempts: 1, inputTokens: 1000, outputTokens: 400 },
): MeaningDraftAnswer => ({
  items: sent.map((w, index) => ({
    index,
    hanzi: w.hanzi,
    partOfSpeech: 'danh từ',
    meaningVi: `nghĩa ${w.hanzi}`,
  })),
  dropped: 0,
  missing: 0,
  usage,
});

function harness(
  respond: (sent: { hanzi: string }[], call: number) => MeaningDraftAnswer,
) {
  const requests: {
    hanzi: string;
    pinyin: string;
    meaningEn: string;
    level: string;
  }[][] = [];
  const saved: number[] = [];
  const lines: string[] = [];
  const sleeps: number[] = [];
  return {
    requests,
    saved,
    lines,
    sleeps,
    deps: {
      request: (sent: (typeof requests)[number]) => {
        requests.push(sent);
        // Async like fetch: a thrown error is a rejection.
        return new Promise<MeaningDraftAnswer>((resolve) =>
          resolve(respond(sent, requests.length)),
        );
      },
      save: (batch: { entries: unknown[] }) => saved.push(batch.entries.length),
      log: (line: string) => lines.push(line),
      sleep: (ms: number) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    },
  };
}

describe('Gemini meaning drafts (M1.2c, Q567)', () => {
  const batchId = geminiDraftBatchId('2026-12-22', 1);

  it('names the batch and its DataSource after the day and a number', () => {
    expect(batchId).toBe('gemini-vi-20261222-01');
    expect(() => geminiDraftBatchId('22/12/2026', 1)).toThrow(
      MeaningDraftError,
    );
    expect(() => geminiDraftBatchId('2026-12-22', 100)).toThrow(
      MeaningDraftError,
    );
  });

  it('sends 50 words at a time and writes a pending batch after each request', async () => {
    const h = harness((sent) => answer(sent));
    const { batch, failure } = await draftGeminiMeaningBatch({
      words: words(120),
      batchId,
      ...h.deps,
    });
    expect(failure).toBeUndefined();
    expect(h.requests.map((sent) => sent.length)).toEqual([50, 50, 20]);
    expect(h.requests[0][0]).toEqual({
      hanzi: '字0',
      pinyin: 'zì',
      meaningEn: 'sense 0',
      level: 'HSK1',
    });
    expect(h.saved).toEqual([50, 100, 120]);
    expect(isGeminiDraftBatch(batch)).toBe(true);
    expect(batch).toMatchObject({
      batchId: 'gemini-vi-20261222-01',
      dataSource: { code: 'GEMINI_VI_DRAFT_20261222_01' },
      review: { status: 'pending', reviewer: null, contentSha256: null },
      lessons: [],
      properNames: [],
    });
    expect(batch.dataSource.notes).toContain('dịch máy');
    expect(batch.entries[0]).toEqual({
      hanzi: '字0',
      pinyin: 'zì',
      pinyinTone: 'zi4',
      level: 'HSK1',
      meaningEn: 'sense 0',
      partOfSpeech: 'danh từ',
      meaningVi: 'nghĩa 字0',
      examples: [],
    });
    expect(validateGeminiDraftBatch(batch)).toEqual([]);
    expect(h.lines).toContain(
      'request 1/3 words=50 kept=50 dropped=0 attempts=1 inputTokens=1000 outputTokens=400',
    );
    expect(h.lines[h.lines.length - 1]).toBe(
      'total words=120 kept=120 dropped=0 inputTokens=3000 outputTokens=1200',
    );
  });

  it('leaves out and counts rows rag-api lost or that break the meaning rules', async () => {
    const h = harness((sent) => ({
      items: [
        {
          index: 0,
          hanzi: sent[0].hanzi,
          partOfSpeech: 'danh từ',
          meaningVi: 'đúng',
        },
        // Capitalised, trailing period.
        {
          index: 1,
          hanzi: sent[1].hanzi,
          partOfSpeech: 'danh từ',
          meaningVi: 'Sai.',
        },
        // Hanzi of another word.
        { index: 2, hanzi: '别的', partOfSpeech: 'danh từ', meaningVi: 'khác' },
        // Not a part of speech of the batch rules.
        {
          index: 3,
          hanzi: sent[3].hanzi,
          partOfSpeech: 'noun',
          meaningVi: 'ok',
        },
        // Index outside the request.
        { index: 9, hanzi: '字9', partOfSpeech: 'danh từ', meaningVi: 'thừa' },
      ],
      dropped: 1,
      missing: 1,
      usage: { attempts: 1, inputTokens: 10, outputTokens: 5 },
    }));
    const { batch } = await draftGeminiMeaningBatch({
      words: words(5),
      batchId,
      ...h.deps,
    });
    expect(batch.entries.map((e) => e.hanzi)).toEqual(['字0']);
    // 4 rows here + 1 dropped and 1 missing in rag-api.
    expect(h.lines).toContain(
      'request 1/1 words=5 kept=1 dropped=6 attempts=1 inputTokens=10 outputTokens=5',
    );
  });

  it('waits out a rate limit once, then stops cleanly keeping what is done', async () => {
    const h = harness((sent, call) => {
      if (call === 2)
        throw new MeaningDraftError('PROVIDER_RATE_LIMITED', 45_000);
      if (call >= 4) throw new MeaningDraftError('PROVIDER_QUOTA_EXHAUSTED');
      return answer(sent);
    });
    const { batch, failure } = await draftGeminiMeaningBatch({
      words: words(150),
      batchId,
      ...h.deps,
    });
    expect(h.sleeps).toEqual([45_000]);
    expect(h.requests.map((sent) => sent[0].hanzi)).toEqual([
      '字0',
      '字50',
      '字50',
      '字100',
    ]);
    expect(failure).toBe('PROVIDER_QUOTA_EXHAUSTED');
    expect(batch.entries).toHaveLength(100);
    expect(h.saved).toEqual([50, 100]);
    expect(validateGeminiDraftBatch(batch)).toEqual([]);
  });

  it('does not wait a second time for the same request', async () => {
    const h = harness(() => {
      throw new MeaningDraftError('PROVIDER_RATE_LIMITED');
    });
    const { batch, failure } = await draftGeminiMeaningBatch({
      words: words(3),
      batchId,
      ...h.deps,
    });
    expect(h.sleeps).toEqual([60_000]);
    expect(h.requests).toHaveLength(2);
    expect(failure).toBe('PROVIDER_RATE_LIMITED');
    expect(batch.entries).toEqual([]);
  });

  it('validates a draft batch: approved needs reviewer, date and hash; no examples', async () => {
    const h = harness((sent) => answer(sent));
    const { batch } = await draftGeminiMeaningBatch({
      words: words(2),
      batchId,
      ...h.deps,
    });
    batch.review = {
      status: 'approved',
      reviewer: 'TL',
      reviewedAt: '2026-12-22',
      contentSha256: meaningBatchContentSha256(batch),
      notes: [],
    };
    expect(validateGeminiDraftBatch(batch)).toEqual([]);
    const broken = JSON.parse(JSON.stringify(batch)) as typeof batch;
    broken.entries[0].examples.push({
      hanzi: '字。',
      pinyin: 'zì.',
      translationVi: 'chữ.',
    });
    delete broken.entries[1].pinyinTone;
    broken.entries.push({ ...broken.entries[0] });
    broken.dataSource.code = 'HSK30_VI_HSK1_B01';
    expect(
      validateGeminiDraftBatch(broken)
        .map((i) => i.code)
        .sort(),
    ).toEqual([
      'data_source_code_invalid',
      'example_not_allowed',
      'example_not_allowed',
      'review_hash_mismatch',
      'word_duplicate',
      'word_key_missing',
    ]);
  });

  it('calls rag-api with the shared secret and reads its error code', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const reply = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status });
    const replies = [
      reply(200, answer([{ hanzi: '你好' }])),
      reply(503, {
        error: { code: 'PROVIDER_RATE_LIMITED', retryAfterMs: 9000 },
      }),
      reply(200, { items: 'no' }),
    ];
    const request = requestRagMeaningDraft(
      'http://rag:3100',
      'secret-x',
      (url, init) => {
        calls.push({ url: (url as URL).href, init: init ?? {} });
        return Promise.resolve(replies[calls.length - 1]);
      },
    );
    const sent = [
      { hanzi: '你好', pinyin: 'nǐhǎo', meaningEn: 'hello', level: 'HSK1' },
    ];
    expect(await request(sent)).toEqual(answer([{ hanzi: '你好' }]));
    expect(calls[0].url).toBe(
      'http://rag:3100/internal/v1/word-meanings/draft',
    );
    expect(calls[0].init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(new Headers(calls[0].init.headers).get('x-internal-secret')).toBe(
      'secret-x',
    );
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ words: sent });
    await expect(request(sent)).rejects.toMatchObject({
      code: 'PROVIDER_RATE_LIMITED',
      retryAfterMs: 9000,
    });
    await expect(request(sent)).rejects.toMatchObject({
      code: 'RAG_ANSWER_INVALID',
    });
  });

  describe('content:draft:meanings command', () => {
    function command(
      selected: DraftWord[],
      request?: () => Promise<MeaningDraftAnswer>,
    ) {
      const files = new Map<string, string>([['/work/old.json', '{}']]);
      const lines: string[] = [];
      const makeRequest = jest.fn(
        () => (sent: { hanzi: string }[]) =>
          request ? request() : Promise.resolve(answer(sent)),
      );
      const queryRaw = jest.fn().mockResolvedValue(selected);
      const run = (...argv: string[]) =>
        runMeaningDraftCommand(argv, {
          db: { $queryRaw: queryRaw } as never,
          makeRequest,
          readFile: (path) => files.get(path) ?? '',
          writeFile: (path, text) => files.set(path, text),
          fileExists: (path) => files.has(path),
          log: (line) => lines.push(line),
          sleep: () => Promise.resolve(),
          today: '2026-12-22',
          repoRoot: '/repo',
        });
      return { run, files, lines, makeRequest, queryRaw };
    }

    it('--dry-run lists the words without any request or file', async () => {
      const c = command(words(60));
      expect(await c.run('--dry-run')).toBe(0);
      expect(c.makeRequest).not.toHaveBeenCalled();
      expect([...c.files.keys()]).toEqual(['/work/old.json']);
      expect(c.lines[0]).toBe('HSK1\t字0\tzi4\tsense 0');
      expect(c.lines[c.lines.length - 1]).toBe(
        'dry-run batch=gemini-vi-20261222-01 words=60 requests=2',
      );
      // The limit goes to SQL: 200 by default.
      expect(c.queryRaw.mock.calls[0]).toContain(200);
    });

    it('refuses a limit past 500, an output in the repo or over a file', async () => {
      const c = command(words(1));
      expect(await c.run('--dry-run', '--limit', '501')).toBe(1);
      expect(await c.run('--out', '/repo/backend/content/x.json')).toBe(1);
      expect(await c.run('--out', 'relative.json')).toBe(1);
      expect(await c.run('--out', '/work/old.json')).toBe(1);
      expect(c.queryRaw).not.toHaveBeenCalled();
      expect(c.makeRequest).not.toHaveBeenCalled();
    });

    it('writes the batch, then --check prints its hash for the reviewer', async () => {
      const c = command(words(3));
      expect(
        await c.run('--out', '/work/b.json', '--limit', '3', '--seq', '2'),
      ).toBe(0);
      const batch = JSON.parse(c.files.get('/work/b.json') ?? '') as {
        batchId: string;
        entries: unknown[];
      };
      expect(batch.batchId).toBe('gemini-vi-20261222-02');
      expect(batch.entries).toHaveLength(3);
      expect(await c.run('--check', '/work/b.json')).toBe(0);
      expect(c.lines[c.lines.length - 1]).toMatch(
        /^entries=3 issues=0 contentSha256=[0-9a-f]{64}$/,
      );
    });

    it('exits 75 when rag-api stops it, with no file when nothing was done', async () => {
      const c = command(words(3), () =>
        Promise.reject(new MeaningDraftError('PROVIDER_QUOTA_EXHAUSTED')),
      );
      expect(await c.run('--out', '/work/c.json')).toBe(75);
      expect(c.files.has('/work/c.json')).toBe(false);
      expect(c.lines).toContain(
        'request 1/1 failed code=PROVIDER_QUOTA_EXHAUSTED; kept 0 entries',
      );
    });
  });
});
