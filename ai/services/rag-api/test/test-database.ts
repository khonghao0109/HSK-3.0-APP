import { resolve } from 'node:path';
import { Client } from 'pg';

import { assertDisposableDatabaseUrl, migrate } from '../src/database/migrate';

/**
 * A migrated, empty database for one db-spec file. Its name is the database
 * of AI_TEST_DATABASE_URL plus `_{suffix}_test`, so spec files never share one
 * (`test:db` runs them in a single process, one after the other). The database
 * is dropped and recreated; the name has to pass the disposable-database rule.
 */
export async function createTestDatabase(suffix: string): Promise<string> {
  const base = process.env.AI_TEST_DATABASE_URL ?? '';
  assertDisposableDatabaseUrl(base);
  const target = new URL(base);
  const name = `${target.pathname.slice(1)}_${suffix}_test`;
  target.pathname = `/${name}`;
  assertDisposableDatabaseUrl(target.toString());
  const maintenance = new URL(base);
  maintenance.pathname = '/postgres';
  const admin = new Client({ connectionString: maintenance.toString() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  await migrate(target.toString(), resolve(__dirname, '../migrations'));
  return target.toString();
}

export const FIXTURE_PATH = resolve(__dirname, 'fixtures/export-sample.jsonl');
