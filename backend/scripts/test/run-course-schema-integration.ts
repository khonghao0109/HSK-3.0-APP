import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { assertDisposableTestDatabase } from '../../src/common/utils/assert-disposable-test-database';

/**
 * `test:db:course` (ADR-009 C1, C3b-1, C2, C4): proves course_expand and the
 * later course migrations on three fresh databases this runner creates and
 * drops itself.
 *
 * 1. `<name>_fresh_verify`: every migration from zero to head, no drift, then
 *    the C4 contract suite.
 * 2. `<name>_upgrade_verify`: migrations up to the one before course_expand,
 *    legacy Level/Lesson rows, then course_expand and every later migration
 *    except course_contract (C4); the C1, C3b-1 and backfill (C2) suites; then
 *    course_contract and the C4 suite on the backfilled data.
 * 3. `<name>_course_c4stop_verify`: up to the one before course_contract with a
 *    lesson that has no unit; course_contract must stop with its preflight
 *    message (runbook §44) and leave the column nullable.
 * 4. `<name>_course_c4topics_verify`: same, with two live topic courses; the
 *    preflight stops (GĐ5-CLOSE F5).
 *
 * On the fresh database two connections also add the first lesson of one
 * Level at the same time: exactly one unit is made (GĐ5-CLOSE F4).
 *
 * TEST_DATABASE_URL only supplies the server and credentials; its own
 * database is never touched. Both databases must not exist beforehand.
 */
const COURSE_MIGRATION_SUFFIX = '_course_expand';
const CONTRACT_MIGRATION_SUFFIX = '_course_contract';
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

/**
 * F4: two connections add the first lesson of a new Level at once. The first
 * holds its transaction (and the trigger's advisory lock) open for 3 s; the
 * second inserts after 1 s, so it waits on the lock and must then reuse the
 * unit the first made instead of making another.
 */
function concurrentFirstLessons(url: string): void {
  const level = psql(
    url,
    '-tAc',
    `INSERT INTO "Level" (name, code, "orderIndex", "minBand", "maxBand", status, "updatedAt")
     SELECT 'C4 race', 'HSK' || b, 970301, b, b, 'published', CURRENT_TIMESTAMP
     FROM generate_series(6, 1, -1) b
     WHERE NOT EXISTS (SELECT 1 FROM "Level" WHERE code = 'HSK' || b)
     LIMIT 1 RETURNING id`,
  )
    .trim()
    .split('\n')[0];
  check(/^\d+$/.test(level ?? ''), 'a free Level for the race');
  const insert = (slug: string, orderIndex: number) =>
    `INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt") VALUES (${level}, '${slug}', ${orderIndex}, '${slug}', CURRENT_TIMESTAMP);`;
  const first = spawn(
    'psql',
    [
      url,
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `BEGIN; ${insert('c4-race-a', 1)} SELECT pg_sleep(3); COMMIT;`,
    ],
    { stdio: 'ignore' },
  );
  try {
    psql(url, '-c', `SELECT pg_sleep(1); ${insert('c4-race-b', 2)}`);
  } finally {
    if (first.exitCode === null) first.unref();
  }
  const units = psql(
    url,
    '-tAc',
    `SELECT count(*) FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
     WHERE c.code = 'HSK3_TOPIC' AND u."levelId" = ${level}`,
  ).trim();
  const lessons = psql(
    url,
    '-tAc',
    `SELECT count(DISTINCT "courseUnitId") || '/' || count(*) FROM "Lesson" WHERE slug IN ('c4-race-a', 'c4-race-b')`,
  ).trim();
  check(
    lessons === '1/2' && units === '1',
    `two first lessons of one Level at once make exactly one unit (lessons ${lessons}, units ${units})`,
  );
}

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
const courseMigration = migrations.filter((name) =>
  name.endsWith(COURSE_MIGRATION_SUFFIX),
);
if (courseMigration.length !== 1) {
  throw new Error('expected exactly one course_expand migration');
}
// The upgrade path stops just before course_expand and replays it plus later ones.
const fromCourseExpand = migrations.slice(
  migrations.indexOf(courseMigration[0]),
);
const contractMigration = migrations.filter((name) =>
  name.endsWith(CONTRACT_MIGRATION_SUFFIX),
);
if (contractMigration.length !== 1) {
  throw new Error('expected exactly one course_contract migration');
}
// C4 needs the backfill first, so the suites of the earlier stages run before it.
const fromContract = migrations.slice(migrations.indexOf(contractMigration[0]));

/** A copy of prisma/ without the given migrations, for a partial `migrate deploy`. */
function prismaWithout(dir: string, names: readonly string[]): string {
  cpSync(prismaDir, join(dir, 'prisma'), { recursive: true });
  for (const name of names) {
    rmSync(join(dir, 'prisma', 'migrations', name), { recursive: true });
  }
  return join(dir, 'prisma', 'schema.prisma');
}

// ADR-009 C2: content:course:backfill on the upgraded database.
const HISTORY_FINGERPRINT = `SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
  SELECT 'p' || row_to_json(x)::text AS t FROM "Progress" x
  UNION ALL SELECT 'a' || row_to_json(x)::text FROM "LessonExerciseAttempt" x
  UNION ALL SELECT 'e' || row_to_json(x)::text FROM "LearningEvent" x
  UNION ALL SELECT 'g' || row_to_json(x)::text FROM "UserGoal" x
  UNION ALL SELECT 'u' || row_to_json(x)::text FROM "User" x) r`;
const COURSE_FINGERPRINT = `SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
  SELECT 'c' || row_to_json(x)::text AS t FROM "Course" x
  UNION ALL SELECT 'u' || row_to_json(x)::text FROM "CourseUnit" x
  UNION ALL SELECT 'e' || row_to_json(x)::text FROM "CourseEnrollment" x
  UNION ALL SELECT 'l' || "id" || ':' || coalesce("courseUnitId"::text, '-') || ':' || "updatedAt" FROM "Lesson" x) r`;

type BackfillSummary = {
  mode: string;
  before: Record<string, number>;
  after: Record<string, number>;
};

function backfill(url: string, dryRun: boolean): BackfillSummary {
  const out = run(
    'npx',
    [
      'ts-node',
      'scripts/content/backfill-course-topic.ts',
      ...(dryRun ? ['--dry-run'] : []),
    ],
    { ...process.env, DATABASE_URL: url },
  );
  const line = out.split('\n').find((l) => l.startsWith('SUMMARY '));
  if (!line) throw new Error('backfill printed no SUMMARY line');
  return JSON.parse(line.slice('SUMMARY '.length)) as BackfillSummary;
}

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log(`ok - ${message}`);
}

function runBackfillSuite(url: string): void {
  psql(url, '-f', resolve('test/database/course-backfill.seed.sql'));
  const scalar = (sql: string) => psql(url, '-tAc', sql).trim();
  const history = scalar(HISTORY_FINGERPRINT);
  const seeded = scalar(COURSE_FINGERPRINT);

  const dry = backfill(url, true);
  check(scalar(COURSE_FINGERPRINT) === seeded, 'dry-run writes nothing');
  const expected = {
    before: { courses: 0, units: 0, lessonsWithoutUnit: 3, enrollments: 0 },
    after: { courses: 1, units: 7, lessonsWithoutUnit: 0, enrollments: 2 },
  };
  check(
    JSON.stringify([dry.before, dry.after]) ===
      JSON.stringify([expected.before, expected.after]),
    `dry-run plans ${JSON.stringify(dry.after)}`,
  );

  const first = backfill(url, false);
  check(
    JSON.stringify([first.before, first.after]) ===
      JSON.stringify([dry.before, dry.after]),
    'apply counts equal dry-run counts',
  );
  psql(url, '-f', resolve('test/database/course-backfill.assert.sql'));

  const applied = scalar(COURSE_FINGERPRINT);
  const second = backfill(url, false);
  check(
    JSON.stringify(second.before) === JSON.stringify(first.after) &&
      JSON.stringify(second.after) === JSON.stringify(first.after) &&
      scalar(COURSE_FINGERPRINT) === applied,
    'second run changes nothing',
  );

  psql(
    url,
    '-c',
    `UPDATE "Course" SET title = 'PO title', "keyTextVisible" = false, status = 'draft' WHERE code = 'HSK3_TOPIC'`,
  );
  backfill(url, false);
  check(
    scalar(
      `SELECT title || '|' || "keyTextVisible" || '|' || status FROM "Course" WHERE code = 'HSK3_TOPIC'`,
    ) === 'PO title|false|draft',
    'edited course title/status/keyTextVisible kept',
  );
  check(
    scalar(HISTORY_FINGERPRINT) === history,
    'Progress/attempt/LearningEvent/UserGoal/User unchanged',
  );
}

const preDir = mkdtempSync(join(tmpdir(), 'hsk-course-c1-'));
const preC4Dir = mkdtempSync(join(tmpdir(), 'hsk-course-c4-'));
try {
  console.log(`Running course schema integration via "${databaseName}"`);

  const fresh = createDatabase(`${base}_course_fresh_verify`);
  migrate(fresh, join(prismaDir, 'schema.prisma'));
  assertAllApplied(fresh, migrations.length);
  // Migration history must match the datamodel. SQL-only CHECKs and the
  // partial unique index are outside Prisma's model and do not show as drift.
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
  psql(fresh, '-f', resolve('test/database/course-contract.integration.sql'));
  concurrentFirstLessons(fresh);

  const preC4Schema = prismaWithout(preC4Dir, fromContract);
  const upgrade = createDatabase(`${base}_course_upgrade_verify`);
  migrate(upgrade, prismaWithout(preDir, fromCourseExpand));
  assertAllApplied(upgrade, migrations.length - fromCourseExpand.length);
  psql(upgrade, '-f', resolve('test/database/course-expand.legacy-seed.sql'));
  migrate(upgrade, preC4Schema);
  assertAllApplied(upgrade, migrations.length - fromContract.length);
  psql(upgrade, '-f', resolve('test/database/course-expand.integration.sql'));
  psql(
    upgrade,
    '-f',
    resolve('test/database/course-lesson-level-optional.integration.sql'),
  );
  runBackfillSuite(upgrade);
  migrate(upgrade, join(prismaDir, 'schema.prisma'));
  assertAllApplied(upgrade, migrations.length);
  check(
    psql(
      upgrade,
      '-tAc',
      `SELECT count(*) FROM "Lesson" WHERE slug = 'c1-legacy-lesson' AND "courseUnitId" IS NOT NULL`,
    ).trim() === '1',
    'C4 keeps the backfilled unit of the legacy lesson',
  );
  psql(upgrade, '-f', resolve('test/database/course-contract.integration.sql'));

  const stop = createDatabase(`${base}_course_c4stop_verify`);
  migrate(stop, preC4Schema);
  psql(stop, '-f', resolve('test/database/course-expand.legacy-seed.sql'));
  const refused = spawnSync(
    'npx',
    [
      'prisma',
      'migrate',
      'deploy',
      '--schema',
      join(prismaDir, 'schema.prisma'),
    ],
    { encoding: 'utf8', env: { ...process.env, DATABASE_URL: stop } },
  );
  check(
    refused.status !== 0 &&
      `${refused.stdout}${refused.stderr}`.includes(
        'C4 preflight: 1 lesson(s) without a course unit',
      ),
    'C4 stops with its preflight message when a lesson has no unit',
  );
  check(
    psql(
      stop,
      '-tAc',
      `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'Lesson' AND column_name = 'courseUnitId'`,
    ).trim() === 'YES',
    'a stopped C4 leaves Lesson.courseUnitId nullable',
  );

  const topics = createDatabase(`${base}_course_c4topics_verify`);
  migrate(topics, preC4Schema);
  psql(
    topics,
    '-c',
    `INSERT INTO "Course" (code, kind, "curriculumVersion", title, "orderIndex", "updatedAt") VALUES
       ('C4_TOPIC_A', 'topic', 'HSK_3_0', 'Topic A', 980001, CURRENT_TIMESTAMP),
       ('C4_TOPIC_B', 'topic', 'HSK_3_0', 'Topic B', 980002, CURRENT_TIMESTAMP)`,
  );
  const twoTopics = spawnSync(
    'npx',
    [
      'prisma',
      'migrate',
      'deploy',
      '--schema',
      join(prismaDir, 'schema.prisma'),
    ],
    { encoding: 'utf8', env: { ...process.env, DATABASE_URL: topics } },
  );
  check(
    twoTopics.status !== 0 &&
      `${twoTopics.stdout}${twoTopics.stderr}`.includes(
        'C4 preflight: 2 live topic course(s)',
      ),
    'C4 stops with its preflight message when two live topic courses exist (F5)',
  );
  console.log('course schema integration: PASS');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rmSync(preDir, { recursive: true, force: true });
  rmSync(preC4Dir, { recursive: true, force: true });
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
    `SELECT datname FROM pg_database WHERE datname LIKE '${base}\\_course\\_%'`,
  ).trim();
  if (leftover !== '') {
    console.error(`leftover databases: ${leftover}`);
    process.exitCode = 1;
  } else {
    console.log(`ok - no ${base}_course_* database left`);
  }
}
