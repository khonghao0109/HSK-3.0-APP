import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { assertDisposableTestDatabase } from '../../src/common/utils/assert-disposable-test-database';

/**
 * `test:db:placement` (M2.3a Pha A): proves placement_attempt_idempotency on two
 * fresh databases this runner creates and drops itself.
 *
 * 1. `<name>_placement_fresh_verify`: every migration from zero to head, no drift,
 *    then the constraint suite.
 * 2. `<name>_placement_upgrade_verify`: migrations up to the one before
 *    placement_attempt_idempotency, legacy PlacementAttempt rows, then the
 *    migration and every later one; legacy rows unchanged, then the constraint suite.
 *
 * TEST_DATABASE_URL only supplies the server and credentials; its own
 * database is never touched. Both databases must not exist beforehand.
 */
const PLACEMENT_MIGRATION_SUFFIX = '_placement_attempt_idempotency';
const SAFE_DATABASE_NAME = /^[A-Za-z0-9_]+$/;

const { databaseName, testDatabaseUrl } = assertDisposableTestDatabase();
if (!SAFE_DATABASE_NAME.test(databaseName)) {
  throw new Error(`Refusing unsafe database name "${databaseName}"`);
}
const base = databaseName.replace(
  /_(test|e2e|verify|disposable|hardening)$/i,
  '',
);

function urlFor(name: string): string {
  const parsed = new URL(testDatabaseUrl);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

function run(command: string, args: string[], env?: NodeJS.ProcessEnv): string {
  const result = spawnSync(command, args, {
    stdio: ['ignore', 'pipe', 'inherit'],
    encoding: 'utf8',
    env: env ?? process.env,
  });
  if (result.error)
    throw new Error(`Unable to start ${command}: ${result.error.message}`);
  process.stdout.write(result.stdout ?? '');
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args[0] ?? ''} exited with ${String(result.status)}`,
    );
  }
  return result.stdout ?? '';
}

const psql = (url: string, ...args: string[]) =>
  run('psql', [url, '-v', 'ON_ERROR_STOP=1', ...args]);
const migrate = (url: string, schema: string) =>
  run('npx', ['prisma', 'migrate', 'deploy', '--schema', schema], {
    ...process.env,
    DATABASE_URL: url,
  });

const maintenance = urlFor('postgres');
const created: string[] = [];

function createDatabase(name: string): string {
  const exists = psql(
    maintenance,
    '-tAc',
    `SELECT 1 FROM pg_database WHERE datname = '${name}'`,
  ).trim();
  if (exists === '1') {
    throw new Error(`Database "${name}" already exists; refusing to reuse it`);
  }
  psql(maintenance, '-c', `CREATE DATABASE "${name}"`);
  created.push(name);
  return urlFor(name);
}

function assertAllApplied(url: string, expected: number): void {
  const applied = Number(
    psql(
      url,
      '-tAc',
      'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
    ).trim(),
  );
  if (applied !== expected) {
    throw new Error(
      `expected ${expected} applied migrations, found ${applied}`,
    );
  }
  console.log(`ok - ${applied} migrations applied`);
}

const prismaDir = resolve(process.cwd(), 'prisma');
const migrations = readdirSync(join(prismaDir, 'migrations'), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const placementMigration = migrations.filter((name) =>
  name.endsWith(PLACEMENT_MIGRATION_SUFFIX),
);
if (placementMigration.length !== 1) {
  throw new Error(
    'expected exactly one placement_attempt_idempotency migration',
  );
}
// The upgrade path stops just before the migration and replays it plus later ones.
const fromPlacement = migrations.slice(
  migrations.indexOf(placementMigration[0]),
);

const SUITE = resolve('test/database/placement-idempotency.integration.sql');
const preDir = mkdtempSync(join(tmpdir(), 'hsk-placement-a-'));
try {
  console.log(`Running placement schema integration via "${databaseName}"`);

  const fresh = createDatabase(`${base}_placement_fresh_verify`);
  migrate(fresh, join(prismaDir, 'schema.prisma'));
  assertAllApplied(fresh, migrations.length);
  // The partial unique index is SQL-only and does not show as drift.
  const drift = spawnSync(
    'npx',
    [
      'prisma',
      'migrate',
      'diff',
      '--from-url',
      fresh,
      '--to-schema-datamodel',
      join(prismaDir, 'schema.prisma'),
      '--exit-code',
    ],
    { encoding: 'utf8' },
  );
  if (drift.status !== 0) {
    console.error(drift.stdout, drift.stderr);
    throw new Error(`migrate diff found drift (exit ${String(drift.status)})`);
  }
  console.log(`ok - no drift: ${drift.stdout.trim()}`);
  psql(fresh, '-f', SUITE);

  const upgrade = createDatabase(`${base}_placement_upgrade_verify`);
  cpSync(prismaDir, join(preDir, 'prisma'), { recursive: true });
  for (const name of fromPlacement) {
    rmSync(join(preDir, 'prisma', 'migrations', name), { recursive: true });
  }
  migrate(upgrade, join(preDir, 'prisma', 'schema.prisma'));
  assertAllApplied(upgrade, migrations.length - fromPlacement.length);
  psql(
    upgrade,
    '-f',
    resolve('test/database/placement-idempotency.legacy-seed.sql'),
  );
  migrate(upgrade, join(prismaDir, 'schema.prisma'));
  assertAllApplied(upgrade, migrations.length);
  psql(
    upgrade,
    '-f',
    resolve('test/database/placement-idempotency.legacy-assert.sql'),
  );
  psql(upgrade, '-f', SUITE);
  console.log('placement schema integration: PASS');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rmSync(preDir, { recursive: true, force: true });
  for (const name of created) {
    try {
      psql(maintenance, '-c', `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      console.log(`dropped ${name}`);
    } catch (error) {
      console.error(`failed to drop ${name}`, error);
      process.exitCode = 1;
    }
  }
  const leftover = psql(
    maintenance,
    '-tAc',
    `SELECT datname FROM pg_database WHERE datname LIKE '${base}\\_placement\\_%'`,
  ).trim();
  if (leftover !== '') {
    console.error(`leftover databases: ${leftover}`);
    process.exitCode = 1;
  } else {
    console.log(`ok - no ${base}_placement_* database left`);
  }
}
