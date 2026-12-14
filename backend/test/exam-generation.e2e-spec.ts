/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ContentStatus, QuestionType, Skill } from '@prisma/client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  type BlueprintFile,
  importBlueprints,
  validateBlueprintFile,
} from '../src/modules/content-hsk1/exam-blueprint';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

type GeneratedData = {
  blueprintCode: string;
  seed: string;
  parts: { key: string; setId: number | null; questionIds: number[] }[];
  test: {
    id: number;
    status: string;
    updatedAt: string;
    title: string;
    duration: number;
    passScore: number | null;
    questionCount: number;
    sections: {
      skill: string;
      groups: {
        title: string | null;
        imageId: number | null;
        questions: { questionId: number; status: string }[];
      }[];
    }[];
  };
};

/** Q357: blueprint → sinh đề draft từ ngân hàng câu hỏi. */
describe('Exam generation from blueprints (Q357)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let suffix: string;
  let adminToken: string;
  let learnerToken: string;
  let levelId: number;
  let blueprintCode: string;
  let singleFormat: string;
  let setFormat: string;
  const imageIds: number[] = [];
  const audioIds: number[] = [];
  let listeningCode = '';
  let listenSetCode = '';
  const singles: number[] = [];
  let draftSingle: number;
  const setIds: number[] = [];
  const password = 'StrongPassword123!';
  const testIds: number[] = [];
  const questionIds: number[] = [];

  beforeAll(async () => {
    assertDisposableTestDatabase();
    suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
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
    prisma = app.get(PrismaService);

    const level = await prisma.level.upsert({
      where: { code: 'HSK3' },
      update: {},
      create: {
        code: 'HSK3',
        name: 'HSK3',
        orderIndex: 3,
        minBand: 3,
        maxBand: 3,
        curriculumVersion: 'HSK_3_0',
        status: ContentStatus.published,
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    levelId = level.id;

    const admin = await register('admin');
    await prisma.user.update({
      where: { id: admin.userId },
      data: { role: 'admin' },
    });
    adminToken = await login(`exam-gen-admin-${suffix}@example.com`);
    learnerToken = (await register('learner')).token;

    // Format = tag slug riêng cho lần chạy này: các spec khác dùng chung cấp không lọt vào pool.
    singleFormat = `gen-single-${suffix}`;
    setFormat = `gen-set-${suffix}`;
    blueprintCode = `gen-e2e-${suffix}`;

    for (let i = 0; i < 6; i += 1)
      singles.push(
        await seedQuestion(singleFormat, ContentStatus.published, (i % 3) + 1),
      );
    draftSingle = await seedQuestion(singleFormat, ContentStatus.draft, 1);
    for (let s = 0; s < 2; s += 1) {
      const image = await prisma.media.create({
        data: {
          url: `https://cdn.example.test/exam-gen/${suffix}/set-${s}.png`,
          type: 'image',
          mimeType: 'image/png',
          processingStatus: 'ready',
        },
        select: { id: true },
      });
      imageIds.push(image.id);
      const members = [
        await seedQuestion(setFormat, ContentStatus.published, 2),
        await seedQuestion(setFormat, ContentStatus.published, 1),
      ];
      const set = await prisma.questionSet.create({
        data: {
          sourceKey: `exam-gen:${suffix}:set-${s}`,
          levelId,
          skill: Skill.reading,
          format: setFormat,
          imageId: image.id,
          status: ContentStatus.published,
          items: {
            create: members.map((questionId, orderIndex) => ({
              questionId,
              orderIndex,
            })),
          },
        },
        select: { id: true },
      });
      setIds.push(set.id);
    }

    const file: BlueprintFile = {
      schemaVersion: 1,
      blueprints: [
        {
          code: blueprintCode,
          level: 'HSK3',
          title: 'Đề sinh tự động e2e',
          instruction: 'Hướng dẫn đề e2e',
          durationMinutes: 25,
          passScore: 60,
          version: 1,
          status: 'draft',
          sections: [
            {
              skill: 'reading',
              title: 'Đọc',
              instruction: null,
              parts: [
                {
                  key: 'a',
                  title: 'Phần 1',
                  instruction: 'Câu lẻ',
                  questionType: 'mcq',
                  format: singleFormat,
                  questionCount: 3,
                  fromSet: false,
                },
                {
                  key: 'b',
                  title: 'Phần 2',
                  instruction: 'Bộ câu dùng chung tranh',
                  questionType: 'mcq',
                  format: setFormat,
                  questionCount: 2,
                  fromSet: true,
                },
              ],
            },
          ],
        },
      ],
    };
    expect(validateBlueprintFile(file)).toEqual([]);
    expect(await importBlueprints(prisma, file)).toEqual({
      [blueprintCode]: 'created',
    });
    expect(await importBlueprints(prisma, file)).toEqual({
      [blueprintCode]: 'unchanged',
    });
  });

  afterAll(async () => {
    try {
      if (prisma) {
        if (testIds.length > 0) {
          await prisma.testQuestionPlacement.deleteMany({
            where: { testId: { in: testIds } },
          });
          await prisma.testQuestion.deleteMany({
            where: { testId: { in: testIds } },
          });
          await prisma.questionGroup.deleteMany({
            where: { testId: { in: testIds } },
          });
          await prisma.testSection.deleteMany({
            where: { testId: { in: testIds } },
          });
          await prisma.test.deleteMany({ where: { id: { in: testIds } } });
        }
        await prisma.questionSet.deleteMany({ where: { id: { in: setIds } } });
        await prisma.examBlueprint.deleteMany({
          where: {
            code: { in: [blueprintCode, listeningCode, listenSetCode] },
          },
        });
        await prisma.question.updateMany({
          where: { id: { in: questionIds } },
          data: { status: ContentStatus.archived, deletedAt: new Date() },
        });
        await prisma.media.updateMany({
          where: { id: { in: [...imageIds, ...audioIds] } },
          data: { deletedAt: new Date() },
        });
      }
    } finally {
      await app?.close();
    }
  });

  it('is admin-only and no-store', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/admin/cms/tests/generate')
      .send({ blueprintCode })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/admin/cms/tests/generate')
      .set('Authorization', `Bearer ${learnerToken}`)
      .send({ blueprintCode })
      .expect(403);
    const missing = await generate({
      blueprintCode: 'khong-co-blueprint',
    }).expect(404);
    expect(missing.headers['cache-control']).toContain('no-store');
    expect(missing.body.error.code).toBe('BLUEPRINT_NOT_FOUND');
    await generate({ blueprintCode: 'Sai Định Dạng' }).expect(400);
    // The admin dialog always sends includeDraft (false by default).
    const missingWithFlag = await generate({
      blueprintCode: 'khong-co-blueprint',
      includeDraft: false,
    }).expect(404);
    expect(missingWithFlag.body.error.code).toBe('BLUEPRINT_NOT_FOUND');
  });

  it('creates a draft test from published questions and a whole set, reproducibly', async () => {
    const first = await generate({ blueprintCode, seed: 'seed-1' }).expect(201);
    const data = first.body.data as GeneratedData;
    testIds.push(data.test.id);
    expect(data.seed).toBe('seed-1');
    expect(data.test).toMatchObject({
      status: 'draft',
      title: 'Đề sinh tự động e2e · seed-1',
      duration: 25,
      passScore: 60,
      questionCount: 5,
    });
    const [partA, partB] = data.parts;
    expect(partA?.questionIds).toHaveLength(3);
    expect(partA?.questionIds.every((id) => singles.includes(id))).toBe(true);
    expect(partA?.questionIds).not.toContain(draftSingle);
    expect(setIds).toContain(partB?.setId);
    const groups = data.test.sections[0]?.groups ?? [];
    expect(groups.map((group) => group.title)).toEqual(['Phần 1', 'Phần 2']);
    expect(imageIds).toContain(groups[1]?.imageId);
    const stored = await prisma.test.findUniqueOrThrow({
      where: { id: data.test.id },
      select: { generationSeed: true, blueprint: { select: { code: true } } },
    });
    expect(stored).toEqual({
      generationSeed: 'seed-1',
      blueprint: { code: blueprintCode },
    });
    const audit = await prisma.auditLog.findFirst({
      where: { action: 'test.generated', targetId: String(data.test.id) },
    });
    expect(audit).not.toBeNull();

    // Cùng seed nhưng câu đã được dùng ở đề 1 → ưu tiên câu ít dùng: khác đề 1.
    const second = await generate({
      blueprintCode,
      seed: 'seed-2',
      excludeTestIds: [data.test.id],
    }).expect(201);
    const next = second.body.data as GeneratedData;
    testIds.push(next.test.id);
    const overlap = next.parts[0]?.questionIds.filter((id) =>
      partA?.questionIds.includes(id),
    );
    expect(overlap).toEqual([]);
    expect(next.parts[1]?.setId).not.toBe(partB?.setId);

    const exhausted = await generate({
      blueprintCode,
      excludeTestIds: [data.test.id, next.test.id],
    }).expect(422);
    expect(exhausted.body.error).toMatchObject({
      code: 'BLUEPRINT_POOL_INSUFFICIENT',
    });
    expect(
      await prisma.test.count({
        where: { blueprint: { code: blueprintCode } },
      }),
    ).toBe(2);
  });

  it('can include draft questions for a preview', async () => {
    const preview = await generate({
      blueprintCode,
      seed: 'preview',
      includeDraft: true,
      title: 'Xem trước',
    }).expect(201);
    const data = preview.body.data as GeneratedData;
    testIds.push(data.test.id);
    expect(data.test.title).toBe('Xem trước');
    expect(data.parts[0]?.questionIds).toHaveLength(3);
  });

  // Q459: đề sinh từ câu Nghe lẻ không có mp3 chung; mỗi câu có audio riêng.
  it('fills a listening part with single questions that carry their own audio (Q459)', async () => {
    const listenFormat = `gen-listen-${suffix}`;
    listeningCode = `gen-listen-e2e-${suffix}`;
    const withAudio: number[] = [];
    for (let i = 0; i < 2; i += 1) {
      const audio = await prisma.media.create({
        data: {
          url: `https://cdn.example.test/exam-gen/${suffix}/listen-${i}.mp3`,
          type: 'audio',
          mimeType: 'audio/mpeg',
          duration: 5,
          processingStatus: 'ready',
        },
        select: { id: true },
      });
      audioIds.push(audio.id);
      withAudio.push(
        await seedQuestion(listenFormat, ContentStatus.published, i + 1, {
          skill: Skill.listening,
          audioId: audio.id,
        }),
      );
    }
    // Câu nhập từ đề mẫu (hsk30) bị loại dù có audio; câu Nghe lẻ thiếu audio cũng bị loại.
    const imported = await seedQuestion(
      listenFormat,
      ContentStatus.published,
      1,
      {
        skill: Skill.listening,
        audioId: audioIds[0] ?? null,
        extraTag: 'hsk30',
      },
    );
    const silent = await seedQuestion(
      listenFormat,
      ContentStatus.published,
      1,
      {
        skill: Skill.listening,
      },
    );
    const file: BlueprintFile = {
      schemaVersion: 1,
      blueprints: [
        {
          code: listeningCode,
          level: 'HSK3',
          title: 'Đề Nghe sinh tự động e2e',
          instruction: null,
          durationMinutes: 10,
          passScore: 60,
          version: 1,
          status: 'draft',
          sections: [
            {
              skill: 'listening',
              title: 'Nghe',
              instruction: null,
              parts: [
                {
                  key: 'l',
                  title: 'Phần 1',
                  instruction: null,
                  questionType: 'mcq',
                  format: listenFormat,
                  questionCount: 2,
                  fromSet: false,
                },
              ],
            },
          ],
        },
      ],
    };
    expect(validateBlueprintFile(file)).toEqual([]);
    await importBlueprints(prisma, file);

    const generated: GeneratedData[] = [];
    for (const seed of ['l1', 'l2', 'l3', 'l4']) {
      const response = await generate({ blueprintCode: listeningCode, seed });
      expect(response.status).toBe(201);
      const data = response.body.data as GeneratedData;
      testIds.push(data.test.id);
      generated.push(data);
      expect([...(data.parts[0]?.questionIds ?? [])].sort()).toEqual(
        [...withAudio].sort(),
      );
      expect(data.parts[0]?.questionIds).not.toContain(imported);
      expect(data.parts[0]?.questionIds).not.toContain(silent);
    }

    // Không có mp3 chung nhưng mọi câu có audio riêng → xuất bản được.
    const first = generated[0]?.test;
    await request(app.getHttpServer())
      .post(`/api/v1/admin/cms/tests/${String(first?.id)}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedUpdatedAt: first?.updatedAt })
      .expect(201);

    // Một câu mất audio riêng → section_audio_required.
    await prisma.question.update({
      where: { id: withAudio[1] },
      data: { audioId: null },
    });
    // Đề đã xuất bản hiện cho người học; đề sinh còn nháp thì không.
    const listed = await request(app.getHttpServer())
      .get('/api/v1/exam/tests?levelCode=HSK3&limit=100')
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    const listedIds = (listed.body.data as { testId: number }[]).map(
      (item) => item.testId,
    );
    expect(listedIds).toContain(first?.id);
    for (const draft of generated.slice(1))
      expect(listedIds).not.toContain(draft.test.id);

    const second = generated[1]?.test;
    const blocked = await request(app.getHttpServer())
      .post(`/api/v1/admin/cms/tests/${String(second?.id)}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedUpdatedAt: second?.updatedAt })
      .expect(409);
    expect(blocked.body.error.code).toBe('TEST_NOT_PUBLISHABLE');
    expect(blocked.body.error.details.reasons).toEqual([
      { code: 'section_audio_required', field: 'sections[0].audioId' },
    ]);
  });

  // Q459: bộ Nghe không có audio chung và câu trong bộ cũng không có audio → không được chọn.
  it('never picks a listening set without any playable audio (Q459)', async () => {
    const listenSetFormat = `gen-listen-set-${suffix}`;
    listenSetCode = `gen-listen-set-e2e-${suffix}`;
    const audio = await prisma.media.create({
      data: {
        url: `https://cdn.example.test/exam-gen/${suffix}/listen-set.mp3`,
        type: 'audio',
        mimeType: 'audio/mpeg',
        duration: 5,
        processingStatus: 'ready',
      },
      select: { id: true },
    });
    audioIds.push(audio.id);
    const created: number[] = [];
    for (const audioId of [audio.id, null]) {
      const members = [
        await seedQuestion(listenSetFormat, ContentStatus.published, 1, {
          skill: Skill.listening,
        }),
        await seedQuestion(listenSetFormat, ContentStatus.published, 2, {
          skill: Skill.listening,
        }),
      ];
      const set = await prisma.questionSet.create({
        data: {
          sourceKey: `exam-gen:${suffix}:listen-set-${String(audioId)}`,
          levelId,
          skill: Skill.listening,
          format: listenSetFormat,
          audioId,
          status: ContentStatus.published,
          items: {
            create: members.map((questionId, orderIndex) => ({
              questionId,
              orderIndex,
            })),
          },
        },
        select: { id: true },
      });
      setIds.push(set.id);
      created.push(set.id);
    }
    const [withAudio, silent] = created;
    const file: BlueprintFile = {
      schemaVersion: 1,
      blueprints: [
        {
          code: listenSetCode,
          level: 'HSK3',
          title: 'Đề Nghe theo bộ e2e',
          instruction: null,
          durationMinutes: 10,
          passScore: 60,
          version: 1,
          status: 'draft',
          sections: [
            {
              skill: 'listening',
              title: 'Nghe',
              instruction: null,
              parts: [
                {
                  key: 's',
                  title: 'Phần 1',
                  instruction: null,
                  questionType: 'mcq',
                  format: listenSetFormat,
                  questionCount: 2,
                  fromSet: true,
                },
              ],
            },
          ],
        },
      ],
    };
    expect(validateBlueprintFile(file)).toEqual([]);
    await importBlueprints(prisma, file);

    for (const seed of ['s1', 's2', 's3', 's4']) {
      const response = await generate({ blueprintCode: listenSetCode, seed });
      expect(response.status).toBe(201);
      const data = response.body.data as GeneratedData;
      testIds.push(data.test.id);
      expect(data.parts[0]?.setId).toBe(withAudio);
      expect(data.parts[0]?.setId).not.toBe(silent);
    }

    // Chỉ còn bộ không có audio → thiếu nguồn, không sinh đề không phát được.
    await prisma.questionSet.update({
      where: { id: withAudio },
      data: { status: ContentStatus.draft },
    });
    const response = await generate({
      blueprintCode: listenSetCode,
      seed: 's5',
    });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('BLUEPRINT_POOL_INSUFFICIENT');
  });

  function generate(body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/api/v1/admin/cms/tests/generate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(body);
  }

  async function seedQuestion(
    format: string,
    status: ContentStatus,
    difficulty: number,
    options: {
      skill?: Skill;
      audioId?: number | null;
      extraTag?: string;
    } = {},
  ): Promise<number> {
    const tagIds: number[] = [];
    for (const slug of [
      format,
      ...(options.extraTag ? [options.extraTag] : []),
    ])
      tagIds.push(
        (
          await prisma.tag.upsert({
            where: { slug },
            update: {},
            create: { name: slug, slug },
            select: { id: true },
          })
        ).id,
      );
    const question = await prisma.question.create({
      data: {
        content: `Câu sinh đề ${format} ${questionIds.length}`,
        type: QuestionType.mcq,
        skill: options.skill ?? Skill.reading,
        audioId: options.audioId ?? null,
        levelId,
        answers: {
          options: [
            { id: 'a', text: 'Đúng' },
            { id: 'b', text: 'Sai' },
          ],
        },
        correctAnswer: { optionId: 'a' },
        explanation: 'Giải thích.',
        difficulty,
        status,
        ...(status === ContentStatus.published
          ? { publishedAt: new Date() }
          : {}),
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
      },
      select: { id: true },
    });
    questionIds.push(question.id);
    return question.id;
  }

  async function register(label: string) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `exam-gen-${label}-${suffix}@example.com`,
        password,
        name: `Exam Gen ${label}`,
      })
      .expect(201);
    return {
      userId: response.body.data.user.id as number,
      token: response.body.data.accessToken as string,
    };
  }

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(201);
    return response.body.data.accessToken as string;
  }
});
