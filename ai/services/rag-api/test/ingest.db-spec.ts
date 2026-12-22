import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';

import { runIngestCli } from '../src/ingest/cli';
import { IngestError } from '../src/ingest/export-row';
import {
  INGEST_LOCK,
  ingestExport,
  type IngestOptions,
} from '../src/ingest/ingest';
import type { ChatProvider } from '../src/provider/chat-provider';
import { FakeProvider } from '../src/provider/fake.provider';
import { createTestDatabase, FIXTURE_PATH } from './test-database';

/**
 * M7.4b3: ingest of the backend export on a real PostgreSQL with pgvector.
 * The provider is the fake one: these tests prove what is written and how
 * often the provider is called, not the quality of any vector.
 */
describe('ingestExport (pgvector)', () => {
  const fixture = readFileSync(FIXTURE_PATH, 'utf8');
  const fixtureRows = fixture
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  const jsonl = (rows: unknown[]) =>
    rows.map((row) => `${JSON.stringify(row)}\n`).join('');
  const signal = new AbortController().signal;
  const LONG = 'topic:45:210';
  let url: string;
  let client: Client;

  beforeAll(async () => {
    url = await createTestDatabase('ingest');
    client = new Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
  });

  beforeEach(async () => {
    await client.query('TRUNCATE rag_document RESTART IDENTITY');
  });

  const sleep = jest.fn(() => Promise.resolve());
  const run = (
    content: string,
    provider: ChatProvider = new FakeProvider(),
    options: Partial<IngestOptions> = {},
  ) =>
    ingestExport(client, provider, content, {
      embeddingModel: 'fake',
      sleep,
      ...options,
    });

  type Stored = {
    id: string;
    source_key: string;
    chunk_index: number;
    source_type: string;
    level: string | null;
    title: string;
    content: string;
    content_sha256: string;
    citation: unknown;
    app_path: string | null;
    embedding_model: string | null;
    embedding: string | null;
    created_at: Date;
    updated_at: Date;
  };
  /** Every stored byte that an ingest could change. */
  const snapshot = async (): Promise<Stored[]> =>
    (
      await client.query<Stored>(
        `SELECT id, source_key, chunk_index, source_type, level, title, content,
                content_sha256, citation, app_path, embedding_model,
                embedding::text AS embedding, created_at, updated_at
         FROM rag_document ORDER BY id`,
      )
    ).rows;
  const without = (rows: Stored[], key: string) =>
    rows.filter((row) => row.source_key !== key);

  it('inserts every row of the export and embeds it', async () => {
    const provider = new FakeProvider();
    expect(await run(fixture, provider)).toEqual({
      inserted: 12,
      updated: 0,
      unchanged: 0,
      deleted: 0,
      embedded: 12,
      remaining: 0,
      stoppedBy: null,
    });
    const rows = await snapshot();
    expect(rows.map((row) => row.source_key).sort()).toEqual(
      fixtureRows.map((row) => row.key).sort(),
    );
    for (const row of rows) {
      const source = fixtureRows.find((item) => item.key === row.source_key);
      expect(row).toMatchObject({
        chunk_index: 0,
        source_type: source?.type,
        level: source?.level,
        title: source?.title,
        content: source?.text,
        citation: source?.citation,
        app_path: source?.path,
        embedding_model: 'fake',
      });
      expect(row.content_sha256).toMatch(/^[0-9a-f]{64}$/);
      // The provider gets the title and the chunk apart (ADR-010 §2), not
      // the title glued in front of the chunk.
      const [expected, glued] = await provider.embed(
        [
          { title: row.title, text: row.content },
          `${row.title}\n${row.content}`,
        ],
        'document',
        signal,
      );
      const { rows: distance } = await client.query(
        `SELECT embedding <=> $1::vector AS d, embedding <=> $2::vector AS glued
         FROM rag_document WHERE id = $3`,
        [`[${expected.join(',')}]`, `[${glued.join(',')}]`, row.id],
      );
      expect(distance[0].d).toBeCloseTo(0, 6);
      expect(distance[0].glued).toBeGreaterThan(0.5);
    }
    expect(new Set(rows.map((row) => row.content_sha256)).size).toBe(12);
  });

  it('writes nothing and calls the provider zero times for the same file again', async () => {
    await run(fixture);
    const before = await snapshot();
    const provider = new FakeProvider();
    expect(await run(fixture, provider)).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 12,
      deleted: 0,
      embedded: 0,
      remaining: 0,
      stoppedBy: null,
    });
    expect(provider.embedCalls).toBe(0);
    expect(await snapshot()).toEqual(before);
  });

  it('re-embeds a changed row and only that row', async () => {
    await run(fixture);
    const before = await snapshot();
    const changed = fixtureRows.map((row) =>
      row.key === 'word:102'
        ? { ...row, text: `${String(row.text)}\n店` }
        : row,
    );
    const provider = new FakeProvider();
    expect(await run(jsonl(changed), provider)).toMatchObject({
      inserted: 0,
      updated: 1,
      unchanged: 11,
      deleted: 0,
      embedded: 1,
      remaining: 0,
    });
    expect(provider.embedCalls).toBe(1);
    const after = await snapshot();
    expect(without(after, 'word:102')).toEqual(without(before, 'word:102'));
    const [old] = before.filter((row) => row.source_key === 'word:102');
    const [now] = after.filter((row) => row.source_key === 'word:102');
    expect(now.content).toBe(`${old.content}\n店`);
    expect(now.content_sha256).not.toBe(old.content_sha256);
    expect(now.embedding).not.toBe(old.embedding);
    expect(now.embedding_model).toBe('fake');
  });

  it('treats a change outside the text (level, path, label) as a change', async () => {
    await run(fixture);
    const changed = fixtureRows.map((row) =>
      row.key === 'lesson:45' ? { ...row, level: 'HSK2' } : row,
    );
    expect(await run(jsonl(changed))).toMatchObject({
      updated: 1,
      embedded: 1,
    });
    const { rows } = await client.query(
      `SELECT level FROM rag_document WHERE source_key = 'lesson:45'`,
    );
    expect(rows).toEqual([{ level: 'HSK2' }]);
  });

  it('leaves a row alone when only its course changed: no column stores the course', async () => {
    await run(fixture);
    const before = await snapshot();
    const changed = fixtureRows.map((row) =>
      row.key === 'lesson:45' ? { ...row, course: 'test-other-course' } : row,
    );
    const provider = new FakeProvider();
    expect(await run(jsonl(changed), provider)).toMatchObject({
      updated: 0,
      unchanged: 12,
      embedded: 0,
    });
    expect(provider.embedCalls).toBe(0);
    expect(await snapshot()).toEqual(before);
  });

  it('deletes a source that is missing from the new file', async () => {
    await run(fixture);
    const before = await snapshot();
    const provider = new FakeProvider();
    const rest = fixtureRows.filter((row) => row.key !== 'grammar:HSK1-G002');
    expect(await run(jsonl(rest), provider)).toMatchObject({
      inserted: 0,
      updated: 0,
      unchanged: 11,
      deleted: 1,
      embedded: 0,
    });
    expect(provider.embedCalls).toBe(0);
    expect(await snapshot()).toEqual(without(before, 'grammar:HSK1-G002'));
  });

  it.each<[string, (rows: Record<string, unknown>[]) => string, number]>([
    [
      'an unknown key',
      (rows) => jsonl([rows[0], rows[1], { ...rows[2], userId: 7 }, rows[3]]),
      3,
    ],
    ['a line that is not JSON', (rows) => `${jsonl([rows[0]])}{"key":\n`, 2],
    ['a blank line', (rows) => `${jsonl([rows[0]])}\n${jsonl([rows[1]])}`, 2],
    ['a duplicate key', (rows) => jsonl([...rows, rows[4]]), 13],
    [
      'a citation that disagrees with the key',
      (rows) => jsonl([{ ...rows[0], citation: rows[1].citation }]),
      1,
    ],
    [
      'an empty text on the last line',
      (rows) => jsonl([...rows.slice(0, 11), { ...rows[11], text: '' }]),
      12,
    ],
  ])(
    'aborts on %s, names the line and leaves the table untouched',
    async (_name, build, line) => {
      await run(fixture);
      const before = await snapshot();
      const provider = new FakeProvider();
      const attempt = run(build(fixtureRows), provider);
      await expect(attempt).rejects.toBeInstanceOf(IngestError);
      await expect(attempt).rejects.toMatchObject({ line });
      await expect(attempt).rejects.toThrow(new RegExp(`^Line ${line}: `));
      expect(provider.embedCalls).toBe(0);
      expect(await snapshot()).toEqual(before);
    },
  );

  it.each([
    ['', 'The export has no rows'],
    // A lone newline is a blank first line, not an empty export.
    ['\n', 'Line 1: blank line'],
  ])('refuses an empty file (%j)', async (content, message) => {
    // On an empty table too, where no shrink check can step in.
    await expect(run(content)).rejects.toThrow(message);
    await run(fixture);
    const before = await snapshot();
    await expect(run(content)).rejects.toThrow(IngestError);
    await expect(
      run(content, undefined, { confirmShrink: true }),
    ).rejects.toThrow(message);
    expect(await snapshot()).toEqual(before);
  });

  it('refuses a file with fewer than half of the stored sources unless confirmed', async () => {
    await run(fixture);
    const before = await snapshot();
    const five = jsonl(fixtureRows.slice(0, 5));
    await expect(run(five)).rejects.toThrow(
      'The export has fewer than half of the 12 stored sources',
    );
    expect(await snapshot()).toEqual(before);
    // Exactly half is not "fewer than half".
    expect(await run(jsonl(fixtureRows.slice(0, 6)))).toMatchObject({
      unchanged: 6,
      deleted: 6,
    });
    const two = jsonl(fixtureRows.slice(0, 2));
    await expect(run(two)).rejects.toThrow(IngestError);
    expect(await run(two, undefined, { confirmShrink: true })).toMatchObject({
      unchanged: 2,
      deleted: 4,
    });
    expect((await snapshot()).map((row) => row.source_key)).toEqual([
      'word:101',
      'word:102',
    ]);
  });

  it.each(['rate_limited', 'quota_exhausted', 'unavailable'] as const)(
    'keeps every vector returned before a %s stop and a rerun embeds exactly the rest',
    async (code) => {
      // The provider answers four calls and fails on the fifth.
      const failing = new FakeProvider({
        embedFailure: { afterCalls: 4, code },
      });
      sleep.mockClear();
      expect(await run(fixture, failing)).toEqual({
        inserted: 12,
        updated: 0,
        unchanged: 0,
        deleted: 0,
        embedded: 4,
        remaining: 8,
        stoppedBy: code,
      });
      expect(failing.embedCalls).toBe(4);
      // One wait in front of each call but the first, the failed one included.
      expect(sleep).toHaveBeenCalledTimes(4);
      const stopped = await snapshot();
      const pending = stopped.filter((row) => row.embedding === null);
      expect(pending).toHaveLength(8);
      for (const row of stopped)
        expect(row.embedding_model).toBe(
          row.embedding === null ? null : 'fake',
        );

      const provider = new FakeProvider();
      expect(await run(fixture, provider)).toEqual({
        inserted: 0,
        updated: 0,
        unchanged: 12,
        deleted: 0,
        embedded: 8,
        remaining: 0,
        stoppedBy: null,
      });
      expect(provider.embedCalls).toBe(8);
      const done = await snapshot();
      const ids = new Set(pending.map((row) => row.id));
      // Vectors written before the stop were not computed again.
      expect(done.filter((row) => !ids.has(row.id))).toEqual(
        stopped.filter((row) => !ids.has(row.id)),
      );
      for (const row of done) expect(row.embedding_model).toBe('fake');
    },
  );

  it('stops on the first call without waiting and without a vector', async () => {
    sleep.mockClear();
    const failing = new FakeProvider({
      embedFailure: { afterCalls: 0, code: 'quota_exhausted' },
    });
    expect(await run(fixture, failing)).toMatchObject({
      inserted: 12,
      embedded: 0,
      remaining: 12,
      stoppedBy: 'quota_exhausted',
    });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('asks for one chunk per provider call and commits its vector before the next call', async () => {
    const other = new Client({ connectionString: url });
    await other.connect();
    try {
      const fake = new FakeProvider();
      const sizes: number[] = [];
      const committed: number[] = [];
      const provider: ChatProvider = {
        chat: (input, abort) => fake.chat(input, abort),
        embed: async (texts, kind, abort) => {
          sizes.push(texts.length);
          // Another session sees only what is committed.
          const { rows } = await other.query<{ n: number }>(
            'SELECT count(embedding)::int AS n FROM rag_document',
          );
          committed.push(rows[0].n);
          return fake.embed(texts, kind, abort);
        },
        draftVideoSubtitles: (url, abort) =>
          fake.draftVideoSubtitles(url, abort),
        draftWordMeanings: (words, abort) =>
          fake.draftWordMeanings(words, abort),
      };
      expect(await run(fixture, provider)).toMatchObject({ embedded: 12 });
      expect(sizes).toEqual(Array(12).fill(1));
      expect(committed).toEqual(Array.from({ length: 12 }, (_, at) => at));
    } finally {
      await other.end();
    }
  });

  it('splits a long row into chunks that all keep its citation and path', async () => {
    const provider = new FakeProvider();
    const result = await run(fixture, provider, { maxChunkChars: 200 });
    const rows = (await snapshot())
      .filter((row) => row.source_key === LONG)
      .sort((a, b) => a.chunk_index - b.chunk_index);
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(result).toMatchObject({
      inserted: 12,
      embedded: 11 + rows.length,
      remaining: 0,
    });
    const source = fixtureRows.find((row) => row.key === LONG);
    expect(rows.map((row) => row.chunk_index)).toEqual(rows.map((_, at) => at));
    for (const row of rows) {
      expect(row.content.length).toBeLessThanOrEqual(200);
      expect(row).toMatchObject({
        title: source?.title,
        level: 'HSK1',
        citation: source?.citation,
        app_path: '/learn/lessons/45',
        content_sha256: rows[0].content_sha256,
        embedding_model: 'fake',
      });
    }
    // Only line breaks separate the chunks: nothing of the text is lost.
    expect(
      rows
        .map((row) => row.content)
        .join('')
        .replace(/\n/g, ''),
    ).toBe(String(source?.text).replace(/\n/g, ''));
    const others = await client.query(
      'SELECT count(*)::int AS n FROM rag_document WHERE source_key <> $1',
      [LONG],
    );
    expect(others.rows[0].n).toBe(11);
  });

  it('chunks a row again when the limit changes, and only the rows it affects', async () => {
    await run(fixture, undefined, { maxChunkChars: 200 });
    const before = await snapshot();
    const provider = new FakeProvider();
    expect(await run(fixture, provider)).toMatchObject({
      updated: 1,
      unchanged: 11,
      embedded: 1,
    });
    const after = await snapshot();
    expect(without(after, LONG)).toEqual(without(before, LONG));
    expect(after.filter((row) => row.source_key === LONG)).toHaveLength(1);
  });

  it('embeds again every chunk stored under another embedding model', async () => {
    await run(fixture);
    const before = await snapshot();
    const provider = new FakeProvider();
    expect(
      await run(fixture, provider, { embeddingModel: 'fake-2' }),
    ).toMatchObject({ unchanged: 12, embedded: 12, remaining: 0 });
    const after = await snapshot();
    expect(after.map((row) => row.id)).toEqual(before.map((row) => row.id));
    for (const row of after) expect(row.embedding_model).toBe('fake-2');
  });

  it('waits 60000 / embeds-per-minute ms between provider calls', async () => {
    const waits = (count: number, ms: number) =>
      Array.from({ length: count }, () => [ms]);
    sleep.mockClear();
    const provider = new FakeProvider();
    await run(fixture, provider);
    expect(provider.embedCalls).toBe(12);
    // 12 chunks at the default 60 a minute: no wait before the first call and
    // none after the last.
    expect(sleep.mock.calls).toEqual(waits(11, 1_000));
    // A limit below ten a minute is honoured.
    sleep.mockClear();
    await client.query('TRUNCATE rag_document');
    await run(fixture, undefined, { embedsPerMinute: 6 });
    expect(sleep.mock.calls).toEqual(waits(11, 10_000));
    sleep.mockClear();
    await client.query('TRUNCATE rag_document');
    const { embedded } = await run(fixture, undefined, {
      embedsPerMinute: 600,
      maxChunkChars: 200,
    });
    expect(embedded).toBeGreaterThan(12);
    expect(sleep.mock.calls).toEqual(waits(embedded - 1, 100));
  });

  it.each([
    [{ maxChunkChars: 1 }],
    [{ maxChunkChars: 2.5 }],
    [{ embedsPerMinute: 0 }],
    [{ embedsPerMinute: 1.5 }],
  ])('refuses the option %j before writing', async (options) => {
    await expect(run(fixture, undefined, options)).rejects.toThrow(IngestError);
    expect(await snapshot()).toEqual([]);
  });

  it('refuses to run while another ingest holds the lock', async () => {
    await run(fixture);
    const before = await snapshot();
    const other = new Client({ connectionString: url });
    await other.connect();
    try {
      await other.query('SELECT pg_advisory_lock($1)', [INGEST_LOCK]);
      const provider = new FakeProvider();
      await expect(
        run(jsonl(fixtureRows.slice(0, 8)), provider),
      ).rejects.toThrow('Another ingest is running');
      expect(provider.embedCalls).toBe(0);
      expect(await snapshot()).toEqual(before);
    } finally {
      await other.end();
    }
    // The lock went away with its session.
    expect(await run(fixture)).toMatchObject({ unchanged: 12 });
  });

  describe('command line', () => {
    const SECRET = 'test-internal-secret-0123456789abcdef';
    const directory = mkdtempSync(join(tmpdir(), 'rag-ingest-'));
    const file = (name: string, content: string | Buffer) => {
      const path = join(directory, name);
      writeFileSync(path, content);
      return path;
    };
    afterAll(() => rmSync(directory, { recursive: true, force: true }));

    const cli = async (
      argv: string[],
      overrides: {
        env?: Record<string, string | undefined>;
        provider?: FakeProvider;
        sleep?: (ms: number) => Promise<unknown>;
      } = {},
    ) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = await runIngestCli(
        argv,
        {
          NODE_ENV: 'test',
          AI_RAG_SHARED_SECRET: SECRET,
          AI_PROVIDER: 'fake',
          AI_EMBEDDING_DIMENSIONS: '768',
          AI_DATABASE_URL: url,
          ...overrides.env,
        },
        {
          out: (line) => out.push(line),
          err: (line) => err.push(line),
          sleep: overrides.sleep ?? sleep,
          ...(overrides.provider
            ? { createProvider: () => overrides.provider ?? new FakeProvider() }
            : {}),
        },
      );
      const printed = [...out, ...err].join('\n');
      // Counts and fixed messages only: no secret, no password, no row text.
      expect(printed).not.toContain(SECRET);
      expect(printed).not.toContain(new URL(url).password);
      expect(printed).not.toMatch(/postgres(ql)?:\/\//);
      expect(printed).not.toMatch(/[一-鿿]|xǐhuan|Chào hỏi/);
      return { code, out, err };
    };

    it('ingests the file and prints the counts only', async () => {
      expect(await cli(['--file', FIXTURE_PATH])).toEqual({
        code: 0,
        out: [
          'inserted=12 updated=0 unchanged=0 deleted=0 embedded=12 remaining=0',
        ],
        err: [],
      });
      const { rows } = await client.query(
        `SELECT DISTINCT embedding_model FROM rag_document`,
      );
      expect(rows).toEqual([{ embedding_model: 'fake' }]);
      expect((await cli(['--file', FIXTURE_PATH])).out).toEqual([
        'inserted=0 updated=0 unchanged=12 deleted=0 embedded=0 remaining=0',
      ]);
    });

    it('passes --max-chunk-chars and --embeds-per-minute on', async () => {
      sleep.mockClear();
      const { code, out } = await cli([
        '--file',
        FIXTURE_PATH,
        '--max-chunk-chars',
        '200',
        '--embeds-per-minute',
        '600',
      ]);
      expect(code).toBe(0);
      const embedded = Number(/ embedded=(\d+) remaining=0$/.exec(out[0])?.[1]);
      // More chunks than rows: the chunk limit arrived.
      expect(embedded).toBeGreaterThan(12);
      expect(sleep.mock.calls).toEqual(
        Array.from({ length: embedded - 1 }, () => [100]),
      );
    });

    it.each([
      ['rate_limited', 75],
      ['quota_exhausted', 75],
      ['unavailable', 76],
      ['misconfigured', 76],
    ] as const)('exits with a code of its own on %s', async (failure, exit) => {
      const provider = new FakeProvider({
        embedFailure: { afterCalls: 1, code: failure },
      });
      expect(await cli(['--file', FIXTURE_PATH], { provider })).toEqual({
        code: exit,
        out: [
          'inserted=12 updated=0 unchanged=0 deleted=0 embedded=1 remaining=11',
        ],
        err: [
          `Stopped by the provider (${failure}); run the same command again to continue`,
        ],
      });
      expect(await cli(['--file', FIXTURE_PATH])).toMatchObject({
        code: 0,
        out: [
          'inserted=0 updated=0 unchanged=12 deleted=0 embedded=11 remaining=0',
        ],
      });
    });

    it('reports a connection that dropped while idle as a redacted error', async () => {
      // The ingest waits between two provider calls; its session is idle then.
      const drop = jest.fn(async () => {
        await client.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
           WHERE datname = current_database() AND pid <> pg_backend_pid()`,
        );
        // Time for the server's notice to reach the client of the ingest.
        await new Promise((resolve) => setTimeout(resolve, 250));
      });
      const { code, out, err } = await cli(['--file', FIXTURE_PATH], {
        sleep: drop,
      });
      expect(drop).toHaveBeenCalledTimes(1);
      expect({ code, out }).toEqual({ code: 1, out: [] });
      expect(err).toEqual([
        expect.stringMatching(/^Ingest failed \((unknown|57P01)\)$/),
      ]);
      // The vector returned before the drop is kept for the next run.
      const { rows } = await client.query(
        'SELECT count(embedding)::int AS n FROM rag_document',
      );
      expect(rows).toEqual([{ n: 1 }]);
    });

    it('needs --confirm-shrink to drop most of the sources', async () => {
      await cli(['--file', FIXTURE_PATH]);
      const small = file('small.jsonl', jsonl(fixtureRows.slice(0, 2)));
      const refused = await cli(['--file', small]);
      expect(refused.code).toBe(1);
      expect(refused.out).toEqual([]);
      expect(refused.err[0]).toContain('--confirm-shrink');
      expect(await cli(['--file', small, '--confirm-shrink'])).toMatchObject({
        code: 0,
        out: [
          'inserted=0 updated=0 unchanged=2 deleted=10 embedded=0 remaining=0',
        ],
      });
    });

    it('reports a bad line by its number and writes nothing', async () => {
      const bad = file(
        'bad.jsonl',
        jsonl([fixtureRows[0], { ...fixtureRows[1], username: 'x' }]),
      );
      expect(await cli(['--file', bad])).toEqual({
        code: 1,
        out: [],
        err: ['Line 2: unknown or missing key'],
      });
      expect(await snapshot()).toEqual([]);
    });

    it.each([
      ['no arguments', []],
      ['an unknown flag', ['--file', FIXTURE_PATH, '--force']],
      ['a positional argument', [FIXTURE_PATH]],
      [
        'a rate that is not a number',
        ['--file', FIXTURE_PATH, '--embeds-per-minute', 'fast'],
      ],
      [
        'a zero chunk limit',
        ['--file', FIXTURE_PATH, '--max-chunk-chars', '0'],
      ],
    ])('refuses %s', async (_name, argv) => {
      const { code, out, err } = await cli(argv);
      expect({ code, out }).toEqual({ code: 1, out: [] });
      expect(err).toHaveLength(1);
      expect(await snapshot()).toEqual([]);
    });

    it('refuses a file it cannot read as UTF-8 text', async () => {
      const latin = file('latin1.jsonl', Buffer.from([0x7b, 0xe9, 0x7d, 0x0a]));
      expect(await cli(['--file', latin])).toMatchObject({
        code: 1,
        err: ['The export file is not valid UTF-8'],
      });
      expect(
        await cli(['--file', join(directory, 'missing.jsonl')]),
      ).toMatchObject({
        code: 1,
        err: ['Cannot read the export file'],
      });
    });

    it('names bad configuration and hides connection details', async () => {
      expect(
        await cli(['--file', FIXTURE_PATH], { env: { AI_DATABASE_URL: 'x' } }),
      ).toMatchObject({
        code: 1,
        err: ['Invalid or missing environment variables: AI_DATABASE_URL'],
      });
      const closed = new URL(url);
      closed.port = '1';
      expect(
        await cli(['--file', FIXTURE_PATH], {
          env: { AI_DATABASE_URL: closed.toString() },
        }),
      ).toMatchObject({ code: 1, err: ['Ingest failed (ECONNREFUSED)'] });
    });
  });
});
