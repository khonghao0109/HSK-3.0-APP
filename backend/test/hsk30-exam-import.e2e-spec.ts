/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  convertHsk30Paper,
  renderExamImage,
  type Hsk30Paper,
} from '../src/modules/content-hsk1/hsk30-exam';
import {
  importExam,
  readLedger,
  type ExamFile,
} from '../src/modules/content-hsk1/import-exam';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M4.6b — một đề HSK 3.0 tự viết (không đọc seeddata) đi qua converter → importer →
 * publish qua CMS → thi thử learner (A.9d) → chấm. Bể tranh webp do test tạo bằng sharp.
 */
describe('HSK 3.0 sample exam import (M4.6b, Q369/Q370) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let apiBaseUrl: string;
  let adminToken: string;
  let root: string;
  let file: ExamFile;
  let testId: number;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const code = `N1${suffix.replace(/\D/gu, '').slice(-8)}`;
  const dataSourceCode = `M46B_E2E_${suffix.replace(/\D/gu, '')}`;
  const password = 'StrongPassword123!';

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const api = (method: 'get' | 'post' | 'put', path: string, token: string) =>
    request(server())
      [method](`/api/v1${path}`)
      .set('authorization', `Bearer ${token}`);

  const register = async (label: string) =>
    (
      await request(server())
        .post('/api/v1/auth/register')
        .send({
          email: `m46b-${label}-${suffix}@example.com`,
          password,
          name: `M46b ${label}`,
        })
        .expect(201)
    ).body.data as { user: { id: number }; accessToken: string };

  const paper = (): Hsk30Paper => ({
    title: 'HSK 3.0 Level 1 · Official sample test',
    paper_code: code,
    groups: [
      {
        _id: 'g-listen',
        section: 'listening',
        part_number: 1,
        group_kind: 'standalone',
        context: { paragraphs: [], dialogues: [], pool: [] },
      },
      {
        _id: 'g-pool',
        section: 'reading',
        part_number: 2,
        group_kind: 'pool_match_set',
        context: {
          paragraphs: [],
          dialogues: [],
          pool: ['A', 'B', 'C'].map((label, i) => ({
            label,
            image_url: `https://assets.example.test/hsk-exams/p${i}/img.webp`,
          })),
          pool_kind: 'image',
        },
      },
      {
        _id: 'g-blank',
        section: 'writing',
        part_number: 3,
        group_kind: 'standalone',
        context: { paragraphs: [], dialogues: [], pool: [] },
      },
    ],
    questions: [
      {
        group_id: 'g-listen',
        question_number: 1,
        section: 'listening',
        part_number: 1,
        archetype: 'single_choice',
        hsk_type: 'SC-11',
        options: [],
        expected_answer: 'A',
        answer_kind: 'letter',
      },
      // Bể 3 tranh cho 3 câu: không có phương án thừa (Q370).
      ...['猫', '狗', '鱼'].map((zh, i) => ({
        group_id: 'g-pool',
        question_number: 2 + i,
        section: 'reading',
        part_number: 2,
        archetype: 'pool_match',
        hsk_type: 'PM-02',
        stem: { zh: `这是${zh}${suffix}。`, pinyin: 'zhè shì' },
        options: [],
        expected_answer: 'ABC'[i] ?? 'A',
        answer_kind: 'letter',
        explanation: { vi: `Tranh ${'ABC'[i] ?? 'A'}.` },
      })),
      {
        group_id: 'g-blank',
        question_number: 5,
        section: 'writing',
        part_number: 3,
        archetype: 'text_exact',
        hsk_type: 'TE-02',
        stem: { zh: `我（）车坏了${suffix}。`, pinyin: 'wǒ （ ） chē' },
        target_pinyin: 'de',
        options: [],
        expected_answer: '的',
        answer_kind: 'text',
        explanation: { vi: 'Trợ từ sở hữu.' },
      },
    ],
  });

  const runImport = () =>
    importExam(
      { apiBaseUrl, adminToken, sleep: () => Promise.resolve() },
      {
        file,
        imagesDir: join(root, 'png'),
        ledgerPath: join(root, 'ledger.json'),
        dataSourceCode,
        levelCode: 'HSK1',
        dryRun: false,
      },
    );

  beforeAll(async () => {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );
    await app.init();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as { port: number };
    apiBaseUrl = `http://127.0.0.1:${String(address.port)}/api/v1`;
    prisma = app.get(PrismaService);

    const admin = await register('admin');
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'admin' },
    });
    adminToken = (
      await request(server())
        .post('/api/v1/auth/login')
        .send({ email: `m46b-admin-${suffix}@example.com`, password })
        .expect(201)
    ).body.data.accessToken as string;
    await prisma.mediaUploadRateLimit.deleteMany({
      where: { actorId: admin.user.id },
    });
    await prisma.level.upsert({
      where: { code: 'HSK1' },
      update: {},
      create: {
        name: 'HSK 1',
        code: 'HSK1',
        orderIndex: 1,
        minBand: 1,
        maxBand: 1,
        curriculumVersion: 'HSK_3_0',
        status: 'published',
      },
    });
    await prisma.dataSource.create({
      data: {
        code: dataSourceCode,
        name: `M4.6b e2e ${suffix}`,
        version: '1.0.0',
        license: 'test only',
        receivedAt: new Date(),
        importedAt: new Date(),
      },
    });

    root = mkdtempSync(join(tmpdir(), 'hsk-m46b-e2e-'));
    mkdirSync(join(root, 'assets', 'De01'), { recursive: true });
    mkdirSync(join(root, 'png'));
    for (const [i, r] of [30, 120, 220].entries()) {
      const webp = await sharp({
        create: {
          width: 64,
          height: 48,
          channels: 3,
          background: { r, g: 90, b: 40 },
        },
      })
        .webp()
        .toBuffer();
      writeFileSync(join(root, 'assets', 'De01', `p${i}_img.webp`), webp);
    }
    const converted = convertHsk30Paper(paper(), {
      level: 1,
      paperDir: 'De01',
    });
    expect(converted.skipped.map((s) => s.reason)).toEqual([
      'listening_deferred',
    ]);
    const images = [];
    for (const job of converted.images)
      images.push(await renderExamImage(job, root, join(root, 'png')));
    file = { ...converted.file, images };
  });

  afterAll(async () => {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('imports the reading and writing parts as drafts, then re-imports without duplicates', async () => {
    const first = await runImport();
    expect(first.created).toEqual({ media: 1, questions: 4, tests: 1 });
    const keys = Object.keys(first.questions);
    const rows = await prisma.question.findMany({
      where: { id: { in: Object.values(first.questions) } },
      select: { status: true, type: true, skill: true },
    });
    expect(rows.map((r) => r.status)).toEqual(
      Array.from({ length: 4 }, () => 'draft'),
    );
    expect(rows.map((r) => `${r.skill}:${r.type}`).sort()).toEqual([
      'reading:mcq',
      'reading:mcq',
      'reading:mcq',
      'writing:fill_blank',
    ]);

    const second = await runImport();
    expect(second.created).toEqual({ media: 0, questions: 0, tests: 0 });
    expect(Object.keys(second.questions)).toEqual(keys);
    testId = readLedger(join(root, 'ledger.json')).tests[
      file.demoTests[0]?.sourceKey ?? ''
    ]?.id;
    const structure = await api(
      'get',
      `/admin/cms/tests/${String(testId)}`,
      adminToken,
    ).expect(200);
    const detail = (structure.body.data.test ?? structure.body.data) as {
      title: string;
      status: string;
      sections: { skill: string }[];
    };
    expect(detail.title).toBe('HSK 3.0 · Đề mẫu 01');
    expect(detail.status).toBe('draft');
    expect(detail.sections.map((s) => s.skill)).toEqual(['reading', 'writing']);
  });

  it('publishes and lets a learner take the test without a listening part', async () => {
    const ledger = readLedger(join(root, 'ledger.json'));
    for (const { id } of Object.values(ledger.questions)) {
      const detail = await api(
        'get',
        `/admin/cms/questions/${String(id)}`,
        adminToken,
      ).expect(200);
      const revisionId = (
        detail.body.data.revisions as { id: number }[] | undefined
      )?.[0]?.id;
      await api(
        'post',
        `/admin/cms/questions/${String(id)}/revisions/${String(revisionId)}/reviews`,
        adminToken,
      )
        .send({ decision: 'approved' })
        .expect(201);
      await api(
        'post',
        `/admin/cms/questions/${String(id)}/revisions/${String(revisionId)}/publish`,
        adminToken,
      ).expect(201);
    }
    const current = await api(
      'get',
      `/admin/cms/tests/${String(testId)}`,
      adminToken,
    ).expect(200);
    const test = (current.body.data.test ?? current.body.data) as {
      updatedAt: string;
    };
    await api('post', `/admin/cms/tests/${String(testId)}/publish`, adminToken)
      .send({ expectedUpdatedAt: test.updatedAt })
      .expect(201);

    const learner = await register('learner');
    const answers = new Map(
      file.sections
        .flatMap((s) => s.parts.flatMap((p) => p.questions))
        .map((q) => [q.prompt, q]),
    );
    const take = async (wrong: number) => {
      const attempt = (
        await api(
          'post',
          `/exam/tests/${String(testId)}/attempts`,
          learner.accessToken,
        )
          .send({ idempotencyKey: randomUUID() })
          .expect(201)
      ).body.data as {
        id: number;
        sections: {
          skill: string;
          groups: {
            image: unknown;
            questions: {
              key: string;
              content: string;
              answers: { options?: { id: string }[] };
            }[];
          }[];
        }[];
      };
      expect(attempt.sections.map((s) => s.skill)).toEqual([
        'reading',
        'writing',
      ]);
      expect(attempt.sections[0]?.groups[0]?.image).not.toBeNull();
      const items = attempt.sections
        .flatMap((s) => s.groups.flatMap((g) => g.questions))
        .map((sq, index) => {
          const source = answers.get(sq.content);
          if (!source) throw new Error(`không khớp ${sq.key}`);
          const right = source.answer.optionId;
          const other = sq.answers.options?.find((o) => o.id !== right)?.id;
          return {
            questionKey: sq.key,
            isFlagged: false,
            expectedVersion: null,
            idempotencyKey: randomUUID(),
            answer:
              source.type === 'fill_blank'
                ? { text: index < wrong ? '错' : ' 的 ' }
                : { choice: index < wrong ? other : right },
          };
        });
      await api(
        'put',
        `/exam/attempts/${String(attempt.id)}/answers`,
        learner.accessToken,
      )
        .send({ items })
        .expect(200);
      await api(
        'post',
        `/exam/attempts/${String(attempt.id)}/submit`,
        learner.accessToken,
      )
        .send({ idempotencyKey: randomUUID() })
        .expect(200);
      return (
        await api(
          'get',
          `/exam/attempts/${String(attempt.id)}/result`,
          learner.accessToken,
        ).expect(200)
      ).body.data as {
        score: number;
        maxScore: number;
        passScore: number;
        passed: boolean;
        counts: { correctCount: number; incorrectCount: number };
      };
    };

    const perfect = await take(0);
    expect(perfect).toMatchObject({
      score: 200,
      maxScore: 200,
      passScore: 120,
      passed: true,
      counts: { correctCount: 4, incorrectCount: 0 },
    });
    const oneWrong = await take(1);
    expect(oneWrong.counts).toMatchObject({
      correctCount: 3,
      incorrectCount: 1,
    });
    expect(oneWrong.score).toBeLessThan(200);
  });
});
