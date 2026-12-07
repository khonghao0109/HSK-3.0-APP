import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';

import { createApp } from '../src/app';
import { loadConfig } from '../src/config/env';
import { FakeProvider } from '../src/provider/fake.provider';
import { parseRetrieveBody } from '../src/retrieval/retrieve-request';
import { retrieve } from '../src/retrieval/retrieval';
import { createTestDatabase } from './test-database';

const SECRET = 'test-internal-secret-0123456789abcdef';
const QUERY = '喜欢 nghĩa là gì?';

/**
 * M7.4b3: retrieval over a real PostgreSQL with pgvector. FakeProvider vectors
 * are pseudo-random, so a text is only close to itself. Rows are therefore
 * seeded with vectors built from the query's own vector: `mix(share)` is that
 * vector blended with unrelated noise, and its expected score is computed here
 * with a dot product, independently of the SQL.
 */
describe('retrieval (pgvector)', () => {
  const provider = new FakeProvider();
  const signal = new AbortController().signal;
  let url: string;
  let pool: Pool;
  let queryVector: number[];
  const expected = new Map<string, number>();

  const unit = (vector: number[]) => {
    const length = Math.hypot(...vector);
    return vector.map((value) => value / length);
  };
  const dot = (a: number[], b: number[]) =>
    a.reduce((sum, value, index) => sum + value * b[index], 0);
  const mix = async (share: number, seed: string) => {
    const [noise] = await provider.embed([seed], 'document', signal);
    return unit(
      queryVector.map((value, at) => share * value + (1 - share) * noise[at]),
    );
  };

  type Seed = {
    key: string;
    type: string;
    level: string | null;
    vector: number[] | null;
    chunk?: number;
    model?: string;
  };
  const seed = async ({ key, type, level, vector, chunk = 0, model }: Seed) => {
    await pool.query(
      `INSERT INTO rag_document
         (source_key, chunk_index, source_type, level, title, content,
          content_sha256, citation, app_path, embedding_model, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::vector)`,
      [
        key,
        chunk,
        type,
        level,
        `title of ${key}`,
        `content of ${key} #${chunk}`,
        'a'.repeat(64),
        JSON.stringify({ type, label: `label of ${key}` }),
        type === 'grammar' ? null : `/learn/${key}`,
        vector === null ? null : (model ?? 'fake'),
        vector === null ? null : `[${vector.join(',')}]`,
      ],
    );
    if (vector !== null && model === undefined)
      expected.set(
        key,
        Math.max(expected.get(key) ?? -1, dot(vector, queryVector)),
      );
  };

  beforeAll(async () => {
    url = await createTestDatabase('retrieval');
    pool = new Pool({ connectionString: url });
    [queryVector] = await provider.embed([QUERY], 'query', signal);
    await seed({
      key: 'word:1',
      type: 'word',
      level: 'HSK1',
      vector: queryVector,
    });
    await seed({
      key: 'grammar:HSK2-G010',
      type: 'grammar',
      level: 'HSK2',
      vector: await mix(0.8, 'b'),
    });
    // Two chunks of one source without a level; the second is the closer one.
    await seed({
      key: 'topic:45:210',
      type: 'topic',
      level: null,
      vector: await mix(0.6, 'c0'),
    });
    await seed({
      key: 'topic:45:210',
      type: 'topic',
      level: null,
      vector: await mix(0.9, 'c1'),
      chunk: 1,
    });
    await seed({
      key: 'lesson:60',
      type: 'lesson',
      level: 'HSK2',
      vector: await mix(0.3, 'd'),
    });
    await seed({
      key: 'word:2',
      type: 'word',
      level: 'HSK1',
      vector: await mix(0, 'e'),
    });
    await seed({ key: 'word:3', type: 'word', level: 'HSK1', vector: null });
    // As close as word:1, but stored by a model the query was not embedded with.
    await seed({
      key: 'word:4',
      type: 'word',
      level: 'HSK1',
      vector: queryVector,
      model: 'other-model',
    });
  });

  afterAll(async () => {
    await pool?.end();
  });

  const search = (body: Record<string, unknown>, minScore = 0.5) => {
    const request = parseRetrieveBody(body);
    if (!request) throw new Error('the test sent an invalid body');
    return retrieve(
      pool,
      provider,
      request,
      { embeddingModel: 'fake', minScore },
      signal,
    );
  };
  const keys = async (body: Record<string, unknown>, minScore?: number) =>
    (await search(body, minScore)).map((result) => result.sourceKey);

  it('seeds the scores the cases below rely on', () => {
    const score = (key: string) => expected.get(key) ?? Number.NaN;
    expect(score('word:1')).toBeCloseTo(1, 6);
    expect(score('topic:45:210')).toBeGreaterThan(score('grammar:HSK2-G010'));
    expect(score('grammar:HSK2-G010')).toBeGreaterThan(0.9);
    expect(score('lesson:60')).toBeGreaterThan(0.3);
    expect(score('lesson:60')).toBeLessThan(0.5);
    expect(Math.abs(score('word:2'))).toBeLessThan(0.2);
  });

  it('returns the document of an exact-text query first, with a score close to 1', async () => {
    const results = await search({ query: QUERY });
    expect(results[0]).toEqual({
      sourceKey: 'word:1',
      title: 'title of word:1',
      content: 'content of word:1 #0',
      citation: { type: 'word', label: 'label of word:1' },
      appPath: '/learn/word:1',
      score: expect.any(Number),
    });
    expect(results[0].score).toBeCloseTo(1, 6);
    expect(results.map((result) => result.sourceKey)).toEqual([
      'word:1',
      'topic:45:210',
      'grammar:HSK2-G010',
    ]);
    for (const result of results)
      expect(result.score).toBeCloseTo(expected.get(result.sourceKey) ?? -1, 6);
    expect(results[2].appPath).toBeNull();
  });

  it('drops everything below the minimum score, down to an empty list', async () => {
    expect(
      await search({ query: 'một câu hỏi hoàn toàn khác', topK: 20 }),
    ).toEqual([]);
    expect(await keys({ query: QUERY, topK: 20 }, 0.3)).toEqual([
      'word:1',
      'topic:45:210',
      'grammar:HSK2-G010',
      'lesson:60',
    ]);
    expect(await keys({ query: QUERY, topK: 20 }, 0.98)).toEqual([
      'word:1',
      'topic:45:210',
    ]);
  });

  it('keeps only the requested levels, and no row without a level', async () => {
    expect(await keys({ query: QUERY, levels: ['HSK2'] })).toEqual([
      'grammar:HSK2-G010',
    ]);
    expect(await keys({ query: QUERY, levels: ['HSK1', 'HSK2'] })).toEqual([
      'word:1',
      'grammar:HSK2-G010',
    ]);
    expect(await keys({ query: QUERY, levels: ['HSK3'] })).toEqual([]);
  });

  it('keeps only the requested types', async () => {
    expect(await keys({ query: QUERY, types: ['topic'] })).toEqual([
      'topic:45:210',
    ]);
    expect(await keys({ query: QUERY, types: ['grammar', 'word'] })).toEqual([
      'word:1',
      'grammar:HSK2-G010',
    ]);
    expect(
      await keys({ query: QUERY, types: ['word'], levels: ['HSK2'] }),
    ).toEqual([]);
  });

  it('returns at most topK results', async () => {
    expect(await keys({ query: QUERY, topK: 1 })).toEqual(['word:1']);
    expect(await keys({ query: QUERY, topK: 2 })).toEqual([
      'word:1',
      'topic:45:210',
    ]);
  });

  it('returns a source once, with its best chunk', async () => {
    const results = await search({ query: QUERY, topK: 20 }, -1);
    const topic = results.filter(
      (result) => result.sourceKey === 'topic:45:210',
    );
    expect(topic).toHaveLength(1);
    expect(topic[0].content).toBe('content of topic:45:210 #1');
    expect(new Set(results.map((result) => result.sourceKey)).size).toBe(
      results.length,
    );
  });

  it('never returns a row without a vector, or with a vector of another model', async () => {
    // -1 is below every cosine similarity: only the filters can drop a row.
    expect((await keys({ query: QUERY, topK: 20 }, -1)).sort()).toEqual([
      'grammar:HSK2-G010',
      'lesson:60',
      'topic:45:210',
      'word:1',
      'word:2',
    ]);
  });

  describe('POST /internal/v1/retrieve', () => {
    let app: INestApplication;
    let base: string;
    let logged = '';

    const start = async (env: Record<string, string> = {}) => {
      const created = await createApp(
        loadConfig({
          NODE_ENV: 'test',
          AI_RAG_SHARED_SECRET: SECRET,
          AI_PROVIDER: 'fake',
          AI_EMBEDDING_DIMENSIONS: '768',
          AI_DATABASE_URL: url,
          ...env,
        }),
      );
      await created.listen(0, '127.0.0.1');
      const server = created.getHttpServer() as Server;
      const { port } = server.address() as AddressInfo;
      return { created, address: `http://127.0.0.1:${port}` };
    };

    beforeAll(async () => {
      const write = (chunk: unknown) => {
        logged += String(chunk);
        return true;
      };
      jest.spyOn(process.stdout, 'write').mockImplementation(write);
      jest.spyOn(process.stderr, 'write').mockImplementation(write);
      ({ created: app, address: base } = await start());
    });

    afterAll(async () => {
      await app?.close();
      jest.restoreAllMocks();
    });

    const post = (
      body: unknown,
      init: { secret?: string | null; raw?: string; address?: string } = {},
    ) =>
      fetch(`${init.address ?? base}/internal/v1/retrieve`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(init.secret === null
            ? {}
            : { 'x-internal-secret': init.secret ?? SECRET }),
        },
        body: init.raw ?? JSON.stringify(body),
      });

    it('answers with the results of the query', async () => {
      const response = await post({ query: `  ${QUERY} `, topK: 2 });
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toEqual({
        results: [
          {
            sourceKey: 'word:1',
            title: 'title of word:1',
            content: 'content of word:1 #0',
            citation: { type: 'word', label: 'label of word:1' },
            appPath: '/learn/word:1',
            score: expect.any(Number),
          },
          expect.objectContaining({ sourceKey: 'topic:45:210' }),
        ],
      });
      expect(body.results[0].score).toBeCloseTo(1, 6);
    });

    it('applies the filters of the body and the default minimum score', async () => {
      const response = await post({
        query: QUERY,
        levels: ['HSK2'],
        types: ['grammar', 'lesson'],
        topK: 20,
      });
      expect(await response.json()).toEqual({
        results: [expect.objectContaining({ sourceKey: 'grammar:HSK2-G010' })],
      });
      const unrelated = await post({ query: 'không liên quan' });
      expect(unrelated.status).toBe(200);
      expect(await unrelated.json()).toEqual({ results: [] });
    });

    it('takes the minimum score from AI_RETRIEVAL_MIN_SCORE', async () => {
      const strict = await start({ AI_RETRIEVAL_MIN_SCORE: '0.98' });
      try {
        const response = await post(
          { query: QUERY, topK: 20 },
          { address: strict.address },
        );
        const body = await response.json();
        expect(body.results).toHaveLength(2);
      } finally {
        await strict.created.close();
      }
    });

    it('answers 503 and logs only the code when the database is down', async () => {
      const closed = new URL(url);
      closed.port = '1';
      const down = await start({ AI_DATABASE_URL: closed.toString() });
      const before = logged.length;
      try {
        const response = await post(
          { query: QUERY },
          { address: down.address },
        );
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({
          error: { code: 'RETRIEVAL_UNAVAILABLE' },
        });
      } finally {
        await down.created.close();
      }
      const output = logged.slice(before);
      expect(output.trimEnd().split('\n')).toEqual([
        expect.stringContaining('Retrieval failed (ECONNREFUSED, Error)'),
      ]);
      expect(output).not.toContain(closed.password);
      expect(output).not.toContain(closed.hostname);
      expect(output).not.toMatch(/postgres(ql)?:\/\//);
    });

    it.each([
      [{ query: QUERY, accessToken: 'test-access-token-value' }],
      [{ query: QUERY, username: 'test-user-name-value' }],
      [{ query: QUERY, authorization: 'Bearer test-bearer-value' }],
      [{ query: QUERY, minScore: 0 }],
      [{ query: QUERY, topK: 0 }],
      [{ query: QUERY, levels: ['HSK1', 'test-bad-level-value'] }],
      [{ query: QUERY, levels: ['HSK8'] }],
      [{ query: QUERY, levels: ['HSK3_9'] }],
      [{ query: QUERY, levels: ['HSK7'] }],
      [{ query: QUERY, levels: ['HSK9'] }],
      [{ query: QUERY, types: ['test-bad-type-value'] }],
      [{ query: '   ' }],
      [{ topK: 3 }],
      [[{ query: QUERY }]],
    ])('answers 400 without echoing %j', async (body) => {
      const response = await post(body);
      expect(response.status).toBe(400);
      const text = await response.text();
      expect(JSON.parse(text)).toEqual({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    });

    it('answers 400 for a body that is not JSON, without echoing it', async () => {
      const response = await post(null, {
        raw: '{"query": test-broken-json-value',
      });
      expect(response.status).toBe(400);
      const text = await response.text();
      expect(text).not.toContain('test-broken-json-value');
      expect(JSON.parse(text)).toEqual({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    });

    it('keeps the identity backstop in front of the route', async () => {
      const response = await post({ query: QUERY, userId: 7 });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        error: { code: 'IDENTITY_FIELD_NOT_ALLOWED' },
      });
    });

    it('refuses a request without the shared secret', async () => {
      for (const secret of [null, 'test-wrong-secret-0123456789abcdef000']) {
        const response = await post({ query: QUERY }, { secret });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({
          error: { code: 'INTERNAL_SECRET_REQUIRED' },
        });
      }
    });

    it('has no other method on the route', async () => {
      const response = await fetch(`${base}/internal/v1/retrieve`, {
        headers: { 'x-internal-secret': SECRET },
      });
      expect(response.status).toBe(404);
    });

    it('never writes a query to the process output', () => {
      expect(logged).not.toContain(QUERY);
      expect(logged).not.toContain('không liên quan');
      expect(logged).not.toContain('test-broken-json-value');
    });
  });
});
