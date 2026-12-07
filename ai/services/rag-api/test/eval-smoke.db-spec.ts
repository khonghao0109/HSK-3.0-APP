import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Pool } from 'pg';

import { ingestExport } from '../src/ingest/ingest';
import { FakeProvider } from '../src/provider/fake.provider';
import { parseRetrieveBody } from '../src/retrieval/retrieve-request';
import { retrieve } from '../src/retrieval/retrieval';
import { createTestDatabase, FIXTURE_PATH } from './test-database';

/**
 * M7.4b3: the evaluation questions run through ingest and retrieval end to
 * end. This is a smoke test of the pipeline only. The fake provider returns
 * pseudo-random vectors, so nothing here says anything about retrieval
 * quality: no score, hit rate or source is asserted or printed, only how many
 * rows come back. Quality is measured with the real model in M7.4c6
 * (eval/README.md).
 */
describe('evaluation questions through retrieval (pipeline only)', () => {
  const { questions } = JSON.parse(
    readFileSync(resolve(__dirname, '../eval/questions.json'), 'utf8'),
  ) as { questions: { id: string; question: string; level?: string }[] };
  const provider = new FakeProvider();
  const signal = new AbortController().signal;
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: await createTestDatabase('eval') });
    const client = await pool.connect();
    try {
      const result = await ingestExport(
        client,
        provider,
        readFileSync(FIXTURE_PATH, 'utf8'),
        // No pacing: the fake provider has no rate limit.
        { embeddingModel: 'fake', sleep: () => Promise.resolve() },
      );
      expect(result).toMatchObject({ inserted: 12, remaining: 0 });
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('answers every question with a well-formed list of the expected size', async () => {
    const TOP_K = 3;
    const stored = await pool.query<{ sources: number }>(
      'SELECT count(DISTINCT source_key)::int AS sources FROM rag_document',
    );
    const full = Math.min(TOP_K, stored.rows[0].sources);
    expect(full).toBeGreaterThan(0);
    const asked = { unfiltered: 0, hsk1: 0 };
    for (const { id, question, level } of questions) {
      const request = parseRetrieveBody({
        query: question,
        ...(level === undefined ? {} : { levels: [level] }),
        topK: TOP_K,
      });
      if (!request) throw new Error(`question ${id} is not a valid query`);
      // The minimum is the lowest possible score, so no row is dropped by its
      // score; which rows come back is meaningless with this provider.
      const results = await retrieve(
        pool,
        provider,
        request,
        { embeddingModel: 'fake', minScore: -1 },
        signal,
      );
      // Counts only, so that a failure prints no score.
      if (level === undefined) {
        asked.unfiltered += 1;
        expect(results.length).toBe(full);
      } else {
        expect(results.length).toBeLessThanOrEqual(TOP_K);
        if (level === 'HSK1') {
          asked.hsk1 += 1;
          // The fixture has HSK1 rows.
          expect(results.length).toBeGreaterThanOrEqual(1);
        }
      }
      for (const { appPath, ...rest } of results) {
        expect(rest).toEqual({
          sourceKey: expect.stringMatching(/^(word|grammar|topic|lesson):/),
          title: expect.any(String),
          content: expect.any(String),
          citation: expect.objectContaining({ label: expect.any(String) }),
          score: expect.any(Number),
        });
        expect(appPath === null || appPath.startsWith('/')).toBe(true);
      }
    }
    // Both kinds of question exist, so neither check above is empty.
    expect(asked.unfiltered).toBeGreaterThan(0);
    expect(asked.hsk1).toBeGreaterThan(0);
  });
});
