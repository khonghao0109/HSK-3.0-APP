import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { PrismaClient } from '@prisma/client';

import { buildAnyLessonReadyWhere } from '../../src/common/policies/lesson-readiness.policy';
import { assertDisposableTestDatabase } from '../../src/common/utils/assert-disposable-test-database';
import {
  AI_PUBLIC_GRAMMAR_WHERE,
  AI_WORD_HAS_MEANING_WHERE,
} from '../../src/modules/ai-export/ai-content-export';
import { importPilotLesson } from '../../src/modules/content-pilot/import-pilot-content';
import { PUBLIC_WORD_WHERE } from '../../src/modules/dictionary/public-word.policy';

/**
 * M7.4c6: fills a disposable core database for the AI chat evaluation
 * (ai/services/rag-api/eval/README.md) and writes what the runner needs.
 *
 *   NODE_ENV=test DATABASE_URL=... TEST_DATABASE_URL=... API_BASE_URL=http://127.0.0.1:3322/api/v1 \
 *   EVAL_ACCOUNT_PASSWORD=... npx ts-node scripts/ai-eval/prepare.ts \
 *     --questions <questions.json> --out <fixture.json> [--accounts 8]
 *
 * Run by eval/prepare.sh on a freshly migrated database with the dictionary,
 * the meanings and the grammar points loaded, against a running backend.
 * Lessons are imported by the project's importer (drafts) and then approved
 * and published through the CMS routes, as content-pipeline.md §7 does by
 * hand. Accounts are registered through the API; the admin role is set in the
 * database, which no route can do. Exam attempts are written directly, as
 * backend/test/ai-chat.e2e-spec.ts does: the exam importer needs image files
 * that are not in the repository, so no learner can sit the committed exam.
 */
type Question = {
  id: string;
  group: string;
  expectedSources: (
    | { type: 'word'; hanzi: string; lessonSlug: string }
    | { type: 'grammar'; code: string }
    | { type: 'lesson'; lessonSlug: string }
  )[];
  context?: { type: string; sourceKey?: string; learnerOptionId?: string };
};
type ExamQuestion = {
  sourceKey: string;
  type: string;
  prompt: string;
  options: { id: string; text: string }[];
  answer: { optionId: string };
  explanation: string;
};
type ExamFile = {
  sections: {
    skill: string;
    title: string;
    instruction: string;
    parts: { title: string; instruction: string; questions: ExamQuestion[] }[];
  }[];
};

const root = resolve(__dirname, '../..');
const prisma = new PrismaClient();
const api = process.env.API_BASE_URL ?? '';
const password = process.env.EVAL_ACCOUNT_PASSWORD ?? '';

async function call<T>(
  method: string,
  path: string,
  token: string | null,
  body?: object,
): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  // The status only: a body can echo what was sent.
  if (!response.ok)
    throw new Error(`${method} ${path} -> ${String(response.status)}`);
  return ((await response.json()) as { data: T }).data;
}

async function register(email: string, name: string) {
  const { user, accessToken } = await call<{
    user: { id: number };
    accessToken: string;
  }>('POST', '/auth/register', null, { email, password, name });
  return { id: user.id, token: accessToken };
}

/** Approves and publishes the latest revision, as one admin (CMS routes). */
async function publish(
  kind: string,
  id: number,
  revision: number,
  token: string,
) {
  const base = `/admin/cms/${kind}/${String(id)}/revisions/${String(revision)}`;
  await call('POST', `${base}/reviews`, token, { decision: 'approved' });
  await call('POST', `${base}/publish`, token);
}

async function importLessons(token: string): Promise<number> {
  const dir = resolve(root, 'content/pilot/hsk1');
  const files = readdirSync(dir).filter((name) =>
    /^lesson-\d+\.json$/.test(name),
  );
  for (const file of files.sort()) {
    const { lessonId } = await importPilotLesson(
      { apiBaseUrl: api, adminToken: token, prisma, logger: () => undefined },
      { filePath: resolve(dir, file), backendRoot: root, dryRun: false },
    );
    if (lessonId === null) throw new Error(`${file}: no lesson was created`);
    const detail = await call<{
      revisions: { id: number }[];
      topics: { id: number; latestRevision: { id: number } | null }[];
    }>('GET', `/admin/cms/lessons/${String(lessonId)}`, token);
    // A lesson needs a published topic before it can be published itself.
    for (const topic of detail.topics)
      if (topic.latestRevision)
        await publish('topics', topic.id, topic.latestRevision.id, token);
    await publish('lessons', lessonId, detail.revisions[0].id, token);
  }
  return files.length;
}

/** Citation keys of this database for one expected source; [] when it has none. */
async function keysOf(source: Question['expectedSources'][number]) {
  if (source.type === 'grammar') {
    const point = await prisma.grammarPoint.findFirst({
      where: { ...AI_PUBLIC_GRAMMAR_WHERE, code: source.code },
      select: { code: true },
    });
    return point ? [`grammar:${point.code}`] : [];
  }
  if (source.type === 'lesson') {
    const lessons = await prisma.lesson.findMany({
      where: buildAnyLessonReadyWhere({ slug: source.lessonSlug }),
      select: { id: true },
    });
    return lessons.map(({ id }) => `lesson:${String(id)}`);
  }
  const words = await prisma.word.findMany({
    where: {
      AND: [
        PUBLIC_WORD_WHERE,
        {
          hanzi: source.hanzi,
          ...AI_WORD_HAS_MEANING_WHERE,
          lessonWords: { some: { lesson: { slug: source.lessonSlug } } },
        },
      ],
    },
    select: { id: true },
  });
  return words.map(({ id }) => `word:${String(id)}`);
}

function examQuestion(sourceKey: string) {
  for (const name of ['mock-01', 'bank-reading-01']) {
    const file = JSON.parse(
      readFileSync(resolve(root, `content/hsk1/exam/${name}.json`), 'utf8'),
    ) as ExamFile;
    for (const section of file.sections)
      for (const part of section.parts)
        for (const question of part.questions)
          if (question.sourceKey === sourceKey)
            return { section, part, question };
  }
  return null;
}

/**
 * A handed-in, graded attempt of `userId` whose frozen snapshot is the one
 * committed question, answered with `optionId`. Returns `null` when the
 * question or the option is not in the committed exam files.
 */
async function seedAttempt(
  userId: number,
  sourceKey: string,
  optionId: string,
) {
  const found = examQuestion(sourceKey);
  if (!found?.question.options.some(({ id }) => id === optionId)) return null;
  const { section, part, question } = found;
  const level = await prisma.level.findUniqueOrThrow({
    where: { code: 'HSK1' },
  });
  const title = `AI eval ${sourceKey}`;
  // Draft: the exam list of the app never shows it.
  const test = await prisma.test.create({
    data: { levelId: level.id, title, duration: 40 },
  });
  const attempt = await prisma.examAttempt.create({
    data: {
      userId,
      testId: test.id,
      status: 'submitted',
      startedAt: new Date(Date.now() - 2 * 3_600_000),
      expiresAt: new Date(Date.now() - 3_600_000),
      submittedAt: new Date(Date.now() - 3_600_000),
      remainingSeconds: 0,
      scoringVersion: 'hsk-p0-v1',
      idempotencyKey: `ai-eval-${String(test.id)}`,
    },
  });
  const contentHash = `ai-eval-${String(attempt.id)}`;
  await prisma.examAttemptSnapshot.create({
    data: {
      attemptId: attempt.id,
      testVersion: 1,
      snapshotVersion: 1,
      contentHash,
      payload: {
        schemaVersion: 1,
        test: {
          id: test.id,
          title,
          instruction: null,
          levelCode: 'HSK1',
          durationMinutes: 40,
          passScore: null,
          maxScore: 100,
          scoringVersion: 'hsk-p0-v1',
        },
        sections: [
          {
            key: 's1',
            orderIndex: 1,
            skill: section.skill,
            title: section.title,
            instruction: section.instruction,
            maxScore: 100,
            groups: [
              {
                key: 'g1',
                orderIndex: 1,
                title: part.title,
                instruction: part.instruction,
                content: null,
                audio: null,
                image: null,
                questions: [
                  {
                    key: 'q1',
                    orderIndex: 1,
                    questionId: test.id,
                    questionVersion: 1,
                    skill: section.skill,
                    audio: null,
                    image: null,
                    type: question.type,
                    content: question.prompt,
                    answers: { options: question.options },
                    correctAnswer: question.answer,
                    explanation: question.explanation,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  });
  await prisma.examAnswer.create({
    data: {
      attemptId: attempt.id,
      snapshotQuestionKey: 'q1',
      answer: { optionId },
    },
  });
  const isCorrect = question.answer.optionId === optionId;
  await prisma.result.create({
    data: {
      userId,
      testId: test.id,
      attemptId: attempt.id,
      score: isCorrect ? 100 : 0,
      maxScore: 100,
      passed: isCorrect,
      scoringVersion: 'hsk-p0-v1',
      detailJson: {
        schemaVersion: 1,
        attemptScoringVersion: 'hsk-p0-v1',
        snapshotContentHash: contentHash,
        counts: {
          answeredCount: 1,
          correctCount: Number(isCorrect),
          incorrectCount: Number(!isCorrect),
          unansweredCount: 0,
        },
        sections: [],
        weakAreas: [],
        questions: [{ key: 'q1', isCorrect }],
      },
      publishedAt: new Date(),
    },
  });
  return { type: 'exam_question', attemptId: attempt.id, questionKey: 'q1' };
}

async function main() {
  assertDisposableTestDatabase();
  const { values } = parseArgs({
    options: {
      questions: { type: 'string' },
      out: { type: 'string' },
      accounts: { type: 'string', default: '8' },
    },
    strict: true,
  });
  // Accounts with a known password are registered there: this machine only.
  const local =
    URL.canParse(api) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(api).hostname);
  if (!values.questions || !values.out || !local || !password)
    throw new Error(
      'Needs --questions, --out and API_BASE_URL (on 127.0.0.1, localhost or [::1]), EVAL_ACCOUNT_PASSWORD in the environment',
    );
  const { questions } = JSON.parse(readFileSync(values.questions, 'utf8')) as {
    questions: Question[];
  };

  const admin = await register('ai-eval-admin@example.com', 'AI eval admin');
  await prisma.user.update({
    where: { id: admin.id },
    data: { role: 'admin' },
  });
  const lessons = await importLessons(admin.token);

  const accounts = [];
  for (let index = 1; index <= Number(values.accounts); index += 1) {
    const email = `ai-eval-${String(index).padStart(2, '0')}@example.com`;
    const { id } = await register(email, `AI eval ${String(index)}`);
    await call('PUT', `/admin/users/${String(id)}/ai-access`, admin.token, {
      granted: true,
      kind: 'internal_test',
      confirmAdultTestAccount: true,
    });
    accounts.push({ id, email });
  }

  // Coach questions go to rag-api with their given figures: no account.
  const turns: Record<string, { account: number; context?: object }> = {};
  const expected: Record<string, string[]> = {};
  const unresolved: { id: string; source: object }[] = [];
  let next = 0;
  for (const question of questions) {
    expected[question.id] = [];
    for (const source of question.expectedSources) {
      const keys = await keysOf(source);
      if (keys.length === 0) unresolved.push({ id: question.id, source });
      expected[question.id].push(...keys);
    }
    if (question.group === 'coach') continue;
    const account = next++ % accounts.length;
    const { sourceKey, learnerOptionId } = question.context ?? {};
    if (question.context?.type !== 'exam_question') {
      turns[question.id] = { account };
      continue;
    }
    const context =
      sourceKey && learnerOptionId
        ? await seedAttempt(accounts[account].id, sourceKey, learnerOptionId)
        : null;
    if (context === null)
      unresolved.push({ id: question.id, source: question.context });
    else turns[question.id] = { account, context };
  }

  writeFileSync(
    values.out,
    `${JSON.stringify({ accounts: accounts.map(({ email }) => email), turns, expected, unresolved }, null, 2)}\n`,
  );
  console.log(
    `lessons=${String(lessons)} accounts=${String(accounts.length)} turns=${String(Object.keys(turns).length)} unresolved=${String(unresolved.length)}`,
  );
  for (const item of unresolved)
    console.log(`UNRESOLVED ${JSON.stringify(item)}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
