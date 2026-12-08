import type { INestApplication } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';

import { createApp } from '../src/app';
import { readDataBlock } from '../src/chat/prompt';
import { loadConfig } from '../src/config/env';
import { PG_POOL } from '../src/database/pg-pool';
import { ingestExport } from '../src/ingest/ingest';
import { CHAT_PROVIDER } from '../src/provider/chat-provider';
import { FakeProvider } from '../src/provider/fake.provider';
import { createTestDatabase, FIXTURE_PATH } from './test-database';

const SECRET = 'test-internal-secret-0123456789abcdef';
const MESSAGE = '喜欢 nghĩa là gì?';
/** Fixture rows given the vector of MESSAGE: the only ones retrieval can find. */
const NEAR = ['word:101', 'grammar:HSK2-G010'];
/** Near this second question: a row moved to HSK3 and a row left without a level. */
const OTHER_MESSAGE = '旅游 ở đâu?';
const HSK3_ROW = 'word:204';
const NO_LEVEL_ROW = 'lesson:60';

/**
 * M7.4c5: the chat route over a real PostgreSQL with pgvector and the ingested
 * fixture. FakeProvider vectors are pseudo-random, so a text is only close to
 * itself: two rows get the vector of the question and score 1, every other
 * row stays far below the minimum score.
 */
describe('POST /internal/v1/chat (pgvector)', () => {
  let app: INestApplication;
  let base: string;
  let provider: FakeProvider;
  let query: jest.SpiedFunction<Pool['query']>;

  beforeAll(async () => {
    const url = await createTestDatabase('chat');
    const pool = new Pool({ connectionString: url });
    try {
      const seeder = new FakeProvider();
      const signal = new AbortController().signal;
      const client = await pool.connect();
      try {
        const result = await ingestExport(
          client,
          seeder,
          readFileSync(FIXTURE_PATH, 'utf8'),
          // No pacing: the fake provider has no rate limit.
          { embeddingModel: 'fake', sleep: () => Promise.resolve() },
        );
        expect(result).toMatchObject({ inserted: 12, remaining: 0 });
      } finally {
        client.release();
      }
      const [vector] = await seeder.embed([MESSAGE], 'query', signal);
      const moved = await pool.query(
        'UPDATE rag_document SET embedding = $1::vector WHERE source_key = ANY($2)',
        [`[${vector.join(',')}]`, NEAR],
      );
      expect(moved.rowCount).toBe(2);
      const [other] = await seeder.embed([OTHER_MESSAGE], 'query', signal);
      const relevelled = await pool.query(
        `UPDATE rag_document
         SET embedding = $1::vector,
             level = CASE WHEN source_key = $2 THEN 'HSK3' END
         WHERE source_key IN ($2, $3)`,
        [`[${other.join(',')}]`, HSK3_ROW, NO_LEVEL_ROW],
      );
      expect(relevelled.rowCount).toBe(2);
    } finally {
      await pool.end();
    }
    app = await createApp(
      loadConfig({
        NODE_ENV: 'test',
        AI_RAG_SHARED_SECRET: SECRET,
        AI_PROVIDER: 'fake',
        AI_EMBEDDING_DIMENSIONS: '768',
        AI_DATABASE_URL: url,
      }),
    );
    await app.listen(0, '127.0.0.1');
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
    provider = app.get<FakeProvider>(CHAT_PROVIDER);
    // Calls through: only counts the queries of the service.
    query = jest.spyOn(app.get<Pool>(PG_POOL), 'query');
  });

  beforeEach(() => {
    provider.script = {};
    provider.chatInputs.length = 0;
    query.mockClear();
  });

  afterAll(async () => {
    await app?.close();
    jest.restoreAllMocks();
  });

  async function turn(body: Record<string, unknown>) {
    const response = await fetch(`${base}/internal/v1/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-secret': SECRET,
      },
      body: JSON.stringify({
        turnId: 'db-turn-1',
        level: 'HSK1',
        message: MESSAGE,
        history: [],
        ...body,
      }),
    });
    expect(response.status).toBe(200);
    const events = (await response.text())
      .split('\n\n')
      .filter((frame) => frame !== '')
      .map((frame) => JSON.parse(frame.slice(6)) as Record<string, unknown>);
    const offered = readDataBlock(
      provider.chatInputs[0].turns.at(-1)?.text ?? '',
      'sources',
    );
    return { events, offered, result: events.at(-1) };
  }

  it('hands the retrieved passage to the model as data and lets only its key come back', async () => {
    provider.script = {
      // Above the level of the turn (Q401: offered all the same), in the
      // database but far from the question, and not in the database at all.
      reply: `thích.\n<<<HSK_RESULT>>>\n${JSON.stringify({
        sources: ['grammar:HSK2-G010', 'word:102', 'word:999', 'word:101'],
        refused: false,
        actions: [],
      })}`,
    };
    const { events, offered, result } = await turn({ mode: 'assistant' });
    expect(offered).toEqual([
      expect.objectContaining({
        key: 'grammar:HSK2-G010',
        title: 'So sánh với 比',
      }),
      {
        key: 'word:101',
        title: '喜欢 xǐhuan',
        text: '喜欢 xǐhuan\n(động từ) thích, ưa thích\n我喜欢喝茶。 — Wǒ xǐhuan hē chá. — Tôi thích uống trà.',
      },
    ]);
    expect(provider.chatInputs[0].system).not.toContain('ưa thích');
    expect(events[0]).toEqual({ type: 'delta', text: 'thích.' });
    expect(result).toMatchObject({
      type: 'result',
      sourceKeys: ['grammar:HSK2-G010', 'word:101'],
    });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('gives a turn at HSK1 an HSK3 source and a source without a level (Q401)', async () => {
    const { offered, result } = await turn({
      mode: 'assistant',
      level: 'HSK1',
      message: OTHER_MESSAGE,
    });
    expect(offered).toMatchObject([
      { key: 'lesson:60', title: 'Đi du lịch' },
      { key: 'word:204', title: '旅游 lǚyóu' },
    ]);
    // The unscripted fake cites what it was given: the whole path end to end.
    expect(result).toMatchObject({
      type: 'result',
      sourceKeys: ['lesson:60', 'word:204'],
      refused: false,
      actionIds: [],
    });
  });

  it('offers nothing when no passage is near the question', async () => {
    const { offered, result } = await turn({
      mode: 'assistant',
      message: '今天天气怎么样？',
    });
    expect(offered).toEqual([]);
    expect(result).toMatchObject({ type: 'result', sourceKeys: [] });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['roleplay', { scenario: 'tập gọi món' }],
    [
      'coach',
      {
        summary: {
          currentLevel: 'HSK1',
          targetLevel: null,
          lessons: { completed: 0, inProgress: 0, daysSinceLastActivity: null },
          exams: [],
          review: { dueToday: 0, frequentLapses: [] },
          weakSkills: [],
          suggestedActions: [],
        },
      },
    ],
  ])('issues no retrieval query in %s', async (mode, fields) => {
    const { offered, result } = await turn({ mode, ...fields });
    expect(offered).toBeUndefined();
    expect(result).toMatchObject({ type: 'result', sourceKeys: [] });
    expect(query).not.toHaveBeenCalled();
  });
});
