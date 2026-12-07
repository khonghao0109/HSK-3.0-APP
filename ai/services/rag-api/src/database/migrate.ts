import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/** Safe to print: names the file and the SQLSTATE, never connection details. */
export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MigrationError';
  }
}

/**
 * The SQLSTATE or the Node code (`ECONNREFUSED`) of an error, `unknown` when
 * it has none of that shape. Safe to print, unlike the message, which can
 * quote the host, the user or the connection string.
 */
export function errorCode(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? error.code
      : null;
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code)
    ? code
    : 'unknown';
}

/** Arbitrary constant: one migration run at a time per database. */
const MIGRATION_LOCK = 7_400_001;

/**
 * Applies `*.sql` files of `directory` in name order, each in its own
 * transaction, and records them in `rag_migration`. Returns the names applied
 * by this call. A recorded file whose bytes changed is an error, not a re-run.
 */
export async function migrate(
  databaseUrl: string,
  directory: string,
): Promise<string[]> {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await client.query(
      `CREATE TABLE IF NOT EXISTS rag_migration (
         name text PRIMARY KEY,
         sha256 text NOT NULL,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await client.query<{ name: string; sha256: string }>(
      'SELECT name, sha256 FROM rag_migration',
    );
    const applied = new Map(rows.map((row) => [row.name, row.sha256]));
    const ran: string[] = [];
    for (const name of files) {
      const sql = readFileSync(join(directory, name), 'utf8');
      const sha256 = createHash('sha256').update(sql).digest('hex');
      const recorded = applied.get(name);
      if (recorded === sha256) continue;
      if (recorded !== undefined)
        throw new MigrationError(
          `Migration ${name} changed after it was applied`,
        );
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO rag_migration (name, sha256) VALUES ($1, $2)',
          [name, sha256],
        );
        await client.query('COMMIT');
      } catch (error) {
        // Must not replace the error below when the connection is gone.
        await client.query('ROLLBACK').catch(() => undefined);
        throw new MigrationError(
          `Migration ${name} failed (${errorCode(error)})`,
        );
      }
      ran.push(name);
    }
    return ran;
  } finally {
    await client.end();
  }
}

/** Same rule as the core backend: destructive tests only on a throwaway database. */
export function assertDisposableDatabaseUrl(databaseUrl: string): void {
  let name = '';
  try {
    name = new URL(databaseUrl).pathname.slice(1);
  } catch {
    // An unparsable URL has no database name and fails below.
  }
  // Same pattern as backend/src/common/utils/assert-disposable-test-database.ts.
  if (
    !/(?:^|[_-])(test|e2e|verify|disposable|hardening)(?:[_-]\d+)?$/i.test(name)
  )
    throw new Error(
      'AI_TEST_DATABASE_URL must point at a disposable database (name ending in test, e2e, verify, disposable or hardening)',
    );
}
