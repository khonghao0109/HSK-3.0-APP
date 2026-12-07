import { Client } from 'pg';
import { resolve } from 'node:path';

import { assertDisposableDatabaseUrl, migrate } from '../src/database/migrate';

/**
 * M7.4b1, M7.4b3: the migrations on a real PostgreSQL with pgvector. Needs
 * AI_TEST_DATABASE_URL pointing at a disposable database (name ending in
 * test/e2e/verify/disposable/hardening); the database is dropped and recreated.
 */
describe('rag-api migrations (pgvector)', () => {
  const url = process.env.AI_TEST_DATABASE_URL ?? '';
  const directory = resolve(__dirname, '../migrations');
  const FILES = ['0001_rag_document.sql', '0002_rag_document_chunks.sql'];
  let client: Client;

  beforeAll(async () => {
    assertDisposableDatabaseUrl(url);
    const target = new URL(url);
    const name = target.pathname.slice(1);
    const maintenance = new URL(url);
    maintenance.pathname = '/postgres';
    const admin = new Client({ connectionString: maintenance.toString() });
    await admin.connect();
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await admin.query(`CREATE DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
    client = new Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
  });

  it('refuses a database that is not disposable', () => {
    for (const bad of [
      'postgresql://u:test-p@127.0.0.1:5433/hsk_rag',
      'postgresql://u:test-p@127.0.0.1:5433/hsk_system',
      'postgresql://u:test-p@127.0.0.1:5433/hsk_rag_latest',
      '',
    ])
      expect(() => assertDisposableDatabaseUrl(bad)).toThrow(
        'disposable database',
      );
  });

  it('applies every migration once, in order, and is a no-op the second time', async () => {
    expect(await migrate(url, directory)).toEqual(FILES);
    const recorded = (
      await client.query<{ name: string; sha256: string }>(
        'SELECT name, sha256 FROM rag_migration ORDER BY name',
      )
    ).rows;
    expect(recorded.map((row) => row.name)).toEqual(FILES);
    expect(await migrate(url, directory)).toEqual([]);
    await client.query(
      `UPDATE rag_migration SET sha256 = 'changed' WHERE name = $1`,
      [FILES[0]],
    );
    await expect(migrate(url, directory)).rejects.toThrow(
      'Migration 0001_rag_document.sql changed after it was applied',
    );
    await client.query('DELETE FROM rag_migration');
    await expect(migrate(url, directory)).rejects.toMatchObject({
      name: 'MigrationError',
      message: 'Migration 0001_rag_document.sql failed (42P07)',
    });
    for (const row of recorded)
      await client.query(
        'INSERT INTO rag_migration (name, sha256) VALUES ($1, $2)',
        [row.name, row.sha256],
      );
    expect(await migrate(url, directory)).toEqual([]);
  });

  it('creates the embedding column as vector(768)', async () => {
    const { rows } = await client.query<{ type: string }>(
      `SELECT format_type(atttypid, atttypmod) AS type FROM pg_attribute
       WHERE attrelid = 'rag_document'::regclass AND attname = 'embedding'`,
    );
    expect(rows).toEqual([{ type: 'vector(768)' }]);
  });

  const insert = (key: string, dimensions: number | null) =>
    client.query(
      `INSERT INTO rag_document
         (source_key, source_type, title, content, content_sha256, citation, embedding_model, embedding)
       VALUES ($1, 'word', 't', 'c', $2, '{}', $3, $4::vector)`,
      [
        key,
        'a'.repeat(64),
        dimensions === null ? null : 'gemini-embedding-2',
        dimensions === null
          ? null
          : `[${Array.from({ length: dimensions }, () => 0.1).join(',')}]`,
      ],
    );

  it('stores 768-dimension vectors and rejects any other size', async () => {
    await insert('word:1', 768);
    await insert('word:2', null);
    await expect(insert('word:3', 767)).rejects.toThrow(
      'expected 768 dimensions',
    );
    await expect(insert('word:1', 768)).rejects.toThrow('duplicate key');
    const { rows } = await client.query<{ distance: number }>(
      `SELECT embedding <=> embedding AS distance FROM rag_document WHERE source_key = 'word:1'`,
    );
    expect(rows[0].distance).toBeCloseTo(0, 6);
  });

  it('holds several chunks per source (0002)', async () => {
    const chunk = (key: string, index: number) =>
      client.query(
        `INSERT INTO rag_document
           (source_key, source_type, title, content, content_sha256, citation, chunk_index)
         VALUES ($1, 'topic', 't', 'c', $2, '{}', $3)`,
        [key, 'a'.repeat(64), index],
      );
    await chunk('topic:1:2', 0);
    await chunk('topic:1:2', 1);
    await expect(chunk('topic:1:2', 1)).rejects.toThrow('duplicate key');
    await expect(chunk('topic:1:2', -1)).rejects.toThrow('check constraint');
    const { rows } = await client.query(
      `SELECT source_key, chunk_index FROM rag_document
       WHERE source_key IN ('topic:1:2', 'word:2') ORDER BY source_key, chunk_index`,
    );
    expect(rows).toEqual([
      { source_key: 'topic:1:2', chunk_index: 0 },
      { source_key: 'topic:1:2', chunk_index: 1 },
      // Inserted above without the new column: the default applies.
      { source_key: 'word:2', chunk_index: 0 },
    ]);
  });

  it('has exactly the columns the service reads or writes', async () => {
    const { rows } = await client.query<{ name: string }>(
      `SELECT attname AS name FROM pg_attribute
       WHERE attrelid = 'rag_document'::regclass AND attnum > 0 AND NOT attisdropped
       ORDER BY attnum`,
    );
    // No `course`: nothing reads it. The course is part of content_sha256.
    expect(rows.map((row) => row.name)).toEqual([
      'id',
      'source_key',
      'source_type',
      'level',
      'title',
      'content',
      'content_sha256',
      'citation',
      'app_path',
      'embedding_model',
      'embedding',
      'created_at',
      'updated_at',
      'chunk_index',
    ]);
  });
});
